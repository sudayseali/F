// supabase/functions/_shared/advertiser/bot-handlers.ts
// Complete 10-Language Pure-Telegram Bot workflows for Payvora Advertisers:
// Account, Wallet, Automatic Deposits (NOWPayments + FaucetPay + QR), Guided Task Creation,
// Campaigns Management, Tasks Overview, Submission Proof Review, Ledger History, Language Switcher, & Support.

import {
  COINS_PER_USD,
  formatCoinsAmount,
  formatUsdAmount,
  isValidUuid,
  sanitizeString,
} from "../validation.ts";
import {
  BotLang,
  buildLanguagePickerRows,
  getBotLanguageMeta,
  isSupportedBotLang,
  resolveBotLanguage,
} from "../bot-i18n.ts";
import {
  AdvertiserRecord,
  AdvertiserRuntimeConfig,
  AdvertiserWalletRecord,
  BotSession,
  clearBotSession,
  getBotSession,
  resolveAdvertiserLang,
  saveBotSession,
  setAdvertiserPreferredLanguage,
} from "./auth-and-state.ts";
import {
  buildMainMenuReplyKeyboard,
  callAdvertiserTelegramApi,
  escapeHtml,
  formatMoneyWithCoins,
  getCategoryButtonLabel,
  getCategoryEmoji,
  InlineButton,
  resolveTaskCategoryForTarget,
  sendLoggedAdvertiserMessage,
  sendLoggedAdvertiserPhoto,
  sendLoggedAdvertiserQrPhoto,
  TASK_CATEGORIES,
} from "./bot-ui.ts";
import { AdvBotTexts, getAdvBotTexts, matchReplyMenuAction, MenuAction } from "./i18n.ts";
import {
  buildFaucetPayCheckoutUrl,
  createFaucetPayCallbackSignature,
  createNowPaymentsDeposit,
  fetchNowPaymentsMinDepositUsd,
  fetchSupportedFaucetPayAssets,
  fetchSupportedNowPaymentsNetworks,
  isFaucetPayConfigured,
  isNowPaymentsConfigured,
  NOWPAYMENTS_CANDIDATE_NETWORKS,
  FAUCETPAY_CANDIDATE_ASSETS,
} from "./payments.ts";
import { notifyWorkerOfAdvertiserDecision } from "./notifications.ts";
import { generateQrPngBytes } from "./qr.ts";

export interface AdvertiserBotContext {
  supabaseAdmin: any;
  advertiser: AdvertiserRecord;
  wallet: AdvertiserWalletRecord;
  config: AdvertiserRuntimeConfig;
  chatId: number;
  clientIp: string;
  lang?: BotLang;
}

function resolveCtxLang(ctx: AdvertiserBotContext): BotLang {
  return ctx.lang || resolveAdvertiserLang(ctx.advertiser);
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

function parseTaskRewardInput(
  rawInput: string,
  t: AdvBotTexts
): { ok: true; usd: number } | { ok: false; error: string } {
  const cleaned = rawInput.trim().toLowerCase();
  if (!cleaned) return { ok: false, error: t.errRewardEmpty };

  const explicitUsd = cleaned.startsWith("$") || cleaned.includes("usd");
  const explicitCoins = cleaned.includes("coin");
  const numericStr = cleaned.replace(/[^0-9.]/g, "");
  const val = parseFloat(numericStr);
  if (!Number.isFinite(val) || val <= 0) {
    return { ok: false, error: t.errRewardInvalid };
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

function validateTaskUrlInput(
  raw: string,
  t: AdvBotTexts
): { ok: true; url: string } | { ok: false; error: string } {
  const clean = sanitizeString(raw, 300);
  if (!clean) return { ok: false, error: t.errUrlEmpty };
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: t.errUrlProtocol };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: t.errUrlInvalid };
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
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const counters = await getAdvertiserDashboardCounters(supabaseAdmin, advertiser.id);

  const displayName = advertiser.first_name
    ? escapeHtml(advertiser.first_name)
    : advertiser.username
    ? `@${escapeHtml(advertiser.username)}`
    : t.defaultAdvertiserName;

  const text = [
    t.consoleTitle,
    t.consoleWelcome(displayName),
    "",
    `${t.lblAvailable} ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `${t.lblReserved} ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `${t.lblActiveCampaigns} ${counters.activeCampaigns}  |  ${t.lblCompleted} ${counters.completedCampaigns}`,
    `${t.lblPendingSubmissions} ${counters.pendingSubmissions}`,
    "",
    t.consoleFooter,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    replyKeyboard: buildMainMenuReplyKeyboard(lang),
  });
}

async function renderLanguageMenu(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const curMeta = getBotLanguageMeta(lang);

  const pickerRows = buildLanguagePickerRows("lang:set", lang);
  const keyboard: InlineButton[][] = [
    ...pickerRows,
    [{ text: t.btnMainMenu, callback_data: "menu:home" }],
  ];

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: `${t.langMenuTitle}\n\n${t.langMenuBody(`${curMeta.flag} ${curMeta.nativeLabel}`)}`,
    inlineKeyboard: keyboard,
    editMessageId,
  });
}

async function renderAccountScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, wallet, chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const curMeta = getBotLanguageMeta(lang);
  const counters = await getAdvertiserDashboardCounters(supabaseAdmin, advertiser.id);
  const statusEmoji = advertiser.status === "active" ? t.statusActive : t.statusSuspended;

  const text = [
    t.accountTitle,
    "",
    `${t.lblTelegramId} <code>${advertiser.telegram_id}</code>`,
    `${t.lblAccountRef} <code>${advertiser.id.slice(0, 8)}</code>`,
    `${t.lblUsername} ${advertiser.username ? `@${escapeHtml(advertiser.username)}` : t.notSet}`,
    `${t.lblStatus} ${statusEmoji}`,
    `${t.lblRegistered} ${new Date(advertiser.created_at).toISOString().slice(0, 10)}`,
    `${t.lblLanguage} ${curMeta.flag} ${escapeHtml(curMeta.nativeLabel)}`,
    "",
    `${t.lblAvailBalance} ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `${t.lblResBalance} ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `${t.lblTotalDeposited} $${formatUsdAmount(wallet.total_deposited, 4)}`,
    `${t.lblTotalCampaignSpend} $${formatUsdAmount(wallet.total_spent, 4)}`,
    `${t.lblActiveCampaigns} ${counters.activeCampaigns}`,
    `${t.lblCompleted} ${counters.completedCampaigns}`,
    `${t.lblPendingSubmissions} ${counters.pendingSubmissions}`,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [
      [
        { text: t.btnDepositFunds, callback_data: "menu:deposit" },
        { text: t.btnCreateTask, callback_data: "menu:create_task" },
      ],
      [
        { text: t.btnLanguage, callback_data: "lang:menu" },
        { text: t.btnMainMenu, callback_data: "menu:home" },
      ],
    ],
    editMessageId,
  });
}

