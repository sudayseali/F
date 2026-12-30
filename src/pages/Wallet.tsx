import {
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Copy,
  Check,
  Eye,
  EyeOff,
} from "lucide-react";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { motion } from "motion/react";
import { useTelegram } from "../contexts/TelegramContext";
import { supabase, invokeEdgeFunction } from "../lib/supabase";
import { tgHaptics } from "../lib/telegram";
import { TelegramModal } from "../components/TelegramModal";
import { PayvoraSpinner, PayvoraLoadingState } from "../components";
import { BalanceDisplay, useBalancePrivacy } from "../components/BalanceDisplay";
import { APP_CONFIG } from "../config/appConfig";
import { copyTextToClipboard, formatCoins, formatLocaleDate, formatUsd } from "../lib/utils";
import type { PaymentMethod } from "../types";
import { useI18n, type AppTranslations } from "../i18n";

const METHODS = APP_CONFIG.payouts.supportedMethods;
const HISTORY_PAGE_SIZE = 15;

const METHOD_IMAGE_ICONS: Record<string, string> = {
  usdt: "/assets/aistudio/Hw_7c50b185.png",
  usdt_bep20: "/assets/aistudio/file_00000000856c9211a804dc0216f9c63e_b13aee52.png",
};

interface WithdrawalMeta {
  id: string;
  amount: number;
  method: string;
  wallet_address: string;
  status: string;
  tx_hash?: string | null;
  admin_note?: string | null;
  requested_at?: string;
  processed_at?: string | null;
}

function validateClientAddress(method: PaymentMethod, addr: string, t: AppTranslations): string | null {
  const clean = addr.trim();
  if (!clean) return t.wallet.errAddressEmpty;
  if (method === "usdt" || method === "trx") {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(clean)) {
      return t.wallet.errTrc20;
    }
  } else if (method === "usdt_bep20") {
    if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) {
      return t.wallet.errBep20;
    }
  }
  return null;
}

