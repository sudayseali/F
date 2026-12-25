# Security Summary

**Reviewed Scope**:
- Worker Frontend (`src/`), build/hosting configuration (`vercel.json`, `vite.config.ts`, `index.html`, `.env.example`, `.github/workflows/deploy-supabase.yml`)
- All Supabase Edge Functions & shared modules (`supabase/functions/*`, including auth, withdrawals, tasks, support, alerts, offers, postbacks, payments, advertiser bot, crons, and `admin_api`)
- Database migrations, Row Level Security policies, storage policies, and privileged RPCs (`supabase/migrations/*` through `20260626000000`)
- Production dependency audit (`npm audit --omit=dev --audit-level=moderate`)

**Issues Resolved**: 7 (2 High, 4 Medium, 1 Hardening)
**Follow-Up Items Identified**: 4 (deployment & secret rotation checks on live Supabase)

### Issues Resolved
| Severity | Area | File | What Was Found | Fix Applied |
|---|---|---|---|---|
| High | Postback Amount Confusion (AdGem) | `supabase/functions/_shared/providers/adgem.ts` | `verifyPostback` signed `amount \|\| payout`, whereas `parseConversion` and `parseReversal` read `payout \|\| amount`. An attacker holding a valid signed postback for a small `amount` could append `&payout=999` to inflate credited rewards. | Added `resolveAmount()` rejecting mismatched `amount`/`payout` values and unified precedence across verification, conversion parsing, and reversal parsing. Also required non-empty `amount` for tuple hash matches. |
| High | Postback Amount Confusion (Lootably) | `supabase/functions/_shared/providers/lootably.ts` | Candidate 1 hashed `${userId}${ip}${reward}${secret}` (omitting `revenue`), while `parseConversion` and `parseReversal` preferred `revenue` over `reward`. Appending `&revenue=999` bypassed the hash check and inflated credited rewards. | Added `hasConflictingAmounts()` rejection, restricted the reward-only hash candidate to requests without `revenue`, and rejected empty amount hashes. |
| High | Direct-REST MFA & Role Gaps in RLS | `supabase/migrations/20260626000000_complete_aal2_rls_and_hardening.sql` | Remaining admin RLS policies (including `users`, `transactions`, `withdrawals`, `tasks`, `submissions`, `referrals`, `app_settings`, `audit_logs`, `offerwall_logs`, `offer_completions`, `offer_user_status`, `offer_disputes`, `support_messages`, `admin_notes`, advertiser/payment tables, `storage.objects` proofs SELECT, and `is_active_super_admin()`) checked only active admin status without requiring AAL2 MFA or least-privilege roles. `support_messages` also retained a legacy `au.id = auth.uid()` fallback. | Upgraded all listed policies and `is_active_super_admin()` to require `COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'` plus least-privilege role arrays (keeping own-row `auth_user_id = auth.uid()` on `admin_users` for MFA setup). Replaced broad `FOR ALL` policies on `users`, `submissions`, and `referrals` with scoped SELECT/UPDATE rules, dropped `au.id = auth.uid()`, revoked `anon` on advertiser/payment/CPA tables, and reaffirmed `reward_user(uuid, numeric)` execution lock. |
| Medium | Regional Offer VPN Bypass | `supabase/functions/offer_click/index.ts` | When a VPN/proxy/Tor/hosting IP was allowed under `warn`/`log` mode, `offer_click` still trusted its exit country for regional eligibility, and allowed regional offers (`countries.length > 0`) when country was missing. | Used `rawCountry` solely for country-hopping fraud detection, cleared `country` to `undefined` for eligibility on suspicious IPs, and rejected regional offers with `OFFER_INELIGIBLE_COUNTRY` when country is unverified. |
| Medium | Hosted Wall Private Host Check | `supabase/functions/_shared/providers/registry.ts` | The `tapjoy` hosted wall launch URL check enforced HTTPS without credentials, but did not block private, loopback, or metadata IP hosts. | Added `isPrivateOrLoopbackHost(parsed.hostname)` validation in the `tapjoy` branch of `buildHostedWallLaunchUrl`. |
| Medium | Generic Postback Hardening | `supabase/functions/postback/index.ts` | `provider=generic` accepted only query `secret` with no optional IP allowlist, did not check `offer_providers.status`, and hashed raw params including `secret`. | Added optional `OFFERWALL_GENERIC_ALLOWED_IPS` support (synced in `.env.example` and `.github/workflows/deploy-supabase.yml`), preferred the `x-offerwall-secret` header (with query fallback), enforced paused-provider rejection when a `generic` row exists, and stripped `secret` prior to `payload_hash` computation. |
| Medium | Missing `pay_currency` Hold | `supabase/functions/nowpayments-webhook/index.ts` | Currency/network mismatch checking skipped validation if `pay_currency` was omitted from an IPN for an invoice with an expected `pay_currency_code`. | Changed check to `if (expectedCode && (!payCurrency || payCurrency !== expectedCode))` so missing currency codes are held for reconciliation. |
| Hardening | Consistent Amount Aliases (Torox & Adscend) | `supabase/functions/_shared/providers/torox.ts`, `supabase/functions/_shared/providers/adscend.ts` | Multiple amount aliases (`amount`/`payout` or `rate`/`payout`/`amount`) were not cross-checked for numeric equality during verification and parsing. | Added `resolveAmount()` checks rejecting postbacks carrying conflicting numeric values across alias fields. |

