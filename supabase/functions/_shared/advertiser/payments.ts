// supabase/functions/_shared/advertiser/payments.ts
// Real NOWPayments & FaucetPay Merchant API integrations, dynamic currency/network
// discovery, HMAC-SHA512 webhook verification, server-to-server FaucetPay payment
// verification, and deterministic deposit reconciliation policy.

import { constantTimeCompare } from "../telegram-verification.ts";
import { cleanSecret } from "./auth-and-state.ts";

export type PaymentProviderKey = "nowpayments" | "faucetpay";

export interface NetworkOption {
  asset: string;
  network: string;
  providerCode: string;
  label: string;
}

export const NOWPAYMENTS_CANDIDATE_NETWORKS: NetworkOption[] = [
  { asset: "USDT", network: "TRC20", providerCode: "usdttrc20", label: "USDT (TRC20 - Tron)" },
  { asset: "USDT", network: "BEP20", providerCode: "usdtbsc", label: "USDT (BEP20 - BSC)" },
  { asset: "USDT", network: "ERC20", providerCode: "usdterc20", label: "USDT (ERC20 - Ethereum)" },
  { asset: "USDT", network: "Polygon", providerCode: "usdtmatic", label: "USDT (Polygon)" },
  { asset: "USDT", network: "Solana", providerCode: "usdtsol", label: "USDT (Solana)" },
  { asset: "USDT", network: "Arbitrum", providerCode: "usdtarb", label: "USDT (Arbitrum)" },
  { asset: "USDT", network: "Base", providerCode: "usdtbase", label: "USDT (Base)" },
  { asset: "USDC", network: "BEP20", providerCode: "usdcbsc", label: "USDC (BEP20 - BSC)" },
  { asset: "USDC", network: "ERC20", providerCode: "usdcerc20", label: "USDC (ERC20 - Ethereum)" },
  { asset: "USDC", network: "Polygon", providerCode: "usdcmatic", label: "USDC (Polygon)" },
  { asset: "USDC", network: "Solana", providerCode: "usdcsol", label: "USDC (Solana)" },
  { asset: "USDC", network: "Base", providerCode: "usdcbase", label: "USDC (Base)" },
  { asset: "USDC", network: "Arbitrum", providerCode: "usdcarb", label: "USDC (Arbitrum)" },
  { asset: "USDC", network: "TRC20", providerCode: "usdctrc20", label: "USDC (TRC20 - Tron)" },
];

export const FAUCETPAY_CANDIDATE_ASSETS: NetworkOption[] = [
  { asset: "USDT", network: "FaucetPay", providerCode: "USDT", label: "USDT (FaucetPay Instant)" },
  { asset: "USDC", network: "FaucetPay", providerCode: "USDC", label: "USDC (FaucetPay Instant)" },
  { asset: "TRX", network: "FaucetPay", providerCode: "TRX", label: "TRX (FaucetPay Instant)" },
  { asset: "LTC", network: "FaucetPay", providerCode: "LTC", label: "LTC (FaucetPay Instant)" },
  { asset: "BNB", network: "FaucetPay", providerCode: "BNB", label: "BNB (FaucetPay Instant)" },
  { asset: "DOGE", network: "FaucetPay", providerCode: "DOGE", label: "DOGE (FaucetPay Instant)" },
  { asset: "BTC", network: "FaucetPay", providerCode: "BTC", label: "BTC (FaucetPay Instant)" },
  { asset: "ETH", network: "FaucetPay", providerCode: "ETH", label: "ETH (FaucetPay Instant)" },
  { asset: "SOL", network: "FaucetPay", providerCode: "SOL", label: "SOL (FaucetPay Instant)" },
  { asset: "MATIC", network: "FaucetPay", providerCode: "MATIC", label: "MATIC (FaucetPay Instant)" },
];

export function sortObjectRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectRecursively(item));
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = sortObjectRecursively(obj[key]);
    }
    return sorted;
  }
  return value;
}

