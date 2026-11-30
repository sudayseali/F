import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Lock, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { invokeEdgeFunction } from "../lib/supabase";
import { tgBackButton, tgHaptics } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import { TelegramModal } from "../components";

type SupportCategory = "general" | "tasks" | "offers" | "withdrawal" | "account" | "bug";

const TOPICS: { value: SupportCategory; label: string }[] = [
  { value: "general", label: "General" },
  { value: "tasks", label: "Tasks" },
  { value: "offers", label: "Offers" },
  { value: "withdrawal", label: "Withdrawal" },
  { value: "account", label: "Account" },
  { value: "bug", label: "Bug Report" },
];

interface SubmittedTicket {
  ticketId: string;
  reference: string;
  createdAt: string;
}

export function Support() {
  const navigate = useNavigate();

  const [category, setCategory] = useState<SupportCategory>("general");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<SubmittedTicket | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    tgBackButton.show(() => navigate(-1));
    return () => tgBackButton.hide();
  }, [navigate]);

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
          ? "Please enter a short subject (at least 3 characters)."
          : "Please enter a clear message (at least 5 characters)."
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
    } catch (err: any) {
      tgHaptics.notification("error");
      setModalError(err?.message || "Failed to send your message. Please try again.");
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
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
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
          Help & Support
        </h1>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed max-w-xs mx-auto">
          Send a private message directly to Payvora administrators. Only admins can read your message.
        </p>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-sky-300/90">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Admin-only confidential inbox</span>
        </div>
      </div>

      {submittedTicket ? (
        <div className="card-glass-dark p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base font-extrabold text-white tracking-tight">
              Message Sent to Admin
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your support request has been saved securely. Only Payvora administrators can view your message, and any reply will arrive privately via @PayvoraBot notifications.
            </p>
          </div>

          <div className="py-2.5 px-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-slate-300 flex items-center justify-between">
            <span>Reference</span>
            <span className="font-mono font-bold text-white tabular-nums">
              {submittedTicket.reference}
            </span>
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
              Send Another
            </button>
            <button
              type="button"
              onClick={() => {
                tgHaptics.impact("light");
                navigate("/profile");
              }}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl btn-cyan-glow text-xs font-extrabold text-white transition whitespace-nowrap"
            >
              Back to Profile
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card-glass-dark p-5 space-y-4">
          {/* Topic / Category Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-200">
              Topic
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TOPICS.map((topic) => {
                const active = category === topic.value;
                return (
                  <button
                    key={topic.value}
                    type="button"
                    onClick={() => {
                      tgHaptics.selection();
                      setCategory(topic.value);
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition whitespace-nowrap ${
                      active
                        ? "bg-sky-500/20 border-sky-400/60 text-sky-300 shadow-sm"
                        : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]"
                    }`}
                  >
                    {topic.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subject */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-subject" className="font-bold text-slate-200">
                Subject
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
              placeholder="Brief summary of your issue..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#050b18] border border-white/10 focus:border-sky-400/70 focus:outline-none text-sm text-white placeholder:text-slate-500 select-text"
              required
            />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="support-message" className="font-bold text-slate-200">
                Message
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
              placeholder="Write your message here (task name, withdrawal address, or details)..."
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
                <span>Sending to Admin...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Send Message to Admin</span>
              </>
            )}
          </button>
        </form>
      )}

      <TelegramModal
        isOpen={Boolean(modalError)}
        onClose={() => setModalError(null)}
        type="error"
        title="Unable to Send"
        message={modalError || ""}
        actionText="OK"
      />
    </div>
  );
}
