import {
  Clock,
  CheckCircle2,
  ArrowUpRight,
  ChevronRight,
  AlertTriangle,
  Layers,
  CheckSquare,
  Users,
  CalendarCheck2,
  ClipboardList,
  Gamepad2,
  Gift,
  Eye,
  EyeOff,
  Headphones,
} from "lucide-react";
import { useTelegram } from "../contexts/TelegramContext";
import { useState, useEffect } from "react";
import { supabase, invokeEdgeFunction } from "../lib/supabase";
import { Link } from "react-router-dom";
import { tgHaptics, openSupportChat } from "../lib/telegram";
import { APP_CONFIG } from "../config/appConfig";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner } from "../components";
import { BalanceDisplay, useBalancePrivacy } from "../components/BalanceDisplay";
import { formatCoins } from "../lib/utils";
import { useI18n } from "../i18n";
import { prefetchOfferwallMarketplace } from "../lib/offerwallCache";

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
        const { data: summaryData, error: summaryErr } = await supabase.rpc("get_my_dashboard_summary");

        if (!summaryErr && summaryData && typeof summaryData === "object") {
          const s = summaryData as {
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
            completed: subsRes.data.filter(s => s.status === "approved").length,
            pending: subsRes.data.filter(s => s.status === "pending").length,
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
    <div className="space-y-6 pb-4">
      {runtimeConfig.maintenanceMode && (
        <div className="rounded-xl bg-[#E5A93B]/10 border border-[#E5A93B]/25 px-3.5 py-3 flex items-start gap-2.5 text-[#F2C15A]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed text-[#E6EAF0]">
            {runtimeConfig.maintenanceMessage || t.dashboard.maintenanceDefault}
          </p>
        </div>
      )}

      {/* Open-Canvas Balance Hero (No Card Box — Revolut / @wallet Hierarchy) */}
      <section className="pt-2 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-medium text-[#98A2B3]">
                {t.dashboard.availableBalance}
              </p>
              <button
                type="button"
                onClick={() => {
                  tgHaptics.selection();
                  toggleBalanceHidden();
                }}
                aria-label={balanceHidden ? "Show balance" : "Hide balance"}
                className="min-w-[28px] min-h-[28px] -my-1 rounded-lg flex items-center justify-center text-[#667085] hover:text-[#F5F7FA] hover:bg-white/[0.05] transition cursor-pointer"
              >
                {balanceHidden ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="mt-1.5">
              <BalanceDisplay amount={balance} hidden={balanceHidden} size="hero" />
            </div>

            <p className="text-xs text-[#667085] mt-1.5 tabular-nums">
              {balanceHidden ? "••••••" : `≈ ${formatCoins(balance)}`}
            </p>
          </div>

          <Link
            to="/wallet"
            onClick={() => tgHaptics.selection()}
            className="btn-primary min-h-[42px] px-4 rounded-full text-xs flex items-center gap-1.5 shrink-0 mt-1.5 whitespace-nowrap"
          >
            <span>{t.dashboard.withdraw}</span>
            <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100 shrink-0" />
          </Link>
        </div>

        {/* 4 Distinct Quick Actions (Zero Duplicates) */}
        <div className="grid grid-cols-4 gap-2">
          <Link
            to="/offerwall"
            onClick={() => tgHaptics.selection()}
            onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-white/[0.04] active:scale-[0.96] transition min-h-[68px]"
          >
            <div className="w-11 h-11 rounded-full bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA]">
              <Layers className="w-[18px] h-[18px]" strokeWidth={1.85} />
            </div>
            <span className="text-xs font-medium text-[#E6EAF0] truncate max-w-full">
              {t.dashboard.offers}
            </span>
          </Link>

          <Link
            to="/tasks"
            onClick={() => tgHaptics.selection()}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-white/[0.04] active:scale-[0.96] transition min-h-[68px]"
          >
            <div className="w-11 h-11 rounded-full bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA]">
              <CheckSquare className="w-[18px] h-[18px]" strokeWidth={1.85} />
            </div>
            <span className="text-xs font-medium text-[#E6EAF0] truncate max-w-full">
              {t.dashboard.tasks}
            </span>
          </Link>

          <Link
            to="/referrals"
            onClick={() => tgHaptics.selection()}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-white/[0.04] active:scale-[0.96] transition min-h-[68px]"
          >
            <div className="w-11 h-11 rounded-full bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA]">
              <Users className="w-[18px] h-[18px]" strokeWidth={1.85} />
            </div>
            <span className="text-xs font-medium text-[#E6EAF0] truncate max-w-full">
              {t.dashboard.friends}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => openSupportChat()}
            className="flex flex-col items-center gap-2 py-2 rounded-xl hover:bg-white/[0.04] active:scale-[0.96] transition min-h-[68px] cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA]">
              <Headphones className="w-[18px] h-[18px]" strokeWidth={1.85} />
            </div>
            <span className="text-xs font-medium text-[#E6EAF0] truncate max-w-full">
              {t.support.title}
            </span>
          </button>
        </div>
      </section>

      {/* Open Hairline Activity Strip (Breaks Up Card Stack Fatigue) */}
      <section className="grid grid-cols-2 border-y border-white/[0.06] divide-x divide-white/[0.06] rtl:divide-x-reverse">
        <Link
          to="/tasks"
          onClick={() => tgHaptics.selection()}
          className="py-3.5 pr-4 rtl:pr-0 rtl:pl-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors"
        >
          <div className="min-w-0">
            <div className="text-xs text-[#98A2B3] font-medium truncate">
              {t.dashboard.approvedTasks}
            </div>
            {loading ? (
              <div className="h-6 w-10 rounded-md skeleton-bar mt-1.5" />
            ) : (
              <div
                className="text-xl font-bold text-[#F5F7FA] tabular-nums mt-1"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {stats.completed}
              </div>
            )}
          </div>
          <CheckCircle2 className="w-[18px] h-[18px] text-[#22C58B] shrink-0" strokeWidth={1.85} />
        </Link>

        <Link
          to="/tasks"
          onClick={() => tgHaptics.selection()}
          className="py-3.5 pl-4 rtl:pl-0 rtl:pr-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors"
        >
          <div className="min-w-0">
            <div className="text-xs text-[#98A2B3] font-medium truncate">
              {t.dashboard.pendingReview}
            </div>
            {loading ? (
              <div className="h-6 w-10 rounded-md skeleton-bar mt-1.5" />
            ) : (
              <div
                className="text-xl font-bold text-[#F5F7FA] tabular-nums mt-1"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {stats.pending}
              </div>
            )}
          </div>
          <Clock className="w-[18px] h-[18px] text-[#E5A93B] shrink-0" strokeWidth={1.85} />
        </Link>
      </section>

      {/* Single Focal Feature Row: Daily Check-In */}
      <section className="surface-card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#3B82F6] shrink-0">
            <CalendarCheck2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              <h3 className="font-semibold text-[#F5F7FA] tracking-[-0.01em] truncate">
                {t.dashboard.dailyCheckIn}
              </h3>
              <span className="text-[#667085] shrink-0" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-[#22C58B] tabular-nums shrink-0 whitespace-nowrap">
                +{dailyPts.toLocaleString("en-US")} {dailyPts === 1 ? t.dashboard.coinSingular : t.dashboard.coinPlural}
              </span>
            </div>
            <p className="text-xs text-[#98A2B3] mt-0.5 truncate tabular-nums">
              {dailyEnabled
                ? t.dashboard.dailySubActive(dailyPts.toLocaleString("en-US"))
                : t.dashboard.dailySubPaused}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClaimDaily}
          disabled={!dailyEnabled || dailyClaimed || isClaiming}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
            !dailyEnabled || dailyClaimed || isClaiming
              ? "bg-[#181C23] text-[#667085] border border-white/[0.06] cursor-not-allowed"
              : "btn-primary"
          }`}
        >
          {isClaiming ? (
            <>
              <PayvoraSpinner size="xs" />
              <span>{t.dashboard.claiming}</span>
            </>
          ) : !dailyEnabled ? (
            t.dashboard.paused
          ) : dailyClaimed ? (
            t.dashboard.claimed
          ) : (
            t.dashboard.claim
          )}
        </button>
      </section>

      {/* Open Section List: Partner Offerwalls */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between px-0.5 pb-1">
          <h2
            className="text-[15px] font-semibold text-[#F5F7FA] tracking-[-0.015em]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {t.dashboard.partnerOfferwalls}
          </h2>
          <Link
            to="/offerwall"
            onClick={() => tgHaptics.selection()}
            onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
            className="text-xs font-medium text-[#98A2B3] hover:text-[#F5F7FA] flex items-center gap-0.5 min-h-[36px] transition-colors whitespace-nowrap"
          >
            <span>{t.dashboard.viewPartners}</span>
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </Link>
        </div>

        <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
          <Link
            to="/offerwall?category=surveys"
            onClick={() => tgHaptics.selection()}
            onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
            className="py-3.5 px-1 flex items-center justify-between gap-3 hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors rounded-lg"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#12151A] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA] shrink-0">
                <ClipboardList className="w-[18px] h-[18px]" strokeWidth={1.85} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm min-w-0">
                  <h4 className="font-semibold text-[#F5F7FA] truncate">
                    {t.dashboard.paidSurveys}
                  </h4>
                  <span className="text-[#667085] shrink-0" aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-[#98A2B3] shrink-0">
                    {t.dashboard.surveysBadge}
                  </span>
                </div>
                <p className="text-xs text-[#98A2B3] mt-0.5 truncate">
                  {t.dashboard.paidSurveysDesc}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 rtl:rotate-180" />
          </Link>

          <Link
            to="/offerwall?category=games"
            onClick={() => tgHaptics.selection()}
            onPointerEnter={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onTouchStart={() => void prefetchOfferwallMarketplace(user?.uuid)}
            onFocus={() => void prefetchOfferwallMarketplace(user?.uuid)}
            className="py-3.5 px-1 flex items-center justify-between gap-3 hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors rounded-lg"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#12151A] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA] shrink-0">
                <Gamepad2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm min-w-0">
                  <h4 className="font-semibold text-[#F5F7FA] truncate">
                    {t.dashboard.offerPartners}
                  </h4>
                  <span className="text-[#667085] shrink-0" aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-[#98A2B3] shrink-0">
                    {t.dashboard.gamesAppsBadge}
                  </span>
                </div>
                <p className="text-xs text-[#98A2B3] mt-0.5 truncate">
                  {t.dashboard.offerPartnersDesc}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 rtl:rotate-180" />
          </Link>

          <Link
            to="/referrals"
            onClick={() => tgHaptics.selection()}
            className="py-3.5 px-1 flex items-center justify-between gap-3 hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors rounded-lg"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#12151A] border border-white/[0.07] flex items-center justify-center text-[#22C58B] shrink-0">
                <Gift className="w-[18px] h-[18px]" strokeWidth={1.85} />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-[#F5F7FA] truncate">
                  {t.dashboard.inviteTitle}
                </h4>
                <p className="text-xs text-[#98A2B3] mt-0.5 truncate">
                  {runtimeConfig.referralActive
                    ? t.dashboard.inviteBonus(referralPct)
                    : t.dashboard.inviteFallback}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 rtl:rotate-180" />
          </Link>
        </div>
      </section>

      <TelegramModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
      />
    </div>
  );
}
