// supabase/functions/_shared/providers/cpagrip.ts
import { constantTimeCompare } from "../telegram-verification.ts";
import {
  type OfferProviderAdapter,
  type ProviderFetchContext,
  type ProviderFetchResult,
  type RewardCalculator,
  type NormalizedOffer,
  type StoredOffer,
  type ClickUserContext,
  type ClickBuildResult,
  type PostbackRequestContext,
  type PostbackVerificationResult,
  type ParsedConversionEvent,
  type ParsedReversalEvent,
  type ProviderAdapterStatus,
  fetchWithTimeoutRetry,
  isPrivateOrLoopbackHost,
  sanitizeDestinationUrl,
  normalizeCountryList,
  normalizeDeviceList,
  inferOfferCategory,
} from "./types.ts";

export const CPAGRIP_DEFAULT_DOMAINS = [
  "cpagrip.com",
  "www.cpagrip.com",
  "filetrkr.com",
  "getafilenow.com",
  "fastfile.co",
  "trkfiles.com",
  "bigfilez.com",
  "verifylink.co",
  "appverify.co",
];

const REVERSAL_STATUSES = new Set([
  "rejected",
  "declined",
  "canceled",
  "cancelled",
  "reversed",
  "chargeback",
  "-1",
  "2",
]);

const PENDING_STATUSES = new Set([
  "pending",
  "hold",
  "waiting",
  "0",
]);

function parseExtraDomains(raw: string): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/^\.+|\.+$/g, "");
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function stripTrackingParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:") {
      parsed.protocol = "https:";
    }
    parsed.searchParams.delete("tracking_id");
    parsed.searchParams.delete("subid");
    parsed.searchParams.delete("sub_id");
    parsed.searchParams.delete("aff_sub");
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function extractOfferLink(raw: Record<string, unknown>): unknown {
  return raw.offerlink ?? raw.offer_link ?? raw.tracking_url ?? raw.link ?? raw.url;
}

