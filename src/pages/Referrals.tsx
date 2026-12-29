import { Copy, Share2, Check, ArrowLeft, Coins, Clock, Users } from "lucide-react";
import { useState, useEffect } from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink, tgBackButton } from "../lib/telegram";
import { PayvoraLoadingState } from "../components";
import { APP_CONFIG } from "../config/appConfig";
import { COINS_PER_USD, copyTextToClipboard, formatCoins, formatLocaleDate } from "../lib/utils";
import { useI18n } from "../i18n";

const REFERRALS_PAGE_SIZE = 15;

interface ReferralSummaryState {
  pendingUsd: number;
  availableUsd: number;
  fractionalRemainderUsd: number;
}

function formatSubCoins(usdAmount: number): string {
  const coins = Math.max(0, usdAmount * COINS_PER_USD);
  return coins.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

export function Referrals() {
  const navigate = useNavigate();
  const { user, runtimeConfig } = useTelegram();
  const { t, lang } = useI18n();
  const [copied, setCopied] = useState(false);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [summary, setSummary] = useState<ReferralSummaryState>({
    pendingUsd: 0,
    availableUsd: 0,
    fractionalRemainderUsd: 0,
  });
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(REFERRALS_PAGE_SIZE);

  const refCode = user?.id ? `ref_${user.id}` : "ref_user";
  const refLink = `${APP_CONFIG.telegram.botUrl}?start=${refCode}`;

  useEffect(() => {
    tgBackButton.show(() => navigate(-1));
    return () => tgBackButton.hide();
  }, [navigate]);

  useEffect(() => {
    async function fetchReferrals() {
      if (!user?.uuid) {
        setLoading(false);
        return;
      }
      try {
        const [workerRes, advRes] = await Promise.all([
          supabase.rpc("get_my_referrals"),
          supabase.rpc("get_my_advertiser_referral_summary"),
        ]);

        if (workerRes.error) throw workerRes.error;

        if (workerRes.data) {
          const normalized = (workerRes.data as any[]).map((row) => ({
            ...row,
            referred: {
              first_name: row.referred_first_name,
              username: row.referred_username,
            },
          }));
          setReferrals(normalized);
          const earned = normalized.reduce((acc, curr) => acc + Number(curr.total_commission_earned || 0), 0);
          setTotalEarned(earned);
        }

        if (!advRes.error && advRes.data && typeof advRes.data === "object" && !("error" in advRes.data)) {
          const d = advRes.data as Record<string, unknown>;
          setSummary({
            pendingUsd: Number(d.pending_usd || 0),
            availableUsd: Number(d.available_usd || 0),
            fractionalRemainderUsd: Number(d.fractional_remainder_usd || 0),
          });
        }
      } catch (err) {
        console.error("Error fetching referrals:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchReferrals();
  }, [user?.uuid]);

  const copyToClipboard = async () => {
    tgHaptics.impact("medium");
    const ok = await copyTextToClipboard(refLink);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareToTelegram = () => {
    tgHaptics.impact("medium");
    const text = t.referrals.shareMessage;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${encodeURIComponent(text)}`;
    openTgLink(shareUrl);
  };

  const combinedEarnedUsd = totalEarned + summary.availableUsd;
  const visibleReferrals = referrals.slice(0, visibleCount);
  const hasMoreReferrals = referrals.length > visibleCount;

  return (
    <div className="space-y-5 pb-4">
      <button
        type="button"
        onClick={() => {
          tgHaptics.impact("light");
          navigate(-1);
        }}
        className="min-h-[40px] flex items-center gap-1.5 text-xs font-medium text-[#98A2B3] hover:text-[#F5F7FA] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Invite Summary */}
      <section className="space-y-4">
        <div className="space-y-1.5">
          <h1
            className="text-2xl font-bold text-[#F5F7FA] tracking-[-0.025em]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {t.referrals.inviteTitle}
          </h1>
          <p className="text-[13px] text-[#98A2B3] leading-relaxed">
            {runtimeConfig.referralActive
              ? t.referrals.inviteDesc(runtimeConfig.referralBonusPercent)
              : t.referrals.invitePausedDesc}
          </p>
        </div>

        <div className="surface-card p-3 flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-[#98A2B3] truncate select-all px-1">
            {refLink}
          </span>
          <button
            type="button"
            onClick={copyToClipboard}
            className="btn-secondary min-h-[38px] px-3 rounded-lg text-xs shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#22C58B]" />
                <span className="text-[#22C58B]">{t.common.copied}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>{t.referrals.copyLinkBtn}</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={shareToTelegram}
          className="btn-primary w-full min-h-[46px] rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>{t.referrals.inviteFriendsBtn}</span>
        </button>
      </section>

      {/* Stats Strip */}
      <section className="surface-card grid grid-cols-2 divide-x divide-white/[0.06] rtl:divide-x-reverse overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-[#98A2B3] font-medium">{t.referrals.friendsInvited}</div>
          <div
            className="text-2xl font-bold text-[#F5F7FA] tabular-nums mt-1"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {referrals.length}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-[#98A2B3] font-medium">{t.referrals.offerwallCommission}</div>
          <div
            className="text-2xl font-bold text-[#22C58B] tabular-nums mt-1 truncate"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {formatCoins(combinedEarnedUsd)}
          </div>
        </div>
      </section>

      {(summary.fractionalRemainderUsd >= 0.000001 || summary.pendingUsd > 0) && (
        <div className="surface-card px-4 py-3 space-y-1.5 text-xs">
          {summary.fractionalRemainderUsd >= 0.000001 && (
            <div className="flex items-center gap-2 text-[#E5A93B]">
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>{t.referrals.accruingRemainder(formatSubCoins(summary.fractionalRemainderUsd))}</span>
            </div>
          )}
          {summary.pendingUsd > 0 && (
            <div className="flex items-center gap-2 text-[#98A2B3]">
              <Clock className="w-3.5 h-3.5 shrink-0 text-[#3B82F6]" />
              <span>{t.referrals.pendingAdvBonus(formatCoins(summary.pendingUsd))}</span>
            </div>
          )}
        </div>
      )}

      {/* Friends List */}
      <section className="space-y-2.5">
        <h2
          className="text-[15px] font-semibold text-[#F5F7FA] tracking-[-0.015em] px-0.5"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {t.referrals.myReferralsTitle(referrals.length)}
        </h2>

        {loading ? (
          <PayvoraLoadingState message={t.referrals.loadingReferrals} size="md" className="py-8" />
        ) : referrals.length === 0 ? (
          <div className="surface-card p-8 text-center space-y-2">
            <Users className="w-6 h-6 text-[#667085] mx-auto" strokeWidth={1.75} />
            <p className="text-xs text-[#98A2B3] max-w-xs mx-auto leading-relaxed">
              {t.referrals.noReferralsYet}
            </p>
          </div>
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
            {visibleReferrals.map((ref) => {
              const earnedUsd = Number(ref.total_commission_earned || 0);
              const hasEarned = earnedUsd > 0;
              return (
                <div key={ref.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#181C23] border border-white/[0.07] text-[#F5F7FA] flex items-center justify-center font-semibold text-xs shrink-0">
                      {(ref.referred?.first_name || "U")[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#F5F7FA] truncate">
                        {ref.referred?.first_name || "Telegram User"}
                        {ref.referred?.username ? (
                          <span className="ml-1.5 font-normal text-[#667085]">@{ref.referred.username}</span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[#667085] mt-0.5">
                        {t.referrals.joinedDate(formatLocaleDate(ref.created_at, lang))}
                      </div>
                    </div>
                  </div>
                  <div className="text-right rtl:text-left shrink-0">
                    <div className={`text-[13px] font-semibold tabular-nums ${hasEarned ? "text-[#22C58B]" : "text-[#98A2B3]"}`}>
                      {hasEarned ? "+" : ""}{formatCoins(earnedUsd)}
                    </div>
                    <span className="text-[11px] text-[#667085] block">
                      {t.referrals.earnedFromFriend}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {hasMoreReferrals && (
          <button
            type="button"
            onClick={() => {
              tgHaptics.selection();
              setVisibleCount((prev) => prev + REFERRALS_PAGE_SIZE);
            }}
            className="btn-secondary w-full min-h-[44px] rounded-xl text-xs cursor-pointer"
          >
            {t.referrals.showMore(referrals.length - visibleCount)}
          </button>
        )}
      </section>
    </div>
  );
}
