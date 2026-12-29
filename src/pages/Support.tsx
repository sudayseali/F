import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Lock, RefreshCw, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgBackButton, tgHaptics } from "../lib/telegram";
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

function getStatusTextClass(status: string): string {
  switch (status) {
    case "resolved":
      return "text-[#22C58B]";
    case "in_progress":
      return "text-[#E5A93B]";
    case "closed":
      return "text-[#667085]";
    default:
      return "text-[#3B82F6]";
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
      // Fail softly so users can still submit tickets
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
    <div className="space-y-5 pb-4">
      <button
        type="button"
        onClick={() => {
          tgHaptics.impact("light");
          navigate(-1);
        }}
        className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-[#98A2B3] hover:text-[#F5F7FA] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Header */}
      <section className="space-y-1.5">
        <h1
          className="text-2xl font-bold text-[#F5F7FA] tracking-[-0.025em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {t.support.title}
        </h1>
        <p className="text-[13px] text-[#98A2B3] leading-relaxed">
          {t.support.subtitle}
        </p>
        <div className="pt-0.5 flex items-center gap-1.5 text-xs text-[#667085]">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.support.confidentialInbox}</span>
        </div>
      </section>

      {submittedTicket ? (
        <div className="surface-card p-5 space-y-4">
          <div className="text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-[#22C58B]" strokeWidth={1.8} />
            <h2 className="text-base font-semibold text-[#F5F7FA]">
              {t.support.sentTitle}
            </h2>
            <p className="text-xs text-[#98A2B3] leading-relaxed">
              {t.support.sentDesc(APP_CONFIG.telegram.botUsername)}
            </p>
          </div>

          <div className="py-2.5 px-3.5 rounded-xl bg-[#0B0D10] border border-white/[0.07] text-xs text-[#98A2B3] flex items-center justify-between">
            <span>{t.support.reference}</span>
            <span className="font-mono font-semibold text-[#F5F7FA] tabular-nums select-text">
              {submittedTicket.reference}
            </span>
          </div>

          <div className="text-left rtl:text-right flex items-start gap-2.5 p-3.5 rounded-xl bg-[#181C23] border border-white/[0.07]">
            <SupportBotAvatar size="sm" />
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] text-[#667085]">
                <span className="font-semibold text-[#F5F7FA]">{botCopy.botName}</span>
                <span aria-hidden="true"> · </span>
                <span>{botCopy.autoReplyMeta}</span>
              </div>
              <p className="text-xs text-[#E6EAF0] leading-relaxed select-text">
                {botCopy.encouragingReply(submittedTicket.reference, category)}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                setSubmittedTicket(null);
              }}
              className="btn-secondary flex-1 min-h-[44px] rounded-xl text-xs whitespace-nowrap cursor-pointer"
            >
              {t.support.sendAnother}
            </button>
            <button
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                navigate("/profile");
              }}
              className="btn-primary flex-1 min-h-[44px] rounded-xl text-xs whitespace-nowrap cursor-pointer"
            >
              {t.support.backToProfile}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="surface-card p-5 space-y-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#98A2B3]">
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
                    className={`min-h-[40px] px-2.5 rounded-lg text-xs font-medium border transition whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? "bg-[#F5F7FA] border-[#F5F7FA] text-[#0B0D10]"
                        : "bg-[#0B0D10] border-white/[0.08] text-[#98A2B3] hover:text-[#F5F7FA]"
                    }`}
                  >
                    {t.support.topics[topicVal]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-subject" className="font-medium text-[#98A2B3]">
                {t.support.subject}
              </label>
              <span className="text-[11px] text-[#667085] tabular-nums">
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
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D10] border border-white/[0.09] focus:border-white/25 focus:outline-none text-sm text-[#F5F7FA] placeholder:text-[#667085] select-text"
              required
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-message" className="font-medium text-[#98A2B3]">
                {t.support.message}
              </label>
              <span className="text-[11px] text-[#667085] tabular-nums">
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
              className="w-full px-3.5 py-3 rounded-xl bg-[#0B0D10] border border-white/[0.09] focus:border-white/25 focus:outline-none text-sm text-[#F5F7FA] placeholder:text-[#667085] resize-y min-h-[120px] select-text leading-relaxed"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full min-h-[46px] rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-[#0B0D10]/30 border-t-[#0B0D10] rounded-full animate-spin" />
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

      {/* Tickets History */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2
            className="text-[15px] font-semibold text-[#F5F7FA] tracking-[-0.015em]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {t.support.myTickets}
          </h2>
          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              void loadMyTickets();
            }}
            disabled={loadingTickets}
            aria-label={t.common.refresh}
            className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/[0.05] flex items-center justify-center text-[#98A2B3] hover:text-[#F5F7FA] cursor-pointer transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? "animate-spin" : ""}`} />
          </button>
        </div>

        {loadingTickets && tickets.length === 0 ? (
          <PayvoraLoadingState message={t.support.loadingTickets} size="sm" className="py-6" />
        ) : tickets.length === 0 ? (
          <div className="surface-card p-6 text-center text-xs text-[#98A2B3]">
            {t.support.noTickets}
          </div>
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
            {tickets.map((ticket) => {
              const catLabel =
                t.support.topics[ticket.category as SupportCategory] || ticket.category;
              const statusLabel =
                t.support.statusLabels[ticket.status] || ticket.status.replace(/_/g, " ");
              return (
                <div key={ticket.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-[#F5F7FA] truncate select-text">
                        {ticket.subject}
                      </h3>
                      <div className="text-[11px] text-[#667085] mt-0.5 tabular-nums select-text">
                        <span className="font-mono">{ticket.reference}</span> ·{" "}
                        <span className="capitalize">{catLabel}</span> ·{" "}
                        {formatLocaleDate(ticket.created_at, lang)}
                      </div>
                    </div>
                    <span className={`shrink-0 text-xs font-medium capitalize ${getStatusTextClass(ticket.status)}`}>
                      {statusLabel}
                    </span>
                  </div>

                  <p className="text-xs text-[#98A2B3] leading-relaxed whitespace-pre-wrap break-words select-text">
                    {ticket.message}
                  </p>

                  {ticket.admin_reply && (
                    <div className="pt-2.5 border-t border-white/[0.06] space-y-1">
                      <div className="text-[11px] text-[#667085]">
                        <span className="font-semibold text-[#22C58B]">{t.support.adminReply}</span>
                        {ticket.replied_at && (
                          <span className="tabular-nums"> · {formatLocaleDate(ticket.replied_at, lang)}</span>
                        )}
                      </div>
                      <p className="text-xs text-[#E6EAF0] leading-relaxed whitespace-pre-wrap break-words select-text">
                        {ticket.admin_reply}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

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
