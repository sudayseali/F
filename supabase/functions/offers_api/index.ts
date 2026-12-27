// supabase/functions/offers_api/index.ts
// Authenticated User Offers Marketplace API (Discovery, Details, History, Disputes & Partner Walls)

import { handleCors } from "../_shared/cors.ts";
import { verifyUserRequest } from "../_shared/auth.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { isValidUuid, sanitizeString } from "../_shared/validation.ts";
import { checkIpReputation, loadAntiFraudConfig } from "../_shared/vpn-check.ts";
import { getAllProviderStatuses, getProviderAdapter } from "../_shared/providers/registry.ts";
import { buildRewardCalculator, loadCommissionConfig } from "../_shared/offers/reward-engine.ts";
import type { DeviceType } from "../_shared/providers/types.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { singleFlight } from "../_shared/settings-cache.ts";
import { detectServerDevice, formatAllowedDevicesLabel, isDeviceEligible } from "../_shared/device-targeting.ts";

function checkOfferEligibility(
  offer: {
    countries?: string[] | null;
    excluded_countries?: string[] | null;
    device_types?: string[] | null;
    expires_at?: string | null;
    starts_at?: string | null;
    is_active?: boolean;
  },
  userCountry: string | null,
  userDevice: DeviceType
): { eligible: boolean; reason?: string } {
  if (offer.is_active === false) {
    return { eligible: false, reason: "This offer is no longer active." };
  }

  const nowMs = Date.now();
  if (offer.starts_at && new Date(offer.starts_at).getTime() > nowMs) {
    return { eligible: false, reason: "This campaign has not started yet." };
  }
  if (offer.expires_at && new Date(offer.expires_at).getTime() <= nowMs) {
    return { eligible: false, reason: "This offer has expired." };
  }

  const allowedCountries = Array.isArray(offer.countries) ? offer.countries : [];
  const excludedCountries = Array.isArray(offer.excluded_countries) ? offer.excluded_countries : [];

  if (allowedCountries.length > 0 && !userCountry) {
    return { eligible: false, reason: "Unable to verify your country for this regional offer." };
  }

  if (userCountry) {
    const cc = userCountry.toUpperCase();
    if (excludedCountries.includes(cc)) {
      return { eligible: false, reason: `Not available in ${cc}.` };
    }
    if (allowedCountries.length > 0 && !allowedCountries.includes(cc)) {
      return { eligible: false, reason: `Available only in ${allowedCountries.slice(0, 4).join(", ")}.` };
    }
  }

  if (!isDeviceEligible(offer.device_types, userDevice)) {
    return {
      eligible: false,
      reason: `Requires ${formatAllowedDevicesLabel(offer.device_types)} device.`,
    };
  }

  return { eligible: true };
}

