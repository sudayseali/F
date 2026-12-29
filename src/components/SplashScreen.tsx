import { useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RefreshCw } from "lucide-react";
import { Logo } from "./Logo";
import { useI18n } from "../i18n";

export type StartupStage = "telegram" | "auth" | "sync" | "ready";

interface SplashScreenProps {
  stage?: StartupStage;
  isReady?: boolean;
  minDuration?: number;
  isSlow?: boolean;
  onComplete?: () => void;
  onRetry?: () => void;
}

const STAGE_PROGRESS: Record<StartupStage, number> = {
  telegram: 24,
  auth: 58,
  sync: 86,
  ready: 100,
};

export function SplashScreen({
  stage = "telegram",
  isReady = false,
  minDuration = 650,
  isSlow = false,
  onComplete,
  onRetry,
}: SplashScreenProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!onComplete) return;
    if (!isReady && stage !== "ready") return;
    const timer = window.setTimeout(() => onComplete(), prefersReducedMotion ? 0 : minDuration);
    return () => window.clearTimeout(timer);
  }, [isReady, stage, minDuration, onComplete, prefersReducedMotion]);

  const STAGE_LABEL: Record<StartupStage, string> = {
    telegram: t.splash.connecting,
    auth: t.splash.verifying,
    sync: t.splash.syncing,
    ready: t.splash.ready,
  };

  const progress = STAGE_PROGRESS[stage] ?? 24;
  const statusLabel = STAGE_LABEL[stage] ?? t.splash.connecting;

  return (
    <motion.div
      key="payvora-splash"
      initial={false}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, transition: { duration: 0.25, ease: "easeOut" } }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F5F8FF] text-[#0B1528] select-none px-6"
      role="status"
      aria-live="polite"
      aria-label="Loading Payvora"
    >
      <div className="w-full max-w-[260px] flex flex-col items-center">
        <Logo className="w-14 h-14 rounded-2xl mb-5" iconClassName="w-7 h-7" />

        <h1
          className="text-2xl font-extrabold tracking-[-0.03em] text-[#0B1528]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Payvora
        </h1>

        <p className="mt-1 text-xs font-medium text-[#5B6B84] text-center">
          Earn. Complete. Withdraw.
        </p>

        <div className="w-full h-1.5 rounded-full bg-[#E1ECFF] overflow-hidden mt-7">
          <motion.div
            className="h-full rounded-full bg-[#0D5BFF]"
            initial={{ width: "16%" }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>

        <p className="mt-3 text-xs font-medium text-[#5B6B84] text-center">
          {statusLabel}
        </p>

        {isSlow && onRetry && (
          <div className="mt-5 flex flex-col items-center gap-2.5 text-center">
            <p className="text-xs text-[#D97706] leading-snug max-w-[230px]">
              {t.splash.slowConnection}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="btn-secondary min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.splash.retry}</span>
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
