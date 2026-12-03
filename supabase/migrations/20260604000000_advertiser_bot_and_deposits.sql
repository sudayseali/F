-- ============================================================================
-- PAYVORA: ADVERTISER TELEGRAM BOT, ISOLATED WALLET LEDGER, AUTOMATIC DEPOSITS
--          (NOWPAYMENTS + FAUCETPAY), & TASK-SOURCE ISOLATION
-- Migration: 20260604000000_advertiser_bot_and_deposits.sql
-- ============================================================================
-- Architecture Guarantees:
--   1. Pure Telegram Advertiser identity (`advertisers` keyed by `telegram_id`)
--   2. Isolated `advertiser_wallets` & immutable `advertiser_wallet_ledger`
--      (completely separated from Payvora user `users.wallet_balance`)
--   3. Automatic deposit lifecycle (`deposit_invoices`, `payment_events`,
--      `webhook_logs`, `payment_reconciliation_logs`) for NOWPayments & FaucetPay
--   4. Atomic budget reservation & payout/refund (`advertiser_campaigns`, `task_reviews`)
--   5. Strict Source A (`advertiser`) vs Source B (`admin`) task review & funding
--      isolation on `public.tasks` and `admin_review_submission()`
--   6. Strict RLS + `service_role`-only execution for all financial RPCs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. EXTEND audit_logs.actor_type & SEED advertiser_config SETTINGS
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.audit_logs'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%actor_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.audit_logs
        ADD CONSTRAINT audit_logs_actor_type_check
        CHECK (actor_type IN ('admin', 'user', 'system', 'offerwall', 'advertiser', 'payment'));
END $$;

INSERT INTO public.app_settings (key, value, description)
VALUES (
    'advertiser_config',
    '{
        "platform_fee_percent": 5.0,
        "min_deposit_usd": 5.0,
        "max_deposit_usd": 5000.0,
        "min_task_reward_usd": 0.005,
        "max_task_reward_usd": 50.0,
        "min_task_slots": 5,
        "max_task_slots": 10000,
        "underpayment_tolerance_percent": 1.0,
        "auto_credit_overpayments": true,
        "invoice_expiry_minutes": 60,
        "support_handle": "@PayvoraSupport"
    }'::jsonb,
    'Advertiser Telegram Bot, task budget fee, and deposit policy configuration'
)
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. ADVERTISERS & ISOLATED WALLETS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advertisers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    telegram_id BIGINT NOT NULL UNIQUE CHECK (telegram_id > 0),
    username TEXT,
    first_name TEXT,
    last_name TEXT,
    language_code TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending_review')),
    fraud_flags INTEGER NOT NULL DEFAULT 0 CHECK (fraud_flags >= 0),
    suspicion_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_advertisers_telegram_id ON public.advertisers(telegram_id);
CREATE INDEX IF NOT EXISTS idx_advertisers_status ON public.advertisers(status);

