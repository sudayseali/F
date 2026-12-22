// supabase/functions/_shared/validation.ts
// Financial and input validation utilities

import { AppError } from './errors.ts';
import { isValidTronBase58Check, isValidEvmAddress } from './address-checksum.ts';

export const COINS_PER_USD = 1000;

export function usdToCoins(usdAmount: unknown): number {
  const num = typeof usdAmount === 'number' ? usdAmount : Number(usdAmount ?? 0);
  if (!Number.isFinite(num)) return 0;
  const scaled = Math.round((num * COINS_PER_USD + Number.EPSILON * Math.sign(num)) * 100) / 100;
  return Math.abs(scaled) < 1e-6 ? 0 : scaled;
}

export function coinsToUsd(coinsAmount: unknown): number {
  const num = typeof coinsAmount === 'number' ? coinsAmount : Number(coinsAmount ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num / COINS_PER_USD + Number.EPSILON * Math.sign(num)) * 10000) / 10000;
}

export function formatCoinsAmount(usdAmount: unknown, withUnit = true): string {
  const coins = usdToCoins(usdAmount);
  const formatted = Number.isInteger(coins)
    ? coins.toLocaleString('en-US')
    : coins.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  if (!withUnit) return formatted;
  return `${formatted} ${Math.abs(coins) === 1 ? 'Coin' : 'Coins'}`;
}

export function formatUsdAmount(amount: unknown, maxDecimals = 4): string {
  const num = typeof amount === 'number' ? amount : Number(amount ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  const safeDecimals = Math.min(6, Math.max(2, Math.floor(maxDecimals)));
  const factor = 10 ** safeDecimals;
  const rounded = Math.round((num + Number.EPSILON * Math.sign(num)) * factor) / factor;
  const fixed = Math.abs(rounded) < 1e-9 ? (0).toFixed(safeDecimals) : rounded.toFixed(safeDecimals);
  const [whole, frac = ''] = fixed.split('.');
  const minTwo = frac.slice(0, 2).padEnd(2, '0');
  const extra = frac.slice(2).replace(/0+$/, '');
  return `${whole}.${minTwo}${extra}`;
}

function parseStrictDecimalInput(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const trimmed = value.trim();
  if (!/^-?\d+(?:\.\d{1,8})?$/.test(trimmed)) return NaN;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function parseTaskRewardToUsd(input: {
  reward?: unknown;
  rewardCoins?: unknown;
  reward_coins?: unknown;
  rewardUnit?: unknown;
}): number {
  const explicitCoins = input.rewardCoins ?? input.reward_coins;
  const hasExplicitCoins =
    explicitCoins !== undefined && explicitCoins !== null && String(explicitCoins).trim() !== '';
  const unitIsCoins = String(input.rewardUnit || '').trim().toLowerCase() === 'coins';

  if (hasExplicitCoins || unitIsCoins) {
    const rawCoins = hasExplicitCoins ? explicitCoins : input.reward;
    const coinVal = parseStrictDecimalInput(rawCoins);
    if (!Number.isFinite(coinVal)) {
      throw new AppError('Invalid coin reward amount.', 400, 'INVALID_AMOUNT');
    }
    if (coinVal < 1) {
      throw new AppError('Task reward must be at least 1 Coin.', 400, 'AMOUNT_TOO_LOW');
    }
    if (coinVal > 100000) {
      throw new AppError('Task reward exceeds maximum limit of 100,000 Coins.', 400, 'AMOUNT_TOO_HIGH');
    }
    const wholeCoins = Math.floor(coinVal + 1e-9);
    if (wholeCoins < 1) {
      throw new AppError('Task reward must be at least 1 Coin.', 400, 'AMOUNT_TOO_LOW');
    }
    return Math.round((wholeCoins / COINS_PER_USD) * 1000) / 1000;
  }

  return validatePositiveAmount(input.reward, 0.001, 100.0, 3);
}

export function validatePositiveAmount(amount: any, min = 1.0, max = 10000.0, decimals = 2): number {
  const num = parseStrictDecimalInput(amount);
  if (isNaN(num) || !isFinite(num)) {
    throw new AppError('Invalid numerical amount.', 400, 'INVALID_AMOUNT');
  }
  const safeDecimals = Math.min(6, Math.max(0, Math.floor(decimals)));
  if (num < min) {
    throw new AppError(
      `Amount must be at least $${formatUsdAmount(min, Math.max(safeDecimals, 2))}.`,
      400,
      'AMOUNT_TOO_LOW'
    );
  }
  if (num > max) {
    throw new AppError(
      `Amount exceeds maximum allowable limit of $${formatUsdAmount(max, Math.max(safeDecimals, 2))}.`,
      400,
      'AMOUNT_TOO_HIGH'
    );
  }
  const factor = 10 ** safeDecimals;
  const truncated = Math.floor(num * factor + 1e-9) / factor;
  if (truncated < min) {
    throw new AppError(
      `Amount must be at least $${formatUsdAmount(min, Math.max(safeDecimals, 2))}.`,
      400,
      'AMOUNT_TOO_LOW'
    );
  }
  return truncated;
}

export function validatePayoutAddress(method: string, address: string): string {
  if (!address || typeof address !== 'string') {
    throw new AppError('Wallet or account address is required.', 400, 'MISSING_ADDRESS');
  }
  const clean = address.trim();

  if (method === 'usdt' || method === 'trx') {
    // TRON address standard: 34 chars, starts with T, valid Base58Check checksum
    if (!isValidTronBase58Check(clean)) {
      throw new AppError(
        'Invalid TRON / USDT (TRC20) address or checksum. Please double-check every character of your address.',
        400,
        'INVALID_TRON_ADDRESS'
      );
    }
  } else if (method === 'usdt_bep20') {
    // EVM / BNB Smart Chain address standard: 0x followed by 40 hex characters (non-zero)
    if (!isValidEvmAddress(clean)) {
      throw new AppError(
        'Invalid BNB Smart Chain (BEP20) address format. Must begin with 0x, be 42 characters long, and not be the zero address.',
        400,
        'INVALID_BEP20_ADDRESS'
      );
    }
  } else {
    if (clean.length < 5 || clean.length > 120) {
      throw new AppError('Invalid payment recipient identifier.', 400, 'INVALID_RECIPIENT');
    }
  }

  return clean;
}

export function sanitizeString(val: any, maxLength = 500): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  // Strip control characters & potential script tags
  return str.replace(/<[^>]*>?/gm, '').slice(0, maxLength);
}

export function sanitizePostgrestSearch(val: unknown, maxLength = 64): string {
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  // Allow only safe identifier/name characters so PostgREST .or() filter syntax & operator payloads cannot be injected
  const cleaned = String(val)
    .trim()
    .replace(/[^a-zA-Z0-9 _@.-]/g, '')
    .slice(0, maxLength);
  // Reject wildcard/punctuation-only queries (e.g. "___" or "...") that trigger broad ILIKE scans
  if (!cleaned || /^[ _.-]+$/.test(cleaned)) return '';
  return cleaned;
}

export function isValidUuid(str: unknown): boolean {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str.trim());
}

const ISO_DATE_FILTER_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?)?$/;

export function validateIsoDateFilter(val: unknown, fieldName = 'date'): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val !== 'string') {
    throw new AppError(`Invalid ${fieldName} filter format.`, 400, 'INVALID_DATE_RANGE');
  }
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (!ISO_DATE_FILTER_RE.test(trimmed) || Number.isNaN(Date.parse(trimmed))) {
    throw new AppError(`Invalid ${fieldName} filter format.`, 400, 'INVALID_DATE_RANGE');
  }
  return trimmed;
}
