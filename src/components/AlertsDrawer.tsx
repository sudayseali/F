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
      return { icon: Users, box: "bg-[#EEF4FF] text-[#0B1528] border-[#E3ECFA]", label: t.alerts.catReferral };
    case "task":
      return { icon: CheckSquare, box: "bg-[#EEF4FF] text-[#D97706] border-[#E3ECFA]", label: t.alerts.catTask };
    case "offer":
      return { icon: Gift, box: "bg-[#EEF4FF] text-[#059669] border-[#E3ECFA]", label: t.alerts.catOffer };
    default:
      return { icon: Bell, box: "bg-[#EEF4FF] text-[#5B6B84] border-[#E3ECFA]", label: t.alerts.catSystem };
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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAlertsDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isDrawerOpen, closeAlertsDrawer]);

  const prefRows: {
    key: keyof AlertPreferences;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
  }[] = [
    {
      key: "telegram_push",
      title: t.alerts.prefTgTitle,
      desc: t.alerts.prefTgDesc(APP_CONFIG.telegram.botUsername),
      icon: Send,
      iconColor: "text-[#0D5BFF]",
    },
    {
      key: "referral",
      title: t.alerts.prefRefTitle,
      desc: t.alerts.prefRefDesc,
      icon: Users,
      iconColor: "text-[#0B1528]",
    },
    {
      key: "task",
      title: t.alerts.prefTaskTitle,
      desc: t.alerts.prefTaskDesc,
      icon: CheckSquare,
      iconColor: "text-[#D97706]",
    },
    {
      key: "offer",
      title: t.alerts.prefOfferTitle,
      desc: t.alerts.prefOfferDesc,
      icon: Gift,
      iconColor: "text-[#059669]",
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
            transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
            onClick={closeAlertsDrawer}
            className="fixed inset-0 bg-[#0B1528]/45"
          />

          {/* Sheet Container */}
          <motion.div
            initial={prefersReducedMotion ? false : { y: "100%", opacity: 0.92 }}
            animate={{ y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0.92 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Notifications Inbox & Preferences"
            className="relative z-10 w-full max-w-md md:max-w-lg max-h-[85dvh] bg-white border-t sm:border border-[#E3ECFA] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 pt-4 pb-3.5 border-b border-[#EEF3FC] space-y-3.5">
              <div className="w-9 h-1 rounded-full bg-[#DCE7F8] mx-auto sm:hidden -mt-1 mb-1" />

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    className="text-base font-semibold text-[#0B1528] tracking-tight"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {t.alerts.title}
                  </h2>
                  <p className="text-xs text-[#5B6B84] truncate mt-0.5">
                    {unreadCount > 0
                      ? t.alerts.unreadLabel(unreadCount)
                      : t.alerts.syncedWithBot(APP_CONFIG.telegram.botUsername)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeAlertsDrawer}
                  aria-label="Close"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#EEF4FF] hover:bg-[#E5EEFF] border border-[#E3ECFA] flex items-center justify-center text-[#5B6B84] hover:text-[#0B1528] cursor-pointer transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Segmented Tabs: Inbox | Preferences */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F5F8FF] border border-[#EEF3FC]">
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setDrawerTab("inbox");
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    drawerTab === "inbox"
                      ? "bg-white shadow-[0_1px_4px_rgba(13,91,255,0.08)] text-[#0B1528]"
                      : "text-[#5B6B84] hover:text-[#0B1528]"
                  }`}
                >
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.alerts.inbox}</span>
                  {unreadCount > 0 && (
                    <span className="text-[11px] font-semibold text-[#0D5BFF] tabular-nums">
                      · {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setDrawerTab("prefs");
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    drawerTab === "prefs"
                      ? "bg-white shadow-[0_1px_4px_rgba(13,91,255,0.08)] text-[#0B1528]"
                      : "text-[#5B6B84] hover:text-[#0B1528]"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.alerts.preferences}</span>
                </button>
              </div>
            </div>

            {/* Body */}
            {drawerTab === "inbox" ? (
              <div className="flex-1 overflow-y-auto">
                {unreadCount > 0 && (
                  <div className="flex justify-end px-4 py-2 border-b border-[#EEF3FC]">
                    <button
                      type="button"
                      onClick={() => {
                        tgHaptics.selection();
                        markAsRead();
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[#0D5BFF] hover:text-[#0B1528] hover:bg-[#F0F5FF] cursor-pointer transition"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>{t.alerts.markAllRead}</span>
                    </button>
                  </div>
                )}

                {loading && notifications.length === 0 ? (
                  <PayvoraLoadingState message={t.alerts.loading} size="md" className="py-12" />
                ) : notifications.length === 0 ? (
                  <div className="py-14 px-6 text-center space-y-2">
                    <Bell className="w-7 h-7 text-[#8A99B0] mx-auto" />
                    <p className="text-sm font-medium text-[#0B1528]">{t.alerts.emptyTitle}</p>
                    <p className="text-xs text-[#5B6B84] max-w-xs mx-auto leading-relaxed">
                      {t.alerts.emptyDesc}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#EEF3FC]">
                    {notifications.map((item) => {
                      const meta = getCategoryStyle(item.category, t);
                      const Icon = meta.icon;
                      const taskMetaCat =
                        typeof item.metadata?.category === "string"
                          ? item.metadata.category
                          : undefined;
                      const taskMetaUrl =
                        typeof item.metadata?.target_url === "string"
                          ? item.metadata.target_url
                          : undefined;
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
                          className={`w-full text-left rtl:text-right px-5 py-4 transition flex items-start gap-3 cursor-pointer hover:bg-[#F5F9FF] ${
                            item.is_read ? "bg-transparent" : "bg-[#0D5BFF]/[0.05]"
                          }`}
                        >
                          <div className="relative shrink-0 mt-0.5">
                            {taskPlatform && taskPlatform !== "other" ? (
                              <TaskPlatformBadge
                                category={taskMetaCat}
                                title={item.title}
                                description={item.message}
                                targetUrl={taskMetaUrl}
                                size="sm"
                              />
                            ) : (
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center ${meta.box}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                            )}
                            {!item.is_read && (
                              <span
                                aria-hidden="true"
                                className="w-2 h-2 rounded-full bg-[#0D5BFF] ring-2 ring-white absolute -top-0.5 -right-0.5"
                              />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-sm truncate ${
                                  item.is_read
                                    ? "font-medium text-[#24344D]"
                                    : "font-semibold text-[#0B1528]"
                                }`}
                              >
                                {item.title}
                              </span>
                              {typeof item.amount === "number" && item.amount > 0 && (
                                <span
                                  className={`text-xs font-semibold tabular-nums shrink-0 ${
                                    item.event_key?.startsWith("withdrawal")
                                      ? "text-[#0B1528]"
                                      : "text-[#059669]"
                                  }`}
                                >
                                  {item.event_key?.startsWith("withdrawal")
                                    ? `-$${formatUsd(item.amount)}`
                                    : `+${formatCoins(item.amount)}`}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5B6B84] mt-1 leading-relaxed line-clamp-2">
                              {item.message}
                            </p>
                            <div className="flex items-center justify-between mt-1.5 text-[11px] text-[#8A99B0] tabular-nums">
                              <span>
                                {meta.label} · {formatAlertDate(item.created_at, t, lang)}
                                {!item.is_read ? ` · ${t.alerts.unreadTag}` : ""}
                              </span>
                              {item.action_url && (
                                <ChevronRight className="w-3.5 h-3.5 text-[#8A99B0] rtl:rotate-180 shrink-0" />
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <p className="text-xs text-[#5B6B84] leading-relaxed">
                  {t.alerts.prefsInfo(APP_CONFIG.telegram.botUsername)}
                </p>

                <div className="rounded-xl bg-[#F5F8FF] border border-[#EEF3FC] divide-y divide-[#EEF3FC] overflow-hidden">
                  {prefRows.map((row) => {
                    const Icon = row.icon;
                    const enabled = prefs[row.key];
                    return (
                      <div
                        key={row.key}
                        className="px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0">
                            <Icon className={`w-4 h-4 ${row.iconColor}`} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#0B1528] truncate">
                              {row.title}
                            </p>
                            <p className="text-xs text-[#5B6B84] leading-snug mt-0.5">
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
                          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-60 ${
                            enabled
                              ? "bg-[#0D5BFF] border-[#0D5BFF]"
                              : "bg-[#D9E5F7] border-[#CBDBF5]"
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(11,21,40,0.18)] transition-transform ${
                              enabled
                                ? "translate-x-6 rtl:-translate-x-6"
                                : "translate-x-1 rtl:-translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    tgHaptics.impact("light");
                    closeAlertsDrawer();
                    openTgLink(APP_CONFIG.telegram.botUrl);
                  }}
                  className="btn-secondary w-full min-h-[46px] px-4 py-2.5 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.alerts.openBotChat(APP_CONFIG.telegram.botUsername)}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#8A99B0]" />
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
