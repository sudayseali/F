// supabase/functions/_shared/supabase-admin.ts
// Isolate-level singleton Supabase Admin client (reuses HTTP keep-alive pool across requests)

// @ts-ignore -- Deno remote ESM import resolved at Edge Function runtime
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AppError } from "./errors.ts";

let cachedClient: any = null;
let cachedCredKey = "";

export function tryGetSupabaseAdmin(): any | null {
  const url = (Deno.env.get("SUPABASE_URL") || "").trim();
  const key = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  if (!url || !key) return null;

  const credKey = `${url}::${key}`;
  if (!cachedClient || cachedCredKey !== credKey) {
    cachedCredKey = credKey;
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}

export function getSupabaseAdmin(): any {
  const client = tryGetSupabaseAdmin();
  if (!client) {
    throw new AppError(
      "Server configuration missing database credentials",
      500,
      "CONFIG_ERROR"
    );
  }
  return client;
}
