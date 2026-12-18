// scripts/run-advertiser-bot-tests.ts
// Automated End-to-End & Security Verification Suite for Payvora Advertiser Telegram Bot
// Covers all 23 required Advertiser Bot, Wallet, NOWPayments/FaucetPay Deposit,
// Campaign Escrow, Marketplace Isolation, RLS, and Pure-Bot UI assertions.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { register } from "node:module";

// Map Deno https://esm.sh/@supabase/supabase-js@2 imports to local npm @supabase/supabase-js during tsx tests
const loaderCode = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("https://esm.sh/@supabase/supabase-js")) {
    return nextResolve("@supabase/supabase-js", context);
  }
  return nextResolve(specifier, context);
}
`;
register("data:text/javascript;base64," + Buffer.from(loaderCode).toString("base64"));

const mockEnv: Record<string, string> = {
  SUPABASE_URL: "https://mock-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-mock-key",
  ADVERTISER_BOT_TOKEN: "999888777:AAFakeAdvertiserBotTokenForTests",
  ADVERTISER_WEBHOOK_SECRET: "adv-webhook-secret-token-32chars-min",
  NOWPAYMENTS_API_KEY: "nowpay-api-key-test",
  NOWPAYMENTS_IPN_SECRET: "nowpay-ipn-secret-test-key",
  FAUCETPAY_MERCHANT_USERNAME: "PayvoraMerchant",
  FAUCETPAY_IPN_SECRET: "faucetpay-secret-123",
  TELEGRAM_BOT_TOKEN: "111222333:AAFakeUserBotTokenForTests",
  TELEGRAM_WEBHOOK_SECRET: "worker-webhook-secret-token-32chars",
};

let capturedWorkerServeHandler: ((req: Request) => Promise<Response>) | null = null;
let mockWorkerChannelStatus = "member";
const mockWorkerPreferredLangByTg = new Map<number, string>();

// Polyfill Deno.env + Deno.serve for Node tsx execution of Edge Function modules
(globalThis as any).Deno = {
  env: {
    get: (key: string) => mockEnv[key] ?? process.env[key] ?? "",
  },
  serve: (handler: (req: Request) => Promise<Response>) => {
    capturedWorkerServeHandler = handler;
  },
};

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

const results: TestResult[] = [];
function recordTest(id: string, name: string, passed: boolean, expected: string, actual: string) {
  results.push({ id, name, passed, expected, actual });
  const icon = passed ? "✅ PASS" : "❌ FAIL";
  console.log(`${icon} [${id}] ${name} -> Expected: ${expected} | Actual: ${actual}`);
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;
const trunc4 = (n: number) => Math.floor(n * 10000 + 1e-12) / 10000;

// Track outbound Telegram API & provider HTTP calls made by shared modules
const sentTelegramCalls: Array<{ bot: string; method: string; body: any }> = [];
let faucetPayVerifyResponse: Record<string, any> = {
  valid: true,
  merchant_username: "PayvoraMerchant",
  amount1: 25.0,
  currency1: "USD",
  amount2: 25.0,
  currency2: "USDT",
  custom: "",
  transaction_id: "FP-TX-1001",
  status: "paid",
};

let mockFailTelegramSendPhoto = false;

(globalThis as any).fetch = async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("https://api.telegram.org/bot")) {
    const afterBot = url.slice("https://api.telegram.org/bot".length);
    const slashIdx = afterBot.indexOf("/");
    const token = afterBot.slice(0, slashIdx);
    const method = afterBot.slice(slashIdx + 1);
    let body: any = {};
    let photoBytes: Uint8Array | null = null;
    if (init?.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) {
        if (k === "photo" && v instanceof Blob) {
          photoBytes = new Uint8Array(await v.arrayBuffer());
          body.photo = { size: photoBytes.byteLength, type: v.type };
        } else if (k === "reply_markup" && typeof v === "string") {
          try {
            body[k] = JSON.parse(v);
          } catch {
            body[k] = v;
          }
        } else {
          body[k] = v;
        }
      }
    } else if (init?.body) {
      body = JSON.parse(String(init.body));
    }
    sentTelegramCalls.push({ bot: token.startsWith("999") ? "advertiser" : "worker", method, body, photoBytes } as any);
    if (method === "sendPhoto" && mockFailTelegramSendPhoto) {
      return new Response(JSON.stringify({ ok: false, description: "Mock sendPhoto failure" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (method === "getChatMember") {
      return new Response(
        JSON.stringify({ ok: true, result: { status: mockWorkerChannelStatus, user: { id: body.user_id } } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: sentTelegramCalls.length + 100 } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
  if (url.startsWith("https://mock-project.supabase.co/rest/v1/users")) {
    const u = new URL(url);
    const eqParam = u.searchParams.get("telegram_id") || "";
    const tgId = Number(eqParam.replace(/^eq\./, ""));
    if (init?.method === "PATCH" && init?.body) {
      const parsed = JSON.parse(String(init.body));
      if (tgId && parsed?.preferred_language) {
        mockWorkerPreferredLangByTg.set(tgId, String(parsed.preferred_language));
      }
      return new Response(null, { status: 204 });
    }
    const saved = tgId ? mockWorkerPreferredLangByTg.get(tgId) || null : null;
    return new Response(JSON.stringify(tgId ? [{ preferred_language: saved }] : []), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (url.startsWith("https://faucetpay.io/merchant/get-payment/")) {
    return new Response(JSON.stringify(faucetPayVerifyResponse), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (url.startsWith("https://api.nowpayments.io/v1/merchant/coins")) {
    return new Response(JSON.stringify({ selectedCurrencies: ["usdttrc20", "usdtbsc", "usdcmatic"] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (url.startsWith("https://api.nowpayments.io/v1/min-amount")) {
    const parsedUrl = new URL(url);
    const currencyFrom = (parsedUrl.searchParams.get("currency_from") || "").toLowerCase();
    const minVal = currencyFrom === "usdttrc20" ? 9.19 : 1;
    return new Response(JSON.stringify({ min_amount: minVal, fiat_equivalent: minVal }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (url.startsWith("https://api.nowpayments.io/v1/payment")) {
    return new Response(
      JSON.stringify({
        payment_id: "NP-TEST-998877",
        pay_address: "TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf",
        pay_amount: 25.15,
        valid_until: new Date(Date.now() + 3600_000).toISOString(),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
  return new Response(JSON.stringify({ ok: false }), { status: 404 });
};

/**
 * In-memory PostgreSQL + Atomic RPC Simulator faithfully mirroring
 * `20260604000000_advertiser_bot_and_deposits.sql` behavior and constraints.
 */
class MockPayvoraSupabase {
  advertisers: any[] = [];
  advertiser_wallets: any[] = [];
  advertiser_wallet_ledger: any[] = [];
  advertiser_bot_sessions: any[] = [];
  advertiser_telegram_updates: any[] = [];
  deposit_invoices: any[] = [];
  payment_events: any[] = [];
  webhook_logs: any[] = [];
  payment_reconciliation_logs: any[] = [];
  advertiser_campaigns: any[] = [];
  advertiser_notifications: any[] = [];
  advertiser_referral_commissions: any[] = [];
  task_reviews: any[] = [];
  audit_logs: any[] = [];
  users: any[] = [];
  transactions: any[] = [];
  tasks: any[] = [];
  submissions: any[] = [];
  admin_users: any[] = [];
  user_alerts: any[] = [];
  user_notifications: any[] = [];
  referrals: any[] = [];
  locks = new Set<string>();
  app_settings: any[] = [
    {
      key: "advertiser_config",
      value: {
        platform_fee_percent: 5.0,
        advertiser_referral_commission_percent: 10.0,
        min_deposit_usd: 5.0,
        max_deposit_usd: 5000.0,
        min_task_reward_usd: 0.05,
        max_task_reward_usd: 50.0,
        min_task_slots: 10,
        max_task_slots: 10000,
        underpayment_tolerance_percent: 1.0,
        auto_credit_overpayments: true,
        invoice_expiry_minutes: 60,
        sla_auto_approve_hours: 72,
        support_handle: "@PayvoraSupport",
      },
    },
  ];

  storage = {
    from: (_bucket: string) => ({
      createSignedUrl: async (filePath: string, _ttl: number) => ({
        data: { signedUrl: `https://mock-project.supabase.co/storage/v1/object/sign/proofs/${filePath}?token=sig123` },
        error: null,
      }),
    }),
  };

  private getTable(name: string): any[] {
    return (this as any)[name] || [];
  }

  from(table: string) {
    const db = this;
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitNum: number | null = null;
    let headOnly = false;
    let wantCount = false;

    let selectStr = "*";
    let selectError: any = null;

    const builder: any = {
      select: (cols?: string, opts?: any) => {
        selectStr = cols || "*";
        if (table === "advertiser_campaigns" && /\btasks\s*\(/.test(selectStr) && !selectStr.includes("!")) {
          selectError = {
            code: "PGRST201",
            message: "Could not embed because more than one relationship was found for 'advertiser_campaigns' and 'tasks'",
          };
        }
        if (opts?.count === "exact") wantCount = true;
        if (opts?.head) headOnly = true;
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit: (n: number) => {
        limitNum = n;
        return builder;
      },
      maybeSingle: async () => {
        const res = await builder;
        return { data: res.error ? null : res.data?.[0] || null, error: res.error || null };
      },
      single: async () => {
        const res = await builder;
        return { data: res.error ? null : res.data?.[0] || null, error: res.error || (res.data?.[0] ? null : { message: "Not found" }) };
      },
      insert: (payload: any) => {
        const rows = Array.isArray(payload) ? payload : [payload];
        const tbl = db.getTable(table);
        const inserted: any[] = [];
        let insertErr: any = null;
        for (const r of rows) {
          if (table === "advertiser_telegram_updates" && tbl.some((x) => x.idempotency_key === r.idempotency_key)) {
            insertErr = { code: "23505", message: "duplicate key" };
            break;
          }
          if (table === "payment_events" && tbl.some((x) => x.external_event_key === r.external_event_key)) {
            insertErr = { code: "23505", message: "duplicate key" };
            break;
          }
          const rec = {
            id: r.id || crypto.randomUUID(),
            created_at: r.created_at || new Date().toISOString(),
            ...r,
          };
          tbl.push(rec);
          inserted.push(rec);
        }
        const insBuilder: any = {
          select: () => insBuilder,
          single: async () => ({ data: insertErr ? null : inserted[0] || null, error: insertErr }),
          maybeSingle: async () => ({ data: insertErr ? null : inserted[0] || null, error: insertErr }),
          then: (resolve: (val: any) => void) =>
            resolve({ data: insertErr ? null : inserted, error: insertErr }),
        };
        return insBuilder;
      },
      upsert: async (payload: any, opts?: { onConflict?: string }) => {
        const tbl = db.getTable(table);
        const key = opts?.onConflict || "id";
        const idx = tbl.findIndex((r) => r[key] === payload[key]);
        if (idx >= 0) {
          tbl[idx] = { ...tbl[idx], ...payload };
        } else {
          tbl.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...payload });
        }
        return { data: payload, error: null };
      },
      update: (patch: any) => {
        return {
          eq: async (col: string, val: any) => {
            if (table === "advertiser_wallet_ledger") {
              return { data: null, error: { message: "advertiser_wallet_ledger is append-only and immutable." } };
            }
            const tbl = db.getTable(table);
            for (const row of tbl) {
              if (row[col] === val) Object.assign(row, patch);
            }
            return { data: null, error: null };
          },
        };
      },
      then: (resolve: (val: any) => void) => {
        let rows = db.getTable(table).filter((r) => filters.every((f) => f(r)));
        if (orderCol) {
          rows = [...rows].sort((a, b) => {
            const av = a[orderCol!];
            const bv = b[orderCol!];
            return orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
          });
        }
        const total = rows.length;
        if (limitNum !== null) rows = rows.slice(0, limitNum);
        const enriched = rows.map((r) => {
          const copy = { ...r };
          if (table === "deposit_invoices" && !copy.advertiser) {
            copy.advertiser = db.advertisers.find((a) => a.id === r.advertiser_id) || null;
          }
          if (table === "submissions") {
            copy.task = db.tasks.find((t) => t.id === r.task_id) || null;
            copy.user = db.users.find((u) => u.id === r.user_id) || null;
          }
          if (table === "advertiser_campaigns") {
            copy.task = db.tasks.find((t) => t.id === r.task_id) || null;
          }
          return copy;
        });
        if (selectError) {
          resolve({
            data: null,
            count: undefined,
            error: selectError,
          });
          return;
        }
        resolve({
          data: headOnly ? null : enriched,
          count: wantCount ? total : undefined,
          error: null,
        });
      },
    };
    return builder;
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    while (this.locks.has(key)) {
      await new Promise((r) => setTimeout(r, 5));
    }
    this.locks.add(key);
    try {
      return await fn();
    } finally {
      this.locks.delete(key);
    }
  }

  private releaseAdvertiserReferralCommission(campaignId: string) {
    const comm = this.advertiser_referral_commissions.find((c) => c.campaign_id === campaignId);
    if (!comm || comm.status !== "pending") return { success: true, already_settled: true };

    const referrer = this.users.find((u) => u.id === comm.referrer_user_id);
    if (!referrer || referrer.status === "suspended") return { success: false, code: "REFERRER_INELIGIBLE" };

    const exactPool = round8(Number(referrer.fractional_referral_remainder || 0) + Number(comm.commission_amount || 0));
    const creditNow = trunc4(exactPool);
    const newRemainder = Math.max(0, round8(exactPool - creditNow));

    referrer.fractional_referral_remainder = newRemainder;
    if (creditNow > 0) {
      const balBefore = Number(referrer.wallet_balance || 0);
      referrer.wallet_balance = round4(balBefore + creditNow);
      referrer.total_earned = round4((referrer.total_earned || 0) + creditNow);
      this.transactions.push({
        id: crypto.randomUUID(),
        user_id: referrer.id,
        amount: creditNow,
        type: "advertiser_referral_commission",
        status: "completed",
        balance_before: balBefore,
        balance_after: referrer.wallet_balance,
        idempotency_key: `adv_ref_pay_${comm.id}`,
        reference_id: comm.campaign_id,
        created_at: new Date().toISOString(),
      });
    }

    comm.status = "available";
    comm.released_at = new Date().toISOString();
    return {
      success: true,
      credited_usd: creditNow,
      fractional_remainder_usd: newRemainder,
      exact_commission_usd: comm.commission_amount,
    };
  }

  async rpc(fnName: string, args: Record<string, any>): Promise<{ data: any; error: any }> {
    if (fnName === "register_or_sync_advertiser") {
      const tgId = Number(args.p_telegram_id);
      if (!tgId || tgId <= 0) {
        return { data: { success: false, code: "INVALID_TELEGRAM_ID" }, error: null };
      }
      return await this.withLock(`adv_${tgId}`, async () => {
        let adv = this.advertisers.find((a) => a.telegram_id === tgId);
        let isNew = false;

        let resolvedReferrerId: string | null = null;
        const rawRefTg = args.p_referrer_telegram_id ? Number(args.p_referrer_telegram_id) : 0;
        if (rawRefTg > 0 && rawRefTg !== tgId) {
          const refU = this.users.find((u) => u.telegram_id === rawRefTg && u.status !== "suspended");
          if (refU) resolvedReferrerId = refU.id;
        }
        if (!resolvedReferrerId) {
          const existingWorker = this.users.find((u) => u.telegram_id === tgId);
          if (existingWorker) {
            const refRow = this.referrals.find((r) => r.referred_user_id === existingWorker.id);
            const fallbackRefId = refRow?.referrer_id || existingWorker.referred_by;
            if (fallbackRefId) {
              const refU = this.users.find((u) => u.id === fallbackRefId && u.status !== "suspended" && u.telegram_id !== tgId);
              if (refU) resolvedReferrerId = refU.id;
            }
          }
        }

        if (!adv) {
          isNew = true;
          adv = {
            id: crypto.randomUUID(),
            telegram_id: tgId,
            username: args.p_username || null,
            first_name: args.p_first_name || null,
            last_name: args.p_last_name || null,
            language_code: args.p_language_code || null,
            referred_by_user_id: resolvedReferrerId,
            referral_attributed_at: resolvedReferrerId ? new Date().toISOString() : null,
            status: "active",
            fraud_flags: 0,
            created_at: new Date().toISOString(),
            last_active_at: new Date().toISOString(),
          };
          this.advertisers.push(adv);
          this.advertiser_wallets.push({
            advertiser_id: adv.id,
            available_balance: 0,
            reserved_balance: 0,
            total_deposited: 0,
            total_spent: 0,
            total_refunded: 0,
            updated_at: new Date().toISOString(),
          });
        } else {
          if (args.p_username) adv.username = args.p_username;
          if (args.p_first_name) adv.first_name = args.p_first_name;
          if (!adv.referred_by_user_id && resolvedReferrerId) {
            adv.referred_by_user_id = resolvedReferrerId;
            adv.referral_attributed_at = new Date().toISOString();
          }
          adv.last_active_at = new Date().toISOString();
        }
        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === adv.id);
        return { data: { success: true, is_new: isNew, advertiser: adv, wallet }, error: null };
      });
    }

    if (fnName === "credit_advertiser_deposit_atomic") {
      return await this.withLock(`inv_${args.p_invoice_id}`, async () => {
        const inv = this.deposit_invoices.find((i) => i.id === args.p_invoice_id);
        if (!inv) return { data: { success: false, code: "INVOICE_NOT_FOUND" }, error: null };
        if (!["finished", "overpaid"].includes(args.p_final_status)) {
          return { data: { success: false, code: "NON_FINAL_STATUS" }, error: null };
        }
        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === inv.advertiser_id);
        if (inv.is_credited || ["finished", "overpaid"].includes(inv.status)) {
          return {
            data: { success: true, already_credited: true, available_balance: wallet.available_balance },
            error: null,
          };
        }
        const idemKey = `dep_${inv.provider}_${inv.id}`;
        if (this.advertiser_wallet_ledger.some((l) => l.idempotency_key === idemKey)) {
          return { data: { success: true, already_credited: true, available_balance: wallet.available_balance }, error: null };
        }
        const creditUsd = round4(Number(args.p_credit_usd));
        const before = wallet.available_balance;
        wallet.available_balance = round4(wallet.available_balance + creditUsd);
        wallet.total_deposited = round4(wallet.total_deposited + creditUsd);
        this.advertiser_wallet_ledger.push({
          id: crypto.randomUUID(),
          advertiser_id: inv.advertiser_id,
          entry_type: "deposit_credit",
          amount: creditUsd,
          balance_before: before,
          balance_after: wallet.available_balance,
          reserved_before: wallet.reserved_balance,
          reserved_after: wallet.reserved_balance,
          idempotency_key: idemKey,
          reference_type: "deposit_invoice",
          reference_id: inv.id,
          created_at: new Date().toISOString(),
        });
        inv.status = args.p_final_status;
        inv.is_credited = true;
        inv.credited_amount_usd = creditUsd;
        inv.received_amount_usd = Number(args.p_received_usd || creditUsd);
        inv.credited_at = new Date().toISOString();
        return {
          data: { success: true, already_credited: false, available_balance: wallet.available_balance },
          error: null,
        };
      });
    }

    if (fnName === "atomic_wallet_credit") {
      const user = this.users.find((u) => u.id === args.p_user_id);
      if (!user || user.status === "suspended") {
        return { data: { success: false, code: "ACCOUNT_SUSPENDED" }, error: null };
      }
      if (this.transactions.some((t) => t.idempotency_key === args.p_idempotency_key)) {
        return { data: { success: true, already_processed: true, wallet_balance: user.wallet_balance }, error: null };
      }
      const amt = round4(Number(args.p_amount));
      const before = Number(user.wallet_balance || 0);
      user.wallet_balance = round4(before + amt);
      user.total_earned = round4((user.total_earned || 0) + amt);
      this.transactions.push({
        id: crypto.randomUUID(),
        user_id: user.id,
        amount: amt,
        type: args.p_type,
        status: "completed",
        balance_before: before,
        balance_after: user.wallet_balance,
        idempotency_key: args.p_idempotency_key,
        reference_id: args.p_reference_id,
        created_at: new Date().toISOString(),
      });
      let referralCommission = 0;
      let exactReferralCommission = 0;
      if (!args.p_skip_referral && user.referred_by && ["offer_reward", "survey_reward", "task_reward"].includes(args.p_type)) {
        const refUser = this.users.find((u) => u.id === user.referred_by && u.status !== "suspended");
        if (refUser) {
          const refCfg = this.app_settings.find((s) => s.key === "referral_config")?.value || {};
          const refActive = refCfg.active !== false;
          const refPct = Math.min(50, Math.max(0, Number(refCfg.commission_percent ?? 10.0)));
          const refBasis = refCfg.commission_basis === "user_reward" ? "user_reward" : "payvora_profit";
          if (refActive && refPct > 0) {
            const hasBase = args.p_referral_base_amount !== undefined && args.p_referral_base_amount !== null;
            const rawBase = hasBase ? Number(args.p_referral_base_amount) : amt;
            const refBase =
              hasBase && (refBasis === "payvora_profit" || rawBase < amt) ? Math.max(0, rawBase) : amt;
            exactReferralCommission = round8(refBase * (refPct / 100));
            if (exactReferralCommission > 0) {
              const pool = round8(Number(refUser.fractional_referral_remainder || 0) + exactReferralCommission);
              const refAmt = trunc4(pool);
              refUser.fractional_referral_remainder = round8(pool - refAmt);
              const refBefore = Number(refUser.wallet_balance || 0);
              refUser.wallet_balance = round4(refBefore + refAmt);
              referralCommission = refAmt;
              if (refAmt > 0) {
                refUser.total_earned = round4(Number(refUser.total_earned || 0) + refAmt);
                this.transactions.push({
                  id: crypto.randomUUID(),
                  user_id: refUser.id,
                  amount: refAmt,
                  type: "referral_commission",
                  status: "completed",
                  balance_before: refBefore,
                  balance_after: refUser.wallet_balance,
                  idempotency_key: `ref_${args.p_idempotency_key}`,
                  reference_id: args.p_reference_id,
                  created_at: new Date().toISOString(),
                });
                const refRow = this.referrals.find(
                  (r) => r.referrer_id === refUser.id && r.referred_user_id === user.id
                );
                if (refRow) {
                  refRow.total_commission_earned = round4(Number(refRow.total_commission_earned || 0) + refAmt);
                }
              }
            }
          }
        }
      }
      return {
        data: {
          success: true,
          already_processed: false,
          wallet_balance: user.wallet_balance,
          referral_commission: referralCommission,
          exact_referral_commission: exactReferralCommission,
        },
        error: null,
      };
    }

    if (fnName === "create_advertiser_campaign_and_task_atomic") {
      return await this.withLock(`wallet_${args.p_advertiser_id}`, async () => {
        await new Promise((r) => setTimeout(r, 15));
        const adv = this.advertisers.find((a) => a.id === args.p_advertiser_id);
        if (!adv || adv.status !== "active") {
          return { data: { success: false, code: "ADVERTISER_SUSPENDED" }, error: null };
        }
        const cfg = this.app_settings.find((s) => s.key === "advertiser_config")?.value || {};
        const minReward = Math.max(0.05, Number(cfg.min_task_reward_usd ?? 0.05));
        const maxReward = Number(cfg.max_task_reward_usd ?? 50);
        const minSlots = Math.max(10, Math.floor(Number(cfg.min_task_slots ?? 10)));
        const maxSlots = Number(cfg.max_task_slots ?? 10000);
        const feePct = Math.min(25, Math.max(0, Number(cfg.platform_fee_percent ?? 5.0)));
        const refCommPct = Math.min(50, Math.max(0, Number(cfg.advertiser_referral_commission_percent ?? 10.0)));

        const reward = round4(Number(args.p_reward_per_worker));
        const slots = Math.floor(Number(args.p_total_slots));

        if (!Number.isFinite(reward) || reward < minReward || reward > maxReward) {
          return { data: { success: false, code: "INVALID_REWARD", error: "Invalid reward" }, error: null };
        }
        if (!Number.isInteger(slots) || slots < minSlots || slots > maxSlots) {
          return { data: { success: false, code: "INVALID_SLOTS", error: "Invalid slots" }, error: null };
        }

        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === args.p_advertiser_id);
        const cleanIdem = args.p_idempotency_key ? String(args.p_idempotency_key).trim() : null;
        if (cleanIdem) {
          const existing = this.advertiser_campaigns.find(
            (c) => c.advertiser_id === args.p_advertiser_id && c.idempotency_key === cleanIdem
          );
          if (existing) {
            return {
              data: {
                success: true,
                already_processed: true,
                campaign_id: existing.id,
                task_id: existing.task_id,
                billing_model: existing.billing_model,
                worker_pool_amount: existing.worker_pool_amount,
                platform_fee_amount: existing.platform_fee_amount,
                gross_budget: existing.gross_budget,
                referral_commission_amount: existing.referral_commission_amount,
                payvora_net_revenue: existing.payvora_net_revenue,
                available_balance: wallet.available_balance,
                reserved_balance: wallet.reserved_balance,
              },
              error: null,
            };
          }
        }

        const workerPool = round4(reward * slots);
        const feeRate = feePct / 100;
        const feeAmount = round4(workerPool * feeRate);
        const advertiserTotal = round4(workerPool + feeAmount);

        if (!wallet || wallet.available_balance < advertiserTotal) {
          return { data: { success: false, code: "INSUFFICIENT_FUNDS", error: "Insufficient funds" }, error: null };
        }

        const refRate = refCommPct / 100;
        let refCommAmount = 0;
        let referrerUser: any = null;
        if (adv.referred_by_user_id && feeAmount > 0 && refRate > 0) {
          referrerUser = this.users.find(
            (u) => u.id === adv.referred_by_user_id && u.status !== "suspended" && u.telegram_id !== adv.telegram_id
          );
          if (referrerUser) {
            refCommAmount = round8(feeAmount * refRate);
          }
        }
        const payvoraNet = Math.max(0, round8(feeAmount - refCommAmount));

        const availBefore = wallet.available_balance;
        const resBefore = wallet.reserved_balance;
        wallet.available_balance = round4(availBefore - advertiserTotal);
        wallet.reserved_balance = round4(resBefore + workerPool);
        wallet.total_spent = round4((wallet.total_spent || 0) + feeAmount);

        const campId = crypto.randomUUID();
        const taskId = crypto.randomUUID();
        this.tasks.push({
          id: taskId,
          title: args.p_title,
          description: args.p_description,
          category: args.p_category,
          reward,
          max_completions: slots,
          current_completions: 0,
          target_url: args.p_target_url || null,
          proof_instructions: args.p_proof_instructions,
          verification_type: "manual_screenshot",
          status: "active",
          source_type: "advertiser",
          advertiser_id: adv.id,
          campaign_id: campId,
          funding_source: "advertiser_wallet",
          review_owner_type: "advertiser",
          created_at: new Date().toISOString(),
        });
        this.advertiser_campaigns.push({
          id: campId,
          advertiser_id: adv.id,
          task_id: taskId,
          title: args.p_title,
          category: args.p_category,
          reward_per_worker: reward,
          total_slots: slots,
          platform_fee_rate: round4(feeRate),
          platform_fee_amount: feeAmount,
          worker_pool_amount: workerPool,
          gross_budget: advertiserTotal,
          reserved_remaining: workerPool,
          spent_amount: feeAmount,
          refunded_amount: 0,
          refunded_fee_amount: 0,
          billing_model: "upfront_fee",
          idempotency_key: cleanIdem,
          referral_commission_rate: round8(refRate),
          referral_commission_amount: refCommAmount,
          payvora_net_revenue: payvoraNet,
          status: "active",
          created_at: new Date().toISOString(),
        });
        this.advertiser_wallet_ledger.push({
          id: crypto.randomUUID(),
          advertiser_id: adv.id,
          entry_type: "campaign_reserve",
          amount: -workerPool,
          balance_before: availBefore,
          balance_after: round4(availBefore - workerPool),
          reserved_before: resBefore,
          reserved_after: wallet.reserved_balance,
          idempotency_key: `camp_res_${campId}`,
          reference_type: "advertiser_campaign",
          reference_id: campId,
          created_at: new Date().toISOString(),
        });
        if (feeAmount > 0) {
          this.advertiser_wallet_ledger.push({
            id: crypto.randomUUID(),
            advertiser_id: adv.id,
            entry_type: "fee_charge",
            amount: -feeAmount,
            balance_before: round4(availBefore - workerPool),
            balance_after: wallet.available_balance,
            reserved_before: wallet.reserved_balance,
            reserved_after: wallet.reserved_balance,
            idempotency_key: `camp_fee_${campId}`,
            reference_type: "advertiser_campaign",
            reference_id: campId,
            created_at: new Date().toISOString(),
          });
        }
        if (referrerUser && refCommAmount > 0) {
          this.advertiser_referral_commissions.push({
            id: crypto.randomUUID(),
            campaign_id: campId,
            advertiser_id: adv.id,
            referrer_user_id: referrerUser.id,
            source_type: "advertiser_campaign",
            worker_pool_amount: workerPool,
            platform_fee_rate: feeRate,
            platform_fee_amount: feeAmount,
            commission_rate: refRate,
            commission_amount: refCommAmount,
            payvora_net_revenue: payvoraNet,
            reversed_amount: 0,
            status: "pending",
            idempotency_key: `adv_camp_ref_${campId}`,
            created_at: new Date().toISOString(),
          });
        }

        return {
          data: {
            success: true,
            already_processed: false,
            campaign_id: campId,
            task_id: taskId,
            billing_model: "upfront_fee",
            worker_pool_amount: workerPool,
            platform_fee_amount: feeAmount,
            gross_budget: advertiserTotal,
            referral_commission_amount: refCommAmount,
            payvora_net_revenue: payvoraNet,
            available_balance: wallet.available_balance,
            reserved_balance: wallet.reserved_balance,
          },
          error: null,
        };
      });
    }

    if (fnName === "advertiser_review_submission_atomic") {
      return await this.withLock(`sub_${args.p_submission_id}`, async () => {
        const sub = this.submissions.find((s) => s.id === args.p_submission_id);
        if (!sub) return { data: { success: false, code: "SUBMISSION_NOT_FOUND" }, error: null };
        if (sub.status !== "pending") return { data: { success: false, code: "ALREADY_REVIEWED" }, error: null };

        const task = this.tasks.find((t) => t.id === sub.task_id);
        if (
          !task ||
          task.source_type !== "advertiser" ||
          task.review_owner_type !== "advertiser" ||
          task.advertiser_id !== args.p_advertiser_id
        ) {
          return { data: { success: false, code: "UNAUTHORIZED_TASK_OWNERSHIP" }, error: null };
        }

        const camp = this.advertiser_campaigns.find((c) => c.task_id === task.id && c.advertiser_id === args.p_advertiser_id);
        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === args.p_advertiser_id);
        const isUpfront = (camp.billing_model || "legacy_per_completion") === "upfront_fee";

        if (args.p_decision === "approved") {
          const nextDone = (task.current_completions || 0) + 1;
          const feePortion = isUpfront ? 0 : round4(task.reward * camp.platform_fee_rate);
          const releaseTotal = isUpfront
            ? task.reward
            : nextDone >= camp.total_slots
              ? camp.reserved_remaining
              : Math.min(camp.reserved_remaining, round4(task.reward + feePortion));

          sub.status = "approved";
          sub.admin_comment = args.p_reason || "Approved by advertiser";
          sub.reviewed_at = new Date().toISOString();
          task.current_completions = nextDone;
          if (nextDone >= task.max_completions) {
            task.status = "completed";
            if (!["cancelled", "suspended"].includes(camp.status)) camp.status = "completed";
          }

          const resBefore = wallet.reserved_balance;
          camp.reserved_remaining = round4(camp.reserved_remaining - releaseTotal);
          camp.spent_amount = round4(camp.spent_amount + releaseTotal);
          wallet.reserved_balance = round4(wallet.reserved_balance - releaseTotal);
          wallet.total_spent = round4(wallet.total_spent + releaseTotal);

          this.advertiser_wallet_ledger.push({
            id: crypto.randomUUID(),
            advertiser_id: args.p_advertiser_id,
            entry_type: "campaign_payout",
            amount: -task.reward,
            balance_before: wallet.available_balance,
            balance_after: wallet.available_balance,
            reserved_before: resBefore,
            reserved_after: round4(resBefore - task.reward),
            idempotency_key: `adv_payout_${sub.id}`,
            reference_type: "submission",
            reference_id: sub.id,
            created_at: new Date().toISOString(),
          });
          if (feePortion > 0) {
            this.advertiser_wallet_ledger.push({
              id: crypto.randomUUID(),
              advertiser_id: args.p_advertiser_id,
              entry_type: "fee_charge",
              amount: -feePortion,
              balance_before: wallet.available_balance,
              balance_after: wallet.available_balance,
              reserved_before: round4(resBefore - task.reward),
              reserved_after: wallet.reserved_balance,
              idempotency_key: `adv_fee_${sub.id}`,
              reference_type: "submission",
              reference_id: sub.id,
              created_at: new Date().toISOString(),
            });
          }

          const slotProfit = isUpfront
            ? round8(
                Math.max(
                  0,
                  Number(
                    camp.payvora_net_revenue ??
                      Math.max(0, Number(camp.platform_fee_amount || 0) - Number(camp.referral_commission_amount || 0))
                  ) / Math.max(1, Number(camp.total_slots || 1))
                )
              )
            : Math.max(0, feePortion);

          const creditRes = await this.rpc("atomic_wallet_credit", {
            p_user_id: sub.user_id,
            p_amount: task.reward,
            p_type: "task_reward",
            p_idempotency_key: `sub_${sub.id}`,
            p_reference_id: sub.id,
            p_description: `Task completed: ${task.title}`,
            p_skip_referral: false,
            p_referral_base_amount: slotProfit,
          });
          const worker = this.users.find((u) => u.id === sub.user_id);

          this.task_reviews.push({
            submission_id: sub.id,
            task_id: task.id,
            campaign_id: camp.id,
            reviewer_type: "advertiser",
            reviewer_id: args.p_advertiser_id,
            decision: "approved",
            reward_amount: task.reward,
          });

          if (isUpfront && nextDone >= camp.total_slots) {
            this.releaseAdvertiserReferralCommission(camp.id);
          }

          let autoRefund = 0;
          if (["cancelled", "suspended"].includes(camp.status)) {
            const pendingAfter = this.submissions.filter((s) => s.task_id === task.id && s.status === "pending").length;
            if (pendingAfter === 0) {
              if (camp.reserved_remaining > 0) {
                autoRefund = Math.min(camp.reserved_remaining, wallet.reserved_balance);
                wallet.available_balance = round4(wallet.available_balance + autoRefund);
                wallet.reserved_balance = round4(wallet.reserved_balance - autoRefund);
                wallet.total_refunded = round4(wallet.total_refunded + autoRefund);
                camp.reserved_remaining = round4(camp.reserved_remaining - autoRefund);
                camp.refunded_amount = round4(camp.refunded_amount + autoRefund);
              }
              if (isUpfront) {
                this.releaseAdvertiserReferralCommission(camp.id);
              }
            }
          }

          return {
            data: {
              success: true,
              decision: "approved",
              billing_model: camp.billing_model || "legacy_per_completion",
              submission_id: sub.id,
              task_id: task.id,
              task_title: task.title,
              worker_id: sub.user_id,
              reward_credited: task.reward,
              payvora_profit_basis: slotProfit,
              referral_commission: Number(creditRes.data?.referral_commission || 0),
              worker_wallet_balance: worker?.wallet_balance || 0,
              auto_refunded: autoRefund,
            },
            error: null,
          };
        } else {
          sub.status = "rejected";
          sub.admin_comment = args.p_reason || "Proof declined";
          sub.reviewed_at = new Date().toISOString();
          this.task_reviews.push({
            submission_id: sub.id,
            task_id: task.id,
            campaign_id: camp.id,
            reviewer_type: "advertiser",
            reviewer_id: args.p_advertiser_id,
            decision: "rejected",
            reason: sub.admin_comment,
            reward_amount: 0,
          });
          if (isUpfront && ["cancelled", "suspended"].includes(camp.status)) {
            const pendingAfter = this.submissions.filter((s) => s.task_id === task.id && s.status === "pending").length;
            if (pendingAfter === 0) this.releaseAdvertiserReferralCommission(camp.id);
          }
          return {
            data: {
              success: true,
              decision: "rejected",
              billing_model: camp.billing_model || "legacy_per_completion",
              submission_id: sub.id,
              task_id: task.id,
              task_title: task.title,
              worker_id: sub.user_id,
              reason: sub.admin_comment,
              auto_refunded: 0,
            },
            error: null,
          };
        }
      });
    }

    if (fnName === "admin_review_submission") {
      const admin = this.admin_users.find(
        (a) => (a.id === args.p_admin_id || a.auth_user_id === args.p_admin_id) && a.status === "active"
      );
      if (!admin) return { data: { success: false, error: "Unauthorized" }, error: null };
      const sub = this.submissions.find((s) => s.id === args.p_submission_id);
      if (!sub) return { data: { success: false, error: "Not found" }, error: null };
      const task = this.tasks.find((t) => t.id === sub.task_id);
      if (
        !task ||
        (task.source_type || "admin") !== "admin" ||
        (task.review_owner_type || "admin") !== "admin" ||
        (task.funding_source || "platform_funded") !== "platform_funded"
      ) {
        return { data: { success: false, code: "ADVERTISER_TASK_ISOLATED", error: "Blocked: Advertiser-funded task" }, error: null };
      }
      sub.status = args.p_decision;
      return { data: { success: true, status: args.p_decision }, error: null };
    }

    if (fnName === "update_advertiser_campaign_status_atomic") {
      const camp = this.advertiser_campaigns.find((c) => c.id === args.p_campaign_id);
      if (!camp) return { data: { success: false, code: "CAMPAIGN_NOT_FOUND" }, error: null };
      if (args.p_actor_type === "advertiser" && camp.advertiser_id !== args.p_actor_id) {
        return { data: { success: false, code: "UNAUTHORIZED" }, error: null };
      }
      if (["completed", "cancelled"].includes(camp.status)) {
        return { data: { success: false, code: "ALREADY_TERMINAL" }, error: null };
      }
      const task = this.tasks.find((t) => t.id === camp.task_id);
      const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === camp.advertiser_id);
      const isUpfront = (camp.billing_model || "legacy_per_completion") === "upfront_fee";
      if (task && task.status !== "completed") {
        task.status = args.p_new_status === "active" ? "active" : args.p_new_status === "paused" ? "paused" : "archived";
      }
      let refundAmt = 0;
      let pendingCnt = 0;
      if (["cancelled", "suspended"].includes(args.p_new_status)) {
        pendingCnt = this.submissions.filter((s) => s.task_id === camp.task_id && s.status === "pending").length;
        if (camp.reserved_remaining > 0) {
          const perSlotCap = isUpfront
            ? camp.reward_per_worker
            : Math.ceil((camp.gross_budget / Math.max(1, camp.total_slots)) * 10000) / 10000;
          const requiredHold = pendingCnt === 0 ? 0 : Math.min(camp.reserved_remaining, round4(pendingCnt * perSlotCap));
          refundAmt = Math.min(wallet.reserved_balance, Math.max(0, round4(camp.reserved_remaining - requiredHold)));
          if (refundAmt > 0) {
            const availBefore = wallet.available_balance;
            const resBefore = wallet.reserved_balance;
            wallet.available_balance = round4(wallet.available_balance + refundAmt);
            wallet.reserved_balance = round4(wallet.reserved_balance - refundAmt);
            wallet.total_refunded = round4(wallet.total_refunded + refundAmt);
            camp.reserved_remaining = round4(camp.reserved_remaining - refundAmt);
            camp.refunded_amount = round4(camp.refunded_amount + refundAmt);
            this.advertiser_wallet_ledger.push({
              id: crypto.randomUUID(),
              advertiser_id: camp.advertiser_id,
              entry_type: "campaign_refund",
              amount: refundAmt,
              balance_before: availBefore,
              balance_after: wallet.available_balance,
              reserved_before: resBefore,
              reserved_after: wallet.reserved_balance,
              idempotency_key: `camp_cancel_ref_${camp.id}_${args.p_new_status}`,
              reference_type: "advertiser_campaign",
              reference_id: camp.id,
              created_at: new Date().toISOString(),
            });
          }
        }
        if (isUpfront && pendingCnt === 0) {
          this.releaseAdvertiserReferralCommission(camp.id);
        }
      }
      camp.status = args.p_new_status;
      return {
        data: {
          success: true,
          campaign_id: camp.id,
          status: args.p_new_status,
          refunded_amount: refundAmt,
          pending_held_count: pendingCnt,
          available_balance: wallet.available_balance,
          reserved_balance: wallet.reserved_balance,
        },
        error: null,
      };
    }

    if (fnName === "admin_refund_advertiser_campaign_fee_atomic") {
      const admin = this.admin_users.find((a) => a.id === args.p_admin_id && a.status === "active");
      if (!admin) return { data: { success: false, code: "UNAUTHORIZED" }, error: null };
      const camp = this.advertiser_campaigns.find((c) => c.id === args.p_campaign_id);
      if (!camp) return { data: { success: false, code: "CAMPAIGN_NOT_FOUND" }, error: null };
      const remainingFee = Math.max(0, round4((camp.platform_fee_amount || 0) - (camp.refunded_fee_amount || 0)));
      if (remainingFee <= 0) return { data: { success: false, code: "NO_REFUNDABLE_FEE" }, error: null };
      const refundFee = Math.min(remainingFee, round4(Number(args.p_refund_fee_usd ?? remainingFee)));
      const ratio = camp.platform_fee_amount > 0 ? refundFee / camp.platform_fee_amount : 1;

      const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === camp.advertiser_id);
      const availBefore = wallet.available_balance;
      wallet.available_balance = round4(availBefore + refundFee);
      wallet.total_refunded = round4((wallet.total_refunded || 0) + refundFee);
      this.advertiser_wallet_ledger.push({
        id: crypto.randomUUID(),
        advertiser_id: camp.advertiser_id,
        entry_type: "fee_refund",
        amount: refundFee,
        balance_before: availBefore,
        balance_after: wallet.available_balance,
        idempotency_key: `admin_fee_ref_${camp.id}_${Date.now()}`,
        reference_type: "advertiser_campaign",
        reference_id: camp.id,
      });

      let commReverse = 0;
      const comm = this.advertiser_referral_commissions.find((c) => c.campaign_id === camp.id && c.status !== "reversed");
      if (comm && comm.commission_amount > 0) {
        commReverse = Math.min(comm.commission_amount, round8(comm.commission_amount * ratio));
        if (comm.status === "available") {
          const ref = this.users.find((u) => u.id === comm.referrer_user_id);
          if (ref) {
            const remBefore = Number(ref.fractional_referral_remainder || 0);
            const fromRem = Math.min(remBefore, commReverse);
            ref.fractional_referral_remainder = round8(remBefore - fromRem);
            const walletDeduct = Math.min(ref.wallet_balance, round4(commReverse - fromRem));
            if (walletDeduct > 0) {
              const wb = ref.wallet_balance;
              ref.wallet_balance = round4(wb - walletDeduct);
              this.transactions.push({
                id: crypto.randomUUID(),
                user_id: ref.id,
                amount: -walletDeduct,
                type: "advertiser_referral_reversal",
                status: "reversed",
                balance_before: wb,
                balance_after: ref.wallet_balance,
                reference_id: camp.id,
              });
            }
          }
        }
        comm.commission_amount = Math.max(0, round8(comm.commission_amount - commReverse));
        comm.reversed_amount = round8((comm.reversed_amount || 0) + commReverse);
        if (remainingFee - refundFee <= 0 || comm.commission_amount <= 0) comm.status = "reversed";
      }

      camp.refunded_fee_amount = round4((camp.refunded_fee_amount || 0) + refundFee);
      camp.refunded_amount = round4((camp.refunded_amount || 0) + refundFee);
      camp.payvora_net_revenue = Math.max(0, round8((camp.payvora_net_revenue || 0) - (refundFee - commReverse)));

      return {
        data: {
          success: true,
          campaign_id: camp.id,
          refunded_fee_usd: refundFee,
          reversed_referral_commission: commReverse,
          available_balance: wallet.available_balance,
        },
        error: null,
      };
    }

    if (fnName === "auto_approve_stale_advertiser_submissions") {
      const slaHours = Number(args.p_sla_hours || 72);
      const limit = Number(args.p_limit || 50);
      const cutoffMs = Date.now() - slaHours * 3600 * 1000;
      const staleSubs = this.submissions
        .filter((s) => {
          if (s.status !== "pending") return false;
          const submittedMs = new Date(s.submitted_at || Date.now()).getTime();
          if (submittedMs > cutoffMs) return false;
          const t = this.tasks.find((task) => task.id === s.task_id);
          return Boolean(t && t.source_type === "advertiser" && t.advertiser_id);
        })
        .slice(0, limit);

      const items: any[] = [];
      for (const sub of staleSubs) {
        const task = this.tasks.find((t) => t.id === sub.task_id);
        const camp = this.advertiser_campaigns.find((c) => c.task_id === task.id && c.advertiser_id === task.advertiser_id);
        const adv = this.advertisers.find((a) => a.id === task.advertiser_id);
        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === task.advertiser_id);
        if (!task || !camp || !adv || !wallet) continue;
        if ((task.current_completions || 0) >= (task.max_completions || 1)) continue;
        if (camp.reserved_remaining < task.reward || wallet.reserved_balance < task.reward) continue;

        const isUpfront = (camp.billing_model || "legacy_per_completion") === "upfront_fee";
        const nextCompletions = (task.current_completions || 0) + 1;
        const releaseTotal = isUpfront
          ? task.reward
          : nextCompletions >= camp.total_slots
            ? camp.reserved_remaining
            : Math.min(camp.reserved_remaining, round4(task.reward + round4(task.reward * camp.platform_fee_rate)));
        const feePortion = isUpfront ? 0 : Math.max(0, round4(releaseTotal - task.reward));

        sub.status = "approved";
        sub.admin_comment = `Auto-approved after ${slaHours}h advertiser review SLA`;
        sub.reviewed_at = new Date().toISOString();
        task.current_completions = nextCompletions;
        if (nextCompletions >= task.max_completions) {
          task.status = "completed";
          if (!["cancelled", "suspended"].includes(camp.status)) camp.status = "completed";
        }

        camp.reserved_remaining = round4(camp.reserved_remaining - releaseTotal);
        camp.spent_amount = round4(camp.spent_amount + releaseTotal);
        wallet.reserved_balance = round4(wallet.reserved_balance - releaseTotal);
        wallet.total_spent = round4(wallet.total_spent + releaseTotal);

        this.advertiser_wallet_ledger.push({
          id: crypto.randomUUID(),
          advertiser_id: adv.id,
          entry_type: "campaign_payout",
          amount: -task.reward,
          idempotency_key: `adv_payout_${sub.id}`,
          reference_type: "submission",
          reference_id: sub.id,
        });
        if (feePortion > 0) {
          this.advertiser_wallet_ledger.push({
            id: crypto.randomUUID(),
            advertiser_id: adv.id,
            entry_type: "fee_charge",
            amount: -feePortion,
            idempotency_key: `adv_fee_${sub.id}`,
            reference_type: "submission",
            reference_id: sub.id,
          });
        }

        const slotProfit = isUpfront
          ? round8(
              Math.max(
                0,
                Number(
                  camp.payvora_net_revenue ??
                    Math.max(0, Number(camp.platform_fee_amount || 0) - Number(camp.referral_commission_amount || 0))
                ) / Math.max(1, Number(camp.total_slots || 1))
              )
            )
          : Math.max(0, feePortion);

        const slaCreditRes = await this.rpc("atomic_wallet_credit", {
          p_user_id: sub.user_id,
          p_amount: task.reward,
          p_type: "task_reward",
          p_idempotency_key: `sub_${sub.id}`,
          p_reference_id: sub.id,
          p_description: `SLA Auto-Approved: ${task.title}`,
          p_skip_referral: false,
          p_referral_base_amount: slotProfit,
        });

        this.task_reviews.push({
          submission_id: sub.id,
          task_id: task.id,
          campaign_id: camp.id,
          reviewer_type: "system_sla",
          reviewer_id: null,
          decision: "approved",
          reward_amount: task.reward,
        });

        if (isUpfront && nextCompletions >= camp.total_slots) {
          this.releaseAdvertiserReferralCommission(camp.id);
        }

        items.push({
          submission_id: sub.id,
          task_id: task.id,
          task_title: task.title,
          campaign_id: camp.id,
          billing_model: camp.billing_model || "legacy_per_completion",
          worker_id: sub.user_id,
          advertiser_id: adv.id,
          advertiser_telegram_id: adv.telegram_id,
          reward_usd: task.reward,
          payvora_profit_basis: slotProfit,
          referral_commission: Number(slaCreditRes.data?.referral_commission || 0),
          auto_refunded_usd: 0,
          submitted_at: sub.submitted_at,
        });
      }

      return {
        data: {
          success: true,
          sla_hours: slaHours,
          processed_count: items.length,
          items,
        },
        error: null,
      };
    }

    return { data: null, error: { message: `Unhandled RPC ${fnName}` } };
  }
}

