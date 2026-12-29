import React, { useState } from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import {
  ChevronRight,
  Check,
  Globe,
  ChevronDown,
  Loader2,
  Gift,
  Wallet,
  Users,
  Bell,
  Headphones,
  BadgeCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink } from "../lib/telegram";
import { APP_CONFIG } from "../config/appConfig";
import { formatCoins } from "../lib/utils";
import { useI18n, SUPPORTED_LANGUAGES, type BotLang } from "../i18n";
import { BalanceDisplay, useBalancePrivacy } from "../components/BalanceDisplay";

export function Profile() {
  const { user, runtimeConfig } = useTelegram();
  const { openAlertsDrawer, unreadCount } = useAlerts();
  const { lang, t, languageMeta, setLanguage, isUpdatingLanguage } = useI18n();
  const navigate = useNavigate();
  const [balanceHidden] = useBalancePrivacy();

  const [isLangOpen, setIsLangOpen] = useState(false);
  const [langNotice, setLangNotice] = useState<string | null>(null);

  const displayName = user?.first_name
    ? `${user.first_name} ${user.last_name || ""}`.trim()
    : (user?.username ? `@${user.username}` : t.profile.memberFallback);
  const initial = displayName.charAt(0).toUpperCase() || "P";

  const isActiveUser = (user?.status || "active") === "active";
  const isChannelVerified = user?.channel_joined !== false;

  const handleSelectLanguage = async (nextLang: BotLang) => {
    if (isUpdatingLanguage || nextLang === lang) {
      setIsLangOpen(false);
      return;
    }
    tgHaptics.selection();
    try {
      await setLanguage(nextLang);
      tgHaptics.notification("success");
      const meta = SUPPORTED_LANGUAGES.find((l) => l.code === nextLang);
      if (meta) {
        setLangNotice(t.profile.languageSavedMsg(meta.nativeLabel));
        setTimeout(() => setLangNotice(null), 2600);
      }
      setIsLangOpen(false);
    } catch {
      tgHaptics.notification("error");
    }
  };

  const menuItems = [
    {
      id: "referrals",
      label: t.profile.inviteTitle,
      subtitle: runtimeConfig.referralActive
        ? t.profile.inviteSubActive(runtimeConfig.referralBonusPercent)
        : t.profile.inviteSubPaused,
      icon: Gift,
      badgeCount: 0,
      action: () => navigate("/referrals"),
    },
    {
      id: "wallet",
      label: t.profile.wdHistoryTitle,
      subtitle: t.profile.wdHistorySub,
      icon: Wallet,
      badgeCount: 0,
      action: () => navigate("/wallet"),
    },
    {
      id: "community",
      label: t.profile.communityTitle,
      subtitle: t.profile.communitySub,
      icon: Users,
      badgeCount: 0,
      action: () => openTgLink(APP_CONFIG.telegram.communityUrl),
    },
    {
      id: "alerts",
      label: t.profile.alertsTitle,
      subtitle: t.profile.alertsSub(APP_CONFIG.telegram.botUsername),
      icon: Bell,
      badgeCount: unreadCount,
      action: () => {
        openAlertsDrawer(unreadCount > 0 ? "inbox" : "prefs");
      },
    },
    {
      id: "support",
      label: t.profile.supportTitle,
      subtitle: t.profile.supportSub,
      icon: Headphones,
      badgeCount: 0,
      action: () => navigate("/support"),
    },
  ];

  return (
    <div className="space-y-5 pb-4">
      {/* Clean Profile Header */}
      <section className="pt-2 flex items-center gap-4">
        <div className="relative shrink-0">
          <div className="w-14 h-14 rounded-full bg-[#181C23] border border-white/[0.1] flex items-center justify-center text-[#F5F7FA] text-xl font-bold">
            {initial}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1
              className="text-xl font-bold text-[#F5F7FA] tracking-[-0.02em] truncate"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {displayName}
            </h1>
            {isChannelVerified && (
              <BadgeCheck className="w-4 h-4 text-[#3B82F6] shrink-0" />
            )}
          </div>
          <p className="text-xs text-[#98A2B3] mt-0.5 tabular-nums select-text">
            {t.profile.tgIdPrefix} {user?.id ? user.id.toString() : t.profile.notConnected}
          </p>
          <p className="text-xs mt-1">
            <span className={`font-medium capitalize ${isActiveUser ? "text-[#22C58B]" : "text-[#E5A93B]"}`}>
              {isActiveUser ? t.profile.active : t.profile.suspended}
            </span>
            <span className="text-[#667085]"> · </span>
            <span className="text-[#98A2B3]">
              {isChannelVerified ? t.profile.channelVerified : t.profile.verificationPending}
            </span>
          </p>
        </div>
      </section>

      {/* Account Summary Strip */}
      <section className="surface-card grid grid-cols-2 divide-x divide-white/[0.06] rtl:divide-x-reverse overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-[#98A2B3] font-medium">{t.profile.accountId}</div>
          <div className="text-sm font-mono font-semibold text-[#F5F7FA] truncate tabular-nums select-text mt-1">
            {user?.id ? user.id.toString() : "—"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-[#98A2B3] font-medium">{t.profile.walletBalance}</div>
          <div className="mt-1">
            <BalanceDisplay amount={user?.balance || 0} hidden={balanceHidden} size="compact" className="text-sm" />
          </div>
          <div className="text-[11px] text-[#667085] tabular-nums mt-0.5">
            {balanceHidden ? "••••••" : `≈ ${formatCoins(user?.balance || 0)}`}
          </div>
        </div>
      </section>

      {/* Language Picker */}
      <section className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setIsLangOpen((prev) => !prev);
          }}
          className="w-full min-h-[60px] p-4 flex items-center justify-between text-left rtl:text-right hover:bg-white/[0.025] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
            <div className="w-9 h-9 rounded-xl bg-[#181C23] border border-white/[0.07] text-[#F5F7FA] flex items-center justify-center shrink-0">
              {isUpdatingLanguage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Globe className="w-[18px] h-[18px]" strokeWidth={1.8} />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F5F7FA]">{t.profile.languageTitle}</div>
              <div className="text-xs text-[#98A2B3] truncate">{t.profile.languageSubtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-[#98A2B3] flex items-center gap-1.5">
              <span>{languageMeta.flag}</span>
              <span>{languageMeta.nativeLabel}</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#667085] transition-transform ${
                isLangOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </button>

        {langNotice && (
          <div className="mx-4 mb-3 px-3 py-2 rounded-lg bg-[#22C58B]/10 border border-[#22C58B]/20 text-xs font-medium text-[#22C58B] flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{langNotice}</span>
          </div>
        )}

        {isLangOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
            <div className="grid grid-cols-2 gap-2 pt-1">
              {SUPPORTED_LANGUAGES.map((item) => {
                const isSelected = item.code === lang;
                return (
                  <button
                    key={item.code}
                    type="button"
                    disabled={isUpdatingLanguage}
                    onClick={() => void handleSelectLanguage(item.code)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-1.5 transition cursor-pointer ${
                      isSelected
                        ? "bg-[#181C23] border-white/25 text-[#F5F7FA]"
                        : "bg-[#0B0D10] border-white/[0.07] text-[#98A2B3] hover:text-[#F5F7FA] hover:border-white/[0.15]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0">{item.flag}</span>
                      <span className="truncate">{item.nativeLabel}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#F5F7FA] shrink-0" />}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#667085] text-center">
              {t.profile.languageSyncedHint(APP_CONFIG.telegram.botUsername)}
            </p>
          </div>
        )}
      </section>

      {/* Settings List */}
      <section className="surface-card divide-y divide-white/[0.06] overflow-hidden">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                item.action();
              }}
              className="w-full min-h-[60px] p-4 flex items-center justify-between text-left rtl:text-right hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
                <div className="w-9 h-9 rounded-xl bg-[#181C23] border border-white/[0.07] flex items-center justify-center text-[#F5F7FA] shrink-0">
                  <Icon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F5F7FA] flex items-center gap-2">
                    <span className="truncate">{item.label}</span>
                    {item.badgeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold tabular-nums leading-none">
                        {item.badgeCount > 99 ? "99+" : item.badgeCount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#98A2B3] truncate mt-0.5">{item.subtitle}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 rtl:rotate-180" />
            </button>
          );
        })}
      </section>
    </div>
  );
}
