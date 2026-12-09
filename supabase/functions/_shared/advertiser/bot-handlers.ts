// supabase/functions/_shared/advertiser/bot-handlers.ts
// Complete Pure-Telegram Bot workflows for Payvora Advertisers:
// Account, Wallet, Automatic Deposits (NOWPayments + FaucetPay), Guided Task Creation,
// Campaigns Management, Tasks Overview, Submission Proof Review, Ledger History, & Support.

import {
  COINS_PER_USD,
  formatCoinsAmount,
  formatUsdAmount,
  isValidUuid,
  sanitizeString,
} from "../validation.ts";
import {
  AdvertiserRecord,
  AdvertiserRuntimeConfig,
  AdvertiserWalletRecord,
  BotSession,
  clearBotSession,
  getBotSession,
  loadAdvertiserRuntimeConfig,
  saveBotSession,
} from "./auth-and-state.ts";
import {
  buildMainMenuReplyKeyboard,
  callAdvertiserTelegramApi,
  escapeHtml,
  formatMoneyWithCoins,
  InlineButton,
  MAIN_MENU_BUTTONS,
  sendLoggedAdvertiserMessage,
  sendLoggedAdvertiserPhoto,
  sendLoggedAdvertiserQrPhoto,
} from "./bot-ui.ts";
import {
  buildFaucetPayCheckoutUrl,
  createFaucetPayCallbackSignature,
  createNowPaymentsDeposit,
  fetchSupportedFaucetPayAssets,
  fetchSupportedNowPaymentsNetworks,
  isFaucetPayConfigured,
  isNowPaymentsConfigured,
  NOWPAYMENTS_CANDIDATE_NETWORKS,
  FAUCETPAY_CANDIDATE_ASSETS,
} from "./payments.ts";
import { notifyWorkerOfAdvertiserDecision } from "./notifications.ts";
import { generateQrPngBytes } from "./qr.ts";

const TASK_CATEGORIES = ["Social", "Telegram", "YouTube", "App", "Sign Up", "Website", "Other"];
const QUICK_REJECT_REASONS = [
  "Screenshot does not clearly show task completion.",
  "Submitted username or proof link does not match task instructions.",
  "Required action was not completed or account is unverified.",
];

export interface AdvertiserBotContext {
  supabaseAdmin: any;
  advertiser: AdvertiserRecord;
  wallet: AdvertiserWalletRecord;
  config: AdvertiserRuntimeConfig;
  chatId: number;
  clientIp: string;
}

function getPublicWebhookBaseUrl(): string {
  const raw = (Deno.env.get("SUPABASE_URL") || "").trim().replace(/\/$/, "");
  return raw ? `${raw}/functions/v1` : "";
}

async function writeAdvertiserAuditLog(
  supabaseAdmin: any,
  entry: {
    actorId: string;
    action: string;
    targetType: string;
    targetId: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
  }
): Promise<void> {
  try {
    await supabaseAdmin.from("audit_logs").insert({
      actor_id: entry.actorId,
      actor_type: "advertiser",
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId,
      details: entry.details || {},
      ip_address: entry.ipAddress || null,
      created_at: new Date().toISOString(),
    });
  } catch {
    // Non-blocking audit log
  }
}

function parseTaskRewardInput(rawInput: string): { ok: boolean; usd?: number; error?: string } {
  const cleaned = rawInput.trim().toLowerCase();
  if (!cleaned) return { ok: false, error: "Please enter a reward amount." };

  const explicitUsd = cleaned.startsWith("$") || cleaned.includes("usd");
  const explicitCoins = cleaned.includes("coin");
  const numericStr = cleaned.replace(/[^0-9.]/g, "");
  const val = parseFloat(numericStr);
  if (!Number.isFinite(val) || val <= 0) {
    return { ok: false, error: "Invalid number. Example: 50 (for 50 Coins) or $0.05." };
  }

  let usd = 0;
  if (explicitUsd || (!explicitCoins && cleaned.includes("."))) {
    usd = Math.round(val * 10000) / 10000;
  } else {
    // Whole integers without '$' or '.' are interpreted as Coins (1,000 Coins = $1 USD)
    usd = Math.round((val / COINS_PER_USD) * 10000) / 10000;
  }

  return { ok: true, usd };
}

function validateTaskUrlInput(raw: string): { ok: boolean; url?: string; error?: string } {
  const clean = sanitizeString(raw, 300);
  if (!clean) return { ok: false, error: "Please enter a valid http:// or https:// URL, or tap Skip." };
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Target URL must begin with https:// or http://." };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "Invalid URL format. Example: https://t.me/YourChannel" };
  }
}

async function getAdvertiserDashboardCounters(supabaseAdmin: any, advertiserId: string) {
  const [{ data: campaigns }, { data: advertiserTasks }] = await Promise.all([
    supabaseAdmin
      .from("advertiser_campaigns")
      .select("id, status, task_id")
      .eq("advertiser_id", advertiserId),
    supabaseAdmin
      .from("tasks")
      .select("id")
      .eq("advertiser_id", advertiserId)
      .eq("source_type", "advertiser"),
  ]);

  const campList = campaigns || [];
  const activeCampaigns = campList.filter((c: any) => c.status === "active").length;
  const completedCampaigns = campList.filter((c: any) => c.status === "completed").length;
  const taskIds = (advertiserTasks || []).map((t: any) => t.id);

  let pendingSubmissions = 0;
  if (taskIds.length > 0) {
    const { count } = await supabaseAdmin
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .in("task_id", taskIds)
      .eq("status", "pending");
    pendingSubmissions = Number(count || 0);
  }

  return { activeCampaigns, completedCampaigns, pendingSubmissions };
}

export async function renderMainMenu(ctx: AdvertiserBotContext, _editMessageId?: number | null) {
  const { advertiser, wallet, chatId, supabaseAdmin } = ctx;
  const counters = await getAdvertiserDashboardCounters(supabaseAdmin, advertiser.id);

  const displayName = advertiser.first_name
    ? escapeHtml(advertiser.first_name)
    : advertiser.username
    ? `@${escapeHtml(advertiser.username)}`
    : "Advertiser";

  const text = [
    `🚀 <b>Payvora Advertiser Console</b>`,
    `Welcome, <b>${displayName}</b>! Launch tasks and reach active Payvora workers directly from Telegram.`,
    "",
    `💼 <b>Available:</b> ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `🔒 <b>Reserved:</b> ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `📢 <b>Active Campaigns:</b> ${counters.activeCampaigns}  |  ✅ <b>Completed:</b> ${counters.completedCampaigns}`,
    `📝 <b>Pending Submissions:</b> ${counters.pendingSubmissions}`,
    "",
    `Use the menu keyboard below to navigate:`,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    replyKeyboard: buildMainMenuReplyKeyboard(),
  });
}