function extractThumbnail(raw: Record<string, unknown>): string | null {
  const candidate = raw.offerphoto ?? raw.offer_photo ?? raw.image_url ?? raw.icon ?? raw.thumbnail;
  const safe = sanitizeDestinationUrl(candidate, []);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isPublicIp(raw: string | undefined): boolean {
  if (!raw) return false;
  const ip = raw.trim().toLowerCase();
  if (!ip || ip === "unknown") return false;
  return !isPrivateOrLoopbackHost(ip);
}

function parseOfferListFromPayload(data: unknown): {
  list: Record<string, unknown>[];
  topKeys: string[];
  apiError: string | null;
} {
  if (!data || typeof data !== "object") {
    return { list: [], topKeys: [], apiError: null };
  }
  if (Array.isArray(data)) {
    const items = data.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
    return { list: items, topKeys: ["[array]"], apiError: null };
  }
  const obj = data as Record<string, unknown>;
  const topKeys = Object.keys(obj).slice(0, 12);
  const apiError =
    typeof obj.error === "string"
      ? obj.error.slice(0, 140)
      : typeof obj.message === "string" && !Array.isArray(obj.offers)
      ? obj.message.slice(0, 140)
      : null;

  if (Array.isArray(obj.offers)) {
    return {
      list: obj.offers.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object")),
      topKeys,
      apiError,
    };
  }
  if (obj.offers && typeof obj.offers === "object") {
    const vals = Object.values(obj.offers as Record<string, unknown>).filter(
      (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
    );
    return { list: vals, topKeys, apiError };
  }
  return { list: [], topKeys, apiError };
}

function cleanNumericPayout(raw: unknown): unknown {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== "string") return raw;
  const normalized = raw
    .trim()
    .replace(/^(?:USD|EUR|GBP|CAD|AUD|\$|€|£)\s*/i, "")
    .replace(/\s*(?:USD|EUR|GBP|CAD|AUD|\$|€|£)$/i, "")
    .replace(/(\d),(\d{3}(?:[.,]|$))/g, "$1$2")
    .trim();
  if (!/^-?\d+(?:\.\d{1,8})?$/.test(normalized)) return NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * CPAGrip Hybrid Adapter (Native JSON Offer Feed API + Optional Hosted Wall + S2S Postback)
 *
 * JSON Feed:    https://www.cpagrip.com/common/offer_feed_json.php?user_id={user_id}&key={api_key}
 * Postback URL: https://<project>.supabase.co/functions/v1/postback?provider=cpagrip&password={password}&tracking_id={tracking_id}&offer_id={offer_id}&payout={payout}
 */
export class CpaGripAdapter implements OfferProviderAdapter {
  readonly providerKey = "cpagrip";
  readonly displayName = "CPAGrip";
  readonly allowedRedirectDomains = [...CPAGRIP_DEFAULT_DOMAINS];

  private getSecrets() {
    return {
      userId: (Deno.env.get("CPAGRIP_USER_ID") || "").trim(),
      apiKey: (Deno.env.get("CPAGRIP_API_KEY") || "").trim(),
      postbackSecret: (
        Deno.env.get("CPAGRIP_POSTBACK_SECRET") ||
        Deno.env.get("CPA_SECRET_CPAGRIP") ||
        Deno.env.get("CPA_SECRET") ||
        ""
      ).trim(),
      allowedIps: (
        Deno.env.get("CPAGRIP_ALLOWED_IPS") ||
        Deno.env.get("CPA_ALLOWED_IPS_CPAGRIP") ||
        ""
      ).trim(),
      lockerId: (Deno.env.get("CPAGRIP_LOCKER_ID") || "").trim(),
      wallUrl: (Deno.env.get("CPAGRIP_WALL_URL") || "").trim(),
      extraDomains: (Deno.env.get("CPAGRIP_ALLOWED_DOMAINS") || "").trim(),
    };
  }

  getEffectiveAllowedDomains(): string[] {
    const extra = parseExtraDomains(this.getSecrets().extraDomains);
    return Array.from(new Set([...this.allowedRedirectDomains, ...extra]));
  }

  async fetchOffers(ctx: ProviderFetchContext): Promise<ProviderFetchResult> {
    const { userId, apiKey } = this.getSecrets();
    if (!userId || !apiKey) {
      return {
        offers: [],
        hasMore: false,
        note: "Awaiting CPAGRIP_USER_ID and CPAGRIP_API_KEY credentials.",
      };
    }

    const clampedLimit = Math.min(50, Math.max(1, Number(ctx.limit || 25)));
    const url = new URL("https://www.cpagrip.com/common/offer_feed_json.php");
    url.searchParams.set("user_id", userId);
    url.searchParams.set("key", apiKey);
    if (ctx.country && /^[A-Z]{2}$/i.test(ctx.country.trim())) {
      url.searchParams.set("country", ctx.country.trim().toUpperCase());
    }
    if (isPublicIp(ctx.userIp)) {
      url.searchParams.set("ip", ctx.userIp!.trim());
    }
    if (ctx.userAgent) {
      url.searchParams.set("ua", ctx.userAgent.slice(0, 240));
    }
    url.searchParams.set("limit", String(clampedLimit));

    const timeoutMs = ctx.timeoutMs || 10000;
    const res = await fetchWithTimeoutRetry(url.toString(), { method: "GET" }, timeoutMs);
    if (res.status === 429) {
      return { offers: [], hasMore: false, rateLimited: true, note: "CPAGrip API rate limit reached" };
    }
    if (!res.ok) {
      throw new Error(`CPAGrip API HTTP ${res.status}`);
    }

    const rawText = await res.text().catch(() => "");
    let parsedJson: unknown = null;
    try {
      parsedJson = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsedJson = null;
    }
    const parsed = parseOfferListFromPayload(parsedJson);

    if (parsed.list.length === 0) {
      const diag = [
        `http=${res.status}`,
        `keys=${parsed.topKeys.join(",") || "none"}`,
        parsed.apiError ? `err=${parsed.apiError}` : "",
        !parsedJson && rawText ? `nonJsonLen=${rawText.length}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      return { offers: [], hasMore: false, note: `CPAGrip empty feed (${diag})` };
    }

    return { offers: parsed.list, hasMore: false };
  }

  normalizeOffer(raw: Record<string, unknown>, calc: RewardCalculator): NormalizedOffer | null {
    const extId = String(raw.offer_id ?? raw.offerid ?? raw.id ?? "").trim();
    const title = String(raw.title ?? raw.offer_title ?? raw.name ?? "").trim();
    if (!extId || !title) return null;

    const split = calc(cleanNumericPayout(raw.payout ?? raw.amount), {
      currency: "USD",
      providerKey: this.providerKey,
    });
    if (!split) return null;

    const safeRawDest = sanitizeDestinationUrl(
      extractOfferLink(raw),
      this.getEffectiveAllowedDomains()
    );
    if (!safeRawDest) return null;
    const cleanDest = stripTrackingParams(safeRawDest);

    const desc = String(raw.description ?? raw.desc ?? "").trim() || title;
    const instructions = String(raw.instructions ?? raw.requirements ?? desc).trim();
    const thumb = extractThumbnail(raw);
    const deviceHint = `${String(raw.device ?? raw.device_targeting ?? "")} ${String(raw.os ?? "")} ${String(raw.type ?? "")} ${title}`;

    return {
      external_offer_id: extId,
      title: title.slice(0, 140),
      description: desc.slice(0, 1000),
      instructions: instructions.slice(0, 1000),
      steps: [],
      category: inferOfferCategory(raw.category ?? raw.type, title, desc),
      image_url: thumb,
      thumbnail_url: thumb,
      provider_reward: split.providerReward,
      user_reward: split.userReward,
      commission_percent: split.commissionPercent,
      currency: split.currency,
      is_estimated_reward: false,
      estimated_time: null,
      countries: normalizeCountryList(raw.accepted_countries ?? raw.countries ?? raw.country),
      excluded_countries: [],
      device_types: normalizeDeviceList(deviceHint),
      new_user_only: true,
      tracking_type: "s2s",
      destination_url: cleanDest,
      is_featured: split.userReward >= 1.0,
      is_active: true,
      starts_at: null,
      expires_at: null,
    };
  }

  validateClick(
    offer: StoredOffer,
    _user: ClickUserContext,
    opaqueClickId: string
  ): ClickBuildResult {
    const safeUrl = sanitizeDestinationUrl(
      offer.destination_url,
      this.getEffectiveAllowedDomains()
    );
    if (!safeUrl) {
      return { valid: false, reason: "Invalid CPAGrip destination domain." };
    }
    const parsed = new URL(safeUrl);
    if (parsed.protocol === "http:") {
      parsed.protocol = "https:";
    }
    if (parsed.protocol !== "https:") {
      return { valid: false, reason: "CPAGrip tracking URL must use HTTPS." };
    }
    parsed.searchParams.set("tracking_id", opaqueClickId);
    return { valid: true, trackingUrl: parsed.toString() };
  }

  async verifyPostback(ctx: PostbackRequestContext): Promise<PostbackVerificationResult> {
    const { postbackSecret, allowedIps } = this.getSecrets();
    if (!postbackSecret) {
      return {
        configured: false,
        valid: false,
        method: "cpagrip_password",
        reason: "CPAGRIP_POSTBACK_SECRET missing",
      };
    }

    if (allowedIps) {
      const normalizedIp = ctx.clientIp.trim().toLowerCase();
      const allowList = allowedIps
        .split(",")
        .map((ip) => ip.trim().toLowerCase())
        .filter(Boolean);
      if (allowList.length > 0 && !allowList.includes(normalizedIp)) {
        return {
          configured: true,
          valid: false,
          method: "cpagrip_password",
          reason: "Source IP not in CPAGRIP_ALLOWED_IPS",
        };
      }
    } else {
      const requireIp = (Deno.env.get("CPAGRIP_REQUIRE_IP_ALLOWLIST") || "").trim().toLowerCase() === "true";
      if (requireIp) {
        return {
          configured: false,
          valid: false,
          method: "cpagrip_password",
          reason: "CPAGRIP_ALLOWED_IPS required when CPAGRIP_REQUIRE_IP_ALLOWLIST=true",
        };
      }
      console.warn("[CPAGRIP_IP_ALLOWLIST_UNSET] Configure CPAGRIP_ALLOWED_IPS to restrict CPAGrip postbacks by source IP.");
    }

    const dedicatedSecret = (
      Deno.env.get("CPAGRIP_POSTBACK_SECRET") ||
      Deno.env.get("CPA_SECRET_CPAGRIP") ||
      ""
    ).trim();
    if (!dedicatedSecret) {
      console.warn("[CPAGRIP_SHARED_SECRET_WARN] Configure a dedicated CPAGRIP_POSTBACK_SECRET instead of shared CPA_SECRET.");
    }

    const headerSecret = (
      ctx.headers.get("x-cpagrip-secret") ||
      ctx.headers.get("x-cpa-secret") ||
      ""
    ).trim();
    const queryOrBodySecret = (ctx.params.password || ctx.params.secret || "").trim();
    const provided = headerSecret || queryOrBodySecret;

    if (!headerSecret && (ctx.url.searchParams.has("password") || ctx.url.searchParams.has("secret"))) {
      console.warn("[CPAGRIP_QUERY_SECRET_WARN] Prefer x-cpagrip-secret header or POST body over URL query password/secret.");
    }

    if (!provided) {
      return {
        configured: true,
        valid: false,
        method: "cpagrip_password",
        reason: "Missing password/secret on CPAGrip postback",
      };
    }

    const matched = constantTimeCompare(provided, postbackSecret);
    return {
      configured: true,
      valid: matched,
      method: "cpagrip_password",
      reason: matched ? undefined : "Invalid CPAGrip postback password",
    };
  }

  parseConversion(ctx: PostbackRequestContext): ParsedConversionEvent | null {
    const status = (ctx.params.status || "approved").trim().toLowerCase();
    const rawPayoutVal = ctx.params.payout ?? ctx.params.amount;
    const parsedAmount = rawPayoutVal !== undefined && String(rawPayoutVal).trim() !== ""
      ? Number(cleanNumericPayout(rawPayoutVal))
      : 0;
    const rawAmount = Number.isFinite(parsedAmount) ? parsedAmount : NaN;

    if (REVERSAL_STATUSES.has(status) || (Number.isFinite(rawAmount) && rawAmount < 0)) {
      return null;
    }

    const rawRef = (
      ctx.params.tracking_id ||
      ctx.params.subid ||
      ctx.params.sub_id ||
      ctx.params.user_id ||
      ""
    ).trim();

    if (!rawRef) return null;

    const offerId = (ctx.params.offer_id || ctx.params.offerid || "").trim();
    const txId = (
      ctx.params.transaction_id ||
      ctx.params.lead_id ||
      ctx.params.tx_id ||
      (offerId ? `cg_${offerId}_${rawRef}` : "")
    ).trim();

    if (!txId) return null;

    const isPending = PENDING_STATUSES.has(status);
    if (!isPending && (!Number.isFinite(rawAmount) || rawAmount <= 0)) {
      return null;
    }

    return {
      externalTransactionId: txId,
      rawUserOrClickRef: rawRef,
      opaqueClickId: rawRef.startsWith("pv_") ? rawRef : undefined,
      externalOfferId: offerId || undefined,
      providerReward: Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0,
      currency: "USD",
      isPending,
      timestampValid: true,
    };
  }

  parseReversal(ctx: PostbackRequestContext): ParsedReversalEvent | null {
    const status = (ctx.params.status || "").trim().toLowerCase();
    const rawPayoutVal = ctx.params.payout ?? ctx.params.amount;
    const parsedAmount = rawPayoutVal !== undefined && String(rawPayoutVal).trim() !== ""
      ? Number(cleanNumericPayout(rawPayoutVal))
      : 0;
    const rawAmount = Number.isFinite(parsedAmount) ? parsedAmount : NaN;

    if (!REVERSAL_STATUSES.has(status) && (!Number.isFinite(rawAmount) || rawAmount >= 0)) {
      return null;
    }

    const rawRef = (
      ctx.params.tracking_id ||
      ctx.params.subid ||
      ctx.params.sub_id ||
      ctx.params.user_id ||
      ""
    ).trim();
    const offerId = (ctx.params.offer_id || ctx.params.offerid || "").trim();
    const txId = (
      ctx.params.transaction_id ||
      ctx.params.lead_id ||
      ctx.params.tx_id ||
      (offerId && rawRef ? `cg_${offerId}_${rawRef}` : "")
    ).trim();

    if (!txId || !rawRef) return null;

    return {
      externalTransactionId: txId,
      rawUserOrClickRef: rawRef,
      opaqueClickId: rawRef.startsWith("pv_") ? rawRef : undefined,
      reversalAmount: Math.abs(Number.isFinite(rawAmount) ? rawAmount : 0),
      currency: "USD",
      isPartial: false,
      reason: `CPAGrip conversion ${status || "reversed"}`,
    };
  }

  getProviderStatus(): ProviderAdapterStatus {
    const s = this.getSecrets();
    const hasApi = Boolean(s.userId && s.apiKey);
    const hasWall = Boolean(s.wallUrl || s.lockerId);
    const missing: string[] = [];
    if (!s.userId) missing.push("CPAGRIP_USER_ID");
    if (!s.apiKey) missing.push("CPAGRIP_API_KEY");
    if (!s.postbackSecret) missing.push("CPAGRIP_POSTBACK_SECRET");

    return {
      providerKey: this.providerKey,
      displayName: this.displayName,
      configuredForApi: hasApi,
      configuredForPostback: Boolean(s.postbackSecret),
      supportsCustomListing: hasApi,
      supportsHostedWall: hasWall,
      supportsReversal: true,
      missingSecrets: missing,
      note: "CPAGrip direct offers and S2S postbacks.",
    };
  }
}
