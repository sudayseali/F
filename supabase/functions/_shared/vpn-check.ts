// supabase/functions/_shared/vpn-check.ts
// Multi-layer VPN, Proxy, Tor & Datacenter IP Risk Verification Engine
// Supports ProxyCheck.io v2 (PROXYCHECK_KEY) and ipapi.is (IPAPI_KEY) with 2-tier L1/L2 caching.

import { sha256Hex } from "./crypto.ts";
import { AppError } from "./errors.ts";
import { notifyAdminsTelegram } from "./fraud-engine.ts";

export type VpnEnforcementContext =
  | "offer_click"
  | "offers_api"
  | "submit_task"
  | "daily_checkin"
  | "withdraw"
  | "auth";

export interface AntiFraudConfig {
  vpn_detection_enabled: boolean;
  max_daily_withdrawals: number;
  block_vpn_on_offers: boolean;
  block_vpn_on_tasks: boolean;
  block_vpn_on_checkin: boolean;
  block_vpn_on_withdraw: boolean;
  block_vpn_on_auth: boolean;
  block_hosting_ips: boolean;
  vpn_risk_threshold: number;
  strict_fail_closed: boolean;
  auto_escalate_vpn_enabled: boolean;
  vpn_cooldown_strikes_24h: number;
  vpn_cooldown_minutes: number;
  vpn_auto_suspend_strikes_24h: number;
  vpn_auto_suspend_mode: "under_review" | "temporary_24h";
  country_hopping_detection_enabled: boolean;
  country_hopping_block_enabled: boolean;
  country_hopping_window_hours: number;
  country_hopping_distinct_24h_limit: number;
  risk_scoring_enabled: boolean;
  auto_hold_high_risk_withdrawals: boolean;
  high_risk_threshold: number;
  auto_pause_high_reversal_offers: boolean;
  offer_reversal_min_conversions: number;
  offer_reversal_rate_threshold_percent: number;
  auto_flag_chargeback_users: boolean;
  user_reversal_review_threshold: number;
  telegram_admin_alerts_enabled: boolean;
  telegram_alert_chat_ids: string[];
  show_ineligible_offers: boolean;
}

export const DEFAULT_ANTI_FRAUD_CONFIG: AntiFraudConfig = {
  vpn_detection_enabled: true,
  max_daily_withdrawals: 3,
  block_vpn_on_offers: true,
  block_vpn_on_tasks: true,
  block_vpn_on_checkin: true,
  block_vpn_on_withdraw: true,
  block_vpn_on_auth: false,
  block_hosting_ips: true,
  vpn_risk_threshold: 66,
  strict_fail_closed: false,
  auto_escalate_vpn_enabled: true,
  vpn_cooldown_strikes_24h: 3,
  vpn_cooldown_minutes: 120,
  vpn_auto_suspend_strikes_24h: 5,
  vpn_auto_suspend_mode: "under_review",
  country_hopping_detection_enabled: true,
  country_hopping_block_enabled: false,
  country_hopping_window_hours: 2,
  country_hopping_distinct_24h_limit: 3,
  risk_scoring_enabled: true,
  auto_hold_high_risk_withdrawals: true,
  high_risk_threshold: 60,
  auto_pause_high_reversal_offers: true,
  offer_reversal_min_conversions: 5,
  offer_reversal_rate_threshold_percent: 40,
  auto_flag_chargeback_users: true,
  user_reversal_review_threshold: 2,
  telegram_admin_alerts_enabled: true,
  telegram_alert_chat_ids: [],
  show_ineligible_offers: false,
};

export interface VpnReputationResult {
  configured: boolean;
  enabled: boolean;
  blocked: boolean;
  isVpn: boolean;
  isProxy: boolean;
  isTor: boolean;
  isHosting: boolean;
  riskScore: number;
  countryCode: string | null;
  asn: string | null;
  provider: "proxycheck" | "ipapi" | "cache" | "bypass" | "none";
  reason: string | null;
  ipHash: string;
}

