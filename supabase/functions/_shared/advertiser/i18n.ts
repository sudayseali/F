// supabase/functions/_shared/advertiser/i18n.ts
// Complete 10-Language Localization Dictionary & ReplyKeyboard Router for Payvora Advertiser Bot.
// Languages: English (en), Somali (so), Arabic (ar), Russian (ru), Spanish (es),
//            Portuguese (pt), Hindi (hi), Indonesian (id), Turkish (tr), French (fr).

import { BotLang, SUPPORTED_BOT_LANGUAGES } from "../bot-i18n.ts";

export type MenuAction =
  | "account"
  | "wallet"
  | "deposit"
  | "create_task"
  | "campaigns"
  | "tasks"
  | "submissions"
  | "history"
  | "help";

export interface MainMenuLabels {
  ACCOUNT: string;
  WALLET: string;
  DEPOSIT: string;
  CREATE_TASK: string;
  CAMPAIGNS: string;
  TASKS: string;
  SUBMISSIONS: string;
  HISTORY: string;
  HELP: string;
}

export const MAIN_MENU_BY_LANG: Record<BotLang, MainMenuLabels> = {
  en: {
    ACCOUNT: "👤 My Account",
    WALLET: "💼 My Wallet",
    DEPOSIT: "💳 Deposit Funds",
    CREATE_TASK: "➕ Create Task",
    CAMPAIGNS: "📢 My Campaigns",
    TASKS: "📋 My Tasks",
    SUBMISSIONS: "📝 Task Submissions",
    HISTORY: "🧾 Transaction History",
    HELP: "🆘 Help / Support",
  },
  so: {
    ACCOUNT: "👤 Akoonkayga",
    WALLET: "💼 Jeebkayga",
    DEPOSIT: "💳 Lacag Dhigo",
    CREATE_TASK: "➕ Abuur Hawl",
    CAMPAIGNS: "📢 Ololahayga",
    TASKS: "📋 Hawlahayga",
    SUBMISSIONS: "📝 Caddaymaha",
    HISTORY: "🧾 Diiwaanka Lacagta",
    HELP: "🆘 Caawimaad",
  },
  ar: {
    ACCOUNT: "👤 حسابي",
    WALLET: "💼 محفظتي",
    DEPOSIT: "💳 إيداع رصيد",
    CREATE_TASK: "➕ إنشاء مهمة",
    CAMPAIGNS: "📢 حملاتي",
    TASKS: "📋 مهامي",
    SUBMISSIONS: "📝 مراجعة الإثباتات",
    HISTORY: "🧾 سجل المعاملات",
    HELP: "🆘 المساعدة والدعم",
  },
  ru: {
    ACCOUNT: "👤 Мой аккаунт",
    WALLET: "💼 Мой кошелёк",
    DEPOSIT: "💳 Пополнить",
    CREATE_TASK: "➕ Создать задачу",
    CAMPAIGNS: "📢 Мои кампании",
    TASKS: "📋 Мои задачи",
    SUBMISSIONS: "📝 Заявки на проверку",
    HISTORY: "🧾 История операций",
    HELP: "🆘 Помощь / Поддержка",
  },
  es: {
    ACCOUNT: "👤 Mi Cuenta",
    WALLET: "💼 Mi Billetera",
    DEPOSIT: "💳 Depositar Fondos",
    CREATE_TASK: "➕ Crear Tarea",
    CAMPAIGNS: "📢 Mis Campañas",
    TASKS: "📋 Mis Tareas",
    SUBMISSIONS: "📝 Envíos Pendientes",
    HISTORY: "🧾 Historial",
    HELP: "🆘 Ayuda / Soporte",
  },
  pt: {
    ACCOUNT: "👤 Minha Conta",
    WALLET: "💼 Minha Carteira",
    DEPOSIT: "💳 Depositar Fundos",
    CREATE_TASK: "➕ Criar Tarefa",
    CAMPAIGNS: "📢 Minhas Campanhas",
    TASKS: "📋 Minhas Tarefas",
    SUBMISSIONS: "📝 Envios de Prova",
    HISTORY: "🧾 Histórico",
    HELP: "🆘 Ajuda / Suporte",
  },
  hi: {
    ACCOUNT: "👤 मेरा खाता",
    WALLET: "💼 मेरा वॉलेट",
    DEPOSIT: "💳 फंड जमा करें",
    CREATE_TASK: "➕ टास्क बनाएँ",
    CAMPAIGNS: "📢 मेरे अभियान",
    TASKS: "📋 मेरे टास्क",
    SUBMISSIONS: "📝 सबमिशन समीक्षा",
    HISTORY: "🧾 लेन-देन इतिहास",
    HELP: "🆘 सहायता / सपोर्ट",
  },
  id: {
    ACCOUNT: "👤 Akun Saya",
    WALLET: "💼 Dompet Saya",
    DEPOSIT: "💳 Deposit Dana",
    CREATE_TASK: "➕ Buat Tugas",
    CAMPAIGNS: "📢 Kampanye Saya",
    TASKS: "📋 Tugas Saya",
    SUBMISSIONS: "📝 Kiriman Bukti",
    HISTORY: "🧾 Riwayat Transaksi",
    HELP: "🆘 Bantuan / Dukungan",
  },
  tr: {
    ACCOUNT: "👤 Hesabım",
    WALLET: "💼 Cüzdanım",
    DEPOSIT: "💳 Bakiye Yükle",
    CREATE_TASK: "➕ Görev Oluştur",
    CAMPAIGNS: "📢 Kampanyalarım",
    TASKS: "📋 Görevlerim",
    SUBMISSIONS: "📝 Görev Onayları",
    HISTORY: "🧾 İşlem Geçmişi",
    HELP: "🆘 Yardım / Destek",
  },
  fr: {
    ACCOUNT: "👤 Mon Compte",
    WALLET: "💼 Mon Portefeuille",
    DEPOSIT: "💳 Déposer des Fonds",
    CREATE_TASK: "➕ Créer une Tâche",
    CAMPAIGNS: "📢 Mes Campagnes",
    TASKS: "📋 Mes Tâches",
    SUBMISSIONS: "📝 Preuves Reçues",
    HISTORY: "🧾 Historique",
    HELP: "🆘 Aide / Support",
  },
};

export function getMainMenuButtons(lang: BotLang = "en"): MainMenuLabels {
  return MAIN_MENU_BY_LANG[lang] || MAIN_MENU_BY_LANG.en;
}

export function normalizeBotButtonLabel(val: string): string {
  return String(val || "").replace(/\uFE0F/g, "").replace(/\s+/g, " ").trim();
}

const KEY_TO_ACTION: Array<[keyof MainMenuLabels, MenuAction]> = [
  ["ACCOUNT", "account"],
  ["WALLET", "wallet"],
  ["DEPOSIT", "deposit"],
  ["CREATE_TASK", "create_task"],
  ["CAMPAIGNS", "campaigns"],
  ["TASKS", "tasks"],
  ["SUBMISSIONS", "submissions"],
  ["HISTORY", "history"],
  ["HELP", "help"],
];

const REPLY_LABEL_INDEX = new Map<string, MenuAction>();
for (const meta of SUPPORTED_BOT_LANGUAGES) {
  const labels = MAIN_MENU_BY_LANG[meta.code];
  for (const [key, action] of KEY_TO_ACTION) {
    REPLY_LABEL_INDEX.set(normalizeBotButtonLabel(labels[key]), action);
  }
}

export function matchReplyMenuAction(rawText: string): MenuAction | null {
  return REPLY_LABEL_INDEX.get(normalizeBotButtonLabel(rawText)) || null;
}

export interface AdvBotTexts {
  // Common buttons & status
  btnMainMenu: string;
  btnBack: string;
  btnCancel: string;
  btnDepositFunds: string;
  btnCreateTask: string;
  btnMyWallet: string;
  btnCheckWallet: string;
  btnTxHistory: string;
  btnPendingSubmissions: string;
  btnLanguage: string;
  statusActive: string;
  statusSuspended: string;
  notSet: string;
  noneLabel: string;
  defaultAdvertiserName: string;
  defaultWorkerName: string;
  openProofLinkText: string;

  // Suspended gate
  accountSuspendedMsg: (status: string, supportHandle: string) => string;

  // Main menu welcome
  consoleTitle: string;
  consoleWelcome: (name: string) => string;
  lblAvailable: string;
  lblReserved: string;
  lblActiveCampaigns: string;
  lblCompleted: string;
  lblPendingSubmissions: string;
  consoleFooter: string;

  // Account screen
  accountTitle: string;
  lblTelegramId: string;
  lblAccountRef: string;
  lblUsername: string;
  lblStatus: string;
  lblRegistered: string;
  lblLanguage: string;
  lblAvailBalance: string;
  lblResBalance: string;
  lblTotalDeposited: string;
  lblTotalCampaignSpend: string;

  // Wallet screen
  walletTitle: string;
  walletSubtitle: string;
  lblResInCampaigns: string;
  lblTotalSpent: string;
  lblTotalRefunded: string;
  conversionRateNote: string;

  // Deposit flow
  depositTitle: string;
  depositsPausedTitle: string;
  depositsPausedBody: string;
  minMaxDepositLine: (minStr: string, maxStr: string) => string;
  chooseProviderPrompt: string;
  providerStatusActive: string;
  providerStatusPending: string;
  providerNowLabel: string;
  providerFpLabel: string;
  providerNowBtnActive: string;
  providerNowBtnCheck: string;
  providerFpBtnActive: string;
  providerFpBtnCheck: string;
  depositAutoCreditNote: string;
  providerDisabledTitle: (label: string) => string;
  providerDisabledBody: (label: string) => string;
  btnViewProviders: string;
  nowUnavailableTitle: string;
  nowUnavailableHint: string;
  fpUnavailableTitle: string;
  btnBackToProviders: string;
  selectNowNetworkTitle: string;
  selectNowNetworkBody: string;
  selectFpAssetTitle: string;
  selectFpAssetBody: string;
  unsupportedAssetErr: string;
  enterDepositAmountTitle: string;
  lblSelected: string;
  enterDepositAmountPrompt: (minStr: string, maxStr: string) => string;
  networkMinNotice: (minStr: string) => string;
  depositRangeErr: (minStr: string, maxStr: string) => string;
  depositPositiveNumErr: string;
  nowCreateInvoiceErr: (errMsg: string) => string;
  btnTryAgain: string;
  btnChangeNetwork: string;
  nowInvoiceTitle: string;
  lblOrderId: string;
  lblAmount: string;
  lblSendExactly: string;
  lblDepositAddress: string;
  nowQrHint: string;
  nowNetworkWarning: (asset: string, network: string) => string;
  nowAutoConfirmNote: string;
  fpInvoiceTitle: string;
  lblAsset: string;
  fpQrHint: string;
  btnPayViaFaucetPay: string;

  // Task Creation Wizard (Steps 1–7)
  createTaskNeedFundsBody: (minReward: string, minSlots: number) => string;
  step1Title: string;
  step1Prompt: string;
  step1Example: string;
  errTitleShort: string;
  step2Title: string;
  step2Prompt: string;
  errDescShort: string;
  step3Title: string;
  step4Title: string;
  step4Prompt: string;
  btnSkipUrl: string;
  errUrlEmpty: string;
  errUrlProtocol: string;
  errUrlInvalid: string;
  step5Title: string;
  step5Allowed: (minCoins: string, minUsd: number, maxCoins: string, maxUsd: number) => string;
  step5Prompt: string;
  errRewardEmpty: string;
  errRewardInvalid: string;
  errRewardRange: (minCoins: string, minUsd: number, maxCoins: string, maxUsd: number) => string;
  step6Title: string;
  step6Prompt: (minSlots: number, maxSlots: number) => string;
  slotBtnLabel: (count: number) => string;
  errSlotsRange: (minSlots: number, maxSlots: number) => string;
  step7Title: string;
  step7Prompt: string;
  btnUseDefaultProof: string;
  defaultProofText: string;
  errProofShort: string;
  reviewTitle: string;
  lblTaskTitle: string;
  lblCategory: string;
  lblTargetUrl: string;
  lblProofReq: string;
  lblRewardPerWorker: string;
  lblTotalSlots: string;
  lblWorkerPoolEscrow: string;
  lblPlatformFee: (pct: number) => string;
  lblTotalChargedNow: string;
  lblYourAvailBalance: string;
  reviewFundsOkNote: string;
  reviewFundsLowNote: string;
  btnConfirmLaunch: string;
  errDraftExpired: string;
  errLaunchFailed: (errMsg: string) => string;
  taskPublishedTitle: string;
  lblTask: string;
  lblSlots: string;
  lblWorkerEscrowReserved: string;
  lblPlatformFeeCharged: string;
  lblTotalCharged: string;
  lblRemainingAvail: string;
  taskPublishedFooter: string;
  btnMyCampaigns: string;

  // Campaigns & Tasks
  emptyCampaignsTitle: (mode: "campaigns" | "tasks") => string;
  emptyCampaignsBody: string;
  btnCreateFirstTask: string;
  listCampaignsTitle: string;
  listTasksTitle: string;
  campaignProgressLine: (status: string, done: number, total: number) => string;
  campaignBudgetLine: (rewardCoins: string, reservedUsd: string) => string;
  btnManageCampaign: (titlePrefix: string) => string;
  campaignNotFound: string;
  campaignDetailsTitle: string;
  lblCompletedCount: string;
  lblPendingReviewCount: string;
  lblWorkerPoolShort: string;
  lblFeeShort: string;
  lblTotalBilled: string;
  lblEscrowRemaining: string;
  lblSpentShort: string;
  lblRefundedShort: string;
  btnPauseCampaign: string;
  btnResumeCampaign: string;
  btnCancelRefund: string;
  cancelConfirmTitle: string;
  cancelConfirmBody: string;
  btnConfirmCancel: string;
  btnKeepCampaign: string;
  campaignCancelledTitle: string;
  lblRefundedToAvail: string;
  lblPendingHeld: string;
  errCancelFailed: (msg: string) => string;

  // Submissions Review
  submissionsTitle: string;
  noSubmissionsEmpty: string;
  noPendingCaughtUp: string;
  submissionsQueueHint: string;
  btnInspect: (shortId: string) => string;
  btnApprove: string;
  btnReject: string;
  btnApproveAndPay: string;
  btnRejectProof: string;
  btnBackToQueue: string;
  btnNextSubmissions: string;
  submissionNotFound: string;
  proofReviewTitle: string;
  lblWorker: string;
  lblReward: string;
  statusAttemptLine: (status: string, attempt: number) => string;
  proofLoadWarning: string;
  errReviewFailed: (msg: string) => string;
  submissionApprovedTitle: string;
  lblPaidWorker: string;
  submissionRejectedTitle: string;
  lblReason: string;
  defaultRejectReasonFallback: string;
  slotReturnedNote: string;
  rejectPromptTitle: string;
  rejectPromptBody: string;
  quickRejectReasons: [string, string, string];
  quickRejectLabels: [string, string, string];
  errRejectReasonShort: string;

  // Transaction History
  historyTitle: string;
  historyEmpty: string;
  recentInvoicesTitle: string;

  // Help & Policy
  helpTitle: string;
  helpBullets: (minSlots: number, minRewardUsd: string, minRewardCoins: string, feePct: number) => string[];
  helpSupportLine: (handle: string) => string;
  helpCancelTip: string;

  // Language Picker
  langMenuTitle: string;
  langMenuBody: (currentNative: string) => string;
  langUpdatedBanner: (nativeLabel: string) => string;
}

