import { Copy, Share2, CheckCircle2, ArrowLeft, Megaphone, Clock, RotateCcw } from "lucide-react";
import { useState, useEffect } from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink, tgBackButton } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { PayvoraLoadingState } from "../components";
import { APP_CONFIG } from "../config/appConfig";
import { formatCoins, formatUsd } from "../lib/utils";
import type { AdvertiserReferralSummary } from "../types";

const REFERRALS_PAGE_SIZE = 15;

export function Referrals() {
  const navigate = useNavigate();
  const { user, runtimeConfig } = useTelegram();
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [advSummary, setAdvSummary] = useState<AdvertiserReferralSummary | null>(null);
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

        if (!advRes.error && advRes.data && !(advRes.data as any).error) {
          const raw = advRes.data as any;
          setAdvSummary({
            commission_percent: Number(raw.commission_percent ?? 10),
            referred_advertisers_count: Number(raw.referred_advertisers_count ?? 0),
            pending_usd: Number(raw.pending_usd ?? 0),
            available_usd: Number(raw.available_usd ?? 0),
            reversed_usd: Number(raw.reversed_usd ?? 0),
            fractional_remainder_usd: Number(raw.fractional_remainder_usd ?? 0),
            items: Array.isArray(raw.items) ? raw.items : [],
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

  const copyToClipboard = () => {
    tgHaptics.impact("medium");
    navigator.clipboard.writeText(refLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const copyRefCode = () => {
    tgHaptics.selection();
    navigator.clipboard.writeText(refCode).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    });
  };

  const shareToTelegram = () => {
    tgHaptics.impact("medium");
    const text = "Join me on Payvora and earn money completing simple offers and surveys!";
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${encodeURIComponent(text)}`;
    openTgLink(shareUrl);
  };

  const visibleReferrals = referrals.slice(0, visibleCount);
  const hasMoreReferrals = referrals.length > visibleCount;

  const advPendingUsd = advSummary?.pending_usd ?? 0;
  const advAvailableUsd = advSummary?.available_usd ?? 0;
  const advReversedUsd = advSummary?.reversed_usd ?? 0;
  const advRemainderUsd = advSummary?.fractional_remainder_usd ?? 0;
  const advCommissionPercent = advSummary?.commission_percent ?? 10;
  const advItems = advSummary?.items ?? [];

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
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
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
          Invite Friends &amp; Earn
        </h2>
        <p className="text-xs text-purple-200/90 max-w-xs mx-auto mb-4 leading-relaxed">
          {runtimeConfig.referralActive ? (
            <>
              Receive a{" "}
              <span className="text-white font-extrabold tabular-nums">
                {runtimeConfig.referralBonusPercent}% bonus
              </span>{" "}
              on offerwall rewards plus{" "}
              <span className="text-white font-extrabold tabular-nums">
                {advCommissionPercent}% of Payvora&apos;s fee
              </span>{" "}
              from advertisers you refer.
            </>
          ) : (
            "Referral commission bonuses are temporarily paused by administrators."
          )}
        </p>

        {/* Share buttons */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={shareToTelegram}
            className="flex-1 min-h-[44px] py-3 px-4 rounded-xl btn-cyan-glow text-white font-extrabold text-xs shadow-lg transition active:scale-98 flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            <span>Invite Friends</span>
          </button>

          <button
            type="button"
            onClick={copyToClipboard}
            className="min-h-[44px] py-3 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 transition active:scale-98 flex items-center justify-center gap-1.5"
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-purple-200" />
                <span>Copy Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Offerwall & Task Referral Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">Friends Invited</div>
          <div className="text-2xl font-black text-white tabular-nums">{referrals.length}</div>
        </div>

        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">Offerwall Commission</div>
          <div className="text-2xl font-black text-emerald-400 tabular-nums">
            {formatCoins(totalEarned)}
          </div>
        </div>
      </div>

      {/* Advertiser Campaign Referral Commission Section */}
      <div className="card-glass-dark p-4 space-y-3 rounded-2xl border border-sky-500/20">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-[#38bdf8] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white tracking-tight">
                Advertiser Campaign Referrals
              </h3>
              <p className="text-[10px] text-slate-400">
                {advCommissionPercent}% of Payvora&apos;s 5% platform fee on funded campaigns
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyRefCode}
            className="px-2.5 py-1.5 rounded-lg bg-[#0c162e] border border-white/10 text-[10px] font-mono text-sky-300 hover:border-sky-400/50 transition flex items-center gap-1 shrink-0"
          >
            {copiedCode ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>{refCode}</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-[#0c162e] border border-white/5">
            <div className="text-[10px] text-slate-400">Advertisers</div>
            <div className="text-sm font-black text-white tabular-nums mt-0.5">
              {advSummary?.referred_advertisers_count ?? 0}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#0c162e] border border-white/5">
            <div className="text-[10px] text-amber-300/90 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Pending</span>
            </div>
            <div className="text-sm font-black text-amber-300 tabular-nums mt-0.5">
              ${formatUsd(advPendingUsd, 6)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#0c162e] border border-white/5">
            <div className="text-[10px] text-emerald-300/90">Available</div>
            <div className="text-sm font-black text-emerald-400 tabular-nums mt-0.5">
              ${formatUsd(advAvailableUsd, 6)}
            </div>
          </div>
        </div>

        {(advReversedUsd > 0 || advRemainderUsd > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] px-2.5 py-2 rounded-xl bg-[#0c162e]/80 border border-white/5 text-slate-300">
            {advRemainderUsd > 0 && (
              <span className="tabular-nums">
                Micro-carryover: <strong className="text-sky-300">${formatUsd(advRemainderUsd, 8)}</strong>{" "}
                (releases to wallet at $0.0001)
              </span>
            )}
            {advReversedUsd > 0 && (
              <span className="text-rose-300 tabular-nums flex items-center gap-1">
                <RotateCcw className="w-3 h-3" />
                Reversed: ${formatUsd(advReversedUsd, 6)}
              </span>
            )}
          </div>
        )}

        {advItems.length > 0 ? (
          <div className="space-y-2 pt-1">
            {advItems.slice(0, 10).map((item) => {
              const badgeClass =
                item.status === "available"
                  ? "badge-green-pill"
                  : item.status === "reversed"
                  ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30";
              return (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-[#0c162e] border border-white/5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      Campaign #{item.campaign_ref}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Fee ${formatUsd(item.platform_fee_amount, 4)} · {new Date(item.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-emerald-400 tabular-nums">
                      +${formatUsd(item.commission_amount, 6)}
                    </div>
                    <span className={`${badgeClass} text-[9px] font-bold px-2 py-0.5 rounded-md uppercase inline-block mt-0.5`}>
                      {item.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400 bg-[#0c162e]/70 border border-white/5 rounded-xl p-3 leading-relaxed">
            When someone you invite launches an ad campaign using your referral link or code (<span className="font-mono text-sky-300">{refCode}</span>), you earn{" "}
            <strong className="text-white">{advCommissionPercent}% of Payvora&apos;s platform fee</strong> once the campaign completes.
          </div>
        )}
      </div>

      {/* Friends List */}
      <div className="card-glass-dark p-4 space-y-3 rounded-2xl">
        <h3 className="text-xs font-bold text-white tracking-tight">
          My Referrals ({referrals.length})
        </h3>

        {loading ? (
          <PayvoraLoadingState message="Loading referrals..." size="md" className="py-6" />
        ) : referrals.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <img
              src={ASSETS_3D.communityUsers}
              alt="Community"
              className="w-16 h-16 object-contain mx-auto drop-shadow-md"
            />
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              No referrals yet. Share your invite link to start earning together!
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleReferrals.map((ref) => (
              <div
                key={ref.id}
                className="p-3 rounded-xl bg-[#0c162e] border border-white/5 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-purple-500/20 text-[#c084fc] flex items-center justify-center font-bold text-xs">
                    {(ref.referred?.first_name || "U")[0]}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      {ref.referred?.first_name || "Telegram User"}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Joined {new Date(ref.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <div className="badge-green-pill text-xs font-bold px-2 py-0.5 rounded-md tabular-nums">
                  +{formatCoins(ref.total_commission_earned || 0)}
                </div>
              </div>
            ))}

            {hasMoreReferrals && (
              <button
                type="button"
                onClick={() => {
                  tgHaptics.selection();
                  setVisibleCount((prev) => prev + REFERRALS_PAGE_SIZE);
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-[#38bdf8] transition"
              >
                Show More ({referrals.length - visibleCount} remaining)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
