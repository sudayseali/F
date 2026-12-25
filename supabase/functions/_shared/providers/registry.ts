// supabase/functions/_shared/providers/registry.ts
import { isPrivateOrLoopbackHost, type OfferProviderAdapter, type ProviderAdapterStatus } from "./types.ts";
import { ToroxAdapter } from "./torox.ts";
import { LootablyAdapter } from "./lootably.ts";
import { AyetAdapter } from "./ayet.ts";
import { AdGateAdapter } from "./adgate.ts";
import { AdGemAdapter } from "./adgem.ts";
import { AdscendAdapter } from "./adscend.ts";
import { CpxAdapter } from "./cpx.ts";
import { TapjoyAdapter } from "./tapjoy.ts";
import { MyLeadAdapter } from "./mylead.ts";
import { CpaGripAdapter, CPAGRIP_DEFAULT_DOMAINS } from "./cpagrip.ts";
import { md5Hex } from "../crypto.ts";

const ADAPTER_INSTANCES: OfferProviderAdapter[] = [
  new ToroxAdapter(),
  new LootablyAdapter(),
  new AyetAdapter(),
  new AdGateAdapter(),
  new AdGemAdapter(),
  new AdscendAdapter(),
  new CpxAdapter(),
  new TapjoyAdapter(),
  new MyLeadAdapter(),
  new CpaGripAdapter(),
];

const ADAPTER_MAP = new Map<string, OfferProviderAdapter>(
  ADAPTER_INSTANCES.map((adapter) => [adapter.providerKey, adapter])
);

export function getProviderAdapter(providerKey: string): OfferProviderAdapter | null {
  return ADAPTER_MAP.get(providerKey.toLowerCase().trim()) || null;
}

export function listProviderAdapters(): OfferProviderAdapter[] {
  return [...ADAPTER_INSTANCES];
}

export function getAllProviderStatuses(): ProviderAdapterStatus[] {
  return ADAPTER_INSTANCES.map((a) => a.getProviderStatus());
}

/**
 * Generates an authenticated Partner Wall launch URL purely on the server so
 * publisher secrets, placement IDs, and app IDs never live hardcoded in frontend code.
 */
