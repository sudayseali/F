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
import { enforceVpnPolicy, loadAntiFraudConfig } from "../_shared/vpn-check.ts";
import { enforceOfferCooldownPolicy, runAutoCountryHoppingCheck } from "../_shared/fraud-engine.ts";
import { checkTelegramChannelMembership, normalizeTelegramChatId } from "../_shared/channel-check.ts";
import {
  verifyAndHashUploadedProof,
  enforceUserProofStorageQuota,
  isValidSha256Hex,
  isValidUserProofPath,
} from "../_shared/proof-hash.ts";
import { notifyAdvertiserOfSubmission } from "../_shared/advertiser/notifications.ts";
import { buildCpaTaskTrackingUrl } from "../_shared/cpa-task-url.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { runInBackground } from "../_shared/background.ts";
import {
  detectServerDevice,
  formatAllowedDevicesLabel,
  isDeviceEligible,
  resolveAuthoritativeDevice,
} from "../_shared/device-targeting.ts";
import { isCountryEligible, isValidCountryIso2 } from "../_shared/country-targeting.ts";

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

async function bestEffortRemoveProofFiles(supabaseAdmin: any, userId: string, paths: string[]) {
  const uniquePaths = Array.from(new Set(paths.map((p) => String(p || "").trim()).filter(Boolean)));
  await Promise.all(uniquePaths.map((p) => bestEffortRemoveProofFile(supabaseAdmin, userId, p)));
}

function extractCandidateProofPaths(body: Record<string, unknown>): string[] {
  const rawList = Array.isArray(body.proof_paths)
    ? body.proof_paths
    : Array.isArray(body.proof_images)
    ? body.proof_images
    : null;
  if (rawList && rawList.length > 0) {
    return Array.from(
      new Set(
        rawList
          .map((item) => String(item || "").trim())
          .filter(Boolean)
      )
    );
  }
  const single = String(body.proof_text || body.proof_data || body.proof || body.proof_url || "").trim();
  return single ? [single] : [];
}

