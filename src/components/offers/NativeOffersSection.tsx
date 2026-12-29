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
          className="text-[15px] font-semibold text-[#0B1528] tracking-[-0.015em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Direct Offers
        </h2>
        <span className="text-xs text-[#8A99B0] tabular-nums shrink-0">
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
                ? "bg-[#0D5BFF] text-white"
                : "bg-white border border-[#E3ECFA] text-[#5B6B84] hover:text-[#0B1528]"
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
                    ? "bg-[#0D5BFF] text-white"
                    : "bg-white border border-[#E3ECFA] text-[#5B6B84] hover:text-[#0B1528]"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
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
              className={`w-full text-left rtl:text-right p-4 flex items-center gap-3 hover:bg-[#F5F9FF] active:bg-[#F2F6FE] transition-colors cursor-pointer ${
                offer.eligible ? "" : "opacity-55"
              }`}
            >
              {thumb ? (
                <img
                  src={thumb}
                  alt={offer.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-[#E3ECFA] bg-[#EEF4FF]"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center text-[#5B6B84] shrink-0">
                  <CatIcon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                </div>
              )}

              <div className="flex-1 min-w-0">
                <h4 className="text-[14px] font-semibold text-[#0B1528] truncate tracking-[-0.01em]">
                  {offer.title}
                </h4>
                <div className="text-xs text-[#5B6B84] truncate mt-0.5">
                  <span>{offer.provider_name}</span>
                  <span className="text-[#8A99B0]"> · </span>
                  <span>{meta.label}</span>
                  {isCompleted && (
                    <>
                      <span className="text-[#8A99B0]"> · </span>
                      <span className="text-[#059669] font-medium">Done</span>
                    </>
                  )}
                  {isPending && (
                    <>
                      <span className="text-[#8A99B0]"> · </span>
                      <span className="text-[#D97706] font-medium">Pending</span>
                    </>
                  )}
                  {!isCompleted && !isPending && isStarted && (
                    <>
                      <span className="text-[#8A99B0]"> · </span>
                      <span className="text-[#0D5BFF] font-medium">Started</span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-[#8A99B0] truncate mt-0.5">
                  {offer.eligible
                    ? formatDevicesSummary(offer.device_types)
                    : offer.ineligible_reason || "Not eligible"}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-semibold text-[#059669] tabular-nums whitespace-nowrap">
                  +{formatCoins(offer.user_reward)}
                </span>
                {isLaunching ? (
                  <PayvoraSpinner size="sm" className="text-[#0B1528]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#8A99B0] rtl:rotate-180" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {activeOffer && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1528]/45 flex items-end sm:items-center justify-center p-4"
          onClick={() => setActiveOffer(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#DCE6F7] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#5B6B84]">
                  {activeOffer.provider_name} · {(CATEGORY_META[activeOffer.category] || CATEGORY_META.other).label}
                </div>
                <h3 className="text-base font-semibold text-[#0B1528] mt-1 leading-snug">
                  {activeOffer.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveOffer(null)}
                className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-[#EBF2FF] flex items-center justify-center text-[#5B6B84] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#F5F8FF] border border-[#E3ECFA] px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[#5B6B84]">Reward</span>
              <span className="text-base font-semibold text-[#059669] tabular-nums">
                +{formatCoins(activeOffer.user_reward)}
              </span>
            </div>

            {activeOffer.instructions && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#0B1528]">Instructions</div>
                <p className="text-xs text-[#5B6B84] leading-relaxed whitespace-pre-line">
                  {activeOffer.instructions}
                </p>
              </div>
            )}

            <div className="text-xs text-[#8A99B0] flex items-center justify-between border-t border-[#EEF3FC] pt-3">
              <span>Device: {formatDevicesSummary(activeOffer.device_types)}</span>
              {activeOffer.new_user_only && <span>New users only</span>}
            </div>

            {!activeOffer.eligible && (
              <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/25 p-3 flex items-start gap-2 text-xs text-[#B91C1C]">
                <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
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