### Follow-Up Items (Live Deployment & External Config)
| Area | Status | Action Needed |
|---|---|---|
| SQL Migration `20260626000000` | Pending Deploy | Push/apply `20260626000000_complete_aal2_rls_and_hardening.sql` (and `20260625000000` if not yet applied) to live Supabase via GitHub Actions or CLI. |
| Updated Edge Functions | Pending Deploy | Redeploy `offer_click`, `postback`, `nowpayments-webhook`, `tapjoy_webhook`, `sync_offers`, and `cpa_postback` (shared provider/registry changes). |
| Postback Secrets & IP Allowlists | External Config | Confirm `CPX_POSTBACK_SECRET` differs from `CPX_SECRET`, confirm `FAUCETPAY_IPN_SECRET` is configured, and optionally set `OFFERWALL_GENERIC_ALLOWED_IPS`, `TOROX_ALLOWED_IPS`, `MYLEAD_ALLOWED_IPS`, and `CPAGRIP_ALLOWED_IPS`. |
| Production Dependency Notice | Low | `npm audit --omit=dev --audit-level=moderate` reported 1 low-severity Windows dev-server advisory in `esbuild`; no moderate, high, or critical production advisories were found. |

### Safeguards Verified
| Area | Files | How It's Protected |
|---|---|---|
| Telegram & User Auth | `supabase/functions/auth/index.ts`, `_shared/auth.ts` | HMAC-SHA256 `initData` check, replay defense, rate limits, channel join gate before JWT issuance, HS256/aud/role verification, revocable token version `tv`. |
| Admin Auth & RBAC | `supabase/functions/admin_api/index.ts`, `_shared/admin-auth.ts`, `_shared/permissions.ts` | `SUPABASE_JWT_SECRET`-only HS256 verification, worker email rejection, active DB lookup, AAL2 MFA enforcement, granular role permissions across all actions, `admin_action` retired with `410 Gone`. |
| Payment & Bot Webhooks | `nowpayments-webhook/index.ts`, `faucetpay-webhook/index.ts`, `telegram-webhook/index.ts`, `advertiser-bot-webhook/index.ts` | HMAC-SHA512 over key-sorted JSON (NOWPayments), server-to-server token verification (FaucetPay), fail-closed constant-time webhook secret headers (both Telegram bots), payload size caps, update/event deduplication. |
| Proofs Storage & Magic Bytes | `_shared/proof-hash.ts`, `submit_task/index.ts`, `20260625000000` | Private `proofs` bucket, 5 MB & MIME restrictions, magic-byte hashing, per-user upload cap (50 app / 60 DB), AAL2 moderator/admin SELECT policy. |
| Frontend XSS & Secrets | `src/`, `index.html`, `vercel.json` | No raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`), `window.open` uses `noopener,noreferrer` after URL sanitization, worker JWT held in memory, only public `VITE_SUPABASE_*` variables exposed. |
| Advertiser URL Handling | `_shared/advertiser/bot-handlers.ts` | Validates `http:`/`https:` schemes on task URLs; values are stored for user launch and never fetched server-side by the bot. |

## PoC Verification

All verification checks below are automated offline in `scripts/run-security-tests.ts` under test `REMED-52` (no live external targets or secrets are contacted).

1. **AdGem Amount Parameter Confusion (`amount` vs `payout`)**
   - *Before*: Signing `tx1:pv_user1:0.10:<secret>` produced a valid verifier for `amount=0.10`, while appending `&payout=999` caused `parseConversion` (`payout || amount`) to credit `999`.
   - *After*: Passing `{ transaction_id: "tx1", player_id: "pv_user1", amount: "0.10", payout: "999", verifier }` to `AdGemAdapter.verifyPostback()` returns `{ valid: false, reason: "Conflicting AdGem amount and payout parameters" }`, and `parseConversion()` returns `null`. Removing the conflicting `payout` parameter passes verification and parses `providerReward === 0.1`.
2. **Lootably Reward-Only Hash Injection (`reward` vs `revenue`)**
   - *Before*: Signing `pv_user11.2.3.40.10<secret>` matched candidate 1 even when `&revenue=999` was injected, while `parseConversion` (`revenue || reward`) credited `999`.
   - *After*: Passing `{ userID: "pv_user1", ip: "1.2.3.4", reward: "0.10", revenue: "999", transactionId: "tx2", hash }` to `LootablyAdapter.verifyPostback()` returns `{ valid: false, reason: "Conflicting Lootably revenue and reward parameters" }`, and `parseConversion()` returns `null`. A clean `reward=0.10` postback passes and parses `providerReward === 0.1`.
3. **Torox & Adscend Alias Mismatch Rejection**
   - Passing `{ tx_id: "tx3", user_id: "pv_user1", amount: "0.25", payout: "500", sig }` to `ToroxAdapter.verifyPostback()` returns `valid: false`.
   - Passing `{ tx_id: "tx4", subid1: "pv_user1", rate: "0.25", payout: "500", sig }` to `AdscendAdapter.verifyPostback()` returns `valid: false`.
4. **Tapjoy Private/Loopback Host Blocking**
   - Setting `TAPJOY_WALL_URL="https://127.0.0.1/internal"` and calling `buildHostedWallLaunchUrl("tapjoy", "user-123")` returns `{ url: null, reason: "Tapjoy Hosted Wall URL must use https on a public host without credentials." }`.
5. **Regional Offer Click & VPN Exit Country Gate**
   - `supabase/functions/offer_click/index.ts` clears `country` to `undefined` when `isSuspiciousIp` is true and throws HTTP 400 (`OFFER_INELIGIBLE_COUNTRY`) whenever `offerRow.countries.length > 0 && !country`. Global offers remain launchable without country when non-VPN.
6. **Generic Postback & NOWPayments Edge Cases**
   - `supabase/functions/postback/index.ts` checks `OFFERWALL_GENERIC_ALLOWED_IPS`, prefers `x-offerwall-secret`, blocks paused `generic` rows, and deletes `secret` before computing `payload_hash`.
   - `supabase/functions/nowpayments-webhook/index.ts` holds invoices for reconciliation whenever `expectedCode` is set and `payCurrency` is either missing or mismatched.
7. **Complete AAL2 RLS Enforcement**
   - `supabase/migrations/20260626000000_complete_aal2_rls_and_hardening.sql` upgrades `is_active_super_admin()`, core tables, offers engine tables, `support_messages` (without `au.id = auth.uid()`), `admin_notes`, advertiser/payment tables, and `storage.objects` proofs SELECT policy to require `aal2` + least-privilege role arrays, and revokes `anon` privileges on advertiser/payment/CPA tables.
