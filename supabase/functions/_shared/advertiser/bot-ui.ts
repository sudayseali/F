// supabase/functions/_shared/advertiser/bot-ui.ts
// Pure Telegram Bot API messaging & inline keyboard helpers for the Advertiser Bot.
// STRICT RULE: ZERO `web_app` buttons or Mini App redirects anywhere.

import { formatCoinsAmount, formatUsdAmount } from "../validation.ts";
import { cleanSecret } from "./auth-and-state.ts";

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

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

export async function sendLoggedAdvertiserMessage(
  supabaseAdmin: any,
  params: {
    telegramId: number;
    advertiserId?: string | null;
    eventKey?: string;
    referenceId?: string | null;
    text: string;
    inlineKeyboard?: InlineButton[][];
    editMessageId?: number | null;
  }
): Promise<{ delivered: boolean; messageId?: number }> {
  const payload: Record<string, unknown> = {
    chat_id: params.telegramId,
    text: params.text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (params.inlineKeyboard && params.inlineKeyboard.length > 0) {
    payload.reply_markup = { inline_keyboard: params.inlineKeyboard };
  }

  let res = params.editMessageId
    ? await callAdvertiserTelegramApi("editMessageText", {
        ...payload,
        message_id: params.editMessageId,
      })
    : await callAdvertiserTelegramApi("sendMessage", payload);

  // If editMessageText fails (e.g., original message was a photo or too old), send a clean new message
  if (!res.ok && params.editMessageId) {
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

export function buildMainMenuKeyboard(): InlineButton[][] {
  return [
    [
      { text: "👤 My Account", callback_data: "menu:account" },
      { text: "💼 My Wallet", callback_data: "menu:wallet" },
    ],
    [
      { text: "💳 Deposit Funds", callback_data: "menu:deposit" },
      { text: "➕ Create Task", callback_data: "menu:create_task" },
    ],
    [
      { text: "📢 My Campaigns", callback_data: "menu:campaigns" },
      { text: "📋 My Tasks", callback_data: "menu:tasks" },
    ],
    [
      { text: "📝 Task Submissions", callback_data: "menu:submissions" },
      { text: "🧾 Transaction History", callback_data: "menu:history" },
    ],
    [{ text: "🆘 Help / Support", callback_data: "menu:help" }],
  ];
}
