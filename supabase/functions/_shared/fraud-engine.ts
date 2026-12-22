// supabase/functions/_shared/fraud-engine.ts
// Configurable Anti-Fraud Automation Engine:
// - Real-time Admin Telegram Alerts (HTML-escaped, non-blocking)
// - Active Offer/Task Cooldown Checks
// - Country-Hopping / Impossible Travel Guard
// - Dynamic Withdrawal Risk Annotator
// - Offer Reversal Kill-Switch & Chargeback Guard

import { AppError } from "./errors.ts";
import type { AntiFraudConfig } from "./vpn-check.ts";

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function resolveAdminAlertChatIds(cfg?: Partial<AntiFraudConfig> | null): string[] {
  const fromCfg = Array.isArray(cfg?.telegram_alert_chat_ids)
    ? cfg!.telegram_alert_chat_ids
    : [];
  const fromEnv = (Deno.env.get("ADMIN_ALERT_CHAT_IDS") || "")
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const combined = [...fromCfg, ...fromEnv]
    .map((id) => String(id || "").trim())
    .filter((id) => /^-?\d{5,20}$/.test(id));

  return Array.from(new Set(combined)).slice(0, 10);
}

export async function notifyAdminsTelegram(
  cfg: Partial<AntiFraudConfig> | null | undefined,
  alert: {
    severity: "critical" | "high" | "info";
    title: string;
    lines: string[];
  }
): Promise<{ sent: number; configured: boolean }> {
  if (cfg && cfg.telegram_admin_alerts_enabled === false) {
    return { sent: 0, configured: false };
  }

  const botToken = (Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim();
  const chatIds = resolveAdminAlertChatIds(cfg);
  if (!botToken || chatIds.length === 0) {
    return { sent: 0, configured: false };
  }

  const icon = alert.severity === "critical" ? "🚨" : alert.severity === "high" ? "⚠️" : "🛡️";
  const text = [
    `${icon} <b>Payvora Anti-Fraud Alert</b>`,
    `<b>${escapeHtml(alert.title)}</b>`,
    "",
    ...alert.lines.map((l) => escapeHtml(l)),
  ].join("\n");

  let sent = 0;
  await Promise.all(
    chatIds.map(async (chatId) => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        try {
          const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: text.slice(0, 3900),
              parse_mode: "HTML",
              disable_web_page_preview: true,
            }),
            signal: ctrl.signal,
          });
          if (res.ok) {
            sent++;
          } else {
            console.warn("[ADMIN_TG_ALERT_HTTP_WARN]", { status: res.status, chatId });
          }
        } finally {
          clearTimeout(timer);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn("[ADMIN_TG_ALERT_WARN]", { chatId, message: msg });
      }
    })
  );

  return { sent, configured: true };
}

export async function enforceOfferCooldownPolicy(
  supabaseAdmin: any,
  userId: string,
  cfg: AntiFraudConfig
): Promise<void> {
  if (!cfg.auto_escalate_vpn_enabled && !cfg.country_hopping_block_enabled) {
    return;
  }
  if (!supabaseAdmin || typeof supabaseAdmin.from !== "function") {
    return;
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("users")
      .select("offer_cooldown_until, offer_cooldown_reason, fraud_whitelisted")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data || data.fraud_whitelisted === true || !data.offer_cooldown_until) {
      return;
    }

    const untilMs = new Date(data.offer_cooldown_until).getTime();
    if (!Number.isFinite(untilMs) || untilMs <= Date.now()) {
      return;
    }

    const minsLeft = Math.max(1, Math.ceil((untilMs - Date.now()) / 60_000));
    throw new AppError(
      `Offers are temporarily paused on your account for security verification (${minsLeft} min remaining). Please turn off any VPN or proxy and try again later.`,
      403,
      "OFFER_COOLDOWN_ACTIVE"
    );
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    // Missing column fallback when running prior to migration push
  }
}

export async function runAutoCountryHoppingCheck(
  supabaseAdmin: any,
  userId: string,
  countryCode: string | undefined,
  cfg: AntiFraudConfig
): Promise<void> {
  if (!cfg.country_hopping_detection_enabled || !countryCode || !/^[A-Z]{2}$/i.test(countryCode.trim())) {
    return;
  }
  if (!supabaseAdmin || typeof supabaseAdmin.rpc !== "function") {
    return;
  }

  try {
    const { data, error } = await supabaseAdmin.rpc("record_country_event_and_check_hopping", {
      p_user_id: userId,
      p_new_country: countryCode.trim().toUpperCase(),
      p_window_hours: cfg.country_hopping_window_hours,
      p_distinct_limit: cfg.country_hopping_distinct_24h_limit,
      p_block_enabled: cfg.country_hopping_block_enabled,
      p_cooldown_minutes: 360,
    });

    if (error || !data) return;

    if (data.hopping_detected && cfg.telegram_admin_alerts_enabled) {
      const label = data.username ? `@${data.username}` : `TG:${data.telegram_id || userId.slice(0, 8)}`;
      await notifyAdminsTelegram(cfg, {
        severity: data.blocked ? "critical" : "high",
        title: data.blocked ? "Country Hopping Blocked" : "Country Hopping Detected",
        lines: [
          `User: ${label}`,
          `Route: ${data.from_country || "?"} -> ${data.to_country} (${data.minutes_apart ?? "?"}m apart)`,
          `Distinct countries (24h): ${data.distinct_countries_24h || 1}`,
          `Action: ${data.blocked ? "Auto-cooldown applied" : "Flagged in Risk Score"}`,
        ],
      });
    }

    if (data.blocked && cfg.country_hopping_block_enabled) {
      throw new AppError(
        "Rapid country location changes detected. Offers are temporarily paused for security verification.",
        403,
        "COUNTRY_HOPPING_BLOCKED"
      );
    }
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    // Non-fatal fallback
  }
}

