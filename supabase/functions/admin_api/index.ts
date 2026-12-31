// supabase/functions/admin_api/index.ts
// Comprehensive, Secure Backend API for the separate Payvora Admin Frontend

import { handleCors } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { getAdminSessionPolicy, invalidateAdminSessionPolicyCache, verifyAdminRequest } from "../_shared/admin-auth.ts";
import { validateAndNormalizeSessionPolicy } from "../_shared/admin-session-policy.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { validatePositiveAmount, parseTaskRewardToUsd, usdToCoins, formatUsdAmount, formatCoinsAmount, sanitizeString, sanitizePostgrestSearch, isValidUuid, validateIsoDateFilter } from "../_shared/validation.ts";
import { AdminRole, hasPermission } from "../_shared/permissions.ts";
import { sendUserAlert, notifyReferrerOfCommission, broadcastNewTaskAlert } from "../_shared/alerts.ts";
import { getAllProviderStatuses } from "../_shared/providers/registry.ts";
import { syncAllEnabledProviders, syncProviderOffers } from "../_shared/offers/sync-engine.ts";
import { clearVpnCheckCaches, getVpnSecretsStatus, loadAntiFraudConfig } from "../_shared/vpn-check.ts";
import { notifyAdminsTelegram, resolveAdminAlertChatIds } from "../_shared/fraud-engine.ts";
import { checkTelegramChannelMembership, normalizeTelegramChatId } from "../_shared/channel-check.ts";
import { escapeHtml, formatMoneyWithCoins, sendLoggedAdvertiserMessage } from "../_shared/advertiser/bot-ui.ts";
import { cleanSecret, loadAdvertiserRuntimeConfig } from "../_shared/advertiser/auth-and-state.ts";
import { executeAdvertiserSlaAutoApprove } from "../_shared/advertiser/sla.ts";
import { normalizeAllowedDevices } from "../_shared/device-targeting.ts";
import { parseStrictAllowedCountries } from "../_shared/country-targeting.ts";
import { isPrivateOrLoopbackHost } from "../_shared/providers/types.ts";

function validateOptionalHttpUrl(raw: unknown): string {
  const clean = sanitizeString(raw || "", 300);
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new AppError("Task target URL must use http:// or https://.", 400, "INVALID_TARGET_URL");
    }
    if (parsed.username || parsed.password || isPrivateOrLoopbackHost(parsed.hostname)) {
      throw new AppError("Task target URL must point to a public host without embedded credentials.", 400, "INVALID_TARGET_URL");
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Invalid task target URL format.", 400, "INVALID_TARGET_URL");
  }
}

