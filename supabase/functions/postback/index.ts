// supabase/functions/postback/index.ts
// Unified Multi-Provider S2S Postback Handler (GET, JSON POST, Form-UrlEncoded POST)

import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert, notifyReferrerOfCommission } from "../_shared/alerts.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import {
  extractPostbackContext,
  processProviderPostback,
} from "../_shared/offers/postback-processor.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { formatCoinsAmount, isValidUuid } from "../_shared/validation.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { buildRewardCalculator, loadCommissionConfig } from "../_shared/offers/reward-engine.ts";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const clientIp = getClientIp(req);

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const rate = await checkDistributedRateLimit(supabaseAdmin, `postback_ip_${clientIp}`, 180, 60);
    if (!rate.allowed) {
      return new Response("429 Too Many Requests", { status: 429 });
    }
    const url = new URL(req.url);
    const providerParam = (url.searchParams.get("provider") || "").toLowerCase().trim();

    // Generic legacy fallback ONLY when explicitly targeting provider=generic with OFFERWALL_GENERIC_SECRET
    if (providerParam === "generic") {
      const ctx = await extractPostbackContext(req, clientIp);
      const genericSecret = (Deno.env.get("OFFERWALL_GENERIC_SECRET") || "").trim();
      if (!genericSecret) {
        return new Response("500 Server Misconfiguration - OFFERWALL_GENERIC_SECRET not set", { status: 500 });
      }
      const allowedIpsRaw = (Deno.env.get("OFFERWALL_GENERIC_ALLOWED_IPS") || "").trim();
      if (allowedIpsRaw) {
        const normalizedIp = clientIp.trim().toLowerCase();
        const allowList = allowedIpsRaw
          .split(",")
          .map((ip) => ip.trim().toLowerCase())
          .filter(Boolean);
        if (allowList.length > 0 && !allowList.includes(normalizedIp)) {
          await logAuditEvent({
            actorType: "offerwall",
            action: "postback_ip_rejected",
            targetType: "postback",
            targetId: ctx.params.tx_id || "missing",
            details: { provider: "generic" },
            ipAddress: clientIp,
          });
          return new Response("403 Forbidden - Source IP not allowed for generic", { status: 403 });
        }
      }
      const providedSecret = (req.headers.get("x-offerwall-secret") || ctx.params.secret || "").trim();
      if (!providedSecret || !constantTimeCompare(providedSecret, genericSecret)) {
        await logAuditEvent({
          actorType: "offerwall",
          action: "postback_invalid_signature",
          targetType: "postback",
          targetId: ctx.params.tx_id || "missing",
          details: { provider: "generic" },
          ipAddress: clientIp,
        });
        return new Response("403 Forbidden - Security Signature Mismatch for generic", { status: 403 });
      }

      const { data: genericProviderRow } = await supabaseAdmin
        .from("offer_providers")
        .select("status")
        .eq("provider_key", "generic")
        .maybeSingle();
      if (genericProviderRow && String(genericProviderRow.status || "").trim().toLowerCase() !== "active") {
        return new Response("403 Forbidden - Provider generic is paused", { status: 403 });
      }

      const rawUserId = (ctx.params.user_id || ctx.params.subid || "").trim();
      const rawRewardStr = String(ctx.params.payout || ctx.params.amount || "").trim();
      const rewardAmount = /^\d+(?:\.\d{1,8})?$/.test(rawRewardStr) ? Number(rawRewardStr) : NaN;
      const safeTxId = (ctx.params.tx_id || ctx.params.trans_id || "").trim();

      if (!rawUserId || safeTxId.length < 2 || safeTxId.length > 160 || !Number.isFinite(rewardAmount) || rewardAmount <= 0 || rewardAmount > 1000) {
        return new Response("400 Bad Request - Missing or invalid parameters", { status: 400 });
      }

      let targetUserId: string | null = null;
      if (/^\d{1,15}$/.test(rawUserId)) {
        const parsedTgId = Number(rawUserId);
        if (!Number.isSafeInteger(parsedTgId) || parsedTgId <= 0) {
          return new Response("400 Bad Request - Invalid user identifier", { status: 400 });
        }
        const { data: u } = await supabaseAdmin.from("users").select("id").eq("telegram_id", parsedTgId).maybeSingle();
        if (u) targetUserId = u.id;
      } else if (isValidUuid(rawUserId)) {
        const { data: u } = await supabaseAdmin.from("users").select("id").eq("id", rawUserId).maybeSingle();
        if (u) targetUserId = u.id;
      } else {
        return new Response("400 Bad Request - Invalid user identifier", { status: 400 });
      }

      if (!targetUserId) return new Response("404 User Not Found", { status: 404 });

      const commissionConfig = await loadCommissionConfig(supabaseAdmin);
      const calc = buildRewardCalculator(commissionConfig, "generic");
      const split = calc(rewardAmount, { currency: "USD" });
      if (!split || split.userReward <= 0) {
        return new Response("400 Bad Request - Reward out of permitted range", { status: 400 });
      }

      const { data: creditData, error: creditErr } = await supabaseAdmin.rpc("atomic_wallet_credit", {
        p_user_id: targetUserId,
        p_amount: split.userReward,
        p_type: "offer_reward",
        p_idempotency_key: `generic_${safeTxId}`,
        p_reference_id: safeTxId,
        p_description: `Partner Offer Completion (Tx: ${safeTxId})`,
        p_skip_referral: false,
        p_referral_base_amount: split.payvoraCommission,
      });
      if (creditErr) throw creditErr;

      const sanitizedParamsForHash = { ...ctx.params };
      delete sanitizedParamsForHash.secret;
      const payloadHash = await sha256Hex(JSON.stringify(sanitizedParamsForHash));
      try {
        const { error: pbErr } = await supabaseAdmin.from("provider_postbacks").insert({
          external_transaction_id: safeTxId,
          event_type: "conversion",
          signature_valid: true,
          processing_status: creditData?.already_processed ? "duplicate" : "processed",
          payload_hash: payloadHash,
          processed_at: new Date().toISOString(),
        });
        if (pbErr) {
          console.warn("[POSTBACK_FORENSIC_LOG_WARN]", {
            code: (pbErr as any).code ?? null,
            message: pbErr.message,
          });
        }
      } catch (pbEx: any) {
        console.warn("[POSTBACK_FORENSIC_LOG_EXCEPTION]", pbEx?.message || pbEx);
      }

      if (!creditData?.already_processed) {
        try {
          const { error: owErr } = await supabaseAdmin.from("offerwall_logs").insert({
            provider: "generic",
            external_transaction_id: safeTxId,
            user_id: targetUserId,
            amount: split.userReward,
            status: "credited",
            raw_payload: {
              tx_id: safeTxId,
              provider_reward: split.providerReward,
              user_reward: split.userReward,
              payvora_commission: split.payvoraCommission,
              commission_percent: split.commissionPercent,
            },
          });
          if (owErr && (owErr as any).code !== "23505") {
            console.error("[POSTBACK_OFFERWALL_LOG_WARN]", {
              code: (owErr as any).code ?? null,
              message: owErr.message,
            });
          }
        } catch (owEx: any) {
          console.error("[POSTBACK_OFFERWALL_LOG_EXCEPTION]", owEx?.message || owEx);
        }

        await sendUserAlert(supabaseAdmin, {
          userId: targetUserId,
          category: "offer",
          eventKey: "offer_credited",
          title: "Offer Reward Credited!",
          message: `Your partner offer completed and +${formatCoinsAmount(split.userReward)} has been credited to your wallet.`,
          amount: split.userReward,
          actionUrl: "/wallet",
          ctaLabel: "💰 View Wallet",
        });
        await notifyReferrerOfCommission(supabaseAdmin, targetUserId, split.userReward, "a partner offer", {
          commissionBaseAmount: split.payvoraCommission,
          isPayvoraProfitBasis: true,
          creditedCommissionOverride:
            typeof creditData?.referral_commission === "number" ? creditData.referral_commission : undefined,
        });
      }

      return new Response("1", { status: 200 });
    }

    const result = await processProviderPostback({
      req,
      supabaseAdmin,
      clientIp,
    });

    return new Response(result.body, { status: result.status });
  } catch (err: any) {
    console.error("[POSTBACK_ERROR]", err);
    return new Response("500 Internal Server Error", { status: 500 });
  }
});