export const ADV_BOT_TEXTS: Record<BotLang, AdvBotTexts> = {
  en: {
    btnMainMenu: "🏠 Main Menu",
    btnBack: "⬅️ Back",
    btnCancel: "❌ Cancel",
    btnDepositFunds: "💳 Deposit Funds",
    btnCreateTask: "➕ Create Task",
    btnMyWallet: "💼 My Wallet",
    btnCheckWallet: "💼 Check Wallet",
    btnTxHistory: "🧾 Transaction History",
    btnPendingSubmissions: "📝 Pending Submissions",
    btnLanguage: "🌐 Language",
    statusActive: "🟢 Active",
    statusSuspended: "🔴 Suspended",
    notSet: "Not set",
    noneLabel: "None",
    defaultAdvertiserName: "Advertiser",
    defaultWorkerName: "Worker",
    openProofLinkText: "Open Proof Screenshot",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Your advertiser account is currently <b>${status}</b>. Please contact ${handle}.`,

    consoleTitle: "🚀 <b>Payvora Advertiser Console</b>",
    consoleWelcome: (name) =>
      `Welcome, <b>${name}</b>! Launch tasks and reach active Payvora workers directly from Telegram.`,
    lblAvailable: "💼 <b>Available:</b>",
    lblReserved: "🔒 <b>Reserved:</b>",
    lblActiveCampaigns: "📢 <b>Active Campaigns:</b>",
    lblCompleted: "✅ <b>Completed:</b>",
    lblPendingSubmissions: "📝 <b>Pending Submissions:</b>",
    consoleFooter: "Use the menu keyboard below to navigate (or type /language to switch language):",

    accountTitle: "👤 <b>My Advertiser Account</b>",
    lblTelegramId: "🆔 <b>Telegram ID:</b>",
    lblAccountRef: "🔖 <b>Account Ref:</b>",
    lblUsername: "👤 <b>Username:</b>",
    lblStatus: "🛡 <b>Status:</b>",
    lblRegistered: "📅 <b>Registered:</b>",
    lblLanguage: "🌐 <b>Language:</b>",
    lblAvailBalance: "💼 <b>Available Balance:</b>",
    lblResBalance: "🔒 <b>Reserved Balance:</b>",
    lblTotalDeposited: "📥 <b>Total Deposited:</b>",
    lblTotalCampaignSpend: "💸 <b>Total Campaign Spend:</b>",

    walletTitle: "💼 <b>My Advertiser Wallet</b>",
    walletSubtitle: "<i>Your advertiser funds are isolated in an append-only ledger separate from worker earnings.</i>",
    lblResInCampaigns: "🔒 <b>Reserved in Campaigns:</b>",
    lblTotalSpent: "📤 <b>Total Spent:</b>",
    lblTotalRefunded: "↩️ <b>Total Refunded:</b>",
    conversionRateNote: "ℹ️ Conversion rate: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Deposit Funds</b>",
    depositsPausedTitle: "⏸ <b>Deposits are currently paused by Payvora Administration.</b>",
    depositsPausedBody: "Please check back later or contact support if you need assistance.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Minimum Deposit: <b>$${minStr}</b>  |  Maximum: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Choose your automatic payment provider:",
    providerStatusActive: "🟢 Active",
    providerStatusPending: "🟡 Pending configuration",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Check Status)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (Check Status)",
    depositAutoCreditNote: "<i>Wallet balances are credited automatically only after final verified payment confirmation.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Temporarily Disabled</b>`,
    providerDisabledBody: (label) =>
      `${label} deposits are currently hidden by Payvora Admin. Please select another available payment method.`,
    btnViewProviders: "💳 View Available Providers",
    nowUnavailableTitle: "💎 <b>NOWPayments Unavailable</b>",
    nowUnavailableHint: "Please contact support or try FaucetPay if enabled.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Unavailable</b>",
    btnBackToProviders: "⬅️ Back to Providers",
    selectNowNetworkTitle: "💎 <b>Select Verified Network (NOWPayments)</b>",
    selectNowNetworkBody: "Only active networks enabled on Payvora's NOWPayments merchant account are shown:",
    selectFpAssetTitle: "⚡ <b>Select Asset (FaucetPay Merchant)</b>",
    selectFpAssetBody: "Select the cryptocurrency you want to pay with via FaucetPay:",
    unsupportedAssetErr: "❌ Unsupported asset or network selected. Please start deposit again.",
    enterDepositAmountTitle: "💵 <b>Enter Deposit Amount (USD)</b>",
    lblSelected: "Selected:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Tap a quick amount or type a USD amount between <b>$${minStr}</b> and <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>This network requires at least <b>$${minStr}</b> due to blockchain fees. Lower minimums ($5) are available on BEP20, Polygon, Solana, or FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Deposit amount must be between <b>$${minStr}</b> and <b>$${maxStr}</b> USD. Please type another amount:`,
    depositPositiveNumErr: "❌ Please enter a valid positive USD amount (for example: <code>15</code> or <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Could not create NOWPayments invoice: ${errMsg}`,
    btnTryAgain: "🔄 Try Again",
    btnChangeNetwork: "🔀 Change Network",
    nowInvoiceTitle: "🧾 <b>NOWPayments Deposit Invoice</b>",
    lblOrderId: "🆔 <b>Order ID:</b>",
    lblAmount: "💵 <b>Amount:</b>",
    lblSendExactly: "💎 <b>Send Exactly:</b>",
    lblDepositAddress: "📬 <b>Deposit Address (tap to copy):</b>",
    nowQrHint: "📷 <i>Scan the QR code above or tap the address to copy.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Send ONLY <b>${asset}</b> on the <b>${net}</b> network. Sending another coin or network can cause permanent loss.`,
    nowAutoConfirmNote:
      "⏳ Your wallet credits automatically once the network confirms &amp; NOWPayments finalizes the transaction.",
    fpInvoiceTitle: "⚡ <b>FaucetPay Merchant Deposit Invoice</b>",
    lblAsset: "💎 <b>Asset:</b>",
    fpQrHint:
      "📷 <i>Scan the QR code above or tap the button below to complete payment on FaucetPay. Your Payvora Advertiser Wallet will credit automatically once verified.</i>",
    btnPayViaFaucetPay: "⚡ Pay via FaucetPay Checkout",

    createTaskNeedFundsBody: (minR, minS) =>
      `You need available funds in your Advertiser Wallet before launching a task (min reward $${minR} x ${minS} slots).`,
    step1Title: "➕ <b>Create New Task — Step 1/7: Title</b>",
    step1Prompt: "Enter a clear, concise title for workers (3–100 characters).",
    step1Example: "<i>Example: Follow our Telegram Channel &amp; react to latest post</i>",
    errTitleShort: "❌ Title must be at least 3 characters long. Please try again:",
    step2Title: "📝 <b>Step 2/7: Description &amp; Instructions</b>",
    step2Prompt: "Describe step-by-step what workers must do (5–800 characters):",
    errDescShort: "❌ Description must be at least 5 characters long. Please provide clear instructions:",
    step3Title: "🏷 <b>Step 3/7: Select Task Category</b>",
    step4Title: "🔗 <b>Step 4/7: Target URL</b>",
    step4Prompt: "Enter the link workers should visit (e.g. <code>https://t.me/YourChannel</code> or website URL), or tap Skip:",
    btnSkipUrl: "⏭ Skip Target URL",
    errUrlEmpty: "Please enter a valid http:// or https:// URL, or tap Skip.",
    errUrlProtocol: "Target URL must begin with https:// or http://.",
    errUrlInvalid: "Invalid URL format. Example: https://t.me/YourChannel",
    step5Title: "🪙 <b>Step 5/7: Reward Per Worker</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Allowed: <b>${minC}</b> ($${minU}) up to <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Tap a preset or type Coins (e.g. <code>50</code>) or USD (e.g. <code>$0.05</code>):",
    errRewardEmpty: "Please enter a reward amount.",
    errRewardInvalid: "Invalid number. Example: 50 (for 50 Coins) or $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ Reward must be between <b>${minC}</b> ($${minU}) and <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Step 6/7: Total Worker Slots</b>",
    step6Prompt: (minS, maxS) => `Enter how many workers can complete this task (${minS}–${maxS}):`,
    slotBtnLabel: (count) => `${count} Slots`,
    errSlotsRange: (minS, maxS) => `❌ Slots must be a whole number between ${minS} and ${maxS}.`,
    step7Title: "📸 <b>Step 7/7: Proof Requirements</b>",
    step7Prompt: "What must workers show in their proof screenshot?",
    btnUseDefaultProof: "Use Default (Screenshot showing completed action)",
    defaultProofText: "Upload a clear screenshot proving you completed all task steps.",
    errProofShort: "❌ Please enter at least 5 characters describing the required proof.",
    reviewTitle: "📋 <b>Review &amp; Confirm Task — Step 7/7</b>",
    lblTaskTitle: "📝 <b>Title:</b>",
    lblCategory: "🏷 <b>Category:</b>",
    lblTargetUrl: "🔗 <b>Target URL:</b>",
    lblProofReq: "📸 <b>Proof Required:</b>",
    lblRewardPerWorker: "🪙 <b>Reward / Worker:</b>",
    lblTotalSlots: "👥 <b>Total Slots:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Worker Reward Pool (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Platform Fee (${pct}% Upfront):</b>`,
    lblTotalChargedNow: "💰 <b>Total Charged Now:</b>",
    lblYourAvailBalance: "💼 <b>Your Available Balance:</b>",
    reviewFundsOkNote: "✅ Worker rewards are protected in escrow; platform fee is billed once upon launch.",
    reviewFundsLowNote: "❌ <b>Insufficient available balance.</b> Please deposit funds first.",
    btnConfirmLaunch: "✅ Confirm & Publish Task",
    errDraftExpired: "⚠️ Task draft expired or already submitted. Please start again.",
    errLaunchFailed: (msg) => `❌ Could not launch task: ${msg}`,
    taskPublishedTitle: "🎉 <b>Task Published Live to Payvora Marketplace!</b>",
    lblTask: "📝 <b>Task:</b>",
    lblSlots: "👥 <b>Slots:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Worker Escrow Reserved:</b>",
    lblPlatformFeeCharged: "🏛 <b>Platform Fee Charged:</b>",
    lblTotalCharged: "💰 <b>Total Charged:</b>",
    lblRemainingAvail: "💼 <b>Remaining Available:</b>",
    taskPublishedFooter: "You will receive instant alerts right here whenever a worker submits proof for review.",
    btnMyCampaigns: "📢 My Campaigns",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>My Campaigns</b>" : "📋 <b>My Tasks</b>"),
    emptyCampaignsBody: "You have not launched any campaigns yet.",
    btnCreateFirstTask: "➕ Create Your First Task",
    listCampaignsTitle: "📢 <b>My Advertiser Campaigns</b>",
    listTasksTitle: "📋 <b>My Published Tasks</b>",
    campaignProgressLine: (st, done, tot) => `   • Status: <b>${st}</b> | Progress: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Reward: ${rwd} | Reserved: $${res}`,
    btnManageCampaign: (t) => `⚙️ Manage: ${t}`,
    campaignNotFound: "❌ Campaign not found or does not belong to your account.",
    campaignDetailsTitle: "⚙️ <b>Campaign Details</b>",
    lblCompletedCount: "✅ <b>Completed:</b>",
    lblPendingReviewCount: "⏳ <b>Pending Review:</b>",
    lblWorkerPoolShort: "💵 <b>Worker Pool:</b>",
    lblFeeShort: "🏛 <b>Fee:</b>",
    lblTotalBilled: "💰 <b>Total Billed:</b>",
    lblEscrowRemaining: "🔒 <b>Escrow Remaining:</b>",
    lblSpentShort: "💸 <b>Spent:</b>",
    lblRefundedShort: "↩️ <b>Refunded:</b>",
    btnPauseCampaign: "⏸ Pause Campaign",
    btnResumeCampaign: "▶️ Resume Campaign",
    btnCancelRefund: "🛑 Cancel & Refund",
    cancelConfirmTitle: "🛑 <b>Confirm Campaign Cancellation?</b>",
    cancelConfirmBody:
      "Unused worker reward funds from open slots will refund immediately to your Available Balance. Pending worker submissions remain held until reviewed, and the upfront campaign platform fee is non-refundable.",
    btnConfirmCancel: "✅ Yes, Cancel & Refund Escrow",
    btnKeepCampaign: "⬅️ Keep Campaign",
    campaignCancelledTitle: "🛑 <b>Campaign Cancelled</b>",
    lblRefundedToAvail: "↩️ Refunded to Available Balance:",
    lblPendingHeld: "⏳ Pending Submissions Held:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Task Submissions</b>",
    noSubmissionsEmpty: "No pending worker submissions to review right now.",
    noPendingCaughtUp: "🎉 All caught up! No pending worker submissions right now.",
    submissionsQueueHint: "<i>Oldest first. Tap an item to inspect screenshot &amp; review:</i>",
    btnInspect: (id) => `🖼 Inspect ${id}`,
    btnApprove: "✅ Approve",
    btnReject: "❌ Reject",
    btnApproveAndPay: "✅ Approve & Pay Worker",
    btnRejectProof: "❌ Reject Proof",
    btnBackToQueue: "⬅️ Back to Queue",
    btnNextSubmissions: "📝 Next Pending Submissions",
    submissionNotFound: "❌ Submission not found or access denied.",
    proofReviewTitle: "🔍 <b>Submission Proof Review</b>",
    lblWorker: "👤 <b>Worker:</b>",
    lblReward: "🪙 <b>Reward:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Status:</b> ${st} (Attempt #${att})`,
    proofLoadWarning: "⚠️ Proof screenshot could not be loaded.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Submission Approved!</b>",
    lblPaidWorker: "Paid worker:",
    submissionRejectedTitle: "❌ <b>Submission Rejected</b>",
    lblReason: "Reason:",
    defaultRejectReasonFallback: "Did not meet requirements",
    slotReturnedNote: "Slot returned to active task queue.",
    rejectPromptTitle: "❌ <b>Reject Submission</b>",
    rejectPromptBody: "Tap a quick reason below or type your custom rejection reason:",
    quickRejectReasons: [
      "Screenshot does not clearly show task completion.",
      "Submitted username or proof link does not match task instructions.",
      "Required action was not completed or account is unverified.",
    ],
    quickRejectLabels: [
      "1️⃣ Screenshot unclear / incomplete",
      "2️⃣ Wrong username / account",
      "3️⃣ Task step not completed",
    ],
    errRejectReasonShort: "❌ Please enter a rejection reason (at least 3 characters) so the worker understands why.",

    historyTitle: "🧾 <b>Recent Wallet Ledger</b>",
    historyEmpty: "<i>No wallet ledger transactions yet.</i>",
    recentInvoicesTitle: "💳 <b>Recent Deposit Invoices</b>",

    helpTitle: "🆘 <b>Payvora Advertiser Help &amp; Policy</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% Telegram Bot Flow:</b> Manage deposits, campaigns, tasks, and proof reviews directly here.",
      "• <b>Currency &amp; Coins:</b> <b>1,000 Coins = $1.00 USD</b>. All deposits &amp; worker payouts use exact decimal precision.",
      `• <b>Campaign Minimums:</b> Minimum <b>${minSlots} slots</b> and minimum <b>$${minRUsd}</b> (${minRCoins}) reward per worker.`,
      `• <b>Platform Fee:</b> ${feePct}% billed once at campaign launch; worker reward pools remain protected separately in escrow.`,
      "• <b>Automatic Deposits:</b> Credits apply strictly after verified blockchain/merchant confirmation. Pending or underpaid transfers are never auto-credited.",
      "• <b>Task Isolation:</b> Only you approve or reject submissions for your own advertiser tasks.",
      "• <b>Cancellations:</b> Unused worker reward escrow from open slots refunds automatically to your Available Balance; upfront launch fees are non-refundable unless reversed by admin.",
    ],
    helpSupportLine: (h) => `📩 Support: <b>${h}</b>`,
    helpCancelTip: "💡 Tip: Type <code>/cancel</code> anytime to exit a wizard or <code>/language</code> to change language.",

    langMenuTitle: "🌐 <b>Select Advertiser Bot Language</b>",
    langMenuBody: (cur) => `Current language: <b>${cur}</b>\n\nChoose your preferred language below:`,
    langUpdatedBanner: (lbl) => `✅ Language updated to <b>${lbl}</b>. Your menu keyboard has been refreshed.`,
  },

  so: {
    btnMainMenu: "🏠 Bogga Hore",
    btnBack: "⬅️ Dib u noqo",
    btnCancel: "❌ Jooji",
    btnDepositFunds: "💳 Lacag Dhigo",
    btnCreateTask: "➕ Abuur Hawl",
    btnMyWallet: "💼 Jeebkayga",
    btnCheckWallet: "💼 Eeg Jeebka",
    btnTxHistory: "🧾 Diiwaanka Lacagta",
    btnPendingSubmissions: "📝 Caddaymaha Sugaya",
    btnLanguage: "🌐 Luqadda",
    statusActive: "🟢 Firfircoon",
    statusSuspended: "🔴 La Xayiray",
    notSet: "Lama degin",
    noneLabel: "Midna",
    defaultAdvertiserName: "Xayaysiiye",
    defaultWorkerName: "Shaqaale",
    openProofLinkText: "Fur Sawirka Caddaynta",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Akoonkaaga xayaysiiyaha hadda waa <b>${status}</b>. Fadlan la xiriir ${handle}.`,

    consoleTitle: "🚀 <b>Xarunta Xayaysiiyaha Payvora</b>",
    consoleWelcome: (name) =>
      `Ku soo dhawoow, <b>${name}</b>! Abuur hawlo shaqo oo si toos ah u gaar shaqaalaha firfircoon ee Payvora adigoo jooga Telegram.`,
    lblAvailable: "💼 <b>Lacagta Diyaarka ah:</b>",
    lblReserved: "🔒 <b>Lacagta Xiran (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>Ololaha Firfircoon:</b>",
    lblCompleted: "✅ <b>Dhammaaday:</b>",
    lblPendingSubmissions: "📝 <b>Caddaymaha Sugaya:</b>",
    consoleFooter: "Isticmaal badhamada hoose si aad u hagto (ama qor /language si aad u beddesho luqadda):",

    accountTitle: "👤 <b>Akoonkayga Xayaysiiyaha</b>",
    lblTelegramId: "🆔 <b>Telegram ID:</b>",
    lblAccountRef: "🔖 <b>Tixraaca Akoonka:</b>",
    lblUsername: "👤 <b>Magaca Isticmaalaha:</b>",
    lblStatus: "🛡 <b>Xaaladda:</b>",
    lblRegistered: "📅 <b>Taariikhda Diwaangelinta:</b>",
    lblLanguage: "🌐 <b>Luqadda:</b>",
    lblAvailBalance: "💼 <b>Haraaga Diyaarka ah:</b>",
    lblResBalance: "🔒 <b>Haraaga Xiran (Escrow):</b>",
    lblTotalDeposited: "📥 <b>Wadarta Lacagta La Dhigay:</b>",
    lblTotalCampaignSpend: "💸 <b>Wadarta Kharashka Ololaha:</b>",

    walletTitle: "💼 <b>Jeebkayga Xayaysiiyaha</b>",
    walletSubtitle: "<i>Lacagtaada xayaysiinta waxay ku kaydsan tahay xisaab gaar ah oo ammaan ah, kana madax bannaan lacagta shaqaalaha.</i>",
    lblResInCampaigns: "🔒 <b>Ku Xiran Ololayaasha:</b>",
    lblTotalSpent: "📤 <b>Wadarta La Isticmaalay:</b>",
    lblTotalRefunded: "↩️ <b>Wadarta La Soo Celiyay:</b>",
    conversionRateNote: "ℹ️ Qiimaha sarifka: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Lacag Dhigasho (Deposit)</b>",
    depositsPausedTitle: "⏸ <b>Lacag dhigashada waxaa si ku meel gaar ah u hakiyay Maamulka Payvora.</b>",
    depositsPausedBody: "Fadlan dib u soo noqo goor dambe ama la xiriir taageerada haddii aad caawimaad u baahan tahay.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Ugu Yaraan: <b>$${minStr}</b>  |  Ugu Badnaan: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Dooro habka lacag-bixinta tooska ah:",
    providerStatusActive: "🟢 Shaqaynaya",
    providerStatusPending: "🟡 Sugaya habaynta",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Eeg Xaaladda)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (Eeg Xaaladda)",
    depositAutoCreditNote: "<i>Haraaga jeebkaaga waxaa si toos ah loogu shubayaa marka lacag-bixinta si buuxda loo xaqiijiyo.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Si Ku Meel Gaar ah Waa Loo Xiray</b>`,
    providerDisabledBody: (label) =>
      `Lacag dhigashada ${label} hadda waa la xiray. Fadlan dooro hab kale oo banaan.`,
    btnViewProviders: "💳 Arag Hababka Banaan",
    nowUnavailableTitle: "💎 <b>NOWPayments Lama Heli Karo</b>",
    nowUnavailableHint: "Fadlan la xiriir taageerada ama tijaabi FaucetPay haddii uu furan yahay.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Lama Heli Karo</b>",
    btnBackToProviders: "⬅️ Ku Noqo Hababka",
    selectNowNetworkTitle: "💎 <b>Dooro Shabakadda La Xaqiijiyay (NOWPayments)</b>",
    selectNowNetworkBody: "Kaliya shabakadaha hadda ka shaqeeya akoonka ganacsiga NOWPayments ee Payvora ayaa muuqda:",
    selectFpAssetTitle: "⚡ <b>Dooro Lacagta (FaucetPay Merchant)</b>",
    selectFpAssetBody: "Dooro lacagta crypto ee aad rabto inaad ku bixiso adigoo adeegsanaya FaucetPay:",
    unsupportedAssetErr: "❌ Lacag ama shabakad aan la taageerin ayaad dooratay. Fadlan mar kale bilow.",
    enterDepositAmountTitle: "💵 <b>Geli Qaddarka Lacag Dhigashada (USD)</b>",
    lblSelected: "La Doortay:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Taabo qaddar diyaar ah ama qor lacag u dhaxaysa <b>$${minStr}</b> iyo <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Shabakaddan waxay khidmadda awgeed u baahan tahay ugu yaraan <b>$${minStr}</b>. Shabakadaha sida BEP20, Polygon, Solana ama FaucetPay waxay oggol yihiin $5.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Qaddarka lacagtu waa inuu u dhexeeyaa <b>$${minStr}</b> iyo <b>$${maxStr}</b> USD. Fadlan qor qaddar kale:`,
    depositPositiveNumErr: "❌ Fadlan geli tiro sax ah oo togan (tusaale: <code>15</code> ama <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Lama samayn karin biilka NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 Isku Day Mar Kale",
    btnChangeNetwork: "🔀 Beddel Shabakadda",
    nowInvoiceTitle: "🧾 <b>Biilka Lacag Dhigashada NOWPayments</b>",
    lblOrderId: "🆔 <b>Lambarka Dalabka:</b>",
    lblAmount: "💵 <b>Qiimaha:</b>",
    lblSendExactly: "💎 <b>Dir Si Sax ah:</b>",
    lblDepositAddress: "📬 <b>Cinwaanka Lacagta (taabo si aad u koobiyayso):</b>",
    nowQrHint: "📷 <i>Sawir QR Code-ka sare ama taabo cinwaanka si aad u koobiyayso.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Dir KALIYA <b>${asset}</b> adigoo isticmaalaya shabakadda <b>${net}</b>. Dirista shabakad khaldan waxay keeni kartaa khasaare joogto ah.`,
    nowAutoConfirmNote:
      "⏳ Jeebkaaga si toos ah ayuu u buuxsami doonaa isla marka shabakaddu xaqiijiso.",
    fpInvoiceTitle: "⚡ <b>Biilka FaucetPay Merchant</b>",
    lblAsset: "💎 <b>Lacagta:</b>",
    fpQrHint:
      "📷 <i>Sawir QR Code-ka sare ama riix batoonka hoose si aad ugu bixiso FaucetPay. Jeebkaaga si toos ah ayuu u shubmayaa marka la xaqiijiyo.</i>",
    btnPayViaFaucetPay: "⚡ Ku Bixi FaucetPay Checkout",

    createTaskNeedFundsBody: (minR, minS) =>
      `Waxaad u baahan tahay haraag diyaar ah ka hor intaadan hawsha bilaabin (ugu yaraan $${minR} x ${minS} boos).`,
    step1Title: "➕ <b>Abuur Hawl Cusub — Tallaabada 1/7: Cinwaanka</b>",
    step1Prompt: "Geli cinwaan cad oo kooban oo shaqaaluhu fahmi karaan (3–100 xaraf).",
    step1Example: "<i>Tusaale: Ku biir Kanaalkeenna Telegram &amp; falcelin ka samee qoraalka u dambeeya</i>",
    errTitleShort: "❌ Cinwaanku waa inuu ka koobnaadaa ugu yaraan 3 xaraf. Fadlan isku day mar kale:",
    step2Title: "📝 <b>Tallaabada 2/7: Sharaxaadda &amp; Tilmaamaha</b>",
    step2Prompt: "Sharax tallaabo-tallaabo waxa laga rabo shaqaalaha inay qabtaan (5–800 xaraf):",
    errDescShort: "❌ Sharaxaadda waa inay ka koobnaataa ugu yaraan 5 xaraf. Fadlan qor tilmaamo cad:",
    step3Title: "🏷 <b>Tallaabada 3/7: Dooro Qaybta Hawsha</b>",
    step4Title: "🔗 <b>Tallaabada 4/7: Link-ga Bartilmaameedka</b>",
    step4Prompt: "Geli link-ga ay shaqaaluhu booqanayaan (tusaale: <code>https://t.me/YourChannel</code>), ama riix Ka Bood:",
    btnSkipUrl: "⏭ Ka Bood Link-ga",
    errUrlEmpty: "Fadlan geli URL sax ah oo ku bilowda http:// ama https://, ama riix Ka Bood.",
    errUrlProtocol: "Link-gu waa inuu ku bilowdaa https:// ama http://.",
    errUrlInvalid: "Qaabka URL-ku ma saxna. Tusaale: https://t.me/YourChannel",
    step5Title: "🪙 <b>Tallaabada 5/7: Abaalmarinta Shaqaale Kasta</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `La ogol yahay: <b>${minC}</b> ($${minU}) ilaa <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Dooro qiime diyaar ah ama qor Coins (tusaale: <code>50</code>) ama USD (tusaale: <code>$0.05</code>):",
    errRewardEmpty: "Fadlan geli qiimaha abaalmarinta.",
    errRewardInvalid: "Tiro khaldan. Tusaale: 50 (oo ah 50 Coins) ama $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ Abaalmarintu waa inay u dhexeysaa <b>${minC}</b> ($${minU}) iyo <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Tallaabada 6/7: Tirada Shaqaalaha (Slots)</b>",
    step6Prompt: (minS, maxS) => `Geli inta shaqaale ee qaban karta hawshan (${minS}–${maxS}):`,
    slotBtnLabel: (count) => `${count} Boos`,
    errSlotsRange: (minS, maxS) => `❌ Tirada boosasku waa inay noqotaa tiro buuxda oo u dhexeysa ${minS} iyo ${maxS}.`,
    step7Title: "📸 <b>Tallaabada 7/7: Shuruudaha Caddaynta</b>",
    step7Prompt: "Maxay tahay inay shaqaaluhu ku muujiyaan sawirka caddaynta (screenshot)?",
    btnUseDefaultProof: "Isticmaal Caadiga (Screenshot muujinaya hawsha la dhammeeyay)",
    defaultProofText: "Soo dir screenshot cad oo caddaynaya inaad dhammaysay dhammaan tallaabooyinka hawsha.",
    errProofShort: "❌ Fadlan geli ugu yaraan 5 xaraf oo sharaxaya caddaynta loo baahan yahay.",
    reviewTitle: "📋 <b>Dib u Eeg &amp; Xaqiiji Hawsha — Tallaabada 7/7</b>",
    lblTaskTitle: "📝 <b>Cinwaanka:</b>",
    lblCategory: "🏷 <b>Qaybta:</b>",
    lblTargetUrl: "🔗 <b>Link-ga:</b>",
    lblProofReq: "📸 <b>Caddaynta Loo Baahan Yahay:</b>",
    lblRewardPerWorker: "🪙 <b>Abaalmarinta / Shaqaale:</b>",
    lblTotalSlots: "👥 <b>Wadarta Boosaska:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Lacagta Shaqaalaha (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Khidmadda Madasha (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>Wadarta Hadda La Jarayo:</b>",
    lblYourAvailBalance: "💼 <b>Haraagaaga Diyaarka ah:</b>",
    reviewFundsOkNote: "✅ Lacagta shaqaalaha waxaa lagu ilaaliyaa Escrow; khidmadda madasha mar keliya ayaa la jaraa marka la bilaabo.",
    reviewFundsLowNote: "❌ <b>Haraaga diyaarka ah kuma filna.</b> Fadlan marka hore lacag dhigo.",
    btnConfirmLaunch: "✅ Xaqiiji oo Daabac Hawsha",
    errDraftExpired: "⚠️ Hawshan diyaarinta ah waqtigeedu wuu dhacay ama horay ayaa loo diray. Fadlan dib u bilow.",
    errLaunchFailed: (msg) => `❌ Hawsha lama daabici karin: ${msg}`,
    taskPublishedTitle: "🎉 <b>Hawsha Si Toos ah Ayaa Loogu Daabacay Suuqa Payvora!</b>",
    lblTask: "📝 <b>Hawsha:</b>",
    lblSlots: "👥 <b>Boosaska:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Lacagta Shaqaalaha La Xiray:</b>",
    lblPlatformFeeCharged: "🏛 <b>Khidmadda La Jaray:</b>",
    lblTotalCharged: "💰 <b>Wadarta La Jaray:</b>",
    lblRemainingAvail: "💼 <b>Haraaga Haray:</b>",
    taskPublishedFooter: "Waxaad isla halkan ku heli doontaa ogeysiis degdeg ah mar kasta oo shaqaale soo diro caddayn.",
    btnMyCampaigns: "📢 Ololahayga",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Ololahayga</b>" : "📋 <b>Hawlahayga</b>"),
    emptyCampaignsBody: "Weli ma aadan bilaabin wax olole ah.",
    btnCreateFirstTask: "➕ Abuur Hawshaadii Ugu Horreysay",
    listCampaignsTitle: "📢 <b>Ololayaashayda Xayaysiinta</b>",
    listTasksTitle: "📋 <b>Hawlahayga La Daabacay</b>",
    campaignProgressLine: (st, done, tot) => `   • Xaaladda: <b>${st}</b> | Horumarka: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Abaalmarinta: ${rwd} | Xiran: $${res}`,
    btnManageCampaign: (t) => `⚙️ Maaree: ${t}`,
    campaignNotFound: "❌ Ololaha lama helin ama kuma xirna akoonkaaga.",
    campaignDetailsTitle: "⚙️ <b>Faahfaahinta Ololaha</b>",
    lblCompletedCount: "✅ <b>La Dhammeeyay:</b>",
    lblPendingReviewCount: "⏳ <b>Sugaya Eegis:</b>",
    lblWorkerPoolShort: "💵 <b>Sanduuqa Shaqaalaha:</b>",
    lblFeeShort: "🏛 <b>Khidmad:</b>",
    lblTotalBilled: "💰 <b>Wadarta La Xisaabiyay:</b>",
    lblEscrowRemaining: "🔒 <b>Escrow-ga Haray:</b>",
    lblSpentShort: "💸 <b>La Bixiyay:</b>",
    lblRefundedShort: "↩️ <b>La Celiyay:</b>",
    btnPauseCampaign: "⏸ Haki Ololaha",
    btnResumeCampaign: "▶️ Sii Wad Ololaha",
    btnCancelRefund: "🛑 Jooji & Soo Celi Lacagta",
    cancelConfirmTitle: "🛑 <b>Ma Xaqiijinaysaa Joojinta Ololaha?</b>",
    cancelConfirmBody:
      "Lacagta shaqaalaha ee boosaska bannaan si toos ah ayay ugu soo noqonaysaa Haraagaaga Diyaarka ah. Caddaymaha hadda sugaya eegista waa la hayaa ilaa la go'aamiyo, khidmadda bilowga ahna lama celiyo.",
    btnConfirmCancel: "✅ Haa, Jooji & Soo Celi Escrow",
    btnKeepCampaign: "⬅️ Sii Hay Ololaha",
    campaignCancelledTitle: "🛑 <b>Ololaha Waa La Joojiyay</b>",
    lblRefundedToAvail: "↩️ Lagu Celiyay Haraaga Diyaarka ah:",
    lblPendingHeld: "⏳ Caddaymaha Sugaya ee La Hayo:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Caddaymaha Hawlaha</b>",
    noSubmissionsEmpty: "Ma jiraan caddaymo shaqaale oo hadda sugaya eegis.",
    noPendingCaughtUp: "🎉 Dhammaan waa la eegay! Ma jiraan caddaymo hadda sugaya.",
    submissionsQueueHint: "<i>Kuwa ugu horreeyay ayaa kor ku yaal. Taabo mid si aad u eegto sawirka:</i>",
    btnInspect: (id) => `🖼 Eeg ${id}`,
    btnApprove: "✅ Oggolow",
    btnReject: "❌ Diid",
    btnApproveAndPay: "✅ Oggolow & Bixi Shaqaalaha",
    btnRejectProof: "❌ Diid Caddaynta",
    btnBackToQueue: "⬅️ Ku Noqo Safka",
    btnNextSubmissions: "📝 Caddaymaha Xiga ee Sugaya",
    submissionNotFound: "❌ Caddaynta lama helin ama laguma ogola.",
    proofReviewTitle: "🔍 <b>Eegista Sawirka Caddaynta</b>",
    lblWorker: "👤 <b>Shaqaalaha:</b>",
    lblReward: "🪙 <b>Abaalmarinta:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Xaaladda:</b> ${st} (Isku day #${att})`,
    proofLoadWarning: "⚠️ Sawirka caddaynta lama soo rari karin.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Caddaynta Waa La Oggolaaday!</b>",
    lblPaidWorker: "Shaqaalaha la siiyay:",
    submissionRejectedTitle: "❌ <b>Caddaynta Waa La Diiday</b>",
    lblReason: "Sababta:",
    defaultRejectReasonFallback: "Ma buuxin shuruudaha",
    slotReturnedNote: "Booska waxaa dib loogu celiyay safka shaqada firfircoon.",
    rejectPromptTitle: "❌ <b>Diid Caddaynta</b>",
    rejectPromptBody: "Dooro sabab degdeg ah hoosta ama qor sababtaada gaarka ah:",
    quickRejectReasons: [
      "Sawirku si cad uma muujinayo dhammaystirka hawsha.",
      "Magaca ama link-ga la soo diray kuma habboona tilmaamaha hawsha.",
      "Tallaabadii loo baahnaa lama qaban ama akoonku lama xaqiijin.",
    ],
    quickRejectLabels: [
      "1️⃣ Sawirku ma cadda / ma dhammaystirna",
      "2️⃣ Magac ama akoon khaldan",
      "3️⃣ Hawsha lama dhammaystirin",
    ],
    errRejectReasonShort: "❌ Fadlan geli sababta diidmada (ugu yaraan 3 xaraf) si shaqaaluhu u fahmo.",

    historyTitle: "🧾 <b>Diiwaanka Dhaqdhaqaaqa Jeebka</b>",
    historyEmpty: "<i>Weli wax dhaqdhaqaaq jeeb ah ma jiro.</i>",
    recentInvoicesTitle: "💳 <b>Biilasha Lacag Dhigashada ee Ugu Dambeeyay</b>",

    helpTitle: "🆘 <b>Caawimaadda &amp; Xeerarka Xayaysiiyaha</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% Nidaamka Bot-ka Telegram:</b> Ka maaree lacag dhigashada, ololayaasha, iyo caddaymaha isla halkan.",
      "• <b>Lacagta &amp; Coins:</b> <b>1,000 Coins = $1.00 USD</b>. Dhammaan xisaabaadku waxay adeegsadaan saxnaan buuxda.",
      `• <b>Shuruudaha Ololaha:</b> Ugu yaraan <b>${minSlots} boos</b> iyo ugu yaraan <b>$${minRUsd}</b> (${minRCoins}) shaqaale kasta.`,
      `• <b>Khidmadda Madasha:</b> ${feePct}% ayaa mar keliya la jaraa marka ololuhu bilowdo; lacagta shaqaalaha si gaar ah ayaa loogu ilaaliyaa Escrow.`,
      "• <b>Lacag Dhigasho Toos ah:</b> Haraagu wuxuu kordhaa keliya marka shabakadda si rasmi ah loo xaqiijiyo.",
      "• <b>Kala Saarid Buuxda:</b> Adiga keliya ayaa oggolaan kara ama diidi kara caddaymaha ololahaaga.",
      "• <b>Joojinta Ololaha:</b> Lacagta boosaska bannaan si toos ah ayay ugu soo noqotaa Haraagaaga Diyaarka ah.",
    ],
    helpSupportLine: (h) => `📩 Taageerada: <b>${h}</b>`,
    helpCancelTip: "💡 Talo: Qor <code>/cancel</code> mar kasta si aad uga baxdo hawl socota ama <code>/language</code> si aad u beddesho luqadda.",

    langMenuTitle: "🌐 <b>Dooro Luqadda Bot-ka Xayaysiiyaha</b>",
    langMenuBody: (cur) => `Luqadda hadda: <b>${cur}</b>\n\nHoosta ka dooro luqadda aad rabto:`,
    langUpdatedBanner: (lbl) => `✅ Luqadda waxaa loo beddelay <b>${lbl}</b>. Badhamada menu-ga waa la cusboonaysiiyay.`,
  },

  ar: {
    btnMainMenu: "🏠 القائمة الرئيسية",
    btnBack: "⬅️ رجوع",
    btnCancel: "❌ إلغاء",
    btnDepositFunds: "💳 إيداع رصيد",
    btnCreateTask: "➕ إنشاء مهمة",
    btnMyWallet: "💼 محفظتي",
    btnCheckWallet: "💼 فحص المحفظة",
    btnTxHistory: "🧾 سجل المعاملات",
    btnPendingSubmissions: "📝 إثباتات بانتظار المراجعة",
    btnLanguage: "🌐 اللغة",
    statusActive: "🟢 نشط",
    statusSuspended: "🔴 معلّق",
    notSet: "غير محدد",
    noneLabel: "لا يوجد",
    defaultAdvertiserName: "معلن",
    defaultWorkerName: "منفّذ",
    openProofLinkText: "فتح صورة الإثبات",

    accountSuspendedMsg: (status, handle) =>
      `🚫 حساب المعلن الخاص بك حاليًا في حالة <b>${status}</b>. يُرجى التواصل مع ${handle}.`,

    consoleTitle: "🚀 <b>لوحة تحكم المعلنين — Payvora</b>",
    consoleWelcome: (name) =>
      `مرحبًا بك، <b>${name}</b>! أطلق حملاتك ومهامك للوصول مباشرة إلى منفّذي Payvora النشطين عبر تيليجرام.`,
    lblAvailable: "💼 <b>الرصيد المتاح:</b>",
    lblReserved: "🔒 <b>الرصيد المحجوز:</b>",
    lblActiveCampaigns: "📢 <b>الحملات النشطة:</b>",
    lblCompleted: "✅ <b>المكتملة:</b>",
    lblPendingSubmissions: "📝 <b>الإثباتات المعلّقة:</b>",
    consoleFooter: "استخدم أزرار القائمة أدناه للتنقل (أو أرسل /language لتغيير اللغة):",

    accountTitle: "👤 <b>حساب المعلن الخاص بي</b>",
    lblTelegramId: "🆔 <b>معرّف تيليجرام:</b>",
    lblAccountRef: "🔖 <b>مرجع الحساب:</b>",
    lblUsername: "👤 <b>اسم المستخدم:</b>",
    lblStatus: "🛡 <b>الحالة:</b>",
    lblRegistered: "📅 <b>تاريخ التسجيل:</b>",
    lblLanguage: "🌐 <b>اللغة:</b>",
    lblAvailBalance: "💼 <b>الرصيد المتاح:</b>",
    lblResBalance: "🔒 <b>الرصيد المحجوز:</b>",
    lblTotalDeposited: "📥 <b>إجمالي الإيداعات:</b>",
    lblTotalCampaignSpend: "💸 <b>إجمالي إنفاق الحملات:</b>",

    walletTitle: "💼 <b>محفظة المعلن الخاصة بي</b>",
    walletSubtitle: "<i>أموالك الإعلانية معزولة تمامًا في سجل مالي مستقل ومشفّر بعيدًا عن أرباح المنفّذين.</i>",
    lblResInCampaigns: "🔒 <b>المحجوز في الحملات:</b>",
    lblTotalSpent: "📤 <b>إجمالي المصروف:</b>",
    lblTotalRefunded: "↩️ <b>إجمالي المسترد:</b>",
    conversionRateNote: "ℹ️ سعر التحويل: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>إيداع رصيد</b>",
    depositsPausedTitle: "⏸ <b>عمليات الإيداع متوقفة مؤقتًا من قبل إدارة Payvora.</b>",
    depositsPausedBody: "يُرجى المحاولة لاحقًا أو التواصل مع الدعم الفني للمساعدة.",
    minMaxDepositLine: (minStr, maxStr) =>
      `الحد الأدنى للإيداع: <b>$${minStr}</b>  |  الحد الأقصى: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "اختر مزوّد الدفع التلقائي:",
    providerStatusActive: "🟢 نشط",
    providerStatusPending: "🟡 قيد الإعداد",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (فحص الحالة)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (فحص الحالة)",
    depositAutoCreditNote: "<i>يُضاف الرصيد تلقائيًا فقط بعد التأكيد النهائي الموثّق للدفع.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} معطّل مؤقتًا</b>`,
    providerDisabledBody: (label) =>
      `إيداعات ${label} متوقفة حاليًا من قِبل الإدارة. يُرجى اختيار وسيلة دفع أخرى متاحة.`,
    btnViewProviders: "💳 عرض المزوّدين المتاحين",
    nowUnavailableTitle: "💎 <b>خدمة NOWPayments غير متاحة</b>",
    nowUnavailableHint: "يُرجى التواصل مع الدعم أو تجربة FaucetPay إذا كان متاحًا.",
    fpUnavailableTitle: "⚡ <b>خدمة FaucetPay Merchant غير متاحة</b>",
    btnBackToProviders: "⬅️ العودة إلى المزوّدين",
    selectNowNetworkTitle: "💎 <b>اختر الشبكة الموثّقة (NOWPayments)</b>",
    selectNowNetworkBody: "تظهر هنا فقط الشبكات المفعّلة حاليًا على حساب Payvora في NOWPayments:",
    selectFpAssetTitle: "⚡ <b>اختر العملة (FaucetPay Merchant)</b>",
    selectFpAssetBody: "اختر العملة الرقمية التي ترغب بالدفع بها عبر FaucetPay:",
    unsupportedAssetErr: "❌ عملة أو شبكة غير مدعومة. يُرجى بدء الإيداع من جديد.",
    enterDepositAmountTitle: "💵 <b>أدخل مبلغ الإيداع (بالدولار USD)</b>",
    lblSelected: "المحدّد:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `اختر مبلغًا سريعًا أو اكتب مبلغًا بين <b>$${minStr}</b> و <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>تتطلب هذه الشبكة حدًا أدنى قدره <b>$${minStr}</b> بسبب رسوم الشبكة. تتوفر حدود أقل ($5) عبر BEP20 أو Polygon أو Solana أو FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ يجب أن يكون مبلغ الإيداع بين <b>$${minStr}</b> و <b>$${maxStr}</b> دولار. أعد إدخال المبلغ:`,
    depositPositiveNumErr: "❌ يُرجى إدخال مبلغ صحيح موجب (مثال: <code>15</code> أو <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ تعذّر إنشاء فاتورة NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 إعادة المحاولة",
    btnChangeNetwork: "🔀 تغيير الشبكة",
    nowInvoiceTitle: "🧾 <b>فاتورة إيداع NOWPayments</b>",
    lblOrderId: "🆔 <b>رقم الطلب:</b>",
    lblAmount: "💵 <b>المبلغ:</b>",
    lblSendExactly: "💎 <b>أرسل بالضبط:</b>",
    lblDepositAddress: "📬 <b>عنوان الإيداع (اضغط للنسخ):</b>",
    nowQrHint: "📷 <i>امسح رمز QR أعلاه أو اضغط على العنوان لنسخه.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ أرسل فقط <b>${asset}</b> عبر شبكة <b>${net}</b>. الإرسال عبر شبكة مختلفة قد يؤدي إلى فقدان الأموال نهائيًا.`,
    nowAutoConfirmNote:
      "⏳ سيتم إضافة الرصيد إلى محفظتك تلقائيًا فور تأكيد الشبكة وإتمام الدفع.",
    fpInvoiceTitle: "⚡ <b>فاتورة إيداع FaucetPay</b>",
    lblAsset: "💎 <b>العملة:</b>",
    fpQrHint:
      "📷 <i>امسح رمز QR أعلاه أو اضغط الزر أدناه لإتمام الدفع عبر FaucetPay. سيتم شحن محفظتك تلقائيًا فور التحقق.</i>",
    btnPayViaFaucetPay: "⚡ الدفع عبر FaucetPay",

    createTaskNeedFundsBody: (minR, minS) =>
      `تحتاج إلى رصيد متاح في محفظتك قبل إطلاق أي مهمة (الحد الأدنى $${minR} × ${minS} مقاعد).`,
    step1Title: "➕ <b>إنشاء مهمة جديدة — الخطوة 1/7: العنوان</b>",
    step1Prompt: "أدخل عنوانًا واضحًا ومختصرًا للمنفّذين (3 إلى 100 حرف).",
    step1Example: "<i>مثال: انضم لقناتنا على تيليجرام وتفاعل مع آخر منشور</i>",
    errTitleShort: "❌ يجب أن يكون العنوان 3 أحرف على الأقل. حاول مجددًا:",
    step2Title: "📝 <b>الخطوة 2/7: الوصف والتعليمات</b>",
    step2Prompt: "اشرح خطوة بخطوة ما يجب على المنفّذ فعله (5 إلى 800 حرف):",
    errDescShort: "❌ يجب أن يكون الوصف 5 أحرف على الأقل. أضف تعليمات واضحة:",
    step3Title: "🏷 <b>الخطوة 3/7: اختر فئة المهمة</b>",
    step4Title: "🔗 <b>الخطوة 4/7: الرابط المستهدف</b>",
    step4Prompt: "أدخل الرابط المطلوب زيارته (مثال: <code>https://t.me/YourChannel</code>)، أو اضغط تخطي:",
    btnSkipUrl: "⏭ تخطي الرابط",
    errUrlEmpty: "يُرجى إدخال رابط يبدأ بـ http:// أو https:// أو الضغط على تخطي.",
    errUrlProtocol: "يجب أن يبدأ الرابط بـ https:// أو http://.",
    errUrlInvalid: "صيغة الرابط غير صحيحة. مثال: https://t.me/YourChannel",
    step5Title: "🪙 <b>الخطوة 5/7: مكافأة كل منفّذ</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `المسموح: من <b>${minC}</b> ($${minU}) إلى <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "اختر قيمة جاهزة أو اكتب بالعملات (مثل <code>50</code>) أو بالدولار (مثل <code>$0.05</code>):",
    errRewardEmpty: "يُرجى إدخال قيمة المكافأة.",
    errRewardInvalid: "رقم غير صالح. مثال: 50 (أي 50 Coins) أو $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ يجب أن تكون المكافأة بين <b>${minC}</b> ($${minU}) و <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>الخطوة 6/7: عدد المقاعد المطلوبة</b>",
    step6Prompt: (minS, maxS) => `أدخل عدد المنفّذين المسموح لهم بإنجاز المهمة (${minS}–${maxS}):`,
    slotBtnLabel: (count) => `${count} مقعد`,
    errSlotsRange: (minS, maxS) => `❌ يجب أن يكون عدد المقاعد رقمًا صحيحًا بين ${minS} و ${maxS}.`,
    step7Title: "📸 <b>الخطوة 7/7: متطلبات الإثبات</b>",
    step7Prompt: "ما الذي يجب أن يظهر في لقطة شاشة الإثبات؟",
    btnUseDefaultProof: "استخدام الافتراضي (لقطة شاشة لإتمام المهمة)",
    defaultProofText: "ارفع لقطة شاشة واضحة تُثبت إتمام جميع خطوات المهمة.",
    errProofShort: "❌ يُرجى كتابة وصف لا يقل عن 5 أحرف للإثبات المطلوب.",
    reviewTitle: "📋 <b>مراجعة وتأكيد المهمة — الخطوة 7/7</b>",
    lblTaskTitle: "📝 <b>العنوان:</b>",
    lblCategory: "🏷 <b>الفئة:</b>",
    lblTargetUrl: "🔗 <b>الرابط:</b>",
    lblProofReq: "📸 <b>الإثبات المطلوب:</b>",
    lblRewardPerWorker: "🪙 <b>المكافأة / منفّذ:</b>",
    lblTotalSlots: "👥 <b>إجمالي المقاعد:</b>",
    lblWorkerPoolEscrow: "🔒 <b>مجمع مكافآت المنفّذين (ضمان):</b>",
    lblPlatformFee: (pct) => `🏛 <b>رسوم المنصة (${pct}% مسبقًا):</b>`,
    lblTotalChargedNow: "💰 <b>الإجمالي المخصوم الآن:</b>",
    lblYourAvailBalance: "💼 <b>رصيدك المتاح:</b>",
    reviewFundsOkNote: "✅ مكافآت المنفّذين محمية في الضمان؛ وتُحصّل رسوم المنصة مرة واحدة عند الإطلاق.",
    reviewFundsLowNote: "❌ <b>الرصيد المتاح غير كافٍ.</b> يُرجى إيداع رصيد أولاً.",
    btnConfirmLaunch: "✅ تأكيد ونشر المهمة",
    errDraftExpired: "⚠️ انتهت صلاحية مسودة المهمة أو تم إرسالها بالفعل. يُرجى البدء من جديد.",
    errLaunchFailed: (msg) => `❌ تعذّر إطلاق المهمة: ${msg}`,
    taskPublishedTitle: "🎉 <b>تم نشر المهمة بنجاح في سوق Payvora!</b>",
    lblTask: "📝 <b>المهمة:</b>",
    lblSlots: "👥 <b>المقاعد:</b>",
    lblWorkerEscrowReserved: "🔒 <b>الرصيد المحجوز للمنفّذين:</b>",
    lblPlatformFeeCharged: "🏛 <b>رسوم المنصة المخصومة:</b>",
    lblTotalCharged: "💰 <b>إجمالي المخصوم:</b>",
    lblRemainingAvail: "💼 <b>المتبقي في الرصيد المتاح:</b>",
    taskPublishedFooter: "ستصلك تنبيهات فورية هنا فور إرسال أي منفّذ لإثبات جديد للمراجعة.",
    btnMyCampaigns: "📢 حملاتي",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>حملاتي</b>" : "📋 <b>مهامي</b>"),
    emptyCampaignsBody: "لم تطلق أي حملات بعد.",
    btnCreateFirstTask: "➕ أنشئ مهمتك الأولى",
    listCampaignsTitle: "📢 <b>حملاتي الإعلانية</b>",
    listTasksTitle: "📋 <b>مهامي المنشورة</b>",
    campaignProgressLine: (st, done, tot) => `   • الحالة: <b>${st}</b> | التقدّم: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • المكافأة: ${rwd} | المحجوز: $${res}`,
    btnManageCampaign: (t) => `⚙️ إدارة: ${t}`,
    campaignNotFound: "❌ الحملة غير موجودة أو لا تتبع حسابك.",
    campaignDetailsTitle: "⚙️ <b>تفاصيل الحملة</b>",
    lblCompletedCount: "✅ <b>المكتمل:</b>",
    lblPendingReviewCount: "⏳ <b>قيد المراجعة:</b>",
    lblWorkerPoolShort: "💵 <b>مجمع المنفّذين:</b>",
    lblFeeShort: "🏛 <b>الرسوم:</b>",
    lblTotalBilled: "💰 <b>إجمالي الفوترة:</b>",
    lblEscrowRemaining: "🔒 <b>الضمان المتبقي:</b>",
    lblSpentShort: "💸 <b>المصروف:</b>",
    lblRefundedShort: "↩️ <b>المسترد:</b>",
    btnPauseCampaign: "⏸ إيقاف مؤقت",
    btnResumeCampaign: "▶️ استئناف الحملة",
    btnCancelRefund: "🛑 إلغاء واسترداد الرصيد",
    cancelConfirmTitle: "🛑 <b>تأكيد إلغاء الحملة؟</b>",
    cancelConfirmBody:
      "سيتم استرداد أموال المقاعد المفتوحة غير المستخدمة فورًا إلى رصيدك المتاح. الإثباتات المعلّقة تبقى محجوزة حتى مراجعتها، بينما رسوم الإطلاق غير قابلة للاسترداد.",
    btnConfirmCancel: "✅ نعم، إلغاء واسترداد الضمان",
    btnKeepCampaign: "⬅️ الإبقاء على الحملة",
    campaignCancelledTitle: "🛑 <b>تم إلغاء الحملة</b>",
    lblRefundedToAvail: "↩️ المسترد إلى الرصيد المتاح:",
    lblPendingHeld: "⏳ الإثباتات المعلّقة المحتجزة:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>إثباتات المهام</b>",
    noSubmissionsEmpty: "لا توجد إثباتات بانتظار المراجعة حاليًا.",
    noPendingCaughtUp: "🎉 أنجزت كل المراجعات! لا توجد إثباتات معلّقة الآن.",
    submissionsQueueHint: "<i>الأقدم أولاً. اختر عنصرًا لفحص لقطة الشاشة والمراجعة:</i>",
    btnInspect: (id) => `🖼 فحص ${id}`,
    btnApprove: "✅ موافقة",
    btnReject: "❌ رفض",
    btnApproveAndPay: "✅ موافقة ودفع للمنفّذ",
    btnRejectProof: "❌ رفض الإثبات",
    btnBackToQueue: "⬅️ العودة للقائمة",
    btnNextSubmissions: "📝 الإثباتات التالية",
    submissionNotFound: "❌ الإثبات غير موجود أو غير مصرّح بالوصول إليه.",
    proofReviewTitle: "🔍 <b>مراجعة إثبات التنفيذ</b>",
    lblWorker: "👤 <b>المنفّذ:</b>",
    lblReward: "🪙 <b>المكافأة:</b>",
    statusAttemptLine: (st, att) => `📊 <b>الحالة:</b> ${st} (المحاولة #${att})`,
    proofLoadWarning: "⚠️ تعذّر تحميل صورة الإثبات.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>تمت الموافقة على الإثبات!</b>",
    lblPaidWorker: "المبلغ المدفوع للمنفّذ:",
    submissionRejectedTitle: "❌ <b>تم رفض الإثبات</b>",
    lblReason: "السبب:",
    defaultRejectReasonFallback: "لم يستوفِ المتطلبات المطلوبة",
    slotReturnedNote: "تمت إعادة المقعد إلى قائمة المهمة النشطة.",
    rejectPromptTitle: "❌ <b>رفض الإثبات</b>",
    rejectPromptBody: "اختر سببًا سريعًا أدناه أو اكتب سبب الرفض المخصص:",
    quickRejectReasons: [
      "لقطة الشاشة لا توضّح إتمام المهمة بشكل كافٍ.",
      "اسم المستخدم أو رابط الإثبات لا يطابق تعليمات المهمة.",
      "لم يتم تنفيذ الخطوة المطلوبة أو الحساب غير موثّق.",
    ],
    quickRejectLabels: [
      "1️⃣ الصورة غير واضحة / ناقصة",
      "2️⃣ اسم مستخدم أو حساب خاطئ",
      "3️⃣ لم تكتمل خطوات المهمة",
    ],
    errRejectReasonShort: "❌ يُرجى إدخال سبب رفض لا يقل عن 3 أحرف ليفهم المنفّذ السبب.",

    historyTitle: "🧾 <b>سجل عمليات المحفظة الأخير</b>",
    historyEmpty: "<i>لا توجد معاملات مالية مسجلة حتى الآن.</i>",
    recentInvoicesTitle: "💳 <b>أحدث فواتير الإيداع</b>",

    helpTitle: "🆘 <b>مساعدة وسياسات المعلنين — Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>تشغيل كامل عبر البوت:</b> أدِر الإيداعات والحملات والمهام ومراجعة الإثباتات مباشرة من هنا.",
      "• <b>العملة والنقاط:</b> <b>1,000 Coins = $1.00 USD</b> بدقة عشرية كاملة في جميع العمليات.",
      `• <b>الحد الأدنى للحملة:</b> على الأقل <b>${minSlots} مقاعد</b> وبمكافأة لا تقل عن <b>$${minRUsd}</b> (${minRCoins}) للمنفّذ.`,
      `• <b>رسوم المنصة:</b> ${feePct}% تُحتسب مرة واحدة عند الإطلاق؛ ومكافآت المنفّذين محمية في ضمان منفصل.`,
      "• <b>الإيداع التلقائي:</b> يُضاف الرصيد فقط بعد التأكيد الموثّق من البلوكشين أو المزوّد.",
      "• <b>عزل المهام:</b> أنت وحدك تراجع وتعتمد الإثباتات الخاصة بمهامك الإعلانية.",
      "• <b>الإلغاء:</b> يُسترد الرصيد غير المستخدم من المقاعد المفتوحة فورًا إلى رصيدك المتاح.",
    ],
    helpSupportLine: (h) => `📩 الدعم الفني: <b>${h}</b>`,
    helpCancelTip: "💡 نصيحة: أرسل <code>/cancel</code> لإلغاء أي خطوة حالية أو <code>/language</code> لتغيير اللغة.",

    langMenuTitle: "🌐 <b>اختر لغة بوت المعلنين</b>",
    langMenuBody: (cur) => `اللغة الحالية: <b>${cur}</b>\n\nاختر لغتك المفضلة أدناه:`,
    langUpdatedBanner: (lbl) => `✅ تم تغيير اللغة إلى <b>${lbl}</b> وتم تحديث أزرار القائمة.`,
  },

  ru: {
    btnMainMenu: "🏠 Главное меню",
    btnBack: "⬅️ Назад",
    btnCancel: "❌ Отмена",
    btnDepositFunds: "💳 Пополнить",
    btnCreateTask: "➕ Создать задачу",
    btnMyWallet: "💼 Мой кошелёк",
    btnCheckWallet: "💼 Баланс кошелька",
    btnTxHistory: "🧾 История операций",
    btnPendingSubmissions: "📝 Заявки на проверку",
    btnLanguage: "🌐 Язык",
    statusActive: "🟢 Активен",
    statusSuspended: "🔴 Заблокирован",
    notSet: "Не указан",
    noneLabel: "Нет",
    defaultAdvertiserName: "Рекламодатель",
    defaultWorkerName: "Исполнитель",
    openProofLinkText: "Открыть скриншот",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Ваш аккаунт рекламодателя сейчас имеет статус <b>${status}</b>. Обратитесь в поддержку: ${handle}.`,

    consoleTitle: "🚀 <b>Кабинет рекламодателя Payvora</b>",
    consoleWelcome: (name) =>
      `Добро пожаловать, <b>${name}</b>! Запускайте задания и привлекайте активных исполнителей Payvora прямо из Telegram.`,
    lblAvailable: "💼 <b>Доступно:</b>",
    lblReserved: "🔒 <b>В эскроу-резерве:</b>",
    lblActiveCampaigns: "📢 <b>Активных кампаний:</b>",
    lblCompleted: "✅ <b>Завершено:</b>",
    lblPendingSubmissions: "📝 <b>На проверке:</b>",
    consoleFooter: "Используйте меню ниже для навигации (или /language для смены языка):",

    accountTitle: "👤 <b>Мой аккаунт рекламодателя</b>",
    lblTelegramId: "🆔 <b>Telegram ID:</b>",
    lblAccountRef: "🔖 <b>Код аккаунта:</b>",
    lblUsername: "👤 <b>Юзернейм:</b>",
    lblStatus: "🛡 <b>Статус:</b>",
    lblRegistered: "📅 <b>Регистрация:</b>",
    lblLanguage: "🌐 <b>Язык:</b>",
    lblAvailBalance: "💼 <b>Доступный баланс:</b>",
    lblResBalance: "🔒 <b>Зарезервировано:</b>",
    lblTotalDeposited: "📥 <b>Всего пополнено:</b>",
    lblTotalCampaignSpend: "💸 <b>Всего потрачено:</b>",

    walletTitle: "💼 <b>Мой кошелёк рекламодателя</b>",
    walletSubtitle: "<i>Средства рекламодателя хранятся в изолированном неизменяемом реестре отдельно от балансов исполнителей.</i>",
    lblResInCampaigns: "🔒 <b>Резерв в кампаниях:</b>",
    lblTotalSpent: "📤 <b>Всего списано:</b>",
    lblTotalRefunded: "↩️ <b>Всего возвращено:</b>",
    conversionRateNote: "ℹ️ Курс расчёта: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Пополнение баланса</b>",
    depositsPausedTitle: "⏸ <b>Пополнение временно приостановлено администрацией Payvora.</b>",
    depositsPausedBody: "Пожалуйста, зайдите позже или обратитесь в службу поддержки.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Минимум: <b>$${minStr}</b>  |  Максимум: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Выберите автоматический способ оплаты:",
    providerStatusActive: "🟢 Активен",
    providerStatusPending: "🟡 Ожидает настройки",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Проверить)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay (Проверить)",
    depositAutoCreditNote: "<i>Баланс зачисляется автоматически только после окончательного подтверждения платежа.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} временно отключён</b>`,
    providerDisabledBody: (label) =>
      `Пополнение через ${label} сейчас отключено администратором. Выберите другой доступный способ.`,
    btnViewProviders: "💳 Доступные способы",
    nowUnavailableTitle: "💎 <b>NOWPayments недоступен</b>",
    nowUnavailableHint: "Обратитесь в поддержку или воспользуйтесь FaucetPay.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant недоступен</b>",
    btnBackToProviders: "⬅️ К способам оплаты",
    selectNowNetworkTitle: "💎 <b>Выберите сеть (NOWPayments)</b>",
    selectNowNetworkBody: "Показаны только активные сети, включённые на мерчант-аккаунте Payvora:",
    selectFpAssetTitle: "⚡ <b>Выберите криптовалюту (FaucetPay)</b>",
    selectFpAssetBody: "Выберите монету для оплаты через FaucetPay:",
    unsupportedAssetErr: "❌ Выбран неподдерживаемый актив или сеть. Начните пополнение заново.",
    enterDepositAmountTitle: "💵 <b>Введите сумму пополнения (USD)</b>",
    lblSelected: "Выбрано:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Выберите сумму или введите значение в USD от <b>$${minStr}</b> до <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Из-за комиссий сети минимум составляет <b>$${minStr}</b>. Пополнение от $5 доступно в сетях BEP20, Polygon, Solana и через FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Сумма должна быть от <b>$${minStr}</b> до <b>$${maxStr}</b> USD. Введите корректную сумму:`,
    depositPositiveNumErr: "❌ Введите положительное число в USD (например: <code>15</code> или <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Не удалось создать счёт NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 Повторить",
    btnChangeNetwork: "🔀 Сменить сеть",
    nowInvoiceTitle: "🧾 <b>Счёт на оплату NOWPayments</b>",
    lblOrderId: "🆔 <b>ID заказа:</b>",
    lblAmount: "💵 <b>Сумма:</b>",
    lblSendExactly: "💎 <b>Отправьте ровно:</b>",
    lblDepositAddress: "📬 <b>Адрес пополнения (нажмите, чтобы скопировать):</b>",
    nowQrHint: "📷 <i>Отсканируйте QR-код выше или нажмите на адрес для копирования.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Отправляйте ТОЛЬКО <b>${asset}</b> в сети <b>${net}</b>. Отправка другой монеты или сети приведёт к потере средств.`,
    nowAutoConfirmNote:
      "⏳ Баланс зачислится автоматически после подтверждения сети и финализации в NOWPayments.",
    fpInvoiceTitle: "⚡ <b>Счёт FaucetPay Merchant</b>",
    lblAsset: "💎 <b>Актив:</b>",
    fpQrHint:
      "📷 <i>Отсканируйте QR-код или нажмите кнопку ниже для оплаты через FaucetPay. Баланс зачислится автоматически после проверки.</i>",
    btnPayViaFaucetPay: "⚡ Оплатить через FaucetPay",

    createTaskNeedFundsBody: (minR, minS) =>
      `Перед запуском кампании пополните кошелёк рекламодателя (минимум $${minR} × ${minS} слотов).`,
    step1Title: "➕ <b>Новое задание — Шаг 1/7: Заголовок</b>",
    step1Prompt: "Введите понятный и краткий заголовок для исполнителей (3–100 символов).",
    step1Example: "<i>Пример: Подписаться на наш Telegram-канал и поставить реакцию</i>",
    errTitleShort: "❌ Заголовок должен содержать минимум 3 символа. Попробуйте снова:",
    step2Title: "📝 <b>Шаг 2/7: Описание и инструкция</b>",
    step2Prompt: "Опишите по шагам, что должен сделать исполнитель (5–800 символов):",
    errDescShort: "❌ Описание должно содержать минимум 5 символов. Дайте чёткую инструкцию:",
    step3Title: "🏷 <b>Шаг 3/7: Выберите категорию</b>",
    step4Title: "🔗 <b>Шаг 4/7: Целевая ссылка</b>",
    step4Prompt: "Укажите ссылку (например, <code>https://t.me/YourChannel</code>) или нажмите «Пропустить»:",
    btnSkipUrl: "⏭ Пропустить ссылку",
    errUrlEmpty: "Введите корректный URL (http:// или https://) или нажмите «Пропустить».",
    errUrlProtocol: "URL должен начинаться с https:// или http://.",
    errUrlInvalid: "Неверный формат ссылки. Пример: https://t.me/YourChannel",
    step5Title: "🪙 <b>Шаг 5/7: Награда за выполнение</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Допустимо: от <b>${minC}</b> ($${minU}) до <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Выберите пресет или введите Coins (напр. <code>50</code>) или USD (напр. <code>$0.05</code>):",
    errRewardEmpty: "Введите сумму вознаграждения.",
    errRewardInvalid: "Некорректное число. Пример: 50 (50 Coins) или $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ Награда должна быть от <b>${minC}</b> ($${minU}) до <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Шаг 6/7: Количество выполнений (слотов)</b>",
    step6Prompt: (minS, maxS) => `Укажите, сколько исполнителей смогут выполнить задачу (${minS}–${maxS}):`,
    slotBtnLabel: (count) => `${count} слотов`,
    errSlotsRange: (minS, maxS) => `❌ Количество слотов должно быть целым числом от ${minS} до ${maxS}.`,
    step7Title: "📸 <b>Шаг 7/7: Требования к отчёту</b>",
    step7Prompt: "Что исполнитель должен показать на скриншоте-доказательстве?",
    btnUseDefaultProof: "Стандарт (скриншот выполненного действия)",
    defaultProofText: "Загрузите чёткий скриншот, подтверждающий выполнение всех шагов задания.",
    errProofShort: "❌ Укажите минимум 5 символов в требованиях к отчёту.",
    reviewTitle: "📋 <b>Проверка и запуск — Шаг 7/7</b>",
    lblTaskTitle: "📝 <b>Название:</b>",
    lblCategory: "🏷 <b>Категория:</b>",
    lblTargetUrl: "🔗 <b>Ссылка:</b>",
    lblProofReq: "📸 <b>Отчёт:</b>",
    lblRewardPerWorker: "🪙 <b>Награда / чел.:</b>",
    lblTotalSlots: "👥 <b>Всего слотов:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Пул выплат исполнителям (эскроу):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Комиссия платформы (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>Итого к списанию:</b>",
    lblYourAvailBalance: "💼 <b>Доступный баланс:</b>",
    reviewFundsOkNote: "✅ Бюджет исполнителей защищён в эскроу; комиссия платформы списывается один раз при запуске.",
    reviewFundsLowNote: "❌ <b>Недостаточно средств.</b> Сначала пополните баланс.",
    btnConfirmLaunch: "✅ Подтвердить и запустить",
    errDraftExpired: "⚠️ Черновик устарел или уже отправлен. Начните создание заново.",
    errLaunchFailed: (msg) => `❌ Не удалось запустить задачу: ${msg}`,
    taskPublishedTitle: "🎉 <b>Задание опубликовано в Payvora!</b>",
    lblTask: "📝 <b>Задача:</b>",
    lblSlots: "👥 <b>Слотов:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Зарезервировано в эскроу:</b>",
    lblPlatformFeeCharged: "🏛 <b>Списано комиссии:</b>",
    lblTotalCharged: "💰 <b>Итого списано:</b>",
    lblRemainingAvail: "💼 <b>Остаток баланса:</b>",
    taskPublishedFooter: "Вы будете мгновенно получать уведомления сюда при каждом новом отчёте исполнителя.",
    btnMyCampaigns: "📢 Мои кампании",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Мои кампании</b>" : "📋 <b>Мои задачи</b>"),
    emptyCampaignsBody: "Вы ещё не запускали кампании.",
    btnCreateFirstTask: "➕ Создать первую задачу",
    listCampaignsTitle: "📢 <b>Мои рекламные кампании</b>",
    listTasksTitle: "📋 <b>Мои опубликованные задачи</b>",
    campaignProgressLine: (st, done, tot) => `   • Статус: <b>${st}</b> | Прогресс: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Награда: ${rwd} | В резерве: $${res}`,
    btnManageCampaign: (t) => `⚙️ Управление: ${t}`,
    campaignNotFound: "❌ Кампания не найдена или не принадлежит вам.",
    campaignDetailsTitle: "⚙️ <b>Детали кампании</b>",
    lblCompletedCount: "✅ <b>Выполнено:</b>",
    lblPendingReviewCount: "⏳ <b>На проверке:</b>",
    lblWorkerPoolShort: "💵 <b>Бюджет исполнителей:</b>",
    lblFeeShort: "🏛 <b>Комиссия:</b>",
    lblTotalBilled: "💰 <b>Всего списано:</b>",
    lblEscrowRemaining: "🔒 <b>Остаток эскроу:</b>",
    lblSpentShort: "💸 <b>Выплачено:</b>",
    lblRefundedShort: "↩️ <b>Возвращено:</b>",
    btnPauseCampaign: "⏸ Приостановить",
    btnResumeCampaign: "▶️ Возобновить",
    btnCancelRefund: "🛑 Отменить и вернуть остаток",
    cancelConfirmTitle: "🛑 <b>Подтвердить отмену кампании?</b>",
    cancelConfirmBody:
      "Неиспользованный бюджет свободных слотов вернётся на доступный баланс сразу. Заявки на проверке остаются в резерве до решения; комиссия за запуск не возвращается.",
    btnConfirmCancel: "✅ Да, отменить и вернуть эскроу",
    btnKeepCampaign: "⬅️ Оставить кампанию",
    campaignCancelledTitle: "🛑 <b>Кампания отменена</b>",
    lblRefundedToAvail: "↩️ Возвращено на баланс:",
    lblPendingHeld: "⏳ Удержано под заявки на проверке:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Проверка отчётов</b>",
    noSubmissionsEmpty: "Сейчас нет заявок, ожидающих проверки.",
    noPendingCaughtUp: "🎉 Все отчёты проверены! Новых заявок пока нет.",
    submissionsQueueHint: "<i>Сначала старые. Нажмите, чтобы открыть скриншот и проверить:</i>",
    btnInspect: (id) => `🖼 Проверить ${id}`,
    btnApprove: "✅ Одобрить",
    btnReject: "❌ Отклонить",
    btnApproveAndPay: "✅ Одобрить и выплатить",
    btnRejectProof: "❌ Отклонить отчёт",
    btnBackToQueue: "⬅️ К списку заявок",
    btnNextSubmissions: "📝 Следующие заявки",
    submissionNotFound: "❌ Заявка не найдена или нет доступа.",
    proofReviewTitle: "🔍 <b>Проверка доказательства</b>",
    lblWorker: "👤 <b>Исполнитель:</b>",
    lblReward: "🪙 <b>Награда:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Статус:</b> ${st} (Попытка #${att})`,
    proofLoadWarning: "⚠️ Не удалось загрузить изображение отчёта.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Отчёт одобрен!</b>",
    lblPaidWorker: "Начислено исполнителю:",
    submissionRejectedTitle: "❌ <b>Отчёт отклонён</b>",
    lblReason: "Причина:",
    defaultRejectReasonFallback: "Условия задания не выполнены",
    slotReturnedNote: "Слот возвращён в активную очередь задания.",
    rejectPromptTitle: "❌ <b>Отклонение отчёта</b>",
    rejectPromptBody: "Выберите быструю причину ниже или напишите свой комментарий:",
    quickRejectReasons: [
      "На скриншоте не видно подтверждения выполнения задания.",
      "Указанный никнейм или ссылка не соответствуют условиям.",
      "Требуемое действие не выполнено либо аккаунт не подтверждён.",
    ],
    quickRejectLabels: [
      "1️⃣ Нечёткий или неполный скриншот",
      "2️⃣ Неверный аккаунт / юзернейм",
      "3️⃣ Действие не выполнено",
    ],
    errRejectReasonShort: "❌ Укажите причину отказа (минимум 3 символа), чтобы исполнитель понял ошибку.",

    historyTitle: "🧾 <b>Последние операции по счёту</b>",
    historyEmpty: "<i>Операций по кошельку пока нет.</i>",
    recentInvoicesTitle: "💳 <b>Последние счета на пополнение</b>",

    helpTitle: "🆘 <b>Справка и правила рекламодателя Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>Полностью в Telegram:</b> Пополнения, запуск кампаний и проверка отчётов работают прямо в боте.",
      "• <b>Валюта и Coins:</b> <b>1,000 Coins = $1.00 USD</b>. Все расчёты ведутся с точной десятичной арифметикой.",
      `• <b>Минимумы кампании:</b> Минимум <b>${minSlots} слотов</b> и награда от <b>$${minRUsd}</b> (${minRCoins}) за выполнение.`,
      `• <b>Комиссия платформы:</b> ${feePct}% взимается единоразово при запуске; бюджет выплат хранится отдельно в эскроу.`,
      "• <b>Автопополнение:</b> Средства зачисляются строго после подтверждения транзакции платёжным шлюзом.",
      "• <b>Изоляция проверок:</b> Только вы подтверждаете или отклоняете отчёты по вашим заданиям.",
      "• <b>Отмена:</b> Неиспользованный остаток эскроу возвращается на доступный баланс.",
    ],
    helpSupportLine: (h) => `📩 Поддержка: <b>${h}</b>`,
    helpCancelTip: "💡 Совет: введите <code>/cancel</code> для выхода из шага или <code>/language</code> для смены языка.",

    langMenuTitle: "🌐 <b>Выберите язык бота рекламодателя</b>",
    langMenuBody: (cur) => `Текущий язык: <b>${cur}</b>\n\nВыберите удобный язык ниже:`,
    langUpdatedBanner: (lbl) => `✅ Язык изменён на <b>${lbl}</b>. Меню обновлено.`,
  },

  es: {
    btnMainMenu: "🏠 Menú Principal",
    btnBack: "⬅️ Volver",
    btnCancel: "❌ Cancelar",
    btnDepositFunds: "💳 Depositar Fondos",
    btnCreateTask: "➕ Crear Tarea",
    btnMyWallet: "💼 Mi Billetera",
    btnCheckWallet: "💼 Ver Billetera",
    btnTxHistory: "🧾 Historial",
    btnPendingSubmissions: "📝 Envíos Pendientes",
    btnLanguage: "🌐 Idioma",
    statusActive: "🟢 Activo",
    statusSuspended: "🔴 Suspendido",
    notSet: "No configurado",
    noneLabel: "Ninguno",
    defaultAdvertiserName: "Anunciante",
    defaultWorkerName: "Trabajador",
    openProofLinkText: "Abrir Captura de Prueba",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Tu cuenta de anunciante está actualmente <b>${status}</b>. Contacta a ${handle}.`,

    consoleTitle: "🚀 <b>Consola de Anunciantes Payvora</b>",
    consoleWelcome: (name) =>
      `¡Bienvenido, <b>${name}</b>! Lanza tareas y llega directamente a trabajadores activos de Payvora desde Telegram.`,
    lblAvailable: "💼 <b>Disponible:</b>",
    lblReserved: "🔒 <b>Reservado (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>Campañas Activas:</b>",
    lblCompleted: "✅ <b>Completadas:</b>",
    lblPendingSubmissions: "📝 <b>Envíos Pendientes:</b>",
    consoleFooter: "Usa el teclado inferior para navegar (o escribe /language para cambiar de idioma):",

    accountTitle: "👤 <b>Mi Cuenta de Anunciante</b>",
    lblTelegramId: "🆔 <b>ID de Telegram:</b>",
    lblAccountRef: "🔖 <b>Referencia:</b>",
    lblUsername: "👤 <b>Usuario:</b>",
    lblStatus: "🛡 <b>Estado:</b>",
    lblRegistered: "📅 <b>Registrado:</b>",
    lblLanguage: "🌐 <b>Idioma:</b>",
    lblAvailBalance: "💼 <b>Saldo Disponible:</b>",
    lblResBalance: "🔒 <b>Saldo Reservado:</b>",
    lblTotalDeposited: "📥 <b>Total Depositado:</b>",
    lblTotalCampaignSpend: "💸 <b>Gasto Total en Campañas:</b>",

    walletTitle: "💼 <b>Mi Billetera de Anunciante</b>",
    walletSubtitle: "<i>Tus fondos publicitarios están aislados en un libro mayor inmutable, separado de las ganancias de trabajadores.</i>",
    lblResInCampaigns: "🔒 <b>Reservado en Campañas:</b>",
    lblTotalSpent: "📤 <b>Total Gastado:</b>",
    lblTotalRefunded: "↩️ <b>Total Reembolsado:</b>",
    conversionRateNote: "ℹ️ Tasa de cambio: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Depositar Fondos</b>",
    depositsPausedTitle: "⏸ <b>Los depósitos están pausados temporalmente por la administración de Payvora.</b>",
    depositsPausedBody: "Vuelve más tarde o contacta con soporte si necesitas ayuda.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Depósito Mínimo: <b>$${minStr}</b>  |  Máximo: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Elige tu proveedor de pago automático:",
    providerStatusActive: "🟢 Activo",
    providerStatusPending: "🟡 Configuración pendiente",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Ver Estado)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (Ver Estado)",
    depositAutoCreditNote: "<i>Tu saldo se acredita automáticamente solo tras la confirmación final verificada del pago.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Desactivado Temporalmente</b>`,
    providerDisabledBody: (label) =>
      `Los depósitos por ${label} están ocultos temporalmente. Elige otro método disponible.`,
    btnViewProviders: "💳 Ver Proveedores Disponibles",
    nowUnavailableTitle: "💎 <b>NOWPayments No Disponible</b>",
    nowUnavailableHint: "Contacta a soporte o prueba con FaucetPay si está habilitado.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant No Disponible</b>",
    btnBackToProviders: "⬅️ Volver a Proveedores",
    selectNowNetworkTitle: "💎 <b>Selecciona Red Verificada (NOWPayments)</b>",
    selectNowNetworkBody: "Solo se muestran redes activas en la cuenta comercial de Payvora:",
    selectFpAssetTitle: "⚡ <b>Selecciona Moneda (FaucetPay Merchant)</b>",
    selectFpAssetBody: "Elige la criptomoneda para pagar mediante FaucetPay:",
    unsupportedAssetErr: "❌ Moneda o red no compatible. Inicia el depósito nuevamente.",
    enterDepositAmountTitle: "💵 <b>Ingresa el Monto a Depositar (USD)</b>",
    lblSelected: "Seleccionado:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Elige un monto rápido o escribe un monto en USD entre <b>$${minStr}</b> y <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Esta red requiere al menos <b>$${minStr}</b> por comisiones. Hay mínimos desde $5 en BEP20, Polygon, Solana o FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ El depósito debe estar entre <b>$${minStr}</b> y <b>$${maxStr}</b> USD. Escribe otro monto:`,
    depositPositiveNumErr: "❌ Ingresa un monto válido positivo en USD (ej.: <code>15</code> o <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ No se pudo crear la factura de NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 Reintentar",
    btnChangeNetwork: "🔀 Cambiar Red",
    nowInvoiceTitle: "🧾 <b>Factura de Depósito NOWPayments</b>",
    lblOrderId: "🆔 <b>Orden ID:</b>",
    lblAmount: "💵 <b>Monto:</b>",
    lblSendExactly: "💎 <b>Envía Exactamente:</b>",
    lblDepositAddress: "📬 <b>Dirección de Depósito (toca para copiar):</b>",
    nowQrHint: "📷 <i>Escanea el código QR arriba o toca la dirección para copiarla.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Envía SOLO <b>${asset}</b> en la red <b>${net}</b>. Enviar otra moneda o red puede causar pérdida permanente.`,
    nowAutoConfirmNote:
      "⏳ Tu saldo se acreditará automáticamente cuando la red y NOWPayments confirmen el pago.",
    fpInvoiceTitle: "⚡ <b>Factura de Depósito FaucetPay</b>",
    lblAsset: "💎 <b>Moneda:</b>",
    fpQrHint:
      "📷 <i>Escanea el código QR arriba o toca el botón abajo para completar el pago en FaucetPay. Se acreditará automáticamente al verificarse.</i>",
    btnPayViaFaucetPay: "⚡ Pagar vía FaucetPay",

    createTaskNeedFundsBody: (minR, minS) =>
      `Necesitas saldo disponible antes de lanzar una tarea (mínimo $${minR} × ${minS} cupos).`,
    step1Title: "➕ <b>Nueva Tarea — Paso 1/7: Título</b>",
    step1Prompt: "Escribe un título claro y breve para los trabajadores (3–100 caracteres).",
    step1Example: "<i>Ejemplo: Sigue nuestro canal de Telegram y reacciona al último post</i>",
    errTitleShort: "❌ El título debe tener al menos 3 caracteres. Inténtalo de nuevo:",
    step2Title: "📝 <b>Paso 2/7: Descripción e Instrucciones</b>",
    step2Prompt: "Describe paso a paso lo que deben hacer los trabajadores (5–800 caracteres):",
    errDescShort: "❌ La descripción debe tener al menos 5 caracteres. Da instrucciones claras:",
    step3Title: "🏷 <b>Paso 3/7: Selecciona Categoría</b>",
    step4Title: "🔗 <b>Paso 4/7: URL de Destino</b>",
    step4Prompt: "Ingresa el enlace a visitar (ej.: <code>https://t.me/TuCanal</code>) o toca Omitir:",
    btnSkipUrl: "⏭ Omitir URL",
    errUrlEmpty: "Ingresa una URL válida con http:// o https://, o toca Omitir.",
    errUrlProtocol: "La URL debe comenzar con https:// o http://.",
    errUrlInvalid: "Formato de URL inválido. Ejemplo: https://t.me/TuCanal",
    step5Title: "🪙 <b>Paso 5/7: Recompensa por Trabajador</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Permitido: <b>${minC}</b> ($${minU}) hasta <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Elige una opción o escribe Coins (ej.: <code>50</code>) o USD (ej.: <code>$0.05</code>):",
    errRewardEmpty: "Ingresa un monto de recompensa.",
    errRewardInvalid: "Número inválido. Ejemplo: 50 (para 50 Coins) o $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ La recompensa debe estar entre <b>${minC}</b> ($${minU}) y <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Paso 6/7: Cupos Totales</b>",
    step6Prompt: (minS, maxS) => `Indica cuántos trabajadores pueden completar la tarea (${minS}–${maxS}):`,
    slotBtnLabel: (count) => `${count} Cupos`,
    errSlotsRange: (minS, maxS) => `❌ Los cupos deben ser un número entero entre ${minS} y ${maxS}.`,
    step7Title: "📸 <b>Paso 7/7: Requisitos de Prueba</b>",
    step7Prompt: "¿Qué deben mostrar los trabajadores en su captura de pantalla?",
    btnUseDefaultProof: "Usar Predeterminado (Captura de acción completada)",
    defaultProofText: "Sube una captura clara que demuestre haber completado todos los pasos.",
    errProofShort: "❌ Ingresa al menos 5 caracteres describiendo la prueba requerida.",
    reviewTitle: "📋 <b>Revisar y Confirmar Tarea — Paso 7/7</b>",
    lblTaskTitle: "📝 <b>Título:</b>",
    lblCategory: "🏷 <b>Categoría:</b>",
    lblTargetUrl: "🔗 <b>URL:</b>",
    lblProofReq: "📸 <b>Prueba Requerida:</b>",
    lblRewardPerWorker: "🪙 <b>Recompensa / Trabajador:</b>",
    lblTotalSlots: "👥 <b>Cupos Totales:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Fondo de Trabajadores (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Comisión de Plataforma (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>Total a Cobrar Ahora:</b>",
    lblYourAvailBalance: "💼 <b>Tu Saldo Disponible:</b>",
    reviewFundsOkNote: "✅ Las recompensas quedan protegidas en escrow; la comisión se cobra una sola vez al lanzar.",
    reviewFundsLowNote: "❌ <b>Saldo disponible insuficiente.</b> Deposita fondos primero.",
    btnConfirmLaunch: "✅ Confirmar y Publicar",
    errDraftExpired: "⚠️ El borrador expiró o ya fue enviado. Empieza nuevamente.",
    errLaunchFailed: (msg) => `❌ No se pudo publicar la tarea: ${msg}`,
    taskPublishedTitle: "🎉 <b>¡Tarea Publicada en el Mercado Payvora!</b>",
    lblTask: "📝 <b>Tarea:</b>",
    lblSlots: "👥 <b>Cupos:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Escrow Reservado:</b>",
    lblPlatformFeeCharged: "🏛 <b>Comisión Cobrada:</b>",
    lblTotalCharged: "💰 <b>Total Cobrado:</b>",
    lblRemainingAvail: "💼 <b>Disponible Restante:</b>",
    taskPublishedFooter: "Recibirás alertas instantáneas aquí cada vez que un trabajador envíe una prueba.",
    btnMyCampaigns: "📢 Mis Campañas",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Mis Campañas</b>" : "📋 <b>Mis Tareas</b>"),
    emptyCampaignsBody: "Aún no has lanzado ninguna campaña.",
    btnCreateFirstTask: "➕ Crear Tu Primera Tarea",
    listCampaignsTitle: "📢 <b>Mis Campañas de Anunciante</b>",
    listTasksTitle: "📋 <b>Mis Tareas Publicadas</b>",
    campaignProgressLine: (st, done, tot) => `   • Estado: <b>${st}</b> | Progreso: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Recompensa: ${rwd} | Reservado: $${res}`,
    btnManageCampaign: (t) => `⚙️ Gestionar: ${t}`,
    campaignNotFound: "❌ Campaña no encontrada o no pertenece a tu cuenta.",
    campaignDetailsTitle: "⚙️ <b>Detalles de Campaña</b>",
    lblCompletedCount: "✅ <b>Completadas:</b>",
    lblPendingReviewCount: "⏳ <b>En Revisión:</b>",
    lblWorkerPoolShort: "💵 <b>Fondo Trabajadores:</b>",
    lblFeeShort: "🏛 <b>Comisión:</b>",
    lblTotalBilled: "💰 <b>Total Facturado:</b>",
    lblEscrowRemaining: "🔒 <b>Escrow Restante:</b>",
    lblSpentShort: "💸 <b>Gastado:</b>",
    lblRefundedShort: "↩️ <b>Reembolsado:</b>",
    btnPauseCampaign: "⏸ Pausar Campaña",
    btnResumeCampaign: "▶️ Reanudar Campaña",
    btnCancelRefund: "🛑 Cancelar y Reembolsar",
    cancelConfirmTitle: "🛑 <b>¿Confirmar Cancelación de Campaña?</b>",
    cancelConfirmBody:
      "Los fondos no usados de cupos abiertos se reembolsarán de inmediato a tu Saldo Disponible. Los envíos pendientes quedan retenidos hasta revisarse; la comisión inicial no es reembolsable.",
    btnConfirmCancel: "✅ Sí, Cancelar y Reembolsar",
    btnKeepCampaign: "⬅️ Mantener Campaña",
    campaignCancelledTitle: "🛑 <b>Campaña Cancelada</b>",
    lblRefundedToAvail: "↩️ Reembolsado a Disponible:",
    lblPendingHeld: "⏳ Envíos Pendientes Retenidos:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Envíos de Tareas</b>",
    noSubmissionsEmpty: "No hay envíos pendientes de revisión en este momento.",
    noPendingCaughtUp: "🎉 ¡Todo al día! No hay envíos pendientes por revisar.",
    submissionsQueueHint: "<i>Los más antiguos primero. Toca uno para ver la captura y revisar:</i>",
    btnInspect: (id) => `🖼 Revisar ${id}`,
    btnApprove: "✅ Aprobar",
    btnReject: "❌ Rechazar",
    btnApproveAndPay: "✅ Aprobar y Pagar",
    btnRejectProof: "❌ Rechazar Prueba",
    btnBackToQueue: "⬅️ Volver a la Cola",
    btnNextSubmissions: "📝 Siguientes Pendientes",
    submissionNotFound: "❌ Envío no encontrado o acceso denegado.",
    proofReviewTitle: "🔍 <b>Revisión de Prueba</b>",
    lblWorker: "👤 <b>Trabajador:</b>",
    lblReward: "🪙 <b>Recompensa:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Estado:</b> ${st} (Intento #${att})`,
    proofLoadWarning: "⚠️ No se pudo cargar la captura de prueba.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>¡Envío Aprobado!</b>",
    lblPaidWorker: "Pagado al trabajador:",
    submissionRejectedTitle: "❌ <b>Envío Rechazado</b>",
    lblReason: "Motivo:",
    defaultRejectReasonFallback: "No cumplió los requisitos",
    slotReturnedNote: "El cupo volvió a la cola activa de la tarea.",
    rejectPromptTitle: "❌ <b>Rechazar Envío</b>",
    rejectPromptBody: "Elige un motivo rápido abajo o escribe tu razón personalizada:",
    quickRejectReasons: [
      "La captura no muestra claramente que la tarea se haya completado.",
      "El usuario o enlace enviado no coincide con las instrucciones.",
      "No se completó la acción requerida o la cuenta no está verificada.",
    ],
    quickRejectLabels: [
      "1️⃣ Captura borrosa / incompleta",
      "2️⃣ Usuario o cuenta incorrecta",
      "3️⃣ Paso requerido no completado",
    ],
    errRejectReasonShort: "❌ Escribe un motivo (mínimo 3 caracteres) para que el trabajador comprenda.",

    historyTitle: "🧾 <b>Historial Reciente de Billetera</b>",
    historyEmpty: "<i>Aún no hay movimientos registrados.</i>",
    recentInvoicesTitle: "💳 <b>Facturas de Depósito Recientes</b>",

    helpTitle: "🆘 <b>Ayuda y Políticas de Anunciantes Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% en Telegram:</b> Gestiona depósitos, campañas y revisiones directamente desde aquí.",
      "• <b>Moneda y Coins:</b> <b>1,000 Coins = $1.00 USD</b> con precisión decimal exacta.",
      `• <b>Mínimos de Campaña:</b> Mínimo <b>${minSlots} cupos</b> y recompensa de <b>$${minRUsd}</b> (${minRCoins}) por trabajador.`,
      `• <b>Comisión:</b> ${feePct}% cobrado una sola vez al lanzar; los fondos de trabajadores quedan en escrow.`,
      "• <b>Depósitos Automáticos:</b> Se acreditan solo tras confirmación final verificada.",
      "• <b>Aislamiento:</b> Solo tú apruebas o rechazas los envíos de tus propias tareas.",
      "• <b>Cancelaciones:</b> El saldo escrow no usado de cupos abiertos se reembolsa automáticamente.",
    ],
    helpSupportLine: (h) => `📩 Soporte: <b>${h}</b>`,
    helpCancelTip: "💡 Consejo: escribe <code>/cancel</code> para salir de un asistente o <code>/language</code> para cambiar idioma.",

    langMenuTitle: "🌐 <b>Idioma del Bot de Anunciantes</b>",
    langMenuBody: (cur) => `Idioma actual: <b>${cur}</b>\n\nElige tu idioma preferido abajo:`,
    langUpdatedBanner: (lbl) => `✅ Idioma actualizado a <b>${lbl}</b>. Tu menú se ha actualizado.`,
  },

  pt: {
    btnMainMenu: "🏠 Menu Principal",
    btnBack: "⬅️ Voltar",
    btnCancel: "❌ Cancelar",
    btnDepositFunds: "💳 Depositar Fundos",
    btnCreateTask: "➕ Criar Tarefa",
    btnMyWallet: "💼 Minha Carteira",
    btnCheckWallet: "💼 Ver Carteira",
    btnTxHistory: "🧾 Histórico",
    btnPendingSubmissions: "📝 Envios Pendentes",
    btnLanguage: "🌐 Idioma",
    statusActive: "🟢 Ativo",
    statusSuspended: "🔴 Suspenso",
    notSet: "Não definido",
    noneLabel: "Nenhum",
    defaultAdvertiserName: "Anunciante",
    defaultWorkerName: "Trabalhador",
    openProofLinkText: "Abrir Captura de Prova",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Sua conta de anunciante está atualmente <b>${status}</b>. Entre em contato com ${handle}.`,

    consoleTitle: "🚀 <b>Painel do Anunciante Payvora</b>",
    consoleWelcome: (name) =>
      `Bem-vindo, <b>${name}</b>! Lance tarefas e alcance trabalhadores ativos da Payvora diretamente pelo Telegram.`,
    lblAvailable: "💼 <b>Disponível:</b>",
    lblReserved: "🔒 <b>Reservado (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>Campanhas Ativas:</b>",
    lblCompleted: "✅ <b>Concluídas:</b>",
    lblPendingSubmissions: "📝 <b>Envios Pendentes:</b>",
    consoleFooter: "Use o menu abaixo para navegar (ou digite /language para trocar de idioma):",

    accountTitle: "👤 <b>Minha Conta de Anunciante</b>",
    lblTelegramId: "🆔 <b>ID do Telegram:</b>",
    lblAccountRef: "🔖 <b>Ref. da Conta:</b>",
    lblUsername: "👤 <b>Usuário:</b>",
    lblStatus: "🛡 <b>Status:</b>",
    lblRegistered: "📅 <b>Registrado em:</b>",
    lblLanguage: "🌐 <b>Idioma:</b>",
    lblAvailBalance: "💼 <b>Saldo Disponível:</b>",
    lblResBalance: "🔒 <b>Saldo Reservado:</b>",
    lblTotalDeposited: "📥 <b>Total Depositado:</b>",
    lblTotalCampaignSpend: "💸 <b>Gasto Total em Campanhas:</b>",

    walletTitle: "💼 <b>Minha Carteira de Anunciante</b>",
    walletSubtitle: "<i>Seus fundos de anúncios são isolados em um livro-razão imutável, separado dos ganhos dos trabalhadores.</i>",
    lblResInCampaigns: "🔒 <b>Reservado em Campanhas:</b>",
    lblTotalSpent: "📤 <b>Total Gasto:</b>",
    lblTotalRefunded: "↩️ <b>Total Reembolsado:</b>",
    conversionRateNote: "ℹ️ Taxa de conversão: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Depositar Fundos</b>",
    depositsPausedTitle: "⏸ <b>Os depósitos estão temporariamente pausados pela administração da Payvora.</b>",
    depositsPausedBody: "Volte mais tarde ou fale com o suporte se precisar de ajuda.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Depósito Mínimo: <b>$${minStr}</b>  |  Máximo: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Escolha seu provedor de pagamento automático:",
    providerStatusActive: "🟢 Ativo",
    providerStatusPending: "🟡 Configuração pendente",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Verificar)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (Verificar)",
    depositAutoCreditNote: "<i>Os saldos são creditados automaticamente somente após confirmação final verificada.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Temporariamente Desativado</b>`,
    providerDisabledBody: (label) =>
      `Depósitos via ${label} estão desativados no momento. Selecione outro método disponível.`,
    btnViewProviders: "💳 Ver Provedores Disponíveis",
    nowUnavailableTitle: "💎 <b>NOWPayments Indisponível</b>",
    nowUnavailableHint: "Contate o suporte ou tente FaucetPay se estiver ativo.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Indisponível</b>",
    btnBackToProviders: "⬅️ Voltar aos Provedores",
    selectNowNetworkTitle: "💎 <b>Selecione a Rede Verificada (NOWPayments)</b>",
    selectNowNetworkBody: "Apenas redes ativas na conta comercial da Payvora são exibidas:",
    selectFpAssetTitle: "⚡ <b>Selecione o Ativo (FaucetPay)</b>",
    selectFpAssetBody: "Escolha a criptomoeda para pagar via FaucetPay:",
    unsupportedAssetErr: "❌ Moeda ou rede incompatível. Inicie o depósito novamente.",
    enterDepositAmountTitle: "💵 <b>Digite o Valor do Depósito (USD)</b>",
    lblSelected: "Selecionado:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Escolha um valor rápido ou digite em USD entre <b>$${minStr}</b> e <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Esta rede exige pelo menos <b>$${minStr}</b> devido às taxas. Depósitos a partir de $5 estão disponíveis via BEP20, Polygon, Solana ou FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ O valor deve estar entre <b>$${minStr}</b> e <b>$${maxStr}</b> USD. Digite outro valor:`,
    depositPositiveNumErr: "❌ Digite um valor válido em USD (ex.: <code>15</code> ou <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Não foi possível criar fatura NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 Tentar Novamente",
    btnChangeNetwork: "🔀 Trocar Rede",
    nowInvoiceTitle: "🧾 <b>Fatura de Depósito NOWPayments</b>",
    lblOrderId: "🆔 <b>Pedido ID:</b>",
    lblAmount: "💵 <b>Valor:</b>",
    lblSendExactly: "💎 <b>Envie Exatamente:</b>",
    lblDepositAddress: "📬 <b>Endereço de Depósito (toque para copiar):</b>",
    nowQrHint: "📷 <i>Escaneie o QR Code acima ou toque no endereço para copiar.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Envie APENAS <b>${asset}</b> pela rede <b>${net}</b>. Outras moedas ou redes causam perda permanente.`,
    nowAutoConfirmNote:
      "⏳ Sua carteira será creditada automaticamente após a confirmação final da rede e NOWPayments.",
    fpInvoiceTitle: "⚡ <b>Fatura FaucetPay Merchant</b>",
    lblAsset: "💎 <b>Moeda:</b>",
    fpQrHint:
      "📷 <i>Escaneie o QR Code acima ou toque no botão abaixo para pagar no FaucetPay. O crédito é automático após verificação.</i>",
    btnPayViaFaucetPay: "⚡ Pagar via FaucetPay",

    createTaskNeedFundsBody: (minR, minS) =>
      `Você precisa de saldo disponível antes de lançar uma tarefa (mínimo $${minR} × ${minS} vagas).`,
    step1Title: "➕ <b>Nova Tarefa — Passo 1/7: Título</b>",
    step1Prompt: "Digite um título claro e objetivo (3–100 caracteres).",
    step1Example: "<i>Exemplo: Siga nosso canal do Telegram e reaja ao último post</i>",
    errTitleShort: "❌ O título precisa ter ao menos 3 caracteres. Tente novamente:",
    step2Title: "📝 <b>Passo 2/7: Descrição e Instruções</b>",
    step2Prompt: "Descreva passo a passo o que os trabalhadores devem fazer (5–800 caracteres):",
    errDescShort: "❌ A descrição precisa ter ao menos 5 caracteres. Forneça instruções claras:",
    step3Title: "🏷 <b>Passo 3/7: Escolha a Categoria</b>",
    step4Title: "🔗 <b>Passo 4/7: URL de Destino</b>",
    step4Prompt: "Informe o link a ser visitado (ex.: <code>https://t.me/SeuCanal</code>) ou toque em Pular:",
    btnSkipUrl: "⏭ Pular URL",
    errUrlEmpty: "Digite uma URL válida http:// ou https://, ou toque em Pular.",
    errUrlProtocol: "A URL deve começar com https:// ou http://.",
    errUrlInvalid: "Formato de URL inválido. Exemplo: https://t.me/SeuCanal",
    step5Title: "🪙 <b>Passo 5/7: Recompensa por Trabalhador</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Permitido: <b>${minC}</b> ($${minU}) até <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Escolha um valor ou digite Coins (ex.: <code>50</code>) ou USD (ex.: <code>$0.05</code>):",
    errRewardEmpty: "Digite um valor de recompensa.",
    errRewardInvalid: "Número inválido. Exemplo: 50 (para 50 Coins) ou $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ A recompensa deve ficar entre <b>${minC}</b> ($${minU}) e <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Passo 6/7: Total de Vagas</b>",
    step6Prompt: (minS, maxS) => `Quantos trabalhadores podem concluir esta tarefa (${minS}–${maxS})?`,
    slotBtnLabel: (count) => `${count} Vagas`,
    errSlotsRange: (minS, maxS) => `❌ O número de vagas deve ser um inteiro entre ${minS} e ${maxS}.`,
    step7Title: "📸 <b>Passo 7/7: Requisitos de Prova</b>",
    step7Prompt: "O que deve aparecer na captura de tela de prova?",
    btnUseDefaultProof: "Usar Padrão (Captura mostrando ação concluída)",
    defaultProofText: "Envie uma captura de tela nítida comprovando a conclusão de todas as etapas.",
    errProofShort: "❌ Descreva a prova exigida com pelo menos 5 caracteres.",
    reviewTitle: "📋 <b>Revisar e Confirmar Tarefa — Passo 7/7</b>",
    lblTaskTitle: "📝 <b>Título:</b>",
    lblCategory: "🏷 <b>Categoria:</b>",
    lblTargetUrl: "🔗 <b>URL:</b>",
    lblProofReq: "📸 <b>Prova Exigida:</b>",
    lblRewardPerWorker: "🪙 <b>Recompensa / Pessoa:</b>",
    lblTotalSlots: "👥 <b>Total de Vagas:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Fundo dos Trabalhadores (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Taxa da Plataforma (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>Total Cobrado Agora:</b>",
    lblYourAvailBalance: "💼 <b>Seu Saldo Disponível:</b>",
    reviewFundsOkNote: "✅ As recompensas ficam protegidas em escrow; a taxa é cobrada apenas uma vez no lançamento.",
    reviewFundsLowNote: "❌ <b>Saldo disponível insuficiente.</b> Deposite fundos primeiro.",
    btnConfirmLaunch: "✅ Confirmar e Publicar",
    errDraftExpired: "⚠️ Rascunho expirado ou já enviado. Comece novamente.",
    errLaunchFailed: (msg) => `❌ Não foi possível lançar a tarefa: ${msg}`,
    taskPublishedTitle: "🎉 <b>Tarefa Publicada no Mercado Payvora!</b>",
    lblTask: "📝 <b>Tarefa:</b>",
    lblSlots: "👥 <b>Vagas:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Escrow Reservado:</b>",
    lblPlatformFeeCharged: "🏛 <b>Taxa Cobrada:</b>",
    lblTotalCharged: "💰 <b>Total Cobrado:</b>",
    lblRemainingAvail: "💼 <b>Saldo Restante:</b>",
    taskPublishedFooter: "Você receberá alertas instantâneos aqui sempre que um trabalhador enviar uma prova.",
    btnMyCampaigns: "📢 Minhas Campanhas",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Minhas Campanhas</b>" : "📋 <b>Minhas Tarefas</b>"),
    emptyCampaignsBody: "Você ainda não lançou nenhuma campanha.",
    btnCreateFirstTask: "➕ Criar Primeira Tarefa",
    listCampaignsTitle: "📢 <b>Minhas Campanhas de Anunciante</b>",
    listTasksTitle: "📋 <b>Minhas Tarefas Publicadas</b>",
    campaignProgressLine: (st, done, tot) => `   • Status: <b>${st}</b> | Progresso: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Recompensa: ${rwd} | Reservado: $${res}`,
    btnManageCampaign: (t) => `⚙️ Gerenciar: ${t}`,
    campaignNotFound: "❌ Campanha não encontrada ou sem permissão.",
    campaignDetailsTitle: "⚙️ <b>Detalhes da Campanha</b>",
    lblCompletedCount: "✅ <b>Concluídas:</b>",
    lblPendingReviewCount: "⏳ <b>Em Análise:</b>",
    lblWorkerPoolShort: "💵 <b>Fundo Trabalhadores:</b>",
    lblFeeShort: "🏛 <b>Taxa:</b>",
    lblTotalBilled: "💰 <b>Total Faturado:</b>",
    lblEscrowRemaining: "🔒 <b>Escrow Restante:</b>",
    lblSpentShort: "💸 <b>Gasto:</b>",
    lblRefundedShort: "↩️ <b>Reembolsado:</b>",
    btnPauseCampaign: "⏸ Pausar Campanha",
    btnResumeCampaign: "▶️ Retomar Campanha",
    btnCancelRefund: "🛑 Cancelar e Reembolsar",
    cancelConfirmTitle: "🛑 <b>Confirmar Cancelamento da Campanha?</b>",
    cancelConfirmBody:
      "Fundos não utilizados de vagas abertas serão reembolsados imediatamente ao seu Saldo Disponível. Envios pendentes seguem retidos até análise; a taxa inicial não é reembolsável.",
    btnConfirmCancel: "✅ Sim, Cancelar e Reembolsar",
    btnKeepCampaign: "⬅️ Manter Campanha",
    campaignCancelledTitle: "🛑 <b>Campanha Cancelada</b>",
    lblRefundedToAvail: "↩️ Reembolsado ao Disponível:",
    lblPendingHeld: "⏳ Envios Pendentes Retidos:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Envios de Tarefas</b>",
    noSubmissionsEmpty: "Nenhum envio pendente de revisão no momento.",
    noPendingCaughtUp: "🎉 Tudo em dia! Nenhum envio pendente no momento.",
    submissionsQueueHint: "<i>Mais antigos primeiro. Toque para inspecionar a captura e revisar:</i>",
    btnInspect: (id) => `🖼 Inspecionar ${id}`,
    btnApprove: "✅ Aprovar",
    btnReject: "❌ Rejeitar",
    btnApproveAndPay: "✅ Aprovar e Pagar",
    btnRejectProof: "❌ Rejeitar Prova",
    btnBackToQueue: "⬅️ Voltar à Fila",
    btnNextSubmissions: "📝 Próximos Envios",
    submissionNotFound: "❌ Envio não encontrado ou acesso negado.",
    proofReviewTitle: "🔍 <b>Revisão de Prova Enviada</b>",
    lblWorker: "👤 <b>Trabalhador:</b>",
    lblReward: "🪙 <b>Recompensa:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Status:</b> ${st} (Tentativa #${att})`,
    proofLoadWarning: "⚠️ Não foi possível carregar a captura de tela.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Envio Aprovado!</b>",
    lblPaidWorker: "Pago ao trabalhador:",
    submissionRejectedTitle: "❌ <b>Envio Rejeitado</b>",
    lblReason: "Motivo:",
    defaultRejectReasonFallback: "Não atendeu aos requisitos",
    slotReturnedNote: "A vaga retornou para a fila ativa da tarefa.",
    rejectPromptTitle: "❌ <b>Rejeitar Envio</b>",
    rejectPromptBody: "Escolha um motivo rápido abaixo ou digite uma justificativa personalizada:",
    quickRejectReasons: [
      "A captura de tela não mostra claramente a conclusão da tarefa.",
      "Nome de usuário ou link enviado não corresponde às instruções.",
      "Ação necessária não foi concluída ou conta não verificada.",
    ],
    quickRejectLabels: [
      "1️⃣ Captura pouco clara / incompleta",
      "2️⃣ Usuário ou conta incorreta",
      "3️⃣ Etapa da tarefa não concluída",
    ],
    errRejectReasonShort: "❌ Informe um motivo com pelo menos 3 caracteres.",

    historyTitle: "🧾 <b>Extrato Recente da Carteira</b>",
    historyEmpty: "<i>Nenhuma movimentação registrada ainda.</i>",
    recentInvoicesTitle: "💳 <b>Faturas de Depósito Recentes</b>",

    helpTitle: "🆘 <b>Ajuda e Políticas do Anunciante Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% no Telegram:</b> Gerencie depósitos, campanhas e provas diretamente pelo bot.",
      "• <b>Moeda e Coins:</b> <b>1,000 Coins = $1.00 USD</b> com precisão decimal exata.",
      `• <b>Mínimos da Campanha:</b> Mínimo de <b>${minSlots} vagas</b> e recompensa de <b>$${minRUsd}</b> (${minRCoins}) por trabalhador.`,
      `• <b>Taxa da Plataforma:</b> ${feePct}% cobrada uma única vez no lançamento; fundo de trabalhadores protegido em escrow.`,
      "• <b>Depósitos Automáticos:</b> Creditados somente após confirmação final verificada.",
      "• <b>Isolamento:</b> Apenas você aprova ou rejeita envios das suas próprias tarefas.",
      "• <b>Cancelamentos:</b> Escrow não utilizado das vagas abertas retorna ao saldo disponível.",
    ],
    helpSupportLine: (h) => `📩 Suporte: <b>${h}</b>`,
    helpCancelTip: "💡 Dica: digite <code>/cancel</code> para sair de um fluxo ou <code>/language</code> para mudar o idioma.",

    langMenuTitle: "🌐 <b>Idioma do Bot de Anunciante</b>",
    langMenuBody: (cur) => `Idioma atual: <b>${cur}</b>\n\nEscolha seu idioma preferido abaixo:`,
    langUpdatedBanner: (lbl) => `✅ Idioma alterado para <b>${lbl}</b>. Seu teclado foi atualizado.`,
  },

  hi: {
    btnMainMenu: "🏠 मुख्य मेनू",
    btnBack: "⬅️ वापस",
    btnCancel: "❌ रद्द करें",
    btnDepositFunds: "💳 फंड जमा करें",
    btnCreateTask: "➕ टास्क बनाएँ",
    btnMyWallet: "💼 मेरा वॉलेट",
    btnCheckWallet: "💼 वॉलेट देखें",
    btnTxHistory: "🧾 लेन-देन इतिहास",
    btnPendingSubmissions: "📝 लंबित सबमिशन",
    btnLanguage: "🌐 भाषा",
    statusActive: "🟢 सक्रिय",
    statusSuspended: "🔴 निलंबित",
    notSet: "सेट नहीं",
    noneLabel: "कोई नहीं",
    defaultAdvertiserName: "विज्ञापनदाता",
    defaultWorkerName: "वर्कर",
    openProofLinkText: "प्रूफ़ स्क्रीनशॉट खोलें",

    accountSuspendedMsg: (status, handle) =>
      `🚫 आपका विज्ञापनदाता खाता वर्तमान में <b>${status}</b> है। कृपया ${handle} से संपर्क करें।`,

    consoleTitle: "🚀 <b>Payvora विज्ञापनदाता कंसोल</b>",
    consoleWelcome: (name) =>
      `स्वागत है, <b>${name}</b>! Telegram से ही अपने टास्क लॉन्च करें और सक्रिय Payvora वर्कर्स तक पहुँचें।`,
    lblAvailable: "💼 <b>उपलब्ध बैलेंस:</b>",
    lblReserved: "🔒 <b>आरक्षित (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>सक्रिय अभियान:</b>",
    lblCompleted: "✅ <b>पूर्ण:</b>",
    lblPendingSubmissions: "📝 <b>समीक्षा के लिए लंबित:</b>",
    consoleFooter: "नेविगेट करने के लिए नीचे मेनू बटन चुनें (या भाषा बदलने के लिए /language टाइप करें):",

    accountTitle: "👤 <b>मेरा विज्ञापनदाता खाता</b>",
    lblTelegramId: "🆔 <b>Telegram ID:</b>",
    lblAccountRef: "🔖 <b>खाता संदर्भ:</b>",
    lblUsername: "👤 <b>यूज़रनेम:</b>",
    lblStatus: "🛡 <b>स्थिति:</b>",
    lblRegistered: "📅 <b>पंजीकरण तिथि:</b>",
    lblLanguage: "🌐 <b>भाषा:</b>",
    lblAvailBalance: "💼 <b>उपलब्ध बैलेंस:</b>",
    lblResBalance: "🔒 <b>आरक्षित बैलेंस:</b>",
    lblTotalDeposited: "📥 <b>कुल जमा राशि:</b>",
    lblTotalCampaignSpend: "💸 <b>कुल अभियान खर्च:</b>",

    walletTitle: "💼 <b>मेरा विज्ञापनदाता वॉलेट</b>",
    walletSubtitle: "<i>आपके विज्ञापन फंड वर्कर कमाई से पूरी तरह अलग और सुरक्षित अपेंड-ओनली लेज़र में रखे जाते हैं।</i>",
    lblResInCampaigns: "🔒 <b>अभियानों में आरक्षित:</b>",
    lblTotalSpent: "📤 <b>कुल खर्च:</b>",
    lblTotalRefunded: "↩️ <b>कुल रिफ़ंड:</b>",
    conversionRateNote: "ℹ️ रूपांतरण दर: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>फंड जमा करें</b>",
    depositsPausedTitle: "⏸ <b>Payvora प्रशासन द्वारा जमा सेवा अस्थायी रूप से रोकी गई है।</b>",
    depositsPausedBody: "कृपया बाद में पुनः प्रयास करें या सहायता टीम से संपर्क करें।",
    minMaxDepositLine: (minStr, maxStr) =>
      `न्यूनतम जमा: <b>$${minStr}</b>  |  अधिकतम: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "अपना स्वचालित भुगतान प्रदाता चुनें:",
    providerStatusActive: "🟢 सक्रिय",
    providerStatusPending: "🟡 कॉन्फ़िगरेशन लंबित",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (स्थिति जाँचें)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay (स्थिति जाँचें)",
    depositAutoCreditNote: "<i>भुगतान की अंतिम सत्यापित पुष्टि के बाद ही वॉलेट बैलेंस अपने-आप जुड़ता है।</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} अस्थायी रूप से अक्षम है</b>`,
    providerDisabledBody: (label) =>
      `${label} जमा वर्तमान में एडमिन द्वारा बंद है। कृपया कोई अन्य उपलब्ध विकल्प चुनें।`,
    btnViewProviders: "💳 उपलब्ध विकल्प देखें",
    nowUnavailableTitle: "💎 <b>NOWPayments उपलब्ध नहीं है</b>",
    nowUnavailableHint: "सहायता से संपर्क करें या यदि सक्षम हो तो FaucetPay आज़माएँ।",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant उपलब्ध नहीं है</b>",
    btnBackToProviders: "⬅️ प्रदाताओं पर वापस जाएँ",
    selectNowNetworkTitle: "💎 <b>सत्यापित नेटवर्क चुनें (NOWPayments)</b>",
    selectNowNetworkBody: "केवल Payvora के NOWPayments मर्चेंट खाते पर सक्रिय नेटवर्क दिखाए गए हैं:",
    selectFpAssetTitle: "⚡ <b>एसेट चुनें (FaucetPay Merchant)</b>",
    selectFpAssetBody: "FaucetPay के माध्यम से भुगतान करने के लिए क्रिप्टोकरेंसी चुनें:",
    unsupportedAssetErr: "❌ असमर्थित कॉइन या नेटवर्क। कृपया पुनः जमा शुरू करें।",
    enterDepositAmountTitle: "💵 <b>जमा राशि दर्ज करें (USD)</b>",
    lblSelected: "चयनित:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `त्वरित राशि चुनें या <b>$${minStr}</b> से <b>$${maxStr}</b> के बीच USD राशि टाइप करें:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>नेटवर्क शुल्क के कारण इस नेटवर्क के लिए न्यूनतम <b>$${minStr}</b> आवश्यक है। BEP20, Polygon, Solana या FaucetPay पर $5 से शुरू कर सकते हैं।</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ राशि <b>$${minStr}</b> और <b>$${maxStr}</b> USD के बीच होनी चाहिए। पुनः दर्ज करें:`,
    depositPositiveNumErr: "❌ कृपया सही सकारात्मक USD राशि दर्ज करें (उदाहरण: <code>15</code> या <code>25.50</code>)।",
    nowCreateInvoiceErr: (errMsg) => `❌ NOWPayments इनवॉइस नहीं बन सका: ${errMsg}`,
    btnTryAgain: "🔄 पुनः प्रयास करें",
    btnChangeNetwork: "🔀 नेटवर्क बदलें",
    nowInvoiceTitle: "🧾 <b>NOWPayments जमा इनवॉइस</b>",
    lblOrderId: "🆔 <b>ऑर्डर आईडी:</b>",
    lblAmount: "💵 <b>राशि:</b>",
    lblSendExactly: "💎 <b>बिल्कुल इतना भेजें:</b>",
    lblDepositAddress: "📬 <b>जमा पता (कॉपी करने के लिए टैप करें):</b>",
    nowQrHint: "📷 <i>ऊपर दिया गया QR कोड स्कैन करें या पता कॉपी करने के लिए टैप करें।</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ केवल <b>${net}</b> नेटवर्क पर <b>${asset}</b> ही भेजें। गलत कॉइन या नेटवर्क से स्थायी नुकसान हो सकता है।`,
    nowAutoConfirmNote:
      "⏳ नेटवर्क और NOWPayments द्वारा पुष्टि होते ही आपका वॉलेट अपने-आप क्रेडिट हो जाएगा।",
    fpInvoiceTitle: "⚡ <b>FaucetPay मर्चेंट जमा इनवॉइस</b>",
    lblAsset: "💎 <b>एसेट:</b>",
    fpQrHint:
      "📷 <i>FaucetPay पर भुगतान पूरा करने के लिए ऊपर QR कोड स्कैन करें या नीचे बटन दबाएँ। सत्यापन के बाद बैलेंस तुरंत जुड़ेगा।</i>",
    btnPayViaFaucetPay: "⚡ FaucetPay से भुगतान करें",

    createTaskNeedFundsBody: (minR, minS) =>
      `टास्क लॉन्च करने के लिए आपके विज्ञापनदाता वॉलेट में उपलब्ध बैलेंस होना आवश्यक है (न्यूनतम $${minR} × ${minS} स्लॉट)।`,
    step1Title: "➕ <b>नया टास्क — चरण 1/7: शीर्षक</b>",
    step1Prompt: "वर्कर्स के लिए स्पष्ट और संक्षिप्त शीर्षक दर्ज करें (3–100 अक्षर)।",
    step1Example: "<i>उदाहरण: हमारे Telegram चैनल से जुड़ें और नवीनतम पोस्ट पर रिएक्ट करें</i>",
    errTitleShort: "❌ शीर्षक कम से कम 3 अक्षरों का होना चाहिए। पुनः प्रयास करें:",
    step2Title: "📝 <b>चरण 2/7: विवरण और निर्देश</b>",
    step2Prompt: "चरण-दर-चरण लिखें कि वर्कर्स को क्या करना है (5–800 अक्षर):",
    errDescShort: "❌ विवरण कम से कम 5 अक्षरों का होना चाहिए। स्पष्ट निर्देश दें:",
    step3Title: "🏷 <b>चरण 3/7: टास्क श्रेणी चुनें</b>",
    step4Title: "🔗 <b>चरण 4/7: लक्ष्य URL</b>",
    step4Prompt: "वह लिंक दर्ज करें जहाँ वर्कर्स को जाना है (उदा. <code>https://t.me/YourChannel</code>) या स्किप करें:",
    btnSkipUrl: "⏭ URL स्किप करें",
    errUrlEmpty: "कृपया http:// या https:// से शुरू होने वाला वैध URL दर्ज करें या स्किप करें।",
    errUrlProtocol: "URL हमेशा https:// या http:// से शुरू होना चाहिए।",
    errUrlInvalid: "अमान्य URL प्रारूप। उदाहरण: https://t.me/YourChannel",
    step5Title: "🪙 <b>चरण 5/7: प्रति वर्कर इनाम</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `स्वीकृत सीमा: <b>${minC}</b> ($${minU}) से <b>${maxC}</b> ($${maxU}) तक।`,
    step5Prompt: "प्रीसेट चुनें या Coins (उदा. <code>50</code>) या USD (उदा. <code>$0.05</code>) लिखें:",
    errRewardEmpty: "कृपया इनाम राशि दर्ज करें।",
    errRewardInvalid: "अमान्य संख्या। उदाहरण: 50 (50 Coins के लिए) या $0.05।",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ इनाम <b>${minC}</b> ($${minU}) और <b>${maxC}</b> ($${maxU}) के बीच होना चाहिए।`,
    step6Title: "👥 <b>चरण 6/7: कुल वर्कर स्लॉट</b>",
    step6Prompt: (minS, maxS) => `यह टास्क कितने वर्कर्स पूरा कर सकते हैं (${minS}–${maxS})?`,
    slotBtnLabel: (count) => `${count} स्लॉट`,
    errSlotsRange: (minS, maxS) => `❌ स्लॉट्स की संख्या ${minS} से ${maxS} के बीच एक पूर्ण संख्या होनी चाहिए।`,
    step7Title: "📸 <b>चरण 7/7: प्रूफ़ आवश्यकताएँ</b>",
    step7Prompt: "वर्कर्स को अपने प्रूफ़ स्क्रीनशॉट में क्या दिखाना होगा?",
    btnUseDefaultProof: "डिफ़ॉल्ट उपयोग करें (पूर्ण कार्य का स्क्रीनशॉट)",
    defaultProofText: "सभी चरण पूरे होने का प्रमाण दिखाते हुए स्पष्ट स्क्रीनशॉट अपलोड करें।",
    errProofShort: "❌ आवश्यक प्रूफ़ का विवरण कम से कम 5 अक्षरों में लिखें।",
    reviewTitle: "📋 <b>समीक्षा और पुष्टि — चरण 7/7</b>",
    lblTaskTitle: "📝 <b>शीर्षक:</b>",
    lblCategory: "🏷 <b>श्रेणी:</b>",
    lblTargetUrl: "🔗 <b>URL:</b>",
    lblProofReq: "📸 <b>आवश्यक प्रूफ़:</b>",
    lblRewardPerWorker: "🪙 <b>इनाम / वर्कर:</b>",
    lblTotalSlots: "👥 <b>कुल स्लॉट:</b>",
    lblWorkerPoolEscrow: "🔒 <b>वर्कर रिवॉर्ड पूल (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>प्लेटफ़ॉर्म शुल्क (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>अभी कुल शुल्क:</b>",
    lblYourAvailBalance: "💼 <b>आपका उपलब्ध बैलेंस:</b>",
    reviewFundsOkNote: "✅ वर्कर इनाम escrow में सुरक्षित रहते हैं; प्लेटफ़ॉर्म शुल्क लॉन्च पर एक बार लिया जाता है।",
    reviewFundsLowNote: "❌ <b>अपर्याप्त बैलेंस।</b> कृपया पहले फंड जमा करें।",
    btnConfirmLaunch: "✅ पुष्टि करें और प्रकाशित करें",
    errDraftExpired: "⚠️ टास्क ड्राफ़्ट समाप्त हो गया या पहले ही सबमिट हो चुका है। कृपया पुनः प्रारंभ करें।",
    errLaunchFailed: (msg) => `❌ टास्क लॉन्च नहीं हो सका: ${msg}`,
    taskPublishedTitle: "🎉 <b>टास्क Payvora मार्केटप्लेस पर लाइव हो गया!</b>",
    lblTask: "📝 <b>टास्क:</b>",
    lblSlots: "👥 <b>स्लॉट:</b>",
    lblWorkerEscrowReserved: "🔒 <b>वर्कर Escrow आरक्षित:</b>",
    lblPlatformFeeCharged: "🏛 <b>प्लेटफ़ॉर्म शुल्क:</b>",
    lblTotalCharged: "💰 <b>कुल कटौती:</b>",
    lblRemainingAvail: "💼 <b>शेष उपलब्ध बैलेंस:</b>",
    taskPublishedFooter: "जब भी कोई वर्कर प्रूफ़ सबमिट करेगा, आपको यहीं तुरंत सूचना मिलेगी।",
    btnMyCampaigns: "📢 मेरे अभियान",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>मेरे अभियान</b>" : "📋 <b>मेरे टास्क</b>"),
    emptyCampaignsBody: "आपने अभी तक कोई अभियान शुरू नहीं किया है।",
    btnCreateFirstTask: "➕ अपना पहला टास्क बनाएँ",
    listCampaignsTitle: "📢 <b>मेरे विज्ञापन अभियान</b>",
    listTasksTitle: "📋 <b>मेरे प्रकाशित टास्क</b>",
    campaignProgressLine: (st, done, tot) => `   • स्थिति: <b>${st}</b> | प्रगति: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • इनाम: ${rwd} | आरक्षित: $${res}`,
    btnManageCampaign: (t) => `⚙️ प्रबंधित करें: ${t}`,
    campaignNotFound: "❌ अभियान नहीं मिला या आपके खाते का नहीं है।",
    campaignDetailsTitle: "⚙️ <b>अभियान विवरण</b>",
    lblCompletedCount: "✅ <b>पूर्ण:</b>",
    lblPendingReviewCount: "⏳ <b>समीक्षा लंबित:</b>",
    lblWorkerPoolShort: "💵 <b>वर्कर पूल:</b>",
    lblFeeShort: "🏛 <b>शुल्क:</b>",
    lblTotalBilled: "💰 <b>कुल बिल:</b>",
    lblEscrowRemaining: "🔒 <b>शेष Escrow:</b>",
    lblSpentShort: "💸 <b>खर्च:</b>",
    lblRefundedShort: "↩️ <b>रिफ़ंड:</b>",
    btnPauseCampaign: "⏸ रोकें (Pause)",
    btnResumeCampaign: "▶️ फिर से शुरू करें",
    btnCancelRefund: "🛑 रद्द करें व रिफ़ंड लें",
    cancelConfirmTitle: "🛑 <b>क्या अभियान रद्द करना सुनिश्चित है?</b>",
    cancelConfirmBody:
      "खुले स्लॉट्स का अप्रयुक्त वर्कर बजट तुरंत आपके उपलब्ध बैलेंस में लौट आएगा। लंबित सबमिशन समीक्षा तक होल्ड रहेंगे और प्रारंभिक प्लेटफ़ॉर्म शुल्क वापस नहीं होता।",
    btnConfirmCancel: "✅ हाँ, रद्द करें और रिफ़ंड लें",
    btnKeepCampaign: "⬅️ अभियान जारी रखें",
    campaignCancelledTitle: "🛑 <b>अभियान रद्द कर दिया गया</b>",
    lblRefundedToAvail: "↩️ उपलब्ध बैलेंस में वापसी:",
    lblPendingHeld: "⏳ लंबित सबमिशन होल्ड:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>टास्क सबमिशन</b>",
    noSubmissionsEmpty: "अभी समीक्षा के लिए कोई लंबित सबमिशन नहीं है।",
    noPendingCaughtUp: "🎉 सब कुछ समीक्षित! अभी कोई लंबित प्रूफ़ नहीं है।",
    submissionsQueueHint: "<i>सबसे पुराने पहले। स्क्रीनशॉट देखने व समीक्षा के लिए टैप करें:</i>",
    btnInspect: (id) => `🖼 जाँचें ${id}`,
    btnApprove: "✅ स्वीकृत करें",
    btnReject: "❌ अस्वीकार करें",
    btnApproveAndPay: "✅ स्वीकृत करें और भुगतान दें",
    btnRejectProof: "❌ प्रूफ़ अस्वीकार करें",
    btnBackToQueue: "⬅️ कतार पर वापस जाएँ",
    btnNextSubmissions: "📝 अगले लंबित सबमिशन",
    submissionNotFound: "❌ सबमिशन नहीं मिला या अनुमति नहीं है।",
    proofReviewTitle: "🔍 <b>सबमिशन प्रूफ़ समीक्षा</b>",
    lblWorker: "👤 <b>वर्कर:</b>",
    lblReward: "🪙 <b>इनाम:</b>",
    statusAttemptLine: (st, att) => `📊 <b>स्थिति:</b> ${st} (प्रयास #${att})`,
    proofLoadWarning: "⚠️ प्रूफ़ स्क्रीनशॉट लोड नहीं हो सका।",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>सबमिशन स्वीकृत!</b>",
    lblPaidWorker: "वर्कर को भुगतान:",
    submissionRejectedTitle: "❌ <b>सबमिशन अस्वीकृत</b>",
    lblReason: "कारण:",
    defaultRejectReasonFallback: "शर्तों को पूरा नहीं किया",
    slotReturnedNote: "स्लॉट वापस सक्रिय टास्क कतार में जोड़ दिया गया है।",
    rejectPromptTitle: "❌ <b>सबमिशन अस्वीकार करें</b>",
    rejectPromptBody: "नीचे से एक त्वरित कारण चुनें या अपना कस्टम कारण लिखें:",
    quickRejectReasons: [
      "स्क्रीनशॉट में कार्य पूर्ण होने का स्पष्ट प्रमाण नहीं दिख रहा है।",
      "सबमिट किया गया यूज़रनेम या लिंक निर्देशों से मेल नहीं खाता।",
      "आवश्यक कार्रवाई पूरी नहीं की गई या खाता असत्यापित है।",
    ],
    quickRejectLabels: [
      "1️⃣ स्क्रीनशॉट अस्पष्ट / अधूरा",
      "2️⃣ गलत यूज़रनेम / खाता",
      "3️⃣ कार्य चरण पूरा नहीं हुआ",
    ],
    errRejectReasonShort: "❌ कृपया कम से कम 3 अक्षरों का कारण दर्ज करें ताकि वर्कर समझ सके।",

    historyTitle: "🧾 <b>हालिया वॉलेट लेज़र</b>",
    historyEmpty: "<i>अभी तक कोई वॉलेट लेन-देन नहीं हुआ है।</i>",
    recentInvoicesTitle: "💳 <b>हालिया जमा इनवॉइस</b>",

    helpTitle: "🆘 <b>Payvora विज्ञापनदाता सहायता एवं नीतियाँ</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% Telegram बॉट फ्लो:</b> जमा, अभियान और प्रूफ़ समीक्षा यहीं से सीधे प्रबंधित करें।",
      "• <b>मुद्रा व Coins:</b> <b>1,000 Coins = $1.00 USD</b> पूर्ण दशमलव सटीकता के साथ।",
      `• <b>अभियान न्यूनतम:</b> कम से कम <b>${minSlots} स्लॉट</b> और प्रति वर्कर <b>$${minRUsd}</b> (${minRCoins})।`,
      `• <b>प्लेटफ़ॉर्म शुल्क:</b> लॉन्च पर एक बार ${feePct}%; वर्कर रिवॉर्ड पूल escrow में सुरक्षित रहता है।`,
      "• <b>स्वचालित जमा:</b> सत्यापित पुष्टि मिलने के बाद ही बैलेंस जुड़ता है।",
      "• <b>पूर्ण अलगाव:</b> आपके टास्क के प्रूफ़ केवल आप ही स्वीकृत या अस्वीकार कर सकते हैं।",
      "• <b>रद्दीकरण:</b> खुले स्लॉट का अप्रयुक्त escrow बैलेंस स्वतः वापस हो जाता है।",
    ],
    helpSupportLine: (h) => `📩 सहायता: <b>${h}</b>`,
    helpCancelTip: "💡 सुझाव: किसी चरण से बाहर निकलने के लिए <code>/cancel</code> या भाषा बदलने के लिए <code>/language</code> लिखें।",

    langMenuTitle: "🌐 <b>विज्ञापनदाता बॉट की भाषा चुनें</b>",
    langMenuBody: (cur) => `वर्तमान भाषा: <b>${cur}</b>\n\nनीचे अपनी पसंदीदा भाषा चुनें:`,
    langUpdatedBanner: (lbl) => `✅ भाषा <b>${lbl}</b> में बदल दी गई है और मेनू अपडेट हो गया है।`,
  },

  id: {
    btnMainMenu: "🏠 Menu Utama",
    btnBack: "⬅️ Kembali",
    btnCancel: "❌ Batal",
    btnDepositFunds: "💳 Deposit Dana",
    btnCreateTask: "➕ Buat Tugas",
    btnMyWallet: "💼 Dompet Saya",
    btnCheckWallet: "💼 Cek Dompet",
    btnTxHistory: "🧾 Riwayat Transaksi",
    btnPendingSubmissions: "📝 Kiriman Bukti",
    btnLanguage: "🌐 Bahasa",
    statusActive: "🟢 Aktif",
    statusSuspended: "🔴 Ditangguhkan",
    notSet: "Belum diatur",
    noneLabel: "Tidak ada",
    defaultAdvertiserName: "Pengiklan",
    defaultWorkerName: "Pekerja",
    openProofLinkText: "Buka Tangkapan Layar Bukti",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Akun pengiklan Anda saat ini berstatus <b>${status}</b>. Silakan hubungi ${handle}.`,

    consoleTitle: "🚀 <b>Konsol Pengiklan Payvora</b>",
    consoleWelcome: (name) =>
      `Selamat datang, <b>${name}</b>! Luncurkan tugas dan jangkau pekerja aktif Payvora langsung dari Telegram.`,
    lblAvailable: "💼 <b>Tersedia:</b>",
    lblReserved: "🔒 <b>Dicadangkan (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>Kampanye Aktif:</b>",
    lblCompleted: "✅ <b>Selesai:</b>",
    lblPendingSubmissions: "📝 <b>Menunggu Tinjauan:</b>",
    consoleFooter: "Gunakan menu tombol di bawah untuk navigasi (atau ketik /language untuk ganti bahasa):",

    accountTitle: "👤 <b>Akun Pengiklan Saya</b>",
    lblTelegramId: "🆔 <b>ID Telegram:</b>",
    lblAccountRef: "🔖 <b>Ref Akun:</b>",
    lblUsername: "👤 <b>Username:</b>",
    lblStatus: "🛡 <b>Status:</b>",
    lblRegistered: "📅 <b>Terdaftar:</b>",
    lblLanguage: "🌐 <b>Bahasa:</b>",
    lblAvailBalance: "💼 <b>Saldo Tersedia:</b>",
    lblResBalance: "🔒 <b>Saldo Dicadangkan:</b>",
    lblTotalDeposited: "📥 <b>Total Deposit:</b>",
    lblTotalCampaignSpend: "💸 <b>Total Belanja Kampanye:</b>",

    walletTitle: "💼 <b>Dompet Pengiklan Saya</b>",
    walletSubtitle: "<i>Dana iklan Anda terisolasi dalam buku besar append-only yang terpisah dari penghasilan pekerja.</i>",
    lblResInCampaigns: "🔒 <b>Terkunci di Kampanye:</b>",
    lblTotalSpent: "📤 <b>Total Terpakai:</b>",
    lblTotalRefunded: "↩️ <b>Total Dikembalikan:</b>",
    conversionRateNote: "ℹ️ Kurs konversi: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Deposit Dana</b>",
    depositsPausedTitle: "⏸ <b>Deposit sedang dijeda sementara oleh Administrasi Payvora.</b>",
    depositsPausedBody: "Silakan coba lagi nanti atau hubungi dukungan jika memerlukan bantuan.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Deposit Minimum: <b>$${minStr}</b>  |  Maksimum: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Pilih penyedia pembayaran otomatis:",
    providerStatusActive: "🟢 Aktif",
    providerStatusPending: "🟡 Menunggu konfigurasi",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Cek Status)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay Merchant (Cek Status)",
    depositAutoCreditNote: "<i>Saldo masuk otomatis hanya setelah konfirmasi pembayaran akhir yang terverifikasi.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Dinonaktifkan Sementara</b>`,
    providerDisabledBody: (label) =>
      `Deposit ${label} sedang dinonaktifkan oleh Admin. Silakan pilih metode lain yang tersedia.`,
    btnViewProviders: "💳 Lihat Metode Tersedia",
    nowUnavailableTitle: "💎 <b>NOWPayments Tidak Tersedia</b>",
    nowUnavailableHint: "Silakan hubungi dukungan atau coba FaucetPay jika tersedia.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Tidak Tersedia</b>",
    btnBackToProviders: "⬅️ Kembali ke Penyedia",
    selectNowNetworkTitle: "💎 <b>Pilih Jaringan Terverifikasi (NOWPayments)</b>",
    selectNowNetworkBody: "Hanya jaringan aktif di akun merchant NOWPayments Payvora yang ditampilkan:",
    selectFpAssetTitle: "⚡ <b>Pilih Aset (FaucetPay Merchant)</b>",
    selectFpAssetBody: "Pilih mata uang kripto untuk membayar melalui FaucetPay:",
    unsupportedAssetErr: "❌ Aset atau jaringan tidak didukung. Silakan ulangi proses deposit.",
    enterDepositAmountTitle: "💵 <b>Masukkan Jumlah Deposit (USD)</b>",
    lblSelected: "Dipilih:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Pilih nominal cepat atau ketik jumlah USD antara <b>$${minStr}</b> hingga <b>$${maxStr}</b>:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Jaringan ini mensyaratkan minimal <b>$${minStr}</b> karena biaya jaringan. Minimal $5 tersedia via BEP20, Polygon, Solana, atau FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Jumlah deposit harus antara <b>$${minStr}</b> dan <b>$${maxStr}</b> USD. Masukkan jumlah lain:`,
    depositPositiveNumErr: "❌ Masukkan nominal USD positif yang valid (contoh: <code>15</code> atau <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Gagal membuat tagihan NOWPayments: ${errMsg}`,
    btnTryAgain: "🔄 Coba Lagi",
    btnChangeNetwork: "🔀 Ganti Jaringan",
    nowInvoiceTitle: "🧾 <b>Faktur Deposit NOWPayments</b>",
    lblOrderId: "🆔 <b>ID Pesanan:</b>",
    lblAmount: "💵 <b>Nominal:</b>",
    lblSendExactly: "💎 <b>Kirim Tepat:</b>",
    lblDepositAddress: "📬 <b>Alamat Deposit (ketuk untuk salin):</b>",
    nowQrHint: "📷 <i>Pindai kode QR di atas atau ketuk alamat untuk menyalin.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Kirim HANYA <b>${asset}</b> pada jaringan <b>${net}</b>. Salah koin atau jaringan dapat menyebabkan kehilangan dana permanen.`,
    nowAutoConfirmNote:
      "⏳ Dompet Anda akan terisi otomatis setelah jaringan dan NOWPayments menyelesaikan verifikasi.",
    fpInvoiceTitle: "⚡ <b>Faktur Deposit FaucetPay Merchant</b>",
    lblAsset: "💎 <b>Aset:</b>",
    fpQrHint:
      "📷 <i>Pindai QR di atas atau ketuk tombol di bawah untuk membayar via FaucetPay. Saldo masuk otomatis setelah terverifikasi.</i>",
    btnPayViaFaucetPay: "⚡ Bayar via FaucetPay Checkout",

    createTaskNeedFundsBody: (minR, minS) =>
      `Anda memerlukan saldo tersedia di Dompet Pengiklan sebelum meluncurkan tugas (min $${minR} × ${minS} slot).`,
    step1Title: "➕ <b>Buat Tugas Baru — Langkah 1/7: Judul</b>",
    step1Prompt: "Masukkan judul yang jelas dan singkat untuk pekerja (3–100 karakter).",
    step1Example: "<i>Contoh: Ikuti Saluran Telegram kami &amp; beri reaksi pada postingan terbaru</i>",
    errTitleShort: "❌ Judul minimal harus 3 karakter. Silakan coba lagi:",
    step2Title: "📝 <b>Langkah 2/7: Deskripsi &amp; Instruksi</b>",
    step2Prompt: "Jelaskan langkah demi langkah yang harus dilakukan pekerja (5–800 karakter):",
    errDescShort: "❌ Deskripsi minimal harus 5 karakter. Berikan instruksi yang jelas:",
    step3Title: "🏷 <b>Langkah 3/7: Pilih Kategori Tugas</b>",
    step4Title: "🔗 <b>Langkah 4/7: URL Target</b>",
    step4Prompt: "Masukkan tautan yang harus dikunjungi pekerja (mis. <code>https://t.me/ChannelAnda</code>) atau lewati:",
    btnSkipUrl: "⏭ Lewati URL Target",
    errUrlEmpty: "Masukkan URL valid diawali http:// atau https://, atau ketuk Lewati.",
    errUrlProtocol: "URL target harus diawali https:// atau http://.",
    errUrlInvalid: "Format URL tidak valid. Contoh: https://t.me/ChannelAnda",
    step5Title: "🪙 <b>Langkah 5/7: Imbalan per Pekerja</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Rentang izin: <b>${minC}</b> ($${minU}) hingga <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Pilih preset atau ketik Coins (mis. <code>50</code>) atau USD (mis. <code>$0.05</code>):",
    errRewardEmpty: "Silakan masukkan jumlah imbalan.",
    errRewardInvalid: "Angka tidak valid. Contoh: 50 (untuk 50 Coins) atau $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ Imbalan harus antara <b>${minC}</b> ($${minU}) dan <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Langkah 6/7: Total Slot Pekerja</b>",
    step6Prompt: (minS, maxS) => `Berapa banyak pekerja yang dapat menyelesaikan tugas ini (${minS}–${maxS})?`,
    slotBtnLabel: (count) => `${count} Slot`,
    errSlotsRange: (minS, maxS) => `❌ Jumlah slot harus bilangan bulat antara ${minS} dan ${maxS}.`,
    step7Title: "📸 <b>Langkah 7/7: Persyaratan Bukti</b>",
    step7Prompt: "Apa yang harus ditampilkan pekerja dalam tangkapan layar bukti?",
    btnUseDefaultProof: "Gunakan Standar (Screenshot bukti tugas selesai)",
    defaultProofText: "Unggah tangkapan layar jelas yang membuktikan semua langkah tugas telah selesai.",
    errProofShort: "❌ Masukkan minimal 5 karakter yang menjelaskan bukti yang diminta.",
    reviewTitle: "📋 <b>Tinjau &amp; Konfirmasi Tugas — Langkah 7/7</b>",
    lblTaskTitle: "📝 <b>Judul:</b>",
    lblCategory: "🏷 <b>Kategori:</b>",
    lblTargetUrl: "🔗 <b>URL Target:</b>",
    lblProofReq: "📸 <b>Bukti Diminta:</b>",
    lblRewardPerWorker: "🪙 <b>Imbalan / Pekerja:</b>",
    lblTotalSlots: "👥 <b>Total Slot:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Dana Imbalan Pekerja (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Biaya Platform (${pct}%):</b>`,
    lblTotalChargedNow: "💰 <b>Total Dikenakan Sekarang:</b>",
    lblYourAvailBalance: "💼 <b>Saldo Tersedia Anda:</b>",
    reviewFundsOkNote: "✅ Dana pekerja aman di escrow; biaya platform hanya ditagih sekali saat peluncuran.",
    reviewFundsLowNote: "❌ <b>Saldo tersedia tidak mencukupi.</b> Silakan deposit dana terlebih dahulu.",
    btnConfirmLaunch: "✅ Konfirmasi & Terbitkan",
    errDraftExpired: "⚠️ Draf tugas kedaluwarsa atau sudah dikirim. Silakan mulai ulang.",
    errLaunchFailed: (msg) => `❌ Gagal menerbitkan tugas: ${msg}`,
    taskPublishedTitle: "🎉 <b>Tugas Resmi Diterbitkan di Payvora!</b>",
    lblTask: "📝 <b>Tugas:</b>",
    lblSlots: "👥 <b>Slot:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Escrow Pekerja Dicadangkan:</b>",
    lblPlatformFeeCharged: "🏛 <b>Biaya Platform:</b>",
    lblTotalCharged: "💰 <b>Total Terpotong:</b>",
    lblRemainingAvail: "💼 <b>Sisa Saldo Tersedia:</b>",
    taskPublishedFooter: "Anda akan menerima notifikasi instan di sini setiap kali pekerja mengirim bukti.",
    btnMyCampaigns: "📢 Kampanye Saya",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Kampanye Saya</b>" : "📋 <b>Tugas Saya</b>"),
    emptyCampaignsBody: "Anda belum meluncurkan kampanye apa pun.",
    btnCreateFirstTask: "➕ Buat Tugas Pertama Anda",
    listCampaignsTitle: "📢 <b>Kampanye Pengiklan Saya</b>",
    listTasksTitle: "📋 <b>Tugas Terbitan Saya</b>",
    campaignProgressLine: (st, done, tot) => `   • Status: <b>${st}</b> | Progres: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Imbalan: ${rwd} | Escrow: $${res}`,
    btnManageCampaign: (t) => `⚙️ Kelola: ${t}`,
    campaignNotFound: "❌ Kampanye tidak ditemukan atau bukan milik akun Anda.",
    campaignDetailsTitle: "⚙️ <b>Detail Kampanye</b>",
    lblCompletedCount: "✅ <b>Selesai:</b>",
    lblPendingReviewCount: "⏳ <b>Menunggu Tinjauan:</b>",
    lblWorkerPoolShort: "💵 <b>Pool Pekerja:</b>",
    lblFeeShort: "🏛 <b>Biaya:</b>",
    lblTotalBilled: "💰 <b>Total Tagihan:</b>",
    lblEscrowRemaining: "🔒 <b>Sisa Escrow:</b>",
    lblSpentShort: "💸 <b>Terpakai:</b>",
    lblRefundedShort: "↩️ <b>Dikembalikan:</b>",
    btnPauseCampaign: "⏸ Jeda Kampanye",
    btnResumeCampaign: "▶️ Lanjutkan Kampanye",
    btnCancelRefund: "🛑 Batalkan & Refund",
    cancelConfirmTitle: "🛑 <b>Konfirmasi Pembatalan Kampanye?</b>",
    cancelConfirmBody:
      "Sisa dana slot terbuka akan segera dikembalikan ke Saldo Tersedia Anda. Kiriman yang masih menunggu tetap ditahan hingga ditinjau; biaya awal platform tidak dapat dikembalikan.",
    btnConfirmCancel: "✅ Ya, Batalkan & Kembalikan Escrow",
    btnKeepCampaign: "⬅️ Pertahankan Kampanye",
    campaignCancelledTitle: "🛑 <b>Kampanye Dibatalkan</b>",
    lblRefundedToAvail: "↩️ Dikembalikan ke Saldo Tersedia:",
    lblPendingHeld: "⏳ Kiriman Pending Ditahan:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Kiriman Tugas</b>",
    noSubmissionsEmpty: "Tidak ada kiriman pekerja yang menunggu tinjauan saat ini.",
    noPendingCaughtUp: "🎉 Semua selesai! Tidak ada kiriman bukti yang tertunda.",
    submissionsQueueHint: "<i>Terlama terlebih dahulu. Ketuk item untuk memeriksa bukti:</i>",
    btnInspect: (id) => `🖼 Periksa ${id}`,
    btnApprove: "✅ Setujui",
    btnReject: "❌ Tolak",
    btnApproveAndPay: "✅ Setujui & Bayar Pekerja",
    btnRejectProof: "❌ Tolak Bukti",
    btnBackToQueue: "⬅️ Kembali ke Antrean",
    btnNextSubmissions: "📝 Kiriman Berikutnya",
    submissionNotFound: "❌ Kiriman tidak ditemukan atau akses ditolak.",
    proofReviewTitle: "🔍 <b>Tinjauan Bukti Pekerjaan</b>",
    lblWorker: "👤 <b>Pekerja:</b>",
    lblReward: "🪙 <b>Imbalan:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Status:</b> ${st} (Percobaan #${att})`,
    proofLoadWarning: "⚠️ Tangkapan layar bukti gagal dimuat.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Kiriman Disetujui!</b>",
    lblPaidWorker: "Dibayar ke pekerja:",
    submissionRejectedTitle: "❌ <b>Kiriman Ditolak</b>",
    lblReason: "Alasan:",
    defaultRejectReasonFallback: "Tidak memenuhi persyaratan",
    slotReturnedNote: "Slot dikembalikan ke antrean tugas aktif.",
    rejectPromptTitle: "❌ <b>Tolak Kiriman</b>",
    rejectPromptBody: "Pilih alasan cepat di bawah atau ketik alasan penolakan Anda:",
    quickRejectReasons: [
      "Tangkapan layar tidak menunjukkan penyelesaian tugas dengan jelas.",
      "Username atau tautan bukti tidak sesuai instruksi tugas.",
      "Langkah wajib belum diselesaikan atau akun belum terverifikasi.",
    ],
    quickRejectLabels: [
      "1️⃣ Tangkapan layar buram / tidak lengkap",
      "2️⃣ Username / akun salah",
      "3️⃣ Tugas belum diselesaikan",
    ],
    errRejectReasonShort: "❌ Masukkan alasan penolakan (minimal 3 karakter) agar pekerja mengerti.",

    historyTitle: "🧾 <b>Riwayat Buku Besar Dompet</b>",
    historyEmpty: "<i>Belum ada transaksi buku besar dompet.</i>",
    recentInvoicesTitle: "💳 <b>Faktur Deposit Terbaru</b>",

    helpTitle: "🆘 <b>Bantuan &amp; Kebijakan Pengiklan Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% Alur Bot Telegram:</b> Kelola deposit, kampanye, dan review bukti langsung dari sini.",
      "• <b>Mata Uang &amp; Coins:</b> <b>1,000 Coins = $1.00 USD</b> dengan presisi desimal akurat.",
      `• <b>Minimum Kampanye:</b> Minimal <b>${minSlots} slot</b> dan imbalan <b>$${minRUsd}</b> (${minRCoins}) per pekerja.`,
      `• <b>Biaya Platform:</b> ${feePct}% dipotong sekali saat peluncuran; dana pekerja terlindungi di escrow.`,
      "• <b>Deposit Otomatis:</b> Saldo masuk setelah konfirmasi blockchain/merchant terverifikasi.",
      "• <b>Isolasi Tugas:</b> Hanya Anda yang menyetujui atau menolak kiriman untuk tugas Anda sendiri.",
      "• <b>Pembatalan:</b> Sisa dana slot terbuka otomatis kembali ke Saldo Tersedia Anda.",
    ],
    helpSupportLine: (h) => `📩 Dukungan: <b>${h}</b>`,
    helpCancelTip: "💡 Tips: ketik <code>/cancel</code> kapan saja untuk keluar atau <code>/language</code> untuk ganti bahasa.",

    langMenuTitle: "🌐 <b>Pilih Bahasa Bot Pengiklan</b>",
    langMenuBody: (cur) => `Bahasa saat ini: <b>${cur}</b>\n\nPilih bahasa pilihan Anda di bawah:`,
    langUpdatedBanner: (lbl) => `✅ Bahasa berhasil diubah ke <b>${lbl}</b>. Menu telah diperbarui.`,
  },

  tr: {
    btnMainMenu: "🏠 Ana Menü",
    btnBack: "⬅️ Geri",
    btnCancel: "❌ İptal",
    btnDepositFunds: "💳 Bakiye Yükle",
    btnCreateTask: "➕ Görev Oluştur",
    btnMyWallet: "💼 Cüzdanım",
    btnCheckWallet: "💼 Cüzdanı Gör",
    btnTxHistory: "🧾 İşlem Geçmişi",
    btnPendingSubmissions: "📝 Bekleyen Onaylar",
    btnLanguage: "🌐 Dil",
    statusActive: "🟢 Aktif",
    statusSuspended: "🔴 Askıda",
    notSet: "Ayarlanmadı",
    noneLabel: "Yok",
    defaultAdvertiserName: "Reklamveren",
    defaultWorkerName: "Çalışan",
    openProofLinkText: "Kanıt Ekran Görüntüsünü Aç",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Reklamveren hesabınız şu anda <b>${status}</b> durumunda. Lütfen ${handle} ile iletişime geçin.`,

    consoleTitle: "🚀 <b>Payvora Reklamveren Konsolu</b>",
    consoleWelcome: (name) =>
      `Hoş geldiniz, <b>${name}</b>! Doğrudan Telegram üzerinden görev yayınlayın ve aktif Payvora çalışanlarına ulaşın.`,
    lblAvailable: "💼 <b>Kullanılabilir:</b>",
    lblReserved: "🔒 <b>Rezerve (Escrow):</b>",
    lblActiveCampaigns: "📢 <b>Aktif Kampanyalar:</b>",
    lblCompleted: "✅ <b>Tamamlanan:</b>",
    lblPendingSubmissions: "📝 <b>Bekleyen Onaylar:</b>",
    consoleFooter: "Gezinmek için aşağıdaki menüyü kullanın (veya dil değiştirmek için /language yazın):",

    accountTitle: "👤 <b>Reklamveren Hesabım</b>",
    lblTelegramId: "🆔 <b>Telegram ID:</b>",
    lblAccountRef: "🔖 <b>Hesap Ref:</b>",
    lblUsername: "👤 <b>Kullanıcı Adı:</b>",
    lblStatus: "🛡 <b>Durum:</b>",
    lblRegistered: "📅 <b>Kayıt Tarihi:</b>",
    lblLanguage: "🌐 <b>Dil:</b>",
    lblAvailBalance: "💼 <b>Kullanılabilir Bakiye:</b>",
    lblResBalance: "🔒 <b>Rezerve Bakiye:</b>",
    lblTotalDeposited: "📥 <b>Toplam Yatırılan:</b>",
    lblTotalCampaignSpend: "💸 <b>Toplam Kampanya Harcaması:</b>",

    walletTitle: "💼 <b>Reklamveren Cüzdanım</b>",
    walletSubtitle: "<i>Reklam bütçeniz, çalışan kazançlarından bağımsız ve değiştirilemez bir hesap defterinde güvence altındadır.</i>",
    lblResInCampaigns: "🔒 <b>Kampanyalarda Rezerve:</b>",
    lblTotalSpent: "📤 <b>Toplam Harcanan:</b>",
    lblTotalRefunded: "↩️ <b>Toplam İade Edilen:</b>",
    conversionRateNote: "ℹ️ Dönüşüm oranı: <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Bakiye Yükle</b>",
    depositsPausedTitle: "⏸ <b>Para yatırma işlemleri Payvora Yönetimi tarafından geçici olarak durduruldu.</b>",
    depositsPausedBody: "Lütfen daha sonra tekrar deneyin veya desteğe başvurun.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Minimum Yatırma: <b>$${minStr}</b>  |  Maksimum: <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Otomatik ödeme sağlayıcınızı seçin:",
    providerStatusActive: "🟢 Aktif",
    providerStatusPending: "🟡 Kurulum bekleniyor",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Durumu Gör)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay (Durumu Gör)",
    depositAutoCreditNote: "<i>Bakiye, yalnızca ödeme kesin olarak doğrulandıktan sonra otomatik yüklenir.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Geçici Olarak Devre Dışı</b>`,
    providerDisabledBody: (label) =>
      `${label} ile yatırma şu anda kapalıdır. Lütfen başka bir ödeme yöntemi seçin.`,
    btnViewProviders: "💳 Aktif Sağlayıcıları Gör",
    nowUnavailableTitle: "💎 <b>NOWPayments Kullanılamıyor</b>",
    nowUnavailableHint: "Lütfen desteğe yazın veya aktifse FaucetPay kullanın.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Kullanılamıyor</b>",
    btnBackToProviders: "⬅️ Sağlayıcılara Dön",
    selectNowNetworkTitle: "💎 <b>Doğrulanmış Ağı Seçin (NOWPayments)</b>",
    selectNowNetworkBody: "Yalnızca Payvora NOWPayments hesabında aktif olan ağlar listelenir:",
    selectFpAssetTitle: "⚡ <b>Varlık Seçin (FaucetPay Merchant)</b>",
    selectFpAssetBody: "FaucetPay ile ödemek istediğiniz kripto parayı seçin:",
    unsupportedAssetErr: "❌ Desteklenmeyen varlık veya ağ seçildi. Lütfen işlemi yeniden başlatın.",
    enterDepositAmountTitle: "💵 <b>Yatırılacak Tutarı Girin (USD)</b>",
    lblSelected: "Seçilen:",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Hızlı tutar seçin veya <b>$${minStr}</b> ile <b>$${maxStr}</b> arasında USD tutarı yazın:`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Ağ ücretleri nedeniyle bu ağda en az <b>$${minStr}</b> gereklidir. BEP20, Polygon, Solana veya FaucetPay üzerinden $5 ile yatırabilirsiniz.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Tutar <b>$${minStr}</b> ile <b>$${maxStr}</b> USD arasında olmalıdır. Başka bir tutar girin:`,
    depositPositiveNumErr: "❌ Lütfen geçerli bir pozitif USD tutarı girin (örnek: <code>15</code> veya <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ NOWPayments faturası oluşturulamadı: ${errMsg}`,
    btnTryAgain: "🔄 Tekrar Dene",
    btnChangeNetwork: "🔀 Ağ Değiştir",
    nowInvoiceTitle: "🧾 <b>NOWPayments Yatırma Faturası</b>",
    lblOrderId: "🆔 <b>Sipariş No:</b>",
    lblAmount: "💵 <b>Tutar:</b>",
    lblSendExactly: "💎 <b>Tam Olarak Gönderin:</b>",
    lblDepositAddress: "📬 <b>Yatırma Adresi (kopyalamak için dokunun):</b>",
    nowQrHint: "📷 <i>Yukarıdaki QR kodunu tarayın veya adrese dokunarak kopyalayın.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ YALNIZCA <b>${net}</b> ağı üzerinden <b>${asset}</b> gönderin. Yanlış ağ/coin kalıcı kayba yol açar.`,
    nowAutoConfirmNote:
      "⏳ Ağ onayı ve NOWPayments doğrulaması tamamlandığında cüzdanınıza otomatik olarak yansıtılır.",
    fpInvoiceTitle: "⚡ <b>FaucetPay Merchant Faturası</b>",
    lblAsset: "💎 <b>Varlık:</b>",
    fpQrHint:
      "📷 <i>Ödemeyi tamamlamak için yukarıdaki QR kodunu tarayın veya aşağıdaki butona dokunun. Onaylandığında bakiyeniz otomatik yüklenir.</i>",
    btnPayViaFaucetPay: "⚡ FaucetPay ile Öde",

    createTaskNeedFundsBody: (minR, minS) =>
      `Görev başlatmadan önce cüzdanınızda kullanılabilir bakiye olmalıdır (en az $${minR} × ${minS} kontenjan).`,
    step1Title: "➕ <b>Yeni Görev — Adım 1/7: Başlık</b>",
    step1Prompt: "Çalışanlar için net ve kısa bir görev başlığı girin (3–100 karakter).",
    step1Example: "<i>Örnek: Telegram Kanalımıza Katılın &amp; son gönderiye tepki verin</i>",
    errTitleShort: "❌ Başlık en az 3 karakter olmalıdır. Tekrar deneyin:",
    step2Title: "📝 <b>Adım 2/7: Açıklama ve Talimatlar</b>",
    step2Prompt: "Çalışanların yapması gereken adımları tek tek açıklayın (5–800 karakter):",
    errDescShort: "❌ Açıklama en az 5 karakter olmalıdır. Net talimatlar girin:",
    step3Title: "🏷 <b>Adım 3/7: Görev Kategorisini Seçin</b>",
    step4Title: "🔗 <b>Adım 4/7: Hedef URL</b>",
    step4Prompt: "Çalışanların ziyaret edeceği bağlantıyı girin (ör. <code>https://t.me/Kanaliniz</code>) veya Atla'ya dokunun:",
    btnSkipUrl: "⏭ URL'yi Atla",
    errUrlEmpty: "Lütfen http:// veya https:// ile başlayan geçerli bir URL girin ya da Atla'ya dokunun.",
    errUrlProtocol: "Hedef URL https:// veya http:// ile başlamalıdır.",
    errUrlInvalid: "Geçersiz URL biçimi. Örnek: https://t.me/Kanaliniz",
    step5Title: "🪙 <b>Adım 5/7: Çalışan Başına Ödül</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `İzin verilen: <b>${minC}</b> ($${minU}) – <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Bir seçenek seçin veya Coins (ör. <code>50</code>) ya da USD (ör. <code>$0.05</code>) yazın:",
    errRewardEmpty: "Lütfen bir ödül tutarı girin.",
    errRewardInvalid: "Geçersiz sayı. Örnek: 50 (50 Coins) veya $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ Ödül <b>${minC}</b> ($${minU}) ile <b>${maxC}</b> ($${maxU}) arasında olmalıdır.`,
    step6Title: "👥 <b>Adım 6/7: Toplam Çalışan Kontenjanı</b>",
    step6Prompt: (minS, maxS) => `Bu görevi kaç çalışan tamamlayabilsin (${minS}–${maxS})?`,
    slotBtnLabel: (count) => `${count} Kişi`,
    errSlotsRange: (minS, maxS) => `❌ Kontenjan sayısı ${minS} ile ${maxS} arasında tam sayı olmalıdır.`,
    step7Title: "📸 <b>Adım 7/7: Kanıt Gereksinimleri</b>",
    step7Prompt: "Çalışanlar kanıt ekran görüntüsünde neyi göstermelidir?",
    btnUseDefaultProof: "Varsayılanı Kullan (Tamamlanan işlem ekran görüntüsü)",
    defaultProofText: "Tüm görev adımlarının tamamlandığını gösteren net bir ekran görüntüsü yükleyin.",
    errProofShort: "❌ Gerekli kanıtı açıklamak için en az 5 karakter girin.",
    reviewTitle: "📋 <b>Görevi İncele ve Onayla — Adım 7/7</b>",
    lblTaskTitle: "📝 <b>Başlık:</b>",
    lblCategory: "🏷 <b>Kategori:</b>",
    lblTargetUrl: "🔗 <b>Hedef URL:</b>",
    lblProofReq: "📸 <b>İstenen Kanıt:</b>",
    lblRewardPerWorker: "🪙 <b>Ödül / Kişi:</b>",
    lblTotalSlots: "👥 <b>Toplam Kontenjan:</b>",
    lblWorkerPoolEscrow: "🔒 <b>Çalışan Ödül Havuzu (Escrow):</b>",
    lblPlatformFee: (pct) => `🏛 <b>Platform Ücreti (%${pct} Peşin):</b>`,
    lblTotalChargedNow: "💰 <b>Şimdi Kesilecek Toplam:</b>",
    lblYourAvailBalance: "💼 <b>Kullanılabilir Bakiyeniz:</b>",
    reviewFundsOkNote: "✅ Çalışan ödülleri escrow'da korunur; platform ücreti başlatmada bir kez alınır.",
    reviewFundsLowNote: "❌ <b>Kullanılabilir bakiye yetersiz.</b> Lütfen önce bakiye yükleyin.",
    btnConfirmLaunch: "✅ Onayla ve Yayınla",
    errDraftExpired: "⚠️ Görev taslağının süresi doldu veya zaten gönderildi. Lütfen yeniden başlatın.",
    errLaunchFailed: (msg) => `❌ Görev başlatılamadı: ${msg}`,
    taskPublishedTitle: "🎉 <b>Görev Payvora Pazaryerinde Yayınlandı!</b>",
    lblTask: "📝 <b>Görev:</b>",
    lblSlots: "👥 <b>Kontenjan:</b>",
    lblWorkerEscrowReserved: "🔒 <b>Ayrılan Escrow:</b>",
    lblPlatformFeeCharged: "🏛 <b>Alınan Platform Ücreti:</b>",
    lblTotalCharged: "💰 <b>Toplam Tahsilat:</b>",
    lblRemainingAvail: "💼 <b>Kalan Kullanılabilir Bakiye:</b>",
    taskPublishedFooter: "Bir çalışan kanıt gönderdiğinde doğrudan buradan anlık bildirim alacaksınız.",
    btnMyCampaigns: "📢 Kampanyalarım",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Kampanyalarım</b>" : "📋 <b>Görevlerim</b>"),
    emptyCampaignsBody: "Henüz bir kampanya başlatmadınız.",
    btnCreateFirstTask: "➕ İlk Görevini Oluştur",
    listCampaignsTitle: "📢 <b>Reklam Kampanyalarım</b>",
    listTasksTitle: "📋 <b>Yayındaki Görevlerim</b>",
    campaignProgressLine: (st, done, tot) => `   • Durum: <b>${st}</b> | İlerleme: <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Ödül: ${rwd} | Rezerve: $${res}`,
    btnManageCampaign: (t) => `⚙️ Yönet: ${t}`,
    campaignNotFound: "❌ Kampanya bulunamadı veya hesabınıza ait değil.",
    campaignDetailsTitle: "⚙️ <b>Kampanya Detayları</b>",
    lblCompletedCount: "✅ <b>Tamamlanan:</b>",
    lblPendingReviewCount: "⏳ <b>Onay Bekleyen:</b>",
    lblWorkerPoolShort: "💵 <b>Çalışan Havuzu:</b>",
    lblFeeShort: "🏛 <b>Ücret:</b>",
    lblTotalBilled: "💰 <b>Toplam Fatura:</b>",
    lblEscrowRemaining: "🔒 <b>Kalan Escrow:</b>",
    lblSpentShort: "💸 <b>Harcanan:</b>",
    lblRefundedShort: "↩️ <b>İade:</b>",
    btnPauseCampaign: "⏸ Duraklat",
    btnResumeCampaign: "▶️ Devam Et",
    btnCancelRefund: "🛑 İptal Et ve İade Al",
    cancelConfirmTitle: "🛑 <b>Kampanya İptalini Onaylıyor musunuz?</b>",
    cancelConfirmBody:
      "Açık kontenjanlardaki kullanılmamış çalışan ödülleri hemen Kullanılabilir Bakiyenize iade edilir. Bekleyen başvurular incelenene kadar tutulur; başlangıç platform ücreti iade edilmez.",
    btnConfirmCancel: "✅ Evet, İptal Et ve İade Al",
    btnKeepCampaign: "⬅️ Kampanyayı Sürdür",
    campaignCancelledTitle: "🛑 <b>Kampanya İptal Edildi</b>",
    lblRefundedToAvail: "↩️ Kullanılabilir Bakiyeye İade:",
    lblPendingHeld: "⏳ Tutulan Bekleyen Başvuru:",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Görev Başvuruları</b>",
    noSubmissionsEmpty: "Şu anda inceleme bekleyen başvuru bulunmuyor.",
    noPendingCaughtUp: "🎉 Her şey tamam! Bekleyen çalışan kanıtı yok.",
    submissionsQueueHint: "<i>En eski önce. Ekran görüntüsünü incelemek için dokunun:</i>",
    btnInspect: (id) => `🖼 İncele ${id}`,
    btnApprove: "✅ Onayla",
    btnReject: "❌ Reddet",
    btnApproveAndPay: "✅ Onayla ve Öde",
    btnRejectProof: "❌ Kanıtı Reddet",
    btnBackToQueue: "⬅️ Listeye Dön",
    btnNextSubmissions: "📝 Sonraki Başvurular",
    submissionNotFound: "❌ Başvuru bulunamadı veya erişim reddedildi.",
    proofReviewTitle: "🔍 <b>Kanıt İnceleme</b>",
    lblWorker: "👤 <b>Çalışan:</b>",
    lblReward: "🪙 <b>Ödül:</b>",
    statusAttemptLine: (st, att) => `📊 <b>Durum:</b> ${st} (Deneme #${att})`,
    proofLoadWarning: "⚠️ Kanıt ekran görüntüsü yüklenemedi.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Başvuru Onaylandı!</b>",
    lblPaidWorker: "Çalışana ödenen:",
    submissionRejectedTitle: "❌ <b>Başvuru Reddedildi</b>",
    lblReason: "Neden:",
    defaultRejectReasonFallback: "Gereksinimler karşılanmadı",
    slotReturnedNote: "Kontenjan aktif görev kuyruğuna geri eklendi.",
    rejectPromptTitle: "❌ <b>Başvuruyu Reddet</b>",
    rejectPromptBody: "Aşağıdan hızlı bir neden seçin veya kendi red nedeninizi yazın:",
    quickRejectReasons: [
      "Ekran görüntüsü görevin tamamlandığını açıkça göstermiyor.",
      "Gönderilen kullanıcı adı veya bağlantı talimatlarla eşleşmiyor.",
      "Gerekli adım tamamlanmamış veya hesap doğrulanmamış.",
    ],
    quickRejectLabels: [
      "1️⃣ Ekran görüntüsü belirsiz / eksik",
      "2️⃣ Yanlış kullanıcı adı / hesap",
      "3️⃣ Görev adımı tamamlanmadı",
    ],
    errRejectReasonShort: "❌ Lütfen çalışanın anlaması için en az 3 karakterlik bir neden girin.",

    historyTitle: "🧾 <b>Son Cüzdan Hareketleri</b>",
    historyEmpty: "<i>Henüz cüzdan hareketi bulunmuyor.</i>",
    recentInvoicesTitle: "💳 <b>Son Yatırma Faturaları</b>",

    helpTitle: "🆘 <b>Payvora Reklamveren Yardım &amp; Politikalar</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>%100 Telegram Bot Akışı:</b> Yatırımları, kampanyaları ve kanıt onaylarını buradan yönetin.",
      "• <b>Para Birimi &amp; Coins:</b> <b>1,000 Coins = $1.00 USD</b> tam ondalık hassasiyetle hesaplanır.",
      `• <b>Kampanya Alt Limitleri:</b> En az <b>${minSlots} kontenjan</b> ve kişi başı <b>$${minRUsd}</b> (${minRCoins}).`,
      `• <b>Platform Ücreti:</b> Başlatmada bir kez %${feePct}; çalışan havuzu ayrı escrow'da korunur.`,
      "• <b>Otomatik Yatırım:</b> Yalnızca doğrulanmış onay sonrasında bakiye işlenir.",
      "• <b>Görev İzolasyonu:</b> Kendi görevlerinizin kanıtlarını yalnızca siz onaylar veya reddedersiniz.",
      "• <b>İptaller:</b> Açık kontenjanların kullanılmayan escrow tutarı otomatik iade edilir.",
    ],
    helpSupportLine: (h) => `📩 Destek: <b>${h}</b>`,
    helpCancelTip: "💡 İpucu: Bir adımdan çıkmak için <code>/cancel</code> veya dil değiştirmek için <code>/language</code> yazın.",

    langMenuTitle: "🌐 <b>Reklamveren Botu Dilini Seçin</b>",
    langMenuBody: (cur) => `Mevcut dil: <b>${cur}</b>\n\nAşağıdan tercih ettiğiniz dili seçin:`,
    langUpdatedBanner: (lbl) => `✅ Dil <b>${lbl}</b> olarak güncellendi. Menü yenilendi.`,
  },

  fr: {
    btnMainMenu: "🏠 Menu Principal",
    btnBack: "⬅️ Retour",
    btnCancel: "❌ Annuler",
    btnDepositFunds: "💳 Déposer des Fonds",
    btnCreateTask: "➕ Créer une Tâche",
    btnMyWallet: "💼 Mon Portefeuille",
    btnCheckWallet: "💼 Voir Portefeuille",
    btnTxHistory: "🧾 Historique",
    btnPendingSubmissions: "📝 Preuves En Attente",
    btnLanguage: "🌐 Langue",
    statusActive: "🟢 Actif",
    statusSuspended: "🔴 Suspendu",
    notSet: "Non défini",
    noneLabel: "Aucun",
    defaultAdvertiserName: "Annonceur",
    defaultWorkerName: "Travailleur",
    openProofLinkText: "Ouvrir la Capture de Preuve",

    accountSuspendedMsg: (status, handle) =>
      `🚫 Votre compte annonceur est actuellement <b>${status}</b>. Veuillez contacter ${handle}.`,

    consoleTitle: "🚀 <b>Console Annonceur Payvora</b>",
    consoleWelcome: (name) =>
      `Bienvenue, <b>${name}</b> ! Lancez vos campagnes et touchez les travailleurs actifs Payvora directement depuis Telegram.`,
    lblAvailable: "💼 <b>Disponible :</b>",
    lblReserved: "🔒 <b>Réservé (Escrow) :</b>",
    lblActiveCampaigns: "📢 <b>Campagnes Actives :</b>",
    lblCompleted: "✅ <b>Terminées :</b>",
    lblPendingSubmissions: "📝 <b>Preuves En Attente :</b>",
    consoleFooter: "Utilisez le clavier ci-dessous pour naviguer (ou tapez /language pour changer de langue) :",

    accountTitle: "👤 <b>Mon Compte Annonceur</b>",
    lblTelegramId: "🆔 <b>ID Telegram :</b>",
    lblAccountRef: "🔖 <b>Réf. Compte :</b>",
    lblUsername: "👤 <b>Nom d'utilisateur :</b>",
    lblStatus: "🛡 <b>Statut :</b>",
    lblRegistered: "📅 <b>Inscrit le :</b>",
    lblLanguage: "🌐 <b>Langue :</b>",
    lblAvailBalance: "💼 <b>Solde Disponible :</b>",
    lblResBalance: "🔒 <b>Solde Réservé :</b>",
    lblTotalDeposited: "📥 <b>Total Déposé :</b>",
    lblTotalCampaignSpend: "💸 <b>Dépenses Totales :</b>",

    walletTitle: "💼 <b>Mon Portefeuille Annonceur</b>",
    walletSubtitle: "<i>Vos fonds annonceur sont isolés dans un registre immuable, distinct des gains des travailleurs.</i>",
    lblResInCampaigns: "🔒 <b>Réservé en Campagnes :</b>",
    lblTotalSpent: "📤 <b>Total Dépensé :</b>",
    lblTotalRefunded: "↩️ <b>Total Remboursé :</b>",
    conversionRateNote: "ℹ️ Taux de conversion : <b>1,000 Coins = $1.00 USD</b>",

    depositTitle: "💳 <b>Déposer des Fonds</b>",
    depositsPausedTitle: "⏸ <b>Les dépôts sont momentanément suspendus par l'administration Payvora.</b>",
    depositsPausedBody: "Veuillez réessayer plus tard ou contacter le support si besoin.",
    minMaxDepositLine: (minStr, maxStr) =>
      `Dépôt Minimum : <b>$${minStr}</b>  |  Maximum : <b>$${maxStr}</b>`,
    chooseProviderPrompt: "Choisissez votre prestataire de paiement automatique :",
    providerStatusActive: "🟢 Actif",
    providerStatusPending: "🟡 Configuration en attente",
    providerNowLabel: "NOWPayments",
    providerFpLabel: "FaucetPay Merchant",
    providerNowBtnActive: "💎 NOWPayments (USDT / USDC)",
    providerNowBtnCheck: "💎 NOWPayments (Vérifier)",
    providerFpBtnActive: "⚡ FaucetPay Merchant",
    providerFpBtnCheck: "⚡ FaucetPay (Vérifier)",
    depositAutoCreditNote: "<i>Votre solde est crédité automatiquement uniquement après confirmation finale vérifiée.</i>",
    providerDisabledTitle: (label) => `⏸ <b>${label} Temporairement Désactivé</b>`,
    providerDisabledBody: (label) =>
      `Les dépôts via ${label} sont temporairement désactivés. Veuillez choisir une autre méthode disponible.`,
    btnViewProviders: "💳 Voir les Méthodes Disponibles",
    nowUnavailableTitle: "💎 <b>NOWPayments Indisponible</b>",
    nowUnavailableHint: "Contactez le support ou essayez FaucetPay s'il est activé.",
    fpUnavailableTitle: "⚡ <b>FaucetPay Merchant Indisponible</b>",
    btnBackToProviders: "⬅️ Retour aux Prestataires",
    selectNowNetworkTitle: "💎 <b>Sélectionnez le Réseau Vérifié (NOWPayments)</b>",
    selectNowNetworkBody: "Seuls les réseaux actifs sur le compte marchand Payvora sont affichés :",
    selectFpAssetTitle: "⚡ <b>Sélectionnez l'Actif (FaucetPay)</b>",
    selectFpAssetBody: "Choisissez la cryptomonnaie pour payer via FaucetPay :",
    unsupportedAssetErr: "❌ Actif ou réseau non pris en charge. Recommencez le dépôt.",
    enterDepositAmountTitle: "💵 <b>Entrez le Montant du Dépôt (USD)</b>",
    lblSelected: "Sélectionné :",
    enterDepositAmountPrompt: (minStr, maxStr) =>
      `Choisissez un montant rapide ou saisissez un montant USD entre <b>$${minStr}</b> et <b>$${maxStr}</b> :`,
    networkMinNotice: (minStr) =>
      `ℹ️ <i>Ce réseau exige au moins <b>$${minStr}</b> en raison des frais. Des dépôts dès $5 sont disponibles via BEP20, Polygon, Solana ou FaucetPay.</i>`,
    depositRangeErr: (minStr, maxStr) =>
      `❌ Le dépôt doit être compris entre <b>$${minStr}</b> et <b>$${maxStr}</b> USD. Saisissez un autre montant :`,
    depositPositiveNumErr: "❌ Veuillez saisir un montant positif valide en USD (ex. : <code>15</code> ou <code>25.50</code>).",
    nowCreateInvoiceErr: (errMsg) => `❌ Impossible de créer la facture NOWPayments : ${errMsg}`,
    btnTryAgain: "🔄 Réessayer",
    btnChangeNetwork: "🔀 Changer de Réseau",
    nowInvoiceTitle: "🧾 <b>Facture de Dépôt NOWPayments</b>",
    lblOrderId: "🆔 <b>ID Commande :</b>",
    lblAmount: "💵 <b>Montant :</b>",
    lblSendExactly: "💎 <b>Envoyez Exactement :</b>",
    lblDepositAddress: "📬 <b>Adresse de Dépôt (appuyez pour copier) :</b>",
    nowQrHint: "📷 <i>Scannez le QR code ci-dessus ou appuyez sur l'adresse pour copier.</i>",
    nowNetworkWarning: (asset, net) =>
      `⚠️ Envoyez UNIQUEMENT du <b>${asset}</b> sur le réseau <b>${net}</b>. Tout autre choix entraîne une perte définitive.`,
    nowAutoConfirmNote:
      "⏳ Votre portefeuille est crédité automatiquement dès confirmation finale par le réseau et NOWPayments.",
    fpInvoiceTitle: "⚡ <b>Facture de Dépôt FaucetPay</b>",
    lblAsset: "💎 <b>Actif :</b>",
    fpQrHint:
      "📷 <i>Scannez le QR code ci-dessus ou appuyez ci-dessous pour payer sur FaucetPay. Crédit automatique après vérification.</i>",
    btnPayViaFaucetPay: "⚡ Payer via FaucetPay",

    createTaskNeedFundsBody: (minR, minS) =>
      `Vous devez disposer de fonds disponibles avant de lancer une tâche (min $${minR} × ${minS} places).`,
    step1Title: "➕ <b>Nouvelle Tâche — Étape 1/7 : Titre</b>",
    step1Prompt: "Saisissez un titre clair et concis pour les travailleurs (3–100 caractères).",
    step1Example: "<i>Exemple : Rejoindre notre chaîne Telegram &amp; réagir au dernier post</i>",
    errTitleShort: "❌ Le titre doit contenir au moins 3 caractères. Réessayez :",
    step2Title: "📝 <b>Étape 2/7 : Description &amp; Instructions</b>",
    step2Prompt: "Décrivez étape par étape ce que les travailleurs doivent faire (5–800 caractères) :",
    errDescShort: "❌ La description doit contenir au moins 5 caractères. Donnez des consignes claires :",
    step3Title: "🏷 <b>Étape 3/7 : Choisir une Catégorie</b>",
    step4Title: "🔗 <b>Étape 4/7 : URL Cible</b>",
    step4Prompt: "Entrez le lien à visiter (ex. <code>https://t.me/VotreChaine</code>) ou appuyez sur Passer :",
    btnSkipUrl: "⏭ Passer l'URL",
    errUrlEmpty: "Entrez une URL valide (http:// ou https://) ou appuyez sur Passer.",
    errUrlProtocol: "L'URL cible doit commencer par https:// ou http://.",
    errUrlInvalid: "Format d'URL invalide. Exemple : https://t.me/VotreChaine",
    step5Title: "🪙 <b>Étape 5/7 : Récompense par Travailleur</b>",
    step5Allowed: (minC, minU, maxC, maxU) =>
      `Autorisé : <b>${minC}</b> ($${minU}) à <b>${maxC}</b> ($${maxU}).`,
    step5Prompt: "Choisissez un montant ou tapez en Coins (ex. <code>50</code>) ou USD (ex. <code>$0.05</code>) :",
    errRewardEmpty: "Veuillez saisir une récompense.",
    errRewardInvalid: "Nombre invalide. Exemple : 50 (pour 50 Coins) ou $0.05.",
    errRewardRange: (minC, minU, maxC, maxU) =>
      `❌ La récompense doit être comprise entre <b>${minC}</b> ($${minU}) et <b>${maxC}</b> ($${maxU}).`,
    step6Title: "👥 <b>Étape 6/7 : Nombre de Places</b>",
    step6Prompt: (minS, maxS) => `Combien de travailleurs peuvent accomplir cette tâche (${minS}–${maxS}) ?`,
    slotBtnLabel: (count) => `${count} Places`,
    errSlotsRange: (minS, maxS) => `❌ Le nombre de places doit être un entier entre ${minS} et ${maxS}.`,
    step7Title: "📸 <b>Étape 7/7 : Preuve Requise</b>",
    step7Prompt: "Que doivent montrer les travailleurs sur leur capture d'écran ?",
    btnUseDefaultProof: "Par Défaut (Capture de l'action accomplie)",
    defaultProofText: "Téléversez une capture nette prouvant que toutes les étapes ont été réalisées.",
    errProofShort: "❌ Saisissez au moins 5 caractères décrivant la preuve requise.",
    reviewTitle: "📋 <b>Vérifier &amp; Confirmer — Étape 7/7</b>",
    lblTaskTitle: "📝 <b>Titre :</b>",
    lblCategory: "🏷 <b>Catégorie :</b>",
    lblTargetUrl: "🔗 <b>URL Cible :</b>",
    lblProofReq: "📸 <b>Preuve Requise :</b>",
    lblRewardPerWorker: "🪙 <b>Récompense / Pers. :</b>",
    lblTotalSlots: "👥 <b>Places Totales :</b>",
    lblWorkerPoolEscrow: "🔒 <b>Budget Travailleurs (Escrow) :</b>",
    lblPlatformFee: (pct) => `🏛 <b>Frais Plateforme (${pct}% Initiaux) :</b>`,
    lblTotalChargedNow: "💰 <b>Total Débité :</b>",
    lblYourAvailBalance: "💼 <b>Votre Solde Disponible :</b>",
    reviewFundsOkNote: "✅ Les récompenses sont protégées en escrow ; les frais sont prélevés une seule fois au lancement.",
    reviewFundsLowNote: "❌ <b>Solde disponible insuffisant.</b> Déposez d'abord des fonds.",
    btnConfirmLaunch: "✅ Confirmer & Publier",
    errDraftExpired: "⚠️ Brouillon expiré ou déjà soumis. Veuillez recommencer.",
    errLaunchFailed: (msg) => `❌ Impossible de publier la tâche : ${msg}`,
    taskPublishedTitle: "🎉 <b>Tâche Publiée sur Payvora Marketplace !</b>",
    lblTask: "📝 <b>Tâche :</b>",
    lblSlots: "👥 <b>Places :</b>",
    lblWorkerEscrowReserved: "🔒 <b>Escrow Réservé :</b>",
    lblPlatformFeeCharged: "🏛 <b>Frais Prélevés :</b>",
    lblTotalCharged: "💰 <b>Total Débité :</b>",
    lblRemainingAvail: "💼 <b>Solde Disponible Restant :</b>",
    taskPublishedFooter: "Vous recevrez des alertes instantanées ici dès qu'un travailleur soumet une preuve.",
    btnMyCampaigns: "📢 Mes Campagnes",

    emptyCampaignsTitle: (mode) => (mode === "campaigns" ? "📢 <b>Mes Campagnes</b>" : "📋 <b>Mes Tâches</b>"),
    emptyCampaignsBody: "Vous n'avez encore lancé aucune campagne.",
    btnCreateFirstTask: "➕ Créer Ma Première Tâche",
    listCampaignsTitle: "📢 <b>Mes Campagnes Annonceur</b>",
    listTasksTitle: "📋 <b>Mes Tâches Publiées</b>",
    campaignProgressLine: (st, done, tot) => `   • Statut : <b>${st}</b> | Progrès : <b>${done}/${tot}</b>`,
    campaignBudgetLine: (rwd, res) => `   • Récompense : ${rwd} | Réservé : $${res}`,
    btnManageCampaign: (t) => `⚙️ Gérer : ${t}`,
    campaignNotFound: "❌ Campagne introuvable ou accès refusé.",
    campaignDetailsTitle: "⚙️ <b>Détails de la Campagne</b>",
    lblCompletedCount: "✅ <b>Terminées :</b>",
    lblPendingReviewCount: "⏳ <b>En Attente :</b>",
    lblWorkerPoolShort: "💵 <b>Fonds Travailleurs :</b>",
    lblFeeShort: "🏛 <b>Frais :</b>",
    lblTotalBilled: "💰 <b>Total Facturé :</b>",
    lblEscrowRemaining: "🔒 <b>Escrow Restant :</b>",
    lblSpentShort: "💸 <b>Dépensé :</b>",
    lblRefundedShort: "↩️ <b>Remboursé :</b>",
    btnPauseCampaign: "⏸ Mettre en Pause",
    btnResumeCampaign: "▶️ Reprendre",
    btnCancelRefund: "🛑 Annuler & Rembourser",
    cancelConfirmTitle: "🛑 <b>Confirmer l'Annulation ?</b>",
    cancelConfirmBody:
      "Le budget non utilisé des places ouvertes sera remboursé aussitôt sur votre Solde Disponible. Les preuves en attente restent retenues jusqu'à validation ; les frais de lancement ne sont pas remboursables.",
    btnConfirmCancel: "✅ Oui, Annuler & Rembourser",
    btnKeepCampaign: "⬅️ Conserver",
    campaignCancelledTitle: "🛑 <b>Campagne Annulée</b>",
    lblRefundedToAvail: "↩️ Remboursé sur Disponible :",
    lblPendingHeld: "⏳ Soumissions En Attente Retenues :",
    errCancelFailed: (msg) => `❌ ${msg}`,

    submissionsTitle: "📝 <b>Soumissions de Tâches</b>",
    noSubmissionsEmpty: "Aucune soumission en attente de révision pour le moment.",
    noPendingCaughtUp: "🎉 Tout est à jour ! Plus aucune preuve en attente.",
    submissionsQueueHint: "<i>Plus anciennes en premier. Appuyez pour inspecter :</i>",
    btnInspect: (id) => `🖼 Inspecter ${id}`,
    btnApprove: "✅ Approuver",
    btnReject: "❌ Rejeter",
    btnApproveAndPay: "✅ Approuver & Payer",
    btnRejectProof: "❌ Rejeter Preuve",
    btnBackToQueue: "⬅️ Retour à la File",
    btnNextSubmissions: "📝 Soumissions Suivantes",
    submissionNotFound: "❌ Soumission introuvable ou accès refusé.",
    proofReviewTitle: "🔍 <b>Révision de Preuve</b>",
    lblWorker: "👤 <b>Travailleur :</b>",
    lblReward: "🪙 <b>Récompense :</b>",
    statusAttemptLine: (st, att) => `📊 <b>Statut :</b> ${st} (Tentative #${att})`,
    proofLoadWarning: "⚠️ Impossible de charger la capture d'écran.",
    errReviewFailed: (msg) => `❌ ${msg}`,
    submissionApprovedTitle: "✅ <b>Soumission Approuvée !</b>",
    lblPaidWorker: "Versé au travailleur :",
    submissionRejectedTitle: "❌ <b>Soumission Rejetée</b>",
    lblReason: "Motif :",
    defaultRejectReasonFallback: "Conditions non remplies",
    slotReturnedNote: "La place a été remise dans la file active.",
    rejectPromptTitle: "❌ <b>Rejeter la Soumission</b>",
    rejectPromptBody: "Choisissez un motif rapide ci-dessous ou saisissez le vôtre :",
    quickRejectReasons: [
      "La capture d'écran ne prouve pas clairement l'accomplissement de la tâche.",
      "Le pseudo ou le lien fourni ne correspond pas aux instructions.",
      "L'action requise n'a pas été réalisée ou le compte n'est pas vérifié.",
    ],
    quickRejectLabels: [
      "1️⃣ Capture floue / incomplète",
      "2️⃣ Mauvais pseudo / compte",
      "3️⃣ Étape non accomplie",
    ],
    errRejectReasonShort: "❌ Veuillez saisir un motif d'au moins 3 caractères.",

    historyTitle: "🧾 <b>Historique Récent du Portefeuille</b>",
    historyEmpty: "<i>Aucune opération enregistrée pour l'instant.</i>",
    recentInvoicesTitle: "💳 <b>Dernières Factures de Dépôt</b>",

    helpTitle: "🆘 <b>Aide &amp; Politique Annonceur Payvora</b>",
    helpBullets: (minSlots, minRUsd, minRCoins, feePct) => [
      "• <b>100% Bot Telegram :</b> Gérez dépôts, campagnes et révisions directement ici.",
      "• <b>Devise &amp; Coins :</b> <b>1,000 Coins = $1.00 USD</b> avec précision décimale exacte.",
      `• <b>Minimums de Campagne :</b> Minimum <b>${minSlots} places</b> et <b>$${minRUsd}</b> (${minRCoins}) par travailleur.`,
      `• <b>Frais Plateforme :</b> ${feePct}% facturés une fois au lancement ; les fonds travailleurs restent protégés en escrow.`,
      "• <b>Dépôts Automatiques :</b> Crédités uniquement après confirmation finale vérifiée.",
      "• <b>Isolation :</b> Vous seul approuvez ou rejetez les preuves de vos propres tâches.",
      "• <b>Annulations :</b> Les fonds escrow inutilisés des places ouvertes sont remboursés automatiquement.",
    ],
    helpSupportLine: (h) => `📩 Support : <b>${h}</b>`,
    helpCancelTip: "💡 Astuce : tapez <code>/cancel</code> pour quitter une étape ou <code>/language</code> pour changer de langue.",

    langMenuTitle: "🌐 <b>Langue du Bot Annonceur</b>",
    langMenuBody: (cur) => `Langue actuelle : <b>${cur}</b>\n\nChoisissez votre langue préférée ci-dessous :`,
    langUpdatedBanner: (lbl) => `✅ Langue changée en <b>${lbl}</b>. Votre clavier a été actualisé.`,
  },
};

export function getAdvBotTexts(lang: BotLang = "en"): AdvBotTexts {
  return ADV_BOT_TEXTS[lang] || ADV_BOT_TEXTS.en;
}
