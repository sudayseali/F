import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ShieldCheck, RotateCw } from 'lucide-react';
import { ASSETS_3D } from '../lib/assets';
import { Logo } from './Logo';

export type StartupStage = 'telegram' | 'auth' | 'sync' | 'ready';

interface SplashScreenProps {
  stage?: StartupStage;
  isReady?: boolean;
  minDuration?: number;
  onComplete?: () => void;
  onRetry?: () => void;
}

const STAGE_META: Record<StartupStage, { label: string; ceiling: number }> = {
  telegram: { label: 'Connecting to Telegram', ceiling: 28 },
  auth: { label: 'Verifying session', ceiling: 72 },
  sync: { label: 'Syncing wallet', ceiling: 90 },
  ready: { label: 'Ready', ceiling: 100 },
};

export function SplashScreen({
  stage = 'telegram',
  isReady = false,
  minDuration = 650,
  onComplete,
  onRetry,
}: SplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [progress, setProgress] = useState<number>(10);
  const [isSlowNetwork, setIsSlowNetwork] = useState<boolean>(false);
  const [showRetry, setShowRetry] = useState<boolean>(false);
  const [imgError, setImgError] = useState<boolean>(false);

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
        tg.setHeaderColor?.('#030712');
        tg.setBackgroundColor?.('#030712');
      }
    } catch {
      // Safe fallback outside Telegram
    }

    const startTime = Date.now();
    let currentPct = 10;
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
        currentPct = Math.min(100, currentPct + Math.max(4, (100 - currentPct) * 0.35));
      } else {
        const activeCeiling = STAGE_META[stageRef.current]?.ceiling ?? 72;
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
        }, 140);
      }
    }, 32);

    return () => {
      clearInterval(interval);
      if (completionTimeout) clearTimeout(completionTimeout);
    };
  }, [minDuration]);

  const effectiveStage: StartupStage = isReady && progress >= 95 ? 'ready' : stage;
  const statusText =
    isSlowNetwork && !isReady
      ? 'Connection is slow, still verifying...'
      : STAGE_META[effectiveStage].label;

  return (
    <motion.div
      key="payvora-splash"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] bg-[#030712] text-[#f8fafc] flex flex-col items-center justify-center overflow-hidden select-none touch-none"
    >
      {/* Subtle Ambient Canvas Glows */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-[360px] h-[360px] bg-sky-600/15 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-60px] left-1/2 -translate-x-1/2 w-[320px] h-[320px] bg-violet-600/15 rounded-full blur-[120px]" />
      </div>

      {/* Main Mobile-First Container */}
      <div className="relative z-10 w-full max-w-md h-full flex flex-col justify-between items-center px-6 pt-12 pb-8">
        {/* 1. BRAND LOCKUP */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center text-center"
        >
          <div className="flex items-center gap-3">
            <Logo className="w-10 h-10" iconClassName="w-5 h-5" />
            <h1
              className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <span className="text-white">Pay</span>
              <span className="bg-gradient-to-r from-[#38bdf8] via-[#60a5fa] to-[#8b5cf6] bg-clip-text text-transparent">
                vora
              </span>
            </h1>
          </div>

          <p className="mt-2.5 flex items-center gap-2 text-xs font-medium tracking-wide text-slate-400">
            <span>Earn</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Play</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Withdraw</span>
          </p>
        </motion.div>

        {/* 2. FOCAL HERO: Single Obsidian Glass Medallion + 3D Telegram Wallet */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center my-auto"
        >
          {/* Ambient Halo */}
          <motion.div
            aria-hidden="true"
            animate={
              prefersReducedMotion
                ? undefined
                : { scale: [0.96, 1.04, 0.96], opacity: [0.45, 0.75, 0.45] }
            }
            transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-64 h-64 rounded-full bg-gradient-to-tr from-[#0284c7]/28 via-[#1e40af]/18 to-[#8b5cf6]/28 blur-3xl pointer-events-none"
          />

          {/* Single Precision Orbital Sweep */}
          <div className="relative flex items-center justify-center w-60 h-60 sm:w-64 sm:h-64">
            <motion.div
              aria-hidden="true"
              animate={prefersReducedMotion ? undefined : { rotate: 360 }}
              transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 rounded-full border border-white/[0.05] border-t-[#38bdf8]/60 pointer-events-none"
            />

            {/* Elevated Signature Glass Medallion */}
            <div
              className="relative w-48 h-48 sm:w-52 sm:h-52 rounded-[2.25rem] flex items-center justify-center"
              style={{
                background:
                  'linear-gradient(155deg, rgba(14, 30, 68, 0.75) 0%, rgba(7, 12, 27, 0.94) 58%, rgba(46, 20, 92, 0.52) 100%)',
                border: '1px solid rgba(255, 255, 255, 0.11)',
                boxShadow:
                  '0 24px 48px -12px rgba(2, 132, 199, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
              }}
            >
              {/* Ground Shadow */}
              <motion.div
                aria-hidden="true"
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { scaleX: [0.88, 1.04, 0.88], opacity: [0.45, 0.75, 0.45] }
                }
                transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute bottom-4 w-28 h-3 rounded-full bg-[#030712]/90 blur-md pointer-events-none"
              />

              {/* Floating 3D Telegram Wallet */}
              <motion.div
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { y: [-5, 5, -5], rotate: [-1.2, 1.2, -1.2] }
                }
                transition={{
                  y: { duration: 3.4, repeat: Infinity, ease: 'easeInOut' },
                  rotate: { duration: 4.8, repeat: Infinity, ease: 'easeInOut' },
                }}
                className="relative z-10 flex items-center justify-center"
              >
                {!imgError ? (
                  <img
                    src={ASSETS_3D.telegramWallet}
                    alt="Payvora Telegram Wallet"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-40 h-40 sm:w-44 sm:h-44 object-contain drop-shadow-[0_16px_28px_rgba(2,132,199,0.5)]"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-[#38bdf8] to-[#0284c7] flex items-center justify-center shadow-lg">
                    <svg className="w-12 h-12 text-white fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
                    </svg>
                  </div>
                )}
              </motion.div>
            </div>
          </div>
        </motion.div>

        {/* 3. BOTTOM PROGRESS CONSOLE (Thumb-Zone Uncluttered) */}
        <div className="w-full max-w-xs space-y-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="h-5 overflow-hidden flex items-center min-w-0">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={statusText}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }}
                    transition={{ duration: 0.16 }}
                    className="text-[13px] font-medium text-slate-200 truncate"
                  >
                    {statusText}
                  </motion.span>
                </AnimatePresence>
              </div>

              <span className="text-[13px] font-bold text-[#38bdf8] tabular-nums shrink-0">
                {progress}%
              </span>
            </div>

            {/* Slim Precision Progress Bar */}
            <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <motion.div
                className="w-full h-full rounded-full origin-left bg-gradient-to-r from-[#0284c7] via-[#38bdf8] to-[#8b5cf6] relative overflow-hidden"
                initial={{ scaleX: 0.1 }}
                animate={{ scaleX: progress / 100 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                {!prefersReducedMotion && (
                  <motion.div
                    aria-hidden="true"
                    animate={{ x: ['-100%', '220%'] }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  />
                )}
              </motion.div>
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
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] active:scale-[0.98] border border-white/10 text-xs font-semibold text-slate-200 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span>Retry connection</span>
            </button>
          )}

          {/* Quiet Trust Footer */}
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
            <span>Payvora</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Secured via Telegram</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
