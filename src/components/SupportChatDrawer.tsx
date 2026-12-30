import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bot, ExternalLink, Send, ShieldCheck, X } from "lucide-react";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics, SUPPORT_CHAT_OPEN_EVENT } from "../lib/telegram";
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

const SUPPORT_FAB_ICON = "/assets/aistudio/file_000000004e249208a12ef696059e2c9e_53cea317.png";
const FAB_POS_STORAGE_KEY = "payvora_support_fab_pos";
const FAB_SIZE = 52;
const FAB_EDGE_MARGIN = 16;
const FAB_MIN_BOTTOM = 78;
const FAB_TOP_CLEARANCE = 76;

interface FabPosition {
  side: "left" | "right";
  bottomOffset: number;
}

function clampFabBottom(bottom: number): number {
  if (typeof window === "undefined") return FAB_MIN_BOTTOM;
  const maxBottom = Math.max(FAB_MIN_BOTTOM, window.innerHeight - FAB_TOP_CLEARANCE - FAB_SIZE);
  return Math.min(Math.max(Math.round(bottom), FAB_MIN_BOTTOM), maxBottom);
}

function readSavedFabPos(): FabPosition {
  if (typeof window === "undefined") {
    return { side: "right", bottomOffset: FAB_MIN_BOTTOM };
  }
  try {
    const raw = window.localStorage.getItem(FAB_POS_STORAGE_KEY);
    if (!raw) return { side: "right", bottomOffset: FAB_MIN_BOTTOM };
    const parsed = JSON.parse(raw) as Partial<FabPosition>;
    const side = parsed.side === "left" ? "left" : "right";
    const bottomOffset =
      typeof parsed.bottomOffset === "number" && Number.isFinite(parsed.bottomOffset)
        ? clampFabBottom(parsed.bottomOffset)
        : FAB_MIN_BOTTOM;
    return { side, bottomOffset };
  } catch {
    return { side: "right", bottomOffset: FAB_MIN_BOTTOM };
  }
}

