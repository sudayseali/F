import {
  ArrowLeft, ExternalLink, RotateCw,
  Layers, History, AlertCircle
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useTelegram } from "../contexts/TelegramContext";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics, tgBackButton, openTgLink } from "../lib/telegram";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner } from "../components";
import { OfferHistoryView } from "../components/offers/OfferHistoryView";
import { PartnerWallsSection } from "../components/offers/PartnerWallsSection";
import { APP_CONFIG } from "../config/appConfig";
import { formatUsd } from "../lib/utils";
import type {
  OfferDisputeItem,
  OfferHistoryProgressItem,
  OfferUserSummary,
  PartnerWallInfo,
} from "../types";

type OfferwallTab = "partners" | "history";

const FALLBACK_PARTNER_WALLS: PartnerWallInfo[] = [
  {
    provider_key: "mylead",
    display_name: "MyLead",
    integration_type: "hosted_wall",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: true,
    categories: ["games", "apps", "surveys", "registration"],
    note: "Games, apps, surveys & multi-reward campaigns.",
  },
  {
    provider_key: "cpx",
    display_name: "CPX Research",
    integration_type: "survey_api",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["surveys"],
    note: "Paid market research surveys with instant credit.",
  },
  {
    provider_key: "ayet",
    display_name: "ayeT-Studios",
    integration_type: "hybrid",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["games", "apps"],
    note: "Level-based mobile games and app installs.",
  },
  {
    provider_key: "torox",
    display_name: "Torox",
    integration_type: "hybrid",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["games", "apps", "registration"],
    note: "Multi-stage gaming and registration rewards.",
  },
  {
    provider_key: "lootably",
    display_name: "Lootably",
    integration_type: "hybrid",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["apps", "games", "surveys"],
    note: "Interactive mobile apps and high-converting offers.",
  },
  {
    provider_key: "adgate",
    display_name: "AdGate Media",
    integration_type: "hybrid",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["apps", "games", "trial"],
    note: "Global app discovery and trial offers.",
  },
  {
    provider_key: "tapjoy",
    display_name: "Tapjoy",
    integration_type: "hosted_wall",
    status: "active",
    supports_custom_listing: false,
    supports_hosted_wall: true,
    configured_for_wall: false,
    categories: ["games", "apps"],
    note: "Hosted Partner Wall integration.",
  },
];

const CATEGORY_FILTERS = [
  { key: "all", label: "All" },
  { key: "games", label: "Games" },
  { key: "apps", label: "Apps" },
  { key: "surveys", label: "Surveys" },
  { key: "registration", label: "Sign Up" },
];

