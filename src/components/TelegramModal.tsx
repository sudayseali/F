import React, { useEffect, useId } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AlertCircle, CheckCircle, Info } from "lucide-react";
import { tgHaptics } from "../lib/telegram";
import { useI18n } from "../i18n";

export interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  message: string;
  type?: "info" | "error" | "success";
  actionText?: string;
  onAction?: () => void;
  secondaryText?: string;
  onSecondary?: () => void;
}

export function TelegramModal({
  isOpen,
  onClose,
  title,
  message,
  type = "info",
  actionText,
  onAction,
  secondaryText,
  onSecondary,
}: TelegramModalProps) {
  const { t } = useI18n();
  const titleId = useId();
  const descId = useId();
  const effectiveActionText = actionText ?? t.common.ok;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleAction = () => {
    tgHaptics.impact("medium");
    if (onAction) {
      onAction();
    } else {
      onClose();
    }
  };

  const handleSecondary = () => {
    tgHaptics.impact("light");
    if (onSecondary) {
      onSecondary();
    } else {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              tgHaptics.impact("light");
              onClose();
            }}
            className="fixed inset-0 bg-black/70 backdrop-blur-md"
          />

          {/* Modal Sheet */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="relative w-full max-w-sm rounded-3xl bg-[#0c162e] border border-white/15 p-5 shadow-2xl text-center z-10 overflow-hidden"
          >
            {/* Top drag handle indicator for mobile sheet feel */}
            <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4" />

            {/* Icon */}
            <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center bg-white/5 border border-white/10 shadow-inner">
              {type === "error" && <AlertCircle className="w-6 h-6 text-rose-400" />}
              {type === "success" && <CheckCircle className="w-6 h-6 text-emerald-400" />}
              {type === "info" && <Info className="w-6 h-6 text-[#38bdf8]" />}
            </div>

            {/* Title & Message */}
            <h3 id={titleId} className="text-base font-extrabold text-white mb-1.5 tracking-tight">
              {title}
            </h3>
            <p id={descId} className="text-xs text-slate-300 leading-relaxed mb-5 px-2 select-text">
              {message}
            </p>

            {/* Buttons */}
            <div className="flex gap-2">
              {secondaryText && (
                <button
                  type="button"
                  onClick={handleSecondary}
                  className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white/85 text-xs font-bold transition active:scale-95"
                >
                  {secondaryText}
                </button>
              )}
              <button
                type="button"
                onClick={handleAction}
                className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl btn-cyan-glow text-white text-xs font-extrabold shadow-md transition active:scale-95"
              >
                {effectiveActionText}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
