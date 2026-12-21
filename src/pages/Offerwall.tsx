import {
  ArrowLeft, ExternalLink, RotateCw,
  Layers, History, AlertCircle, Star
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useTelegram } from "../contexts/TelegramContext";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics, tgBackButton, openTgLink } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner } from "../components";
import { OfferHistoryView } from "../components/offers/OfferHistoryView";
import { PartnerWallsSection } from "../components/offers/PartnerWallsSection";
import { NativeOffersSection } from "../components/offers/NativeOffersSection";
import { APP_CONFIG } from "../config/appConfig";
import { formatCoins } from "../lib/utils";
import { useI18n } from "../i18n";
import type {
  MarketplaceOffer,
  OfferDisputeItem,
  OfferHistoryProgressItem,
  OfferUserSummary,
  PartnerWallInfo,
} from "../types";

type OfferwallTab = "partners" | "history";

function isSafeHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const PARTNER_DISPLAY_ORDER = ["cpagrip", "mylead", "ayet", "lootably", "torox", "adgate", "cpx", "tapjoy"];

interface OfferwallCacheSnapshot {
  offers: MarketplaceOffer[];
  partnerWalls: PartnerWallInfo[];
  userSummary: OfferUserSummary;
  updatedAt: number;
  lastCpagripSyncAt: number;
}

const OFFERWALL_CACHE_PREFIX = "payvora_offerwall_cache_v1_";
const OFFERWALL_CACHE_MAX_AGE_MS = 5 * 60 * 1000;
const CPAGRIP_LIVE_COOLDOWN_MS = 60 * 1000;
const offerwallMemoryCache = new Map<string, OfferwallCacheSnapshot>();

function readOfferwallCache(userUuid: string): OfferwallCacheSnapshot | null {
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
      updatedAt: parsed.updatedAt,
      lastCpagripSyncAt: typeof parsed.lastCpagripSyncAt === "number" ? parsed.lastCpagripSyncAt : 0,
    };
    offerwallMemoryCache.set(userUuid, snap);
    return snap;
  } catch {
    return null;
  }
}

function writeOfferwallCache(userUuid: string, snap: OfferwallCacheSnapshot): void {
  offerwallMemoryCache.set(userUuid, snap);
  try {
    sessionStorage.setItem(`${OFFERWALL_CACHE_PREFIX}${userUuid}`, JSON.stringify(snap));
  } catch {
    // Ignore storage quota or restricted WebView errors; memory cache still works.
  }
}

