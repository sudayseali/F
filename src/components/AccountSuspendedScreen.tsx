import React, { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  FileText,
  Hash,
  Headset,
  Info,
  Loader2,
  Lock,
  MessageSquareText,
  RefreshCw,
  SearchCheck,
  Send,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AccountSuspensionInfo, SuspensionTicketSummary } from "../lib/telegramAuth";
import { copyTextToClipboard, formatLocaleDate } from "../lib/utils";
import { tgHaptics } from "../lib/telegram";
import { useI18n } from "../i18n";

interface AccountSuspendedScreenProps {
  suspension: AccountSuspensionInfo;
  supportToken: string | null;
  onRefreshStatus: () => Promise<void>;
}

function getSupportHeaders(supportToken: string | null): Record<string, string> {
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (anonKey) {
    headers.apikey = anonKey;
  }
  if (supportToken) {
    headers.Authorization = `Bearer ${supportToken}`;
  }
  return headers;
}

function formatDurationDisplay(
  suspendedUntil: string | null | undefined,
  lang: string,
  daysRemaining: (days: number) => string,
  lessThanDay: string,
  untilPrefix: (date: string) => string,
  pendingFallback: string
): string {
  if (!suspendedUntil) return pendingFallback;
  const targetMs = Date.parse(suspendedUntil);
  if (!Number.isFinite(targetMs)) return pendingFallback;

  const diffMs = targetMs - Date.now();
  const formattedDate = formatLocaleDate(suspendedUntil, lang, false);

  if (diffMs <= 0) {
    return formattedDate;
  }

  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours < 24) {
    return `${lessThanDay} · ${untilPrefix(formattedDate)}`;
  }

  const days = Math.ceil(diffHours / 24);
  return `${daysRemaining(days)} · ${untilPrefix(formattedDate)}`;
}

function ShieldHeroGraphic({
  variant,
}: {
  variant: "temporary" | "permanent" | "under_review";
}) {
  const isReview = variant === "under_review";
  const isPermanent = variant === "permanent";

  const ringClass = isReview
    ? "border-[#E5A93B]/30 bg-[#E5A93B]/[0.08] text-[#E5A93B]"
    : isPermanent
    ? "border-[#E55B65]/30 bg-[#E55B65]/[0.08] text-[#E55B65]"
    : "border-[#E55B65]/25 bg-[#181C23] text-[#E55B65]";

  return (
    <div className="flex items-center justify-center mx-auto mb-1 select-none" aria-hidden="true">
      <div className={`w-16 h-16 rounded-2xl border flex items-center justify-center ${ringClass}`}>
        {isReview ? (
          <Clock className="w-7 h-7" strokeWidth={1.8} />
        ) : isPermanent ? (
          <ShieldBan className="w-7 h-7" strokeWidth={1.8} />
        ) : (
          <ShieldAlert className="w-7 h-7" strokeWidth={1.8} />
        )}
      </div>
    </div>
  );
}

