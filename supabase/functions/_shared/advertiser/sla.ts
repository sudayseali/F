// supabase/functions/_shared/advertiser/sla.ts
// Shared 72-hour Advertiser Review SLA runner + worker/advertiser notifications

import { loadAdvertiserRuntimeConfig } from "./auth-and-state.ts";
import { notifyWorkerOfAdvertiserDecision } from "./notifications.ts";
import { escapeHtml, formatMoneyWithCoins, sendLoggedAdvertiserMessage } from "./bot-ui.ts";

export interface SlaProcessedItem {
  submission_id: string;
  task_id: string;
  task_title: string;
  campaign_id: string;
  billing_model?: string;
  worker_id: string;
  advertiser_id: string;
  advertiser_telegram_id: number | null;
  reward_usd: number;
  payvora_profit_basis?: number;
  referral_commission?: number;
  auto_refunded_usd: number;
  submitted_at: string;
}

export interface RunAdvertiserSlaResult {
  slaHours: number;
  processedCount: number;
  items: SlaProcessedItem[];
}

export async function executeAdvertiserSlaAutoApprove(
  supabaseAdmin: any,
  opts?: { slaHoursOverride?: number; limit?: number }
): Promise<RunAdvertiserSlaResult> {
  const cfg = await loadAdvertiserRuntimeConfig(supabaseAdmin);
  const slaHours =
    opts?.slaHoursOverride !== undefined && Number.isFinite(opts.slaHoursOverride)
      ? Math.min(336, Math.max(24, Math.floor(opts.slaHoursOverride)))
      : cfg.sla_auto_approve_hours;
  const limit = opts?.limit !== undefined ? Math.min(200, Math.max(1, Math.floor(opts.limit))) : 50;

  const { data: rpcRes, error } = await supabaseAdmin.rpc("auto_approve_stale_advertiser_submissions", {
    p_sla_hours: slaHours,
    p_limit: limit,
  });

  if (error) {
    throw error;
  }

  const items: SlaProcessedItem[] = Array.isArray(rpcRes?.items) ? rpcRes.items : [];

  for (const item of items) {
    const rewardUsd = Number(item.reward_usd || 0);
    await notifyWorkerOfAdvertiserDecision(supabaseAdmin, {
      workerUserId: item.worker_id,
      submissionId: item.submission_id,
      taskId: item.task_id,
      taskTitle: item.task_title || "Micro-Task",
      decision: "approved",
      rewardUsd,
      reason: `Auto-approved after ${slaHours}h advertiser review SLA`,
      payvoraProfitUsd:
        item.payvora_profit_basis !== undefined && item.payvora_profit_basis !== null
          ? Number(item.payvora_profit_basis)
          : undefined,
      referralCommissionCredited:
        item.referral_commission !== undefined && item.referral_commission !== null
          ? Number(item.referral_commission)
          : undefined,
    });

    if (item.advertiser_telegram_id) {
      const refundedLine =
        Number(item.auto_refunded_usd || 0) > 0
          ? `\n↩️ Leftover Escrow Refunded: <b>${escapeHtml(formatMoneyWithCoins(item.auto_refunded_usd))}</b>`
          : "";
      await sendLoggedAdvertiserMessage(supabaseAdmin, {
        telegramId: Number(item.advertiser_telegram_id),
        advertiserId: item.advertiser_id,
        eventKey: "submission_sla_auto_approved",
        referenceId: item.submission_id,
        text: [
          `⏱ <b>${slaHours}h SLA Auto-Approval Executed</b>`,
          "",
          `📋 Task: <b>${escapeHtml(item.task_title || "Task")}</b>`,
          `🆔 Submission: <code>${escapeHtml(String(item.submission_id).slice(0, 8))}</code>`,
          `💰 Worker Paid from Escrow: <b>${escapeHtml(formatMoneyWithCoins(rewardUsd))}</b>${refundedLine}`,
          "",
          "This submission was pending beyond the review window without approval or rejection, so reserved funds were automatically released to the worker.",
        ].join("\n"),
      });
    }
  }

  return {
    slaHours: Number(rpcRes?.sla_hours ?? slaHours),
    processedCount: Number(rpcRes?.processed_count ?? items.length),
    items,
  };
}
