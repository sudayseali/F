import { Copy, Share2, CheckCircle2, ArrowLeft, Coins, Clock } from "lucide-react";
import { useState, useEffect } from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink, tgBackButton } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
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
    <div className="space-y-4 pb-6">
      {/* Top Back Nav */}
      <button
        type="button"
        onClick={() => {
          tgHaptics.impact("light");
          navigate(-1);
        }}
        className="min-h-[44px] flex items-center gap-1.5 text-xs font-bold text-[#38bdf8] active:opacity-70"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Hero Invite Card */}
      <div className="relative rounded-3xl bg-gradient-to-r from-[#4c1d95] via-[#3b0764] to-[#1e1b4b] border border-purple-500/40 p-5 text-center shadow-2xl overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />

        <div className="mx-auto mb-2 flex justify-center">
          <div className="w-16 h-16 rounded-full bg-purple-500/30 border border-purple-400/40 flex items-center justify-center shadow-inner">
            <img
              src={ASSETS_3D.giftBox}
              alt="3D Purple Gift Box"
              className="w-12 h-12 object-contain drop-shadow-[0_8px_16px_rgba(168,85,247,0.55)]"
            />
          </div>
        </div>

        <h2 className="text-xl font-black text-white tracking-tight mb-1">
          {t.referrals.inviteTitle}
        </h2>
        <p className="text-xs text-purple-200/90 max-w-xs mx-auto mb-4 leading-relaxed">
          {runtimeConfig.referralActive
            ? t.referrals.inviteDesc(runtimeConfig.referralBonusPercent)
            : t.referrals.invitePausedDesc}
        </p>

        {/* Share buttons */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={shareToTelegram}
            className="flex-1 min-h-[44px] py-3 px-4 rounded-xl btn-cyan-glow text-white font-extrabold text-xs shadow-lg transition active:scale-98 flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            <span>{t.referrals.inviteFriendsBtn}</span>
          </button>

          <button
            type="button"
            onClick={copyToClipboard}
            className="min-h-[44px] py-3 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 transition active:scale-98 flex items-center justify-center gap-1.5"
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">{t.common.copied}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-purple-200" />
                <span>{t.referrals.copyLinkBtn}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Offerwall & Task Referral Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">{t.referrals.friendsInvited}</div>
          <div className="text-2xl font-black text-white tabular-nums">{referrals.length}</div>
        </div>

        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">{t.referrals.offerwallCommission}</div>
          <div className="flex items-center gap-1.5 text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">
            <img
              src={ASSETS_3D.starCoin}
              alt="Coins"
              className="w-5 h-5 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(251,191,36,0.45)]"
            />
            <span className="truncate">{formatCoins(combinedEarnedUsd)}</span>
          </div>
        </div>
      </div>

      {(summary.fractionalRemainderUsd >= 0.000001 || summary.pendingUsd > 0) && (
        <div className="card-glass-dark px-3.5 py-2.5 rounded-2xl space-y-1.5 border border-amber-400/15">
          {summary.fractionalRemainderUsd >= 0.000001 && (
            <div className="flex items-center gap-2 text-[11px] text-amber-300 font-medium">
              <Coins className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span>{t.referrals.accruingRemainder(formatSubCoins(summary.fractionalRemainderUsd))}</span>
            </div>
          )}
          {summary.pendingUsd > 0 && (
            <div className="flex items-center gap-2 text-[11px] text-sky-300 font-medium">
              <Clock className="w-3.5 h-3.5 shrink-0 text-sky-400" />
              <span>{t.referrals.pendingAdvBonus(formatCoins(summary.pendingUsd))}</span>
            </div>
          )}
        </div>
      )}

      {/* Friends List */}
      <div className="card-glass-dark p-4 space-y-3 rounded-2xl">
        <h3 className="text-xs font-bold text-white tracking-tight">
          {t.referrals.myReferralsTitle(referrals.length)}
        </h3>

        {loading ? (
          <PayvoraLoadingState message={t.referrals.loadingReferrals} size="md" className="py-6" />
        ) : referrals.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <img
              src={ASSETS_3D.communityUsers}
              alt="Community"
              className="w-16 h-16 object-contain mx-auto drop-shadow-md"
            />
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              {t.referrals.noReferralsYet}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleReferrals.map((ref) => {
              const earnedUsd = Number(ref.total_commission_earned || 0);
              const hasEarned = earnedUsd > 0;
              return (
                <div
                  key={ref.id}
                  className="p-3 rounded-xl bg-[#0c162e] border border-white/5 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-purple-500/20 text-[#c084fc] flex items-center justify-center font-bold text-xs shrink-0">
                      {(ref.referred?.first_name || "U")[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {ref.referred?.first_name || "Telegram User"}
                        {ref.referred?.username ? (
                          <span className="ml-1.5 font-medium text-slate-400">@{ref.referred.username}</span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {t.referrals.joinedDate(formatLocaleDate(ref.created_at, lang))}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <div
                      className={
                        hasEarned
                          ? "badge-green-pill text-xs font-extrabold px-2.5 py-1 rounded-lg tabular-nums inline-flex items-center gap-1.5 shadow-sm"
                          : "bg-slate-800/80 border border-white/10 text-slate-300 text-xs font-bold px-2.5 py-1 rounded-lg tabular-nums inline-flex items-center gap-1.5"
                      }
                    >
                      <img
                        src={ASSETS_3D.starCoin}
                        alt="Coin"
                        className="w-3.5 h-3.5 object-contain shrink-0"
                      />
                      <span>
                        {hasEarned ? "+" : ""}
                        {formatCoins(earnedUsd)}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 font-medium">
                      {t.referrals.earnedFromFriend}
                    </span>
                  </div>
                </div>
              );
            })}

            {hasMoreReferrals && (
              <button
                type="button"
                onClick={() => {
                  tgHaptics.selection();
                  setVisibleCount((prev) => prev + REFERRALS_PAGE_SIZE);
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-[#38bdf8] transition"
              >
                {t.referrals.showMore(referrals.length - visibleCount)}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