const MAX_L1_CACHE_ENTRIES = 5000;
const L1_CACHE = new Map<string, { res: Omit<VpnReputationResult, "blocked" | "enabled">; expiresAt: number }>();
let CONFIG_CACHE: { value: AntiFraudConfig; expiresAt: number } | null = null;

export function clearVpnCheckCaches(): void {
  L1_CACHE.clear();
  CONFIG_CACHE = null;
}

function setL1CacheEntry(
  ipHash: string,
  res: Omit<VpnReputationResult, "blocked" | "enabled">,
  ttlMs: number
): void {
  if (L1_CACHE.size >= MAX_L1_CACHE_ENTRIES && !L1_CACHE.has(ipHash)) {
    const now = Date.now();
    for (const [k, v] of L1_CACHE.entries()) {
      if (v.expiresAt <= now) {
        L1_CACHE.delete(k);
      }
    }
    if (L1_CACHE.size >= MAX_L1_CACHE_ENTRIES) {
      const oldestKey = L1_CACHE.keys().next().value;
      if (oldestKey !== undefined) {
        L1_CACHE.delete(oldestKey);
      }
    }
  }
  L1_CACHE.set(ipHash, { res, expiresAt: Date.now() + ttlMs });
}

export function isPrivateOrUnknownIp(ip: string): boolean {
  const raw = (ip || "").trim().toLowerCase();
  if (!raw || raw === "unknown") return true;
  if (
    raw === "::" ||
    raw === "::1" ||
    raw === "0:0:0:0:0:0:0:0" ||
    raw === "0:0:0:0:0:0:0:1" ||
    raw.startsWith("fe80:") ||
    raw.startsWith("fc") ||
    raw.startsWith("fd")
  ) {
    return true;
  }
  const clean = raw.startsWith("::ffff:") ? raw.slice(7) : raw;
  if (
    clean === "0.0.0.0" ||
    clean === "127.0.0.1" ||
    clean.startsWith("0.") ||
    clean.startsWith("10.") ||
    clean.startsWith("127.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("169.254.")
  ) {
    return true;
  }
  if (clean.startsWith("100.")) {
    const second = parseInt(clean.split(".")[1] || "0", 10);
    if (second >= 64 && second <= 127) return true;
  }
  if (clean.startsWith("172.")) {
    const second = parseInt(clean.split(".")[1] || "0", 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function getVpnSecretsStatus() {
  const proxycheckKey = (Deno.env.get("PROXYCHECK_KEY") || "").trim();
  const ipapiKey = (Deno.env.get("IPAPI_KEY") || "").trim();
  return {
    proxycheckConfigured: Boolean(proxycheckKey),
    ipapiConfigured: Boolean(ipapiKey),
    anyConfigured: Boolean(proxycheckKey || ipapiKey),
  };
}

export async function loadAntiFraudConfig(supabaseAdmin: any, forceRefresh = false): Promise<AntiFraudConfig> {
  if (!forceRefresh && CONFIG_CACHE && Date.now() < CONFIG_CACHE.expiresAt) {
    return CONFIG_CACHE.value;
  }
  try {
    const { data, error } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "anti_fraud_config")
      .maybeSingle();

    if (error) {
      console.warn("[VPN_CONFIG_LOAD_WARN]", {
        code: error.code ?? null,
        message: error.message ?? "Failed to read anti_fraud_config",
      });
      return DEFAULT_ANTI_FRAUD_CONFIG;
    }

    const raw = (data?.value && typeof data.value === "object" ? data.value : {}) as Record<string, unknown>;
    const clampInt = (val: unknown, fallback: number, min: number, max: number) => {
      const n = parseInt(String(val ?? ""), 10);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const rawThreshold = raw.vpn_risk_threshold !== undefined ? Number(raw.vpn_risk_threshold) : 66;
    const rawChatIds = Array.isArray(raw.telegram_alert_chat_ids)
      ? raw.telegram_alert_chat_ids.map((c) => String(c || "").trim()).filter((c) => /^-?\d{5,20}$/.test(c))
      : [];
    const merged: AntiFraudConfig = {
      vpn_detection_enabled: raw.vpn_detection_enabled !== false,
      max_daily_withdrawals: clampInt(raw.max_daily_withdrawals, 3, 1, 50),
      block_vpn_on_offers: raw.block_vpn_on_offers !== false,
      block_vpn_on_tasks: raw.block_vpn_on_tasks !== false,
      block_vpn_on_checkin: raw.block_vpn_on_checkin !== false,
      block_vpn_on_withdraw: raw.block_vpn_on_withdraw !== false,
      block_vpn_on_auth: raw.block_vpn_on_auth === true,
      block_hosting_ips: raw.block_hosting_ips !== false,
      vpn_risk_threshold: Math.min(100, Math.max(20, Number.isFinite(rawThreshold) ? rawThreshold : 66)),
      strict_fail_closed: raw.strict_fail_closed === true,
      auto_escalate_vpn_enabled: raw.auto_escalate_vpn_enabled !== false,
      vpn_cooldown_strikes_24h: clampInt(raw.vpn_cooldown_strikes_24h, 3, 2, 20),
      vpn_cooldown_minutes: clampInt(raw.vpn_cooldown_minutes, 120, 15, 1440),
      vpn_auto_suspend_strikes_24h: clampInt(raw.vpn_auto_suspend_strikes_24h, 5, 3, 50),
      vpn_auto_suspend_mode: raw.vpn_auto_suspend_mode === "temporary_24h" ? "temporary_24h" : "under_review",
      country_hopping_detection_enabled: raw.country_hopping_detection_enabled !== false,
      country_hopping_block_enabled: raw.country_hopping_block_enabled === true,
      country_hopping_window_hours: clampInt(raw.country_hopping_window_hours, 2, 1, 24),
      country_hopping_distinct_24h_limit: clampInt(raw.country_hopping_distinct_24h_limit, 3, 2, 10),
      risk_scoring_enabled: raw.risk_scoring_enabled !== false,
      auto_hold_high_risk_withdrawals: raw.auto_hold_high_risk_withdrawals !== false,
      high_risk_threshold: clampInt(raw.high_risk_threshold, 60, 20, 95),
      auto_pause_high_reversal_offers: raw.auto_pause_high_reversal_offers !== false,
      offer_reversal_min_conversions: clampInt(raw.offer_reversal_min_conversions, 5, 3, 50),
      offer_reversal_rate_threshold_percent: clampInt(raw.offer_reversal_rate_threshold_percent, 40, 15, 90),
      auto_flag_chargeback_users: raw.auto_flag_chargeback_users !== false,
      user_reversal_review_threshold: clampInt(raw.user_reversal_review_threshold, 2, 1, 10),
      telegram_admin_alerts_enabled: raw.telegram_admin_alerts_enabled !== false,
      telegram_alert_chat_ids: Array.from(new Set(rawChatIds)).slice(0, 10),
      show_ineligible_offers: raw.show_ineligible_offers === true,
    };
    CONFIG_CACHE = { value: merged, expiresAt: Date.now() + 60_000 };
    return merged;
  } catch (err: unknown) {
    const errObj = err instanceof Error ? err : null;
    console.warn("[VPN_CONFIG_LOAD_EXCEPTION]", {
      name: errObj?.name ?? "Error",
      message: errObj?.message ?? String(err),
    });
    return DEFAULT_ANTI_FRAUD_CONFIG;
  }
}

export function parseProxyCheckPayload(
  ip: string,
  payload: any
): Omit<VpnReputationResult, "blocked" | "enabled" | "ipHash"> | null {
  if (!payload || payload.status === "error" || payload.status === "denied") return null;
  const record = payload[ip] || Object.values(payload).find((v: any) => v && typeof v === "object" && "proxy" in v);
  if (!record || typeof record !== "object") return null;

  const proxyFlag = String((record as any).proxy || "no").toLowerCase() === "yes";
  const typeStr = String((record as any).type || "").toLowerCase();
  const isTor = typeStr.includes("tor");
  const isVpn = typeStr.includes("vpn") || (proxyFlag && !isTor && !typeStr.includes("socks") && !typeStr.includes("http"));
  const isHosting = typeStr.includes("hosting") || typeStr.includes("datacenter") || typeStr.includes("server");
  const isProxy = proxyFlag && !isVpn && !isTor;
  const riskScore = Math.max(0, Math.min(100, parseInt(String((record as any).risk ?? "0"), 10) || 0));
  const countryRaw = String((record as any).isocode || "").trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : null;
  const asn = (record as any).asn ? String((record as any).asn).slice(0, 32) : null;

  const reasons: string[] = [];
  if (isTor) reasons.push("Tor exit node");
  if (isVpn) reasons.push("VPN detected");
  if (isProxy) reasons.push("Proxy server");
  if (isHosting) reasons.push("Datacenter/Hosting IP");
  if (riskScore > 0 && reasons.length === 0) reasons.push(`Risk score ${riskScore}`);

  return {
    configured: true,
    isVpn,
    isProxy,
    isTor,
    isHosting,
    riskScore,
    countryCode,
    asn,
    provider: "proxycheck",
    reason: reasons.length > 0 ? reasons.join(", ") : null,
  };
}

export function parseIpApiIsPayload(
  payload: any
): Omit<VpnReputationResult, "blocked" | "enabled" | "ipHash"> | null {
  if (!payload || typeof payload !== "object" || payload.error) return null;
  if (payload.status === "error" || payload.status === "denied") return null;
  const hasIpApiFields =
    "is_vpn" in payload ||
    "is_proxy" in payload ||
    "is_tor" in payload ||
    "is_datacenter" in payload ||
    "ip" in payload;
  if (!hasIpApiFields) return null;

  const isVpn = Boolean(payload.is_vpn);
  const isProxy = Boolean(payload.is_proxy);
  const isTor = Boolean(payload.is_tor);
  const isHosting = Boolean(payload.is_datacenter);
  const isAbuser = Boolean(payload.is_abuser);
  const riskScore = isTor ? 100 : isVpn || isProxy ? 90 : isAbuser ? 80 : isHosting ? 70 : 0;

  const countryRaw = String(payload.location?.country_code || "").trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : null;
  const asn = payload.asn?.asn ? `AS${payload.asn.asn}` : null;

  const reasons: string[] = [];
  if (isTor) reasons.push("Tor exit node");
  if (isVpn) reasons.push("VPN detected");
  if (isProxy) reasons.push("Proxy server");
  if (isHosting) reasons.push("Datacenter/Hosting IP");
  if (isAbuser) reasons.push("Abusive IP reputation");

  return {
    configured: true,
    isVpn,
    isProxy: isProxy || isAbuser,
    isTor,
    isHosting,
    riskScore,
    countryCode,
    asn,
    provider: "ipapi",
    reason: reasons.length > 0 ? reasons.join(", ") : null,
  };
}

function evaluateBlocked(
  rep: Omit<VpnReputationResult, "blocked" | "enabled">,
  cfg: AntiFraudConfig,
  context: VpnEnforcementContext
): boolean {
  if (!cfg.vpn_detection_enabled) return false;

  const contextEnabled =
    context === "offer_click"
      ? cfg.block_vpn_on_offers
      : context === "offers_api"
      ? cfg.block_vpn_on_offers
      : context === "submit_task"
      ? cfg.block_vpn_on_tasks
      : context === "daily_checkin"
      ? cfg.block_vpn_on_checkin
      : context === "withdraw"
      ? cfg.block_vpn_on_withdraw
      : cfg.block_vpn_on_auth;

  if (!contextEnabled) return false;

  if (!rep.configured) {
    return cfg.strict_fail_closed;
  }

  if (rep.isTor || rep.isVpn || rep.isProxy) return true;
  if (cfg.block_hosting_ips && rep.isHosting) return true;
  if (rep.riskScore >= cfg.vpn_risk_threshold) return true;
  return false;
}

async function fetchExternalIpReputation(
  ip: string
): Promise<Omit<VpnReputationResult, "blocked" | "enabled" | "ipHash"> | null> {
  const proxycheckKey = (Deno.env.get("PROXYCHECK_KEY") || "").trim();
  const ipapiKey = (Deno.env.get("IPAPI_KEY") || "").trim();

  if (proxycheckKey) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const url = `https://proxycheck.io/v2/${encodeURIComponent(ip)}?key=${encodeURIComponent(proxycheckKey)}&vpn=1&asn=1&risk=1`;
      const res = await fetch(url, { method: "GET", signal: ctrl.signal });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const parsed = parseProxyCheckPayload(ip, json);
        if (parsed) return parsed;
        console.warn("[VPN_PROXYCHECK_PARSE_WARN]", { status: res.status });
      } else {
        console.warn("[VPN_PROXYCHECK_HTTP_WARN]", { status: res.status });
      }
    } catch (err: unknown) {
      const errObj = err instanceof Error ? err : null;
      console.warn("[VPN_PROXYCHECK_ERROR]", {
        name: errObj?.name ?? "Error",
        message: errObj?.message ?? "Request failed",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  if (ipapiKey) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const url = `https://api.ipapi.is/?q=${encodeURIComponent(ip)}&key=${encodeURIComponent(ipapiKey)}`;
      const res = await fetch(url, { method: "GET", signal: ctrl.signal });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const parsed = parseIpApiIsPayload(json);
        if (parsed) return parsed;
        console.warn("[VPN_IPAPI_PARSE_WARN]", { status: res.status });
      } else {
        console.warn("[VPN_IPAPI_HTTP_WARN]", { status: res.status });
      }
    } catch (err: unknown) {
      const errObj = err instanceof Error ? err : null;
      console.warn("[VPN_IPAPI_ERROR]", {
        name: errObj?.name ?? "Error",
        message: errObj?.message ?? "Request failed",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function checkIpReputation(
  supabaseAdmin: any,
  clientIp: string,
  context: VpnEnforcementContext = "offer_click"
): Promise<VpnReputationResult> {
  const cfg = await loadAntiFraudConfig(supabaseAdmin);
  const ipHash = await sha256Hex(clientIp || "unknown");
  const secrets = getVpnSecretsStatus();

  if (isPrivateOrUnknownIp(clientIp)) {
    return {
      configured: secrets.anyConfigured,
      enabled: cfg.vpn_detection_enabled,
      blocked: false,
      isVpn: false,
      isProxy: false,
      isTor: false,
      isHosting: false,
      riskScore: 0,
      countryCode: null,
      asn: null,
      provider: "bypass",
      reason: null,
      ipHash,
    };
  }

  // 1. Fast L1 Cache
  const l1 = L1_CACHE.get(ipHash);
  if (l1 && Date.now() < l1.expiresAt) {
    return {
      ...l1.res,
      enabled: cfg.vpn_detection_enabled,
      blocked: evaluateBlocked(l1.res, cfg, context),
    };
  }

  // 2. Distributed L2 PostgreSQL Cache
  try {
    const { data: cached, error: cacheReadErr } = await supabaseAdmin
      .from("ip_risk_cache")
      .select("*")
      .eq("ip_hash", ipHash)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (cacheReadErr) {
      console.warn("[VPN_CACHE_READ_WARN]", {
        ipHash: ipHash.slice(0, 12),
        code: cacheReadErr.code ?? null,
        message: cacheReadErr.message ?? "Cache lookup error",
      });
    } else if (cached) {
      const base: Omit<VpnReputationResult, "blocked" | "enabled"> = {
        configured: true,
        isVpn: Boolean(cached.is_vpn),
        isProxy: Boolean(cached.is_proxy),
        isTor: Boolean(cached.is_tor),
        isHosting: Boolean(cached.is_hosting),
        riskScore: Number(cached.risk_score || 0),
        countryCode: cached.country_code || null,
        asn: cached.asn || null,
        provider: "cache",
        reason: cached.reason || null,
        ipHash,
      };
      setL1CacheEntry(ipHash, base, 10 * 60_000);
      return {
        ...base,
        enabled: cfg.vpn_detection_enabled,
        blocked: evaluateBlocked(base, cfg, context),
      };
    }
  } catch (cacheReadEx: unknown) {
    const errObj = cacheReadEx instanceof Error ? cacheReadEx : null;
    console.warn("[VPN_CACHE_READ_EXCEPTION]", {
      ipHash: ipHash.slice(0, 12),
      name: errObj?.name ?? "Error",
      message: errObj?.message ?? String(cacheReadEx),
    });
  }

  if (!secrets.anyConfigured) {
    const unconf: Omit<VpnReputationResult, "blocked" | "enabled"> = {
      configured: false,
      isVpn: false,
      isProxy: false,
      isTor: false,
      isHosting: false,
      riskScore: 0,
      countryCode: null,
      asn: null,
      provider: "none",
      reason: "PROXYCHECK_KEY / IPAPI_KEY not configured",
      ipHash,
    };
    return {
      ...unconf,
      enabled: cfg.vpn_detection_enabled,
      blocked: evaluateBlocked(unconf, cfg, context),
    };
  }

  // 3. External Lookup
  const live = await fetchExternalIpReputation(clientIp);
  if (!live) {
    const errRes: Omit<VpnReputationResult, "blocked" | "enabled"> = {
      configured: false,
      isVpn: false,
      isProxy: false,
      isTor: false,
      isHosting: false,
      riskScore: 0,
      countryCode: null,
      asn: null,
      provider: "none",
      reason: "External IP reputation lookup unavailable",
      ipHash,
    };
    return {
      ...errRes,
      enabled: cfg.vpn_detection_enabled,
      blocked: evaluateBlocked(errRes, cfg, context),
    };
  }

  const fullBase: Omit<VpnReputationResult, "blocked" | "enabled"> = { ...live, ipHash };
  const isFlagged = live.isVpn || live.isProxy || live.isTor || live.isHosting || live.riskScore >= cfg.vpn_risk_threshold;
  const ttlHours = isFlagged ? 12 : 6;

  setL1CacheEntry(ipHash, fullBase, 10 * 60_000);

  // Best-effort L2 cache write: NEVER call .catch() on Supabase PostgREST builders
  try {
    const { error: cacheWriteErr } = await supabaseAdmin
      .from("ip_risk_cache")
      .upsert(
        {
          ip_hash: ipHash,
          is_vpn: live.isVpn,
          is_proxy: live.isProxy,
          is_tor: live.isTor,
          is_hosting: live.isHosting,
          risk_score: live.riskScore,
          country_code: live.countryCode,
          asn: live.asn,
          provider: live.provider,
          reason: live.reason,
          checked_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + ttlHours * 3600 * 1000).toISOString(),
        },
        { onConflict: "ip_hash" }
      );

    if (cacheWriteErr) {
      console.warn("[VPN_CACHE_WRITE_WARN]", {
        ipHash: ipHash.slice(0, 12),
        code: cacheWriteErr.code ?? null,
        message: cacheWriteErr.message ?? "Cache upsert failed",
      });
    }
  } catch (cacheWriteEx: unknown) {
    const errObj = cacheWriteEx instanceof Error ? cacheWriteEx : null;
    console.error("[VPN_CACHE_WRITE_EXCEPTION]", {
      ipHash: ipHash.slice(0, 12),
      name: errObj?.name ?? "Error",
      message: errObj?.message ?? String(cacheWriteEx),
    });
  }

  return {
    ...fullBase,
    enabled: cfg.vpn_detection_enabled,
    blocked: evaluateBlocked(fullBase, cfg, context),
  };
}

/**
 * Enforces VPN blocking policy on protected actions and records immutable audit logs on block.
 */
export async function enforceVpnPolicy(
  supabaseAdmin: any,
  _req: Request,
  clientIp: string,
  context: VpnEnforcementContext,
  userId?: string
): Promise<VpnReputationResult> {
  const result = await checkIpReputation(supabaseAdmin, clientIp, context);

  if (result.blocked) {
    try {
      const { error: auditErr } = await supabaseAdmin.from("audit_logs").insert({
        actor_id: userId || null,
        actor_type: userId ? "user" : "system",
        action: "vpn_access_blocked",
        target_type: context,
        target_id: userId || result.ipHash.slice(0, 16),
        details: {
          context,
          isVpn: result.isVpn,
          isProxy: result.isProxy,
          isTor: result.isTor,
          isHosting: result.isHosting,
          riskScore: result.riskScore,
          provider: result.provider,
          reason: result.reason,
        },
        ip_address: clientIp || null,
        created_at: new Date().toISOString(),
      });
      if (auditErr) {
        console.warn("[VPN_AUDIT_LOG_WARN]", {
          context,
          code: auditErr.code ?? null,
          message: auditErr.message ?? "Audit log insert failed",
        });
      }
    } catch (logErr: unknown) {
      const errObj = logErr instanceof Error ? logErr : null;
      console.error("[VPN_AUDIT_LOG_ERROR]", {
        context,
        message: errObj?.message ?? String(logErr),
      });
    }

    if (userId && typeof supabaseAdmin?.rpc === "function") {
      try {
        const cfg = await loadAntiFraudConfig(supabaseAdmin);
        const { data: escRes, error: escErr } = await supabaseAdmin.rpc("record_vpn_strike_and_evaluate", {
          p_user_id: userId,
          p_ip_hash: result.ipHash,
          p_context: context,
          p_risk_score: Math.round(Number(result.riskScore || 0)),
          p_is_tor: Boolean(result.isTor),
          p_reason: result.reason || "VPN/Proxy detected",
          p_auto_escalate: cfg.auto_escalate_vpn_enabled,
          p_cooldown_strikes: cfg.vpn_cooldown_strikes_24h,
          p_cooldown_minutes: cfg.vpn_cooldown_minutes,
          p_suspend_strikes: cfg.vpn_auto_suspend_strikes_24h,
          p_suspend_mode: cfg.vpn_auto_suspend_mode,
        });

        if (!escErr && escRes?.action_taken === "auto_suspended") {
          const userLabel = escRes.username
            ? `@${escRes.username}`
            : `TG:${escRes.telegram_id || userId.slice(0, 8)}`;
          await notifyAdminsTelegram(cfg, {
            severity: "critical",
            title: "Account Auto-Escalated (Repeated VPN)",
            lines: [
              `User: ${userLabel}`,
              `Case ID: #${escRes.case_id || "PV"}`,
              `24h VPN Strikes: ${escRes.strikes_24h}`,
              `Status Set: ${escRes.status} (${escRes.suspension_type})`,
              `Context: ${context}`,
            ],
          });
          throw new AppError(
            "Repeated VPN or Proxy usage was detected. Your account has been placed under security review.",
            403,
            "VPN_DETECTED"
          );
        }
      } catch (escEx: unknown) {
        if (escEx instanceof AppError) throw escEx;
        // Graceful fallback when running against mock DBs or before migration push
      }
    }

    throw new AppError(
      "VPN, Proxy, or Datacenter connections are not permitted on Payvora. Please disable your VPN and try again.",
      403,
      "VPN_DETECTED"
    );
  }

  return result;
}
