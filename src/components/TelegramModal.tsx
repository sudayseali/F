import React, { useEffect, useId } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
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
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              tgHaptics.impact("light");
              onClose();
            }}
            className="fixed inset-0 bg-[#0B1528]/45"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-sm rounded-2xl bg-white border border-[#DCE6F7] p-5 text-center z-10 overflow-hidden"
          >
            <div className="w-11 h-11 rounded-full mx-auto mb-3.5 flex items-center justify-center bg-[#EEF4FF] border border-[#E3ECFA]">
              {type === "error" && <AlertCircle className="w-5 h-5 text-[#DC2626]" />}
              {type === "success" && <CheckCircle2 className="w-5 h-5 text-[#059669]" />}
              {type === "info" && <Info className="w-5 h-5 text-[#0B1528]" />}
            </div>

            <h3 id={titleId} className="text-base font-semibold text-[#0B1528] mb-1.5 tracking-[-0.015em]">
              {title}
            </h3>
            <p id={descId} className="text-xs text-[#5B6B84] leading-relaxed mb-5 px-1 select-text">
              {message}
            </p>

            <div className="flex gap-2">
              {secondaryText && (
                <button
                  type="button"
                  onClick={handleSecondary}
                  className="btn-secondary flex-1 min-h-[44px] rounded-xl text-xs cursor-pointer"
                >
                  {secondaryText}
                </button>
              )}
              <button
                type="button"
                onClick={handleAction}
                className="btn-primary flex-1 min-h-[44px] rounded-xl text-xs cursor-pointer"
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