CREATE TABLE IF NOT EXISTS public.advertiser_wallets (
    advertiser_id UUID PRIMARY KEY REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    available_balance NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (available_balance >= 0.0000),
    reserved_balance NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (reserved_balance >= 0.0000),
    total_deposited NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (total_deposited >= 0.0000),
    total_spent NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (total_spent >= 0.0000),
    total_refunded NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (total_refunded >= 0.0000),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Append-Only Financial Ledger for Advertisers
CREATE TABLE IF NOT EXISTS public.advertiser_wallet_ledger (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    advertiser_id UUID NOT NULL REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    entry_type TEXT NOT NULL CHECK (entry_type IN (
        'deposit_credit',
        'campaign_reserve',
        'campaign_payout',
        'campaign_refund',
        'fee_charge',
        'admin_adjustment',
        'chargeback_reversal'
    )),
    amount NUMERIC(14, 4) NOT NULL,
    balance_before NUMERIC(14, 4) NOT NULL,
    balance_after NUMERIC(14, 4) NOT NULL,
    reserved_before NUMERIC(14, 4) NOT NULL DEFAULT 0.0000,
    reserved_after NUMERIC(14, 4) NOT NULL DEFAULT 0.0000,
    idempotency_key TEXT NOT NULL UNIQUE,
    reference_type TEXT NOT NULL,
    reference_id TEXT,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_ledger_advertiser ON public.advertiser_wallet_ledger(advertiser_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adv_ledger_type ON public.advertiser_wallet_ledger(entry_type);
CREATE INDEX IF NOT EXISTS idx_adv_ledger_ref ON public.advertiser_wallet_ledger(reference_type, reference_id);

CREATE OR REPLACE FUNCTION public.prevent_advertiser_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'advertiser_wallet_ledger is append-only and immutable.';
END;
$$;

DROP TRIGGER IF EXISTS trg_advertiser_wallet_ledger_immutable ON public.advertiser_wallet_ledger;
CREATE TRIGGER trg_advertiser_wallet_ledger_immutable
    BEFORE UPDATE OR DELETE ON public.advertiser_wallet_ledger
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_advertiser_ledger_mutation();

-- ----------------------------------------------------------------------------
-- 3. BOT CONVERSATION STATE & TELEGRAM UPDATE IDEMPOTENCY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advertiser_bot_sessions (
    telegram_id BIGINT PRIMARY KEY CHECK (telegram_id > 0),
    advertiser_id UUID REFERENCES public.advertisers(id) ON DELETE CASCADE,
    state TEXT NOT NULL DEFAULT 'idle',
    draft_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_sessions_expires ON public.advertiser_bot_sessions(expires_at);

CREATE TABLE IF NOT EXISTS public.advertiser_telegram_updates (
    idempotency_key TEXT PRIMARY KEY,
    telegram_id BIGINT NOT NULL,
    update_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_tg_updates_created ON public.advertiser_telegram_updates(created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. PAYMENT PROVIDERS, DEPOSIT INVOICES, WEBHOOK & RECONCILIATION LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_providers (
    provider_key TEXT PRIMARY KEY CHECK (provider_key IN ('nowpayments', 'faucetpay')),
    display_name TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    supported_assets JSONB NOT NULL DEFAULT '[]'::jsonb,
    supported_networks JSONB NOT NULL DEFAULT '[]'::jsonb,
    min_deposit_usd NUMERIC(14, 4) NOT NULL DEFAULT 5.0000 CHECK (min_deposit_usd > 0),
    max_deposit_usd NUMERIC(14, 4) NOT NULL DEFAULT 5000.0000 CHECK (max_deposit_usd >= min_deposit_usd),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.payment_providers (provider_key, display_name, is_enabled, supported_assets, supported_networks, min_deposit_usd, max_deposit_usd)
VALUES
    (
        'nowpayments',
        'NOWPayments',
        true,
        '["USDT", "USDC"]'::jsonb,
        '["TRC20", "ERC20", "BEP20", "Polygon", "Solana", "Base", "Arbitrum"]'::jsonb,
        5.0000,
        5000.0000
    ),
    (
        'faucetpay',
        'FaucetPay Merchant',
        true,
        '["USDT", "USDC", "TRX", "BNB", "LTC", "DOGE", "BTC", "ETH", "SOL", "MATIC"]'::jsonb,
        '["FaucetPay"]'::jsonb,
        1.0000,
        2500.0000
    )
ON CONFLICT (provider_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.deposit_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    advertiser_id UUID NOT NULL REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    provider TEXT NOT NULL CHECK (provider IN ('nowpayments', 'faucetpay')),
    external_order_id TEXT NOT NULL UNIQUE,
    external_payment_id TEXT,
    expected_amount_usd NUMERIC(14, 4) NOT NULL CHECK (expected_amount_usd > 0),
    expected_asset TEXT NOT NULL,
    expected_network TEXT NOT NULL,
    pay_currency_code TEXT NOT NULL,
    pay_amount NUMERIC(20, 8),
    pay_address TEXT,
    checkout_url TEXT,
    received_amount_crypto NUMERIC(20, 8),
    received_amount_usd NUMERIC(14, 4),
    credited_amount_usd NUMERIC(14, 4),
    tx_hash TEXT,
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN (
        'created',
        'waiting',
        'confirming',
        'confirmed',
        'sending',
        'partially_paid',
        'overpaid',
        'finished',
        'expired',
        'failed',
        'refunded',
        'chargeback'
    )),
    is_credited BOOLEAN NOT NULL DEFAULT false,
    credited_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    provider_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_deposit_provider_payment_id
    ON public.deposit_invoices(provider, external_payment_id)
    WHERE external_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_deposit_invoices_advertiser ON public.deposit_invoices(advertiser_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposit_invoices_status ON public.deposit_invoices(status, is_credited);

CREATE TABLE IF NOT EXISTS public.payment_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID REFERENCES public.deposit_invoices(id) ON DELETE SET NULL,
    advertiser_id UUID REFERENCES public.advertisers(id) ON DELETE SET NULL,
    provider TEXT NOT NULL CHECK (provider IN ('nowpayments', 'faucetpay')),
    external_event_key TEXT NOT NULL UNIQUE,
    provider_payment_id TEXT,
    event_status TEXT NOT NULL,
    amount_usd NUMERIC(14, 4),
    asset TEXT,
    network TEXT,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_events_invoice ON public.payment_events(invoice_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.webhook_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    provider TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    signature_valid BOOLEAN NOT NULL DEFAULT false,
    verification_error TEXT,
    http_status INTEGER NOT NULL DEFAULT 200,
    payload_hash TEXT NOT NULL,
    ip_address TEXT,
    headers_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_provider ON public.webhook_logs(provider, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_sig ON public.webhook_logs(signature_valid, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID REFERENCES public.deposit_invoices(id) ON DELETE SET NULL,
    advertiser_id UUID REFERENCES public.advertisers(id) ON DELETE SET NULL,
    provider TEXT NOT NULL,
    discrepancy_type TEXT NOT NULL CHECK (discrepancy_type IN (
        'underpayment',
        'overpayment',
        'network_mismatch',
        'asset_mismatch',
        'chargeback',
        'refund',
        'duplicate_webhook',
        'invalid_status_transition',
        'verification_failed'
    )),
    expected_usd NUMERIC(14, 4),
    received_usd NUMERIC(14, 4),
    credited_usd NUMERIC(14, 4),
    policy_action TEXT NOT NULL,
    notes TEXT,
    resolved BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_logs_created ON public.payment_reconciliation_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reconciliation_logs_unresolved ON public.payment_reconciliation_logs(resolved) WHERE resolved = false;

-- ----------------------------------------------------------------------------
-- 5. ADVERTISER CAMPAIGNS, TASKS SOURCE ISOLATION & TASK REVIEWS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advertiser_campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    advertiser_id UUID NOT NULL REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    task_id UUID UNIQUE REFERENCES public.tasks(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    reward_per_worker NUMERIC(12, 4) NOT NULL CHECK (reward_per_worker >= 0.001),
    total_slots INTEGER NOT NULL CHECK (total_slots > 0),
    platform_fee_rate NUMERIC(6, 4) NOT NULL DEFAULT 0.0500 CHECK (platform_fee_rate >= 0.0000 AND platform_fee_rate <= 0.5000),
    platform_fee_amount NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (platform_fee_amount >= 0.0000),
    worker_pool_amount NUMERIC(14, 4) NOT NULL CHECK (worker_pool_amount > 0.0000),
    gross_budget NUMERIC(14, 4) NOT NULL CHECK (gross_budget > 0.0000),
    reserved_remaining NUMERIC(14, 4) NOT NULL CHECK (reserved_remaining >= 0.0000),
    spent_amount NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (spent_amount >= 0.0000),
    refunded_amount NUMERIC(14, 4) NOT NULL DEFAULT 0.0000 CHECK (refunded_amount >= 0.0000),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'cancelled', 'flagged', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_campaigns_advertiser ON public.advertiser_campaigns(advertiser_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adv_campaigns_status ON public.advertiser_campaigns(status);

-- Extend public.tasks with strict source & funding ownership separation
ALTER TABLE public.tasks
    ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'admin',
    ADD COLUMN IF NOT EXISTS advertiser_id UUID REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS campaign_id UUID,
    ADD COLUMN IF NOT EXISTS funding_source TEXT NOT NULL DEFAULT 'platform_funded',
    ADD COLUMN IF NOT EXISTS review_owner_type TEXT NOT NULL DEFAULT 'admin';

DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.tasks'::regclass
          AND contype = 'c'
          AND (
              conname IN ('tasks_source_type_check', 'tasks_funding_source_check', 'tasks_review_owner_type_check', 'chk_tasks_source_isolation')
          )
    LOOP
        EXECUTE format('ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.tasks
        ADD CONSTRAINT tasks_source_type_check CHECK (source_type IN ('admin', 'advertiser')),
        ADD CONSTRAINT tasks_funding_source_check CHECK (funding_source IN ('platform_funded', 'advertiser_wallet')),
        ADD CONSTRAINT tasks_review_owner_type_check CHECK (review_owner_type IN ('admin', 'advertiser')),
        ADD CONSTRAINT chk_tasks_source_isolation CHECK (
            (source_type = 'admin' AND funding_source = 'platform_funded' AND review_owner_type = 'admin' AND advertiser_id IS NULL AND campaign_id IS NULL)
            OR
            (source_type = 'advertiser' AND funding_source = 'advertiser_wallet' AND review_owner_type = 'advertiser' AND advertiser_id IS NOT NULL)
        );
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.tasks'::regclass
          AND conname = 'fk_tasks_campaign_id'
    ) THEN
        ALTER TABLE public.tasks
            ADD CONSTRAINT fk_tasks_campaign_id
            FOREIGN KEY (campaign_id)
            REFERENCES public.advertiser_campaigns(id)
            ON DELETE RESTRICT
            DEFERRABLE INITIALLY DEFERRED;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tasks_source_type ON public.tasks(source_type, status);
CREATE INDEX IF NOT EXISTS idx_tasks_advertiser_id ON public.tasks(advertiser_id) WHERE advertiser_id IS NOT NULL;

-- Immutable Review Audit Table (Advertiser & Admin decisions)
CREATE TABLE IF NOT EXISTS public.task_reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    submission_id UUID NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    campaign_id UUID REFERENCES public.advertiser_campaigns(id) ON DELETE SET NULL,
    reviewer_type TEXT NOT NULL CHECK (reviewer_type IN ('advertiser', 'admin')),
    reviewer_id UUID NOT NULL,
    decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'escalated')),
    reason TEXT,
    reward_amount NUMERIC(14, 4) NOT NULL DEFAULT 0.0000,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_reviews_submission ON public.task_reviews(submission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_reviews_task ON public.task_reviews(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.advertiser_notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    advertiser_id UUID NOT NULL REFERENCES public.advertisers(id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    reference_id TEXT,
    message_preview TEXT,
    delivered BOOLEAN NOT NULL DEFAULT false,
    telegram_message_id BIGINT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_notifications_adv ON public.advertiser_notifications(advertiser_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (FAIL-CLOSED FOR ANON & REGULAR USERS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.advertisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_wallet_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_bot_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_telegram_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposit_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertiser_notifications ENABLE ROW LEVEL SECURITY;

-- Active administrators get read-only RLS visibility; service_role manages writes
DROP POLICY IF EXISTS "Admins read advertisers" ON public.advertisers;
CREATE POLICY "Admins read advertisers" ON public.advertisers FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read advertiser_wallets" ON public.advertiser_wallets;
CREATE POLICY "Admins read advertiser_wallets" ON public.advertiser_wallets FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read advertiser_wallet_ledger" ON public.advertiser_wallet_ledger;
CREATE POLICY "Admins read advertiser_wallet_ledger" ON public.advertiser_wallet_ledger FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read payment_providers" ON public.payment_providers;
CREATE POLICY "Admins read payment_providers" ON public.payment_providers FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read deposit_invoices" ON public.deposit_invoices;
CREATE POLICY "Admins read deposit_invoices" ON public.deposit_invoices FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read payment_events" ON public.payment_events;
CREATE POLICY "Admins read payment_events" ON public.payment_events FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read webhook_logs" ON public.webhook_logs;
CREATE POLICY "Admins read webhook_logs" ON public.webhook_logs FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read payment_reconciliation_logs" ON public.payment_reconciliation_logs;
CREATE POLICY "Admins read payment_reconciliation_logs" ON public.payment_reconciliation_logs FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read advertiser_campaigns" ON public.advertiser_campaigns;
CREATE POLICY "Admins read advertiser_campaigns" ON public.advertiser_campaigns FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read task_reviews" ON public.task_reviews;
CREATE POLICY "Admins read task_reviews" ON public.task_reviews FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Admins read advertiser_notifications" ON public.advertiser_notifications;
CREATE POLICY "Admins read advertiser_notifications" ON public.advertiser_notifications FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

-- ----------------------------------------------------------------------------
-- 7. ATOMIC STORED PROCEDURES (SERVICE_ROLE ONLY)
-- ----------------------------------------------------------------------------

-- 7A. Register or Sync Advertiser + Initialize Isolated Wallet Atomically
CREATE OR REPLACE FUNCTION public.register_or_sync_advertiser(
    p_telegram_id BIGINT,
    p_username TEXT DEFAULT NULL,
    p_first_name TEXT DEFAULT NULL,
    p_last_name TEXT DEFAULT NULL,
    p_language_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_is_new BOOLEAN := false;
BEGIN
    IF p_telegram_id IS NULL OR p_telegram_id <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TELEGRAM_ID', 'error', 'Valid Telegram user ID is required.');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE telegram_id = p_telegram_id FOR UPDATE;
    IF NOT FOUND THEN
        v_is_new := true;
        INSERT INTO public.advertisers (
            telegram_id, username, first_name, last_name, language_code, status, created_at, updated_at, last_active_at
        ) VALUES (
            p_telegram_id,
            NULLIF(LEFT(trim(COALESCE(p_username, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_first_name, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_last_name, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_language_code, '')), 16), ''),
            'active',
            NOW(),
            NOW(),
            NOW()
        )
        RETURNING * INTO v_adv;

        INSERT INTO public.advertiser_wallets (advertiser_id)
        VALUES (v_adv.id)
        ON CONFLICT (advertiser_id) DO NOTHING;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            v_adv.id,
            'advertiser',
            'advertiser_registered',
            'advertiser',
            v_adv.id::text,
            jsonb_build_object('telegram_id', p_telegram_id, 'username', v_adv.username)
        );
    ELSE
        UPDATE public.advertisers
        SET username = COALESCE(NULLIF(LEFT(trim(COALESCE(p_username, '')), 100), ''), username),
            first_name = COALESCE(NULLIF(LEFT(trim(COALESCE(p_first_name, '')), 100), ''), first_name),
            last_name = COALESCE(NULLIF(LEFT(trim(COALESCE(p_last_name, '')), 100), ''), last_name),
            language_code = COALESCE(NULLIF(LEFT(trim(COALESCE(p_language_code, '')), 16), ''), language_code),
            last_active_at = NOW(),
            updated_at = NOW()
        WHERE id = v_adv.id
        RETURNING * INTO v_adv;

        INSERT INTO public.advertiser_wallets (advertiser_id)
        VALUES (v_adv.id)
        ON CONFLICT (advertiser_id) DO NOTHING;
    END IF;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_adv.id;

    RETURN jsonb_build_object(
        'success', true,
        'is_new', v_is_new,
        'advertiser', to_jsonb(v_adv),
        'wallet', to_jsonb(v_wallet)
    );
EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_adv FROM public.advertisers WHERE telegram_id = p_telegram_id;
    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_adv.id;
    RETURN jsonb_build_object(
        'success', true,
        'is_new', false,
        'advertiser', to_jsonb(v_adv),
        'wallet', to_jsonb(v_wallet)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.register_or_sync_advertiser(BIGINT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_or_sync_advertiser(BIGINT, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 7B. Atomic Deposit Credit (Exactly-Once Final Verification & Immutable Ledger)
CREATE OR REPLACE FUNCTION public.credit_advertiser_deposit_atomic(
    p_invoice_id UUID,
    p_credit_usd NUMERIC(14, 4),
    p_received_usd NUMERIC(14, 4),
    p_received_crypto NUMERIC(20, 8),
    p_provider_payment_id TEXT,
    p_tx_hash TEXT DEFAULT NULL,
    p_final_status TEXT DEFAULT 'finished',
    p_provider_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_inv public.deposit_invoices%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_new_available NUMERIC(14, 4);
    v_idem_key TEXT;
BEGIN
    IF p_credit_usd IS NULL OR p_credit_usd <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_AMOUNT', 'error', 'Deposit credit amount must be positive.');
    END IF;

    IF p_final_status NOT IN ('finished', 'overpaid') THEN
        RETURN jsonb_build_object('success', false, 'code', 'NON_FINAL_STATUS', 'error', 'Only final verified statuses may credit wallet.');
    END IF;

    SELECT * INTO v_inv FROM public.deposit_invoices WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVOICE_NOT_FOUND', 'error', 'Deposit invoice not found.');
    END IF;

    IF v_inv.is_credited OR v_inv.status IN ('finished', 'overpaid') THEN
        SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_inv.advertiser_id;
        RETURN jsonb_build_object(
            'success', true,
            'already_credited', true,
            'invoice_id', v_inv.id,
            'advertiser_id', v_inv.advertiser_id,
            'credited_amount', v_inv.credited_amount_usd,
            'available_balance', COALESCE(v_wallet.available_balance, 0.0000)
        );
    END IF;

    IF v_inv.status IN ('refunded', 'chargeback', 'failed', 'expired') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'TERMINAL_INVOICE_STATUS',
            'error', format('Cannot credit invoice in terminal status: %s', v_inv.status)
        );
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = v_inv.advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser account not found.');
    END IF;

    INSERT INTO public.advertiser_wallets (advertiser_id)
    VALUES (v_inv.advertiser_id)
    ON CONFLICT (advertiser_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_inv.advertiser_id FOR UPDATE;

    v_idem_key := format('dep_%s_%s', v_inv.provider, v_inv.id::text);
    IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_idem_key) THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_credited', true,
            'invoice_id', v_inv.id,
            'advertiser_id', v_inv.advertiser_id,
            'available_balance', v_wallet.available_balance
        );
    END IF;

    v_new_available := v_wallet.available_balance + p_credit_usd;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_available,
        total_deposited = total_deposited + p_credit_usd,
        updated_at = NOW()
    WHERE advertiser_id = v_inv.advertiser_id;

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        v_inv.advertiser_id,
        'deposit_credit',
        p_credit_usd,
        v_wallet.available_balance,
        v_new_available,
        v_wallet.reserved_balance,
        v_wallet.reserved_balance,
        v_idem_key,
        'deposit_invoice',
        v_inv.id::text,
        format('%s deposit (%s %s) verified & credited', UPPER(v_inv.provider), v_inv.expected_asset, v_inv.expected_network)
    );

    UPDATE public.deposit_invoices
    SET status = p_final_status,
        external_payment_id = COALESCE(NULLIF(trim(COALESCE(p_provider_payment_id, '')), ''), external_payment_id),
        received_amount_usd = COALESCE(p_received_usd, p_credit_usd),
        received_amount_crypto = COALESCE(p_received_crypto, received_amount_crypto),
        credited_amount_usd = p_credit_usd,
        tx_hash = COALESCE(NULLIF(trim(COALESCE(p_tx_hash, '')), ''), tx_hash),
        is_credited = true,
        credited_at = NOW(),
        provider_payload = COALESCE(p_provider_payload, provider_payload),
        updated_at = NOW()
    WHERE id = v_inv.id;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        v_inv.advertiser_id,
        'payment',
        'advertiser_deposit_credited',
        'deposit_invoice',
        v_inv.id::text,
        jsonb_build_object(
            'provider', v_inv.provider,
            'credit_usd', p_credit_usd,
            'received_usd', p_received_usd,
            'asset', v_inv.expected_asset,
            'network', v_inv.expected_network,
            'provider_payment_id', p_provider_payment_id,
            'tx_hash', p_tx_hash
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'already_credited', false,
        'invoice_id', v_inv.id,
        'advertiser_id', v_inv.advertiser_id,
        'telegram_id', v_adv.telegram_id,
        'credited_amount', p_credit_usd,
        'available_balance', v_new_available,
        'reserved_balance', v_wallet.reserved_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.credit_advertiser_deposit_atomic(UUID, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_advertiser_deposit_atomic(UUID, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, JSONB) TO service_role;

-- 7C. Handle Deposit Refund / Chargeback Safely (Prevents negative wallet crash + flags advertiser)
CREATE OR REPLACE FUNCTION public.handle_advertiser_deposit_reversal_atomic(
    p_invoice_id UUID,
    p_reversal_status TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_inv public.deposit_invoices%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_idem_key TEXT;
    v_deduct NUMERIC(14, 4) := 0.0000;
    v_new_avail NUMERIC(14, 4);
    v_shortfall NUMERIC(14, 4) := 0.0000;
BEGIN
    IF p_reversal_status NOT IN ('refunded', 'chargeback') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_REVERSAL_STATUS', 'error', 'Reversal status must be refunded or chargeback.');
    END IF;

    SELECT * INTO v_inv FROM public.deposit_invoices WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVOICE_NOT_FOUND', 'error', 'Invoice not found.');
    END IF;

    v_idem_key := format('dep_rev_%s_%s', v_inv.provider, v_inv.id::text);
    IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_idem_key) THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;

    IF NOT v_inv.is_credited OR COALESCE(v_inv.credited_amount_usd, 0.0000) <= 0 THEN
        UPDATE public.deposit_invoices
        SET status = p_reversal_status, updated_at = NOW()
        WHERE id = v_inv.id;
        RETURN jsonb_build_object('success', true, 'already_processed', false, 'deducted', 0.0000, 'note', 'Invoice was never credited.');
    END IF;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_inv.advertiser_id FOR UPDATE;
    v_deduct := LEAST(v_wallet.available_balance, COALESCE(v_inv.credited_amount_usd, 0.0000));
    v_shortfall := GREATEST(0.0000, COALESCE(v_inv.credited_amount_usd, 0.0000) - v_deduct);
    v_new_avail := v_wallet.available_balance - v_deduct;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        updated_at = NOW()
    WHERE advertiser_id = v_inv.advertiser_id;

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        v_inv.advertiser_id,
        'chargeback_reversal',
        -v_deduct,
        v_wallet.available_balance,
        v_new_avail,
        v_wallet.reserved_balance,
        v_wallet.reserved_balance,
        v_idem_key,
        'deposit_invoice',
        v_inv.id::text,
        format('Deposit %s (%s): deducted $%s, shortfall $%s', p_reversal_status, COALESCE(p_reason, 'provider notice'), v_deduct, v_shortfall)
    );

    UPDATE public.deposit_invoices
    SET status = p_reversal_status, updated_at = NOW()
    WHERE id = v_inv.id;

    IF v_shortfall > 0 OR p_reversal_status = 'chargeback' THEN
        UPDATE public.advertisers
        SET fraud_flags = fraud_flags + 1,
            status = CASE WHEN v_shortfall > 0 THEN 'suspended' ELSE status END,
            suspicion_note = COALESCE(p_reason, format('Provider %s shortfall $%s', p_reversal_status, v_shortfall)),
            updated_at = NOW()
        WHERE id = v_inv.advertiser_id;
    END IF;

    INSERT INTO public.payment_reconciliation_logs (
        invoice_id, advertiser_id, provider, discrepancy_type,
        expected_usd, received_usd, credited_usd, policy_action, notes, resolved
    ) VALUES (
        v_inv.id, v_inv.advertiser_id, v_inv.provider, p_reversal_status,
        v_inv.expected_amount_usd, v_inv.received_amount_usd, v_inv.credited_amount_usd,
        CASE WHEN v_shortfall > 0 THEN 'advertiser_suspended_shortfall' ELSE 'balance_reversed' END,
        p_reason,
        (v_shortfall = 0)
    );

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'deducted', v_deduct,
        'shortfall', v_shortfall,
        'available_balance', v_new_avail
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_advertiser_deposit_reversal_atomic(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_advertiser_deposit_reversal_atomic(UUID, TEXT, TEXT) TO service_role;

-- 7D. Create Advertiser Campaign & Marketplace Task Atomically (Locks Wallet + Reserves Budget)
CREATE OR REPLACE FUNCTION public.create_advertiser_campaign_and_task_atomic(
    p_advertiser_id UUID,
    p_title TEXT,
    p_description TEXT,
    p_category TEXT,
    p_target_url TEXT,
    p_reward_per_worker NUMERIC(12, 4),
    p_total_slots INTEGER,
    p_proof_instructions TEXT,
    p_allowed_countries TEXT[] DEFAULT ARRAY['International'],
    p_job_length INTEGER DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_cfg JSONB;
    v_fee_pct NUMERIC(6, 2) := 5.0;
    v_fee_rate NUMERIC(6, 4);
    v_min_reward NUMERIC(12, 4) := 0.0050;
    v_max_reward NUMERIC(12, 4) := 50.0000;
    v_min_slots INTEGER := 5;
    v_max_slots INTEGER := 10000;
    v_worker_pool NUMERIC(14, 4);
    v_fee_amount NUMERIC(14, 4);
    v_gross_budget NUMERIC(14, 4);
    v_new_avail NUMERIC(14, 4);
    v_new_reserved NUMERIC(14, 4);
    v_campaign_id UUID := uuid_generate_v4();
    v_task_id UUID := uuid_generate_v4();
    v_clean_countries TEXT[];
BEGIN
    SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'advertiser_config';
    IF v_cfg IS NOT NULL THEN
        v_fee_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_cfg->>'platform_fee_percent')::numeric, 5.0)));
        v_min_reward := GREATEST(0.0010, COALESCE((v_cfg->>'min_task_reward_usd')::numeric, 0.0050));
        v_max_reward := LEAST(500.0000, COALESCE((v_cfg->>'max_task_reward_usd')::numeric, 50.0000));
        v_min_slots := GREATEST(1, COALESCE((v_cfg->>'min_task_slots')::integer, 5));
        v_max_slots := LEAST(100000, COALESCE((v_cfg->>'max_task_slots')::integer, 10000));
    END IF;
    v_fee_rate := ROUND(v_fee_pct / 100.0, 4);

    IF p_title IS NULL OR length(trim(p_title)) < 3 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TITLE', 'error', 'Task title must be at least 3 characters.');
    END IF;
    IF p_description IS NULL OR length(trim(p_description)) < 5 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_DESCRIPTION', 'error', 'Task description must be at least 5 characters.');
    END IF;
    IF p_reward_per_worker IS NULL OR p_reward_per_worker < v_min_reward OR p_reward_per_worker > v_max_reward THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_REWARD',
            'error', format('Reward per worker must be between $%s and $%s.', v_min_reward, v_max_reward)
        );
    END IF;
    IF p_total_slots IS NULL OR p_total_slots < v_min_slots OR p_total_slots > v_max_slots THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_SLOTS',
            'error', format('Total slots must be between %s and %s.', v_min_slots, v_max_slots)
        );
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser account not found.');
    END IF;
    IF v_adv.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_SUSPENDED', 'error', 'Your advertiser account is not active.');
    END IF;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'WALLET_NOT_FOUND', 'error', 'Advertiser wallet not initialized.');
    END IF;

    v_worker_pool := ROUND(p_reward_per_worker * p_total_slots, 4);
    v_fee_amount := ROUND(v_worker_pool * v_fee_rate, 4);
    v_gross_budget := v_worker_pool + v_fee_amount;

    IF v_wallet.available_balance < v_gross_budget THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INSUFFICIENT_FUNDS',
            'error', format('Insufficient available balance. Required: $%s, Available: $%s', v_gross_budget, v_wallet.available_balance),
            'required_budget', v_gross_budget,
            'available_balance', v_wallet.available_balance
        );
    END IF;

    v_clean_countries := COALESCE(NULLIF(p_allowed_countries, '{}'::text[]), ARRAY['International']);
    v_new_avail := v_wallet.available_balance - v_gross_budget;
    v_new_reserved := v_wallet.reserved_balance + v_gross_budget;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        reserved_balance = v_new_reserved,
        updated_at = NOW()
    WHERE advertiser_id = p_advertiser_id;

    -- Insert campaign & task atomically (tasks.campaign_id FK is DEFERRABLE INITIALLY DEFERRED)
    INSERT INTO public.tasks (
        id, title, description, category, reward, max_completions, current_completions,
        target_url, job_length, allowed_countries, proof_instructions, verification_type,
        status, source_type, advertiser_id, campaign_id, funding_source, review_owner_type, created_at
    ) VALUES (
        v_task_id,
        LEFT(trim(p_title), 120),
        LEFT(trim(p_description), 1000),
        LEFT(COALESCE(NULLIF(trim(p_category), ''), 'Other'), 40),
        p_reward_per_worker,
        p_total_slots,
        0,
        NULLIF(LEFT(trim(COALESCE(p_target_url, '')), 300), ''),
        GREATEST(1, LEAST(120, COALESCE(p_job_length, 5))),
        v_clean_countries,
        LEFT(COALESCE(NULLIF(trim(p_proof_instructions), ''), 'Upload a clear screenshot proving completion.'), 500),
        'manual_screenshot',
        'active',
        'advertiser',
        p_advertiser_id,
        v_campaign_id,
        'advertiser_wallet',
        'advertiser',
        NOW()
    );

    INSERT INTO public.advertiser_campaigns (
        id, advertiser_id, task_id, title, category, reward_per_worker, total_slots,
        platform_fee_rate, platform_fee_amount, worker_pool_amount, gross_budget,
        reserved_remaining, spent_amount, refunded_amount, status, created_at, updated_at
    ) VALUES (
        v_campaign_id,
        p_advertiser_id,
        v_task_id,
        LEFT(trim(p_title), 120),
        LEFT(COALESCE(NULLIF(trim(p_category), ''), 'Other'), 40),
        p_reward_per_worker,
        p_total_slots,
        v_fee_rate,
        v_fee_amount,
        v_worker_pool,
        v_gross_budget,
        v_gross_budget,
        0.0000,
        0.0000,
        'active',
        NOW(),
        NOW()
    );

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        p_advertiser_id,
        'campaign_reserve',
        -v_gross_budget,
        v_wallet.available_balance,
        v_new_avail,
        v_wallet.reserved_balance,
        v_new_reserved,
        format('camp_res_%s', v_campaign_id::text),
        'advertiser_campaign',
        v_campaign_id::text,
        format('Reserved budget for task "%s" (%s slots)', LEFT(trim(p_title), 80), p_total_slots)
    );

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_advertiser_id,
        'advertiser',
        'advertiser_campaign_created',
        'advertiser_campaign',
        v_campaign_id::text,
        jsonb_build_object(
            'task_id', v_task_id,
            'reward_per_worker', p_reward_per_worker,
            'total_slots', p_total_slots,
            'worker_pool', v_worker_pool,
            'platform_fee', v_fee_amount,
            'gross_budget', v_gross_budget
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'campaign_id', v_campaign_id,
        'task_id', v_task_id,
        'worker_pool_amount', v_worker_pool,
        'platform_fee_amount', v_fee_amount,
        'gross_budget', v_gross_budget,
        'available_balance', v_new_avail,
        'reserved_balance', v_new_reserved
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_advertiser_campaign_and_task_atomic(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT[], INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_advertiser_campaign_and_task_atomic(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT[], INTEGER) TO service_role;

-- 7E. Advertiser Review Submission (Strict Ownership + Reserved Release + Worker Payout)
CREATE OR REPLACE FUNCTION public.advertiser_review_submission_atomic(
    p_advertiser_id UUID,
    p_submission_id UUID,
    p_decision TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sub public.submissions%ROWTYPE;
    v_task public.tasks%ROWTYPE;
    v_campaign public.advertiser_campaigns%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_new_completions INTEGER;
    v_release_total NUMERIC(14, 4) := 0.0000;
    v_fee_portion NUMERIC(14, 4) := 0.0000;
    v_new_reserved_wallet NUMERIC(14, 4);
    v_new_reserved_camp NUMERIC(14, 4);
    v_new_avail_wallet NUMERIC(14, 4);
    v_credit_res JSONB;
    v_pending_after INTEGER := 0;
    v_per_slot_cap NUMERIC(14, 4);
    v_required_hold NUMERIC(14, 4);
    v_auto_refund NUMERIC(14, 4) := 0.0000;
    v_clean_reason TEXT := NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), '');
BEGIN
    IF p_decision NOT IN ('approved', 'rejected') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_DECISION', 'error', 'Decision must be approved or rejected.');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser account not found.');
    END IF;
    IF v_adv.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_SUSPENDED', 'error', 'Advertiser account is suspended.');
    END IF;

    SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'SUBMISSION_NOT_FOUND', 'error', 'Submission not found.');
    END IF;

    IF v_sub.status != 'pending' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ALREADY_REVIEWED',
            'error', format('Submission has already been %s.', v_sub.status)
        );
    END IF;

    SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'TASK_NOT_FOUND', 'error', 'Task not found.');
    END IF;

    -- STRICT SOURCE & OWNERSHIP ISOLATION CHECK
    IF COALESCE(v_task.source_type, 'admin') != 'advertiser'
       OR COALESCE(v_task.review_owner_type, 'admin') != 'advertiser'
       OR v_task.advertiser_id IS DISTINCT FROM p_advertiser_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHORIZED_TASK_OWNERSHIP',
            'error', 'Access denied: you can only review submissions for your own advertiser tasks.'
        );
    END IF;

    SELECT * INTO v_campaign
    FROM public.advertiser_campaigns
    WHERE task_id = v_task.id AND advertiser_id = p_advertiser_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'CAMPAIGN_NOT_FOUND', 'error', 'Associated advertiser campaign not found.');
    END IF;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = p_advertiser_id FOR UPDATE;

    IF p_decision = 'approved' THEN
        IF COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            RETURN jsonb_build_object('success', false, 'code', 'QUOTA_REACHED', 'error', 'All task completion slots are already filled.');
        END IF;

        IF v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            RETURN jsonb_build_object('success', false, 'code', 'INSUFFICIENT_RESERVED_FUNDS', 'error', 'Insufficient reserved campaign funds for payout.');
        END IF;

        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_new_completions >= v_campaign.total_slots THEN
            v_release_total := v_campaign.reserved_remaining;
        ELSE
            v_fee_portion := ROUND(v_task.reward * v_campaign.platform_fee_rate, 4);
            v_release_total := LEAST(v_campaign.reserved_remaining, v_task.reward + v_fee_portion);
        END IF;

        IF v_wallet.reserved_balance < v_release_total THEN
            v_release_total := LEAST(v_wallet.reserved_balance, v_campaign.reserved_remaining);
        END IF;

        v_fee_portion := GREATEST(0.0000, v_release_total - v_task.reward);
        v_new_reserved_wallet := v_wallet.reserved_balance - v_release_total;
        v_new_reserved_camp := v_campaign.reserved_remaining - v_release_total;

        UPDATE public.submissions
        SET status = 'approved',
            admin_comment = COALESCE(v_clean_reason, 'Approved by advertiser'),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        UPDATE public.tasks
        SET current_completions = v_new_completions,
            status = CASE
                WHEN v_new_completions >= max_completions THEN 'completed'
                ELSE status
            END
        WHERE id = v_task.id;

        UPDATE public.advertiser_campaigns
        SET reserved_remaining = v_new_reserved_camp,
            spent_amount = spent_amount + v_release_total,
            status = CASE
                WHEN v_new_completions >= total_slots AND status NOT IN ('cancelled', 'suspended') THEN 'completed'
                ELSE status
            END,
            updated_at = NOW()
        WHERE id = v_campaign.id;

        UPDATE public.advertiser_wallets
        SET reserved_balance = v_new_reserved_wallet,
            total_spent = total_spent + v_release_total,
            updated_at = NOW()
        WHERE advertiser_id = p_advertiser_id;

        INSERT INTO public.advertiser_wallet_ledger (
            advertiser_id, entry_type, amount, balance_before, balance_after,
            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
        ) VALUES (
            p_advertiser_id,
            'campaign_payout',
            -v_task.reward,
            v_wallet.available_balance,
            v_wallet.available_balance,
            v_wallet.reserved_balance,
            v_wallet.reserved_balance - v_task.reward,
            format('adv_payout_%s', p_submission_id::text),
            'submission',
            p_submission_id::text,
            format('Worker payout for "%s" (submission %s)', LEFT(v_task.title, 60), LEFT(p_submission_id::text, 8))
        );

        IF v_fee_portion > 0 THEN
            INSERT INTO public.advertiser_wallet_ledger (
                advertiser_id, entry_type, amount, balance_before, balance_after,
                reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
            ) VALUES (
                p_advertiser_id,
                'fee_charge',
                -v_fee_portion,
                v_wallet.available_balance,
                v_wallet.available_balance,
                v_wallet.reserved_balance - v_task.reward,
                v_new_reserved_wallet,
                format('adv_fee_%s', p_submission_id::text),
                'submission',
                p_submission_id::text,
                format('Platform fee for "%s" completion', LEFT(v_task.title, 60))
            );
        END IF;

        -- Credit Worker wallet via trusted Payvora atomic_wallet_credit() (includes 10% referral bonus)
        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', p_submission_id),
            p_submission_id::text,
            format('Task completed: %s', v_task.title)
        ) INTO v_credit_res;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'advertiser', p_advertiser_id, 'approved', v_clean_reason, v_task.reward
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_advertiser_id,
            'advertiser',
            'advertiser_submission_approved',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion
            )
        );

        -- If campaign is cancelled and all remaining pending submissions are now settled, refund leftover unused reserve
        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            IF v_pending_after = 0 AND v_new_reserved_camp > 0 THEN
                v_auto_refund := LEAST(v_new_reserved_camp, v_new_reserved_wallet);
                IF v_auto_refund > 0 THEN
                    v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                    UPDATE public.advertiser_wallets
                    SET available_balance = v_new_avail_wallet,
                        reserved_balance = v_new_reserved_wallet - v_auto_refund,
                        total_refunded = total_refunded + v_auto_refund,
                        updated_at = NOW()
                    WHERE advertiser_id = p_advertiser_id;

                    UPDATE public.advertiser_campaigns
                    SET reserved_remaining = v_new_reserved_camp - v_auto_refund,
                        refunded_amount = refunded_amount + v_auto_refund,
                        updated_at = NOW()
                    WHERE id = v_campaign.id;

                    INSERT INTO public.advertiser_wallet_ledger (
                        advertiser_id, entry_type, amount, balance_before, balance_after,
                        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                    ) VALUES (
                        p_advertiser_id,
                        'campaign_refund',
                        v_auto_refund,
                        v_wallet.available_balance,
                        v_new_avail_wallet,
                        v_new_reserved_wallet,
                        v_new_reserved_wallet - v_auto_refund,
                        format('camp_postrev_ref_%s_%s', v_campaign.id::text, p_submission_id::text),
                        'advertiser_campaign',
                        v_campaign.id::text,
                        'Released leftover reserved budget after final cancelled-campaign review'
                    );
                END IF;
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'approved',
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'reward_credited', v_task.reward,
            'worker_wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, 0),
            'auto_refunded', v_auto_refund
        );

    ELSE
        -- REJECTED: Keep slot open (or refund unencumbered slot if campaign already cancelled)
        UPDATE public.submissions
        SET status = 'rejected',
            admin_comment = COALESCE(v_clean_reason, 'Proof declined by advertiser'),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'advertiser', p_advertiser_id, 'rejected', v_clean_reason, 0.0000
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_advertiser_id,
            'advertiser',
            'advertiser_submission_rejected',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'worker_id', v_sub.user_id,
                'reason', v_clean_reason
            )
        );

        IF v_campaign.status IN ('cancelled', 'suspended') AND v_campaign.reserved_remaining > 0 THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            v_per_slot_cap := CEIL((v_campaign.gross_budget / GREATEST(1, v_campaign.total_slots)) * 10000.0) / 10000.0;
            v_required_hold := CASE
                WHEN v_pending_after = 0 THEN 0.0000
                ELSE LEAST(v_campaign.reserved_remaining, ROUND(v_pending_after * v_per_slot_cap, 4))
            END;
            v_auto_refund := LEAST(v_wallet.reserved_balance, GREATEST(0.0000, v_campaign.reserved_remaining - v_required_hold));
            IF v_auto_refund > 0 THEN
                v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                v_new_reserved_wallet := v_wallet.reserved_balance - v_auto_refund;
                UPDATE public.advertiser_wallets
                SET available_balance = v_new_avail_wallet,
                    reserved_balance = v_new_reserved_wallet,
                    total_refunded = total_refunded + v_auto_refund,
                    updated_at = NOW()
                WHERE advertiser_id = p_advertiser_id;

                UPDATE public.advertiser_campaigns
                SET reserved_remaining = reserved_remaining - v_auto_refund,
                    refunded_amount = refunded_amount + v_auto_refund,
                    updated_at = NOW()
                WHERE id = v_campaign.id;

                INSERT INTO public.advertiser_wallet_ledger (
                    advertiser_id, entry_type, amount, balance_before, balance_after,
                    reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                ) VALUES (
                    p_advertiser_id,
                    'campaign_refund',
                    v_auto_refund,
                    v_wallet.available_balance,
                    v_new_avail_wallet,
                    v_wallet.reserved_balance,
                    v_new_reserved_wallet,
                    format('camp_rej_ref_%s_%s', v_campaign.id::text, p_submission_id::text),
                    'advertiser_campaign',
                    v_campaign.id::text,
                    'Refunded unreserved budget after rejecting pending submission on cancelled campaign'
                );
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'rejected',
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'reason', v_clean_reason,
            'auto_refunded', v_auto_refund
        );
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.advertiser_review_submission_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advertiser_review_submission_atomic(UUID, UUID, TEXT, TEXT) TO service_role;

