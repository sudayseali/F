import { ChevronRight, ShieldCheck, Clock, RefreshCw } from "lucide-react";
import { ASSETS_3D } from "../../lib/assets";
import { PayvoraSpinner } from "../PayvoraSpinner";
import type { PartnerWallInfo } from "../../types";

const PROVIDER_ICON_MAP: Record<string, string> = {
  mylead: ASSETS_3D.walletCoins,
  cpx: ASSETS_3D.surveyPencil,
  ayet: ASSETS_3D.gameController,
  torox: ASSETS_3D.trophy,
  lootably: ASSETS_3D.shieldVerified,
  adgate: ASSETS_3D.mobileApps,
  adgem: ASSETS_3D.rocket,
  adscend: ASSETS_3D.giftBox,
  tapjoy: ASSETS_3D.starCoin,
};

const CATEGORY_LABEL_MAP: Record<string, string> = {
  games: "Games",
  apps: "Apps",
  surveys: "Surveys",
  registration: "Sign Up",
  trial: "Trials",
};

function formatCategories(categories: string[]): string {
  const labels = categories
    .map((c) => CATEGORY_LABEL_MAP[c.toLowerCase()] || c)
    .filter(Boolean);
  return labels.length > 0 ? labels.join(" · ") : "Tasks & Campaigns";
}

interface PartnerWallsSectionProps {
  walls: PartnerWallInfo[];
  loading?: boolean;
  launchingProvider: string | null;
  onLaunchWall: (wall: PartnerWallInfo) => void;
  onResetFilters?: () => void;
}

export function PartnerWallsSection({
  walls,
  loading = false,
  launchingProvider,
  onLaunchWall,
  onResetFilters,
}: PartnerWallsSectionProps) {
  if (loading) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[78px] rounded-2xl bg-white/5 border border-white/5"
          />
        ))}
      </div>
    );
  }

  const readyWalls = walls.filter(
    (w) => w.status === "active" && w.configured_for_wall
  );
  const upcomingWalls = walls.filter(
    (w) => !(w.status === "active" && w.configured_for_wall)
  );

  if (walls.length === 0) {
    return (
      <div className="card-glass-dark p-6 text-center space-y-3">
        <p className="text-sm font-bold text-white">No Matching Offer Partners</p>
        <p className="text-xs text-slate-400">
          No partner companies matched your selected category or search.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#0284c7] text-xs font-bold text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Show All Partners</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {readyWalls.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="text-sm font-bold text-white">Available Offer Partners</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Tap a company to open live tasks and earn inside Payvora.
              </p>
            </div>
            <span className="text-xs font-semibold text-sky-400 tabular-nums whitespace-nowrap shrink-0">
              {readyWalls.length} live
            </span>
          </div>

          <div className="space-y-2.5">
            {readyWalls.map((wall) => {
              const isLaunching = launchingProvider === wall.provider_key;
              const iconSrc = PROVIDER_ICON_MAP[wall.provider_key] || ASSETS_3D.giftBox;

              return (
                <button
                  key={wall.provider_key}
                  type="button"
                  disabled={Boolean(launchingProvider)}
                  onClick={() => onLaunchWall(wall)}
                  className="w-full text-left card-glass-dark p-3.5 flex items-center gap-3.5 transition-transform duration-150 min-h-[76px] hover:border-sky-500/40 active:scale-[0.99] disabled:opacity-70"
                >
                  <div className="w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-400/20 flex items-center justify-center shrink-0">
                    {isLaunching ? (
                      <PayvoraSpinner size="sm" />
                    ) : (
                      <img
                        src={iconSrc}
                        alt={wall.display_name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 object-contain"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-white truncate">
                        {wall.display_name}
                      </h4>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Live</span>
                      </span>
                    </div>

                    <div className="text-xs text-slate-400 truncate mt-1">
                      <span>{formatCategories(wall.categories)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Auto S2S Credit</span>
                    </div>
                  </div>

                  <div className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#0284c7] text-white text-xs font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap">
                    <span>{isLaunching ? "Opening" : "Open"}</span>
                    {!isLaunching && <ChevronRight className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {upcomingWalls.length > 0 && (
        <div className="space-y-2">
          <div className="px-1">
            <h3 className="text-xs font-semibold text-slate-400">
              Upcoming Partners
            </h3>
          </div>

          <div className="divide-y divide-white/5 rounded-2xl bg-[#0b1329]/60 border border-white/5 overflow-hidden">
            {upcomingWalls.map((wall) => {
              const iconSrc = PROVIDER_ICON_MAP[wall.provider_key] || ASSETS_3D.giftBox;
              return (
                <div
                  key={wall.provider_key}
                  className="px-3.5 py-3 flex items-center gap-3 opacity-65"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                    <img
                      src={iconSrc}
                      alt={wall.display_name}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 object-contain grayscale"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-200 truncate">
                      {wall.display_name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {formatCategories(wall.categories)}
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                    <Clock className="w-3 h-3" />
                    <span>Coming Soon</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