function sanitizeOfferForClient(
  row: any,
  providerMap: Map<string, any>,
  progressMap: Map<string, any>,
  userCountry: string | null,
  userDevice: DeviceType
) {
  const prov = providerMap.get(row.provider_id);
  const prog = progressMap.get(row.id);
  const elig = checkOfferEligibility(row, userCountry, userDevice);

  return {
    id: row.id,
    provider_key: prov?.provider_key || "unknown",
    provider_name: prov?.display_name || "Partner",
    external_offer_id: row.external_offer_id,
    title: row.title,
    description: row.description,
    instructions: row.instructions,
    steps: Array.isArray(row.steps) ? row.steps : [],
    category: row.category,
    image_url: row.image_url,
    thumbnail_url: row.thumbnail_url,
    user_reward: Number(row.user_reward || 0),
    currency: row.currency || "USD",
    is_estimated_reward: Boolean(row.is_estimated_reward),
    estimated_time: row.estimated_time ?? null,
    countries: Array.isArray(row.countries) ? row.countries : [],
    excluded_countries: Array.isArray(row.excluded_countries) ? row.excluded_countries : [],
    device_types: Array.isArray(row.device_types) ? row.device_types : ["all"],
    new_user_only: Boolean(row.new_user_only),
    tracking_type: row.tracking_type || "s2s",
    is_featured: Boolean(row.is_featured),
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    synced_at: row.synced_at,
    progress_status: prog?.progress_status || "available",
    reward_earned: Number(prog?.reward_amount || 0),
    eligible: elig.eligible,
    ineligible_reason: elig.reason || null,
  };
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    if (req.method !== "GET" && req.method !== "POST") {
      throw new AppError("Method Not Allowed", 405, "METHOD_NOT_ALLOWED");
    }

    const supabaseAdmin = getSupabaseAdmin();
    const clientIp = getClientIp(req);

    // CGNAT-safe IP rate limit + strict per-user limit
    const rate = await checkDistributedRateLimit(supabaseAdmin, `offers_api_${clientIp}`, 300, 60);
    if (!rate.allowed) {
      throw new AppError("Too many requests. Please wait a moment.", 429, "RATE_LIMIT_EXCEEDED");
    }

    const verifiedUser = await verifyUserRequest(req);
    const userRate = await checkDistributedRateLimit(supabaseAdmin, `offers_usr_${verifiedUser.id}`, 45, 60);
    if (!userRate.allowed) {
      throw new AppError("Too many offer requests. Please wait a moment.", 429, "RATE_LIMIT_EXCEEDED");
    }

    const [vpnCheck, antiFraudCfg] = await Promise.all([
      checkIpReputation(supabaseAdmin, clientIp, "offers_api"),
      loadAntiFraudConfig(supabaseAdmin),
    ]);
    const showIneligibleOffers = antiFraudCfg.show_ineligible_offers === true;

    const url = new URL(req.url);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = String(body.action || url.searchParams.get("action") || "list_marketplace").trim();

    const isSuspiciousIp = Boolean(
      vpnCheck.blocked ||
        vpnCheck.isVpn ||
        vpnCheck.isProxy ||
        vpnCheck.isTor ||
        vpnCheck.isHosting
    );
    const ipIntelCountry = (vpnCheck.countryCode || "").trim().toUpperCase();
    const cfCountry = (req.headers.get("cf-ipcountry") || "").trim().toUpperCase();
    const userCountry = isSuspiciousIp
      ? null
      : /^[A-Z]{2}$/.test(ipIntelCountry)
      ? ipIntelCountry
      : /^[A-Z]{2}$/.test(cfCountry) && cfCountry !== "XX" && cfCountry !== "T1"
      ? cfCountry
      : null;

    const serverDevice: DeviceType = detectServerDevice(req);
    const requestedDevice = String(body.device || url.searchParams.get("device") || "").toLowerCase();
    // Server headers (Sec-CH-UA-Platform / User-Agent) are authoritative; only fall back to client hint when undetected.
    const userDevice: DeviceType = serverDevice !== "all"
      ? serverDevice
      : ["android", "ios", "desktop", "all"].includes(requestedDevice)
      ? (requestedDevice as DeviceType)
      : "all";

    // ========================================================================
    // 1. LIST MARKETPLACE (CATALOG OFFERS + LIVE CPX SURVEYS + PARTNER WALLS)
    // ========================================================================
    if (action === "list_marketplace") {
      const category = String(body.category || url.searchParams.get("category") || "all").toLowerCase();
      const providerFilter = String(body.providerKey || url.searchParams.get("provider") || "all").toLowerCase();
      const search = sanitizeString(body.search || url.searchParams.get("search") || "", 80).toLowerCase();
      const sort = String(body.sort || url.searchParams.get("sort") || "featured").toLowerCase();
      const includeCpxLive = body.includeCpxLive !== false;

      const [catalogSnap, { data: progressRows }, { data: completionRows }] =
        await Promise.all([
          singleFlight("offers_marketplace_catalog_v1", 30_000, async () => {
            const [{ data: provs }, { data: offs }] = await Promise.all([
              supabaseAdmin
                .from("offer_providers")
                .select("id, provider_key, display_name, integration_type, status, is_visible, api_enabled, custom_listing_enabled, hosted_wall_url_template, commission_override_percent, last_sync_at, metadata")
                .order("display_name", { ascending: true }),
              supabaseAdmin
                .from("offers")
                .select("*")
                .eq("is_active", true)
                .order("is_featured", { ascending: false })
                .order("user_reward", { ascending: false })
                .limit(200),
            ]);
            return { providers: provs || [], offers: offs || [] };
          }),
          supabaseAdmin
            .from("offer_user_status")
            .select("offer_id, progress_status, reward_amount, status_note, last_updated_at")
            .eq("user_id", verifiedUser.id),
          supabaseAdmin
            .from("offer_completions")
            .select("user_reward, status")
            .eq("user_id", verifiedUser.id),
        ]);

      const providers = catalogSnap.providers;
      let catalogRows = catalogSnap.offers;

      const providerMap = new Map<string, any>();
      const providerByKey = new Map<string, any>();
      for (const p of providers || []) {
        providerMap.set(p.id, p);
        providerByKey.set(p.provider_key, p);
      }

      // Throttled CPX survey hydration: geo-tags surveys with the requesting user's country code
      // so country-specific surveys never leak globally (skips upsert when country is unknown)
      const cpxProv = providerByKey.get("cpx");
      const cpxAdapter = getProviderAdapter("cpx");
      const cpxStatus = cpxAdapter?.getProviderStatus();
      const requesterCountry = userCountry || "";
      const hasValidCountry = /^[A-Z]{2}$/.test(requesterCountry);

      if (
        includeCpxLive &&
        !isSuspiciousIp &&
        hasValidCountry &&
        cpxProv?.status === "active" &&
        cpxProv?.is_visible !== false &&
        cpxAdapter &&
        cpxStatus?.configuredForApi &&
        (category === "all" || category === "surveys") &&
        (providerFilter === "all" || providerFilter === "cpx")
      ) {
        const syncedCpx = await singleFlight(`cpx_live_sync_${requesterCountry}`, 120_000, async () => {
          try {
            const liveFetch = await cpxAdapter.fetchOffers({
              userId: verifiedUser.id,
              userIp: clientIp,
              userAgent: req.headers.get("user-agent") || "",
              limit: 8,
              timeoutMs: 4500,
            });
            if (liveFetch.offers.length > 0) {
              const cfg = await loadCommissionConfig(supabaseAdmin);
              const calc = buildRewardCalculator(
                cfg,
                "cpx",
                cpxProv.commission_override_percent !== null ? Number(cpxProv.commission_override_percent) : null
              );
              const cpxAppId = (Deno.env.get("CPX_APP_ID") || "").trim();
              const nowIso = new Date().toISOString();
              const cpxUpserts: Record<string, unknown>[] = [];

              for (const rawSurvey of liveFetch.offers) {
                const norm = cpxAdapter.normalizeOffer(rawSurvey, calc);
                if (!norm) continue;
                // Never persist user-signed ext_user_id/secure_hash in shared offers table
                const cleanSurveyUrl = cpxAppId
                  ? `https://offers.cpx-research.com/index.php?app_id=${encodeURIComponent(cpxAppId)}&survey_id=${encodeURIComponent(norm.external_offer_id)}`
                  : norm.destination_url;
                cpxUpserts.push({
                  provider_id: cpxProv.id,
                  external_offer_id: norm.external_offer_id,
                  title: norm.title,
                  description: norm.description,
                  instructions: norm.instructions,
                  steps: norm.steps,
                  category: "surveys",
                  provider_reward: norm.provider_reward,
                  user_reward: norm.user_reward,
                  commission_percent: norm.commission_percent,
                  currency: norm.currency,
                  is_estimated_reward: false,
                  estimated_time: norm.estimated_time,
                  countries: [requesterCountry],
                  excluded_countries: [],
                  device_types: ["all"],
                  new_user_only: false,
                  tracking_type: "survey",
                  destination_url: cleanSurveyUrl,
                  is_featured: norm.is_featured,
                  is_active: true,
                  synced_at: nowIso,
                  updated_at: nowIso,
                });
              }

              if (cpxUpserts.length > 0) {
                await supabaseAdmin
                  .from("offers")
                  .upsert(cpxUpserts, { onConflict: "provider_id,external_offer_id" });
                const { data: refreshedOffers } = await supabaseAdmin
                  .from("offers")
                  .select("*")
                  .eq("is_active", true)
                  .order("is_featured", { ascending: false })
                  .order("user_reward", { ascending: false })
                  .limit(200);
                if (refreshedOffers) {
                  return [...refreshedOffers];
                }
              }
            }
          } catch (err) {
            console.warn("[OFFERS_API_CPX_LIVE_WARN]", err);
          }
          return null;
        });

        if (Array.isArray(syncedCpx)) {
          catalogRows = [...syncedCpx];
        }
      }

      // Throttled CPAGrip JSON Offer Feed hydration (geo-tagged per country, zero tracking_id stored)
      const includeCpagripLive = body.includeCpagripLive !== false;
      const cpagripProv = providerByKey.get("cpagrip");
      const cpagripAdapter = getProviderAdapter("cpagrip");
      const cpagripStatus = cpagripAdapter?.getProviderStatus();
      const canRunCpagripLive =
        includeCpagripLive &&
        !isSuspiciousIp &&
        hasValidCountry &&
        cpagripProv?.status === "active" &&
        cpagripProv?.is_visible !== false &&
        cpagripProv?.api_enabled !== false &&
        Boolean(cpagripAdapter) &&
        Boolean(cpagripStatus?.configuredForApi) &&
        (providerFilter === "all" || providerFilter === "cpagrip");

      if (includeCpagripLive && !canRunCpagripLive && (providerFilter === "all" || providerFilter === "cpagrip")) {
        console.warn("[OFFERS_API_CPAGRIP_SKIPPED]", {
          hasValidCountry,
          country: requesterCountry || null,
          providerFound: Boolean(cpagripProv),
          providerStatus: cpagripProv?.status || null,
          isVisible: cpagripProv?.is_visible ?? null,
          apiEnabled: cpagripProv?.api_enabled ?? null,
          configuredForApi: Boolean(cpagripStatus?.configuredForApi),
          missingSecrets: cpagripStatus?.missingSecrets || [],
        });
      }

      if (canRunCpagripLive && cpagripAdapter) {
        const syncedCpagrip = await singleFlight(`cpagrip_live_sync_${requesterCountry}`, 15_000, async () => {
          try {
            const liveFetch = await cpagripAdapter.fetchOffers({
              country: requesterCountry,
              userIp: clientIp,
              userAgent: req.headers.get("user-agent") || "",
              limit: 25,
              timeoutMs: 5500,
            });
            if (liveFetch.offers.length > 0) {
              const cfg = await loadCommissionConfig(supabaseAdmin);
              const calc = buildRewardCalculator(
                cfg,
                "cpagrip",
                cpagripProv.commission_override_percent !== null
                  ? Number(cpagripProv.commission_override_percent)
                  : null
              );
              const nowIso = new Date().toISOString();
              const cpagripUpserts: Record<string, unknown>[] = [];
              const rejectedHosts = new Set<string>();

              for (const rawOffer of liveFetch.offers) {
                const norm = cpagripAdapter.normalizeOffer(rawOffer, calc);
                if (!norm) {
                  const candidateLink = String(
                    rawOffer.offerlink ?? rawOffer.offer_link ?? rawOffer.tracking_url ?? rawOffer.link ?? rawOffer.url ?? ""
                  ).trim();
                  if (candidateLink) {
                    try {
                      rejectedHosts.add(new URL(candidateLink).hostname.toLowerCase());
                    } catch {
                      rejectedHosts.add("invalid_url");
                    }
                  }
                  continue;
                }
                const countries =
                  norm.countries.length > 0 ? norm.countries : [requesterCountry];
                cpagripUpserts.push({
                  provider_id: cpagripProv.id,
                  external_offer_id: norm.external_offer_id,
                  title: norm.title,
                  description: norm.description,
                  instructions: norm.instructions,
                  steps: norm.steps,
                  category: norm.category,
                  image_url: norm.image_url,
                  thumbnail_url: norm.thumbnail_url,
                  provider_reward: norm.provider_reward,
                  user_reward: norm.user_reward,
                  commission_percent: norm.commission_percent,
                  currency: norm.currency,
                  is_estimated_reward: false,
                  estimated_time: norm.estimated_time,
                  countries,
                  excluded_countries: norm.excluded_countries,
                  device_types: norm.device_types,
                  new_user_only: norm.new_user_only,
                  tracking_type: "s2s",
                  destination_url: norm.destination_url,
                  is_featured: norm.is_featured,
                  is_active: true,
                  synced_at: nowIso,
                  updated_at: nowIso,
                });
              }

              if (cpagripUpserts.length === 0) {
                const sample = liveFetch.offers[0] || {};
                console.warn("[OFFERS_API_CPAGRIP_DROPPED]", {
                  country: requesterCountry,
                  fetchedCount: liveFetch.offers.length,
                  sampleKeys: Object.keys(sample).slice(0, 14),
                  rejectedHosts: Array.from(rejectedHosts).slice(0, 8),
                  samplePayout: String(sample.payout ?? sample.amount ?? ""),
                  sampleIdPresent: Boolean(sample.offer_id ?? sample.offerid ?? sample.id),
                });
              } else {
                const { error: upsertErr } = await supabaseAdmin
                  .from("offers")
                  .upsert(cpagripUpserts, { onConflict: "provider_id,external_offer_id" });
                if (upsertErr) {
                  console.error("[OFFERS_API_CPAGRIP_UPSERT_ERR]", {
                    code: upsertErr.code || null,
                    message: upsertErr.message || "upsert failed",
                    count: cpagripUpserts.length,
                  });
                } else {
                  const { data: refreshedOffers } = await supabaseAdmin
                    .from("offers")
                    .select("*")
                    .eq("is_active", true)
                    .order("is_featured", { ascending: false })
                    .order("user_reward", { ascending: false })
                    .limit(200);
                  if (refreshedOffers) {
                    return [...refreshedOffers];
                  }
                }
              }
            } else {
              console.warn("[OFFERS_API_CPAGRIP_EMPTY]", {
                country: requesterCountry,
                rateLimited: Boolean(liveFetch.rateLimited),
                note: liveFetch.note || null,
              });
            }
          } catch (err) {
            console.warn("[OFFERS_API_CPAGRIP_LIVE_WARN]", err);
          }
          return null;
        });

        if (Array.isArray(syncedCpagrip)) {
          catalogRows = [...syncedCpagrip];
        }
      }

      const progressMap = new Map<string, any>();
      let startedCount = 0;
      let pendingCount = 0;
      for (const pr of progressRows || []) {
        progressMap.set(pr.offer_id, pr);
        if (pr.progress_status === "started") startedCount++;
        if (pr.progress_status === "pending") pendingCount++;
      }

      let completedCount = 0;
      let totalEarned = 0;
      for (const comp of completionRows || []) {
        if (comp.status === "credited" || comp.status === "partially_reversed") {
          completedCount++;
          totalEarned += Math.max(0, Number(comp.user_reward || 0));
        }
      }

      const sanitizedAll = catalogRows
        .filter((row: any) => {
          const prov = providerMap.get(row.provider_id);
          if (!prov || prov.status !== "active" || prov.is_visible === false) return false;
          if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return false;
          return true;
        })
        .map((row: any) => sanitizeOfferForClient(row, providerMap, progressMap, userCountry, userDevice))
        .filter((o: any) => showIneligibleOffers || o.eligible === true);

      // Apply user filters
      let filtered = sanitizedAll.filter((o: any) => {
        if (category !== "all" && o.category !== category) return false;
        if (providerFilter !== "all" && o.provider_key !== providerFilter) return false;
        if (search) {
          const hay = `${o.title} ${o.description} ${o.provider_name}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      if (sort === "highest") {
        filtered.sort((a: any, b: any) => b.user_reward - a.user_reward);
      } else if (sort === "fastest") {
        filtered.sort((a: any, b: any) => (a.estimated_time ?? 999) - (b.estimated_time ?? 999));
      } else if (sort === "newest") {
        filtered.sort(
          (a: any, b: any) => new Date(b.synced_at || 0).getTime() - new Date(a.synced_at || 0).getTime()
        );
      } else {
        filtered.sort((a: any, b: any) => {
          if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
          if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
          return b.user_reward - a.user_reward;
        });
      }

      const adapterStatusMap = new Map(getAllProviderStatuses().map((s) => [s.providerKey, s]));

      const partnerWalls = (providers || [])
        .filter((p: any) => p.is_visible !== false && (p.status === "active" || p.status === "pending_approval"))
        .map((p: any) => {
          const st = adapterStatusMap.get(p.provider_key);
          return {
            provider_key: p.provider_key,
            display_name: p.display_name,
            integration_type: p.integration_type,
            status: p.status,
            is_visible: p.is_visible !== false,
            supports_custom_listing: Boolean(p.custom_listing_enabled || st?.supportsCustomListing),
            supports_hosted_wall: Boolean(st?.supportsHostedWall || p.hosted_wall_url_template),
            configured_for_wall: Boolean(st?.supportsHostedWall),
            configured_for_api: Boolean(st?.configuredForApi),
            categories: Array.isArray(p.metadata?.categories) ? p.metadata.categories : [],
            note: null,
          };
        });

      const availableCategories = Array.from(new Set(sanitizedAll.map((o: any) => o.category)));

      return successResponse(
        {
          offers: filtered,
          totalCatalogOffers: sanitizedAll.length,
          availableCategories,
          partnerWalls,
          vpnBlocked: vpnCheck.blocked,
          vpnReason: vpnCheck.blocked ? (vpnCheck.reason || "VPN or Proxy detected") : null,
          showIneligibleOffers,
          detectedContext: {
            country: userCountry,
            device: userDevice,
          },
          userSummary: {
            startedCount,
            pendingCount,
            completedCount,
            totalEarned: Math.round(totalEarned * 100) / 100,
          },
        },
        200,
        req
      );
    }

    // ========================================================================
    // 2. GET SINGLE OFFER DETAILS
    // ========================================================================
    if (action === "get_offer_details") {
      const offerId = String(body.offerId || url.searchParams.get("offerId") || "").trim();
      if (!offerId || !isValidUuid(offerId)) {
        throw new AppError("Valid offerId required.", 400, "INVALID_OFFER_ID");
      }

      const [{ data: offerRow, error: offerErr }, { data: progress }, { data: disputes }, { data: clicks }] =
        await Promise.all([
          supabaseAdmin.from("offers").select("*").eq("id", offerId).maybeSingle(),
          supabaseAdmin
            .from("offer_user_status")
            .select("*")
            .eq("user_id", verifiedUser.id)
            .eq("offer_id", offerId)
            .maybeSingle(),
          supabaseAdmin
            .from("offer_disputes")
            .select("id, reason, status, admin_note, created_at, resolved_at")
            .eq("user_id", verifiedUser.id)
            .eq("offer_id", offerId)
            .order("created_at", { ascending: false }),
          supabaseAdmin
            .from("offer_clicks")
            .select("id, opaque_click_id, status, clicked_at, expires_at")
            .eq("user_id", verifiedUser.id)
            .eq("offer_id", offerId)
            .order("clicked_at", { ascending: false })
            .limit(3),
        ]);

      if (offerErr || !offerRow) {
        throw new AppError("Offer not found.", 404, "OFFER_NOT_FOUND");
      }

      const { data: provRow } = await supabaseAdmin
        .from("offer_providers")
        .select("id, provider_key, display_name, status, is_visible")
        .eq("id", offerRow.provider_id)
        .maybeSingle();

      if (!offerRow.is_active || !provRow || provRow.status !== "active" || provRow.is_visible === false) {
        throw new AppError("Offer not found.", 404, "OFFER_NOT_FOUND");
      }

      const provMap = new Map([[provRow.id, provRow]]);
      const progMap = new Map(progress ? [[offerId, progress]] : []);

      return successResponse(
        {
          offer: sanitizeOfferForClient(offerRow, provMap, progMap, userCountry, userDevice),
          progress: progress || null,
          clicks: clicks || [],
          disputes: disputes || [],
        },
        200,
        req
      );
    }

    // ========================================================================
    // 3. GET USER OFFER HISTORY (STARTED / PENDING / COMPLETED / REVERSED)
    // ========================================================================
    if (action === "get_user_history") {
      const [{ data: statusRows }, { data: compRows }, { data: disputeRows }, { data: legacyLogs }] =
        await Promise.all([
          supabaseAdmin
            .from("offer_user_status")
            .select("id, offer_id, click_id, progress_status, reward_amount, status_note, started_at, completed_at, last_updated_at, offer:offers(id, title, category, user_reward, thumbnail_url, provider:offer_providers(provider_key, display_name))")
            .eq("user_id", verifiedUser.id)
            .order("last_updated_at", { ascending: false })
            .limit(50),
          supabaseAdmin
            .from("offer_completions")
            .select("id, offer_id, external_transaction_id, user_reward, reversed_amount, status, credited_at, reversed_at, created_at, offer:offers(title, category), provider:offer_providers(provider_key, display_name)")
            .eq("user_id", verifiedUser.id)
            .order("created_at", { ascending: false })
            .limit(50),
          supabaseAdmin
            .from("offer_disputes")
            .select("id, offer_id, reason, status, admin_note, created_at, resolved_at, offer:offers(title)")
            .eq("user_id", verifiedUser.id)
            .order("created_at", { ascending: false })
            .limit(25),
          supabaseAdmin
            .from("offerwall_logs")
            .select("id, provider, external_transaction_id, amount, status, created_at")
            .eq("user_id", verifiedUser.id)
            .order("created_at", { ascending: false })
            .limit(30),
        ]);

      return successResponse(
        {
          progressItems: statusRows || [],
          completions: compRows || [],
          disputes: disputeRows || [],
          legacyLogs: legacyLogs || [],
        },
        200,
        req
      );
    }

    // ========================================================================
    // 4. SUBMIT MISSING REWARD DISPUTE
    // ========================================================================
    if (action === "submit_dispute") {
      const disputeLimit = await checkDistributedRateLimit(supabaseAdmin, `offers_dispute_${verifiedUser.id}`, 5, 600);
      if (!disputeLimit.allowed) {
        throw new AppError("You have submitted several reward reviews recently. Please wait a few minutes.", 429, "RATE_LIMIT_EXCEEDED");
      }

      const offerId = body.offerId ? String(body.offerId).trim() : null;
      const clickId = body.clickId ? String(body.clickId).trim() : null;
      const reason = sanitizeString(body.reason || "", 500);

      if (reason.length < 10) {
        throw new AppError("Please explain what you completed (minimum 10 characters).", 400, "INVALID_REASON");
      }
      if (offerId && !isValidUuid(offerId)) {
        throw new AppError("Invalid offerId.", 400, "INVALID_OFFER_ID");
      }
      if (clickId && !isValidUuid(clickId)) {
        throw new AppError("Invalid clickId.", 400, "INVALID_CLICK_ID");
      }

      let providerId: string | null = null;
      let resolvedClickId: string | null = null;

      if (offerId) {
        const { data: off } = await supabaseAdmin
          .from("offers")
          .select("id, provider_id")
          .eq("id", offerId)
          .maybeSingle();
        if (!off) throw new AppError("Offer not found.", 404, "OFFER_NOT_FOUND");
        providerId = off.provider_id;

        const { data: openDup } = await supabaseAdmin
          .from("offer_disputes")
          .select("id")
          .eq("user_id", verifiedUser.id)
          .eq("offer_id", offerId)
          .in("status", ["open", "investigating"])
          .maybeSingle();

        if (openDup) {
          throw new AppError("You already have an open support review for this offer.", 409, "DUPLICATE_DISPUTE");
        }
      }

      if (clickId) {
        const { data: clk } = await supabaseAdmin
          .from("offer_clicks")
          .select("id, offer_id, provider_id")
          .eq("id", clickId)
          .eq("user_id", verifiedUser.id)
          .maybeSingle();
        if (clk && (!offerId || !clk.offer_id || clk.offer_id === offerId)) {
          resolvedClickId = clk.id;
          providerId = providerId || clk.provider_id;
        }
      }

      const { data: created, error: insErr } = await supabaseAdmin
        .from("offer_disputes")
        .insert({
          user_id: verifiedUser.id,
          offer_id: offerId,
          provider_id: providerId,
          click_id: resolvedClickId,
          reason,
          status: "open",
        })
        .select("id, status, created_at")
        .single();

      if (insErr) throw insErr;

      return successResponse({ dispute: created, message: "Reward review ticket submitted." }, 201, req);
    }

    throw new AppError(`Unknown offers_api action '${action}'`, 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err, req);
  }
});
