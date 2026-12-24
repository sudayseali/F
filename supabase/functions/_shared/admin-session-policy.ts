// supabase/functions/_shared/admin-session-policy.ts
// Strict validation, resolution, and server-side idle timeout enforcement for Admin sessions.

import { AppError } from './errors.ts';

export const DEFAULT_SUPER_ADMIN_TIMEOUT_MINUTES = 30;
export const DEFAULT_ADMIN_TIMEOUT_MINUTES = 30;
export const MIN_IDLE_TIMEOUT_MINUTES = 5;
export const MAX_SUPER_ADMIN_TIMEOUT_MINUTES = 120;
export const MAX_ADMIN_TIMEOUT_MINUTES = 240;

export const SESSION_ACTIVITY_WRITE_THROTTLE_MS = 60_000;
export const SESSION_ACTIVITY_MAX_ENTRIES = 10;
export const SESSION_ACTIVITY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export const OVERRIDABLE_ADMIN_ROLES = [
  'admin',
  'finance_admin',
  'finance',
  'moderator',
  'support',
] as const;

export type OverridableAdminRole = (typeof OVERRIDABLE_ADMIN_ROLES)[number];

const OVERRIDABLE_ROLE_SET = new Set<string>(OVERRIDABLE_ADMIN_ROLES);
const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

export interface AdminSessionPolicy {
  super_admin_timeout_minutes: number;
  default_admin_timeout_minutes: number;
  role_overrides: Partial<Record<OverridableAdminRole, number>>;
}

export const DEFAULT_ADMIN_SESSION_POLICY: AdminSessionPolicy = {
  super_admin_timeout_minutes: DEFAULT_SUPER_ADMIN_TIMEOUT_MINUTES,
  default_admin_timeout_minutes: DEFAULT_ADMIN_TIMEOUT_MINUTES,
  role_overrides: {},
};

function parseStrictIntegerInRange(
  raw: unknown,
  fieldName: string,
  min: number,
  max: number
): number {
  if (typeof raw !== 'number' && typeof raw !== 'string') {
    throw new AppError(`${fieldName} must be an integer between ${min} and ${max}.`, 400, 'INVALID_SETTING_VALUE');
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    throw new AppError(`${fieldName} must be an integer between ${min} and ${max}.`, 400, 'INVALID_SETTING_VALUE');
  }
  return num;
}

export function validateAndNormalizeSessionPolicy(input: unknown): AdminSessionPolicy {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError('admin_session_policy value must be a JSON object.', 400, 'INVALID_SETTINGS');
  }

  const raw = input as Record<string, unknown>;
  const superAdminTimeout = parseStrictIntegerInRange(
    raw.super_admin_timeout_minutes ?? DEFAULT_SUPER_ADMIN_TIMEOUT_MINUTES,
    'super_admin_timeout_minutes',
    MIN_IDLE_TIMEOUT_MINUTES,
    MAX_SUPER_ADMIN_TIMEOUT_MINUTES
  );
  const defaultAdminTimeout = parseStrictIntegerInRange(
    raw.default_admin_timeout_minutes ?? DEFAULT_ADMIN_TIMEOUT_MINUTES,
    'default_admin_timeout_minutes',
    MIN_IDLE_TIMEOUT_MINUTES,
    MAX_ADMIN_TIMEOUT_MINUTES
  );

  const roleOverrides: Partial<Record<OverridableAdminRole, number>> = {};
  if (raw.role_overrides !== undefined && raw.role_overrides !== null) {
    if (typeof raw.role_overrides !== 'object' || Array.isArray(raw.role_overrides)) {
      throw new AppError('role_overrides must be a JSON object mapping admin roles to minutes.', 400, 'INVALID_SETTING_VALUE');
    }
    for (const [key, val] of Object.entries(raw.role_overrides as Record<string, unknown>)) {
      if (val === null || val === undefined || val === '') continue;
      const roleKey = key.trim().toLowerCase();
      if (
        roleKey === '__proto__' ||
        roleKey === 'constructor' ||
        roleKey === 'prototype' ||
        !OVERRIDABLE_ROLE_SET.has(roleKey)
      ) {
        throw new AppError(`Unsupported role override '${key}' in admin_session_policy.`, 400, 'INVALID_SETTING_VALUE');
      }
      roleOverrides[roleKey as OverridableAdminRole] = parseStrictIntegerInRange(
        val,
        `role_overrides.${roleKey}`,
        MIN_IDLE_TIMEOUT_MINUTES,
        MAX_ADMIN_TIMEOUT_MINUTES
      );
    }
  }

  return {
    super_admin_timeout_minutes: superAdminTimeout,
    default_admin_timeout_minutes: defaultAdminTimeout,
    role_overrides: roleOverrides,
  };
}

