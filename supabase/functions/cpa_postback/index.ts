// supabase/functions/cpa_postback/index.ts
// Fail-closed CPA network postback receiver with strict secret check, required txId & atomic crediting

import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert, notifyReferrerOfCommission } from "../_shared/alerts.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { formatCoinsAmount, isValidUuid } from "../_shared/validation.ts";
import {
  parseBodyParams,
  extractCpaPostbackParams,
  resolveExpectedCpaSecret,
  parseOptionalIpAllowlist,
} from "../_shared/cpa-postback-parser.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { buildRewardCalculator, loadCommissionConfig } from "../_shared/offers/reward-engine.ts";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const clientIp = getClientIp(req);

  let supabaseAdmin: any;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch {
    return new Response("500 Server Misconfiguration", { status: 500 });
  }

  const rate = await checkDistributedRateLimit(supabaseAdmin, `cpa_pb_ip_${clientIp}`, 120, 60);
  if (!rate.allowed) {
    return new Response("429 Too Many Requests", { status: 429 });
  }

  try {
    const url = new URL(req.url);
    const bodyParams = await parseBodyParams(req);
    const parsed = extractCpaPostbackParams(url, req.headers, bodyParams);

    const rawUserId = parsed.rawSubId;
    const taskIdParam = parsed.taskIdParam;
    const payout = parsed.payout;
    const network = parsed.network;
    const providedSecret = parsed.providedSecret;

    // 0a. Optional network IP allowlist (e.g. CPA_ALLOWED_IPS, CPA_ALLOWED_IPS_CPAGRIP, or CPAGRIP_ALLOWED_IPS)
    const netIpAllowlistEnv = `CPA_ALLOWED_IPS_${network.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
    const networkAllowlist = parseOptionalIpAllowlist(netIpAllowlistEnv);
    const adapterAllowlist =
      network === "cpagrip" && networkAllowlist.size === 0
        ? parseOptionalIpAllowlist("CPAGRIP_ALLOWED_IPS")
        : new Set<string>();
    const globalAllowlist = parseOptionalIpAllowlist("CPA_ALLOWED_IPS");
    const activeAllowlist =
      networkAllowlist.size > 0
        ? networkAllowlist
        : adapterAllowlist.size > 0
        ? adapterAllowlist
        : globalAllowlist;
    if (activeAllowlist.size > 0 && !activeAllowlist.has(clientIp.trim().toLowerCase())) {
      await logAuditEvent({
        actorType: "offerwall",
        action: "cpa_ip_not_allowed",
        targetType: "postback",
        targetId: parsed.explicitTxId || "missing",
        details: { network, allowlistEnv: networkAllowlist.size > 0 ? netIpAllowlistEnv : "CPA_ALLOWED_IPS" },
        ipAddress: clientIp,
      });
      return new Response("403 Forbidden - IP not allowed", { status: 403 });
    }

    // 0b. Fail-closed per-network secret resolution (prefers CPA_SECRET_<NETWORK>, falls back to CPA_SECRET)
    const expected = resolveExpectedCpaSecret(network);
    if (!expected.secret) {
      console.error(`[CPA_MISCONFIG] Neither CPA_SECRET_${network.toUpperCase()} nor CPA_SECRET is configured`);
      return new Response("500 Server Misconfiguration - CPA_SECRET not set", { status: 500 });
    }

    // 0c. Strict Constant-Time Secret / Password Verification
    if (!providedSecret || !constantTimeCompare(providedSecret, expected.secret)) {
      await logAuditEvent({
        actorType: "offerwall",
        action: "cpa_invalid_secret",
        targetType: "postback",
        targetId: parsed.explicitTxId || "missing",
        details: { network, rawUserId: rawUserId.slice(0, 80), expectedSource: expected.sourceEnv },
        ipAddress: clientIp,
      });
      return new Response("403 Forbidden - Invalid CPA Security Secret", { status: 403 });
    }

    if (parsed.secretFromQuery) {
      console.warn(`[CPA_QUERY_SECRET_WARN] network=${network} sent secret in URL query; prefer x-cpa-secret header or POST body.`);
    }

    if (!rawUserId) {
      return new Response("Missing SubID / User ID", { status: 400 });
    }

    const cleanId = rawUserId.replace(/[\[\]{}"]/g, "").trim();

    // ========================================================================
    // BRANCH 1: MICRO-TASK AUTO CPA POSTBACK (`pvt_...` click or `task_id`)
    // ========================================================================
    let resolvedTaskClickId: string | null = cleanId.startsWith("pvt_") ? cleanId : null;

    if (!resolvedTaskClickId && taskIdParam && isValidUuid(taskIdParam)) {
      let lookupUserId: string | null = null;
      if (/^\d{1,15}$/.test(cleanId)) {
        const parsedTgId = Number(cleanId);
        if (Number.isSafeInteger(parsedTgId) && parsedTgId > 0) {
          const { data: uTg } = await supabaseAdmin
            .from("users")
            .select("id")
            .eq("telegram_id", parsedTgId)
            .maybeSingle();
          if (uTg) lookupUserId = uTg.id;
        }
      } else if (isValidUuid(cleanId)) {
        lookupUserId = cleanId;
      }

      if (lookupUserId) {
        const { data: matchedClick } = await supabaseAdmin
          .from("task_cpa_clicks")
          .select("opaque_click_id")
          .eq("task_id", taskIdParam)
          .eq("user_id", lookupUserId)
          .eq("status", "clicked")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (matchedClick?.opaque_click_id) {
          resolvedTaskClickId = matchedClick.opaque_click_id;
        }
      }
    }

    // For networks like CPAGrip that post tracking_id + offer_id + password without lead_id/tx_id,
    // deterministically derive an idempotent tx ID tied to the opaque pvt_ click.
    const derivedTaskTxId = resolvedTaskClickId
      ? parsed.offerId
        ? `${network}_${parsed.offerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}_${resolvedTaskClickId}`
        : resolvedTaskClickId
      : "";
    const derivedOfferTxId =
      !resolvedTaskClickId && cleanId.startsWith("pv_")
        ? parsed.offerId
          ? `${network}_${parsed.offerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}_${cleanId}`
          : cleanId
        : "";
    const txId = parsed.explicitTxId || derivedTaskTxId || derivedOfferTxId;

    const safeTxId = txId.trim();
    if (!safeTxId || safeTxId.length < 2 || safeTxId.length > 160) {
      return new Response("Invalid Transaction ID", { status: 400 });
    }

    if (resolvedTaskClickId) {
      if (isNaN(payout) || !isFinite(payout) || payout <= 0 || payout > 1000) {
        await logAuditEvent({
          actorType: "offerwall",
          action: "cpa_task_invalid_payout",
          targetType: "postback",
          targetId: safeTxId,
          details: { network, click_id: resolvedTaskClickId, payout: Number.isFinite(payout) ? payout : null },
          ipAddress: clientIp,
        });
        return new Response("Invalid payout amount (must be > 0)", { status: 400 });
      }

      const { data: existingLog } = await supabaseAdmin
        .from("offerwall_logs")
        .select("id")
        .eq("provider", network)
        .eq("external_transaction_id", safeTxId)
        .maybeSingle();

      if (existingLog) {
        return new Response("OK - Already processed", { status: 200 });
      }

      const roundedTaskPayout = Math.round(payout * 10000) / 10000;
      const { data: taskRpcRes, error: taskRpcErr } = await supabaseAdmin.rpc("complete_auto_cpa_task_atomic", {
        p_click_id: resolvedTaskClickId,
        p_external_tx_id: safeTxId,
        p_network: network,
        p_network_payout: roundedTaskPayout,
      });

      if (taskRpcErr) throw taskRpcErr;
      if (!taskRpcRes?.success) {
        const errCode = taskRpcRes?.code || "TASK_CPA_FAILED";
        const statusCode =
          errCode === "CLICK_NOT_FOUND" || errCode === "USER_NOT_FOUND" || errCode === "TASK_NOT_FOUND"
            ? 404
            : errCode === "ACCOUNT_SUSPENDED"
            ? 403
            : 400;
        return new Response(taskRpcRes?.error || "Task CPA postback rejected", { status: statusCode });
      }

      if (taskRpcRes.already_processed) {
        return new Response("OK - Already processed", { status: 200 });
      }

      const creditedReward = Number(taskRpcRes.reward || 0);
      const taskTitle = String(taskRpcRes.task_title || "CPA Task");

      const { error: taskLogErr } = await supabaseAdmin.from("offerwall_logs").insert({
        provider: network,
        external_transaction_id: safeTxId,
        user_id: taskRpcRes.user_id,
        amount: creditedReward,
        status: "credited",
        raw_payload: {
          tx_id: safeTxId,
          network,
          click_id: resolvedTaskClickId,
          task_id: taskRpcRes.task_id,
          network_payout: Math.round(payout * 10000) / 10000,
          user_reward: creditedReward,
        },
      });
      if (taskLogErr && (taskLogErr as any).code !== "23505") {
        console.error("[CPA_TASK_LOG_ERR]", {
          code: (taskLogErr as any).code ?? null,
          message: taskLogErr.message,
          txId: safeTxId,
          network,
          userId: taskRpcRes.user_id,
        });
      }

      const { error: taskPbErr } = await supabaseAdmin.from("provider_postbacks").insert({
        external_transaction_id: safeTxId,
        event_type: "conversion",
        signature_valid: true,
        processing_status: "processed",
        payload_hash: await sha256Hex(`${network}:task:${safeTxId}`),
        processed_at: new Date().toISOString(),
      });
      if (taskPbErr && (taskPbErr as any).code !== "23505") {
        console.error("[CPA_TASK_PB_LOG_ERR]", {
          code: (taskPbErr as any).code ?? null,
          message: taskPbErr.message,
          txId: safeTxId,
          network,
        });
      }

      await sendUserAlert(supabaseAdmin, {
        userId: taskRpcRes.user_id,
        category: "task",
        eventKey: "task_approved",
        title: "CPA Task Completed!",
        message: `"${taskTitle}" was verified by partner postback and +${formatCoinsAmount(creditedReward)} has been credited to your wallet.`,
        amount: creditedReward,
        actionUrl: "/wallet",
        ctaLabel: "💰 View Wallet",
        metadata: { provider: network, tx_id: safeTxId, task_id: taskRpcRes.task_id, submission_id: taskRpcRes.submission_id },
      });

      const commNum = Number(taskRpcRes.referral_commission || 0);
      const profitBasisNum = taskRpcRes.payvora_profit_basis !== undefined && taskRpcRes.payvora_profit_basis !== null
        ? Number(taskRpcRes.payvora_profit_basis)
        : undefined;
      await notifyReferrerOfCommission(supabaseAdmin, taskRpcRes.user_id, creditedReward, `CPA task "${taskTitle}"`, {
        commissionBaseAmount: profitBasisNum,
        isPayvoraProfitBasis: profitBasisNum !== undefined,
        creditedCommissionOverride: Number.isFinite(commNum) && commNum > 0 ? commNum : undefined,
      });

      return new Response("Postback Success", { status: 200 });
    }

    // ========================================================================
    // BRANCH 2: STANDARD OFFERWALL CPA POSTBACK (`pv_...` / Offerwall Direct)
    // ========================================================================
    if (isNaN(payout) || !isFinite(payout) || payout <= 0 || payout > 1000) {
      return new Response("Invalid payout amount", { status: 400 });
    }

    // 1. Resolve User (defaults to opaque pv_ click token; raw IDs require ALLOW_LEGACY_CPA_SUBID=true)
    const allowLegacySubId = (Deno.env.get("ALLOW_LEGACY_CPA_SUBID") || "").trim().toLowerCase() === "true";
    let targetUserId: string | null = null;
    let matchedOfferClick: { id: string; user_id: string; offer_id: string | null; provider_id: string | null } | null = null;

    if (cleanId.startsWith("pv_")) {
      const { data: clickRow } = await supabaseAdmin
        .from("offer_clicks")
        .select("id, user_id, offer_id, provider_id, status, expires_at")
        .eq("opaque_click_id", cleanId)
        .maybeSingle();
      if (clickRow) {
        if (clickRow.status === "expired") {
          return new Response("Click expired", { status: 400 });
        }
        if (clickRow.expires_at) {
          const expMs = new Date(clickRow.expires_at).getTime();
          if (Number.isFinite(expMs) && expMs <= Date.now()) {
            return new Response("Click expired", { status: 400 });
          }
        }
        targetUserId = clickRow.user_id;
        matchedOfferClick = clickRow;
      }
    } else if (/^\d{1,15}$/.test(cleanId)) {
      if (!allowLegacySubId) {
        return new Response("Direct numeric SubID disabled; use opaque pv_ or pvt_ click ID.", { status: 400 });
      }
      const parsedTgId = Number(cleanId);
      if (!Number.isSafeInteger(parsedTgId) || parsedTgId <= 0) {
        return new Response("Invalid numeric user identifier", { status: 400 });
      }
      const { data: userByTg } = await supabaseAdmin
        .from("users")
        .select("id")
        .eq("telegram_id", parsedTgId)
        .maybeSingle();
      if (userByTg) targetUserId = userByTg.id;
    } else if (isValidUuid(cleanId)) {
      if (!allowLegacySubId) {
        return new Response("Direct UUID SubID disabled; use opaque pv_ or pvt_ click ID.", { status: 400 });
      }
      const { data: userByUuid } = await supabaseAdmin
        .from("users")
        .select("id")
        .eq("id", cleanId)
        .maybeSingle();
      if (userByUuid) targetUserId = userByUuid.id;
    } else {
      return new Response("Invalid user identifier", { status: 400 });
    }

    if (!targetUserId) {
      return new Response("User not found", { status: 404 });
    }

    // 2. Replay check (always uses provider-supplied txId)
    const idempotencyKey = `cpa_${network}_${safeTxId}`;

    const { data: existingLog } = await supabaseAdmin
      .from("offerwall_logs")
      .select("id")
      .eq("provider", network)
      .eq("external_transaction_id", safeTxId)
      .maybeSingle();

    if (existingLog) {
      return new Response("OK - Already processed", { status: 200 });
    }

    // 3. Apply decimal-safe Payvora commission split (default 70% user / 30% Payvora)
    const { data: providerRow } = await supabaseAdmin
      .from("offer_providers")
      .select("id, commission_override_percent, status")
      .eq("provider_key", network)
      .maybeSingle();

    if (providerRow && String(providerRow.status || "").trim().toLowerCase() !== "active") {
      await logAuditEvent({
        actorType: "offerwall",
        action: "cpa_provider_inactive",
        targetType: "postback",
        targetId: safeTxId,
        details: { network, status: providerRow.status || "unknown" },
        ipAddress: clientIp,
      });
      return new Response("403 Forbidden - Provider is not active", { status: 403 });
    }

    if (matchedOfferClick && providerRow?.id && matchedOfferClick.provider_id && matchedOfferClick.provider_id !== providerRow.id) {
      return new Response("403 Forbidden - Click provider mismatch", { status: 403 });
    }

    const commissionConfig = await loadCommissionConfig(supabaseAdmin);
    const calc = buildRewardCalculator(
      commissionConfig,
      network,
      providerRow?.commission_override_percent !== null && providerRow?.commission_override_percent !== undefined
        ? Number(providerRow.commission_override_percent)
        : null
    );
    const split = calc(payout, { currency: "USD" });
    if (!split || split.userReward <= 0) {
      return new Response("Invalid payout amount (below minimum reward threshold)", { status: 400 });
    }

    const { data: creditData, error: creditError } = await supabaseAdmin.rpc("atomic_wallet_credit", {
      p_user_id: targetUserId,
      p_amount: split.userReward,
      p_type: "offer_reward",
      p_idempotency_key: idempotencyKey,
      p_reference_id: safeTxId,
      p_description: `${network.toUpperCase()} CPA Conversion (Tx: ${safeTxId})`,
      p_skip_referral: false,
      p_referral_base_amount: split.payvoraCommission,
    });

    if (creditError) throw creditError;
    if (creditData?.success === false) {
      return new Response(creditData?.error || "Credit rejected", { status: 400 });
    }
    if (creditData?.already_processed) {
      return new Response("OK - Already processed", { status: 200 });
    }

    // 3b. Keep Direct Offers tracking (offer_clicks / offer_user_status / offer_completions) in sync
    if (matchedOfferClick) {
      const nowIso = new Date().toISOString();
      const { error: clickUpdErr } = await supabaseAdmin
        .from("offer_clicks")
        .update({ status: "converted", converted_at: nowIso })
        .eq("id", matchedOfferClick.id);
      if (clickUpdErr) {
        console.warn("[CPA_OFFER_CLICK_UPDATE_WARN]", clickUpdErr.message);
      }

      if (matchedOfferClick.offer_id) {
        const { error: statusErr } = await supabaseAdmin
          .from("offer_user_status")
          .upsert(
            {
              user_id: targetUserId,
              offer_id: matchedOfferClick.offer_id,
              click_id: matchedOfferClick.id,
              progress_status: "completed",
              reward_amount: split.userReward,
              status_note: `Verified via ${network.toUpperCase()} postback`,
              completed_at: nowIso,
              last_updated_at: nowIso,
            },
            { onConflict: "user_id,offer_id" }
          );
        if (statusErr) {
          console.warn("[CPA_OFFER_STATUS_UPDATE_WARN]", statusErr.message);
        }

        if (matchedOfferClick.provider_id) {
          const { error: compErr } = await supabaseAdmin.from("offer_completions").insert({
            provider_id: matchedOfferClick.provider_id,
            offer_id: matchedOfferClick.offer_id,
            user_id: targetUserId,
            click_id: matchedOfferClick.id,
            external_transaction_id: safeTxId,
            provider_reward: split.providerReward,
            user_reward: split.userReward,
            payvora_commission: split.payvoraCommission,
            commission_percent: split.commissionPercent,
            currency: split.currency || "USD",
            status: "credited",
            credited_at: nowIso,
          });
          if (compErr && (compErr as any).code !== "23505") {
            console.warn("[CPA_OFFER_COMPLETION_INSERT_WARN]", compErr.message);
          }
        }
      }
    }

    // 4. Record log & forensic provider_postbacks entry
    const { error: logErr } = await supabaseAdmin.from("offerwall_logs").insert({
      provider: network,
      external_transaction_id: safeTxId,
      user_id: targetUserId,
      amount: split.userReward,
      status: "credited",
      raw_payload: {
        tx_id: safeTxId,
        network,
        provider_reward: split.providerReward,
        user_reward: split.userReward,
        payvora_commission: split.payvoraCommission,
        commission_percent: split.commissionPercent,
      },
    });
    if (logErr && (logErr as any).code !== "23505") {
      console.error("[CPA_LOG_INSERT_ERROR]", {
        code: (logErr as any).code ?? null,
        message: logErr.message,
        txId: safeTxId,
        network,
        userId: targetUserId,
      });
    }

    try {
      const { error: pbErr } = await supabaseAdmin.from("provider_postbacks").insert({
        external_transaction_id: safeTxId,
        event_type: "conversion",
        signature_valid: true,
        processing_status: "processed",
        payload_hash: await sha256Hex(`${network}:${safeTxId}`),
        processed_at: new Date().toISOString(),
      });
      if (pbErr && (pbErr as any).code !== "23505") {
        console.error("[CPA_POSTBACK_LOG_WARN]", {
          code: (pbErr as any).code ?? null,
          message: pbErr.message,
          txId: safeTxId,
          network,
        });
      }
    } catch (pbEx: any) {
      console.error("[CPA_POSTBACK_LOG_EXCEPTION]", pbEx?.message || pbEx);
    }

    await sendUserAlert(supabaseAdmin, {
      userId: targetUserId,
      category: "offer",
      eventKey: "offer_credited",
      title: `${network.toUpperCase()} Offer Reward Credited!`,
      message: `Your ${network.toUpperCase()} offer conversion was verified and +${formatCoinsAmount(split.userReward)} has been added to your wallet.`,
      amount: split.userReward,
      actionUrl: "/wallet",
      ctaLabel: "💰 View Wallet",
      metadata: { provider: network, tx_id: safeTxId },
    });

    await notifyReferrerOfCommission(supabaseAdmin, targetUserId, split.userReward, `a ${network.toUpperCase()} offer`, {
      commissionBaseAmount: split.payvoraCommission,
      isPayvoraProfitBasis: true,
      creditedCommissionOverride:
        typeof creditData?.referral_commission === "number" ? creditData.referral_commission : undefined,
    });

    return new Response("Postback Success", { status: 200 });
  } catch (error: any) {
    console.error("[CPA_POSTBACK_ERROR]", error);
    return new Response("Error Processing Postback", { status: 500 });
  }
});
