// supabase/functions/nowpayments-webhook/index.ts
// Verified NOWPayments IPN Webhook Endpoint
// Security: HMAC-SHA512 over recursively key-sorted JSON (`x-nowpayments-sig`),
// constant-time signature verification, fail-closed missing secret, duplicate event
// protection, asset/network validation, and atomic deposit crediting.

import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { cleanSecret, loadAdvertiserRuntimeConfig } from "../_shared/advertiser/auth-and-state.ts";
import { escapeHtml, formatMoneyWithCoins, sendLoggedAdvertiserMessage } from "../_shared/advertiser/bot-ui.ts";
import { evaluateDepositPolicy, verifyNowPaymentsIpnSignature } from "../_shared/advertiser/payments.ts";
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

  const rate = await checkDistributedRateLimit(supabaseAdmin, `nowpay_ipn_${clientIp}`, 90, 60);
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
  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawText);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("Payload must be JSON object");
    }
  } catch {
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "nowpayments",
      endpoint: "nowpayments-webhook",
      signature_valid: false,
      verification_error: "MALFORMED_JSON_PAYLOAD",
      http_status: 400,
      payload_hash: payloadHash,
      ip_address: clientIp,
      raw_payload: { preview: rawText.slice(0, 300) },
    });
    return new Response("Invalid JSON", { status: 400 });
  }

  const ipnSecret = cleanSecret("NOWPAYMENTS_IPN_SECRET");
  const sigHeader = req.headers.get("x-nowpayments-sig");
  const sigCheck = await verifyNowPaymentsIpnSignature(payload, sigHeader, ipnSecret);

  if (!sigCheck.valid) {
    const status = sigCheck.reason === "NOWPAYMENTS_IPN_SECRET_NOT_CONFIGURED" ? 500 : 401;
    await supabaseAdmin.from("webhook_logs").insert({
      provider: "nowpayments",
      endpoint: "nowpayments-webhook",
      signature_valid: false,
      verification_error: sigCheck.reason || "INVALID_SIGNATURE",
      http_status: status,
      payload_hash: payloadHash,
      ip_address: clientIp,
      headers_redacted: { has_sig: Boolean(sigHeader) },
      raw_payload: payload,
    });
    return new Response(sigCheck.reason || "Unauthorized", { status });
  }

  await supabaseAdmin.from("webhook_logs").insert({
    provider: "nowpayments",
    endpoint: "nowpayments-webhook",
    signature_valid: true,
    http_status: 200,
    payload_hash: payloadHash,
    ip_address: clientIp,
    headers_redacted: { has_sig: true },
    raw_payload: payload,
  });

  try {
    const paymentId = String(payload.payment_id || "").trim();
    const orderId = String(payload.order_id || "").trim();
    const providerStatus = String(payload.payment_status || "").trim().toLowerCase();
    const payCurrency = String(payload.pay_currency || "").trim().toLowerCase();
    const rawActuallyPaid = Number(payload.actually_paid ?? 0);
    const actuallyPaid = Number.isFinite(rawActuallyPaid) && rawActuallyPaid >= 0 ? rawActuallyPaid : NaN;
    const txHash = payload.payin_hash ? String(payload.payin_hash).trim().slice(0, 160) : null;

    if (!paymentId && !orderId) {
      return new Response(JSON.stringify({ ok: false, error: "Missing payment_id and order_id" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Lookup matching deposit_invoice by order_id or provider payment_id
    let invoice: any = null;
    if (orderId) {
      const { data } = await supabaseAdmin
        .from("deposit_invoices")
        .select("*, advertiser:advertisers(id, telegram_id)")
        .eq("external_order_id", orderId)
        .eq("provider", "nowpayments")
        .maybeSingle();
      invoice = data;
    }
    if (!invoice && paymentId) {
      const { data } = await supabaseAdmin
        .from("deposit_invoices")
        .select("*, advertiser:advertisers(id, telegram_id)")
        .eq("external_payment_id", paymentId)
        .eq("provider", "nowpayments")
        .maybeSingle();
      invoice = data;
    }

    if (!invoice) {
      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        provider: "nowpayments",
        discrepancy_type: "verification_failed",
        policy_action: "orphan_webhook_ignored",
        notes: `No matching deposit_invoices row for order_id=${orderId} payment_id=${paymentId}`,
      });
      return new Response(JSON.stringify({ ok: true, ignored: "unknown_invoice" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const advObj = Array.isArray(invoice.advertiser) ? invoice.advertiser[0] : invoice.advertiser;
    const advTelegramId = Number(advObj?.telegram_id || 0);

    // Event idempotency record
    const eventKey = `nowpay_${paymentId || invoice.id}_${providerStatus}_${actuallyPaid}_${payloadHash.slice(0, 12)}`;
    const { error: evErr } = await supabaseAdmin.from("payment_events").insert({
      invoice_id: invoice.id,
      advertiser_id: invoice.advertiser_id,
      provider: "nowpayments",
      external_event_key: eventKey,
      provider_payment_id: paymentId || null,
      event_status: providerStatus || "unknown",
      amount_usd: Number(payload.outcome_amount || payload.price_amount || 0),
      asset: payCurrency || invoice.expected_asset,
      network: invoice.expected_network,
      raw_payload: payload,
    });

    if (evErr && (evErr as any).code === "23505") {
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Strict pay_currency/network match validation
    const expectedCode = String(invoice.pay_currency_code || "").toLowerCase();
    if (expectedCode && (!payCurrency || payCurrency !== expectedCode)) {
      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        invoice_id: invoice.id,
        advertiser_id: invoice.advertiser_id,
        provider: "nowpayments",
        discrepancy_type: "network_mismatch",
        expected_usd: invoice.expected_amount_usd,
        received_usd: Number(payload.outcome_amount || 0),
        policy_action: "held_network_mismatch",
        notes: `Expected ${expectedCode} (${invoice.expected_asset} ${invoice.expected_network}) but IPN sent ${payCurrency || "(missing)"}.`,
      });
      await supabaseAdmin
        .from("deposit_invoices")
        .update({ status: "partially_paid", provider_payload: payload, updated_at: new Date().toISOString() })
        .eq("id", invoice.id)
        .eq("is_credited", false);
      return new Response(JSON.stringify({ ok: true, held: "network_mismatch" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Compute authoritative received USD strictly against stored DB invoice terms
    const expectedUsd = Number(invoice.expected_amount_usd || 0);
    const expectedCrypto = Number(invoice.pay_amount || 0);
    const outcomeAmt = Number(payload.outcome_amount);
    let receivedUsd = 0;
    if (!Number.isFinite(actuallyPaid)) {
      receivedUsd = NaN;
    } else if (String(payload.outcome_currency || "").toLowerCase() === "usd" && Number.isFinite(outcomeAmt) && outcomeAmt > 0) {
      receivedUsd = outcomeAmt;
    } else if (actuallyPaid > 0 && expectedCrypto > 0) {
      receivedUsd = Math.round((expectedUsd * (actuallyPaid / expectedCrypto)) * 10000) / 10000;
    } else if (actuallyPaid > 0 && ["USDT", "USDC"].includes(String(invoice.expected_asset || "").toUpperCase())) {
      receivedUsd = Math.round(actuallyPaid * 10000) / 10000;
    }

    const cfg = await loadAdvertiserRuntimeConfig(supabaseAdmin);
    const evaluation = evaluateDepositPolicy({
      providerStatus,
      expectedUsd,
      receivedUsd,
      expectedAsset: invoice.expected_asset,
      receivedAsset: payCurrency ? payCurrency.toUpperCase() : invoice.expected_asset,
      underpaymentTolerancePercent: cfg.underpayment_tolerance_percent,
      autoCreditOverpayments: cfg.auto_credit_overpayments,
      maxDepositUsd: cfg.max_deposit_usd,
    });

    if (evaluation.action === "credit") {
      const { data: creditRes, error: creditErr } = await supabaseAdmin.rpc("credit_advertiser_deposit_atomic", {
        p_invoice_id: invoice.id,
        p_credit_usd: evaluation.creditUsd,
        p_received_usd: receivedUsd || evaluation.creditUsd,
        p_received_crypto: actuallyPaid || expectedCrypto,
        p_provider_payment_id: paymentId || invoice.external_payment_id,
        p_tx_hash: txHash,
        p_final_status: evaluation.finalStatus,
        p_provider_payload: payload,
      });
      if (creditErr) throw creditErr;

      if (evaluation.discrepancy && !creditRes?.already_credited) {
        await supabaseAdmin.from("payment_reconciliation_logs").insert({
          invoice_id: invoice.id,
          advertiser_id: invoice.advertiser_id,
          provider: "nowpayments",
          discrepancy_type: evaluation.discrepancy.type,
          expected_usd: expectedUsd,
          received_usd: receivedUsd,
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
            `💳 Provider: <b>NOWPayments</b>`,
            `💎 Asset: <b>${escapeHtml(invoice.expected_asset)} (${escapeHtml(invoice.expected_network)})</b>`,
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
      const safeReceivedUsd = Number.isFinite(receivedUsd) ? receivedUsd : 0;
      await supabaseAdmin
        .from("deposit_invoices")
        .update({
          status: evaluation.nextStatus,
          received_amount_usd: safeReceivedUsd,
          received_amount_crypto: Number.isFinite(actuallyPaid) && actuallyPaid > 0 ? actuallyPaid : null,
          tx_hash: txHash || invoice.tx_hash,
          provider_payload: payload,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id)
        .eq("is_credited", false);

      await supabaseAdmin.from("payment_reconciliation_logs").insert({
        invoice_id: invoice.id,
        advertiser_id: invoice.advertiser_id,
        provider: "nowpayments",
        discrepancy_type: evaluation.discrepancy.type,
        expected_usd: expectedUsd,
        received_usd: receivedUsd,
        credited_usd: 0,
        policy_action: evaluation.discrepancy.policyAction,
        notes: evaluation.discrepancy.notes,
        resolved: false,
      });

      await logAuditEvent({
        actorId: invoice.advertiser_id,
        actorType: "payment",
        action: `deposit_${evaluation.discrepancy.type}`,
        targetType: "deposit_invoice",
        targetId: invoice.id,
        details: { expectedUsd, receivedUsd, notes: evaluation.discrepancy.notes },
        ipAddress: clientIp,
      });

      if (advTelegramId > 0 && !invoice.is_credited) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: advTelegramId,
          advertiserId: invoice.advertiser_id,
          eventKey: "deposit_held_review",
          referenceId: invoice.id,
          text: [
            "⚠️ <b>Deposit Requires Verification</b>",
            "",
            `Your NOWPayments transfer for invoice <code>${escapeHtml(invoice.external_order_id)}</code> did not match the expected amount/asset and is held for reconciliation.`,
            `Expected: <b>$${expectedUsd.toFixed(2)}</b>`,
            `Received: <b>$${receivedUsd.toFixed(4)}</b>`,
            "",
            `Please contact ${escapeHtml(cfg.support_handle)} with your Order ID if you need assistance.`,
          ].join("\n"),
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
        p_reason: `NOWPayments IPN status=${providerStatus}`,
      });
      if (advTelegramId > 0) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: advTelegramId,
          advertiserId: invoice.advertiser_id,
          eventKey: `deposit_${evaluation.reversalStatus}`,
          referenceId: invoice.id,
          text: `⚠️ Deposit invoice <code>${escapeHtml(invoice.external_order_id)}</code> was marked <b>${escapeHtml(evaluation.reversalStatus.toUpperCase())}</b> by NOWPayments.`,
        });
      }
      return new Response(JSON.stringify({ ok: true, reversed: evaluation.reversalStatus }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Pending / Expired / Failed non-credit status updates
    if (!invoice.is_credited) {
      await supabaseAdmin
        .from("deposit_invoices")
        .update({
          status: evaluation.nextStatus,
          external_payment_id: paymentId || invoice.external_payment_id,
          tx_hash: txHash || invoice.tx_hash,
          provider_payload: payload,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id);

      if ((evaluation.nextStatus === "expired" || evaluation.nextStatus === "failed") && advTelegramId > 0 && invoice.status !== evaluation.nextStatus) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: advTelegramId,
          advertiserId: invoice.advertiser_id,
          eventKey: `deposit_${evaluation.nextStatus}`,
          referenceId: invoice.id,
          text: `ℹ️ Deposit invoice <code>${escapeHtml(invoice.external_order_id)}</code> is now <b>${escapeHtml(evaluation.nextStatus.toUpperCase())}</b> and was not credited.`,
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, status: evaluation.nextStatus }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("[NOWPAYMENTS_WEBHOOK_ERR]", err?.message || err);
    return new Response("Internal Error", { status: 500 });
  }
});