export function AccountSuspendedScreen({
  suspension,
  supportToken,
  onRefreshStatus,
}: AccountSuspendedScreenProps) {
  const { t, lang } = useI18n();
  const s = t.suspension;
  const prefersReducedMotion = useReducedMotion();

  const [tickets, setTickets] = useState<SuspensionTicketSummary[]>(
    Array.isArray(suspension.tickets) ? suspension.tickets : []
  );
  const [liveSuspension, setLiveSuspension] = useState<AccountSuspensionInfo>(suspension);

  useEffect(() => {
    setLiveSuspension(suspension);
    if (Array.isArray(suspension.tickets)) {
      setTickets(suspension.tickets);
    }
  }, [suspension]);

  const [copiedCaseId, setCopiedCaseId] = useState(false);
  const [showSupportSheet, setShowSupportSheet] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  const [subject, setSubject] = useState(() =>
    s.appealSubjectDefault(suspension.case_id || "PV-10482")
  );
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);

  const activeInfo = liveSuspension || suspension;
  const isUnderReview =
    activeInfo.suspension_type === "under_review" || activeInfo.status === "under_review";
  const isTemporary = activeInfo.suspension_type === "temporary" && !isUnderReview;
  const isPermanent = !isUnderReview && !isTemporary;
  const canAppeal = isUnderReview ? true : activeInfo.appeal_allowed !== false;
  const caseId = activeInfo.case_id || "PV-10482";

  const latestTicket = useMemo(() => {
    return tickets.length > 0 ? tickets[0] : null;
  }, [tickets]);

  const reviewStatusText = useMemo(() => {
    if (!latestTicket) return s.reviewStatusPending;
    if (latestTicket.admin_reply) return s.reviewStatusReplied;
    if (latestTicket.status === "in_progress") return s.reviewStatusInProgress;
    return s.reviewStatusSubmitted;
  }, [latestTicket, s]);

  const durationText = useMemo(() => {
    return formatDurationDisplay(
      activeInfo.suspended_until,
      lang,
      s.daysRemaining,
      s.lessThanDay,
      s.untilPrefix,
      s.pendingReviewTiming
    );
  }, [activeInfo.suspended_until, lang, s]);

  const handleCopyCaseId = async () => {
    tgHaptics.impact("light");
    await copyTextToClipboard(`#${caseId}`);
    setCopiedCaseId(true);
    setTimeout(() => setCopiedCaseId(false), 1800);
  };

  const handleRefreshLiveStatus = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNotice(null);
    tgHaptics.impact("light");

    try {
      const baseUrl = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
      if (baseUrl && supportToken) {
        const res = await fetch(`${baseUrl}/functions/v1/support?action=list`, {
          method: "GET",
          headers: getSupportHeaders(supportToken),
        });
        const payload = await res.json().catch(() => null);
        if (res.ok && payload?.success && payload?.data) {
          if (Array.isArray(payload.data.tickets)) {
            setTickets(payload.data.tickets);
          }
          if (payload.data.suspension) {
            if (payload.data.suspension.status === "active") {
              await onRefreshStatus();
              return;
            }
            setLiveSuspension((prev) => ({
              ...prev,
              ...payload.data.suspension,
            }));
          }
        }
      }
      await onRefreshStatus();
      setRefreshNotice(s.statusStillRestricted);
    } catch {
      setRefreshNotice(s.statusStillRestricted);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setSubmittedRef(null);

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanSubject.length < 3) {
      setSubmitError(t.support.errSubjectMin);
      tgHaptics.notification("warning");
      return;
    }
    if (cleanMessage.length < 5) {
      setSubmitError(t.support.errMessageMin);
      tgHaptics.notification("warning");
      return;
    }

    const baseUrl = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
    if (!baseUrl || !supportToken) {
      setSubmitError(t.support.errSendFailed);
      return;
    }

    setSubmitting(true);
    tgHaptics.impact("medium");

    try {
      const res = await fetch(`${baseUrl}/functions/v1/support`, {
        method: "POST",
        headers: getSupportHeaders(supportToken),
        body: JSON.stringify({
          category: "account",
          subject: cleanSubject,
          message: cleanMessage,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || t.support.errSendFailed);
      }

      const data = json.data || {};
      const newTicket: SuspensionTicketSummary = {
        id: data.ticketId || String(Date.now()),
        reference: data.reference || `SUP-${caseId}`,
        category: "account",
        subject: cleanSubject,
        message: cleanMessage,
        status: data.status || "open",
        admin_reply: null,
        replied_at: null,
        created_at: data.createdAt || new Date().toISOString(),
      };

      setTickets((prev) => [newTicket, ...prev]);
      setSubmittedRef(newTicket.reference);
      setMessage("");
      tgHaptics.notification("success");
    } catch (err: any) {
      tgHaptics.notification("error");
      setSubmitError(err?.message || t.support.errSendFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const statusText = isUnderReview
    ? s.statusUnderReview
    : isPermanent
    ? s.statusPermanent
    : s.statusSuspended;

  const statusColorClass = isUnderReview ? "text-[#E5A93B]" : "text-[#E55B65]";

  const typeText = isUnderReview
    ? s.typeUnderReview
    : isTemporary
    ? s.typeTemporary
    : s.typePermanent;

  const typeColorClass = isUnderReview
    ? "text-[#3B82F6]"
    : isTemporary
    ? "text-[#E5A93B]"
    : "text-[#E55B65]";

  const heroSubtitle = isUnderReview
    ? s.subtitleUnderReview
    : isTemporary
    ? s.subtitleTemporary
    : s.subtitlePermanent;

  const helpBodyText = isUnderReview
    ? s.needHelpUnderReview
    : isTemporary
    ? s.needHelpTemporary
    : canAppeal
    ? s.needHelpPermanentAppeal
    : s.needHelpPermanentClosed;

  return (
    <div className="min-h-[100dvh] w-full bg-[#0B0D10] text-[#F5F7FA] flex flex-col items-center justify-between px-4 py-8">
      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md flex flex-col items-center my-auto space-y-5"
      >
        {/* Minimal Architectural Shield + Headline */}
        <div className="w-full text-center space-y-2.5">
          <ShieldHeroGraphic variant={activeInfo.suspension_type} />

          <h1
            className="text-[26px] sm:text-[30px] font-semibold tracking-tight leading-tight"
            style={{ fontFamily: "var(--font-display)", textWrap: "balance" }}
          >
            {isUnderReview ? (
              <>
                <span className="text-[#F5F7FA]">{s.titleReviewPrefix} </span>
                <span className="text-[#E5A93B]">{s.titleReviewHighlight}</span>
              </>
            ) : (
              <>
                <span className="text-[#F5F7FA]">{s.titlePrefix} </span>
                <span className="text-[#E55B65]">{s.titleSuspendedHighlight}</span>
              </>
            )}
          </h1>

          <p className="text-[13px] text-[#94A3B8] max-w-xs mx-auto leading-relaxed">
            {heroSubtitle}
          </p>
        </div>

        {/* Suspension / Review Details Card */}
        <section
          aria-labelledby="suspension-details-heading"
          className="w-full surface-card p-5"
        >
          <div className="flex items-center gap-3 pb-3.5 border-b border-white/[0.06]">
            <div className="w-9 h-9 rounded-xl bg-[#181C23] border border-white/[0.08] flex items-center justify-center shrink-0">
              {isUnderReview ? (
                <SearchCheck className="w-4.5 h-4.5 text-[#3B82F6]" />
              ) : (
                <FileText className="w-4.5 h-4.5 text-[#94A3B8]" />
              )}
            </div>
            <h2
              id="suspension-details-heading"
              className="text-sm font-semibold text-[#F5F7FA] tracking-tight"
            >
              {isUnderReview ? s.reviewHeading : s.detailsHeading}
            </h2>
          </div>

          <dl className="divide-y divide-white/[0.06] text-[13px]">
            {/* Row 1: Status */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#94A3B8]">{s.statusLabel}</dt>
              <dd className={`inline-flex items-center gap-1.5 font-medium ${statusColorClass}`}>
                {isUnderReview ? (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Ban className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{statusText}</span>
              </dd>
            </div>

            {/* Row 2: Reason */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#94A3B8] shrink-0">{s.reasonLabel}</dt>
              <dd className="font-medium text-[#F5F7FA] text-end truncate max-w-[62%]">
                {activeInfo.reason || "Policy Violation"}
              </dd>
            </div>

            {/* Row 3: Suspension Type */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#94A3B8]">{s.typeLabel}</dt>
              <dd className={`inline-flex items-center gap-1.5 font-medium ${typeColorClass}`}>
                {isTemporary ? (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                ) : isUnderReview ? (
                  <SearchCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{typeText}</span>
              </dd>
            </div>

            {/* Row 4: State-specific Row */}
            {isTemporary && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#94A3B8] shrink-0">{s.durationLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-[#F5F7FA] tabular-nums text-end">
                  <Calendar className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span>{durationText}</span>
                </dd>
              </div>
            )}

            {isPermanent && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#94A3B8] shrink-0">{s.appealEligibilityLabel}</dt>
                <dd
                  className={`inline-flex items-center gap-1.5 font-medium text-end ${
                    canAppeal ? "text-[#3B82F6]" : "text-[#E55B65]"
                  }`}
                >
                  {canAppeal ? (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldBan className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{canAppeal ? s.appealEligibleValue : s.appealClosedValue}</span>
                </dd>
              </div>
            )}

            {isUnderReview && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#94A3B8] shrink-0">{s.reviewStatusLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-[#E5A93B] text-end tabular-nums">
                  <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {reviewStatusText}
                    {latestTicket ? ` · ${latestTicket.reference}` : ""}
                  </span>
                </dd>
              </div>
            )}

            {/* Row 5: Case ID */}
            <div className="flex items-center justify-between gap-3 pt-3">
              <dt className="text-[#94A3B8]">{s.caseIdLabel}</dt>
              <dd className="flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <span className="font-mono font-medium text-[#F5F7FA] tabular-nums tracking-wide select-all">
                  {caseId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCaseId}
                  aria-label={`${t.common.copy} #${caseId}`}
                  className="ml-1 min-h-[32px] min-w-[32px] px-2 rounded-lg bg-[#181C23] hover:bg-[#1E232C] border border-white/[0.07] text-[#94A3B8] hover:text-[#F5F7FA] transition inline-flex items-center justify-center cursor-pointer"
                >
                  {copiedCaseId ? (
                    <Check className="w-3.5 h-3.5 text-[#22C58B]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </dd>
            </div>
          </dl>
        </section>

        {/* Need Help & Latest Request Status Surface */}
        <section className="w-full surface-card px-4 py-3.5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#181C23] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4 h-4 text-[#3B82F6]" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="text-sm font-medium text-[#F5F7FA]">{s.needHelpTitle}</h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">{helpBodyText}</p>
            </div>
          </div>

          {latestTicket && (
            <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#94A3B8]">
                <span className="font-mono font-medium text-[#F5F7FA] tabular-nums">
                  {latestTicket.reference}
                </span>
                <span className="font-medium text-[#E5A93B]">
                  {t.support.statusLabels[latestTicket.status] || latestTicket.status}
                </span>
              </div>
              {latestTicket.admin_reply && (
                <p className="text-[#CBD5E1] leading-relaxed">
                  <span className="font-medium text-[#22C58B]">{s.adminReplyLabel}: </span>
                  {latestTicket.admin_reply}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Primary & Secondary Action Buttons (>= 48px touch targets) */}
        <div className="w-full space-y-2.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("medium");
              setShowSupportSheet(true);
            }}
            className="btn-primary w-full min-h-[48px] px-5 py-3 text-sm font-semibold flex items-center justify-between transition cursor-pointer whitespace-nowrap"
          >
            <span className="w-5" aria-hidden="true" />
            <span className="inline-flex items-center gap-2">
              <Headset className="w-4 h-4 shrink-0" />
              <span>{s.contactSupportBtn}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[#0B0D10]/70 shrink-0 rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              setShowDetailsModal(true);
            }}
            className="btn-secondary w-full min-h-[48px] px-5 py-3 text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-4 h-4 text-[#94A3B8] shrink-0" />
            <span>{s.viewDetailsBtn}</span>
          </button>
        </div>

        {/* Quiet Security Footer */}
        <footer className="pt-2 pb-1 flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
          <span>{s.securityFooter}</span>
        </footer>
      </motion.main>

      {/* Contact Support & Appeal Bottom Sheet */}
      {showSupportSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSupportSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#12151A] border border-white/[0.08] p-5 pb-7 space-y-4"
          >
            <div className="w-9 h-1 bg-white/[0.12] rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="support-sheet-title"
                  className="text-base font-semibold text-[#F5F7FA]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {s.supportSheetTitle}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">{s.supportSheetSubtitle(caseId)}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportSheet(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#181C23] hover:bg-[#1E232C] border border-white/[0.07] text-[#94A3B8] hover:text-[#F5F7FA] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!canAppeal ? (
              <div className="rounded-xl bg-[#E55B65]/[0.08] border border-[#E55B65]/25 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-[#E55B65] text-xs font-semibold">
                  <ShieldBan className="w-4 h-4 shrink-0" />
                  <span>{s.appealDisabledTitle}</span>
                </div>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{s.appealDisabledDesc}</p>
              </div>
            ) : (
              <form onSubmit={handleSendAppeal} className="space-y-3">
                {submittedRef && (
                  <div className="rounded-xl bg-[#22C58B]/[0.08] border border-[#22C58B]/25 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-[#22C58B] text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{s.appealSubmittedTitle}</span>
                    </div>
                    <p className="text-xs text-[#CBD5E1]">{s.appealSubmittedDesc(submittedRef)}</p>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#E55B65]/[0.08] border border-[#E55B65]/25 p-3 text-xs text-[#E55B65]"
                  >
                    {submitError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="appeal-subject"
                    className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
                  >
                    {s.subjectLabel}
                  </label>
                  <input
                    id="appeal-subject"
                    type="text"
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0D10] border border-white/[0.09] px-3.5 py-2.5 text-sm text-[#F5F7FA] focus:outline-none focus:border-white/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appeal-message"
                    className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
                  >
                    {s.messageLabel}
                  </label>
                  <textarea
                    id="appeal-message"
                    rows={4}
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={s.messagePlaceholder}
                    className="w-full rounded-xl bg-[#0B0D10] border border-white/[0.09] px-3.5 py-2.5 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-white/25 resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary w-full min-h-[46px] px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>{s.sendingAppeal}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 shrink-0" />
                      <span>{s.sendAppealBtn}</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Existing Appeal / Support Tickets History */}
            <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium text-[#CBD5E1]">{s.yourRequests}</h3>
                <button
                  type="button"
                  onClick={handleRefreshLiveStatus}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3B82F6] hover:text-[#F5F7FA] cursor-pointer disabled:opacity-50 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  <span>{refreshing ? s.checkingStatus : s.refreshStatusBtn}</span>
                </button>
              </div>

              {tickets.length === 0 ? (
                <p className="text-xs text-[#64748B]">{s.noRequestsYet}</p>
              ) : (
                <div className="rounded-xl bg-[#0B0D10] border border-white/[0.06] divide-y divide-white/[0.06] max-h-52 overflow-y-auto">
                  {tickets.map((tk) => (
                    <div key={tk.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-[#F5F7FA] tabular-nums">
                          {tk.reference}
                        </span>
                        <span className="font-medium text-[#E5A93B]">
                          {t.support.statusLabels[tk.status] || tk.status}
                        </span>
                      </div>
                      <p className="font-medium text-[#CBD5E1]">{tk.subject}</p>
                      <p className="text-[#94A3B8] leading-relaxed">{tk.message}</p>
                      {tk.admin_reply && (
                        <div className="pt-1.5 border-t border-white/[0.06] text-[#CBD5E1]">
                          <span className="font-medium text-[#22C58B]">{s.adminReplyLabel}: </span>
                          {tk.admin_reply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Suspension Details Breakdown Modal */}
      {showDetailsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowDetailsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="details-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#12151A] border border-white/[0.08] p-5 pb-7 space-y-4"
          >
            <div className="w-9 h-1 bg-white/[0.12] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#94A3B8]" />
                <h2
                  id="details-modal-title"
                  className="text-base font-semibold text-[#F5F7FA]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {s.modalDetailsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#181C23] hover:bg-[#1E232C] border border-white/[0.07] text-[#94A3B8] hover:text-[#F5F7FA] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="divide-y divide-white/[0.06] text-xs">
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#94A3B8]">{s.caseIdLabel}</dt>
                <dd className="font-mono font-medium text-[#F5F7FA] tabular-nums">#{caseId}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#94A3B8]">{s.statusLabel}</dt>
                <dd className={`font-medium ${statusColorClass}`}>{statusText}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#94A3B8]">{s.typeLabel}</dt>
                <dd className={`font-medium ${typeColorClass}`}>{typeText}</dd>
              </div>
              {activeInfo.suspended_at && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#94A3B8]">{s.restrictedOnLabel}</dt>
                  <dd className="text-[#F5F7FA] tabular-nums">
                    {formatLocaleDate(activeInfo.suspended_at, lang, false)}
                  </dd>
                </div>
              )}
              {isTemporary && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#94A3B8]">{s.scheduledLiftLabel}</dt>
                  <dd className="text-[#F5F7FA] tabular-nums">{durationText}</dd>
                </div>
              )}
              {isPermanent && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#94A3B8]">{s.appealEligibilityLabel}</dt>
                  <dd className={canAppeal ? "text-[#3B82F6] font-medium" : "text-[#E55B65] font-medium"}>
                    {canAppeal ? s.appealEligibleValue : s.appealClosedValue}
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-1.5 pt-1">
              <h3 className="text-xs font-medium text-[#CBD5E1]">{s.moderationNoteLabel}</h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {activeInfo.notes || activeInfo.reason || s.defaultNote}
              </p>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-white/[0.06]">
              <h3 className="text-xs font-medium text-[#CBD5E1]">{s.restrictedFeaturesTitle}</h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {s.restrictedFeaturesDesc}
              </p>
            </div>

            {refreshNotice && (
              <p className="text-xs text-[#E5A93B] text-center">{refreshNotice}</p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRefreshLiveStatus}
                disabled={refreshing}
                className="btn-secondary flex-1 min-h-[44px] px-4 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span>{refreshing ? s.checkingStatus : s.refreshStatusBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                className="btn-primary min-h-[44px] px-5 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {s.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
