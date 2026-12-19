// supabase/functions/tapjoy_webhook/index.ts
// Fail-closed Tapjoy Server-to-Server Callback unified with Custom Offers Engine

import { checkDistributedRateLimit, getClientIp } from "../_shared/rate-limit.ts";
import { processProviderPostback } from "../_shared/offers/postback-processor.ts";
import { getSupabaseAdmin } from "../_shared/supabase-admin.ts";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const clientIp = getClientIp(req);
    const supabaseAdmin = getSupabaseAdmin();
    const rate = await checkDistributedRateLimit(supabaseAdmin, `tapjoy_pb_ip_${clientIp}`, 120, 60);
    if (!rate.allowed) {
      return new Response("429 Too Many Requests", { status: 429 });
    }
    const result = await processProviderPostback({
      req,
      supabaseAdmin,
      forcedProviderKey: "tapjoy",
      clientIp,
    });

    return new Response(result.body === "1" ? "OK" : result.body, {
      status: result.status,
    });
  } catch (error: any) {
    console.error("[TAPJOY_WEBHOOK_ERROR]", error);
    return new Response("Error Processing Postback", { status: 500 });
  }
});
