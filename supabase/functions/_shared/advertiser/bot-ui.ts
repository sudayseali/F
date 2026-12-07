// supabase/functions/_shared/advertiser/bot-ui.ts
// Pure Telegram Bot API messaging & keyboard helpers for the Advertiser Bot.
// STRICT RULE: ZERO `web_app` buttons or Mini App redirects anywhere.

import { formatCoinsAmount, formatUsdAmount } from "../validation.ts";
import { cleanSecret } from "./auth-and-state.ts";

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface ReplyKeyboardButton {
  text: string;
}

export interface ReplyKeyboardMarkup {
  keyboard: ReplyKeyboardButton[][];
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
  is_persistent?: boolean;
  input_field_placeholder?: string;
}

export const MAIN_MENU_BUTTONS = {
  ACCOUNT: "👤 My Account",
  WALLET: "💼 My Wallet",
  DEPOSIT: "💳 Deposit Funds",
  CREATE_TASK: "➕ Create Task",
  CAMPAIGNS: "📢 My Campaigns",
  TASKS: "📋 My Tasks",
  SUBMISSIONS: "📝 Task Submissions",
  HISTORY: "🧾 Transaction History",
  HELP: "🆘 Help / Support",
} as const;

export function getAdvertiserBotToken(): string {
  return cleanSecret("ADVERTISER_BOT_TOKEN");
}

export function escapeHtml(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatMoneyWithCoins(usdAmount: unknown): string {
  const num = Number(usdAmount ?? 0);
  return `$${formatUsdAmount(num, 4)} (${formatCoinsAmount(num)})`;
}

export async function callAdvertiserTelegramApi(
  method: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; result?: any; description?: string; errorCode?: number }> {
  const token = getAdvertiserBotToken();
  if (!token) {
    console.error(`[ADVERTISER_BOT_TOKEN_MISSING] ${method}`);
    return { ok: false, description: "ADVERTISER_BOT_TOKEN not configured" };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        description: json?.description || `HTTP ${res.status}`,
        errorCode: json?.error_code || res.status,
      };
    }
    return { ok: true, result: json.result };
  } catch (err: any) {
    return { ok: false, description: err?.message || "Network exception" };
  }
}

export async function callAdvertiserTelegramMultipartApi(
  method: string,
  formData: FormData
): Promise<{ ok: boolean; result?: any; description?: string; errorCode?: number }> {
  const token = getAdvertiserBotToken();
  if (!token) {
    console.error(`[ADVERTISER_BOT_TOKEN_MISSING] ${method}`);
    return { ok: false, description: "ADVERTISER_BOT_TOKEN not configured" };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        description: json?.description || `HTTP ${res.status}`,
        errorCode: json?.error_code || res.status,
      };
    }
    return { ok: true, result: json.result };
  } catch (err: any) {
    return { ok: false, description: err?.message || "Network exception" };
  }
}

export async function sendLoggedAdvertiserMessage(
  supabaseAdmin: any,
  params: {
    telegramId: number;
    advertiserId?: string | null;
    eventKey?: string;
    referenceId?: string | null;
    text: string;
    inlineKeyboard?: InlineButton[][];
    replyKeyboard?: ReplyKeyboardMarkup;
    editMessageId?: number | null;
  }
): Promise<{ delivered: boolean; messageId?: number }> {
  const payload: Record<string, unknown> = {
    chat_id: params.telegramId,
    text: params.text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (params.replyKeyboard) {
    payload.reply_markup = params.replyKeyboard;
  } else if (params.inlineKeyboard && params.inlineKeyboard.length > 0) {
    payload.reply_markup = { inline_keyboard: params.inlineKeyboard };
  }

  // Telegram Bot API accepts ReplyKeyboardMarkup only on sendMessage, never editMessageText.
  const canEdit = Boolean(params.editMessageId) && !params.replyKeyboard;

  let res = canEdit
    ? await callAdvertiserTelegramApi("editMessageText", {
        ...payload,
        message_id: params.editMessageId,
      })
    : await callAdvertiserTelegramApi("sendMessage", payload);

  // If editMessageText fails (e.g., original message was a photo or too old), send a clean new message
  if (!res.ok && canEdit) {
    res = await callAdvertiserTelegramApi("sendMessage", payload);
  }

  const msgId = res.result?.message_id ? Number(res.result.message_id) : undefined;

  if (params.advertiserId && params.eventKey) {
    try {
      await supabaseAdmin.from("advertiser_notifications").insert({
        advertiser_id: params.advertiserId,
        event_key: params.eventKey,
        reference_id: params.referenceId || null,
        message_preview: params.text.replace(/<[^>]+>/g, "").slice(0, 300),
        delivered: res.ok,
        telegram_message_id: msgId || null,
        error_message: res.ok ? null : (res.description || "Delivery failed").slice(0, 250),
      });
    } catch {
      // Non-blocking audit record
    }
  }

  return { delivered: res.ok, messageId: msgId };
}

export async function sendLoggedAdvertiserPhoto(
  supabaseAdmin: any,
  params: {
    telegramId: number;
    advertiserId?: string | null;
    eventKey?: string;
    referenceId?: string | null;
    photoUrl: string;
    caption: string;
    inlineKeyboard?: InlineButton[][];
  }
): Promise<{ delivered: boolean; messageId?: number }> {
  const payload: Record<string, unknown> = {
    chat_id: params.telegramId,
    photo: params.photoUrl,
    caption: params.caption.slice(0, 1024),
    parse_mode: "HTML",
  };
  if (params.inlineKeyboard && params.inlineKeyboard.length > 0) {
    payload.reply_markup = { inline_keyboard: params.inlineKeyboard };
  }

  const photoRes = await callAdvertiserTelegramApi("sendPhoto", payload);
  if (photoRes.ok) {
    const msgId = photoRes.result?.message_id ? Number(photoRes.result.message_id) : undefined;
    if (params.advertiserId && params.eventKey) {
      try {
        await supabaseAdmin.from("advertiser_notifications").insert({
          advertiser_id: params.advertiserId,
          event_key: params.eventKey,
          reference_id: params.referenceId || null,
          message_preview: params.caption.replace(/<[^>]+>/g, "").slice(0, 300),
          delivered: true,
          telegram_message_id: msgId || null,
        });
      } catch {
        // non-blocking
      }
    }
    return { delivered: true, messageId: msgId };
  }

  // Fallback to HTML text message with direct signed screenshot link if Telegram rejects photo URL fetch
  return await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: params.telegramId,
    advertiserId: params.advertiserId,
    eventKey: params.eventKey,
    referenceId: params.referenceId,
    text: `${params.caption}\n\n🖼 <a href="${escapeHtml(params.photoUrl)}">Open Proof Screenshot</a>`,
    inlineKeyboard: params.inlineKeyboard,
  });
}

