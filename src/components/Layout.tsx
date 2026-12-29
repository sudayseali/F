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
    <div className="payvora-shell min-h-[100dvh] bg-[#F5F8FF] text-[#0B1528] flex flex-col items-center relative overflow-x-hidden">
      <div className="payvora-shell w-full max-w-lg md:max-w-2xl min-h-[100dvh] flex flex-col bg-[#F5F8FF] relative md:border-x md:border-[#E6EEF9]">
        <Navigation />

        {authError && (
          <div className="mx-4 mt-3 px-3.5 py-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <span className="font-semibold block text-red-800">{t.gates.authRequired}</span>
              <span>{t.gates.restartFromBot(authError, APP_CONFIG.telegram.botUsername)}</span>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 pt-4 pb-[calc(88px+max(env(safe-area-inset-bottom),var(--tg-safe-bottom,0px)))] overflow-y-auto">
          <Outlet />
        </main>

        <AlertsDrawer />
        <SupportChatDrawer />
      </div>
    </div>
  );
}
