// supabase/functions/faucetpay-webhook/index.ts
// Verified FaucetPay Merchant IPN Callback Endpoint
// Security: Never trusts raw POST fields alone. Performs authoritative server-to-server
// verification against https://faucetpay.io/merchant/get-payment/{token}, enforces merchant
// identity check, checks optional FAUCETPAY_IPN_SECRET if configured, validates asset & USD amount,
// prevents duplicate replays, and atomically credits advertiser_wallets exactly once.

import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { cleanSecret, loadAdvertiserRuntimeConfig } from "../_shared/advertiser/auth-and-state.ts";
import { escapeHtml, formatMoneyWithCoins, sendLoggedAdvertiserMessage } from "../_shared/advertiser/bot-ui.ts";
import {
  evaluateDepositPolicy,
  redactWebhookPayload,
  verifyFaucetPayCallbackSignature,
  verifyFaucetPayPaymentToken,
} from "../_shared/advertiser/payments.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const clientIp = getClientIp(req);
  let supabaseAdmin: any;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch {
    return new Response("Server Misconfiguration", { status: 500 });
  }

  const rate = await checkDistributedRateLimit(supabaseAdmin, `faucetpay_ipn_${clientIp}`, 90, 60);
  if (!rate.allowed) {
    return new Response("Rate limit exceeded", { status: 429 });
  }

  const MAX_WEBHOOK_BODY_BYTES = 128 * 1024;
  const declaredLen = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_WEBHOOK_BODY_BYTES) {
    return new Response("Payload Too Large", { status: 413 });
  }
  const rawText = await req.text();
  if (new TextEncoder().encode(rawText).byteLength > MAX_WEBHOOK_BODY_BYTES) {
    return new Response("Payload Too Large", { status: 413 });
  }
  const payloadHash = await sha256Hex(rawText || "");
  const url = new URL(req.url);

  let bodyParams: Record<string, string> = {};
  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
          bodyParams[k] = String(v ?? "");
        }
      }
    } catch {
      bodyParams = {};
    }
  } else {
    const form = new URLSearchParams(rawText);
    form.forEach((v, k) => {
      bodyParams[k] = v;
    });
  }

  const safeLoggedParams = redactWebhookPayload(bodyParams);

  // Fail closed if merchant username isn't configured
  const expectedMerchant = cleanSecret("FAUCETPAY_MERCHANT_USERNAME");
  if (!expectedMerchant) {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "faucetpay",
      endpoint: "faucetpay-webhook",
      signature_valid: false,
      verification_error: "FAUCETPAY_MERCHANT_USERNAME_NOT_CONFIGURED",
      http_status: 500,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: safeLoggedParams,
    });
    return new Response("Server Misconfiguration", { status: 500 });
  }

  // If FAUCETPAY_IPN_SECRET is configured, accept either per-order HMAC (?order_id=&cb_sig=)
  // or header/legacy shared secret, without exposing FAUCETPAY_IPN_SECRET in checkout URLs.
  const configuredIpnSecret = cleanSecret("FAUCETPAY_IPN_SECRET");
  const allowUnsignedIpn = (Deno.env.get("FAUCETPAY_ALLOW_UNSIGNED_IPN") || "").trim().toLowerCase() === "true";
  const queryOrderId = (url.searchParams.get("order_id") || "").trim();
  const queryCbSig = (url.searchParams.get("cb_sig") || "").trim();

  if (!configuredIpnSecret && !allowUnsignedIpn) {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "faucetpay",
      endpoint: "faucetpay-webhook",
      signature_valid: false,
      verification_error: "FAUCETPAY_IPN_SECRET_NOT_CONFIGURED",
      http_status: 500,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: { has_token: Boolean(bodyParams.token) },
    });
    return new Response("Server Misconfiguration", { status: 500 });
  }

  if (configuredIpnSecret) {
    const headerOrLegacySecret = (
      req.headers.get("x-faucetpay-secret") ||
      url.searchParams.get("secret") ||
      bodyParams.secret ||
      ""
    ).trim();

    const hasValidHeaderOrLegacySecret =
      Boolean(headerOrLegacySecret) && constantTimeCompare(headerOrLegacySecret, configuredIpnSecret);
    const hasValidPerOrderSig =
      Boolean(queryOrderId && queryCbSig) &&
      (await verifyFaucetPayCallbackSignature(queryOrderId, queryCbSig, configuredIpnSecret));

    if (!hasValidHeaderOrLegacySecret && !hasValidPerOrderSig) {
      await supabaseAdmin.from("webhook_logs").insert({
        provider: "faucetpay",
        endpoint: "faucetpay-webhook",
        signature_valid: false,
        verification_error: "INVALID_IPN_SECRET",
        http_status: 401,
        payload_hash: payloadHash,
        ip_address: clientIp,
        raw_payload: { has_token: Boolean(bodyParams.token), has_cb_sig: Boolean(queryCbSig) },
      });
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const token = (bodyParams.token || url.searchParams.get("token") || "").trim();
  if (!token) {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "faucetpay",
      endpoint: "faucetpay-webhook",
      signature_valid: false,
      verification_error: "MISSING_FAUCETPAY_TOKEN",
      http_status: 400,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: safeLoggedParams,
    });
    return new Response("Missing token", { status: 400 });
  }

  // Authoritative server-to-server check with FaucetPay Merchant API
  const verified = await verifyFaucetPayPaymentToken(token);
  if (!verified.ok || !verified.verifiedPayment) {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "faucetpay",
      endpoint: "faucetpay-webhook",
      signature_valid: false,
      verification_error: verified.error || "TOKEN_VERIFICATION_FAILED",
      http_status: 401,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: safeLoggedParams,
    });
    return new Response(verified.error || "Unauthorized", { status: 401 });
  }

  const vp = verified.verifiedPayment;

  // Bind per-order callback signature strictly to the verified FaucetPay orderId
  if (queryOrderId && !constantTimeCompare(queryOrderId, vp.orderId)) {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "faucetpay",
      endpoint: "faucetpay-webhook",
      signature_valid: false,
      verification_error: "ORDER_ID_CALLBACK_MISMATCH",
      http_status: 401,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: { queryOrderId, verifiedOrderId: vp.orderId },
    });
    return new Response("Order ID mismatch", { status: 401 });
  }

  await supabaseAdmin.from("webhook_logs").insert({
    provider: "faucetpay",
    endpoint: "faucetpay-webhook",
    signature_valid: true,
    http_status: 200,
    payload_hash: payloadHash,
    ip_address: clientIp,
    raw_payload: vp.raw,
  });

  try {
    const { data: invoice } = await supabaseAdmin
      .from("deposit_invoices")
      .select("*, advertiser:advertisers(id, telegram_id)")
      .eq("external_order_id", vp.orderId)
      .eq("provider", "faucetpay")
      .maybeSingle();

    if (!invoice) {
      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        provider: "faucetpay",
        discrepancy_type: "verification_failed",
        policy_action: "orphan_faucetpay_callback",
        notes: `Verified token=${token.slice(0, 12)} orderId=${vp.orderId} did not match any deposit_invoices row.`,
      });
      return new Response(JSON.stringify({ ok: true, ignored: "unknown_invoice" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const advObj = Array.isArray(invoice.advertiser) ? invoice.advertiser[0] : invoice.advertiser;
    const advTelegramId = Number(advObj?.telegram_id || 0);

    const eventKey = `fp_${vp.transactionId}_${vp.status}`;
    const { error: evErr } = await supabaseAdmin.from("payment_events").insert({
      invoice_id: invoice.id,
      advertiser_id: invoice.advertiser_id,
      provider: "faucetpay",
      external_event_key: eventKey,
      provider_payment_id: vp.transactionId,
      event_status: vp.status,
      amount_usd: vp.amountUsd,
      asset: vp.currency2,
      network: "FaucetPay",
      raw_payload: vp.raw,
    });

    if (evErr && (evErr as any).code === "23505") {
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (vp.currency1 !== "USD") {
      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        invoice_id: invoice.id,
        advertiser_id: invoice.advertiser_id,
        provider: "faucetpay",
        discrepancy_type: "asset_mismatch",
        expected_usd: invoice.expected_amount_usd,
        received_usd: vp.amountUsd,
        policy_action: "held_fiat_currency_mismatch",
        notes: `Expected currency1=USD but FaucetPay returned ${vp.currency1}.`,
      });
      return new Response(JSON.stringify({ ok: true, held: "currency_mismatch" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const cfg = await loadAdvertiserRuntimeConfig(supabaseAdmin);
    const evaluation = evaluateDepositPolicy({
      providerStatus: vp.status === "paid" || vp.status === "completed" ? "finished" : vp.status,
      expectedUsd: Number(invoice.expected_amount_usd),
      receivedUsd: vp.amountUsd,
      expectedAsset: invoice.expected_asset,
      receivedAsset: vp.currency2,
      underpaymentTolerancePercent: cfg.underpayment_tolerance_percent,
      autoCreditOverpayments: cfg.auto_credit_overpayments,
      maxDepositUsd: cfg.max_deposit_usd,
    });

    if (evaluation.action === "credit") {
      const { data: creditRes, error: creditErr } = await supabaseAdmin.rpc("credit_advertiser_deposit_atomic", {
        p_invoice_id: invoice.id,
        p_credit_usd: evaluation.creditUsd,
        p_received_usd: vp.amountUsd,
        p_received_crypto: vp.amountCrypto,
        p_provider_payment_id: vp.transactionId,
        p_tx_hash: vp.transactionId,
        p_final_status: evaluation.finalStatus,
        p_provider_payload: vp.raw,
      });
      if (creditErr) throw creditErr;

      if (evaluation.discrepancy && !creditRes?.already_credited) {
        await supabaseAdmin.from("payment_reconciliation_logs").insert({
          invoice_id: invoice.id,
          advertiser_id: invoice.advertiser_id,
          provider: "faucetpay",
          discrepancy_type: evaluation.discrepancy.type,
          expected_usd: invoice.expected_amount_usd,
          received_usd: vp.amountUsd,
          credited_usd: evaluation.creditUsd,
          policy_action: evaluation.discrepancy.policyAction,
          notes: evaluation.discrepancy.notes,
          resolved: true,
        });
      }

      if (!creditRes?.already_credited && advTelegramId > 0) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: advTelegramId,
          advertiserId: invoice.advertiser_id,
          eventKey: "deposit_credited",
          referenceId: invoice.id,
          text: [
            "✅ <b>Deposit Confirmed &amp; Credited!</b>",
            "",
            `💳 Provider: <b>FaucetPay Merchant</b>`,
            `💎 Asset: <b>${escapeHtml(vp.currency2)} (FaucetPay)</b>`,
            `💰 Credited: <b>${escapeHtml(formatMoneyWithCoins(evaluation.creditUsd))}</b>`,
            `💼 Available Balance: <b>${escapeHtml(formatMoneyWithCoins(creditRes?.available_balance ?? evaluation.creditUsd))}</b>`,
          ].join("\n"),
        });
      }

      return new Response(JSON.stringify({ ok: true, credited: !creditRes?.already_credited }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (evaluation.action === "hold_review") {
      await supabaseAdmin
        .from("deposit_invoices")
        .update({
          status: evaluation.nextStatus,
          external_payment_id: vp.transactionId,
          received_amount_usd: vp.amountUsd,
          received_amount_crypto: vp.amountCrypto,
          provider_payload: vp.raw,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id)
        .eq("is_credited", false);

      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        invoice_id: invoice.id,
        advertiser_id: invoice.advertiser_id,
        provider: "faucetpay",
        discrepancy_type: evaluation.discrepancy.type,
        expected_usd: invoice.expected_amount_usd,
        received_usd: vp.amountUsd,
        credited_usd: 0,
        policy_action: evaluation.discrepancy.policyAction,
        notes: evaluation.discrepancy.notes,
        resolved: false,
      });

      await logAuditEvent({
        actorId: invoice.advertiser_id,
        actorType: "payment",
        action: `faucetpay_${evaluation.discrepancy.type}`,
        targetType: "deposit_invoice",
        targetId: invoice.id,
        details: { expectedUsd: invoice.expected_amount_usd, receivedUsd: vp.amountUsd, notes: evaluation.discrepancy.notes },
        ipAddress: clientIp,
      });

      if (advTelegramId > 0) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: advTelegramId,
          advertiserId: invoice.advertiser_id,
          eventKey: "deposit_held_review",
          referenceId: invoice.id,
          text: `⚠️ FaucetPay deposit <code>${escapeHtml(invoice.external_order_id)}</code> ($${vp.amountUsd.toFixed(2)}) requires review (${escapeHtml(evaluation.discrepancy.type)}). Contact ${escapeHtml(cfg.support_handle)}.`,
        });
      }
      return new Response(JSON.stringify({ ok: true, held: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (evaluation.action === "reverse") {
      await supabaseAdmin.rpc("handle_advertiser_deposit_reversal_atomic", {
        p_invoice_id: invoice.id,
        p_reversal_status: evaluation.reversalStatus,
        p_reason: `FaucetPay callback status=${vp.status}`,
      });
      return new Response(JSON.stringify({ ok: true, reversed: evaluation.reversalStatus }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true, status: evaluation.nextStatus }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("[FAUCETPAY_WEBHOOK_ERR]", err?.message || err);
    return new Response("Internal Error", { status: 500 });
  }
});
