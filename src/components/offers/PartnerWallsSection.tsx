import { ChevronRight, RefreshCw } from "lucide-react";
import { PayvoraSpinner } from "../PayvoraSpinner";
import type { PartnerWallInfo } from "../../types";
import { useI18n } from "../../i18n";

const PARTNER_IMAGE_ICONS: Record<string, string> = {
  mylead: "/assets/aistudio/file_000000004e249208a12ef696059e2c9e_d768f1d4.png",
};

function PartnerBrandBadge({ providerKey, displayName }: { providerKey: string; displayName: string }) {
  const imageSrc = PARTNER_IMAGE_ICONS[providerKey];
  if (imageSrc) {
    return (
      <div
        aria-label={displayName}
        className="w-11 h-11 rounded-xl bg-[#E6F9F0] border border-[#059669]/20 flex items-center justify-center shrink-0 p-1.5"
      >
        <img
          src={imageSrc}
          alt={displayName}
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          className="w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(5,150,105,0.22)]"
        />
      </div>
    );
  }

  const monogram = (() => {
    switch (providerKey) {
      case "cpagrip":
        return "CG";
      case "mylead":
        return "ML";
      case "ayet":
        return "aT";
      case "lootably":
        return "LB";
      case "torox":
        return "TX";
      case "adgate":
        return "AG";
      case "cpx":
        return "CX";
      case "tapjoy":
        return "TJ";
      default:
        return displayName.slice(0, 2).toUpperCase();
    }
  })();

  const accentText = (() => {
    switch (providerKey) {
      case "mylead":
        return "text-[#059669]";
      case "lootably":
        return "text-[#D97706]";
      case "cpagrip":
      case "cpx":
        return "text-[#0D5BFF]";
      default:
        return "text-[#0B1528]";
    }
  })();

  return (
    <div
      aria-label={displayName}
      className="w-11 h-11 rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0"
    >
      <span
        className={`text-xs font-bold tracking-[-0.02em] ${accentText}`}
        style={{ fontFamily: "var(--font-display)" }}
      >
        {monogram}
      </span>
    </div>
  );
}

interface PartnerWallsSectionProps {
  walls: PartnerWallInfo[];
  loading?: boolean;
  isFiltered?: boolean;
  launchingProvider: string | null;
  onLaunchWall: (wall: PartnerWallInfo) => void;
  onResetFilters?: () => void;
}

export function PartnerWallsSection({
  walls,
  loading = false,
  isFiltered = false,
  launchingProvider,
  onLaunchWall,
  onResetFilters,
}: PartnerWallsSectionProps) {
  const { t } = useI18n();

  if (loading) {
    return (
      <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
        {[1, 2, 3].map((i) => (
          <div key={i} className="p-4 flex items-center gap-3.5 animate-pulse">
            <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-28 rounded bg-[#EEF4FF]" />
              <div className="h-3 w-48 rounded bg-[#EEF4FF]" />
            </div>
            <div className="h-8 w-16 rounded-lg bg-[#EEF4FF]" />
          </div>
        ))}
      </div>
    );
  }

  if (walls.length === 0) {
    return (
      <div className="surface-card p-6 text-center space-y-2.5">
        <p className="text-sm font-semibold text-[#0B1528]">
          {isFiltered ? t.offerwall.noMatchTitle : t.offerwall.noPartnersTitle}
        </p>
        <p className="text-xs text-[#5B6B84] leading-relaxed">
          {isFiltered ? t.offerwall.noMatchDesc : t.offerwall.noPartnersDesc}
        </p>
        {isFiltered && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="btn-secondary inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs whitespace-nowrap shrink-0 mt-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.offerwall.showAllPartners}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <div className="px-0.5">
        <h2
          className="text-[15px] font-semibold text-[#0B1528] tracking-[-0.015em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {t.offerwall.partnersTitle}
        </h2>
        <p className="text-xs text-[#5B6B84] mt-0.5">
          {t.offerwall.partnersSub}
        </p>
      </div>

      <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
        {walls.map((wall) => {
          const isLive = wall.status === "active" && wall.configured_for_wall;
          const isLaunching = launchingProvider === wall.provider_key;
          const copy = t.offerwall.partnerCopy[wall.provider_key] || {
            description: t.offerwall.partnerFallbackDesc,
            highlight: t.offerwall.partnerFallbackHighlight,
            region: t.offerwall.partnerFallbackRegion,
          };

          return (
            <div
              key={wall.provider_key}
              className={`p-4 flex items-center gap-3.5 ${isLive ? "" : "opacity-60"}`}
            >
              <PartnerBrandBadge
                providerKey={wall.provider_key}
                displayName={wall.display_name}
              />

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-sm">
                  <h4 className="font-semibold text-[#0B1528] truncate">
                    {wall.display_name}
                  </h4>
                  <span className="text-[#8A99B0]" aria-hidden="true">·</span>
                  <span className={`text-[11px] font-medium shrink-0 ${isLive ? "text-[#059669]" : "text-[#8A99B0]"}`}>
                    {isLive ? t.offerwall.trustedPartner : t.offerwall.comingSoon}
                  </span>
                </div>

                <p className="text-xs text-[#5B6B84] mt-0.5 line-clamp-1">
                  {copy.description}
                </p>

                <div className="text-[11px] text-[#8A99B0] mt-1 truncate">
                  {copy.highlight} · {copy.region}
                </div>
              </div>

              {isLive ? (
                <button
                  type="button"
                  disabled={Boolean(launchingProvider)}
                  onClick={() => onLaunchWall(wall)}
                  className="btn-primary px-3.5 min-h-[38px] rounded-xl text-xs flex items-center justify-center gap-1 shrink-0 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                >
                  {isLaunching ? (
                    <PayvoraSpinner size="xs" />
                  ) : (
                    <>
                      <span>{t.offerwall.openBtn}</span>
                      <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </>
                  )}
                </button>
              ) : (
                <span className="text-[11px] font-medium text-[#8A99B0] shrink-0 whitespace-nowrap px-2">
                  {t.offerwall.soonBtn}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
