import { Link, useLocation } from "react-router-dom";
import { CheckSquare, Layers, Wallet, User as UserIcon, Home, Bell, BadgeCheck } from "lucide-react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { tgHaptics } from "../lib/telegram";
import { formatUsd } from "../lib/utils";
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
      <header className="sticky top-0 left-0 right-0 z-40 h-14 bg-[#0B0D10]/95 px-4 flex items-center justify-between border-b border-white/[0.06]">
        <Link
          to="/profile"
          onClick={handleTabClick}
          className="flex items-center gap-2.5 min-w-0 group"
        >
          <div className="w-8 h-8 rounded-full bg-[#181C23] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA] font-semibold text-xs shrink-0 transition-colors group-hover:border-white/[0.18]">
            {initial}
          </div>
          <div className="leading-tight min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[14px] font-semibold text-[#F5F7FA] tracking-[-0.015em] truncate">
                {displayName}
              </span>
              <BadgeCheck className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
            </div>
            <span className="text-[11px] text-[#667085] block truncate">
              {t.nav.telegramMember}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            to="/wallet"
            onClick={handleTabClick}
            className="min-h-[38px] px-3 rounded-lg bg-[#12151A] hover:bg-[#181C23] border border-white/[0.07] flex items-center gap-1.5 transition-colors"
          >
            <span
              className="text-[13px] font-semibold text-[#F5F7FA] tabular-nums tracking-[-0.01em]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              ${formatUsd(balance)}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => openAlertsDrawer("inbox")}
            aria-label={unreadCount > 0 ? t.nav.openInboxUnread(unreadCount) : t.nav.openInbox}
            className="relative min-h-[44px] min-w-[44px] -mr-1.5 rtl:mr-0 rtl:-ml-1.5 rounded-xl hover:bg-white/[0.05] flex items-center justify-center text-[#98A2B3] hover:text-[#F5F7FA] transition-colors cursor-pointer"
          >
            <Bell className="w-[18px] h-[18px]" strokeWidth={1.85} />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 rtl:right-auto rtl:left-2 min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <nav className="fixed bottom-0 left-0 right-0 z-40 nav-dock pb-safe">
        <div className="max-w-lg md:max-w-2xl mx-auto grid grid-cols-5 items-center h-[58px]">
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
                className={`relative flex flex-col items-center justify-center h-full min-h-[48px] transition-colors ${
                  isActive ? "text-[#F5F7FA]" : "text-[#667085] hover:text-[#98A2B3]"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[#F5F7FA]"
                  />
                )}
                <Icon
                  className="w-[20px] h-[20px]"
                  strokeWidth={isActive ? 2.2 : 1.75}
                />
                <span
                  className={`text-[10.5px] mt-1 tracking-[-0.01em] ${
                    isActive ? "font-semibold" : "font-medium"
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