async function renderAccountScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, wallet, chatId, supabaseAdmin } = ctx;
  const counters = await getAdvertiserDashboardCounters(supabaseAdmin, advertiser.id);
  const statusEmoji = advertiser.status === "active" ? "🟢 Active" : "🔴 Suspended";

  const text = [
    "👤 <b>My Advertiser Account</b>",
    "",
    `🆔 <b>Telegram ID:</b> <code>${advertiser.telegram_id}</code>`,
    `🔖 <b>Account Ref:</b> <code>${advertiser.id.slice(0, 8)}</code>`,
    `👤 <b>Username:</b> ${advertiser.username ? `@${escapeHtml(advertiser.username)}` : "Not set"}`,
    `🛡 <b>Status:</b> ${statusEmoji}`,
    `📅 <b>Registered:</b> ${new Date(advertiser.created_at).toISOString().slice(0, 10)}`,
    "",
    `💼 <b>Available Balance:</b> ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `🔒 <b>Reserved Balance:</b> ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `📥 <b>Total Deposited:</b> $${formatUsdAmount(wallet.total_deposited, 4)}`,
    `💸 <b>Total Campaign Spend:</b> $${formatUsdAmount(wallet.total_spent, 4)}`,
    `📢 <b>Active Campaigns:</b> ${counters.activeCampaigns}`,
    `✅ <b>Completed Campaigns:</b> ${counters.completedCampaigns}`,
    `📝 <b>Pending Submissions:</b> ${counters.pendingSubmissions}`,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [
      [
        { text: "💳 Deposit Funds", callback_data: "menu:deposit" },
        { text: "➕ Create Task", callback_data: "menu:create_task" },
      ],
      [{ text: "⬅️ Main Menu", callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function renderWalletScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { wallet, chatId, supabaseAdmin } = ctx;
  const text = [
    "💼 <b>My Advertiser Wallet</b>",
    "<i>Your advertiser funds are isolated in an append-only ledger separate from worker earnings.</i>",
    "",
    `💵 <b>Available Balance:</b> ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `🔒 <b>Reserved in Campaigns:</b> ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `📥 <b>Total Deposited:</b> $${formatUsdAmount(wallet.total_deposited, 4)}`,
    `📤 <b>Total Spent:</b> $${formatUsdAmount(wallet.total_spent, 4)}`,
    `↩️ <b>Total Refunded:</b> $${formatUsdAmount(wallet.total_refunded, 4)}`,
    "",
    "ℹ️ Conversion rate: <b>1,000 Coins = $1.00 USD</b>",
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [
      [
        { text: "💳 Deposit Funds", callback_data: "menu:deposit" },
        { text: "🧾 Transaction History", callback_data: "menu:history" },
      ],
      [{ text: "⬅️ Main Menu", callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

function isDepositProviderEnabled(
  config: AdvertiserBotContext["config"],
  provider: "nowpayments" | "faucetpay"
): boolean {
  return provider === "nowpayments"
    ? config.enable_nowpayments_deposit !== false
    : config.enable_faucetpay_deposit !== false;
}

async function renderDepositProviderMenu(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { config, chatId, supabaseAdmin } = ctx;
  const showNow = config.enable_nowpayments_deposit !== false;
  const showFp = config.enable_faucetpay_deposit !== false;

  if (!showNow && !showFp) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        "💳 <b>Deposit Funds</b>",
        "",
        "⏸ <b>Deposits are currently paused by Payvora Administration.</b>",
        "Please check back later or contact support if you need assistance.",
      ].join("\n"),
      inlineKeyboard: [[{ text: "⬅️ Main Menu", callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const nowOk = isNowPaymentsConfigured();
  const fpOk = isFaucetPayConfigured();

  const providerLines: string[] = [];
  const keyboard: InlineButton[][] = [];

  if (showNow) {
    providerLines.push(`• <b>NOWPayments:</b> ${nowOk ? "🟢 Active (USDT / USDC)" : "🟡 Pending API credentials"}`);
    keyboard.push([
      {
        text: nowOk ? "💎 NOWPayments (USDT / USDC)" : "💎 NOWPayments (Check Status)",
        callback_data: "dep:prov:nowpayments",
      },
    ]);
  }
  if (showFp) {
    providerLines.push(`• <b>FaucetPay Merchant:</b> ${fpOk ? "🟢 Active (Merchant Checkout)" : "🟡 Pending merchant configuration"}`);
    keyboard.push([
      {
        text: fpOk ? "⚡ FaucetPay Merchant" : "⚡ FaucetPay Merchant (Check Status)",
        callback_data: "dep:prov:faucetpay",
      },
    ]);
  }
  keyboard.push([{ text: "⬅️ Main Menu", callback_data: "menu:home" }]);

  const text = [
    "💳 <b>Deposit Funds</b>",
    `Minimum Deposit: <b>$${config.min_deposit_usd.toFixed(2)}</b>  |  Maximum: <b>$${config.max_deposit_usd.toFixed(2)}</b>`,
    "",
    "Choose your automatic payment provider:",
    ...providerLines,
    "",
    "<i>Wallet balances are credited automatically only after final verified payment confirmation.</i>",
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: keyboard,
    editMessageId,
  });
}

async function handleDepositProviderSelection(
  ctx: AdvertiserBotContext,
  provider: "nowpayments" | "faucetpay",
  editMessageId?: number | null
) {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;

  if (!isDepositProviderEnabled(config, provider)) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    const label = provider === "nowpayments" ? "NOWPayments" : "FaucetPay Merchant";
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        `⏸ <b>${label} Temporarily Disabled</b>`,
        "",
        `${label} deposits are currently hidden by Payvora Admin. Please select another available payment method.`,
      ].join("\n"),
      inlineKeyboard: [
        [{ text: "💳 View Available Providers", callback_data: "menu:deposit" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  if (provider === "nowpayments") {
    const res = await fetchSupportedNowPaymentsNetworks();
    if (!res.ok || res.networks.length === 0) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: [
          "💎 <b>NOWPayments Unavailable</b>",
          "",
          escapeHtml(res.error || "NOWPayments merchant account is not configured yet."),
          "",
          "Please contact support or try FaucetPay if enabled.",
        ].join("\n"),
        inlineKeyboard: [
          [{ text: "⬅️ Back to Providers", callback_data: "menu:deposit" }],
          [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
        ],
        editMessageId,
      });
      return;
    }

    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "deposit_select_network", {
      provider: "nowpayments",
    });

    const buttons: InlineButton[][] = [];
    for (let i = 0; i < res.networks.length; i += 2) {
      const row: InlineButton[] = [
        { text: res.networks[i].label, callback_data: `dep:net:${res.networks[i].providerCode}` },
      ];
      if (res.networks[i + 1]) {
        row.push({
          text: res.networks[i + 1].label,
          callback_data: `dep:net:${res.networks[i + 1].providerCode}`,
        });
      }
      buttons.push(row);
    }
    buttons.push([{ text: "⬅️ Back", callback_data: "menu:deposit" }]);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "💎 <b>Select Verified Network (NOWPayments)</b>\n\nOnly active networks enabled on Payvora's NOWPayments merchant account are shown:",
      inlineKeyboard: buttons,
      editMessageId,
    });
    return;
  }

  // FaucetPay
  const fpRes = await fetchSupportedFaucetPayAssets();
  if (!fpRes.ok || fpRes.assets.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        "⚡ <b>FaucetPay Merchant Unavailable</b>",
        "",
        escapeHtml(fpRes.error || "FaucetPay Merchant API is not enabled on this server yet."),
      ].join("\n"),
      inlineKeyboard: [
        [{ text: "⬅️ Back to Providers", callback_data: "menu:deposit" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "deposit_select_asset", {
    provider: "faucetpay",
  });

  const buttons: InlineButton[][] = [];
  for (let i = 0; i < fpRes.assets.length; i += 2) {
    const row: InlineButton[] = [
      { text: fpRes.assets[i].label, callback_data: `dep:net:${fpRes.assets[i].providerCode}` },
    ];
    if (fpRes.assets[i + 1]) {
      row.push({
        text: fpRes.assets[i + 1].label,
        callback_data: `dep:net:${fpRes.assets[i + 1].providerCode}`,
      });
    }
    buttons.push(row);
  }
  buttons.push([{ text: "⬅️ Back", callback_data: "menu:deposit" }]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: "⚡ <b>Select Asset (FaucetPay Merchant)</b>\n\nSelect the cryptocurrency you want to pay with via FaucetPay:",
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function promptDepositAmount(
  ctx: AdvertiserBotContext,
  provider: "nowpayments" | "faucetpay",
  providerCode: string,
  editMessageId?: number | null
) {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;
  if (!isDepositProviderEnabled(config, provider)) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await renderDepositProviderMenu(ctx, editMessageId);
    return;
  }
  const option =
    provider === "nowpayments"
      ? NOWPAYMENTS_CANDIDATE_NETWORKS.find((n) => n.providerCode.toLowerCase() === providerCode.toLowerCase())
      : FAUCETPAY_CANDIDATE_ASSETS.find((n) => n.providerCode.toUpperCase() === providerCode.toUpperCase());

  if (!option) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "❌ Unsupported asset or network selected. Please start deposit again.",
      inlineKeyboard: [[{ text: "💳 Deposit Funds", callback_data: "menu:deposit" }]],
      editMessageId,
    });
    return;
  }

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "deposit_enter_amount", {
    provider,
    asset: option.asset,
    network: option.network,
    providerCode: option.providerCode,
    label: option.label,
  });

  const minAmt = provider === "faucetpay" ? Math.min(config.min_deposit_usd, 1.0) : config.min_deposit_usd;

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: [
      `💵 <b>Enter Deposit Amount (USD)</b>`,
      `Selected: <b>${escapeHtml(option.label)}</b>`,
      "",
      `Tap a quick amount or type a USD amount between <b>$${minAmt.toFixed(2)}</b> and <b>$${config.max_deposit_usd.toFixed(2)}</b>:`,
    ].join("\n"),
    inlineKeyboard: [
      [
        { text: "$5", callback_data: "dep:amt:5" },
        { text: "$10", callback_data: "dep:amt:10" },
        { text: "$25", callback_data: "dep:amt:25" },
        { text: "$50", callback_data: "dep:amt:50" },
      ],
      [
        { text: "$100", callback_data: "dep:amt:100" },
        { text: "$250", callback_data: "dep:amt:250" },
      ],
      [{ text: "❌ Cancel", callback_data: "menu:deposit" }],
    ],
    editMessageId,
  });
}

async function createAndShowDepositInvoice(
  ctx: AdvertiserBotContext,
  sessionDraft: Record<string, any>,
  rawUsdAmount: number,
  editMessageId?: number | null
) {
  const { advertiser, config, chatId, supabaseAdmin, clientIp } = ctx;
  const provider = sessionDraft.provider as "nowpayments" | "faucetpay";
  const asset = String(sessionDraft.asset || "");
  const network = String(sessionDraft.network || "");
  const providerCode = String(sessionDraft.providerCode || "");

  if (!provider || !asset || !network || !providerCode || !isDepositProviderEnabled(config, provider)) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await renderDepositProviderMenu(ctx, editMessageId);
    return;
  }

  const minAmt = provider === "faucetpay" ? Math.min(config.min_deposit_usd, 1.0) : config.min_deposit_usd;
  const amountUsd = Math.round(rawUsdAmount * 100) / 100;

  if (!Number.isFinite(amountUsd) || amountUsd < minAmt || amountUsd > config.max_deposit_usd) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `❌ Deposit amount must be between <b>$${minAmt.toFixed(2)}</b> and <b>$${config.max_deposit_usd.toFixed(2)}</b> USD. Please type another amount:`,
      inlineKeyboard: [[{ text: "❌ Cancel", callback_data: "menu:deposit" }]],
    });
    return;
  }

  const webhookBase = getPublicWebhookBaseUrl();
  const orderId = `ADV-${advertiser.id.slice(0, 8)}-${Date.now().toString(36).toUpperCase()}`;

  if (provider === "nowpayments") {
    const ipnUrl = `${webhookBase}/nowpayments-webhook`;
    const created = await createNowPaymentsDeposit({
      amountUsd,
      payCurrencyCode: providerCode,
      orderId,
      description: `Payvora Advertiser Deposit (${asset} ${network})`,
      ipnCallbackUrl: ipnUrl,
    });

    if (!created.ok || !created.paymentId || !created.payAddress) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ Could not create NOWPayments invoice: ${escapeHtml(created.error || "Unknown error")}`,
        inlineKeyboard: [
          [{ text: "🔄 Try Again", callback_data: "dep:prov:nowpayments" }],
          [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
        ],
        editMessageId,
      });
      return;
    }

    const expiresAt = created.expiresAt || new Date(Date.now() + config.invoice_expiry_minutes * 60_000).toISOString();

    await supabaseAdmin.from("deposit_invoices").insert({
      advertiser_id: advertiser.id,
      provider: "nowpayments",
      external_order_id: orderId,
      external_payment_id: created.paymentId,
      expected_amount_usd: amountUsd,
      expected_asset: asset,
      expected_network: network,
      pay_currency_code: providerCode.toLowerCase(),
      pay_amount: created.payAmount,
      pay_address: created.payAddress,
      status: "waiting",
      expires_at: expiresAt,
      provider_payload: created.rawPayload || {},
    });

    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);

    await writeAdvertiserAuditLog(supabaseAdmin, {
      actorId: advertiser.id,
      action: "deposit_invoice_created",
      targetType: "deposit_invoice",
      targetId: orderId,
      details: { provider: "nowpayments", amountUsd, asset, network, paymentId: created.paymentId },
      ipAddress: clientIp,
    });

    const nowPaymentsCaption = [
      "🧾 <b>NOWPayments Deposit Invoice</b>",
      "",
      `🆔 <b>Order ID:</b> <code>${escapeHtml(orderId)}</code>`,
      `💵 <b>Amount:</b> $${amountUsd.toFixed(2)} USD (${escapeHtml(formatCoinsAmount(amountUsd))})`,
      `💎 <b>Send Exactly:</b> <code>${created.payAmount}</code> <b>${escapeHtml(asset)} (${escapeHtml(network)})</b>`,
      "",
      `📬 <b>Deposit Address (tap to copy):</b>`,
      `<code>${escapeHtml(created.payAddress)}</code>`,
      "",
      `📷 <i>Scan the QR code above or tap the address to copy.</i>`,
      `⚠️ Send ONLY <b>${escapeHtml(asset)}</b> on the <b>${escapeHtml(network)}</b> network. Sending another coin or network can cause permanent loss.`,
      `⏳ Your wallet credits automatically once the network confirms &amp; NOWPayments finalizes the transaction.`,
    ].join("\n");

    const nowQrPng = await generateQrPngBytes(created.payAddress);

    await sendLoggedAdvertiserQrPhoto(supabaseAdmin, {
      telegramId: chatId,
      advertiserId: advertiser.id,
      eventKey: "deposit_invoice_created",
      referenceId: orderId,
      pngBytes: nowQrPng,
      filename: `${orderId}-qr.png`,
      caption: nowPaymentsCaption,
      inlineKeyboard: [
        [{ text: "💼 Check Wallet", callback_data: "menu:wallet" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  // FaucetPay Merchant Checkout: bind callback URL with one-way per-order HMAC (never leak raw FAUCETPAY_IPN_SECRET)
  const ipnSecret = (Deno.env.get("FAUCETPAY_IPN_SECRET") || "").trim();
  const cbSig = ipnSecret ? await createFaucetPayCallbackSignature(orderId, ipnSecret) : "";
  const callbackUrl = cbSig
    ? `${webhookBase}/faucetpay-webhook?order_id=${encodeURIComponent(orderId)}&cb_sig=${cbSig}`
    : `${webhookBase}/faucetpay-webhook`;

  const fpCheckout = buildFaucetPayCheckoutUrl({
    amountUsd,
    currencyCode: providerCode,
    orderId,
    description: `Payvora Advertiser Balance ($${amountUsd.toFixed(2)})`,
    callbackUrl,
  });

  if (!fpCheckout.ok || !fpCheckout.checkoutUrl) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `❌ ${escapeHtml(fpCheckout.error || "FaucetPay checkout unavailable.")}`,
      inlineKeyboard: [[{ text: "⬅️ Back", callback_data: "menu:deposit" }]],
      editMessageId,
    });
    return;
  }

  const expiresAt = new Date(Date.now() + config.invoice_expiry_minutes * 60_000).toISOString();
  await supabaseAdmin.from("deposit_invoices").insert({
    advertiser_id: advertiser.id,
    provider: "faucetpay",
    external_order_id: orderId,
    expected_amount_usd: amountUsd,
    expected_asset: asset,
    expected_network: "FaucetPay",
    pay_currency_code: providerCode.toUpperCase(),
    checkout_url: fpCheckout.checkoutUrl,
    status: "created",
    expires_at: expiresAt,
  });

  await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);

  await writeAdvertiserAuditLog(supabaseAdmin, {
    actorId: advertiser.id,
    action: "deposit_invoice_created",
    targetType: "deposit_invoice",
    targetId: orderId,
    details: { provider: "faucetpay", amountUsd, asset },
    ipAddress: clientIp,
  });

  const faucetPayCaption = [
    "⚡ <b>FaucetPay Merchant Deposit Invoice</b>",
    "",
    `🆔 <b>Order ID:</b> <code>${escapeHtml(orderId)}</code>`,
    `💵 <b>Amount:</b> $${amountUsd.toFixed(2)} USD (${escapeHtml(formatCoinsAmount(amountUsd))})`,
    `💎 <b>Asset:</b> ${escapeHtml(asset)} (FaucetPay)`,
    "",
    "📷 <i>Scan the QR code above or tap the button below to complete payment on FaucetPay. Your Payvora Advertiser Wallet will credit automatically once verified.</i>",
  ].join("\n");

  const fpQrPng = await generateQrPngBytes(fpCheckout.checkoutUrl);

  await sendLoggedAdvertiserQrPhoto(supabaseAdmin, {
    telegramId: chatId,
    advertiserId: advertiser.id,
    eventKey: "deposit_invoice_created",
    referenceId: orderId,
    pngBytes: fpQrPng,
    filename: `${orderId}-faucetpay-qr.png`,
    caption: faucetPayCaption,
    inlineKeyboard: [
      [{ text: "⚡ Pay via FaucetPay Checkout", url: fpCheckout.checkoutUrl }],
      [{ text: "💼 Check Wallet", callback_data: "menu:wallet" }],
      [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function startCreateTaskWizard(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, wallet, config, chatId, supabaseAdmin } = ctx;

  if (wallet.available_balance <= 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        "➕ <b>Create Task</b>",
        "",
        `💼 Available Balance: <b>${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}</b>`,
        "",
        `You need available funds in your Advertiser Wallet before launching a task (min reward $${config.min_task_reward_usd} x ${config.min_task_slots} slots).`,
      ].join("\n"),
      inlineKeyboard: [
        [{ text: "💳 Deposit Funds", callback_data: "menu:deposit" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_title", {});
  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: [
      "➕ <b>Create New Task — Step 1/7: Title</b>",
      "",
      "Enter a clear, concise title for workers (3–100 characters).",
      "<i>Example: Follow our Telegram Channel &amp; react to latest post</i>",
    ].join("\n"),
    inlineKeyboard: [[{ text: "❌ Cancel", callback_data: "tsk:cancel" }]],
    editMessageId,
  });
}

async function renderTaskConfirmationSummary(
  ctx: AdvertiserBotContext,
  draft: Record<string, any>,
  editMessageId?: number | null
) {
  const { advertiser, wallet, config, chatId, supabaseAdmin } = ctx;
  const rewardUsd = Number(draft.rewardUsd || 0);
  const slots = Number(draft.slots || 0);
  const feeRate = config.platform_fee_percent / 100;
  const workerPool = Math.round(rewardUsd * slots * 10000) / 10000;
  const feeAmount = Math.round(workerPool * feeRate * 10000) / 10000;
  const grossBudget = Math.round((workerPool + feeAmount) * 10000) / 10000;
  const hasFunds = wallet.available_balance >= grossBudget;
  const confirmIdempotencyKey =
    typeof draft.confirmIdempotencyKey === "string" && draft.confirmIdempotencyKey.length > 0
      ? draft.confirmIdempotencyKey
      : `camp_${advertiser.id.slice(0, 8)}_${crypto.randomUUID()}`;

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_confirm", {
    ...draft,
    workerPool,
    feeAmount,
    grossBudget,
    confirmIdempotencyKey,
  });

  const text = [
    "📋 <b>Review &amp; Confirm Task — Step 7/7</b>",
    "",
    `📝 <b>Title:</b> ${escapeHtml(draft.title)}`,
    `🏷 <b>Category:</b> ${escapeHtml(draft.category)}`,
    `🔗 <b>Target URL:</b> ${draft.targetUrl ? escapeHtml(draft.targetUrl) : "None"}`,
    `📸 <b>Proof Required:</b> ${escapeHtml(draft.proofInstructions)}`,
    "",
    `🪙 <b>Reward / Worker:</b> ${escapeHtml(formatMoneyWithCoins(rewardUsd))}`,
    `👥 <b>Total Slots:</b> ${slots}`,
    `🔒 <b>Worker Reward Pool (Escrow):</b> $${formatUsdAmount(workerPool, 4)}`,
    `🏛 <b>Platform Fee (${config.platform_fee_percent}% Upfront):</b> $${formatUsdAmount(feeAmount, 4)}`,
    `💰 <b>Total Charged Now:</b> <b>${escapeHtml(formatMoneyWithCoins(grossBudget))}</b>`,
    "",
    `💼 <b>Your Available Balance:</b> ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    hasFunds
      ? "✅ Worker rewards are protected in escrow; platform fee is billed once upon launch."
      : "❌ <b>Insufficient available balance.</b> Please deposit funds first.",
  ].join("\n");

  const buttons: InlineButton[][] = hasFunds
    ? [
        [{ text: "✅ Confirm & Publish Task", callback_data: "tsk:confirm" }],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ]
    : [
        [{ text: "💳 Deposit Funds", callback_data: "menu:deposit" }],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ];

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function renderCampaignsOrTasksList(
  ctx: AdvertiserBotContext,
  mode: "campaigns" | "tasks",
  editMessageId?: number | null
) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const { data: rows } = await supabaseAdmin
    .from("advertiser_campaigns")
    .select("*, task:tasks(id, current_completions, max_completions, status)")
    .eq("advertiser_id", advertiser.id)
    .order("created_at", { ascending: false })
    .limit(10);

  const list = rows || [];
  if (list.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `📢 <b>${mode === "campaigns" ? "My Campaigns" : "My Tasks"}</b>\n\nYou have not launched any campaigns yet.`,
      inlineKeyboard: [
        [{ text: "➕ Create Your First Task", callback_data: "menu:create_task" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  const lines = [
    mode === "campaigns"
      ? "📢 <b>My Advertiser Campaigns</b>"
      : "📋 <b>My Published Tasks</b>",
    "",
  ];
  const buttons: InlineButton[][] = [];

  for (const c of list) {
    const tObj = Array.isArray(c.task) ? c.task[0] : c.task;
    const done = Number(tObj?.current_completions || 0);
    const total = Number(tObj?.max_completions || c.total_slots || 0);
    const icon =
      c.status === "active"
        ? "🟢"
        : c.status === "paused"
        ? "⏸"
        : c.status === "completed"
        ? "✅"
        : "🛑";

    lines.push(
      `${icon} <b>${escapeHtml(c.title)}</b>`,
      `   • Status: <b>${escapeHtml(c.status.toUpperCase())}</b> | Progress: <b>${done}/${total}</b>`,
      `   • Reward: ${escapeHtml(formatCoinsAmount(c.reward_per_worker))} | Reserved: $${formatUsdAmount(c.reserved_remaining, 4)}`,
      ""
    );

    if (c.status === "active" || c.status === "paused") {
      buttons.push([{ text: `⚙️ Manage: ${c.title.slice(0, 28)}`, callback_data: `cmp:view:${c.id}` }]);
    }
  }

  buttons.push([
    { text: "➕ Create Task", callback_data: "menu:create_task" },
    { text: "🏠 Main Menu", callback_data: "menu:home" },
  ]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: lines.join("\n"),
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function renderCampaignDetail(ctx: AdvertiserBotContext, campaignId: string, editMessageId?: number | null) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const { data: camp } = await supabaseAdmin
    .from("advertiser_campaigns")
    .select("*, task:tasks(id, current_completions, max_completions, status, target_url)")
    .eq("id", campaignId)
    .eq("advertiser_id", advertiser.id)
    .maybeSingle();

  if (!camp) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "❌ Campaign not found or does not belong to your account.",
      inlineKeyboard: [[{ text: "⬅️ My Campaigns", callback_data: "menu:campaigns" }]],
      editMessageId,
    });
    return;
  }

  const tObj = Array.isArray(camp.task) ? camp.task[0] : camp.task;
  const { count: pendingCnt } = await supabaseAdmin
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("task_id", camp.task_id)
    .eq("status", "pending");

  const text = [
    `⚙️ <b>Campaign Details</b>`,
    "",
    `📝 <b>Title:</b> ${escapeHtml(camp.title)}`,
    `📊 <b>Status:</b> ${escapeHtml(camp.status.toUpperCase())}`,
    `✅ <b>Completed:</b> ${Number(tObj?.current_completions || 0)} / ${Number(camp.total_slots)}`,
    `⏳ <b>Pending Review:</b> ${Number(pendingCnt || 0)}`,
    `🪙 <b>Reward / Worker:</b> ${escapeHtml(formatMoneyWithCoins(camp.reward_per_worker))}`,
    `💵 <b>Worker Pool:</b> $${formatUsdAmount(camp.worker_pool_amount, 4)} | 🏛 <b>Fee:</b> $${formatUsdAmount(camp.platform_fee_amount, 4)}`,
    `💰 <b>Total Billed:</b> $${formatUsdAmount(camp.gross_budget, 4)}`,
    `🔒 <b>Escrow Remaining:</b> $${formatUsdAmount(camp.reserved_remaining, 4)}`,
    `💸 <b>Spent:</b> $${formatUsdAmount(camp.spent_amount, 4)} | ↩️ <b>Refunded:</b> $${formatUsdAmount(camp.refunded_amount, 4)}`,
  ].join("\n");

  const buttons: InlineButton[][] = [];
  if (camp.status === "active") {
    buttons.push([
      { text: "⏸ Pause Campaign", callback_data: `cmp:pause:${camp.id}` },
      { text: "🛑 Cancel & Refund", callback_data: `cmp:cancel:${camp.id}` },
    ]);
  } else if (camp.status === "paused") {
    buttons.push([
      { text: "▶️ Resume Campaign", callback_data: `cmp:resume:${camp.id}` },
      { text: "🛑 Cancel & Refund", callback_data: `cmp:cancel:${camp.id}` },
    ]);
  }
  buttons.push([
    { text: "📝 Pending Submissions", callback_data: "menu:submissions" },
    { text: "⬅️ Back", callback_data: "menu:campaigns" },
  ]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function renderPendingSubmissionsList(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const { data: advTasks } = await supabaseAdmin
    .from("tasks")
    .select("id, title, reward")
    .eq("advertiser_id", advertiser.id)
    .eq("source_type", "advertiser");

  const taskIds = (advTasks || []).map((t: any) => t.id);
  if (taskIds.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "📝 <b>Task Submissions</b>\n\nNo pending worker submissions to review right now.",
      inlineKeyboard: [[{ text: "🏠 Main Menu", callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const { data: subs } = await supabaseAdmin
    .from("submissions")
    .select("id, task_id, user_id, submitted_username, submitted_at, attempt_count, task:tasks(title, reward), user:users(username, first_name)")
    .in("task_id", taskIds)
    .eq("status", "pending")
    .order("submitted_at", { ascending: true })
    .limit(8);

  const list = subs || [];
  if (list.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "📝 <b>Task Submissions</b>\n\n🎉 All caught up! No pending worker submissions right now.",
      inlineKeyboard: [[{ text: "🏠 Main Menu", callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const lines = ["📝 <b>Pending Task Submissions</b>", "<i>Oldest first. Tap an item to inspect screenshot &amp; review:</i>", ""];
  const buttons: InlineButton[][] = [];

  for (const s of list) {
    const tObj = Array.isArray(s.task) ? s.task[0] : s.task;
    const uObj = Array.isArray(s.user) ? s.user[0] : s.user;
    const worker = s.submitted_username || (uObj?.username ? `@${uObj.username}` : uObj?.first_name || "Worker");

    lines.push(
      `• <b>${escapeHtml(tObj?.title || "Task")}</b> — ${escapeHtml(worker)} (${escapeHtml(formatCoinsAmount(tObj?.reward || 0))})`
    );
    buttons.push([
      { text: `🖼 Inspect ${s.id.slice(0, 6)}`, callback_data: `sub:view:${s.id}` },
      { text: "✅ Approve", callback_data: `sub:app:${s.id}` },
      { text: "❌ Reject", callback_data: `sub:rej:${s.id}` },
    ]);
  }

  buttons.push([{ text: "🏠 Main Menu", callback_data: "menu:home" }]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: lines.join("\n"),
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function renderSubmissionProofDetail(ctx: AdvertiserBotContext, submissionId: string) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const { data: sub } = await supabaseAdmin
    .from("submissions")
    .select("id, task_id, status, proof_text, submitted_username, submitted_at, attempt_count, task:tasks(id, title, reward, advertiser_id, source_type), user:users(username, first_name)")
    .eq("id", submissionId)
    .maybeSingle();

  const tObj = sub && (Array.isArray(sub.task) ? sub.task[0] : sub.task);
  if (!sub || !tObj || tObj.source_type !== "advertiser" || tObj.advertiser_id !== advertiser.id) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "❌ Submission not found or access denied.",
      inlineKeyboard: [[{ text: "⬅️ Back to Queue", callback_data: "menu:submissions" }]],
    });
    return;
  }

  const uObj = Array.isArray(sub.user) ? sub.user[0] : sub.user;
  const worker = sub.submitted_username || (uObj?.username ? `@${uObj.username}` : uObj?.first_name || "Worker");

  const caption = [
    "🔍 <b>Submission Proof Review</b>",
    "",
    `📋 <b>Task:</b> ${escapeHtml(tObj.title)}`,
    `👤 <b>Worker:</b> ${escapeHtml(worker)}`,
    `🪙 <b>Reward:</b> ${escapeHtml(formatMoneyWithCoins(tObj.reward))}`,
    `📊 <b>Status:</b> ${escapeHtml(sub.status.toUpperCase())} (Attempt #${Number(sub.attempt_count || 1)})`,
  ].join("\n");

  const buttons: InlineButton[][] =
    sub.status === "pending"
      ? [
          [
            { text: "✅ Approve & Pay Worker", callback_data: `sub:app:${sub.id}` },
            { text: "❌ Reject Proof", callback_data: `sub:rej:${sub.id}` },
          ],
          [{ text: "⬅️ Back to Queue", callback_data: "menu:submissions" }],
        ]
      : [[{ text: "⬅️ Back to Queue", callback_data: "menu:submissions" }]];

  let signedUrl: string | null = null;
  if (sub.proof_text) {
    const { data: signed } = await supabaseAdmin.storage.from("proofs").createSignedUrl(sub.proof_text, 900);
    signedUrl = signed?.signedUrl || null;
  }

  if (signedUrl) {
    await sendLoggedAdvertiserPhoto(supabaseAdmin, {
      telegramId: chatId,
      photoUrl: signedUrl,
      caption,
      inlineKeyboard: buttons,
    });
  } else {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${caption}\n\n⚠️ Proof screenshot could not be loaded.`,
      inlineKeyboard: buttons,
    });
  }
}

async function executeAdvertiserSubmissionReview(
  ctx: AdvertiserBotContext,
  submissionId: string,
  decision: "approved" | "rejected",
  reason?: string | null,
  editMessageId?: number | null
) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const { data: res, error } = await supabaseAdmin.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: advertiser.id,
    p_submission_id: submissionId,
    p_decision: decision,
    p_reason: reason || null,
  });

  if (error || !res?.success) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `❌ ${escapeHtml(res?.error || error?.message || "Could not review submission.")}`,
      inlineKeyboard: [[{ text: "📝 Pending Submissions", callback_data: "menu:submissions" }]],
    });
    return;
  }

  await notifyWorkerOfAdvertiserDecision(supabaseAdmin, {
    workerUserId: res.worker_id,
    submissionId,
    taskId: res.task_id,
    taskTitle: res.task_title || "Task",
    decision,
    rewardUsd: Number(res.reward_credited || 0),
    reason,
    skipWorkerReferralBonus: res.billing_model === "upfront_fee",
  });

  const msgText =
    decision === "approved"
      ? `✅ <b>Submission Approved!</b>\n\nTask: <b>${escapeHtml(res.task_title)}</b>\nPaid worker: <b>${escapeHtml(formatMoneyWithCoins(res.reward_credited))}</b>`
      : `❌ <b>Submission Rejected</b>\n\nTask: <b>${escapeHtml(res.task_title)}</b>\nReason: ${escapeHtml(reason || "Did not meet requirements")}\nSlot returned to active task queue.`;

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: msgText,
    inlineKeyboard: [
      [{ text: "📝 Next Pending Submissions", callback_data: "menu:submissions" }],
      [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function renderTransactionHistory(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const [{ data: ledgerRows }, { data: invoices }] = await Promise.all([
    supabaseAdmin
      .from("advertiser_wallet_ledger")
      .select("entry_type, amount, balance_after, description, created_at")
      .eq("advertiser_id", advertiser.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabaseAdmin
      .from("deposit_invoices")
      .select("external_order_id, provider, expected_amount_usd, expected_asset, status, created_at")
      .eq("advertiser_id", advertiser.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const lines = ["🧾 <b>Recent Wallet Ledger</b>", ""];
  if (!ledgerRows || ledgerRows.length === 0) {
    lines.push("<i>No wallet ledger transactions yet.</i>");
  } else {
    for (const row of ledgerRows) {
      const amt = Number(row.amount || 0);
      const sign = amt >= 0 ? "+" : "-";
      lines.push(
        `• <b>${escapeHtml(row.entry_type)}</b>: ${sign}$${formatUsdAmount(Math.abs(amt), 4)} (${new Date(row.created_at).toISOString().slice(0, 10)})`,
        `  <i>${escapeHtml(row.description || "")}</i>`
      );
    }
  }

  if (invoices && invoices.length > 0) {
    lines.push("", "💳 <b>Recent Deposit Invoices</b>");
    for (const inv of invoices) {
      lines.push(
        `• <code>${escapeHtml(inv.external_order_id)}</code> — $${Number(inv.expected_amount_usd).toFixed(2)} ${escapeHtml(inv.expected_asset)} (<b>${escapeHtml(inv.status.toUpperCase())}</b>)`
      );
    }
  }

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: lines.join("\n"),
    inlineKeyboard: [
      [{ text: "💼 Back to Wallet", callback_data: "menu:wallet" }],
      [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function renderHelpScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { config, chatId, supabaseAdmin } = ctx;
  const text = [
    "🆘 <b>Payvora Advertiser Help &amp; Policy</b>",
    "",
    "• <b>100% Telegram Bot Flow:</b> Manage deposits, campaigns, tasks, and proof reviews directly here.",
    "• <b>Currency &amp; Coins:</b> <b>1,000 Coins = $1.00 USD</b>. All deposits &amp; worker payouts use exact decimal precision.",
    `• <b>Campaign Minimums:</b> Minimum <b>${config.min_task_slots} slots</b> and minimum <b>$${config.min_task_reward_usd.toFixed(2)}</b> (${formatCoinsAmount(config.min_task_reward_usd)}) reward per worker.`,
    `• <b>Platform Fee:</b> ${config.platform_fee_percent}% billed once at campaign launch; worker reward pools remain protected separately in escrow.`,
    "• <b>Automatic Deposits:</b> Credits apply strictly after verified blockchain/merchant confirmation. Pending or underpaid transfers are never auto-credited.",
    "• <b>Task Isolation:</b> Only you approve or reject submissions for your own advertiser tasks.",
    "• <b>Cancellations:</b> Unused worker reward escrow from open slots refunds automatically to your Available Balance; upfront launch fees are non-refundable unless reversed by admin.",
    "",
    `📩 Support: <b>${escapeHtml(config.support_handle)}</b>`,
    "💡 Tip: Type <code>/cancel</code> anytime to exit a wizard.",
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [[{ text: "🏠 Main Menu", callback_data: "menu:home" }]],
    editMessageId,
  });
}

export async function handleAdvertiserMessage(
  ctx: AdvertiserBotContext,
  rawText: string
): Promise<void> {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;
  const text = rawText.trim();

  if (advertiser.status !== "active") {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `🚫 Your advertiser account is currently <b>${escapeHtml(advertiser.status)}</b>. Please contact ${escapeHtml(config.support_handle)}.`,
    });
    return;
  }

  // Handle slash commands immediately (resetting any active wizard cleanly)
  const cmd = text.split(/\s+/)[0].toLowerCase().split("@")[0];
  if (cmd.startsWith("/")) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    if (cmd === "/start" || cmd === "/menu" || cmd === "/cancel") {
      await renderMainMenu(ctx);
      return;
    }
    if (cmd === "/account") return await renderAccountScreen(ctx);
    if (cmd === "/wallet") return await renderWalletScreen(ctx);
    if (cmd === "/deposit") return await renderDepositProviderMenu(ctx);
    if (cmd === "/create_task") return await startCreateTaskWizard(ctx);
    if (cmd === "/campaigns") return await renderCampaignsOrTasksList(ctx, "campaigns");
    if (cmd === "/tasks") return await renderCampaignsOrTasksList(ctx, "tasks");
    if (cmd === "/submissions") return await renderPendingSubmissionsList(ctx);
    if (cmd === "/history") return await renderTransactionHistory(ctx);
    if (cmd === "/help") return await renderHelpScreen(ctx);
  }

  // Handle ReplyKeyboardMarkup main menu button taps before active wizard input
  const normalizeButtonLabel = (val: string) => val.replace(/\uFE0F/g, "").replace(/\s+/g, " ").trim();
  const normalizedText = normalizeButtonLabel(text);
  const replyMenuRoutes: Array<[string, () => Promise<void>]> = [
    [MAIN_MENU_BUTTONS.ACCOUNT, () => renderAccountScreen(ctx)],
    [MAIN_MENU_BUTTONS.WALLET, () => renderWalletScreen(ctx)],
    [MAIN_MENU_BUTTONS.DEPOSIT, () => renderDepositProviderMenu(ctx)],
    [MAIN_MENU_BUTTONS.CREATE_TASK, () => startCreateTaskWizard(ctx)],
    [MAIN_MENU_BUTTONS.CAMPAIGNS, () => renderCampaignsOrTasksList(ctx, "campaigns")],
    [MAIN_MENU_BUTTONS.TASKS, () => renderCampaignsOrTasksList(ctx, "tasks")],
    [MAIN_MENU_BUTTONS.SUBMISSIONS, () => renderPendingSubmissionsList(ctx)],
    [MAIN_MENU_BUTTONS.HISTORY, () => renderTransactionHistory(ctx)],
    [MAIN_MENU_BUTTONS.HELP, () => renderHelpScreen(ctx)],
  ];
  const matchedReplyMenu = replyMenuRoutes.find(([label]) => normalizeButtonLabel(label) === normalizedText);
  if (matchedReplyMenu) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await matchedReplyMenu[1]();
    return;
  }

  // Handle active conversational wizard step
  const session: BotSession = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
  const draft = { ...session.draft_data };

  if (session.state === "deposit_enter_amount") {
    const cleanedNum = parseFloat(text.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(cleanedNum) || cleanedNum <= 0) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ Please enter a valid positive USD amount (for example: <code>15</code> or <code>25.50</code>).",
      });
      return;
    }
    await createAndShowDepositInvoice(ctx, draft, cleanedNum);
    return;
  }

  if (session.state === "task_enter_title") {
    const cleanTitle = sanitizeString(text, 100);
    if (cleanTitle.length < 3) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ Title must be at least 3 characters long. Please try again:",
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_description", {
      ...draft,
      title: cleanTitle,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "📝 <b>Step 2/7: Description &amp; Instructions</b>\n\nDescribe step-by-step what workers must do (5–800 characters):",
      inlineKeyboard: [[{ text: "❌ Cancel", callback_data: "tsk:cancel" }]],
    });
    return;
  }

  if (session.state === "task_enter_description") {
    const cleanDesc = sanitizeString(text, 800);
    if (cleanDesc.length < 5) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ Description must be at least 5 characters long. Please provide clear instructions:",
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_select_category", {
      ...draft,
      description: cleanDesc,
    });

    const catButtons: InlineButton[][] = [];
    for (let i = 0; i < TASK_CATEGORIES.length; i += 2) {
      const row: InlineButton[] = [
        { text: TASK_CATEGORIES[i], callback_data: `tsk:cat:${TASK_CATEGORIES[i]}` },
      ];
      if (TASK_CATEGORIES[i + 1]) {
        row.push({ text: TASK_CATEGORIES[i + 1], callback_data: `tsk:cat:${TASK_CATEGORIES[i + 1]}` });
      }
      catButtons.push(row);
    }
    catButtons.push([{ text: "❌ Cancel", callback_data: "tsk:cancel" }]);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "🏷 <b>Step 3/7: Select Task Category</b>",
      inlineKeyboard: catButtons,
    });
    return;
  }

  if (session.state === "task_enter_url") {
    const urlRes = validateTaskUrlInput(text);
    if (!urlRes.ok) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ ${escapeHtml(urlRes.error)}`,
        inlineKeyboard: [
          [{ text: "⏭ Skip Target URL", callback_data: "tsk:url:skip" }],
          [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
        ],
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_reward", {
      ...draft,
      targetUrl: urlRes.url,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        "🪙 <b>Step 5/7: Reward Per Worker</b>",
        "",
        `Allowed: <b>${formatCoinsAmount(config.min_task_reward_usd)}</b> ($${config.min_task_reward_usd}) up to <b>${formatCoinsAmount(config.max_task_reward_usd)}</b> ($${config.max_task_reward_usd}).`,
        "Tap a preset or type Coins (e.g. <code>50</code>) or USD (e.g. <code>$0.05</code>):",
      ].join("\n"),
      inlineKeyboard: [
        [
          { text: "50 Coins ($0.05)", callback_data: "tsk:rwd:0.05" },
          { text: "75 Coins ($0.075)", callback_data: "tsk:rwd:0.075" },
        ],
        [
          { text: "100 Coins ($0.10)", callback_data: "tsk:rwd:0.1" },
          { text: "250 Coins ($0.25)", callback_data: "tsk:rwd:0.25" },
        ],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
    });
    return;
  }

  if (session.state === "task_enter_reward") {
    const parsed = parseTaskRewardInput(text);
    if (!parsed.ok) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ ${escapeHtml(parsed.error)}`,
      });
      return;
    }
    if (parsed.usd < config.min_task_reward_usd || parsed.usd > config.max_task_reward_usd) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ Reward must be between <b>${formatCoinsAmount(config.min_task_reward_usd)}</b> ($${config.min_task_reward_usd}) and <b>${formatCoinsAmount(config.max_task_reward_usd)}</b> ($${config.max_task_reward_usd}).`,
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_slots", {
      ...draft,
      rewardUsd: parsed.usd,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `👥 <b>Step 6/7: Total Worker Slots</b>\n\nEnter how many workers can complete this task (${config.min_task_slots}–${config.max_task_slots}):`,
      inlineKeyboard: [
        [
          { text: "10 Slots", callback_data: "tsk:slt:10" },
          { text: "25 Slots", callback_data: "tsk:slt:25" },
          { text: "50 Slots", callback_data: "tsk:slt:50" },
          { text: "100 Slots", callback_data: "tsk:slt:100" },
        ],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
    });
    return;
  }

  if (session.state === "task_enter_slots") {
    const slots = parseInt(text.replace(/[^0-9]/g, ""), 10);
    if (!Number.isFinite(slots) || slots < config.min_task_slots || slots > config.max_task_slots) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ Slots must be a whole number between ${config.min_task_slots} and ${config.max_task_slots}.`,
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_proof", {
      ...draft,
      slots,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "📸 <b>Step 7/7: Proof Requirements</b>\n\nWhat must workers show in their proof screenshot?",
      inlineKeyboard: [
        [{ text: "Use Default (Screenshot showing completed action)", callback_data: "tsk:prf:default" }],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
    });
    return;
  }

  if (session.state === "task_enter_proof") {
    const cleanProof = sanitizeString(text, 450);
    if (cleanProof.length < 5) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ Please enter at least 5 characters describing the required proof.",
      });
      return;
    }
    await renderTaskConfirmationSummary(ctx, { ...draft, proofInstructions: cleanProof });
    return;
  }

  if (session.state === "submission_enter_reject_reason" && draft.submissionId) {
    const cleanReason = sanitizeString(text, 250);
    if (cleanReason.length < 3) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ Please enter a rejection reason (at least 3 characters) so the worker understands why.",
      });
      return;
    }
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await executeAdvertiserSubmissionReview(ctx, draft.submissionId, "rejected", cleanReason);
    return;
  }

  // Fallback for unexpected message
  await renderMainMenu(ctx);
}

export async function handleAdvertiserCallback(
  ctx: AdvertiserBotContext,
  callbackQuery: any
): Promise<void> {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;
  const cbData = String(callbackQuery.data || "");
  const messageId = callbackQuery.message?.message_id ? Number(callbackQuery.message.message_id) : null;

  await callAdvertiserTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQuery.id,
  });

  if (advertiser.status !== "active") {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `🚫 Your advertiser account is currently <b>${escapeHtml(advertiser.status)}</b>. Please contact ${escapeHtml(config.support_handle)}.`,
    });
    return;
  }

  // Main menu routes
  if (cbData === "menu:home") {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    return await renderMainMenu(ctx, messageId);
  }
  if (cbData === "menu:account") return await renderAccountScreen(ctx, messageId);
  if (cbData === "menu:wallet") return await renderWalletScreen(ctx, messageId);
  if (cbData === "menu:deposit") {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    return await renderDepositProviderMenu(ctx, messageId);
  }
  if (cbData === "menu:create_task") return await startCreateTaskWizard(ctx, messageId);
  if (cbData === "menu:campaigns") return await renderCampaignsOrTasksList(ctx, "campaigns", messageId);
  if (cbData === "menu:tasks") return await renderCampaignsOrTasksList(ctx, "tasks", messageId);
  if (cbData === "menu:submissions") return await renderPendingSubmissionsList(ctx, messageId);
  if (cbData === "menu:history") return await renderTransactionHistory(ctx, messageId);
  if (cbData === "menu:help") return await renderHelpScreen(ctx, messageId);

  // Deposit callbacks
  if (cbData === "dep:prov:nowpayments") {
    return await handleDepositProviderSelection(ctx, "nowpayments", messageId);
  }
  if (cbData === "dep:prov:faucetpay") {
    return await handleDepositProviderSelection(ctx, "faucetpay", messageId);
  }
  if (cbData.startsWith("dep:net:")) {
    const code = cbData.slice("dep:net:".length);
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    const provider = session.draft_data.provider === "faucetpay" ? "faucetpay" : "nowpayments";
    return await promptDepositAmount(ctx, provider, code, messageId);
  }
  if (cbData.startsWith("dep:amt:")) {
    const usd = parseFloat(cbData.slice("dep:amt:".length));
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    return await createAndShowDepositInvoice(ctx, session.draft_data, usd, messageId);
  }

  // Task creation callbacks
  if (cbData === "tsk:cancel") {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    return await renderMainMenu(ctx, messageId);
  }
  if (cbData.startsWith("tsk:cat:")) {
    const category = sanitizeString(cbData.slice("tsk:cat:".length), 32);
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_url", {
      ...session.draft_data,
      category: TASK_CATEGORIES.includes(category) ? category : "Other",
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "🔗 <b>Step 4/7: Target URL</b>\n\nEnter the link workers should visit (e.g. <code>https://t.me/YourChannel</code> or website URL), or tap Skip:",
      inlineKeyboard: [
        [{ text: "⏭ Skip Target URL", callback_data: "tsk:url:skip" }],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
      editMessageId: messageId,
    });
    return;
  }
  if (cbData === "tsk:url:skip") {
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_reward", {
      ...session.draft_data,
      targetUrl: "",
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        "🪙 <b>Step 5/7: Reward Per Worker</b>",
        "",
        `Allowed: <b>${formatCoinsAmount(config.min_task_reward_usd)}</b> ($${config.min_task_reward_usd}) up to <b>${formatCoinsAmount(config.max_task_reward_usd)}</b> ($${config.max_task_reward_usd}).`,
        "Tap a preset or type Coins (e.g. <code>50</code>) or USD (e.g. <code>$0.05</code>):",
      ].join("\n"),
      inlineKeyboard: [
        [
          { text: "50 Coins ($0.05)", callback_data: "tsk:rwd:0.05" },
          { text: "75 Coins ($0.075)", callback_data: "tsk:rwd:0.075" },
        ],
        [
          { text: "100 Coins ($0.10)", callback_data: "tsk:rwd:0.1" },
          { text: "250 Coins ($0.25)", callback_data: "tsk:rwd:0.25" },
        ],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
      editMessageId: messageId,
    });
    return;
  }
  if (cbData.startsWith("tsk:rwd:")) {
    const rewardUsd = parseFloat(cbData.slice("tsk:rwd:".length));
    if (!Number.isFinite(rewardUsd) || rewardUsd < config.min_task_reward_usd || rewardUsd > config.max_task_reward_usd) {
      return;
    }
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_slots", {
      ...session.draft_data,
      rewardUsd,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `👥 <b>Step 6/7: Total Worker Slots</b>\n\nEnter how many workers can complete this task (${config.min_task_slots}–${config.max_task_slots}):`,
      inlineKeyboard: [
        [
          { text: "10 Slots", callback_data: "tsk:slt:10" },
          { text: "25 Slots", callback_data: "tsk:slt:25" },
          { text: "50 Slots", callback_data: "tsk:slt:50" },
          { text: "100 Slots", callback_data: "tsk:slt:100" },
        ],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
      editMessageId: messageId,
    });
    return;
  }
  if (cbData.startsWith("tsk:slt:")) {
    const slots = parseInt(cbData.slice("tsk:slt:".length), 10);
    if (!Number.isFinite(slots) || slots < config.min_task_slots || slots > config.max_task_slots) {
      return;
    }
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_proof", {
      ...session.draft_data,
      slots,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: "📸 <b>Step 7/7: Proof Requirements</b>\n\nWhat must workers show in their proof screenshot?",
      inlineKeyboard: [
        [{ text: "Use Default (Screenshot showing completed action)", callback_data: "tsk:prf:default" }],
        [{ text: "❌ Cancel", callback_data: "tsk:cancel" }],
      ],
      editMessageId: messageId,
    });
    return;
  }
  if (cbData === "tsk:prf:default") {
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await renderTaskConfirmationSummary(
      ctx,
      {
        ...session.draft_data,
        proofInstructions: "Upload a clear screenshot proving you completed all task steps.",
      },
      messageId
    );
    return;
  }
  if (cbData === "tsk:confirm") {
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    const d = session.draft_data;
    if (session.state !== "task_confirm" || !d.title || !d.rewardUsd || !d.slots) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "⚠️ Task draft expired or already submitted. Please start again.",
        inlineKeyboard: [[{ text: "➕ Create Task", callback_data: "menu:create_task" }]],
        editMessageId: messageId,
      });
      return;
    }

    const idempotencyKey =
      typeof d.confirmIdempotencyKey === "string" && d.confirmIdempotencyKey.length > 0
        ? d.confirmIdempotencyKey
        : `camp_${advertiser.id.slice(0, 8)}_${callbackQuery.id || Date.now()}`;

    const { data: rpcRes, error } = await supabaseAdmin.rpc("create_advertiser_campaign_and_task_atomic", {
      p_advertiser_id: advertiser.id,
      p_title: d.title,
      p_description: d.description,
      p_category: d.category || "Other",
      p_target_url: d.targetUrl || "",
      p_reward_per_worker: Number(d.rewardUsd),
      p_total_slots: Number(d.slots),
      p_proof_instructions: d.proofInstructions || "Upload a clear screenshot proving completion.",
      p_allowed_countries: ["International"],
      p_job_length: 5,
      p_idempotency_key: idempotencyKey,
    });

    if (error || !rpcRes?.success) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ Could not launch task: ${escapeHtml(rpcRes?.error || error?.message || "Unexpected error")}`,
        inlineKeyboard: [
          [{ text: "💳 Deposit Funds", callback_data: "menu:deposit" }],
          [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
        ],
        editMessageId: messageId,
      });
      return;
    }

    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);

    const workerEscrowAmt = Number(rpcRes.worker_pool_amount ?? d.workerPool ?? Number(d.rewardUsd) * Number(d.slots));
    const feeChargedAmt = Number(rpcRes.platform_fee_amount ?? d.feeAmount ?? 0);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      advertiserId: advertiser.id,
      eventKey: "campaign_published",
      referenceId: rpcRes.campaign_id,
      text: [
        "🎉 <b>Task Published Live to Payvora Marketplace!</b>",
        "",
        `📝 <b>Task:</b> ${escapeHtml(d.title)}`,
        `🪙 <b>Reward / Worker:</b> ${escapeHtml(formatMoneyWithCoins(d.rewardUsd))}`,
        `👥 <b>Slots:</b> ${d.slots}`,
        `🔒 <b>Worker Escrow Reserved:</b> ${escapeHtml(formatMoneyWithCoins(workerEscrowAmt))}`,
        `🏛 <b>Platform Fee Charged:</b> ${escapeHtml(formatMoneyWithCoins(feeChargedAmt))}`,
        `💰 <b>Total Charged:</b> ${escapeHtml(formatMoneyWithCoins(rpcRes.gross_budget))}`,
        `💼 <b>Remaining Available:</b> ${escapeHtml(formatMoneyWithCoins(rpcRes.available_balance))}`,
        "",
        "You will receive instant alerts right here whenever a worker submits proof for review.",
      ].join("\n"),
      inlineKeyboard: [
        [{ text: "📢 My Campaigns", callback_data: "menu:campaigns" }],
        [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
      ],
      editMessageId: messageId,
    });
    return;
  }

  // Campaign actions
  if (cbData.startsWith("cmp:view:")) {
    const cid = cbData.slice("cmp:view:".length);
    if (isValidUuid(cid)) return await renderCampaignDetail(ctx, cid, messageId);
  }
  if (cbData.startsWith("cmp:pause:") || cbData.startsWith("cmp:resume:")) {
    const isPause = cbData.startsWith("cmp:pause:");
    const cid = cbData.slice(isPause ? "cmp:pause:".length : "cmp:resume:".length);
    if (isValidUuid(cid)) {
      await supabaseAdmin.rpc("update_advertiser_campaign_status_atomic", {
        p_campaign_id: cid,
        p_actor_type: "advertiser",
        p_actor_id: advertiser.id,
        p_new_status: isPause ? "paused" : "active",
        p_reason: isPause ? "Paused by advertiser in Telegram Bot" : "Resumed by advertiser in Telegram Bot",
      });
      return await renderCampaignDetail(ctx, cid, messageId);
    }
  }
  if (cbData.startsWith("cmp:cancel:")) {
    const cid = cbData.slice("cmp:cancel:".length);
    if (isValidUuid(cid)) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "🛑 <b>Confirm Campaign Cancellation?</b>\n\nUnused worker reward funds from open slots will refund immediately to your Available Balance. Pending worker submissions remain held until reviewed, and the upfront campaign platform fee is non-refundable.",
        inlineKeyboard: [
          [{ text: "✅ Yes, Cancel & Refund Escrow", callback_data: `cmp:cancel_ok:${cid}` }],
          [{ text: "⬅️ Keep Campaign", callback_data: `cmp:view:${cid}` }],
        ],
        editMessageId: messageId,
      });
      return;
    }
  }
  if (cbData.startsWith("cmp:cancel_ok:")) {
    const cid = cbData.slice("cmp:cancel_ok:".length);
    if (isValidUuid(cid)) {
      const { data: res } = await supabaseAdmin.rpc("update_advertiser_campaign_status_atomic", {
        p_campaign_id: cid,
        p_actor_type: "advertiser",
        p_actor_id: advertiser.id,
        p_new_status: "cancelled",
        p_reason: "Cancelled by advertiser in Telegram Bot",
      });
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: res?.success
          ? `🛑 <b>Campaign Cancelled</b>\n\n↩️ Refunded to Available Balance: <b>${escapeHtml(formatMoneyWithCoins(res.refunded_amount || 0))}</b>\n⏳ Pending Submissions Held: <b>${res.pending_held_count || 0}</b>`
          : `❌ ${escapeHtml(res?.error || "Could not cancel campaign.")}`,
        inlineKeyboard: [
          [{ text: "💼 My Wallet", callback_data: "menu:wallet" }],
          [{ text: "🏠 Main Menu", callback_data: "menu:home" }],
        ],
        editMessageId: messageId,
      });
      return;
    }
  }

  // Submission review callbacks
  if (cbData.startsWith("sub:view:")) {
    const subId = cbData.slice("sub:view:".length);
    if (isValidUuid(subId)) return await renderSubmissionProofDetail(ctx, subId);
  }
  if (cbData.startsWith("sub:app:")) {
    const subId = cbData.slice("sub:app:".length);
    if (isValidUuid(subId)) {
      return await executeAdvertiserSubmissionReview(ctx, subId, "approved", null, messageId);
    }
  }
  if (cbData.startsWith("sub:rej:")) {
    const subId = cbData.slice("sub:rej:".length);
    if (isValidUuid(subId)) {
      await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "submission_enter_reject_reason", {
        submissionId: subId,
      });
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: "❌ <b>Reject Submission</b>\n\nTap a quick reason below or type your custom rejection reason:",
        inlineKeyboard: [
          [{ text: "1️⃣ Screenshot unclear / incomplete", callback_data: `sub:rejq:0:${subId}` }],
          [{ text: "2️⃣ Wrong username / account", callback_data: `sub:rejq:1:${subId}` }],
          [{ text: "3️⃣ Task step not completed", callback_data: `sub:rejq:2:${subId}` }],
          [{ text: "⬅️ Back to Queue", callback_data: "menu:submissions" }],
        ],
        editMessageId: messageId,
      });
      return;
    }
  }
  if (cbData.startsWith("sub:rejq:")) {
    const rest = cbData.slice("sub:rejq:".length);
    const idx = parseInt(rest.slice(0, 1), 10);
    const subId = rest.slice(2);
    if (isValidUuid(subId)) {
      await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
      const reason = QUICK_REJECT_REASONS[idx] || QUICK_REJECT_REASONS[0];
      return await executeAdvertiserSubmissionReview(ctx, subId, "rejected", reason, messageId);
    }
  }

  await renderMainMenu(ctx, messageId);
}