export function buildHostedWallLaunchUrl(
  providerKey: string,
  userRef: string,
  templateOverride?: string | null
): { url: string | null; reason?: string } {
  const key = providerKey.toLowerCase().trim();
  const safeUser = encodeURIComponent(userRef);

  if (key === "cpx") {
    const appId = (Deno.env.get("CPX_APP_ID") || "").trim();
    const secret = (Deno.env.get("CPX_SECRET") || "").trim();
    if (!appId || !secret) {
      return { url: null, reason: "CPX Research Partner Wall awaits CPX_APP_ID and CPX_SECRET." };
    }
    const secureHash = md5Hex(`${userRef}-${secret}`);
    return {
      url: `https://offers.cpx-research.com/index.php?app_id=${encodeURIComponent(appId)}&ext_user_id=${safeUser}&secure_hash=${secureHash}`,
    };
  }

  if (key === "ayet") {
    const adslotId = (Deno.env.get("AYET_ADSLOT_ID") || "").trim();
    const cleanTemplate = (templateOverride || "").trim();
    const usableTemplate =
      cleanTemplate && !cleanTemplate.includes("/offers/offerwall_api/") ? cleanTemplate : "";

    if (!adslotId && (!usableTemplate || usableTemplate.includes("{adslot_id}"))) {
      return { url: null, reason: "ayeT-Studios Partner Wall awaits AYET_ADSLOT_ID." };
    }

    if (usableTemplate) {
      try {
        const replaced = usableTemplate
          .replace(/\{adslot_id\}/gi, encodeURIComponent(adslotId))
          .replace(/\{user_id\}/gi, safeUser);
        const parsed = new URL(replaced);
        const host = parsed.hostname.toLowerCase();
        if (
          parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          ["offerwall.ayet.io", "ayet.io", "www.ayetstudios.com", "ayetstudios.com"].some(
            (d) => host === d || host.endsWith(`.${d}`)
          )
        ) {
          return { url: parsed.toString() };
        }
      } catch {
        // Fall through to standard Web Offerwall URL
      }
    }

    return {
      url: `https://offerwall.ayet.io/offers?adSlot=${encodeURIComponent(adslotId)}&externalIdentifier=${safeUser}`,
    };
  }

  if (key === "torox") {
    const pubId = (Deno.env.get("TOROX_PUB_ID") || "").trim();
    const appId = (Deno.env.get("TOROX_APP_ID") || "").trim();
    if (!pubId) {
      return { url: null, reason: "Torox Partner Wall awaits TOROX_PUB_ID." };
    }
    const appPart = appId ? `&app_id=${encodeURIComponent(appId)}` : "";
    return {
      url: `https://torox.io/offerwall?pub_id=${encodeURIComponent(pubId)}${appPart}&user_id=${safeUser}`,
    };
  }

  if (key === "adgate") {
    const wallCode = (Deno.env.get("ADGATE_WALL_CODE") || "").trim();
    if (!wallCode) {
      return { url: null, reason: "AdGate Media Partner Wall awaits ADGATE_WALL_CODE." };
    }
    return {
      url: `https://wall.adgaterewards.com/${encodeURIComponent(wallCode)}/${safeUser}`,
    };
  }

  if (key === "lootably") {
    const placementId = (Deno.env.get("LOOTABLY_PLACEMENT_ID") || "").trim();
    if (!placementId) {
      return { url: null, reason: "Lootably Partner Wall awaits LOOTABLY_PLACEMENT_ID." };
    }
    return {
      url: `https://wall.lootably.com/?placementID=${encodeURIComponent(placementId)}&sid=${safeUser}`,
    };
  }

  if (key === "adgem") {
    const appId = (Deno.env.get("ADGEM_APP_ID") || "").trim();
    if (!appId) {
      return { url: null, reason: "AdGem Partner Wall awaits ADGEM_APP_ID and publisher approval." };
    }
    return {
      url: `https://api.adgem.com/v1/wall?appid=${encodeURIComponent(appId)}&playerid=${safeUser}`,
    };
  }

  if (key === "adscend") {
    const pubId = (Deno.env.get("ADSCEND_PUBLISHER_ID") || "").trim();
    const profileId = (Deno.env.get("ADSCEND_PROFILE_ID") || "").trim();
    if (!pubId || !profileId) {
      return { url: null, reason: "Adscend Media Partner Wall awaits ADSCEND_PUBLISHER_ID and ADSCEND_PROFILE_ID." };
    }
    return {
      url: `https://asmwall.com/adwall/publisher/${encodeURIComponent(pubId)}/profile/${encodeURIComponent(profileId)}?subid1=${safeUser}`,
    };
  }

  if (key === "tapjoy") {
    const hostedUrl = (Deno.env.get("TAPJOY_WALL_URL") || templateOverride || "").trim();
    if (!hostedUrl) {
      return { url: null, reason: "Tapjoy Hosted Wall URL awaits TAPJOY_WALL_URL configuration." };
    }
    try {
      const normalized = hostedUrl.includes("{user_id}")
        ? hostedUrl.replace(/\{user_id\}/g, safeUser)
        : hostedUrl;
      const parsed = new URL(normalized);
      if (
        parsed.protocol !== "https:" ||
        parsed.username ||
        parsed.password ||
        isPrivateOrLoopbackHost(parsed.hostname)
      ) {
        return { url: null, reason: "Tapjoy Hosted Wall URL must use https on a public host without credentials." };
      }
      return { url: parsed.toString() };
    } catch {
      return { url: null, reason: "Invalid Tapjoy Hosted Wall URL format." };
    }
  }

  if (key === "mylead") {
    const wallUrlEnv = (Deno.env.get("MYLEAD_WALL_URL") || "").trim();
    const lockerId = (Deno.env.get("MYLEAD_LOCKER_ID") || "").trim();
    const cleanTemplate = (templateOverride || "").trim();
    const usableTemplate =
      cleanTemplate && !cleanTemplate.includes("{locker_id}") ? cleanTemplate : "";

    const baseUrl =
      wallUrlEnv ||
      (lockerId ? `https://reward-me.eu/${encodeURIComponent(lockerId)}` : usableTemplate);

    if (!baseUrl) {
      return {
        url: null,
        reason: "MyLead Partner Wall awaits MYLEAD_LOCKER_ID (or MYLEAD_WALL_URL) configuration.",
      };
    }

    try {
      const normalized = baseUrl
        .replace(/\{user_id\}/g, safeUser)
        .replace(/\{player_id\}/g, safeUser);
      const parsed = new URL(normalized);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        return { url: null, reason: "MyLead Hosted Wall URL must use https without credentials." };
      }
      const host = parsed.hostname.toLowerCase();
      const allowedHosts = ["reward-me.eu", "mylead.global", "mylead.eu"];
      if (!allowedHosts.some((d) => host === d || host.endsWith(`.${d}`))) {
        return { url: null, reason: "Invalid MyLead wall domain." };
      }
      if (!parsed.searchParams.has("player_id")) {
        parsed.searchParams.set("player_id", userRef);
      }
      if (!parsed.searchParams.has("ml_sub1")) {
        parsed.searchParams.set("ml_sub1", userRef);
      }
      return { url: parsed.toString() };
    } catch {
      return { url: null, reason: "Invalid MyLead Hosted Wall URL format." };
    }
  }

  if (key === "cpagrip") {
    const wallUrlEnv = (Deno.env.get("CPAGRIP_WALL_URL") || "").trim();
    const lockerId = (Deno.env.get("CPAGRIP_LOCKER_ID") || "").trim();
    const cleanTemplate = (templateOverride || "").trim();
    const usableTemplate =
      cleanTemplate && !cleanTemplate.includes("{locker_id}") ? cleanTemplate : "";

    const baseUrl =
      wallUrlEnv ||
      (lockerId
        ? `https://www.cpagrip.com/show.php?l=${encodeURIComponent(lockerId)}`
        : usableTemplate);

    if (!baseUrl) {
      return {
        url: null,
        reason: "CPAGrip Partner Wall awaits CPAGRIP_LOCKER_ID (or CPAGRIP_WALL_URL) configuration.",
      };
    }

    try {
      const normalized = baseUrl
        .replace(/\{user_id\}/g, safeUser)
        .replace(/\{tracking_id\}/g, safeUser);
      const parsed = new URL(normalized);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        return { url: null, reason: "CPAGrip wall URL must use HTTPS without credentials." };
      }
      const host = parsed.hostname.toLowerCase();
      const extraRaw = (Deno.env.get("CPAGRIP_ALLOWED_DOMAINS") || "").trim();
      const extraHosts = extraRaw
        ? extraRaw
            .split(",")
            .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
            .filter((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))
        : [];
      const allowedHosts = [...CPAGRIP_DEFAULT_DOMAINS, ...extraHosts];
      if (!allowedHosts.some((d) => host === d || host.endsWith(`.${d}`))) {
        return { url: null, reason: "Invalid CPAGrip wall domain." };
      }
      if (!parsed.searchParams.has("tracking_id")) {
        parsed.searchParams.set("tracking_id", userRef);
      }
      return { url: parsed.toString() };
    } catch {
      return { url: null, reason: "Invalid CPAGrip Hosted Wall URL format." };
    }
  }

  return { url: null, reason: `Unknown provider '${providerKey}'` };
}
