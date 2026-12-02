// supabase/functions/support/index.ts
// Authenticated user Help & Support submission endpoint.
// Messages are stored privately in `support_messages` and readable ONLY by Payvora admins.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors } from "../_shared/cors.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { verifyUserRequest } from "../_shared/auth.ts";
import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { sanitizeString } from "../_shared/validation.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";

const ALLOWED_CATEGORIES = new Set([
  "general",
  "tasks",
  "offers",
  "withdrawal",
  "account",
  "bug",
]);

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) {
    throw new AppError("Server configuration missing database credentials", 500, "CONFIG_ERROR");
  }
  return createClient(url, key);
}

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== "POST" && req.method !== "GET") {
    return errorResponse(new AppError("Method not allowed", 405, "METHOD_NOT_ALLOWED"), req);
  }

  try {
    const user = await verifyUserRequest(req);
    const supabaseAdmin = getSupabaseAdmin();
    const clientIp = getClientIp(req);

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const isListRequest = req.method === "GET" || body?.action === "list";

    if (isListRequest) {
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

      return successResponse({ tickets }, 200, req);
    }

    // Distributed anti-spam rate limiting (IP + per-user window)
    const ipLimit = await checkDistributedRateLimit(supabaseAdmin, `support_ip_${clientIp}`, 15, 60);
    if (!ipLimit.allowed) {
      throw new AppError("Too many requests from this IP. Please wait a minute.", 429, "RATE_LIMIT_EXCEEDED");
    }

    const userLimit = await checkDistributedRateLimit(supabaseAdmin, `support_user_${user.id}`, 5, 600);
    if (!userLimit.allowed) {
      throw new AppError(
        "You have sent several support messages recently. Please wait a few minutes before sending another.",
        429,
        "SUPPORT_RATE_LIMIT"
      );
    }

    const rawCategory = sanitizeString(body.category || "general", 24).toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "general";

    const subject = sanitizeString(body.subject || "", 120).trim();
    const message = sanitizeString(body.message || "", 2000).trim();

    if (subject.length < 3 || subject.length > 120) {
      throw new AppError("Subject must be between 3 and 120 characters.", 400, "INVALID_SUBJECT");
    }

    if (message.length < 5 || message.length > 2000) {
      throw new AppError("Message must be between 5 and 2000 characters.", 400, "INVALID_MESSAGE");
    }

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("support_messages")
      .insert({
        user_id: user.id,
        category,
        subject,
        message,
        status: "open",
      })
      .select("id, status, created_at")
      .single();

    if (insertErr || !inserted) {
      console.error("[SUPPORT_INSERT_ERROR]", insertErr);
      throw new AppError("Unable to deliver your message right now. Please try again.", 500, "SUPPORT_SAVE_FAILED");
    }

    await logAuditEvent({
      actorId: user.id,
      actorType: "user",
      action: "support_message_sent",
      targetType: "support_message",
      targetId: inserted.id,
      details: { category },
      ipAddress: clientIp,
    });

    const reference = `SUP-${inserted.id.slice(0, 8).toUpperCase()}`;

    return successResponse(
      {
        ticketId: inserted.id,
        reference,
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
