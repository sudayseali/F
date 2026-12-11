import React, { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useNavigate } from "react-router-dom";
import {
  X,
  Users,
  CheckSquare,
  Gift,
  Send,
  ExternalLink,
  Bell,
  CheckCheck,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import {
  useAlerts,
  type AlertCategory,
  type AlertPreferences,
  type UserNotification,
} from "../contexts/AlertsContext";
import { tgHaptics, openTgLink } from "../lib/telegram";
import { APP_CONFIG } from "../config/appConfig";
import { formatCoins, formatUsd, formatLocaleDate } from "../lib/utils";
import { PayvoraLoadingState } from "./PayvoraSpinner";
import { TaskPlatformBadge, detectTaskPlatform } from "./TaskPlatformIcon";
import { useI18n, type AppTranslations } from "../i18n";

function formatAlertDate(iso: string, t: AppTranslations, lang: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return t.alerts.justNow;
  if (diffMin < 60) return t.alerts.minsAgo(diffMin);
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t.alerts.hoursAgo(diffHr);
  return formatLocaleDate(ts, lang);
}

function getCategoryStyle(category: AlertCategory, t: AppTranslations) {
  switch (category) {
    case "referral":
      return { icon: Users, box: "bg-purple-500/15 text-purple-300 border-purple-500/25", label: t.alerts.catReferral };
    case "task":
      return { icon: CheckSquare, box: "bg-amber-500/15 text-amber-300 border-amber-500/25", label: t.alerts.catTask };
    case "offer":
      return { icon: Gift, box: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25", label: t.alerts.catOffer };
    default:
      return { icon: Bell, box: "bg-sky-500/15 text-sky-300 border-sky-500/25", label: t.alerts.catSystem };
  }
}

export function AlertsDrawer() {
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const {
    notifications,
    unreadCount,
    prefs,
    loading,
    savingPrefs,
    isDrawerOpen,
    drawerTab,
    setDrawerTab,
    closeAlertsDrawer,
    markAsRead,
    updatePrefs,
  } = useAlerts();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAlertsDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawerOpen, closeAlertsDrawer]);

  const prefRows: {
    key: keyof AlertPreferences;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }[] = [
    {
      key: "telegram_push",
      title: t.alerts.prefTgTitle,
      desc: t.alerts.prefTgDesc(APP_CONFIG.telegram.botUsername),
      icon: Send,
      accent: "bg-sky-500/15 text-sky-300 border-sky-500/25",
    },
    {
      key: "referral",
      title: t.alerts.prefRefTitle,
      desc: t.alerts.prefRefDesc,
      icon: Users,
      accent: "bg-purple-500/15 text-purple-300 border-purple-500/25",
    },
    {
      key: "task",
      title: t.alerts.prefTaskTitle,
      desc: t.alerts.prefTaskDesc,
      icon: CheckSquare,
      accent: "bg-amber-500/15 text-amber-300 border-amber-500/25",
    },
    {
      key: "offer",
      title: t.alerts.prefOfferTitle,
      desc: t.alerts.prefOfferDesc,
      icon: Gift,
      accent: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    },
  ];

  const handleNotificationClick = async (item: UserNotification) => {
    tgHaptics.impact("light");
    if (!item.is_read) {
      await markAsRead(item.id);
    }
    if (item.action_url && item.action_url.startsWith("/")) {
      closeAlertsDrawer();
      navigate(item.action_url);
    }
  };

  return (
    <AnimatePresence>
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeAlertsDrawer}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Sheet Container */}
          <motion.div
            initial={prefersReducedMotion ? false : { y: "100%", opacity: 0.8 }}
            animate={{ y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Notifications Inbox & Preferences"
            className="relative z-10 w-full max-w-md md:max-w-lg max-h-[85dvh] bg-[#060c1a] border-t sm:border border-white/[0.1] rounded-t-3xl sm:rounded-3xl flex flex-col shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 pt-4 pb-3 border-b border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center text-[#38bdf8]">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h2
                      className="text-base font-extrabold text-white tracking-tight"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {t.alerts.title}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {unreadCount > 0 ? t.alerts.unreadLabel(unreadCount) : t.alerts.syncedWithBot(APP_CONFIG.telegram.botUsername)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeAlertsDrawer}
                  aria-label="Close"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-slate-300 cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Segmented Tabs: Inbox | Preferences */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0c162e] border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setDrawerTab("inbox");
                  }}
                  className={`min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    drawerTab === "inbox"
                      ? "bg-[#0284c7] text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{t.alerts.inbox}</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setDrawerTab("prefs");
                  }}
                  className={`min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    drawerTab === "prefs"
                      ? "bg-[#0284c7] text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t.alerts.preferences}</span>
                </button>
              </div>
            </div>

            {/* Body */}
            {drawerTab === "inbox" ? (
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
                {unreadCount > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        tgHaptics.selection();
                        markAsRead();
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-bold text-sky-300 cursor-pointer transition"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>{t.alerts.markAllRead}</span>
                    </button>
                  </div>
                )}

                {loading && notifications.length === 0 ? (
                  <PayvoraLoadingState message={t.alerts.loading} size="md" className="py-10" />
                ) : notifications.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <Bell className="w-8 h-8 text-slate-500 mx-auto" />
                    <p className="text-xs font-bold text-white">{t.alerts.emptyTitle}</p>
                    <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                      {t.alerts.emptyDesc}
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const meta = getCategoryStyle(item.category, t);
                    const Icon = meta.icon;
                    const taskMetaCat = typeof item.metadata?.category === "string" ? item.metadata.category : undefined;
                    const taskMetaUrl = typeof item.metadata?.target_url === "string" ? item.metadata.target_url : undefined;
                    const taskPlatform =
                      item.category === "task"
                        ? detectTaskPlatform({
                            category: taskMetaCat,
                            title: item.title,
                            description: item.message,
                            targetUrl: taskMetaUrl,
                          })
                        : null;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleNotificationClick(item)}
                        className={`w-full text-left rtl:text-right p-3.5 rounded-2xl border transition flex items-start gap-3 cursor-pointer ${
                          item.is_read
                            ? "bg-[#0c162e]/70 border-white/5 hover:border-white/15"
                            : "bg-sky-500/10 border-sky-400/30 hover:border-sky-400/50"
                        }`}
                      >
                        {taskPlatform && taskPlatform !== "other" ? (
                          <TaskPlatformBadge
                            category={taskMetaCat}
                            title={item.title}
                            description={item.message}
                            targetUrl={taskMetaUrl}
                            size="sm"
                          />
                        ) : (
                          <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.box}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {item.title}
                            </span>
                            {typeof item.amount === "number" && item.amount > 0 && (
                              <span className="text-[11px] font-extrabold text-emerald-400 tabular-nums shrink-0">
                                {item.event_key?.startsWith("withdrawal")
                                  ? `-$${formatUsd(item.amount)}`
                                  : `+${formatCoins(item.amount)}`}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug line-clamp-2">
                            {item.message}
                          </p>
                          <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                            <span>
                              {meta.label} · {formatAlertDate(item.created_at, t, lang)}
                              {!item.is_read ? ` · ${t.alerts.unreadTag}` : ""}
                            </span>
                            {item.action_url && <ChevronRight className="w-3.5 h-3.5 text-slate-400 rtl:rotate-180" />}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-xs text-slate-300 leading-relaxed">
                  {t.alerts.prefsInfo(APP_CONFIG.telegram.botUsername)}
                </div>

                {prefRows.map((row) => {
                  const Icon = row.icon;
                  const enabled = prefs[row.key];
                  return (
                    <div
                      key={row.key}
                      className="card-glass-dark p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${row.accent}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{row.title}</p>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {row.desc}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={row.title}
                        disabled={savingPrefs}
                        onClick={() => updatePrefs({ [row.key]: !enabled })}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                          enabled
                            ? "bg-[#0284c7] border-sky-400/50"
                            : "bg-slate-800 border-white/10"
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                            enabled ? "translate-x-6 rtl:-translate-x-6" : "translate-x-1 rtl:-translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.impact("light");
                    closeAlertsDrawer();
                    openTgLink(APP_CONFIG.telegram.botUrl);
                  }}
                  className="w-full min-h-[44px] py-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-extrabold text-[#38bdf8] flex items-center justify-center gap-1.5 transition active:scale-98 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.alerts.openBotChat(APP_CONFIG.telegram.botUsername)}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
