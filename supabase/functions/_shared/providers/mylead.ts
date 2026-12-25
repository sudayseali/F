// supabase/functions/_shared/providers/mylead.ts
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
} from "./types.ts";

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
  "pre_approved",
  "hold",
  "waiting",
  "in_progress",
  "0",
]);

/**
 * MyLead OfferWall Rewards Adapter (Hosted Partner Wall + S2S Postback Verifier)
 *
 * Hosted Wall URL: https://reward-me.eu/{MYLEAD_LOCKER_ID}?player_id={user_uuid}&ml_sub1={user_uuid}
 * Postback URL:    https://<project>.supabase.co/functions/v1/postback?provider=mylead&secret=<MYLEAD_POSTBACK_SECRET>&transaction_id=[transaction_id]&player_id=[player_id]&payout=[payout_decimal]&currency=[currency]&status=[status]&destination_program_id=[destination_program_id]&ml_sub1=[ml_sub1]
 */
export class MyLeadAdapter implements OfferProviderAdapter {
  readonly providerKey = "mylead";
  readonly displayName = "MyLead";
  readonly allowedRedirectDomains = ["reward-me.eu", "mylead.global", "mylead.eu"];

  private getSecrets() {
    return {
      lockerId: (Deno.env.get("MYLEAD_LOCKER_ID") || "").trim(),
      wallUrl: (Deno.env.get("MYLEAD_WALL_URL") || "").trim(),
      postbackSecret: (Deno.env.get("MYLEAD_POSTBACK_SECRET") || "").trim(),
      allowedIps: (Deno.env.get("MYLEAD_ALLOWED_IPS") || "").trim(),
    };
  }

  async fetchOffers(_ctx: ProviderFetchContext): Promise<ProviderFetchResult> {
    return {
      offers: [],
      hasMore: false,
      unsupportedByProvider: true,
      note: "MyLead OfferWall Rewards runs as a Hosted Partner Wall integration with S2S postbacks.",
    };
  }

  normalizeOffer(_raw: Record<string, unknown>, _calc: RewardCalculator): NormalizedOffer | null {
    return null;
  }

  validateClick(
    _offer: StoredOffer,
    _user: ClickUserContext,
    _opaqueClickId: string
  ): ClickBuildResult {
    return {
      valid: false,
      reason: "MyLead offers must be launched via the Hosted Partner Walls section.",
    };
  }

  async verifyPostback(ctx: PostbackRequestContext): Promise<PostbackVerificationResult> {
    const { postbackSecret, allowedIps } = this.getSecrets();
    if (!postbackSecret) {
      return {
        configured: false,
        valid: false,
        method: "mylead_secret_token",
        reason: "MYLEAD_POSTBACK_SECRET missing",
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
          method: "mylead_secret_token",
          reason: "Source IP not in MYLEAD_ALLOWED_IPS",
        };
      }
    } else {
      const requireIp = (Deno.env.get("MYLEAD_REQUIRE_IP_ALLOWLIST") || "").trim().toLowerCase() === "true";
      if (requireIp) {
        return {
          configured: false,
          valid: false,
          method: "mylead_secret_token",
          reason: "MYLEAD_ALLOWED_IPS required when MYLEAD_REQUIRE_IP_ALLOWLIST=true",
        };
      }
      console.warn("[MYLEAD_IP_ALLOWLIST_UNSET] Configure MYLEAD_ALLOWED_IPS to restrict MyLead postbacks by source IP.");
    }

    const headerSecret = (ctx.headers.get("x-mylead-secret") || "").trim();
    const queryOrBodySecret = (ctx.params.secret || "").trim();
    const providedSecret = headerSecret || queryOrBodySecret;

    if (!headerSecret && ctx.url.searchParams.has("secret")) {
      console.warn("[MYLEAD_QUERY_SECRET_WARN] Prefer x-mylead-secret header or POST body over URL query secret.");
    }

