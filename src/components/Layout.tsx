import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Navigation } from "./Navigation";
import { AlertsDrawer } from "./AlertsDrawer";
import { SupportChatDrawer } from "./SupportChatDrawer";
import { useTelegram } from "../contexts/TelegramContext";
import { AlertTriangle } from "lucide-react";
import { useI18n } from "../i18n";
import { APP_CONFIG } from "../config/appConfig";
import { prefetchOfferwallMarketplace } from "../lib/offerwallCache";

export function Layout() {
  const { user, authError } = useTelegram();
  const { t } = useI18n();
  const location = useLocation();

  useEffect(() => {
    const userUuid = user?.uuid;
    if (!userUuid || authError || location.pathname.startsWith("/offerwall")) {
      return;
    }

    let cancelled = false;
    const runPrefetch = () => {
      if (!cancelled) {
        void prefetchOfferwallMarketplace(userUuid);
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(runPrefetch, { timeout: 1500 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(runPrefetch, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [user?.uuid, authError, location.pathname]);

  return (
    <div className="min-h-screen bg-[#030712] text-[#f8fafc] flex flex-col items-center relative overflow-x-hidden">
      {/* Background radial glows */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute top-0 left-1/4 -translate-x-1/2 w-[350px] h-[350px] bg-sky-600/15 rounded-full blur-[100px]" />
        <div className="absolute top-[40%] right-0 w-[300px] h-[300px] bg-purple-600/15 rounded-full blur-[110px]" />
        <div className="absolute bottom-10 left-0 w-[280px] h-[280px] bg-blue-600/10 rounded-full blur-[90px]" />
      </div>

      <div className="w-full max-w-md md:max-w-2xl min-h-screen flex flex-col bg-[#030712] relative shadow-2xl md:border-x md:border-white/[0.06]">
        <Navigation />

        {authError && (
          <div className="mx-4 mt-2 p-3 bg-red-500/15 border border-red-500/30 rounded-xl text-red-200 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <div className="flex-1">
              <span className="font-semibold block">{t.gates.authRequired}</span>
              <span>{t.gates.restartFromBot(authError, APP_CONFIG.telegram.botUsername)}</span>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 px-4 pt-3 pb-24 overflow-y-auto">
          <Outlet />
        </main>

        <AlertsDrawer />
        <SupportChatDrawer />
      </div>
    </div>
  );
}
