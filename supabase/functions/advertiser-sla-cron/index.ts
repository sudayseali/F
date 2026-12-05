// supabase/functions/advertiser-sla-cron/index.ts
// Scheduled Runner & Manual Admin Trigger for 72h Advertiser Submission Auto-Approval SLA

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors } from "../_shared/cors.ts";
import { errorResponse, successResponse, AppError } from "../_shared/errors.ts";
import { verifyAdminRequest } from "../_shared/admin-auth.ts";
import { constantTimeCompare } from "../_shared/telegram-verification.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { getClientIp } from "../_shared/rate-limit.ts";
import { executeAdvertiserSlaAutoApprove } from "../_shared/advertiser/sla.ts";

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) {
    throw new AppError("Server configuration missing database credentials", 500, "CONFIG_ERROR");
  }
  return createClient(url, key);
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    if (req.method !== "POST") {
      throw new AppError("Method Not Allowed", 405, "METHOD_NOT_ALLOWED");
    }

    const clientIp = getClientIp(req);
    const cronHeader = (req.headers.get("x-sync-secret") || "").trim();
    const cronSecret = (Deno.env.get("SYNC_CRON_SECRET") || "").trim();

    let authorizedAs: "cron" | "admin" | null = null;
    let adminId: string | undefined;

    if (cronHeader && cronSecret && constantTimeCompare(cronHeader, cronSecret)) {
      authorizedAs = "cron";
    } else {
      const admin = await verifyAdminRequest(req, "manage_tasks");
      authorizedAs = "admin";
      adminId = admin.id;
    }

    const supabaseAdmin = getSupabaseAdmin();
    const body = await req.json().catch(() => ({}));
    const limit = typeof body.limit === "number" ? body.limit : undefined;
    const slaHoursOverride = typeof body.slaHours === "number" ? body.slaHours : undefined;

    const result = await executeAdvertiserSlaAutoApprove(supabaseAdmin, {
      limit,
      slaHoursOverride,
    });

    if (authorizedAs === "admin" && adminId) {
      await logAuditEvent({
        actorId: adminId,
        actorType: "admin",
        action: "advertiser_sla_cron_triggered",
        targetType: "submission",
        targetId: "batch",
        details: { slaHours: result.slaHours, processedCount: result.processedCount },
        ipAddress: clientIp,
      });
    }

    return successResponse(
      {
        triggeredBy: authorizedAs,
        ...result,
      },
      200,
      req
    );
  } catch (err) {
    return errorResponse(err, req);
  }
});
