import React, { useState } from "react";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { ChevronRight, Check, Globe, ChevronDown, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { tgHaptics, openTgLink } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { APP_CONFIG } from "../config/appConfig";
import { formatUsd, formatCoins } from "../lib/utils";
import { useI18n, SUPPORTED_LANGUAGES, type BotLang } from "../i18n";

export function Profile() {
  const { user, runtimeConfig } = useTelegram();
  const { openAlertsDrawer, unreadCount } = useAlerts();
  const { lang, t, languageMeta, setLanguage, isUpdatingLanguage } = useI18n();
  const navigate = useNavigate();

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
      icon3D: ASSETS_3D.giftBox,
      iconColor: "bg-purple-500/15",
      badgeCount: 0,
      action: () => navigate("/referrals")
    },
    {
      id: "wallet",
      label: t.profile.wdHistoryTitle,
      subtitle: t.profile.wdHistorySub,
      icon3D: ASSETS_3D.walletCoins,
      iconColor: "bg-amber-500/15",
      badgeCount: 0,
      action: () => navigate("/wallet")
    },
    {
      id: "community",
      label: t.profile.communityTitle,
      subtitle: t.profile.communitySub,
      icon3D: ASSETS_3D.rocket,
      iconColor: "bg-sky-500/15",
      badgeCount: 0,
      action: () => openTgLink(APP_CONFIG.telegram.communityUrl)
    },
    {
      id: "alerts",
      label: t.profile.alertsTitle,
      subtitle: t.profile.alertsSub(APP_CONFIG.telegram.botUsername),
      icon3D: ASSETS_3D.bellNotification,
      iconColor: "bg-cyan-500/15",
      badgeCount: unreadCount,
      action: () => {
        openAlertsDrawer(unreadCount > 0 ? "inbox" : "prefs");
      }
    },
    {
      id: "support",
      label: t.profile.supportTitle,
      subtitle: t.profile.supportSub,
      icon3D: ASSETS_3D.supportHeadset,
      iconColor: "bg-blue-500/15",
      badgeCount: 0,
      action: () => navigate("/support")
    }
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Profile Card */}
      <div className="card-glass-dark p-6 text-center relative overflow-hidden">
        <div className="absolute top-0 right-1/2 translate-x-1/2 w-40 h-40 bg-sky-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative inline-block mx-auto mb-3">
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#0284c7] via-[#0088cc] to-[#38bdf8] flex items-center justify-center text-white text-2xl font-black shadow-xl ring-4 ring-white/10">
            {initial}
          </div>
          {isChannelVerified && (
            <div className="absolute -bottom-0.5 -right-0.5 rtl:right-auto rtl:-left-0.5 w-5 h-5 rounded-full bg-[#0088cc] border-2 border-[#030712] flex items-center justify-center text-white shadow-sm">
              <Check className="w-2.5 h-2.5 stroke-[3.5]" />
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 mb-1">
          <h2 className="text-lg font-bold text-white tracking-tight">{displayName}</h2>
        </div>

        <p className="text-xs text-slate-400 mb-2 tabular-nums select-text">
          {t.profile.tgIdPrefix} {user?.id ? user.id.toString() : t.profile.notConnected}
        </p>

        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold shadow-sm border ${
            isActiveUser && isChannelVerified
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
              : "bg-amber-500/15 border-amber-500/30 text-amber-300"
          }`}
        >
          <span className="capitalize">{isActiveUser ? t.profile.active : t.profile.suspended}</span>
          <span>·</span>
          <span>{isChannelVerified ? t.profile.channelVerified : t.profile.verificationPending}</span>
        </div>
      </div>

      {/* Account Info Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">{t.profile.accountId}</div>
          <div className="text-sm font-mono font-bold text-white truncate tabular-nums select-text">
            {user?.id ? user.id.toString() : "—"}
          </div>
        </div>

        <div className="card-glass-dark p-3.5 rounded-2xl">
          <div className="text-[11px] text-slate-400 font-medium mb-0.5">{t.profile.walletBalance}</div>
          <div className="text-sm font-bold text-emerald-400 tabular-nums">
            ${formatUsd(user?.balance || 0)}
          </div>
          <div className="text-[11px] font-semibold text-amber-300/90 tabular-nums mt-0.5">
            ≈ {formatCoins(user?.balance || 0)}
          </div>
        </div>
      </div>

      {/* Synced Language Picker Card (Bot <-> Mini App) */}
      <div className="card-glass-dark rounded-2xl overflow-hidden border border-sky-500/20">
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setIsLangOpen((prev) => !prev);
          }}
          className="w-full min-h-[60px] p-4 flex items-center justify-between text-left rtl:text-right hover:bg-white/5 transition"
        >
          <div className="flex items-center gap-3 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/25 text-[#38bdf8] flex items-center justify-center shrink-0">
              {isUpdatingLanguage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Globe className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <span>{t.profile.languageTitle}</span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {t.profile.languageSubtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-[#0c162e] border border-white/10 text-xs font-bold text-sky-300 flex items-center gap-1.5">
              <span>{languageMeta.flag}</span>
              <span>{languageMeta.nativeLabel}</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                isLangOpen ? "rotate-180" : ""
              }`}
            />
          </div>
        </button>

        {langNotice && (
          <div className="mx-4 mb-3 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{langNotice}</span>
          </div>
        )}

        {isLangOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-white/5 space-y-3">
            <div className="grid grid-cols-2 gap-2 pt-2">
              {SUPPORTED_LANGUAGES.map((item) => {
                const isSelected = item.code === lang;
                return (
                  <button
                    key={item.code}
                    type="button"
                    disabled={isUpdatingLanguage}
                    onClick={() => void handleSelectLanguage(item.code)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-1.5 transition active:scale-95 ${
                      isSelected
                        ? "bg-[#0284c7]/25 border-sky-400/60 text-white shadow-sm"
                        : "bg-[#0c162e]/80 border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0">{item.flag}</span>
                      <span className="truncate">{item.nativeLabel}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 text-center">
              {t.profile.languageSyncedHint(APP_CONFIG.telegram.botUsername)}
            </p>
          </div>
        )}
      </div>

      {/* Menu Items List */}
      <div className="card-glass-dark divide-y divide-white/5 overflow-hidden rounded-2xl">
        {menuItems.map((item) => {
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                item.action();
              }}
              className="w-full min-h-[56px] p-4 flex items-center justify-between text-left rtl:text-right hover:bg-white/5 transition active:bg-white/10"
            >
              <div className="flex items-center gap-3 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.iconColor} border border-white/5 overflow-hidden`}>
                  <img
                    src={item.icon3D}
                    alt={item.label}
                    className="w-7 h-7 object-contain drop-shadow-sm"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>{item.label}</span>
                    {item.badgeCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[11px] font-extrabold tabular-nums">
                        {item.badgeCount > 99 ? "99+" : item.badgeCount}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 rtl:rotate-180" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