function saveFabPos(pos: FabPosition): void {
  try {
    window.localStorage.setItem(FAB_POS_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage quota or restricted WebView errors
  }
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
  const dim = size === "md" ? "w-9 h-9" : "w-8 h-8";
  const iconDim = size === "md" ? "w-4.5 h-4.5" : "w-4 h-4";
  return (
    <div
      aria-hidden="true"
      className={`${dim} rounded-xl shrink-0 bg-[#EEF4FF] border border-[#D4E3FF] flex items-center justify-center text-[#0D5BFF]`}
    >
      <Bot className={iconDim} strokeWidth={2} />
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
  const [topic, setTopic] = useState<SupportTopicKey>("general");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [botTyping, setBotTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sessionBubbles, setSessionBubbles] = useState<SessionChatBubble[]>([]);

  const [fabPos, setFabPos] = useState<FabPosition>(() => readSavedFabPos());
  const [dragCoords, setDragCoords] = useState<{ left: number; top: number } | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    moved: boolean;
  } | null>(null);

  const isOnSupportPage = location.pathname.startsWith("/support");

  useEffect(() => {
    const handleResize = () => {
      setFabPos((prev) => {
        const clamped = clampFabBottom(prev.bottomOffset);
        if (clamped === prev.bottomOffset) return prev;
        return { ...prev, bottomOffset: clamped };
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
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
    void loadHistory();
    scrollToBottom();
    window.setTimeout(() => inputRef.current?.focus(), 180);
  }, [location.pathname, loadHistory, scrollToBottom]);

  useEffect(() => {
    const onOpenEvent = () => {
      handleOpen();
    };
    window.addEventListener(SUPPORT_CHAT_OPEN_EVENT, onOpenEvent);
    return () => window.removeEventListener(SUPPORT_CHAT_OPEN_EVENT, onOpenEvent);
  }, [handleOpen]);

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

  const handleFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const btnRect = e.currentTarget.getBoundingClientRect();
    const startLeft = btnRect.left - containerRect.left;
    const startTop = btnRect.top - containerRect.top;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft,
      startTop,
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
  };

  const handleFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    const container = containerRef.current;
    if (!state || state.pointerId !== e.pointerId || !container) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    if (!state.moved && Math.hypot(dx, dy) < 8) return;

    state.moved = true;
    const containerRect = container.getBoundingClientRect();
    const minLeft = FAB_EDGE_MARGIN;
    const maxLeft = Math.max(minLeft, containerRect.width - FAB_SIZE - FAB_EDGE_MARGIN);
    const minTop = FAB_TOP_CLEARANCE;
    const maxTop = Math.max(minTop, window.innerHeight - FAB_MIN_BOTTOM - FAB_SIZE);

    const nextLeft = Math.min(Math.max(state.startLeft + dx, minLeft), maxLeft);
    const nextTop = Math.min(Math.max(state.startTop + dy, minTop), maxTop);
    setDragCoords({ left: nextLeft, top: nextTop });
  };

  const finishFabPointer = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const state = dragStateRef.current;
    const container = containerRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const wasMoved = state.moved;
    dragStateRef.current = null;
    setDragCoords(null);

    if (!wasMoved) {
      if (!cancelled) {
        handleOpen();
      }
      return;
    }

    if (cancelled || !container) return;

    const containerRect = container.getBoundingClientRect();
    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    const finalCenterX = state.startLeft + dx + FAB_SIZE / 2;
    const finalTop = state.startTop + dy;
    const nextSide: "left" | "right" =
      finalCenterX < containerRect.width / 2 ? "left" : "right";
    const nextBottomOffset = clampFabBottom(window.innerHeight - (finalTop + FAB_SIZE));

    const nextPos: FabPosition = { side: nextSide, bottomOffset: nextBottomOffset };
    setFabPos(nextPos);
    saveFabPos(nextPos);
    tgHaptics.selection();
  };

  if (!user || authError || isOnSupportPage) {
    return null;
  }

  return (
    <>
      {/* Draggable Floating Support Launcher with User 3D Headset Icon */}
      {!isOpen && !isAlertsOpen && (
        <div
          ref={containerRef}
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-lg md:max-w-2xl pointer-events-none z-30"
        >
          <button
            type="button"
            onPointerDown={handleFabPointerDown}
            onPointerMove={handleFabPointerMove}
            onPointerUp={(e) => finishFabPointer(e, false)}
            onPointerCancel={(e) => finishFabPointer(e, true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleOpen();
              }
            }}
            aria-label={botCopy.openAria}
            title={t.support.title}
            style={
              dragCoords
                ? {
                    left: `${dragCoords.left}px`,
                    top: `${dragCoords.top}px`,
                    touchAction: "none",
                  }
                : {
                    [fabPos.side]: `${FAB_EDGE_MARGIN}px`,
                    bottom: `${fabPos.bottomOffset}px`,
                    touchAction: "none",
                  }
            }
            className={`support-fab-btn pointer-events-auto absolute w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-white border border-[#DCE8FF] shadow-[0_8px_24px_rgba(13,91,255,0.22)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/40 select-none ${
              dragCoords
                ? "scale-105 cursor-grabbing shadow-[0_14px_32px_rgba(13,91,255,0.34)]"
                : "cursor-grab active:scale-95 transition-[left,right,bottom,transform,box-shadow] duration-200 ease-out"
            }`}
          >
            <img
              src={SUPPORT_FAB_ICON}
              alt={t.support.title}
              draggable={false}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-8 h-8 object-contain pointer-events-none select-none drop-shadow-[0_2px_6px_rgba(13,91,255,0.28)]"
            />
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
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-[#0B1528]/40 backdrop-blur-[2px]"
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0.96 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0.96 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-lg md:max-w-2xl h-[82vh] max-h-[680px] rounded-t-3xl bg-white border-t border-x border-[#E2ECFB] shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-[#D5E2F6]" />
              </div>

              <div className="px-4 py-2.5 border-b border-[#EEF3FC] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <SupportBotAvatar size="md" />
                  <div className="min-w-0">
                    <h2
                      className="text-sm font-bold text-[#0B1528] tracking-tight truncate"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {botCopy.botName}
                    </h2>
                    <p className="text-xs text-[#5B6B84] truncate">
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
                    className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-[#0D5BFF] hover:bg-[#EEF4FF] transition inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span>{botCopy.allTicketsBtn}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label={botCopy.closeAria}
                    className="min-w-[40px] min-h-[40px] rounded-xl text-[#5B6B84] hover:text-[#0B1528] hover:bg-[#F2F6FE] flex items-center justify-center transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F7FAFF]">
                <div className="flex items-start gap-2.5 max-w-[92%]">
                  <SupportBotAvatar size="sm" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#8A99B0]">
                      <span className="font-semibold text-[#0B1528]">{botCopy.botName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{botCopy.justNow}</span>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-white border border-[#E4ECFA] text-[13px] text-[#0B1528] leading-relaxed select-text">
                      {botCopy.welcomeMessage(user.first_name)}
                    </div>
                  </div>
                </div>

                {!loadingHistory &&
                  tickets.map((ticket) => {
                    const topicKey = (TOPICS.includes(ticket.category as SupportTopicKey)
                      ? ticket.category
                      : "general") as SupportTopicKey;
                    const catLabel = t.support.topics[topicKey] || ticket.category;

                    return (
                      <div key={ticket.id} className="space-y-3">
                        <div className="flex justify-end">
                          <div className="max-w-[85%] space-y-1 flex flex-col items-end">
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-tr-md rtl:rounded-tr-2xl rtl:rounded-tl-md bg-[#0D5BFF] text-white text-[13px] font-medium leading-relaxed whitespace-pre-wrap break-words select-text">
                              {ticket.message}
                            </div>
                            <div className="text-[11px] text-[#8A99B0] font-mono tabular-nums">
                              {ticket.reference} · {catLabel} · {formatLocaleDate(ticket.created_at, lang)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 max-w-[92%]">
                          <SupportBotAvatar size="sm" />
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-[#8A99B0]">
                              <span className="font-semibold text-[#0B1528]">{botCopy.botName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{botCopy.autoReplyMeta}</span>
                            </div>
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-white border border-[#E4ECFA] text-[13px] text-[#334563] leading-relaxed select-text">
                              {botCopy.encouragingReply(ticket.reference, topicKey)}
                            </div>
                          </div>
                        </div>

                        {ticket.admin_reply && (
                          <div className="flex items-start gap-2.5 max-w-[92%]">
                            <div
                              aria-hidden="true"
                              className="w-8 h-8 rounded-xl shrink-0 bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px] text-[#8A99B0]">
                                <span className="font-semibold text-emerald-700">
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
                              <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-emerald-50 border border-emerald-200 text-[13px] text-[#0B1528] leading-relaxed whitespace-pre-wrap break-words select-text">
                                {ticket.admin_reply}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {sessionBubbles.map((item) =>
                  item.role === "user" ? (
                    <div key={item.id} className="flex justify-end">
                      <div className="max-w-[85%] space-y-1 flex flex-col items-end">
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tr-md rtl:rounded-tr-2xl rtl:rounded-tl-md bg-[#0D5BFF] text-white text-[13px] font-medium leading-relaxed whitespace-pre-wrap break-words select-text">
                          {item.text}
                        </div>
                        <div className="text-[11px] text-[#8A99B0] font-mono tabular-nums">
                          {item.reference ? `${item.reference} · ` : ""}
                          {botCopy.justNow}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div key={item.id} className="flex items-start gap-2.5 max-w-[92%]">
                      <SupportBotAvatar size="sm" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#8A99B0]">
                          <span className="font-semibold text-[#0B1528]">{botCopy.botName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{botCopy.autoReplyMeta}</span>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-md rtl:rounded-tl-2xl rtl:rounded-tr-md bg-white border border-[#DCE7FF] text-[13px] text-[#0B1528] leading-relaxed select-text">
                          {item.text}
                        </div>
                      </div>
                    </div>
                  )
                )}

                {botTyping && (
                  <div className="flex items-start gap-2.5 max-w-[85%]">
                    <SupportBotAvatar size="sm" />
                    <div className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#5B6B84]">
                        {botCopy.typingLabel}
                      </span>
                      <div className="px-4 py-3 rounded-2xl rounded-tl-md bg-white border border-[#E4ECFA] inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0D5BFF] animate-bounce [animation-delay:0ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0D5BFF] animate-bounce [animation-delay:120ms]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0D5BFF] animate-bounce [animation-delay:240ms]" />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>

              <div className="border-t border-[#EEF3FC] bg-white px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5 shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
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
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition whitespace-nowrap cursor-pointer ${
                          active
                            ? "bg-[#EEF4FF] border-[#0D5BFF]/40 text-[#0D5BFF]"
                            : "bg-white border-[#E4ECFA] text-[#5B6B84] hover:text-[#0B1528]"
                        }`}
                      >
                        {t.support.topics[item]}
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <p className="text-xs font-medium text-red-600 px-1" role="alert">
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
                    className="flex-1 min-h-[44px] max-h-[110px] px-3.5 py-2.5 rounded-2xl bg-[#F5F8FF] border border-[#DCE7F8] focus:border-[#0D5BFF] focus:outline-none text-sm text-[#0B1528] placeholder:text-[#8A99B0] resize-none select-text leading-snug"
                  />
                  <button
                    type="submit"
                    disabled={sending || draft.trim().length === 0}
                    aria-label={botCopy.sendAria}
                    className="btn-primary w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center shrink-0 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {sending ? (
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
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