export function Wallet() {
  const { user, runtimeConfig, refreshUser } = useTelegram();
  const { t, lang } = useI18n();
  const [balanceHidden, toggleBalanceHidden] = useBalancePrivacy();
  const balance = user?.balance || 0;

  const minWithdrawalUsd = runtimeConfig.minWithdrawalUsd;
  const payoutsPaused = runtimeConfig.maintenanceMode || !runtimeConfig.withdrawalsEnabled;

  const enabledMethods = useMemo(() => {
    const allowed = new Set(runtimeConfig.supportedMethods.map((m) => m.toLowerCase()));
    return METHODS.filter((m) => allowed.has(m.id.toLowerCase()));
  }, [runtimeConfig.supportedMethods]);

  const [activeTab, setActiveTab] = useState<"withdraw" | "history">("withdraw");
  const [method, setMethod] = useState<PaymentMethod>(() => enabledMethods[0]?.id || "usdt");
  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [withdrawalsById, setWithdrawalsById] = useState<Record<string, WithdrawalMeta>>({});
  const [loading, setLoading] = useState(true);
  const [refreshingHistory, setRefreshingHistory] = useState(false);
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [copiedTxHash, setCopiedTxHash] = useState<string | null>(null);

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "info" | "error" | "success";
  }>({
    isOpen: false,
    title: "",
    message: "",
    type: "info",
  });

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === method)) {
      setMethod(enabledMethods[0].id);
    }
  }, [enabledMethods, method]);

  const fetchTransactions = useCallback(async (isManualRefresh = false) => {
    if (!user?.uuid) {
      setLoading(false);
      return;
    }
    if (isManualRefresh) setRefreshingHistory(true);
    try {
      const [txRes, wdRes] = await Promise.all([
        supabase
          .from("transactions")
          .select("*")
          .eq("user_id", user.uuid)
          .order("created_at", { ascending: false }),
        supabase
          .from("withdrawals")
          .select("id, amount, method, wallet_address, status, tx_hash, admin_note, requested_at, processed_at")
          .eq("user_id", user.uuid)
          .order("requested_at", { ascending: false }),
      ]);

      if (txRes.data) setTransactions(txRes.data);
      if (wdRes.data) {
        const lookup: Record<string, WithdrawalMeta> = {};
        for (const w of wdRes.data as WithdrawalMeta[]) {
          lookup[w.id] = w;
        }
        setWithdrawalsById(lookup);
      }
    } catch (err) {
      console.error("Error fetching transactions:", err);
    } finally {
      setLoading(false);
      setRefreshingHistory(false);
    }
  }, [user?.uuid]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleCopyHash = async (hash: string) => {
    tgHaptics.selection();
    const ok = await copyTextToClipboard(hash);
    if (ok) {
      setCopiedTxHash(hash);
      setTimeout(() => setCopiedTxHash(null), 1800);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setModalState({
        isOpen: true,
        title: t.gates.authRequired,
        message: t.wallet.authReqMsg(APP_CONFIG.telegram.botUsername),
        type: "error",
      });
      return;
    }

    if (payoutsPaused || enabledMethods.length === 0) {
      setModalState({
        isOpen: true,
        title: t.wallet.pausedTitle,
        message: runtimeConfig.maintenanceMode
          ? (runtimeConfig.maintenanceMessage || t.wallet.maintDefault)
          : t.wallet.pausedDefault,
        type: "info",
      });
      return;
    }

    const numAmount = parseFloat(amount);
    if (!method || !enabledMethods.some((m) => m.id === method)) {
      setModalState({
        isOpen: true,
        title: t.wallet.selectMethodTitle,
        message: t.wallet.selectMethodMsg,
        type: "error",
      });
      return;
    }

    if (!Number.isFinite(numAmount) || numAmount < minWithdrawalUsd) {
      setModalState({
        isOpen: true,
        title: t.wallet.minAmountTitle,
        message: t.wallet.minAmountMsg(formatUsd(minWithdrawalUsd)),
        type: "error",
      });
      return;
    }

    if (numAmount > balance) {
      setModalState({
        isOpen: true,
        title: t.wallet.insuffTitle,
        message: t.wallet.insuffMsg(formatUsd(balance)),
        type: "error",
      });
      return;
    }

    const addressErr = validateClientAddress(method, address, t);
    if (addressErr) {
      setModalState({
        isOpen: true,
        title: t.wallet.invalidAddrTitle,
        message: addressErr,
        type: "error",
      });
      return;
    }

    const cleanAddress = address.trim();
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `wd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    setIsProcessing(true);
    try {
      await invokeEdgeFunction("withdraw", {
        amount: numAmount,
        method,
        wallet_address: cleanAddress,
        idempotency_key: idempotencyKey,
      });

      await Promise.all([refreshUser(), fetchTransactions()]);
      tgHaptics.notification("success");

      setModalState({
        isOpen: true,
        title: t.wallet.wdSubmittedTitle,
        message: t.wallet.wdSubmittedMsg(formatUsd(numAmount), method.toUpperCase()),
        type: "success",
      });

      setAmount("");
      setAddress("");
      setActiveTab("history");
    } catch (err: any) {
      tgHaptics.notification("error");
      setModalState({
        isOpen: true,
        title: t.wallet.wdFailedTitle,
        message: err.message || t.wallet.wdFailedMsg,
        type: "error",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const visibleTransactions = transactions.slice(0, visibleCount);
  const hasMoreHistory = transactions.length > visibleCount;

  return (
    <div className="space-y-5 pb-4">
      {/* Balance Header */}
      <section className="pt-2 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <p className="text-xs font-medium text-[#5B6B84]">
            {t.wallet.payvoraBalance}
          </p>
          <button
            type="button"
            onClick={() => {
              tgHaptics.selection();
              toggleBalanceHidden();
            }}
            aria-label={balanceHidden ? "Show balance" : "Hide balance"}
            className="min-w-[28px] min-h-[28px] -my-1 rounded-lg flex items-center justify-center text-[#8A99B0] hover:text-[#0B1528] hover:bg-[#F0F5FF] transition cursor-pointer"
          >
            {balanceHidden ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
        <div className="pt-0.5">
          <BalanceDisplay amount={balance} hidden={balanceHidden} size="hero" />
        </div>
        <div className="flex items-center gap-1.5 text-xs tabular-nums">
          <span className="text-[#5B6B84]">
            {balanceHidden ? "••••••" : `≈ ${formatCoins(balance)}`}
          </span>
          <span className="text-[#8A99B0]" aria-hidden="true">·</span>
          <span className={user?.status === "suspended" ? "text-[#DC2626] font-medium" : "text-[#059669] font-medium"}>
            {user?.status === "suspended" ? t.wallet.suspended : t.wallet.verifiedPayout}
          </span>
        </div>
      </section>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-white rounded-xl border border-[#E3ECFA]">
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setActiveTab("withdraw");
          }}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "withdraw"
              ? "bg-white shadow-[0_1px_4px_rgba(13,91,255,0.08)] text-[#0B1528]"
              : "text-[#5B6B84] hover:text-[#0B1528]"
          }`}
        >
          {t.wallet.withdrawFunds}
        </button>
        <button
          type="button"
          onClick={() => {
            tgHaptics.selection();
            setActiveTab("history");
          }}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "history"
              ? "bg-white shadow-[0_1px_4px_rgba(13,91,255,0.08)] text-[#0B1528]"
              : "text-[#5B6B84] hover:text-[#0B1528]"
          }`}
        >
          {t.wallet.historyTab(transactions.length)}
        </button>
      </div>

      {/* Withdraw View */}
      {activeTab === "withdraw" && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="surface-card p-5 space-y-5"
        >
          {payoutsPaused && (
            <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/25 p-3 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-[#24344D]">
                <span className="font-semibold block text-[#0B1528]">{t.wallet.pausedTitle}</span>
                <span className="text-[#5B6B84]">
                  {runtimeConfig.maintenanceMode
                    ? (runtimeConfig.maintenanceMessage || t.wallet.maintDefault)
                    : t.wallet.pausedDefault}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <h2 className="font-semibold text-[#0B1528]">{t.wallet.selectMethod}</h2>
              <span className="text-[#8A99B0] tabular-nums">
                {t.wallet.minBadge(formatUsd(minWithdrawalUsd))}
              </span>
            </div>

            {enabledMethods.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5B6B84]">
                {t.wallet.noMethods}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E3ECFA] divide-y divide-[#EEF3FC] overflow-hidden">
                {enabledMethods.map((m) => {
                  const isSelected = method === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        tgHaptics.impact("light");
                        setMethod(m.id);
                      }}
                      className={`w-full text-left rtl:text-right px-3.5 py-3.5 min-h-[58px] transition-colors flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? "bg-[#EEF4FF]"
                          : "bg-transparent hover:bg-[#F5F9FF]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
                        {METHOD_IMAGE_ICONS[m.id] ? (
                          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0">
                            <img
                              src={METHOD_IMAGE_ICONS[m.id]}
                              alt={m.name}
                              loading="eager"
                              decoding="sync"
                              className="w-11 h-11 object-contain drop-shadow-[0_3px_8px_rgba(5,150,105,0.24)]"
                            />
                          </div>
                        ) : (
                          <div className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border bg-[#DC2626]/12 border-[#DC2626]/25 text-[#DC2626]">
                            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                              <path d="M12 2L2 19.5L12 17L22 19.5L12 2Z" />
                            </svg>
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#0B1528] flex items-center gap-1.5">
                            <span>{m.name}</span>
                            {m.id === "usdt" && (
                              <span className="text-[11px] font-medium text-[#8A99B0]">
                                · {t.wallet.stablecoin}
                              </span>
                            )}
                            {m.id === "usdt_bep20" && (
                              <span className="text-[11px] font-medium text-[#8A99B0]">
                                · BSC
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5B6B84] truncate mt-0.5">
                            {t.wallet.methodDesc[m.id as "usdt" | "usdt_bep20" | "trx"] || t.wallet.methodDesc.trx}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                          isSelected ? "border-[#0D5BFF]" : "border-[#D3E1F7]"
                        }`}
                      >
                        {isSelected && <span className="w-2 h-2 rounded-full bg-[#0D5BFF]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {method && enabledMethods.length > 0 && (
            <form onSubmit={handleWithdrawSubmit} className="space-y-3.5 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#5B6B84] mb-1.5">
                  {t.wallet.amountLabel}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.0001"
                    min={minWithdrawalUsd}
                    max={balance}
                    placeholder={formatUsd(minWithdrawalUsd)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    disabled={payoutsPaused}
                    className="w-full min-h-[48px] bg-[#F5F8FF] border border-[#DCE6F7] rounded-xl pl-3.5 pr-16 rtl:pr-3.5 rtl:pl-16 py-2.5 text-sm text-[#0B1528] placeholder:text-[#8A99B0] focus:outline-none focus:border-[#0D5BFF] disabled:opacity-50 tabular-nums"
                    required
                  />
                  <button
                    type="button"
                    disabled={payoutsPaused}
                    onClick={() => setAmount(formatUsd(Math.floor(balance * 10000 + 1e-9) / 10000))}
                    className="absolute right-2 rtl:right-auto rtl:left-2 top-1/2 -translate-y-1/2 min-h-[32px] px-2.5 rounded-lg bg-[#EEF4FF] hover:bg-[#E5EEFF] border border-[#E3ECFA] text-[11px] font-semibold text-[#0B1528] transition disabled:opacity-40 cursor-pointer"
                  >
                    {t.wallet.maxBtn}
                  </button>
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#5B6B84] mb-1.5">
                  {METHOD_IMAGE_ICONS[method] && (
                    <img
                      src={METHOD_IMAGE_ICONS[method]}
                      alt={method}
                      loading="eager"
                      decoding="sync"
                      className="w-5 h-5 object-contain shrink-0"
                    />
                  )}
                  <span>
                    {t.wallet.addressLabels[method as "usdt" | "usdt_bep20" | "trx"] || t.wallet.addressLabels.trx}
                  </span>
                </label>
                <input
                  type="text"
                  placeholder={METHODS.find((m) => m.id === method)?.placeholder}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={payoutsPaused}
                  className="w-full min-h-[46px] bg-[#F5F8FF] border border-[#DCE6F7] rounded-xl px-3.5 py-2.5 text-[#0B1528] placeholder:text-[#8A99B0] focus:outline-none focus:border-[#0D5BFF] font-mono text-xs disabled:opacity-50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isProcessing || payoutsPaused}
                className="btn-primary w-full min-h-[48px] rounded-xl text-sm disabled:opacity-45 flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <PayvoraSpinner size="sm" />
                    <span>{t.wallet.processing}</span>
                  </>
                ) : payoutsPaused ? (
                  <span>{t.wallet.pausedBtn}</span>
                ) : (
                  <span>{t.wallet.requestPayout}</span>
                )}
              </button>
            </form>
          )}
        </motion.div>
      )}

      {/* History View */}
      {activeTab === "history" && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="space-y-3"
        >
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold text-[#0B1528]">{t.wallet.txHistory}</h2>
            <button
              type="button"
              onClick={() => {
                tgHaptics.selection();
                fetchTransactions(true);
              }}
              disabled={refreshingHistory}
              aria-label={t.common.refresh}
              className="min-h-[36px] px-2.5 rounded-lg hover:bg-[#F0F5FF] text-xs font-medium text-[#5B6B84] hover:text-[#0B1528] flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingHistory ? "animate-spin" : ""}`} />
              <span>{t.common.refresh}</span>
            </button>
          </div>

          {loading ? (
            <PayvoraLoadingState message={t.wallet.loadingHistory} size="md" className="py-10" />
          ) : transactions.length === 0 ? (
            <div className="surface-card p-8 text-center text-xs text-[#5B6B84]">
              {t.wallet.noTxYet}
            </div>
          ) : (
            <div className="surface-card divide-y divide-[#EEF3FC] overflow-hidden">
              {visibleTransactions.map((tx) => {
                const rawAmount = Number(tx.amount || 0);
                const isWithdrawalTx = tx.type === "withdrawal_request" || tx.type === "withdrawal";
                const isAdvRefTx =
                  tx.type === "advertiser_referral_commission" ||
                  tx.type === "advertiser_referral_reversal";
                const linkedWithdrawal = tx.reference_id ? withdrawalsById[String(tx.reference_id)] : undefined;
                const isDebit = rawAmount < 0 || isWithdrawalTx;
                const absAmount = formatUsd(Math.abs(rawAmount), isAdvRefTx ? 6 : 4);
                const effectiveStatus = linkedWithdrawal?.status || tx.status || "completed";
                const statusLower = String(effectiveStatus).toLowerCase();
                const statusLabel = t.wallet.statusLabels[statusLower] || effectiveStatus;
                const statusColor =
                  statusLower === "pending" || statusLower === "processing"
                    ? "text-[#D97706]"
                    : statusLower === "rejected" || statusLower === "reversed" || statusLower === "failed"
                    ? "text-[#DC2626]"
                    : "text-[#059669]";
                const typeLabel =
                  tx.type === "advertiser_referral_commission"
                    ? t.wallet.advRefComm
                    : tx.type === "advertiser_referral_reversal"
                    ? t.wallet.advRefRev
                    : String(tx.type || "transaction").replace(/_/g, " ");

                return (
                  <div key={tx.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {linkedWithdrawal?.method && METHOD_IMAGE_ICONS[linkedWithdrawal.method.toLowerCase()] ? (
                          <div className="w-9 h-9 rounded-full bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0 p-1">
                            <img
                              src={METHOD_IMAGE_ICONS[linkedWithdrawal.method.toLowerCase()]}
                              alt={linkedWithdrawal.method.toUpperCase()}
                              loading="eager"
                              decoding="sync"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#EEF4FF] border border-[#E3ECFA] flex items-center justify-center shrink-0">
                            {isDebit ? (
                              <ArrowUpRight className="w-4 h-4 text-[#0B1528]" strokeWidth={1.85} />
                            ) : (
                              <ArrowDownLeft className="w-4 h-4 text-[#059669]" strokeWidth={1.85} />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#0B1528] capitalize truncate">
                            {typeLabel}
                          </div>
                          <div className="text-[11px] text-[#8A99B0] mt-0.5 truncate tabular-nums">
                            {formatLocaleDate(tx.created_at, lang)}
                            {linkedWithdrawal?.method ? ` · ${linkedWithdrawal.method.toUpperCase()}` : ""}
                            {isAdvRefTx ? ` · $${absAmount}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="text-right rtl:text-left shrink-0">
                        <div
                          className={`text-[13px] font-semibold tabular-nums ${
                            isDebit ? "text-[#0B1528]" : "text-[#059669]"
                          }`}
                        >
                          {isWithdrawalTx
                            ? `-$${absAmount}`
                            : isDebit
                            ? `-${formatCoins(Math.abs(rawAmount))}`
                            : `+${formatCoins(Math.abs(rawAmount))}`}
                        </div>
                        <div className={`text-[11px] font-medium capitalize mt-0.5 ${statusColor}`}>
                          {statusLabel}
                        </div>
                      </div>
                    </div>

                    {linkedWithdrawal?.tx_hash && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F8FF] border border-[#E3ECFA] px-3 py-1.5 text-[11px]">
                        <span className="text-[#5B6B84] font-mono truncate select-text">
                          {linkedWithdrawal.tx_hash}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(linkedWithdrawal.tx_hash!)}
                          className="shrink-0 min-h-[32px] px-2 text-[#0B1528] hover:opacity-80 flex items-center gap-1 font-medium cursor-pointer"
                        >
                          {copiedTxHash === linkedWithdrawal.tx_hash ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#059669]" />
                              <span className="text-[#059669]">{t.common.copied}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{t.common.copy}</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {linkedWithdrawal?.status === "rejected" && linkedWithdrawal?.admin_note && (
                      <div className="rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/20 px-3 py-2 text-[11px] text-[#B91C1C] select-text">
                        <span className="font-semibold">{t.common.reasonPrefix} </span>
                        {linkedWithdrawal.admin_note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {hasMoreHistory && (
            <button
              type="button"
              onClick={() => {
                tgHaptics.selection();
                setVisibleCount((prev) => prev + HISTORY_PAGE_SIZE);
              }}
              className="btn-secondary w-full min-h-[44px] rounded-xl text-xs cursor-pointer"
            >
              {t.wallet.showMore(transactions.length - visibleCount)}
            </button>
          )}
        </motion.div>
      )}

      {/* Quiet Security Notice */}
      <div className="flex items-start gap-2.5 px-1 text-[#8A99B0]">
        <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" strokeWidth={1.8} />
        <p className="text-[11px] leading-relaxed">
          {t.wallet.securityNotice(formatUsd(minWithdrawalUsd), formatCoins(minWithdrawalUsd))}
        </p>
      </div>

      <TelegramModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
        title={modalState.title}
        message={modalState.message}
        type={modalState.type}
      />
    </div>
  );
}
