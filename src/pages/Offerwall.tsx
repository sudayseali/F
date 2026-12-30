import {
  ArrowLeft,
  ExternalLink,
  RotateCw,
  AlertCircle,
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useTelegram } from "../contexts/TelegramContext";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics, tgBackButton, openTgLink } from "../lib/telegram";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner } from "../components";
import { OfferHistoryView } from "../components/offers/OfferHistoryView";
import { PartnerWallsSection } from "../components/offers/PartnerWallsSection";
import { NativeOffersSection } from "../components/offers/NativeOffersSection";
import { APP_CONFIG } from "../config/appConfig";
import { formatCoins } from "../lib/utils";
import { useI18n } from "../i18n";
import {
  CPAGRIP_LIVE_COOLDOWN_MS,
  fetchOfferwallMarketplace,
  readOfferwallCache,
  writeOfferwallCache,
  type OfferwallCacheSnapshot,
} from "../lib/offerwallCache";
import type {
  MarketplaceOffer,
  OfferDisputeItem,
  OfferHistoryProgressItem,
  OfferUserSummary,
  PartnerWallInfo,
} from "../types";

type OfferwallTab = "partners" | "direct" | "history";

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

export function Offerwall() {
  const { user, refreshUser } = useTelegram();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();

  const initialCategory = searchParams.get("category")?.toLowerCase() || "all";
  const initialTabParam = searchParams.get("tab")?.toLowerCase();
  const initialTab: OfferwallTab =
    initialTabParam === "direct" || initialTabParam === "history" || initialTabParam === "partners"
      ? initialTabParam
      : "partners";
  const [mainTab, setMainTab] = useState<OfferwallTab>(initialTab);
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
  const [iframeOverlayVisible, setIframeOverlayVisible] = useState(true);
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
    const paramTab = searchParams.get("tab")?.toLowerCase();
    if (paramTab === "direct" || paramTab === "history" || paramTab === "partners") {
      setMainTab(paramTab);
    } else if (paramCat) {
      setMainTab("partners");
    }
    if (paramCat) {
      setCategory(paramCat);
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
      const snap = await fetchOfferwallMarketplace(userUuid, { includeCpagripLive });

      if (activeUserRef.current !== userUuid || seq !== requestSeqRef.current) {
        return;
      }

      setVpnBlockedReason(snap.vpnBlockedReason);
      setPartnersError(null);
      setCatalogOffers(snap.offers);
      setPartnerWalls(snap.partnerWalls);
      setUserSummary(snap.userSummary);
      cacheSnapshotRef.current = snap;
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
      setVpnBlockedReason(cached.vpnBlockedReason);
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
    setIframeOverlayVisible(true);
    setIframeSlowHint(false);
    refreshUser?.();
    void loadPartnerWalls({ silent: true, includeCpagripLive: false });
  }, [refreshUser, loadPartnerWalls]);

  useEffect(() => {
    if (!activeWallUrl || !iframeLoading) {
      setIframeOverlayVisible(false);
      setIframeSlowHint(false);
      return;
    }
    setIframeOverlayVisible(true);
    // Reveal whatever the partner has already painted quickly instead of hiding it behind a white spinner
    const revealTimer = window.setTimeout(() => {
      setIframeOverlayVisible(false);
    }, 2500);
    // Show non-blocking Open in Browser bar if partner blocks iframes or loads very slowly
    const slowTimer = window.setTimeout(() => {
      setIframeSlowHint(true);
    }, 5500);
    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(slowTimer);
    };
  }, [activeWallUrl, iframeLoading, iframeReloadKey]);

  useEffect(() => {
    if (activeWallUrl) {
      tgBackButton.show(closeWallViewer);
      return () => tgBackButton.hide(closeWallViewer);
    }
    tgBackButton.hide();
    return undefined;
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
      setIframeOverlayVisible(true);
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
            vpnBlockedReason,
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
    <div className="space-y-5 pb-4">
      {/* Header Summary */}
      <section className="pt-1 space-y-1.5">
        <h1
          className="text-2xl font-bold text-[#0B1528] tracking-[-0.025em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {t.offerwall.chooseOfferwall}
        </h1>
        <p className="text-[13px] text-[#5B6B84] leading-relaxed">
          {t.offerwall.chooseDesc}
        </p>
        <div className="pt-1 flex items-center gap-1.5 text-xs tabular-nums">
          <span className="font-semibold text-[#059669]">
            {t.offerwall.earnedLabel(formatCoins(userSummary.totalEarned))}
          </span>
          <span className="text-[#8A99B0]" aria-hidden="true">·</span>
          <span className="text-[#5B6B84]">
            {t.offerwall.completedLabel(userSummary.completedCount)}
          </span>
        </div>
      </section>

      {vpnBlockedReason && (
        <div className="rounded-xl p-3.5 border border-[#DC2626]/25 bg-[#DC2626]/10 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs min-w-0">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-[#0B1528]">{t.offerwall.vpnDetectedTitle}</div>
              <div className="text-[11px] text-[#B91C1C] mt-0.5 leading-relaxed">
                {t.offerwall.vpnDetectedDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadPartnerWalls({ silent: false, includeCpagripLive: false })}
            className="px-3.5 min-h-[40px] rounded-xl bg-[#E6EFFC] hover:bg-[#DCE8FD] text-xs font-semibold text-[#0B1528] shrink-0 whitespace-nowrap cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Segmented Switcher: Partners | Direct | Activity */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white border border-[#E3ECFA]">
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setMainTab("partners");
          }}
          className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
            mainTab === "partners"
              ? "bg-[#0D5BFF] text-white shadow-[0_2px_8px_rgba(13,91,255,0.22)]"
              : "text-[#5B6B84] hover:text-[#0B1528]"
          }`}
        >
          {t.offerwall.partnersBtn}
        </button>
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setMainTab("direct");
          }}
          className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate flex items-center justify-center gap-1 ${
            mainTab === "direct"
              ? "bg-[#0D5BFF] text-white shadow-[0_2px_8px_rgba(13,91,255,0.22)]"
              : "text-[#5B6B84] hover:text-[#0B1528]"
          }`}
        >
          <span>Direct</span>
          {catalogOffers.length > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                mainTab === "direct"
                  ? "bg-white/20 text-white"
                  : "bg-[#EEF4FF] text-[#0D5BFF]"
              }`}
            >
              {catalogOffers.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setMainTab("history");
          }}
          className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
            mainTab === "history"
              ? "bg-[#0D5BFF] text-white shadow-[0_2px_8px_rgba(13,91,255,0.22)]"
              : "text-[#5B6B84] hover:text-[#0B1528]"
          }`}
        >
          {t.offerwall.activityBtn}
        </button>
      </div>

      {partnersError && (mainTab === "partners" || mainTab === "direct") && (
        <div className="rounded-xl p-3.5 border border-[#DC2626]/25 bg-[#DC2626]/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#B91C1C] min-w-0">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
            <span className="truncate">{partnersError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadPartnerWalls({ silent: false, includeCpagripLive: false })}
            className="px-3.5 min-h-[40px] rounded-xl bg-[#E6EFFC] text-xs font-semibold text-[#0B1528] shrink-0 whitespace-nowrap cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {mainTab === "partners" && (
        <div className="space-y-4">
          {category !== "all" && (
            <div className="flex items-center justify-between px-0.5 text-xs text-[#5B6B84]">
              <span>{t.offerwall.showingCategory(category)}</span>
              <button
                type="button"
                onClick={() => setCategory("all")}
                className="text-[#0B1528] font-semibold min-h-[36px] px-2 hover:underline cursor-pointer"
              >
                {t.offerwall.showAll}
              </button>
            </div>
          )}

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

      {mainTab === "direct" && (
        <div className="space-y-4">
          {loadingPartners && catalogOffers.length === 0 ? (
            <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
              {[1, 2, 3].map((i) => (
                <div key={i} className="p-4 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl skeleton-bar shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-36 rounded skeleton-bar" />
                    <div className="h-3 w-24 rounded skeleton-bar" />
                  </div>
                  <div className="h-4 w-16 rounded skeleton-bar" />
                </div>
              ))}
            </div>
          ) : catalogOffers.length === 0 ? (
            <div className="surface-card p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0B1528]">No direct offers available</p>
              <p className="text-xs text-[#5B6B84] leading-relaxed">
                Check back soon or browse our live Offerwall Partners for more rewards.
              </p>
              <button
                type="button"
                onClick={() => {
                  tgHaptics.selection();
                  setMainTab("partners");
                }}
                className="btn-secondary inline-flex items-center justify-center px-4 min-h-[40px] rounded-xl text-xs mt-1 cursor-pointer"
              >
                {t.offerwall.partnersBtn}
              </button>
            </div>
          ) : (
            <NativeOffersSection
              offers={catalogOffers}
              launchingOfferId={launchingOfferId}
              onLaunchOffer={handleLaunchOffer}
            />
          )}
        </div>
      )}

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

      {disputePrompt.open && (
        <div className="fixed inset-0 z-50 bg-[#0B1528]/45 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#DCE6F7] p-5 space-y-3.5">
            <h3 className="text-base font-semibold text-[#0B1528]">{t.offerwall.reportTitle}</h3>
            <p className="text-xs text-[#5B6B84] leading-relaxed">
              {t.offerwall.reportDesc}
            </p>
            <textarea
              value={disputePrompt.reason}
              onChange={(e) => setDisputePrompt((prev) => ({ ...prev, reason: e.target.value }))}
              rows={3}
              placeholder={t.offerwall.reportPlaceholder}
              className="w-full rounded-xl bg-[#F5F8FF] border border-[#DCE6F7] p-3 text-xs text-[#0B1528] placeholder:text-[#8A99B0] focus:outline-none focus:border-[#0D5BFF]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputePrompt((prev) => ({ ...prev, open: false }))}
                className="px-4 min-h-[42px] rounded-xl text-xs font-semibold text-[#5B6B84] hover:text-[#0B1528] cursor-pointer"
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
                className="btn-primary px-4 min-h-[42px] rounded-xl text-xs disabled:opacity-45 cursor-pointer"
              >
                {disputePrompt.submitting ? t.offerwall.submitting : t.offerwall.submitReview}
              </button>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {activeWallUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-[#F5F8FF] flex flex-col"
          >
            <div className="h-14 bg-[#F5F8FF] border-b border-[#E3ECFA] px-3 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={closeWallViewer}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1528] active:opacity-70 min-h-[44px] px-2 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                <span>{t.common.back}</span>
              </button>

              <div className="text-sm font-semibold text-[#0B1528] truncate max-w-[180px]">
                {activeWallName}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.impact("light");
                    setIframeLoading(true);
                    setIframeOverlayVisible(true);
                    setIframeSlowHint(false);
                    setIframeReloadKey((k) => k + 1);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#5B6B84] hover:text-[#0B1528] rounded-lg active:scale-95 cursor-pointer"
                  title={t.offerwall.reloadTitle}
                >
                  <RotateCw className={`w-4 h-4 ${iframeLoading ? "animate-spin text-[#0D5BFF]" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => openTgLink(activeWallUrl)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#5B6B84] hover:text-[#0B1528] rounded-lg active:scale-95 cursor-pointer"
                  title={t.offerwall.openBrowserTitle}
                >
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>

            {iframeLoading && (
              <div className="h-[2.5px] w-full bg-[#E3ECFA] overflow-hidden shrink-0">
                <div className="h-full w-2/5 bg-[#0D5BFF] rounded-full animate-pulse" />
              </div>
            )}

            <div className="flex-1 relative bg-[#F5F8FF]">
              {iframeOverlayVisible && (
                <div className="absolute inset-0 bg-[#F5F8FF] z-10 flex flex-col items-center justify-center gap-3 px-6 text-center pointer-events-none">
                  <PayvoraSpinner size="lg" className="text-[#0D5BFF]" />
                  <p className="text-xs font-medium text-[#5B6B84]">
                    {t.offerwall.connectingTo(activeWallName)}
                  </p>
                </div>
              )}

              <iframe
                key={`${activeWallUrl}-${iframeReloadKey}`}
                id="offerwall-frame"
                src={activeWallUrl}
                title={activeWallName}
                loading="eager"
                onLoad={() => {
                  setIframeLoading(false);
                  setIframeOverlayVisible(false);
                  setIframeSlowHint(false);
                }}
                className="w-full h-full border-0"
                allow="fullscreen"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
                referrerPolicy="strict-origin-when-cross-origin"
              />

              {iframeSlowHint && iframeLoading && (
                <div className="absolute inset-x-3 bottom-3 z-20 surface-card px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <p className="text-[11px] text-[#5B6B84] leading-snug min-w-0">
                    Slow or blocked inside Telegram? Open directly for full speed.
                  </p>
                  <button
                    type="button"
                    onClick={() => openTgLink(activeWallUrl)}
                    className="btn-primary min-h-[38px] px-3.5 rounded-xl text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.offerwall.openBrowserTitle}</span>
                  </button>
                </div>
              )}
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