function validateHostedWallTemplate(raw: string): string | null {
  const clean = sanitizeString(raw, 400);
  if (!clean) return null;
  try {
    const authorityMatch = clean.match(/^https:\/\/([^/?#]+)/i);
    if (!authorityMatch || /[\[{}\]]/.test(authorityMatch[1]) || authorityMatch[1].includes("@")) {
      throw new AppError("Hosted wall URL template host cannot contain placeholders or credentials.", 400, "INVALID_WALL_URL");
    }
    const testUrl = clean
      .replace(/\{user_id\}/gi, "test_user")
      .replace(/\{player_id\}/gi, "test_user")
      .replace(/\{locker_id\}/gi, "test_locker");
    const parsed = new URL(testUrl);
    if (parsed.protocol !== "https:") {
      throw new AppError("Hosted wall URL template must use https://.", 400, "INVALID_WALL_URL");
    }
    if (parsed.username || parsed.password || isPrivateOrLoopbackHost(parsed.hostname)) {
      throw new AppError("Hosted wall URL template must point to a public host without credentials.", 400, "INVALID_WALL_URL");
    }
    return clean;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Invalid hosted wall URL template format.", 400, "INVALID_WALL_URL");
  }
}

function extractProofObjectPath(rawProof: unknown): string | null {
  if (typeof rawProof !== "string" || !rawProof.trim()) return null;
  const trimmed = rawProof.trim();
  const markerMatch = trimmed.match(/\/storage\/v1\/object\/(?:public|sign)\/proofs\/([^?#]+)/i);
  if (markerMatch?.[1]) return decodeURIComponent(markerMatch[1]);
  if (/^[0-9a-f-]{36}\/[^?#]+\.(png|jpg|jpeg|webp)$/i.test(trimmed)) return trimmed;
  return null;
}

async function attachDuplicateProofCounts(supabaseAdmin: any, rows: any[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const uniqueHashes = Array.from(
    new Set(
      (rows || [])
        .map((r: any) => (typeof r?.proof_hash === "string" ? r.proof_hash.trim().toLowerCase() : ""))
        .filter((h: string) => h.length >= 16)
    )
  );
  if (uniqueHashes.length === 0) return counts;

  const { data: matches } = await supabaseAdmin
    .from("submissions")
    .select("proof_hash")
    .in("proof_hash", uniqueHashes);

  for (const row of matches || []) {
    const h = typeof row?.proof_hash === "string" ? row.proof_hash.trim().toLowerCase() : "";
    if (h) counts.set(h, (counts.get(h) || 0) + 1);
  }
  return counts;
}

async function attachUsersToSubmissions(supabaseAdmin: any, rows: any[]): Promise<any[]> {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const userIds = Array.from(
    new Set(
      rows
        .map((r: any) => String(r?.user_id || r?.worker_id || ""))
        .filter((id: string) => isValidUuid(id))
    )
  );
  if (userIds.length === 0) return rows;

  const { data: usersData, error } = await supabaseAdmin
    .from("users")
    .select("id, telegram_id, username, first_name")
    .in("id", userIds);

  if (error) throw error;

  const userMap = new Map<string, any>();
  for (const u of usersData || []) {
    if (u?.id) userMap.set(u.id, u);
  }

  return rows.map((row: any) => {
    const uid = row?.user_id || row?.worker_id;
    return {
      ...row,
      user: uid ? (userMap.get(uid) ?? null) : null,
    };
  });
}

async function probeTelegramWebhookHealth(botToken: string): Promise<{
  configured: boolean;
  ok: boolean;
  webhookHost: string | null;
  pendingUpdateCount: number;
  lastErrorMessage: string | null;
}> {
  if (!botToken) {
    return {
      configured: false,
      ok: false,
      webhookHost: null,
      pendingUpdateCount: 0,
      lastErrorMessage: "Bot token not configured",
    };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`, {
      method: "GET",
      signal: AbortSignal.timeout(3500),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        configured: true,
        ok: false,
        webhookHost: null,
        pendingUpdateCount: 0,
        lastErrorMessage: sanitizeString(json?.description || `HTTP ${res.status}`, 160),
      };
    }
    const rawUrl = String(json.result?.url || "").trim();
    let webhookHost: string | null = null;
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        webhookHost = `${parsed.hostname}${parsed.pathname}`;
      } catch {
        webhookHost = "invalid_url";
      }
    }
    return {
      configured: true,
      ok: Boolean(rawUrl),
      webhookHost,
      pendingUpdateCount: Number(json.result?.pending_update_count || 0),
      lastErrorMessage: json.result?.last_error_message
        ? sanitizeString(String(json.result.last_error_message), 160)
        : null,
    };
  } catch {
    return {
      configured: true,
      ok: false,
      webhookHost: null,
      pendingUpdateCount: 0,
      lastErrorMessage: "Telegram webhook check timed out",
    };
  }
}

function parseAllowedCountries(raw: unknown): string[] {
  const parsed = parseStrictAllowedCountries(raw);
  if (!parsed.ok) {
    throw new AppError(parsed.error, 400, "INVALID_ALLOWED_COUNTRIES");
  }
  return parsed.countries;
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const clientIp = getClientIp(req);

    // Distributed rate limiting for admin requests (120 reqs / 60s per IP)
    const rate = await checkDistributedRateLimit(supabaseAdmin, `admin_ip_${clientIp}`, 120, 60);
    if (!rate.allowed) {
      return errorResponse(new AppError("Too many admin requests. Rate limit exceeded.", 429, "RATE_LIMIT_EXCEEDED"), req);
    }

    const url = new URL(req.url);
    const body = req.method !== "GET" ? await req.json().catch(() => ({})) : {};

    // Support either path routing (/admin_api/get_users) or action payload ({ action: "get_users" })
    const pathAction = url.pathname.split("/").filter(Boolean).pop();
    const rawAction = body?.action ?? (pathAction !== "admin_api" ? pathAction : null);
    const action = typeof rawAction === "string" ? sanitizeString(rawAction, 64) : null;

    if (!action) {
      throw new AppError("Missing administrator action specification.", 400, "MISSING_ACTION");
    }

    // ========================================================================
    // 1. DASHBOARD & SYSTEM STATS
    // ========================================================================
    if (action === "get_admin_data" || action === "get_dashboard_stats") {
      const admin = await verifyAdminRequest(req, "view_dashboard", { touchActivity: body.passive !== true });
      const canViewTx = hasPermission(admin.role, "view_transactions");
      const sessionPolicy = await getAdminSessionPolicy(supabaseAdmin);
      const rawDays = Number(body.days || url.searchParams.get("days") || 14);
      const days = rawDays === 7 || rawDays === 30 ? rawDays : 14;
      const periodStartIso = new Date(Date.now() - (days - 1) * 86400 * 1000).toISOString();

      const [
        { data: aggData, error: aggErr },
        { data: econData },
        { data: recentTransactions },
        { count: openSupportMessages },
        { count: openDisputes },
        { data: periodTxRows },
      ] = await Promise.all([
        supabaseAdmin.rpc("get_admin_dashboard_aggregates"),
        supabaseAdmin.rpc("get_admin_unit_economics"),
        canViewTx
          ? supabaseAdmin
              .from("transactions")
              .select("*, user:users(telegram_id, username, first_name)")
              .order("created_at", { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] as any[] }),
        supabaseAdmin
          .from("support_messages")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "in_progress"]),
        supabaseAdmin
          .from("offer_disputes")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "investigating"]),
        supabaseAdmin
          .from("transactions")
          .select("amount, type, status, created_at")
          .gte("created_at", periodStartIso)
          .order("created_at", { ascending: true })
          .limit(3000),
      ]);

      if (aggErr) throw aggErr;

      // Build complete N-day UTC series for dashboard chart (7, 14, or 30 days)
      const dayBuckets = new Map<string, { date: string; credits: number; payouts: number; volume: number; count: number }>();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400 * 1000);
        const key = d.toISOString().slice(0, 10);
        dayBuckets.set(key, { date: key, credits: 0, payouts: 0, volume: 0, count: 0 });
      }
      for (const tx of periodTxRows || []) {
        const dayKey = String(tx.created_at || "").slice(0, 10);
        const bucket = dayBuckets.get(dayKey);
        if (!bucket) continue;
        const amt = Number(tx.amount || 0);
        if (!Number.isFinite(amt)) continue;
        bucket.count += 1;
        bucket.volume += Math.abs(amt);
        if (amt > 0 && tx.type !== "withdrawal_refund") {
          bucket.credits += amt;
        } else if (tx.type === "withdrawal_request" || tx.type === "withdrawal") {
          bucket.payouts += Math.abs(amt);
        }
      }
      const dailySeries = Array.from(dayBuckets.values()).map((b) => ({
        date: b.date,
        credits: Math.round(b.credits * 10000) / 10000,
        payouts: Math.round(b.payouts * 10000) / 10000,
        volume: Math.round(b.volume * 10000) / 10000,
        count: b.count,
      }));

      const normalizedRecentTx = (recentTransactions || []).map((tx: any) => ({
        ...tx,
        reference: tx.reference ?? tx.reference_id ?? null,
        username: tx.username ?? tx.user?.username ?? null,
        first_name: tx.first_name ?? tx.user?.first_name ?? null,
        telegram_id: tx.telegram_id ?? tx.user?.telegram_id ?? null,
      }));

      return successResponse({
        admin: { email: admin.email, role: admin.role, fullName: admin.fullName },
        sessionPolicy:
          admin.role === "super_admin"
            ? {
                effectiveIdleTimeoutMinutes: admin.idleTimeoutMinutes,
                ...sessionPolicy,
              }
            : {
                effectiveIdleTimeoutMinutes: admin.idleTimeoutMinutes,
              },
        days,
        stats: {
          totalUsers: Number(aggData?.totalUsers || 0),
          activeTasks: Number(aggData?.activeTasks || 0),
          pendingWithdrawals: Number(aggData?.pendingWithdrawals || 0),
          pendingSubmissions: Number(aggData?.pendingSubmissions || 0),
          openSupportMessages: Number(openSupportMessages || 0),
          openDisputes: Number(openDisputes || 0),
          totalTreasuryBalance: Number(aggData?.totalTreasuryBalance || 0),
          totalPlatformEarned: Number(aggData?.totalPlatformEarned || 0),
          totalPaidOut: Number(aggData?.totalPaidOut || 0),
          stalePendingAdvertiserSubs: Number(econData?.stalePendingAdvertiserSubs || 0),
        },
        unitEconomics: econData
          ? {
              userLiabilityUsd: Number(econData.userLiabilityUsd || 0),
              pendingWithdrawalsUsd: Number(econData.pendingWithdrawalsUsd || 0),
              advertiserEscrowAvailableUsd: Number(econData.advertiserEscrowAvailableUsd || 0),
              advertiserEscrowReservedUsd: Number(econData.advertiserEscrowReservedUsd || 0),
              advertiserTotalDepositedUsd: Number(econData.advertiserTotalDepositedUsd || 0),
              advertiserFeeRevenueUsd: Number(econData.advertiserFeeRevenueUsd || 0),
              advertiserFeeRefundedUsd: Number(econData.advertiserFeeRefundedUsd || 0),
              advertiserReferralPendingUsd: Number(econData.advertiserReferralPendingUsd || 0),
              advertiserReferralAvailableUsd: Number(econData.advertiserReferralAvailableUsd || 0),
              advertiserReferralReversedUsd: Number(econData.advertiserReferralReversedUsd || 0),
              advertiserReferralTotalUsd: Number(econData.advertiserReferralTotalUsd || 0),
              advertiserNetFeeRevenueUsd: Number(econData.advertiserNetFeeRevenueUsd || 0),
              offerwallGrossRevenueUsd: Number(econData.offerwallGrossRevenueUsd || 0),
              offerwallNetMarginUsd: Number(econData.offerwallNetMarginUsd || 0),
              platformNetRevenueUsd: Number(econData.platformNetRevenueUsd || 0),
              stalePendingAdvertiserSubs: Number(econData.stalePendingAdvertiserSubs || 0),
            }
          : null,
        topEarners: Array.isArray(econData?.topEarners) ? econData.topEarners : [],
        recentTransactions: normalizedRecentTx,
        dailySeries,
      }, 200, req);
    }

    // ========================================================================
    // 2. USER MANAGEMENT
    // ========================================================================
    if (action === "get_users") {
      await verifyAdminRequest(req, "manage_users");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "20")));
      const rawSearch = body.search || url.searchParams.get("search");
      const cleanSearch = sanitizePostgrestSearch(rawSearch);
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const offset = (page - 1) * limit;

      let query = supabaseAdmin.from("users").select("*", { count: "exact" });
      if (statusFilter === "active" || statusFilter === "suspended") {
        query = query.eq("status", statusFilter);
      } else if (statusFilter === "under_review") {
        query = query.or("status.eq.under_review,suspension_type.eq.under_review");
      } else if (statusFilter === "temporary" || statusFilter === "permanent") {
        query = query.eq("status", "suspended").eq("suspension_type", statusFilter);
      }
      if (cleanSearch) {
        const filters = [`username.ilike.%${cleanSearch}%`, `first_name.ilike.%${cleanSearch}%`];
        if (/^\d+$/.test(cleanSearch)) {
          filters.push(`telegram_id.eq.${cleanSearch}`);
        }
        if (/^pv-[a-z0-9]+$/i.test(cleanSearch)) {
          filters.push(`suspension_case_id.ilike.${cleanSearch}`);
        }
        query = query.or(filters.join(","));
      }

      const { data: users, count, error } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;
      const normalizedUsers = (users || []).map((u: any) => ({
        ...u,
        balance: Number(u.balance ?? u.wallet_balance ?? 0),
      }));
      return successResponse({ users: normalizedUsers, total: count, page, limit }, 200, req);
    }

    if (action === "get_user_details") {
      await verifyAdminRequest(req, "manage_users");
      const userId = body.userId || url.searchParams.get("userId");
      if (!userId || !isValidUuid(userId)) {
        throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      }

      const sevenDaysAgoIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
      const [
        { data: userRow, error: userErr },
        { data: transactions },
        { data: withdrawals },
        { data: submissions },
        { data: offerCompletions },
        { data: referrals, count: referralsCount },
        notesRes,
        { count: vpnBlocks7dCount },
        { data: allUserSubStatuses },
      ] = await Promise.all([
        supabaseAdmin.from("users").select("*").eq("id", userId).maybeSingle(),
        supabaseAdmin
          .from("transactions")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabaseAdmin
          .from("withdrawals")
          .select("*")
          .eq("user_id", userId)
          .order("requested_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("submissions")
          .select("id, task_id, status, admin_comment, submitted_at, reviewed_at, attempt_count, task:tasks(title, reward)")
          .eq("user_id", userId)
          .order("submitted_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("offer_completions")
          .select("id, offer_id, user_reward, status, created_at, offer:offers(title), provider:offer_providers(provider_key, display_name)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("referrals")
          .select("id, referred_user_id, total_commission_earned, created_at, referred:users!referrals_referred_user_id_fkey(id, telegram_id, username, first_name)", { count: "exact" })
          .eq("referrer_id", userId)
          .order("created_at", { ascending: false })
          .limit(25),
        supabaseAdmin
          .from("admin_notes")
          .select("*")
          .eq("target_type", "user")
          .eq("target_id", userId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabaseAdmin
          .from("audit_logs")
          .select("id", { count: "exact", head: true })
          .eq("action", "vpn_access_blocked")
          .eq("actor_id", userId)
          .gte("created_at", sevenDaysAgoIso),
        supabaseAdmin
          .from("submissions")
          .select("status")
          .eq("user_id", userId),
      ]);

      if (userErr) throw userErr;
      if (!userRow) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      const subStats = { approved: 0, rejected: 0, pending: 0, total: 0 };
      for (const st of allUserSubStatuses || []) {
        subStats.total += 1;
        if (st.status === "approved") subStats.approved += 1;
        else if (st.status === "rejected") subStats.rejected += 1;
        else if (st.status === "pending") subStats.pending += 1;
      }

      const rawNotes = notesRes.error ? [] : notesRes.data || [];
      const noteAuthorIds = Array.from(
        new Set(rawNotes.map((n: any) => String(n.created_by || "")).filter((id: string) => isValidUuid(id)))
      );
      const authorEmailMap = new Map<string, string>();
      if (noteAuthorIds.length > 0) {
        const { data: noteAdmins } = await supabaseAdmin
          .from("admin_users")
          .select("id, email")
          .in("id", noteAuthorIds);
        for (const na of noteAdmins || []) {
          authorEmailMap.set(na.id, na.email);
        }
      }
      const adminNotes = rawNotes.map((n: any) => ({
        ...n,
        author_email: n.created_by ? authorEmailMap.get(n.created_by) ?? null : null,
      }));

      const normalizedUser = {
        ...userRow,
        balance: Number(userRow.balance ?? userRow.wallet_balance ?? 0),
      };
      const normalizedTransactions = (transactions || []).map((tx: any) => ({
        ...tx,
        reference: tx.reference ?? tx.reference_id ?? null,
      }));
      const normalizedWithdrawals = (withdrawals || []).map((w: any) => ({
        ...w,
        destination_address: w.destination_address ?? w.wallet_address ?? null,
        created_at: w.created_at ?? w.requested_at ?? null,
      }));
      const normalizedSubmissions = (submissions || []).map((s: any) => ({
        ...s,
        task_title: s.task_title ?? s.task?.title ?? null,
      }));
      const normalizedOfferCompletions = (offerCompletions || []).map((c: any) => ({
        ...c,
        provider_key: c.provider_key ?? c.provider?.provider_key ?? null,
        provider_name: c.provider_name ?? c.provider?.display_name ?? null,
        offer_title: c.offer_title ?? c.offer?.title ?? null,
      }));

      let riskProfile: Record<string, unknown> | null = null;
      let recentFraudEvents: any[] = [];
      try {
        const [riskRes, eventsRes] = await Promise.all([
          supabaseAdmin.rpc("get_admin_users_risk_batch", { p_user_ids: [userId] }),
          supabaseAdmin
            .from("user_fraud_events")
            .select("id, event_type, context, country_code, prev_country_code, risk_score, details, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(15),
        ]);
        if (!riskRes.error && Array.isArray(riskRes.data) && riskRes.data.length > 0) {
          riskProfile = riskRes.data[0];
        }
        if (!eventsRes.error && Array.isArray(eventsRes.data)) {
          recentFraudEvents = eventsRes.data;
        }
      } catch {
        // Non-fatal pre-migration fallback
      }

      return successResponse({
        user: normalizedUser,
        transactions: normalizedTransactions,
        withdrawals: normalizedWithdrawals,
        submissions: normalizedSubmissions,
        offerCompletions: normalizedOfferCompletions,
        referrals: referrals || [],
        referralsCount: referralsCount || 0,
        adminNotes,
        vpnBlocks7dCount: Number(vpnBlocks7dCount || 0),
        submissionStats: subStats,
        riskProfile,
        recentFraudEvents,
      }, 200, req);
    }

    if (action === "get_transactions") {
      await verifyAdminRequest(req, "view_transactions");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "30")));
      const offset = (page - 1) * limit;
      const typeFilter = sanitizeString(body.type || url.searchParams.get("type") || "all", 32).toLowerCase();
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const userIdFilter = body.userId || url.searchParams.get("userId");
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("transactions")
        .select("*, user:users(id, telegram_id, username, first_name)", { count: "exact" });

      if (typeFilter !== "all") query = query.eq("type", typeFilter);
      if (statusFilter !== "all") query = query.eq("status", statusFilter);
      if (userIdFilter && isValidUuid(String(userIdFilter))) query = query.eq("user_id", userIdFilter);

      if (cleanSearch) {
        const txFilters = [`description.ilike.%${cleanSearch}%`, `reference_id.ilike.%${cleanSearch}%`];
        const userFilters = [`username.ilike.%${cleanSearch}%`, `first_name.ilike.%${cleanSearch}%`];
        if (/^\d+$/.test(cleanSearch)) userFilters.push(`telegram_id.eq.${cleanSearch}`);

        const { data: matchedUsers } = await supabaseAdmin
          .from("users")
          .select("id")
          .or(userFilters.join(","))
          .limit(40);
        const ids = (matchedUsers || []).map((u: { id: string }) => u.id).filter(isValidUuid);
        if (ids.length > 0) txFilters.push(`user_id.in.(${ids.join(",")})`);
        query = query.or(txFilters.join(","));
      }

      const { data: transactions, count, error } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;
      const normalizedTransactions = (transactions || []).map((tx: any) => ({
        ...tx,
        reference: tx.reference ?? tx.reference_id ?? null,
        username: tx.username ?? tx.user?.username ?? null,
        first_name: tx.first_name ?? tx.user?.first_name ?? null,
        telegram_id: tx.telegram_id ?? tx.user?.telegram_id ?? null,
      }));
      return successResponse({
        transactions: normalizedTransactions,
        total: count || 0,
        page,
        limit,
      }, 200, req);
    }

    if (action === "update_user_status") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const { userId, status, reason, suspensionType, durationDays, suspendedUntil, appealAllowed, notes } = body;

      if (!userId || !isValidUuid(userId)) throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      if (!["active", "suspended", "under_review"].includes(status)) {
        throw new AppError("Invalid status value.", 400, "INVALID_STATUS");
      }

      const isRestricting = status === "suspended" || status === "under_review";
      const resolvedSuspensionType: "temporary" | "permanent" | "under_review" | null = !isRestricting
        ? null
        : status === "under_review" || suspensionType === "under_review"
        ? "under_review"
        : suspensionType === "temporary"
        ? "temporary"
        : "permanent";

      const cleanReason = sanitizeString(
        reason || (resolvedSuspensionType === "under_review" ? "Security Verification Review" : "Policy Violation"),
        160
      ).trim();
      const cleanNotes = notes ? sanitizeString(notes, 500).trim() : null;
      const resolvedAppealAllowed = appealAllowed === undefined ? true : Boolean(appealAllowed);

      let resolvedUntilIso: string | null = null;
      if (resolvedSuspensionType === "temporary") {
        if (typeof suspendedUntil === "string" && suspendedUntil.trim()) {
          const parsedUntil = Date.parse(suspendedUntil);
          if (Number.isFinite(parsedUntil) && parsedUntil > Date.now()) {
            resolvedUntilIso = new Date(parsedUntil).toISOString();
          }
        }
        if (!resolvedUntilIso) {
          const rawDays = Number(durationDays);
          const safeDays = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(3650, Math.round(rawDays)) : 7;
          resolvedUntilIso = new Date(Date.now() + safeDays * 86400 * 1000).toISOString();
        }
      }

      let resolvedCaseId: string | null = null;
      const updateFields: Record<string, unknown> = {
        status: isRestricting ? "suspended" : "active",
      };

      if (isRestricting) {
        const { data: currUser } = await supabaseAdmin
          .from("users")
          .select("token_version, suspension_case_id")
          .eq("id", userId)
          .maybeSingle();
        if (currUser && currUser.token_version !== undefined) {
          updateFields.token_version = Number(currUser.token_version || 1) + 1;
        }
        resolvedCaseId =
          (typeof currUser?.suspension_case_id === "string" && currUser.suspension_case_id.trim()) ||
          `PV-${String(userId).replace(/-/g, "").slice(0, 5).toUpperCase()}`;

        updateFields.suspension_type = resolvedSuspensionType;
        updateFields.suspension_reason = cleanReason || "Policy Violation";
        updateFields.suspension_case_id = resolvedCaseId;
        updateFields.suspended_at = new Date().toISOString();
        updateFields.suspended_until = resolvedUntilIso;
        updateFields.suspension_appeal_allowed = resolvedAppealAllowed;
        updateFields.suspension_notes = cleanNotes;
      } else {
        updateFields.suspension_type = null;
        updateFields.suspension_reason = null;
        updateFields.suspended_until = null;
        updateFields.suspension_notes = null;
        updateFields.suspension_appeal_allowed = true;
        updateFields.suspension_reviewed_at = new Date().toISOString();
      }

      let updRes = await supabaseAdmin
        .from("users")
        .update(updateFields)
        .eq("id", userId);

      if (updRes.error && /column .* does not exist|could not find/i.test(String(updRes.error.message || ""))) {
        const legacyUpdate: Record<string, unknown> = {
          status: updateFields.status,
          ...(updateFields.token_version !== undefined ? { token_version: updateFields.token_version } : {}),
        };
        updRes = await supabaseAdmin.from("users").update(legacyUpdate).eq("id", userId);
      }

      if (updRes.error) throw updRes.error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: `user_status_${status}`,
        targetType: "user",
        targetId: userId,
        details: {
          status: updateFields.status,
          suspensionType: resolvedSuspensionType,
          caseId: resolvedCaseId,
          suspendedUntil: resolvedUntilIso,
          appealAllowed: resolvedAppealAllowed,
          reason: cleanReason,
        },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          message: `User status updated to ${status}.`,
          status: updateFields.status,
          suspensionType: resolvedSuspensionType,
          caseId: resolvedCaseId,
          suspendedUntil: resolvedUntilIso,
          appealAllowed: resolvedAppealAllowed,
        },
        200,
        req
      );
    }

    if (action === "revoke_user_sessions") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const { userId, reason } = body;

      if (!userId || !isValidUuid(userId)) throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");

      const { data: currUser, error: fetchErr } = await supabaseAdmin
        .from("users")
        .select("id, token_version")
        .eq("id", userId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!currUser) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      const nextVersion = Number(currUser.token_version || 1) + 1;
      const { error: updErr } = await supabaseAdmin
        .from("users")
        .update({ token_version: nextVersion })
        .eq("id", userId);

      if (updErr) throw updErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "revoke_user_sessions",
        targetType: "user",
        targetId: userId,
        details: { tokenVersion: nextVersion, reason: sanitizeString(reason || "") },
        ipAddress: clientIp,
      });

      return successResponse({ message: "All active user sessions revoked.", token_version: nextVersion }, 200, req);
    }

    if (action === "adjust_user_balance") {
      const admin = await verifyAdminRequest(req, "manage_balances");
      const { userId, amount, reason, type, idempotencyKey } = body;

      if (!userId || !isValidUuid(userId)) throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      const numAmount = validatePositiveAmount(amount, 0.001, 10000.0, 4);
      const isDeduction = type === "deduct";
      const finalAmount = isDeduction ? -numAmount : numAmount;
      const safeKey = typeof idempotencyKey === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)
        ? `adj_${idempotencyKey}`
        : `adj_${crypto.randomUUID()}_${userId}`;

      const { data: rpcResult, error } = await supabaseAdmin.rpc("atomic_wallet_credit", {
        p_user_id: userId,
        p_amount: finalAmount,
        p_type: "manual_adjustment",
        p_idempotency_key: safeKey,
        p_description: `Admin adjustment (${admin.email}): ${sanitizeString(reason || "Manual update")}`
      });

      if (error) throw error;
      if (rpcResult && rpcResult.success === false) {
        throw new AppError(rpcResult.error || "Balance adjustment failed.", 400, "ADJUSTMENT_FAILED");
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "manual_balance_adjustment",
        targetType: "user",
        targetId: userId,
        details: { amount: finalAmount, reason: sanitizeString(reason || "") },
        ipAddress: clientIp,
      });

      return successResponse(rpcResult, 200, req);
    }

    // ========================================================================
    // 3. WITHDRAWAL MANAGEMENT
    // ========================================================================
    if (action === "get_withdrawals") {
      await verifyAdminRequest(req, "manage_withdrawals");
      const status = sanitizeString(body.status || url.searchParams.get("status") || "pending", 24).toLowerCase();
      const methodFilter = sanitizeString(body.method || url.searchParams.get("method") || "all", 24).toLowerCase();
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "25")));
      const offset = (page - 1) * limit;

      let query = supabaseAdmin
        .from("withdrawals")
        .select("*, user:users(id, telegram_id, username, first_name, wallet_balance)", { count: "exact" });

      if (status !== "all") {
        query = query.eq("status", status);
      }
      if (["usdt", "usdt_bep20", "trx"].includes(methodFilter)) {
        query = query.eq("method", methodFilter);
      }
      if (cleanSearch) {
        const wdFilters = [`wallet_address.ilike.%${cleanSearch}%`, `tx_hash.ilike.%${cleanSearch}%`];
        const userFilters = [`username.ilike.%${cleanSearch}%`, `first_name.ilike.%${cleanSearch}%`];
        if (/^\d+$/.test(cleanSearch)) {
          userFilters.push(`telegram_id.eq.${cleanSearch}`);
        }
        const { data: matchedUsers } = await supabaseAdmin
          .from("users")
          .select("id")
          .or(userFilters.join(","))
          .limit(40);
        const ids = (matchedUsers || []).map((u: { id: string }) => u.id).filter(isValidUuid);
        if (ids.length > 0) wdFilters.push(`user_id.in.(${ids.join(",")})`);
        query = query.or(wdFilters.join(","));
      }

      const { data: withdrawals, count, error } = await query
        .order("requested_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const wdList = withdrawals || [];
      const uniqueAddrs = Array.from(
        new Set(wdList.map((w: any) => String(w.wallet_address || "").trim()).filter(Boolean))
      );
      const uniqueUserIds = Array.from(
        new Set(wdList.map((w: any) => String(w.user_id || "")).filter((id: string) => isValidUuid(id)))
      );

      const walletUserMap = new Map<string, Set<string>>();
      const vpnBlockCountMap = new Map<string, number>();

      if (uniqueAddrs.length > 0) {
        const { data: sharedRows } = await supabaseAdmin
          .from("withdrawals")
          .select("user_id, wallet_address")
          .in("wallet_address", uniqueAddrs)
          .limit(500);
        for (const sr of sharedRows || []) {
          const normAddr = String(sr.wallet_address || "").trim().toLowerCase();
          if (!normAddr || !sr.user_id) continue;
          if (!walletUserMap.has(normAddr)) walletUserMap.set(normAddr, new Set());
          walletUserMap.get(normAddr)!.add(String(sr.user_id));
        }
      }

      if (uniqueUserIds.length > 0) {
        const sevenDaysAgoIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
        const { data: vpnRows } = await supabaseAdmin
          .from("audit_logs")
          .select("actor_id")
          .eq("action", "vpn_access_blocked")
          .in("actor_id", uniqueUserIds)
          .gte("created_at", sevenDaysAgoIso);
        for (const vr of vpnRows || []) {
          if (!vr.actor_id) continue;
          vpnBlockCountMap.set(vr.actor_id, (vpnBlockCountMap.get(vr.actor_id) || 0) + 1);
        }
      }

      const riskByUserId = new Map<string, any>();
      if (uniqueUserIds.length > 0) {
        try {
          const { data: riskRows, error: riskErr } = await supabaseAdmin.rpc("get_admin_users_risk_batch", {
            p_user_ids: uniqueUserIds,
          });
          if (!riskErr && Array.isArray(riskRows)) {
            for (const rr of riskRows) {
              if (rr?.user_id) riskByUserId.set(String(rr.user_id), rr);
            }
          }
        } catch {
          // Pre-migration fallback
        }
      }

      const normalizedWithdrawals = wdList.map((w: any) => {
        const normAddr = String(w.wallet_address || "").trim().toLowerCase();
        const sharedUsers = normAddr ? walletUserMap.get(normAddr)?.size || 1 : 0;
        const vpnBlocks = w.user_id ? vpnBlockCountMap.get(w.user_id) || 0 : 0;
        const liveRisk = w.user_id ? riskByUserId.get(String(w.user_id)) : null;
        const computedScore = liveRisk
          ? Number(liveRisk.risk_score || 0)
          : typeof w.risk_score === "number"
          ? w.risk_score
          : Math.min(100, vpnBlocks * 15 + (sharedUsers >= 2 ? 30 : 0));
        const computedLevel = liveRisk?.risk_level || (
          computedScore >= 80 ? "critical" : computedScore >= 60 ? "high" : computedScore >= 30 ? "medium" : "low"
        );
        const computedReasons = Array.isArray(liveRisk?.risk_reasons)
          ? liveRisk.risk_reasons
          : Array.isArray(w.risk_flags)
          ? w.risk_flags
          : [];
        return {
          ...w,
          destination_address: w.destination_address ?? w.wallet_address ?? null,
          created_at: w.created_at ?? w.requested_at ?? null,
          username: w.username ?? w.user?.username ?? null,
          first_name: w.first_name ?? w.user?.first_name ?? null,
          telegram_id: w.telegram_id ?? w.user?.telegram_id ?? null,
          shared_wallet_user_count: liveRisk?.shared_wallet_count ?? sharedUsers,
          recent_vpn_blocks: liveRisk?.vpn_strikes_7d ?? vpnBlocks,
          risk_score: computedScore,
          risk_level: computedLevel,
          risk_reasons: computedReasons,
          fraud_whitelisted: Boolean(liveRisk?.fraud_whitelisted),
          user: w.user
            ? {
                ...w.user,
                balance: Number(w.user.balance ?? w.user.wallet_balance ?? 0),
              }
            : null,
        };
      });
      return successResponse({ withdrawals: normalizedWithdrawals, total: count, page, limit }, 200, req);
    }

    if (action === "approve_withdrawal") {
      const admin = await verifyAdminRequest(req, "manage_withdrawals");
      const { withdrawalId, txHash, note } = body;

      if (!withdrawalId || !isValidUuid(withdrawalId)) throw new AppError("Valid withdrawalId required.", 400, "INVALID_WITHDRAWAL_ID");

      const { data: wdInfo } = await supabaseAdmin
        .from("withdrawals")
        .select("user_id, amount, method")
        .eq("id", withdrawalId)
        .maybeSingle();

      const cleanTxHash = sanitizeString(txHash || "", 100);
      const { data: result, error } = await supabaseAdmin.rpc("admin_approve_withdrawal", {
        p_admin_id: admin.id,
        p_withdrawal_id: withdrawalId,
        p_tx_hash: cleanTxHash,
        p_note: sanitizeString(note || "", 250)
      });

      if (error) throw error;
      if (!result?.success) throw new AppError(result?.error || "Approval failed", 400, "APPROVAL_FAILED");

      if (wdInfo?.user_id) {
        const amt = Number(wdInfo.amount || 0);
        const methodLabel =
          wdInfo.method === "usdt" ? "USDT (TRC20)" : wdInfo.method === "usdt_bep20" ? "USDT (BEP20)" : "TRX";
        const txLine = cleanTxHash ? ` Tx Hash: ${cleanTxHash}` : "";
        await sendUserAlert(supabaseAdmin, {
          userId: wdInfo.user_id,
          category: "system",
          eventKey: "withdrawal_approved",
          title: "Withdrawal Approved & Sent!",
          message: `Your $${formatUsdAmount(amt)} ${methodLabel} payout has been processed.${txLine}`,
          amount: amt,
          actionUrl: "/wallet",
          ctaLabel: "💰 View Wallet",
          metadata: { withdrawal_id: withdrawalId, tx_hash: cleanTxHash || undefined },
        });
      }

      return successResponse(result, 200, req);
    }

    if (action === "reject_withdrawal") {
      const admin = await verifyAdminRequest(req, "manage_withdrawals");
      const { withdrawalId, reason } = body;

      if (!withdrawalId || !isValidUuid(withdrawalId)) throw new AppError("Valid withdrawalId required.", 400, "INVALID_WITHDRAWAL_ID");
      if (!reason || reason.trim().length < 3) throw new AppError("Rejection reason is required.", 400, "MISSING_REASON");

      const { data: wdInfo } = await supabaseAdmin
        .from("withdrawals")
        .select("user_id, amount, method")
        .eq("id", withdrawalId)
        .maybeSingle();

      const cleanReason = sanitizeString(reason, 250);
      const { data: result, error } = await supabaseAdmin.rpc("admin_reject_withdrawal", {
        p_admin_id: admin.id,
        p_withdrawal_id: withdrawalId,
        p_reason: cleanReason
      });

      if (error) throw error;
      if (!result?.success) throw new AppError(result?.error || "Rejection failed", 400, "REJECTION_FAILED");

      if (wdInfo?.user_id) {
        const amt = Number(wdInfo.amount || 0);
        await sendUserAlert(supabaseAdmin, {
          userId: wdInfo.user_id,
          category: "system",
          eventKey: "withdrawal_rejected",
          title: "Withdrawal Declined & Refunded",
          message: `Your $${formatUsdAmount(amt)} withdrawal was declined and refunded to your wallet. Reason: ${cleanReason}`,
          actionUrl: "/wallet",
          ctaLabel: "💰 View Wallet",
          metadata: { withdrawal_id: withdrawalId, reason: cleanReason },
        });
      }

      return successResponse(result, 200, req);
    }

    // ========================================================================
    // 4. TASK & SUBMISSION MANAGEMENT
    // ========================================================================
    if (action === "get_tasks") {
      await verifyAdminRequest(req, "manage_tasks");
      const { data: tasks, error } = await supabaseAdmin
        .from("tasks")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      const tasksWithCoins = (tasks || []).map((t: any) => ({
        ...t,
        reward_coins: usdToCoins(t.reward),
      }));
      return successResponse({ tasks: tasksWithCoins }, 200, req);
    }

    if (action === "create_task") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const {
        title,
        description,
        category,
        reward,
        rewardCoins,
        reward_coins,
        rewardUnit,
        maxCompletions,
        targetUrl,
        jobLength,
        proofInstructions,
        allowedCountries,
        allowed_countries,
        allowedDevices,
        allowed_devices,
        verificationType,
        verification_type,
        verificationChatId,
        verification_chat_id,
        cpaNetwork,
        cpa_network,
      } = body;

      if (!title || !description) throw new AppError("Task title and description are required.", 400, "MISSING_FIELDS");
      const cleanReward = parseTaskRewardToUsd({ reward, rewardCoins, reward_coins, rewardUnit });
      const safeTargetUrl = validateOptionalHttpUrl(targetUrl);
      const parsedCountries = parseAllowedCountries(allowedCountries ?? allowed_countries);
      const parsedDevices = normalizeAllowedDevices(allowedDevices ?? allowed_devices);

      const rawVerType = String(verificationType || verification_type || "manual_screenshot").trim();
      if (!["manual_screenshot", "auto_telegram_join", "auto_cpa_postback"].includes(rawVerType)) {
        throw new AppError("Invalid verificationType. Must be 'manual_screenshot', 'auto_telegram_join', or 'auto_cpa_postback'.", 400, "INVALID_VERIFICATION_TYPE");
      }

      const rawChatInput = verificationChatId ?? verification_chat_id ?? (rawVerType === "auto_telegram_join" ? safeTargetUrl : null);
      const normalizedChatId = rawVerType === "auto_telegram_join"
        ? normalizeTelegramChatId(String(rawChatInput || ""))
        : null;

      if (rawVerType === "auto_telegram_join" && !normalizedChatId) {
        throw new AppError(
          "Auto Telegram Join tasks require a valid @channel username, public t.me link, or -100... chat ID.",
          400,
          "INVALID_CHAT_ID"
        );
      }

      if (rawVerType === "auto_cpa_postback" && !safeTargetUrl) {
        throw new AppError(
          "Auto CPA Postback tasks require a valid destination offer URL (https://...).",
          400,
          "INVALID_TARGET_URL"
        );
      }

      const normalizedCpaNetwork =
        rawVerType === "auto_cpa_postback"
          ? sanitizeString(cpaNetwork ?? cpa_network ?? "cpa", 32).toLowerCase().replace(/[^a-z0-9_-]/g, "") || "cpa"
          : null;

      const rawCategory = sanitizeString(
        category || (rawVerType === "auto_telegram_join" ? "Social" : rawVerType === "auto_cpa_postback" ? "Apps" : "Other"),
        40
      );
      const safeUrlLower = (safeTargetUrl || "").toLowerCase();
      let inferredCategory = rawCategory;
      if (rawCategory === "Other" || rawCategory === "Social") {
        if (safeUrlLower.includes("youtube.com") || safeUrlLower.includes("youtu.be")) inferredCategory = "YouTube";
        else if (safeUrlLower.includes("reddit.com") || safeUrlLower.includes("redd.it")) inferredCategory = "Reddit";
        else if (safeUrlLower.includes("instagram.com") || safeUrlLower.includes("instagr.am")) inferredCategory = "Instagram";
        else if (safeUrlLower.includes("tiktok.com")) inferredCategory = "TikTok";
        else if (safeUrlLower.includes("facebook.com") || safeUrlLower.includes("fb.com") || safeUrlLower.includes("fb.watch")) inferredCategory = "Facebook";
        else if (safeUrlLower.includes("linkedin.com") || safeUrlLower.includes("lnkd.in")) inferredCategory = "LinkedIn";
        else if (safeUrlLower.includes("x.com/") || safeUrlLower.includes("twitter.com")) inferredCategory = "X (Twitter)";
        else if (safeUrlLower.includes("t.me/") || safeUrlLower.includes("telegram.me/")) inferredCategory = "Telegram";
      }

      const taskInsertPayload: Record<string, unknown> = {
        title: sanitizeString(title, 120),
        description: sanitizeString(description, 1000),
        category: inferredCategory,
        reward: cleanReward,
        max_completions: Math.max(1, parseInt(maxCompletions) || 100),
        target_url: safeTargetUrl,
        job_length: Math.max(1, parseInt(jobLength) || (rawVerType === "auto_telegram_join" ? 1 : 5)),
        proof_instructions: sanitizeString(proofInstructions || "", 500),
        allowed_countries: parsedCountries,
        allowed_devices: parsedDevices,
        verification_type: rawVerType,
        verification_chat_id: normalizedChatId,
        cpa_network: normalizedCpaNetwork,
        status: "active",
      };

      let { data: newTask, error } = await supabaseAdmin
        .from("tasks")
        .insert(taskInsertPayload)
        .select()
        .single();

      if (error && parsedDevices.length === 1 && parsedDevices[0] === "all") {
        const msg = String(error.message || "").toLowerCase();
        if ((error as any).code === "42703" || msg.includes("allowed_devices")) {
          const { allowed_devices: _omitDevices, ...legacyPayload } = taskInsertPayload;
          const retry = await supabaseAdmin
            .from("tasks")
            .insert(legacyPayload)
            .select()
            .single();
          newTask = retry.data;
          error = retry.error;
        }
      }

      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "task_created",
        targetType: "task",
        targetId: newTask.id,
        details: { title, reward: cleanReward, allowedCountries: parsedCountries, allowedDevices: parsedDevices, verificationType: rawVerType, chatId: normalizedChatId },
        ipAddress: clientIp,
      });

      const effectiveCountries = Array.isArray(newTask.allowed_countries) && newTask.allowed_countries.length > 0
        ? newTask.allowed_countries
        : parsedCountries;

      const broadcastResult = await broadcastNewTaskAlert(supabaseAdmin, {
        id: newTask.id,
        title: newTask.title,
        reward: cleanReward,
        category: newTask.category,
        targetUrl: newTask.target_url,
        allowedCountries: effectiveCountries,
        allowedDevices: parsedDevices,
      });

      return successResponse(
        {
          task: { ...newTask, reward_coins: usdToCoins(newTask.reward) },
          alertedUsers: broadcastResult.notified,
          telegramDelivered: broadcastResult.telegramDelivered ?? 0,
          skippedBroadcastReason: broadcastResult.skippedReason ?? null,
        },
        200,
        req
      );
    }

    if (action === "update_task" || action === "edit_task") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const taskId = body.taskId ?? body.task_id ?? body.id;
      if (!taskId || !isValidUuid(taskId)) {
        throw new AppError("Valid taskId required.", 400, "INVALID_TASK_ID");
      }

      const { data: existingTask, error: fetchErr } = await supabaseAdmin
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existingTask) throw new AppError("Task not found.", 404, "TASK_NOT_FOUND");
      if (existingTask.source_type === "advertiser" && (body.reward !== undefined || body.rewardCoins !== undefined || body.maxCompletions !== undefined || body.verificationType === "auto_telegram_join" || body.verificationType === "auto_cpa_postback")) {
        throw new AppError("Cannot alter reward, slots, or verification mode on an escrow-backed advertiser task.", 400, "ADVERTISER_ESCROW_LOCKED");
      }

      const updates: Record<string, unknown> = {};
      if (body.title !== undefined) {
        const cleanTitle = sanitizeString(body.title, 120);
        if (!cleanTitle) throw new AppError("Task title cannot be empty.", 400, "INVALID_TITLE");
        updates.title = cleanTitle;
      }
      if (body.description !== undefined) {
        const cleanDesc = sanitizeString(body.description, 1000);
        if (!cleanDesc) throw new AppError("Task description cannot be empty.", 400, "INVALID_DESCRIPTION");
        updates.description = cleanDesc;
      }
      if (body.category !== undefined) {
        updates.category = sanitizeString(body.category || "Other", 40);
      }
      if (body.reward !== undefined || body.rewardCoins !== undefined || body.reward_coins !== undefined) {
        updates.reward = parseTaskRewardToUsd({
          reward: body.reward,
          rewardCoins: body.rewardCoins,
          reward_coins: body.reward_coins,
          rewardUnit: body.rewardUnit,
        });
      }
      if (body.maxCompletions !== undefined || body.max_completions !== undefined) {
        const maxVal = parseInt(String(body.maxCompletions ?? body.max_completions), 10);
        if (!Number.isFinite(maxVal) || maxVal < 1) {
          throw new AppError("maxCompletions must be at least 1.", 400, "INVALID_MAX_COMPLETIONS");
        }
        const committedSlots = Number(existingTask.current_completions || 0) + Number(existingTask.pending_completions || 0);
        if (maxVal < committedSlots) {
          throw new AppError(
            `maxCompletions cannot be less than ${committedSlots} (already completed + pending submissions).`,
            400,
            "INVALID_MAX_COMPLETIONS"
          );
        }
        updates.max_completions = maxVal;
        if (maxVal === Number(existingTask.current_completions || 0) && existingTask.status === "active" && body.status === undefined) {
          updates.status = "completed";
        }
      }
      if (body.targetUrl !== undefined || body.target_url !== undefined) {
        updates.target_url = validateOptionalHttpUrl(body.targetUrl ?? body.target_url);
      }
      if (body.jobLength !== undefined || body.job_length !== undefined) {
        updates.job_length = Math.max(1, parseInt(String(body.jobLength ?? body.job_length), 10) || 5);
      }
      if (body.proofInstructions !== undefined || body.proof_instructions !== undefined) {
        updates.proof_instructions = sanitizeString(body.proofInstructions ?? body.proof_instructions ?? "", 500);
      }
      if (body.allowedCountries !== undefined || body.allowed_countries !== undefined) {
        updates.allowed_countries = parseAllowedCountries(body.allowedCountries ?? body.allowed_countries);
      }
      if (body.allowedDevices !== undefined || body.allowed_devices !== undefined) {
        updates.allowed_devices = normalizeAllowedDevices(body.allowedDevices ?? body.allowed_devices);
      }
      if (body.status !== undefined) {
        if (!["active", "paused", "completed", "archived"].includes(body.status)) {
          throw new AppError("Invalid task status.", 400, "INVALID_STATUS");
        }
        updates.status = body.status;
      }

      const nextVerType = String(
        body.verificationType ?? body.verification_type ?? existingTask.verification_type ?? "manual_screenshot"
      ).trim();
      if (!["manual_screenshot", "auto_telegram_join", "auto_cpa_postback"].includes(nextVerType)) {
        throw new AppError("Invalid verificationType.", 400, "INVALID_VERIFICATION_TYPE");
      }
      updates.verification_type = nextVerType;

      if (nextVerType === "auto_telegram_join") {
        const rawChat =
          body.verificationChatId ??
          body.verification_chat_id ??
          existingTask.verification_chat_id ??
          updates.target_url ??
          existingTask.target_url;
        const normalizedChatId = normalizeTelegramChatId(String(rawChat || ""));
        if (!normalizedChatId) {
          throw new AppError(
            "Auto Telegram Join tasks require a valid @channel username, public t.me link, or -100... chat ID.",
            400,
            "INVALID_CHAT_ID"
          );
        }
        updates.verification_chat_id = normalizedChatId;
        updates.cpa_network = null;
      } else if (nextVerType === "auto_cpa_postback") {
        const effectiveTarget = updates.target_url !== undefined ? updates.target_url : existingTask.target_url;
        if (!effectiveTarget) {
          throw new AppError("Auto CPA Postback tasks require a valid targetUrl.", 400, "INVALID_TARGET_URL");
        }
        updates.verification_chat_id = null;
        if (body.cpaNetwork !== undefined || body.cpa_network !== undefined) {
          updates.cpa_network = sanitizeString(body.cpaNetwork ?? body.cpa_network ?? "cpa", 32).toLowerCase().replace(/[^a-z0-9_-]/g, "") || "cpa";
        }
      } else if (body.verificationType !== undefined || body.verification_type !== undefined) {
        updates.verification_chat_id = null;
        updates.cpa_network = null;
      }

      const { data: updatedTask, error: updErr } = await supabaseAdmin
        .from("tasks")
        .update(updates)
        .eq("id", taskId)
        .select()
        .single();

      if (updErr) throw updErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "task_updated",
        targetType: "task",
        targetId: taskId,
        details: updates,
        ipAddress: clientIp,
      });

      return successResponse({ task: { ...updatedTask, reward_coins: usdToCoins(updatedTask.reward) }, message: "Task updated successfully." }, 200, req);
    }

    if (action === "update_task_status") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const { taskId, status } = body;

      if (!taskId || !isValidUuid(taskId)) throw new AppError("Valid taskId required.", 400, "INVALID_TASK_ID");
      if (!["active", "paused", "completed", "archived"].includes(status)) throw new AppError("Invalid task status.", 400, "INVALID_STATUS");

      const { data: taskRow, error: taskFetchErr } = await supabaseAdmin
        .from("tasks")
        .select("id, source_type")
        .eq("id", taskId)
        .maybeSingle();

      if (taskFetchErr) throw taskFetchErr;
      if (!taskRow) throw new AppError("Task not found.", 404, "TASK_NOT_FOUND");
      if (taskRow.source_type === "advertiser") {
        throw new AppError(
          "Advertiser tasks are escrow-backed. Use campaign pause, cancel, or suspend controls instead of changing task status directly.",
          400,
          "ADVERTISER_TASK_PROTECTED"
        );
      }

      const { error } = await supabaseAdmin.from("tasks").update({ status }).eq("id", taskId);
      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "task_status_updated",
        targetType: "task",
        targetId: taskId,
        details: { status },
        ipAddress: clientIp,
      });

      return successResponse({ message: `Task status updated to ${status}.` }, 200, req);
    }

    if (action === "delete_task") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const taskId = body.taskId ?? body.task_id;

      if (!taskId || !isValidUuid(taskId)) {
        throw new AppError("Valid taskId required.", 400, "INVALID_TASK_ID");
      }

      const { data: taskRow, error: taskFetchErr } = await supabaseAdmin
        .from("tasks")
        .select("id, title, reward, status, source_type")
        .eq("id", taskId)
        .maybeSingle();

      if (taskFetchErr) throw taskFetchErr;
      if (!taskRow) {
        throw new AppError("Task not found.", 404, "TASK_NOT_FOUND");
      }
      if (taskRow.source_type === "advertiser") {
        throw new AppError(
          "Advertiser tasks are escrow-backed and cannot be hard-deleted. Use campaign pause, cancel, or suspend instead.",
          400,
          "ADVERTISER_TASK_PROTECTED"
        );
      }

      const { data: relatedSubs, error: subsFetchErr } = await supabaseAdmin
        .from("submissions")
        .select("id, proof_text")
        .eq("task_id", taskId);

      if (subsFetchErr) throw subsFetchErr;

      const subsList = relatedSubs || [];
      const proofPaths = subsList
        .map((s: any) => extractProofObjectPath(s?.proof_text))
        .filter((p: string | null): p is string => Boolean(p));

      if (proofPaths.length > 0) {
        try {
          const { error: rmErr } = await supabaseAdmin.storage.from("proofs").remove(proofPaths);
          if (rmErr) {
            console.warn("[DELETE_TASK_PROOF_CLEANUP_WARN]", { taskId, message: rmErr.message });
          }
        } catch (rmEx: any) {
          console.warn("[DELETE_TASK_PROOF_CLEANUP_EXCEPTION]", { taskId, message: rmEx?.message || String(rmEx) });
        }
      }

      if (subsList.length > 0) {
        const { error: subsDelErr } = await supabaseAdmin
          .from("submissions")
          .delete()
          .eq("task_id", taskId);
        if (subsDelErr) throw subsDelErr;
      }

      const { error: taskDelErr } = await supabaseAdmin
        .from("tasks")
        .delete()
        .eq("id", taskId);
      if (taskDelErr) throw taskDelErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "task_deleted",
        targetType: "task",
        targetId: taskId,
        details: {
          title: taskRow.title,
          reward: taskRow.reward,
          status: taskRow.status,
          deletedSubmissionsCount: subsList.length,
        },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          message: "Task deleted permanently.",
          deletedTaskId: taskId,
          deletedSubmissionsCount: subsList.length,
        },
        200,
        req
      );
    }

    if (action === "get_submissions") {
      await verifyAdminRequest(req, "review_submissions");
      const status = sanitizeString(body.status || url.searchParams.get("status") || "pending", 24).toLowerCase();
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "25")));
      const offset = (page - 1) * limit;
      const taskIdFilter = body.taskId || url.searchParams.get("taskId");
      const userIdFilter = body.userId || url.searchParams.get("userId");
      const onlyDuplicates = body.onlyDuplicates === true || url.searchParams.get("onlyDuplicates") === "true";
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("submissions")
        .select("*, task:tasks(id, title, reward, source_type, advertiser_id)", { count: "exact" });

      if (status !== "all") {
        query = query.eq("status", status);
      }
      if (taskIdFilter && isValidUuid(String(taskIdFilter))) {
        query = query.eq("task_id", taskIdFilter);
      }
      if (userIdFilter && isValidUuid(String(userIdFilter))) {
        query = query.eq("user_id", userIdFilter);
      }
      if (onlyDuplicates) {
        query = query.not("proof_hash", "is", null);
      }
      if (cleanSearch) {
        const subFilters = [`proof_text.ilike.%${cleanSearch}%`, `admin_comment.ilike.%${cleanSearch}%`];
        const userFilters = [`username.ilike.%${cleanSearch}%`, `first_name.ilike.%${cleanSearch}%`];
        if (/^\d+$/.test(cleanSearch)) userFilters.push(`telegram_id.eq.${cleanSearch}`);
        const { data: matchedUsers } = await supabaseAdmin
          .from("users")
          .select("id")
          .or(userFilters.join(","))
          .limit(40);
        const ids = (matchedUsers || []).map((u: { id: string }) => u.id).filter(isValidUuid);
        if (ids.length > 0) subFilters.push(`user_id.in.(${ids.join(",")})`);
        query = query.or(subFilters.join(","));
      }

      let rawSubmissions: any[] = [];
      let totalCount = 0;

      if (onlyDuplicates) {
        const { data: candidateRows, error } = await query
          .order("submitted_at", { ascending: false })
          .range(0, 249);
        if (error) throw error;
        const candidateCounts = await attachDuplicateProofCounts(supabaseAdmin, candidateRows || []);
        const dupFiltered = (candidateRows || []).filter((sub: any) => {
          const normHash = typeof sub?.proof_hash === "string" ? sub.proof_hash.trim().toLowerCase() : "";
          return normHash ? (candidateCounts.get(normHash) || 0) > 1 : false;
        });
        totalCount = dupFiltered.length;
        rawSubmissions = dupFiltered.slice(offset, offset + limit);
      } else {
        const { data: submissions, count, error } = await query
          .order("submitted_at", { ascending: false })
          .range(offset, offset + limit - 1);
        if (error) throw error;
        rawSubmissions = submissions || [];
        totalCount = count || 0;
      }

      const [enrichedSubmissions, hashCounts] = await Promise.all([
        attachUsersToSubmissions(supabaseAdmin, rawSubmissions),
        attachDuplicateProofCounts(supabaseAdmin, rawSubmissions),
      ]);

      // Sign private proof URLs (1-hour expiry) + attach duplicate proof metadata
      const signedSubmissions = await Promise.all(
        enrichedSubmissions.map(async (sub: any) => {
          const normHash = typeof sub?.proof_hash === "string" ? sub.proof_hash.trim().toLowerCase() : null;
          const dupCount = normHash ? hashCounts.get(normHash) || 1 : 0;
          const enrichedBase = {
            ...sub,
            proof_hash: normHash,
            duplicate_hash_count: dupCount,
            is_duplicate_proof: dupCount > 1,
          };
          const rawPaths: string[] = [];
          if (Array.isArray(sub?.proof_files) && sub.proof_files.length > 0) {
            for (const pf of sub.proof_files) {
              const extracted = extractProofObjectPath(pf?.path);
              if (extracted) rawPaths.push(extracted);
            }
          }
          const primaryPath = extractProofObjectPath(sub?.proof_text);
          if (primaryPath && !rawPaths.includes(primaryPath)) {
            rawPaths.unshift(primaryPath);
          }
          const uniquePaths = rawPaths.slice(0, 3);
          if (uniquePaths.length === 0) return enrichedBase;

          const signedUrls: string[] = [];
          for (const objPath of uniquePaths) {
            const { data: signedData } = await supabaseAdmin.storage
              .from("proofs")
              .createSignedUrl(objPath, 3600);
            if (signedData?.signedUrl) {
              signedUrls.push(signedData.signedUrl);
            }
          }
          if (signedUrls.length > 0) {
            return {
              ...enrichedBase,
              proof_text: signedUrls[0],
              proof_signed_url: signedUrls[0],
              proof_signed_urls: signedUrls,
              proof_object_path: uniquePaths[0],
              proof_object_paths: uniquePaths,
            };
          }
          return enrichedBase;
        })
      );

      return successResponse({ submissions: signedSubmissions, total: totalCount, page, limit }, 200, req);
    }

    if (action === "review_submission") {
      const admin = await verifyAdminRequest(req, "review_submissions");
      const { submissionId, decision, comment } = body;

      if (!submissionId || !isValidUuid(submissionId)) throw new AppError("Valid submissionId required.", 400, "INVALID_SUBMISSION_ID");
      if (!["approved", "rejected"].includes(decision)) throw new AppError("Decision must be 'approved' or 'rejected'.", 400, "INVALID_DECISION");

      const { data: subInfo } = await supabaseAdmin
        .from("submissions")
        .select("user_id, task_id, task:tasks(title, reward, source_type, review_owner_type)")
        .eq("id", submissionId)
        .maybeSingle();

      const preTaskObj = subInfo ? (Array.isArray(subInfo.task) ? subInfo.task[0] : subInfo.task) : null;
      if (preTaskObj && (preTaskObj.source_type === "advertiser" || preTaskObj.review_owner_type === "advertiser")) {
        throw new AppError(
          "This submission belongs to an advertiser-funded task and must be reviewed by the owning advertiser.",
          403,
          "ADVERTISER_TASK_ISOLATED"
        );
      }

      const cleanComment = sanitizeString(comment || "", 250);

      const { data: result, error } = await supabaseAdmin.rpc("admin_review_submission", {
        p_admin_id: admin.id,
        p_submission_id: submissionId,
        p_decision: decision,
        p_comment: cleanComment
      });

      if (error) throw error;
      if (!result?.success) throw new AppError(result?.error || "Review failed", 400, "REVIEW_FAILED");

      if (subInfo?.user_id) {
        const taskObj = Array.isArray(subInfo.task) ? subInfo.task[0] : subInfo.task;
        const taskTitle = taskObj?.title || "Micro-Task";
        const rewardNum = Number(taskObj?.reward || 0);

        if (decision === "approved") {
          await sendUserAlert(supabaseAdmin, {
            userId: subInfo.user_id,
            category: "task",
            eventKey: "task_approved",
            title: "Task Approved!",
            message: `Your submission for "${taskTitle}" was approved and +${formatCoinsAmount(rewardNum)} was credited to your wallet.`,
            amount: rewardNum,
            actionUrl: "/wallet",
            ctaLabel: "💰 View Wallet",
            metadata: { submission_id: submissionId, task_id: subInfo.task_id },
          });
          const commNum = Number(result?.referral_commission ?? NaN);
          const profitBasisNum =
            result?.payvora_profit_basis !== undefined && result?.payvora_profit_basis !== null
              ? Number(result.payvora_profit_basis)
              : undefined;
          await notifyReferrerOfCommission(supabaseAdmin, subInfo.user_id, rewardNum, `task "${taskTitle}"`, {
            commissionBaseAmount: profitBasisNum !== undefined && Number.isFinite(profitBasisNum) ? profitBasisNum : undefined,
            isPayvoraProfitBasis: profitBasisNum !== undefined && Number.isFinite(profitBasisNum),
            creditedCommissionOverride: Number.isFinite(commNum) && commNum > 0 ? commNum : undefined,
          });
        } else {
          await sendUserAlert(supabaseAdmin, {
            userId: subInfo.user_id,
            category: "task",
            eventKey: "task_rejected",
            title: "Task Submission Declined",
            message: cleanComment
              ? `Your submission for "${taskTitle}" was declined: ${cleanComment}`
              : `Your submission for "${taskTitle}" did not meet the proof requirements.`,
            actionUrl: subInfo.task_id ? `/tasks/${subInfo.task_id}` : "/tasks",
            ctaLabel: "📋 View Tasks",
            metadata: { submission_id: submissionId, task_id: subInfo.task_id },
          });
        }
      }

      return successResponse(result, 200, req);
    }

    // ========================================================================
    // 5. APPLICATION SETTINGS & AUDIT LOGS
    // ========================================================================
    if (action === "get_settings") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const { data: settings, error } = await supabaseAdmin.from("app_settings").select("*");
      if (error) throw error;
      const scopedSettings =
        admin.role === "super_admin"
          ? settings
          : (settings || []).filter((s: { key?: string }) => s.key !== "admin_session_policy");
      return successResponse({ settings: scopedSettings }, 200, req);
    }

    if (action === "update_setting") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const { key, value, description } = body;
      const cleanKey = sanitizeString(key || "", 64);
      if (!cleanKey || value === undefined) {
        throw new AppError("Setting key and value are required.", 400, "INVALID_SETTINGS");
      }

      const ALLOWED_SETTING_KEYS = new Set([
        "advertiser_config",
        "referral_config",
        "payout_config",
        "daily_checkin_config",
        "anti_fraud_config",
        "maintenance_mode",
        "offerwall_commission_config",
        "admin_session_policy",
      ]);

      if (!ALLOWED_SETTING_KEYS.has(cleanKey)) {
        throw new AppError(`Unknown or restricted setting key '${cleanKey}'.`, 400, "INVALID_SETTING_KEY");
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new AppError(`${cleanKey} value must be a JSON object.`, 400, "INVALID_SETTINGS");
      }

      let nextValue: unknown = value;

      if (cleanKey === "advertiser_config") {
        const v = value as Record<string, unknown>;
        const feePct = Number(v.platform_fee_percent ?? 5.0);
        const refPct = Number(v.advertiser_referral_commission_percent ?? 10.0);
        const minReward = Number(v.min_task_reward_usd ?? 0.05);
        const maxReward = Number(v.max_task_reward_usd ?? 50.0);
        const minSlots = Math.floor(Number(v.min_task_slots ?? 10));
        const maxSlots = Math.floor(Number(v.max_task_slots ?? 10000));
        const minDeposit = Number(v.min_deposit_usd ?? 5.0);
        const maxDeposit = Number(v.max_deposit_usd ?? 5000.0);
        const slaHours = Math.floor(Number(v.sla_auto_approve_hours ?? 72));

        if (!Number.isFinite(feePct) || feePct < 0 || feePct > 50) {
          throw new AppError("platform_fee_percent must be between 0 and 50.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(refPct) || refPct < 0 || refPct > 50) {
          throw new AppError("advertiser_referral_commission_percent must be between 0 and 50.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(minReward) || minReward < 0.05 || minReward > 500) {
          throw new AppError("Minimum task reward cannot be below $0.05.", 400, "MIN_REWARD_VIOLATION");
        }
        if (!Number.isFinite(maxReward) || maxReward < minReward || maxReward > 500) {
          throw new AppError("max_task_reward_usd must be >= min_task_reward_usd and <= $500.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(minSlots) || minSlots < 10 || minSlots > 100000) {
          throw new AppError("Minimum campaign size cannot be below 10 tasks.", 400, "MIN_SLOTS_VIOLATION");
        }
        if (!Number.isFinite(maxSlots) || maxSlots < minSlots || maxSlots > 100000) {
          throw new AppError("max_task_slots must be >= min_task_slots and <= 100,000.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(minDeposit) || minDeposit < 0.5 || maxDeposit < minDeposit) {
          throw new AppError("Invalid deposit bounds in advertiser_config.", 400, "INVALID_SETTING_VALUE");
        }

        const tolPct = Number(v.underpayment_tolerance_percent ?? 1.0);
        const expiryMins = Math.floor(Number(v.invoice_expiry_minutes ?? 60));
        nextValue = {
          platform_fee_percent: Math.round(feePct * 100) / 100,
          advertiser_referral_commission_percent: Math.round(refPct * 100) / 100,
          min_task_reward_usd: Math.round(minReward * 10000) / 10000,
          max_task_reward_usd: Math.round(maxReward * 10000) / 10000,
          min_task_slots: minSlots,
          max_task_slots: maxSlots,
          min_deposit_usd: Math.round(minDeposit * 100) / 100,
          max_deposit_usd: Math.round(maxDeposit * 100) / 100,
          underpayment_tolerance_percent: Number.isFinite(tolPct) ? Math.min(5, Math.max(0, Math.round(tolPct * 100) / 100)) : 1.0,
          auto_credit_overpayments: v.auto_credit_overpayments === true,
          invoice_expiry_minutes: Number.isFinite(expiryMins) ? Math.min(1440, Math.max(15, expiryMins)) : 60,
          sla_auto_approve_hours: Number.isFinite(slaHours) ? Math.min(336, Math.max(24, slaHours)) : 72,
          enable_nowpayments_deposit: v.enable_nowpayments_deposit !== false,
          enable_faucetpay_deposit: v.enable_faucetpay_deposit !== false,
          support_handle: sanitizeString(String(v.support_handle || "@PayvoraSupport"), 64) || "@PayvoraSupport",
        };
      } else if (cleanKey === "referral_config") {
        const rv = value as Record<string, unknown>;
        const pct = Number(rv.commission_percent ?? 10);
        if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
          throw new AppError("referral_config.commission_percent must be between 0 and 50.", 400, "INVALID_SETTING_VALUE");
        }
        const rawBasis = String(rv.commission_basis || "").trim().toLowerCase();
        const basis = rawBasis === "user_reward" ? "user_reward" : "payvora_profit";
        nextValue = {
          active: rv.active !== false,
          commission_percent: Math.round(pct * 100) / 100,
          commission_basis: basis,
        };
      } else if (cleanKey === "payout_config") {
        const pv = value as Record<string, unknown>;
        const minWd = Number(pv.min_withdrawal ?? 1.0);
        if (!Number.isFinite(minWd) || minWd < 0.05 || minWd > 1000) {
          throw new AppError("payout_config.min_withdrawal must be between $0.05 and $1,000.", 400, "INVALID_SETTING_VALUE");
        }
        const allowedSet = new Set(["usdt", "usdt_bep20", "trx"]);
        const rawMethods = Array.isArray(pv.supported_methods) ? pv.supported_methods : ["usdt", "usdt_bep20", "trx"];
        const cleanMethods = Array.from(
          new Set(rawMethods.map((m) => String(m || "").trim().toLowerCase()).filter((m) => allowedSet.has(m)))
        );
        if (cleanMethods.length === 0) {
          throw new AppError("payout_config.supported_methods must include at least one valid method.", 400, "INVALID_SETTING_VALUE");
        }
        nextValue = {
          min_withdrawal: Math.round(minWd * 100) / 100,
          withdrawals_enabled: pv.withdrawals_enabled !== false,
          supported_methods: cleanMethods,
        };
      } else if (cleanKey === "daily_checkin_config") {
        const dv = value as Record<string, unknown>;
        const pts = Math.floor(Number(dv.points ?? 10));
        const rewardUsd = Number(dv.reward_usd ?? pts / 1000);
        if (!Number.isFinite(pts) || pts < 1 || pts > 10000) {
          throw new AppError("daily_checkin_config.points must be between 1 and 10,000.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(rewardUsd) || rewardUsd < 0.001 || rewardUsd > 10) {
          throw new AppError("daily_checkin_config.reward_usd must be between $0.001 and $10.", 400, "INVALID_SETTING_VALUE");
        }
        nextValue = {
          enabled: dv.enabled !== false,
          points: pts,
          reward_usd: Math.round(rewardUsd * 10000) / 10000,
        };
      } else if (cleanKey === "anti_fraud_config") {
        const av = value as Record<string, unknown>;
        const maxDaily = Math.floor(Number(av.max_daily_withdrawals ?? 3));
        if (!Number.isFinite(maxDaily) || maxDaily < 1 || maxDaily > 50) {
          throw new AppError("anti_fraud_config.max_daily_withdrawals must be between 1 and 50.", 400, "INVALID_SETTING_VALUE");
        }
        const riskThresh = Number(av.vpn_risk_threshold ?? 66);
        const currentAf = await loadAntiFraudConfig(supabaseAdmin, true);
        nextValue = {
          ...currentAf,
          vpn_detection_enabled: av.vpn_detection_enabled !== false,
          max_daily_withdrawals: maxDaily,
          block_vpn_on_offers: av.block_vpn_on_offers !== false,
          block_vpn_on_tasks: av.block_vpn_on_tasks !== false,
          block_vpn_on_checkin: av.block_vpn_on_checkin !== false,
          block_vpn_on_withdraw: av.block_vpn_on_withdraw !== false,
          block_vpn_on_auth: av.block_vpn_on_auth === true,
          block_hosting_ips: av.block_hosting_ips !== false,
          vpn_risk_threshold: Number.isFinite(riskThresh) ? Math.min(100, Math.max(20, Math.floor(riskThresh))) : 66,
          strict_fail_closed: av.strict_fail_closed === true,
          show_ineligible_offers:
            typeof av.show_ineligible_offers === "boolean"
              ? av.show_ineligible_offers
              : currentAf.show_ineligible_offers,
        };
      } else if (cleanKey === "maintenance_mode") {
        const mv = value as Record<string, unknown>;
        const msg = typeof mv.message === "string" && mv.message.trim() ? sanitizeString(mv.message, 250) : null;
        nextValue = {
          enabled: mv.enabled === true,
          message: msg,
        };
      } else if (cleanKey === "offerwall_commission_config") {
        const ov = value as Record<string, unknown>;
        const share = Number(ov.default_user_share_percent ?? 60);
        const minR = Number(ov.min_user_reward_usd ?? 0.005);
        const maxR = Number(ov.max_user_reward_usd ?? 250);
        if (!Number.isFinite(share) || share < 10 || share > 100) {
          throw new AppError("default_user_share_percent must be between 10 and 100.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(minR) || minR < 0.001 || minR > 10) {
          throw new AppError("min_user_reward_usd must be between $0.001 and $10.", 400, "INVALID_SETTING_VALUE");
        }
        if (!Number.isFinite(maxR) || maxR < 10 || maxR > 5000) {
          throw new AppError("max_user_reward_usd must be between $10 and $5000.", 400, "INVALID_SETTING_VALUE");
        }
        const safeOverrides: Record<string, number> = {};
        if (ov.provider_user_share_overrides && typeof ov.provider_user_share_overrides === "object" && !Array.isArray(ov.provider_user_share_overrides)) {
          for (const [k, rawPct] of Object.entries(ov.provider_user_share_overrides as Record<string, unknown>)) {
            const cleanProviderKey = k.trim().toLowerCase();
            if (!/^[a-z0-9_-]{1,32}$/.test(cleanProviderKey)) continue;
            if (cleanProviderKey === "__proto__" || cleanProviderKey === "constructor" || cleanProviderKey === "prototype") continue;
            const pct = Number(rawPct);
            if (Number.isFinite(pct) && pct >= 10 && pct <= 100) {
              safeOverrides[cleanProviderKey] = Math.round(pct * 100) / 100;
            }
          }
        }
        nextValue = {
          default_user_share_percent: Math.round(share * 100) / 100,
          min_user_reward_usd: Math.round(minR * 10000) / 10000,
          max_user_reward_usd: Math.round(maxR * 100) / 100,
          provider_user_share_overrides: safeOverrides,
        };
      } else if (cleanKey === "admin_session_policy") {
        if (admin.role !== "super_admin") {
          throw new AppError(
            "Only a super_admin can update administrator session timeout policy.",
            403,
            "FORBIDDEN_INSUFFICIENT_PERMISSIONS"
          );
        }
        nextValue = validateAndNormalizeSessionPolicy(value);
      }

      const payload: Record<string, unknown> = {
        key: cleanKey,
        value: nextValue,
        updated_at: new Date().toISOString(),
      };
      if (typeof description === "string" && description.trim()) {
        payload.description = sanitizeString(description, 250);
      }

      const { error } = await supabaseAdmin
        .from("app_settings")
        .upsert(payload, { onConflict: "key" });

      if (error) throw error;

      if (cleanKey === "admin_session_policy") {
        invalidateAdminSessionPolicyCache();
      } else if (cleanKey === "anti_fraud_config") {
        clearVpnCheckCaches();
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "app_setting_updated",
        targetType: "setting",
        targetId: cleanKey,
        details: { value: nextValue },
        ipAddress: clientIp,
      });

      return successResponse({ message: `Setting '${cleanKey}' updated successfully.`, value: nextValue }, 200, req);
    }

    if (action === "get_audit_logs") {
      await verifyAdminRequest(req, "view_audit_logs");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "50")));
      const offset = (page - 1) * limit;
      const actionFilter = sanitizeString(body.filterAction || body.logAction || url.searchParams.get("filterAction") || "", 64);
      const actorIdFilter = body.actorId || url.searchParams.get("actorId");
      const actorTypeFilter = sanitizeString(body.actorType || url.searchParams.get("actorType") || "", 32).toLowerCase();
      const targetTypeFilter = sanitizeString(body.targetType || url.searchParams.get("targetType") || "", 64);
      const targetIdFilter = sanitizeString(body.targetId || url.searchParams.get("targetId") || "", 128);
      const ipAddressFilter = sanitizeString(body.ipAddress || url.searchParams.get("ipAddress") || "", 64);
      const dateFrom = validateIsoDateFilter(body.dateFrom ?? url.searchParams.get("dateFrom"), "dateFrom");
      const dateTo = validateIsoDateFilter(body.dateTo ?? url.searchParams.get("dateTo"), "dateTo");
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("audit_logs")
        .select("*", { count: "exact" });

      if (actionFilter && actionFilter !== "all") {
        const cleanAction = sanitizePostgrestSearch(actionFilter);
        if (cleanAction) query = query.ilike("action", `%${cleanAction}%`);
      }
      if (actorIdFilter && isValidUuid(actorIdFilter)) {
        query = query.eq("actor_id", String(actorIdFilter).trim());
      }
      if (actorTypeFilter && actorTypeFilter !== "all") {
        query = query.eq("actor_type", actorTypeFilter);
      }
      if (targetTypeFilter && targetTypeFilter !== "all") {
        query = query.eq("target_type", targetTypeFilter);
      }
      if (targetIdFilter) {
        const cleanTargetId = sanitizePostgrestSearch(targetIdFilter);
        if (cleanTargetId) query = query.ilike("target_id", `%${cleanTargetId}%`);
      }
      if (ipAddressFilter) {
        const cleanIp = sanitizePostgrestSearch(ipAddressFilter);
        if (cleanIp) query = query.ilike("ip_address", `%${cleanIp}%`);
      }
      if (dateFrom) {
        query = query.gte("created_at", dateFrom);
      }
      if (dateTo) {
        query = query.lte("created_at", dateTo);
      }
      if (cleanSearch) {
        query = query.or(`action.ilike.%${cleanSearch}%,target_type.ilike.%${cleanSearch}%,target_id.ilike.%${cleanSearch}%`);
      }

      const [{ data: logs, count, error }, { data: adminRows }] = await Promise.all([
        query.order("created_at", { ascending: false }).range(offset, offset + limit - 1),
        supabaseAdmin.from("admin_users").select("id, auth_user_id, email, full_name, role"),
      ]);

      if (error) throw error;

      const adminLookup = new Map<string, { id: string; email: string; role: string; full_name?: string }>();
      for (const a of adminRows || []) {
        if (a.id) adminLookup.set(a.id, a);
        if (a.auth_user_id) adminLookup.set(a.auth_user_id, a);
      }

      const logList = logs || [];
      const nonAdminUserIds = Array.from(
        new Set(
          logList
            .filter((l: any) => l.actor_type === "user" && l.actor_id && isValidUuid(String(l.actor_id)))
            .map((l: any) => String(l.actor_id))
        )
      );
      const nonAdminAdvIds = Array.from(
        new Set(
          logList
            .filter((l: any) => l.actor_type === "advertiser" && l.actor_id && isValidUuid(String(l.actor_id)))
            .map((l: any) => String(l.actor_id))
        )
      );

      const [workerActorsRes, advActorsRes] = await Promise.all([
        nonAdminUserIds.length > 0
          ? supabaseAdmin.from("users").select("id, username, first_name, telegram_id").in("id", nonAdminUserIds)
          : Promise.resolve({ data: [] as any[] }),
        nonAdminAdvIds.length > 0
          ? supabaseAdmin.from("advertisers").select("id, username, first_name, telegram_id").in("id", nonAdminAdvIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const workerActorMap = new Map<string, any>();
      for (const u of workerActorsRes.data || []) workerActorMap.set(u.id, u);
      const advActorMap = new Map<string, any>();
      for (const a of advActorsRes.data || []) advActorMap.set(a.id, a);

      const enrichedLogs = logList.map((log: any) => {
        const matchedAdmin = log.actor_id ? adminLookup.get(log.actor_id) : undefined;
        const matchedWorker = log.actor_type === "user" && log.actor_id ? workerActorMap.get(log.actor_id) : undefined;
        const matchedAdv = log.actor_type === "advertiser" && log.actor_id ? advActorMap.get(log.actor_id) : undefined;
        const actorLabel =
          matchedAdmin?.email ||
          (matchedWorker ? (matchedWorker.username ? `@${matchedWorker.username}` : matchedWorker.first_name || `TG:${matchedWorker.telegram_id}`) : null) ||
          (matchedAdv ? (matchedAdv.username ? `@${matchedAdv.username}` : matchedAdv.first_name || `TG:${matchedAdv.telegram_id}`) : null) ||
          undefined;
        return {
          ...log,
          admin_id: matchedAdmin?.id || (log.actor_type === "admin" ? log.actor_id : undefined),
          admin_email: matchedAdmin?.email || undefined,
          admin_role: matchedAdmin?.role || (log.actor_type && log.actor_type !== "admin" ? log.actor_type : undefined),
          admin_name: matchedAdmin?.full_name || undefined,
          actor_label: actorLabel,
          actor_telegram_id: matchedWorker?.telegram_id ?? matchedAdv?.telegram_id ?? undefined,
        };
      });

      return successResponse({ logs: enrichedLogs, total: count, page, limit }, 200, req);
    }

    // ========================================================================
    // 6. ADMIN USER MANAGEMENT (SUPER ADMIN ONLY)
    // ========================================================================
    if (action === "get_admins") {
      await verifyAdminRequest(req, "manage_admins");
      const { data: admins, error } = await supabaseAdmin
        .from("admin_users")
        .select("id, auth_user_id, email, full_name, role, status, created_at, updated_at")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return successResponse({ admins }, 200, req);
    }

    if (action === "create_admin") {
      const admin = await verifyAdminRequest(req, "manage_admins");
      const cleanEmail = sanitizeString(body.email || "", 120).toLowerCase();
      const fullName = sanitizeString(body.fullName || body.full_name || "", 120);
      const role = sanitizeString(body.role || "moderator", 32) as AdminRole;
      const password = typeof body.password === "string" ? body.password : "";

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new AppError("A valid administrator email address is required.", 400, "INVALID_EMAIL");
      }

      const allowedRoles: AdminRole[] = ["super_admin", "admin", "finance_admin", "finance", "moderator", "support"];
      if (!allowedRoles.includes(role)) {
        throw new AppError("Invalid administrator role specified.", 400, "INVALID_ROLE");
      }

      const { data: existingAdmin } = await supabaseAdmin
        .from("admin_users")
        .select("id")
        .eq("email", cleanEmail)
        .maybeSingle();

      if (existingAdmin) {
        throw new AppError("An administrator with this email already exists.", 409, "ADMIN_EXISTS");
      }

      if (password && password.length < 8) {
        throw new AppError("Temporary password must be at least 8 characters.", 400, "WEAK_PASSWORD");
      }

      const generatedPassword = password || `${crypto.randomUUID()}Aa1!`;
      let authUserId: string | null = null;

      const { data: createdAuth, error: createAuthErr } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: fullName ? { full_name: fullName } : undefined,
      });

      if (createAuthErr) {
        // Fallback if Auth account already exists for that email
        const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existingAuthUser = (listed?.users || []).find(
          (u: any) => String(u.email || "").toLowerCase() === cleanEmail
        );
        if (!existingAuthUser) {
          throw new AppError(createAuthErr.message || "Failed to create Supabase Auth user.", 400, "AUTH_CREATE_FAILED");
        }
        authUserId = existingAuthUser.id;
      } else {
        authUserId = createdAuth.user?.id || null;
      }

      if (!authUserId) {
        throw new AppError("Could not resolve Supabase Auth user ID.", 500, "AUTH_CREATE_FAILED");
      }

      const { data: newAdmin, error: insertAdminErr } = await supabaseAdmin
        .from("admin_users")
        .insert({
          id: authUserId,
          auth_user_id: authUserId,
          email: cleanEmail,
          full_name: fullName || null,
          role,
          status: "active",
        })
        .select("id, auth_user_id, email, full_name, role, status, created_at, updated_at")
        .single();

      if (insertAdminErr) throw insertAdminErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_created",
        targetType: "admin_user",
        targetId: newAdmin.id,
        details: { email: cleanEmail, role, fullName },
        ipAddress: clientIp,
      });

      return successResponse({
        admin: newAdmin,
        message: "Administrator created successfully.",
      }, 201, req);
    }

    if (action === "update_admin_role") {
      const admin = await verifyAdminRequest(req, "manage_admins");
      const { targetAdminId, role, status } = body;

      if (!targetAdminId || !isValidUuid(targetAdminId)) {
        throw new AppError("Valid targetAdminId required.", 400, "INVALID_ADMIN_ID");
      }

      // Prevent super_admin from suspending or demoting themselves (lockout protection)
      if (targetAdminId === admin.id) {
        if (status === "suspended") {
          throw new AppError("Cannot suspend your own administrator account.", 400, "CANNOT_SELF_SUSPEND");
        }
        if (role && role !== admin.role) {
          throw new AppError("Cannot change your own administrator role.", 400, "CANNOT_SELF_DEMOTE");
        }
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (role) {
        const allowedRoles: AdminRole[] = ["super_admin", "admin", "finance_admin", "finance", "moderator", "support"];
        if (!allowedRoles.includes(role)) {
          throw new AppError("Invalid administrator role specified.", 400, "INVALID_ROLE");
        }
        updates.role = role;
      }
      if (status) {
        if (!["active", "suspended"].includes(status)) {
          throw new AppError("Invalid administrator status.", 400, "INVALID_STATUS");
        }
        updates.status = status;
      }

      const { error } = await supabaseAdmin
        .from("admin_users")
        .update(updates)
        .eq("id", targetAdminId);

      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_role_updated",
        targetType: "admin_user",
        targetId: targetAdminId,
        details: updates,
        ipAddress: clientIp,
      });

      return successResponse({ message: "Administrator permissions updated successfully." }, 200, req);
    }

    // ========================================================================
    // 7. CUSTOM OFFERS ENGINE ADMIN ENDPOINTS (PROVIDERS, SYNC, OFFERS, DISPUTES)
    // ========================================================================
    if (action === "get_offer_providers") {
      await verifyAdminRequest(req, "view_dashboard");
      const [{ data: providers, error }, { data: commissionSetting }] = await Promise.all([
        supabaseAdmin.from("offer_providers").select("*").order("display_name", { ascending: true }),
        supabaseAdmin.from("app_settings").select("value").eq("key", "offerwall_commission_config").maybeSingle(),
      ]);
      if (error) throw error;

      const statusMap = new Map(getAllProviderStatuses().map((s) => [s.providerKey, s]));
      const enriched = (providers || []).map((p: any) => ({
        ...p,
        runtimeStatus: statusMap.get(p.provider_key) || null,
      }));

      return successResponse({
        providers: enriched,
        commissionConfig: commissionSetting?.value || null,
      }, 200, req);
    }

    if (action === "update_offer_provider") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const {
        providerKey,
        status,
        isVisible,
        is_visible,
        displayName,
        display_name,
        note,
        apiEnabled,
        customListingEnabled,
        syncEnabled,
        commissionOverridePercent,
        hostedWallUrlTemplate,
      } = body;
      const cleanKey = sanitizeString(providerKey || "", 32).toLowerCase();
      if (!cleanKey) throw new AppError("providerKey is required.", 400, "MISSING_PROVIDER_KEY");

      const { data: existingProvider } = await supabaseAdmin
        .from("offer_providers")
        .select("id, metadata")
        .eq("provider_key", cleanKey)
        .maybeSingle();

      if (!existingProvider) {
        throw new AppError(`Offerwall partner '${cleanKey}' not found.`, 404, "PROVIDER_NOT_FOUND");
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (status !== undefined) {
        if (!["active", "paused", "pending_approval", "disabled"].includes(status)) {
          throw new AppError("Invalid provider status.", 400, "INVALID_STATUS");
        }
        updates.status = status;
      }
      const nextVisible = isVisible ?? is_visible;
      if (typeof nextVisible === "boolean") {
        updates.is_visible = nextVisible;
      }
      const nextDisplayName = displayName ?? display_name;
      if (typeof nextDisplayName === "string" && nextDisplayName.trim()) {
        updates.display_name = sanitizeString(nextDisplayName, 80);
      }
      if (typeof note === "string") {
        const currentMeta =
          existingProvider.metadata && typeof existingProvider.metadata === "object"
            ? existingProvider.metadata
            : {};
        updates.metadata = {
          ...currentMeta,
          note: sanitizeString(note, 250),
        };
      }
      if (typeof apiEnabled === "boolean") updates.api_enabled = apiEnabled;
      if (typeof customListingEnabled === "boolean") updates.custom_listing_enabled = customListingEnabled;
      if (typeof syncEnabled === "boolean") updates.sync_enabled = syncEnabled;
      if (commissionOverridePercent !== undefined) {
        if (commissionOverridePercent === null || commissionOverridePercent === "") {
          updates.commission_override_percent = null;
        } else {
          const pct = Number(commissionOverridePercent);
          if (!Number.isFinite(pct) || pct < 10 || pct > 100) {
            throw new AppError("Commission override user share percent must be between 10 and 100.", 400, "INVALID_COMMISSION");
          }
          updates.commission_override_percent = Math.round(pct * 100) / 100;
        }
      }
      if (typeof hostedWallUrlTemplate === "string") {
        updates.hosted_wall_url_template = validateHostedWallTemplate(hostedWallUrlTemplate);
      }

      const { data: updated, error } = await supabaseAdmin
        .from("offer_providers")
        .update(updates)
        .eq("provider_key", cleanKey)
        .select()
        .single();
      if (error) throw error;

      const statusMap = new Map(getAllProviderStatuses().map((s) => [s.providerKey, s]));
      const enrichedProvider = {
        ...updated,
        runtimeStatus: statusMap.get(updated.provider_key) || null,
      };

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "offer_provider_updated",
        targetType: "offer_provider",
        targetId: cleanKey,
        details: updates,
        ipAddress: clientIp,
      });

      return successResponse({ provider: enrichedProvider }, 200, req);
    }

    if (action === "update_commission_config") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const defaultShare = Number(body.default_user_share_percent ?? body.defaultUserSharePercent);
      const minReward = Number(body.min_user_reward_usd ?? body.minUserRewardUsd ?? 0.001);
      const maxReward = Number(body.max_user_reward_usd ?? body.maxUserRewardUsd ?? 1000);
      const rawOverrides = body.provider_user_share_overrides || body.providerUserShareOverrides || {};

      if (!Number.isFinite(defaultShare) || defaultShare < 10 || defaultShare > 100) {
        throw new AppError("Default user share percent must be between 10 and 100.", 400, "INVALID_COMMISSION");
      }
      if (!Number.isFinite(minReward) || minReward < 0.001 || minReward > 10) {
        throw new AppError("Minimum user reward must be between $0.001 and $10.00.", 400, "INVALID_LIMIT");
      }
      if (!Number.isFinite(maxReward) || maxReward < 10 || maxReward > 5000) {
        throw new AppError("Maximum user reward must be between $10 and $5000.", 400, "INVALID_LIMIT");
      }

      const cleanOverrides: Record<string, number> = {};
      if (rawOverrides && typeof rawOverrides === "object") {
        for (const [k, v] of Object.entries(rawOverrides)) {
          const pct = Number(v);
          if (Number.isFinite(pct) && pct >= 10 && pct <= 100) {
            cleanOverrides[sanitizeString(k, 32).toLowerCase()] = Math.round(pct * 100) / 100;
          }
        }
      }

      const value = {
        default_user_share_percent: Math.round(defaultShare * 100) / 100,
        min_user_reward_usd: Math.round(minReward * 10000) / 10000,
        max_user_reward_usd: Math.round(maxReward * 100) / 100,
        provider_user_share_overrides: cleanOverrides,
      };

      const { error } = await supabaseAdmin
        .from("app_settings")
        .upsert({
          key: "offerwall_commission_config",
          value,
          description: "Payvora custom offers reward split & margin rules",
          updated_at: new Date().toISOString(),
        });
      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "offer_commission_config_updated",
        targetType: "setting",
        targetId: "offerwall_commission_config",
        details: value,
        ipAddress: clientIp,
      });

      return successResponse({ commissionConfig: value }, 200, req);
    }

    if (action === "trigger_offer_sync") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const providerKey = sanitizeString(body.providerKey || "", 32).toLowerCase();
      const country = body.country ? sanitizeString(body.country, 2).toUpperCase() : undefined;

      const results = providerKey
        ? [await syncProviderOffers(supabaseAdmin, providerKey, { country, forceEvenIfSyncDisabled: true })]
        : await syncAllEnabledProviders(supabaseAdmin);

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_offer_sync_triggered",
        targetType: "offer_provider",
        targetId: providerKey || "all_enabled",
        details: { results },
        ipAddress: clientIp,
      });

      return successResponse({ results }, 200, req);
    }

    if (action === "get_provider_sync_logs") {
      await verifyAdminRequest(req, "view_dashboard");
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "40")));
      const { data: logs, error } = await supabaseAdmin
        .from("provider_sync_logs")
        .select("*, provider:offer_providers(provider_key, display_name)")
        .order("started_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      const normalizedLogs = (logs || []).map((l: any) => ({
        ...l,
        provider_key: l.provider_key ?? l.provider?.provider_key ?? null,
      }));
      return successResponse({ logs: normalizedLogs }, 200, req);
    }

    if (action === "get_admin_offers") {
      await verifyAdminRequest(req, "view_dashboard");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "30")));
      const offset = (page - 1) * limit;
      const category = sanitizeString(body.category || url.searchParams.get("category") || "all", 32).toLowerCase();
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("offers")
        .select("*, provider:offer_providers(provider_key, display_name)", { count: "exact" });

      if (category !== "all") query = query.eq("category", category);
      if (cleanSearch) {
        query = query.or(`title.ilike.%${cleanSearch}%,external_offer_id.ilike.%${cleanSearch}%`);
      }

      const { data: offers, count, error } = await query
        .order("is_active", { ascending: false })
        .order("is_featured", { ascending: false })
        .order("user_reward", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;
      const normalizedOffers = (offers || []).map((o: any) => ({
        ...o,
        provider_key: o.provider_key ?? o.provider?.provider_key ?? null,
        provider_payout_usd: Number(o.provider_payout_usd ?? o.provider_reward ?? 0),
        user_reward_usd: Number(o.user_reward_usd ?? o.user_reward ?? 0),
      }));
      return successResponse({ offers: normalizedOffers, total: count || 0, page, limit }, 200, req);
    }

    if (action === "update_admin_offer") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const { offerId, isActive, isFeatured } = body;
      if (!offerId || !isValidUuid(offerId)) throw new AppError("Valid offerId required.", 400, "INVALID_OFFER_ID");

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof isActive === "boolean") updates.is_active = isActive;
      if (typeof isFeatured === "boolean") updates.is_featured = isFeatured;

      const { data: updated, error } = await supabaseAdmin
        .from("offers")
        .update(updates)
        .eq("id", offerId)
        .select()
        .single();
      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_offer_updated",
        targetType: "offer",
        targetId: offerId,
        details: updates,
        ipAddress: clientIp,
      });

      return successResponse({ offer: updated }, 200, req);
    }

    if (action === "get_offer_conversions") {
      await verifyAdminRequest(req, "view_dashboard");
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "40")));
      const [{ data: conversions, error: cErr }, { data: postbacks, error: pErr }] = await Promise.all([
        supabaseAdmin
          .from("offer_completions")
          .select("*, user:users(telegram_id, username, first_name), offer:offers(title), provider:offer_providers(provider_key, display_name)")
          .order("created_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("provider_postbacks")
          .select("*, provider:offer_providers(provider_key, display_name)")
          .order("received_at", { ascending: false })
          .limit(limit),
      ]);
      if (cErr) throw cErr;
      if (pErr) throw pErr;

      const normalizedConversions = (conversions || []).map((c: any) => ({
        ...c,
        provider_key: c.provider_key ?? c.provider?.provider_key ?? null,
        username: c.username ?? c.user?.username ?? null,
        telegram_id: c.telegram_id ?? c.user?.telegram_id ?? null,
        offer_title: c.offer_title ?? c.offer?.title ?? null,
        provider_payout_usd: Number(c.provider_payout_usd ?? c.provider_reward ?? 0),
        user_reward_usd: Number(c.user_reward_usd ?? c.user_reward ?? 0),
        net_margin_usd: Number(c.net_margin_usd ?? c.payvora_commission ?? 0),
        is_reversed: c.status === "reversed" || c.status === "partially_reversed",
      }));

      const normalizedPostbacks = (postbacks || []).map((p: any) => ({
        ...p,
        provider_key: p.provider_key ?? p.provider?.provider_key ?? null,
        external_tx_id: p.external_tx_id ?? p.external_transaction_id ?? null,
        created_at: p.created_at ?? p.received_at ?? null,
        payout_usd: p.payout_usd !== undefined && p.payout_usd !== null ? Number(p.payout_usd) : null,
      }));

      return successResponse({ conversions: normalizedConversions, postbacks: normalizedPostbacks }, 200, req);
    }

    if (action === "get_offer_disputes") {
      await verifyAdminRequest(req, "review_submissions");
      const status = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      let query = supabaseAdmin
        .from("offer_disputes")
        .select("*, user:users(id, telegram_id, username, first_name), offer:offers(title, user_reward), provider:offer_providers(provider_key, display_name)")
        .order("created_at", { ascending: false })
        .limit(50);

      if (status !== "all") query = query.eq("status", status);
      const { data: disputes, error } = await query;
      if (error) throw error;
      const normalizedDisputes = (disputes || []).map((d: any) => ({
        ...d,
        description: d.description ?? d.reason ?? "",
        username: d.username ?? d.user?.username ?? null,
        telegram_id: d.telegram_id ?? d.user?.telegram_id ?? null,
        offer_title: d.offer_title ?? d.offer?.title ?? null,
        provider_key: d.provider_key ?? d.provider?.provider_key ?? null,
        expected_reward_usd:
          d.expected_reward_usd !== undefined && d.expected_reward_usd !== null
            ? Number(d.expected_reward_usd)
            : d.offer?.user_reward !== undefined && d.offer?.user_reward !== null
            ? Number(d.offer.user_reward)
            : null,
      }));
      return successResponse({ disputes: normalizedDisputes }, 200, req);
    }

    if (action === "resolve_offer_dispute") {
      const admin = await verifyAdminRequest(req, "review_submissions");
      const { disputeId, status, adminNote, creditAmount } = body;
      if (!disputeId || !isValidUuid(disputeId)) throw new AppError("Valid disputeId required.", 400, "INVALID_DISPUTE_ID");
      if (!["open", "investigating", "resolved", "rejected"].includes(status)) {
        throw new AppError("Invalid dispute status.", 400, "INVALID_STATUS");
      }

      const { data: disputeRow } = await supabaseAdmin
        .from("offer_disputes")
        .select("id, user_id, offer_id, status, offer:offers(title)")
        .eq("id", disputeId)
        .maybeSingle();

      if (!disputeRow) throw new AppError("Dispute ticket not found.", 404, "DISPUTE_NOT_FOUND");

      const cleanNote = sanitizeString(adminNote || "", 400);
      const resolvedAt = status === "resolved" || status === "rejected" ? new Date().toISOString() : null;

      let credited = 0;
      if (status === "resolved" && creditAmount !== undefined && Number(creditAmount) > 0) {
        // Explicit permission check for financial credits
        await verifyAdminRequest(req, "manage_balances");
        const numCredit = validatePositiveAmount(creditAmount, 0.001, 250.0, 4);
        const { data: creditRes, error: creditErr } = await supabaseAdmin.rpc("atomic_wallet_credit", {
          p_user_id: disputeRow.user_id,
          p_amount: numCredit,
          p_type: "offer_reward",
          p_idempotency_key: `dispute_${disputeId}`,
          p_reference_id: disputeId,
          p_description: `Missing Offer Reward Resolution (Ticket ${disputeId.slice(0, 8)})`,
        });
        if (creditErr) throw creditErr;
        if (!creditRes?.already_processed) {
          credited = numCredit;
        }
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from("offer_disputes")
        .update({
          status,
          admin_note: cleanNote || null,
          reviewed_by: admin.id,
          resolved_at: resolvedAt,
        })
        .eq("id", disputeId)
        .select()
        .single();
      if (updErr) throw updErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "offer_dispute_resolved",
        targetType: "offer_dispute",
        targetId: disputeId,
        details: { status, adminNote: cleanNote, credited },
        ipAddress: clientIp,
      });

      const offerObj = Array.isArray(disputeRow.offer) ? disputeRow.offer[0] : disputeRow.offer;
      const offerTitle = offerObj?.title || "Offer Ticket";
      if (status === "resolved" || status === "rejected") {
        await sendUserAlert(supabaseAdmin, {
          userId: disputeRow.user_id,
          category: "offer",
          eventKey: status === "resolved" ? "offer_dispute_resolved" : "offer_dispute_rejected",
          title: status === "resolved" ? "Missing Reward Ticket Resolved" : "Missing Reward Ticket Closed",
          message:
            status === "resolved" && credited > 0
              ? `Your review for "${offerTitle}" was resolved and +${formatCoinsAmount(credited)} has been credited to your wallet.`
              : `Update on "${offerTitle}": ${cleanNote || `Marked as ${status}.`}`,
          amount: credited > 0 ? credited : null,
          actionUrl: credited > 0 ? "/wallet" : "/offerwall",
          ctaLabel: credited > 0 ? "💰 View Wallet" : "🎁 View Offers",
        });

        if (status === "resolved" && credited > 0) {
          await notifyReferrerOfCommission(
            supabaseAdmin,
            disputeRow.user_id,
            credited,
            `resolved offer "${offerTitle}"`
          );
        }
      }

      return successResponse({ dispute: updated, credited }, 200, req);
    }

    if (action === "get_offer_analytics") {
      await verifyAdminRequest(req, "view_dashboard");
      const [{ count: totalClicks }, { count: activeOffers }, { data: completions }, { count: openDisputes }] =
        await Promise.all([
          supabaseAdmin.from("offer_clicks").select("*", { count: "exact", head: true }),
          supabaseAdmin.from("offers").select("*", { count: "exact", head: true }).eq("is_active", true),
          supabaseAdmin.from("offer_completions").select("offer_id, provider_reward, user_reward, payvora_commission, status, reversed_amount"),
          supabaseAdmin.from("offer_disputes").select("*", { count: "exact", head: true }).in("status", ["open", "investigating"]),
        ]);

      let totalProviderPayout = 0;
      let totalUserRewards = 0;
      let totalNetMargin = 0;
      let totalReversedCount = 0;
      const allComps = completions || [];
      const offerAgg = new Map<string, { total: number; reversed: number }>();

      for (const c of allComps) {
        totalProviderPayout += Number(c.provider_reward || 0);
        totalUserRewards += Number(c.user_reward || 0);
        totalNetMargin += Number(c.payvora_commission || 0);
        const isRev = c.status === "reversed" || c.status === "partially_reversed";
        if (isRev) {
          totalReversedCount++;
        }
        if (c.offer_id) {
          const entry = offerAgg.get(c.offer_id) || { total: 0, reversed: 0 };
          entry.total++;
          if (isRev) entry.reversed++;
          offerAgg.set(c.offer_id, entry);
        }
      }

      const riskyOfferIds = Array.from(offerAgg.entries())
        .filter(([, v]) => v.reversed > 0)
        .sort((a, b) => b[1].reversed - a[1].reversed)
        .slice(0, 15)
        .map(([id]) => id);

      const offerMetaMap = new Map<string, { title: string; is_active: boolean }>();
      if (riskyOfferIds.length > 0) {
        const { data: offMeta } = await supabaseAdmin
          .from("offers")
          .select("id, title, is_active")
          .in("id", riskyOfferIds);
        for (const om of offMeta || []) {
          offerMetaMap.set(om.id, { title: om.title, is_active: Boolean(om.is_active) });
        }
      }

      const topReversedOffers = riskyOfferIds.map((id) => {
        const agg = offerAgg.get(id)!;
        const meta = offerMetaMap.get(id);
        return {
          offer_id: id,
          title: meta?.title || id,
          is_active: meta?.is_active ?? true,
          total_conversions: agg.total,
          reversed_count: agg.reversed,
          reversal_rate_percent: agg.total > 0 ? Math.round((agg.reversed / agg.total) * 10000) / 100 : 0,
        };
      });

      return successResponse({
        analytics: {
          activeOffers: activeOffers || 0,
          totalClicks: totalClicks || 0,
          totalConversions: allComps.length,
          reversalRatePercent: allComps.length > 0 ? Math.round((totalReversedCount / allComps.length) * 10000) / 100 : 0,
          totalProviderPayout: Math.round(totalProviderPayout * 100) / 100,
          totalUserRewards: Math.round(totalUserRewards * 100) / 100,
          totalNetMargin: Math.round(totalNetMargin * 100) / 100,
          openDisputes: openDisputes || 0,
        },
        topReversedOffers,
      }, 200, req);
    }

    // ========================================================================
    // 8. ANTI-FRAUD & VPN DETECTION CONTROLS
    // ========================================================================
    if (action === "get_anti_fraud_config") {
      await verifyAdminRequest(req, "manage_settings");
      const [config, recentBlocksRes] = await Promise.all([
        loadAntiFraudConfig(supabaseAdmin, true),
        supabaseAdmin
          .from("audit_logs")
          .select("id, actor_id, target_type, details, ip_address, created_at")
          .eq("action", "vpn_access_blocked")
          .order("created_at", { ascending: false })
          .limit(25),
      ]);

      const rawBlocks = recentBlocksRes.data || [];
      const actorIds = Array.from(
        new Set(rawBlocks.map((r: any) => String(r.actor_id || "")).filter((id: string) => isValidUuid(id)))
      );
      const userLookup = new Map<string, { username: string | null; telegram_id: number | null }>();
      if (actorIds.length > 0) {
        const { data: blockUsers } = await supabaseAdmin
          .from("users")
          .select("id, username, telegram_id")
          .in("id", actorIds);
        for (const bu of blockUsers || []) {
          userLookup.set(bu.id, { username: bu.username ?? null, telegram_id: bu.telegram_id ?? null });
        }
      }

      const recentVpnBlocks = rawBlocks.map((row: any) => {
        const d = row.details && typeof row.details === "object" ? row.details : {};
        const matchedUser = row.actor_id ? userLookup.get(row.actor_id) : undefined;
        return {
          ...row,
          user_id: row.actor_id ?? null,
          username: matchedUser?.username ?? null,
          telegram_id: matchedUser?.telegram_id ?? null,
          action_type: d.context || row.target_type || "security",
          risk_score:
            typeof d.riskScore === "number"
              ? d.riskScore
              : typeof d.risk_score === "number"
              ? d.risk_score
              : null,
          country: d.countryCode || d.country || null,
          reason: d.reason || "Blocked by VPN/Proxy policy",
        };
      });

      return successResponse({
        config,
        secretsStatus: {
          ...getVpnSecretsStatus(),
          telegramBotConfigured: Boolean((Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim()),
          envAlertChatIdsConfigured: Boolean((Deno.env.get("ADMIN_ALERT_CHAT_IDS") || "").trim()),
          resolvedAlertRecipientsCount: resolveAdminAlertChatIds(config).length,
        },
        recentVpnBlocks,
      }, 200, req);
    }

    if (action === "update_anti_fraud_config") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const current = await loadAntiFraudConfig(supabaseAdmin, true);

      const clampInt = (val: unknown, fallback: number, min: number, max: number) => {
        if (val === undefined || val === null) return fallback;
        const n = parseInt(String(val), 10);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
      };

      const sanitizedChatIds: string[] = Array.isArray(body.telegram_alert_chat_ids)
        ? Array.from(
            new Set<string>(
              body.telegram_alert_chat_ids
                .map((c: unknown) => String(c || "").trim())
                .filter((c: string) => /^-?\d{5,20}$/.test(c))
            )
          ).slice(0, 10)
        : current.telegram_alert_chat_ids;

      const updated = {
        vpn_detection_enabled:
          typeof body.vpn_detection_enabled === "boolean"
            ? body.vpn_detection_enabled
            : current.vpn_detection_enabled,
        max_daily_withdrawals: clampInt(body.max_daily_withdrawals, current.max_daily_withdrawals, 1, 50),
        block_vpn_on_offers:
          typeof body.block_vpn_on_offers === "boolean" ? body.block_vpn_on_offers : current.block_vpn_on_offers,
        block_vpn_on_tasks:
          typeof body.block_vpn_on_tasks === "boolean" ? body.block_vpn_on_tasks : current.block_vpn_on_tasks,
        block_vpn_on_checkin:
          typeof body.block_vpn_on_checkin === "boolean" ? body.block_vpn_on_checkin : current.block_vpn_on_checkin,
        block_vpn_on_withdraw:
          typeof body.block_vpn_on_withdraw === "boolean" ? body.block_vpn_on_withdraw : current.block_vpn_on_withdraw,
        block_vpn_on_auth:
          typeof body.block_vpn_on_auth === "boolean" ? body.block_vpn_on_auth : current.block_vpn_on_auth,
        block_hosting_ips:
          typeof body.block_hosting_ips === "boolean" ? body.block_hosting_ips : current.block_hosting_ips,
        vpn_risk_threshold: clampInt(body.vpn_risk_threshold, current.vpn_risk_threshold, 20, 100),
        strict_fail_closed:
          typeof body.strict_fail_closed === "boolean" ? body.strict_fail_closed : current.strict_fail_closed,
        auto_escalate_vpn_enabled:
          typeof body.auto_escalate_vpn_enabled === "boolean"
            ? body.auto_escalate_vpn_enabled
            : current.auto_escalate_vpn_enabled,
        vpn_cooldown_strikes_24h: clampInt(body.vpn_cooldown_strikes_24h, current.vpn_cooldown_strikes_24h, 2, 20),
        vpn_cooldown_minutes: clampInt(body.vpn_cooldown_minutes, current.vpn_cooldown_minutes, 15, 1440),
        vpn_auto_suspend_strikes_24h: clampInt(
          body.vpn_auto_suspend_strikes_24h,
          current.vpn_auto_suspend_strikes_24h,
          3,
          50
        ),
        vpn_auto_suspend_mode:
          body.vpn_auto_suspend_mode === "temporary_24h"
            ? "temporary_24h"
            : body.vpn_auto_suspend_mode === "under_review"
            ? "under_review"
            : current.vpn_auto_suspend_mode,
        country_hopping_detection_enabled:
          typeof body.country_hopping_detection_enabled === "boolean"
            ? body.country_hopping_detection_enabled
            : current.country_hopping_detection_enabled,
        country_hopping_block_enabled:
          typeof body.country_hopping_block_enabled === "boolean"
            ? body.country_hopping_block_enabled
            : current.country_hopping_block_enabled,
        country_hopping_window_hours: clampInt(
          body.country_hopping_window_hours,
          current.country_hopping_window_hours,
          1,
          24
        ),
        country_hopping_distinct_24h_limit: clampInt(
          body.country_hopping_distinct_24h_limit,
          current.country_hopping_distinct_24h_limit,
          2,
          10
        ),
        risk_scoring_enabled:
          typeof body.risk_scoring_enabled === "boolean" ? body.risk_scoring_enabled : current.risk_scoring_enabled,
        auto_hold_high_risk_withdrawals:
          typeof body.auto_hold_high_risk_withdrawals === "boolean"
            ? body.auto_hold_high_risk_withdrawals
            : current.auto_hold_high_risk_withdrawals,
        high_risk_threshold: clampInt(body.high_risk_threshold, current.high_risk_threshold, 20, 95),
        auto_pause_high_reversal_offers:
          typeof body.auto_pause_high_reversal_offers === "boolean"
            ? body.auto_pause_high_reversal_offers
            : current.auto_pause_high_reversal_offers,
        offer_reversal_min_conversions: clampInt(
          body.offer_reversal_min_conversions,
          current.offer_reversal_min_conversions,
          3,
          50
        ),
        offer_reversal_rate_threshold_percent: clampInt(
          body.offer_reversal_rate_threshold_percent,
          current.offer_reversal_rate_threshold_percent,
          15,
          90
        ),
        auto_flag_chargeback_users:
          typeof body.auto_flag_chargeback_users === "boolean"
            ? body.auto_flag_chargeback_users
            : current.auto_flag_chargeback_users,
        user_reversal_review_threshold: clampInt(
          body.user_reversal_review_threshold,
          current.user_reversal_review_threshold,
          1,
          10
        ),
        telegram_admin_alerts_enabled:
          typeof body.telegram_admin_alerts_enabled === "boolean"
            ? body.telegram_admin_alerts_enabled
            : current.telegram_admin_alerts_enabled,
        telegram_alert_chat_ids: sanitizedChatIds,
        show_ineligible_offers:
          typeof body.show_ineligible_offers === "boolean"
            ? body.show_ineligible_offers
            : current.show_ineligible_offers,
      };

      const { error: cfgErr } = await supabaseAdmin
        .from("app_settings")
        .upsert(
          {
            key: "anti_fraud_config",
            value: updated,
            description: "Multi-layer VPN, Proxy, auto-escalation, and anti-fraud controls",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" }
        );
      if (cfgErr) throw cfgErr;

      clearVpnCheckCaches();

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "anti_fraud_config_updated",
        targetType: "app_settings",
        targetId: "anti_fraud_config",
        details: updated,
        ipAddress: clientIp,
      });

      return successResponse({
        config: updated,
        secretsStatus: {
          ...getVpnSecretsStatus(),
          telegramBotConfigured: Boolean((Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim()),
          envAlertChatIdsConfigured: Boolean((Deno.env.get("ADMIN_ALERT_CHAT_IDS") || "").trim()),
          resolvedAlertRecipientsCount: resolveAdminAlertChatIds(updated).length,
        },
      }, 200, req);
    }

    // ========================================================================
    // 9. HELP & SUPPORT MESSAGES (ADMIN-ONLY PRIVATE INBOX)
    // ========================================================================
    if (action === "get_support_messages") {
      await verifyAdminRequest(req, "manage_support");
      const rawPage = parseInt(String(body.page ?? url.searchParams.get("page") ?? "1"), 10);
      const rawLimit = parseInt(String(body.limit ?? url.searchParams.get("limit") ?? "30"), 10);
      const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
      const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 30));
      const offset = (page - 1) * limit;
      const status = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const category = sanitizeString(body.category || url.searchParams.get("category") || "all", 24).toLowerCase();
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("support_messages")
        .select(
          "*, user:users(id, telegram_id, username, first_name, last_name)",
          { count: "exact" }
        );

      if (status !== "all" && ["open", "in_progress", "resolved", "closed"].includes(status)) {
        query = query.eq("status", status);
      }
      if (category !== "all" && ["general", "tasks", "offers", "withdrawal", "account", "bug"].includes(category)) {
        query = query.eq("category", category);
      }
      if (cleanSearch) {
        const searchFilters = [
          `subject.ilike.%${cleanSearch}%`,
          `message.ilike.%${cleanSearch}%`,
        ];

        const userFilters = [
          `username.ilike.%${cleanSearch}%`,
          `first_name.ilike.%${cleanSearch}%`,
        ];
        if (/^\d+$/.test(cleanSearch)) {
          userFilters.push(`telegram_id.eq.${cleanSearch}`);
        }
        const { data: matchedUsers } = await supabaseAdmin
          .from("users")
          .select("id")
          .or(userFilters.join(","))
          .limit(50);

        const matchedUserIds = (matchedUsers || [])
          .map((u: { id: string }) => u.id)
          .filter((id: string) => isValidUuid(id));
        if (matchedUserIds.length > 0) {
          searchFilters.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }

        query = query.or(searchFilters.join(","));
      }

      const [
        { data: messages, count, error: listErr },
        { count: openCount, error: openErr },
      ] = await Promise.all([
        query.order("created_at", { ascending: false }).range(offset, offset + limit - 1),
        supabaseAdmin
          .from("support_messages")
          .select("*", { count: "exact", head: true })
          .in("status", ["open", "in_progress"]),
      ]);

      if (listErr) throw listErr;
      if (openErr) throw openErr;

      return successResponse(
        {
          messages: messages || [],
          total: count || 0,
          openCount: openCount || 0,
          page,
          limit,
        },
        200,
        req
      );
    }

    if (action === "reply_support_message" || action === "update_support_message") {
      const admin = await verifyAdminRequest(req, "manage_support");
      const { messageId, status, adminReply } = body;

      if (!messageId || !isValidUuid(messageId)) {
        throw new AppError("Valid messageId required.", 400, "INVALID_MESSAGE_ID");
      }

      const cleanReply = typeof adminReply === "string" ? sanitizeString(adminReply, 2000).trim() : undefined;
      const nextStatus = status
        ? sanitizeString(status, 24).toLowerCase()
        : cleanReply
        ? "resolved"
        : "";

      if (!["open", "in_progress", "resolved", "closed"].includes(nextStatus)) {
        throw new AppError("Invalid support message status.", 400, "INVALID_STATUS");
      }

      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from("support_messages")
        .select("id, user_id, subject, status, admin_reply")
        .eq("id", messageId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        throw new AppError("Support message not found.", 404, "SUPPORT_MESSAGE_NOT_FOUND");
      }

      const updates: Record<string, unknown> = {
        status: nextStatus,
        updated_at: new Date().toISOString(),
      };

      if (cleanReply !== undefined) {
        updates.admin_reply = cleanReply || null;
        updates.replied_by = admin.id;
        updates.replied_at = cleanReply ? new Date().toISOString() : null;
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from("support_messages")
        .update(updates)
        .eq("id", messageId)
        .select("*, user:users(id, telegram_id, username, first_name, last_name)")
        .single();

      if (updErr) throw updErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "support_message_updated",
        targetType: "support_message",
        targetId: messageId,
        details: {
          status: nextStatus,
          hasReply: Boolean(cleanReply),
        },
        ipAddress: clientIp,
      });

      if (cleanReply) {
        await sendUserAlert(supabaseAdmin, {
          userId: existing.user_id,
          category: "system",
          eventKey: "support_reply",
          title: `Support Reply: ${existing.subject}`.slice(0, 140),
          message: cleanReply.slice(0, 500),
          actionUrl: "/support",
          ctaLabel: "💬 Contact Support",
          metadata: {
            support_message_id: messageId,
            status: nextStatus,
          },
        });
      }

      return successResponse({ message: updated }, 200, req);
    }

    if (action === "delete_support_message") {
      const admin = await verifyAdminRequest(req, "manage_support");
      const { messageId } = body;
      if (!messageId || !isValidUuid(messageId)) {
        throw new AppError("Valid messageId required.", 400, "INVALID_MESSAGE_ID");
      }

      const { data: deleted, error: delErr } = await supabaseAdmin
        .from("support_messages")
        .delete()
        .eq("id", messageId)
        .select("id")
        .maybeSingle();

      if (delErr) throw delErr;
      if (!deleted) {
        throw new AppError("Support message not found.", 404, "SUPPORT_MESSAGE_NOT_FOUND");
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "support_message_deleted",
        targetType: "support_message",
        targetId: messageId,
        details: {},
        ipAddress: clientIp,
      });

      return successResponse({ deleted: true, messageId }, 200, req);
    }

    // ========================================================================
    // 10. ADVERTISER ECOSYSTEM, CAMPAIGNS, DEPOSITS & WEBHOOK VISIBILITY
    // ========================================================================
    if (action === "get_advertisers") {
      await verifyAdminRequest(req, "manage_users");
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "25")));
      const offset = (page - 1) * limit;
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const cleanSearch = sanitizePostgrestSearch(body.search || url.searchParams.get("search") || "");

      let query = supabaseAdmin
        .from("advertisers")
        .select("*, wallet:advertiser_wallets(*)", { count: "exact" });

      if (["active", "suspended", "pending_review"].includes(statusFilter)) {
        query = query.eq("status", statusFilter);
      }
      if (cleanSearch) {
        const filters = [`username.ilike.%${cleanSearch}%`, `first_name.ilike.%${cleanSearch}%`];
        if (/^\d+$/.test(cleanSearch)) {
          filters.push(`telegram_id.eq.${cleanSearch}`);
        }
        query = query.or(filters.join(","));
      }

      const { data: advertisers, count, error } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;
      return successResponse({ advertisers: advertisers || [], total: count || 0, page, limit }, 200, req);
    }

    if (action === "get_advertiser_details") {
      await verifyAdminRequest(req, "manage_users");
      const advertiserId = body.advertiserId || url.searchParams.get("advertiserId");
      if (!advertiserId || !isValidUuid(advertiserId)) {
        throw new AppError("Valid advertiserId is required.", 400, "INVALID_ADVERTISER_ID");
      }

      const [
        { data: advertiser, error: advErr },
        { data: wallet },
        { data: ledger },
        { data: invoices },
        { data: campaigns, error: campErr },
        { data: notifications },
        { data: referralCommissions },
        notesRes,
      ] = await Promise.all([
        supabaseAdmin.from("advertisers").select("*").eq("id", advertiserId).maybeSingle(),
        supabaseAdmin.from("advertiser_wallets").select("*").eq("advertiser_id", advertiserId).maybeSingle(),
        supabaseAdmin
          .from("advertiser_wallet_ledger")
          .select("*")
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabaseAdmin
          .from("deposit_invoices")
          .select("*")
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("advertiser_campaigns")
          .select("*")
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("advertiser_notifications")
          .select("*")
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("advertiser_referral_commissions")
          .select("*")
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("admin_notes")
          .select("*")
          .eq("target_type", "advertiser")
          .eq("target_id", advertiserId)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

      if (advErr) throw advErr;
      if (campErr) throw campErr;
      if (!advertiser) throw new AppError("Advertiser not found.", 404, "ADVERTISER_NOT_FOUND");

      const detailTaskIds = Array.from(
        new Set((campaigns || []).map((c: any) => String(c?.task_id || "")).filter((id: string) => isValidUuid(id)))
      );
      const detailTaskMap = new Map<string, any>();

      const [tasksRes, linkedWorkerRes, reviewsRes] = await Promise.all([
        detailTaskIds.length > 0
          ? supabaseAdmin
              .from("tasks")
              .select("id, title, current_completions, max_completions, status")
              .in("id", detailTaskIds)
          : Promise.resolve({ data: [] as any[] }),
        advertiser.telegram_id
          ? supabaseAdmin
              .from("users")
              .select("id, telegram_id, username, first_name, status, wallet_balance, total_earned, created_at")
              .eq("telegram_id", advertiser.telegram_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        detailTaskIds.length > 0
          ? supabaseAdmin
              .from("task_reviews")
              .select("decision")
              .in("task_id", detailTaskIds)
              .eq("reviewer_type", "advertiser")
          : Promise.resolve({ data: [] as any[] }),
      ]);

      for (const t of tasksRes.data || []) {
        detailTaskMap.set(t.id, t);
      }

      let revApproved = 0;
      let revRejected = 0;
      for (const r of reviewsRes.data || []) {
        if (r.decision === "approved") revApproved += 1;
        else if (r.decision === "rejected") revRejected += 1;
      }
      const totalRev = revApproved + revRejected;
      const reviewStats = {
        approved: revApproved,
        rejected: revRejected,
        total: totalRev,
        rejectionRatePercent: totalRev > 0 ? Math.round((revRejected / totalRev) * 1000) / 10 : 0,
      };

      const rawAdvNotes = notesRes.error ? [] : notesRes.data || [];
      const advNoteAuthorIds = Array.from(
        new Set(rawAdvNotes.map((n: any) => String(n.created_by || "")).filter((id: string) => isValidUuid(id)))
      );
      const advAuthorEmailMap = new Map<string, string>();
      if (advNoteAuthorIds.length > 0) {
        const { data: noteAdmins } = await supabaseAdmin
          .from("admin_users")
          .select("id, email")
          .in("id", advNoteAuthorIds);
        for (const na of noteAdmins || []) {
          advAuthorEmailMap.set(na.id, na.email);
        }
      }
      const adminNotes = rawAdvNotes.map((n: any) => ({
        ...n,
        author_email: n.created_by ? advAuthorEmailMap.get(n.created_by) ?? null : null,
      }));

      const enrichedDetailCampaigns = (campaigns || []).map((c: any) => ({
        ...c,
        task: c?.task_id ? detailTaskMap.get(c.task_id) ?? null : null,
      }));

      return successResponse(
        {
          advertiser,
          wallet: wallet || null,
          ledger: ledger || [],
          invoices: invoices || [],
          campaigns: enrichedDetailCampaigns,
          notifications: notifications || [],
          referralCommissions: referralCommissions || [],
          adminNotes,
          linkedWorker: linkedWorkerRes.data || null,
          reviewStats,
        },
        200,
        req
      );
    }

    if (action === "update_advertiser_status") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const { advertiserId, status, reason } = body;
      if (!advertiserId || !isValidUuid(advertiserId)) {
        throw new AppError("Valid advertiserId required.", 400, "INVALID_ADVERTISER_ID");
      }
      if (!["active", "suspended", "pending_review"].includes(status)) {
        throw new AppError("Invalid advertiser status.", 400, "INVALID_STATUS");
      }

      const cleanReason = sanitizeString(reason || "", 250);
      const { data: updated, error } = await supabaseAdmin
        .from("advertisers")
        .update({
          status,
          suspicion_note: cleanReason || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", advertiserId)
        .select()
        .single();

      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: `advertiser_status_${status}`,
        targetType: "advertiser",
        targetId: advertiserId,
        details: { status, reason: cleanReason },
        ipAddress: clientIp,
      });

      return successResponse({ advertiser: updated }, 200, req);
    }

    if (action === "get_advertiser_campaigns") {
      await verifyAdminRequest(req, "manage_tasks");
      const status = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      let query = supabaseAdmin
        .from("advertiser_campaigns")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (["active", "paused", "completed", "cancelled", "flagged", "suspended"].includes(status)) {
        query = query.eq("status", status);
      }

      const { data: rawCampaigns, error } = await query;
      if (error) throw error;

      const campaignList = rawCampaigns || [];
      const advIds = Array.from(
        new Set(campaignList.map((c: any) => String(c?.advertiser_id || "")).filter((id: string) => isValidUuid(id)))
      );
      const taskIds = Array.from(
        new Set(campaignList.map((c: any) => String(c?.task_id || "")).filter((id: string) => isValidUuid(id)))
      );
      const campaignIds = Array.from(
        new Set(campaignList.map((c: any) => String(c?.id || "")).filter((id: string) => isValidUuid(id)))
      );

      const [advRes, taskRes, refRes] = await Promise.all([
        advIds.length > 0
          ? supabaseAdmin.from("advertisers").select("*").in("id", advIds)
          : Promise.resolve({ data: [] as any[], error: null }),
        taskIds.length > 0
          ? supabaseAdmin
              .from("tasks")
              .select("id, title, current_completions, max_completions, status")
              .in("id", taskIds)
          : Promise.resolve({ data: [] as any[], error: null }),
        campaignIds.length > 0
          ? supabaseAdmin
              .from("advertiser_referral_commissions")
              .select("id, campaign_id, referrer_user_id, commission_rate, commission_amount, payvora_net_revenue, reversed_amount, status, released_at, reversed_at")
              .in("campaign_id", campaignIds)
          : Promise.resolve({ data: [] as any[], error: null }),
      ]);

      if (advRes.error) {
        console.warn("[ADMIN_CAMPAIGNS_ADV_LOOKUP_WARN]", advRes.error.message || advRes.error);
      }
      if (taskRes.error) {
        console.warn("[ADMIN_CAMPAIGNS_TASK_LOOKUP_WARN]", taskRes.error.message || taskRes.error);
      }
      if (refRes.error) {
        console.warn("[ADMIN_CAMPAIGNS_REF_LOOKUP_WARN]", refRes.error.message || refRes.error);
      }

      const advMap = new Map<string, any>();
      for (const a of advRes.data || []) {
        advMap.set(a.id, {
          id: a.id,
          telegram_id: a.telegram_id ?? null,
          username: a.username ?? null,
          first_name: a.first_name ?? null,
          status: a.status ?? "active",
          referred_by_user_id: a.referred_by_user_id ?? null,
        });
      }

      const taskMap = new Map<string, any>();
      for (const t of taskRes.data || []) {
        taskMap.set(t.id, t);
      }

      const refMap = new Map<string, any>();
      for (const rc of refRes.data || []) {
        refMap.set(rc.campaign_id, rc);
      }

      const campaigns = campaignList.map((c: any) => ({
        ...c,
        advertiser: c?.advertiser_id ? advMap.get(c.advertiser_id) ?? null : null,
        task: c?.task_id ? taskMap.get(c.task_id) ?? null : null,
        referral_commission: c?.id ? refMap.get(c.id) ?? null : null,
      }));

      return successResponse({ campaigns }, 200, req);
    }

    if (action === "update_advertiser_campaign_status") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const { campaignId, status, reason } = body;
      if (!campaignId || !isValidUuid(campaignId)) {
        throw new AppError("Valid campaignId required.", 400, "INVALID_CAMPAIGN_ID");
      }
      if (!["active", "paused", "cancelled", "suspended"].includes(status)) {
        throw new AppError("Invalid campaign status.", 400, "INVALID_STATUS");
      }

      const cleanReason = sanitizeString(reason || "", 250);
      const { data: rpcRes, error } = await supabaseAdmin.rpc("update_advertiser_campaign_status_atomic", {
        p_campaign_id: campaignId,
        p_actor_type: "admin",
        p_actor_id: admin.id,
        p_new_status: status,
        p_reason: cleanReason || `Admin action by ${admin.email}`,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Campaign update failed.", 400, rpcRes?.code || "CAMPAIGN_UPDATE_FAILED");
      }

      const { data: campInfo } = await supabaseAdmin
        .from("advertiser_campaigns")
        .select("title, advertiser_id, advertiser:advertisers(telegram_id)")
        .eq("id", campaignId)
        .maybeSingle();

      const advObj = campInfo ? (Array.isArray(campInfo.advertiser) ? campInfo.advertiser[0] : campInfo.advertiser) : null;
      if (advObj?.telegram_id) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: Number(advObj.telegram_id),
          advertiserId: campInfo.advertiser_id,
          eventKey: `admin_campaign_${status}`,
          referenceId: campaignId,
          text: [
            `🛡 <b>Campaign Status Updated by Administration</b>`,
            "",
            `📢 Campaign: <b>${escapeHtml(campInfo?.title || "Campaign")}</b>`,
            `📊 New Status: <b>${escapeHtml(status.toUpperCase())}</b>`,
            Number(rpcRes.refunded_amount || 0) > 0
              ? `↩️ Refunded to Available Balance: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.refunded_amount))}</b>`
              : "",
            cleanReason ? `📝 Note: ${escapeHtml(cleanReason)}` : "",
          ].filter(Boolean).join("\n"),
        });
      }

      return successResponse(rpcRes, 200, req);
    }

    if (action === "get_advertiser_deposits") {
      await verifyAdminRequest(req, "view_transactions");
      const status = sanitizeString(body.status || url.searchParams.get("status") || "all", 32).toLowerCase();
      const provider = sanitizeString(body.provider || url.searchParams.get("provider") || "all", 24).toLowerCase();

      let invQuery = supabaseAdmin
        .from("deposit_invoices")
        .select("*, advertiser:advertisers(id, telegram_id, username, first_name)")
        .order("created_at", { ascending: false })
        .limit(60);

      if (status !== "all") invQuery = invQuery.eq("status", status);
      if (["nowpayments", "faucetpay"].includes(provider)) invQuery = invQuery.eq("provider", provider);

      const [{ data: invoices, error: invErr }, { data: reconciliations, error: recErr }] = await Promise.all([
        invQuery,
        supabaseAdmin
          .from("payment_reconciliation_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(40),
      ]);

      if (invErr) throw invErr;
      if (recErr) throw recErr;
      return successResponse({ invoices: invoices || [], reconciliations: reconciliations || [] }, 200, req);
    }

    if (action === "get_advertiser_submissions") {
      await verifyAdminRequest(req, "review_submissions");
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const taskIdFilter = body.taskId || url.searchParams.get("taskId");
      const advertiserIdFilter = body.advertiserId || url.searchParams.get("advertiserId");
      const slaOverdueOnly = body.slaOverdueOnly === true || url.searchParams.get("slaOverdueOnly") === "true";
      const page = Math.max(1, parseInt(body.page || url.searchParams.get("page") || "1"));
      const limit = Math.min(100, Math.max(1, parseInt(body.limit || url.searchParams.get("limit") || "50")));
      const offset = (page - 1) * limit;

      let advTasksQuery = supabaseAdmin.from("tasks").select("id").eq("source_type", "advertiser");
      if (taskIdFilter && isValidUuid(String(taskIdFilter))) {
        advTasksQuery = advTasksQuery.eq("id", taskIdFilter);
      }
      if (advertiserIdFilter && isValidUuid(String(advertiserIdFilter))) {
        advTasksQuery = advTasksQuery.eq("advertiser_id", advertiserIdFilter);
      }

      const [advCfg, { data: advTasks }] = await Promise.all([
        loadAdvertiserRuntimeConfig(supabaseAdmin),
        advTasksQuery,
      ]);

      const slaHours = advCfg.sla_auto_approve_hours || 72;
      const taskIds = (advTasks || []).map((t: any) => t.id);
      if (taskIds.length === 0) {
        return successResponse({ submissions: [], reviews: [], slaHours, total: 0, page, limit }, 200, req);
      }

      let subQuery = supabaseAdmin
        .from("submissions")
        .select("*, task:tasks(id, title, reward, source_type, advertiser_id)", { count: "exact" })
        .in("task_id", taskIds);

      if (["pending", "approved", "rejected"].includes(statusFilter)) {
        subQuery = subQuery.eq("status", statusFilter);
      }
      if (slaOverdueOnly) {
        const cutoffIso = new Date(Date.now() - slaHours * 3600 * 1000).toISOString();
        subQuery = subQuery.eq("status", "pending").lte("submitted_at", cutoffIso);
      }

      const [{ data: submissions, count, error: subErr }, { data: reviews, error: revErr }] = await Promise.all([
        subQuery.order("submitted_at", { ascending: false }).range(offset, offset + limit - 1),
        supabaseAdmin
          .from("task_reviews")
          .select("*")
          .in("reviewer_type", ["advertiser", "system_sla", "admin"])
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      if (subErr) throw subErr;
      if (revErr) throw revErr;

      const [enrichedSubmissions, hashCounts] = await Promise.all([
        attachUsersToSubmissions(supabaseAdmin, submissions || []),
        attachDuplicateProofCounts(supabaseAdmin, submissions || []),
      ]);
      const nowMs = Date.now();

      const signedSubmissions = await Promise.all(
        enrichedSubmissions.map(async (sub: any) => {
          const normHash = typeof sub?.proof_hash === "string" ? sub.proof_hash.trim().toLowerCase() : null;
          const dupCount = normHash ? hashCounts.get(normHash) || 1 : 0;
          const submittedMs = sub?.submitted_at ? new Date(sub.submitted_at).getTime() : nowMs;
          const hoursPending = sub?.status === "pending" ? Math.max(0, Math.round(((nowMs - submittedMs) / 3600000) * 10) / 10) : 0;
          const slaRemainingHours = sub?.status === "pending" ? Math.max(0, Math.round((slaHours - hoursPending) * 10) / 10) : 0;

          const base = {
            ...sub,
            proof_hash: normHash,
            duplicate_hash_count: dupCount,
            is_duplicate_proof: dupCount > 1,
            hours_pending: hoursPending,
            sla_remaining_hours: slaRemainingHours,
            sla_overdue: sub?.status === "pending" && hoursPending >= slaHours,
          };

          const objectPath = extractProofObjectPath(sub?.proof_text);
          if (!objectPath) return base;
          const { data: signedData } = await supabaseAdmin.storage.from("proofs").createSignedUrl(objectPath, 3600);
          return signedData?.signedUrl
            ? { ...base, proof_signed_url: signedData.signedUrl, proof_object_path: objectPath }
            : base;
        })
      );

      return successResponse({ submissions: signedSubmissions, reviews: reviews || [], slaHours, total: count || 0, page, limit }, 200, req);
    }

    if (action === "get_payment_webhook_logs") {
      await verifyAdminRequest(req, "view_audit_logs");
      const { data: logs, error } = await supabaseAdmin
        .from("webhook_logs")
        .select("id, provider, endpoint, signature_valid, verification_error, http_status, payload_hash, ip_address, created_at")
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      return successResponse({ webhookLogs: logs || [] }, 200, req);
    }

    if (action === "get_advertiser_analytics") {
      await verifyAdminRequest(req, "view_dashboard");
      const [
        { count: totalAdvertisers },
        { count: activeCampaigns },
        { count: unresolvedDiscrepancies },
        { data: wallets },
        { data: econData },
      ] = await Promise.all([
        supabaseAdmin.from("advertisers").select("*", { count: "exact", head: true }),
        supabaseAdmin.from("advertiser_campaigns").select("*", { count: "exact", head: true }).eq("status", "active"),
        supabaseAdmin.from("payment_reconciliation_logs").select("*", { count: "exact", head: true }).eq("resolved", false),
        supabaseAdmin.from("advertiser_wallets").select("available_balance, reserved_balance, total_deposited, total_spent"),
        supabaseAdmin.rpc("get_admin_unit_economics"),
      ]);

      let totalAvailable = 0;
      let totalReserved = 0;
      let totalDeposited = 0;
      let totalSpent = 0;
      for (const w of wallets || []) {
        totalAvailable += Number(w.available_balance || 0);
        totalReserved += Number(w.reserved_balance || 0);
        totalDeposited += Number(w.total_deposited || 0);
        totalSpent += Number(w.total_spent || 0);
      }

      return successResponse(
        {
          analytics: {
            totalAdvertisers: totalAdvertisers || 0,
            activeCampaigns: activeCampaigns || 0,
            unresolvedDiscrepancies: unresolvedDiscrepancies || 0,
            stalePendingSubmissions: Number(econData?.stalePendingAdvertiserSubs || 0),
            totalAvailableUsd: Math.round(totalAvailable * 10000) / 10000,
            totalReservedUsd: Math.round(totalReserved * 10000) / 10000,
            totalDepositedUsd: Math.round(totalDeposited * 10000) / 10000,
            totalSpentUsd: Math.round(totalSpent * 10000) / 10000,
            advertiserFeeRevenueUsd: Number(econData?.advertiserFeeRevenueUsd || 0),
            advertiserFeeRefundedUsd: Number(econData?.advertiserFeeRefundedUsd || 0),
            advertiserReferralPendingUsd: Number(econData?.advertiserReferralPendingUsd || 0),
            advertiserReferralAvailableUsd: Number(econData?.advertiserReferralAvailableUsd || 0),
            advertiserReferralReversedUsd: Number(econData?.advertiserReferralReversedUsd || 0),
            advertiserReferralTotalUsd: Number(econData?.advertiserReferralTotalUsd || 0),
            advertiserNetFeeRevenueUsd: Number(econData?.advertiserNetFeeRevenueUsd || 0),
          },
        },
        200,
        req
      );
    }

    if (action === "get_advertiser_referral_analytics") {
      await verifyAdminRequest(req, "view_dashboard");
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();

      let commQuery = supabaseAdmin
        .from("advertiser_referral_commissions")
        .select("*, campaign:advertiser_campaigns(id, title, status, billing_model, worker_pool_amount, platform_fee_amount, gross_budget, created_at), advertiser:advertisers(id, telegram_id, username, first_name), referrer:users(id, telegram_id, username, first_name)")
        .order("created_at", { ascending: false })
        .limit(100);

      if (["pending", "available", "reversed"].includes(statusFilter)) {
        commQuery = commQuery.eq("status", statusFilter);
      }

      const [{ data: commissions, error: commErr }, { data: econData }] = await Promise.all([
        commQuery,
        supabaseAdmin.rpc("get_admin_unit_economics"),
      ]);
      if (commErr) throw commErr;

      return successResponse(
        {
          summary: {
            totalCommissionsUsd: Number(econData?.advertiserReferralTotalUsd || 0),
            pendingCommissionsUsd: Number(econData?.advertiserReferralPendingUsd || 0),
            availableCommissionsUsd: Number(econData?.advertiserReferralAvailableUsd || 0),
            reversedCommissionsUsd: Number(econData?.advertiserReferralReversedUsd || 0),
            grossPlatformFeeUsd: Number(econData?.advertiserFeeRevenueUsd || 0),
            payvoraNetFeeRevenueUsd: Number(econData?.advertiserNetFeeRevenueUsd || 0),
          },
          commissions: commissions || [],
        },
        200,
        req
      );
    }

    if (action === "refund_advertiser_campaign_fee") {
      const admin = await verifyAdminRequest(req, "manage_balances");
      const campaignId = body.campaignId;
      const cleanReason = sanitizeString(body.reason || "", 250);
      if (!campaignId || !isValidUuid(campaignId)) {
        throw new AppError("Valid campaignId is required.", 400, "INVALID_CAMPAIGN_ID");
      }

      let refundFeeUsd: number | null = null;
      if (body.refundFeeUsd !== undefined && body.refundFeeUsd !== null && body.refundFeeUsd !== "") {
        refundFeeUsd = validatePositiveAmount(body.refundFeeUsd, 0.0001, 10000.0, 4);
      }

      const { data: rpcRes, error } = await supabaseAdmin.rpc("admin_refund_advertiser_campaign_fee_atomic", {
        p_admin_id: admin.id,
        p_campaign_id: campaignId,
        p_refund_fee_usd: refundFeeUsd,
        p_reason: cleanReason || `Admin platform fee refund by ${admin.email}`,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Platform fee refund failed.", 400, rpcRes?.code || "FEE_REFUND_FAILED");
      }

      const { data: campInfo } = await supabaseAdmin
        .from("advertiser_campaigns")
        .select("title, advertiser_id, advertiser:advertisers(telegram_id)")
        .eq("id", campaignId)
        .maybeSingle();

      const advObj = campInfo ? (Array.isArray(campInfo.advertiser) ? campInfo.advertiser[0] : campInfo.advertiser) : null;
      if (advObj?.telegram_id) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: Number(advObj.telegram_id),
          advertiserId: campInfo.advertiser_id,
          eventKey: "admin_campaign_fee_refund",
          referenceId: campaignId,
          text: [
            "↩️ <b>Platform Fee Refund Approved</b>",
            "",
            `📢 Campaign: <b>${escapeHtml(campInfo?.title || "Campaign")}</b>`,
            `💰 Fee Refunded: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.refunded_fee_usd))}</b>`,
            `💳 Available Balance: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.available_balance))}</b>`,
            cleanReason ? `📝 Note: ${escapeHtml(cleanReason)}` : "",
          ].filter(Boolean).join("\n"),
        });
      }

      return successResponse(rpcRes, 200, req);
    }

    // ========================================================================
    // 11. 72H ADVERTISER SLA, RECONCILIATION, FRAUD RADAR, BROADCAST & HEALTH
    // ========================================================================
    if (action === "run_advertiser_sla_auto_approve") {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      const limit = typeof body.limit === "number" ? body.limit : 50;
      const slaHoursOverride = typeof body.slaHours === "number" ? body.slaHours : undefined;

      const result = await executeAdvertiserSlaAutoApprove(supabaseAdmin, {
        limit,
        slaHoursOverride,
      });

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_triggered_advertiser_sla",
        targetType: "submission",
        targetId: "batch",
        details: { slaHours: result.slaHours, processedCount: result.processedCount },
        ipAddress: clientIp,
      });

      return successResponse(result, 200, req);
    }

    if (action === "resolve_deposit_discrepancy") {
      const admin = await verifyAdminRequest(req, "manage_balances");
      const logId = body.logId ?? body.log_id;
      const policyAction = sanitizeString(body.policyAction || body.actionType || "", 32).toLowerCase();
      const cleanNote = sanitizeString(body.note || body.resolutionNote || "", 400);

      if (!logId || !isValidUuid(logId)) {
        throw new AppError("Valid reconciliation logId is required.", 400, "INVALID_LOG_ID");
      }
      if (!["credit_received", "dismiss"].includes(policyAction)) {
        throw new AppError("policyAction must be 'credit_received' or 'dismiss'.", 400, "INVALID_ACTION");
      }

      let creditAmount: number | null = null;
      if (policyAction === "credit_received" && body.creditUsd !== undefined && body.creditUsd !== null && body.creditUsd !== "") {
        creditAmount = validatePositiveAmount(body.creditUsd, 0.001, 10000.0, 4);
      }

      const { data: rpcRes, error } = await supabaseAdmin.rpc("admin_resolve_deposit_discrepancy_atomic", {
        p_admin_id: admin.id,
        p_log_id: logId,
        p_action: policyAction,
        p_credit_usd: creditAmount,
        p_note: cleanNote || null,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Failed to resolve discrepancy.", 400, rpcRes?.code || "RECONCILIATION_FAILED");
      }

      if (rpcRes.action === "credit_received" && rpcRes.telegram_id && rpcRes.advertiser_id) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: Number(rpcRes.telegram_id),
          advertiserId: rpcRes.advertiser_id,
          eventKey: "deposit_manual_reconciled",
          referenceId: rpcRes.invoice_id || logId,
          text: [
            "✅ <b>Deposit Verified &amp; Credited</b>",
            "",
            `💰 Credited Amount: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.credited_amount))}</b>`,
            `💳 Available Balance: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.available_balance))}</b>`,
            cleanNote ? `📝 Note: ${escapeHtml(cleanNote)}` : "",
          ].filter(Boolean).join("\n"),
        });
      }

      return successResponse(rpcRes, 200, req);
    }

    if (action === "get_fraud_radar") {
      await verifyAdminRequest(req, "manage_users");
      let { data: radar, error } = await supabaseAdmin.rpc("get_admin_fraud_intelligence");
      if (error && (error.code === "PGRST202" || error.code === "42883")) {
        const fallback = await supabaseAdmin.rpc("get_admin_fraud_radar");
        radar = fallback.data;
        error = fallback.error;
      }
      if (error) throw error;

      return successResponse(
        {
          sharedWallets: Array.isArray(radar?.sharedWallets) ? radar.sharedWallets : [],
          reusedProofs: Array.isArray(radar?.reusedProofs) ? radar.reusedProofs : [],
          flaggedAdvertisers: Array.isArray(radar?.flaggedAdvertisers) ? radar.flaggedAdvertisers : [],
          flaggedIpCache: Array.isArray(radar?.flaggedIpCache) ? radar.flaggedIpCache : [],
          sharedIpUsers: Array.isArray(radar?.sharedIpUsers) ? radar.sharedIpUsers : [],
          advertiserWorkerCollusion: Array.isArray(radar?.advertiserWorkerCollusion) ? radar.advertiserWorkerCollusion : [],
          highRejectionAdvertisers: Array.isArray(radar?.highRejectionAdvertisers) ? radar.highRejectionAdvertisers : [],
          suspiciousWorkers: Array.isArray(radar?.suspiciousWorkers) ? radar.suspiciousWorkers : [],
          suspiciousWorkUrls: Array.isArray(radar?.suspiciousWorkUrls) ? radar.suspiciousWorkUrls : [],
        },
        200,
        req
      );
    }

    if (action === "suspend_fraud_cluster") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const rawIds = Array.isArray(body.userIds) ? body.userIds : [];
      const validIds: string[] = Array.from(
        new Set<string>(rawIds.map((id: unknown) => String(id || "")).filter((id: string) => isValidUuid(id)))
      ).slice(0, 50);

      if (validIds.length === 0) {
        throw new AppError("Provide at least one valid userId in userIds.", 400, "INVALID_USER_IDS");
      }

      const cleanReason = sanitizeString(body.reason || "Multi-account fraud cluster enforcement", 250);
      let clusterUpdate = await supabaseAdmin
        .from("users")
        .update({
          status: "suspended",
          suspension_type: "permanent",
          suspension_reason: cleanReason,
          suspended_at: new Date().toISOString(),
          suspension_appeal_allowed: body.appealAllowed === true,
        })
        .in("id", validIds)
        .select("id");

      if (clusterUpdate.error && /column .* does not exist|could not find/i.test(String(clusterUpdate.error.message || ""))) {
        clusterUpdate = await supabaseAdmin
          .from("users")
          .update({ status: "suspended" })
          .in("id", validIds)
          .select("id");
      }

      const { data: updatedUsers, error } = clusterUpdate;

      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "fraud_cluster_suspended",
        targetType: "user",
        targetId: validIds[0],
        details: { userIds: validIds, suspendedCount: updatedUsers?.length || 0, reason: cleanReason },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          suspendedCount: updatedUsers?.length || 0,
          userIds: validIds,
        },
        200,
        req
      );
    }

    if (action === "clear_ip_risk_cache") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const ipHash = typeof body.ipHash === "string" ? body.ipHash.trim().toLowerCase() : "";
      const clearExpiredOnly = Boolean(body.clearExpiredOnly);

      if (ipHash) {
        if (!/^[a-f0-9]{16,128}$/.test(ipHash)) {
          throw new AppError("Invalid ipHash format.", 400, "INVALID_IP_HASH");
        }
        const { data: deleted, error } = await supabaseAdmin
          .from("ip_risk_cache")
          .delete()
          .eq("ip_hash", ipHash)
          .select("ip_hash");
        if (error) throw error;

        await logAuditEvent({
          actorId: admin.id,
          actorType: "admin",
          action: "ip_risk_cache_entry_cleared",
          targetType: "ip_risk_cache",
          targetId: ipHash.slice(0, 16),
          details: { deletedCount: deleted?.length || 0 },
          ipAddress: clientIp,
        });

        return successResponse({ cleared: true, deletedCount: deleted?.length || 0 }, 200, req);
      }

      let delQuery = supabaseAdmin.from("ip_risk_cache").delete();
      if (clearExpiredOnly) {
        delQuery = delQuery.lte("expires_at", new Date().toISOString());
      } else {
        delQuery = delQuery.neq("ip_hash", "");
      }
      const { data: deletedAll, error: delErr } = await delQuery.select("ip_hash");
      if (delErr) throw delErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "ip_risk_cache_cleared",
        targetType: "ip_risk_cache",
        targetId: clearExpiredOnly ? "expired" : "all",
        details: { deletedCount: deletedAll?.length || 0, clearExpiredOnly },
        ipAddress: clientIp,
      });

      return successResponse({ cleared: true, deletedCount: deletedAll?.length || 0 }, 200, req);
    }

    if (action === "get_fraud_risk_queue") {
      await verifyAdminRequest(req, "manage_users");
      const limit = Math.min(100, Math.max(5, parseInt(String(body.limit ?? url.searchParams.get("limit") ?? "50"), 10) || 50));
      const minScore = Math.min(100, Math.max(0, parseInt(String(body.minScore ?? url.searchParams.get("minScore") ?? "15"), 10) || 15));
      const includeWhitelisted = Boolean(body.includeWhitelisted ?? (url.searchParams.get("includeWhitelisted") === "true"));
      const since24hIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

      const [queueRes, vpn24hRes, autoRev24hRes, cooldownsRes, frozenRes] = await Promise.all([
        supabaseAdmin.rpc("get_admin_user_risk_queue", {
          p_limit: limit,
          p_min_score: minScore,
          p_include_whitelisted: includeWhitelisted,
        }),
        supabaseAdmin
          .from("audit_logs")
          .select("id", { count: "exact", head: true })
          .eq("action", "vpn_access_blocked")
          .gte("created_at", since24hIso),
        supabaseAdmin
          .from("audit_logs")
          .select("id", { count: "exact", head: true })
          .eq("action", "vpn_auto_escalated_review")
          .gte("created_at", since24hIso),
        supabaseAdmin
          .from("users")
          .select("id", { count: "exact", head: true })
          .gt("offer_cooldown_until", new Date().toISOString()),
        supabaseAdmin
          .from("users")
          .select("id", { count: "exact", head: true })
          .eq("withdrawals_frozen", true),
      ]);

      if (queueRes.error) throw queueRes.error;
      const items = Array.isArray(queueRes.data) ? queueRes.data : [];
      const highRiskCount = items.filter((u: any) => Number(u.risk_score || 0) >= 60).length;

      return successResponse(
        {
          users: items,
          summary: {
            vpnBlocks24h: Number(vpn24hRes.count || 0),
            autoEscalated24h: Number(autoRev24hRes.count || 0),
            activeCooldowns: Number(cooldownsRes.count || 0),
            frozenWithdrawalsUsers: Number(frozenRes.count || 0),
            highRiskUsersCount: highRiskCount,
          },
        },
        200,
        req
      );
    }

    if (action === "whitelist_user_fraud") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const userId = String(body.userId || "").trim();
      if (!isValidUuid(userId)) {
        throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      }
      const whitelisted = body.whitelisted !== false;
      const note = sanitizeString(body.note || (whitelisted ? "Marked safe by admin" : "Removed from fraud whitelist"), 250);

      const updatePayload: Record<string, unknown> = {
        fraud_whitelisted: whitelisted,
        fraud_whitelisted_at: whitelisted ? new Date().toISOString() : null,
        fraud_whitelisted_by: whitelisted ? admin.id : null,
        fraud_whitelist_note: whitelisted ? note : null,
      };
      if (whitelisted) {
        updatePayload.offer_cooldown_until = null;
        updatePayload.offer_cooldown_reason = null;
        updatePayload.withdrawals_frozen = false;
        updatePayload.withdrawals_frozen_reason = null;
      }

      const { data: updatedUser, error } = await supabaseAdmin
        .from("users")
        .update(updatePayload)
        .eq("id", userId)
        .select("id, username, fraud_whitelisted, offer_cooldown_until, withdrawals_frozen")
        .maybeSingle();
      if (error) throw error;
      if (!updatedUser) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: whitelisted ? "user_fraud_whitelisted" : "user_fraud_whitelist_removed",
        targetType: "user",
        targetId: userId,
        details: { whitelisted, note },
        ipAddress: clientIp,
      });

      return successResponse({ user: updatedUser }, 200, req);
    }

    if (action === "set_user_withdrawals_frozen") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const userId = String(body.userId || "").trim();
      if (!isValidUuid(userId)) {
        throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      }
      const frozen = body.frozen !== false;
      const reason = sanitizeString(
        body.reason || (frozen ? "Withdrawals held for security review" : "Withdrawals unfrozen by admin"),
        250
      );

      const { data: updatedUser, error } = await supabaseAdmin
        .from("users")
        .update({
          withdrawals_frozen: frozen,
          withdrawals_frozen_reason: frozen ? reason : null,
        })
        .eq("id", userId)
        .select("id, username, withdrawals_frozen, withdrawals_frozen_reason")
        .maybeSingle();
      if (error) throw error;
      if (!updatedUser) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: frozen ? "user_withdrawals_frozen" : "user_withdrawals_unfrozen",
        targetType: "user",
        targetId: userId,
        details: { frozen, reason },
        ipAddress: clientIp,
      });

      return successResponse({ user: updatedUser }, 200, req);
    }

    if (action === "clear_user_cooldown") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const userId = String(body.userId || "").trim();
      if (!isValidUuid(userId)) {
        throw new AppError("Valid userId is required.", 400, "INVALID_USER_ID");
      }

      const { data: updatedUser, error } = await supabaseAdmin
        .from("users")
        .update({
          offer_cooldown_until: null,
          offer_cooldown_reason: null,
        })
        .eq("id", userId)
        .select("id, username, offer_cooldown_until")
        .maybeSingle();
      if (error) throw error;
      if (!updatedUser) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "user_offer_cooldown_cleared",
        targetType: "user",
        targetId: userId,
        details: {},
        ipAddress: clientIp,
      });

      return successResponse({ user: updatedUser }, 200, req);
    }

    if (action === "test_telegram_admin_alert") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const cfg = await loadAntiFraudConfig(supabaseAdmin, true);
      const chatIds = resolveAdminAlertChatIds(cfg);
      if (chatIds.length === 0) {
        throw new AppError(
          "No Telegram admin chat IDs configured. Add chat IDs in Anti-Fraud Settings or set ADMIN_ALERT_CHAT_IDS secret.",
          400,
          "NO_ALERT_CHAT_IDS"
        );
      }

      const res = await notifyAdminsTelegram(
        { ...cfg, telegram_admin_alerts_enabled: true },
        {
          severity: "info",
          title: "Test Alert from Payvora Admin",
          lines: [
            `Triggered by: ${admin.email}`,
            `Recipients: ${chatIds.length}`,
            `Timestamp: ${new Date().toISOString()}`,
          ],
        }
      );

      return successResponse(
        {
          sent: res.sent,
          configured: res.configured,
          recipientCount: chatIds.length,
        },
        200,
        req
      );
    }

    if (action === "send_admin_broadcast") {
      const admin = await verifyAdminRequest(req, "manage_settings");
      const target = sanitizeString(body.target || "all_users", 32).toLowerCase();
      const title = sanitizeString(body.title || "", 140).trim();
      const message = sanitizeString(body.message || "", 500).trim();
      const sendTelegram = body.sendTelegram !== false;

      if (!["all_users", "specific_user", "all_advertisers"].includes(target)) {
        throw new AppError("target must be 'all_users', 'specific_user', or 'all_advertisers'.", 400, "INVALID_BROADCAST_TARGET");
      }
      if (title.length < 3 || message.length < 5) {
        throw new AppError("Broadcast title (min 3 chars) and message (min 5 chars) are required.", 400, "INVALID_BROADCAST_CONTENT");
      }

      let totalTargeted = 0;
      let notificationsStored = 0;
      let telegramDelivered = 0;

      if (target === "specific_user") {
        const userId = body.userId;
        if (!userId || !isValidUuid(userId)) {
          throw new AppError("Valid userId is required for specific_user target.", 400, "INVALID_USER_ID");
        }
        const res = await sendUserAlert(supabaseAdmin, {
          userId,
          category: "system",
          eventKey: "admin_broadcast",
          title,
          message,
          actionUrl: "/",
          ctaLabel: "🚀 Open Payvora",
          telegramPush: sendTelegram,
        });
        totalTargeted = 1;
        notificationsStored = res.stored ? 1 : 0;
        telegramDelivered = res.telegramSent ? 1 : 0;
      } else if (target === "all_users") {
        let { data: users, error: usersErr } = await supabaseAdmin
          .from("users")
          .select("id, telegram_id, preferred_language")
          .eq("status", "active")
          .order("last_active_at", { ascending: false })
          .limit(500);
        if (usersErr && (usersErr.code === "42703" || usersErr.code === "PGRST204")) {
          const fallbackRes = await supabaseAdmin
            .from("users")
            .select("id, telegram_id")
            .eq("status", "active")
            .order("last_active_at", { ascending: false })
            .limit(500);
          users = fallbackRes.data as any;
          usersErr = fallbackRes.error;
        }
        if (usersErr) throw usersErr;

        const targets = users || [];
        totalTargeted = targets.length;
        if (targets.length > 0) {
          const rows = targets.map((u: any) => ({
            user_id: u.id,
            category: "system",
            event_key: "admin_broadcast",
            title,
            message,
            action_url: "/",
            metadata: { broadcast_by: admin.email },
            telegram_sent: false,
          }));

          const { data: insertedRows } = await supabaseAdmin
            .from("user_notifications")
            .insert(rows)
            .select("id, user_id");
          notificationsStored = insertedRows?.length || rows.length;

          if (sendTelegram) {
            const botToken = cleanSecret("TELEGRAM_BOT_TOKEN");
            const appUrlRaw = cleanSecret("FRONTEND_URL") || "https://payvora-tan.vercel.app/";
            const baseAppUrl = appUrlRaw.startsWith("https://") ? appUrlRaw : "https://payvora-tan.vercel.app/";
            const notifByUser = new Map<string, string>();
            for (const r of insertedRows || []) notifByUser.set(r.user_id, r.id);

            if (botToken) {
              const htmlText = `📢 <b>${escapeHtml(title)}</b>\n\n${escapeHtml(message)}`;
              const deliveredIds: string[] = [];
              const pushable = targets.filter((u: any) => Number(u.telegram_id) > 0);
              for (let i = 0; i < pushable.length; i += 20) {
                const batch = pushable.slice(i, i + 20);
                await Promise.all(
                  batch.map(async (u: any) => {
                    try {
                      const userLang = typeof u.preferred_language === "string" ? u.preferred_language.trim().toLowerCase() : "";
                      let recipientUrl = baseAppUrl;
                      if (/^[a-z]{2}$/.test(userLang)) {
                        try {
                          const parsed = new URL(baseAppUrl);
                          parsed.searchParams.set("lang", userLang);
                          recipientUrl = parsed.toString();
                        } catch {
                          // fallback baseAppUrl
                        }
                      }
                      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          chat_id: u.telegram_id,
                          text: htmlText,
                          parse_mode: "HTML",
                          disable_web_page_preview: true,
                          reply_markup: {
                            inline_keyboard: [[{ text: "🚀 Open Payvora", web_app: { url: recipientUrl } }]],
                          },
                        }),
                        signal: AbortSignal.timeout(4000),
                      });
                      const json = await res.json().catch(() => null);
                      if (res.ok && json?.ok) {
                        telegramDelivered += 1;
                        const nId = notifByUser.get(u.id);
                        if (nId) deliveredIds.push(nId);
                      }
                    } catch {
                      // non-blocking per recipient
                    }
                  })
                );
              }
              if (deliveredIds.length > 0) {
                await supabaseAdmin
                  .from("user_notifications")
                  .update({ telegram_sent: true })
                  .in("id", deliveredIds);
              }
            }
          }
        }
      } else {
        const { data: advs, error: advErr } = await supabaseAdmin
          .from("advertisers")
          .select("id, telegram_id")
          .eq("status", "active")
          .order("last_active_at", { ascending: false })
          .limit(300);
        if (advErr) throw advErr;

        const advList = (advs || []).filter((a: any) => Number(a.telegram_id) > 0);
        totalTargeted = advList.length;
        const advText = `📢 <b>Payvora Advertiser Announcement</b>\n\n<b>${escapeHtml(title)}</b>\n${escapeHtml(message)}`;
        for (let i = 0; i < advList.length; i += 15) {
          const batch = advList.slice(i, i + 15);
          await Promise.all(
            batch.map(async (a: any) => {
              const res = await sendLoggedAdvertiserMessage(supabaseAdmin, {
                telegramId: Number(a.telegram_id),
                advertiserId: a.id,
                eventKey: "admin_broadcast",
                referenceId: admin.id,
                text: advText,
              });
              if (res.delivered) {
                notificationsStored += 1;
                telegramDelivered += 1;
              }
            })
          );
        }
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_broadcast_sent",
        targetType: "broadcast",
        targetId: target,
        details: { title, totalTargeted, notificationsStored, telegramDelivered, sendTelegram },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          target,
          totalTargeted,
          notificationsStored,
          telegramDelivered,
        },
        200,
        req
      );
    }

    if (action === "get_advertiser_deposit_settings") {
      await verifyAdminRequest(req, "manage_settings");
      const { data: row, error } = await supabaseAdmin
        .from("app_settings")
        .select("value, updated_at")
        .eq("key", "advertiser_config")
        .maybeSingle();
      if (error) throw error;

      const raw = (row?.value && typeof row.value === "object" ? row.value : {}) as Record<string, unknown>;
      const config = {
        platform_fee_percent: Number(raw.platform_fee_percent ?? 5.0),
        advertiser_referral_commission_percent: Number(raw.advertiser_referral_commission_percent ?? 10.0),
        min_task_reward_usd: Math.max(0.05, Number(raw.min_task_reward_usd ?? 0.05)),
        max_task_reward_usd: Math.max(0.05, Number(raw.max_task_reward_usd ?? 50.0)),
        min_task_slots: Math.max(10, Math.floor(Number(raw.min_task_slots ?? 10))),
        max_task_slots: Math.max(10, Math.floor(Number(raw.max_task_slots ?? 10000))),
        min_deposit_usd: Number(raw.min_deposit_usd ?? 5.0),
        max_deposit_usd: Number(raw.max_deposit_usd ?? 5000.0),
        sla_auto_approve_hours: Number(raw.sla_auto_approve_hours ?? 72),
        enable_nowpayments_deposit: raw.enable_nowpayments_deposit !== false,
        enable_faucetpay_deposit: raw.enable_faucetpay_deposit !== false,
        support_handle: String(raw.support_handle ?? "@PayvoraSupport"),
      };

      return successResponse(
        {
          config,
          providers: {
            nowpayments: {
              enabled: config.enable_nowpayments_deposit,
              apiKeyConfigured: Boolean(cleanSecret("NOWPAYMENTS_API_KEY")),
              ipnSecretConfigured: Boolean(cleanSecret("NOWPAYMENTS_IPN_SECRET")),
              apiUrlConfigured: Boolean(cleanSecret("NOWPAYMENTS_API_URL")),
            },
            faucetpay: {
              enabled: config.enable_faucetpay_deposit,
              merchantUsernameConfigured: Boolean(cleanSecret("FAUCETPAY_MERCHANT_USERNAME")),
              merchantApiKeyConfigured: Boolean(cleanSecret("FAUCETPAY_MERCHANT_API_KEY")),
              ipnSecretConfigured: Boolean(cleanSecret("FAUCETPAY_IPN_SECRET")),
            },
          },
          updatedAt: row?.updated_at ?? null,
        },
        200,
        req
      );
    }

    if (action === "update_advertiser_deposit_settings") {
      const admin = await verifyAdminRequest(req, "manage_settings");

      const { data: existingRow, error: readErr } = await supabaseAdmin
        .from("app_settings")
        .select("value")
        .eq("key", "advertiser_config")
        .maybeSingle();
      if (readErr) throw readErr;

      const current = (existingRow?.value && typeof existingRow.value === "object"
        ? existingRow.value
        : {}) as Record<string, unknown>;

      const rawEnableNow =
        body.enableNowpaymentsDeposit !== undefined
          ? body.enableNowpaymentsDeposit
          : body.enable_nowpayments_deposit;
      const rawEnableFp =
        body.enableFaucetpayDeposit !== undefined
          ? body.enableFaucetpayDeposit
          : body.enable_faucetpay_deposit;

      if (rawEnableNow !== undefined && typeof rawEnableNow !== "boolean") {
        throw new AppError("enableNowpaymentsDeposit must be a boolean.", 400, "INVALID_SETTING_VALUE");
      }
      if (rawEnableFp !== undefined && typeof rawEnableFp !== "boolean") {
        throw new AppError("enableFaucetpayDeposit must be a boolean.", 400, "INVALID_SETTING_VALUE");
      }

      const rawMinDeposit =
        body.minDepositUsd !== undefined ? body.minDepositUsd : body.min_deposit_usd;
      const rawMaxDeposit =
        body.maxDepositUsd !== undefined ? body.maxDepositUsd : body.max_deposit_usd;

      const nextMinDeposit =
        rawMinDeposit !== undefined
          ? Number(rawMinDeposit)
          : Number(current.min_deposit_usd ?? 5.0);
      const nextMaxDeposit =
        rawMaxDeposit !== undefined
          ? Number(rawMaxDeposit)
          : Number(current.max_deposit_usd ?? 5000.0);

      if (!Number.isFinite(nextMinDeposit) || nextMinDeposit < 0.5 || nextMinDeposit > 10000) {
        throw new AppError("minDepositUsd must be between $0.50 and $10,000.", 400, "INVALID_SETTING_VALUE");
      }
      if (!Number.isFinite(nextMaxDeposit) || nextMaxDeposit < nextMinDeposit || nextMaxDeposit > 100000) {
        throw new AppError("maxDepositUsd must be >= minDepositUsd and <= $100,000.", 400, "INVALID_SETTING_VALUE");
      }

      const updatedValue: Record<string, unknown> = {
        platform_fee_percent: 5.0,
        advertiser_referral_commission_percent: 10.0,
        max_task_reward_usd: 50.0,
        max_task_slots: 10000,
        underpayment_tolerance_percent: 1.0,
        auto_credit_overpayments: true,
        invoice_expiry_minutes: 60,
        sla_auto_approve_hours: 72,
        support_handle: "@PayvoraSupport",
        ...current,
        min_task_reward_usd: Math.max(0.05, Number(current.min_task_reward_usd ?? 0.05)),
        min_task_slots: Math.max(10, Math.floor(Number(current.min_task_slots ?? 10))),
        min_deposit_usd: Math.round(nextMinDeposit * 100) / 100,
        max_deposit_usd: Math.round(nextMaxDeposit * 100) / 100,
        enable_nowpayments_deposit:
          rawEnableNow !== undefined ? rawEnableNow : current.enable_nowpayments_deposit !== false,
        enable_faucetpay_deposit:
          rawEnableFp !== undefined ? rawEnableFp : current.enable_faucetpay_deposit !== false,
      };

      const { error: upsertErr } = await supabaseAdmin
        .from("app_settings")
        .upsert(
          {
            key: "advertiser_config",
            value: updatedValue,
            description:
              "Advertiser Telegram Bot, task budget fee, 72h SLA auto-approval, and deposit provider visibility configuration",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" }
        );
      if (upsertErr) throw upsertErr;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "advertiser_deposit_settings_updated",
        targetType: "setting",
        targetId: "advertiser_config",
        details: {
          enable_nowpayments_deposit: updatedValue.enable_nowpayments_deposit,
          enable_faucetpay_deposit: updatedValue.enable_faucetpay_deposit,
          min_deposit_usd: updatedValue.min_deposit_usd,
          max_deposit_usd: updatedValue.max_deposit_usd,
        },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          config: updatedValue,
          message: "Advertiser deposit provider settings updated.",
        },
        200,
        req
      );
    }

    if (action === "get_system_health") {
      await verifyAdminRequest(req, "manage_settings");
      const probeWebhooks = body.probeWebhooks === true || url.searchParams.get("probeWebhooks") === "true";

      const workerToken = cleanSecret("TELEGRAM_BOT_TOKEN");
      const advertiserToken = cleanSecret("ADVERTISER_BOT_TOKEN");

      const { data: advCfgRow } = await supabaseAdmin
        .from("app_settings")
        .select("value")
        .eq("key", "advertiser_config")
        .maybeSingle();
      const advCfg = (advCfgRow?.value && typeof advCfgRow.value === "object"
        ? advCfgRow.value
        : {}) as Record<string, unknown>;

      const integrations = {
        telegramWorkerBot: {
          botTokenConfigured: Boolean(workerToken),
          webhookSecretConfigured: Boolean(cleanSecret("TELEGRAM_WEBHOOK_SECRET")),
        },
        telegramAdvertiserBot: {
          botTokenConfigured: Boolean(advertiserToken),
          webhookSecretConfigured: Boolean(cleanSecret("ADVERTISER_WEBHOOK_SECRET")),
        },
        nowpayments: {
          enabled: advCfg.enable_nowpayments_deposit !== false,
          apiKeyConfigured: Boolean(cleanSecret("NOWPAYMENTS_API_KEY")),
          ipnSecretConfigured: Boolean(cleanSecret("NOWPAYMENTS_IPN_SECRET")),
          apiUrlConfigured: Boolean(cleanSecret("NOWPAYMENTS_API_URL")),
        },
        faucetpay: {
          enabled: advCfg.enable_faucetpay_deposit !== false,
          merchantUsernameConfigured: Boolean(cleanSecret("FAUCETPAY_MERCHANT_USERNAME")),
          merchantApiKeyConfigured: Boolean(cleanSecret("FAUCETPAY_MERCHANT_API_KEY")),
          ipnSecretConfigured: Boolean(cleanSecret("FAUCETPAY_IPN_SECRET")),
        },
        antiFraud: getVpnSecretsStatus(),
        securityAndCron: {
          syncCronSecretConfigured: Boolean(cleanSecret("SYNC_CRON_SECRET")),
          customJwtSecretConfigured: Boolean(cleanSecret("CUSTOM_JWT_SECRET") || cleanSecret("JWT_SECRET")),
          adminAllowedOriginsConfigured: Boolean(cleanSecret("ADMIN_ALLOWED_ORIGINS")),
        },
      };

      const webhookProbes = probeWebhooks
        ? await Promise.all([
            probeTelegramWebhookHealth(workerToken),
            probeTelegramWebhookHealth(advertiserToken),
          ])
        : null;

      return successResponse(
        {
          integrations,
          webhooks: webhookProbes
            ? {
                workerBot: webhookProbes[0],
                advertiserBot: webhookProbes[1],
              }
            : null,
          checkedAt: new Date().toISOString(),
        },
        200,
        req
      );
    }

    // ========================================================================
    // 12. SUPER CONTROLS: TIMELINE, NOTES, DISPUTES, ADVERTISER WALLET & EXPORTS
    // ========================================================================
    if (action === "adjust_advertiser_balance") {
      const admin = await verifyAdminRequest(req, "manage_balances");
      const { advertiserId, amount, type, reason, idempotencyKey } = body;

      if (!advertiserId || !isValidUuid(advertiserId)) {
        throw new AppError("Valid advertiserId is required.", 400, "INVALID_ADVERTISER_ID");
      }
      const numAmount = validatePositiveAmount(amount, 0.001, 10000.0, 4);
      const cleanReason = sanitizeString(reason || "", 250).trim();
      if (cleanReason.length < 3) {
        throw new AppError("A clear adjustment reason (min 3 chars) is required.", 400, "MISSING_REASON");
      }
      const isDeduction = type === "deduct";
      const finalAmount = isDeduction ? -numAmount : numAmount;
      const safeKey =
        typeof idempotencyKey === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)
          ? `adv_adj_${idempotencyKey}`
          : `adv_adj_${crypto.randomUUID()}_${advertiserId}`;

      const { data: rpcRes, error } = await supabaseAdmin.rpc("admin_adjust_advertiser_balance_atomic", {
        p_admin_id: admin.id,
        p_advertiser_id: advertiserId,
        p_amount: finalAmount,
        p_reason: cleanReason,
        p_idempotency_key: safeKey,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Advertiser balance adjustment failed.", 400, rpcRes?.code || "ADJUSTMENT_FAILED");
      }

      if (!rpcRes.already_processed && rpcRes.telegram_id) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: Number(rpcRes.telegram_id),
          advertiserId,
          eventKey: "admin_balance_adjusted",
          referenceId: safeKey,
          text: [
            finalAmount >= 0 ? "💰 <b>Advertiser Balance Credited</b>" : "📉 <b>Advertiser Balance Adjusted</b>",
            "",
            `Adjustment: <b>${finalAmount >= 0 ? "+" : "-"}${escapeHtml(formatMoneyWithCoins(Math.abs(finalAmount)))}</b>`,
            `Available Balance: <b>${escapeHtml(formatMoneyWithCoins(rpcRes.available_balance))}</b>`,
            `📝 Reason: ${escapeHtml(cleanReason)}`,
          ].join("\n"),
        });
      }

      return successResponse(rpcRes, 200, req);
    }

    if (action === "cascade_freeze_advertiser") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const { advertiserId, reason } = body;
      const freeze = body.freeze !== false;
      const alsoSuspendLinkedUser = Boolean(body.alsoSuspendLinkedUser);

      if (!advertiserId || !isValidUuid(advertiserId)) {
        throw new AppError("Valid advertiserId is required.", 400, "INVALID_ADVERTISER_ID");
      }
      const cleanReason = sanitizeString(reason || "", 250).trim();
      if (freeze && cleanReason.length < 3) {
        throw new AppError("A freeze reason (min 3 chars) is required.", 400, "MISSING_REASON");
      }

      const { data: rpcRes, error } = await supabaseAdmin.rpc("admin_cascade_freeze_advertiser_atomic", {
        p_admin_id: admin.id,
        p_advertiser_id: advertiserId,
        p_reason: cleanReason || (freeze ? "Admin enforcement freeze" : "Account reactivated by admin"),
        p_freeze: freeze,
        p_also_suspend_linked_user: alsoSuspendLinkedUser,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Advertiser freeze action failed.", 400, rpcRes?.code || "FREEZE_FAILED");
      }

      if (rpcRes.telegram_id) {
        await sendLoggedAdvertiserMessage(supabaseAdmin, {
          telegramId: Number(rpcRes.telegram_id),
          advertiserId,
          eventKey: freeze ? "admin_cascade_frozen" : "admin_unfrozen",
          referenceId: advertiserId,
          text: freeze
            ? [
                "⛔ <b>Advertiser Account Suspended</b>",
                "",
                `Active campaigns paused/frozen: <b>${Number(rpcRes.frozen_campaigns || 0)}</b>`,
                `📝 Reason: ${escapeHtml(cleanReason)}`,
              ].join("\n")
            : [
                "✅ <b>Advertiser Account Reactivated</b>",
                "",
                cleanReason ? `📝 Note: ${escapeHtml(cleanReason)}` : "Your advertiser account is now active again.",
              ].join("\n"),
        });
      }

      return successResponse(rpcRes, 200, req);
    }

    if (action === "override_advertiser_submission") {
      const admin = await verifyAdminRequest(req, "review_submissions");
      const { submissionId, decision, reason } = body;

      if (!submissionId || !isValidUuid(submissionId)) {
        throw new AppError("Valid submissionId is required.", 400, "INVALID_SUBMISSION_ID");
      }
      if (!["approved", "rejected"].includes(decision)) {
        throw new AppError("Decision must be 'approved' or 'rejected'.", 400, "INVALID_DECISION");
      }
      if (decision === "approved") {
        await verifyAdminRequest(req, "manage_balances");
      }
      const cleanReason = sanitizeString(reason || "", 250).trim();
      if (cleanReason.length < 3) {
        throw new AppError("A dispute resolution reason (min 3 chars) is required.", 400, "MISSING_REASON");
      }

      const { data: rpcRes, error } = await supabaseAdmin.rpc("admin_override_advertiser_submission_atomic", {
        p_admin_id: admin.id,
        p_submission_id: submissionId,
        p_decision: decision,
        p_reason: cleanReason,
      });

      if (error) throw error;
      if (!rpcRes?.success) {
        throw new AppError(rpcRes?.error || "Override failed.", 400, rpcRes?.code || "OVERRIDE_FAILED");
      }

      if (rpcRes.worker_id) {
        const rewardNum = Number(rpcRes.reward_credited || 0);
        const taskTitle = rpcRes.task_title || "Advertiser Task";
        if (decision === "approved") {
          await sendUserAlert(supabaseAdmin, {
            userId: rpcRes.worker_id,
            category: "task",
            eventKey: "task_approved",
            title: "Dispute Resolved — Task Approved!",
            message: `Admin approved your submission for "${taskTitle}" and +${formatCoinsAmount(rewardNum)} was credited to your wallet.`,
            amount: rewardNum,
            actionUrl: "/wallet",
            ctaLabel: "💰 View Wallet",
            metadata: { submission_id: submissionId, task_id: rpcRes.task_id, override: true },
          });
          await notifyReferrerOfCommission(
            supabaseAdmin,
            rpcRes.worker_id,
            rewardNum,
            `task "${taskTitle}"`,
            {
              commissionBaseAmount:
                rpcRes.payvora_profit_basis !== undefined && rpcRes.payvora_profit_basis !== null
                  ? Number(rpcRes.payvora_profit_basis)
                  : undefined,
              isPayvoraProfitBasis:
                rpcRes.payvora_profit_basis !== undefined && rpcRes.payvora_profit_basis !== null,
              creditedCommissionOverride:
                rpcRes.referral_commission !== undefined && rpcRes.referral_commission !== null
                  ? Number(rpcRes.referral_commission)
                  : undefined,
            }
          );
        } else {
          await sendUserAlert(supabaseAdmin, {
            userId: rpcRes.worker_id,
            category: "task",
            eventKey: "task_rejected",
            title: "Task Submission Declined",
            message: `Admin review declined your submission for "${taskTitle}": ${cleanReason}`,
            actionUrl: rpcRes.task_id ? `/tasks/${rpcRes.task_id}` : "/tasks",
            ctaLabel: "📋 View Tasks",
            metadata: { submission_id: submissionId, task_id: rpcRes.task_id, override: true },
          });
        }
      }

      if (rpcRes.advertiser_id) {
        const { data: advRow } = await supabaseAdmin
          .from("advertisers")
          .select("telegram_id")
          .eq("id", rpcRes.advertiser_id)
          .maybeSingle();
        if (advRow?.telegram_id) {
          await sendLoggedAdvertiserMessage(supabaseAdmin, {
            telegramId: Number(advRow.telegram_id),
            advertiserId: rpcRes.advertiser_id,
            eventKey: "admin_submission_override",
            referenceId: submissionId,
            text: [
              "⚖️ <b>Admin Submission Override</b>",
              "",
              `📋 Task: <b>${escapeHtml(rpcRes.task_title || "Task")}</b>`,
              `🆔 Submission: <code>${escapeHtml(String(submissionId).slice(0, 8))}</code>`,
              `📊 Decision: <b>${escapeHtml(String(decision).toUpperCase())}</b>`,
              `📝 Reason: ${escapeHtml(cleanReason)}`,
            ].join("\n"),
          });
        }
      }

      return successResponse(rpcRes, 200, req);
    }

    if (action === "batch_reject_submissions") {
      const admin = await verifyAdminRequest(req, "review_submissions");
      const rawIds = Array.isArray(body.submissionIds) ? body.submissionIds : [];
      const uniqueIds: string[] = Array.from(
        new Set<string>(rawIds.map((id: unknown) => String(id || "").trim()).filter((id: string) => isValidUuid(id)))
      );

      if (uniqueIds.length === 0) {
        throw new AppError("Provide at least one valid submissionId.", 400, "INVALID_SUBMISSION_IDS");
      }
      if (uniqueIds.length > 25) {
        throw new AppError("Batch rejection is capped at 25 submissions per request.", 400, "BATCH_LIMIT_EXCEEDED");
      }

      const cleanReason = sanitizeString(body.reason || body.comment || "", 250).trim();
      if (cleanReason.length < 3) {
        throw new AppError("A rejection reason (min 3 chars) is required.", 400, "MISSING_REASON");
      }

      const { data: subRows, error: fetchErr } = await supabaseAdmin
        .from("submissions")
        .select("id, user_id, task_id, status, task:tasks(title, source_type, review_owner_type)")
        .in("id", uniqueIds);
      if (fetchErr) throw fetchErr;

      const subMap = new Map<string, any>();
      for (const sr of subRows || []) subMap.set(sr.id, sr);

      const rejectedIds: string[] = [];
      const skipped: Array<{ id: string; reason: string }> = [];

      for (const subId of uniqueIds) {
        const row = subMap.get(subId);
        if (!row) {
          skipped.push({ id: subId, reason: "not_found" });
          continue;
        }
        if (row.status !== "pending") {
          skipped.push({ id: subId, reason: `status_${row.status}` });
          continue;
        }
        const taskObj = Array.isArray(row.task) ? row.task[0] : row.task;
        if (taskObj && (taskObj.source_type === "advertiser" || taskObj.review_owner_type === "advertiser")) {
          skipped.push({ id: subId, reason: "advertiser_isolated" });
          continue;
        }

        const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc("admin_review_submission", {
          p_admin_id: admin.id,
          p_submission_id: subId,
          p_decision: "rejected",
          p_comment: cleanReason,
        });

        if (rpcErr || !rpcRes?.success) {
          skipped.push({ id: subId, reason: rpcRes?.error || rpcErr?.message || "review_failed" });
          continue;
        }

        rejectedIds.push(subId);

        if (row.user_id) {
          await sendUserAlert(supabaseAdmin, {
            userId: row.user_id,
            category: "task",
            eventKey: "task_rejected",
            title: "Task Submission Declined",
            message: `Your submission for "${taskObj?.title || "Micro-Task"}" was declined: ${cleanReason}`,
            actionUrl: row.task_id ? `/tasks/${row.task_id}` : "/tasks",
            ctaLabel: "📋 View Tasks",
            metadata: { submission_id: subId, task_id: row.task_id, batch_reject: true },
          });
        }
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "batch_submissions_rejected",
        targetType: "submission",
        targetId: rejectedIds[0] || uniqueIds[0],
        details: {
          requestedCount: uniqueIds.length,
          rejectedCount: rejectedIds.length,
          skippedCount: skipped.length,
          reason: cleanReason,
          rejectedIds,
        },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          rejectedCount: rejectedIds.length,
          rejectedIds,
          skippedCount: skipped.length,
          skipped,
        },
        200,
        req
      );
    }

    if (action === "add_admin_note") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const targetType = sanitizeString(body.targetType || "", 24).toLowerCase();
      const targetId = body.targetId;
      const severity = sanitizeString(body.severity || "info", 24).toLowerCase();
      const cleanNote = sanitizeString(body.note || "", 1000).trim();

      if (!["user", "advertiser", "campaign", "submission", "withdrawal", "task"].includes(targetType)) {
        throw new AppError("Invalid note targetType.", 400, "INVALID_TARGET_TYPE");
      }
      if (!targetId || !isValidUuid(targetId)) {
        throw new AppError("Valid targetId UUID is required.", 400, "INVALID_TARGET_ID");
      }
      if (!["info", "warning", "strike", "critical"].includes(severity)) {
        throw new AppError("Invalid note severity.", 400, "INVALID_SEVERITY");
      }
      if (cleanNote.length < 2) {
        throw new AppError("Note must be at least 2 characters.", 400, "INVALID_NOTE");
      }

      const { data: createdNote, error } = await supabaseAdmin
        .from("admin_notes")
        .insert({
          target_type: targetType,
          target_id: targetId,
          severity,
          note: cleanNote,
          created_by: admin.id,
        })
        .select("*")
        .single();

      if (error) throw error;

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_note_added",
        targetType,
        targetId,
        details: { severity, noteId: createdNote.id },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          note: {
            ...createdNote,
            author_email: admin.email,
            author_name: admin.fullName || null,
          },
        },
        201,
        req
      );
    }

    if (action === "get_admin_notes") {
      await verifyAdminRequest(req, "manage_users");
      const targetType = sanitizeString(body.targetType || url.searchParams.get("targetType") || "", 24).toLowerCase();
      const targetId = body.targetId || url.searchParams.get("targetId");

      if (!["user", "advertiser", "campaign", "submission", "withdrawal", "task"].includes(targetType)) {
        throw new AppError("Invalid note targetType.", 400, "INVALID_TARGET_TYPE");
      }
      if (!targetId || !isValidUuid(targetId)) {
        throw new AppError("Valid targetId UUID is required.", 400, "INVALID_TARGET_ID");
      }

      const { data: notes, error } = await supabaseAdmin
        .from("admin_notes")
        .select("*")
        .eq("target_type", targetType)
        .eq("target_id", targetId)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;

      const authorIds = Array.from(
        new Set((notes || []).map((n: any) => String(n.created_by || "")).filter((id: string) => isValidUuid(id)))
      );
      const authorMap = new Map<string, { email: string; full_name: string | null }>();
      if (authorIds.length > 0) {
        const { data: admins } = await supabaseAdmin
          .from("admin_users")
          .select("id, email, full_name")
          .in("id", authorIds);
        for (const a of admins || []) {
          authorMap.set(a.id, { email: a.email, full_name: a.full_name || null });
        }
      }

      const enrichedNotes = (notes || []).map((n: any) => {
        const matched = n.created_by ? authorMap.get(n.created_by) : undefined;
        return {
          ...n,
          author_email: matched?.email || null,
          author_name: matched?.full_name || null,
        };
      });

      return successResponse({ notes: enrichedNotes }, 200, req);
    }

    if (action === "get_entity_timeline") {
      await verifyAdminRequest(req, "view_audit_logs");
      const targetType = sanitizeString(body.targetType || url.searchParams.get("targetType") || "", 24).toLowerCase();
      const targetId = body.targetId || url.searchParams.get("targetId");
      const rawLimit = parseInt(String(body.limit || url.searchParams.get("limit") || "60"), 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(150, Math.max(5, rawLimit)) : 60;

      if (!["user", "advertiser", "campaign", "task"].includes(targetType)) {
        throw new AppError("targetType must be user, advertiser, campaign, or task.", 400, "INVALID_TARGET_TYPE");
      }
      if (!targetId || !isValidUuid(targetId)) {
        throw new AppError("Valid targetId UUID is required.", 400, "INVALID_TARGET_ID");
      }

      const { data: timeline, error } = await supabaseAdmin.rpc("get_admin_entity_timeline", {
        p_target_type: targetType,
        p_target_id: targetId,
        p_limit: limit,
      });

      if (error) throw error;
      if (timeline && timeline.success === false) {
        throw new AppError(timeline.error || "Failed to load timeline.", 400, "TIMELINE_FAILED");
      }

      return successResponse(
        {
          targetType,
          targetId,
          events: Array.isArray(timeline?.events) ? timeline.events : [],
        },
        200,
        req
      );
    }

    if (action === "verify_user_channel_status") {
      const admin = await verifyAdminRequest(req, "manage_users");
      const userId = body.userId || url.searchParams.get("userId");

      if (!userId || !isValidUuid(userId)) {
        throw new AppError("Valid userId UUID is required.", 400, "INVALID_USER_ID");
      }

      const { data: userRow, error: userErr } = await supabaseAdmin
        .from("users")
        .select("id, telegram_id, username, first_name, channel_joined")
        .eq("id", userId)
        .maybeSingle();

      if (userErr) throw userErr;
      if (!userRow) throw new AppError("User not found.", 404, "USER_NOT_FOUND");

      const botToken = cleanSecret("TELEGRAM_BOT_TOKEN");
      if (!botToken) {
        throw new AppError("TELEGRAM_BOT_TOKEN is not configured on the server.", 500, "BOT_TOKEN_MISSING");
      }

      const tgId = Number(userRow.telegram_id);
      if (!Number.isFinite(tgId) || tgId <= 0) {
        throw new AppError("User does not have a valid Telegram ID.", 400, "INVALID_TELEGRAM_ID");
      }

      const requiredChannel = await checkTelegramChannelMembership(botToken, tgId);

      const { data: joinSubs } = await supabaseAdmin
        .from("submissions")
        .select("id, status, submitted_at, task:tasks(id, title, verification_type, verification_chat_id, target_url)")
        .eq("user_id", userId)
        .eq("status", "approved")
        .order("submitted_at", { ascending: false })
        .limit(20);

      const autoJoinTasks = (joinSubs || []).filter((s: any) => {
        const t = Array.isArray(s.task) ? s.task[0] : s.task;
        return t?.verification_type === "auto_telegram_join" && t?.verification_chat_id;
      }).slice(0, 8);

      const taskChannels = await Promise.all(
        autoJoinTasks.map(async (s: any) => {
          const t = Array.isArray(s.task) ? s.task[0] : s.task;
          const check = await checkTelegramChannelMembership(
            botToken,
            tgId,
            t.verification_chat_id,
            t.target_url
          );
          return {
            submissionId: s.id,
            taskId: t.id,
            taskTitle: t.title,
            chatId: t.verification_chat_id,
            submittedAt: s.submitted_at,
            ...check,
          };
        })
      );

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_verified_user_channel_status",
        targetType: "user",
        targetId: userId,
        details: {
          requiredChannelMember: requiredChannel.isMember,
          checkedTaskChannels: taskChannels.length,
        },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          userId: userRow.id,
          telegramId: tgId,
          requiredChannel,
          taskChannels,
          checkedAt: new Date().toISOString(),
        },
        200,
        req
      );
    }

    if (action === "export_admin_report") {
      const reportType = sanitizeString(body.reportType || url.searchParams.get("reportType") || "", 40).toLowerCase();
      if (!["withdrawals", "transactions", "advertiser_ledger", "audit_logs", "fraud_intelligence"].includes(reportType)) {
        throw new AppError(
          "reportType must be withdrawals, transactions, advertiser_ledger, audit_logs, or fraud_intelligence.",
          400,
          "INVALID_REPORT_TYPE"
        );
      }

      const requiredPerm =
        reportType === "audit_logs"
          ? "view_audit_logs"
          : reportType === "fraud_intelligence"
          ? "manage_users"
          : "view_transactions";
      const admin = await verifyAdminRequest(req, requiredPerm);

      const rawLimit = parseInt(String(body.limit || url.searchParams.get("limit") || "250"), 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(500, Math.max(1, rawLimit)) : 250;
      const statusFilter = sanitizeString(body.status || url.searchParams.get("status") || "all", 24).toLowerCase();
      const dateFrom = validateIsoDateFilter(body.dateFrom ?? url.searchParams.get("dateFrom"), "dateFrom");
      const dateTo = validateIsoDateFilter(body.dateTo ?? url.searchParams.get("dateTo"), "dateTo");

      let rows: any[] = [];
      let intelligence: any = null;

      if (reportType === "withdrawals") {
        let q = supabaseAdmin
          .from("withdrawals")
          .select("id, user_id, amount, method, wallet_address, status, tx_hash, admin_note, requested_at, processed_at, user:users(telegram_id, username, first_name)")
          .order("requested_at", { ascending: false })
          .limit(limit);
        if (statusFilter !== "all") q = q.eq("status", statusFilter);
        if (dateFrom) q = q.gte("requested_at", dateFrom);
        if (dateTo) q = q.lte("requested_at", dateTo);
        const { data, error } = await q;
        if (error) throw error;
        rows = data || [];
      } else if (reportType === "transactions") {
        let q = supabaseAdmin
          .from("transactions")
          .select("id, user_id, amount, type, status, balance_before, balance_after, description, reference_id, created_at, user:users(telegram_id, username, first_name)")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (statusFilter !== "all") q = q.eq("status", statusFilter);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo) q = q.lte("created_at", dateTo);
        const { data, error } = await q;
        if (error) throw error;
        rows = data || [];
      } else if (reportType === "advertiser_ledger") {
        let q = supabaseAdmin
          .from("advertiser_wallet_ledger")
          .select("id, advertiser_id, entry_type, amount, balance_before, balance_after, reserved_before, reserved_after, reference_type, reference_id, description, created_at, advertiser:advertisers(telegram_id, username, first_name)")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (statusFilter !== "all") q = q.eq("entry_type", statusFilter);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo) q = q.lte("created_at", dateTo);
        const { data, error } = await q;
        if (error) throw error;
        rows = data || [];
      } else if (reportType === "audit_logs") {
        let q = supabaseAdmin
          .from("audit_logs")
          .select("id, actor_id, actor_type, action, target_type, target_id, details, ip_address, created_at")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo) q = q.lte("created_at", dateTo);
        const { data, error } = await q;
        if (error) throw error;
        rows = data || [];
      } else if (reportType === "fraud_intelligence") {
        let { data: radar, error } = await supabaseAdmin.rpc("get_admin_fraud_intelligence");
        if (error && (error.code === "PGRST202" || error.code === "42883")) {
          const fallback = await supabaseAdmin.rpc("get_admin_fraud_radar");
          radar = fallback.data;
          error = fallback.error;
        }
        if (error) throw error;
        intelligence = radar || {};
      }

      await logAuditEvent({
        actorId: admin.id,
        actorType: "admin",
        action: "admin_report_exported",
        targetType: "report",
        targetId: reportType,
        details: { reportType, statusFilter, limit, rowCount: rows.length },
        ipAddress: clientIp,
      });

      return successResponse(
        {
          reportType,
          exportedAt: new Date().toISOString(),
          count: rows.length,
          rows,
          intelligence,
        },
        200,
        req
      );
    }

    throw new AppError(`Unknown admin action: '${action}'`, 404, "UNKNOWN_ACTION");

  } catch (err) {
    return errorResponse(err, req);
  }
});