export async function sendLoggedAdvertiserQrPhoto(
  supabaseAdmin: any,
  params: {
    telegramId: number;
    advertiserId?: string | null;
    eventKey?: string;
    referenceId?: string | null;
    pngBytes: Uint8Array | null;
    filename?: string;
    caption: string;
    inlineKeyboard?: InlineButton[][];
    editMessageId?: number | null;
  }
): Promise<{ delivered: boolean; messageId?: number }> {
  if (params.pngBytes && params.pngBytes.byteLength > 0) {
    const formData = new FormData();
    formData.append("chat_id", String(params.telegramId));
    formData.append(
      "photo",
      new Blob([new Uint8Array(params.pngBytes)], { type: "image/png" }),
      params.filename || "deposit-qr.png"
    );
    formData.append("caption", params.caption.slice(0, 1024));
    formData.append("parse_mode", "HTML");
    if (params.inlineKeyboard && params.inlineKeyboard.length > 0) {
      formData.append("reply_markup", JSON.stringify({ inline_keyboard: params.inlineKeyboard }));
    }

    const photoRes = await callAdvertiserTelegramMultipartApi("sendPhoto", formData);
    if (photoRes.ok) {
      const msgId = photoRes.result?.message_id ? Number(photoRes.result.message_id) : undefined;
      if (params.advertiserId && params.eventKey) {
        try {
          await supabaseAdmin.from("advertiser_notifications").insert({
            advertiser_id: params.advertiserId,
            event_key: params.eventKey,
            reference_id: params.referenceId || null,
            message_preview: params.caption.replace(/<[^>]+>/g, "").slice(0, 300),
            delivered: true,
            telegram_message_id: msgId || null,
          });
        } catch {
          // Non-blocking audit record
        }
      }
      if (params.editMessageId) {
        await callAdvertiserTelegramApi("deleteMessage", {
          chat_id: params.telegramId,
          message_id: params.editMessageId,
        }).catch(() => {});
      }
      return { delivered: true, messageId: msgId };
    }
  }

  // Fallback to clean HTML text invoice if QR upload failed or exceeded bounds
  return await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: params.telegramId,
    advertiserId: params.advertiserId,
    eventKey: params.eventKey,
    referenceId: params.referenceId,
    text: params.caption,
    inlineKeyboard: params.inlineKeyboard,
    editMessageId: params.editMessageId,
  });
}

export function buildMainMenuReplyKeyboard(): ReplyKeyboardMarkup {
  return {
    keyboard: [
      [{ text: MAIN_MENU_BUTTONS.ACCOUNT }, { text: MAIN_MENU_BUTTONS.WALLET }],
      [{ text: MAIN_MENU_BUTTONS.DEPOSIT }, { text: MAIN_MENU_BUTTONS.CREATE_TASK }],
      [{ text: MAIN_MENU_BUTTONS.CAMPAIGNS }, { text: MAIN_MENU_BUTTONS.TASKS }],
      [{ text: MAIN_MENU_BUTTONS.SUBMISSIONS }, { text: MAIN_MENU_BUTTONS.HISTORY }],
      [{ text: MAIN_MENU_BUTTONS.HELP }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}
