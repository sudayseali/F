import { CheckCircle2, Clock, XCircle, AlertTriangle, PlayCircle, MessageSquare } from "lucide-react";
import { formatCoins, formatLocaleDate } from "../../lib/utils";
import type { OfferDisputeItem, OfferHistoryProgressItem } from "../../types";
import { useI18n, type AppTranslations } from "../../i18n";

interface OfferHistoryViewProps {
  progressItems: OfferHistoryProgressItem[];
  disputes: OfferDisputeItem[];
  legacyLogs: Array<{
    id: string;
    provider: string;
    external_transaction_id: string;
    amount: number;
    status: string;
    created_at: string;
  }>;
  loading: boolean;
  onReportMissing: (offerId: string, clickId?: string | null) => void;
}

function getStatusMeta(status: string, t: AppTranslations) {
  const normalized = String(status || "").toLowerCase();
  const translatedLabel = t.offerwall.statusLabels[normalized] || status;
  switch (normalized) {
    case "completed":
    case "credited":
    case "resolved":
      return {
        label: normalized === "credited" ? (t.offerwall.statusLabels.completed || translatedLabel) : translatedLabel,
        icon: CheckCircle2,
        cls: "text-[#059669]",
      };
    case "pending":
    case "investigating":
    case "open":
      return { label: translatedLabel, icon: Clock, cls: "text-[#D97706]" };
    case "reversed":
      return { label: translatedLabel, icon: AlertTriangle, cls: "text-[#DC2626]" };
    case "failed":
    case "rejected":
      return { label: translatedLabel, icon: XCircle, cls: "text-[#DC2626]" };
    default:
      return { label: t.offerwall.statusLabels.started || "Started", icon: PlayCircle, cls: "text-[#5B6B84]" };
  }
}

export function OfferHistoryView({
  progressItems,
  disputes,
  legacyLogs,
  loading,
  onReportMissing,
}: OfferHistoryViewProps) {
  const { t, lang } = useI18n();

  if (loading) {
    return (
      <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
        {[1, 2, 3].map((i) => (
          <div key={i} className="p-4 space-y-2 animate-pulse">
            <div className="h-3.5 w-36 rounded bg-[#EEF4FF]" />
            <div className="h-3 w-24 rounded bg-[#EEF4FF]" />
          </div>
        ))}
      </div>
    );
  }

  const hasAny = progressItems.length > 0 || legacyLogs.length > 0 || disputes.length > 0;

  if (!hasAny) {
    return (
      <div className="surface-card p-8 text-center space-y-2">
        <Clock className="w-6 h-6 text-[#8A99B0] mx-auto" strokeWidth={1.75} />
        <h3 className="text-sm font-semibold text-[#0B1528]">{t.offerwall.noActivityTitle}</h3>
        <p className="text-xs text-[#5B6B84] max-w-xs mx-auto leading-relaxed">
          {t.offerwall.noActivityDesc}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {legacyLogs.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-[#5B6B84] px-0.5">
            {t.offerwall.partnerCompletions}
          </h3>
          <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
            {legacyLogs.map((log) => {
              const meta = getStatusMeta(log.status, t);
              const Icon = meta.icon;
              return (
                <div key={log.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm">
                      <Icon className={`w-4 h-4 shrink-0 ${meta.cls}`} strokeWidth={1.85} />
                      <span className="font-semibold text-[#0B1528] uppercase text-xs">
                        {log.provider}
                      </span>
                      <span className="text-xs text-[#8A99B0] truncate tabular-nums">
                        · #{log.external_transaction_id}
                      </span>
                    </div>
                    <div className="text-xs text-[#8A99B0] mt-1 tabular-nums">
                      {formatLocaleDate(log.created_at, lang, true)} · <span className={meta.cls}>{meta.label}</span>
                    </div>
                  </div>
                  <div className={`text-sm font-semibold tabular-nums shrink-0 ${log.status === "reversed" ? "text-[#DC2626]" : "text-[#059669]"}`}>
                    {log.status === "reversed" ? "-" : "+"}{formatCoins(log.amount)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {progressItems.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-[#5B6B84] px-0.5">
            {t.offerwall.offerProgress}
          </h3>
          <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
            {progressItems.map((item) => {
              const meta = getStatusMeta(item.progress_status, t);
              const Icon = meta.icon;
              const title = item.offer?.title || "Partner Offer";
              const provider = item.offer?.provider?.display_name || "Partner";
              const displayAmount =
                item.progress_status === "completed" && item.reward_amount > 0
                  ? item.reward_amount
                  : item.offer?.user_reward || 0;

              return (
                <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Icon className={`w-4 h-4 shrink-0 ${meta.cls}`} strokeWidth={1.85} />
                      <h4 className="text-[14px] font-semibold text-[#0B1528] truncate">{title}</h4>
                    </div>
                    <p className="text-xs text-[#8A99B0] mt-1 truncate">
                      {provider} · {formatLocaleDate(item.last_updated_at, lang)} ·{" "}
                      <span className={meta.cls}>{meta.label}</span>
                      {item.status_note ? ` · ${item.status_note}` : ""}
                    </p>
                  </div>

                  <div className="text-right rtl:text-left shrink-0">
                    <div className={`text-[13px] font-semibold tabular-nums ${item.progress_status === "reversed" ? "text-[#DC2626]" : "text-[#059669]"}`}>
                      {item.progress_status === "reversed" ? "-" : "+"}{formatCoins(displayAmount)}
                    </div>
                    {item.progress_status === "started" && (
                      <button
                        type="button"
                        onClick={() => onReportMissing(item.offer_id, item.click_id)}
                        className="text-[11px] font-medium text-[#0D5BFF] hover:underline mt-0.5 min-h-[32px] cursor-pointer"
                      >
                        {t.offerwall.missingRewardBtn}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {disputes.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-[#5B6B84] px-0.5">
            {t.offerwall.rewardTickets}
          </h3>
          <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
            {disputes.map((d) => {
              const meta = getStatusMeta(d.status, t);
              return (
                <div key={d.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1528] truncate">
                      <MessageSquare className="w-3.5 h-3.5 text-[#5B6B84] shrink-0" />
                      <span className="truncate">{d.offer?.title || "Offer Support Ticket"}</span>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${meta.cls}`}>{meta.label}</span>
                  </div>
                  <p className="text-xs text-[#5B6B84] leading-relaxed">{d.reason}</p>
                  {d.admin_note && (
                    <p className="text-xs text-[#24344D] pt-2 border-t border-[#EEF3FC]">
                      {t.offerwall.replyPrefix} {d.admin_note}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