    if (!providedSecret) {
      return {
        configured: true,
        valid: false,
        method: "mylead_secret_token",
        reason: "Missing secret parameter on MyLead postback",
      };
    }

    const matched = constantTimeCompare(providedSecret, postbackSecret);
    return {
      configured: true,
      valid: matched,
      method: "mylead_secret_token",
      reason: matched ? undefined : "Invalid MyLead postback secret",
    };
  }

  parseConversion(ctx: PostbackRequestContext): ParsedConversionEvent | null {
    const status = (ctx.params.status || "approved").trim().toLowerCase();
    const rawStr = String(ctx.params.payout_decimal ?? ctx.params.payout ?? "").trim();
    const rawAmount = rawStr === "" ? 0 : /^-?\d+(?:\.\d{1,8})?$/.test(rawStr) ? Number(rawStr) : NaN;

    if (REVERSAL_STATUSES.has(status) || (Number.isFinite(rawAmount) && rawAmount < 0)) {
      return null;
    }

    const txId = (ctx.params.transaction_id || ctx.params.tx_id || "").trim();
    const rawRef = (
      ctx.params.player_id ||
      ctx.params.ml_sub1 ||
      ctx.params.user_id ||
      ""
    ).trim();

    if (!txId || !rawRef) return null;

    const isPending = PENDING_STATUSES.has(status);
    if (!isPending && (!Number.isFinite(rawAmount) || rawAmount <= 0)) {
      return null;
    }

    return {
      externalTransactionId: txId,
      rawUserOrClickRef: rawRef,
      opaqueClickId: rawRef.startsWith("pv_") ? rawRef : undefined,
      externalOfferId:
        (ctx.params.destination_program_id || ctx.params.program_id || "").trim() || undefined,
      providerReward: Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0,
      currency: (ctx.params.currency || "USD").trim().toUpperCase(),
      isPending,
      timestampValid: true,
    };
  }

  parseReversal(ctx: PostbackRequestContext): ParsedReversalEvent | null {
    const status = (ctx.params.status || "").trim().toLowerCase();
    const rawStr = String(ctx.params.payout_decimal ?? ctx.params.payout ?? "").trim();
    const rawAmount = rawStr === "" ? 0 : /^-?\d+(?:\.\d{1,8})?$/.test(rawStr) ? Number(rawStr) : NaN;

    if (!REVERSAL_STATUSES.has(status) && (!Number.isFinite(rawAmount) || rawAmount >= 0)) {
      return null;
    }

    const txId = (ctx.params.transaction_id || ctx.params.tx_id || "").trim();
    const rawRef = (
      ctx.params.player_id ||
      ctx.params.ml_sub1 ||
      ctx.params.user_id ||
      ""
    ).trim();

    if (!txId || !rawRef) return null;

    return {
      externalTransactionId: txId,
      rawUserOrClickRef: rawRef,
      opaqueClickId: rawRef.startsWith("pv_") ? rawRef : undefined,
      reversalAmount: Math.abs(Number.isFinite(rawAmount) ? rawAmount : 0),
      currency: (ctx.params.currency || "USD").trim().toUpperCase(),
      isPartial: false,
      reason: `MyLead conversion ${status || "reversed"}`,
    };
  }

  getProviderStatus(): ProviderAdapterStatus {
    const s = this.getSecrets();
    const hasWall = Boolean(s.lockerId || s.wallUrl);
    const missing: string[] = [];
    if (!hasWall) missing.push("MYLEAD_LOCKER_ID");
    if (!s.postbackSecret) missing.push("MYLEAD_POSTBACK_SECRET");

    return {
      providerKey: this.providerKey,
      displayName: this.displayName,
      configuredForApi: false,
      configuredForPostback: Boolean(s.postbackSecret),
      supportsCustomListing: false,
      supportsHostedWall: hasWall,
      supportsReversal: true,
      missingSecrets: missing,
      note: "MyLead OfferWall Rewards hosted wall + S2S postbacks.",
    };
  }
}