export async function evaluateWithdrawalFraudRisk(
  supabaseAdmin: any,
  userId: string,
  withdrawalId: string,
  amountUsd: number,
  method: string,
  cfg: AntiFraudConfig
): Promise<void> {
  if (!cfg.risk_scoring_enabled || !supabaseAdmin || typeof supabaseAdmin.rpc !== "function") {
    return;
  }

  try {
    const { data: batch, error } = await supabaseAdmin.rpc("get_admin_users_risk_batch", {
      p_user_ids: [userId],
    });
    if (error || !Array.isArray(batch) || batch.length === 0) {
      return;
    }

    const row = batch[0] as {
      risk_score?: number;
      risk_reasons?: string[];
      username?: string | null;
      telegram_id?: number | null;
      fraud_whitelisted?: boolean;
    };
    const score = Math.max(0, Math.min(100, Number(row.risk_score || 0)));
    const flags = Array.isArray(row.risk_reasons) ? row.risk_reasons.slice(0, 8) : [];
    const isHighRisk = !row.fraud_whitelisted && cfg.auto_hold_high_risk_withdrawals && score >= cfg.high_risk_threshold;

    await supabaseAdmin
      .from("withdrawals")
      .update({
        risk_score: score,
        risk_flags: flags,
        is_high_risk: isHighRisk,
      })
      .eq("id", withdrawalId);

    if (isHighRisk) {
      await supabaseAdmin.from("user_fraud_events").insert({
        user_id: userId,
        event_type: "withdrawal_high_risk",
        context: "withdraw",
        risk_score: score,
        details: {
          withdrawal_id: withdrawalId,
          amount_usd: amountUsd,
          method,
          reasons: flags,
        },
      });

      const label = row.username ? `@${row.username}` : `TG:${row.telegram_id || userId.slice(0, 8)}`;
      await notifyAdminsTelegram(cfg, {
        severity: score >= 80 ? "critical" : "high",
        title: "High-Risk Withdrawal Queued",
        lines: [
          `User: ${label}`,
          `Amount: $${amountUsd.toFixed(2)} (${method.toUpperCase()})`,
          `Risk Score: ${score}/100`,
          `Signals: ${flags.length > 0 ? flags.join(", ") : "Elevated risk profile"}`,
        ],
      });
    }
  } catch (err: unknown) {
    console.warn("[WITHDRAWAL_RISK_EVAL_WARN]", err instanceof Error ? err.message : String(err));
  }
}

export async function runPostbackReversalGuards(
  supabaseAdmin: any,
  opts: {
    offerId: string | null;
    userId: string;
    providerName: string;
    externalTxId: string;
    cfg: AntiFraudConfig;
  }
): Promise<void> {
  if (!supabaseAdmin || typeof supabaseAdmin.rpc !== "function") {
    return;
  }

  const { offerId, userId, providerName, externalTxId, cfg } = opts;

  try {
    if (offerId && cfg.auto_pause_high_reversal_offers) {
      const { data: ks } = await supabaseAdmin.rpc("evaluate_offer_reversal_kill_switch", {
        p_offer_id: offerId,
        p_min_conversions: cfg.offer_reversal_min_conversions,
        p_rate_threshold_percent: cfg.offer_reversal_rate_threshold_percent,
        p_auto_pause: true,
      });

      if (ks?.paused) {
        await notifyAdminsTelegram(cfg, {
          severity: "critical",
          title: "Offer Auto-Paused (High Reversals)",
          lines: [
            `Offer: ${ks.offer_title || offerId}`,
            `Provider: ${providerName}`,
            `Reversals: ${ks.reversed_count}/${ks.total_conversions} (${ks.rate_percent}%)`,
            `Tx Trigger: ${externalTxId}`,
          ],
        });
      }
    }

    if (userId) {
      const { data: ug } = await supabaseAdmin.rpc("evaluate_user_chargeback_guard", {
        p_user_id: userId,
        p_threshold: cfg.user_reversal_review_threshold,
        p_auto_flag: cfg.auto_flag_chargeback_users,
      });

      if (ug?.triggered && ug?.frozen_now) {
        const label = ug.username ? `@${ug.username}` : `TG:${ug.telegram_id || userId.slice(0, 8)}`;
        await notifyAdminsTelegram(cfg, {
          severity: "critical",
          title: "User Withdrawals Auto-Frozen (Chargebacks)",
          lines: [
            `User: ${label}`,
            `30d Reversals: ${ug.reversal_count}`,
            `Provider: ${providerName}`,
            `Action: Withdrawals frozen pending admin review`,
          ],
        });
      }
    }
  } catch (err: unknown) {
    console.warn("[POSTBACK_REVERSAL_GUARD_WARN]", err instanceof Error ? err.message : String(err));
  }
}