export function normalizeSessionPolicySafe(input: unknown): AdminSessionPolicy {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ...DEFAULT_ADMIN_SESSION_POLICY, role_overrides: {} };
    }
    const raw = input as Record<string, unknown>;
    const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
      const n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, Math.round(n)));
    };
    const roleOverrides: Partial<Record<OverridableAdminRole, number>> = {};
    if (raw.role_overrides && typeof raw.role_overrides === 'object' && !Array.isArray(raw.role_overrides)) {
      for (const [key, val] of Object.entries(raw.role_overrides as Record<string, unknown>)) {
        const roleKey = key.trim().toLowerCase();
        if (!OVERRIDABLE_ROLE_SET.has(roleKey)) continue;
        const n = Number(val);
        if (!Number.isFinite(n)) continue;
        roleOverrides[roleKey as OverridableAdminRole] = Math.min(
          MAX_ADMIN_TIMEOUT_MINUTES,
          Math.max(MIN_IDLE_TIMEOUT_MINUTES, Math.round(n))
        );
      }
    }
    return {
      super_admin_timeout_minutes: clampInt(
        raw.super_admin_timeout_minutes,
        DEFAULT_SUPER_ADMIN_TIMEOUT_MINUTES,
        MIN_IDLE_TIMEOUT_MINUTES,
        MAX_SUPER_ADMIN_TIMEOUT_MINUTES
      ),
      default_admin_timeout_minutes: clampInt(
        raw.default_admin_timeout_minutes,
        DEFAULT_ADMIN_TIMEOUT_MINUTES,
        MIN_IDLE_TIMEOUT_MINUTES,
        MAX_ADMIN_TIMEOUT_MINUTES
      ),
      role_overrides: roleOverrides,
    };
  } catch {
    return { ...DEFAULT_ADMIN_SESSION_POLICY, role_overrides: {} };
  }
}

export function resolveIdleTimeoutMinutes(role: string, policy: AdminSessionPolicy): number {
  const normalizedRole = String(role || '').trim().toLowerCase();
  if (normalizedRole === 'super_admin') {
    return policy.super_admin_timeout_minutes;
  }
  if (OVERRIDABLE_ROLE_SET.has(normalizedRole)) {
    const override = policy.role_overrides[normalizedRole as OverridableAdminRole];
    if (typeof override === 'number' && Number.isFinite(override)) {
      return override;
    }
  }
  return policy.default_admin_timeout_minutes;
}

export function sanitizeSessionId(raw: unknown): string {
  const value = String(raw || '').trim();
  if (!SAFE_SESSION_ID_RE.test(value)) return '';
  if (value === '__proto__' || value === 'constructor' || value === 'prototype') return '';
  return value;
}

export interface SessionActivityEvalResult {
  expired: boolean;
  shouldPersist: boolean;
  nextMap: Record<string, number>;
  idleMs: number;
  timeoutMinutes: number;
}

export function evaluateSessionActivity(
  rawMap: unknown,
  sessionId: string,
  nowMs: number,
  timeoutMinutes: number,
  touchActivity: boolean
): SessionActivityEvalResult {
  const timeoutMs = timeoutMinutes * 60_000;
  const cleanMap: Record<string, number> = {};

  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
      const sid = sanitizeSessionId(k);
      const ts = Number(v);
      if (!sid || !Number.isFinite(ts) || ts <= 0) continue;
      if (nowMs - ts > SESSION_ACTIVITY_RETENTION_MS) continue;
      cleanMap[sid] = ts;
    }
  }

  const lastSeenMs = cleanMap[sessionId];
  if (typeof lastSeenMs === 'number') {
    const idleMs = Math.max(0, nowMs - lastSeenMs);
    if (idleMs >= timeoutMs) {
      return {
        expired: true,
        shouldPersist: false,
        nextMap: cleanMap,
        idleMs,
        timeoutMinutes,
      };
    }

    if (!touchActivity || nowMs - lastSeenMs < SESSION_ACTIVITY_WRITE_THROTTLE_MS) {
      return {
        expired: false,
        shouldPersist: false,
        nextMap: cleanMap,
        idleMs,
        timeoutMinutes,
      };
    }
  }

  // First ever check for a brand-new session starts tracking even if passive
  // so a caller cannot bypass idle timeout forever by setting passive: true.
  cleanMap[sessionId] = nowMs;

  // Prune to at most SESSION_ACTIVITY_MAX_ENTRIES most-recent sessions
  const entries = Object.entries(cleanMap).sort((a, b) => b[1] - a[1]);
  const pruned: Record<string, number> = {};
  for (const [sid, ts] of entries.slice(0, SESSION_ACTIVITY_MAX_ENTRIES)) {
    pruned[sid] = ts;
  }

  return {
    expired: false,
    shouldPersist: true,
    nextMap: pruned,
    idleMs: 0,
    timeoutMinutes,
  };
}
