import { ChevronRight, ShieldCheck, Clock, Zap, Globe, RefreshCw } from "lucide-react";
import { PayvoraSpinner } from "../PayvoraSpinner";
import type { PartnerWallInfo } from "../../types";

interface PartnerMetaCopy {
  description: string;
  highlight: string;
  region: string;
}

const PARTNER_COPY_MAP: Record<string, PartnerMetaCopy> = {
  mylead: {
    description: "Install apps, complete surveys and more.",
    highlight: "High Rewards",
    region: "Global Offers",
  },
  ayet: {
    description: "Play games, complete tasks and earn rewards.",
    highlight: "Best Offers",
    region: "Worldwide",
  },
  lootably: {
    description: "Install apps, play games and get rewarded.",
    highlight: "Top Rewards",
    region: "Global",
  },
  torox: {
    description: "Complete offers and boost your earnings.",
    highlight: "Premium Offers",
    region: "Global",
  },
  adgate: {
    description: "Complete offers and earn rewards.",
    highlight: "Great Rewards",
    region: "Global",
  },
  cpx: {
    description: "Answer paid market surveys with instant credit.",
    highlight: "Instant Credit",
    region: "Global",
  },
  tapjoy: {
    description: "Play featured games and earn coin rewards.",
    highlight: "Game Tasks",
    region: "Global",
  },
};

