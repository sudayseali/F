import { invokeEdgeFunction } from "./supabase";
import type {
  MarketplaceOffer,
  OfferUserSummary,
  PartnerWallInfo,
} from "../types";

export interface OfferwallCacheSnapshot {
  offers: MarketplaceOffer[];
  partnerWalls: PartnerWallInfo[];
  userSummary: OfferUserSummary;
  vpnBlockedReason: string | null;
  updatedAt: number;
  lastCpagripSyncAt: number;
}

export const OFFERWALL_CACHE_PREFIX = "payvora_offerwall_cache_v1_";
export const OFFERWALL_CACHE_MAX_AGE_MS = 5 * 60 * 1000;
export const CPAGRIP_LIVE_COOLDOWN_MS = 60 * 1000;

const offerwallMemoryCache = new Map<string, OfferwallCacheSnapshot>();
const inflightFetches = new Map<string, Promise<OfferwallCacheSnapshot>>();

const EMPTY_SUMMARY: OfferUserSummary = {
  startedCount: 0,
  pendingCount: 0,
  completedCount: 0,
  totalEarned: 0,
};

export function readOfferwallCache(userUuid: string | null | undefined): OfferwallCacheSnapshot | null {
  if (!userUuid) return null;
  const mem = offerwallMemoryCache.get(userUuid);
  if (mem && Date.now() - mem.updatedAt < OFFERWALL_CACHE_MAX_AGE_MS) {
    return mem;
  }
  try {
    const raw = sessionStorage.getItem(`${OFFERWALL_CACHE_PREFIX}${userUuid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfferwallCacheSnapshot>;
    if (
      !parsed ||
      typeof parsed.updatedAt !== "number" ||
      Date.now() - parsed.updatedAt >= OFFERWALL_CACHE_MAX_AGE_MS ||
      !Array.isArray(parsed.offers) ||
      !Array.isArray(parsed.partnerWalls) ||
      !parsed.userSummary
    ) {
      return null;
    }
    const snap: OfferwallCacheSnapshot = {
      offers: parsed.offers,
      partnerWalls: parsed.partnerWalls,
      userSummary: parsed.userSummary,
      vpnBlockedReason: typeof parsed.vpnBlockedReason === "string" ? parsed.vpnBlockedReason : null,
      updatedAt: parsed.updatedAt,
      lastCpagripSyncAt: typeof parsed.lastCpagripSyncAt === "number" ? parsed.lastCpagripSyncAt : 0,
    };
    offerwallMemoryCache.set(userUuid, snap);
    return snap;
  } catch {
    return null;
  }
}

export function writeOfferwallCache(userUuid: string, snap: OfferwallCacheSnapshot): void {
  if (!userUuid) return;
  offerwallMemoryCache.set(userUuid, snap);
  try {
    sessionStorage.setItem(`${OFFERWALL_CACHE_PREFIX}${userUuid}`, JSON.stringify(snap));
  } catch {
    // Ignore storage quota or restricted WebView errors; memory cache still works.
  }
}

export function fetchOfferwallMarketplace(
  userUuid: string,
  options?: { includeCpagripLive?: boolean }
): Promise<OfferwallCacheSnapshot> {
  const includeCpagripLive = Boolean(options?.includeCpagripLive);
  const flightKey = `${userUuid}:${includeCpagripLive ? "live" : "fast"}`;

  const existing = inflightFetches.get(flightKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      const res = await invokeEdgeFunction<{
        offers?: MarketplaceOffer[];
        partnerWalls?: PartnerWallInfo[];
        userSummary?: OfferUserSummary;
        vpnBlocked?: boolean;
        vpnReason?: string | null;
      }>("offers_api", {
        action: "list_marketplace",
        includeCpxLive: false,
        includeCpagripLive,
      });

      const prev = readOfferwallCache(userUuid) ?? offerwallMemoryCache.get(userUuid) ?? null;
      const now = Date.now();
      const snap: OfferwallCacheSnapshot = {
        offers: Array.isArray(res?.offers) ? res.offers : prev?.offers ?? [],
        partnerWalls: Array.isArray(res?.partnerWalls)
          ? res.partnerWalls.filter((w) => w.is_visible !== false)
          : prev?.partnerWalls ?? [],
        userSummary: res?.userSummary ?? prev?.userSummary ?? EMPTY_SUMMARY,
        vpnBlockedReason: res?.vpnBlocked
          ? res.vpnReason || "VPN or Proxy detected. Turn off your VPN to unlock offers."
          : null,
        updatedAt: now,
        lastCpagripSyncAt: includeCpagripLive ? now : prev?.lastCpagripSyncAt ?? 0,
      };

      writeOfferwallCache(userUuid, snap);
      return snap;
    } finally {
      inflightFetches.delete(flightKey);
    }
  })();

  inflightFetches.set(flightKey, promise);
  return promise;
}

/**
 * Silent background/intent prefetch for DB-cached offers and partner walls.
 * Uses includeCpagripLive: false and deduplicates concurrent requests.
 */
export async function prefetchOfferwallMarketplace(userUuid: string | null | undefined): Promise<void> {
  if (!userUuid) return;
  if (readOfferwallCache(userUuid)) return;
  try {
    await fetchOfferwallMarketplace(userUuid, { includeCpagripLive: false });
  } catch {
    // Non-blocking best-effort prefetch; errors are surfaced only on active Offerwall loads.
  }
}
