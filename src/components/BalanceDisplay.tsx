import { useCallback, useEffect, useState } from "react";
import { formatUsd } from "../lib/utils";
import { BALANCE_HIDDEN_STORAGE_KEY } from "../lib/telegram";

const BALANCE_PRIVACY_EVENT = "payvora:balance-privacy-changed";

export function useBalancePrivacy(): [boolean, () => void] {
  const [hidden, setHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(BALANCE_HIDDEN_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const sync = () => {
      try {
        setHidden(window.localStorage.getItem(BALANCE_HIDDEN_STORAGE_KEY) === "1");
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener(BALANCE_PRIVACY_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BALANCE_PRIVACY_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = useCallback(() => {
    setHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(BALANCE_HIDDEN_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new CustomEvent(BALANCE_PRIVACY_EVENT));
      return next;
    });
  }, []);

  return [hidden, toggle];
}

interface BalanceDisplayProps {
  amount: number;
  hidden?: boolean;
  size?: "hero" | "compact";
  className?: string;
}

/**
 * Optical financial balance formatting inspired by Revolut, Wise, and Telegram @wallet:
 * splits whole dollars (high contrast, heavier weight) from fractional decimals
 * (slightly softer tone) so users parse balances in under half a second.
 */
export function BalanceDisplay({
  amount,
  hidden = false,
  size = "hero",
  className = "",
}: BalanceDisplayProps) {
  if (hidden) {
    return (
      <span
        className={`tabular-nums select-none tracking-[0.14em] text-[#F5F7FA] ${
          size === "hero"
            ? "text-[38px] sm:text-[42px] font-bold leading-[1.08]"
            : "text-[13px] font-semibold"
        } ${className}`}
        style={{ fontFamily: "var(--font-display)" }}
        aria-label="Balance hidden"
      >
        {size === "hero" ? "$•••••" : "$•••"}
      </span>
    );
  }

  const formatted = formatUsd(amount);
  const dotIdx = formatted.indexOf(".");
  const whole = dotIdx >= 0 ? formatted.slice(0, dotIdx) : formatted;
  const fraction = dotIdx >= 0 ? formatted.slice(dotIdx) : "";

  if (size === "compact") {
    return (
      <span
        className={`tabular-nums tracking-[-0.015em] ${className}`}
        style={{ fontFamily: "var(--font-display)" }}
      >
        <span className="font-semibold text-[#F5F7FA]">${whole}</span>
        {fraction && (
          <span className="font-medium text-[#98A2B3]">{fraction}</span>
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-baseline tabular-nums leading-[1.05] tracking-[-0.035em] ${className}`}
      style={{ fontFamily: "var(--font-display)" }}
    >
      <span className="text-[26px] sm:text-[30px] font-semibold text-[#98A2B3] mr-0.5 self-start mt-[5px]">
        $
      </span>
      <span className="text-[42px] sm:text-[46px] font-bold text-[#F5F7FA]">
        {whole}
      </span>
      {fraction && (
        <span className="text-[24px] sm:text-[26px] font-semibold text-[#98A2B3] tracking-[-0.02em]">
          {fraction}
        </span>
      )}
    </span>
  );
}
