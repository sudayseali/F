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
    ? "border-[#D97706]/30 bg-[#D97706]/[0.08] text-[#D97706]"
    : isPermanent
    ? "border-[#DC2626]/30 bg-[#DC2626]/[0.08] text-[#DC2626]"
    : "border-[#DC2626]/25 bg-[#EEF4FF] text-[#DC2626]";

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

  const statusColorClass = isUnderReview ? "text-[#D97706]" : "text-[#DC2626]";

  const typeText = isUnderReview
    ? s.typeUnderReview
    : isTemporary
    ? s.typeTemporary
    : s.typePermanent;

  const typeColorClass = isUnderReview
    ? "text-[#0D5BFF]"
    : isTemporary
    ? "text-[#D97706]"
    : "text-[#DC2626]";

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
    <div className="min-h-[100dvh] w-full bg-[#F5F8FF] text-[#0B1528] flex flex-col items-center justify-between px-4 py-8">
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
                <span className="text-[#0B1528]">{s.titleReviewPrefix} </span>
                <span className="text-[#D97706]">{s.titleReviewHighlight}</span>
              </>
            ) : (
              <>
                <span className="text-[#0B1528]">{s.titlePrefix} </span>
                <span className="text-[#DC2626]">{s.titleSuspendedHighlight}</span>
              </>
            )}
          </h1>

          <p className="text-[13px] text-[#5B6B84] max-w-xs mx-auto leading-relaxed">
            {heroSubtitle}
          </p>
        </div>

        {/* Suspension / Review Details Card */}
        <section
          aria-labelledby="suspension-details-heading"
          className="w-full surface-card p-5"
        >
          <div className="flex items-center gap-3 pb-3.5 border-b border-[#EEF3FC]">
            <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0">
              {isUnderReview ? (
                <SearchCheck className="w-4.5 h-4.5 text-[#0D5BFF]" />
              ) : (
                <FileText className="w-4.5 h-4.5 text-[#5B6B84]" />
              )}
            </div>
            <h2
              id="suspension-details-heading"
              className="text-sm font-semibold text-[#0B1528] tracking-tight"
            >
              {isUnderReview ? s.reviewHeading : s.detailsHeading}
            </h2>
          </div>

          <dl className="divide-y divide-[#EEF3FC] text-[13px]">
            {/* Row 1: Status */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#5B6B84]">{s.statusLabel}</dt>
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
              <dt className="text-[#5B6B84] shrink-0">{s.reasonLabel}</dt>
              <dd className="font-medium text-[#0B1528] text-end truncate max-w-[62%]">
                {activeInfo.reason || "Policy Violation"}
              </dd>
            </div>

            {/* Row 3: Suspension Type */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-[#5B6B84]">{s.typeLabel}</dt>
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
                <dt className="text-[#5B6B84] shrink-0">{s.durationLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-[#0B1528] tabular-nums text-end">
                  <Calendar className="w-3.5 h-3.5 text-[#8A99B0] shrink-0" />
                  <span>{durationText}</span>
                </dd>
              </div>
            )}

            {isPermanent && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-[#5B6B84] shrink-0">{s.appealEligibilityLabel}</dt>
                <dd
                  className={`inline-flex items-center gap-1.5 font-medium text-end ${
                    canAppeal ? "text-[#0D5BFF]" : "text-[#DC2626]"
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
                <dt className="text-[#5B6B84] shrink-0">{s.reviewStatusLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-[#D97706] text-end tabular-nums">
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
              <dt className="text-[#5B6B84]">{s.caseIdLabel}</dt>
              <dd className="flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-[#8A99B0] shrink-0" />
                <span className="font-mono font-medium text-[#0B1528] tabular-nums tracking-wide select-all">
                  {caseId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCaseId}
                  aria-label={`${t.common.copy} #${caseId}`}
                  className="ml-1 min-h-[32px] min-w-[32px] px-2 rounded-lg bg-[#EEF4FF] hover:bg-[#E5EEFF] border border-[#E3ECFA] text-[#5B6B84] hover:text-[#0B1528] transition inline-flex items-center justify-center cursor-pointer"
                >
                  {copiedCaseId ? (
                    <Check className="w-3.5 h-3.5 text-[#059669]" />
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
            <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4 h-4 text-[#0D5BFF]" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="text-sm font-medium text-[#0B1528]">{s.needHelpTitle}</h3>
              <p className="text-xs text-[#5B6B84] leading-relaxed">{helpBodyText}</p>
            </div>
          </div>

          {latestTicket && (
            <div className="pt-2.5 border-t border-[#EEF3FC] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#5B6B84]">
                <span className="font-mono font-medium text-[#0B1528] tabular-nums">
                  {latestTicket.reference}
                </span>
                <span className="font-medium text-[#D97706]">
                  {t.support.statusLabels[latestTicket.status] || latestTicket.status}
                </span>
              </div>
              {latestTicket.admin_reply && (
                <p className="text-[#24344D] leading-relaxed">
                  <span className="font-medium text-[#059669]">{s.adminReplyLabel}: </span>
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
            <ChevronRight className="w-4 h-4 text-white/70 shrink-0 rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              setShowDetailsModal(true);
            }}
            className="btn-secondary w-full min-h-[48px] px-5 py-3 text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-4 h-4 text-[#5B6B84] shrink-0" />
            <span>{s.viewDetailsBtn}</span>
          </button>
        </div>

        {/* Quiet Security Footer */}
        <footer className="pt-2 pb-1 flex items-center justify-center gap-1.5 text-[11px] text-[#8A99B0]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0D5BFF] shrink-0" />
          <span>{s.securityFooter}</span>
        </footer>
      </motion.main>

      {/* Contact Support & Appeal Bottom Sheet */}
      {showSupportSheet && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1528]/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSupportSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white border border-[#E3ECFA] p-5 pb-7 space-y-4"
          >
            <div className="w-9 h-1 bg-[#DCE7F8] rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="support-sheet-title"
                  className="text-base font-semibold text-[#0B1528]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {s.supportSheetTitle}
                </h2>
                <p className="text-xs text-[#5B6B84] mt-0.5">{s.supportSheetSubtitle(caseId)}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportSheet(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#EEF4FF] hover:bg-[#E5EEFF] border border-[#E3ECFA] text-[#5B6B84] hover:text-[#0B1528] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!canAppeal ? (
              <div className="rounded-xl bg-[#DC2626]/[0.08] border border-[#DC2626]/25 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-[#DC2626] text-xs font-semibold">
                  <ShieldBan className="w-4 h-4 shrink-0" />
                  <span>{s.appealDisabledTitle}</span>
                </div>
                <p className="text-xs text-[#24344D] leading-relaxed">{s.appealDisabledDesc}</p>
              </div>
            ) : (
              <form onSubmit={handleSendAppeal} className="space-y-3">
                {submittedRef && (
                  <div className="rounded-xl bg-[#059669]/[0.08] border border-[#059669]/25 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-[#059669] text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{s.appealSubmittedTitle}</span>
                    </div>
                    <p className="text-xs text-[#24344D]">{s.appealSubmittedDesc(submittedRef)}</p>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#DC2626]/[0.08] border border-[#DC2626]/25 p-3 text-xs text-[#DC2626]"
                  >
                    {submitError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="appeal-subject"
                    className="block text-xs font-medium text-[#24344D] mb-1.5"
                  >
                    {s.subjectLabel}
                  </label>
                  <input
                    id="appeal-subject"
                    type="text"
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full rounded-xl bg-[#F5F8FF] border border-[#DCE6F7] px-3.5 py-2.5 text-sm text-[#0B1528] focus:outline-none focus:border-[#0D5BFF]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appeal-message"
                    className="block text-xs font-medium text-[#24344D] mb-1.5"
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
                    className="w-full rounded-xl bg-[#F5F8FF] border border-[#DCE6F7] px-3.5 py-2.5 text-sm text-[#0B1528] placeholder:text-[#8A99B0] focus:outline-none focus:border-[#0D5BFF] resize-none"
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
            <div className="pt-3 border-t border-[#EEF3FC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium text-[#24344D]">{s.yourRequests}</h3>
                <button
                  type="button"
                  onClick={handleRefreshLiveStatus}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D5BFF] hover:text-[#0B1528] cursor-pointer disabled:opacity-50 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  <span>{refreshing ? s.checkingStatus : s.refreshStatusBtn}</span>
                </button>
              </div>

              {tickets.length === 0 ? (
                <p className="text-xs text-[#8A99B0]">{s.noRequestsYet}</p>
              ) : (
                <div className="rounded-xl bg-[#F5F8FF] border border-[#EEF3FC] divide-y divide-[#EEF3FC] max-h-52 overflow-y-auto">
                  {tickets.map((tk) => (
                    <div key={tk.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-[#0B1528] tabular-nums">
                          {tk.reference}
                        </span>
                        <span className="font-medium text-[#D97706]">
                          {t.support.statusLabels[tk.status] || tk.status}
                        </span>
                      </div>
                      <p className="font-medium text-[#24344D]">{tk.subject}</p>
                      <p className="text-[#5B6B84] leading-relaxed">{tk.message}</p>
                      {tk.admin_reply && (
                        <div className="pt-1.5 border-t border-[#EEF3FC] text-[#24344D]">
                          <span className="font-medium text-[#059669]">{s.adminReplyLabel}: </span>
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
          className="fixed inset-0 z-50 bg-[#0B1528]/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowDetailsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="details-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white border border-[#E3ECFA] p-5 pb-7 space-y-4"
          >
            <div className="w-9 h-1 bg-[#DCE7F8] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#5B6B84]" />
                <h2
                  id="details-modal-title"
                  className="text-base font-semibold text-[#0B1528]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {s.modalDetailsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#EEF4FF] hover:bg-[#E5EEFF] border border-[#E3ECFA] text-[#5B6B84] hover:text-[#0B1528] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="divide-y divide-[#EEF3FC] text-xs">
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#5B6B84]">{s.caseIdLabel}</dt>
                <dd className="font-mono font-medium text-[#0B1528] tabular-nums">#{caseId}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#5B6B84]">{s.statusLabel}</dt>
                <dd className={`font-medium ${statusColorClass}`}>{statusText}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-[#5B6B84]">{s.typeLabel}</dt>
                <dd className={`font-medium ${typeColorClass}`}>{typeText}</dd>
              </div>
              {activeInfo.suspended_at && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#5B6B84]">{s.restrictedOnLabel}</dt>
                  <dd className="text-[#0B1528] tabular-nums">
                    {formatLocaleDate(activeInfo.suspended_at, lang, false)}
                  </dd>
                </div>
              )}
              {isTemporary && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#5B6B84]">{s.scheduledLiftLabel}</dt>
                  <dd className="text-[#0B1528] tabular-nums">{durationText}</dd>
                </div>
              )}
              {isPermanent && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-[#5B6B84]">{s.appealEligibilityLabel}</dt>
                  <dd className={canAppeal ? "text-[#0D5BFF] font-medium" : "text-[#DC2626] font-medium"}>
                    {canAppeal ? s.appealEligibleValue : s.appealClosedValue}
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-1.5 pt-1">
              <h3 className="text-xs font-medium text-[#24344D]">{s.moderationNoteLabel}</h3>
              <p className="text-xs text-[#5B6B84] leading-relaxed">
                {activeInfo.notes || activeInfo.reason || s.defaultNote}
              </p>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-[#EEF3FC]">
              <h3 className="text-xs font-medium text-[#24344D]">{s.restrictedFeaturesTitle}</h3>
              <p className="text-xs text-[#5B6B84] leading-relaxed">
                {s.restrictedFeaturesDesc}
              </p>
            </div>

            {refreshNotice && (
              <p className="text-xs text-[#D97706] text-center">{refreshNotice}</p>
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
