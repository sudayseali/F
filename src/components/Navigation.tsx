import { Link, useLocation } from "react-router-dom";
import { CheckSquare, Layers, Wallet, User as UserIcon, Check, Home, Bell } from "lucide-react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { tgHaptics } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { formatUsd, formatCoins } from "../lib/utils";
import { useI18n } from "../i18n";
import { prefetchOfferwallMarketplace } from "../lib/offerwallCache";

export function Navigation() {
  const location = useLocation();
  const { user } = useTelegram();
  const { unreadCount, openAlertsDrawer } = useAlerts();
  const { t } = useI18n();

  const navItems = [
    { label: t.nav.home, icon: Home, path: "/" },
    { label: t.nav.offers, icon: Layers, path: "/offerwall" },
    { label: t.nav.tasks, icon: CheckSquare, path: "/tasks" },
    { label: t.nav.wallet, icon: Wallet, path: "/wallet" },
    { label: t.nav.profile, icon: UserIcon, path: "/profile" },
  ];

  const displayName = user?.first_name 
    ? `${user.first_name} ${user.last_name || ""}`.trim() 
    : (user?.username ? `@${user.username}` : t.nav.memberFallback);
  const initial = displayName.charAt(0).toUpperCase() || "P";
  const balance = user?.balance ?? 0;

  const handleTabClick = () => {
    tgHaptics.selection();
  };

  const handleIntentPrefetch = (path: string) => {
    if (path.startsWith("/offerwall")) {
      void prefetchOfferwallMarketplace(user?.uuid);
    }
  };

  return (
    <>
      {/* Telegram Native Top App Bar */}
      <header className="sticky top-0 left-0 right-0 z-40 bg-[#030712]/95 backdrop-blur-md px-4 py-2.5 flex items-center justify-between border-b border-white/[0.06]">
        {/* Left: User Avatar & Name */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Link to="/profile" onClick={handleTabClick} className="relative group shrink-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#0284c7] via-[#0088cc] to-[#38bdf8] flex items-center justify-center text-white font-black text-base shadow-lg shadow-sky-500/30 group-active:scale-95 transition-transform">
              {initial}
            </div>
          </Link>

          {/* Name & Subtitle */}
          <div className="leading-tight min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                {displayName}
              </span>
              {/* Telegram Verified Badge */}
              <div className="w-4 h-4 rounded-full bg-[#0088cc] flex items-center justify-center text-white shadow-sm shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[3.5]" />
              </div>
            </div>
            <span className="text-xs text-[#94a3b8] font-medium block truncate">
              {t.nav.telegramMember}
            </span>
          </div>
        </div>

        {/* Right: Alerts Bell & Balance Pill */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openAlertsDrawer("inbox")}
            aria-label={unreadCount > 0 ? t.nav.openInboxUnread(unreadCount) : t.nav.openInbox}
            className="relative min-h-[44px] min-w-[44px] rounded-full bg-[#0c162e] border border-white/10 hover:border-sky-400/50 flex items-center justify-center text-slate-200 transition active:scale-95 cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 rtl:right-auto rtl:-left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-extrabold tabular-nums flex items-center justify-center shadow">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          <Link
            to="/wallet"
            onClick={handleTabClick}
            className="flex items-center gap-1.5 bg-[#0c162e] border border-amber-500/40 pl-2 pr-3 rtl:pl-3 rtl:pr-2 py-1 rounded-full shadow-lg hover:border-amber-400 transition active:scale-95 min-h-[44px]"
          >
            <img
              src={ASSETS_3D.starCoin}
              alt="3D Star Coin"
              className="w-5 h-5 object-contain drop-shadow-sm shrink-0"
            />
            <div className="flex flex-col items-end rtl:items-start leading-none">
              <span className="text-xs font-extrabold text-white tracking-tight tabular-nums">
                {formatCoins(balance)}
              </span>
              <span className="text-[11px] font-semibold text-amber-300/90 tabular-nums mt-0.5">
                ≈ ${formatUsd(balance)}
              </span>
            </div>
          </Link>
        </div>
      </header>

      {/* Telegram Native Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#050b18]/95 backdrop-blur-2xl border-t border-white/[0.08] pb-safe pt-1.5 px-2 shadow-2xl">
        <div className="max-w-md md:max-w-2xl mx-auto grid grid-cols-5 items-center">
          {navItems.map((item) => {
            const isActive =
              location.pathname === item.path ||
              (item.path !== "/" && location.pathname.startsWith(item.path));
            const Icon = item.icon;

            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={handleTabClick}
                onPointerEnter={() => handleIntentPrefetch(item.path)}
                onTouchStart={() => handleIntentPrefetch(item.path)}
                onFocus={() => handleIntentPrefetch(item.path)}
                className={`relative flex flex-col items-center justify-center min-h-[48px] py-1 transition-all duration-200 active:scale-90 ${
                  isActive ? "text-[#38bdf8]" : "text-[#64748b] hover:text-[#94a3b8]"
                }`}
              >
                <div className="relative flex flex-col items-center">
                  <Icon
                    className={`w-5 h-5 sm:w-6 sm:h-6 transition-transform duration-200 ${
                      isActive ? "scale-110 drop-shadow-[0_2px_10px_rgba(56,189,248,0.7)]" : ""
                    }`}
                  />
                  <span
                    className={`text-[11px] mt-0.5 tracking-tight ${
                      isActive ? "font-bold text-[#38bdf8]" : "font-medium text-[#64748b]"
                    }`}
                  >
                    {item.label}
                  </span>

                  {/* Active Glowing Neon Pill underneath icon */}
                  {isActive && (
                    <div className="h-0.5 w-6 rounded-full bg-gradient-to-r from-sky-400 to-blue-500 shadow-[0_0_8px_#38bdf8] mt-0.5" />
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
