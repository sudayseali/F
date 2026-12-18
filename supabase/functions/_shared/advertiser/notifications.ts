// supabase/functions/_shared/advertiser/notifications.ts
// Real-time notifications from Payvora marketplace submissions -> Advertiser Telegram Bot
// and from Advertiser submission decisions -> Worker Payvora User Bot.

import { formatCoinsAmount } from "../validation.ts";
import { sendUserAlert, notifyReferrerOfCommission } from "../alerts.ts";
import { resolveAdvertiserLang } from "./auth-and-state.ts";
import { escapeHtml, getCategoryButtonLabel, getCategoryEmoji, sendLoggedAdvertiserMessage, sendLoggedAdvertiserPhoto } from "./bot-ui.ts";
import { getAdvBotTexts } from "./i18n.ts";

/**
 * Notifies the owning advertiser immediately in the Advertiser Telegram Bot
 * when a worker submits proof for an advertiser-funded task.
 * Uses short-lived signed URLs (15 min) for private proof screenshots.
 */
export async function notifyAdvertiserOfSubmission(
  supabaseAdmin: any,
  params: {
    taskId: string;
    submissionId: string;
    workerUserId: string;
    proofPath: string;
    submittedUsername?: string | null;
    attemptCount?: number;
  }
): Promise<boolean> {
  try {
    const { data: taskRow } = await supabaseAdmin
      .from("tasks")
      .select("id, title, reward, category, target_url, source_type, advertiser_id")
      .eq("id", params.taskId)
      .maybeSingle();

    if (!taskRow || taskRow.source_type !== "advertiser" || !taskRow.advertiser_id) {
      return false; // Admin-funded tasks never notify advertisers
    }

    const [{ data: advRow }, { data: workerRow }] = await Promise.all([
      supabaseAdmin
        .from("advertisers")
        .select("id, telegram_id, status, preferred_language, language_code")
        .eq("id", taskRow.advertiser_id)
        .maybeSingle(),
      supabaseAdmin
        .from("users")
        .select("username, first_name")
        .eq("id", params.workerUserId)
        .maybeSingle(),
    ]);

    if (!advRow?.telegram_id || advRow.status === "suspended") {
      return false;
    }

    const advLang = resolveAdvertiserLang(advRow);
    const t = getAdvBotTexts(advLang);

    const workerLabel = params.submittedUsername
      ? params.submittedUsername
      : workerRow?.username
      ? `@${workerRow.username}`
      : workerRow?.first_name || t.defaultWorkerName;

    const attemptNote = (params.attemptCount || 1) > 1 ? ` (Resubmission #${params.attemptCount})` : "";
    const catEmoji = getCategoryEmoji(taskRow.category, taskRow.target_url, taskRow.title);
    const catLabel = getCategoryButtonLabel(taskRow.category, taskRow.target_url, taskRow.title);
    const caption = [
      `📥 <b>New Task Submission${escapeHtml(attemptNote)}</b>`,
      "",
      `${catEmoji} ${escapeHtml(taskRow.title)} (${escapeHtml(catLabel)})`,
      `👤 <b>${escapeHtml(workerLabel)}</b>`,
      `🪙 <b>${escapeHtml(formatCoinsAmount(taskRow.reward))}</b> ($${Number(taskRow.reward || 0).toFixed(3)})`,
      `🆔 <code>${escapeHtml(params.submissionId.slice(0, 8))}</code>`,
    ].join("\n");

    const buttons = [
      [
        { text: t.btnApprove, callback_data: `sub:app:${params.submissionId}` },
        { text: t.btnReject, callback_data: `sub:rej:${params.submissionId}` },
      ],
      [{ text: t.btnPendingSubmissions, callback_data: "menu:submissions" }],
    ];

    let signedUrl: string | null = null;
    if (params.proofPath) {
      const { data: signed } = await supabaseAdmin.storage
        .from("proofs")
        .createSignedUrl(params.proofPath, 900);
      signedUrl = signed?.signedUrl || null;
    }

    if (signedUrl) {
      const res = await sendLoggedAdvertiserPhoto(supabaseAdmin, {
        telegramId: Number(advRow.telegram_id),
        advertiserId: advRow.id,
        eventKey: "new_task_submission",
        referenceId: params.submissionId,
        photoUrl: signedUrl,
        caption,
        inlineKeyboard: buttons,
        proofOpenLinkText: t.openProofLinkText,
      });
      return res.delivered;
    }

    const fallbackRes = await sendLoggedAdvertiserMessage(supabaseAdmin, {
      telegramId: Number(advRow.telegram_id),
      advertiserId: advRow.id,
      eventKey: "new_task_submission",
      referenceId: params.submissionId,
      text: caption,
      inlineKeyboard: buttons,
    });
    return fallbackRes.delivered;
  } catch (err: any) {
    console.warn("[NOTIFY_ADVERTISER_SUBMISSION_WARN]", err?.message || err);
    return false;
  }
}

