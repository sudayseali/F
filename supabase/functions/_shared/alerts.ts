// supabase/functions/_shared/alerts.ts
// Unified non-blocking Referral, Task & Offers Alert Dispatcher (In-App Inbox + Telegram Bot Push)

import { formatCoinsAmount, formatUsdAmount } from "./validation.ts";
import { type BotLang, isSupportedBotLang } from "./bot-i18n.ts";
import { getCachedSetting } from "./settings-cache.ts";
import {
  formatAllowedCountriesLabel,
  isValidCountryIso2,
  resolveAllowedCountryCodes,
} from "./country-targeting.ts";
import {
  formatAllowedDevicesLabel,
  resolveAllowedDeviceValues,
  type ConcreteDevice,
} from "./device-targeting.ts";

export const DEVICE_FRESHNESS_MAX_AGE_DAYS = 30;

export type AlertCategory = "referral" | "task" | "offer" | "system";

export interface AlertPrefs {
  referral: boolean;
  task: boolean;
  offer: boolean;
  telegram_push: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  referral: true,
  task: true,
  offer: true,
  telegram_push: true,
};

export interface SendAlertParams {
  userId: string;
  telegramId?: number | null;
  category: AlertCategory;
  eventKey: string;
  title: string;
  message: string;
  amount?: number | null;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
  telegramPush?: boolean;
  telegramText?: string;
  ctaLabel?: string;
}

function getBotToken(): string {
  return (Deno.env.get("TELEGRAM_BOT_TOKEN") || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

function getSafeWebAppUrl(): string {
  const raw = (Deno.env.get("FRONTEND_URL") || "https://payvora-tan.vercel.app/")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  return raw.startsWith("https://") ? raw : "https://payvora-tan.vercel.app/";
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function normalizeAlertPrefs(raw: unknown): AlertPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_ALERT_PREFS };
  const obj = raw as Record<string, unknown>;
  return {
    referral: obj.referral !== false,
    task: obj.task !== false,
    offer: obj.offer !== false,
    telegram_push: obj.telegram_push !== false,
  };
}

function isCategoryEnabled(prefs: AlertPrefs, category: AlertCategory): boolean {
  if (category === "referral") return prefs.referral;
  if (category === "task") return prefs.task;
  if (category === "offer") return prefs.offer;
  return true;
}

function buildTelegramWebAppUrl(actionUrl?: string, lang?: BotLang | null): string {
  const base = getSafeWebAppUrl().replace(/\/$/, "");
  let path = "/";
  if (actionUrl && typeof actionUrl === "string") {
    const trimmed = actionUrl.trim();
    if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
      path = trimmed;
    }
  }
  const full = `${base}${path}`;
  if (!lang || !isSupportedBotLang(lang)) return full;
  try {
    const parsed = new URL(full);
    parsed.searchParams.set("lang", lang);
    return parsed.toString();
  } catch {
    const sep = full.includes("?") ? "&" : "?";
    return `${full}${sep}lang=${encodeURIComponent(lang)}`;
  }
}

function getCategoryBadge(category: AlertCategory): string {
  switch (category) {
    case "referral":
      return "🤝 <b>Payvora Referral Alert</b>";
    case "task":
      return "📌 <b>Payvora Task Alert</b>";
    case "offer":
      return "🎁 <b>Payvora Offer Alert</b>";
    default:
      return "💳 <b>Payvora Wallet & System Alert</b>";
  }
}

async function pushTelegramAlert(
  telegramId: number,
  htmlText: string,
  ctaLabel = "🚀 Open Payvora",
  actionUrl?: string,
  lang?: BotLang | null
): Promise<boolean> {
  const botToken = getBotToken();
  if (!botToken || !telegramId || telegramId <= 0) return false;

  const appUrl = buildTelegramWebAppUrl(actionUrl, lang);
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: telegramId,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: ctaLabel,
                web_app: { url: appUrl },
              },
            ],
          ],
        },
      }),
      signal: AbortSignal.timeout(4000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      console.warn(`[TELEGRAM_ALERT_FAILED] chat=${telegramId}:`, json?.description || res.status);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn("[TELEGRAM_ALERT_EXCEPTION]", err?.message || err);
    return false;
  }
}