function isCountryEligibleForTask(
  allowedCountries: unknown,
  userCountryCode: string | null | undefined
): boolean {
  // Fail open only when live IP country cannot be resolved (CGNAT protection)
  return isCountryEligible(allowedCountries, userCountryCode, { failOpen: true });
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
    const { action, task_id, proof_hash, proof_hashes, telegram_username, proof_comment } = body as Record<string, unknown>;
    const isLaunchCpaAction = action === "launch_cpa_task";
    const candidateProofPaths = extractCandidateProofPaths(body as Record<string, unknown>);
    const candidateProofPath = candidateProofPaths[0] || "";

    // 2. Validate Task ID early before hitting per-user RPCs
    if (!task_id || !isValidUuid(task_id)) {
      if (candidateProofPaths.length > 0) {
        runInBackground(() => bestEffortRemoveProofFiles(supabaseAdmin, userId, candidateProofPaths), "cleanup_invalid_task_id");
      }
      throw new AppError("A valid task ID is required.", 400, "INVALID_TASK_ID");
    }

    // 3. Run per-user rate limit, VPN policy enforcement, and task metadata lookup concurrently
    const [userRateRes, vpnRes, taskQueryRes] = await Promise.allSettled([
      checkDistributedRateLimit(
        supabaseAdmin,
        isLaunchCpaAction ? `task_cpa_launch_${userId}` : `task_sub_usr_${userId}`,
        isLaunchCpaAction ? 30 : 6,
        60
      ),
      enforceVpnPolicy(supabaseAdmin, req, clientIp, isLaunchCpaAction ? "offer_click" : "submit_task", userId),
      supabaseAdmin
        .from("tasks")
        .select("id, title, reward, max_completions, current_completions, pending_completions, status, verification_type, verification_chat_id, target_url, allowed_countries, allowed_devices, source_type, advertiser_id, cpa_network")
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
        msg.includes("allowed_devices") ||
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
    const isSuspiciousIp = Boolean(
      vpnResult.isVpn || vpnResult.isProxy || vpnResult.isTor || vpnResult.isHosting
    );
    const effectiveUserCountry = isValidCountryIso2(ipIntelCountry)
      ? ipIntelCountry
      : isValidCountryIso2(cfCountry)
      ? cfCountry
      : null;

    if (!isCountryEligibleForTask(taskMeta.allowed_countries, effectiveUserCountry)) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_country_blocked");
      }
      throw new AppError("This task is not available in your country.", 403, "COUNTRY_NOT_ELIGIBLE");
    }

    try {
      const fraudCfg = await loadAntiFraudConfig(supabaseAdmin);
      await enforceOfferCooldownPolicy(supabaseAdmin, userId, fraudCfg);
      if (effectiveUserCountry) {
        await runAutoCountryHoppingCheck(supabaseAdmin, userId, effectiveUserCountry, fraudCfg);
      }
    } catch (fraudErr: unknown) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_fraud_blocked");
      }
      throw fraudErr;
    }

    const effectiveDevice = detectServerDevice(req);
    if (!isDeviceEligible(taskMeta.allowed_devices, effectiveDevice)) {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_device_blocked");
      }
      throw new AppError(
        `This task is only available on ${formatAllowedDevicesLabel(taskMeta.allowed_devices)} devices.`,
        403,
        "DEVICE_NOT_ELIGIBLE"
      );
    }

    const authoritativeDevice = resolveAuthoritativeDevice(req);
    const cleanCountryForProfile = !isSuspiciousIp && isValidCountryIso2(effectiveUserCountry)
      ? effectiveUserCountry
      : null;
    if (authoritativeDevice || cleanCountryForProfile) {
      runInBackground(async () => {
        const profileUpdate: Record<string, string> = {};
        if (authoritativeDevice) {
          profileUpdate.last_device = authoritativeDevice;
          profileUpdate.last_device_updated_at = new Date().toISOString();
        }
        if (cleanCountryForProfile) {
          profileUpdate.last_country_code = cleanCountryForProfile;
        }
        const { error: devErr } = await supabaseAdmin
          .from("users")
          .update(profileUpdate)
          .eq("id", userId);
        if (devErr && devErr.code !== "42703" && devErr.code !== "PGRST204") {
          console.warn("[SUBMIT_TASK_PROFILE_UPDATE_WARN]", devErr.message);
        }
      }, "refresh_user_last_device_country");
    }

    const verificationType =
      taskMeta.verification_type === "auto_telegram_join"
        ? "auto_telegram_join"
        : taskMeta.verification_type === "auto_cpa_postback"
        ? "auto_cpa_postback"
        : "manual_screenshot";

    if (taskMeta.source_type === "advertiser" && verificationType !== "manual_screenshot") {
      throw new AppError("Advertiser tasks require screenshot proof verification.", 400, "INVALID_VERIFICATION_TYPE");
    }

    // ========================================================================
    // BRANCH C: TRACKED CPA POSTBACK TASK LAUNCH (`auto_cpa_postback`)
    // ========================================================================
    if (isLaunchCpaAction) {
      if (verificationType !== "auto_cpa_postback") {
        throw new AppError("This task does not use CPA postback tracking.", 400, "INVALID_VERIFICATION_TYPE");
      }
      if (!taskMeta.target_url) {
        throw new AppError("This CPA task is missing a destination URL.", 400, "TASK_MISCONFIGURED");
      }

      const remainingSlots = Math.max(
        0,
        Number(taskMeta.max_completions ?? 100) -
          Number(taskMeta.current_completions ?? 0) -
          Number(taskMeta.pending_completions ?? 0)
      );
      if (remainingSlots <= 0) {
        throw new AppError("All available slots for this task have been filled.", 400, "TASK_QUOTA_FULL");
      }

      const { data: existingSub } = await supabaseAdmin
        .from("submissions")
        .select("id, status")
        .eq("task_id", task_id)
        .eq("user_id", userId)
        .maybeSingle();

      if (existingSub && existingSub.status === "approved") {
        throw new AppError("You have already completed and received credit for this task.", 409, "DUPLICATE_SUBMISSION");
      }

      const cutoffIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: existingClick } = await supabaseAdmin
        .from("task_cpa_clicks")
        .select("opaque_click_id")
        .eq("task_id", task_id)
        .eq("user_id", userId)
        .eq("status", "clicked")
        .gte("created_at", cutoffIso)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      let opaqueClickId = existingClick?.opaque_click_id || "";
      if (!opaqueClickId) {
        // Soft slot reservation: match the 24h click reuse window so active participants aren't overbooked
        const reserveCutoffIso = cutoffIso;
        const [{ count: activeClickCount }, { count: recent72hClicks }, { count: recent72hConversions }] =
          await Promise.all([
            supabaseAdmin
              .from("task_cpa_clicks")
              .select("id", { count: "exact", head: true })
              .eq("task_id", task_id)
              .eq("status", "clicked")
              .gte("created_at", reserveCutoffIso),
            supabaseAdmin
              .from("task_cpa_clicks")
              .select("id", { count: "exact", head: true })
              .eq("task_id", task_id)
              .gte("created_at", new Date(Date.now() - 72 * 3600 * 1000).toISOString()),
            supabaseAdmin
              .from("task_cpa_clicks")
              .select("id", { count: "exact", head: true })
              .eq("task_id", task_id)
              .eq("status", "credited")
              .gte("created_at", new Date(Date.now() - 72 * 3600 * 1000).toISOString()),
          ]);

        // Prevent overbooking the final 1-3 slots; only allow modest drop-off buffer on larger tasks
        const maxActiveAllowed =
          remainingSlots <= 3
            ? remainingSlots
            : remainingSlots + Math.ceil(remainingSlots * 0.15);
        if ((activeClickCount || 0) >= maxActiveAllowed) {
          throw new AppError(
            "All slots for this task are currently reserved by active participants. Please check back shortly.",
            429,
            "TASK_SLOTS_RESERVED"
          );
        }

        // Dead/stale offer health check: flag offers with >= 40 clicks in 72h and 0 conversions (deduped once per 24h)
        if ((recent72hClicks || 0) >= 40 && (recent72hConversions || 0) === 0) {
          runInBackground(
            async () => {
              const warnCutoffIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
              const { count: existingWarnCount } = await supabaseAdmin
                .from("audit_logs")
                .select("id", { count: "exact", head: true })
                .eq("action", "cpa_task_stale_warning")
                .eq("target_type", "task")
                .eq("target_id", String(task_id))
                .gte("created_at", warnCutoffIso);

              if ((existingWarnCount || 0) > 0) return;

              console.warn(
                `[CPA_HEALTH_ALERT] task=${task_id} has ${recent72hClicks} clicks in 72h with 0 conversions (network=${taskMeta.cpa_network || "cpa"})`
              );
              await supabaseAdmin.from("audit_logs").insert({
                actor_id: userId,
                actor_type: "system",
                action: "cpa_task_stale_warning",
                target_type: "task",
                target_id: String(task_id),
                details: {
                  recent_clicks_72h: recent72hClicks,
                  recent_conversions_72h: 0,
                  cpa_network: taskMeta.cpa_network || "cpa",
                },
              });
            },
            "cpa_stale_health_alert"
          );
        }

        opaqueClickId = `pvt_${crypto.randomUUID().replace(/-/g, "")}`;
        const ipHash = await sha256Hex(clientIp || "unknown");
        const { error: clickInsErr } = await supabaseAdmin.from("task_cpa_clicks").insert({
          opaque_click_id: opaqueClickId,
          task_id: String(task_id),
          user_id: userId,
          telegram_id: verifiedUser.telegramId ? Number(verifiedUser.telegramId) : null,
          cpa_network: sanitizeString(taskMeta.cpa_network || "cpa", 32).toLowerCase() || "cpa",
          ip_hash: ipHash,
          status: "clicked",
        });
        if (clickInsErr) throw clickInsErr;
      }

      const trackingUrl = buildCpaTaskTrackingUrl(String(taskMeta.target_url), {
        opaqueClickId,
        telegramId: verifiedUser.telegramId ? Number(verifiedUser.telegramId) : null,
        userId,
      });

      if (!trackingUrl) {
        throw new AppError("Invalid CPA destination URL configuration.", 400, "INVALID_DESTINATION");
      }

      return successResponse(
        {
          mode: "auto_cpa_postback",
          trackingUrl,
          clickId: opaqueClickId,
          network: taskMeta.cpa_network || "cpa",
        },
        200,
        req
      );
    }

    if (verificationType === "auto_cpa_postback") {
      if (candidateProofPath) {
        runInBackground(() => bestEffortRemoveProofFile(supabaseAdmin, userId, candidateProofPath), "cleanup_cpa_manual_blocked");
      }
      throw new AppError(
        "This CPA task verifies automatically via partner postback. Tap 'Start & Track Task' and complete it to receive your reward automatically.",
        400,
        "AUTO_CPA_POSTBACK_ONLY"
      );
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
    // Supports 1 to 3 screenshots + optional Proof Comment/Report (max 500 chars)
    // ========================================================================
    if (candidateProofPaths.length === 0) {
      throw new AppError("At least 1 task proof screenshot is required.", 400, "MISSING_PROOF");
    }

    if (candidateProofPaths.length > 3) {
      runInBackground(() => bestEffortRemoveProofFiles(supabaseAdmin, userId, candidateProofPaths), "cleanup_too_many_proofs");
      throw new AppError("You can upload a maximum of 3 screenshots per submission.", 400, "MAX_PROOF_IMAGES_EXCEEDED");
    }

    const cleanProofPaths = candidateProofPaths.map((p) => {
      if (p.length < 3) {
        throw new AppError("Task proof screenshot is required.", 400, "MISSING_PROOF");
      }
      if (p.length > 2000) {
        throw new AppError("Proof content exceeds maximum length of 2,000 characters.", 400, "PROOF_TOO_LONG");
      }
      return sanitizeString(p, 2000);
    });

    const rawComment = proof_comment !== undefined ? proof_comment : telegram_username;
    const cleanProofComment = sanitizeString(String(rawComment || ""), 500);

    // 4. Authoritative server-side quota check, file verification & SHA-256 fingerprint calculation for all 1..3 screenshots
    let verifiedProofs;
    try {
      await enforceUserProofStorageQuota(supabaseAdmin, userId);
      verifiedProofs = await Promise.all(
        cleanProofPaths.map((path) => verifyAndHashUploadedProof(supabaseAdmin, userId, path))
      );
    } catch (proofErr) {
      runInBackground(() => bestEffortRemoveProofFiles(supabaseAdmin, userId, cleanProofPaths), "cleanup_invalid_proof");
      throw proofErr;
    }

    const uniqueHashes = new Set(verifiedProofs.map((p) => p.sha256Hex));
    if (uniqueHashes.size < verifiedProofs.length) {
      runInBackground(() => bestEffortRemoveProofFiles(supabaseAdmin, userId, verifiedProofs.map((p) => p.proofPath)), "cleanup_duplicate_upload");
      throw new AppError("Duplicate screenshots detected in this submission. Please upload distinct images.", 400, "DUPLICATE_SCREENSHOT_IN_SUBMISSION");
    }

    const primaryProof = verifiedProofs[0];
    const proofFilesPayload = verifiedProofs.map((p) => ({
      path: p.proofPath,
      hash: p.sha256Hex,
    }));

    const clientHashesNorm = Array.isArray(proof_hashes)
      ? proof_hashes.map((h) => (typeof h === "string" && isValidSha256Hex(h) ? h.trim().toLowerCase() : null))
      : [];
    const clientHashNorm =
      clientHashesNorm[0] ??
      (typeof proof_hash === "string" && isValidSha256Hex(proof_hash)
        ? proof_hash.trim().toLowerCase()
        : null);
    const hashTamperDetected = Boolean(
      (clientHashNorm && clientHashNorm !== primaryProof.sha256Hex) ||
        verifiedProofs.some((vp, idx) => clientHashesNorm[idx] && clientHashesNorm[idx] !== vp.sha256Hex)
    );

    // 5. Atomic task slot check, duplicate user/hash prevention & submission creation/resubmission under FOR UPDATE lock
    let rpcRes: any = null;
    const rpcLatest = await supabaseAdmin.rpc("submit_task_atomic", {
      p_user_id: userId,
      p_task_id: task_id,
      p_proof_text: primaryProof.proofPath,
      p_proof_hash: primaryProof.sha256Hex,
      p_submitted_username: cleanProofComment || null,
      p_proof_files: proofFilesPayload,
    });

    if (rpcLatest.error) {
      const errMsg = String(rpcLatest.error.message || "").toLowerCase();
      const errCode = (rpcLatest.error as any).code;
      if (errCode === "PGRST202" || errCode === "42883" || errMsg.includes("p_proof_files")) {
        console.warn("[SUBMIT_TASK_LEGACY_RPC_WARN]", { message: "Falling back to 5-arg submit_task_atomic while p_proof_files migration is pending" });
        const rpc5Arg = await supabaseAdmin.rpc("submit_task_atomic", {
          p_user_id: userId,
          p_task_id: task_id,
          p_proof_text: primaryProof.proofPath,
          p_proof_hash: primaryProof.sha256Hex,
          p_submitted_username: cleanProofComment || null,
        });
        if (rpc5Arg.error) {
          const msg5 = String(rpc5Arg.error.message || "").toLowerCase();
          const code5 = (rpc5Arg.error as any).code;
          if (code5 === "PGRST202" || code5 === "42883" || msg5.includes("p_submitted_username") || msg5.includes("p_proof_hash")) {
            const rpc4Arg = await supabaseAdmin.rpc("submit_task_atomic", {
              p_user_id: userId,
              p_task_id: task_id,
              p_proof_text: primaryProof.proofPath,
              p_proof_hash: primaryProof.sha256Hex,
            });
            if (rpc4Arg.error) {
              const msg4 = String(rpc4Arg.error.message || "").toLowerCase();
              const code4 = (rpc4Arg.error as any).code;
              if (code4 === "PGRST202" || code4 === "42883" || msg4.includes("p_proof_hash")) {
                throw new AppError(
                  "Task submission service is upgrading. Please try again in a moment.",
                  503,
                  "SUBMISSION_SCHEMA_UPGRADING"
                );
              }
              throw rpc4Arg.error;
            }
            rpcRes = rpc4Arg.data;
          } else {
            throw rpc5Arg.error;
          }
        } else {
          rpcRes = rpc5Arg.data;
        }
      } else {
        throw rpcLatest.error;
      }
    } else {
      rpcRes = rpcLatest.data;
    }

    if (!rpcRes?.success) {
      runInBackground(() => bestEffortRemoveProofFiles(supabaseAdmin, userId, verifiedProofs.map((p) => p.proofPath)), "cleanup_rejected_submission");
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
    const currentPathSet = new Set(verifiedProofs.map((p) => p.proofPath));
    const replacedPathsToDelete: string[] = [];
    if (rpcRes.replaced_proof_text && !currentPathSet.has(String(rpcRes.replaced_proof_text))) {
      replacedPathsToDelete.push(String(rpcRes.replaced_proof_text));
    }
    if (Array.isArray(rpcRes.replaced_proof_files)) {
      for (const entry of rpcRes.replaced_proof_files) {
        const entryPath = entry && typeof entry === "object" ? String((entry as any).path || "") : "";
        if (entryPath && !currentPathSet.has(entryPath)) {
          replacedPathsToDelete.push(entryPath);
        }
      }
    }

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
            screenshotCount: verifiedProofs.length,
            proofComment: cleanProofComment ? cleanProofComment.slice(0, 120) : undefined,
            proofHashPrefix: primaryProof.sha256Hex.slice(0, 16),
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
          metadata: { task_id, submission_id: submissionId, attempt_count: attemptCount, screenshot_count: verifiedProofs.length },
        }),
      ];

      if (replacedPathsToDelete.length > 0) {
        tasks.push(bestEffortRemoveProofFiles(supabaseAdmin, userId, replacedPathsToDelete));
      }

      if (taskMeta.source_type === "advertiser") {
        tasks.push(
          notifyAdvertiserOfSubmission(supabaseAdmin, {
            taskId: String(task_id),
            submissionId,
            workerUserId: userId,
            proofPath: primaryProof.proofPath,
            proofPaths: verifiedProofs.map((p) => p.proofPath),
            submittedUsername: cleanProofComment || null,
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
