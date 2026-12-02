import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { checkTelegramChannelMembership, getRequiredChannelConfig } from "../_shared/channel-check.ts";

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

function appendStartParamToUrl(baseUrl: string, startParam: string | null): string {
  if (!startParam) return baseUrl;
  try {
    const u = new URL(baseUrl);
    u.searchParams.set("start_param", startParam);
    return u.toString();
  } catch {
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}start_param=${encodeURIComponent(startParam)}`;
  }
}

function buildWelcomeMessage(appUrl: string, startParam: string | null = null) {
  const launchUrl = appendStartParamToUrl(appUrl, startParam);
  const welcomeMessage = [
    "🌟 <b>Welcome to Payvora!</b> 🌟",
    "",
    "A modern platform where you can complete simple tasks, surveys, and offers to earn real rewards.",
    "",
    "<b>What can you do?</b>",
    "✅ Complete daily tasks &amp; high-paying offerwalls.",
    "✅ Claim +10 PTS ($0.01) Daily Check-In every 24 hours.",
    "✅ Invite friends &amp; earn 10% lifetime commission.",
    "✅ Withdraw directly to USDT (TRC20 / BEP20) or TRX.",
    "",
    "👉 <b>Tap the button below to launch the App!</b>",
  ].join("\n");

  return {
    text: welcomeMessage,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: "🚀 Start Now (Open App)",
            web_app: { url: launchUrl },
          },
        ],
        [
          {
            text: "📢 Official Channel",
            url: getRequiredChannelConfig().channelUrl,
          },
          {
            text: "ℹ️ Help",
            callback_data: "help",
          },
        ],
      ],
    },
  };
}

function buildJoinGateMessage(channelUsername: string, channelUrl: string, startParam: string | null = null) {
  const safeHandle = escapeHtml(channelUsername);
  const verifyCallbackData = startParam
    ? `verify_channel_join:${startParam}`.slice(0, 64)
    : "verify_channel_join";
  return {
    text: [
      "🔒 <b>Join Required Before Starting</b>",
      "",
      "Welcome to <b>Payvora</b>! To protect our community and receive updates, gift drops, and payout proofs, please join our official Telegram channel first:",
      "",
      `📢 Channel: <b>${safeHandle}</b>`,
      "",
      "1️⃣ Tap <b>Join Channel</b> below",
      "2️⃣ Come back and tap <b>I Joined — Verify</b>",
    ].join("\n"),
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: `📢 Join ${channelUsername}`,
            url: channelUrl,
          },
        ],
        [
          {
            text: "✅ I Joined — Verify",
            callback_data: verifyCallbackData,
          },
        ],
      ],
    },
  };
}

serve(async (req) => {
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
    const update = await req.json();
    console.log("Received Telegram update:", update?.update_id ?? "unknown");

    const appUrl = getSafeAppUrl();

    if (update.message && update.message.text) {
      const chatId = update.message.chat.id;
      const fromUserId = update.message.from?.id;
      const text = String(update.message.text).trim();

      if (text.startsWith("/start")) {
        const startParam = extractStartParam(text);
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
              ...buildJoinGateMessage(membership.channelUsername, membership.channelUrl, startParam),
            });
          } else {
            await callTelegramApi("sendMessage", {
              chat_id: chatId,
              ...buildWelcomeMessage(appUrl, startParam),
            });
          }
        }
      } else if (text.startsWith("/help")) {
        const supportUrl = `${appUrl.replace(/\/$/, "")}/support`;
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: "Need assistance with tasks, offerwalls, or withdrawals? Open Payvora Help & Support below to send a private message directly to our Admin team.",
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "💬 Message Admin Support",
                  web_app: { url: supportUrl },
                },
              ],
            ],
          },
        });
      }
    } else if (update.callback_query) {
      const callbackQuery = update.callback_query;
      const chatId = callbackQuery.message?.chat?.id;
      const messageId = callbackQuery.message?.message_id;
      const fromUserId = callbackQuery.from?.id;
      const cbData = String(callbackQuery.data || "");

      if ((cbData === "verify_channel_join" || cbData.startsWith("verify_channel_join:")) && BOT_TOKEN && fromUserId) {
        const rawParam = cbData.startsWith("verify_channel_join:")
          ? cbData.slice("verify_channel_join:".length).trim()
          : "";
        const startParam = /^[A-Za-z0-9_-]{1,40}$/.test(rawParam) ? rawParam : null;
        const membership = await checkTelegramChannelMembership(BOT_TOKEN, fromUserId);

        if (membership.ok && membership.isMember) {
          await callTelegramApi("answerCallbackQuery", {
            callback_query_id: callbackQuery.id,
            text: "✅ Verified! Welcome to Payvora.",
            show_alert: false,
          });

          const welcomePayload = buildWelcomeMessage(appUrl, startParam);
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
            : `You have not joined ${membership.channelUsername} yet. Please join first, then tap Verify.`;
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
        const supportUrl = `${appUrl.replace(/\/$/, "")}/support`;
        const helpMessage =
          "Open Payvora Help & Support below to send a private message directly to our Admin team.";
        if (BOT_TOKEN && chatId) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            text: helpMessage,
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: "💬 Message Admin Support",
                    web_app: { url: supportUrl },
                  },
                ],
              ],
            },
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