/**
 * Sends a notification directly to the user's @PayvoraBot Telegram chat and logs it in user_notifications.
 * Completely non-throwing so financial/auth flows are never disrupted if alerts fail or migration is pending.
 */
export async function sendUserAlert(
  supabaseAdmin: any,
  params: SendAlertParams
): Promise<{ stored: boolean; telegramSent: boolean }> {
  try {
    let telegramId = params.telegramId ?? null;
    let prefs = { ...DEFAULT_ALERT_PREFS };
    let userLang: BotLang | null = null;

    // Resolve telegram_id, alert_prefs, and preferred_language if available
    const { data: userRow, error: userErr } = await supabaseAdmin
      .from("users")
      .select("telegram_id, alert_prefs, preferred_language")
      .eq("id", params.userId)
      .maybeSingle();

    if (!userErr && userRow) {
      telegramId = telegramId ?? userRow.telegram_id ?? null;
      prefs = normalizeAlertPrefs(userRow.alert_prefs);
      if (isSupportedBotLang(userRow.preferred_language)) {
        userLang = userRow.preferred_language.trim().toLowerCase() as BotLang;
      }
    } else if (userErr) {
      // Fallback if alert_prefs or preferred_language column not migrated yet
      const { data: minUser } = await supabaseAdmin
        .from("users")
        .select("telegram_id")
        .eq("id", params.userId)
        .maybeSingle();
      if (minUser) telegramId = telegramId ?? minUser.telegram_id ?? null;
    }

    if (!isCategoryEnabled(prefs, params.category)) {
      return { stored: false, telegramSent: false };
    }

    const amountVal =
      typeof params.amount === "number" && isFinite(params.amount)
        ? Math.round(params.amount * 10000) / 10000
        : null;

    let notificationId: string | null = null;
    let stored = false;

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("user_notifications")
      .insert({
        user_id: params.userId,
        category: params.category,
        event_key: params.eventKey,
        title: params.title.slice(0, 140),
        message: params.message.slice(0, 500),
        amount: amountVal,
        action_url: params.actionUrl || null,
        metadata: params.metadata || {},
        telegram_sent: false,
      })
      .select("id")
      .single();

    if (!insertErr && inserted) {
      notificationId = inserted.id;
      stored = true;
    }

    let telegramSent = false;
    const shouldPushTelegram = params.telegramPush !== false && prefs.telegram_push;

    if (shouldPushTelegram && telegramId) {
      const amountLine =
        amountVal !== null && amountVal > 0
          ? params.eventKey.startsWith("withdrawal")
            ? `\n💵 Amount: <b>$${formatUsdAmount(amountVal)}</b>`
            : `\n🪙 Reward: <b>+${formatCoinsAmount(amountVal)}</b>`
          : "";
      const defaultHtml = `${getCategoryBadge(params.category)}\n\n<b>${escapeHtml(params.title)}</b>\n${escapeHtml(params.message)}${amountLine}`;
      telegramSent = await pushTelegramAlert(
        telegramId,
        params.telegramText || defaultHtml,
        params.ctaLabel || "🚀 Open Payvora",
        params.actionUrl,
        userLang
      );

      if (telegramSent && notificationId) {
        await supabaseAdmin
          .from("user_notifications")
          .update({ telegram_sent: true })
          .eq("id", notificationId);
      }
    }

    return { stored, telegramSent };
  } catch (err: any) {
    console.warn("[SEND_USER_ALERT_WARN]", err?.message || err);
    return { stored: false, telegramSent: false };
  }
}

export interface NotifyReferrerOptions {
  commissionBaseAmount?: number;
  isPayvoraProfitBasis?: boolean;
  creditedCommissionOverride?: number;
}

/**
 * Helper triggered after a user earns a reward from a task, survey, or offerwall.
 * Looks up their referrer (who already received their share or fractional accrual in atomic_wallet_credit)
 * and dispatches a Referral Commission Alert.
 */
