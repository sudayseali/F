import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const COINS_PER_USD = 1000;

export function usdToCoins(usdAmount: unknown): number {
  const num = typeof usdAmount === "number" ? usdAmount : Number(usdAmount ?? 0);
  if (!Number.isFinite(num)) return 0;
  const scaled = Math.round((num * COINS_PER_USD + Number.EPSILON * Math.sign(num)) * 100) / 100;
  return Math.abs(scaled) < 1e-6 ? 0 : scaled;
}

export function coinsToUsd(coinsAmount: unknown): number {
  const num = typeof coinsAmount === "number" ? coinsAmount : Number(coinsAmount ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num / COINS_PER_USD + Number.EPSILON * Math.sign(num)) * 10000) / 10000;
}

export function formatCoins(usdAmount: unknown, withUnit = true): string {
  const coins = usdToCoins(usdAmount);
  const formatted = Number.isInteger(coins)
    ? coins.toLocaleString("en-US")
    : coins.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  if (!withUnit) return formatted;
  return `${formatted} ${Math.abs(coins) === 1 ? "Coin" : "Coins"}`;
}

export function formatUsd(amount: unknown, maxDecimals = 4): string {
  const num = typeof amount === "number" ? amount : Number(amount ?? 0);
  if (!Number.isFinite(num)) return "0.00";
  const safeDecimals = Math.min(8, Math.max(2, Math.floor(maxDecimals)));
  const factor = 10 ** safeDecimals;
  const rounded = Math.round((num + Number.EPSILON * Math.sign(num)) * factor) / factor;
  const fixed = Math.abs(rounded) < 1e-9 ? (0).toFixed(safeDecimals) : rounded.toFixed(safeDecimals);
  const [whole, frac = ""] = fixed.split(".");
  const minTwo = frac.slice(0, 2).padEnd(2, "0");
  const extra = frac.slice(2).replace(/0+$/, "");
  return `${whole}.${minTwo}${extra}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to execCommand below for restricted WebViews
  }

  try {
    if (typeof document !== "undefined") {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return Boolean(ok);
    }
  } catch {
    // Clipboard unavailable
  }
  return false;
}

export function formatLocaleDate(
  input: string | number | Date | null | undefined,
  lang = "en",
  withTime = false
): string {
  if (!input) return "";
  const date = input instanceof Date ? input : new Date(input);
  if (!Number.isFinite(date.getTime())) return "";
  try {
    return withTime
      ? date.toLocaleString(lang || undefined)
      : date.toLocaleDateString(lang || undefined);
  } catch {
    return withTime ? date.toLocaleString("en-US") : date.toLocaleDateString("en-US");
  }
}

