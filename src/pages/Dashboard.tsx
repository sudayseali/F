import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  AlertTriangle,
  Zap,
  Gift,
  Users,
  History,
  Share2,
  Diamond,
  Activity,
  Eye,
  EyeOff,
  TrendingUp,
  Clock,
} from "lucide-react";
import { useTelegram } from "../contexts/TelegramContext";
import { useState, useEffect } from "react";
import { supabase, invokeEdgeFunction } from "../lib/supabase";
import { Link } from "react-router-dom";
import { tgHaptics } from "../lib/telegram";
import { APP_CONFIG } from "../config/appConfig";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner } from "../components";
import { BalanceDisplay, useBalancePrivacy } from "../components/BalanceDisplay";
import { formatUsd, formatCoins } from "../lib/utils";
import { useI18n } from "../i18n";
import {
  fetchOfferwallMarketplace,
  prefetchOfferwallMarketplace,
  readOfferwallCache,
} from "../lib/offerwallCache";
import type { PartnerWallInfo } from "../types";

interface RecentTxItem {
  id: string;
  type: string;
  amount: number;
  description?: string | null;
  status?: string | null;
  created_at: string;
}

const PARTNER_META: Record<string, { monogram: string; bg: string; text: string; icon?: string }> = {
  torox: { monogram: "TX", bg: "bg-[#F3E8FF]", text: "text-[#7C3AED]" },
  lootably: { monogram: "LB", bg: "bg-[#FFF1E6]", text: "text-[#EA580C]" },
  ayet: { monogram: "aT", bg: "bg-[#E8F1FF]", text: "text-[#0D5BFF]" },
  adgate: { monogram: "AG", bg: "bg-[#E6F9F0]", text: "text-[#059669]" },
  cpx: { monogram: "CX", bg: "bg-[#EFEAFF]", text: "text-[#6D28D9]" },
  cpagrip: { monogram: "CG", bg: "bg-[#E8F1FF]", text: "text-[#0D5BFF]" },
  mylead: {
    monogram: "ML",
    bg: "bg-[#E6F9F0]",
    text: "text-[#059669]",
    icon: "/assets/aistudio/file_000000004e249208a12ef696059e2c9e_d768f1d4.png",
  },
  tapjoy: { monogram: "TJ", bg: "bg-[#FFF1E6]", text: "text-[#EA580C]" },
};

const PARTNER_DISPLAY_ORDER = ["cpagrip", "mylead", "ayet", "lootably", "torox", "adgate", "cpx", "tapjoy"];