-- 7F. Pause / Resume / Cancel Advertiser Campaign (Safe Refund of Unused Budget)
CREATE OR REPLACE FUNCTION public.update_advertiser_campaign_status_atomic(
    p_campaign_id UUID,
    p_actor_type TEXT,
    p_actor_id UUID,
    p_new_status TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_camp public.advertiser_campaigns%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_pending_cnt INTEGER := 0;
    v_per_slot_cap NUMERIC(14, 4);
    v_required_hold NUMERIC(14, 4) := 0.0000;
    v_refund_amt NUMERIC(14, 4) := 0.0000;
    v_new_avail NUMERIC(14, 4);
    v_new_reserved NUMERIC(14, 4);
    v_task_status TEXT;
BEGIN
    IF p_actor_type NOT IN ('advertiser', 'admin') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_ACTOR', 'error', 'Actor must be advertiser or admin.');
    END IF;

    IF p_new_status NOT IN ('active', 'paused', 'cancelled', 'suspended') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_STATUS', 'error', 'Unsupported campaign status.');
    END IF;

    SELECT * INTO v_camp FROM public.advertiser_campaigns WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'CAMPAIGN_NOT_FOUND', 'error', 'Campaign not found.');
    END IF;

    IF p_actor_type = 'advertiser' AND v_camp.advertiser_id IS DISTINCT FROM p_actor_id THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'You do not own this campaign.');
    END IF;

    IF p_actor_type = 'advertiser' AND v_camp.status IN ('suspended', 'completed', 'cancelled') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TRANSITION', 'error', format('Cannot change status from %s.', v_camp.status));
    END IF;

    IF p_actor_type = 'advertiser' AND p_new_status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Only administrators can suspend campaigns.');
    END IF;

    v_task_status := CASE
        WHEN p_new_status = 'active' THEN 'active'
        WHEN p_new_status = 'paused' THEN 'paused'
        ELSE 'archived'
    END;

    UPDATE public.tasks
    SET status = CASE WHEN status = 'completed' THEN 'completed' ELSE v_task_status END
    WHERE id = v_camp.task_id;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_camp.advertiser_id FOR UPDATE;

    IF p_new_status IN ('cancelled', 'suspended') AND v_camp.reserved_remaining > 0 THEN
        SELECT COUNT(*) INTO v_pending_cnt
        FROM public.submissions
        WHERE task_id = v_camp.task_id AND status = 'pending';

        v_per_slot_cap := CEIL((v_camp.gross_budget / GREATEST(1, v_camp.total_slots)) * 10000.0) / 10000.0;
        v_required_hold := CASE
            WHEN v_pending_cnt = 0 THEN 0.0000
            ELSE LEAST(v_camp.reserved_remaining, ROUND(v_pending_cnt * v_per_slot_cap, 4))
        END;
        v_refund_amt := LEAST(v_wallet.reserved_balance, GREATEST(0.0000, v_camp.reserved_remaining - v_required_hold));

        IF v_refund_amt > 0 THEN
            v_new_avail := v_wallet.available_balance + v_refund_amt;
            v_new_reserved := v_wallet.reserved_balance - v_refund_amt;

            UPDATE public.advertiser_wallets
            SET available_balance = v_new_avail,
                reserved_balance = v_new_reserved,
                total_refunded = total_refunded + v_refund_amt,
                updated_at = NOW()
            WHERE advertiser_id = v_camp.advertiser_id;

            UPDATE public.advertiser_campaigns
            SET status = p_new_status,
                reserved_remaining = reserved_remaining - v_refund_amt,
                refunded_amount = refunded_amount + v_refund_amt,
                updated_at = NOW()
            WHERE id = p_campaign_id;

            INSERT INTO public.advertiser_wallet_ledger (
                advertiser_id, entry_type, amount, balance_before, balance_after,
                reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
            ) VALUES (
                v_camp.advertiser_id,
                'campaign_refund',
                v_refund_amt,
                v_wallet.available_balance,
                v_new_avail,
                v_wallet.reserved_balance,
                v_new_reserved,
                format('camp_cancel_ref_%s_%s', v_camp.id::text, extract(epoch from clock_timestamp())::text),
                'advertiser_campaign',
                v_camp.id::text,
                format('Unused budget refund on campaign %s (%s pending kept held)', p_new_status, v_pending_cnt)
            );
        ELSE
            UPDATE public.advertiser_campaigns
            SET status = p_new_status, updated_at = NOW()
            WHERE id = p_campaign_id;
        END IF;
    ELSE
        UPDATE public.advertiser_campaigns
        SET status = p_new_status, updated_at = NOW()
        WHERE id = p_campaign_id;
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_actor_id,
        p_actor_type,
        format('advertiser_campaign_%s', p_new_status),
        'advertiser_campaign',
        p_campaign_id::text,
        jsonb_build_object(
            'previous_status', v_camp.status,
            'new_status', p_new_status,
            'refunded_amount', v_refund_amt,
            'pending_held_count', v_pending_cnt,
            'reason', p_reason
        )
    );

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_camp.advertiser_id;

    RETURN jsonb_build_object(
        'success', true,
        'campaign_id', p_campaign_id,
        'status', p_new_status,
        'refunded_amount', v_refund_amt,
        'pending_held_count', v_pending_cnt,
        'available_balance', v_wallet.available_balance,
        'reserved_balance', v_wallet.reserved_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_advertiser_campaign_status_atomic(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_advertiser_campaign_status_atomic(UUID, TEXT, UUID, TEXT, TEXT) TO service_role;

-- 7G. Enforce STRICT Admin vs Advertiser Isolation in admin_review_submission()
CREATE OR REPLACE FUNCTION public.admin_review_submission(
    p_admin_id UUID,
    p_submission_id UUID,
    p_decision TEXT,
    p_comment TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_submission submissions%ROWTYPE;
    v_task tasks%ROWTYPE;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Administrator account invalid or inactive.');
    END IF;

    SELECT * INTO v_submission FROM submissions WHERE id = p_submission_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Submission not found.');
    END IF;

    IF v_submission.status != 'pending' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Submission is already reviewed.');
    END IF;

    SELECT * INTO v_task FROM tasks WHERE id = v_submission.task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Associated task not found.');
    END IF;

    -- STRICT SOURCE ISOLATION: Prevent admin review from crediting advertiser tasks out of platform treasury
    IF COALESCE(v_task.source_type, 'admin') != 'admin'
       OR COALESCE(v_task.review_owner_type, 'admin') != 'admin'
       OR COALESCE(v_task.funding_source, 'platform_funded') != 'platform_funded' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ADVERTISER_TASK_ISOLATED',
            'error', 'This submission belongs to an advertiser-funded task and must be reviewed by the owning advertiser.'
        );
    END IF;

    IF p_decision = 'approved' THEN
        IF COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 100) THEN
            RETURN jsonb_build_object('success', false, 'error', 'Task completion quota has already been reached.');
        END IF;

        UPDATE submissions
        SET status = 'approved',
            admin_comment = p_comment,
            reviewed_by = p_admin_id,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        UPDATE tasks
        SET current_completions = current_completions + 1,
            status = CASE WHEN current_completions + 1 >= max_completions THEN 'completed' ELSE status END
        WHERE id = v_submission.task_id;

        PERFORM atomic_wallet_credit(
            v_submission.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', p_submission_id),
            p_submission_id::text,
            format('Task completed: %s', v_task.title)
        );

        INSERT INTO task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, NULL, 'admin', p_admin_id, 'approved', p_comment, v_task.reward
        );

        INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (p_admin_id, 'admin', 'task_submission_approved', 'submission', p_submission_id::text,
                jsonb_build_object('reward', v_task.reward, 'user_id', v_submission.user_id));

        RETURN jsonb_build_object('success', true, 'status', 'approved', 'reward_credited', v_task.reward);

    ELSIF p_decision = 'rejected' THEN
        UPDATE submissions
        SET status = 'rejected',
            admin_comment = p_comment,
            reviewed_by = p_admin_id,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        INSERT INTO task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, NULL, 'admin', p_admin_id, 'rejected', p_comment, 0.0000
        );

        INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (p_admin_id, 'admin', 'task_submission_rejected', 'submission', p_submission_id::text,
                jsonb_build_object('reason', p_comment, 'user_id', v_submission.user_id));

        RETURN jsonb_build_object('success', true, 'status', 'rejected');
    ELSE
        RETURN jsonb_build_object('success', false, 'error', 'Invalid decision (must be approved or rejected).');
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_review_submission(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_submission(UUID, UUID, TEXT, TEXT) TO service_role;

-- 7H. Update Marketplace Slot RPCs to expose source_type safely (never advertiser PII/wallet)
DROP FUNCTION IF EXISTS public.get_active_tasks_with_slots();
CREATE FUNCTION public.get_active_tasks_with_slots()
RETURNS TABLE (
    id UUID,
    title TEXT,
    description TEXT,
    category TEXT,
    reward NUMERIC(12, 4),
    max_completions INTEGER,
    current_completions INTEGER,
    pending_submissions INTEGER,
    remaining_slots INTEGER,
    target_url TEXT,
    job_length INTEGER,
    allowed_countries TEXT[],
    proof_instructions TEXT,
    verification_type TEXT,
    verification_chat_id TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    source_type TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
    IF v_jwt_role != 'service_role' THEN
        IF v_uid IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = v_uid AND u.status != 'suspended'
        ) THEN
            RETURN;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        t.id,
        t.title,
        t.description,
        t.category,
        t.reward::NUMERIC(12, 4),
        COALESCE(t.max_completions, 100)::INTEGER AS max_completions,
        COALESCE(t.current_completions, 0)::INTEGER AS current_completions,
        COALESCE(p.cnt, 0)::INTEGER AS pending_submissions,
        GREATEST(
            0,
            COALESCE(t.max_completions, 100)
            - COALESCE(t.current_completions, 0)
            - COALESCE(p.cnt, 0)
        )::INTEGER AS remaining_slots,
        t.target_url,
        t.job_length,
        t.allowed_countries,
        t.proof_instructions,
        COALESCE(t.verification_type, 'manual_screenshot')::TEXT AS verification_type,
        t.verification_chat_id,
        t.status,
        t.created_at,
        COALESCE(t.source_type, 'admin')::TEXT AS source_type
    FROM public.tasks t
    LEFT JOIN LATERAL (
        SELECT COUNT(*)::INTEGER AS cnt
        FROM public.submissions s
        WHERE s.task_id = t.id
          AND s.status = 'pending'
    ) p ON TRUE
    WHERE t.status = 'active'
      AND (
          COALESCE(t.max_completions, 100)
          - COALESCE(t.current_completions, 0)
          - COALESCE(p.cnt, 0)
      ) > 0
      AND (
          t.source_type = 'admin'
          OR EXISTS (
              SELECT 1 FROM public.advertiser_campaigns ac
              JOIN public.advertisers adv ON adv.id = ac.advertiser_id
              WHERE ac.task_id = t.id
                AND ac.status = 'active'
                AND adv.status = 'active'
          )
      )
      AND (
          v_uid IS NULL
          OR NOT EXISTS (
              SELECT 1
              FROM public.submissions us
              WHERE us.task_id = t.id
                AND us.user_id = v_uid
                AND (
                    us.status IN ('pending', 'approved')
                    OR (us.status = 'rejected' AND COALESCE(us.attempt_count, 1) >= 3)
                )
          )
      )
    ORDER BY t.created_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_active_tasks_with_slots() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_tasks_with_slots() TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_task_with_slots(UUID);
CREATE FUNCTION public.get_task_with_slots(p_task_id UUID)
RETURNS TABLE (
    id UUID,
    title TEXT,
    description TEXT,
    category TEXT,
    reward NUMERIC(12, 4),
    max_completions INTEGER,
    current_completions INTEGER,
    pending_submissions INTEGER,
    remaining_slots INTEGER,
    target_url TEXT,
    job_length INTEGER,
    allowed_countries TEXT[],
    proof_instructions TEXT,
    verification_type TEXT,
    verification_chat_id TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    source_type TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
    v_is_admin BOOLEAN := false;
BEGIN
    IF v_jwt_role = 'service_role' THEN
        v_is_admin := true;
    ELSE
        IF v_uid IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = v_uid AND u.status != 'suspended'
        ) THEN
            IF v_uid IS NOT NULL AND EXISTS (
                SELECT 1 FROM public.admin_users a
                WHERE a.auth_user_id = v_uid AND a.status = 'active'
            ) THEN
                v_is_admin := true;
            ELSE
                RETURN;
            END IF;
        END IF;
    END IF;

    RETURN QUERY
    SELECT
        t.id,
        t.title,
        t.description,
        t.category,
        t.reward::NUMERIC(12, 4),
        COALESCE(t.max_completions, 100)::INTEGER AS max_completions,
        COALESCE(t.current_completions, 0)::INTEGER AS current_completions,
        COALESCE(p.cnt, 0)::INTEGER AS pending_submissions,
        GREATEST(
            0,
            COALESCE(t.max_completions, 100)
            - COALESCE(t.current_completions, 0)
            - COALESCE(p.cnt, 0)
        )::INTEGER AS remaining_slots,
        t.target_url,
        t.job_length,
        t.allowed_countries,
        t.proof_instructions,
        COALESCE(t.verification_type, 'manual_screenshot')::TEXT AS verification_type,
        t.verification_chat_id,
        t.status,
        t.created_at,
        COALESCE(t.source_type, 'admin')::TEXT AS source_type
    FROM public.tasks t
    LEFT JOIN LATERAL (
        SELECT COUNT(*)::INTEGER AS cnt
        FROM public.submissions s
        WHERE s.task_id = t.id
          AND s.status = 'pending'
    ) p ON TRUE
    WHERE t.id = p_task_id
      AND (
          t.status = 'active'
          OR v_is_admin
          OR (
              v_uid IS NOT NULL
              AND EXISTS (
                  SELECT 1 FROM public.submissions us
                  WHERE us.task_id = t.id AND us.user_id = v_uid
              )
          )
      );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_task_with_slots(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_task_with_slots(UUID) TO authenticated, service_role;
