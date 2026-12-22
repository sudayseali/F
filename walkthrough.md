# Security Summary

**Reviewed Scope**:
- Admin Frontend (`https://github.com/sudayseali/pg`, commit `91d04b1` — 43 TypeScript/TSX files)
- Worker Frontend & Backend (`https://github.com/sudayseali/F`, commit `e85dba7` — synced with workspace, differing only in `bun.lock` and removed temporary shim file)
- Supabase Configuration, Workflows, and Migrations (51 SQL migrations, 41 tables, 22 Edge Functions)

**Issues Resolved**: 1 (temporary type-shim file cleanup)  
**Follow-Up Items Identified**: 4 (details below — no critical or high-severity code issues found)

### Issues & Follow-Up Items
| Area | File | Line | What Was Found | Impact | Status | Next Step |
|---|---|---|---|---|---|---|
| Leftover Temporary File | `tmp_deno_shim2.d.ts` (repo `F`) | 1 | A temporary TypeScript shim file was committed to the root of repo `F`. | Low (hygiene) | Fixed (removed in workspace) | Push removal to GitHub repo `F`. |
| Reversal Rate Decimal Mismatch | `pg/src/components/security/AntiFraudAutomationControlCenter.tsx` & `F/supabase/functions/admin_api/index.ts` | 1006 / 2851 | Admin UI allows half-percent decimals (`step={0.5}`, e.g. `37.5%`), while backend `admin_api` and `_shared/vpn-check.ts` use integer clamping and SQL `evaluate_offer_reversal_kill_switch` expects an `INTEGER`. | Low | Needs Follow-Up | Change Admin UI to whole numbers (`integer: true`, `step={1}`) or add a new SQL migration updating `p_rate_threshold_percent` to `NUMERIC`. |
| Dev Dependency Advisory | `F/package-lock.json` | — | `npm audit --omit=dev` flagged 1 low-severity `esbuild` (0.27.3–0.28.0) dev-server advisory affecting Windows only; `pg` (`bun audit`) reported 0 vulnerabilities across 159 packages. | Low | Needs Follow-Up | Upgrade `esbuild` on the next routine dependency refresh. |
| Live Supabase Verification | Live project `ovrjbuwfmfjcrhwmrrba` | — | No Supabase database credentials or CLI session are available inside this environment, so live database state, applied migrations, dashboard secrets, and deployed Edge Functions could not be queried directly. | Informational | Needs Follow-Up | Confirm in Supabase Dashboard / GitHub Actions that all 51 migrations (through `20260622000000`), Edge Functions, and secrets are deployed and match `F`. |

### Safeguards Verified
| Area | Repository / File | How It's Protected |
|---|---|---|
| Cross-Repo Action Contract | `pg/src/lib/adminApi.ts` ↔ `F/supabase/functions/admin_api/index.ts` | All 74 admin API actions called by `pg` exist in `F` (zero missing actions). `AntiFraudConfig` keys match 100% and all 20 `FraudRiskQueueUser` fields match `get_admin_users_risk_batch`. |
| Role-Based Permissions Sync | `pg/src/lib/rbac.ts` ↔ `F/supabase/functions/_shared/permissions.ts` | All 6 roles (`super_admin`, `admin`, `finance_admin`, `finance`, `moderator`, `support`) have identical permission sets on both frontend and backend. |
| Admin Authentication & MFA | `F/supabase/functions/_shared/admin-auth.ts` & `pg/src/context/AuthContext.tsx` | Verifies JWTs via JWKS/HS256/GoTrue, blocks `none`/algorithm confusion, rejects `@telegram.local` worker tokens, enforces active DB admin records and server-side AAL2 MFA (always required for `super_admin` or enrolled factors), with a 30-minute idle sign-out on `pg`. |
| Gateway & Webhook Security | `F/supabase/config.toml`, webhooks & crons | `verify_jwt = false` is intentional because every Edge Function enforces its own auth: `telegram-webhook` & `advertiser-bot-webhook` check secret headers in constant time, `nowpayments-webhook` verifies HMAC-SHA512, `faucetpay-webhook` verifies per-order HMAC + server-to-server token check, and cron functions verify `SYNC_CRON_SECRET`. |
| Secrets & CORS Boundaries | `pg` & `F` (`_shared/cors.ts`, `.github/workflows/deploy-supabase.yml`) | Zero hardcoded secrets detected in either repository. Strict origin allowlist rejects wildcard and opaque `null` origins. All backend secrets in `.env.example` are synced in `deploy-supabase.yml`. |
| XSS, URLs & Iframes | `pg/src/pages/*`, `F/src/pages/Offerwall.tsx`, `vercel.json` | Dynamic links guard schemes with `isSafeHttpUrl` / `isSafeHttpsUrl`, all `target="_blank"` links include `rel="noopener noreferrer"`, offerwall iframes use `sandbox` + `referrerPolicy="no-referrer"`, and both Vercel configs ship strict CSP and security headers. |
| Worker Session Storage | `F/src/lib/supabase.ts` | Worker JWT is held strictly in JS memory rather than `localStorage` or `sessionStorage`. (`pg` uses Supabase Auth's default `persistSession: true`, protected by strict CSP `script-src 'self'`, AAL2 MFA, and 30-minute idle timeout.) |
| Database RLS & RPC Locks | `F/supabase/migrations/*.sql` | All 41 tables have Row Level Security enabled (`0` tables without RLS). Early May 2026 `USING (true)` policies were dropped by later hardening migrations (`0` open policies remaining out of 43 tracked active policies). All `20260622` anti-fraud RPCs pin `search_path = public, pg_temp` and restrict execution strictly to `service_role`. |
| Test Suites | `pg/src/lib/logic.test.ts` | All 43 Admin frontend logic tests passed (`43/43`). |
