// supabase/functions/_shared/background.ts
// Safely offloads non-critical post-commit tasks (alerts, cleanup, Telegram notifications,
// audit logs) to EdgeRuntime.waitUntil when available, with resilient fallback when running
// outside Supabase Edge Runtime (e.g., local test runners).

export function runInBackground(task: () => Promise<void>, label = "background_task"): void {
  const safePromise = (async () => {
    try {
      await task();
    } catch (err) {
      console.warn(`[BACKGROUND_TASK_WARN] ${label}:`, err instanceof Error ? err.message : String(err));
    }
  })();

  try {
    const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (edgeRuntime && typeof edgeRuntime.waitUntil === "function") {
      edgeRuntime.waitUntil(safePromise);
    }
  } catch {
    // Non-fatal: promise already handles its own errors safely above
  }
}
