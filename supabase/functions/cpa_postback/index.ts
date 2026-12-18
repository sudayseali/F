// supabase/functions/cpa_postback/index.ts
// Fail-closed CPA network postback receiver with strict secret check, required txId & atomic crediting

import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert, notifyReferrerOfCommission } from "../_shared/alerts.ts";
import { getClientIp } from "../_shared/rate-limit.ts";
import { formatCoinsAmount, isValidUuid } from "../_shared/validation.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const clientIp = getClientIp(req);
  const CPA_SECRET = Deno.env.get("CPA_SECRET") || "";

  // Fail-closed in ALL environments: never accept unsigned CPA postbacks
  if (!CPA_SECRET) {
    console.error("[CPA_MISCONFIG] CPA_SECRET is not configured");
    return new Response("500 Server Misconfiguration - CPA_SECRET not set", { status: 500 });
  }

  let supabaseAdmin: any;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch {
    return new Response("500 Server Misconfiguration", { status: 500 });
  }

  try {
    const url = new URL(req.url);
    const rawUserId = url.searchParams.get("subid") || url.searchParams.get("aff_sub") || url.searchParams.get("click_id") || url.searchParams.get("user_id");
    const taskIdParam = (url.searchParams.get("task_id") || "").trim();
    const rawPayoutParam = url.searchParams.get("payout") || url.searchParams.get("amount");
    const payout = rawPayoutParam !== null ? parseFloat(rawPayoutParam) : 0;
    const network = (url.searchParams.get("network") || "cpa").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32) || "cpa";
    const txId = url.searchParams.get("tx_id") || url.searchParams.get("conversion_id") || url.searchParams.get("id");
    const providedSecret = req.headers.get("x-cpa-secret") || url.searchParams.get("secret") || "";

    // 0. Strict Constant-Time Secret Verification
    if (!providedSecret || !constantTimeCompare(providedSecret, CPA_SECRET)) {
      await logAuditEvent({
        actorType: "offerwall",
        action: "cpa_invalid_secret",
        targetType: "postback",
        targetId: txId || "missing",
        details: { network, rawUserId },
        ipAddress: clientIp,
      });
      return new Response("403 Forbidden - Invalid CPA Security Secret", { status: 403 });
    }

    if (!rawUserId) {
      return new Response("Missing SubID / User ID", { status: 400 });
    }

    if (!txId || txId.trim().length < 2) {
      return new Response("Missing Transaction ID", { status: 400 });
    }

    const cleanId = rawUserId.replace(/[\[\]{}"]/g, "").trim();
    const safeTxId = txId.trim();

    // ========================================================================
    // BRANCH 1: MICRO-TASK AUTO CPA POSTBACK (`pvt_...` click or `task_id`)
    // ========================================================================
    let resolvedTaskClickId: string | null = cleanId.startsWith("pvt_") ? cleanId : null;

    if (!resolvedTaskClickId && taskIdParam && isValidUuid(taskIdParam)) {
      let lookupUserId: string | null = null;
      if (/^\d+$/.test(cleanId)) {
        const { data: uTg } = await supabaseAdmin
          .from("users")
          .select("id")
          .eq("telegram_id", parseInt(cleanId, 10))
          .maybeSingle();
        if (uTg) lookupUserId = uTg.id;
      } else if (isValidUuid(cleanId)) {
        lookupUserId = cleanId;
      }

      if (lookupUserId) {
        const { data: matchedClick } = await supabaseAdmin
          .from("task_cpa_clicks")
          .select("opaque_click_id")
          .eq("task_id", taskIdParam)
          .eq("user_id", lookupUserId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (matchedClick?.opaque_click_id) {
          resolvedTaskClickId = matchedClick.opaque_click_id;
        }
      }
    }

    if (resolvedTaskClickId) {
      if (isNaN(payout) || !isFinite(payout) || payout < 0 || payout > 1000) {
        return new Response("Invalid payout amount", { status: 400 });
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

      const { data: taskRpcRes, error: taskRpcErr } = await supabaseAdmin.rpc("complete_auto_cpa_task_atomic", {
        p_click_id: resolvedTaskClickId,
        p_external_tx_id: safeTxId,
        p_network: network,
        p_network_payout: payout > 0 ? Math.round(payout * 10000) / 10000 : null,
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

      await supabaseAdmin.from("offerwall_logs").insert({
        provider: network,
        external_transaction_id: safeTxId,
        user_id: taskRpcRes.user_id,
        amount: creditedReward,
        status: "credited",
        raw_payload: { tx_id: safeTxId, network, click_id: resolvedTaskClickId, task_id: taskRpcRes.task_id, network_payout: payout },
      }).then(() => {}, (e: any) => console.error("[CPA_TASK_LOG_ERR]", e));

      await supabaseAdmin.from("provider_postbacks").insert({
        external_transaction_id: safeTxId,
        event_type: "conversion",
        signature_valid: true,
        processing_status: "processed",
        payload_hash: `${network}:task:${safeTxId}`,
        processed_at: new Date().toISOString(),
      }).then(() => {}, () => {});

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

    // 1. Resolve User (supports opaque pv_ click token, Telegram ID, or UUID)
    let targetUserId: string | null = null;

    if (cleanId.startsWith("pv_")) {
      const { data: clickRow } = await supabaseAdmin
        .from("offer_clicks")
        .select("user_id")
        .eq("opaque_click_id", cleanId)
        .maybeSingle();
      if (clickRow) targetUserId = clickRow.user_id;
    } else if (/^\d+$/.test(cleanId)) {
      const { data: userByTg } = await supabaseAdmin
        .from("users")
        .select("id")
        .eq("telegram_id", parseInt(cleanId, 10))
        .maybeSingle();
      if (userByTg) targetUserId = userByTg.id;
    } else if (isValidUuid(cleanId)) {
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

    // 3. Atomic credit (4-decimal precision preserved)
    const roundedPayout = Math.round(payout * 10000) / 10000;
    if (roundedPayout <= 0) {
      return new Response("Invalid payout amount", { status: 400 });
    }
    const { data: creditData, error: creditError } = await supabaseAdmin.rpc("atomic_wallet_credit", {
      p_user_id: targetUserId,
      p_amount: roundedPayout,
      p_type: "offer_reward",
      p_idempotency_key: idempotencyKey,
      p_reference_id: safeTxId,
      p_description: `${network.toUpperCase()} CPA Conversion (Tx: ${safeTxId})`
    });

    if (creditError) throw creditError;
    if (creditData?.already_processed) {
      return new Response("OK - Already processed", { status: 200 });
    }

    // 4. Record log & forensic provider_postbacks entry
    const { error: logErr } = await supabaseAdmin.from("offerwall_logs").insert({
      provider: network,
      external_transaction_id: safeTxId,
      user_id: targetUserId,
      amount: roundedPayout,
      status: "credited",
      raw_payload: { tx_id: safeTxId, network }
    });
    if (logErr && (logErr as any).code !== "23505") {
      console.error("[CPA_LOG_INSERT_ERROR]", logErr);
    }

    try {
      const { error: pbErr } = await supabaseAdmin.from("provider_postbacks").insert({
        external_transaction_id: safeTxId,
        event_type: "conversion",
        signature_valid: true,
        processing_status: "processed",
        payload_hash: `${network}:${safeTxId}`,
        processed_at: new Date().toISOString(),
      });
      if (pbErr) {
        console.warn("[CPA_POSTBACK_LOG_WARN]", {
          code: (pbErr as any).code ?? null,
          message: pbErr.message,
        });
      }
    } catch (pbEx: any) {
      console.warn("[CPA_POSTBACK_LOG_EXCEPTION]", pbEx?.message || pbEx);
    }

    await sendUserAlert(supabaseAdmin, {
      userId: targetUserId,
      category: "offer",
      eventKey: "offer_credited",
      title: `${network.toUpperCase()} Offer Reward Credited!`,
      message: `Your ${network.toUpperCase()} offer conversion was verified and +${formatCoinsAmount(roundedPayout)} has been added to your wallet.`,
      amount: roundedPayout,
      actionUrl: "/wallet",
      ctaLabel: "💰 View Wallet",
      metadata: { provider: network, tx_id: safeTxId },
    });

    await notifyReferrerOfCommission(supabaseAdmin, targetUserId, roundedPayout, `a ${network.toUpperCase()} offer`, {
      creditedCommissionOverride:
        typeof creditData?.referral_commission === "number" ? creditData.referral_commission : undefined,
    });

    return new Response("Postback Success", { status: 200 });
  } catch (error: any) {
    console.error("[CPA_POSTBACK_ERROR]", error);
    return new Response("Error Processing Postback", { status: 500 });
  }
});
