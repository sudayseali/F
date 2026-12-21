import { useMemo, useState } from "react";
import {
  ChevronRight,
  ExternalLink,
  Gamepad2,
  Gift,
  Smartphone,
  Sparkles,
  UserPlus,
  ClipboardList,
  X,
  CheckCircle2,
  Clock,
  AlertCircle,
} from "lucide-react";
import { PayvoraSpinner } from "../PayvoraSpinner";
import { formatCoins } from "../../lib/utils";
import type { MarketplaceOffer, OfferCategory } from "../../types";

interface NativeOffersSectionProps {
  offers: MarketplaceOffer[];
  launchingOfferId: string | null;
  onLaunchOffer: (offer: MarketplaceOffer) => void;
}

const CATEGORY_META: Record<
  OfferCategory,
  { label: string; icon: typeof Smartphone; color: string }
> = {
  apps: { label: "Apps", icon: Smartphone, color: "text-sky-300" },
  games: { label: "Games", icon: Gamepad2, color: "text-violet-300" },
  surveys: { label: "Surveys", icon: ClipboardList, color: "text-emerald-300" },
  registration: { label: "Sign Up", icon: UserPlus, color: "text-amber-300" },
  trial: { label: "Trial", icon: Sparkles, color: "text-pink-300" },
  other: { label: "Other", icon: Gift, color: "text-slate-300" },
};

function formatDevicesSummary(devices: string[]): string {
  if (!Array.isArray(devices) || devices.length === 0 || devices.includes("all")) {
    return "All Devices";
  }
  return devices
    .map((d) => (d === "ios" ? "iOS" : d === "android" ? "Android" : d === "desktop" ? "Desktop" : d))
    .join(" · ");
}

function getSafeThumbUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function NativeOffersSection({
  offers,
  launchingOfferId,
  onLaunchOffer,
}: NativeOffersSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [activeOffer, setActiveOffer] = useState<MarketplaceOffer | null>(null);

  const availableCategories = useMemo(() => {
    const set = new Set<OfferCategory>();
    for (const o of offers) {
      set.add(o.category);
    }
    return Array.from(set);
  }, [offers]);

  const filteredOffers = useMemo(() => {
    if (selectedCategory === "all") return offers;
    return offers.filter((o) => o.category === selectedCategory);
  }, [offers, selectedCategory]);

  if (!offers || offers.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-base font-extrabold text-white tracking-tight truncate">
              Direct Offers
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            Verified offers loaded directly inside Payvora
          </p>
        </div>
        <span className="text-[11px] font-bold text-slate-400 tabular-nums shrink-0">
          {filteredOffers.length} available
        </span>
      </div>

      {availableCategories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`px-3 min-h-[34px] rounded-xl text-xs font-bold shrink-0 border transition-colors ${
              selectedCategory === "all"
                ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                : "bg-[#0b1329] border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            All
          </button>
          {availableCategories.map((cat) => {
            const meta = CATEGORY_META[cat] || CATEGORY_META.other;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 min-h-[34px] rounded-xl text-xs font-bold shrink-0 border transition-colors ${
                  active
                    ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                    : "bg-[#0b1329] border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-2.5">
        {filteredOffers.map((offer) => {
          const meta = CATEGORY_META[offer.category] || CATEGORY_META.other;
          const CatIcon = meta.icon;
          const thumb = getSafeThumbUrl(offer.thumbnail_url || offer.image_url);
          const isLaunching = launchingOfferId === offer.id;
          const isCompleted = offer.progress_status === "completed";
          const isPending = offer.progress_status === "pending";
          const isStarted = offer.progress_status === "started";

          return (
            <button
              key={offer.id}
              type="button"
              onClick={() => setActiveOffer(offer)}
              disabled={isLaunching}
              className={`w-full text-left card-glass-dark p-3.5 flex items-center gap-3 transition-transform active:scale-[0.99] border ${
                offer.eligible
                  ? "border-white/10 hover:border-sky-400/35"
                  : "border-white/5 opacity-65"
              }`}
            >
              {thumb ? (
                <img
                  src={thumb}
                  alt={offer.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10 bg-[#0b1329]"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#0b1329] border border-white/10 flex items-center justify-center shrink-0">
                  <CatIcon className={`w-5 h-5 ${meta.color}`} />
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  <span className="text-sky-300 truncate">{offer.provider_name}</span>
                  <span>·</span>
                  <span>{meta.label}</span>
                  {isCompleted && (
                    <span className="text-emerald-400 flex items-center gap-0.5 normal-case">
                      <CheckCircle2 className="w-3 h-3" /> Done
                    </span>
                  )}
                  {isPending && (
                    <span className="text-amber-300 flex items-center gap-0.5 normal-case">
                      <Clock className="w-3 h-3" /> Pending
                    </span>
                  )}
                  {!isCompleted && !isPending && isStarted && (
                    <span className="text-sky-300 normal-case">Started</span>
                  )}
                </div>

                <h4 className="text-sm font-bold text-white truncate mt-0.5">
                  {offer.title}
                </h4>

                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {offer.eligible
                    ? formatDevicesSummary(offer.device_types)
                    : offer.ineligible_reason || "Not eligible"}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="text-xs font-black text-emerald-400 tabular-nums whitespace-nowrap">
                    +{formatCoins(offer.user_reward)}
                  </div>
                  <div className="text-[10px] text-slate-400 font-semibold">Reward</div>
                </div>
                {isLaunching ? (
                  <PayvoraSpinner size="sm" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-500 rtl:rotate-180" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Offer Details & Launch Modal */}
      {activeOffer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setActiveOffer(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0b1329] border border-white/10 p-4 space-y-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wide text-sky-300">
                  {activeOffer.provider_name} · {(CATEGORY_META[activeOffer.category] || CATEGORY_META.other).label}
                </div>
                <h3 className="text-base font-extrabold text-white mt-0.5 leading-snug">
                  {activeOffer.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveOffer(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#030712]/80 border border-white/10 p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">You will earn</span>
              <span className="text-base font-black text-emerald-400 tabular-nums">
                +{formatCoins(activeOffer.user_reward)}
              </span>
            </div>

            {activeOffer.instructions && (
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-200">Instructions</div>
                <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                  {activeOffer.instructions}
                </p>
              </div>
            )}

            <div className="text-[11px] text-slate-400 flex items-center justify-between border-t border-white/5 pt-2.5">
              <span>Device: {formatDevicesSummary(activeOffer.device_types)}</span>
              {activeOffer.new_user_only && <span>New users only</span>}
            </div>

            {!activeOffer.eligible && (
              <div className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-2.5 flex items-center gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{activeOffer.ineligible_reason || "This offer is not available for your country or device."}</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveOffer(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-300"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!activeOffer.eligible || launchingOfferId === activeOffer.id}
                onClick={() => {
                  const target = activeOffer;
                  setActiveOffer(null);
                  onLaunchOffer(target);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-bold text-white flex items-center justify-center gap-1.5"
              >
                {launchingOfferId === activeOffer.id ? (
                  <PayvoraSpinner size="sm" />
                ) : (
                  <>
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Start Offer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