export async function hmacSha512Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Computes a one-way per-order HMAC-SHA256 callback token so FaucetPay checkout
 * callback URLs never expose the global FAUCETPAY_IPN_SECRET in plaintext.
 */
export async function createFaucetPayCallbackSignature(
  orderId: string,
  ipnSecret = cleanSecret("FAUCETPAY_IPN_SECRET")
): Promise<string> {
  const cleanOrder = String(orderId || "").trim();
  if (!cleanOrder || !ipnSecret) return "";
  return await hmacSha256Hex(ipnSecret, `faucetpay_cb:${cleanOrder}`);
}

export async function verifyFaucetPayCallbackSignature(
  orderId: string,
  signature: string | null | undefined,
  ipnSecret = cleanSecret("FAUCETPAY_IPN_SECRET")
): Promise<boolean> {
  const cleanOrder = String(orderId || "").trim();
  const cleanSig = String(signature || "").trim().toLowerCase();
  if (!cleanOrder || !ipnSecret || !/^[a-f0-9]{64}$/.test(cleanSig)) {
    return false;
  }
  const expected = await hmacSha256Hex(ipnSecret, `faucetpay_cb:${cleanOrder}`);
  return constantTimeCompare(expected.toLowerCase(), cleanSig);
}

export function redactWebhookPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload || {})) {
    if (/(secret|token|signature|cb_sig|api_key|apikey|password|authorization)/i.test(key)) {
      redacted[key] = "[REDACTED]";
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

/**
 * Verifies NOWPayments IPN `x-nowpayments-sig` header in constant time using
 * HMAC-SHA512 over the recursively key-sorted JSON payload.
 */
export async function verifyNowPaymentsIpnSignature(
  payload: Record<string, unknown>,
  signatureHeader: string | null,
  ipnSecret = cleanSecret("NOWPAYMENTS_IPN_SECRET")
): Promise<{ valid: boolean; reason?: string }> {
  if (!ipnSecret) {
    return { valid: false, reason: "NOWPAYMENTS_IPN_SECRET_NOT_CONFIGURED" };
  }
  if (!signatureHeader || !/^[a-f0-9]{128}$/i.test(signatureHeader.trim())) {
    return { valid: false, reason: "MISSING_OR_MALFORMED_SIGNATURE" };
  }
  const canonicalPayload = JSON.stringify(sortObjectRecursively(payload));
  const computed = await hmacSha512Hex(ipnSecret, canonicalPayload);
  const ok = constantTimeCompare(computed.toLowerCase(), signatureHeader.trim().toLowerCase());
  return ok ? { valid: true } : { valid: false, reason: "INVALID_HMAC_SHA512_SIGNATURE" };
}

export function getNowPaymentsBaseUrl(): string {
  const raw = cleanSecret("NOWPAYMENTS_API_URL") || "https://api.nowpayments.io";
  return raw.replace(/\/$/, "");
}

export function isNowPaymentsConfigured(): boolean {
  return Boolean(cleanSecret("NOWPAYMENTS_API_KEY") && cleanSecret("NOWPAYMENTS_IPN_SECRET"));
}

export function isFaucetPayConfigured(): boolean {
  return Boolean(cleanSecret("FAUCETPAY_MERCHANT_USERNAME"));
}

/**
 * Dynamically fetches verified enabled currencies from the configured NOWPayments
 * merchant account and intersects them with Payvora's supported USDT/USDC networks.
 */
export async function fetchSupportedNowPaymentsNetworks(): Promise<{
  ok: boolean;
  networks: NetworkOption[];
  error?: string;
}> {
  const apiKey = cleanSecret("NOWPAYMENTS_API_KEY");
  if (!apiKey) {
    return { ok: false, networks: [], error: "NOWPayments API key is not configured yet." };
  }

  const baseUrl = getNowPaymentsBaseUrl();
  try {
    // Prefer merchant-specific enabled coins first; fall back to full currencies endpoint if needed
    let codes: string[] = [];
    const merchantRes = await fetch(`${baseUrl}/v1/merchant/coins`, {
      headers: { "x-api-key": apiKey },
      signal: AbortSignal.timeout(7000),
    });
    if (merchantRes.ok) {
      const mj = await merchantRes.json().catch(() => null);
      if (Array.isArray(mj?.selectedCurrencies)) {
        codes = mj.selectedCurrencies.map((c: unknown) => String(c).toLowerCase());
      } else if (Array.isArray(mj?.currencies)) {
        codes = mj.currencies.map((c: unknown) => String(c).toLowerCase());
      }
    }

    if (codes.length === 0) {
      const curRes = await fetch(`${baseUrl}/v1/currencies`, {
        headers: { "x-api-key": apiKey },
        signal: AbortSignal.timeout(7000),
      });
      if (!curRes.ok) {
        return { ok: false, networks: [], error: `NOWPayments API returned HTTP ${curRes.status}` };
      }
      const cj = await curRes.json().catch(() => null);
      if (Array.isArray(cj?.currencies)) {
        codes = cj.currencies.map((c: unknown) => String(c).toLowerCase());
      }
    }

    const enabledSet = new Set(codes);
    const verified = NOWPAYMENTS_CANDIDATE_NETWORKS.filter((opt) =>
      enabledSet.has(opt.providerCode.toLowerCase())
    );

    if (verified.length === 0) {
      return {
        ok: false,
        networks: [],
        error: "No supported USDT/USDC networks are currently enabled on your NOWPayments account.",
      };
    }

    return { ok: true, networks: verified };
  } catch (err: any) {
    return {
      ok: false,
      networks: [],
      error: `Unable to reach NOWPayments API: ${err?.message || "network error"}`,
    };
  }
}

export async function fetchSupportedFaucetPayAssets(): Promise<{
  ok: boolean;
  assets: NetworkOption[];
  error?: string;
}> {
  const merchantUsername = cleanSecret("FAUCETPAY_MERCHANT_USERNAME");
  if (!merchantUsername) {
    return {
      ok: false,
      assets: [],
      error: "FaucetPay Merchant credentials (FAUCETPAY_MERCHANT_USERNAME) are not configured.",
    };
  }

  // If FAUCETPAY_MERCHANT_API_KEY is set, verify active FaucetPay API access dynamically via /api/v1/getbalance or /api/v1/currencies
  const apiKey = cleanSecret("FAUCETPAY_MERCHANT_API_KEY");
  const envAllowedRaw = cleanSecret("FAUCETPAY_SUPPORTED_ASSETS");
  const envAllowed = envAllowedRaw
    ? new Set(envAllowedRaw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
    : null;

  if (apiKey) {
    try {
      const form = new URLSearchParams({ api_key: apiKey });
      const res = await fetch("https://faucetpay.io/api/v1/currencies", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(7000),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.status === 200 && Array.isArray(json.currencies)) {
        const liveSet = new Set(json.currencies.map((c: unknown) => String(c).toUpperCase()));
        const filtered = FAUCETPAY_CANDIDATE_ASSETS.filter(
          (a) => liveSet.has(a.providerCode.toUpperCase()) && (!envAllowed || envAllowed.has(a.providerCode.toUpperCase()))
        );
        if (filtered.length > 0) return { ok: true, assets: filtered };
      }
    } catch {
      // Fall back to configured asset subset if currency listing is unavailable
    }
  }

  const configured = envAllowed
    ? FAUCETPAY_CANDIDATE_ASSETS.filter((a) => envAllowed.has(a.providerCode.toUpperCase()))
    : FAUCETPAY_CANDIDATE_ASSETS.filter((a) => ["USDT", "USDC", "TRX", "LTC", "BNB"].includes(a.providerCode));

  return { ok: true, assets: configured };
}

async function fetchRawMinAmountInfo(
  url: string,
  apiKey: string
): Promise<{ minCrypto: number; fiatUsd: number } | null> {
  try {
    const res = await fetch(url, {
      headers: { "x-api-key": apiKey },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const fiatUsd = Number(json?.fiat_equivalent || 0);
    const minCrypto = Number(json?.min_amount || 0);
    if (!Number.isFinite(fiatUsd) || fiatUsd <= 0) return null;
    return {
      minCrypto: Number.isFinite(minCrypto) && minCrypto > 0 ? minCrypto : 0,
      fiatUsd,
    };
  } catch {
    return null;
  }
}

export async function fetchNowPaymentsEstimatedCrypto(
  amountUsd: number,
  payCurrencyCode: string
): Promise<number | null> {
  const apiKey = cleanSecret("NOWPAYMENTS_API_KEY");
  const code = String(payCurrencyCode || "").trim().toLowerCase();
  if (!apiKey || !code || !Number.isFinite(amountUsd) || amountUsd <= 0) return null;

  const baseUrl = getNowPaymentsBaseUrl();
  try {
    const estRes = await fetch(
      `${baseUrl}/v1/estimate?amount=${encodeURIComponent(amountUsd.toFixed(2))}&currency_from=usd&currency_to=${encodeURIComponent(code)}`,
      { headers: { "x-api-key": apiKey }, signal: AbortSignal.timeout(3500) }
    );
    if (!estRes.ok) return null;
    const estJson = await estRes.json().catch(() => null);
    const estAmount = Number(estJson?.estimated_amount || 0);
    return Number.isFinite(estAmount) && estAmount > 0 ? estAmount : null;
  } catch {
    return null;
  }
}

/**
 * Queries NOWPayments /v1/min-amount (both default payout pair and USD pair)
 * plus /v1/estimate when available, adding conversion-spread headroom so the
 * resulting USD minimum converts cleanly above NOWPayments' strict crypto minimal.
 */
export async function fetchNowPaymentsMinDepositUsd(
  payCurrencyCode: string
): Promise<number | null> {
  const apiKey = cleanSecret("NOWPAYMENTS_API_KEY");
  const code = String(payCurrencyCode || "").trim().toLowerCase();
  if (!apiKey || !code) return null;

  const baseUrl = getNowPaymentsBaseUrl();
  const [usdPair, defaultPair] = await Promise.all([
    fetchRawMinAmountInfo(
      `${baseUrl}/v1/min-amount?currency_from=${encodeURIComponent(code)}&currency_to=usd&fiat_equivalent=usd`,
      apiKey
    ),
    fetchRawMinAmountInfo(
      `${baseUrl}/v1/min-amount?currency_from=${encodeURIComponent(code)}&fiat_equivalent=usd`,
      apiKey
    ),
  ]);

  const candidates = [usdPair, defaultPair].filter(
    (x): x is { minCrypto: number; fiatUsd: number } => Boolean(x)
  );
  if (candidates.length === 0) return null;

  const maxFiatUsd = Math.max(...candidates.map((c) => c.fiatUsd));
  const maxMinCrypto = Math.max(...candidates.map((c) => c.minCrypto));
  const baseUsd = Math.ceil(maxFiatUsd * 100) / 100;

  // Verify live USD -> crypto conversion covers min_amount plus a 1.5% spread/slippage cushion
  const estCrypto = await fetchNowPaymentsEstimatedCrypto(baseUsd, code);
  if (estCrypto !== null && estCrypto > 0) {
    const targetCrypto = maxMinCrypto > 0 ? maxMinCrypto * 1.015 : estCrypto * 1.015;
    if (estCrypto < targetCrypto) {
      const scaledUsd = Math.ceil((baseUsd * (targetCrypto / estCrypto)) * 100) / 100;
      return Math.max(baseUsd, scaledUsd);
    }
  }

  return baseUsd;
}

export async function createNowPaymentsDeposit(params: {
  amountUsd: number;
  payCurrencyCode: string;
  orderId: string;
  description: string;
  ipnCallbackUrl: string;
}): Promise<{
  ok: boolean;
  paymentId?: string;
  payAddress?: string;
  payAmount?: number;
  checkoutUrl?: string;
  expiresAt?: string;
  suggestedMinUsd?: number;
  rawPayload?: Record<string, unknown>;
  error?: string;
}> {
  const apiKey = cleanSecret("NOWPAYMENTS_API_KEY");
  if (!apiKey) {
    return { ok: false, error: "NOWPayments API key is not configured." };
  }

  const baseUrl = getNowPaymentsBaseUrl();

  // Check provider minimum amount for selected pay currency
  const minUsd = await fetchNowPaymentsMinDepositUsd(params.payCurrencyCode);
  if (minUsd !== null && params.amountUsd < minUsd) {
    return {
      ok: false,
      suggestedMinUsd: minUsd,
      error: `Minimum amount for ${params.payCurrencyCode.toUpperCase()} is $${minUsd.toFixed(2)}.`,
    };
  }

  try {
    const payRes = await fetch(`${baseUrl}/v1/payment`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        price_amount: params.amountUsd,
        price_currency: "usd",
        pay_currency: params.payCurrencyCode.toLowerCase(),
        order_id: params.orderId,
        order_description: params.description.slice(0, 200),
        ipn_callback_url: params.ipnCallbackUrl,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await payRes.json().catch(() => ({}));
    if (!payRes.ok || !data?.payment_id || !data?.pay_address) {
      const rawErrMsg = String(data?.message || `NOWPayments rejected invoice (HTTP ${payRes.status})`);
      const isMinimalErr =
        /less than minimal|AMOUNT_MINIMAL_ERROR/i.test(rawErrMsg) ||
        /AMOUNT_MINIMAL_ERROR/i.test(String(data?.code || ""));

      if (isMinimalErr) {
        const freshMinUsd = await fetchNowPaymentsMinDepositUsd(params.payCurrencyCode);
        const steppedMin = Math.ceil(
          Math.max(freshMinUsd || 0, params.amountUsd * 1.02, params.amountUsd + 0.15) * 100
        ) / 100;
        return {
          ok: false,
          suggestedMinUsd: steppedMin,
          error: `Network minimum for ${params.payCurrencyCode.toUpperCase()} increased slightly ($${params.amountUsd.toFixed(2)} converted below minimal). Please select $${steppedMin.toFixed(2)} or higher.`,
          rawPayload: data,
        };
      }

      return {
        ok: false,
        error: rawErrMsg,
        rawPayload: data,
      };
    }

    return {
      ok: true,
      paymentId: String(data.payment_id),
      payAddress: String(data.pay_address),
      payAmount: Number(data.pay_amount || params.amountUsd),
      expiresAt: data.expiration_estimate_date || data.valid_until || undefined,
      rawPayload: data,
    };
  } catch (err: any) {
    return { ok: false, error: `NOWPayments connection failed: ${err?.message || "timeout"}` };
  }
}

export function buildFaucetPayCheckoutUrl(params: {
  amountUsd: number;
  currencyCode: string;
  orderId: string;
  description: string;
  callbackUrl: string;
}): { ok: boolean; checkoutUrl?: string; error?: string } {
  const merchantUsername = cleanSecret("FAUCETPAY_MERCHANT_USERNAME");
  if (!merchantUsername) {
    return {
      ok: false,
      error: "FaucetPay Merchant checkout is not configured yet (missing FAUCETPAY_MERCHANT_USERNAME).",
    };
  }

  const query = new URLSearchParams({
    merchant_username: merchantUsername,
    item_description: params.description.slice(0, 120),
    amount1: params.amountUsd.toFixed(2),
    currency1: "USD",
    currency2: params.currencyCode.toUpperCase(),
    custom: params.orderId,
    callback_url: params.callbackUrl,
  });

  return {
    ok: true,
    checkoutUrl: `https://faucetpay.io/merchant/webscr?${query.toString()}`,
  };
}

/**
 * Verifies a FaucetPay Merchant IPN token server-to-server via FaucetPay's
 * authoritative payment lookup endpoint. Never credits solely from webhook body.
 */
export async function verifyFaucetPayPaymentToken(token: string): Promise<{
  ok: boolean;
  verifiedPayment?: {
    merchantUsername: string;
    amountUsd: number;
    currency1: string;
    amountCrypto: number;
    currency2: string;
    orderId: string;
    transactionId: string;
    status: string;
    raw: Record<string, unknown>;
  };
  error?: string;
}> {
  const cleanToken = String(token || "").trim();
  if (!cleanToken || !/^[a-zA-Z0-9_-]{8,256}$/.test(cleanToken)) {
    return { ok: false, error: "INVALID_FAUCETPAY_TOKEN" };
  }

  const expectedMerchant = cleanSecret("FAUCETPAY_MERCHANT_USERNAME");
  if (!expectedMerchant) {
    return { ok: false, error: "FAUCETPAY_MERCHANT_USERNAME_NOT_CONFIGURED" };
  }

  try {
    const res = await fetch(`https://faucetpay.io/merchant/get-payment/${encodeURIComponent(cleanToken)}`, {
      method: "GET",
      signal: AbortSignal.timeout(9000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.valid !== true) {
      return { ok: false, error: json?.message || "FAUCETPAY_TOKEN_VERIFICATION_FAILED" };
    }

    const actualMerchant = String(json.merchant_username || "").trim();
    if (!actualMerchant || !constantTimeCompare(actualMerchant.toLowerCase(), expectedMerchant.toLowerCase())) {
      return { ok: false, error: "MERCHANT_USERNAME_MISMATCH" };
    }

    return {
      ok: true,
      verifiedPayment: {
        merchantUsername: actualMerchant,
        amountUsd: Number(json.amount1 || 0),
        currency1: String(json.currency1 || "").toUpperCase(),
        amountCrypto: Number(json.amount2 || 0),
        currency2: String(json.currency2 || "").toUpperCase(),
        orderId: String(json.custom || "").trim(),
        transactionId: String(json.transaction_id || cleanToken).trim(),
        status: String(json.status || "paid").toLowerCase(),
        raw: json,
      },
    };
  } catch (err: any) {
    return { ok: false, error: `FAUCETPAY_API_UNREACHABLE: ${err?.message || "error"}` };
  }
}

export type ReconciliationEvaluation =
  | {
      action: "credit";
      finalStatus: "finished" | "overpaid";
      creditUsd: number;
      discrepancy?: {
        type: "overpayment" | "underpayment";
        policyAction: string;
        notes: string;
      };
    }
  | {
      action: "hold_review";
      nextStatus: "partially_paid";
      discrepancy: {
        type: "underpayment" | "asset_mismatch" | "network_mismatch";
        policyAction: string;
        notes: string;
      };
    }
  | {
      action: "status_only";
      nextStatus: "waiting" | "confirming" | "confirmed" | "sending" | "expired" | "failed";
    }
  | {
      action: "reverse";
      reversalStatus: "refunded" | "chargeback";
    };

/**
 * Deterministic financial reconciliation policy evaluator for verified provider notifications.
 */
export function evaluateDepositPolicy(params: {
  providerStatus: string;
  expectedUsd: number;
  receivedUsd: number;
  expectedAsset: string;
  receivedAsset: string;
  underpaymentTolerancePercent: number;
  autoCreditOverpayments: boolean;
  maxDepositUsd: number;
}): ReconciliationEvaluation {
  const st = params.providerStatus.toLowerCase().trim();

  if (st === "refunded") return { action: "reverse", reversalStatus: "refunded" };
  if (st === "chargeback" || st === "reversed") return { action: "reverse", reversalStatus: "chargeback" };

  if (st === "waiting" || st === "created") return { action: "status_only", nextStatus: "waiting" };
  if (st === "confirming") return { action: "status_only", nextStatus: "confirming" };
  if (st === "confirmed") return { action: "status_only", nextStatus: "confirmed" };
  if (st === "sending") return { action: "status_only", nextStatus: "sending" };
  if (st === "expired") return { action: "status_only", nextStatus: "expired" };
  if (st === "failed" || st === "cancelled") return { action: "status_only", nextStatus: "failed" };

  if (params.expectedAsset && params.receivedAsset) {
    const exp = params.expectedAsset.trim().toUpperCase();
    const rec = params.receivedAsset.trim().toUpperCase();
    const matchesKnownNetworkCode = NOWPAYMENTS_CANDIDATE_NETWORKS.some(
      (n) => n.asset.toUpperCase() === exp && n.providerCode.toUpperCase() === rec
    ) || FAUCETPAY_CANDIDATE_ASSETS.some(
      (n) => n.asset.toUpperCase() === exp && n.providerCode.toUpperCase() === rec
    );
    if (rec !== exp && !matchesKnownNetworkCode) {
      return {
        action: "hold_review",
        nextStatus: "partially_paid",
        discrepancy: {
          type: "asset_mismatch",
          policyAction: "held_asset_mismatch",
          notes: `Expected asset ${exp} but provider reported ${rec}.`,
        },
      };
    }
  }

  if (
    !Number.isFinite(params.expectedUsd) ||
    params.expectedUsd <= 0 ||
    !Number.isFinite(params.receivedUsd) ||
    params.receivedUsd < 0 ||
    !Number.isFinite(params.maxDepositUsd) ||
    params.maxDepositUsd <= 0
  ) {
    return {
      action: "hold_review",
      nextStatus: "partially_paid",
      discrepancy: {
        type: "underpayment",
        policyAction: "held_invalid_amount",
        notes: "Reported or expected USD amount was invalid or non-finite.",
      },
    };
  }

  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  const expected = round4(params.expectedUsd);
  const received = round4(params.receivedUsd);
  const tolPct = Number.isFinite(params.underpaymentTolerancePercent)
    ? params.underpaymentTolerancePercent
    : 0;
  const tolFraction = Math.max(0, Math.min(0.05, tolPct / 100));
  const minAcceptable = round4(expected * (1 - tolFraction));
  const maxBeforeOverpay = round4(expected * (1 + tolFraction));

  if (
    !Number.isFinite(expected) ||
    !Number.isFinite(received) ||
    st === "partially_paid" ||
    received < minAcceptable ||
    received <= 0
  ) {
    return {
      action: "hold_review",
      nextStatus: "partially_paid",
      discrepancy: {
        type: "underpayment",
        policyAction: "held_underpayment_below_tolerance",
        notes: `Received $${received} USD which is below tolerance threshold $${minAcceptable} USD for expected $${expected} USD.`,
      },
    };
  }

  if (st === "finished" || st === "paid" || st === "completed") {
    if (received > maxBeforeOverpay) {
      if (params.autoCreditOverpayments) {
        const safeCredit = Math.min(received, params.maxDepositUsd);
        return {
          action: "credit",
          finalStatus: "overpaid",
          creditUsd: safeCredit,
          discrepancy: {
            type: "overpayment",
            policyAction: "credited_verified_overpayment",
            notes: `Overpaid: expected $${expected} USD, received $${received} USD, credited $${safeCredit} USD.`,
          },
        };
      }
      return {
        action: "credit",
        finalStatus: "overpaid",
        creditUsd: expected,
        discrepancy: {
          type: "overpayment",
          policyAction: "credited_invoice_face_value_excess_flagged",
          notes: `Overpaid: expected $${expected} USD, received $${received} USD; credited expected $${expected} USD pending review.`,
        },
      };
    }

    // Exact or within minor rounding dust tolerance
    const finalCredit = received < expected ? received : expected;
    return {
      action: "credit",
      finalStatus: "finished",
      creditUsd: finalCredit,
    };
  }

  return { action: "status_only", nextStatus: "confirming" };
}
