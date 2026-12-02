// supabase/functions/withdraw/index.ts
// Secure user withdrawal endpoint with server-side authentication, distributed rate limiting & validation

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors } from "../_shared/cors.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { verifyUserRequest } from "../_shared/auth.ts";
import { validatePositiveAmount, validatePayoutAddress, formatUsdAmount } from "../_shared/validation.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert } from "../_shared/alerts.ts";
import { enforceVpnPolicy } from "../_shared/vpn-check.ts";

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) {
    throw new AppError("Server configuration missing database credentials", 500, "CONFIG_ERROR");
  }
  return createClient(url, key);
}

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const clientIp = getClientIp(req);

  try {
    if (req.method !== "POST") {
      throw new AppError("Method Not Allowed", 405, "METHOD_NOT_ALLOWED");
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Distributed rate limiting (max 5 withdrawal requests per 60s per IP)
    const ipRate = await checkDistributedRateLimit(supabaseAdmin, `wd_ip_${clientIp}`, 5, 60);
    if (!ipRate.allowed) {
      throw new AppError("Too many withdrawal requests. Please wait a moment.", 429, "RATE_LIMIT_EXCEEDED");
    }

    // 1. Authenticate user exclusively via verified Supabase JWT
    const verifiedUser = await verifyUserRequest(req);
    const authenticatedUserId = verifiedUser.id;

    // Per-user distributed rate limit (max 3 requests per 60s)
    const userRate = await checkDistributedRateLimit(supabaseAdmin, `wd_usr_${authenticatedUserId}`, 3, 60);
    if (!userRate.allowed) {
      throw new AppError("Please wait a minute before submitting another withdrawal.", 429, "RATE_LIMIT_EXCEEDED");
    }

    await enforceVpnPolicy(supabaseAdmin, req, clientIp, "withdraw", authenticatedUserId);

    const body = await req.json().catch(() => ({}));
    const { amount, wallet_address, method, user_uuid, idempotency_key } = body;

    // Reject any attempt by client to specify another user's identity
    if (user_uuid && user_uuid !== authenticatedUserId) {
      await logAuditEvent({
        actorId: authenticatedUserId,
        actorType: "user",
        action: "suspicious_identity_mismatch_attempt",
        details: { attemptedUserId: user_uuid, realUserId: authenticatedUserId },
        ipAddress: clientIp,
      });
      throw new AppError("Identity mismatch: Cannot request withdrawal on behalf of another user.", 403, "FORBIDDEN_IDENTITY_MISMATCH");
    }

    // Load runtime payout & anti-fraud controls from app_settings
    const { data: cfgRows } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", ["payout_config", "anti_fraud_config", "maintenance_mode"]);

    const cfgMap = new Map<string, any>();
    for (const row of cfgRows || []) {
      cfgMap.set(row.key, row.value);
    }

    const maintCfg = cfgMap.get("maintenance_mode");
    if (maintCfg && maintCfg.enabled === true) {
      throw new AppError(
        maintCfg.message || "Withdrawals are temporarily paused for scheduled maintenance.",
        503,
        "MAINTENANCE_MODE"
      );
    }

    const payoutCfg = cfgMap.get("payout_config") || {};
    if (payoutCfg.withdrawals_enabled === false) {
      throw new AppError(
        "Withdrawals are currently paused by administrators. Please check back soon.",
        403,
        "WITHDRAWALS_DISABLED"
      );
    }

    const minWithdrawal = Math.max(0.01, Number(payoutCfg.min_withdrawal ?? 1.00) || 1.00);
    const allowedMethodsRaw = Array.isArray(payoutCfg.supported_methods)
      ? payoutCfg.supported_methods.map((m: unknown) => String(m).toLowerCase())
      : ["usdt", "usdt_bep20", "trx"];
    const validSystemMethods = new Set(["usdt", "usdt_bep20", "trx"]);
    const allowedMethods = allowedMethodsRaw.filter((m: string) => validSystemMethods.has(m));

    const fraudCfg = cfgMap.get("anti_fraud_config") || {};
    const maxDailyWithdrawals = Math.min(50, Math.max(1, parseInt(String(fraudCfg.max_daily_withdrawals ?? 3), 10) || 3));

    // 2. Validate amount (runtime min_withdrawal up to $5,000.00, 4 decimals)
    const cleanAmount = validatePositiveAmount(amount, minWithdrawal, 5000.00, 4);

    // 3. Validate payment method and address format
    if (!method || !allowedMethods.includes(String(method).toLowerCase())) {
      throw new AppError("This payment method is currently unavailable.", 400, "INVALID_METHOD");
    }
    const cleanAddress = validatePayoutAddress(method, wallet_address);

    // 4. Prevent Duplicate Requests: Check for existing pending withdrawal & daily cap
    const since24hIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const [{ data: existingPending, error: pendingErr }, { count: dailyCount, error: dailyErr }] = await Promise.all([
      supabaseAdmin
        .from("withdrawals")
        .select("id, amount, requested_at")
        .eq("user_id", authenticatedUserId)
        .eq("status", "pending")
        .maybeSingle(),
      supabaseAdmin
        .from("withdrawals")
        .select("id", { count: "exact", head: true })
        .eq("user_id", authenticatedUserId)
        .neq("status", "rejected")
        .gte("requested_at", since24hIso),
    ]);

    if (pendingErr) throw pendingErr;
    if (dailyErr) throw dailyErr;

    if (existingPending) {
      throw new AppError("You already have an active pending withdrawal in queue. Please wait for it to be processed.", 400, "DUPLICATE_PENDING_WITHDRAWAL");
    }

    if ((dailyCount || 0) >= maxDailyWithdrawals) {
      throw new AppError(
        `Daily limit of ${maxDailyWithdrawals} withdrawal request(s) per 24 hours reached. Please try again tomorrow.`,
        429,
        "DAILY_WITHDRAWAL_LIMIT"
      );
    }

    // Validate optional client idempotency key
    let safeIdempotencyKey = `wd_req_${authenticatedUserId}_${crypto.randomUUID()}`;
    if (typeof idempotency_key === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(idempotency_key.trim())) {
      safeIdempotencyKey = `wd_${authenticatedUserId}_${idempotency_key.trim()}`;
    }

    // 5. Call Atomic Database RPC with Row Locking (FOR UPDATE) & Idempotency
    const { data: dbResult, error: rpcError } = await supabaseAdmin.rpc("request_withdrawal", {
      user_id_param: authenticatedUserId,
      amount_param: cleanAmount,
      method: method,
      wallet_address: cleanAddress,
      p_idempotency_key: safeIdempotencyKey,
    });

    if (rpcError) {
      console.error("[WITHDRAWAL_RPC_ERROR]", rpcError);
      throw new AppError("Unable to process withdrawal request. Please check your balance and try again.", 400, "WITHDRAWAL_FAILED");
    }

    if (!dbResult || !dbResult.success) {
      const safeErrorMessage = dbResult?.error || "Withdrawal failed due to insufficient balance or account restrictions.";
      throw new AppError(safeErrorMessage, 400, dbResult?.code || "WITHDRAWAL_FAILED");
    }

    // 6. Immutable Audit Log
    await logAuditEvent({
      actorId: authenticatedUserId,
      actorType: "user",
      action: "withdrawal_requested",
      targetType: "withdrawal",
      targetId: dbResult.withdrawal_id,
      details: { amount: cleanAmount, method, wallet_address: cleanAddress, idempotencyKey: safeIdempotencyKey },
      ipAddress: clientIp,
    });

    const methodLabel =
      method === "usdt" ? "USDT (TRC20)" : method === "usdt_bep20" ? "USDT (BEP20)" : "TRX (TRC20)";
    const maskedAddr =
      cleanAddress.length > 12
        ? `${cleanAddress.slice(0, 6)}...${cleanAddress.slice(-4)}`
        : cleanAddress;

    await sendUserAlert(supabaseAdmin, {
      userId: authenticatedUserId,
      category: "system",
      eventKey: "withdrawal_requested",
      title: "Withdrawal Request Submitted",
      message: `Your withdrawal of $${formatUsdAmount(cleanAmount)} via ${methodLabel} to ${maskedAddr} is queued for admin review.`,
      amount: cleanAmount,
      actionUrl: "/wallet",
      ctaLabel: "💰 View Wallet",
      metadata: { withdrawal_id: dbResult.withdrawal_id, method, amount: cleanAmount },
    });

    return successResponse({
      message: "Withdrawal request submitted successfully and queued for review.",
      withdrawal_id: dbResult.withdrawal_id,
      new_balance: dbResult.new_balance
    }, 200, req);

  } catch (error) {
    return errorResponse(error, req);
  }
});
