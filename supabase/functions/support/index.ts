// supabase/functions/support/index.ts
// Authenticated user Help & Support submission endpoint (also supports strictly-scoped appeals from restricted accounts).
// Messages are stored privately in `support_messages` and readable ONLY by Payvora admins.

import { handleCors } from "../_shared/cors.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { verifyUserRequest, verifySuspendedSupportRequest, type VerifiedUser } from "../_shared/auth.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { sanitizeString } from "../_shared/validation.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";

const ALLOWED_CATEGORIES = new Set([
  "general",
  "tasks",
  "offers",
  "withdrawal",
  "account",
  "bug",
]);

async function authenticateSupportCaller(req: Request): Promise<VerifiedUser> {
  try {
    return await verifyUserRequest(req);
  } catch (primaryErr) {
    try {
      return await verifySuspendedSupportRequest(req);
    } catch {
      throw primaryErr;
    }
  }
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== "POST" && req.method !== "GET") {
    return errorResponse(new AppError("Method not allowed", 405, "METHOD_NOT_ALLOWED"), req);
  }

  try {
    const user = await authenticateSupportCaller(req);
    const supabaseAdmin = getSupabaseAdmin();
    const clientIp = getClientIp(req);

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const isListRequest = req.method === "GET" || body?.action === "list";

    // Distributed anti-spam rate limiting (IP applies to both reads and writes)
    const ipLimit = await checkDistributedRateLimit(supabaseAdmin, `support_ip_${clientIp}`, 60, 60);
    if (!ipLimit.allowed) {
      throw new AppError("Too many requests from this IP. Please wait a minute.", 429, "RATE_LIMIT_EXCEEDED");
    }

    if (isListRequest) {
      const listUserLimit = await checkDistributedRateLimit(supabaseAdmin, `support_list_${user.id}`, 30, 60);
      if (!listUserLimit.allowed) {
        throw new AppError("Too many support ticket refreshes. Please wait a moment.", 429, "RATE_LIMIT_EXCEEDED");
      }
      const { data: rows, error: listErr } = await supabaseAdmin
        .from("support_messages")
        .select("id, category, subject, message, status, admin_reply, replied_at, created_at, updated_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (listErr) {
        console.error("[SUPPORT_LIST_ERROR]", listErr);
        throw new AppError("Unable to load support tickets right now.", 500, "SUPPORT_LIST_FAILED");
      }

      const tickets = (rows || []).map((row: any) => ({
        id: row.id,
        reference: `SUP-${String(row.id || "").slice(0, 8).toUpperCase()}`,
        category: row.category,
        subject: row.subject,
        message: row.message,
        status: row.status,
        admin_reply: row.admin_reply || null,
        replied_at: row.replied_at || null,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }));

      return successResponse(
        {
          tickets,
          ...(user.isSuspendedSupport
            ? {
                suspension: {
                  status: user.status || "suspended",
                  suspension_type: user.suspensionType || "permanent",
                  reason: user.suspensionReason || "Policy Violation",
                  notes: user.suspensionNotes || null,
                  case_id: user.suspensionCaseId || null,
                  suspended_at: user.suspendedAt || null,
                  suspended_until: user.suspendedUntil || null,
                  appeal_allowed: user.suspensionAppealAllowed !== false,
                },
              }
            : {}),
        },
        200,
        req
      );
    }

    if (user.isSuspendedSupport && user.suspensionAppealAllowed === false) {
      throw new AppError(
        "Appeals are closed for this permanent enforcement decision.",
        403,
        "APPEAL_NOT_ALLOWED"
      );
    }

    // Per-user anti-spam write rate limiting
    const userLimit = await checkDistributedRateLimit(supabaseAdmin, `support_user_${user.id}`, 5, 600);
    if (!userLimit.allowed) {
      throw new AppError(
        "You have sent several support messages recently. Please wait a few minutes before sending another.",
        429,
        "SUPPORT_RATE_LIMIT"
      );
    }

    const rawCategory = user.isSuspendedSupport
      ? "account"
      : sanitizeString(body.category || "general", 24).toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "general";

    const rawSubject = sanitizeString(body.subject || "", 120).trim();
    const casePrefix =
      user.isSuspendedSupport && user.suspensionCaseId && !rawSubject.includes(user.suspensionCaseId)
        ? `[${user.suspensionCaseId}] `
        : "";
    const subject = `${casePrefix}${rawSubject}`.slice(0, 120).trim();
    const message = sanitizeString(body.message || "", 2000).trim();

    if (subject.length < 3 || subject.length > 120) {
      throw new AppError("Subject must be between 3 and 120 characters.", 400, "INVALID_SUBJECT");
    }

    if (message.length < 5 || message.length > 2000) {
      throw new AppError("Message must be between 5 and 2000 characters.", 400, "INVALID_MESSAGE");
    }

    const insertPayload: Record<string, unknown> = {
      user_id: user.id,
      category,
      subject,
      message,
      status: "open",
      ...(user.suspensionCaseId ? { case_id: user.suspensionCaseId } : {}),
    };

    let insertRes = await supabaseAdmin
      .from("support_messages")
      .insert(insertPayload)
      .select("id, status, created_at")
      .single();

    if (insertRes.error && /case_id/i.test(String(insertRes.error.message || ""))) {
      const { case_id: _omitCaseId, ...fallbackInsert } = insertPayload;
      insertRes = await supabaseAdmin
        .from("support_messages")
        .insert(fallbackInsert)
        .select("id, status, created_at")
        .single();
    }

    const inserted = insertRes.data;
    if (insertRes.error || !inserted) {
      console.error("[SUPPORT_INSERT_ERROR]", insertRes.error);
      throw new AppError("Unable to deliver your message right now. Please try again.", 500, "SUPPORT_SAVE_FAILED");
    }

    await logAuditEvent({
      actorId: user.id,
      actorType: "user",
      action: user.isSuspendedSupport ? "suspension_appeal_sent" : "support_message_sent",
      targetType: "support_message",
      targetId: inserted.id,
      details: {
        category,
        caseId: user.suspensionCaseId || undefined,
      },
      ipAddress: clientIp,
    });

    const reference = `SUP-${inserted.id.slice(0, 8).toUpperCase()}`;

    return successResponse(
      {
        ticketId: inserted.id,
        reference,
        caseId: user.suspensionCaseId || null,
        status: inserted.status,
        createdAt: inserted.created_at,
        message: "Your message has been delivered privately to Payvora Admin Support.",
      },
      201,
      req
    );
  } catch (err) {
    return errorResponse(err, req);
  }
});
