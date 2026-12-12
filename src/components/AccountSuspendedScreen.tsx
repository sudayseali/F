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

  return (
    <div className="relative flex items-center justify-center w-36 h-32 mx-auto select-none">
      {/* Subtle Orbit / Glow Ring */}
      <div
        aria-hidden="true"
        className={`absolute inset-2 rounded-full blur-2xl opacity-55 ${
          isReview
            ? "bg-amber-500/30"
            : isPermanent
            ? "bg-rose-600/35"
            : "bg-sky-500/35"
        }`}
      />

      <svg
        viewBox="0 0 140 128"
        className="w-36 h-32 relative z-10 drop-shadow-[0_14px_26px_rgba(2,132,199,0.42)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="pvShieldBody" x1="20%" y1="5%" x2="80%" y2="95%">
            <stop offset="0%" stopColor={isPermanent ? "#2563eb" : "#38bdf8"} />
            <stop offset="52%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#0b1f5e" />
          </linearGradient>
          <linearGradient id="pvShieldEdge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isPermanent ? "#fda4af" : "#bae6fd"} />
            <stop offset="50%" stopColor={isReview ? "#fbbf24" : "#38bdf8"} />
            <stop offset="100%" stopColor="#1e3a8a" />
          </linearGradient>
          <linearGradient id="pvPadlock" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>

        {/* Orbital Security Ellipses */}
        <ellipse
          cx="70"
          cy="66"
          rx="58"
          ry="24"
          transform="rotate(-14 70 66)"
          fill="none"
          stroke={isReview ? "rgba(251,191,36,0.28)" : "rgba(56,189,248,0.3)"}
          strokeWidth="1.5"
        />
        <ellipse
          cx="70"
          cy="66"
          rx="54"
          ry="20"
          transform="rotate(18 70 66)"
          fill="none"
          stroke="rgba(96,165,250,0.22)"
          strokeWidth="1.2"
        />

        {/* Shield Silhouette */}
        <path
          d="M70 12 L110 26 C110 64 96 93 70 111 C44 93 30 64 30 26 Z"
          fill="url(#pvShieldBody)"
          stroke="url(#pvShieldEdge)"
          strokeWidth="2.5"
        />
        <path
          d="M70 18 L103 30 C103 62 91 87 70 103 C49 87 37 62 37 30 Z"
          fill="rgba(255,255,255,0.06)"
        />

        {/* Center Padlock / Inspection Graphic */}
        {isReview ? (
          <g transform="translate(51, 41)">
            <circle
              cx="19"
              cy="19"
              r="14"
              fill="rgba(15,23,42,0.55)"
              stroke="#e0f2fe"
              strokeWidth="3.2"
            />
            <path
              d="M19 11 v9 l5 4"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : (
          <g transform="translate(52, 38)">
            <path
              d="M9 19 V12 C9 6.5 13 2.5 18 2.5 C23 2.5 27 6.5 27 12 V19"
              fill="none"
              stroke="url(#pvPadlock)"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <rect
              x="4"
              y="18"
              width="28"
              height="22"
              rx="6"
              fill="url(#pvPadlock)"
            />
            <circle cx="18" cy="27" r="2.8" fill="#0f172a" />
            <path d="M18 29 L16.8 35 H19.2 Z" fill="#0f172a" />
          </g>
        )}

        {/* Right Status Badge */}
        <g transform="translate(88, 66)">
          <circle
            cx="17"
            cy="17"
            r="16"
            fill={isReview ? "#d97706" : isPermanent ? "#dc2626" : "#ef4444"}
            stroke="#030712"
            strokeWidth="3"
          />
          {isReview ? (
            <path
              d="M17 10 v7 M17 22 h.01"
              stroke="#ffffff"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          ) : isPermanent ? (
            <g stroke="#ffffff" strokeWidth="3" strokeLinecap="round">
              <line x1="11.5" y1="11.5" x2="22.5" y2="22.5" />
              <line x1="22.5" y1="11.5" x2="11.5" y2="22.5" />
            </g>
          ) : (
            <path
              d="M17 9.5 V18.5 M17 23.5 H17.02"
              stroke="#ffffff"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>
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

  const statusColorClass = isUnderReview ? "text-amber-300" : "text-rose-400";

  const typeText = isUnderReview
    ? s.typeUnderReview
    : isTemporary
    ? s.typeTemporary
    : s.typePermanent;

  const typeColorClass = isUnderReview
    ? "text-sky-300"
    : isTemporary
    ? "text-amber-300"
    : "text-rose-300";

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
    <div className="min-h-[100dvh] w-full bg-[#030712] text-[#f8fafc] flex flex-col items-center justify-between relative overflow-x-hidden px-4 py-7">
      {/* Cobalt Atmospheric Backdrop */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-[420px] h-[360px] bg-blue-600/25 rounded-full blur-[120px]" />
        <div className="absolute top-[40%] -right-24 w-[280px] h-[280px] bg-sky-600/15 rounded-full blur-[110px]" />
        <div className="absolute -bottom-24 -left-24 w-[280px] h-[280px] bg-indigo-700/20 rounded-full blur-[110px]" />
      </div>

      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md flex flex-col items-center my-auto space-y-5"
      >
        {/* Hero Shield / Security Emblem + Headline */}
        <div className="w-full text-center space-y-2.5">
          <ShieldHeroGraphic variant={activeInfo.suspension_type} />

          <h1
            className="text-[28px] sm:text-[32px] font-black tracking-tight leading-tight"
            style={{ fontFamily: "var(--font-display)", textWrap: "balance" }}
          >
            {isUnderReview ? (
              <>
                <span className="text-white">{s.titleReviewPrefix} </span>
                <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-sky-400 bg-clip-text text-transparent">
                  {s.titleReviewHighlight}
                </span>
              </>
            ) : (
              <>
                <span className="text-white">{s.titlePrefix} </span>
                <span className="bg-gradient-to-r from-rose-400 via-red-400 to-rose-500 bg-clip-text text-transparent">
                  {s.titleSuspendedHighlight}
                </span>
              </>
            )}
          </h1>

          <p className="text-[13px] text-slate-300 max-w-xs mx-auto leading-relaxed">
            {heroSubtitle}
          </p>
        </div>

        {/* Suspension / Review Details Card */}
        <section
          aria-labelledby="suspension-details-heading"
          className="w-full card-glass-dark border border-sky-400/20 p-5"
        >
          <div className="flex items-center gap-3 pb-3.5 border-b border-white/[0.08]">
            <div className="w-9 h-9 rounded-xl bg-[#0284c7]/25 border border-sky-400/30 flex items-center justify-center shrink-0">
              {isUnderReview ? (
                <SearchCheck className="w-4.5 h-4.5 text-[#38bdf8]" />
              ) : (
                <FileText className="w-4.5 h-4.5 text-[#38bdf8]" />
              )}
            </div>
            <h2
              id="suspension-details-heading"
              className="text-base font-bold text-white tracking-tight"
            >
              {isUnderReview ? s.reviewHeading : s.detailsHeading}
            </h2>
          </div>

          <dl className="divide-y divide-white/[0.07] text-[13px]">
            {/* Row 1: Status */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-slate-400 font-medium">{s.statusLabel}</dt>
              <dd className={`inline-flex items-center gap-1.5 font-bold ${statusColorClass}`}>
                {isUnderReview ? (
                  <Clock className="w-4 h-4 shrink-0" />
                ) : (
                  <Ban className="w-4 h-4 shrink-0" />
                )}
                <span>{statusText}</span>
              </dd>
            </div>

            {/* Row 2: Reason */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-slate-400 font-medium shrink-0">{s.reasonLabel}</dt>
              <dd className="font-semibold text-white text-end truncate max-w-[62%]">
                {activeInfo.reason || "Policy Violation"}
              </dd>
            </div>

            {/* Row 3: Suspension Type */}
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-slate-400 font-medium">{s.typeLabel}</dt>
              <dd className={`inline-flex items-center gap-1.5 font-bold ${typeColorClass}`}>
                {isTemporary ? (
                  <Clock className="w-4 h-4 shrink-0" />
                ) : isUnderReview ? (
                  <SearchCheck className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span>{typeText}</span>
              </dd>
            </div>

            {/* Row 4: State-specific Row (Duration / Appeal Eligibility / Request Status) */}
            {isTemporary && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-400 font-medium shrink-0">{s.durationLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-semibold text-slate-100 tabular-nums text-end">
                  <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{durationText}</span>
                </dd>
              </div>
            )}

            {isPermanent && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-400 font-medium shrink-0">
                  {s.appealEligibilityLabel}
                </dt>
                <dd
                  className={`inline-flex items-center gap-1.5 font-semibold text-end ${
                    canAppeal ? "text-sky-300" : "text-rose-300"
                  }`}
                >
                  {canAppeal ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShieldBan className="w-4 h-4 shrink-0" />
                  )}
                  <span>{canAppeal ? s.appealEligibleValue : s.appealClosedValue}</span>
                </dd>
              </div>
            )}

            {isUnderReview && (
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-400 font-medium shrink-0">{s.reviewStatusLabel}</dt>
                <dd className="inline-flex items-center gap-1.5 font-semibold text-amber-300 text-end">
                  <MessageSquareText className="w-4 h-4 shrink-0" />
                  <span>
                    {reviewStatusText}
                    {latestTicket ? ` · ${latestTicket.reference}` : ""}
                  </span>
                </dd>
              </div>
            )}

            {/* Row 5: Case ID */}
            <div className="flex items-center justify-between gap-3 pt-3">
              <dt className="text-slate-400 font-medium">{s.caseIdLabel}</dt>
              <dd className="flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-mono font-bold text-white tabular-nums tracking-wide select-all">
                  {caseId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCaseId}
                  aria-label={`${t.common.copy} #${caseId}`}
                  className="ml-1 min-h-[32px] min-w-[32px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
                >
                  {copiedCaseId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </dd>
            </div>
          </dl>
        </section>

        {/* Need Help & Latest Request Status Surface */}
        <section className="w-full rounded-2xl bg-[#071430]/75 border border-sky-400/20 px-4 py-3.5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4.5 h-4.5 text-[#38bdf8]" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="text-sm font-bold text-white">{s.needHelpTitle}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{helpBodyText}</p>
            </div>
          </div>

          {latestTicket && (
            <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-slate-300">
                <span className="font-mono font-semibold text-sky-300 tabular-nums">
                  {latestTicket.reference}
                </span>
                <span className="font-semibold text-amber-300">
                  {t.support.statusLabels[latestTicket.status] || latestTicket.status}
                </span>
              </div>
              {latestTicket.admin_reply && (
                <p className="text-slate-200 leading-relaxed">
                  <span className="font-bold text-sky-300">{s.adminReplyLabel}: </span>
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
            className="btn-cyan-glow w-full min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold text-white flex items-center justify-between transition cursor-pointer whitespace-nowrap"
          >
            <span className="w-5" aria-hidden="true" />
            <span className="inline-flex items-center gap-2">
              <Headset className="w-4.5 h-4.5 shrink-0" />
              <span>{s.contactSupportBtn}</span>
            </span>
            <ChevronRight className="w-4.5 h-4.5 text-white/90 shrink-0 rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              setShowDetailsModal(true);
            }}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98] border border-white/[0.15] text-sm font-bold text-slate-100 flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-4.5 h-4.5 text-slate-300 shrink-0" />
            <span>{s.viewDetailsBtn}</span>
          </button>
        </div>

        {/* Quiet Security Footer */}
        <footer className="pt-2 pb-1 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
          <span>{s.securityFooter}</span>
        </footer>
      </motion.main>

      {/* Contact Support & Appeal Bottom Sheet */}
      {showSupportSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSupportSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#070f23] border border-white/[0.12] p-5 pb-7 space-y-4 shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-600/70 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="support-sheet-title" className="text-base font-extrabold text-white">
                  {s.supportSheetTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{s.supportSheetSubtitle(caseId)}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportSheet(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!canAppeal ? (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                  <ShieldBan className="w-4 h-4 shrink-0" />
                  <span>{s.appealDisabledTitle}</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{s.appealDisabledDesc}</p>
              </div>
            ) : (
              <form onSubmit={handleSendAppeal} className="space-y-3">
                {submittedRef && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{s.appealSubmittedTitle}</span>
                    </div>
                    <p className="text-xs text-slate-300">{s.appealSubmittedDesc(submittedRef)}</p>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-300"
                  >
                    {submitError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="appeal-subject"
                    className="block text-xs font-bold text-slate-200 mb-1"
                  >
                    {s.subjectLabel}
                  </label>
                  <input
                    id="appeal-subject"
                    type="text"
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full rounded-xl bg-[#030712] border border-white/[0.12] px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appeal-message"
                    className="block text-xs font-bold text-slate-200 mb-1"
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
                    className="w-full rounded-xl bg-[#030712] border border-white/[0.12] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-cyan-glow w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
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
            <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-200">{s.yourRequests}</h3>
                <button
                  type="button"
                  onClick={handleRefreshLiveStatus}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#38bdf8] hover:text-sky-300 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  <span>{refreshing ? s.checkingStatus : s.refreshStatusBtn}</span>
                </button>
              </div>

              {tickets.length === 0 ? (
                <p className="text-xs text-slate-400">{s.noRequestsYet}</p>
              ) : (
                <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                  {tickets.map((tk) => (
                    <div
                      key={tk.id}
                      className="rounded-xl bg-[#030712]/80 border border-white/[0.08] p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-sky-300 tabular-nums">
                          {tk.reference}
                        </span>
                        <span className="font-semibold text-amber-300">
                          {t.support.statusLabels[tk.status] || tk.status}
                        </span>
                      </div>
                      <p className="font-semibold text-white">{tk.subject}</p>
                      <p className="text-slate-300 leading-relaxed">{tk.message}</p>
                      {tk.admin_reply && (
                        <div className="pt-1.5 border-t border-white/[0.06] text-slate-200">
                          <span className="font-bold text-sky-300">{s.adminReplyLabel}: </span>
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
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowDetailsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="details-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#070f23] border border-white/[0.12] p-5 pb-7 space-y-4 shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-600/70 rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4.5 h-4.5 text-[#38bdf8]" />
                <h2 id="details-modal-title" className="text-base font-extrabold text-white">
                  {s.modalDetailsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                aria-label={s.closeBtn}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="divide-y divide-white/[0.07] text-xs">
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-slate-400">{s.caseIdLabel}</dt>
                <dd className="font-mono font-bold text-white tabular-nums">#{caseId}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-slate-400">{s.statusLabel}</dt>
                <dd className={`font-bold ${statusColorClass}`}>{statusText}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-3">
                <dt className="text-slate-400">{s.typeLabel}</dt>
                <dd className={`font-bold ${typeColorClass}`}>{typeText}</dd>
              </div>
              {activeInfo.suspended_at && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-slate-400">{s.restrictedOnLabel}</dt>
                  <dd className="text-slate-100 tabular-nums">
                    {formatLocaleDate(activeInfo.suspended_at, lang, false)}
                  </dd>
                </div>
              )}
              {isTemporary && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-slate-400">{s.scheduledLiftLabel}</dt>
                  <dd className="text-slate-100 tabular-nums">{durationText}</dd>
                </div>
              )}
              {isPermanent && (
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <dt className="text-slate-400">{s.appealEligibilityLabel}</dt>
                  <dd className={canAppeal ? "text-sky-300 font-semibold" : "text-rose-300 font-semibold"}>
                    {canAppeal ? s.appealEligibleValue : s.appealClosedValue}
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-1.5 pt-1">
              <h3 className="text-xs font-bold text-slate-200">{s.moderationNoteLabel}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {activeInfo.notes || activeInfo.reason || s.defaultNote}
              </p>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/[0.08]">
              <h3 className="text-xs font-bold text-slate-200">{s.restrictedFeaturesTitle}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {s.restrictedFeaturesDesc}
              </p>
            </div>

            {refreshNotice && (
              <p className="text-xs text-amber-300 text-center">{refreshNotice}</p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRefreshLiveStatus}
                disabled={refreshing}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span>{refreshing ? s.checkingStatus : s.refreshStatusBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl btn-cyan-glow text-xs font-bold text-white cursor-pointer whitespace-nowrap"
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
