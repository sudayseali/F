// supabase/functions/submit_task/index.ts
// Secure user task submission endpoint with JWT authentication, quota check,
// distributed rate limiting, manual screenshot proof flow, AND instant Telegram
// channel/group auto-verification (`auto_telegram_join`) via Bot getChatMember.

import { handleCors } from "../_shared/cors.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { verifyUserRequest } from "../_shared/auth.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { sanitizeString, isValidUuid, formatCoinsAmount } from "../_shared/validation.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { sendUserAlert, notifyReferrerOfCommission } from "../_shared/alerts.ts";
import { enforceVpnPolicy } from "../_shared/vpn-check.ts";
import { checkTelegramChannelMembership, normalizeTelegramChatId } from "../_shared/channel-check.ts";
import { verifyAndHashUploadedProof, isValidSha256Hex, isValidUserProofPath } from "../_shared/proof-hash.ts";
import { notifyAdvertiserOfSubmission } from "../_shared/advertiser/notifications.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { runInBackground } from "../_shared/background.ts";

async function bestEffortRemoveProofFile(supabaseAdmin: any, userId: string, path: string) {
  if (!isValidUserProofPath(userId, path)) return;
  try {
    const { error } = await supabaseAdmin.storage.from("proofs").remove([path]);
    if (error) {
      console.warn("[PROOF_CLEANUP_WARN]", { message: error.message });
    }
  } catch (err) {
    console.warn("[PROOF_CLEANUP_EXCEPTION]", { message: String(err) });
  }
}

const REGION_DISPLAY =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

const CONTINENT_KEYWORDS = new Set([
  "africa",
  "asia",
  "europe",
  "north america",
  "south america",
  "oceania",
  "australia",
]);