function PartnerBrandBadge({ providerKey, displayName }: { providerKey: string; displayName: string }) {
  switch (providerKey) {
    case "mylead":
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#0e1e1c] border border-emerald-500/25 flex items-center justify-center shrink-0 shadow-inner"
        >
          <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none" aria-hidden="true">
            <path
              d="M17 13.5C17 11.5 18.8 10 20.5 11.2L22.5 12.6C23.4 13.2 24.6 13.2 25.5 12.6L27.5 11.2C29.2 10 31 11.5 31 13.5L28.5 18H19.5L17 13.5Z"
              fill="#22c55e"
            />
            <path
              d="M12.5 28.5C12.5 22.2 17.5 17.5 24 17.5C30.5 17.5 35.5 22.2 35.5 28.5C35.5 34.8 31.2 38.5 24 38.5C16.8 38.5 12.5 34.8 12.5 28.5Z"
              fill="#16a34a"
            />
            <rect x="18" y="16.5" width="12" height="2.6" rx="1.3" fill="#86efac" />
            <path
              d="M18.8 33V23.8H21.1L24 28.4L26.9 23.8H29.2V33H27V27.4L24.5 31.3H23.5L21 27.4V33H18.8Z"
              fill="#ffffff"
            />
          </svg>
        </div>
      );

    case "ayet":
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#191042] border border-indigo-400/25 flex items-center justify-center shrink-0"
        >
          <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" aria-hidden="true">
            <text
              x="24"
              y="27"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="13.5"
              fontWeight="800"
              fontFamily="sans-serif"
              letterSpacing="-0.5"
            >
              ayeT
            </text>
            <path
              d="M12 31.5C18 35.5 30 35.5 36 30"
              stroke="#60a5fa"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );

    case "lootably":
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#151238] border border-amber-400/25 flex items-center justify-center shrink-0"
        >
          <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none" aria-hidden="true">
            <path
              d="M13 15L19 19C20.5 18.4 22.2 18 24 18C25.8 18 27.5 18.4 29 19L35 15L34 25C34 32 29.6 36.5 24 36.5C18.4 36.5 14 32 14 25L13 15Z"
              fill="#f59e0b"
            />
            <circle cx="19" cy="24.5" r="4.2" fill="#fffbeb" />
            <circle cx="29" cy="24.5" r="4.2" fill="#fffbeb" />
            <circle cx="19.3" cy="24.5" r="2" fill="#1e1b4b" />
            <circle cx="28.7" cy="24.5" r="2" fill="#1e1b4b" />
            <path d="M22 28.5L24 31.5L26 28.5H22Z" fill="#b45309" />
          </svg>
        </div>
      );

    case "torox":
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#160b38] border border-violet-400/25 flex items-center justify-center shrink-0"
        >
          <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none" aria-hidden="true">
            <path d="M12 15L24 18.5L36 15L31 22.5L24 21L17 22.5L12 15Z" fill="#a855f7" />
            <path d="M20.5 21.5H27.5L25.5 36.5L24 38L22.5 36.5L20.5 21.5Z" fill="#7c3aed" />
          </svg>
        </div>
      );

    case "cpx":
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#0b223d] border border-sky-400/25 flex items-center justify-center shrink-0"
        >
          <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none" aria-hidden="true">
            <rect x="11" y="25" width="6" height="11" rx="2" fill="#38bdf8" />
            <rect x="21" y="18" width="6" height="18" rx="2" fill="#0284c7" />
            <rect x="31" y="12" width="6" height="24" rx="2" fill="#60a5fa" />
          </svg>
        </div>
      );

    default:
      return (
        <div
          aria-label={displayName}
          className="w-14 h-14 rounded-2xl bg-[#0e1b38] border border-sky-400/20 flex items-center justify-center shrink-0"
        >
          <span className="text-xs font-black text-sky-300 tracking-tight text-center px-1 leading-tight">
            {displayName.split(" ")[0]}
          </span>
        </div>
      );
  }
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
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-[94px] rounded-2xl bg-[#0b1329]/70 border border-white/10"
          />
        ))}
      </div>
    );
  }

  if (walls.length === 0) {
    return (
      <div className="card-glass-dark p-6 text-center space-y-3">
        <p className="text-sm font-bold text-white">
          {isFiltered ? "No Matching Offerwall Partners" : "No Offerwall Partners Available"}
        </p>
        <p className="text-xs text-slate-400">
          {isFiltered
            ? "No partner companies matched the selected filter."
            : "Partner offerwalls are temporarily hidden by the administrator. Please check back soon."}
        </p>
        {isFiltered && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-full bg-[#0284c7] text-xs font-bold text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Show All Partners</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {walls.map((wall) => {
        const isLive = wall.status === "active" && wall.configured_for_wall;
        const isLaunching = launchingProvider === wall.provider_key;
        const copy = PARTNER_COPY_MAP[wall.provider_key] || {
          description: wall.note || "Complete offers and earn rewards.",
          highlight: "Verified Rewards",
          region: "Global",
        };

        return (
          <div
            key={wall.provider_key}
            className={`card-glass-dark p-3.5 flex items-center gap-3.5 transition-colors ${
              isLive ? "hover:border-sky-400/40" : "opacity-80"
            }`}
          >
            <PartnerBrandBadge
              providerKey={wall.provider_key}
              displayName={wall.display_name}
            />

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-base font-extrabold text-white leading-tight truncate">
                  {wall.display_name}
                </h4>
                {isLive ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Trusted Partner</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Coming Soon</span>
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-300/90 mt-1 leading-snug line-clamp-2">
                {copy.description}
              </p>

              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-400 mt-1.5 whitespace-nowrap overflow-hidden">
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{copy.highlight}</span>
                </span>
                <span aria-hidden="true" className="text-slate-600">|</span>
                <span className="inline-flex items-center gap-1 truncate">
                  <Globe className="w-3 h-3 text-sky-400 shrink-0" />
                  <span className="truncate">{copy.region}</span>
                </span>
              </div>
            </div>

            {isLive ? (
              <button
                type="button"
                disabled={Boolean(launchingProvider)}
                onClick={() => onLaunchWall(wall)}
                className="btn-cyan-glow px-4 min-h-[44px] rounded-full text-xs font-extrabold text-white flex items-center justify-center gap-1 shrink-0 whitespace-nowrap active:scale-95 transition-transform disabled:opacity-70"
              >
                {isLaunching ? (
                  <PayvoraSpinner size="xs" />
                ) : (
                  <>
                    <span>Open</span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="px-4 min-h-[44px] rounded-full bg-white/5 border border-white/10 text-xs font-bold text-slate-400 flex items-center justify-center shrink-0 whitespace-nowrap cursor-not-allowed"
              >
                Soon
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
