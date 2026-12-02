// ============================================================================
// PAYVORA APP CONFIGURATION
// Waxaad halkan si toos ah uga beddeli kartaa dhammaan xogta guud ee app-ka
// (App details, Telegram links, Offerwalls, Payouts, Daily rewards & Referrals)
// ============================================================================

export const APP_CONFIG = {
  // App Branding
  appName: "Payvora",
  appDescription: "Earn crypto & cash completing simple offers, tasks & surveys",
  currencySymbol: "$",
  pointsRatio: 1000, // 1 USD = 1000 Points

  // Telegram Links & Socials
  telegram: {
    botUsername: "PayvoraBot", // e.g. @PayvoraBot
    botUrl: "https://t.me/PayvoraBot",
    communityUrl: "https://t.me/PayvoraCommunity",
    supportUrl: "https://t.me/PayvoraSupport",
  },

  // Daily Check-In Rewards
  rewards: {
    dailyCheckInPoints: 10, // +10 PTS ($0.01) every 24 hours
    referralBonusPercent: 10, // 10% lifetime commission on referrals
  },

  // Payout Configuration
  payouts: {
    minWithdrawalUsd: 1.00, // Minimum payout ($1.00)
    defaultMethod: "usdt" as const,
    supportedMethods: [
      {
        id: "usdt" as const,
        name: "USDT (TRC20)",
        min: 1.00,
        network: "TRON (TRC20)",
        placeholder: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
        desc: "Direct Tether USD payout to your TRC20 wallet",
      },
      {
        id: "usdt_bep20" as const,
        name: "USDT (BEP20)",
        min: 1.00,
        network: "BNB Smart Chain (BEP20)",
        placeholder: "0x1234567890abcdef1234567890abcdef12345678",
        desc: "Direct Tether USD payout on BNB Smart Chain (BEP20)",
      },
      {
        id: "trx" as const,
        name: "TRON (TRX)",
        min: 1.00,
        network: "TRON",
        placeholder: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
        desc: "Direct crypto payout to your TRON wallet",
      },
    ],
  },
};
