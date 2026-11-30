import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatUsd(amount: unknown, maxDecimals = 4): string {
  const num = typeof amount === "number" ? amount : Number(amount ?? 0);
  if (!Number.isFinite(num)) return "0.00";
  const safeDecimals = Math.min(6, Math.max(2, Math.floor(maxDecimals)));
  const factor = 10 ** safeDecimals;
  const rounded = Math.round((num + Number.EPSILON * Math.sign(num)) * factor) / factor;
  const fixed = Math.abs(rounded) < 1e-9 ? (0).toFixed(safeDecimals) : rounded.toFixed(safeDecimals);
  const [whole, frac = ""] = fixed.split(".");
  const minTwo = frac.slice(0, 2).padEnd(2, "0");
  const extra = frac.slice(2).replace(/0+$/, "");
  return `${whole}.${minTwo}${extra}`;
}
