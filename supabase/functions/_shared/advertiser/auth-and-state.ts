// supabase/functions/_shared/advertiser/auth-and-state.ts
// Verified Telegram Bot sender identity, persistent session state machine,
// update/callback deduplication, and advertiser configuration helpers.

import { constantTimeCompare } from "../telegram-verification.ts";
import { BotLang, isSupportedBotLang, resolveBotLanguage } from "../bot-i18n.ts";
import { getCachedSetting } from "../settings-cache.ts";

export interface TelegramUpdateSender {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface AdvertiserRecord {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  language_code: string | null;
  preferred_language?: string | null;
  status: "active" | "suspended" | "pending_review";
  fraud_flags: number;
  referred_by_user_id?: string | null;
  referral_attributed_at?: string | null;
  created_at: string;
  last_active_at: string;
}

export function resolveAdvertiserLang(
  advertiser?: Partial<AdvertiserRecord> | null,
  sender?: Partial<TelegramUpdateSender> | null
): BotLang {
  if (advertiser?.preferred_language && isSupportedBotLang(advertiser.preferred_language)) {
    return advertiser.preferred_language.trim().toLowerCase() as BotLang;
  }
  if (sender?.language_code) {
    return resolveBotLanguage(sender.language_code);
  }
  if (advertiser?.language_code) {
    return resolveBotLanguage(advertiser.language_code);
  }
  return "en";
}

export async function setAdvertiserPreferredLanguage(
  supabaseAdmin: any,
  advertiser: AdvertiserRecord,
  lang: BotLang
): Promise<void> {
  advertiser.preferred_language = lang;
  try {
    await supabaseAdmin
      .from("advertisers")
      .update({
        preferred_language: lang,
        updated_at: new Date().toISOString(),
      })
      .eq("id", advertiser.id);
  } catch (err) {
    console.warn("[ADV_LANG_SAVE_WARN]", String(err));
  }
}

export interface AdvertiserWalletRecord {
  advertiser_id: string;
  available_balance: number;
  reserved_balance: number;
  total_deposited: number;
  total_spent: number;
  total_refunded: number;
  updated_at: string;
}

export type BotConversationState =
  | "idle"
  | "deposit_select_provider"
  | "deposit_select_asset"
  | "deposit_select_network"
  | "deposit_enter_amount"
  | "task_enter_title"
  | "task_enter_description"
  | "task_select_category"
  | "task_enter_url"
  | "task_enter_reward"
  | "task_enter_slots"
  | "task_enter_proof"
  | "task_confirm"
  | "submission_enter_reject_reason";

export interface BotSession {
  telegram_id: number;
  advertiser_id: string | null;
  state: BotConversationState;
  draft_data: Record<string, any>;
  expires_at: string;
}

export interface AdvertiserRuntimeConfig {
  platform_fee_percent: number;
  advertiser_referral_commission_percent: number;
  min_deposit_usd: number;
  max_deposit_usd: number;
  min_task_reward_usd: number;
  max_task_reward_usd: number;
  min_task_slots: number;
  max_task_slots: number;
  underpayment_tolerance_percent: number;
  auto_credit_overpayments: boolean;
  invoice_expiry_minutes: number;
  sla_auto_approve_hours: number;
  enable_nowpayments_deposit: boolean;
  enable_faucetpay_deposit: boolean;
  support_handle: string;
}

export const DEFAULT_ADVERTISER_CONFIG: AdvertiserRuntimeConfig = {
  platform_fee_percent: 5.0,
  advertiser_referral_commission_percent: 10.0,
  min_deposit_usd: 5.0,
  max_deposit_usd: 5000.0,
  min_task_reward_usd: 0.05,
  max_task_reward_usd: 50.0,
  min_task_slots: 10,
  max_task_slots: 10000,
  underpayment_tolerance_percent: 1.0,
  auto_credit_overpayments: true,
  invoice_expiry_minutes: 60,
  sla_auto_approve_hours: 72,
  enable_nowpayments_deposit: true,
  enable_faucetpay_deposit: true,
  support_handle: "@PayvoraSupport",
};

export function cleanSecret(name: string): string {
  return (Deno.env.get(name) || "").trim().replace(/^["']|["']$/g, "").trim();
}

export function verifyAdvertiserBotWebhookSecret(req: Request): { ok: boolean; status: number; reason: string } {
  const expected = cleanSecret("ADVERTISER_WEBHOOK_SECRET");
  if (!expected) {
    return { ok: false, status: 500, reason: "ADVERTISER_WEBHOOK_SECRET_NOT_SET" };
  }
  const incoming = (req.headers.get("x-telegram-bot-api-secret-token") || "").trim();
  if (!incoming || !constantTimeCompare(incoming, expected)) {
    return { ok: false, status: 401, reason: "INVALID_WEBHOOK_SECRET" };
  }
  return { ok: true, status: 200, reason: "OK" };
}

/**
 * Extracts verified sender ONLY from Telegram update.message.from / update.callback_query.from.
 * Never trusts user IDs supplied inside arbitrary text or callback payload fields.
 */
export function extractVerifiedTelegramSender(update: any): {
  sender: TelegramUpdateSender | null;
  chatId: number | null;
  updateType: "message" | "callback_query" | "unsupported";
} {
  if (update?.message && update.message.from) {
    const sender = update.message.from as TelegramUpdateSender;
    const chatId = Number(update.message.chat?.id ?? sender.id);
    if (!sender.id || typeof sender.id !== "number" || sender.id <= 0 || sender.is_bot) {
      return { sender: null, chatId: null, updateType: "message" };
    }
    // Only allow private chats for advertiser financial & campaign operations
    if (update.message.chat?.type && update.message.chat.type !== "private") {
      return { sender: null, chatId: null, updateType: "message" };
    }
    return { sender, chatId, updateType: "message" };
  }

  if (update?.callback_query && update.callback_query.from) {
    const sender = update.callback_query.from as TelegramUpdateSender;
    const chatId = Number(update.callback_query.message?.chat?.id ?? sender.id);
    if (!sender.id || typeof sender.id !== "number" || sender.id <= 0 || sender.is_bot) {
      return { sender: null, chatId: null, updateType: "callback_query" };
    }
    if (update.callback_query.message?.chat?.type && update.callback_query.message.chat.type !== "private") {
      return { sender: null, chatId: null, updateType: "callback_query" };
    }
    return { sender, chatId, updateType: "callback_query" };
  }

  return { sender: null, chatId: null, updateType: "unsupported" };
}

export async function claimTelegramUpdateIdempotency(
  supabaseAdmin: any,
  key: string,
  telegramId: number,
  updateType: string
): Promise<boolean> {
  try {
    const { error } = await supabaseAdmin
      .from("advertiser_telegram_updates")
      .insert({
        idempotency_key: key.slice(0, 128),
        telegram_id: telegramId,
        update_type: updateType,
      });

    if (error) {
      if ((error as any).code === "23505") {
        return false; // Duplicate update / callback
      }
      console.warn("[ADV_UPDATE_DEDUP_WARN]", error.message);
    }
    return true;
  } catch (err) {
    console.warn("[ADV_UPDATE_DEDUP_ERR]", String(err));
    return true;
  }
}

export async function syncAdvertiserAccount(
  supabaseAdmin: any,
  sender: TelegramUpdateSender,
  referrerTelegramId?: number | null
): Promise<{ advertiser: AdvertiserRecord; wallet: AdvertiserWalletRecord; isNew: boolean }> {
  const safeReferrerTgId =
    typeof referrerTelegramId === "number" &&
    Number.isFinite(referrerTelegramId) &&
    referrerTelegramId > 0 &&
    referrerTelegramId !== sender.id
      ? Math.floor(referrerTelegramId)
      : null;

  const { data, error } = await supabaseAdmin.rpc("register_or_sync_advertiser", {
    p_telegram_id: sender.id,
    p_username: sender.username || null,
    p_first_name: sender.first_name || null,
    p_last_name: sender.last_name || null,
    p_language_code: sender.language_code || null,
    p_referrer_telegram_id: safeReferrerTgId,
  });

  if (error || !data?.success) {
    throw new Error(error?.message || data?.error || "Failed to register advertiser account");
  }

  const rawWallet = data.wallet || {};
  return {
    isNew: Boolean(data.is_new),
    advertiser: data.advertiser as AdvertiserRecord,
    wallet: {
      advertiser_id: String(rawWallet.advertiser_id || data.advertiser.id),
      available_balance: Number(rawWallet.available_balance || 0),
      reserved_balance: Number(rawWallet.reserved_balance || 0),
      total_deposited: Number(rawWallet.total_deposited || 0),
      total_spent: Number(rawWallet.total_spent || 0),
      total_refunded: Number(rawWallet.total_refunded || 0),
      updated_at: String(rawWallet.updated_at || new Date().toISOString()),
    },
  };
}

export async function loadAdvertiserRuntimeConfig(supabaseAdmin: any): Promise<AdvertiserRuntimeConfig> {
  try {
    let rawCfg = await getCachedSetting(supabaseAdmin, "advertiser_config");
    if (rawCfg === null && typeof supabaseAdmin?.from === "function") {
      const { data } = await supabaseAdmin
        .from("app_settings")
        .select("value")
        .eq("key", "advertiser_config")
        .maybeSingle();
      rawCfg = data?.value ?? null;
    }

    if (rawCfg && typeof rawCfg === "object") {
      const v = rawCfg as Record<string, unknown>;
      const minTaskReward = Math.max(
        0.05,
        Number(v.min_task_reward_usd ?? DEFAULT_ADVERTISER_CONFIG.min_task_reward_usd)
      );
      const minTaskSlots = Math.max(
        10,
        Math.floor(Number(v.min_task_slots ?? DEFAULT_ADVERTISER_CONFIG.min_task_slots))
      );
      return {
        platform_fee_percent: Math.min(50, Math.max(0, Number(v.platform_fee_percent ?? DEFAULT_ADVERTISER_CONFIG.platform_fee_percent))),
        advertiser_referral_commission_percent: Math.min(
          50,
          Math.max(0, Number(v.advertiser_referral_commission_percent ?? DEFAULT_ADVERTISER_CONFIG.advertiser_referral_commission_percent))
        ),
        min_deposit_usd: Math.max(0.5, Number(v.min_deposit_usd ?? DEFAULT_ADVERTISER_CONFIG.min_deposit_usd)),
        max_deposit_usd: Math.max(10, Number(v.max_deposit_usd ?? DEFAULT_ADVERTISER_CONFIG.max_deposit_usd)),
        min_task_reward_usd: minTaskReward,
        max_task_reward_usd: Math.max(minTaskReward, Number(v.max_task_reward_usd ?? DEFAULT_ADVERTISER_CONFIG.max_task_reward_usd)),
        min_task_slots: minTaskSlots,
        max_task_slots: Math.max(minTaskSlots, Math.floor(Number(v.max_task_slots ?? DEFAULT_ADVERTISER_CONFIG.max_task_slots))),
        underpayment_tolerance_percent: Math.min(5, Math.max(0, Number(v.underpayment_tolerance_percent ?? DEFAULT_ADVERTISER_CONFIG.underpayment_tolerance_percent))),
        auto_credit_overpayments: v.auto_credit_overpayments !== false,
        invoice_expiry_minutes: Math.min(180, Math.max(15, Math.floor(Number(v.invoice_expiry_minutes ?? DEFAULT_ADVERTISER_CONFIG.invoice_expiry_minutes)))),
        sla_auto_approve_hours: Math.min(336, Math.max(24, Math.floor(Number(v.sla_auto_approve_hours ?? DEFAULT_ADVERTISER_CONFIG.sla_auto_approve_hours)))),
        enable_nowpayments_deposit: v.enable_nowpayments_deposit !== false,
        enable_faucetpay_deposit: v.enable_faucetpay_deposit !== false,
        support_handle: String(v.support_handle || DEFAULT_ADVERTISER_CONFIG.support_handle).slice(0, 64),
      };
    }
  } catch (err) {
    console.warn("[ADV_CONFIG_LOAD_WARN]", String(err));
  }
  return { ...DEFAULT_ADVERTISER_CONFIG };
}

export async function getBotSession(supabaseAdmin: any, telegramId: number, advertiserId: string): Promise<BotSession> {
  const { data } = await supabaseAdmin
    .from("advertiser_bot_sessions")
    .select("*")
    .eq("telegram_id", telegramId)
    .maybeSingle();

  if (!data) {
    return {
      telegram_id: telegramId,
      advertiser_id: advertiserId,
      state: "idle",
      draft_data: {},
      expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  const expiresMs = new Date(data.expires_at).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs < Date.now()) {
    await clearBotSession(supabaseAdmin, telegramId, advertiserId);
    return {
      telegram_id: telegramId,
      advertiser_id: advertiserId,
      state: "idle",
      draft_data: {},
      expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  return {
    telegram_id: telegramId,
    advertiser_id: data.advertiser_id || advertiserId,
    state: (data.state || "idle") as BotConversationState,
    draft_data: data.draft_data && typeof data.draft_data === "object" ? data.draft_data : {},
    expires_at: data.expires_at,
  };
}

export async function saveBotSession(
  supabaseAdmin: any,
  telegramId: number,
  advertiserId: string,
  state: BotConversationState,
  draftData: Record<string, any> = {},
  ttlMinutes = 30
): Promise<void> {
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  const { error } = await supabaseAdmin
    .from("advertiser_bot_sessions")
    .upsert(
      {
        telegram_id: telegramId,
        advertiser_id: advertiserId,
        state,
        draft_data: draftData,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "telegram_id" }
    );

  if (error) {
    console.warn("[ADV_SESSION_SAVE_WARN]", error.message);
  }
}

export async function clearBotSession(supabaseAdmin: any, telegramId: number, advertiserId: string): Promise<void> {
  await saveBotSession(supabaseAdmin, telegramId, advertiserId, "idle", {}, 30);
}
