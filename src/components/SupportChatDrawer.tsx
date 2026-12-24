import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bot, ExternalLink, Headphones, Send, ShieldCheck, X } from "lucide-react";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { formatLocaleDate } from "../lib/utils";
import { useTelegram } from "../contexts/TelegramContext";
import { useAlerts } from "../contexts/AlertsContext";
import { useI18n } from "../i18n";
import { getSupportBotCopy, type SupportTopicKey } from "../lib/supportBotReplies";

interface SupportTicketRow {
  id: string;
  reference: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
}

interface SessionChatBubble {
  id: string;
  role: "user" | "bot";
  text: string;
  reference?: string;
  topic?: SupportTopicKey;
  createdAt: string;
}

const TOPICS: SupportTopicKey[] = [
  "general",
  "tasks",
  "offers",
  "withdrawal",
  "account",
  "bug",
];

function inferTopicFromPath(pathname: string): SupportTopicKey {
  if (pathname.startsWith("/wallet")) return "withdrawal";
  if (pathname.startsWith("/tasks")) return "tasks";
  if (pathname.startsWith("/offerwall")) return "offers";
  if (pathname.startsWith("/profile")) return "account";
  return "general";
}

function buildAutoSubject(topicLabel: string, message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();
  const snippet = clean.length > 48 ? `${clean.slice(0, 48).trim()}...` : clean;
  return `${topicLabel}: ${snippet}`.slice(0, 120);
}

export function SupportBotAvatar({ size = "sm" }: { size?: "sm" | "md" }) {
  const dim = size === "md" ? "w-10 h-10" : "w-8 h-8";
  const iconDim = size === "md" ? "w-5 h-5" : "w-4 h-4";
  return (
    <div
      aria-hidden="true"
      className={`${dim} rounded-full shrink-0 bg-gradient-to-br from-[#0284c7] via-[#0ea5e9] to-[#4f46e5] border border-sky-300/35 flex items-center justify-center text-white shadow-md shadow-sky-900/40`}
    >
      <Bot className={iconDim} strokeWidth={2.2} />
    </div>
  );
}

