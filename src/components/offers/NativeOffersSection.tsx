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
  { label: string; icon: typeof Smartphone }
> = {
  apps: { label: "Apps", icon: Smartphone },
  games: { label: "Games", icon: Gamepad2 },
  surveys: { label: "Surveys", icon: ClipboardList },
  registration: { label: "Sign Up", icon: UserPlus },
  trial: { label: "Trial", icon: Sparkles },
  other: { label: "Other", icon: Gift },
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
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <h2
          className="text-[15px] font-semibold text-[#F5F7FA] tracking-[-0.015em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Direct Offers
        </h2>
        <span className="text-xs text-[#667085] tabular-nums shrink-0">
          {filteredOffers.length} available
        </span>
      </div>

      {availableCategories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`px-3 min-h-[34px] rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
              selectedCategory === "all"
                ? "bg-[#F5F7FA] text-[#0B0D10]"
                : "bg-[#12151A] border border-white/[0.07] text-[#98A2B3] hover:text-[#F5F7FA]"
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
                className={`px-3 min-h-[34px] rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                  active
                    ? "bg-[#F5F7FA] text-[#0B0D10]"
                    : "bg-[#12151A] border border-white/[0.07] text-[#98A2B3] hover:text-[#F5F7FA]"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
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
              className={`w-full text-left rtl:text-right p-4 flex items-center gap-3 hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors cursor-pointer ${
                offer.eligible ? "" : "opacity-55"
              }`}
            >
              {thumb ? (
                <img
                  src={thumb}
                  alt={offer.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/[0.08] bg-[#181C23]"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#98A2B3] shrink-0">
                  <CatIcon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                </div>
              )}

              <div className="flex-1 min-w-0">
                <h4 className="text-[14px] font-semibold text-[#F5F7FA] truncate tracking-[-0.01em]">
                  {offer.title}
                </h4>
                <div className="text-xs text-[#98A2B3] truncate mt-0.5">
                  <span>{offer.provider_name}</span>
                  <span className="text-[#667085]"> · </span>
                  <span>{meta.label}</span>
                  {isCompleted && (
                    <>
                      <span className="text-[#667085]"> · </span>
                      <span className="text-[#22C58B] font-medium">Done</span>
                    </>
                  )}
                  {isPending && (
                    <>
                      <span className="text-[#667085]"> · </span>
                      <span className="text-[#E5A93B] font-medium">Pending</span>
                    </>
                  )}
                  {!isCompleted && !isPending && isStarted && (
                    <>
                      <span className="text-[#667085]"> · </span>
                      <span className="text-[#3B82F6] font-medium">Started</span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-[#667085] truncate mt-0.5">
                  {offer.eligible
                    ? formatDevicesSummary(offer.device_types)
                    : offer.ineligible_reason || "Not eligible"}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-semibold text-[#22C58B] tabular-nums whitespace-nowrap">
                  +{formatCoins(offer.user_reward)}
                </span>
                {isLaunching ? (
                  <PayvoraSpinner size="sm" className="text-[#F5F7FA]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#667085] rtl:rotate-180" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {activeOffer && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4"
          onClick={() => setActiveOffer(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#12151A] border border-white/[0.09] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#98A2B3]">
                  {activeOffer.provider_name} · {(CATEGORY_META[activeOffer.category] || CATEGORY_META.other).label}
                </div>
                <h3 className="text-base font-semibold text-[#F5F7FA] mt-1 leading-snug">
                  {activeOffer.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveOffer(null)}
                className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-white/[0.06] flex items-center justify-center text-[#98A2B3] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0B0D10] border border-white/[0.07] px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[#98A2B3]">Reward</span>
              <span className="text-base font-semibold text-[#22C58B] tabular-nums">
                +{formatCoins(activeOffer.user_reward)}
              </span>
            </div>

            {activeOffer.instructions && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F5F7FA]">Instructions</div>
                <p className="text-xs text-[#98A2B3] leading-relaxed whitespace-pre-line">
                  {activeOffer.instructions}
                </p>
              </div>
            )}

            <div className="text-xs text-[#667085] flex items-center justify-between border-t border-white/[0.06] pt-3">
              <span>Device: {formatDevicesSummary(activeOffer.device_types)}</span>
              {activeOffer.new_user_only && <span>New users only</span>}
            </div>

            {!activeOffer.eligible && (
              <div className="rounded-xl bg-[#E55B65]/10 border border-[#E55B65]/25 p-3 flex items-start gap-2 text-xs text-[#F4B4B8]">
                <AlertCircle className="w-4 h-4 text-[#E55B65] shrink-0 mt-0.5" />
                <span>{activeOffer.ineligible_reason || "This offer is not available for your country or device."}</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveOffer(null)}
                className="btn-secondary flex-1 min-h-[44px] rounded-xl text-xs cursor-pointer"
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
                className="btn-primary flex-1 min-h-[44px] rounded-xl text-xs disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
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
    </section>
  );
}
