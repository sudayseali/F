import { Link, useLocation } from "react-router-dom";
import { CheckSquare, Layers, Wallet, User as UserIcon, Home, Bell, BadgeCheck, ChevronDown, Moon, Sun } from "lucide-react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { tgHaptics } from "../lib/telegram";
import { useI18n } from "../i18n";
import { prefetchOfferwallMarketplace } from "../lib/offerwallCache";
import { useTheme } from "../lib/theme";
import { BalanceDisplay, useBalancePrivacy } from "./BalanceDisplay";
import { Logo } from "./Logo";

export function Navigation() {
  const location = useLocation();
  const { user } = useTelegram();
  const { unreadCount, openAlertsDrawer } = useAlerts();
  const { t } = useI18n();
  const [balanceHidden] = useBalancePrivacy();
  const { isDark, toggleTheme } = useTheme();

  const navItems = [
    { label: t.nav.home, icon: Home, path: "/" },
    { label: t.nav.offers, icon: Layers, path: "/offerwall" },
    { label: t.nav.tasks, icon: CheckSquare, path: "/tasks" },
    { label: t.nav.wallet, icon: Wallet, path: "/wallet" },
    { label: t.nav.profile, icon: UserIcon, path: "/profile" },
  ];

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
      <header className="sticky top-0 left-0 right-0 z-40 pt-safe bg-[#F5F8FF]/95 backdrop-blur-md border-b border-[#E6EEF9]/80">
        <div className="h-[60px] px-4 flex items-center justify-between gap-2.5">
          {/* Left: Payvora Brand Mark + Verified + Tagline (matching reference screenshot) */}
          <Link
            to="/"
            onClick={handleTabClick}
            className="flex items-center gap-2.5 min-w-0 shrink"
          >
            <Logo className="w-10 h-10" iconClassName="w-5 h-5" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1">
                <span
                  className="text-[17px] font-extrabold text-[#0B1528] tracking-[-0.025em] truncate"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Payvora
                </span>
                <BadgeCheck className="w-4 h-4 text-[#0D5BFF] fill-[#0D5BFF] stroke-white shrink-0" />
              </div>
              <span className="text-[10.5px] font-medium text-[#5B6B84] block truncate">
                Earn. Complete. Withdraw.
              </span>
            </div>
          </Link>

          {/* Right: Wallet Balance Pill + Dark Mode Toggle + Bell */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              to="/wallet"
              onClick={handleTabClick}
              className="min-h-[36px] pl-1 pr-2 rounded-full bg-white hover:bg-[#EFF5FF] active:scale-[0.97] border border-[#DCE7F8] shadow-[0_2px_10px_rgba(13,91,255,0.06)] flex items-center gap-1 transition"
            >
              <span className="w-6 h-6 rounded-full bg-[#0D5BFF] text-white flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
              <BalanceDisplay amount={balance} hidden={balanceHidden} size="compact" />
              <ChevronDown className="w-3.5 h-3.5 text-[#5B6B84] shrink-0 hidden sm:block" />
            </Link>

            <button
              type="button"
              onClick={() => {
                tgHaptics.selection();
                toggleTheme();
              }}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Light mode" : "Dark mode"}
              className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white hover:bg-[#EFF5FF] active:scale-95 border border-[#DCE7F8] shadow-[0_2px_10px_rgba(13,91,255,0.06)] flex items-center justify-center text-[#0B1528] transition cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[17px] h-[17px] text-[#FBBF24]" strokeWidth={2.1} />
              ) : (
                <Moon className="w-[17px] h-[17px]" strokeWidth={2} />
              )}
            </button>

            <button
              type="button"
              onClick={() => openAlertsDrawer("inbox")}
              aria-label={unreadCount > 0 ? t.nav.openInboxUnread(unreadCount) : t.nav.openInbox}
              className="relative w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white hover:bg-[#EFF5FF] active:scale-95 border border-[#DCE7F8] shadow-[0_2px_10px_rgba(13,91,255,0.06)] flex items-center justify-center text-[#0B1528] transition cursor-pointer"
            >
              <Bell className="w-[17px] h-[17px]" strokeWidth={2} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 rtl:right-auto rtl:-left-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[9.5px] font-bold tabular-nums flex items-center justify-center leading-none ring-2 ring-[#F5F8FF]">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <nav className="fixed bottom-0 left-0 right-0 z-40 nav-dock backdrop-blur-md pb-safe">
        <div className="max-w-lg md:max-w-2xl mx-auto grid grid-cols-5 items-center h-[60px]">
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
                className={`relative flex flex-col items-center justify-center h-full min-h-[48px] active:scale-95 transition ${
                  isActive ? "text-[#0D5BFF]" : "text-[#8A99B0] hover:text-[#0B1528]"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-full bg-[#0D5BFF]"
                  />
                )}
                <Icon
                  className="w-[20px] h-[20px]"
                  strokeWidth={isActive ? 2.3 : 1.8}
                />
                <span
                  className={`text-[10.5px] mt-1 tracking-[-0.01em] whitespace-nowrap ${
                    isActive ? "font-bold" : "font-medium"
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