export function Offerwall() {
  const { user, refreshUser } = useTelegram();
  const [searchParams] = useSearchParams();

  const initialCategory = searchParams.get("category")?.toLowerCase() || "all";
  const validInitialCategory = CATEGORY_FILTERS.some((c) => c.key === initialCategory)
    ? initialCategory
    : "all";

  const [mainTab, setMainTab] = useState<OfferwallTab>("partners");
  const [category, setCategory] = useState(validInitialCategory);

  const [partnerWalls, setPartnerWalls] = useState<PartnerWallInfo[]>(FALLBACK_PARTNER_WALLS);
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

  const [activeWallUrl, setActiveWallUrl] = useState<string | null>(null);
  const [activeWallName, setActiveWallName] = useState("");
  const [iframeLoading, setIframeLoading] = useState(true);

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

  useEffect(() => {
    const paramCat = searchParams.get("category")?.toLowerCase();
    if (paramCat && CATEGORY_FILTERS.some((c) => c.key === paramCat)) {
      setCategory(paramCat);
      setMainTab("partners");
    }
  }, [searchParams]);

  const loadPartnerWalls = useCallback(async () => {
    if (!user?.uuid) {
      setLoadingPartners(false);
      return;
    }
    setLoadingPartners(true);
    setPartnersError(null);
    try {
      const res = await invokeEdgeFunction<{
        partnerWalls?: PartnerWallInfo[];
        userSummary?: OfferUserSummary;
        vpnBlocked?: boolean;
        vpnReason?: string | null;
      }>("offers_api", {
        action: "list_marketplace",
        includeCpxLive: false,
      });

      setVpnBlockedReason(
        res?.vpnBlocked ? res.vpnReason || "VPN or Proxy detected. Turn off your VPN to unlock offers." : null
      );
      if (Array.isArray(res?.partnerWalls) && res.partnerWalls.length > 0) {
        setPartnerWalls(res.partnerWalls);
      }
      if (res?.userSummary) {
        setUserSummary(res.userSummary);
      }
    } catch (err: any) {
      setPartnersError(err?.message || "Unable to load offer partners right now.");
    } finally {
      setLoadingPartners(false);
    }
  }, [user?.uuid]);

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
        title: "History Unavailable",
        message: err?.message || "Could not load your offer history.",
        type: "error",
      });
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.uuid]);

  useEffect(() => {
    loadPartnerWalls();
  }, [loadPartnerWalls]);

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
    refreshUser?.();
    loadPartnerWalls();
  }, [refreshUser, loadPartnerWalls]);

  useEffect(() => {
    if (activeWallUrl) {
      tgBackButton.show(closeWallViewer);
      return () => tgBackButton.hide(closeWallViewer);
    }
    tgBackButton.hide();
  }, [activeWallUrl, closeWallViewer]);

  const sortedAndFilteredWalls = useMemo(() => {
    const filtered = partnerWalls.filter((w) => {
      if (category === "all") return true;
      const cats = (w.categories || []).map((c) => c.toLowerCase());
      return cats.includes(category);
    });

    return [...filtered].sort((a, b) => {
      const aReady = a.status === "active" && a.configured_for_wall ? 1 : 0;
      const bReady = b.status === "active" && b.configured_for_wall ? 1 : 0;
      if (aReady !== bReady) return bReady - aReady;
      if (a.provider_key === "mylead") return -1;
      if (b.provider_key === "mylead") return 1;
      return a.display_name.localeCompare(b.display_name);
    });
  }, [partnerWalls, category]);

  const handleLaunchWall = async (wall: PartnerWallInfo) => {
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setModalState({
        isOpen: true,
        title: "Authentication Required",
        message: `Please open Payvora via @${APP_CONFIG.telegram.botUsername} before opening partner offerwalls.`,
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
      if (!res?.trackingUrl) {
        throw new Error(`${wall.display_name} session is currently unavailable.`);
      }
      setActiveWallName(res.providerName || wall.display_name);
      setActiveWallUrl(res.trackingUrl);
      setIframeLoading(true);
    } catch {
      setModalState({
        isOpen: true,
        title: wall.display_name,
        message: `${wall.display_name} is temporarily unavailable. Please try again shortly.`,
        type: "info",
      });
    } finally {
      setLaunchingWallKey(null);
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
      title: "Support Ticket Submitted",
      message: "Our team received your missing-reward inquiry. You will receive a @PayvoraBot update once reviewed.",
      type: "success",
    });
    if (mainTab === "history") loadHistory();
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Offerwall Partner Hub Header */}
      <div className="hero-balance-card p-4 relative overflow-hidden">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-sky-200">
            Partner Offerwalls
          </span>
          <span className="text-xs font-extrabold text-emerald-300 tabular-nums whitespace-nowrap">
            Earned: ${formatUsd(userSummary.totalEarned)}
          </span>
        </div>

        <h2 className="text-xl font-black text-white tracking-tight">
          Payvora Offer Partners
        </h2>
        <p className="text-xs text-sky-100/85 mt-1 max-w-sm leading-relaxed">
          Tap any partner company below to open its tasks, games, and surveys directly inside Payvora.
        </p>

        <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/15 text-center">
          <div>
            <div className="text-[11px] font-medium text-sky-200/80">Started</div>
            <div className="text-sm font-black text-white tabular-nums">{userSummary.startedCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-sky-200/80">Pending</div>
            <div className="text-sm font-black text-amber-300 tabular-nums">{userSummary.pendingCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-sky-200/80">Completed</div>
            <div className="text-sm font-black text-emerald-300 tabular-nums">{userSummary.completedCount}</div>
          </div>
        </div>
      </div>

      {vpnBlockedReason && (
        <div className="card-glass-dark p-3.5 border-rose-500/40 bg-rose-950/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div className="font-bold text-rose-100">VPN or Proxy Detected</div>
              <div className="text-[11px] text-rose-200/80">
                Please disable your VPN or proxy connection, then tap Retry to unlock offers.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={loadPartnerWalls}
            className="px-3 min-h-[44px] rounded-xl bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-100 shrink-0 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary 2-Tab Navigation */}
      <div className="grid grid-cols-2 gap-1.5 bg-[#0b1329] p-1 rounded-2xl border border-white/10">
        {[
          { key: "partners" as const, label: "Offer Partners", icon: Layers },
          { key: "history" as const, label: "My Activity", icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = mainTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                tgHaptics.selection();
                setMainTab(tab.key);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? "bg-[#0284c7] text-white shadow-md shadow-sky-500/25"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* PARTNER COMPANIES VIEW */}
      {mainTab === "partners" && (
        <div className="space-y-3.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORY_FILTERS.map((item) => {
              const active = category === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setCategory(item.key);
                  }}
                  className={`px-4 min-h-[44px] rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors active:scale-95 ${
                    active
                      ? "bg-[#0284c7] text-white shadow-md shadow-sky-500/30"
                      : "bg-[#0c162e] text-slate-300 hover:text-white border border-white/10"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {partnersError && (
            <div className="card-glass-dark p-3.5 border-rose-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{partnersError}</span>
              </div>
              <button
                type="button"
                onClick={loadPartnerWalls}
                className="px-3.5 min-h-[44px] rounded-xl bg-white/10 text-xs font-bold text-white shrink-0 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          <PartnerWallsSection
            walls={sortedAndFilteredWalls}
            loading={loadingPartners}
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
            <h3 className="text-sm font-extrabold text-white">Report Missing Offer Reward</h3>
            <p className="text-xs text-slate-400">
              Include the date and goal or level completed (minimum 10 characters).
            </p>
            <textarea
              value={disputePrompt.reason}
              onChange={(e) => setDisputePrompt((prev) => ({ ...prev, reason: e.target.value }))}
              rows={3}
              placeholder="Explain what step or level you finished..."
              className="w-full rounded-xl bg-[#030712] border border-white/10 p-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputePrompt((prev) => ({ ...prev, open: false }))}
                className="px-4 min-h-[44px] text-xs font-bold text-slate-400"
              >
                Cancel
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
                      title: "Could Not Submit",
                      message: err?.message || "Please try again.",
                      type: "error",
                    });
                  }
                }}
                className="px-4 min-h-[44px] rounded-xl bg-sky-600 text-xs font-bold text-white disabled:opacity-50"
              >
                {disputePrompt.submitting ? "Submitting..." : "Submit Review"}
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
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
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
                    const iframe = document.getElementById("offerwall-frame") as HTMLIFrameElement;
                    if (iframe) iframe.src = activeWallUrl;
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white rounded-lg active:scale-95"
                  title="Reload"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openTgLink(activeWallUrl)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-[#38bdf8] rounded-lg active:scale-95"
                  title="Open in Browser"
                >
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 relative bg-[#030712]">
              {iframeLoading && (
                <div className="absolute inset-0 bg-[#030712] z-10 flex flex-col items-center justify-center gap-3">
                  <PayvoraSpinner size="lg" />
                  <p className="text-xs font-semibold text-slate-300">
                    Connecting to {activeWallName}...
                  </p>
                </div>
              )}
              <iframe
                id="offerwall-frame"
                src={activeWallUrl}
                title={activeWallName}
                onLoad={() => setIframeLoading(false)}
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