function isCountryEligibleForTask(
  allowedCountries: unknown,
  userCountryCode: string | null | undefined
): boolean {
  if (!Array.isArray(allowedCountries) || allowedCountries.length === 0) return true;
  const cleaned = allowedCountries
    .map((c) => String(c || "").trim())
    .filter(Boolean);
  if (cleaned.length === 0) return true;

  const lowerList = cleaned.map((c) => c.toLowerCase());
  if (lowerList.some((c) => c === "international" || c === "all" || c === "global" || c === "worldwide")) {
    return true;
  }

  // If country cannot be resolved from IP reputation, fail open to avoid locking out legitimate users
  if (!userCountryCode || !/^[A-Z]{2}$/i.test(userCountryCode)) {
    return true;
  }

  const codeUpper = userCountryCode.toUpperCase();
  const codeLower = codeUpper.toLowerCase();
  let fullCountryNameLower = "";
  try {
    fullCountryNameLower = (REGION_DISPLAY?.of(codeUpper) || "").toLowerCase();
  } catch {
    fullCountryNameLower = "";
  }

  // If the admin entered only continent names (e.g. "Africa"), avoid false blocking without continent lookup
  const hasExplicitCountryRestriction = lowerList.some((c) => !CONTINENT_KEYWORDS.has(c));
  if (!hasExplicitCountryRestriction) return true;

  const aliasMap: Record<string, string> = {
    uk: "gb",
    usa: "us",
    "united states of america": "us",
  };

  for (const item of lowerList) {
    const normalized = aliasMap[item] || item;
    if (normalized === codeLower) return true;
    if (fullCountryNameLower && normalized === fullCountryNameLower) return true;
  }

  return false;
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const clientIp = getClientIp(req);

  try {
    if (req.method !== "POST") {
      throw new AppError("Method Not Allowed", 405, "METHOD_NOT_ALLOWED");
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Run independent pre-flight checks in parallel: IP rate limit, JWT verification & body parse
    const [ipRateRes, authRes, bodyRes] = await Promise.allSettled([
      checkDistributedRateLimit(supabaseAdmin, `task_sub_ip_${clientIp}`, 120, 60),
      verifyUserRequest(req),
      req.json().catch(() => ({})),
    ]);

    if (ipRateRes.status === "rejected") throw ipRateRes.reason;
    if (!ipRateRes.value.allowed) {
      throw new AppError("Too many task submissions. Please wait a moment.", 429, "RATE_LIMIT_EXCEEDED");
    }

    if (authRes.status === "rejected") throw authRes.reason;
    const verifiedUser = authRes.value;
    const userId = verifiedUser.id;

    const body = bodyRes.status === "fulfilled" && bodyRes.value && typeof bodyRes.value === "object" ? bodyRes.value : {};
    const { task_id, proof_text, proof_data, proof, proof_url, proof_hash, telegram_username } = body as Record<string, unknown>;
    const candidateProofPath = String(proof_text || proof_data || proof || proof_url || "").trim();

    // 2. Validate Task ID early before hitting per-user RPCs
    if (!task_id || !isValidUuid(task_id)) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_invalid_task_id");
      }
      throw new AppError("A valid task ID is required.", 400, "INVALID_TASK_ID");
    }

    // 3. Run per-user rate limit, VPN policy enforcement, and task metadata lookup concurrently
    const [userRateRes, vpnRes, taskQueryRes] = await Promise.allSettled([
      checkDistributedRateLimit(supabaseAdmin, `task_sub_usr_${userId}`, 6, 60),
      enforceVpnPolicy(supabaseAdmin, req, clientIp, "submit_task", userId),
      supabaseAdmin
        .from("tasks")
        .select("id, title, reward, status, verification_type, verification_chat_id, target_url, allowed_countries, source_type, advertiser_id")
        .eq("id", task_id)
        .maybeSingle(),
    ]);

    if (userRateRes.status === "rejected" || !userRateRes.value.allowed) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_rate_limited");
      }
      if (userRateRes.status === "rejected") throw userRateRes.reason;
      throw new AppError("Please wait a moment before submitting another task.", 429, "RATE_LIMIT_EXCEEDED");
    }

    if (vpnRes.status === "rejected") {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_vpn_blocked");
      }
      throw vpnRes.reason;
    }
    const vpnResult = vpnRes.value;

    if (taskQueryRes.status === "rejected") {
      throw taskQueryRes.reason;
    }
    const taskQuery = taskQueryRes.value;

    let taskMeta: any = null;
    if (taskQuery.error) {
      const msg = String(taskQuery.error.message || "").toLowerCase();
      if (
        (taskQuery.error as any).code === "42703" ||
        msg.includes("verification_type") ||
        msg.includes("allowed_countries") ||
        msg.includes("source_type")
      ) {
        const legacyTaskQuery = await supabaseAdmin
          .from("tasks")
          .select("id, title, reward, status, target_url")
          .eq("id", task_id)
          .maybeSingle();
        if (legacyTaskQuery.error) throw legacyTaskQuery.error;
        taskMeta = legacyTaskQuery.data ? { ...legacyTaskQuery.data, verification_type: "manual_screenshot", source_type: "admin" } : null;
      } else {
        throw taskQuery.error;
      }
    } else {
      taskMeta = taskQuery.data;
    }

    if (!taskMeta) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_task_not_found");
      }
      throw new AppError("Task not found.", 404, "TASK_NOT_FOUND");
    }

    if (taskMeta.status !== "active") {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_task_inactive");
      }
      throw new AppError("This task is currently paused or completed.", 400, "TASK_NOT_ACTIVE");
    }

    const ipIntelCountry = (vpnResult.countryCode || "").trim().toUpperCase();
    const cfCountry = (req.headers.get("cf-ipcountry") || "").trim().toUpperCase();
    const effectiveUserCountry = /^[A-Z]{2}$/.test(ipIntelCountry)
      ? ipIntelCountry
      : /^[A-Z]{2}$/.test(cfCountry) && cfCountry !== "XX" && cfCountry !== "T1"
      ? cfCountry
      : null;

    if (!isCountryEligibleForTask(taskMeta.allowed_countries, effectiveUserCountry)) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_country_blocked");
      }
      throw new AppError("This task is not available in your country.", 403, "COUNTRY_NOT_ELIGIBLE");
    }

    const verificationType = taskMeta.verification_type === "auto_telegram_join"
      ? "auto_telegram_join"
      : "manual_screenshot";

    if (taskMeta.source_type === "advertiser" && verificationType === "auto_telegram_join") {
      throw new AppError("Advertiser tasks require screenshot proof verification.", 400, "INVALID_VERIFICATION_TYPE");
    }

    // ========================================================================
    // BRANCH A: INSTANT BOT AUTO-VERIFICATION (`auto_telegram_join`)
    // ========================================================================
    if (verificationType === "auto_telegram_join") {
      const telegramUserId = Number(verifiedUser.telegramId || 0);
      if (!telegramUserId || telegramUserId <= 0) {
        throw new AppError("A verified Telegram account is required to claim this task.", 400, "MISSING_TELEGRAM_ID");
      }

      const targetChatId = normalizeTelegramChatId(taskMeta.verification_chat_id || taskMeta.target_url);
      if (!targetChatId) {
        throw new AppError(
          "This auto-verify task is missing a valid Telegram channel/group identifier.",
          400,
          "TASK_MISCONFIGURED"
        );
      }

      // Fast pre-check so duplicate clicks never spam Telegram Bot API (rejected rows may re-try)
      const { data: existingSub } = await supabaseAdmin
        .from("submissions")
        .select("id, status")
        .eq("task_id", task_id)
        .eq("user_id", userId)
        .maybeSingle();

      if (existingSub && existingSub.status !== "rejected") {
        throw new AppError(
          `You have already completed or submitted this task (Status: ${existingSub.status}).`,
          400,
          "DUPLICATE_SUBMISSION"
        );
      }

      const botToken = (Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim();
      if (!botToken) {
        throw new AppError("Server configuration missing TELEGRAM_BOT_TOKEN.", 500, "CONFIG_ERROR");
      }

      const check = await checkTelegramChannelMembership(
        botToken,
        telegramUserId,
        targetChatId,
        taskMeta.target_url
      );

      if (!check.ok) {
        throw new AppError(
          check.errorMessage || "Unable to verify Telegram membership right now. Please try again.",
          check.errorCode === "BOT_NOT_CHANNEL_ADMIN" ? 503 : 502,
          check.errorCode || "TELEGRAM_VERIFY_ERROR"
        );
      }

      if (!check.isMember) {
        throw new AppError(
          `You are not a member of ${check.channelUsername} yet. Please join first, then tap Verify & Claim.`,
          400,
          "NOT_CHANNEL_MEMBER"
        );
      }

      const { data: autoRes, error: autoErr } = await supabaseAdmin.rpc(
        "complete_auto_telegram_task_atomic",
        {
          p_user_id: userId,
          p_task_id: task_id,
          p_chat_id: targetChatId,
          p_member_status: check.status || "member",
        }
      );

      if (autoErr) throw autoErr;
      if (!autoRes?.success) {
        const errCode = autoRes?.code || "AUTO_VERIFY_FAILED";
        const statusCode =
          errCode === "TASK_NOT_FOUND" ? 404 : errCode === "ACCOUNT_SUSPENDED" ? 403 : 400;
        throw new AppError(autoRes?.error || "Failed to credit auto-verified task.", statusCode, errCode);
      }

      const rewardNum = Number(autoRes.reward ?? taskMeta.reward ?? 0);
      const taskTitle = autoRes.task_title || taskMeta.title || "Telegram Task";

      runInBackground(async () => {
        await Promise.all([
          sendUserAlert(supabaseAdmin, {
            userId,
            category: "task",
            eventKey: "task_approved",
            title: "Task Completed Instantly!",
            message: `Membership verified for "${taskTitle}" and +${formatCoinsAmount(rewardNum)} was credited to your wallet.`,
            amount: rewardNum,
            actionUrl: "/wallet",
            ctaLabel: "💰 View Wallet",
            metadata: { submission_id: autoRes.submission_id, task_id, auto_verified: true },
          }),
          notifyReferrerOfCommission(
            supabaseAdmin,
            userId,
            rewardNum,
            `instant task "${taskTitle}"`
          ),
        ]);
      }, "auto_telegram_post_commit");

      return successResponse(
        {
          message: "Membership verified! Reward credited instantly to your wallet.",
          submission_id: autoRes.submission_id,
          status: "approved",
          auto_verified: true,
          reward_credited: rewardNum,
          wallet_balance: autoRes.wallet_balance,
        },
        200,
        req
      );
    }

    // ========================================================================
    // BRANCH B: STANDARD MANUAL SCREENSHOT PROOF SUBMISSION (`manual_screenshot`)
    // ========================================================================
    const proofContent = String(proof_text || proof_data || proof || proof_url || "").trim();

    if (!proofContent || proofContent.length < 3) {
      throw new AppError("Task proof screenshot is required.", 400, "MISSING_PROOF");
    }

    if (proofContent.length > 2000) {
      throw new AppError("Proof content exceeds maximum length of 2,000 characters.", 400, "PROOF_TOO_LONG");
    }

    const cleanProof = sanitizeString(proofContent, 2000);
    const cleanTgUsername = sanitizeString(telegram_username || "", 64);

    // 4. Authoritative server-side file verification & SHA-256 fingerprint calculation
    let verifiedProof;
    try {
      verifiedProof = await verifyAndHashUploadedProof(supabaseAdmin, userId, cleanProof);
    } catch (proofErr) {
      runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, cleanProof), "cleanup_invalid_proof");
      throw proofErr;
    }

    const clientHashNorm = isValidSha256Hex(proof_hash) ? String(proof_hash).trim().toLowerCase() : null;
    const hashTamperDetected = Boolean(clientHashNorm && clientHashNorm !== verifiedProof.sha256Hex);

    // 5. Atomic task slot check, duplicate user/hash prevention & submission creation/resubmission under FOR UPDATE lock
    let rpcRes: any = null;
    const rpcLatest = await supabaseAdmin.rpc("submit_task_atomic", {
      p_user_id: userId,
      p_task_id: task_id,
      p_proof_text: verifiedProof.proofPath,
      p_proof_hash: verifiedProof.sha256Hex,
      p_submitted_username: cleanTgUsername || null,
    });

    if (rpcLatest.error) {
      const errMsg = String(rpcLatest.error.message || "").toLowerCase();
      const errCode = (rpcLatest.error as any).code;
      if (errCode === "PGRST202" || errCode === "42883" || errMsg.includes("p_submitted_username") || errMsg.includes("p_proof_hash")) {
        console.warn("[SUBMIT_TASK_LEGACY_RPC_WARN]", { message: "Falling back to prior submit_task_atomic signature while migration is pending" });
        const rpc4Arg = await supabaseAdmin.rpc("submit_task_atomic", {
          p_user_id: userId,
          p_task_id: task_id,
          p_proof_text: verifiedProof.proofPath,
          p_proof_hash: verifiedProof.sha256Hex,
        });
        if (rpc4Arg.error) {
          const msg4 = String(rpc4Arg.error.message || "").toLowerCase();
          const code4 = (rpc4Arg.error as any).code;
          if (code4 === "PGRST202" || code4 === "42883" || msg4.includes("p_proof_hash")) {
            const legacyRpc = await supabaseAdmin.rpc("submit_task_atomic", {
              p_user_id: userId,
              p_task_id: task_id,
              p_proof_text: verifiedProof.proofPath,
            });
            if (legacyRpc.error) throw legacyRpc.error;
            rpcRes = legacyRpc.data;
          } else {
            throw rpc4Arg.error;
          }
        } else {
          rpcRes = rpc4Arg.data;
        }
      } else {
        throw rpcLatest.error;
      }
    } else {
      rpcRes = rpcLatest.data;
    }

    if (!rpcRes?.success) {
      runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, verifiedProof.proofPath), "cleanup_rejected_submission");
      const errCode = rpcRes?.code || "SUBMISSION_FAILED";
      const statusCode =
        errCode === "TASK_NOT_FOUND"
          ? 404
          : errCode === "ACCOUNT_SUSPENDED"
          ? 403
          : errCode === "DUPLICATE_SCREENSHOT_PROOF"
          ? 409
          : 400;
      throw new AppError(rpcRes?.error || "Failed to submit task proof.", statusCode, errCode);
    }

    const submissionId = rpcRes.submission_id;
    const taskTitle = rpcRes.task_title || "Task";
    const attemptCount = Number(rpcRes.attempt_count || 1);
    const replacedProofPath =
      rpcRes.replaced_proof_text && rpcRes.replaced_proof_text !== verifiedProof.proofPath
        ? String(rpcRes.replaced_proof_text)
        : null;

    // 6. Offload post-commit audit log, replaced-file cleanup, user inbox/bot alert, and advertiser push
    runInBackground(async () => {
      const tasks: Promise<unknown>[] = [
        logAuditEvent({
          actorId: userId,
          actorType: "user",
          action: attemptCount > 1 ? "task_resubmitted" : "task_submitted",
          targetType: "task",
          targetId: String(task_id),
          details: {
            submissionId,
            taskTitle,
            attemptCount,
            telegramUsername: cleanTgUsername || undefined,
            proofHashPrefix: verifiedProof.sha256Hex.slice(0, 16),
            crossTaskFlagged: Boolean(rpcRes.cross_task_flagged),
            clientHashMismatch: hashTamperDetected || undefined,
          },
          ipAddress: clientIp,
        }),
        sendUserAlert(supabaseAdmin, {
          userId,
          category: "task",
          eventKey: "task_submitted",
          title: attemptCount > 1 ? "Updated Proof Under Review" : "Task Proof Under Review",
          message: `Your proof for "${taskTitle}" was submitted and is awaiting verification.`,
          actionUrl: `/tasks/${task_id}`,
          ctaLabel: "📋 View Task",
          metadata: { task_id, submission_id: submissionId, attempt_count: attemptCount },
        }),
      ];

      if (replacedProofPath) {
        tasks.push(bestEffortRemoveProofFile(supabaseAdmin, userId, replacedProofPath));
      }

      if (taskMeta.source_type === "advertiser") {
        tasks.push(
          notifyAdvertiserOfSubmission(supabaseAdmin, {
            taskId: String(task_id),
            submissionId,
            workerUserId: userId,
            proofPath: verifiedProof.proofPath,
            submittedUsername: cleanTgUsername || null,
            attemptCount,
          })
        );
      }

      await Promise.all(tasks);
    }, "manual_submit_post_commit");

    return successResponse(
      {
        message: "Proof submitted successfully and queued for review.",
        submission_id: submissionId,
        status: "pending",
        attempt_count: attemptCount,
        auto_verified: false,
      },
      200,
      req
    );
  } catch (error) {
    return errorResponse(error, req);
  }
});