/**
 * Notifies the worker via the main Payvora User Bot & In-App Inbox after
 * an advertiser approves or rejects their task submission.
 */
export async function notifyWorkerOfAdvertiserDecision(
  supabaseAdmin: any,
  params: {
    workerUserId: string;
    submissionId: string;
    taskId: string;
    taskTitle: string;
    taskCategory?: string | null;
    taskTargetUrl?: string | null;
    decision: "approved" | "rejected";
    rewardUsd: number;
    reason?: string | null;
    skipWorkerReferralBonus?: boolean;
    payvoraProfitUsd?: number;
    referralCommissionCredited?: number;
  }
): Promise<void> {
  try {
    let category = params.taskCategory || null;
    let targetUrl = params.taskTargetUrl || null;
    if ((!category || !targetUrl) && params.taskId) {
      try {
        const { data: taskRow } = await supabaseAdmin
          .from("tasks")
          .select("category, target_url")
          .eq("id", params.taskId)
          .maybeSingle();
        if (taskRow) {
          category = category || taskRow.category || null;
          targetUrl = targetUrl || taskRow.target_url || null;
        }
      } catch {
        // Non-blocking lookup
      }
    }

    if (params.decision === "approved") {
      await sendUserAlert(supabaseAdmin, {
        userId: params.workerUserId,
        category: "task",
        eventKey: "task_approved",
        title: "Task Approved!",
        message: `Your submission for "${params.taskTitle}" was approved and +${formatCoinsAmount(params.rewardUsd)} was credited to your wallet.`,
        amount: params.rewardUsd,
        actionUrl: "/wallet",
        ctaLabel: "💰 View Wallet",
        metadata: {
          submission_id: params.submissionId,
          task_id: params.taskId,
          category,
          target_url: targetUrl,
          reviewed_by: "advertiser",
        },
      });
      if (!params.skipWorkerReferralBonus) {
        await notifyReferrerOfCommission(
          supabaseAdmin,
          params.workerUserId,
          params.rewardUsd,
          `task "${params.taskTitle}"`,
          {
            commissionBaseAmount: params.payvoraProfitUsd,
            isPayvoraProfitBasis: typeof params.payvoraProfitUsd === "number",
            creditedCommissionOverride: params.referralCommissionCredited,
          }
        );
      }
    } else {
      await sendUserAlert(supabaseAdmin, {
        userId: params.workerUserId,
        category: "task",
        eventKey: "task_rejected",
        title: "Task Submission Declined",
        message: params.reason
          ? `Your submission for "${params.taskTitle}" was declined: ${params.reason}`
          : `Your submission for "${params.taskTitle}" did not meet the proof requirements.`,
        actionUrl: `/tasks/${params.taskId}`,
        ctaLabel: "📋 View Task",
        metadata: {
          submission_id: params.submissionId,
          task_id: params.taskId,
          category,
          target_url: targetUrl,
          reviewed_by: "advertiser",
        },
      });
    }
  } catch (err: any) {
    console.warn("[NOTIFY_WORKER_DECISION_WARN]", err?.message || err);
  }
}
