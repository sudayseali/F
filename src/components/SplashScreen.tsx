import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { RotateCw } from 'lucide-react';
import { Logo } from './Logo';
import { useI18n } from '../i18n';

export type StartupStage = 'telegram' | 'auth' | 'sync' | 'ready';

interface SplashScreenProps {
  stage?: StartupStage;
  isReady?: boolean;
  minDuration?: number;
  onComplete?: () => void;
  onRetry?: () => void;
}

const STAGE_CEILINGS: Record<StartupStage, number> = {
  telegram: 28,
  auth: 72,
  sync: 90,
  ready: 100,
};

export function SplashScreen({
  stage = 'telegram',
  isReady = false,
  minDuration = 550,
  onComplete,
  onRetry,
}: SplashScreenProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const [progress, setProgress] = useState<number>(12);
  const [isSlowNetwork, setIsSlowNetwork] = useState<boolean>(false);
  const [showRetry, setShowRetry] = useState<boolean>(false);

  const stageRef = useRef<StartupStage>(stage);
  const isReadyRef = useRef<boolean>(isReady);
  const onCompleteRef = useRef(onComplete);
  const completedRef = useRef<boolean>(false);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    isReadyRef.current = isReady;
  }, [isReady]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    try {
      const tg = (window as any).Telegram?.WebApp;
      if (tg) {
        tg.ready?.();
        tg.expand?.();
        tg.setHeaderColor?.('#0B0D10');
        tg.setBackgroundColor?.('#0B0D10');
      }
    } catch {
      // Safe fallback outside Telegram
    }

    const startTime = Date.now();
    let currentPct = 12;
    let hapticDoneFired = false;
    let completionTimeout: ReturnType<typeof setTimeout> | undefined;

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const readyNow = isReadyRef.current || stageRef.current === 'ready';
      const minElapsed = elapsed >= minDuration;

      if (elapsed >= 6000 && !readyNow) {
        setIsSlowNetwork(true);
      }
      if (elapsed >= 10000 && !readyNow) {
        setShowRetry(true);
      }

      if (readyNow && minElapsed) {
        currentPct = Math.min(100, currentPct + Math.max(5, (100 - currentPct) * 0.38));
      } else {
        const activeCeiling = STAGE_CEILINGS[stageRef.current] ?? 72;
        const targetCap = Math.min(90, activeCeiling);
        if (currentPct < targetCap) {
          const step = Math.max(0.8, (targetCap - currentPct) * 0.14);
          currentPct = Math.min(targetCap, currentPct + step);
        }
      }

      const rounded = Math.round(currentPct);
      setProgress(rounded);

      if (readyNow && minElapsed && rounded >= 100 && !completedRef.current) {
        completedRef.current = true;
        clearInterval(interval);

        try {
          const tg = (window as any).Telegram?.WebApp;
          if (!hapticDoneFired && tg?.HapticFeedback) {
            hapticDoneFired = true;
            tg.HapticFeedback.notificationOccurred('success');
          }
        } catch {
          // Ignore haptic errors
        }

        completionTimeout = setTimeout(() => {
          onCompleteRef.current?.();
        }, 120);
      }
    }, 32);

    return () => {
      clearInterval(interval);
      if (completionTimeout) clearTimeout(completionTimeout);
    };
  }, [minDuration]);

  const stageLabels: Record<StartupStage, string> = {
    telegram: t.splash.connectingTelegram,
    auth: t.splash.verifyingSession,
    sync: t.splash.syncingWallet,
    ready: t.splash.ready,
  };

  const effectiveStage: StartupStage = isReady && progress >= 95 ? 'ready' : stage;
  const statusText =
    isSlowNetwork && !isReady
      ? t.splash.slowNetwork
      : stageLabels[effectiveStage];

  return (
    <motion.div
      key="payvora-splash"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] bg-[#0B0D10] text-[#F5F7FA] flex flex-col items-center justify-center overflow-hidden select-none touch-none"
    >
      <div className="w-full max-w-sm h-full flex flex-col justify-between items-center px-6 py-12">
        <div className="h-6" />

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center text-center gap-4"
        >
          <Logo className="w-12 h-12 rounded-2xl" iconClassName="w-6 h-6" />
          <div className="space-y-1.5">
            <h1
              className="text-3xl font-bold tracking-[-0.03em] text-[#F5F7FA]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Payvora
            </h1>
            <p className="text-[13px] text-[#98A2B3] font-medium">
              {t.splash.tagline}
            </p>
          </div>
        </motion.div>

        <div className="w-full max-w-[260px] space-y-4">
          <div className="space-y-2.5">
            <div className="w-full h-[2px] rounded-full bg-white/[0.08] overflow-hidden">
              <motion.div
                className="w-full h-full rounded-full origin-left rtl:origin-right bg-[#F5F7FA]"
                initial={{ scaleX: 0.12 }}
                animate={{ scaleX: progress / 100 }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-[#667085]">
              <AnimatePresence mode="wait">
                <motion.span
                  key={statusText}
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="truncate"
                >
                  {statusText}
                </motion.span>
              </AnimatePresence>
              <span className="tabular-nums shrink-0 font-medium text-[#98A2B3]">
                {progress}%
              </span>
            </div>
          </div>

          {showRetry && onRetry && !isReady && (
            <button
              type="button"
              onClick={() => {
                setShowRetry(false);
                setIsSlowNetwork(false);
                onRetry();
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#181C23] hover:bg-[#1E232C] border border-white/[0.08] text-xs font-semibold text-[#F5F7FA] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{t.splash.retryConnection}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
