// supabase/functions/advertiser-bot-webhook/index.ts
// Payvora Advertiser Telegram Bot Webhook (PURE TELEGRAM BOT ONLY — NO MINI APP)
// Security:
//   - Verifies X-Telegram-Bot-Api-Secret-Token against ADVERTISER_WEBHOOK_SECRET in constant time
//   - Extracts authenticated sender strictly from Telegram update `.from.id` (private chats only)
//   - Deduplicates Telegram update_id & rapid callback clicks via DB idempotency guard
//   - Enforces distributed per-IP and per-user rate limits

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import {
  claimTelegramUpdateIdempotency,
  extractVerifiedTelegramSender,
  loadAdvertiserRuntimeConfig,
  resolveAdvertiserLang,
  syncAdvertiserAccount,
  verifyAdvertiserBotWebhookSecret,
} from "../_shared/advertiser/auth-and-state.ts";
import { handleAdvertiserCallback, handleAdvertiserMessage } from "../_shared/advertiser/bot-handlers.ts";

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) throw new Error("Missing Supabase configuration");
  return createClient(url, key);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const secretCheck = verifyAdvertiserBotWebhookSecret(req);
  if (!secretCheck.ok) {
    return new Response(secretCheck.reason, { status: secretCheck.status });
  }

  let supabaseAdmin: any;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch {
    return new Response("Server Misconfiguration", { status: 500 });
  }

  const clientIp = getClientIp(req);
  const ipRate = await checkDistributedRateLimit(supabaseAdmin, `adv_bot_ip_${clientIp}`, 180, 60);
  if (!ipRate.allowed) {
    return new Response("Rate limit exceeded", { status: 429 });
  }

  let update: any;
  try {
    update = await req.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  const { sender, chatId, updateType } = extractVerifiedTelegramSender(update);
  if (!sender || !chatId || updateType === "unsupported") {
    // Acknowledge non-private or unsupported Telegram service updates without processing
    return new Response(JSON.stringify({ ok: true, ignored: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const userRate = await checkDistributedRateLimit(supabaseAdmin, `adv_bot_tg_${sender.id}`, 45, 60);
  if (!userRate.allowed) {
    return new Response(JSON.stringify({ ok: true, rate_limited: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Deduplicate Telegram retries by update_id
  if (typeof update?.update_id === "number") {
    const claimed = await claimTelegramUpdateIdempotency(
      supabaseAdmin,
      `upd_${update.update_id}`,
      sender.id,
      updateType
    );
    if (!claimed) {
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  try {
    const rawMsgText = updateType === "message" && update.message?.text ? String(update.message.text).trim() : "";
    const startRefMatch = rawMsgText.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+(?:ref_)?(\d{4,20})\b/i);
    const referrerTgId = startRefMatch ? parseInt(startRefMatch[1], 10) : null;

    const [{ advertiser, wallet }, config] = await Promise.all([
      syncAdvertiserAccount(supabaseAdmin, sender, Number.isFinite(referrerTgId) ? referrerTgId : null),
      loadAdvertiserRuntimeConfig(supabaseAdmin),
    ]);

    const ctx = {
      supabaseAdmin,
      advertiser,
      wallet,
      config,
      chatId,
      clientIp,
      lang: resolveAdvertiserLang(advertiser, sender),
    };

    if (updateType === "callback_query" && update.callback_query) {
      // Deduplicate rapid double-taps on identical callback_query.id
      if (update.callback_query.id) {
        const cbClaimed = await claimTelegramUpdateIdempotency(
          supabaseAdmin,
          `cb_${update.callback_query.id}`,
          sender.id,
          "callback_query"
        );
        if (!cbClaimed) {
          return new Response(JSON.stringify({ ok: true, duplicate_callback: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
      await handleAdvertiserCallback(ctx, update.callback_query);
    } else if (updateType === "message" && update.message?.text) {
      await handleAdvertiserMessage(ctx, String(update.message.text));
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("[ADVERTISER_BOT_WEBHOOK_ERR]", err?.message || err);
    return new Response(JSON.stringify({ ok: false, error: "Webhook error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