function getActiveVisibleWalls(walls: PartnerWallInfo[]): PartnerWallInfo[] {
  return [...walls]
    .filter((w) => w.is_visible !== false && w.status === "active" && Boolean(w.configured_for_wall))
    .sort((a, b) => {
      const idxA = PARTNER_DISPLAY_ORDER.indexOf(a.provider_key);
      const idxB = PARTNER_DISPLAY_ORDER.indexOf(b.provider_key);
      if (idxA !== -1 || idxB !== -1) {
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      }
      return a.display_name.localeCompare(b.display_name);
    });
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function Dashboard() {
  const { user, runtimeConfig, refreshUser } = useTelegram();
  const { t } = useI18n();
  const [balanceHidden, toggleBalanceHidden] = useBalancePrivacy();

  const balance = user?.balance || 0;
  const dailyPts = runtimeConfig.dailyCheckInPoints;
  const dailyEnabled = runtimeConfig.dailyCheckInEnabled;
  const referralPct = runtimeConfig.referralBonusPercent;

  const [stats, setStats] = useState({
    completed: 0,
    pending: 0,
  });
  const [recentActivity, setRecentActivity] = useState<RecentTxItem[]>([]);
  const [activePartners, setActivePartners] = useState<PartnerWallInfo[]>([]);
  const [partnersLoaded, setPartnersLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isClaiming, setIsClaiming] = useState(false);
  const [dailyClaimed, setDailyClaimed] = useState(false);

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "info" | "error" | "success";
  }>({
    isOpen: false,
    title: "",
    message: "",
    type: "info",
  });

  useEffect(() => {
    async function fetchStatsAndDailyState() {
      if (!user?.uuid) {
        setLoading(false);
        return;
      }

      try {
        const [summaryRes, txRes] = await Promise.all([
          supabase.rpc("get_my_dashboard_summary"),
          supabase
            .from("transactions")
            .select("id, type, amount, description, status, created_at")
            .eq("user_id", user.uuid)
            .order("created_at", { ascending: false })
            .limit(4),
        ]);

        if (Array.isArray(txRes.data)) {
          setRecentActivity(txRes.data as RecentTxItem[]);
        }

        if (!summaryRes.error && summaryRes.data && typeof summaryRes.data === "object") {
          const s = summaryRes.data as {
            completed_count?: number;
            pending_count?: number;
            last_daily_claim_at?: string | null;
          };
          setStats({
            completed: Number(s.completed_count || 0),
            pending: Number(s.pending_count || 0),
          });
          if (s.last_daily_claim_at) {
            const lastClaimMs = new Date(s.last_daily_claim_at).getTime();
            if (Number.isFinite(lastClaimMs) && Date.now() - lastClaimMs < 24 * 3600 * 1000) {
              setDailyClaimed(true);
            }
          }
          return;
        }

        const [subsRes, userRes] = await Promise.all([
          supabase
            .from("submissions")
            .select("status")
            .eq("user_id", user.uuid),
          supabase
            .from("users")
            .select("last_daily_claim_at")
            .eq("id", user.uuid)
            .maybeSingle(),
        ]);

        if (subsRes.data) {
          setStats({
            completed: subsRes.data.filter((s) => s.status === "approved").length,
            pending: subsRes.data.filter((s) => s.status === "pending").length,
          });
        }

        if (userRes.data?.last_daily_claim_at) {
          const lastClaimMs = new Date(userRes.data.last_daily_claim_at).getTime();
          if (Number.isFinite(lastClaimMs) && Date.now() - lastClaimMs < 24 * 3600 * 1000) {
            setDailyClaimed(true);
          }
        }
      } catch (err) {
        console.error("Error fetching dashboard data:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchStatsAndDailyState();
  }, [user?.uuid]);

  useEffect(() => {
    const userUuid = user?.uuid;
    if (!userUuid) {
      setActivePartners([]);
      setPartnersLoaded(true);
      return;
    }

    let cancelled = false;
    const cached = readOfferwallCache(userUuid);
    if (cached) {
      setActivePartners(getActiveVisibleWalls(cached.partnerWalls));
      setPartnersLoaded(true);
    }

    fetchOfferwallMarketplace(userUuid, { includeCpagripLive: false })
      .then((snap) => {
        if (cancelled) return;
        setActivePartners(getActiveVisibleWalls(snap.partnerWalls));
        setPartnersLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setPartnersLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uuid]);

  const handleClaimDaily = async () => {
    if (isClaiming || dailyClaimed || !dailyEnabled) return;

    if (!user?.uuid) {
      setModalState({
        isOpen: true,
        title: t.dashboard.authReqTitle,
        message: t.dashboard.authReqMsg(APP_CONFIG.telegram.botUsername),
        type: "error",
      });
      return;
    }

    tgHaptics.impact("medium");
    setIsClaiming(true);

    try {
      const resData: any = await invokeEdgeFunction("daily_checkin", {});
      setDailyClaimed(true);
      await refreshUser();
      tgHaptics.notification("success");
      const claimedPts = Number(resData?.points ?? dailyPts);
      const unit = claimedPts === 1 ? t.dashboard.coinSingular : t.dashboard.coinPlural;
      setModalState({
        isOpen: true,
        title: t.dashboard.dailySuccessTitle,
        message: t.dashboard.dailySuccessMsg(claimedPts.toLocaleString("en-US"), unit),
        type: "success",
      });
    } catch (err: any) {
      const rawMsg = err?.message || "";
      const code = err?.code || "";
      const isAlreadyClaimed =
        code === "ALREADY_CLAIMED" ||
        rawMsg.toLowerCase().includes("already claimed") ||
        rawMsg.toLowerCase().includes("hours");

      if (isAlreadyClaimed) {
        setDailyClaimed(true);
        setModalState({
          isOpen: true,
          title: t.dashboard.dailyCheckIn,
          message: rawMsg || t.dashboard.dailyAlreadyMsg,
          type: "info",
        });
      } else {
        const isAuthIssue =
          code === "UNAUTHORIZED" ||
          rawMsg.includes("INVALID_SESSION") ||
          rawMsg.includes("JWS") ||
          rawMsg.includes("Unauthorized");
        setModalState({
          isOpen: true,
          title: isAuthIssue ? t.dashboard.sessionExpiredTitle : t.dashboard.dailyCheckIn,
          message: isAuthIssue
            ? t.dashboard.sessionExpiredMsg(APP_CONFIG.telegram.botUsername)
            : (rawMsg || t.dashboard.dailyErrMsg),
          type: "error",
        });
      }
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <div className="space-y-5 pb-4">
      {runtimeConfig.maintenanceMode && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-3 flex items-start gap-2.5 text-amber-800">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed">
            {runtimeConfig.maintenanceMessage || t.dashboard.maintenanceDefault}
          </p>
        </div>
      )}

      {/* Hero Balance Card (Exact Royal Light Style from Reference) */}
      <section className="hero-balance-card relative overflow-hidden p-5">
        <div
          aria-hidden="true"
          className="absolute -right-8 -top-10 w-44 h-44 rounded-full bg-[#0D5BFF]/[0.10] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -right-12 -bottom-16 w-48 h-48 rounded-full bg-[#0D5BFF]/[0.08] pointer-events-none"
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-[#334563]">
                  {t.dashboard.availableBalance}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    toggleBalanceHidden();
                  }}
                  aria-label={balanceHidden ? "Show balance" : "Hide balance"}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#0D5BFF] hover:bg-[#0D5BFF]/10 transition cursor-pointer"
                >
                  {balanceHidden ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="mt-1">
                <BalanceDisplay amount={balance} hidden={balanceHidden} size="hero" />
              </div>

              <div className="flex items-center gap-1.5 mt-1.5 text-xs font-medium tabular-nums">
                <TrendingUp className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                <span className="text-[#059669] font-semibold">
                  {loading ? "..." : `${stats.completed} ${t.dashboard.approvedTasks.toLowerCase()}`}
                </span>
                <span className="text-[#8A99B0]" aria-hidden="true">·</span>
                <span className="text-[#5B6B84] truncate">
                  {balanceHidden ? "••••" : formatCoins(balance)}
                </span>
              </div>
            </div>

            <Link
              to="/wallet"
              onClick={() => tgHaptics.selection()}
              className="btn-primary inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-full text-xs font-bold whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100 shrink-0" />
              <span>{t.dashboard.withdraw}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180 shrink-0" />
            </Link>
          </div>

          {/* Real 3D Blue Wallet Illustration (Already in workspace assets) */}
          <img
            src="/assets/icons3d/wallet_coins.png"
            alt="Payvora Wallet"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            className="w-28 h-28 sm:w-32 sm:h-32 object-contain shrink-0 select-none pointer-events-none drop-shadow-[0_10px_20px_rgba(13,91,255,0.22)] -mr-1"
          />
        </div>
      </section>

      {/* 4 Clean White Quick Action Tiles: Earn · Offers · Refer · History */}
      <section className="grid grid-cols-4 gap-2.5">
        <Link
          to="/tasks"
          onClick={() => tgHaptics.selection()}
          className="surface-card py-3.5 px-2 flex flex-col items-center justify-center gap-1.5 hover:border-[#BFD5FB] active:scale-[0.97] transition"
        >
          <Zap className="w-5 h-5 text-[#0D5BFF] fill-[#0D5BFF]" />
          <span className="text-xs font-bold text-[#0B1528] truncate max-w-full">
            {t.dashboard.tasks}
          </span>
        </Link>

        <Link
          to="/offerwall"
          onClick={() => tgHaptics.selection()}
          onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
          onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
          onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
          className="surface-card py-3.5 px-2 flex flex-col items-center justify-center gap-1.5 hover:border-[#BFD5FB] active:scale-[0.97] transition"
        >
          <Gift className="w-5 h-5 text-[#0D5BFF]" strokeWidth={2.2} />
          <span className="text-xs font-bold text-[#0B1528] truncate max-w-full">
            {t.dashboard.offers}
          </span>
        </Link>

        <Link
          to="/referrals"
          onClick={() => tgHaptics.selection()}
          className="surface-card py-3.5 px-2 flex flex-col items-center justify-center gap-1.5 hover:border-[#BFD5FB] active:scale-[0.97] transition"
        >
          <Users className="w-5 h-5 text-[#0D5BFF]" strokeWidth={2.2} />
          <span className="text-xs font-bold text-[#0B1528] truncate max-w-full">
            {t.dashboard.friends}
          </span>
        </Link>

        <Link
          to="/wallet"
          onClick={() => tgHaptics.selection()}
          className="surface-card py-3.5 px-2 flex flex-col items-center justify-center gap-1.5 hover:border-[#BFD5FB] active:scale-[0.97] transition"
        >
          <History className="w-5 h-5 text-[#0D5BFF]" strokeWidth={2.2} />
          <span className="text-xs font-bold text-[#0B1528] truncate max-w-full">
            {t.wallet.history}
          </span>
        </Link>
      </section>

      {/* Daily Check-in Card (with Real 3D Calendar & Honest Progress Row) */}
      <section className="feature-banner-card rounded-2xl bg-[#EEF4FF] border border-[#DCE8FF] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/icons3d/calendar_check.png"
              alt="Daily Check-in"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-10 h-10 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h3
                className="text-[15px] font-bold text-[#0B1528] tracking-[-0.015em] truncate"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {t.dashboard.dailyCheckIn}
              </h3>
              <p className="text-xs text-[#5B6B84] truncate tabular-nums">
                {dailyEnabled
                  ? `+${dailyPts.toLocaleString("en-US")} ${dailyPts === 1 ? t.dashboard.coinSingular : t.dashboard.coinPlural} · ${dailyClaimed ? t.dashboard.claimed : t.dashboard.claim}`
                  : t.dashboard.dailySubPaused}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClaimDaily}
            disabled={!dailyEnabled || dailyClaimed || isClaiming}
            className={`min-h-[38px] px-5 rounded-full text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              !dailyEnabled || dailyClaimed || isClaiming
                ? "bg-white text-[#8A99B0] border border-[#D9E5F7] cursor-not-allowed"
                : "btn-primary"
            }`}
          >
            {isClaiming ? (
              <PayvoraSpinner size="xs" className="text-white" />
            ) : !dailyEnabled ? (
              t.dashboard.paused
            ) : dailyClaimed ? (
              t.dashboard.claimed
            ) : (
              t.dashboard.claim
            )}
          </button>
        </div>

        {/* Clean 7-Day Visual Track reflecting actual claimed status */}
        <div className="flex items-center justify-between gap-1 px-1">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const done = dailyClaimed && day === 1;
            const nextReady = !dailyClaimed && day === 1 && dailyEnabled;
            return (
              <div key={day} className="flex items-center flex-1 last:flex-none">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold tabular-nums shrink-0 transition ${
                    done
                      ? "bg-[#0D5BFF] text-white"
                      : nextReady
                      ? "bg-white text-[#0D5BFF] border-2 border-[#0D5BFF]"
                      : "bg-white/80 text-[#8A99B0] border border-[#D5E2F6]"
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : day}
                </div>
                {day < 7 && (
                  <div
                    className={`h-[2px] flex-1 mx-1 rounded-full ${
                      done ? "bg-[#0D5BFF]" : "bg-[#D5E2F6]"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured Offerwalls Row (Synced Live With Admin Visible & Active Partners) */}
      {(!partnersLoaded || activePartners.length > 0) && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <Diamond className="w-4 h-4 text-[#0D5BFF] fill-[#0D5BFF]/15" />
              <h2
                className="text-[15px] font-extrabold text-[#0B1528] tracking-[-0.015em]"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {t.dashboard.partnerOfferwalls}
              </h2>
            </div>
            <Link
              to="/offerwall?tab=partners"
              onClick={() => tgHaptics.selection()}
              onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
              onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
              onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
              className="text-xs font-bold text-[#0D5BFF] hover:text-[#0648D6] flex items-center gap-0.5 whitespace-nowrap"
            >
              <span>{t.dashboard.viewPartners}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </Link>
          </div>

          {!partnersLoaded ? (
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="surface-card py-2.5 px-2 flex flex-col items-center gap-1.5">
                  <div className="w-9 h-9 rounded-xl skeleton-bar" />
                  <div className="h-2.5 w-10 rounded skeleton-bar" />
                </div>
              ))}
            </div>
          ) : (
            <div
              className={`grid gap-2 ${
                activePartners.length >= 5
                  ? "grid-cols-5"
                  : activePartners.length === 4
                  ? "grid-cols-4"
                  : activePartners.length === 3
                  ? "grid-cols-3"
                  : activePartners.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-1"
              }`}
            >
              {activePartners.slice(0, 5).map((partner) => {
                const meta: { monogram: string; bg: string; text: string; icon?: string } =
                  PARTNER_META[partner.provider_key] || {
                    monogram: partner.display_name.slice(0, 2).toUpperCase(),
                    bg: "bg-[#EEF4FF]",
                    text: "text-[#0D5BFF]",
                  };
                return (
                  <Link
                    key={partner.provider_key}
                    to="/offerwall?tab=partners"
                    onClick={() => tgHaptics.selection()}
                    onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
                    onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
                    onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
                    className="surface-card py-2.5 px-1.5 flex flex-col items-center gap-1.5 hover:border-[#BFD5FB] active:scale-[0.96] transition"
                  >
                    <div className={`w-9 h-9 rounded-xl ${meta.bg} flex items-center justify-center shrink-0 p-1`}>
                      {meta.icon ? (
                        <img
                          src={meta.icon}
                          alt={partner.display_name}
                          loading="eager"
                          decoding="sync"
                          fetchPriority="high"
                          className="w-full h-full object-contain drop-shadow-[0_2px_5px_rgba(5,150,105,0.24)]"
                        />
                      ) : (
                        <span
                          className={`text-xs font-extrabold ${meta.text}`}
                          style={{ fontFamily: "var(--font-display)" }}
                        >
                          {meta.monogram}
                        </span>
                      )}
                    </div>
                    <span className="text-[10.5px] font-bold text-[#0B1528] truncate max-w-full">
                      {partner.display_name}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Invite Friends Banner */}
      <section className="feature-banner-card rounded-2xl bg-[#EEF4FF] border border-[#DCE8FF] p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/icons3d/gift_box.png"
            alt="Invite Friends"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            className="w-12 h-12 object-contain shrink-0"
          />
          <div className="min-w-0">
            <h3
              className="text-sm font-extrabold text-[#0B1528] tracking-[-0.015em] truncate"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {t.dashboard.inviteTitle}
            </h3>
            <p className="text-xs text-[#5B6B84] mt-0.5 truncate">
              {runtimeConfig.referralActive
                ? t.dashboard.inviteBonus(referralPct)
                : t.dashboard.inviteFallback}
            </p>
          </div>
        </div>

        <Link
          to="/referrals"
          onClick={() => tgHaptics.selection()}
          className="btn-primary min-h-[38px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t.dashboard.inviteNow}</span>
        </Link>
      </section>

      {/* Recent Activity (Real Supabase Transactions Feed) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0D5BFF]" />
            <h2
              className="text-[15px] font-extrabold text-[#0B1528] tracking-[-0.015em]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {t.wallet.history}
            </h2>
          </div>
          <Link
            to="/wallet"
            onClick={() => tgHaptics.selection()}
            className="text-xs font-bold text-[#0D5BFF] hover:text-[#0648D6] flex items-center gap-0.5 whitespace-nowrap"
          >
            <span>{t.dashboard.viewPartners}</span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </Link>
        </div>

        {loading ? (
          <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-3.5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full skeleton-bar shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded skeleton-bar" />
                  <div className="h-3 w-20 rounded skeleton-bar" />
                </div>
                <div className="h-4 w-14 rounded skeleton-bar" />
              </div>
            ))}
          </div>
        ) : recentActivity.length === 0 ? (
          <div className="surface-card p-5 text-center space-y-1">
            <Clock className="w-6 h-6 text-[#8A99B0] mx-auto mb-1" />
            <p className="text-xs font-semibold text-[#0B1528]">No recent activity yet</p>
            <p className="text-[11px] text-[#5B6B84]">
              Complete tasks or offers to see your rewards here.
            </p>
          </div>
        ) : (
          <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
            {recentActivity.map((tx) => {
              const isDebit = tx.type === "withdrawal" || tx.amount < 0;
              const isRef = tx.type?.toLowerCase().includes("referral");
              const isOffer = tx.type?.toLowerCase().includes("offer");
              const amountAbs = Math.abs(Number(tx.amount || 0));

              return (
                <Link
                  key={tx.id}
                  to="/wallet"
                  onClick={() => tgHaptics.selection()}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#F7FAFF] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        isDebit
                          ? "bg-[#EFF5FF] text-[#0D5BFF]"
                          : isRef
                          ? "bg-[#E8F1FF] text-[#0D5BFF]"
                          : isOffer
                          ? "bg-[#FFF3E6] text-[#EA580C]"
                          : "bg-[#E6F9F0] text-[#059669]"
                      }`}
                    >
                      {isRef ? (
                        <Users className="w-4.5 h-4.5" />
                      ) : isOffer ? (
                        <Gift className="w-4.5 h-4.5" />
                      ) : isDebit ? (
                        <ArrowUpRight className="w-4.5 h-4.5" />
                      ) : (
                        <CheckCircle2 className="w-4.5 h-4.5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1528] truncate">
                        {tx.description || (isRef ? "Referral Commission" : isOffer ? "Offerwall Reward" : isDebit ? "Withdrawal" : "Task Reward")}
                      </p>
                      <p className="text-[11px] text-[#5B6B84] mt-0.5 truncate tabular-nums">
                        {formatRelativeTime(tx.created_at)}
                        {tx.type ? ` · ${tx.type.replace(/_/g, " ")}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        isDebit ? "text-[#0B1528]" : "text-[#059669]"
                      }`}
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {isDebit ? `-$${formatUsd(amountAbs)}` : `+$${formatUsd(amountAbs)}`}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#A4B3C9] rtl:rotate-180" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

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