async function runTests() {
  console.log("\n========================================================");
  console.log("PAYVORA ADVERTISER TELEGRAM BOT AUTOMATED TEST SUITE");
  console.log("========================================================\n");

  const {
    verifyAdvertiserBotWebhookSecret,
    extractVerifiedTelegramSender,
    syncAdvertiserAccount,
  } = await import("../supabase/functions/_shared/advertiser/auth-and-state.ts");

  const {
    verifyNowPaymentsIpnSignature,
    evaluateDepositPolicy,
    verifyFaucetPayPaymentToken,
    createFaucetPayCallbackSignature,
    verifyFaucetPayCallbackSignature,
    redactWebhookPayload,
    buildFaucetPayCheckoutUrl,
    sortObjectRecursively,
    hmacSha512Hex,
  } = await import("../supabase/functions/_shared/advertiser/payments.ts");

  const { handleAdvertiserMessage, handleAdvertiserCallback } = await import(
    "../supabase/functions/_shared/advertiser/bot-handlers.ts"
  );

  const { notifyAdvertiserOfSubmission, notifyWorkerOfAdvertiserDecision } = await import(
    "../supabase/functions/_shared/advertiser/notifications.ts"
  );

  const { buildMainMenuReplyKeyboard, MAIN_MENU_BUTTONS } = await import(
    "../supabase/functions/_shared/advertiser/bot-ui.ts"
  );

  const { executeAdvertiserSlaAutoApprove } = await import(
    "../supabase/functions/_shared/advertiser/sla.ts"
  );

  const db = new MockPayvoraSupabase();

  // Seed a worker + referrer + active admin + admin-funded task
  const referrerId = crypto.randomUUID();
  const workerId = crypto.randomUUID();
  const unreferredWorkerId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const adminTaskId = crypto.randomUUID();
  const adminSubId = crypto.randomUUID();

  db.users.push(
    { id: referrerId, telegram_id: 4440001, username: "referrer_u", first_name: "Ref", wallet_balance: 0, fractional_referral_remainder: 0, status: "active" },
    { id: workerId, telegram_id: 4440002, username: "worker_u", first_name: "Ali", wallet_balance: 0, referred_by: referrerId, status: "active" },
    { id: unreferredWorkerId, telegram_id: 4440003, username: "solo_worker", first_name: "Solo", wallet_balance: 0, referred_by: null, status: "active" }
  );
  db.referrals.push({ referrer_id: referrerId, referred_user_id: workerId, total_commission_earned: 0 });
  db.admin_users.push({ id: adminId, auth_user_id: adminId, email: "admin@payvora.io", role: "super_admin", status: "active" });
  db.tasks.push({
    id: adminTaskId,
    title: "Official Platform Task",
    reward: 0.1,
    max_completions: 100,
    current_completions: 0,
    status: "active",
    source_type: "admin",
    advertiser_id: null,
    campaign_id: null,
    funding_source: "platform_funded",
    review_owner_type: "admin",
  });
  db.submissions.push({
    id: adminSubId,
    task_id: adminTaskId,
    user_id: workerId,
    status: "pending",
    proof_text: `${workerId}/admin_proof.png`,
  });

  // --------------------------------------------------------------------------
  // TEST 1: Advertiser registration
  // --------------------------------------------------------------------------
  const sender1 = { id: 8100001, username: "adv_one", first_name: "Hodan", language_code: "so" };
  const reg1 = await syncAdvertiserAccount(db, sender1);
  recordTest(
    "ADV-TEST-01",
    "Advertiser registration creates unique account + isolated $0 wallet",
    reg1.isNew && reg1.advertiser.telegram_id === 8100001 && reg1.wallet.available_balance === 0 && db.advertiser_wallets.length === 1,
    "isNew=true, wallet=$0.00",
    `isNew=${reg1.isNew}, bal=${reg1.wallet.available_balance}`
  );

  // --------------------------------------------------------------------------
  // TEST 2: Unauthorized Telegram ID spoofing / invalid webhook secret rejection
  // --------------------------------------------------------------------------
  const badSecretReq = new Request("https://mock.supabase.co/functions/v1/advertiser-bot-webhook", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "wrong-secret" },
  });
  const goodSecretReq = new Request("https://mock.supabase.co/functions/v1/advertiser-bot-webhook", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": mockEnv.ADVERTISER_WEBHOOK_SECRET },
  });
  const groupUpdate = { message: { from: { id: 8100001, is_bot: false }, chat: { id: -100999, type: "supergroup" }, text: "/wallet" } };
  const botSenderUpdate = { message: { from: { id: 999, is_bot: true }, chat: { id: 999, type: "private" }, text: "/wallet" } };
  const spoofPayload = { callback_query: { id: "cb1", from: { id: 8100001, is_bot: false }, message: { chat: { id: 8100001, type: "private" } }, data: "cmp:view:fake_other_id" } };
  const badSecretCheck = verifyAdvertiserBotWebhookSecret(badSecretReq);
  const goodSecretCheck = verifyAdvertiserBotWebhookSecret(goodSecretReq);
  const extGroup = extractVerifiedTelegramSender(groupUpdate);
  const extBot = extractVerifiedTelegramSender(botSenderUpdate);
  const extValid = extractVerifiedTelegramSender(spoofPayload);
  recordTest(
    "ADV-TEST-02",
    "Webhook secret verification & private verified sender extraction reject spoofing/bots/groups",
    !badSecretCheck.ok && badSecretCheck.status === 401 && goodSecretCheck.ok && !extGroup.sender && !extBot.sender && extValid.sender?.id === 8100001,
    "401 on bad secret, group/bot rejected, private sender extracted",
    `bad=${badSecretCheck.status}, grp=${Boolean(extGroup.sender)}, bot=${Boolean(extBot.sender)}`
  );

  // --------------------------------------------------------------------------
  // TEST 3: Duplicate advertiser registration idempotency
  // --------------------------------------------------------------------------
  const regDup = await syncAdvertiserAccount(db, { ...sender1, first_name: "HodanUpdated" });
  recordTest(
    "ADV-TEST-03",
    "Duplicate advertiser registration idempotency preserves single record",
    !regDup.isNew && db.advertisers.length === 1 && regDup.advertiser.id === reg1.advertiser.id && regDup.advertiser.first_name === "HodanUpdated",
    "isNew=false, 1 advertiser row",
    `isNew=${regDup.isNew}, count=${db.advertisers.length}`
  );

  // --------------------------------------------------------------------------
  // TEST 4: Create task with insufficient funds
  // --------------------------------------------------------------------------
  const insuffRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_title: "Follow Channel",
    p_description: "Follow our official Telegram channel",
    p_category: "Telegram",
    p_target_url: "https://t.me/test",
    p_reward_per_worker: 0.05,
    p_total_slots: 10,
    p_proof_instructions: "Upload screenshot",
  });
  recordTest(
    "ADV-TEST-04",
    "Create task with insufficient funds fails cleanly with INSUFFICIENT_FUNDS",
    !insuffRes.data.success && insuffRes.data.code === "INSUFFICIENT_FUNDS" && db.advertiser_campaigns.length === 0,
    "INSUFFICIENT_FUNDS, 0 campaigns created",
    `${insuffRes.data.code}, campaigns=${db.advertiser_campaigns.length}`
  );

  // --------------------------------------------------------------------------
  // TEST 5: Valid NOWPayments webhook credits wallet once + immutable ledger
  // --------------------------------------------------------------------------
  const inv1Id = crypto.randomUUID();
  db.deposit_invoices.push({
    id: inv1Id,
    advertiser_id: reg1.advertiser.id,
    provider: "nowpayments",
    external_order_id: "ADV-ORDER-01",
    external_payment_id: "NP-90001",
    expected_amount_usd: 20.0,
    expected_asset: "USDT",
    expected_network: "TRC20",
    pay_currency_code: "usdttrc20",
    pay_amount: 20.0,
    status: "waiting",
    is_credited: false,
  });
  const nowPayFinishPayload = {
    payment_id: "NP-90001",
    order_id: "ADV-ORDER-01",
    payment_status: "finished",
    pay_currency: "usdttrc20",
    actually_paid: 20.0,
    outcome_currency: "usd",
    outcome_amount: 20.0,
    payin_hash: "0xabc123",
  };
  const validNowSig = await hmacSha512Hex(
    mockEnv.NOWPAYMENTS_IPN_SECRET,
    JSON.stringify(sortObjectRecursively(nowPayFinishPayload))
  );
  const sigCheckOk = await verifyNowPaymentsIpnSignature(nowPayFinishPayload, validNowSig);
  const polFinish = evaluateDepositPolicy({
    providerStatus: "finished",
    expectedUsd: 20.0,
    receivedUsd: 20.0,
    expectedAsset: "USDT",
    receivedAsset: "USDTTRC20",
    underpaymentTolerancePercent: 1.0,
    autoCreditOverpayments: true,
    maxDepositUsd: 5000.0,
  });
  let credit1: any = null;
  if (sigCheckOk.valid && polFinish.action === "credit") {
    credit1 = (await db.rpc("credit_advertiser_deposit_atomic", {
      p_invoice_id: inv1Id,
      p_credit_usd: polFinish.creditUsd,
      p_received_usd: 20.0,
      p_final_status: polFinish.finalStatus,
    })).data;
  }
  const wAfterDep = db.advertiser_wallets.find((w) => w.advertiser_id === reg1.advertiser.id);
  recordTest(
    "ADV-TEST-05",
    "Valid NOWPayments finished IPN credits wallet once & logs immutable ledger",
    sigCheckOk.valid && credit1?.success && !credit1?.already_credited && wAfterDep.available_balance === 20.0 && db.advertiser_wallet_ledger.length === 1,
    "Wallet $20.00, 1 ledger row",
    `Wallet=$${wAfterDep.available_balance}, ledger=${db.advertiser_wallet_ledger.length}`
  );

  // --------------------------------------------------------------------------
  // TEST 6: Pending deposit does NOT credit wallet
  // --------------------------------------------------------------------------
  const pendingStatuses = ["waiting", "confirming", "confirmed", "sending"];
  const pendingAllNoCredit = pendingStatuses.every(
    (st) =>
      evaluateDepositPolicy({
        providerStatus: st,
        expectedUsd: 20,
        receivedUsd: 20,
        expectedAsset: "USDT",
        receivedAsset: "USDTTRC20",
        underpaymentTolerancePercent: 1,
        autoCreditOverpayments: true,
        maxDepositUsd: 5000,
      }).action === "status_only"
  );
  recordTest(
    "ADV-TEST-06",
    "Pending deposit statuses (waiting/confirming/confirmed/sending) never credit wallet",
    pendingAllNoCredit,
    "All status_only",
    pendingAllNoCredit ? "All status_only" : "Unexpected credit"
  );

  // --------------------------------------------------------------------------
  // TEST 7: Failed / expired deposit does NOT credit wallet
  // --------------------------------------------------------------------------
  const failedExpOk = ["failed", "expired"].every(
    (st) =>
      evaluateDepositPolicy({
        providerStatus: st,
        expectedUsd: 20,
        receivedUsd: 0,
        expectedAsset: "USDT",
        receivedAsset: "USDTTRC20",
        underpaymentTolerancePercent: 1,
        autoCreditOverpayments: true,
        maxDepositUsd: 5000,
      }).action === "status_only"
  );
  const directNonFinalRpc = await db.rpc("credit_advertiser_deposit_atomic", {
    p_invoice_id: inv1Id,
    p_credit_usd: 20,
    p_final_status: "failed",
  });
  recordTest(
    "ADV-TEST-07",
    "Failed and expired deposits cannot credit wallet (policy + RPC guard)",
    failedExpOk && !directNonFinalRpc.data.success && directNonFinalRpc.data.code === "NON_FINAL_STATUS",
    "NON_FINAL_STATUS blocked",
    directNonFinalRpc.data.code
  );

  // --------------------------------------------------------------------------
  // TEST 8: Duplicate webhook / callback replay protection
  // --------------------------------------------------------------------------
  const dupCreditRes = await db.rpc("credit_advertiser_deposit_atomic", {
    p_invoice_id: inv1Id,
    p_credit_usd: 20.0,
    p_final_status: "finished",
  });
  recordTest(
    "ADV-TEST-08",
    "Duplicate NOWPayments / FaucetPay credit replay never double-credits",
    dupCreditRes.data.already_credited === true && wAfterDep.available_balance === 20.0 && db.advertiser_wallet_ledger.length === 1,
    "already_credited=true, Wallet remains $20.00",
    `already=${dupCreditRes.data.already_credited}, bal=$${wAfterDep.available_balance}`
  );

  // --------------------------------------------------------------------------
  // TEST 9: Invalid NOWPayments webhook signature + missing secret fail closed + FaucetPay merchant check
  // --------------------------------------------------------------------------
  const tamperedSig = await verifyNowPaymentsIpnSignature(nowPayFinishPayload, "0".repeat(128));
  const missingSecretSig = await verifyNowPaymentsIpnSignature(nowPayFinishPayload, validNowSig, "");
  faucetPayVerifyResponse = {
    valid: true,
    merchant_username: "AttackerMerchant",
    amount1: 100,
    currency1: "USD",
    currency2: "USDT",
    custom: "ADV-FP-1",
    transaction_id: "FP-BAD-1",
    status: "paid",
  };
  const fpMismatch = await verifyFaucetPayPaymentToken("validtokenformat123");
  recordTest(
    "ADV-TEST-09",
    "Invalid/missing NOWPayments HMAC-SHA512 & FaucetPay merchant mismatch rejected",
    !tamperedSig.valid && !missingSecretSig.valid && !fpMismatch.ok && fpMismatch.error === "MERCHANT_USERNAME_MISMATCH",
    "All invalid verifications rejected fail-closed",
    `tamper=${tamperedSig.reason}, fp=${fpMismatch.error}`
  );

  // --------------------------------------------------------------------------
  // TEST 10: Wrong currency / network mismatch
  // --------------------------------------------------------------------------
  const mismatchPolicy = evaluateDepositPolicy({
    providerStatus: "finished",
    expectedUsd: 20,
    receivedUsd: 20,
    expectedAsset: "USDT",
    receivedAsset: "ETH",
    underpaymentTolerancePercent: 1,
    autoCreditOverpayments: true,
    maxDepositUsd: 5000,
  });
  recordTest(
    "ADV-TEST-10",
    "Wrong asset/currency held for reconciliation instead of crediting",
    mismatchPolicy.action === "hold_review" && mismatchPolicy.discrepancy.type === "asset_mismatch",
    "hold_review (asset_mismatch)",
    `${mismatchPolicy.action} (${mismatchPolicy.action === "hold_review" ? mismatchPolicy.discrepancy.type : ""})`
  );

  // --------------------------------------------------------------------------
  // TEST 11: Underpayment handling
  // --------------------------------------------------------------------------
  const underpayBelow = evaluateDepositPolicy({
    providerStatus: "partially_paid",
    expectedUsd: 50,
    receivedUsd: 42,
    expectedAsset: "USDT",
    receivedAsset: "USDTTRC20",
    underpaymentTolerancePercent: 1.0,
    autoCreditOverpayments: true,
    maxDepositUsd: 5000,
  });
  const underpayShortFinish = evaluateDepositPolicy({
    providerStatus: "finished",
    expectedUsd: 50,
    receivedUsd: 45,
    expectedAsset: "USDT",
    receivedAsset: "USDTTRC20",
    underpaymentTolerancePercent: 1.0,
    autoCreditOverpayments: true,
    maxDepositUsd: 5000,
  });
  recordTest(
    "ADV-TEST-11",
    "Underpayment held for review without auto-crediting wallet",
    underpayBelow.action === "hold_review" &&
      underpayBelow.discrepancy.type === "underpayment" &&
      underpayShortFinish.action === "hold_review",
    "Both held as underpayment",
    `partial=${underpayBelow.action}, short=${underpayShortFinish.action}`
  );

  // --------------------------------------------------------------------------
  // TEST 12: Overpayment handling (verified credit + discrepancy recorded)
  // --------------------------------------------------------------------------
  const overpayPolicy = evaluateDepositPolicy({
    providerStatus: "finished",
    expectedUsd: 20,
    receivedUsd: 25,
    expectedAsset: "USDT",
    receivedAsset: "USDTTRC20",
    underpaymentTolerancePercent: 1.0,
    autoCreditOverpayments: true,
    maxDepositUsd: 5000,
  });
  recordTest(
    "ADV-TEST-12",
    "Overpayment credits verified received USD cleanly & flags overpayment reconciliation",
    overpayPolicy.action === "credit" && overpayPolicy.finalStatus === "overpaid" && overpayPolicy.creditUsd === 25,
    "credit $25.00, status=overpaid",
    overpayPolicy.action === "credit" ? `credit $${overpayPolicy.creditUsd}, ${overpayPolicy.finalStatus}` : overpayPolicy.action
  );

  // --------------------------------------------------------------------------
  // TEST 13: Upfront Task Billing (1000 Coins = $1, 5% upfront platform fee)
  // --------------------------------------------------------------------------
  // Reward = 100 Coins ($0.10) x 10 slots = $1.00 worker pool (reserved) + $0.05 upfront fee (charged immediately) = $1.05 total
  const campRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_title: "Join @PayvoraAdvertiserTest",
    p_description: "Join channel and take screenshot",
    p_category: "Telegram",
    p_target_url: "https://t.me/payvoratest",
    p_reward_per_worker: 0.1,
    p_total_slots: 10,
    p_proof_instructions: "Screenshot joined channel",
    p_idempotency_key: "test13_idem_key",
  });
  const advTaskId = campRes.data.task_id;
  const advCampId = campRes.data.campaign_id;
  const createdTask = db.tasks.find((t) => t.id === advTaskId);
  recordTest(
    "ADV-TEST-13",
    "Task creation atomically reserves worker pool ($1.00), charges 5% upfront fee ($0.05), & isolates task",
    campRes.data.success &&
      campRes.data.billing_model === "upfront_fee" &&
      campRes.data.platform_fee_amount === 0.05 &&
      campRes.data.gross_budget === 1.05 &&
      campRes.data.available_balance === 18.95 &&
      campRes.data.reserved_balance === 1.0 &&
      wAfterDep.total_spent === 0.05 &&
      createdTask?.source_type === "advertiser" &&
      createdTask?.funding_source === "advertiser_wallet" &&
      createdTask?.review_owner_type === "advertiser",
    "avail=$18.95, reserved=$1.00, spent_fee=$0.05, source_type=advertiser",
    `avail=$${campRes.data.available_balance}, res=$${campRes.data.reserved_balance}, fee=$${campRes.data.platform_fee_amount}, src=${createdTask?.source_type}`
  );

  // --------------------------------------------------------------------------
  // TEST 14: Concurrent campaign budget race condition defense
  // --------------------------------------------------------------------------
  // Remaining available is $18.95 -> two concurrent tasks each costing $15.75 ($1.50 * 10 + 5% upfront fee)
  const [raceA, raceB] = await Promise.all([
    db.rpc("create_advertiser_campaign_and_task_atomic", {
      p_advertiser_id: reg1.advertiser.id,
      p_title: "Race Task A",
      p_description: "Concurrent budget test A",
      p_category: "Website",
      p_target_url: "https://example.com/a",
      p_reward_per_worker: 1.5,
      p_total_slots: 10,
      p_proof_instructions: "Screenshot",
    }),
    db.rpc("create_advertiser_campaign_and_task_atomic", {
      p_advertiser_id: reg1.advertiser.id,
      p_title: "Race Task B",
      p_description: "Concurrent budget test B",
      p_category: "Website",
      p_target_url: "https://example.com/b",
      p_reward_per_worker: 1.5,
      p_total_slots: 10,
      p_proof_instructions: "Screenshot",
    }),
  ]);
  const raceWinners = [raceA, raceB].filter((r) => r.data.success).length;
  recordTest(
    "ADV-TEST-14",
    "Concurrent campaign budget race condition permits strictly 1 launch (no negative wallet)",
    raceWinners === 1 && wAfterDep.available_balance === 3.2 && wAfterDep.reserved_balance === 16.0 && wAfterDep.total_spent === 0.8,
    "1 winner, avail=$3.20, reserved=$16.00, fee_spent=$0.80",
    `winners=${raceWinners}, avail=$${wAfterDep.available_balance}, res=$${wAfterDep.reserved_balance}, spent=$${wAfterDep.total_spent}`
  );

  // --------------------------------------------------------------------------
  // TEST 15: Worker submission on advertiser task notifies Advertiser Bot with signed screenshot
  // --------------------------------------------------------------------------
  const advSub1Id = crypto.randomUUID();
  db.submissions.push({
    id: advSub1Id,
    task_id: advTaskId,
    user_id: workerId,
    status: "pending",
    proof_text: `${workerId}/proof_shot_1.png`,
    submitted_username: "@worker_u",
    submitted_at: new Date().toISOString(),
    attempt_count: 1,
  });
  sentTelegramCalls.length = 0;
  const notifiedAdv = await notifyAdvertiserOfSubmission(db, {
    taskId: advTaskId,
    submissionId: advSub1Id,
    workerUserId: workerId,
    proofPath: `${workerId}/proof_shot_1.png`,
    submittedUsername: "@worker_u",
    attemptCount: 1,
  });
  const photoCall = sentTelegramCalls.find((c) => c.bot === "advertiser" && c.method === "sendPhoto");
  const hasApproveBtn = JSON.stringify(photoCall?.body?.reply_markup || {}).includes(`sub:app:${advSub1Id}`);
  const hasWebAppInCall = JSON.stringify(sentTelegramCalls).includes("web_app");
  recordTest(
    "ADV-TEST-15",
    "Payvora worker submission notifies owning advertiser in Bot with Approve/Reject & zero web_app",
    notifiedAdv && Boolean(photoCall) && hasApproveBtn && !hasWebAppInCall,
    "sendPhoto with Approve button & zero web_app",
    `notified=${notifiedAdv}, photo=${Boolean(photoCall)}, approveBtn=${hasApproveBtn}, web_app=${hasWebAppInCall}`
  );

  // --------------------------------------------------------------------------
  // TEST 16: Advertiser approval credits worker (+$0.10), pays profit-basis worker referral (+$0.0005 = 10% of $0.005 fee), charges NO duplicate fee
  // --------------------------------------------------------------------------
  const advWorkerBalBefore = db.users.find((u) => u.id === workerId).wallet_balance;
  const refBalBefore = db.users.find((u) => u.id === referrerId).wallet_balance;
  const advApproveRes = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: advSub1Id,
    p_decision: "approved",
    p_reason: "Good screenshot",
  });
  await notifyWorkerOfAdvertiserDecision(db, {
    workerUserId: workerId,
    submissionId: advSub1Id,
    taskId: advTaskId,
    taskTitle: "Join @PayvoraAdvertiserTest",
    decision: "approved",
    rewardUsd: 0.1,
    payvoraProfitUsd: Number(advApproveRes.data.payvora_profit_basis || 0),
    referralCommissionCredited: Number(advApproveRes.data.referral_commission || 0),
  });
  const workerAfter = db.users.find((u) => u.id === workerId);
  const refAfter = db.users.find((u) => u.id === referrerId);
  const campAfterApprove = db.advertiser_campaigns.find((c) => c.id === advCampId);
  recordTest(
    "ADV-TEST-16",
    "Upfront campaign approval credits worker (+$0.10) and pays 10% referral from Payvora profit (+$0.0005), without recharging fee",
    advApproveRes.data.success &&
      round4(workerAfter.wallet_balance - advWorkerBalBefore) === 0.1 &&
      round4(refAfter.wallet_balance - refBalBefore) === 0.0005 &&
      campAfterApprove.spent_amount === 0.15 &&
      campAfterApprove.reserved_remaining === 0.9,
    "worker +$0.10, workerRef +$0.0005 (10% of $0.005 fee), camp spent=$0.15 (fee+payout), res=$0.90",
    `worker=+$${round4(workerAfter.wallet_balance - advWorkerBalBefore)}, workerRef=+$${round4(refAfter.wallet_balance - refBalBefore)}, spent=$${campAfterApprove.spent_amount}, res=$${campAfterApprove.reserved_remaining}`
  );

  // --------------------------------------------------------------------------
  // TEST 17: Advertiser rejecting submission keeps slot open & releases no reserved funds
  // --------------------------------------------------------------------------
  const advSub2Id = crypto.randomUUID();
  db.submissions.push({
    id: advSub2Id,
    task_id: advTaskId,
    user_id: referrerId,
    status: "pending",
    proof_text: `${referrerId}/blurry.png`,
  });
  const reservedBeforeRej = campAfterApprove.reserved_remaining;
  const rejRes = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: advSub2Id,
    p_decision: "rejected",
    p_reason: "Screenshot unclear",
  });
  recordTest(
    "ADV-TEST-17",
    "Advertiser rejection keeps slot open & retains reserved funds for remaining slots",
    rejRes.data.success && rejRes.data.decision === "rejected" && campAfterApprove.reserved_remaining === reservedBeforeRej && createdTask.current_completions === 1,
    `completions=1, reserved=$${reservedBeforeRej}`,
    `completions=${createdTask.current_completions}, reserved=$${campAfterApprove.reserved_remaining}`
  );

  // --------------------------------------------------------------------------
  // TEST 18: Duplicate submission approval attempt blocked
  // --------------------------------------------------------------------------
  const dupApprove = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: advSub1Id,
    p_decision: "approved",
  });
  recordTest(
    "ADV-TEST-18",
    "Duplicate submission approval blocked with ALREADY_REVIEWED",
    !dupApprove.data.success && dupApprove.data.code === "ALREADY_REVIEWED",
    "ALREADY_REVIEWED",
    dupApprove.data.code
  );

  // --------------------------------------------------------------------------
  // TEST 19: Advertiser trying to approve ANOTHER advertiser's task submission
  // --------------------------------------------------------------------------
  const reg2 = await syncAdvertiserAccount(db, { id: 8200002, username: "adv_two", first_name: "Other" });
  const advSub3Id = crypto.randomUUID();
  db.submissions.push({ id: advSub3Id, task_id: advTaskId, user_id: workerId, status: "pending", proof_text: "x.png" });
  const crossAdv = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg2.advertiser.id,
    p_submission_id: advSub3Id,
    p_decision: "approved",
  });
  recordTest(
    "ADV-TEST-19",
    "Cross-advertiser submission approval blocked (UNAUTHORIZED_TASK_OWNERSHIP)",
    !crossAdv.data.success && crossAdv.data.code === "UNAUTHORIZED_TASK_OWNERSHIP",
    "UNAUTHORIZED_TASK_OWNERSHIP",
    crossAdv.data.code
  );

  // --------------------------------------------------------------------------
  // TEST 20: Advertiser trying to approve an ADMIN-created task
  // --------------------------------------------------------------------------
  const advOnAdminTask = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: adminSubId,
    p_decision: "approved",
  });
  recordTest(
    "ADV-TEST-20",
    "Advertiser cannot approve admin-funded platform task (UNAUTHORIZED_TASK_OWNERSHIP)",
    !advOnAdminTask.data.success && advOnAdminTask.data.code === "UNAUTHORIZED_TASK_OWNERSHIP",
    "UNAUTHORIZED_TASK_OWNERSHIP",
    advOnAdminTask.data.code
  );

  // --------------------------------------------------------------------------
  // TEST 21: Admin trying to pay/approve an advertiser-created task blocked
  // --------------------------------------------------------------------------
  const adminOnAdvTask = await db.rpc("admin_review_submission", {
    p_admin_id: adminId,
    p_submission_id: advSub3Id,
    p_decision: "approved",
  });
  const verifySubSrc = fs.readFileSync(path.join(process.cwd(), "supabase/functions/verify_task_submission/index.ts"), "utf8");
  const adminApiSrc = fs.readFileSync(path.join(process.cwd(), "supabase/functions/admin_api/index.ts"), "utf8");
  const edgeIsolationEnforced =
    verifySubSrc.includes("ADVERTISER_TASK_ISOLATED") && adminApiSrc.includes("ADVERTISER_TASK_ISOLATED");
  recordTest(
    "ADV-TEST-21",
    "Admin blocked from paying/approving advertiser tasks (RPC + verify_task_submission + admin_api)",
    !adminOnAdvTask.data.success && adminOnAdvTask.data.code === "ADVERTISER_TASK_ISOLATED" && edgeIsolationEnforced,
    "ADVERTISER_TASK_ISOLATED in RPC & both Edge Functions",
    `rpc=${adminOnAdvTask.data.code}, edge=${edgeIsolationEnforced}`
  );

  // --------------------------------------------------------------------------
  // TEST 22: Campaign cancellation & unspent worker pool refund (keeping pending held -> post-review refund)
  // --------------------------------------------------------------------------
  // advSub3Id is still pending on advCampId (reserved_remaining = 0.90, avail = 3.20)
  // 1 slot = 0.10 worker reward held for advSub3Id -> refund 0.90 - 0.10 = 0.80 immediately!
  const cancelRes = await db.rpc("update_advertiser_campaign_status_atomic", {
    p_campaign_id: advCampId,
    p_actor_type: "advertiser",
    p_actor_id: reg1.advertiser.id,
    p_new_status: "cancelled",
  });
  // Now approve the final pending submission advSub3Id -> releases 0.10 -> 0 remaining -> task archived
  const settleFinal = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: advSub3Id,
    p_decision: "approved",
  });
  recordTest(
    "ADV-TEST-22",
    "Campaign cancellation refunds unencumbered worker budget ($0.80) while holding 1 pending slot ($0.10)",
    cancelRes.data.success &&
      cancelRes.data.refunded_amount === 0.8 &&
      cancelRes.data.pending_held_count === 1 &&
      settleFinal.data.success &&
      campAfterApprove.reserved_remaining === 0,
    "Refunded=$0.80, held=1, remaining after settle=$0",
    `refund=$${cancelRes.data.refunded_amount}, held=${cancelRes.data.pending_held_count}, rem=$${campAfterApprove.reserved_remaining}`
  );

  // --------------------------------------------------------------------------
  // TEST 23: RLS, SQL Immutability, & Pure Telegram Bot UI (ZERO web_app buttons)
  // --------------------------------------------------------------------------
  const migrationSql = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/20260604000000_advertiser_bot_and_deposits.sql"),
    "utf8"
  );
  const botFiles = [
    "supabase/functions/advertiser-bot-webhook/index.ts",
    "supabase/functions/_shared/advertiser/auth-and-state.ts",
    "supabase/functions/_shared/advertiser/bot-ui.ts",
    "supabase/functions/_shared/advertiser/i18n.ts",
    "supabase/functions/_shared/advertiser/bot-handlers.ts",
    "supabase/functions/_shared/advertiser/notifications.ts",
  ];
  const hasAnyWebApp = botFiles.some((rel) => {
    const txt = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    return /\bweb_app\b/i.test(txt.replace(/ZERO `web_app` buttons/g, ""));
  });
  const requiredRlsTables = [
    "advertisers",
    "advertiser_wallets",
    "advertiser_wallet_ledger",
    "advertiser_bot_sessions",
    "advertiser_telegram_updates",
    "payment_providers",
    "deposit_invoices",
    "payment_events",
    "webhook_logs",
    "payment_reconciliation_logs",
    "advertiser_campaigns",
    "task_reviews",
    "advertiser_notifications",
  ];
  const allRlsEnabled = requiredRlsTables.every((t) =>
    migrationSql.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`)
  );
  const hasLedgerTrigger = migrationSql.includes("trg_advertiser_wallet_ledger_immutable");
  const revokesPublic =
    migrationSql.includes("REVOKE EXECUTE ON FUNCTION public.credit_advertiser_deposit_atomic") &&
    migrationSql.includes("REVOKE EXECUTE ON FUNCTION public.create_advertiser_campaign_and_task_atomic") &&
    migrationSql.includes("REVOKE EXECUTE ON FUNCTION public.advertiser_review_submission_atomic") &&
    migrationSql.includes("REVOKE EXECUTE ON FUNCTION public.update_advertiser_campaign_status_atomic");

  // Also test real bot message handler dispatch for /start (ReplyKeyboardMarkup), ReplyKeyboard taps, & callback compatibility
  const advCtx = {
    supabaseAdmin: db,
    advertiser: reg1.advertiser,
    wallet: wAfterDep,
    config: db.app_settings[0].value,
    chatId: reg1.advertiser.telegram_id,
    clientIp: "127.0.0.1",
    lang: "en" as const,
  };
  sentTelegramCalls.length = 0;
  await handleAdvertiserMessage(advCtx, "/start");
  const startCall = sentTelegramCalls[0];
  const replyMarkup = startCall?.body?.reply_markup;
  const twoColumnsValid =
    Array.isArray(replyMarkup?.keyboard) &&
    replyMarkup.keyboard.length === 5 &&
    replyMarkup.keyboard.slice(0, 4).every((row: any[]) => row.length === 2) &&
    replyMarkup.keyboard[4].length === 1;
  const replyKeyboardFlagsValid =
    replyMarkup?.resize_keyboard === true &&
    replyMarkup?.is_persistent === true &&
    !replyMarkup?.one_time_keyboard &&
    !replyMarkup?.inline_keyboard &&
    startCall?.method === "sendMessage";

  // Simulate mid-wizard interruption via Android ReplyKeyboard tap (with variation selector stripped)
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.CREATE_TASK);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.WALLET.replace(/\uFE0F/g, ""));
  const walletAfterTapCall = sentTelegramCalls[sentTelegramCalls.length - 1];
  const tapClearedSessionAndOpenedWallet =
    String(walletAfterTapCall?.body?.text || "").includes("My Advertiser Wallet") &&
    db.advertiser_bot_sessions.find((s: any) => s.telegram_id === reg1.advertiser.telegram_id)?.state === "idle";

  // Verify all 9 ReplyKeyboard labels route cleanly and preserve callback_query support
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.ACCOUNT);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.DEPOSIT);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.CAMPAIGNS);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.TASKS);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.SUBMISSIONS);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.HISTORY);
  await handleAdvertiserMessage(advCtx, MAIN_MENU_BUTTONS.HELP);
  await handleAdvertiserCallback(advCtx, { id: "cb_wallet_1", message: { message_id: 10 }, data: "menu:wallet" });
  await handleAdvertiserCallback(advCtx, { id: "cb_home_1", message: { message_id: 11 }, data: "menu:home" });
  const homeCbCall = sentTelegramCalls[sentTelegramCalls.length - 1];
  const homeCbUsesReplyKeyboard =
    homeCbCall?.method === "sendMessage" &&
    Array.isArray(homeCbCall?.body?.reply_markup?.keyboard) &&
    !homeCbCall?.body?.reply_markup?.inline_keyboard;

  const mainMenuButtons = buildMainMenuReplyKeyboard().keyboard.flat();
  const has9MenuItems = mainMenuButtons.length === 9;

  recordTest(
    "ADV-TEST-23",
    "RLS on 13 tables, immutable ledger, 2-col persistent ReplyKeyboardMarkup, 9 handlers, ZERO web_app",
    allRlsEnabled &&
      hasLedgerTrigger &&
      revokesPublic &&
      !hasAnyWebApp &&
      has9MenuItems &&
      twoColumnsValid &&
      replyKeyboardFlagsValid &&
      tapClearedSessionAndOpenedWallet &&
      homeCbUsesReplyKeyboard,
    "RLS=13/13, ReplyKeyboard(2-col, resize, persistent, no inline), tap-routing=true, web_app=false",
    `rls=${allRlsEnabled}, 2col=${twoColumnsValid}, flags=${replyKeyboardFlagsValid}, tap=${tapClearedSessionAndOpenedWallet}, homeCb=${homeCbUsesReplyKeyboard}, webApp=${hasAnyWebApp}`
  );

  // --------------------------------------------------------------------------
  // TEST 24: FaucetPay Checkout URL never leaks FAUCETPAY_IPN_SECRET & binds cb_sig per order
  // --------------------------------------------------------------------------
  const fpOrderId = "ADV-FP-SECRET-TEST-1";
  const fpCbSig = await createFaucetPayCallbackSignature(fpOrderId, mockEnv.FAUCETPAY_IPN_SECRET);
  const fpCallbackUrl = `https://example.supabase.co/functions/v1/faucetpay-webhook?order_id=${encodeURIComponent(fpOrderId)}&cb_sig=${fpCbSig}`;
  const fpUrlBuilt = buildFaucetPayCheckoutUrl({
    amountUsd: 10,
    currencyCode: "USDT",
    orderId: fpOrderId,
    description: "Payvora Advertiser Deposit",
    callbackUrl: fpCallbackUrl,
  });
  const noSecretLeakInCheckout =
    Boolean(fpUrlBuilt.ok && fpUrlBuilt.checkoutUrl) &&
    !String(fpUrlBuilt.checkoutUrl).includes(mockEnv.FAUCETPAY_IPN_SECRET) &&
    String(fpUrlBuilt.checkoutUrl).includes("cb_sig%3D");
  const botHandlersSrc = fs.readFileSync(
    path.join(process.cwd(), "supabase/functions/_shared/advertiser/bot-handlers.ts"),
    "utf8"
  );
  const noRawSecretInBotHandlers = !botHandlersSrc.includes("?secret=");
  const sigMatchesSameOrder = await verifyFaucetPayCallbackSignature(fpOrderId, fpCbSig, mockEnv.FAUCETPAY_IPN_SECRET);
  const sigFailsCrossOrder = !(await verifyFaucetPayCallbackSignature("ADV-FP-OTHER-ORDER", fpCbSig, mockEnv.FAUCETPAY_IPN_SECRET));
  const redactedBody = redactWebhookPayload({ token: "tok_secret_123", secret: "s3cr3t", order_id: fpOrderId });
  const redactionOk = redactedBody.token === "[REDACTED]" && redactedBody.secret === "[REDACTED]" && redactedBody.order_id === fpOrderId;

  recordTest(
    "ADV-TEST-24",
    "FaucetPay checkout binds per-order HMAC cb_sig without leaking FAUCETPAY_IPN_SECRET & redacts logs",
    noSecretLeakInCheckout && noRawSecretInBotHandlers && sigMatchesSameOrder && sigFailsCrossOrder && redactionOk,
    "noSecretLeak=true, perOrderHmac=true, crossOrderBlocked=true, logRedacted=true",
    `noLeak=${noSecretLeakInCheckout}, noRaw=${noRawSecretInBotHandlers}, match=${sigMatchesSameOrder}, crossFail=${sigFailsCrossOrder}, redact=${redactionOk}`
  );

  // --------------------------------------------------------------------------
  // TEST 25: 72h Advertiser Review SLA Auto-Approve pays stale worker & preserves fresh pending
  // --------------------------------------------------------------------------
  await db.rpc("credit_advertiser_deposit_atomic", {
    p_invoice_id: (() => {
      const invId = crypto.randomUUID();
      db.deposit_invoices.push({
        id: invId,
        advertiser_id: reg2.advertiser.id,
        provider: "nowpayments",
        external_order_id: `SLA-DEP-${Date.now()}`,
        expected_amount_usd: 10,
        expected_asset: "USDT",
        expected_network: "TRC20",
        status: "waiting",
        is_credited: false,
      });
      return invId;
    })(),
    p_credit_usd: 10.0,
    p_received_usd: 10.0,
    p_final_status: "finished",
  });
  const slaCampRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: reg2.advertiser.id,
    p_title: "SLA Auto-Approve Task",
    p_description: "Verify 72h SLA automatic worker payout",
    p_category: "Telegram",
    p_target_url: "https://t.me/payvora_sla_test",
    p_reward_per_worker: 0.25,
    p_total_slots: 10,
    p_proof_instructions: "Upload proof",
  });
  const slaTask = db.tasks.find((t) => t.id === slaCampRes.data?.task_id);
  const staleSubId = crypto.randomUUID();
  const freshSubId = crypto.randomUUID();
  const staleTime = new Date(Date.now() - 75 * 3600 * 1000).toISOString();
  const freshTime = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  if (slaTask) {
    db.submissions.push(
      {
        id: staleSubId,
        task_id: slaTask.id,
        user_id: workerId,
        proof_text: "https://example.com/stale-proof.png",
        status: "pending",
        submitted_at: staleTime,
      },
      {
        id: freshSubId,
        task_id: slaTask.id,
        user_id: workerId,
        proof_text: "https://example.com/fresh-proof.png",
        status: "pending",
        submitted_at: freshTime,
      }
    );
  }

  const workerBeforeSla = db.users.find((u) => u.id === workerId)?.wallet_balance || 0;
  const referrerBeforeSla = db.users.find((u) => u.id === referrerId)?.wallet_balance || 0;
  const advSentCountBefore = db.advertiser_notifications.length;
  const slaRun = await executeAdvertiserSlaAutoApprove(db as any);
  const staleSubAfter = db.submissions.find((s) => s.id === staleSubId);
  const freshSubAfter = db.submissions.find((s) => s.id === freshSubId);
  const workerAfterSla = db.users.find((u) => u.id === workerId)?.wallet_balance || 0;
  const referrerAfterSla = db.users.find((u) => u.id === referrerId)?.wallet_balance || 0;
  const slaReviewRow = db.task_reviews.find((r) => r.submission_id === staleSubId && r.reviewer_type === "system_sla");
  const advNotifiedSla = db.advertiser_notifications.length > advSentCountBefore;

  const slaPassed =
    Boolean(slaTask) &&
    slaRun.slaHours === 72 &&
    slaRun.processedCount === 1 &&
    staleSubAfter?.status === "approved" &&
    freshSubAfter?.status === "pending" &&
    round4(workerAfterSla - workerBeforeSla) === 0.25 &&
    round4(referrerAfterSla - referrerBeforeSla) === 0.0012 &&
    Boolean(slaReviewRow) &&
    advNotifiedSla;

  recordTest(
    "ADV-TEST-25",
    "72h Advertiser SLA auto-approves >72h pending submission, pays worker ($0.25) & profit-basis ref ($0.0012) without fee leak, skips <72h",
    slaPassed,
    "sla=72h, count=1, stale=approved, fresh=pending, paid=$0.25, workerRef=$0.0012, review=system_sla",
    `sla=${slaRun.slaHours}, count=${slaRun.processedCount}, stale=${staleSubAfter?.status}, fresh=${freshSubAfter?.status}, paid=${round4(workerAfterSla - workerBeforeSla)}, workerRefPaid=${round4(referrerAfterSla - referrerBeforeSla)}, review=${Boolean(slaReviewRow)}, advNotif=${advNotifiedSla}`
  );

  // --------------------------------------------------------------------------
  // TEST 26: Admin toggle hides FaucetPay or NOWPayments (or both) in Advertiser Deposit Menu
  // --------------------------------------------------------------------------
  const advCfgSetting = db.app_settings.find((s) => s.key === "advertiser_config");
  const { loadAdvertiserRuntimeConfig } = await import("../supabase/functions/_shared/advertiser/auth-and-state.ts");

  // Case 1: Hide FaucetPay, keep NOWPayments visible
  advCfgSetting.value.enable_nowpayments_deposit = true;
  advCfgSetting.value.enable_faucetpay_deposit = false;
  const cfgNoFp = await loadAdvertiserRuntimeConfig(db as any);
  const callsBeforeMenu1 = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgNoFp,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-hide-fp-1", data: "menu:deposit", message: { message_id: 901 } }
  );
  const menuCall1 = sentTelegramCalls.slice(callsBeforeMenu1).at(-1);
  const kb1 = JSON.stringify(menuCall1?.body?.reply_markup?.inline_keyboard || []);
  const onlyNowShown = kb1.includes("dep:prov:nowpayments") && !kb1.includes("dep:prov:faucetpay");

  // Also test stale FaucetPay callback gets blocked
  const callsBeforeBlockFp = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgNoFp,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-stale-fp-1", data: "dep:prov:faucetpay", message: { message_id: 902 } }
  );
  const blockFpCall = sentTelegramCalls.slice(callsBeforeBlockFp).at(-1);
  const fpBlockedMsg = String(blockFpCall?.body?.text || "").includes("Temporarily Disabled");

  // Case 2: Hide NOWPayments, keep FaucetPay visible
  advCfgSetting.value.enable_nowpayments_deposit = false;
  advCfgSetting.value.enable_faucetpay_deposit = true;
  const cfgNoNow = await loadAdvertiserRuntimeConfig(db as any);
  const callsBeforeMenu2 = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgNoNow,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-hide-now-1", data: "menu:deposit", message: { message_id: 903 } }
  );
  const menuCall2 = sentTelegramCalls.slice(callsBeforeMenu2).at(-1);
  const kb2 = JSON.stringify(menuCall2?.body?.reply_markup?.inline_keyboard || []);
  const onlyFpShown = kb2.includes("dep:prov:faucetpay") && !kb2.includes("dep:prov:nowpayments");

  // Case 3: Both hidden
  advCfgSetting.value.enable_nowpayments_deposit = false;
  advCfgSetting.value.enable_faucetpay_deposit = false;
  const cfgNone = await loadAdvertiserRuntimeConfig(db as any);
  const callsBeforeMenu3 = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgNone,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-hide-both-1", data: "menu:deposit", message: { message_id: 904 } }
  );
  const menuCall3 = sentTelegramCalls.slice(callsBeforeMenu3).at(-1);
  const kb3 = JSON.stringify(menuCall3?.body?.reply_markup?.inline_keyboard || []);
  const bothHiddenClean =
    !kb3.includes("dep:prov:faucetpay") &&
    !kb3.includes("dep:prov:nowpayments") &&
    String(menuCall3?.body?.text || "").includes("paused");

  // Restore defaults
  advCfgSetting.value.enable_nowpayments_deposit = true;
  advCfgSetting.value.enable_faucetpay_deposit = true;

  recordTest(
    "ADV-TEST-26",
    "Admin can independently hide FaucetPay or NOWPayments (or both) in Advertiser Deposit menu & block stale callbacks",
    onlyNowShown && fpBlockedMsg && onlyFpShown && bothHiddenClean,
    "onlyNow=true, fpBlocked=true, onlyFp=true, bothHidden=true",
    `onlyNow=${onlyNowShown}, fpBlocked=${fpBlockedMsg}, onlyFp=${onlyFpShown}, bothHidden=${bothHiddenClean}`
  );

  // ------------------------------------------------------------------
  // TEST 27: Deposit QR Code PNG generation & Telegram sendPhoto + fallback
  // ------------------------------------------------------------------
  const { saveBotSession } = await import("../supabase/functions/_shared/advertiser/auth-and-state.ts");
  const isValidPng = (bytes: Uint8Array | null | undefined) => {
    if (!bytes || bytes.length < 1000 || bytes.length > 100_000) return false;
    if (bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    const bitDepth = bytes[24];
    const colorType = bytes[25];
    return width === 840 && height === 560 && bitDepth === 8 && colorType === 2;
  };

  // 27a. NOWPayments QR deposit invoice
  await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_enter_amount", {
    provider: "nowpayments",
    asset: "USDT",
    network: "TRC20",
    providerCode: "usdttrc20",
  });
  const cfgAllEnabled = await loadAdvertiserRuntimeConfig(db as any);
  const callsBeforeNowQr = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-dep-now-qr", data: "dep:amt:25", message: { message_id: 950 } }
  );
  const nowQrCalls = sentTelegramCalls.slice(callsBeforeNowQr);
  const nowPhotoCall = nowQrCalls.find((c) => c.method === "sendPhoto") as any;
  const nowDeletePrompt = nowQrCalls.some((c) => c.method === "deleteMessage" && c.body?.message_id === 950);
  const nowQrValid =
    isValidPng(nowPhotoCall?.photoBytes) &&
    String(nowPhotoCall?.body?.caption || "").includes("TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf") &&
    String(nowPhotoCall?.body?.caption || "").length <= 1024 &&
    !JSON.stringify(nowPhotoCall?.body?.reply_markup || {}).includes("web_app");

  // 27b. FaucetPay QR deposit invoice
  await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_enter_amount", {
    provider: "faucetpay",
    asset: "USDT",
    network: "FaucetPay",
    providerCode: "USDT",
  });
  const callsBeforeFpQr = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-dep-fp-qr", data: "dep:amt:50", message: { message_id: 951 } }
  );
  const fpQrCalls = sentTelegramCalls.slice(callsBeforeFpQr);
  const fpPhotoCall = fpQrCalls.find((c) => c.method === "sendPhoto") as any;
  const fpQrValid =
    isValidPng(fpPhotoCall?.photoBytes) &&
    String(fpPhotoCall?.body?.caption || "").length <= 1024 &&
    JSON.stringify(fpPhotoCall?.body?.reply_markup || {}).includes("https://faucetpay.io/merchant/webscr") &&
    !JSON.stringify(fpPhotoCall?.body?.reply_markup || {}).includes("web_app");

  // 27c. Fallback to clean text message if sendPhoto fails
  mockFailTelegramSendPhoto = true;
  await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_enter_amount", {
    provider: "nowpayments",
    asset: "USDT",
    network: "TRC20",
    providerCode: "usdttrc20",
  });
  const callsBeforeFallback = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-dep-qr-fallback", data: "dep:amt:25", message: { message_id: 952 } }
  );
  mockFailTelegramSendPhoto = false;
  const fallbackCalls = sentTelegramCalls.slice(callsBeforeFallback);
  const fallbackMsg = fallbackCalls.find((c) => c.method === "editMessageText" || c.method === "sendMessage");
  const fallbackValid =
    Boolean(fallbackMsg) &&
    String(fallbackMsg?.body?.text || "").includes("TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf");

  recordTest(
    "ADV-TEST-27",
    "NOWPayments & FaucetPay deposit invoices send valid scannable QR PNG via sendPhoto + safe text fallback",
    nowQrValid && nowDeletePrompt && fpQrValid && fallbackValid,
    "nowQr=true, deletePrompt=true, fpQr=true, fallback=true",
    `nowQr=${nowQrValid}, deletePrompt=${nowDeletePrompt}, fpQr=${fpQrValid}, fallback=${fallbackValid}`
  );

  // ------------------------------------------------------------------
  // TEST 28: Upfront billing minimums (10 tasks, $0.05) + exact prompt example math
  // ------------------------------------------------------------------
  const referredAdvSync = await syncAdvertiserAccount(
    db,
    { id: 8300003, username: "referred_adv", first_name: "Nadia" },
    4440001 // referrerId's telegram_id
  );
  const selfRefSync = await syncAdvertiserAccount(
    db,
    { id: 4440001, username: "self_adv", first_name: "SelfRef" },
    4440001 // attempted self-referral must be rejected
  );
  await db.rpc("credit_advertiser_deposit_atomic", {
    p_invoice_id: (() => {
      const invId = crypto.randomUUID();
      db.deposit_invoices.push({
        id: invId,
        advertiser_id: referredAdvSync.advertiser.id,
        provider: "nowpayments",
        external_order_id: `REF-ADV-DEP-${Date.now()}`,
        expected_amount_usd: 10,
        expected_asset: "USDT",
        expected_network: "TRC20",
        status: "waiting",
        is_credited: false,
      });
      return invId;
    })(),
    p_credit_usd: 10.0,
    p_received_usd: 10.0,
    p_final_status: "finished",
  });

  const rejectSlots9 = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: referredAdvSync.advertiser.id,
    p_title: "Too Few Slots",
    p_description: "Should fail min slots 10",
    p_category: "Telegram",
    p_reward_per_worker: 0.05,
    p_total_slots: 9,
  });
  const rejectReward049 = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: referredAdvSync.advertiser.id,
    p_title: "Too Low Reward",
    p_description: "Should fail min reward $0.05",
    p_category: "Telegram",
    p_reward_per_worker: 0.049,
    p_total_slots: 10,
  });

  // Exact prompt example: 10 tasks x $0.05 = $0.50 worker pool, $0.025 fee, $0.525 total, $0.0025 ref comm, $0.0225 net
  const exampleCampIdem = "prompt_example_10x005_key";
  const exampleCampRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: referredAdvSync.advertiser.id,
    p_title: "Exact Math Verification",
    p_description: "10 tasks x $0.05",
    p_category: "Telegram",
    p_reward_per_worker: 0.05,
    p_total_slots: 10,
    p_idempotency_key: exampleCampIdem,
  });
  const exampleCommRow = db.advertiser_referral_commissions.find(
    (c) => c.campaign_id === exampleCampRes.data?.campaign_id
  );
  recordTest(
    "ADV-TEST-28",
    "Enforces >=10 tasks & >=$0.05 minimums, blocks self-referral, and matches exact $0.50/$0.025/$0.525/$0.0025/$0.0225 math",
    !rejectSlots9.data.success &&
      rejectSlots9.data.code === "INVALID_SLOTS" &&
      !rejectReward049.data.success &&
      rejectReward049.data.code === "INVALID_REWARD" &&
      referredAdvSync.advertiser.referred_by_user_id === referrerId &&
      !selfRefSync.advertiser.referred_by_user_id &&
      exampleCampRes.data.success &&
      exampleCampRes.data.worker_pool_amount === 0.5 &&
      exampleCampRes.data.platform_fee_amount === 0.025 &&
      exampleCampRes.data.gross_budget === 0.525 &&
      exampleCampRes.data.referral_commission_amount === 0.0025 &&
      exampleCampRes.data.payvora_net_revenue === 0.0225 &&
      exampleCommRow?.status === "pending",
    "9 slots/0.049 rejected, self-ref null, pool=$0.50, fee=$0.025, tot=$0.525, ref=$0.0025 (pending), net=$0.0225",
    `s9=${rejectSlots9.data.code}, r049=${rejectReward049.data.code}, selfRef=${selfRefSync.advertiser.referred_by_user_id}, fee=${exampleCampRes.data.platform_fee_amount}, ref=${exampleCampRes.data.referral_commission_amount}, net=${exampleCampRes.data.payvora_net_revenue}`
  );

  // ------------------------------------------------------------------
  // TEST 29: Idempotent campaign creation replay + Offerwall referral preservation
  // ------------------------------------------------------------------
  const referredAdvWallet = db.advertiser_wallets.find((w) => w.advertiser_id === referredAdvSync.advertiser.id);
  const availBeforeReplay = referredAdvWallet.available_balance;
  const replayCampRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: referredAdvSync.advertiser.id,
    p_title: "Exact Math Verification",
    p_description: "10 tasks x $0.05",
    p_category: "Telegram",
    p_reward_per_worker: 0.05,
    p_total_slots: 10,
    p_idempotency_key: exampleCampIdem,
  });
  // Verify Offerwall referral bonus still works (p_skip_referral = false)
  const offerRefBefore = db.users.find((u) => u.id === referrerId).wallet_balance;
  await db.rpc("atomic_wallet_credit", {
    p_user_id: workerId,
    p_amount: 1.0,
    p_type: "offer_reward",
    p_idempotency_key: "offer_preserve_test_1",
    p_reference_id: "offer_1",
    p_description: "Offerwall reward",
    p_skip_referral: false,
  });
  const offerRefAfter = db.users.find((u) => u.id === referrerId).wallet_balance;
  recordTest(
    "ADV-TEST-29",
    "Campaign creation idempotency prevents duplicate charges & commissions; Offerwall referrals remain untouched (+10%)",
    replayCampRes.data.success &&
      replayCampRes.data.already_processed === true &&
      replayCampRes.data.campaign_id === exampleCampRes.data.campaign_id &&
      referredAdvWallet.available_balance === availBeforeReplay &&
      round4(offerRefAfter - offerRefBefore) === 0.1,
    "already_processed=true, zero extra debit, Offerwall ref +$0.10",
    `replay=${replayCampRes.data.already_processed}, balUnchanged=${referredAdvWallet.available_balance === availBeforeReplay}, offerRef=+$${round4(offerRefAfter - offerRefBefore)}`
  );

  // ------------------------------------------------------------------
  // TEST 30: Campaign completion releases pending $0.0025 referral commission to referrer wallet (zero rounding loss)
  // ------------------------------------------------------------------
  const refBalPreRelease = db.users.find((u) => u.id === referrerId).wallet_balance;
  for (let i = 0; i < 10; i++) {
    const sId = crypto.randomUUID();
    db.submissions.push({
      id: sId,
      task_id: exampleCampRes.data.task_id,
      user_id: unreferredWorkerId,
      status: "pending",
      proof_text: `shot_${i}.png`,
      submitted_at: new Date().toISOString(),
    });
    await db.rpc("advertiser_review_submission_atomic", {
      p_advertiser_id: referredAdvSync.advertiser.id,
      p_submission_id: sId,
      p_decision: "approved",
    });
  }
  const refBalPostRelease = db.users.find((u) => u.id === referrerId).wallet_balance;
  const exampleCampAfterAll = db.advertiser_campaigns.find((c) => c.id === exampleCampRes.data.campaign_id);
  recordTest(
    "ADV-TEST-30",
    "Completed campaign releases pending $0.0025 referral commission accurately to referrer USD balance",
    exampleCampAfterAll.status === "completed" &&
      exampleCommRow.status === "available" &&
      round4(refBalPostRelease - refBalPreRelease) === 0.0025 &&
      exampleCampAfterAll.reserved_remaining === 0,
    "status=completed, comm=available, referrer +$0.0025, reserved_remaining=$0",
    `status=${exampleCampAfterAll.status}, commStatus=${exampleCommRow.status}, refPaid=+$${round4(refBalPostRelease - refBalPreRelease)}, rem=$${exampleCampAfterAll.reserved_remaining}`
  );

  // ------------------------------------------------------------------
  // TEST 31: Sub-4-decimal referral accumulation (fractional_referral_remainder) prevents micro-loss
  // ------------------------------------------------------------------
  // Create two campaigns at 10 slots x $0.055 -> worker_pool=$0.55, fee=$0.0275, 10% comm=$0.00275!
  // Campaign 1: $0.0027 credited immediately + $0.00005000 saved in fractional_referral_remainder
  // Campaign 2: $0.00275 + $0.00005 = $0.0028 credited immediately + remainder returns to 0!
  const refUserObj = db.users.find((u) => u.id === referrerId);
  const remBeforeAdvTest31 = round8(Number(refUserObj.fractional_referral_remainder || 0));
  refUserObj.fractional_referral_remainder = 0;
  const balBeforeSubCent = refUserObj.wallet_balance;
  const microCamps: string[] = [];
  for (let cIdx = 0; cIdx < 2; cIdx++) {
    const mc = await db.rpc("create_advertiser_campaign_and_task_atomic", {
      p_advertiser_id: referredAdvSync.advertiser.id,
      p_title: `Micro Precision Camp ${cIdx + 1}`,
      p_description: "10 x $0.055",
      p_category: "Website",
      p_reward_per_worker: 0.055,
      p_total_slots: 10,
      p_idempotency_key: `micro_prec_${cIdx + 1}`,
    });
    microCamps.push(mc.data.campaign_id);
    for (let sIdx = 0; sIdx < 10; sIdx++) {
      const subId = crypto.randomUUID();
      db.submissions.push({
        id: subId,
        task_id: mc.data.task_id,
        user_id: unreferredWorkerId,
        status: "pending",
        proof_text: `m_${cIdx}_${sIdx}.png`,
      });
      await db.rpc("advertiser_review_submission_atomic", {
        p_advertiser_id: referredAdvSync.advertiser.id,
        p_submission_id: subId,
        p_decision: "approved",
      });
    }
    if (cIdx === 0) {
      // Check intermediate remainder = 0.00005 after first campaign
      if (refUserObj.fractional_referral_remainder !== 0.00005) {
        throw new Error(`Expected intermediate remainder 0.00005, got ${refUserObj.fractional_referral_remainder}`);
      }
    }
  }
  const balAfterSubCent = refUserObj.wallet_balance;
  recordTest(
    "ADV-TEST-31",
    "8-decimal fractional accumulator preserves sub-4-decimal $0.00005 remainder across campaigns & pays full $0.0055",
    round4(balAfterSubCent - balBeforeSubCent) === 0.0055 && refUserObj.fractional_referral_remainder === 0,
    "paid total=+$0.0055 ($0.0027 + $0.0028), final remainder=0",
    `paid=+$${round4(balAfterSubCent - balBeforeSubCent)}, remainder=${refUserObj.fractional_referral_remainder}`
  );
  refUserObj.fractional_referral_remainder = remBeforeAdvTest31;

  // ------------------------------------------------------------------
  // TEST 32: Cancellation preserves upfront fee; Admin fee refund reverses proportional referral commission
  // ------------------------------------------------------------------
  const availBeforeRefundFlow = referredAdvWallet.available_balance;
  const partialCamp = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: referredAdvSync.advertiser.id,
    p_title: "Cancel + Fee Refund Test",
    p_description: "10 x $0.10",
    p_category: "Telegram",
    p_reward_per_worker: 0.1,
    p_total_slots: 10,
    p_idempotency_key: "cancel_fee_refund_key",
  });
  // Approve 2 of 10 workers ($0.20), cancel remaining ($0.80 unused worker pool refunded; $0.05 fee stays; $0.005 ref released)
  for (let i = 0; i < 2; i++) {
    const sId = crypto.randomUUID();
    db.submissions.push({
      id: sId,
      task_id: partialCamp.data.task_id,
      user_id: unreferredWorkerId,
      status: "pending",
      proof_text: `partial_${i}.png`,
    });
    await db.rpc("advertiser_review_submission_atomic", {
      p_advertiser_id: referredAdvSync.advertiser.id,
      p_submission_id: sId,
      p_decision: "approved",
    });
  }
  const cancelPartial = await db.rpc("update_advertiser_campaign_status_atomic", {
    p_campaign_id: partialCamp.data.campaign_id,
    p_actor_type: "advertiser",
    p_actor_id: referredAdvSync.advertiser.id,
    p_new_status: "cancelled",
  });
  // Now admin explicitly refunds the $0.05 upfront fee -> reverses $0.005 referral commission from referrer
  const refBalBeforeRev = refUserObj.wallet_balance;
  const adminFeeRefund = await db.rpc("admin_refund_advertiser_campaign_fee_atomic", {
    p_admin_id: adminId,
    p_campaign_id: partialCamp.data.campaign_id,
    p_reason: "Goodwill fee reversal",
  });
  const refBalAfterRev = refUserObj.wallet_balance;
  const partialCommAfterRev = db.advertiser_referral_commissions.find(
    (c) => c.campaign_id === partialCamp.data.campaign_id
  );
  recordTest(
    "ADV-TEST-32",
    "Cancellation refunds unused $0.80 worker pool only; Admin fee refund returns $0.05 & reverses $0.005 referral commission",
    cancelPartial.data.success &&
      cancelPartial.data.refunded_amount === 0.8 &&
      adminFeeRefund.data.success &&
      adminFeeRefund.data.refunded_fee_usd === 0.05 &&
      adminFeeRefund.data.reversed_referral_commission === 0.005 &&
      round4(refBalBeforeRev - refBalAfterRev) === 0.005 &&
      partialCommAfterRev?.status === "reversed" &&
      round4(availBeforeRefundFlow - referredAdvWallet.available_balance) === 0.2,
    "poolRefund=$0.80, feeRefund=$0.05, refReversed=$0.005, net adv spend=$0.20 (2 approved)",
    `poolRef=$${cancelPartial.data.refunded_amount}, feeRef=$${adminFeeRefund.data.refunded_fee_usd}, refRev=$${adminFeeRefund.data.reversed_referral_commission}, advDelta=$${round4(availBeforeRefundFlow - referredAdvWallet.available_balance)}`
  );

  // ------------------------------------------------------------------
  // TEST 33: Upfront billing SQL migration RLS, security revokes & precision schema integrity
  // ------------------------------------------------------------------
  const billingSql = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/20260609000000_advertiser_upfront_billing_and_referral_commissions.sql"),
    "utf8"
  );
  const billingSqlValid =
    billingSql.includes("ALTER TABLE public.advertiser_referral_commissions ENABLE ROW LEVEL SECURITY;") &&
    billingSql.includes("NUMERIC(20, 8)") &&
    billingSql.includes("fractional_referral_remainder") &&
    billingSql.includes("REVOKE EXECUTE ON FUNCTION public.admin_refund_advertiser_campaign_fee_atomic") &&
    billingSql.includes("REVOKE EXECUTE ON FUNCTION public.release_advertiser_referral_commission_atomic") &&
    billingSql.includes("GRANT EXECUTE ON FUNCTION public.get_my_advertiser_referral_summary() TO authenticated");
  recordTest(
    "ADV-TEST-33",
    "20260609 billing & referral migration enforces RLS, NUMERIC(20,8) precision, and strict RPC REVOKE/GRANT boundaries",
    billingSqlValid,
    "RLS=true, NUMERIC(20,8)=true, RPC grants strict",
    `valid=${billingSqlValid}`
  );

  // ------------------------------------------------------------------
  // TEST 34: Advertiser Bot 10-Language i18n, ReplyKeyboard routing & preferred_language persistence
  // ------------------------------------------------------------------
  const {
    SUPPORTED_BOT_LANGUAGES,
    resolveBotLanguage,
    WORKER_BOT_TEXTS,
  } = await import("../supabase/functions/_shared/bot-i18n.ts");
  const {
    ADV_BOT_TEXTS,
    MAIN_MENU_BY_LANG,
    matchReplyMenuAction,
  } = await import("../supabase/functions/_shared/advertiser/i18n.ts");
  const {
    resolveAdvertiserLang,
  } = await import("../supabase/functions/_shared/advertiser/auth-and-state.ts");

  const expectedLangCodes = ["en", "so", "ar", "ru", "es", "pt", "hi", "id", "tr", "fr"] as const;
  const all10MetaPresent =
    SUPPORTED_BOT_LANGUAGES.length === 10 &&
    expectedLangCodes.every((c) => SUPPORTED_BOT_LANGUAGES.some((m) => m.code === c));

  const langResolutionOk =
    resolveBotLanguage("ru-RU") === "ru" &&
    resolveBotLanguage("pt_br") === "pt" &&
    resolveBotLanguage("in") === "id" &&
    resolveBotLanguage("so") === "so" &&
    resolveBotLanguage("xx-unknown") === "en";

  const allAdvMenusCompleteAndRouted = expectedLangCodes.every((code) => {
    const labels = MAIN_MENU_BY_LANG[code];
    const t = ADV_BOT_TEXTS[code];
    const kb = buildMainMenuReplyKeyboard(code);
    const captionSample = [
      t.nowInvoiceTitle,
      "",
      `${t.lblOrderId} <code>ADV-ORDER-TEST</code>`,
      `${t.lblAmount} $25.00 USD (25,000 Coins)`,
      `${t.lblSendExactly} <code>25.0</code> <b>USDT (TRC20)</b>`,
      "",
      t.lblDepositAddress,
      `<code>TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf</code>`,
      "",
      t.nowQrHint,
      t.nowNetworkWarning("USDT", "TRC20"),
      t.nowAutoConfirmNote,
    ].join("\n");

    return (
      kb.keyboard.length === 5 &&
      kb.keyboard.flat().length === 9 &&
      captionSample.length <= 1024 &&
      matchReplyMenuAction(labels.ACCOUNT) === "account" &&
      matchReplyMenuAction(labels.WALLET.replace(/\uFE0F/g, "")) === "wallet" &&
      matchReplyMenuAction(labels.DEPOSIT) === "deposit" &&
      matchReplyMenuAction(labels.CREATE_TASK) === "create_task" &&
      matchReplyMenuAction(labels.CAMPAIGNS) === "campaigns" &&
      matchReplyMenuAction(labels.TASKS) === "tasks" &&
      matchReplyMenuAction(labels.SUBMISSIONS) === "submissions" &&
      matchReplyMenuAction(labels.HISTORY) === "history" &&
      matchReplyMenuAction(labels.HELP) === "help" &&
      !JSON.stringify(kb).includes("web_app")
    );
  });

  // Auto-detect Somali from sender1.language_code === "so" when preferred_language is unset
  reg1.advertiser.preferred_language = null;
  const autoLangSo = resolveAdvertiserLang(reg1.advertiser);
  sentTelegramCalls.length = 0;
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: wAfterDep,
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: autoLangSo,
    },
    "/start"
  );
  const soStartCall = sentTelegramCalls.at(-1);
  const autoSoStartValid =
    autoLangSo === "so" &&
    String(soStartCall?.body?.text || "").includes("Xarunta Xayaysiiyaha Payvora") &&
    JSON.stringify(soStartCall?.body?.reply_markup || {}).includes(MAIN_MENU_BY_LANG.so.WALLET);

  // /language opens 10-language inline picker & selecting Arabic persists preferred_language
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: wAfterDep,
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: resolveAdvertiserLang(reg1.advertiser),
    },
    "/language"
  );
  const langMenuCall = sentTelegramCalls.at(-1);
  const langPickerHasAll10 = expectedLangCodes.every((c) =>
    JSON.stringify(langMenuCall?.body?.reply_markup?.inline_keyboard || []).includes(`lang:set:${c}`)
  );

  await handleAdvertiserCallback(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: wAfterDep,
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    { id: "cb-lang-ar", data: "lang:set:ar", message: { message_id: 980 } }
  );
  const arUpdatedBannerCall = sentTelegramCalls.at(-1);
  const syncedAfterChoice = await syncAdvertiserAccount(db, { ...sender1, language_code: "en" });
  const arPersistedAcrossSync =
    reg1.advertiser.preferred_language === "ar" &&
    resolveAdvertiserLang(syncedAfterChoice.advertiser, { id: sender1.id, language_code: "en" }) === "ar" &&
    String(arUpdatedBannerCall?.body?.text || "").includes("تم تغيير اللغة") &&
    JSON.stringify(arUpdatedBannerCall?.body?.reply_markup?.keyboard || []).includes(MAIN_MENU_BY_LANG.ar.DEPOSIT);

  // Switch cleanly via /lang ru and tap Russian ReplyKeyboard wallet button
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: wAfterDep,
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    "/lang ru"
  );
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: wAfterDep,
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
    },
    MAIN_MENU_BY_LANG.ru.WALLET
  );
  const ruWalletCall = sentTelegramCalls.at(-1);
  const ruFlowValid =
    reg1.advertiser.preferred_language === "ru" &&
    String(ruWalletCall?.body?.text || "").includes("Мой кошелёк рекламодателя");

  recordTest(
    "ADV-TEST-34",
    "Advertiser Bot supports 10 native languages, /language switcher, persisted preference & localized ReplyKeyboards",
    all10MetaPresent &&
      langResolutionOk &&
      allAdvMenusCompleteAndRouted &&
      autoSoStartValid &&
      langPickerHasAll10 &&
      arPersistedAcrossSync &&
      ruFlowValid,
    "10 languages complete, auto=so, picker=10, ar persisted, ru wallet ok",
    `10meta=${all10MetaPresent}, res=${langResolutionOk}, menus=${allAdvMenusCompleteAndRouted}, autoSo=${autoSoStartValid}, picker=${langPickerHasAll10}, ar=${arPersistedAcrossSync}, ru=${ruFlowValid}`
  );

  // ------------------------------------------------------------------
  // TEST 35: Worker Bot (telegram-webhook) 10-Language i18n, auto-detection & live language switching
  // ------------------------------------------------------------------
  const allWorker10Complete = expectedLangCodes.every((c) => {
    const wt = WORKER_BOT_TEXTS[c];
    return Boolean(
      wt &&
        wt.welcomeTitle.length > 5 &&
        wt.btnStartApp.length > 3 &&
        wt.btnLanguage.length > 3 &&
        wt.joinTitle.length > 5 &&
        wt.btnVerifyJoin.length > 3 &&
        wt.helpMessage.length > 10
    );
  });

  await import("../supabase/functions/telegram-webhook/index.ts");

  const callWorkerWebhook = async (updatePayload: Record<string, unknown>) => {
    if (!capturedWorkerServeHandler) throw new Error("telegram-webhook handler did not register on Deno.serve");
    const req = new Request("https://mock.supabase.co/functions/v1/telegram-webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-telegram-bot-api-secret-token": mockEnv.TELEGRAM_WEBHOOK_SECRET,
      },
      body: JSON.stringify(updatePayload),
    });
    return await capturedWorkerServeHandler(req);
  };

  // Non-member with Somali Telegram client -> receives Somali Join Gate with Language button & ref param preserved
  mockWorkerChannelStatus = "left";
  sentTelegramCalls.length = 0;
  await callWorkerWebhook({
    update_id: 9101,
    message: {
      chat: { id: 770001, type: "private" },
      from: { id: 770001, first_name: "Amina", language_code: "so" },
      text: "/start ref_99",
    },
  });
  const workerSoJoinCall = sentTelegramCalls.find((c) => c.bot === "worker" && c.method === "sendMessage");
  const workerSoJoinValid =
    String(workerSoJoinCall?.body?.text || "").includes("Ku Biir Kanaalka") &&
    JSON.stringify(workerSoJoinCall?.body?.reply_markup?.inline_keyboard || []).includes("verify_channel_join:ref_99") &&
    JSON.stringify(workerSoJoinCall?.body?.reply_markup?.inline_keyboard || []).includes("lang:menu:g_ref_99");

  // Joined member taps lang:set:es:w_ref_99 -> edits Welcome message into Spanish & preserves start_param=ref_99
  mockWorkerChannelStatus = "member";
  sentTelegramCalls.length = 0;
  await callWorkerWebhook({
    update_id: 9102,
    callback_query: {
      id: "cb_w_es",
      from: { id: 770001, first_name: "Amina", language_code: "so" },
      message: { chat: { id: 770001, type: "private" }, message_id: 501 },
      data: "lang:set:es:w_ref_99",
    },
  });
  const workerEsEditCall = sentTelegramCalls.find((c) => c.bot === "worker" && c.method === "editMessageText");
  const workerEsSwitchValid =
    mockWorkerPreferredLangByTg.get(770001) === "es" &&
    String(workerEsEditCall?.body?.text || "").includes("Bienvenido a Payvora") &&
    JSON.stringify(workerEsEditCall?.body?.reply_markup?.inline_keyboard || []).includes("start_param=ref_99");

  // New user with French language_code sends /help -> receives French help screen with Language button
  sentTelegramCalls.length = 0;
  await callWorkerWebhook({
    update_id: 9103,
    message: {
      chat: { id: 770002, type: "private" },
      from: { id: 770002, first_name: "Claire", language_code: "fr-FR" },
      text: "/help",
    },
  });
  const workerFrHelpCall = sentTelegramCalls.find((c) => c.bot === "worker" && c.method === "sendMessage");
  const workerFrHelpValid =
    String(workerFrHelpCall?.body?.text || "").includes("Besoin d'aide") &&
    JSON.stringify(workerFrHelpCall?.body?.reply_markup?.inline_keyboard || []).includes("lang:menu:h");

  recordTest(
    "ADV-TEST-35",
    "Worker Bot supports all 10 languages, auto-detects Telegram locale, translates Join Gate/Welcome/Help & persists /language",
    allWorker10Complete && workerSoJoinValid && workerEsSwitchValid && workerFrHelpValid,
    "all10=true, soJoin=true, esSwitch=true, frHelp=true",
    `all10=${allWorker10Complete}, soJoin=${workerSoJoinValid}, esSwitch=${workerEsSwitchValid}, frHelp=${workerFrHelpValid}`
  );

  // ------------------------------------------------------------------
  // TEST 36: Bot <-> Mini App 10-Language Launch Sync, RTL & 2-Way Persistence
  // ------------------------------------------------------------------
  const { buildWelcomeMessage, buildHelpMessagePayload } = await import(
    "../supabase/functions/telegram-webhook/index.ts"
  );
  const { SUPPORTED_LANGUAGES: APP_LANGUAGES, resolveAppLanguage } = await import(
    "../src/i18n/languages.ts"
  );
  const { APP_TRANSLATIONS } = await import("../src/i18n/translations.ts");

  // 1. Welcome & Help WebApp launch URLs include ?lang=<code> while preserving start_param
  const welcomeSo = buildWelcomeMessage("https://payvora-tan.vercel.app/", "ref_42", "so");
  const welcomeUrlSo = String((welcomeSo.reply_markup.inline_keyboard[0][0] as any)?.web_app?.url || "");
  const helpAr = buildHelpMessagePayload("https://payvora-tan.vercel.app/", "ar");
  const helpUrlAr = String((helpAr.reply_markup.inline_keyboard[0][0] as any)?.web_app?.url || "");
  const botLaunchUrlsCarryLang =
    welcomeUrlSo.includes("lang=so") &&
    welcomeUrlSo.includes("start_param=ref_42") &&
    helpUrlAr.includes("/support") &&
    helpUrlAr.includes("lang=ar");

  // 2. Switching language to Portuguese in Worker Bot updates WebApp launch button immediately to lang=pt
  sentTelegramCalls.length = 0;
  await callWorkerWebhook({
    update_id: 9104,
    callback_query: {
      id: "cb_w_pt",
      from: { id: 770001, first_name: "Amina", language_code: "so" },
      message: { chat: { id: 770001, type: "private" }, message_id: 502 },
      data: "lang:set:pt:w_ref_42",
    },
  });
  const ptSwitchEdit = sentTelegramCalls.find((c) => c.bot === "worker" && c.method === "editMessageText");
  const ptLaunchUrl = String(ptSwitchEdit?.body?.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url || "");
  const botSwitchUpdatesWebAppLang =
    mockWorkerPreferredLangByTg.get(770001) === "pt" &&
    ptLaunchUrl.includes("lang=pt") &&
    ptLaunchUrl.includes("start_param=ref_42");

  // 3. Frontend supports all 10 languages, Arabic is exclusively RTL, all translation dictionaries populated
  const requiredSections = [
    "common",
    "splash",
    "gates",
    "nav",
    "alerts",
    "dashboard",
    "tasks",
    "taskDetails",
    "offerwall",
    "wallet",
    "referrals",
    "profile",
    "support",
  ] as const;
  const app10Complete =
    APP_LANGUAGES.length === 10 &&
    APP_LANGUAGES.every((m) => (m.code === "ar" ? m.dir === "rtl" : m.dir === "ltr")) &&
    resolveAppLanguage("pt-BR") === "pt" &&
    resolveAppLanguage("in") === "id" &&
    expectedLangCodes.every((code) => {
      const dict = (APP_TRANSLATIONS as Record<string, any>)[code];
      return (
        Boolean(dict) &&
        requiredSections.every(
          (sec) => dict[sec] && Object.keys(dict[sec]).length > 0
        ) &&
        typeof dict.nav?.home === "string" &&
        dict.nav.home.trim().length > 0 &&
        typeof dict.profile?.languageTitle === "string" &&
        dict.profile.languageTitle.trim().length > 0
      );
    });

  // 4. Verify Edge Functions & Frontend wiring for two-way Bot <-> Mini App sync
  const authFnSrc = fs.readFileSync(path.join(process.cwd(), "supabase/functions/auth/index.ts"), "utf8");
  const alertsFnSrc = fs.readFileSync(path.join(process.cwd(), "supabase/functions/alerts/index.ts"), "utf8");
  const tgContextSrc = fs.readFileSync(path.join(process.cwd(), "src/contexts/TelegramContext.tsx"), "utf8");
  const profileSrc = fs.readFileSync(path.join(process.cwd(), "src/pages/Profile.tsx"), "utf8");

  const twoWaySyncWired =
    authFnSrc.includes("!existingDbLang && seededBotLang") &&
    authFnSrc.includes("resolved_language: resolvedUserLanguage") &&
    alertsFnSrc.includes('action === "set_language"') &&
    alertsFnSrc.includes("verifyUserRequest(req)") &&
    alertsFnSrc.includes("isSupportedBotLang(rawLang)") &&
    tgContextSrc.includes("resolveUrlLangParam") &&
    tgContextSrc.includes("applyDocumentLanguageAttributes") &&
    tgContextSrc.includes('action: "set_language"') &&
    profileSrc.includes("SUPPORTED_LANGUAGES") &&
    profileSrc.includes("setLanguage(");

  recordTest(
    "ADV-TEST-36",
    "Bot <-> Mini App 10-language sync carries ?lang= on WebApp URLs, sets RTL for Arabic, translates all pages & syncs 2-way",
    botLaunchUrlsCarryLang && botSwitchUpdatesWebAppLang && app10Complete && twoWaySyncWired,
    "launchUrls=true, switchUrl=true, app10=true, twoWaySync=true",
    `launchUrls=${botLaunchUrlsCarryLang}, switchUrl=${botSwitchUpdatesWebAppLang}, app10=${app10Complete}, twoWaySync=${twoWaySyncWired}`
  );


  // ------------------------------------------------------------------
  // TEST 37: "📢 My Campaigns" & "Manage Campaign" avoid PostgREST PGRST201
  // ------------------------------------------------------------------
  const test37Camp =
    db.advertiser_campaigns.find(
      (c) => c.advertiser_id === reg1.advertiser.id && (c.status === "active" || c.status === "paused")
    ) || db.advertiser_campaigns.find((c) => c.advertiser_id === reg1.advertiser.id);

  sentTelegramCalls.length = 0;
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: db.advertiser_wallets.find((w) => w.advertiser_id === reg1.advertiser.id),
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: "en",
    },
    "📢 My Campaigns"
  );
  const myCampMsg = sentTelegramCalls.find((c) => c.bot === "advertiser" && c.method === "sendMessage");
  const myCampText = String(myCampMsg?.body?.text || "");
  const myCampMarkup = JSON.stringify(myCampMsg?.body?.reply_markup || {});
  const myCampShowsCampaign =
    Boolean(test37Camp) &&
    !myCampText.includes("You have not launched any campaigns yet") &&
    myCampText.includes("My Advertiser Campaigns") &&
    myCampMarkup.includes(`cmp:view:${test37Camp.id}`);

  sentTelegramCalls.length = 0;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db,
      advertiser: reg1.advertiser,
      wallet: db.advertiser_wallets.find((w) => w.advertiser_id === reg1.advertiser.id),
      config: db.app_settings[0].value,
      chatId: reg1.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: "en",
    },
    {
      id: "cb_cmp_view_repro",
      from: { id: reg1.advertiser.telegram_id, first_name: reg1.advertiser.first_name },
      message: { chat: { id: reg1.advertiser.telegram_id, type: "private" }, message_id: 901 },
      data: `cmp:view:${test37Camp.id}`,
    }
  );
  const cmpDetailMsg = sentTelegramCalls.find(
    (c) => c.bot === "advertiser" && (c.method === "editMessageText" || c.method === "sendMessage")
  );
  const cmpDetailText = String(cmpDetailMsg?.body?.text || "");
  const cmpDetailLoads =
    cmpDetailText.includes("Campaign Details") && !cmpDetailText.includes("Campaign not found");

  recordTest(
    "ADV-TEST-37",
    "My Campaigns & Manage Campaign query advertiser_campaigns without PostgREST PGRST201 ambiguous FK error",
    myCampShowsCampaign && cmpDetailLoads,
    "myCampShowsCampaign=true, cmpDetailLoads=true",
    `myCampShowsCampaign=${myCampShowsCampaign}, cmpDetailLoads=${cmpDetailLoads}`
  );

  // ------------------------------------------------------------------
  // TEST 38: Live NOWPayments Network Minimum Sync & Smart Quick Buttons
  // ------------------------------------------------------------------
  await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_select_asset", {
    provider: "nowpayments",
  });
  const callsBeforeTrc20 = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: "en",
    },
    { id: "cb-dep-net-trc20", data: "dep:net:usdttrc20", message: { message_id: 980 } }
  );
  const trc20Call = sentTelegramCalls.slice(callsBeforeTrc20).at(-1);
  const trc20Text = String(trc20Call?.body?.text || "");
  const trc20Kb = JSON.stringify(trc20Call?.body?.reply_markup?.inline_keyboard || []);
  const trc20SyncedOk =
    trc20Text.includes("$9.19") &&
    !trc20Text.includes("between <b>$5.00</b>") &&
    !trc20Kb.includes('"dep:amt:5"') &&
    trc20Kb.includes('"dep:amt:9.19"') &&
    trc20Kb.includes('"dep:amt:10"') &&
    trc20Kb.includes('"dep:prov:nowpayments"');

  // Typing $5 for TRC20 rejects locally with $9.19 range guidance instead of failing at NOWPayments
  const callsBeforeTrc20Low = sentTelegramCalls.length;
  await handleAdvertiserMessage(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: "en",
    },
    "5"
  );
  const trc20LowCall = sentTelegramCalls.slice(callsBeforeTrc20Low).at(-1);
  const trc20LowText = String(trc20LowCall?.body?.text || "");
  const trc20LowBlocked =
    trc20LowText.includes("$9.19") && !trc20LowText.includes("Could not create NOWPayments invoice");

  // BEP20 ($1 provider min < $5 platform min) still keeps $5.00 and $5 quick button
  await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_select_asset", {
    provider: "nowpayments",
  });
  const callsBeforeBep20 = sentTelegramCalls.length;
  await handleAdvertiserCallback(
    {
      supabaseAdmin: db as any,
      advertiser: reg2.advertiser,
      wallet: reg2.wallet,
      config: cfgAllEnabled,
      chatId: reg2.advertiser.telegram_id,
      clientIp: "127.0.0.1",
      lang: "en",
    },
    { id: "cb-dep-net-bep20", data: "dep:net:usdtbsc", message: { message_id: 981 } }
  );
  const bep20Call = sentTelegramCalls.slice(callsBeforeBep20).at(-1);
  const bep20Text = String(bep20Call?.body?.text || "");
  const bep20Kb = JSON.stringify(bep20Call?.body?.reply_markup?.inline_keyboard || []);
  const bep20KeepsFive =
    bep20Text.includes("$5.00") &&
    bep20Kb.includes('"dep:amt:5"') &&
    !bep20Kb.includes("dep:prov:nowpayments");

  recordTest(
    "ADV-TEST-38",
    "NOWPayments deposit prompt syncs live network minimum ($9.19 on TRC20), hides invalid $5 button, & keeps $5 on BEP20",
    trc20SyncedOk && trc20LowBlocked && bep20KeepsFive,
    "trc20Synced=true, trc20LowBlocked=true, bep20KeepsFive=true",
    `trc20Synced=${trc20SyncedOk}, trc20LowBlocked=${trc20LowBlocked}, bep20KeepsFive=${bep20KeepsFive}`
  );

  // ------------------------------------------------------------------
  // TEST 39: NOWPayments USD->Crypto Spread Cushion & Less-Than-Minimal Recovery
  // ------------------------------------------------------------------
  const origFetch = globalThis.fetch;
  let estimateCushionOk = false;
  let minimalRecoveryOk = false;
  let minimalRetrySucceeded = false;

  try {
    let estimateEnabled = true;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://api.nowpayments.io/v1/min-amount")) {
        return new Response(JSON.stringify({ min_amount: 10.16, fiat_equivalent: 10.16 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("https://api.nowpayments.io/v1/estimate")) {
        if (estimateEnabled) {
          return new Response(JSON.stringify({ estimated_amount: 10.15975947 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ message: "unavailable" }), { status: 404 });
      }
      if (url.startsWith("https://api.nowpayments.io/v1/payment")) {
        const bodyObj = init?.body ? JSON.parse(String(init.body)) : {};
        if (Number(bodyObj?.price_amount || 0) <= 10.16) {
          return new Response(
            JSON.stringify({
              status: false,
              statusCode: 400,
              code: "AMOUNT_MINIMAL_ERROR",
              message: "Crypto amount 10.15975947 is less than minimal",
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            payment_id: "NP-TEST-RECOVERED",
            pay_address: "TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf",
            pay_amount: Number(bodyObj?.price_amount || 10.37),
            valid_until: new Date(Date.now() + 3600_000).toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(input, init);
    };

    // Part A: Upfront /v1/estimate check bumps $10.16 to >= $10.32 so USD->crypto conversion never falls short
    await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_select_asset", {
      provider: "nowpayments",
    });
    const callsBeforeEst = sentTelegramCalls.length;
    await handleAdvertiserCallback(
      {
        supabaseAdmin: db as any,
        advertiser: reg2.advertiser,
        wallet: reg2.wallet,
        config: cfgAllEnabled,
        chatId: reg2.advertiser.telegram_id,
        clientIp: "127.0.0.1",
        lang: "en",
      },
      { id: "cb-dep-net-est", data: "dep:net:usdttrc20", message: { message_id: 990 } }
    );
    const estCall = sentTelegramCalls.slice(callsBeforeEst).at(-1);
    const estText = String(estCall?.body?.text || "");
    const estKb = JSON.stringify(estCall?.body?.reply_markup?.inline_keyboard || []);
    const estSession = db.advertiser_bot_sessions.find((s) => s.telegram_id === reg2.advertiser.telegram_id);
    const estMin = Number(estSession?.draft_data?.effectiveMinUsd || 0);
    estimateCushionOk =
      estMin >= 10.32 &&
      estText.includes(`$${estMin.toFixed(2)}`) &&
      !estKb.includes('"dep:amt:10.16"') &&
      estKb.includes(`"dep:amt:${estMin.toFixed(2)}"`);

    // Part B: Even if /v1/estimate was unavailable & user tapped $10.16, POST /v1/payment AMOUNT_MINIMAL_ERROR recovers cleanly
    estimateEnabled = false;
    await saveBotSession(db as any, reg2.advertiser.telegram_id, reg2.advertiser.id, "deposit_enter_amount", {
      provider: "nowpayments",
      asset: "USDT",
      network: "TRC20",
      providerCode: "usdttrc20",
      effectiveMinUsd: 10.16,
    });
    const invoicesBeforeMinimal = db.deposit_invoices.length;
    const callsBeforeMinimal = sentTelegramCalls.length;
    await handleAdvertiserCallback(
      {
        supabaseAdmin: db as any,
        advertiser: reg2.advertiser,
        wallet: reg2.wallet,
        config: cfgAllEnabled,
        chatId: reg2.advertiser.telegram_id,
        clientIp: "127.0.0.1",
        lang: "en",
      },
      { id: "cb-dep-amt-minimal", data: "dep:amt:10.16", message: { message_id: 991 } }
    );
    const minimalCall = sentTelegramCalls.slice(callsBeforeMinimal).at(-1);
    const minimalText = String(minimalCall?.body?.text || "");
    const minimalInlineRows = (minimalCall?.body?.reply_markup?.inline_keyboard || []) as Array<
      Array<{ text: string; callback_data?: string }>
    >;
    const retryBtn = minimalInlineRows.flat().find((b) => String(b.callback_data || "").startsWith("dep:amt:"));
    const recoveredCb = String(retryBtn?.callback_data || "");
    const recoveredVal = Number(recoveredCb.replace("dep:amt:", ""));
    const minimalSession = db.advertiser_bot_sessions.find((s) => s.telegram_id === reg2.advertiser.telegram_id);
    minimalRecoveryOk =
      db.deposit_invoices.length === invoicesBeforeMinimal &&
      !minimalText.includes("10.15975947") &&
      recoveredVal >= 10.36 &&
      Number(minimalSession?.draft_data?.effectiveMinUsd || 0) === recoveredVal;

    // Clicking the one-tap adjusted deposit button succeeds cleanly
    if (recoveredCb) {
      const invoicesBeforeRetry = db.deposit_invoices.length;
      await handleAdvertiserCallback(
        {
          supabaseAdmin: db as any,
          advertiser: reg2.advertiser,
          wallet: reg2.wallet,
          config: cfgAllEnabled,
          chatId: reg2.advertiser.telegram_id,
          clientIp: "127.0.0.1",
          lang: "en",
        },
        { id: "cb-dep-amt-recovered", data: recoveredCb, message: { message_id: 992 } }
      );
      const createdInv = db.deposit_invoices.at(-1);
      minimalRetrySucceeded =
        db.deposit_invoices.length === invoicesBeforeRetry + 1 &&
        createdInv?.external_payment_id === "NP-TEST-RECOVERED" &&
        Number(createdInv?.expected_amount_usd) === recoveredVal;
    }
  } finally {
    globalThis.fetch = origFetch;
  }

  recordTest(
    "ADV-TEST-39",
    "NOWPayments upfront estimate cushion prevents short USD->crypto conversion & recovers cleanly from AMOUNT_MINIMAL_ERROR",
    estimateCushionOk && minimalRecoveryOk && minimalRetrySucceeded,
    "estimateCushionOk=true, minimalRecoveryOk=true, minimalRetrySucceeded=true",
    `estimateCushionOk=${estimateCushionOk}, minimalRecoveryOk=${minimalRecoveryOk}, minimalRetrySucceeded=${minimalRetrySucceeded}`
  );

  // --------------------------------------------------------------------------
  // TEST 40: Xalka 1 — Advertiser upfront task pays worker referrer in Coins from Payvora profit & Referrals page shows Coin icon + earnings per friend
  // --------------------------------------------------------------------------
  const xalkaRefId = crypto.randomUUID();
  const xalkaWorkerId = crypto.randomUUID();
  db.users.push(
    { id: xalkaRefId, telegram_id: 5550001, username: "xalka_ref", first_name: "Amina", wallet_balance: 0, fractional_referral_remainder: 0, status: "active" },
    { id: xalkaWorkerId, telegram_id: 5550002, username: "xalka_wrk", first_name: "Abdi", wallet_balance: 0, referred_by: xalkaRefId, status: "active" }
  );
  db.referrals.push({ referrer_id: xalkaRefId, referred_user_id: xalkaWorkerId, total_commission_earned: 0 });

  const xalkaCampRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: reg2.advertiser.id,
    p_title: "Xalka 1 Profit-Basis Referral Test",
    p_description: "10 x $0.05 (fee $0.025 -> $0.0025/slot profit)",
    p_category: "TikTok",
    p_reward_per_worker: 0.05,
    p_total_slots: 10,
    p_idempotency_key: "xalka1_camp_key",
  });
  const xSub1 = crypto.randomUUID();
  const xSub2 = crypto.randomUUID();
  db.submissions.push(
    { id: xSub1, task_id: xalkaCampRes.data.task_id, user_id: xalkaWorkerId, status: "pending", proof_text: "x1.png" },
    { id: xSub2, task_id: xalkaCampRes.data.task_id, user_id: xalkaWorkerId, status: "pending", proof_text: "x2.png" }
  );

  const xApp1 = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg2.advertiser.id,
    p_submission_id: xSub1,
    p_decision: "approved",
  });
  const xRefAfter1 = db.users.find((u) => u.id === xalkaRefId);
  const xRefRowAfter1 = db.referrals.find((r) => r.referrer_id === xalkaRefId && r.referred_user_id === xalkaWorkerId);
  const step1Ok =
    round4(xRefAfter1.wallet_balance) === 0.0002 &&
    round8(xRefAfter1.fractional_referral_remainder) === 0.00005 &&
    round4(xRefRowAfter1.total_commission_earned) === 0.0002;

  const xApp2 = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg2.advertiser.id,
    p_submission_id: xSub2,
    p_decision: "approved",
  });
  const step2Ok =
    round4(xRefAfter1.wallet_balance) === 0.0005 &&
    round8(xRefAfter1.fractional_referral_remainder) === 0 &&
    round4(xRefRowAfter1.total_commission_earned) === 0.0005 &&
    Number(xApp1.data.payvora_profit_basis) === 0.0025 &&
    Number(xApp2.data.referral_commission) === 0.0003;

  const xalkaMigSrc = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/20260615000000_advertiser_task_profit_worker_referrals.sql"),
    "utf8"
  );
  const referralsPageSrc = fs.readFileSync(
    path.join(process.cwd(), "src/pages/Referrals.tsx"),
    "utf8"
  );
  const xalkaAdminApiSrc = fs.readFileSync(
    path.join(process.cwd(), "supabase/functions/admin_api/index.ts"),
    "utf8"
  );
  const codeAndUiOk =
    xalkaMigSrc.includes("v_slot_profit") &&
    xalkaMigSrc.includes("p_referral_base_amount NUMERIC(20, 8)") &&
    xalkaAdminApiSrc.includes("rpcRes.payvora_profit_basis") &&
    referralsPageSrc.includes("get_my_advertiser_referral_summary") &&
    referralsPageSrc.includes("ASSETS_3D.starCoin") &&
    referralsPageSrc.includes("ref.total_commission_earned");

  recordTest(
    "ADV-TEST-40",
    "Xalka 1: $0.05 Advertiser task credits 10% of Payvora profit ($0.0002 + $0.00005 rem -> $0.0005 = 0.5 Coins) & Referrals UI displays Coin icons + per-friend earnings",
    step1Ok && step2Ok && codeAndUiOk,
    "step1=(+$0.0002, rem=$0.00005), step2=(+$0.0005=0.5 Coins, rem=0), UI+SQL+AdminOverride=true",
    `step1=${step1Ok}, step2=${step2Ok}, codeAndUiOk=${codeAndUiOk}`
  );

  // Summary
  const passedCount = results.filter((r) => r.passed).length;
  console.log("\n========================================================");
  console.log(`ADVERTISER BOT TESTS SUMMARY: ${passedCount}/${results.length} PASSED`);
  console.log("========================================================\n");

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test runner fatal error:", err);
  process.exit(1);
});