async function renderWalletScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { wallet, chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);

  const text = [
    t.walletTitle,
    t.walletSubtitle,
    "",
    `${t.lblAvailBalance} ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    `${t.lblResInCampaigns} ${escapeHtml(formatMoneyWithCoins(wallet.reserved_balance))}`,
    `${t.lblTotalDeposited} $${formatUsdAmount(wallet.total_deposited, 4)}`,
    `${t.lblTotalSpent} $${formatUsdAmount(wallet.total_spent, 4)}`,
    `${t.lblTotalRefunded} $${formatUsdAmount(wallet.total_refunded, 4)}`,
    "",
    t.conversionRateNote,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [
      [
        { text: t.btnDepositFunds, callback_data: "menu:deposit" },
        { text: t.btnTxHistory, callback_data: "menu:history" },
      ],
      [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const showNow = config.enable_nowpayments_deposit !== false;
  const showFp = config.enable_faucetpay_deposit !== false;

  if (!showNow && !showFp) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        t.depositTitle,
        "",
        t.depositsPausedTitle,
        t.depositsPausedBody,
      ].join("\n"),
      inlineKeyboard: [[{ text: t.btnMainMenu, callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const nowOk = isNowPaymentsConfigured();
  const fpOk = isFaucetPayConfigured();

  const providerLines: string[] = [];
  const keyboard: InlineButton[][] = [];

  if (showNow) {
    providerLines.push(
      `• <b>${t.providerNowLabel}:</b> ${nowOk ? `${t.providerStatusActive} (USDT / USDC)` : t.providerStatusPending}`
    );
    keyboard.push([
      {
        text: nowOk ? t.providerNowBtnActive : t.providerNowBtnCheck,
        callback_data: "dep:prov:nowpayments",
      },
    ]);
  }
  if (showFp) {
    providerLines.push(
      `• <b>${t.providerFpLabel}:</b> ${fpOk ? t.providerStatusActive : t.providerStatusPending}`
    );
    keyboard.push([
      {
        text: fpOk ? t.providerFpBtnActive : t.providerFpBtnCheck,
        callback_data: "dep:prov:faucetpay",
      },
    ]);
  }
  keyboard.push([{ text: t.btnMainMenu, callback_data: "menu:home" }]);

  const text = [
    t.depositTitle,
    t.minMaxDepositLine(config.min_deposit_usd.toFixed(2), config.max_deposit_usd.toFixed(2)),
    "",
    t.chooseProviderPrompt,
    ...providerLines,
    "",
    t.depositAutoCreditNote,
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
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);

  if (!isDepositProviderEnabled(config, provider)) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    const label = provider === "nowpayments" ? t.providerNowLabel : t.providerFpLabel;
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        t.providerDisabledTitle(label),
        "",
        t.providerDisabledBody(label),
      ].join("\n"),
      inlineKeyboard: [
        [{ text: t.btnViewProviders, callback_data: "menu:deposit" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
          t.nowUnavailableTitle,
          "",
          escapeHtml(res.error || "NOWPayments merchant account is not configured yet."),
          "",
          t.nowUnavailableHint,
        ].join("\n"),
        inlineKeyboard: [
          [{ text: t.btnBackToProviders, callback_data: "menu:deposit" }],
          [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
    buttons.push([{ text: t.btnBack, callback_data: "menu:deposit" }]);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.selectNowNetworkTitle}\n\n${t.selectNowNetworkBody}`,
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
        t.fpUnavailableTitle,
        "",
        escapeHtml(fpRes.error || "FaucetPay Merchant API is not enabled on this server yet."),
      ].join("\n"),
      inlineKeyboard: [
        [{ text: t.btnBackToProviders, callback_data: "menu:deposit" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
  buttons.push([{ text: t.btnBack, callback_data: "menu:deposit" }]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: `${t.selectFpAssetTitle}\n\n${t.selectFpAssetBody}`,
    inlineKeyboard: buttons,
    editMessageId,
  });
}

export function resolveEffectiveDepositMinUsd(
  configMinUsd: number,
  providerMinUsd: number | null | undefined,
  maxUsd: number
): { effectiveMinUsd: number; providerEnforced: boolean } {
  const safeConfigMin = Math.max(0.5, Number.isFinite(configMinUsd) ? configMinUsd : 5.0);
  const safeMax = Math.max(safeConfigMin, Number.isFinite(maxUsd) ? maxUsd : 500.5);
  const cleanProviderMin = Number(providerMinUsd);
  if (Number.isFinite(cleanProviderMin) && cleanProviderMin > safeConfigMin) {
    const ceiled = Math.ceil(cleanProviderMin * 100) / 100;
    return {
      effectiveMinUsd: Math.min(safeMax, ceiled),
      providerEnforced: true,
    };
  }
  return {
    effectiveMinUsd: Math.min(safeMax, safeConfigMin),
    providerEnforced: false,
  };
}

export function buildDepositQuickAmountRows(
  effectiveMinUsd: number,
  maxUsd: number,
  cancelLabel: string
): InlineButton[][] {
  const presets = [5, 10, 25, 50, 100, 250];
  const candidates: number[] = [];

  if (Number.isFinite(effectiveMinUsd) && effectiveMinUsd > 0 && effectiveMinUsd <= maxUsd) {
    const roundedMin = Math.round(effectiveMinUsd * 100) / 100;
    if (!presets.some((p) => Math.abs(p - roundedMin) < 0.01)) {
      candidates.push(roundedMin);
    }
  }

  for (const amt of presets) {
    if (amt >= effectiveMinUsd && amt <= maxUsd) {
      candidates.push(amt);
    }
  }

  if (candidates.length === 0 && maxUsd > 0) {
    candidates.push(Math.round(Math.min(effectiveMinUsd, maxUsd) * 100) / 100);
  }

  const makeBtn = (val: number): InlineButton => {
    const label = Number.isInteger(val) ? `$${val}` : `$${val.toFixed(2)}`;
    const cbVal = Number.isInteger(val) ? String(val) : val.toFixed(2);
    return { text: label, callback_data: `dep:amt:${cbVal}` };
  };

  const rows: InlineButton[][] = [];
  const firstRowCount = candidates.length > 4 ? Math.min(4, candidates.length) : candidates.length;
  if (firstRowCount > 0) {
    rows.push(candidates.slice(0, firstRowCount).map(makeBtn));
  }
  for (let i = firstRowCount; i < candidates.length; i += 4) {
    rows.push(candidates.slice(i, i + 4).map(makeBtn));
  }
  rows.push([{ text: cancelLabel, callback_data: "menu:deposit" }]);
  return rows;
}

async function promptDepositAmount(
  ctx: AdvertiserBotContext,
  provider: "nowpayments" | "faucetpay",
  providerCode: string,
  editMessageId?: number | null
) {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);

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
      text: t.unsupportedAssetErr,
      inlineKeyboard: [[{ text: t.btnDepositFunds, callback_data: "menu:deposit" }]],
      editMessageId,
    });
    return;
  }

  const providerMinUsd =
    provider === "nowpayments"
      ? await fetchNowPaymentsMinDepositUsd(option.providerCode)
      : null;

  const { effectiveMinUsd, providerEnforced } = resolveEffectiveDepositMinUsd(
    config.min_deposit_usd,
    providerMinUsd,
    config.max_deposit_usd
  );

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "deposit_enter_amount", {
    provider,
    asset: option.asset,
    network: option.network,
    providerCode: option.providerCode,
    label: option.label,
    effectiveMinUsd,
  });

  const promptLines = [
    t.enterDepositAmountTitle,
    `${t.lblSelected} <b>${escapeHtml(option.label)}</b>`,
    "",
    t.enterDepositAmountPrompt(effectiveMinUsd.toFixed(2), config.max_deposit_usd.toFixed(2)),
  ];
  if (providerEnforced) {
    promptLines.push("", t.networkMinNotice(effectiveMinUsd.toFixed(2)));
  }

  const quickRows = buildDepositQuickAmountRows(
    effectiveMinUsd,
    config.max_deposit_usd,
    t.btnCancel
  );
  if (provider === "nowpayments" && providerEnforced) {
    // Offer direct network switch right above Cancel if this network has a higher fee minimum
    quickRows.splice(quickRows.length - 1, 0, [
      { text: t.btnChangeNetwork, callback_data: "dep:prov:nowpayments" },
    ]);
  }

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: promptLines.join("\n"),
    inlineKeyboard: quickRows,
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
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);

  const provider = sessionDraft.provider as "nowpayments" | "faucetpay";
  const asset = String(sessionDraft.asset || "");
  const network = String(sessionDraft.network || "");
  const providerCode = String(sessionDraft.providerCode || "");

  if (!provider || !asset || !network || !providerCode || !isDepositProviderEnabled(config, provider)) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await renderDepositProviderMenu(ctx, editMessageId);
    return;
  }

  const sessionMin = Number(sessionDraft.effectiveMinUsd);
  const minAmt =
    Number.isFinite(sessionMin) && sessionMin > config.min_deposit_usd
      ? sessionMin
      : config.min_deposit_usd;
  const amountUsd = Math.round(rawUsdAmount * 100) / 100;

  if (!Number.isFinite(amountUsd) || amountUsd < minAmt || amountUsd > config.max_deposit_usd) {
    const errButtons: InlineButton[][] = [];
    if (provider === "nowpayments") {
      errButtons.push([{ text: t.btnChangeNetwork, callback_data: "dep:prov:nowpayments" }]);
    }
    errButtons.push([{ text: t.btnCancel, callback_data: "menu:deposit" }]);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.depositRangeErr(minAmt.toFixed(2), config.max_deposit_usd.toFixed(2)),
      inlineKeyboard: errButtons,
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
      const keyboard: InlineButton[][] = [];
      if (created.suggestedMinUsd && created.suggestedMinUsd > 0 && created.suggestedMinUsd <= config.max_deposit_usd) {
        const safeSuggested = Math.ceil(created.suggestedMinUsd * 100) / 100;
        await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "deposit_enter_amount", {
          ...sessionDraft,
          effectiveMinUsd: safeSuggested,
        });
        const suggestedLabel = Number.isInteger(safeSuggested) ? `$${safeSuggested}` : `$${safeSuggested.toFixed(2)}`;
        const suggestedCbVal = Number.isInteger(safeSuggested) ? String(safeSuggested) : safeSuggested.toFixed(2);
        keyboard.push([{ text: `${t.btnDepositFunds} (${suggestedLabel})`, callback_data: `dep:amt:${suggestedCbVal}` }]);
      } else {
        keyboard.push([{ text: t.btnTryAgain, callback_data: `dep:net:${providerCode}` }]);
      }
      keyboard.push(
        [{ text: t.btnChangeNetwork, callback_data: "dep:prov:nowpayments" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }]
      );

      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.nowCreateInvoiceErr(escapeHtml(created.error || "Unknown error")),
        inlineKeyboard: keyboard,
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
      t.nowInvoiceTitle,
      "",
      `${t.lblOrderId} <code>${escapeHtml(orderId)}</code>`,
      `${t.lblAmount} $${amountUsd.toFixed(2)} USD (${escapeHtml(formatCoinsAmount(amountUsd))})`,
      `${t.lblSendExactly} <code>${created.payAmount}</code> <b>${escapeHtml(asset)} (${escapeHtml(network)})</b>`,
      "",
      t.lblDepositAddress,
      `<code>${escapeHtml(created.payAddress)}</code>`,
      "",
      t.nowQrHint,
      t.nowNetworkWarning(escapeHtml(asset), escapeHtml(network)),
      t.nowAutoConfirmNote,
    ].join("\n");

    const nowQrPng = await generateQrPngBytes(created.payAddress, {
      title: `PAYVORA • ${asset} (${network})`,
      subtitle: `$${amountUsd.toFixed(2)} USD • SCAN ADDRESS`,
    });

    await sendLoggedAdvertiserQrPhoto(supabaseAdmin, {
      telegramId: chatId,
      advertiserId: advertiser.id,
      eventKey: "deposit_invoice_created",
      referenceId: orderId,
      pngBytes: nowQrPng,
      filename: `${orderId}-qr.png`,
      caption: nowPaymentsCaption,
      inlineKeyboard: [
        [{ text: t.btnCheckWallet, callback_data: "menu:wallet" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
      inlineKeyboard: [[{ text: t.btnBack, callback_data: "menu:deposit" }]],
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
    t.fpInvoiceTitle,
    "",
    `${t.lblOrderId} <code>${escapeHtml(orderId)}</code>`,
    `${t.lblAmount} $${amountUsd.toFixed(2)} USD (${escapeHtml(formatCoinsAmount(amountUsd))})`,
    `${t.lblAsset} ${escapeHtml(asset)} (FaucetPay)`,
    "",
    t.fpQrHint,
  ].join("\n");

  const fpQrPng = await generateQrPngBytes(fpCheckout.checkoutUrl, {
    title: `PAYVORA • FAUCETPAY (${asset})`,
    subtitle: `$${amountUsd.toFixed(2)} USD • SCAN TO PAY`,
  });

  await sendLoggedAdvertiserQrPhoto(supabaseAdmin, {
    telegramId: chatId,
    advertiserId: advertiser.id,
    eventKey: "deposit_invoice_created",
    referenceId: orderId,
    pngBytes: fpQrPng,
    filename: `${orderId}-faucetpay-qr.png`,
    caption: faucetPayCaption,
    inlineKeyboard: [
      [{ text: t.btnPayViaFaucetPay, url: fpCheckout.checkoutUrl }],
      [{ text: t.btnCheckWallet, callback_data: "menu:wallet" }],
      [{ text: t.btnMainMenu, callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function startCreateTaskWizard(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, wallet, config, chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);

  if (wallet.available_balance <= 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: [
        t.btnCreateTask.replace(/^/, ""),
        "",
        `${t.lblAvailBalance} <b>${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}</b>`,
        "",
        t.createTaskNeedFundsBody(String(config.min_task_reward_usd), config.min_task_slots),
      ].join("\n"),
      inlineKeyboard: [
        [{ text: t.btnDepositFunds, callback_data: "menu:deposit" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_title", {});
  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: [
      t.step1Title,
      "",
      t.step1Prompt,
      t.step1Example,
    ].join("\n"),
    inlineKeyboard: [[{ text: t.btnCancel, callback_data: "tsk:cancel" }]],
    editMessageId,
  });
}

async function sendRewardStepPrompt(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { config, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: [
      t.step5Title,
      "",
      t.step5Allowed(
        formatCoinsAmount(config.min_task_reward_usd),
        config.min_task_reward_usd,
        formatCoinsAmount(config.max_task_reward_usd),
        config.max_task_reward_usd
      ),
      t.step5Prompt,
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
      [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
    ],
    editMessageId,
  });
}

async function sendSlotsStepPrompt(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { config, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: `${t.step6Title}\n\n${t.step6Prompt(config.min_task_slots, config.max_task_slots)}`,
    inlineKeyboard: [
      [
        { text: t.slotBtnLabel(10), callback_data: "tsk:slt:10" },
        { text: t.slotBtnLabel(25), callback_data: "tsk:slt:25" },
        { text: t.slotBtnLabel(50), callback_data: "tsk:slt:50" },
        { text: t.slotBtnLabel(100), callback_data: "tsk:slt:100" },
      ],
      [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
    ],
    editMessageId,
  });
}

async function sendProofStepPrompt(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: `${t.step7Title}\n\n${t.step7Prompt}`,
    inlineKeyboard: [
      [{ text: t.btnUseDefaultProof, callback_data: "tsk:prf:default" }],
      [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
    ],
    editMessageId,
  });
}

async function renderTaskConfirmationSummary(
  ctx: AdvertiserBotContext,
  draft: Record<string, any>,
  editMessageId?: number | null
) {
  const { advertiser, wallet, config, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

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

  const displayCategory = getCategoryButtonLabel(draft.category, draft.targetUrl, draft.title);
  const text = [
    t.reviewTitle,
    "",
    `${t.lblTaskTitle} ${escapeHtml(draft.title)}`,
    `${t.lblCategory} ${escapeHtml(displayCategory)}`,
    `${t.lblTargetUrl} ${draft.targetUrl ? escapeHtml(draft.targetUrl) : t.noneLabel}`,
    `${t.lblProofReq} ${escapeHtml(draft.proofInstructions)}`,
    "",
    `${t.lblRewardPerWorker} ${escapeHtml(formatMoneyWithCoins(rewardUsd))}`,
    `${t.lblTotalSlots} ${slots}`,
    `${t.lblWorkerPoolEscrow} $${formatUsdAmount(workerPool, 4)}`,
    `${t.lblPlatformFee(config.platform_fee_percent)} $${formatUsdAmount(feeAmount, 4)}`,
    `${t.lblTotalChargedNow} <b>${escapeHtml(formatMoneyWithCoins(grossBudget))}</b>`,
    "",
    `${t.lblYourAvailBalance} ${escapeHtml(formatMoneyWithCoins(wallet.available_balance))}`,
    hasFunds ? t.reviewFundsOkNote : t.reviewFundsLowNote,
  ].join("\n");

  const buttons: InlineButton[][] = hasFunds
    ? [
        [{ text: t.btnConfirmLaunch, callback_data: "tsk:confirm" }],
        [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
      ]
    : [
        [{ text: t.btnDepositFunds, callback_data: "menu:deposit" }],
        [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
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
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  // Query advertiser_campaigns without PostgREST `task:tasks(...)` embedding because
  // both `advertiser_campaigns.task_id -> tasks.id` and `tasks.campaign_id -> advertiser_campaigns.id`
  // exist in PostgreSQL, which causes PostgREST PGRST201 (ambiguous embedding -> empty list).
  const { data: rows, error } = await supabaseAdmin
    .from("advertiser_campaigns")
    .select("*")
    .eq("advertiser_id", advertiser.id)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    console.error("[ADV_CAMPAIGNS_LIST_ERR]", error.message || error);
  }

  const list = rows || [];
  if (list.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.emptyCampaignsTitle(mode)}\n\n${t.emptyCampaignsBody}`,
      inlineKeyboard: [
        [{ text: t.btnCreateFirstTask, callback_data: "menu:create_task" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
      ],
      editMessageId,
    });
    return;
  }

  const taskIds = Array.from(
    new Set(list.map((c: any) => c.task_id).filter((id: any) => typeof id === "string" && id.length > 0))
  );
  const taskMap = new Map<string, any>();
  if (taskIds.length > 0) {
    const { data: taskRows, error: taskErr } = await supabaseAdmin
      .from("tasks")
      .select("id, current_completions, max_completions, status, target_url, category")
      .in("id", taskIds);
    if (taskErr) {
      console.warn("[ADV_CAMPAIGNS_TASKS_LOOKUP_WARN]", taskErr.message || taskErr);
    }
    for (const tk of taskRows || []) {
      taskMap.set(tk.id, tk);
    }
  }

  const lines = [
    mode === "campaigns" ? t.listCampaignsTitle : t.listTasksTitle,
    "",
  ];
  const buttons: InlineButton[][] = [];

  for (const c of list) {
    const tObj = c.task_id ? taskMap.get(c.task_id) : null;
    const done = Number(tObj?.current_completions || 0);
    const total = Number(tObj?.max_completions || c.total_slots || 0);
    const catEmoji = getCategoryEmoji(c.category || tObj?.category, tObj?.target_url, c.title);
    const catLabel = getCategoryButtonLabel(c.category || tObj?.category, tObj?.target_url, c.title);
    const icon =
      c.status === "active"
        ? "🟢"
        : c.status === "paused"
        ? "⏸"
        : c.status === "completed"
        ? "✅"
        : "🛑";

    lines.push(
      `${icon} ${catEmoji} <b>${escapeHtml(c.title)}</b> · <i>${escapeHtml(catLabel)}</i>`,
      t.campaignProgressLine(escapeHtml(c.status.toUpperCase()), done, total),
      t.campaignBudgetLine(escapeHtml(formatCoinsAmount(c.reward_per_worker)), formatUsdAmount(c.reserved_remaining, 4)),
      ""
    );

    if (c.status === "active" || c.status === "paused") {
      buttons.push([{ text: t.btnManageCampaign(`${catEmoji} ${c.title.slice(0, 24)}`), callback_data: `cmp:view:${c.id}` }]);
    }
  }

  buttons.push([
    { text: t.btnCreateTask, callback_data: "menu:create_task" },
    { text: t.btnMainMenu, callback_data: "menu:home" },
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
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  const { data: camp, error } = await supabaseAdmin
    .from("advertiser_campaigns")
    .select("*")
    .eq("id", campaignId)
    .eq("advertiser_id", advertiser.id)
    .maybeSingle();

  if (error) {
    console.error("[ADV_CAMPAIGN_DETAIL_ERR]", error.message || error);
  }

  if (!camp) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.campaignNotFound,
      inlineKeyboard: [[{ text: t.btnMyCampaigns, callback_data: "menu:campaigns" }]],
      editMessageId,
    });
    return;
  }

  const [{ data: tObj }, { count: pendingCnt }] = await Promise.all([
    camp.task_id
      ? supabaseAdmin
          .from("tasks")
          .select("id, current_completions, max_completions, status, target_url, category")
          .eq("id", camp.task_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabaseAdmin
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("task_id", camp.task_id)
      .eq("status", "pending"),
  ]);

  const campCategoryDisplay = getCategoryButtonLabel(camp.category || tObj?.category, tObj?.target_url, camp.title);

  const text = [
    t.campaignDetailsTitle,
    "",
    `${t.lblTaskTitle} ${escapeHtml(camp.title)}`,
    `${t.lblCategory} ${escapeHtml(campCategoryDisplay)}`,
    `${t.lblStatus} ${escapeHtml(camp.status.toUpperCase())}`,
    `${t.lblCompletedCount} ${Number(tObj?.current_completions || 0)} / ${Number(camp.total_slots)}`,
    `${t.lblPendingReviewCount} ${Number(pendingCnt || 0)}`,
    `${t.lblRewardPerWorker} ${escapeHtml(formatMoneyWithCoins(camp.reward_per_worker))}`,
    `${t.lblWorkerPoolShort} $${formatUsdAmount(camp.worker_pool_amount, 4)} | ${t.lblFeeShort} $${formatUsdAmount(camp.platform_fee_amount, 4)}`,
    `${t.lblTotalBilled} $${formatUsdAmount(camp.gross_budget, 4)}`,
    `${t.lblEscrowRemaining} $${formatUsdAmount(camp.reserved_remaining, 4)}`,
    `${t.lblSpentShort} $${formatUsdAmount(camp.spent_amount, 4)} | ${t.lblRefundedShort} $${formatUsdAmount(camp.refunded_amount, 4)}`,
  ].join("\n");

  const buttons: InlineButton[][] = [];
  if (camp.status === "active") {
    buttons.push([
      { text: t.btnPauseCampaign, callback_data: `cmp:pause:${camp.id}` },
      { text: t.btnCancelRefund, callback_data: `cmp:cancel:${camp.id}` },
    ]);
  } else if (camp.status === "paused") {
    buttons.push([
      { text: t.btnResumeCampaign, callback_data: `cmp:resume:${camp.id}` },
      { text: t.btnCancelRefund, callback_data: `cmp:cancel:${camp.id}` },
    ]);
  }
  buttons.push([
    { text: t.btnPendingSubmissions, callback_data: "menu:submissions" },
    { text: t.btnBack, callback_data: "menu:campaigns" },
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
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  const { data: advTasks } = await supabaseAdmin
    .from("tasks")
    .select("id, title, reward, category, target_url")
    .eq("advertiser_id", advertiser.id)
    .eq("source_type", "advertiser");

  const taskMap = new Map<string, any>();
  for (const tk of advTasks || []) {
    taskMap.set(tk.id, tk);
  }
  const taskIds = Array.from(taskMap.keys());
  if (taskIds.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.submissionsTitle}\n\n${t.noSubmissionsEmpty}`,
      inlineKeyboard: [[{ text: t.btnMainMenu, callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const { data: subs, error: subsErr } = await supabaseAdmin
    .from("submissions")
    .select("id, task_id, user_id, submitted_username, submitted_at, attempt_count")
    .in("task_id", taskIds)
    .eq("status", "pending")
    .order("submitted_at", { ascending: true })
    .limit(8);

  if (subsErr) {
    console.error("[ADV_SUBMISSIONS_LIST_ERR]", subsErr.message || subsErr);
  }

  const list = subs || [];
  if (list.length === 0) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.submissionsTitle}\n\n${t.noPendingCaughtUp}`,
      inlineKeyboard: [[{ text: t.btnMainMenu, callback_data: "menu:home" }]],
      editMessageId,
    });
    return;
  }

  const userIds = Array.from(
    new Set(list.map((s: any) => s.user_id).filter((id: any) => typeof id === "string" && id.length > 0))
  );
  const userMap = new Map<string, any>();
  if (userIds.length > 0) {
    const { data: userRows } = await supabaseAdmin
      .from("users")
      .select("id, username, first_name")
      .in("id", userIds);
    for (const u of userRows || []) {
      userMap.set(u.id, u);
    }
  }

  const lines = [t.submissionsTitle, t.submissionsQueueHint, ""];
  const buttons: InlineButton[][] = [];

  for (const s of list) {
    const tObj = taskMap.get(s.task_id);
    const uObj = userMap.get(s.user_id);
    const worker = s.submitted_username || (uObj?.username ? `@${uObj.username}` : uObj?.first_name || t.defaultWorkerName);
    const catEmoji = getCategoryEmoji(tObj?.category, tObj?.target_url, tObj?.title);

    lines.push(
      `${catEmoji} <b>${escapeHtml(tObj?.title || "Task")}</b> — ${escapeHtml(worker)} (${escapeHtml(formatCoinsAmount(tObj?.reward || 0))})`
    );
    buttons.push([
      { text: t.btnInspect(s.id.slice(0, 6)), callback_data: `sub:view:${s.id}` },
      { text: t.btnApprove, callback_data: `sub:app:${s.id}` },
      { text: t.btnReject, callback_data: `sub:rej:${s.id}` },
    ]);
  }

  buttons.push([{ text: t.btnMainMenu, callback_data: "menu:home" }]);

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: lines.join("\n"),
    inlineKeyboard: buttons,
    editMessageId,
  });
}

async function renderSubmissionProofDetail(ctx: AdvertiserBotContext, submissionId: string) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  let { data: sub, error: subErr } = await supabaseAdmin
    .from("submissions")
    .select("id, task_id, user_id, status, proof_text, proof_files, submitted_username, submitted_at, attempt_count")
    .eq("id", submissionId)
    .maybeSingle();

  if (subErr && ((subErr as any).code === "42703" || String(subErr.message || "").includes("proof_files"))) {
    const legacy = await supabaseAdmin
      .from("submissions")
      .select("id, task_id, user_id, status, proof_text, submitted_username, submitted_at, attempt_count")
      .eq("id", submissionId)
      .maybeSingle();
    sub = legacy.data as any;
    subErr = legacy.error;
  }

  if (subErr) {
    console.error("[ADV_SUBMISSION_DETAIL_ERR]", subErr.message || subErr);
  }

  const [{ data: tObj }, { data: uObj }] = sub
    ? await Promise.all([
        supabaseAdmin
          .from("tasks")
          .select("id, title, reward, advertiser_id, source_type")
          .eq("id", sub.task_id)
          .maybeSingle(),
        sub.user_id
          ? supabaseAdmin
              .from("users")
              .select("id, username, first_name")
              .eq("id", sub.user_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ])
    : [{ data: null }, { data: null }];

  if (!sub || !tObj || tObj.source_type !== "advertiser" || tObj.advertiser_id !== advertiser.id) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.submissionNotFound,
      inlineKeyboard: [[{ text: t.btnBackToQueue, callback_data: "menu:submissions" }]],
    });
    return;
  }

  const worker = uObj?.username ? `@${uObj.username}` : uObj?.first_name || t.defaultWorkerName;
  const proofComment = (sub.submitted_username || "").trim();

  const rawPaths: string[] = [];
  if (Array.isArray((sub as any).proof_files) && (sub as any).proof_files.length > 0) {
    for (const pf of (sub as any).proof_files) {
      const p = pf && typeof pf === "object" ? String((pf as any).path || "").trim() : "";
      if (p) rawPaths.push(p);
    }
  }
  if (rawPaths.length === 0 && sub.proof_text) {
    rawPaths.push(String(sub.proof_text).trim());
  }
  const uniquePaths = Array.from(new Set(rawPaths)).slice(0, 3);

  const signedUrls: string[] = [];
  for (const p of uniquePaths) {
    const { data: signed } = await supabaseAdmin.storage.from("proofs").createSignedUrl(p, 900);
    if (signed?.signedUrl) signedUrls.push(signed.signedUrl);
  }

  const captionLines = [
    t.proofReviewTitle,
    "",
    `${t.lblTask} ${escapeHtml(tObj.title)}`,
    `${t.lblWorker} ${escapeHtml(worker)}`,
    `${t.lblReward} ${escapeHtml(formatMoneyWithCoins(tObj.reward))}`,
    t.statusAttemptLine(escapeHtml(sub.status.toUpperCase()), Number(sub.attempt_count || 1)),
  ];
  if (proofComment) {
    captionLines.push(`📝 <b>Comment:</b> ${escapeHtml(proofComment.slice(0, 500))}`);
  }
  if (signedUrls.length > 1) {
    captionLines.push(`🖼 <b>Screenshots (${signedUrls.length}):</b>`);
    signedUrls.forEach((url, idx) => {
      captionLines.push(`• <a href="${escapeHtml(url)}">Open Screenshot #${idx + 1}</a>`);
    });
  }
  const caption = captionLines.join("\n");

  const buttons: InlineButton[][] =
    sub.status === "pending"
      ? [
          [
            { text: t.btnApproveAndPay, callback_data: `sub:app:${sub.id}` },
            { text: t.btnRejectProof, callback_data: `sub:rej:${sub.id}` },
          ],
          [{ text: t.btnBackToQueue, callback_data: "menu:submissions" }],
        ]
      : [[{ text: t.btnBackToQueue, callback_data: "menu:submissions" }]];

  if (signedUrls.length > 0) {
    for (let i = 1; i < signedUrls.length; i++) {
      await sendLoggedAdvertiserPhoto(supabaseAdmin, {
        telegramId: chatId,
        photoUrl: signedUrls[i],
        caption: `🖼 <b>Proof #${i + 1} of ${signedUrls.length}</b> · ${escapeHtml(tObj.title)}`,
        proofOpenLinkText: `Open Screenshot #${i + 1}`,
      });
    }

    await sendLoggedAdvertiserPhoto(supabaseAdmin, {
      telegramId: chatId,
      photoUrl: signedUrls[0],
      caption,
      inlineKeyboard: buttons,
      proofOpenLinkText: t.openProofLinkText,
    });
  } else {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${caption}\n\n${t.proofLoadWarning}`,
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
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  const { data: res, error } = await supabaseAdmin.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: advertiser.id,
    p_submission_id: submissionId,
    p_decision: decision,
    p_reason: reason || null,
  });

  if (error || !res?.success) {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.errReviewFailed(escapeHtml(res?.error || error?.message || "Could not review submission.")),
      inlineKeyboard: [[{ text: t.btnPendingSubmissions, callback_data: "menu:submissions" }]],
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
    payvoraProfitUsd:
      res.payvora_profit_basis !== undefined && res.payvora_profit_basis !== null
        ? Number(res.payvora_profit_basis)
        : undefined,
    referralCommissionCredited:
      res.referral_commission !== undefined && res.referral_commission !== null
        ? Number(res.referral_commission)
        : undefined,
  });

  const msgText =
    decision === "approved"
      ? `${t.submissionApprovedTitle}\n\n${t.lblTask} <b>${escapeHtml(res.task_title)}</b>\n${t.lblPaidWorker} <b>${escapeHtml(formatMoneyWithCoins(res.reward_credited))}</b>`
      : `${t.submissionRejectedTitle}\n\n${t.lblTask} <b>${escapeHtml(res.task_title)}</b>\n${t.lblReason} ${escapeHtml(reason || t.defaultRejectReasonFallback)}\n${t.slotReturnedNote}`;

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text: msgText,
    inlineKeyboard: [
      [{ text: t.btnNextSubmissions, callback_data: "menu:submissions" }],
      [{ text: t.btnMainMenu, callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function renderTransactionHistory(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { advertiser, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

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

  const lines = [t.historyTitle, ""];
  if (!ledgerRows || ledgerRows.length === 0) {
    lines.push(t.historyEmpty);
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
    lines.push("", t.recentInvoicesTitle);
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
      [{ text: t.btnMyWallet, callback_data: "menu:wallet" }],
      [{ text: t.btnMainMenu, callback_data: "menu:home" }],
    ],
    editMessageId,
  });
}

async function renderHelpScreen(ctx: AdvertiserBotContext, editMessageId?: number | null) {
  const { config, chatId, supabaseAdmin } = ctx;
  const t = getAdvBotTexts(resolveCtxLang(ctx));

  const text = [
    t.helpTitle,
    "",
    ...t.helpBullets(
      config.min_task_slots,
      config.min_task_reward_usd.toFixed(2),
      formatCoinsAmount(config.min_task_reward_usd),
      config.platform_fee_percent
    ),
    "",
    t.helpSupportLine(escapeHtml(config.support_handle)),
    t.helpCancelTip,
  ].join("\n");

  await sendLoggedAdvertiserMessage(supabaseAdmin, {
    telegramId: chatId,
    text,
    inlineKeyboard: [
      [
        { text: t.btnLanguage, callback_data: "lang:menu" },
        { text: t.btnMainMenu, callback_data: "menu:home" },
      ],
    ],
    editMessageId,
  });
}

async function dispatchMenuAction(
  ctx: AdvertiserBotContext,
  action: MenuAction,
  editMessageId?: number | null
): Promise<void> {
  const { advertiser, supabaseAdmin } = ctx;
  switch (action) {
    case "account":
      return await renderAccountScreen(ctx, editMessageId);
    case "wallet":
      return await renderWalletScreen(ctx, editMessageId);
    case "deposit":
      await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
      return await renderDepositProviderMenu(ctx, editMessageId);
    case "create_task":
      return await startCreateTaskWizard(ctx, editMessageId);
    case "campaigns":
      return await renderCampaignsOrTasksList(ctx, "campaigns", editMessageId);
    case "tasks":
      return await renderCampaignsOrTasksList(ctx, "tasks", editMessageId);
    case "submissions":
      return await renderPendingSubmissionsList(ctx, editMessageId);
    case "history":
      return await renderTransactionHistory(ctx, editMessageId);
    case "help":
      return await renderHelpScreen(ctx, editMessageId);
  }
}

export async function handleAdvertiserMessage(
  ctx: AdvertiserBotContext,
  rawText: string
): Promise<void> {
  const { advertiser, config, chatId, supabaseAdmin } = ctx;
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const text = rawText.trim();

  if (advertiser.status !== "active") {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.accountSuspendedMsg(escapeHtml(advertiser.status), escapeHtml(config.support_handle)),
    });
    return;
  }

  // Handle slash commands immediately (resetting any active wizard cleanly)
  const parts = text.split(/\s+/);
  const cmd = parts[0].toLowerCase().split("@")[0];
  if (cmd.startsWith("/")) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    if (cmd === "/start" || cmd === "/menu" || cmd === "/cancel") {
      await renderMainMenu(ctx);
      return;
    }
    if (cmd === "/language" || cmd === "/lang") {
      const requested = parts[1];
      if (requested && isSupportedBotLang(requested)) {
        const targetLang = resolveBotLanguage(requested);
        await setAdvertiserPreferredLanguage(supabaseAdmin, advertiser, targetLang);
        ctx.lang = targetLang;
        const tNew = getAdvBotTexts(targetLang);
        const meta = getBotLanguageMeta(targetLang);
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: chatId,
          text: tNew.langUpdatedBanner(`${meta.flag} ${meta.nativeLabel}`),
          replyKeyboard: buildMainMenuReplyKeyboard(targetLang),
        });
        return;
      }
      await renderLanguageMenu(ctx);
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

  // Handle ReplyKeyboardMarkup main menu button taps across all 10 supported languages
  const matchedAction = matchReplyMenuAction(text);
  if (matchedAction) {
    await clearBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await dispatchMenuAction(ctx, matchedAction);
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
        text: t.depositPositiveNumErr,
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
        text: t.errTitleShort,
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_description", {
      ...draft,
      title: cleanTitle,
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.step2Title}\n\n${t.step2Prompt}`,
      inlineKeyboard: [[{ text: t.btnCancel, callback_data: "tsk:cancel" }]],
    });
    return;
  }

  if (session.state === "task_enter_description") {
    const cleanDesc = sanitizeString(text, 800);
    if (cleanDesc.length < 5) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.errDescShort,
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
        { text: getCategoryButtonLabel(TASK_CATEGORIES[i]), callback_data: `tsk:cat:${TASK_CATEGORIES[i]}` },
      ];
      if (TASK_CATEGORIES[i + 1]) {
        row.push({ text: getCategoryButtonLabel(TASK_CATEGORIES[i + 1]), callback_data: `tsk:cat:${TASK_CATEGORIES[i + 1]}` });
      }
      catButtons.push(row);
    }
    catButtons.push([{ text: t.btnCancel, callback_data: "tsk:cancel" }]);

    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.step3Title,
      inlineKeyboard: catButtons,
    });
    return;
  }

  if (session.state === "task_enter_url") {
    const urlRes = validateTaskUrlInput(text, t);
    if ("error" in urlRes) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ ${escapeHtml(urlRes.error)}`,
        inlineKeyboard: [
          [{ text: t.btnSkipUrl, callback_data: "tsk:url:skip" }],
          [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
        ],
      });
      return;
    }
    const resolvedCategory = resolveTaskCategoryForTarget(draft.category, urlRes.url, draft.title);
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_reward", {
      ...draft,
      category: resolvedCategory,
      targetUrl: urlRes.url,
    });
    await sendRewardStepPrompt(ctx);
    return;
  }

  if (session.state === "task_enter_reward") {
    const parsed = parseTaskRewardInput(text, t);
    if ("error" in parsed) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: `❌ ${escapeHtml(parsed.error)}`,
      });
      return;
    }
    if (parsed.usd < config.min_task_reward_usd || parsed.usd > config.max_task_reward_usd) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.errRewardRange(
          formatCoinsAmount(config.min_task_reward_usd),
          config.min_task_reward_usd,
          formatCoinsAmount(config.max_task_reward_usd),
          config.max_task_reward_usd
        ),
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_slots", {
      ...draft,
      rewardUsd: parsed.usd,
    });
    await sendSlotsStepPrompt(ctx);
    return;
  }

  if (session.state === "task_enter_slots") {
    const slots = parseInt(text.replace(/[^0-9]/g, ""), 10);
    if (!Number.isFinite(slots) || slots < config.min_task_slots || slots > config.max_task_slots) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.errSlotsRange(config.min_task_slots, config.max_task_slots),
      });
      return;
    }
    await saveBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id, "task_enter_proof", {
      ...draft,
      slots,
    });
    await sendProofStepPrompt(ctx);
    return;
  }

  if (session.state === "task_enter_proof") {
    const cleanProof = sanitizeString(text, 450);
    if (cleanProof.length < 5) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.errProofShort,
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
        text: t.errRejectReasonShort,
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
  const lang = resolveCtxLang(ctx);
  const t = getAdvBotTexts(lang);
  const cbData = String(callbackQuery.data || "");
  const messageId = callbackQuery.message?.message_id ? Number(callbackQuery.message.message_id) : null;

  await callAdvertiserTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQuery.id,
  });

  if (advertiser.status !== "active") {
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: t.accountSuspendedMsg(escapeHtml(advertiser.status), escapeHtml(config.support_handle)),
    });
    return;
  }

  // Language switcher routes
  if (cbData === "lang:menu" || cbData === "menu:language") {
    return await renderLanguageMenu(ctx, messageId);
  }
  if (cbData.startsWith("lang:set:")) {
    const rawCode = cbData.slice("lang:set:".length).trim().toLowerCase();
    const targetLang: BotLang = isSupportedBotLang(rawCode) ? rawCode : "en";
    await setAdvertiserPreferredLanguage(supabaseAdmin, advertiser, targetLang);
    ctx.lang = targetLang;
    const tNew = getAdvBotTexts(targetLang);
    const meta = getBotLanguageMeta(targetLang);

    // Refresh language picker message in-place first, then send refreshed localized ReplyKeyboard banner
    await renderLanguageMenu(ctx, messageId);
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: tNew.langUpdatedBanner(`${meta.flag} ${meta.nativeLabel}`),
      replyKeyboard: buildMainMenuReplyKeyboard(targetLang),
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
      category: (TASK_CATEGORIES as readonly string[]).includes(category) ? category : "Other",
    });
    await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: chatId,
      text: `${t.step4Title}\n\n${t.step4Prompt}`,
      inlineKeyboard: [
        [{ text: t.btnSkipUrl, callback_data: "tsk:url:skip" }],
        [{ text: t.btnCancel, callback_data: "tsk:cancel" }],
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
    await sendRewardStepPrompt(ctx, messageId);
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
    await sendSlotsStepPrompt(ctx, messageId);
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
    await sendProofStepPrompt(ctx, messageId);
    return;
  }
  if (cbData === "tsk:prf:default") {
    const session = await getBotSession(supabaseAdmin, advertiser.telegram_id, advertiser.id);
    await renderTaskConfirmationSummary(
      ctx,
      {
        ...session.draft_data,
        proofInstructions: t.defaultProofText,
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
        text: t.errDraftExpired,
        inlineKeyboard: [[{ text: t.btnCreateTask, callback_data: "menu:create_task" }]],
        editMessageId: messageId,
      });
      return;
    }

    const idempotencyKey =
      typeof d.confirmIdempotencyKey === "string" && d.confirmIdempotencyKey.length > 0
        ? d.confirmIdempotencyKey
        : `camp_${advertiser.id.slice(0, 8)}_${callbackQuery.id || Date.now()}`;

    const finalCategory = resolveTaskCategoryForTarget(d.category, d.targetUrl, d.title);

    const { data: rpcRes, error } = await supabaseAdmin.rpc("create_advertiser_campaign_and_task_atomic", {
      p_advertiser_id: advertiser.id,
      p_title: d.title,
      p_description: d.description,
      p_category: finalCategory,
      p_target_url: d.targetUrl || "",
      p_reward_per_worker: Number(d.rewardUsd),
      p_total_slots: Number(d.slots),
      p_proof_instructions: d.proofInstructions || t.defaultProofText,
      p_allowed_countries: ["International"],
      p_job_length: 5,
      p_idempotency_key: idempotencyKey,
    });

    if (error || !rpcRes?.success) {
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: chatId,
        text: t.errLaunchFailed(escapeHtml(rpcRes?.error || error?.message || "Unexpected error")),
        inlineKeyboard: [
          [{ text: t.btnDepositFunds, callback_data: "menu:deposit" }],
          [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
        t.taskPublishedTitle,
        "",
        `${t.lblTask} ${escapeHtml(d.title)}`,
        `${t.lblCategory} ${escapeHtml(getCategoryButtonLabel(finalCategory, d.targetUrl, d.title))}`,
        `${t.lblRewardPerWorker} ${escapeHtml(formatMoneyWithCoins(d.rewardUsd))}`,
        `${t.lblSlots} ${d.slots}`,
        `${t.lblWorkerEscrowReserved} ${escapeHtml(formatMoneyWithCoins(workerEscrowAmt))}`,
        `${t.lblPlatformFeeCharged} ${escapeHtml(formatMoneyWithCoins(feeChargedAmt))}`,
        `${t.lblTotalCharged} ${escapeHtml(formatMoneyWithCoins(rpcRes.gross_budget))}`,
        `${t.lblRemainingAvail} ${escapeHtml(formatMoneyWithCoins(rpcRes.available_balance))}`,
        "",
        t.taskPublishedFooter,
      ].join("\n"),
      inlineKeyboard: [
        [{ text: t.btnMyCampaigns, callback_data: "menu:campaigns" }],
        [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
        text: `${t.cancelConfirmTitle}\n\n${t.cancelConfirmBody}`,
        inlineKeyboard: [
          [{ text: t.btnConfirmCancel, callback_data: `cmp:cancel_ok:${cid}` }],
          [{ text: t.btnKeepCampaign, callback_data: `cmp:view:${cid}` }],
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
          ? `${t.campaignCancelledTitle}\n\n${t.lblRefundedToAvail} <b>${escapeHtml(formatMoneyWithCoins(res.refunded_amount || 0))}</b>\n${t.lblPendingHeld} <b>${res.pending_held_count || 0}</b>`
          : t.errCancelFailed(escapeHtml(res?.error || "Could not cancel campaign.")),
        inlineKeyboard: [
          [{ text: t.btnMyWallet, callback_data: "menu:wallet" }],
          [{ text: t.btnMainMenu, callback_data: "menu:home" }],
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
        text: `${t.rejectPromptTitle}\n\n${t.rejectPromptBody}`,
        inlineKeyboard: [
          [{ text: t.quickRejectLabels[0], callback_data: `sub:rejq:0:${subId}` }],
          [{ text: t.quickRejectLabels[1], callback_data: `sub:rejq:1:${subId}` }],
          [{ text: t.quickRejectLabels[2], callback_data: `sub:rejq:2:${subId}` }],
          [{ text: t.btnBackToQueue, callback_data: "menu:submissions" }],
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
      const reason = t.quickRejectReasons[idx] || t.quickRejectReasons[0];
      return await executeAdvertiserSubmissionReview(ctx, subId, "rejected", reason, messageId);
    }
  }

  await renderMainMenu(ctx, messageId);
}
