// supabase/functions/_shared/cpa-postback-parser.ts
// Unified GET query + POST form/JSON parser for generic CPA postbacks (including CPAGrip POST variables).

export interface ParsedCpaPostbackParams {
  rawSubId: string;
  taskIdParam: string;
  rawPayout: string | null;
  payout: number;
  network: string;
  explicitTxId: string;
  offerId: string;
  providedSecret: string;
  secretFromQuery: boolean;
}

function cleanParamValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = String(val).trim();
  if (!str) return "";
  // Reject literal unreplaced network macros such as "{lead_id}" or "[subid]"
  if (/^[\[{][^\]}]+[\]}]$/.test(str)) return "";
  return str;
}

function readEnv(name: string): string {
  if (typeof Deno !== "undefined" && Deno?.env?.get) {
    return (Deno.env.get(name) || "").trim();
  }
  if (typeof process !== "undefined" && process?.env) {
    return (process.env[name] || "").trim();
  }
  return "";
}

/**
 * Resolves the expected postback secret for a CPA network.
 * Prefers network-specific secrets (e.g. `CPA_SECRET_CPAGRIP`, `CPA_SECRET_MYLEAD`)
 * so one leaked network cannot compromise all others, falling back to `CPA_SECRET`
 * only if no per-network secret is configured.
 */
export function resolveExpectedCpaSecret(network: string): {
  secret: string;
  sourceEnv: string | null;
  isPerNetwork: boolean;
} {
  const safeNet = String(network || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "_");
  if (safeNet && safeNet !== "CPA") {
    const perNetworkEnv = `CPA_SECRET_${safeNet}`;
    const perNetworkVal = readEnv(perNetworkEnv);
    if (perNetworkVal) {
      return { secret: perNetworkVal, sourceEnv: perNetworkEnv, isPerNetwork: true };
    }
    if (safeNet === "CPAGRIP") {
      const adapterSecret = readEnv("CPAGRIP_POSTBACK_SECRET");
      if (adapterSecret) {
        return { secret: adapterSecret, sourceEnv: "CPAGRIP_POSTBACK_SECRET", isPerNetwork: true };
      }
    }
  }
  const sharedVal = readEnv("CPA_SECRET");
  if (sharedVal) {
    return { secret: sharedVal, sourceEnv: "CPA_SECRET", isPerNetwork: false };
  }
  return { secret: "", sourceEnv: null, isPerNetwork: false };
}

export function parseOptionalIpAllowlist(envName: string): Set<string> {
  const raw = readEnv(envName);
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((ip) => ip.trim().toLowerCase())
      .filter(Boolean)
  );
}

const BLOCKED_PARAM_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_POSTBACK_BODY_BYTES = 64 * 1024;

function parseStrictPayoutDecimal(raw: string): number {
  if (!raw) return 0;
  // Strip currency markers and thousands commas between digits before strict decimal validation
  const normalized = raw
    .trim()
    .replace(/^(?:USD|EUR|GBP|CAD|AUD|\$|€|£)\s*/i, "")
    .replace(/\s*(?:USD|EUR|GBP|CAD|AUD|\$|€|£)$/i, "")
    .replace(/(\d),(\d{3}(?:[.,]|$))/g, "$1$2")
    .trim();
  if (!/^-?\d+(?:\.\d{1,8})?$/.test(normalized)) {
    return NaN;
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

export async function parseBodyParams(req: Request): Promise<Record<string, string>> {
  if (req.method !== "POST") return {};
  const declaredLen = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_POSTBACK_BODY_BYTES) return {};
  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  let rawText = "";
  try {
    rawText = await req.text();
  } catch {
    return {};
  }
  if (!rawText || !rawText.trim()) return {};
  if (new TextEncoder().encode(rawText).byteLength > MAX_POSTBACK_BODY_BYTES) return {};

  const out: Record<string, string> = {};

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (BLOCKED_PARAM_KEYS.has(k)) continue;
          if (v !== null && v !== undefined && typeof v !== "object") {
            out[k] = String(v);
          }
        }
        return out;
      }
    } catch {
      // Fall through to form parsing below if content-type lied
    }
  }

  // Standard application/x-www-form-urlencoded (CPAGrip, Postback POST forms)
  try {
    const sp = new URLSearchParams(rawText);
    for (const [k, v] of sp.entries()) {
      if (BLOCKED_PARAM_KEYS.has(k)) continue;
      if (!(k in out)) out[k] = v;
    }
  } catch {
    // Ignore malformed bodies cleanly
  }

  return out;
}

export function extractCpaPostbackParams(
  url: URL,
  headers: Headers,
  bodyParams: Record<string, string> = {}
): ParsedCpaPostbackParams {
  const get = (...keys: string[]): string => {
    for (const key of keys) {
      const q = cleanParamValue(url.searchParams.get(key));
      if (q) return q;
      const b = cleanParamValue(bodyParams[key]);
      if (b) return b;
    }
    return "";
  };

  const getBodyOnly = (...keys: string[]): string => {
    for (const key of keys) {
      const b = cleanParamValue(bodyParams[key]);
      if (b) return b;
    }
    return "";
  };

  const getQueryOnly = (...keys: string[]): string => {
    for (const key of keys) {
      const q = cleanParamValue(url.searchParams.get(key));
      if (q) return q;
    }
    return "";
  };

  const rawSubId = get("subid", "tracking_id", "aff_sub", "click_id", "s1", "user_id");
  const taskIdParam = get("task_id");
  const rawPayoutVal = get("payout", "amount");
  const payout = parseStrictPayoutDecimal(rawPayoutVal);

  const rawNetwork = get("network");
  const offerId = get("offer_id");
  const defaultNetwork = !rawNetwork && (get("tracking_id") || offerId) ? "cpagrip" : "cpa";
  const network =
    (rawNetwork || defaultNetwork)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 32) || "cpa";

  const explicitTxId = get("tx_id", "conversion_id", "lead_id", "transaction_id", "id");
  const headerSecret = cleanParamValue(headers.get("x-cpa-secret"));
  const bodySecret = getBodyOnly("secret", "password");
  const querySecret = getQueryOnly("secret", "password");
  const providedSecret = headerSecret || bodySecret || querySecret;
  const secretFromQuery = !headerSecret && !bodySecret && Boolean(querySecret);

  return {
    rawSubId,
    taskIdParam,
    rawPayout: rawPayoutVal || null,
    payout,
    network,
    explicitTxId,
    offerId,
    providedSecret,
    secretFromQuery,
  };
}
