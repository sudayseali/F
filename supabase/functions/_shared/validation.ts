// supabase/functions/_shared/validation.ts
// Financial and input validation utilities

import { AppError } from './errors.ts';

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

export function validatePositiveAmount(amount: any, min = 1.0, max = 10000.0, decimals = 2): number {
  const num = typeof amount === 'number' ? amount : parseFloat(amount);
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
    // TRON address standard: 34 characters, starts with T
    const tronRegex = /^T[a-km-zA-HJ-NP-Z1-9]{33}$/;
    if (!tronRegex.test(clean)) {
      throw new AppError('Invalid TRON / USDT (TRC20) address format. Must begin with T and be 34 characters.', 400, 'INVALID_TRON_ADDRESS');
    }
  } else if (method === 'usdt_bep20') {
    // EVM / BNB Smart Chain address standard: 0x followed by 40 hex characters
    const evmRegex = /^0x[a-fA-F0-9]{40}$/;
    if (!evmRegex.test(clean)) {
      throw new AppError('Invalid BNB Smart Chain (BEP20) address format. Must begin with 0x and be 42 characters long.', 400, 'INVALID_BEP20_ADDRESS');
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

export function sanitizePostgrestSearch(val: any, maxLength = 64): string {
  if (val === null || val === undefined) return '';
  // Allow only safe identifier/name characters so PostgREST .or() filter syntax cannot be injected
  return String(val)
    .trim()
    .replace(/[^a-zA-Z0-9 _@.-]/g, '')
    .slice(0, maxLength);
}

export function isValidUuid(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}