export function Offerwall() {
  const { user, refreshUser } = useTelegram();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();

  const initialCategory = searchParams.get("category")?.toLowerCase() || "all";
  const [mainTab, setMainTab] = useState<OfferwallTab>("partners");
  const [category, setCategory] = useState(initialCategory);

  const [catalogOffers, setCatalogOffers] = useState<MarketplaceOffer[]>([]);
  const [partnerWalls, setPartnerWalls] = useState<PartnerWallInfo[]>([]);
  const [userSummary, setUserSummary] = useState<OfferUserSummary>({
    startedCount: 0,
    pendingCount: 0,
    completedCount: 0,
    totalEarned: 0,
  });

  const [loadingPartners, setLoadingPartners] = useState(true);
  const [partnersError, setPartnersError] = useState<string | null>(null);
  const [vpnBlockedReason, setVpnBlockedReason] = useState<string | null>(null);
  const [launchingWallKey, setLaunchingWallKey] = useState<string | null>(null);
  const [launchingOfferId, setLaunchingOfferId] = useState<string | null>(null);

  const [activeWallUrl, setActiveWallUrl] = useState<string | null>(null);
  const [activeWallName, setActiveWallName] = useState("");
  const [iframeLoading, setIframeLoading] = useState(true);
  const [iframeReloadKey, setIframeReloadKey] = useState(0);
  const [iframeSlowHint, setIframeSlowHint] = useState(false);

  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyProgress, setHistoryProgress] = useState<OfferHistoryProgressItem[]>([]);
  const [historyDisputes, setHistoryDisputes] = useState<OfferDisputeItem[]>([]);
  const [historyLegacy, setHistoryLegacy] = useState<any[]>([]);

  const [disputePrompt, setDisputePrompt] = useState<{
    open: boolean;
    offerId: string;
    clickId?: string | null;
    reason: string;
    submitting: boolean;
  }>({ open: false, offerId: "", clickId: null, reason: "", submitting: false });

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "info" | "error" | "success";
  }>({ isOpen: false, title: "", message: "", type: "info" });

  const activeUserRef = useRef<string | null>(user?.uuid ?? null);
  const requestSeqRef = useRef(0);
  const cacheSnapshotRef = useRef<OfferwallCacheSnapshot | null>(null);

  useEffect(() => {
    activeUserRef.current = user?.uuid ?? null;
  }, [user?.uuid]);

  useEffect(() => {
    const paramCat = searchParams.get("category")?.toLowerCase();
    if (paramCat) {
      setCategory(paramCat);
      setMainTab("partners");
    }
  }, [searchParams]);

  const loadPartnerWalls = useCallback(async (opts?: { silent?: boolean; includeCpagripLive?: boolean }) => {
    const userUuid = user?.uuid;
    if (!userUuid) {
      setLoadingPartners(false);
      return;
    }

    const silent = Boolean(opts?.silent);
    const includeCpagripLive = Boolean(opts?.includeCpagripLive);
    const seq = ++requestSeqRef.current;

    if (!silent) {
      setLoadingPartners(true);
      setPartnersError(null);
    }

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

      if (activeUserRef.current !== userUuid || seq !== requestSeqRef.current) {
        return;
      }

      setVpnBlockedReason(
        res?.vpnBlocked ? res.vpnReason || "VPN or Proxy detected. Turn off your VPN to unlock offers." : null
      );
      setPartnersError(null);

      const prev = cacheSnapshotRef.current;
      const nextOffers = Array.isArray(res?.offers) ? res.offers : prev?.offers ?? [];
      const nextWalls = Array.isArray(res?.partnerWalls)
        ? res.partnerWalls.filter((w) => w.is_visible !== false)
        : prev?.partnerWalls ?? [];
      const nextSummary = res?.userSummary ?? prev?.userSummary ?? {
        startedCount: 0,
        pendingCount: 0,
        completedCount: 0,
        totalEarned: 0,
      };

      if (Array.isArray(res?.offers)) {
        setCatalogOffers(nextOffers);
      }
      if (Array.isArray(res?.partnerWalls)) {
        setPartnerWalls(nextWalls);
      }
      if (res?.userSummary) {
        setUserSummary(nextSummary);
      }

      const now = Date.now();
      const nextSnap: OfferwallCacheSnapshot = {
        offers: nextOffers,
        partnerWalls: nextWalls,
        userSummary: nextSummary,
        updatedAt: now,
        lastCpagripSyncAt: includeCpagripLive ? now : prev?.lastCpagripSyncAt ?? 0,
      };
      cacheSnapshotRef.current = nextSnap;
      writeOfferwallCache(userUuid, nextSnap);
    } catch (err: any) {
      if (activeUserRef.current !== userUuid || seq !== requestSeqRef.current) {
        return;
      }
      if (!silent) {
        setPartnersError(err?.message || t.offerwall.tryAgainMsg);
      }
    } finally {
      if (activeUserRef.current === userUuid && seq === requestSeqRef.current && !silent) {
        setLoadingPartners(false);
      }
    }
  }, [user?.uuid, t.offerwall.tryAgainMsg]);

  const loadHistory = useCallback(async () => {
    if (!user?.uuid) return;
    setHistoryLoading(true);
    try {
      const res = await invokeEdgeFunction<{
        progressItems?: OfferHistoryProgressItem[];
        disputes?: OfferDisputeItem[];
        legacyLogs?: any[];
      }>("offers_api", { action: "get_user_history" });

      setHistoryProgress(Array.isArray(res?.progressItems) ? res.progressItems : []);
      setHistoryDisputes(Array.isArray(res?.disputes) ? res.disputes : []);
      setHistoryLegacy(Array.isArray(res?.legacyLogs) ? res.legacyLogs : []);
    } catch (err: any) {
      setModalState({
        isOpen: true,
        title: t.offerwall.historyUnavailTitle,
        message: err?.message || t.offerwall.historyUnavailMsg,
        type: "error",
      });
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.uuid, t.offerwall.historyUnavailTitle, t.offerwall.historyUnavailMsg]);

  useEffect(() => {
    const userUuid = user?.uuid;
    if (!userUuid) {
      cacheSnapshotRef.current = null;
      setLoadingPartners(false);
      return;
    }

    const cached = readOfferwallCache(userUuid);
    let cancelled = false;

    if (cached) {
      cacheSnapshotRef.current = cached;
      setCatalogOffers(cached.offers);
      setPartnerWalls(cached.partnerWalls);
      setUserSummary(cached.userSummary);
      setPartnersError(null);
      setLoadingPartners(false);
    } else {
      cacheSnapshotRef.current = null;
    }

    void (async () => {
      await loadPartnerWalls({ silent: Boolean(cached), includeCpagripLive: false });
      if (cancelled || activeUserRef.current !== userUuid) return;
      const lastSync = cacheSnapshotRef.current?.lastCpagripSyncAt ?? 0;
      if (Date.now() - lastSync >= CPAGRIP_LIVE_COOLDOWN_MS) {
        await loadPartnerWalls({ silent: true, includeCpagripLive: true });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uuid, loadPartnerWalls]);

  useEffect(() => {
    if (mainTab === "history") {
      loadHistory();
    }
  }, [mainTab, loadHistory]);

  const closeWallViewer = useCallback(() => {
    tgHaptics.impact("light");
    setActiveWallUrl(null);
    setActiveWallName("");
    setIframeLoading(true);
    setIframeSlowHint(false);
    refreshUser?.();
    void loadPartnerWalls({ silent: true, includeCpagripLive: false });
  }, [refreshUser, loadPartnerWalls]);

  useEffect(() => {
    if (!activeWallUrl || !iframeLoading) {
      setIframeSlowHint(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIframeSlowHint(true);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [activeWallUrl, iframeLoading, iframeReloadKey]);

  useEffect(() => {
    if (activeWallUrl) {
      tgBackButton.show(closeWallViewer);
      return () => tgBackButton.hide(closeWallViewer);
    }
    tgBackButton.hide();
  }, [activeWallUrl, closeWallViewer]);

  const orderedWalls = useMemo(() => {
    const liveNativeProviders = new Set(catalogOffers.map((o) => o.provider_key));
    const filtered = partnerWalls.filter((w) => {
      if (
        !w.configured_for_wall &&
        (liveNativeProviders.has(w.provider_key) ||
          w.configured_for_api ||
          w.provider_key === "cpagrip")
      ) {
        return false;
      }
      if (category === "all") return true;
      const cats = (w.categories || []).map((c) => c.toLowerCase());
      return cats.includes(category);
    });

    return [...filtered].sort((a, b) => {
      const aLive = a.status === "active" && a.configured_for_wall ? 1 : 0;
      const bLive = b.status === "active" && b.configured_for_wall ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;

      const idxA = PARTNER_DISPLAY_ORDER.indexOf(a.provider_key);
      const idxB = PARTNER_DISPLAY_ORDER.indexOf(b.provider_key);
      if (idxA !== -1 || idxB !== -1) {
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      }
      return a.display_name.localeCompare(b.display_name);
    });
  }, [partnerWalls, catalogOffers, category]);

  const handleLaunchWall = async (wall: PartnerWallInfo) => {
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setModalState({
        isOpen: true,
        title: t.gates.authRequired,
        message: t.offerwall.authReqMsg(APP_CONFIG.telegram.botUsername),
        type: "error",
      });
      return;
    }

    setLaunchingWallKey(wall.provider_key);
    try {
      const res = await invokeEdgeFunction<{ trackingUrl?: string; providerName?: string }>(
        "offer_click",
        { providerKey: wall.provider_key }
      );
      const safeUrl = isSafeHttpsUrl(res?.trackingUrl);
      if (!safeUrl) {
        throw new Error(`${wall.display_name}: ${t.offerwall.tryAgainMsg}`);
      }
      setActiveWallName(res.providerName || wall.display_name);
      setActiveWallUrl(safeUrl);
      setIframeLoading(true);
      setIframeSlowHint(false);
      setIframeReloadKey((k) => k + 1);
    } catch (err: any) {
      const errMsg = typeof err?.message === "string" && err.message.trim()
        ? err.message
        : `${wall.display_name}: ${t.offerwall.tryAgainMsg}`;
      setModalState({
        isOpen: true,
        title: wall.display_name,
        message: errMsg,
        type: "info",
      });
    } finally {
      setLaunchingWallKey(null);
    }
  };

  const handleLaunchOffer = async (offer: MarketplaceOffer) => {
    tgHaptics.impact("medium");
    if (!user?.uuid) {
      setModalState({
        isOpen: true,
        title: t.gates.authRequired,
        message: t.offerwall.authReqMsg(APP_CONFIG.telegram.botUsername),
        type: "error",
      });
      return;
    }

    setLaunchingOfferId(offer.id);
    try {
      const res = await invokeEdgeFunction<{ trackingUrl?: string; providerName?: string }>(
        "offer_click",
        { offerId: offer.id }
      );
      const safeUrl = isSafeHttpsUrl(res?.trackingUrl);
      if (!safeUrl) {
        throw new Error(`${offer.provider_name}: ${t.offerwall.tryAgainMsg}`);
      }
      openTgLink(safeUrl);
      const shouldIncrementStarted =
        offer.progress_status === "available" || offer.progress_status === "failed";
      if (shouldIncrementStarted) {
        const updatedOffers = catalogOffers.map((item) =>
          item.id === offer.id ? { ...item, progress_status: "started" as const } : item
        );
        const updatedSummary: OfferUserSummary = {
          ...userSummary,
          startedCount: userSummary.startedCount + 1,
        };
        setCatalogOffers(updatedOffers);
        setUserSummary(updatedSummary);
        if (user?.uuid) {
          const snap: OfferwallCacheSnapshot = {
            offers: updatedOffers,
            partnerWalls,
            userSummary: updatedSummary,
            updatedAt: Date.now(),
            lastCpagripSyncAt: cacheSnapshotRef.current?.lastCpagripSyncAt ?? 0,
          };
          cacheSnapshotRef.current = snap;
          writeOfferwallCache(user.uuid, snap);
        }
      }
    } catch (err: any) {
      setModalState({
        isOpen: true,
        title: offer.provider_name,
        message:
          typeof err?.message === "string" && err.message.trim()
            ? err.message
            : `${offer.provider_name}: ${t.offerwall.tryAgainMsg}`,
        type: "info",
      });
    } finally {
      setLaunchingOfferId(null);
    }
  };

  const handleSubmitDispute = async (offerId: string, reason: string, clickId?: string | null) => {
    await invokeEdgeFunction("offers_api", {
      action: "submit_dispute",
      offerId,
      clickId: clickId || undefined,
      reason,
    });
    tgHaptics.notification("success");
    setModalState({
      isOpen: true,
      title: t.offerwall.ticketSubmittedTitle,
      message: t.offerwall.ticketSubmittedMsg(APP_CONFIG.telegram.botUsername),
      type: "success",
    });
    if (mainTab === "history") loadHistory();
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Choose an Offerwall Hero Banner matching mockup layout in Payvora dark colors */}
      <div className="hero-balance-card p-5 relative overflow-hidden flex items-center justify-between gap-3">
        <div className="absolute -right-6 -bottom-6 w-36 h-36 bg-sky-400/20 rounded-full blur-2xl pointer-events-none" />

        <div className="flex-1 min-w-0 relative z-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 mb-1.5">
            <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
            <span>{t.offerwall.earnMore}</span>
          </div>

          <h2 className="text-2xl font-black text-white tracking-tight leading-tight">
            {t.offerwall.chooseOfferwall}
          </h2>
          <p className="text-xs text-sky-100/85 mt-1 leading-relaxed max-w-[215px]">
            {t.offerwall.chooseDesc}
          </p>

          <div className="mt-2.5 text-[11px] font-semibold text-emerald-300 tabular-nums">
            {t.offerwall.earnedLabel(formatCoins(userSummary.totalEarned))}
            <span className="text-sky-200/70 font-normal"> · </span>
            <span className="text-sky-100/90">{t.offerwall.completedLabel(userSummary.completedCount)}</span>
          </div>
        </div>

        <div className="relative shrink-0 w-24 h-24 flex items-center justify-center">
          <img
            src={ASSETS_3D.giftBox}
            alt="Offerwall Rewards"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain drop-shadow-[0_12px_24px_rgba(2,132,199,0.6)]"
          />
        </div>
      </div>

      {vpnBlockedReason && (
        <div className="card-glass-dark p-3.5 border-rose-500/40 bg-rose-950/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div className="font-bold text-rose-100">{t.offerwall.vpnDetectedTitle}</div>
              <div className="text-[11px] text-rose-200/80">
                {t.offerwall.vpnDetectedDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadPartnerWalls({ silent: false, includeCpagripLive: false })}
            className="px-3.5 min-h-[44px] rounded-xl bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-100 shrink-0 whitespace-nowrap"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Clean Section Header & Activity Switcher */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#38bdf8] shrink-0" />
            <h3 className="text-base font-extrabold text-white tracking-tight truncate">
              {mainTab === "partners" ? t.offerwall.partnersTitle : t.offerwall.activityTitle}
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            {mainTab === "partners"
              ? t.offerwall.partnersSub
              : t.offerwall.activitySub}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setMainTab((prev) => (prev === "partners" ? "history" : "partners"));
          }}
          className="px-3.5 min-h-[44px] rounded-xl bg-[#0b1329] border border-white/10 text-xs font-bold text-sky-300 hover:text-white flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-95 transition-transform"
        >
          {mainTab === "partners" ? (
            <>
              <History className="w-3.5 h-3.5" />
              <span>{t.offerwall.activityBtn}</span>
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5" />
              <span>{t.offerwall.partnersBtn}</span>
            </>
          )}
        </button>
      </div>

      {/* PARTNER COMPANIES VIEW */}
      {mainTab === "partners" && (
        <div className="space-y-3">
          {category !== "all" && (
            <div className="flex items-center justify-between px-1 text-xs text-slate-400">
              <span>{t.offerwall.showingCategory(category)}</span>
              <button
                type="button"
                onClick={() => setCategory("all")}
                className="text-sky-400 font-bold min-h-[44px] px-2"
              >
                {t.offerwall.showAll}
              </button>
            </div>
          )}

          {partnersError && (
            <div className="card-glass-dark p-3.5 border-rose-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{partnersError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadPartnerWalls({ silent: false, includeCpagripLive: false })}
                className="px-3.5 min-h-[44px] rounded-xl bg-white/10 text-xs font-bold text-white shrink-0 whitespace-nowrap"
              >
                {t.common.retry}
              </button>
            </div>
          )}

          <NativeOffersSection
            offers={catalogOffers}
            launchingOfferId={launchingOfferId}
            onLaunchOffer={handleLaunchOffer}
          />

          <PartnerWallsSection
            walls={orderedWalls}
            loading={loadingPartners}
            isFiltered={category !== "all"}
            launchingProvider={launchingWallKey}
            onLaunchWall={handleLaunchWall}
            onResetFilters={() => setCategory("all")}
          />
        </div>
      )}

      {/* USER OFFER ACTIVITY & DISPUTES */}
      {mainTab === "history" && (
        <OfferHistoryView
          progressItems={historyProgress}
          disputes={historyDisputes}
          legacyLogs={historyLegacy}
          loading={historyLoading}
          onReportMissing={(offerId, clickId) =>
            setDisputePrompt({ open: true, offerId, clickId, reason: "", submitting: false })
          }
        />
      )}

      {/* History Dispute Modal */}
      {disputePrompt.open && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0b1329] border border-white/10 p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-white">{t.offerwall.reportTitle}</h3>
            <p className="text-xs text-slate-400">
              {t.offerwall.reportDesc}
            </p>
            <textarea
              value={disputePrompt.reason}
              onChange={(e) => setDisputePrompt((prev) => ({ ...prev, reason: e.target.value }))}
              rows={3}
              placeholder={t.offerwall.reportPlaceholder}
              className="w-full rounded-xl bg-[#030712] border border-white/10 p-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputePrompt((prev) => ({ ...prev, open: false }))}
                className="px-4 min-h-[44px] text-xs font-bold text-slate-400"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={disputePrompt.reason.trim().length < 10 || disputePrompt.submitting}
                onClick={async () => {
                  setDisputePrompt((prev) => ({ ...prev, submitting: true }));
                  try {
                    await handleSubmitDispute(
                      disputePrompt.offerId,
                      disputePrompt.reason.trim(),
                      disputePrompt.clickId
                    );
                    setDisputePrompt({ open: false, offerId: "", clickId: null, reason: "", submitting: false });
                  } catch (err: any) {
                    setDisputePrompt((prev) => ({ ...prev, submitting: false }));
                    setModalState({
                      isOpen: true,
                      title: t.offerwall.couldNotSubmitTitle,
                      message: err?.message || t.offerwall.tryAgainMsg,
                      type: "error",
                    });
                  }
                }}
                className="px-4 min-h-[44px] rounded-xl bg-sky-600 text-xs font-bold text-white disabled:opacity-50"
              >
                {disputePrompt.submitting ? t.offerwall.submitting : t.offerwall.submitReview}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Partner Wall Viewer Modal */}
      <AnimatePresence>
        {activeWallUrl && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#030712] flex flex-col"
          >
            <div className="h-14 bg-[#0c162e] border-b border-white/10 px-3 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={closeWallViewer}
                className="flex items-center gap-1.5 text-xs font-bold text-[#38bdf8] active:opacity-70 min-h-[44px] px-2.5 rounded-lg whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                <span>{t.common.back}</span>
              </button>

              <div className="text-xs font-bold text-white truncate max-w-[170px]">
                {activeWallName}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.impact("light");
                    setIframeLoading(true);
                    setIframeSlowHint(false);
                    setIframeReloadKey((k) => k + 1);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white rounded-lg active:scale-95"
                  title={t.offerwall.reloadTitle}
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openTgLink(activeWallUrl)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-[#38bdf8] rounded-lg active:scale-95"
                  title={t.offerwall.openBrowserTitle}
                >
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 relative bg-[#030712]">
              {iframeLoading && (
                <div className="absolute inset-0 bg-[#030712] z-10 flex flex-col items-center justify-center gap-3 px-6 text-center">
                  <PayvoraSpinner size="lg" />
                  <p className="text-xs font-semibold text-slate-300">
                    {t.offerwall.connectingTo(activeWallName)}
                  </p>
                  {iframeSlowHint && (
                    <button
                      type="button"
                      onClick={() => openTgLink(activeWallUrl)}
                      className="mt-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0284c7] text-white text-xs font-bold flex items-center gap-1.5 shadow-lg active:scale-95"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t.offerwall.openBrowserTitle}</span>
                    </button>
                  )}
                </div>
              )}
              <iframe
                key={`${activeWallUrl}-${iframeReloadKey}`}
                id="offerwall-frame"
                src={activeWallUrl}
                title={activeWallName}
                onLoad={() => {
                  setIframeLoading(false);
                  setIframeSlowHint(false);
                }}
                className="w-full h-full border-0"
                allow="fullscreen"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="no-referrer"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <TelegramModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
      />
    </div>
  );
}