export function SupportChatDrawer() {
  const { user, authError } = useTelegram();
  const { isDrawerOpen: isAlertsOpen } = useAlerts();
  const { t, lang } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const botCopy = useMemo(() => getSupportBotCopy(lang), [lang]);

  const [isOpen, setIsOpen] = useState(false);
  const [iconFallback, setIconFallback] = useState(false);
  const [topic, setTopic] = useState<SupportTopicKey>("general");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [botTyping, setBotTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sessionBubbles, setSessionBubbles] = useState<SessionChatBubble[]>([]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const loadedForUserRef = useRef<string | null>(null);

  const isOnSupportPage = location.pathname.startsWith("/support");

  const clearTypingTimer = useCallback(() => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTypingTimer();
  }, [clearTypingTimer]);

  useEffect(() => {
    if (isAlertsOpen && isOpen) {
      setIsOpen(false);
    }
  }, [isAlertsOpen, isOpen]);

  useEffect(() => {
    if (isOnSupportPage && isOpen) {
      setIsOpen(false);
    }
  }, [isOnSupportPage, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const scrollToBottom = useCallback(() => {
    window.setTimeout(() => {
      endRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "end",
      });
    }, 60);
  }, [prefersReducedMotion]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await invokeEdgeFunction<{ tickets: SupportTicketRow[] }>("support", {
        action: "list",
      });
      const list = Array.isArray(res?.tickets) ? res.tickets : [];
      const fetchedRefs = new Set(list.map((row) => row.reference));
      setSessionBubbles((prev) =>
        prev.filter((bubble) => !bubble.reference || !fetchedRefs.has(bubble.reference))
      );
      // Show oldest-to-newest inside the chat thread (capped to recent 12 so the drawer stays snappy)
      setTickets(list.slice(0, 12).reverse());
    } catch {
      // Soft failure so chat composer stays ready
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const handleOpen = useCallback(() => {
    tgHaptics.impact("light");
    setErrorMsg(null);
    setTopic(inferTopicFromPath(location.pathname));
    setIsOpen(true);

    loadedForUserRef.current = user?.uuid ?? null;
    void loadHistory();

    scrollToBottom();
    window.setTimeout(() => inputRef.current?.focus(), 180);
  }, [location.pathname, user?.uuid, loadHistory, scrollToBottom]);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [isOpen, tickets.length, sessionBubbles.length, botTyping, scrollToBottom]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sending) return;

    const cleanMessage = draft.trim();
    if (cleanMessage.length < 5) {
      tgHaptics.notification("warning");
      setErrorMsg(botCopy.minMessageHint);
      return;
    }

    setSending(true);
    setErrorMsg(null);
    tgHaptics.impact("medium");

    const topicLabel = t.support.topics[topic] || topic;
    const subject = buildAutoSubject(topicLabel, cleanMessage);

    try {
      const res = await invokeEdgeFunction<{
        ticketId: string;
        reference: string;
        createdAt: string;
      }>("support", {
        category: topic,
        subject,
        message: cleanMessage,
      });

      const reference =
        res.reference || `SUP-${String(res.ticketId || "").slice(0, 8).toUpperCase()}`;
      const sentAt = res.createdAt || new Date().toISOString();

      setDraft("");
      setSessionBubbles((prev) => [
        ...prev,
        {
          id: `usr-${res.ticketId || Date.now()}`,
          role: "user",
          text: cleanMessage,
          reference,
          topic,
          createdAt: sentAt,
        },
      ]);

      tgHaptics.notification("success");
      clearTypingTimer();

      const replyBubble: SessionChatBubble = {
        id: `bot-${res.ticketId || Date.now()}`,
        role: "bot",
        text: botCopy.encouragingReply(reference, topic),
        reference,
        topic,
        createdAt: new Date().toISOString(),
      };

      if (prefersReducedMotion) {
        setSessionBubbles((prev) => [...prev, replyBubble]);
      } else {
        setBotTyping(true);
        typingTimerRef.current = window.setTimeout(() => {
          setBotTyping(false);
          setSessionBubbles((prev) => [...prev, replyBubble]);
          typingTimerRef.current = null;
        }, 420);
      }
    } catch (err: any) {
      tgHaptics.notification("error");
      setErrorMsg(err?.message || t.support.errSendFailed);
    } finally {
      setSending(false);
    }
  };

  if (!user || authError || isOnSupportPage) {
    return null;
  }

  return (
    <>
      {/* Subtle compact floating Support launcher anchored inside the app column above bottom nav */}
      {!isOpen && !isAlertsOpen && (
        <div className="fixed bottom-[78px] left-1/2 -translate-x-1/2 w-full max-w-md md:max-w-2xl pointer-events-none z-30 px-4 flex justify-end rtl:justify-start">
          <button
            type="button"
            onClick={handleOpen}
            aria-label={botCopy.openAria}
            title={t.support.title}
            className="pointer-events-auto w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#0b1733]/95 border border-sky-400/45 shadow-[0_8px_24px_rgba(2,132,199,0.35)] hover:border-sky-300 active:scale-95 transition-all duration-150 flex items-center justify-center backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
          >
            {iconFallback ? (
              <Headphones className="w-5 h-5 text-sky-300" />
            ) : (
              <img
                src={ASSETS_3D.supportHeadset}
                alt={t.support.title}
                referrerPolicy="no-referrer"
                onError={() => setIconFallback(true)}
                className="w-7 h-7 object-contain drop-shadow-[0_2px_6px_rgba(56,189,248,0.5)]"
              />
            )}
          </button>
        </div>
      )}

      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center"
            role="dialog"
            aria-modal="true"
            aria-label={botCopy.botName}
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            />

            {/* Bottom-Sheet Chat Panel */}
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0.96 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0.96 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-md md:max-w-2xl h-[82vh] max-h-[680px] rounded-t-3xl bg-[#070f22] border-t border-x border-white/10 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Drag Handle */}
              <div className="pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-white/15" />
              </div>

              {/* Header */}
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <SupportBotAvatar size="md" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-white tracking-tight truncate">
                      {botCopy.botName}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {botCopy.chatSubtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      tgHaptics.impact("light");
                      setIsOpen(false);
                      navigate("/support");
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl text-[11px] font-semibold text-sky-300 hover:bg-sky-500/10 transition inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span>{botCopy.allTicketsBtn}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label={botCopy.closeAria}
                    className="min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                {/* Bot Welcome Message */}
                <div className="flex items-start gap-2.5 max-w-[92%]">
                  <SupportBotAvatar size="sm" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="font-bold text-sky-300">{botCopy.botName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{botCopy.justNow}</span>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-[#0f1c38] border border-white/[0.08] text-[13px] text-slate-100 leading-relaxed select-text">
                      {botCopy.welcomeMessage(user.first_name)}
                    </div>
                  </div>
                </div>

                {/* Previous Ticket History */}
                {!loadingHistory &&
                  tickets.map((ticket) => {
                    const topicKey = (TOPICS.includes(ticket.category as SupportTopicKey)
                      ? ticket.category
                      : "general") as SupportTopicKey;
                    const catLabel = t.support.topics[topicKey] || ticket.category;

                    return (
                      <div key={ticket.id} className="space-y-3">
                        {/* User message */}
                        <div className="flex justify-end">
                          <div className="max-w-[85%] space-y-1 flex flex-col items-end">
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-tr-md rtl:rounded-tr-2xl rtl:rounded-tl-md bg-gradient-to-br from-[#0284c7] to-[#1d4ed8] text-[13px] text-white leading-relaxed whitespace-pre-wrap break-words select-text shadow-sm">
                              {ticket.message}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {ticket.reference} · {catLabel} ·{" "}
                              {formatLocaleDate(ticket.created_at, lang)}
                            </div>
                          </div>
                        </div>

                        {/* Bot Encouraging Acknowledgment */}
                        <div className="flex items-start gap-2.5 max-w-[92%]">
                          <SupportBotAvatar size="sm" />
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span className="font-bold text-sky-300">{botCopy.botName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{botCopy.autoReplyMeta}</span>
                            </div>
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-[#0f1c38] border border-white/[0.08] text-[13px] text-slate-200 leading-relaxed select-text">
                              {botCopy.encouragingReply(ticket.reference, topicKey)}
                            </div>
                          </div>
                        </div>

                        {/* Real Admin Reply if available */}
                        {ticket.admin_reply && (
                          <div className="flex items-start gap-2.5 max-w-[92%]">
                            <div
                              aria-hidden="true"
                              className="w-8 h-8 rounded-full shrink-0 bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                <span className="font-bold text-emerald-300">
                                  {botCopy.adminName}
                                </span>
                                {ticket.replied_at && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      {formatLocaleDate(ticket.replied_at, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-emerald-500/10 border border-emerald-400/25 text-[13px] text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text">
                                {ticket.admin_reply}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {/* Newly Sent Bubbles in This Session */}
                {sessionBubbles.map((item) =>
                  item.role === "user" ? (
                    <div key={item.id} className="flex justify-end">
                      <div className="max-w-[85%] space-y-1 flex flex-col items-end">
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tr-md rtl:rounded-tr-2xl rtl:rounded-tl-md bg-gradient-to-br from-[#0284c7] to-[#1d4ed8] text-[13px] text-white leading-relaxed whitespace-pre-wrap break-words select-text shadow-sm">
                          {item.text}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {item.reference ? `${item.reference} · ` : ""}
                          {botCopy.justNow}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div key={item.id} className="flex items-start gap-2.5 max-w-[92%]">
                      <SupportBotAvatar size="sm" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-bold text-sky-300">{botCopy.botName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{botCopy.autoReplyMeta}</span>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-[#0f1c38] border border-sky-400/25 text-[13px] text-slate-100 leading-relaxed select-text">
                          {item.text}
                        </div>
                      </div>
                    </div>
                  )
                )}

                {/* Brief Typing Indicator */}
                {botTyping && (
                  <div className="flex items-start gap-2.5 max-w-[85%]">
                    <SupportBotAvatar size="sm" />
                    <div className="space-y-1">
                      <span className="block text-[11px] font-bold text-sky-300">
                        {botCopy.typingLabel}
                      </span>
                      <div className="px-4 py-3 rounded-2xl rounded-tl-md bg-[#0f1c38] border border-white/[0.08] inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-bounce [animation-delay:0ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-bounce [animation-delay:120ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-bounce [animation-delay:240ms]" />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>

              {/* Topic Selector + Composer */}
              <div className="border-t border-white/[0.08] bg-[#050b18] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2 shrink-0">
                {/* Smart interactive topic tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {TOPICS.map((item) => {
                    const active = topic === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          tgHaptics.selection();
                          setTopic(item);
                        }}
                        className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap cursor-pointer ${
                          active
                            ? "bg-sky-500/20 border-sky-400/60 text-sky-300"
                            : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {t.support.topics[item]}
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <p className="text-[11px] font-medium text-red-300 px-1" role="alert">
                    {errorMsg}
                  </p>
                )}

                <form onSubmit={handleSend} className="flex items-end gap-2">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={botCopy.composerPlaceholder}
                    className="flex-1 min-h-[44px] max-h-[110px] px-3.5 py-2.5 rounded-2xl bg-[#0b1329] border border-white/10 focus:border-sky-400/70 focus:outline-none text-sm text-white placeholder:text-slate-500 resize-none select-text leading-snug"
                  />
                  <button
                    type="submit"
                    disabled={sending || draft.trim().length === 0}
                    aria-label={botCopy.sendAria}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl btn-cyan-glow text-white flex items-center justify-center shrink-0 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {sending ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Send className="w-4 h-4 rtl:-scale-x-100" />
                    )}
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
