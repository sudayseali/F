// supabase/functions/_shared/cpa-task-url.ts
// Safe URL validation & dynamic SubID/ClickID injection for `auto_cpa_postback` micro-tasks.

export interface CpaTaskUrlContext {
  opaqueClickId: string;
  telegramId?: number | null;
  userId?: string;
}

const CLICK_ID_PLACEHOLDERS = [
  "{click_id}",
  "{subid}",
  "{aff_sub}",
  "{s1}",
  "[click_id]",
  "[subid]",
  "[aff_sub]",
];

const TELEGRAM_ID_PLACEHOLDERS = ["{telegram_id}", "[telegram_id]"];
const USER_ID_PLACEHOLDERS = ["{user_id}", "[user_id]"];
const USER_UUID_PLACEHOLDERS = ["{user_uuid}", "[user_uuid]"];

export function buildCpaTaskTrackingUrl(
  rawTargetUrl: string,
  ctx: CpaTaskUrlContext
): string | null {
  if (!rawTargetUrl || typeof rawTargetUrl !== "string") return null;
  const trimmed = rawTargetUrl.trim();
  if (!trimmed) return null;

  let replaced = trimmed;
  let injectedTrackingParam = false;

  for (const token of CLICK_ID_PLACEHOLDERS) {
    if (replaced.toLowerCase().includes(token.toLowerCase())) {
      const re = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      replaced = replaced.replace(re, encodeURIComponent(ctx.opaqueClickId));
      injectedTrackingParam = true;
    }
  }

  for (const token of TELEGRAM_ID_PLACEHOLDERS) {
    if (replaced.toLowerCase().includes(token.toLowerCase())) {
      const re = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      const val =
        typeof ctx.telegramId === "number" && ctx.telegramId > 0
          ? String(ctx.telegramId)
          : ctx.opaqueClickId;
      replaced = replaced.replace(re, encodeURIComponent(val));
      injectedTrackingParam = true;
    }
  }

  for (const token of USER_ID_PLACEHOLDERS) {
    if (replaced.toLowerCase().includes(token.toLowerCase())) {
      const re = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      replaced = replaced.replace(re, encodeURIComponent(ctx.opaqueClickId));
      injectedTrackingParam = true;
    }
  }

  for (const token of USER_UUID_PLACEHOLDERS) {
    if (replaced.toLowerCase().includes(token.toLowerCase())) {
      const re = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      replaced = replaced.replace(re, encodeURIComponent(ctx.userId || ctx.opaqueClickId));
      injectedTrackingParam = true;
    }
  }

  try {
    const parsed = new URL(replaced);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }

    // If admin pasted a plain CPA URL without explicit placeholders,
    // automatically append `subid=<opaqueClickId>` cleanly.
    if (!injectedTrackingParam) {
      if (!parsed.searchParams.has("subid") && !parsed.searchParams.has("aff_sub") && !parsed.searchParams.has("click_id")) {
        parsed.searchParams.set("subid", ctx.opaqueClickId);
      }
    }

    return parsed.toString();
  } catch {
    return null;
  }
}