export async function notifyReferrerOfCommission(
  supabaseAdmin: any,
  referredUserId: string,
  baseRewardAmount: number,
  sourceLabel: string,
  options?: NotifyReferrerOptions
): Promise<void> {
  try {
    let pct = 10;
    let active = true;
    let commissionBasis: "payvora_profit" | "user_reward" = "payvora_profit";
    try {
      const cfgVal = await getCachedSetting(supabaseAdmin, "referral_config");
      if (cfgVal && typeof cfgVal === "object") {
        active = (cfgVal as any).active !== false;
        const parsedPct = Number((cfgVal as any).commission_percent);
        if (Number.isFinite(parsedPct) && parsedPct >= 0 && parsedPct <= 50) {
          pct = parsedPct;
        }
        if ((cfgVal as any).commission_basis === "user_reward") {
          commissionBasis = "user_reward";
        }
      }
    } catch {
      // fallback to 10%, payvora_profit
    }

    if (!active || pct <= 0) return;

    const hasProfitBase =
      typeof options?.commissionBaseAmount === "number" &&
      Number.isFinite(options.commissionBaseAmount);
    const usedProfitBasis =
      hasProfitBase &&
      (commissionBasis === "payvora_profit" || options!.commissionBaseAmount! < baseRewardAmount);
    const effectiveBase = usedProfitBasis
      ? Math.max(0, options!.commissionBaseAmount!)
      : Math.max(0, baseRewardAmount);

    const hasOverride =
      typeof options?.creditedCommissionOverride === "number" &&
      Number.isFinite(options.creditedCommissionOverride);
    const commission = hasOverride
      ? Math.floor(Math.max(0, options!.creditedCommissionOverride!) * 10000) / 10000
      : Math.floor(effectiveBase * (pct / 100) * 10000) / 10000;
    // Sub-$0.0001 fractions accrue silently in users.fractional_referral_remainder until $0.0001+
    if (commission < 0.0001) return;

    const { data: refRow } = await supabaseAdmin
      .from("referrals")
      .select("referrer_id")
      .eq("referred_user_id", referredUserId)
      .maybeSingle();

    if (!refRow?.referrer_id) return;

    const { data: invitee } = await supabaseAdmin
      .from("users")
      .select("username, first_name")
      .eq("id", referredUserId)
      .maybeSingle();

    const inviteeName = invitee?.username
      ? `@${invitee.username}`
      : invitee?.first_name || "Your referral";

    const message = usedProfitBasis
      ? `${inviteeName} completed ${sourceLabel}. Your ${pct}% share of Payvora's profit (+${formatCoinsAmount(commission)}) has been credited.`
      : `${inviteeName} completed ${sourceLabel} (${formatCoinsAmount(baseRewardAmount)}). Your ${pct}% lifetime bonus (+${formatCoinsAmount(commission)}) has been credited.`;

    await sendUserAlert(supabaseAdmin, {
      userId: refRow.referrer_id,
      category: "referral",
      eventKey: "referral_commission",
      title: "Referral Commission Earned!",
      message,
      amount: commission,
      actionUrl: "/referrals",
      ctaLabel: "🤝 View Referrals",
      metadata: {
        referred_user_id: referredUserId,
        source: sourceLabel,
        base_reward: baseRewardAmount,
        commission_base: effectiveBase,
        commission_basis: usedProfitBasis ? "payvora_profit" : "user_reward",
        commission_percent: pct,
      },
    });
  } catch (err: any) {
    console.warn("[REFERRAL_COMMISSION_ALERT_WARN]", err?.message || err);
  }
}

/**
 * Broadcasts a New Task Drop alert directly to subscribers' @PayvoraBot chats.
 * Processes in rate-safe chunks without throwing.
 */
