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
};

// Polyfill Deno.env for Node tsx execution of Edge Function shared modules
(globalThis as any).Deno = {
  env: {
    get: (key: string) => mockEnv[key] ?? process.env[key] ?? "",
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
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: sentTelegramCalls.length + 100 } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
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
    return new Response(JSON.stringify({ min_amount: 1, fiat_equivalent: 1 }), {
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
  task_reviews: any[] = [];
  audit_logs: any[] = [];
  users: any[] = [];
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
        min_deposit_usd: 5.0,
        max_deposit_usd: 5000.0,
        min_task_reward_usd: 0.005,
        max_task_reward_usd: 50.0,
        min_task_slots: 5,
        max_task_slots: 10000,
        underpayment_tolerance_percent: 1.0,
        auto_credit_overpayments: true,
        invoice_expiry_minutes: 60,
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

    const builder: any = {
      select: (_cols?: string, opts?: any) => {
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
        return { data: res.data?.[0] || null, error: null };
      },
      single: async () => {
        const res = await builder;
        return { data: res.data?.[0] || null, error: res.data?.[0] ? null : { message: "Not found" } };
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

  async rpc(fnName: string, args: Record<string, any>): Promise<{ data: any; error: any }> {
    if (fnName === "register_or_sync_advertiser") {
      const tgId = Number(args.p_telegram_id);
      if (!tgId || tgId <= 0) {
        return { data: { success: false, code: "INVALID_TELEGRAM_ID" }, error: null };
      }
      return await this.withLock(`adv_${tgId}`, async () => {
        let adv = this.advertisers.find((a) => a.telegram_id === tgId);
        let isNew = false;
        if (!adv) {
          isNew = true;
          adv = {
            id: crypto.randomUUID(),
            telegram_id: tgId,
            username: args.p_username || null,
            first_name: args.p_first_name || null,
            last_name: args.p_last_name || null,
            language_code: args.p_language_code || null,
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

    if (fnName === "create_advertiser_campaign_and_task_atomic") {
      return await this.withLock(`wallet_${args.p_advertiser_id}`, async () => {
        // Yield once so concurrent callers genuinely contend on lock
        await new Promise((r) => setTimeout(r, 15));
        const adv = this.advertisers.find((a) => a.id === args.p_advertiser_id);
        if (!adv || adv.status !== "active") {
          return { data: { success: false, code: "ADVERTISER_SUSPENDED" }, error: null };
        }
        const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === args.p_advertiser_id);
        const reward = round4(Number(args.p_reward_per_worker));
        const slots = Number(args.p_total_slots);
        const workerPool = round4(reward * slots);
        const feeAmount = round4(workerPool * 0.05);
        const grossBudget = round4(workerPool + feeAmount);

        if (!wallet || wallet.available_balance < grossBudget) {
          return { data: { success: false, code: "INSUFFICIENT_FUNDS", error: "Insufficient funds" }, error: null };
        }

        const availBefore = wallet.available_balance;
        const resBefore = wallet.reserved_balance;
        wallet.available_balance = round4(wallet.available_balance - grossBudget);
        wallet.reserved_balance = round4(wallet.reserved_balance + grossBudget);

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
          platform_fee_rate: 0.05,
          platform_fee_amount: feeAmount,
          worker_pool_amount: workerPool,
          gross_budget: grossBudget,
          reserved_remaining: grossBudget,
          spent_amount: 0,
          refunded_amount: 0,
          status: "active",
          created_at: new Date().toISOString(),
        });
        this.advertiser_wallet_ledger.push({
          id: crypto.randomUUID(),
          advertiser_id: adv.id,
          entry_type: "campaign_reserve",
          amount: -grossBudget,
          balance_before: availBefore,
          balance_after: wallet.available_balance,
          reserved_before: resBefore,
          reserved_after: wallet.reserved_balance,
          idempotency_key: `camp_res_${campId}`,
          reference_type: "advertiser_campaign",
          reference_id: campId,
          created_at: new Date().toISOString(),
        });

        return {
          data: {
            success: true,
            campaign_id: campId,
            task_id: taskId,
            gross_budget: grossBudget,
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

        if (args.p_decision === "approved") {
          const nextDone = (task.current_completions || 0) + 1;
          const feePortion = round4(task.reward * camp.platform_fee_rate);
          const releaseTotal =
            nextDone >= camp.total_slots
              ? camp.reserved_remaining
              : Math.min(camp.reserved_remaining, round4(task.reward + feePortion));

          sub.status = "approved";
          sub.admin_comment = args.p_reason || "Approved by advertiser";
          sub.reviewed_at = new Date().toISOString();
          task.current_completions = nextDone;
          if (nextDone >= task.max_completions) {
            task.status = "completed";
            camp.status = "completed";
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

          // Pay worker + 10% referral bonus via simulated atomic_wallet_credit
          const worker = this.users.find((u) => u.id === sub.user_id);
          if (worker) {
            worker.wallet_balance = round4((worker.wallet_balance || 0) + task.reward);
            if (worker.referred_by) {
              const referrer = this.users.find((u) => u.id === worker.referred_by);
              if (referrer) {
                referrer.wallet_balance = round4((referrer.wallet_balance || 0) + round4(task.reward * 0.1));
              }
            }
          }
          this.task_reviews.push({
            submission_id: sub.id,
            task_id: task.id,
            campaign_id: camp.id,
            reviewer_type: "advertiser",
            reviewer_id: args.p_advertiser_id,
            decision: "approved",
            reward_amount: task.reward,
          });

          // Post-cancellation auto-refund check if zero pending remain
          let autoRefund = 0;
          if (["cancelled", "suspended"].includes(camp.status)) {
            const pendingAfter = this.submissions.filter((s) => s.task_id === task.id && s.status === "pending").length;
            if (pendingAfter === 0 && camp.reserved_remaining > 0) {
              autoRefund = Math.min(camp.reserved_remaining, wallet.reserved_balance);
              wallet.available_balance = round4(wallet.available_balance + autoRefund);
              wallet.reserved_balance = round4(wallet.reserved_balance - autoRefund);
              wallet.total_refunded = round4(wallet.total_refunded + autoRefund);
              camp.reserved_remaining = round4(camp.reserved_remaining - autoRefund);
              camp.refunded_amount = round4(camp.refunded_amount + autoRefund);
            }
          }

          return {
            data: {
              success: true,
              decision: "approved",
              submission_id: sub.id,
              task_id: task.id,
              task_title: task.title,
              worker_id: sub.user_id,
              reward_credited: task.reward,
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
          return {
            data: {
              success: true,
              decision: "rejected",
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
      const task = this.tasks.find((t) => t.id === camp.task_id);
      const wallet = this.advertiser_wallets.find((w) => w.advertiser_id === camp.advertiser_id);
      if (task && task.status !== "completed") {
        task.status = args.p_new_status === "active" ? "active" : args.p_new_status === "paused" ? "paused" : "archived";
      }
      let refundAmt = 0;
      let pendingCnt = 0;
      if (["cancelled", "suspended"].includes(args.p_new_status) && camp.reserved_remaining > 0) {
        pendingCnt = this.submissions.filter((s) => s.task_id === camp.task_id && s.status === "pending").length;
        const perSlotCap = Math.ceil((camp.gross_budget / Math.max(1, camp.total_slots)) * 10000) / 10000;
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
            idempotency_key: `camp_cancel_ref_${camp.id}_${Date.now()}`,
            reference_type: "advertiser_campaign",
            reference_id: camp.id,
            created_at: new Date().toISOString(),
          });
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

        const nextCompletions = (task.current_completions || 0) + 1;
        const releaseTotal =
          nextCompletions >= camp.total_slots
            ? camp.reserved_remaining
            : Math.min(camp.reserved_remaining, round4(task.reward + round4(task.reward * camp.platform_fee_rate)));
        const feePortion = Math.max(0, round4(releaseTotal - task.reward));

        sub.status = "approved";
        sub.admin_comment = `Auto-approved after ${slaHours}h advertiser review SLA`;
        sub.reviewed_at = new Date().toISOString();
        task.current_completions = nextCompletions;
        if (nextCompletions >= task.max_completions) task.status = "completed";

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

        const worker = this.users.find((u) => u.id === sub.user_id);
        if (worker) {
          worker.wallet_balance = round4((worker.wallet_balance || 0) + task.reward);
          if (worker.referred_by) {
            const ref = this.users.find((u) => u.id === worker.referred_by);
            if (ref) ref.wallet_balance = round4((ref.wallet_balance || 0) + round4(task.reward * 0.1));
          }
        }

        this.task_reviews.push({
          submission_id: sub.id,
          task_id: task.id,
          campaign_id: camp.id,
          reviewer_type: "system_sla",
          reviewer_id: null,
          decision: "approved",
          reward_amount: task.reward,
        });

        items.push({
          submission_id: sub.id,
          task_id: task.id,
          task_title: task.title,
          campaign_id: camp.id,
          worker_id: sub.user_id,
          advertiser_id: adv.id,
          advertiser_telegram_id: adv.telegram_id,
          reward_usd: task.reward,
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
  const adminId = crypto.randomUUID();
  const adminTaskId = crypto.randomUUID();
  const adminSubId = crypto.randomUUID();

  db.users.push(
    { id: referrerId, telegram_id: 4440001, username: "referrer_u", first_name: "Ref", wallet_balance: 0, status: "active" },
    { id: workerId, telegram_id: 4440002, username: "worker_u", first_name: "Ali", wallet_balance: 0, referred_by: referrerId, status: "active" }
  );
  db.referrals.push({ referrer_id: referrerId, referred_user_id: workerId });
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
  // TEST 13: Task budget reservation (1000 Coins = $1, 5% platform fee)
  // --------------------------------------------------------------------------
  // Reward = 100 Coins ($0.10) x 10 slots = $1.00 pool + $0.05 fee = $1.05 gross
  const campRes = await db.rpc("create_advertiser_campaign_and_task_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_title: "Join @PayvoraAdvertiserTest",
    p_description: "Join channel and take screenshot",
    p_category: "Telegram",
    p_target_url: "https://t.me/payvoratest",
    p_reward_per_worker: 0.1,
    p_total_slots: 10,
    p_proof_instructions: "Screenshot joined channel",
  });
  const advTaskId = campRes.data.task_id;
  const advCampId = campRes.data.campaign_id;
  const createdTask = db.tasks.find((t) => t.id === advTaskId);
  recordTest(
    "ADV-TEST-13",
    "Task creation atomically reserves reward+fee ($1.05) & creates isolated advertiser task",
    campRes.data.success &&
      campRes.data.gross_budget === 1.05 &&
      campRes.data.available_balance === 18.95 &&
      campRes.data.reserved_balance === 1.05 &&
      createdTask?.source_type === "advertiser" &&
      createdTask?.funding_source === "advertiser_wallet" &&
      createdTask?.review_owner_type === "advertiser",
    "avail=$18.95, reserved=$1.05, source_type=advertiser",
    `avail=$${campRes.data.available_balance}, res=$${campRes.data.reserved_balance}, src=${createdTask?.source_type}`
  );

  // --------------------------------------------------------------------------
  // TEST 14: Concurrent campaign budget race condition defense
  // --------------------------------------------------------------------------
  // Remaining available is $18.95 -> two concurrent tasks each costing $15.75 ($1.50 * 10 + 5%)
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
    raceWinners === 1 && wAfterDep.available_balance === 3.2 && wAfterDep.reserved_balance === 16.8,
    "1 winner, avail=$3.20, reserved=$16.80",
    `winners=${raceWinners}, avail=$${wAfterDep.available_balance}, res=$${wAfterDep.reserved_balance}`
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
  // TEST 16: Advertiser approving submission credits worker + referral + releases reserve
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
  });
  const workerAfter = db.users.find((u) => u.id === workerId);
  const refAfter = db.users.find((u) => u.id === referrerId);
  const campAfterApprove = db.advertiser_campaigns.find((c) => c.id === advCampId);
  recordTest(
    "ADV-TEST-16",
    "Advertiser approval credits worker (+$0.10), referrer (+$0.01), deducts reserve ($0.105)",
    advApproveRes.data.success &&
      round4(workerAfter.wallet_balance - advWorkerBalBefore) === 0.1 &&
      round4(refAfter.wallet_balance - refBalBefore) === 0.01 &&
      campAfterApprove.spent_amount === 0.105 &&
      campAfterApprove.reserved_remaining === 0.945,
    "worker +$0.10, ref +$0.01, camp spent=$0.105, res=$0.945",
    `worker=+$${round4(workerAfter.wallet_balance - advWorkerBalBefore)}, ref=+$${round4(refAfter.wallet_balance - refBalBefore)}, spent=$${campAfterApprove.spent_amount}`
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
  // TEST 22: Campaign cancellation & unspent reserved funds refund (keeping pending held -> post-review refund)
  // --------------------------------------------------------------------------
  // advSub3Id is still pending on advCampId (reserved_remaining = 0.945, avail = 3.20)
  // 1 slot = 0.105 held for advSub3Id -> refund 0.945 - 0.105 = 0.840 immediately!
  const cancelRes = await db.rpc("update_advertiser_campaign_status_atomic", {
    p_campaign_id: advCampId,
    p_actor_type: "advertiser",
    p_actor_id: reg1.advertiser.id,
    p_new_status: "cancelled",
  });
  // Now approve the final pending submission advSub3Id -> releases 0.105 -> 0 remaining -> task archived
  const settleFinal = await db.rpc("advertiser_review_submission_atomic", {
    p_advertiser_id: reg1.advertiser.id,
    p_submission_id: advSub3Id,
    p_decision: "approved",
  });
  recordTest(
    "ADV-TEST-22",
    "Campaign cancellation refunds unencumbered funds ($0.84) while holding 1 pending slot ($0.105)",
    cancelRes.data.success &&
      cancelRes.data.refunded_amount === 0.84 &&
      cancelRes.data.pending_held_count === 1 &&
      settleFinal.data.success &&
      campAfterApprove.reserved_remaining === 0,
    "Refunded=$0.84, held=1, remaining after settle=$0",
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
    p_total_slots: 5,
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
    round4(referrerAfterSla - referrerBeforeSla) === 0.025 &&
    Boolean(slaReviewRow) &&
    advNotifiedSla;

  recordTest(
    "ADV-TEST-25",
    "72h Advertiser SLA auto-approves >72h pending submission, pays worker+referrer, skips <72h, notifies advertiser",
    slaPassed,
    "sla=72h, count=1, stale=approved, fresh=pending, paid=$0.25, ref=$0.025, review=system_sla, advNotified=true",
    `sla=${slaRun.slaHours}, count=${slaRun.processedCount}, stale=${staleSubAfter?.status}, fresh=${freshSubAfter?.status}, paid=${round4(workerAfterSla - workerBeforeSla)}, refPaid=${round4(referrerAfterSla - referrerBeforeSla)}, review=${Boolean(slaReviewRow)}, advNotif=${advNotifiedSla}`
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
  const isValidPng = (bytes: Uint8Array | null | undefined) =>
    Boolean(bytes && bytes.length > 100 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71);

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
