import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Lock, MessageSquareText, RefreshCw, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgBackButton, tgHaptics } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { PayvoraLoadingState, SupportBotAvatar, TelegramModal } from "../components";
import { APP_CONFIG } from "../config/appConfig";
import { formatLocaleDate } from "../lib/utils";
import { useI18n } from "../i18n";
import { getSupportBotCopy } from "../lib/supportBotReplies";

type SupportCategory = "general" | "tasks" | "offers" | "withdrawal" | "account" | "bug";

const TOPIC_VALUES: SupportCategory[] = [
  "general",
  "tasks",
  "offers",
  "withdrawal",
  "account",
  "bug",
];

interface SubmittedTicket {
  ticketId: string;
  reference: string;
  createdAt: string;
}

interface SupportTicketItem {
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

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "resolved":
      return "text-emerald-300 bg-emerald-500/15 border-emerald-500/30";
    case "in_progress":
      return "text-amber-300 bg-amber-500/15 border-amber-500/30";
    case "closed":
      return "text-slate-300 bg-slate-500/15 border-slate-500/30";
    default:
      return "text-sky-300 bg-sky-500/15 border-sky-500/30";
  }
}

export function Support() {
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const botCopy = getSupportBotCopy(lang);

  const [category, setCategory] = useState<SupportCategory>("general");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<SubmittedTicket | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);

  const loadMyTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const res = await invokeEdgeFunction<{ tickets: SupportTicketItem[] }>("support", {
        action: "list",
      });
      setTickets(Array.isArray(res?.tickets) ? res.tickets : []);
    } catch {
      // Fail softly so users can still submit tickets even if history fails to load
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    tgBackButton.show(() => navigate(-1));
    void loadMyTickets();
    return () => tgBackButton.hide();
  }, [navigate, loadMyTickets]);

  const trimmedSubject = subject.trim();
  const trimmedMessage = message.trim();
  const canSubmit =
    !submitting &&
    trimmedSubject.length >= 3 &&
    trimmedSubject.length <= 120 &&
    trimmedMessage.length >= 5 &&
    trimmedMessage.length <= 2000;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      tgHaptics.notification("warning");
      setModalError(
        trimmedSubject.length < 3
          ? t.support.errSubjectMin
          : t.support.errMessageMin
      );
      return;
    }

    setSubmitting(true);
    tgHaptics.impact("medium");

    try {
      const res = await invokeEdgeFunction<{
        ticketId: string;
        reference: string;
        status: string;
        createdAt: string;
      }>("support", {
        category,
        subject: trimmedSubject,
        message: trimmedMessage,
      });

      tgHaptics.notification("success");
      setSubmittedTicket({
        ticketId: res.ticketId,
        reference: res.reference || `SUP-${String(res.ticketId || "").slice(0, 8).toUpperCase()}`,
        createdAt: res.createdAt || new Date().toISOString(),
      });
      setSubject("");
      setMessage("");
      void loadMyTickets();
    } catch (err: any) {
      tgHaptics.notification("error");
      setModalError(err?.message || t.support.errSendFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <button
        type="button"
        onClick={() => {
          tgHaptics.impact("light");
          navigate(-1);
        }}
        className="inline-flex items-center gap-1.5 min-h-[44px] px-1 text-xs font-bold text-[#38bdf8] active:opacity-70"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Hero Header Card */}
      <div className="card-glow-blue p-5 text-center relative overflow-hidden">
        <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
          <img
            src={ASSETS_3D.supportHeadset}
            alt="Payvora Admin Support"
            referrerPolicy="no-referrer"
            className="w-10 h-10 object-contain drop-shadow-[0_6px_12px_rgba(56,189,248,0.45)]"
          />
        </div>

        <h1 className="text-lg font-extrabold text-white tracking-tight">
          {t.support.title}
        </h1>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed max-w-xs mx-auto">
          {t.support.subtitle}
        </p>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-sky-300/90">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.support.confidentialInbox}</span>
        </div>
      </div>

      {submittedTicket ? (
        <div className="card-glass-dark p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base font-extrabold text-white tracking-tight">
              {t.support.sentTitle}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {t.support.sentDesc(APP_CONFIG.telegram.botUsername)}
            </p>
          </div>

          <div className="py-2.5 px-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-slate-300 flex items-center justify-between">
            <span>{t.support.reference}</span>
            <span className="font-mono font-bold text-white tabular-nums select-text">
              {submittedTicket.reference}
            </span>
          </div>

          {/* Payvora Support Bot encouraging reply */}
          <div className="text-left rtl:text-right flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#0f1c38] border border-sky-400/25">
            <SupportBotAvatar size="sm" />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className="font-bold text-sky-300">{botCopy.botName}</span>
                <span aria-hidden="true">·</span>
                <span>{botCopy.autoReplyMeta}</span>
              </div>
              <p className="text-xs text-slate-100 leading-relaxed select-text">
                {botCopy.encouragingReply(submittedTicket.reference, category)}
              </p>
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                setSubmittedTicket(null);
              }}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition whitespace-nowrap"
            >
              {t.support.sendAnother}
            </button>
            <button
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                navigate("/profile");
              }}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl btn-cyan-glow text-xs font-extrabold text-white transition whitespace-nowrap"
            >
              {t.support.backToProfile}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card-glass-dark p-5 space-y-4">
          {/* Topic / Category Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-200">
              {t.support.topic}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TOPIC_VALUES.map((topicVal) => {
                const active = category === topicVal;
                return (
                  <button
                    key={topicVal}
                    type="button"
                    onClick={() => {
                      tgHaptics.selection();
                      setCategory(topicVal);
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition whitespace-nowrap truncate ${
                      active
                        ? "bg-sky-500/20 border-sky-400/60 text-sky-300 shadow-sm"
                        : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]"
                    }`}
                  >
                    {t.support.topics[topicVal]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subject */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-subject" className="font-bold text-slate-200">
                {t.support.subject}
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {trimmedSubject.length}/120
              </span>
            </div>
            <input
              id="support-subject"
              type="text"
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t.support.subjectPlaceholder}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#050b18] border border-white/10 focus:border-sky-400/70 focus:outline-none text-sm text-white placeholder:text-slate-500 select-text"
              required
            />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-message" className="font-bold text-slate-200">
                {t.support.message}
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {trimmedMessage.length}/2000
              </span>
            </div>
            <textarea
              id="support-message"
              rows={5}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.support.messagePlaceholder}
              className="w-full px-3.5 py-3 rounded-xl bg-[#050b18] border border-white/10 focus:border-sky-400/70 focus:outline-none text-sm text-white placeholder:text-slate-500 resize-y min-h-[120px] select-text leading-relaxed"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl btn-cyan-glow text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>{t.support.sending}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{t.support.sendBtn}</span>
              </>
            )}
          </button>
        </form>
      )}

      {/* My Support Tickets & Admin Replies */}
      <div className="card-glass-dark p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[#38bdf8]" />
            <h2 className="text-sm font-bold text-white">{t.support.myTickets}</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              void loadMyTickets();
            }}
            disabled={loadingTickets}
            aria-label={t.common.refresh}
            className="min-h-[40px] min-w-[40px] rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 flex items-center justify-center text-slate-300 cursor-pointer transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? "animate-spin" : ""}`} />
          </button>
        </div>

        {loadingTickets && tickets.length === 0 ? (
          <PayvoraLoadingState message={t.support.loadingTickets} size="sm" className="py-6" />
        ) : tickets.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            {t.support.noTickets}
          </p>
        ) : (
          <div className="space-y-3">
            {tickets.map((ticket) => {
              const catLabel =
                t.support.topics[ticket.category as SupportCategory] || ticket.category;
              const statusLabel =
                t.support.statusLabels[ticket.status] || ticket.status.replace(/_/g, " ");
              return (
                <div
                  key={ticket.id}
                  className="p-3.5 rounded-2xl bg-[#050b18] border border-white/[0.08] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-white truncate select-text">{ticket.subject}</h3>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums select-text">
                        {ticket.reference} · <span className="capitalize">{catLabel}</span> ·{" "}
                        {formatLocaleDate(ticket.created_at, lang)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize ${getStatusBadgeClass(
                        ticket.status
                      )}`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap break-words select-text">
                    {ticket.message}
                  </p>

                  {ticket.admin_reply && (
                    <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/25 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#38bdf8]">{t.support.adminReply}</span>
                        {ticket.replied_at && (
                          <span className="text-slate-400 font-mono tabular-nums">
                            {formatLocaleDate(ticket.replied_at, lang)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text">
                        {ticket.admin_reply}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TelegramModal
        isOpen={Boolean(modalError)}
        onClose={() => setModalError(null)}
        type="error"
        title={t.support.unableToSendTitle}
        message={modalError || ""}
        actionText={t.common.ok}
      />
    </div>
  );
}