export async function broadcastNewTaskAlert(
  supabaseAdmin: any,
  task: {
    id: string;
    title: string;
    reward: number;
    category?: string;
    targetUrl?: string | null;
    allowedCountries?: string[] | null;
    allowedDevices?: string[] | null;
  }
): Promise<{ notified: number; eligibleCount?: number; telegramDelivered?: number; skippedReason?: string }> {
  try {
    const targetCountryCodes = resolveAllowedCountryCodes(task.allowedCountries);
    const isCountryRestricted = targetCountryCodes !== null;

    const targetDevices = resolveAllowedDeviceValues(task.allowedDevices);
    const isDeviceRestricted = targetDevices !== null;

    // Fail-closed for restricted tasks with unrecognized country names so we never spam the wrong users
    if (isCountryRestricted && targetCountryCodes.length === 0) {
      console.warn("[TASK_BROADCAST_UNRECOGNIZED_COUNTRIES]", {
        taskId: task.id,
        allowedCountries: task.allowedCountries,
      });
      return { notified: 0, skippedReason: "UNRECOGNIZED_COUNTRIES" };
    }

    if (isDeviceRestricted && targetDevices.length === 0) {
      console.warn("[TASK_BROADCAST_UNRECOGNIZED_DEVICES]", {
        taskId: task.id,
        allowedDevices: task.allowedDevices,
      });
      return { notified: 0, skippedReason: "UNRECOGNIZED_DEVICES" };
    }

    const freshCutoffMs = Date.now() - DEVICE_FRESHNESS_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    const freshCutoffIso = new Date(freshCutoffMs).toISOString();

    const buildRecipientsQuery = (includeLang: boolean, includeDevice = true) => {
      const cols = [
        "id",
        "telegram_id",
        "alert_prefs",
        ...(includeLang ? ["preferred_language"] : []),
        "last_country_code",
        ...(includeDevice ? ["last_device", "last_device_updated_at"] : []),
      ].join(", ");
      let q = supabaseAdmin
        .from("users")
        .select(cols)
        .eq("status", "active");
      if (isCountryRestricted) {
        q = q
          .not("last_country_code", "is", null)
          .in("last_country_code", targetCountryCodes);
      }
      if (isDeviceRestricted) {
        q = q
          .in("last_device", targetDevices)
          .gte("last_device_updated_at", freshCutoffIso);
      }
      return q.order("last_active_at", { ascending: false }).limit(150);
    };

    let { data: recipients, error } = await buildRecipientsQuery(true, true);

    if (error && (error.code === "42703" || error.code === "PGRST204")) {
      const errMsg = String(error.message || "").toLowerCase();
      const missingDeviceCol =
        errMsg.includes("last_device") || errMsg.includes("last_device_updated_at");
      // Never fall back to global spam on a restricted task if targeting columns are missing
      if (isDeviceRestricted && missingDeviceCol) {
        console.warn("[TASK_BROADCAST_SKIPPED_NO_DEVICE_COL]", { taskId: task.id });
        return { notified: 0, skippedReason: "DEVICE_COLUMN_MISSING" };
      }
      if (isCountryRestricted && errMsg.includes("last_country_code")) {
        console.warn("[TASK_BROADCAST_SKIPPED_NO_COUNTRY_COL]", { taskId: task.id });
        return { notified: 0, skippedReason: "COUNTRY_COLUMN_MISSING" };
      }

      if (missingDeviceCol && !isDeviceRestricted) {
        const fb = await buildRecipientsQuery(!errMsg.includes("preferred_language"), false);
        recipients = fb.data as any;
        error = fb.error;
      } else if (errMsg.includes("preferred_language")) {
        const fb = await buildRecipientsQuery(false, true);
        recipients = fb.data as any;
        error = fb.error;
      } else if (!isCountryRestricted && !isDeviceRestricted) {
        const fb = await supabaseAdmin
          .from("users")
          .select("id, telegram_id, alert_prefs")
          .eq("status", "active")
          .order("last_active_at", { ascending: false })
          .limit(150);
        recipients = fb.data as any;
        error = fb.error;
      }
    }

    if (error || !recipients || recipients.length === 0) {
      return { notified: 0 };
    }

    const targetCodeSet = isCountryRestricted ? new Set(targetCountryCodes) : null;
    const targetDeviceSet = isDeviceRestricted ? new Set<ConcreteDevice>(targetDevices) : null;
    const eligible = recipients.filter((u: any) => {
      if (!normalizeAlertPrefs(u.alert_prefs).task) return false;
      if (targetCodeSet) {
        const userCc = String(u.last_country_code || "").trim().toUpperCase();
        if (!isValidCountryIso2(userCc) || !targetCodeSet.has(userCc)) {
          return false;
        }
      }
      if (targetDeviceSet) {
        const userDevice = String(u.last_device || "").trim().toLowerCase() as ConcreteDevice;
        if (!targetDeviceSet.has(userDevice)) {
          return false;
        }
        const updatedMs = u.last_device_updated_at
          ? Date.parse(String(u.last_device_updated_at))
          : NaN;
        if (!Number.isFinite(updatedMs) || updatedMs < freshCutoffMs) {
          return false;
        }
      }
      return true;
    });
    if (eligible.length === 0) return { notified: 0 };

    const rewardNum = Number(task.reward || 0);
    const regionLabel = isCountryRestricted ? formatAllowedCountriesLabel(task.allowedCountries) : null;
    const deviceLabel = isDeviceRestricted ? formatAllowedDevicesLabel(task.allowedDevices) : null;
    const restrictionParts = [regionLabel, deviceLabel].filter(Boolean);
    const title = `New Task: ${task.title}`;
    const message =
      restrictionParts.length > 0
        ? `Earn +${formatCoinsAmount(rewardNum)} in ${task.category || "Tasks"} (${restrictionParts.join(" · ")}) before available slots fill up.`
        : `Earn +${formatCoinsAmount(rewardNum)} in the ${task.category || "Tasks"} category before available slots fill up.`;
    const actionUrl = `/tasks/${task.id}`;

    // Log notifications in DB
    const rows = eligible.map((u: any) => ({
      user_id: u.id,
      category: "task",
      event_key: "new_task_drop",
      title: title.slice(0, 140),
      message: message.slice(0, 500),
      amount: rewardNum > 0 ? rewardNum : null,
      action_url: actionUrl,
      metadata: {
        task_id: task.id,
        category: task.category || "Other",
        target_url: task.targetUrl || null,
        allowed_countries: targetCountryCodes,
        allowed_devices: targetDevices,
      },
      telegram_sent: false,
    }));

    const { data: insertedRows } = await supabaseAdmin
      .from("user_notifications")
      .insert(rows)
      .select("id, user_id");

    const notifIdByUser = new Map<string, string>();
    for (const r of insertedRows || []) {
      notifIdByUser.set(r.user_id, r.id);
    }

    // Rate-safe Telegram DM push in chunks of 20
    const pushTargets = eligible.filter(
      (u: any) => u.telegram_id && normalizeAlertPrefs(u.alert_prefs).telegram_push
    );

    const htmlLines = [
      "📌 <b>New High-Paying Task Live!</b>",
      "",
      `📝 <b>${escapeHtml(task.title)}</b>`,
      `🪙 Reward: <b>+${formatCoinsAmount(rewardNum)}</b>`,
      `🏷 Category: ${escapeHtml(task.category || "General")}`,
    ];
    if (regionLabel) {
      htmlLines.push(`🌍 Region: ${escapeHtml(regionLabel)}`);
    }
    if (deviceLabel) {
      htmlLines.push(`📱 Device: ${escapeHtml(deviceLabel)}`);
    }
    htmlLines.push("", "⚡ Complete it now before slots run out!");
    const htmlText = htmlLines.join("\n");

    const deliveredNotifIds: string[] = [];
    for (let i = 0; i < pushTargets.length; i += 20) {
      const batch = pushTargets.slice(i, i + 20);
      await Promise.all(
        batch.map(async (u: any) => {
          const rLang: BotLang | null = isSupportedBotLang(u.preferred_language)
            ? (u.preferred_language.trim().toLowerCase() as BotLang)
            : null;
          const sent = await pushTelegramAlert(u.telegram_id, htmlText, "📌 Open Task", actionUrl, rLang);
          if (sent) {
            const nId = notifIdByUser.get(u.id);
            if (nId) deliveredNotifIds.push(nId);
          }
        })
      );
    }

    if (deliveredNotifIds.length > 0) {
      await supabaseAdmin
        .from("user_notifications")
        .update({ telegram_sent: true })
        .in("id", deliveredNotifIds);
    }

    return {
      notified: pushTargets.length > 0 ? deliveredNotifIds.length : eligible.length,
      eligibleCount: eligible.length,
      telegramDelivered: deliveredNotifIds.length,
    };
  } catch (err: any) {
    console.warn("[BROADCAST_TASK_ALERT_WARN]", err?.message || err);
    return { notified: 0, eligibleCount: 0, telegramDelivered: 0 };
  }
}
