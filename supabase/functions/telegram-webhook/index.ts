import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { checkTelegramChannelMembership, getRequiredChannelConfig } from "../_shared/channel-check.ts";
import {
  BotLang,
  buildLanguagePickerRows,
  getBotLanguageMeta,
  isSupportedBotLang,
  resolveBotLanguage,
  WORKER_BOT_TEXTS,
} from "../_shared/bot-i18n.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { tryGetSupabaseAdmin } from "../_shared/supabase-admin.ts";

const RAW_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const BOT_TOKEN = RAW_BOT_TOKEN.trim().replace(/^["']|["']$/g, "").trim();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function getSafeAppUrl(): string {
  const raw = (Deno.env.get("FRONTEND_URL") || "https://payvora-tan.vercel.app/").trim().replace(/^["']|["']$/g, "").trim();
  if (raw.startsWith("https://")) {
    return raw;
  }
  return "https://payvora-tan.vercel.app/";
}

function getSupabaseRestCreds(): { url: string; key: string } | null {
  const url = (Deno.env.get("SUPABASE_URL") || "").trim().replace(/\/$/, "");
  const key = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  if (!url || !key) return null;
  return { url, key };
}

async function fetchWorkerPreferredLanguage(telegramId?: number): Promise<BotLang | null> {
  if (!telegramId) return null;
  const creds = getSupabaseRestCreds();
  if (!creds) return null;
  try {
    const res = await fetch(
      `${creds.url}/rest/v1/users?telegram_id=eq.${Math.floor(telegramId)}&select=preferred_language&limit=1`,
      {
        headers: {
          apikey: creds.key,
          Authorization: `Bearer ${creds.key}`,
        },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return null;
    const rows = await res.json().catch(() => null);
    const saved = Array.isArray(rows) ? rows[0]?.preferred_language : null;
    return isSupportedBotLang(saved) ? saved : null;
  } catch {
    return null;
  }
}

async function saveWorkerPreferredLanguage(telegramId: number, lang: BotLang): Promise<void> {
  const creds = getSupabaseRestCreds();
  if (!creds) return;
  try {
    const res = await fetch(`${creds.url}/rest/v1/users?telegram_id=eq.${Math.floor(telegramId)}`, {
      method: "PATCH",
      headers: {
        apikey: creds.key,
        Authorization: `Bearer ${creds.key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        preferred_language: lang,
      }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn("[WORKER_LANG_SAVE_WARN]", res.status, errText.slice(0, 160));
    }
  } catch (err) {
    console.warn("[WORKER_LANG_SAVE_ERR]", String(err));
  }
}

async function resolveWorkerLang(fromUser?: { id?: number; language_code?: string }): Promise<BotLang> {
  const saved = await fetchWorkerPreferredLanguage(fromUser?.id);
  if (saved) return saved;
  return resolveBotLanguage(fromUser?.language_code);
}

async function callTelegramApi(method: string, body: Record<string, unknown>) {
  if (!BOT_TOKEN) {
    console.error(`[TELEGRAM_API_SKIPPED] ${method}: TELEGRAM_BOT_TOKEN is missing`);
    return null;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      console.error(`[TELEGRAM_API_ERROR] ${method} (${res.status}):`, JSON.stringify(json));
    }
    return json;
  } catch (err: any) {
    console.error(`[TELEGRAM_API_EXCEPTION] ${method}:`, err?.message || err);
    return null;
  }
}

function extractStartParam(text: string): string | null {
  const match = text.trim().match(/^\/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]{1,40})/i);
  return match ? match[1] : null;
}

function appendLaunchParams(
  baseUrl: string,
  params: { startParam?: string | null; lang?: BotLang | null }
): string {
  try {
    const u = new URL(baseUrl);
    if (params.startParam) {
      u.searchParams.set("start_param", params.startParam);
    }
    if (params.lang) {
      u.searchParams.set("lang", params.lang);
    }
    return u.toString();
  } catch {
    const pairs: string[] = [];
    if (params.startParam) pairs.push(`start_param=${encodeURIComponent(params.startParam)}`);
    if (params.lang) pairs.push(`lang=${encodeURIComponent(params.lang)}`);
    if (pairs.length === 0) return baseUrl;
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}${pairs.join("&")}`;
  }
}

function sanitizeStartParam(raw: string | undefined | null): string | null {
  const s = String(raw || "").trim();
  return /^[A-Za-z0-9_-]{1,40}$/.test(s) ? s : null;
}

function parseReferrerTelegramId(startParam: string | null | undefined): number | null {
  if (!startParam) return null;
  const match = String(startParam).trim().match(/^ref_(\d{1,20})$/i);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function savePendingBotReferral(telegramId: number, startParam: string | null): Promise<void> {
  const referrerTgId = parseReferrerTelegramId(startParam);
  if (!referrerTgId || referrerTgId === telegramId || !startParam) return;
  const creds = getSupabaseRestCreds();
  if (!creds) return;
  try {
    await fetch(`${creds.url}/rest/v1/pending_bot_referrals`, {
      method: "POST",
      headers: {
        apikey: creds.key,
        Authorization: `Bearer ${creds.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=minimal",
      },
      body: JSON.stringify({
        telegram_id: Math.floor(telegramId),
        referrer_telegram_id: referrerTgId,
        start_param: startParam,
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Non-fatal: DB table might not be migrated yet or tests may mock fetch
  }
}

async function fetchPendingBotReferral(telegramId?: number): Promise<string | null> {
  if (!telegramId) return null;
  const creds = getSupabaseRestCreds();
  if (!creds) return null;
  try {
    const res = await fetch(
      `${creds.url}/rest/v1/pending_bot_referrals?telegram_id=eq.${Math.floor(telegramId)}&select=start_param&limit=1`,
      {
        headers: {
          apikey: creds.key,
          Authorization: `Bearer ${creds.key}`,
        },
        signal: AbortSignal.timeout(2000),
      }
    );
    if (!res.ok) return null;
    const rows = await res.json().catch(() => null);
    const saved = Array.isArray(rows) ? rows[0]?.start_param : null;
    return sanitizeStartParam(saved);
  } catch {
    return null;
  }
}

export function buildWelcomeMessage(
  appUrl: string,
  startParam: string | null = null,
  lang: BotLang = "en"
) {
  const t = WORKER_BOT_TEXTS[lang] || WORKER_BOT_TEXTS.en;
  const launchUrl = appendLaunchParams(appUrl, { startParam, lang });
  const welcomeMessage = [
    t.welcomeTitle,
    "",
    t.welcomeSubtitle,
    "",
    t.whatYouCanDo,
    t.featureTasks,
    t.featureCheckin,
    t.featureReferral,
    t.featureWithdraw,
    "",
    t.welcomeCta,
  ].join("\n");

  const langCtx = startParam ? `w_${startParam}` : "w";

  return {
    text: welcomeMessage,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: t.btnStartApp,
            web_app: { url: launchUrl },
          },
        ],
        [
          {
            text: t.btnOfficialChannel,
            url: getRequiredChannelConfig().channelUrl,
          },
          {
            text: t.btnHelp,
            callback_data: "help",
          },
        ],
        [
          {
            text: t.btnLanguage,
            callback_data: `lang:menu:${langCtx}`.slice(0, 64),
          },
        ],
      ],
    },
  };
}

export function buildJoinGateMessage(
  channelUsername: string,
  channelUrl: string,
  startParam: string | null = null,
  lang: BotLang = "en"
) {
  const t = WORKER_BOT_TEXTS[lang] || WORKER_BOT_TEXTS.en;
  const safeHandle = escapeHtml(channelUsername);
  const verifyCallbackData = startParam
    ? `verify_channel_join:${startParam}`.slice(0, 64)
    : "verify_channel_join";
  const langCtx = startParam ? `g_${startParam}` : "g";

  return {
    text: [
      t.joinTitle,
      "",
      t.joinBody,
      "",
      `${t.joinChannelLabel} <b>${safeHandle}</b>`,
      "",
      t.joinStep1,
      t.joinStep2,
    ].join("\n"),
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: t.btnJoinChannel(channelUsername),
            url: channelUrl,
          },
        ],
        [
          {
            text: t.btnVerifyJoin,
            callback_data: verifyCallbackData,
          },
        ],
        [
          {
            text: t.btnLanguage,
            callback_data: `lang:menu:${langCtx}`.slice(0, 64),
          },
        ],
      ],
    },
  };
}

export function buildHelpMessagePayload(appUrl: string, lang: BotLang = "en") {
  const t = WORKER_BOT_TEXTS[lang] || WORKER_BOT_TEXTS.en;
  const supportUrl = appendLaunchParams(`${appUrl.replace(/\/$/, "")}/support`, { lang });
  return {
    text: t.helpMessage,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: t.btnMessageSupport,
            web_app: { url: supportUrl },
          },
        ],
        [
          {
            text: t.btnLanguage,
            callback_data: "lang:menu:h",
          },
        ],
      ],
    },
  };
}

export function buildWorkerLanguageMenuPayload(lang: BotLang = "en", ctxSuffix = "w") {
  const t = WORKER_BOT_TEXTS[lang] || WORKER_BOT_TEXTS.en;
  const meta = getBotLanguageMeta(lang);
  const pickerRows = buildLanguagePickerRows("lang:set", lang, ctxSuffix);
  const backCallback = ctxSuffix === "h" ? "help" : ctxSuffix.startsWith("g") ? `back:g:${ctxSuffix.slice(2)}` : `back:w:${ctxSuffix.slice(2)}`;

  return {
    text: `${t.langMenuTitle}\n\n${t.langMenuBody(`${meta.flag} ${meta.nativeLabel}`)}`,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        ...pickerRows,
        [{ text: t.btnBack, callback_data: backCallback.slice(0, 64) }],
      ],
    },
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  // Fail-closed: Enforce Telegram Webhook secret token in constant time
  const webhookSecret = (Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "").trim().replace(/^["']|["']$/g, "").trim();
  if (!webhookSecret) {
    console.error("[TELEGRAM_WEBHOOK_MISCONFIG] TELEGRAM_WEBHOOK_SECRET is not set");
    return new Response("Server Misconfiguration", { status: 500 });
  }

  const incomingSecret = (req.headers.get("x-telegram-bot-api-secret-token") || "").trim();
  if (!incomingSecret || !constantTimeCompare(incomingSecret, webhookSecret)) {
    console.warn(`[TELEGRAM_WEBHOOK_UNAUTHORIZED] secret_header_present=${Boolean(incomingSecret)}`);
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const clientIp = getClientIp(req);
    const supabaseAdmin = tryGetSupabaseAdmin();
    if (supabaseAdmin) {
      const ipRate = await checkDistributedRateLimit(supabaseAdmin, `tg_wh_ip_${clientIp}`, 180, 60);
      if (!ipRate.allowed) {
        return new Response("Rate limit exceeded", { status: 429 });
      }
    }

    const update = await req.json();
    console.log("Received Telegram update:", update?.update_id ?? "unknown");

    const senderId =
      update?.message?.from?.id ??
      update?.callback_query?.from?.id ??
      null;

    if (supabaseAdmin && typeof senderId === "number" && senderId > 0) {
      const userRate = await checkDistributedRateLimit(supabaseAdmin, `tg_wh_usr_${Math.floor(senderId)}`, 45, 60);
      if (!userRate.allowed) {
        return new Response(JSON.stringify({ ok: true, rate_limited: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // Deduplicate Telegram retries by update_id
    if (supabaseAdmin && typeof update?.update_id === "number") {
      try {
        const { error: dedupErr } = await supabaseAdmin
          .from("telegram_bot_updates")
          .insert({
            update_id: Math.floor(update.update_id),
            bot_key: "worker",
            telegram_id: typeof senderId === "number" ? Math.floor(senderId) : null,
          });
        if (dedupErr && (dedupErr as any).code === "23505") {
          return new Response(JSON.stringify({ ok: true, duplicate: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      } catch {
        // Ignore gracefully if migration 20260617000000 is not applied yet
      }
    }

    const appUrl = getSafeAppUrl();

    if (update.message && update.message.text) {
      if (update.message.chat?.type && update.message.chat.type !== "private") {
        return new Response(JSON.stringify({ ok: true, ignored: "non_private_chat" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      const chatId = update.message.chat.id;
      const fromUser = update.message.from;
      const fromUserId = fromUser?.id;
      const text = String(update.message.text).trim();
      const parts = text.split(/\s+/);
      const cmd = parts[0].toLowerCase().split("@")[0];
      const lang = await resolveWorkerLang(fromUser);

      if (cmd === "/start") {
        const rawStartParam = extractStartParam(text);
        if (fromUserId && rawStartParam) {
          await savePendingBotReferral(fromUserId, rawStartParam);
        }
        const startParam = rawStartParam || (fromUserId ? await fetchPendingBotReferral(fromUserId) : null);

        if (!BOT_TOKEN) {
          console.error("TELEGRAM_BOT_TOKEN is not set in environment variables");
        } else if (fromUserId) {
          const membership = await checkTelegramChannelMembership(BOT_TOKEN, fromUserId);

          if (!membership.ok) {
            console.warn("[TELEGRAM_WEBHOOK_CHANNEL_CHECK_WARN]", membership.errorCode, membership.errorMessage);
          }

          if (!membership.isMember) {
            await callTelegramApi("sendMessage", {
              chat_id: chatId,
              ...buildJoinGateMessage(membership.channelUsername, membership.channelUrl, startParam, lang),
            });
          } else {
            await callTelegramApi("sendMessage", {
              chat_id: chatId,
              ...buildWelcomeMessage(appUrl, startParam, lang),
            });
          }
        }
      } else if (cmd === "/language" || cmd === "/lang") {
        const requested = parts[1];
        const pendingStartParam = fromUserId ? await fetchPendingBotReferral(fromUserId) : null;
        if (requested && isSupportedBotLang(requested) && fromUserId) {
          const newLang = resolveBotLanguage(requested);
          await saveWorkerPreferredLanguage(fromUserId, newLang);
          const meta = getBotLanguageMeta(newLang);
          const tNew = WORKER_BOT_TEXTS[newLang];
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            text: tNew.langUpdatedToast(`${meta.flag} ${meta.nativeLabel}`),
          });
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            ...buildWelcomeMessage(appUrl, pendingStartParam, newLang),
          });
        } else {
          const langCtx = pendingStartParam ? `w_${pendingStartParam}` : "w";
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            ...buildWorkerLanguageMenuPayload(lang, langCtx),
          });
        }
      } else if (cmd === "/help") {
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          ...buildHelpMessagePayload(appUrl, lang),
        });
      }
    } else if (update.callback_query) {
      const callbackQuery = update.callback_query;
      const chatId = callbackQuery.message?.chat?.id;
      const messageId = callbackQuery.message?.message_id;
      const fromUser = callbackQuery.from;
      const fromUserId = fromUser?.id;
      const cbData = String(callbackQuery.data || "");
      const lang = await resolveWorkerLang(fromUser);
      const t = WORKER_BOT_TEXTS[lang];

      if ((cbData === "verify_channel_join" || cbData.startsWith("verify_channel_join:")) && BOT_TOKEN && fromUserId) {
        const rawParam = cbData.startsWith("verify_channel_join:")
          ? cbData.slice("verify_channel_join:".length).trim()
          : "";
        const startParam = sanitizeStartParam(rawParam) || (await fetchPendingBotReferral(fromUserId));
        const membership = await checkTelegramChannelMembership(BOT_TOKEN, fromUserId);

        if (membership.ok && membership.isMember) {
          await callTelegramApi("answerCallbackQuery", {
            callback_query_id: callbackQuery.id,
            text: t.verifiedToast,
            show_alert: false,
          });

          const welcomePayload = buildWelcomeMessage(appUrl, startParam, lang);
          if (chatId && messageId) {
            await callTelegramApi("editMessageText", {
              chat_id: chatId,
              message_id: messageId,
              ...welcomePayload,
            });
          } else if (chatId) {
            await callTelegramApi("sendMessage", {
              chat_id: chatId,
              ...welcomePayload,
            });
          }
        } else {
          const alertText = membership.errorMessage
            ? membership.errorMessage
            : t.notJoinedAlert(membership.channelUsername);
          await callTelegramApi("answerCallbackQuery", {
            callback_query_id: callbackQuery.id,
            text: alertText.slice(0, 190),
            show_alert: true,
          });
        }
      } else if (cbData === "help") {
        await callTelegramApi("answerCallbackQuery", {
          callback_query_id: callbackQuery.id,
        });
        if (BOT_TOKEN && chatId) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            ...buildHelpMessagePayload(appUrl, lang),
          });
        }
      } else if (cbData.startsWith("lang:menu")) {
        await callTelegramApi("answerCallbackQuery", {
          callback_query_id: callbackQuery.id,
        });
        const ctxSuffix = cbData.startsWith("lang:menu:") ? cbData.slice("lang:menu:".length) : "w";
        const menuPayload = buildWorkerLanguageMenuPayload(lang, ctxSuffix || "w");
        if (BOT_TOKEN && chatId && messageId) {
          await callTelegramApi("editMessageText", {
            chat_id: chatId,
            message_id: messageId,
            ...menuPayload,
          });
        } else if (BOT_TOKEN && chatId) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            ...menuPayload,
          });
        }
      } else if (cbData.startsWith("lang:set:") && fromUserId) {
        const rest = cbData.slice("lang:set:".length);
        const firstColon = rest.indexOf(":");
        const rawCode = firstColon >= 0 ? rest.slice(0, firstColon) : rest;
        const ctxSuffix = firstColon >= 0 ? rest.slice(firstColon + 1) : "w";
        const newLang: BotLang = isSupportedBotLang(rawCode) ? rawCode : "en";

        await saveWorkerPreferredLanguage(fromUserId, newLang);
        const tNew = WORKER_BOT_TEXTS[newLang];
        const meta = getBotLanguageMeta(newLang);

        await callTelegramApi("answerCallbackQuery", {
          callback_query_id: callbackQuery.id,
          text: tNew.langUpdatedToast(`${meta.flag} ${meta.nativeLabel}`),
          show_alert: false,
        });

        let payload: Record<string, unknown>;
        if (ctxSuffix === "h") {
          payload = buildHelpMessagePayload(appUrl, newLang);
        } else if (ctxSuffix.startsWith("g")) {
          const sp = sanitizeStartParam(ctxSuffix.slice(2)) || (await fetchPendingBotReferral(fromUserId));
          const chCfg = getRequiredChannelConfig();
          payload = buildJoinGateMessage(chCfg.channelUsername, chCfg.channelUrl, sp, newLang);
        } else {
          const sp = sanitizeStartParam(ctxSuffix.slice(2)) || (await fetchPendingBotReferral(fromUserId));
          payload = buildWelcomeMessage(appUrl, sp, newLang);
        }

        if (BOT_TOKEN && chatId && messageId) {
          await callTelegramApi("editMessageText", {
            chat_id: chatId,
            message_id: messageId,
            ...payload,
          });
        } else if (BOT_TOKEN && chatId) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            ...payload,
          });
        }
      } else if (cbData.startsWith("back:") && chatId) {
        await callTelegramApi("answerCallbackQuery", {
          callback_query_id: callbackQuery.id,
        });
        const mode = cbData.slice("back:".length);
        let payload: Record<string, unknown>;
        if (mode.startsWith("g:")) {
          const sp = sanitizeStartParam(mode.slice(2));
          const chCfg = getRequiredChannelConfig();
          payload = buildJoinGateMessage(chCfg.channelUsername, chCfg.channelUrl, sp, lang);
        } else {
          const sp = sanitizeStartParam(mode.slice(2));
          payload = buildWelcomeMessage(appUrl, sp, lang);
        }
        if (BOT_TOKEN && messageId) {
          await callTelegramApi("editMessageText", {
            chat_id: chatId,
            message_id: messageId,
            ...payload,
          });
        }
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error processing request:", error?.message || error);
    return new Response(JSON.stringify({ error: "Webhook processing failed" }), { status: 500 });
  }
});
