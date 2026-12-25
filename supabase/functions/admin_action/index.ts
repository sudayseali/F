// supabase/functions/admin_action/index.ts
// Deprecated compatibility route. Admin Frontend exclusively uses /functions/v1/admin_api.

Deno.serve(() =>
  new Response(
    JSON.stringify({
      error: "This endpoint has been retired. Use /functions/v1/admin_api.",
      code: "ENDPOINT_RETIRED",
    }),
    {
      status: 410,
      headers: { "Content-Type": "application/json" },
    }
  )
);
