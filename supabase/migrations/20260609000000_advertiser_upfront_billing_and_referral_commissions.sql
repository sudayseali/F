-- ============================================================================
-- PAYVORA: UPFRONT ADVERTISER CAMPAIGN BILLING & REFERRAL COMMISSION ENGINE
-- Migration: 20260609000000_advertiser_upfront_billing_and_referral_commissions.sql
-- ============================================================================
-- Implements:
--   1. Enforces minimum campaign size >= 10 tasks and minimum reward >= $0.05/task
--      both in app_settings defaults and independently inside PostgreSQL RPCs.
--   2. Separates upfront campaign billing (`billing_model = 'upfront_fee'`) from
--      legacy campaigns (`'legacy_per_completion'`) so existing live campaigns and
--      Offerwall / admin task economics remain 100% backward-compatible.
--   3. Charges platform fee (default 5%) ONCE at campaign creation (`fee_charge`)
--      while reserving ONLY worker_pool (`campaign_reserve`) in escrow.
--   4. Computes exact decimal NUMERIC(20, 8) referral commissions equal to 10%
--      of Payvora's actual platform fee (Payvora retains 90% net revenue) and
--      preserves sub-4-decimal fractional remainders on `users.fractional_referral_remainder`.
--   5. Adds idempotency key support on campaign creation, safe cancellation/refund
--      for unused worker escrow, explicit admin fee-refund + proportional referral
--      reversal, worker `get_my_advertiser_referral_summary()`, and extended unit economics.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SAFE ADVERTISER_CONFIG MIGRATION (FLOOR >= 10 SLOTS & >= $0.05 REWARD)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_existing JSONB := '{}'::jsonb;
    v_merged JSONB;
BEGIN
    SELECT COALESCE(value, '{}'::jsonb)
    INTO v_existing
    FROM public.app_settings
    WHERE key = 'advertiser_config';

    v_merged := v_existing || jsonb_build_object(
        'platform_fee_percent', LEAST(50.0, GREATEST(0.0, COALESCE((v_existing->>'platform_fee_percent')::numeric, 5.0))),
        'advertiser_referral_commission_percent', LEAST(50.0, GREATEST(0.0, COALESCE((v_existing->>'advertiser_referral_commission_percent')::numeric, 10.0))),
        'min_task_reward_usd', GREATEST(0.05, COALESCE((v_existing->>'min_task_reward_usd')::numeric, 0.05)),
        'max_task_reward_usd', GREATEST(0.05, COALESCE((v_existing->>'max_task_reward_usd')::numeric, 50.0)),
        'min_task_slots', GREATEST(10, COALESCE((v_existing->>'min_task_slots')::integer, 10)),
        'max_task_slots', GREATEST(10, COALESCE((v_existing->>'max_task_slots')::integer, 10000)),
        'sla_auto_approve_hours', LEAST(336, GREATEST(24, COALESCE((v_existing->>'sla_auto_approve_hours')::integer, 72)))
    );

    INSERT INTO public.app_settings (key, value, description, updated_at)
    VALUES (
        'advertiser_config',
        v_merged,
        'Advertiser Telegram Bot, upfront campaign fee, advertiser referral share, 72h SLA, and deposit policy configuration',
        NOW()
    )
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        description = EXCLUDED.description,
        updated_at = NOW();
END $$;

-- ----------------------------------------------------------------------------
-- 2. SCHEMA EXTENSIONS: USERS, TRANSACTIONS, ADVERTISERS, LEDGER, CAMPAIGNS
-- ----------------------------------------------------------------------------

-- 2A. Exact sub-4-decimal accumulator for fractional referral payouts (e.g. $0.0025 / sub-cent fractions)
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS fractional_referral_remainder NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.users'::regclass
          AND conname = 'users_fractional_referral_remainder_non_negative'
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_fractional_referral_remainder_non_negative
            CHECK (fractional_referral_remainder >= 0.00000000);
    END IF;
END $$;

-- 2B. Extend transactions.type with clear advertiser campaign referral source types
DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.transactions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%referral_commission%'
    LOOP
        EXECUTE format('ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.transactions
        ADD CONSTRAINT transactions_type_check
        CHECK (type IN (
            'task_reward',
            'survey_reward',
            'offer_reward',
            'referral_commission',
            'advertiser_referral_commission',
            'advertiser_referral_reversal',
            'withdrawal_request',
            'withdrawal_refund',
            'manual_adjustment'
        ));
END $$;

-- 2C. Extend advertiser_wallet_ledger.entry_type to allow explicit admin fee_refund
DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.advertiser_wallet_ledger'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%entry_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.advertiser_wallet_ledger DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.advertiser_wallet_ledger
        ADD CONSTRAINT advertiser_wallet_ledger_entry_type_check
        CHECK (entry_type IN (
            'deposit_credit',
            'campaign_reserve',
            'campaign_payout',
            'campaign_refund',
            'fee_charge',
            'fee_refund',
            'admin_adjustment',
            'chargeback_reversal'
        ));
END $$;

-- 2D. Referral attribution columns on public.advertisers (first referrer immutable)
ALTER TABLE public.advertisers
    ADD COLUMN IF NOT EXISTS referred_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS referral_attributed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_advertisers_referred_by ON public.advertisers(referred_by_user_id)
    WHERE referred_by_user_id IS NOT NULL;

-- 2E. Campaign billing model, idempotency key & exact decimal fee/referral/net columns
ALTER TABLE public.advertiser_campaigns
    ADD COLUMN IF NOT EXISTS billing_model TEXT NOT NULL DEFAULT 'legacy_per_completion',
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
    ADD COLUMN IF NOT EXISTS referral_commission_rate NUMERIC(8, 6) NOT NULL DEFAULT 0.000000,
    ADD COLUMN IF NOT EXISTS referral_commission_amount NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000,
    ADD COLUMN IF NOT EXISTS payvora_net_revenue NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000,
    ADD COLUMN IF NOT EXISTS refunded_fee_amount NUMERIC(14, 4) NOT NULL DEFAULT 0.0000;

DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.advertiser_campaigns'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%billing_model%'
    LOOP
        EXECUTE format('ALTER TABLE public.advertiser_campaigns DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.advertiser_campaigns
        ADD CONSTRAINT advertiser_campaigns_billing_model_check
        CHECK (billing_model IN ('legacy_per_completion', 'upfront_fee'));
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_adv_campaigns_advertiser_idempotency
    ON public.advertiser_campaigns(advertiser_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. ADVERTISER REFERRAL COMMISSIONS LEDGER TABLE + STRICT RLS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.advertiser_referral_commissions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL UNIQUE REFERENCES public.advertiser_campaigns(id) ON DELETE RESTRICT,
    advertiser_id UUID NOT NULL REFERENCES public.advertisers(id) ON DELETE RESTRICT,
    referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    source_type TEXT NOT NULL DEFAULT 'advertiser_campaign' CHECK (source_type = 'advertiser_campaign'),
    worker_pool_amount NUMERIC(20, 8) NOT NULL CHECK (worker_pool_amount > 0),
    platform_fee_rate NUMERIC(8, 6) NOT NULL CHECK (platform_fee_rate >= 0),
    platform_fee_amount NUMERIC(20, 8) NOT NULL CHECK (platform_fee_amount >= 0),
    commission_rate NUMERIC(8, 6) NOT NULL CHECK (commission_rate >= 0),
    commission_amount NUMERIC(20, 8) NOT NULL CHECK (commission_amount >= 0),
    payvora_net_revenue NUMERIC(20, 8) NOT NULL CHECK (payvora_net_revenue >= 0),
    reversed_amount NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000 CHECK (reversed_amount >= 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available', 'reversed')),
    idempotency_key TEXT NOT NULL UNIQUE,
    released_at TIMESTAMPTZ,
    reversed_at TIMESTAMPTZ,
    reversal_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_adv_ref_comm_referrer_status
    ON public.advertiser_referral_commissions(referrer_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adv_ref_comm_advertiser
    ON public.advertiser_referral_commissions(advertiser_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adv_ref_comm_status
    ON public.advertiser_referral_commissions(status, created_at DESC);

ALTER TABLE public.advertiser_referral_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read advertiser_referral_commissions" ON public.advertiser_referral_commissions;
CREATE POLICY "Admins read advertiser_referral_commissions"
    ON public.advertiser_referral_commissions FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "Referrers read own advertiser_referral_commissions" ON public.advertiser_referral_commissions;
CREATE POLICY "Referrers read own advertiser_referral_commissions"
    ON public.advertiser_referral_commissions FOR SELECT
    USING (
        auth.uid() = referrer_user_id
        AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.status != 'suspended')
    );

-- ----------------------------------------------------------------------------
-- 4. EXTEND register_or_sync_advertiser WITH SAFE REFERRAL ATTRIBUTION
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_or_sync_advertiser(BIGINT, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.register_or_sync_advertiser(
    p_telegram_id BIGINT,
    p_username TEXT DEFAULT NULL,
    p_first_name TEXT DEFAULT NULL,
    p_last_name TEXT DEFAULT NULL,
    p_language_code TEXT DEFAULT NULL,
    p_referrer_telegram_id BIGINT DEFAULT NULL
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
    v_referrer_user_id UUID := NULL;
    v_self_user_id UUID := NULL;
BEGIN
    IF p_telegram_id IS NULL OR p_telegram_id <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TELEGRAM_ID', 'error', 'Valid Telegram user ID is required.');
    END IF;

    -- Resolve eligible referrer only if valid and not self-referral
    IF p_referrer_telegram_id IS NOT NULL AND p_referrer_telegram_id > 0 AND p_referrer_telegram_id != p_telegram_id THEN
        SELECT id INTO v_referrer_user_id
        FROM public.users
        WHERE telegram_id = p_referrer_telegram_id
          AND status != 'suspended'
        LIMIT 1;
    END IF;

    -- Also check if this Telegram user already joined the worker Mini App via a referral link
    IF v_referrer_user_id IS NULL THEN
        SELECT u.id INTO v_self_user_id FROM public.users u WHERE u.telegram_id = p_telegram_id LIMIT 1;
        IF v_self_user_id IS NOT NULL THEN
            SELECT r.referrer_id INTO v_referrer_user_id
            FROM public.referrals r
            JOIN public.users ru ON ru.id = r.referrer_id
            WHERE r.referred_user_id = v_self_user_id
              AND r.referrer_id != v_self_user_id
              AND ru.status != 'suspended'
            LIMIT 1;
        END IF;
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE telegram_id = p_telegram_id FOR UPDATE;
    IF NOT FOUND THEN
        v_is_new := true;
        INSERT INTO public.advertisers (
            telegram_id, username, first_name, last_name, language_code, status,
            referred_by_user_id, referral_attributed_at,
            created_at, updated_at, last_active_at
        ) VALUES (
            p_telegram_id,
            NULLIF(LEFT(trim(COALESCE(p_username, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_first_name, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_last_name, '')), 100), ''),
            NULLIF(LEFT(trim(COALESCE(p_language_code, '')), 16), ''),
            'active',
            v_referrer_user_id,
            CASE WHEN v_referrer_user_id IS NOT NULL THEN NOW() ELSE NULL END,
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
            jsonb_build_object(
                'telegram_id', p_telegram_id,
                'username', v_adv.username,
                'referred_by_user_id', v_referrer_user_id
            )
        );
    ELSE
        -- Preserve first referrer immutably; attribute ONLY if not yet attributed AND created within 24h without campaigns
        IF v_adv.referred_by_user_id IS NULL
           AND v_referrer_user_id IS NOT NULL
           AND v_adv.created_at >= (NOW() - INTERVAL '24 hours')
           AND NOT EXISTS (SELECT 1 FROM public.advertiser_campaigns ac WHERE ac.advertiser_id = v_adv.id) THEN
            UPDATE public.advertisers
            SET referred_by_user_id = v_referrer_user_id,
                referral_attributed_at = NOW()
            WHERE id = v_adv.id;
        END IF;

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

REVOKE EXECUTE ON FUNCTION public.register_or_sync_advertiser(BIGINT, TEXT, TEXT, TEXT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_or_sync_advertiser(BIGINT, TEXT, TEXT, TEXT, TEXT, BIGINT) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. EXTEND atomic_wallet_credit WITH p_skip_referral FLAG (BACKWARD COMPATIBLE)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.atomic_wallet_credit(
    p_user_id UUID,
    p_amount NUMERIC(14, 4),
    p_type TEXT,
    p_idempotency_key TEXT,
    p_reference_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT NULL,
    p_skip_referral BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_new_balance NUMERIC(14, 4);
    v_referrer_id UUID;
    v_commission NUMERIC(14, 4);
    v_ref_before NUMERIC(14, 4);
    v_ref_after NUMERIC(14, 4);
    v_ref_idem_key TEXT;
    v_existing_tx transactions%ROWTYPE;
    v_ref_cfg JSONB;
    v_ref_active BOOLEAN := true;
    v_ref_pct NUMERIC(6, 2) := 10.0;
BEGIN
    IF p_amount <= 0 AND p_type != 'manual_adjustment' THEN
        RAISE EXCEPTION 'Credit amount must be greater than zero.';
    END IF;

    IF p_amount = 0 THEN
        RAISE EXCEPTION 'Adjustment amount cannot be zero.';
    END IF;

    SELECT * INTO v_user FROM users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found.';
    END IF;

    IF v_user.status = 'suspended' THEN
        RAISE EXCEPTION 'User account is suspended.';
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT * INTO v_existing_tx FROM transactions WHERE idempotency_key = p_idempotency_key;
        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'already_processed', true,
                'wallet_balance', v_user.wallet_balance
            );
        END IF;
    END IF;

    v_new_balance := v_user.wallet_balance + p_amount;

    IF v_new_balance < 0 THEN
        RAISE EXCEPTION 'Insufficient wallet balance for deduction.';
    END IF;

    BEGIN
        INSERT INTO transactions (
            user_id, amount, type, status, balance_before, balance_after,
            idempotency_key, reference_id, description
        ) VALUES (
            p_user_id, p_amount, p_type, 'completed', v_user.wallet_balance, v_new_balance,
            p_idempotency_key, p_reference_id, p_description
        );
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'wallet_balance', v_user.wallet_balance
        );
    END;

    UPDATE users
    SET wallet_balance = v_new_balance,
        total_earned = CASE WHEN p_amount > 0 THEN total_earned + p_amount ELSE total_earned END,
        last_active_at = NOW()
    WHERE id = p_user_id;

    -- Read runtime referral_config (Offerwall, surveys, & admin/legacy tasks only when NOT p_skip_referral)
    IF NOT COALESCE(p_skip_referral, false) THEN
        SELECT value INTO v_ref_cfg FROM app_settings WHERE key = 'referral_config';
        IF v_ref_cfg IS NOT NULL THEN
            v_ref_active := COALESCE((v_ref_cfg->>'active')::boolean, true);
            v_ref_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_ref_cfg->>'commission_percent')::numeric, 10.0)));
        END IF;

        IF v_ref_active AND v_ref_pct > 0 AND p_type IN ('task_reward', 'survey_reward', 'offer_reward') AND p_amount > 0 THEN
            SELECT referrer_id INTO v_referrer_id FROM referrals WHERE referred_user_id = p_user_id;
            IF v_referrer_id IS NOT NULL AND v_referrer_id != p_user_id THEN
                v_commission := ROUND(p_amount * (v_ref_pct / 100.0), 4);
                IF v_commission > 0 THEN
                    UPDATE users
                    SET wallet_balance = wallet_balance + v_commission,
                        total_earned = total_earned + v_commission
                    WHERE id = v_referrer_id AND status != 'suspended'
                    RETURNING wallet_balance - v_commission, wallet_balance
                    INTO v_ref_before, v_ref_after;

                    IF FOUND THEN
                        v_ref_idem_key := CASE
                            WHEN p_idempotency_key IS NOT NULL THEN 'ref_' || p_idempotency_key
                            ELSE NULL
                        END;

                        INSERT INTO transactions (
                            user_id, amount, type, status, balance_before, balance_after,
                            idempotency_key, reference_id, description
                        ) VALUES (
                            v_referrer_id, v_commission, 'referral_commission', 'completed',
                            v_ref_before, v_ref_after, v_ref_idem_key,
                            p_idempotency_key, format('%s%% referral bonus from invitee activity', trim(to_char(v_ref_pct, 'FM990.##')))
                        )
                        ON CONFLICT (idempotency_key) DO NOTHING;

                        UPDATE referrals
                        SET total_commission_earned = total_commission_earned + v_commission
                        WHERE referrer_id = v_referrer_id AND referred_user_id = p_user_id;
                    END IF;
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'credited_amount', p_amount,
        'wallet_balance', v_new_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. PRECISION-AWARE ADVERTISER REFERRAL COMMISSION RELEASE HELPER
--    Accumulates NUMERIC(20,8) fractions cleanly into `fractional_referral_remainder`
--    and credits exact 4-decimal USD increments into `users.wallet_balance`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_advertiser_referral_commission_atomic(
    p_campaign_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_comm public.advertiser_referral_commissions%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_user public.users%ROWTYPE;
    v_total_pool NUMERIC(20, 8);
    v_credit_4dp NUMERIC(14, 4);
    v_new_remainder NUMERIC(20, 8);
    v_new_balance NUMERIC(14, 4);
    v_tx_idem TEXT;
BEGIN
    SELECT * INTO v_comm
    FROM public.advertiser_referral_commissions
    WHERE campaign_id = p_campaign_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', true, 'released', false, 'reason', 'NO_COMMISSION');
    END IF;

    IF v_comm.status != 'pending' THEN
        RETURN jsonb_build_object('success', true, 'released', false, 'status', v_comm.status, 'reason', 'ALREADY_SETTLED');
    END IF;

    IF v_comm.commission_amount <= 0 THEN
        UPDATE public.advertiser_referral_commissions
        SET status = 'reversed',
            reversed_at = NOW(),
            reversal_reason = 'Zero commission amount',
            updated_at = NOW()
        WHERE id = v_comm.id;
        RETURN jsonb_build_object('success', true, 'released', false, 'reason', 'ZERO_COMMISSION');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = v_comm.advertiser_id;
    SELECT * INTO v_user FROM public.users WHERE id = v_comm.referrer_user_id FOR UPDATE;

    IF NOT FOUND OR v_user.status = 'suspended' OR (v_adv.telegram_id IS NOT NULL AND v_user.telegram_id = v_adv.telegram_id) THEN
        UPDATE public.advertiser_referral_commissions
        SET status = 'reversed',
            reversed_amount = v_comm.commission_amount,
            reversed_at = NOW(),
            reversal_reason = 'Ineligible or suspended referrer at release',
            updated_at = NOW()
        WHERE id = v_comm.id;
        RETURN jsonb_build_object('success', true, 'released', false, 'reason', 'REFERRER_INELIGIBLE');
    END IF;

    v_tx_idem := format('adv_ref_rel_%s', v_comm.id::text);
    IF EXISTS (SELECT 1 FROM public.transactions WHERE idempotency_key = v_tx_idem) THEN
        UPDATE public.advertiser_referral_commissions
        SET status = 'available', released_at = COALESCE(released_at, NOW()), updated_at = NOW()
        WHERE id = v_comm.id;
        RETURN jsonb_build_object('success', true, 'released', false, 'reason', 'IDEMPOTENT_REPLAY');
    END IF;

    v_total_pool := COALESCE(v_user.fractional_referral_remainder, 0.00000000) + v_comm.commission_amount;
    v_credit_4dp := TRUNC(v_total_pool, 4);
    v_new_remainder := v_total_pool - v_credit_4dp;
    v_new_balance := v_user.wallet_balance + v_credit_4dp;

    UPDATE public.users
    SET wallet_balance = v_new_balance,
        total_earned = total_earned + v_credit_4dp,
        fractional_referral_remainder = v_new_remainder,
        last_active_at = NOW()
    WHERE id = v_user.id;

    IF v_credit_4dp > 0 THEN
        INSERT INTO public.transactions (
            user_id, amount, type, status, balance_before, balance_after,
            idempotency_key, reference_id, description
        ) VALUES (
            v_user.id,
            v_credit_4dp,
            'advertiser_referral_commission',
            'completed',
            v_user.wallet_balance,
            v_new_balance,
            v_tx_idem,
            v_comm.campaign_id::text,
            format('10%% Payvora fee referral commission for campaign %s', LEFT(v_comm.campaign_id::text, 8))
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    UPDATE public.advertiser_referral_commissions
    SET status = 'available',
        released_at = NOW(),
        updated_at = NOW()
    WHERE id = v_comm.id;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        v_user.id,
        'system',
        'advertiser_referral_commission_released',
        'advertiser_campaign',
        v_comm.campaign_id::text,
        jsonb_build_object(
            'commission_id', v_comm.id,
            'commission_amount_exact', v_comm.commission_amount,
            'credited_4dp', v_credit_4dp,
            'remainder_8dp', v_new_remainder
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'released', true,
        'referrer_user_id', v_user.id,
        'commission_amount', v_comm.commission_amount,
        'credited_4dp', v_credit_4dp,
        'fractional_remainder', v_new_remainder
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_advertiser_referral_commission_atomic(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_advertiser_referral_commission_atomic(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. UPGRADE create_advertiser_campaign_and_task_atomic()
--    Enforces >= 10 tasks & >= $0.05/task, upfront 5% fee charge, separate escrow
--    for worker pool, exact NUMERIC(20,8) referral commission (10% of fee),
--    Payvora net revenue (90% of fee), and idempotency key support.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_advertiser_campaign_and_task_atomic(
    UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT[], INTEGER
);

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
    p_job_length INTEGER DEFAULT 5,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_existing_camp public.advertiser_campaigns%ROWTYPE;
    v_cfg JSONB;
    v_fee_pct NUMERIC(6, 2) := 5.0;
    v_fee_rate NUMERIC(8, 6);
    v_ref_comm_pct NUMERIC(6, 2) := 10.0;
    v_ref_comm_rate NUMERIC(8, 6) := 0.100000;
    v_min_reward NUMERIC(12, 4) := 0.0500;
    v_max_reward NUMERIC(12, 4) := 50.0000;
    v_min_slots INTEGER := 10;
    v_max_slots INTEGER := 10000;
    v_worker_pool NUMERIC(14, 4);
    v_fee_amount NUMERIC(14, 4);
    v_advertiser_total NUMERIC(14, 4);
    v_ref_comm_amount NUMERIC(20, 8) := 0.00000000;
    v_payvora_net NUMERIC(20, 8) := 0.00000000;
    v_referrer public.users%ROWTYPE;
    v_referrer_eligible BOOLEAN := false;
    v_new_avail NUMERIC(14, 4);
    v_new_reserved NUMERIC(14, 4);
    v_campaign_id UUID := uuid_generate_v4();
    v_task_id UUID := uuid_generate_v4();
    v_clean_countries TEXT[];
    v_clean_idem TEXT := NULLIF(LEFT(trim(COALESCE(p_idempotency_key, '')), 120), '');
BEGIN
    SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'advertiser_config';
    IF v_cfg IS NOT NULL THEN
        v_fee_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_cfg->>'platform_fee_percent')::numeric, 5.0)));
        v_ref_comm_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_cfg->>'advertiser_referral_commission_percent')::numeric, 10.0)));
        -- Hard floor security guards: backend never permits < $0.05 or < 10 slots even if config is lowered
        v_min_reward := GREATEST(0.0500, COALESCE((v_cfg->>'min_task_reward_usd')::numeric, 0.0500));
        v_max_reward := LEAST(500.0000, GREATEST(v_min_reward, COALESCE((v_cfg->>'max_task_reward_usd')::numeric, 50.0000)));
        v_min_slots := GREATEST(10, COALESCE((v_cfg->>'min_task_slots')::integer, 10));
        v_max_slots := LEAST(100000, GREATEST(v_min_slots, COALESCE((v_cfg->>'max_task_slots')::integer, 10000)));
    END IF;
    v_fee_rate := ROUND(v_fee_pct / 100.0, 6);
    v_ref_comm_rate := ROUND(v_ref_comm_pct / 100.0, 6);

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

    -- Lock advertiser row first so duplicate concurrent idempotency requests serialize cleanly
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

    -- Idempotency check: repeated request returns original campaign without double-charging
    IF v_clean_idem IS NOT NULL THEN
        SELECT * INTO v_existing_camp
        FROM public.advertiser_campaigns
        WHERE advertiser_id = p_advertiser_id
          AND idempotency_key = v_clean_idem;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'already_processed', true,
                'campaign_id', v_existing_camp.id,
                'task_id', v_existing_camp.task_id,
                'billing_model', v_existing_camp.billing_model,
                'worker_pool_amount', v_existing_camp.worker_pool_amount,
                'platform_fee_amount', v_existing_camp.platform_fee_amount,
                'gross_budget', v_existing_camp.gross_budget,
                'referral_commission_amount', v_existing_camp.referral_commission_amount,
                'payvora_net_revenue', v_existing_camp.payvora_net_revenue,
                'available_balance', v_wallet.available_balance,
                'reserved_balance', v_wallet.reserved_balance
            );
        END IF;
    END IF;

    -- STEP 1-3: Exact PostgreSQL decimal calculation for Worker Pool, Fee & Advertiser Total
    v_worker_pool := ROUND(p_reward_per_worker * p_total_slots, 4);
    v_fee_amount := ROUND(v_worker_pool * v_fee_rate, 4);
    v_advertiser_total := v_worker_pool + v_fee_amount;

    IF v_worker_pool <= 0 OR v_advertiser_total <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TOTAL_AMOUNT', 'error', 'Calculated campaign total is invalid.');
    END IF;

    IF v_wallet.available_balance < v_advertiser_total THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INSUFFICIENT_FUNDS',
            'error', format('Insufficient available balance. Required: $%s, Available: $%s', v_advertiser_total, v_wallet.available_balance),
            'required_budget', v_advertiser_total,
            'available_balance', v_wallet.available_balance
        );
    END IF;

    -- STEP 4-5: Determine referrer eligibility & calculate 10% referral commission of actual platform fee
    IF v_adv.referred_by_user_id IS NOT NULL AND v_fee_amount > 0 AND v_ref_comm_rate > 0 THEN
        SELECT * INTO v_referrer FROM public.users WHERE id = v_adv.referred_by_user_id;
        IF FOUND AND v_referrer.status != 'suspended' AND v_referrer.telegram_id IS DISTINCT FROM v_adv.telegram_id THEN
            v_referrer_eligible := true;
            v_ref_comm_amount := ROUND(v_fee_amount::numeric(20, 8) * v_ref_comm_rate, 8);
        END IF;
    END IF;

    v_payvora_net := GREATEST(0.00000000, v_fee_amount::numeric(20, 8) - v_ref_comm_amount);

    v_clean_countries := COALESCE(NULLIF(p_allowed_countries, '{}'::text[]), ARRAY['International']);
    v_new_avail := v_wallet.available_balance - v_advertiser_total;
    -- ONLY worker_pool is reserved in escrow; platform fee is charged upfront at creation
    v_new_reserved := v_wallet.reserved_balance + v_worker_pool;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        reserved_balance = v_new_reserved,
        total_spent = total_spent + v_fee_amount,
        updated_at = NOW()
    WHERE advertiser_id = p_advertiser_id;

    -- Create Marketplace Task & Campaign atomically (tasks.campaign_id FK is DEFERRABLE INITIALLY DEFERRED)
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
        reserved_remaining, spent_amount, refunded_amount, status,
        billing_model, idempotency_key, referral_commission_rate,
        referral_commission_amount, payvora_net_revenue, refunded_fee_amount,
        created_at, updated_at
    ) VALUES (
        v_campaign_id,
        p_advertiser_id,
        v_task_id,
        LEFT(trim(p_title), 120),
        LEFT(COALESCE(NULLIF(trim(p_category), ''), 'Other'), 40),
        p_reward_per_worker,
        p_total_slots,
        ROUND(v_fee_rate, 4),
        v_fee_amount,
        v_worker_pool,
        v_advertiser_total,
        v_worker_pool, -- Reserved escrow covers protected worker rewards ONLY
        v_fee_amount,  -- Upfront platform fee charged immediately
        0.0000,
        'active',
        'upfront_fee',
        v_clean_idem,
        v_ref_comm_rate,
        v_ref_comm_amount,
        v_payvora_net,
        0.0000,
        NOW(),
        NOW()
    );

    -- Ledger entry 1: Worker reward pool reserved in escrow
    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        p_advertiser_id,
        'campaign_reserve',
        -v_worker_pool,
        v_wallet.available_balance,
        v_wallet.available_balance - v_worker_pool,
        v_wallet.reserved_balance,
        v_new_reserved,
        format('camp_res_%s', v_campaign_id::text),
        'advertiser_campaign',
        v_campaign_id::text,
        format('Reserved worker reward pool for "%s" (%s slots)', LEFT(trim(p_title), 70), p_total_slots)
    );

    -- Ledger entry 2: Upfront 5% platform fee charge
    IF v_fee_amount > 0 THEN
        INSERT INTO public.advertiser_wallet_ledger (
            advertiser_id, entry_type, amount, balance_before, balance_after,
            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
        ) VALUES (
            p_advertiser_id,
            'fee_charge',
            -v_fee_amount,
            v_wallet.available_balance - v_worker_pool,
            v_new_avail,
            v_new_reserved,
            v_new_reserved,
            format('camp_fee_%s', v_campaign_id::text),
            'advertiser_campaign',
            v_campaign_id::text,
            format('Upfront %s%% platform fee for campaign "%s"', trim(to_char(v_fee_pct, 'FM990.##')), LEFT(trim(p_title), 70))
        );
    END IF;

    -- Record pending referral commission if eligible referrer exists
    IF v_referrer_eligible AND v_ref_comm_amount > 0 THEN
        INSERT INTO public.advertiser_referral_commissions (
            campaign_id, advertiser_id, referrer_user_id, source_type,
            worker_pool_amount, platform_fee_rate, platform_fee_amount,
            commission_rate, commission_amount, payvora_net_revenue,
            status, idempotency_key
        ) VALUES (
            v_campaign_id, p_advertiser_id, v_referrer.id, 'advertiser_campaign',
            v_worker_pool, ROUND(v_fee_rate, 6), v_fee_amount,
            v_ref_comm_rate, v_ref_comm_amount, v_payvora_net,
            'pending', format('adv_camp_ref_%s', v_campaign_id::text)
        );
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_advertiser_id,
        'advertiser',
        'advertiser_campaign_created',
        'advertiser_campaign',
        v_campaign_id::text,
        jsonb_build_object(
            'task_id', v_task_id,
            'billing_model', 'upfront_fee',
            'reward_per_worker', p_reward_per_worker,
            'total_slots', p_total_slots,
            'worker_pool', v_worker_pool,
            'platform_fee', v_fee_amount,
            'advertiser_total', v_advertiser_total,
            'referral_commission', v_ref_comm_amount,
            'payvora_net_revenue', v_payvora_net,
            'idempotency_key', v_clean_idem
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'campaign_id', v_campaign_id,
        'task_id', v_task_id,
        'billing_model', 'upfront_fee',
        'worker_pool_amount', v_worker_pool,
        'platform_fee_amount', v_fee_amount,
        'gross_budget', v_advertiser_total,
        'referral_commission_amount', v_ref_comm_amount,
        'payvora_net_revenue', v_payvora_net,
        'available_balance', v_new_avail,
        'reserved_balance', v_new_reserved
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_advertiser_campaign_and_task_atomic(
    UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT[], INTEGER, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_advertiser_campaign_and_task_atomic(
    UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT[], INTEGER, TEXT
) TO service_role;

-- ----------------------------------------------------------------------------
-- 8. UPGRADE advertiser_review_submission_atomic() (NO DOUBLE FEE / NO WORKER REFERRAL LEAK)
-- ----------------------------------------------------------------------------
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
    v_is_upfront BOOLEAN := false;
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

    v_is_upfront := (COALESCE(v_campaign.billing_model, 'legacy_per_completion') = 'upfront_fee');
    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = p_advertiser_id FOR UPDATE;

    IF p_decision = 'approved' THEN
        IF COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            RETURN jsonb_build_object('success', false, 'code', 'QUOTA_REACHED', 'error', 'All task completion slots are already filled.');
        END IF;

        IF v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            RETURN jsonb_build_object('success', false, 'code', 'INSUFFICIENT_RESERVED_FUNDS', 'error', 'Insufficient reserved campaign funds for payout.');
        END IF;

        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_is_upfront THEN
            -- Upfront model: fee was already charged at campaign creation; release ONLY worker reward
            v_release_total := v_task.reward;
            v_fee_portion := 0.0000;
        ELSE
            -- Legacy model: preserve per-completion settlement for pre-migration campaigns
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
        END IF;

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

        -- Credit Worker wallet via atomic_wallet_credit(); skip worker-side referral bonus on upfront_fee campaigns
        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', p_submission_id),
            p_submission_id::text,
            format('Task completed: %s', v_task.title),
            v_is_upfront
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
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion
            )
        );

        -- Release advertiser referral commission when upfront campaign completes all slots
        IF v_is_upfront AND v_new_completions >= v_campaign.total_slots THEN
            PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
        END IF;

        -- If campaign is cancelled and all remaining pending submissions are now settled, refund leftover unused reserve
        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            IF v_pending_after = 0 THEN
                IF v_new_reserved_camp > 0 THEN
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
                IF v_is_upfront THEN
                    PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
                END IF;
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'approved',
            'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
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

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            IF v_campaign.reserved_remaining > 0 THEN
                v_per_slot_cap := CASE
                    WHEN v_is_upfront THEN v_campaign.reward_per_worker
                    ELSE CEIL((v_campaign.gross_budget / GREATEST(1, v_campaign.total_slots)) * 10000.0) / 10000.0
                END;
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
                        'Refunded unreserved worker budget after rejecting pending submission on cancelled campaign'
                    );
                END IF;
            END IF;
            IF v_is_upfront AND v_pending_after = 0 THEN
                PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'rejected',
            'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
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

-- ----------------------------------------------------------------------------
-- 9. UPGRADE auto_approve_stale_advertiser_submissions() (72H SLA CONSISTENCY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_approve_stale_advertiser_submissions(
    p_sla_hours INTEGER DEFAULT NULL,
    p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_cfg JSONB;
    v_sla_hours INTEGER := 72;
    v_limit INTEGER := GREATEST(1, LEAST(200, COALESCE(p_limit, 50)));
    v_cutoff TIMESTAMPTZ;
    v_cand RECORD;
    v_sub public.submissions%ROWTYPE;
    v_task public.tasks%ROWTYPE;
    v_campaign public.advertiser_campaigns%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_is_upfront BOOLEAN := false;
    v_new_completions INTEGER;
    v_release_total NUMERIC(14, 4);
    v_fee_portion NUMERIC(14, 4);
    v_new_reserved_wallet NUMERIC(14, 4);
    v_new_reserved_camp NUMERIC(14, 4);
    v_new_avail_wallet NUMERIC(14, 4);
    v_credit_res JSONB;
    v_pending_after INTEGER;
    v_auto_refund NUMERIC(14, 4);
    v_payout_key TEXT;
    v_processed JSONB := '[]'::jsonb;
BEGIN
    IF p_sla_hours IS NOT NULL THEN
        v_sla_hours := GREATEST(24, LEAST(336, p_sla_hours));
    ELSE
        SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'advertiser_config';
        IF v_cfg IS NOT NULL AND (v_cfg->>'sla_auto_approve_hours') ~ '^\d+$' THEN
            v_sla_hours := GREATEST(24, LEAST(336, (v_cfg->>'sla_auto_approve_hours')::integer));
        END IF;
    END IF;

    v_cutoff := NOW() - make_interval(hours => v_sla_hours);

    FOR v_cand IN
        SELECT s.id
        FROM public.submissions s
        JOIN public.tasks t ON t.id = s.task_id
        WHERE s.status = 'pending'
          AND s.submitted_at <= v_cutoff
          AND COALESCE(t.source_type, 'admin') = 'advertiser'
          AND COALESCE(t.review_owner_type, 'admin') = 'advertiser'
          AND t.advertiser_id IS NOT NULL
        ORDER BY s.submitted_at ASC
        LIMIT v_limit
    LOOP
        SELECT * INTO v_sub
        FROM public.submissions
        WHERE id = v_cand.id AND status = 'pending'
        FOR UPDATE SKIP LOCKED;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
        IF NOT FOUND
           OR COALESCE(v_task.source_type, 'admin') != 'advertiser'
           OR v_task.advertiser_id IS NULL
           OR COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_adv FROM public.advertisers WHERE id = v_task.advertiser_id FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        SELECT * INTO v_campaign
        FROM public.advertiser_campaigns
        WHERE task_id = v_task.id AND advertiser_id = v_task.advertiser_id
        FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        SELECT * INTO v_wallet
        FROM public.advertiser_wallets
        WHERE advertiser_id = v_task.advertiser_id
        FOR UPDATE;
        IF NOT FOUND OR v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            CONTINUE;
        END IF;

        v_payout_key := format('adv_payout_%s', v_sub.id::text);
        IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_payout_key) THEN
            CONTINUE;
        END IF;

        v_is_upfront := (COALESCE(v_campaign.billing_model, 'legacy_per_completion') = 'upfront_fee');
        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_is_upfront THEN
            v_release_total := v_task.reward;
            v_fee_portion := 0.0000;
        ELSE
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
        END IF;

        v_new_reserved_wallet := v_wallet.reserved_balance - v_release_total;
        v_new_reserved_camp := v_campaign.reserved_remaining - v_release_total;
        v_auto_refund := 0.0000;

        UPDATE public.submissions
        SET status = 'approved',
            admin_comment = format('Auto-approved after %sh advertiser review SLA', v_sla_hours),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = v_sub.id;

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
        WHERE advertiser_id = v_task.advertiser_id;

        INSERT INTO public.advertiser_wallet_ledger (
            advertiser_id, entry_type, amount, balance_before, balance_after,
            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
        ) VALUES (
            v_task.advertiser_id,
            'campaign_payout',
            -v_task.reward,
            v_wallet.available_balance,
            v_wallet.available_balance,
            v_wallet.reserved_balance,
            v_wallet.reserved_balance - v_task.reward,
            v_payout_key,
            'submission',
            v_sub.id::text,
            format('Auto-approved SLA worker payout for "%s" (%s)', LEFT(v_task.title, 55), LEFT(v_sub.id::text, 8))
        );

        IF v_fee_portion > 0 THEN
            INSERT INTO public.advertiser_wallet_ledger (
                advertiser_id, entry_type, amount, balance_before, balance_after,
                reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
            ) VALUES (
                v_task.advertiser_id,
                'fee_charge',
                -v_fee_portion,
                v_wallet.available_balance,
                v_wallet.available_balance,
                v_wallet.reserved_balance - v_task.reward,
                v_new_reserved_wallet,
                format('adv_fee_%s', v_sub.id::text),
                'submission',
                v_sub.id::text,
                format('Platform fee for SLA auto-approved "%s"', LEFT(v_task.title, 55))
            );
        END IF;

        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', v_sub.id),
            v_sub.id::text,
            format('Task auto-approved (%sh SLA): %s', v_sla_hours, v_task.title),
            v_is_upfront
        ) INTO v_credit_res;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            v_sub.id,
            v_task.id,
            v_campaign.id,
            'system_sla',
            NULL,
            'approved',
            format('Auto-approved after %sh advertiser inactivity SLA', v_sla_hours),
            v_task.reward
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            NULL,
            'system',
            'advertiser_submission_sla_auto_approved',
            'submission',
            v_sub.id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'advertiser_id', v_task.advertiser_id,
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion,
                'sla_hours', v_sla_hours
            )
        );

        IF v_is_upfront AND v_new_completions >= v_campaign.total_slots THEN
            PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
        END IF;

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after
            FROM public.submissions
            WHERE task_id = v_task.id AND status = 'pending';

            IF v_pending_after = 0 THEN
                IF v_new_reserved_camp > 0 THEN
                    v_auto_refund := LEAST(v_new_reserved_camp, v_new_reserved_wallet);
                    IF v_auto_refund > 0 THEN
                        v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                        UPDATE public.advertiser_wallets
                        SET available_balance = v_new_avail_wallet,
                            reserved_balance = v_new_reserved_wallet - v_auto_refund,
                            total_refunded = total_refunded + v_auto_refund,
                            updated_at = NOW()
                        WHERE advertiser_id = v_task.advertiser_id;

                        UPDATE public.advertiser_campaigns
                        SET reserved_remaining = v_new_reserved_camp - v_auto_refund,
                            refunded_amount = refunded_amount + v_auto_refund,
                            updated_at = NOW()
                        WHERE id = v_campaign.id;

                        INSERT INTO public.advertiser_wallet_ledger (
                            advertiser_id, entry_type, amount, balance_before, balance_after,
                            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                        ) VALUES (
                            v_task.advertiser_id,
                            'campaign_refund',
                            v_auto_refund,
                            v_wallet.available_balance,
                            v_new_avail_wallet,
                            v_new_reserved_wallet,
                            v_new_reserved_wallet - v_auto_refund,
                            format('camp_postrev_ref_%s_%s', v_campaign.id::text, v_sub.id::text),
                            'advertiser_campaign',
                            v_campaign.id::text,
                            'Released leftover reserved budget after SLA settlement on cancelled campaign'
                        );
                    END IF;
                END IF;
                IF v_is_upfront THEN
                    PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
                END IF;
            END IF;
        END IF;

        v_processed := v_processed || jsonb_build_array(
            jsonb_build_object(
                'submission_id', v_sub.id,
                'task_id', v_task.id,
                'task_title', v_task.title,
                'campaign_id', v_campaign.id,
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'worker_id', v_sub.user_id,
                'advertiser_id', v_task.advertiser_id,
                'advertiser_telegram_id', v_adv.telegram_id,
                'reward_usd', v_task.reward,
                'auto_refunded_usd', v_auto_refund,
                'submitted_at', v_sub.submitted_at
            )
        );
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'sla_hours', v_sla_hours,
        'processed_count', jsonb_array_length(v_processed),
        'items', v_processed
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_approve_stale_advertiser_submissions(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_approve_stale_advertiser_submissions(INTEGER, INTEGER) TO service_role;

-- ----------------------------------------------------------------------------
-- 10. UPGRADE update_advertiser_campaign_status_atomic() (SAFE CANCELLATION)
--     For upfront_fee: refunds ONLY unused worker pool, preserves approved payouts
--     & upfront platform fee unless admin executes explicit fee refund RPC.
-- ----------------------------------------------------------------------------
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
    v_is_upfront BOOLEAN := false;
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

    IF v_camp.status IN ('completed', 'cancelled') THEN
        RETURN jsonb_build_object('success', false, 'code', 'ALREADY_TERMINAL', 'error', format('Campaign is already %s.', v_camp.status));
    END IF;

    IF p_actor_type = 'advertiser' AND v_camp.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_TRANSITION', 'error', 'Cannot change status from suspended.');
    END IF;

    IF p_actor_type = 'advertiser' AND p_new_status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Only administrators can suspend campaigns.');
    END IF;

    v_is_upfront := (COALESCE(v_camp.billing_model, 'legacy_per_completion') = 'upfront_fee');

    v_task_status := CASE
        WHEN p_new_status = 'active' THEN 'active'
        WHEN p_new_status = 'paused' THEN 'paused'
        ELSE 'archived'
    END;

    UPDATE public.tasks
    SET status = CASE WHEN status = 'completed' THEN 'completed' ELSE v_task_status END
    WHERE id = v_camp.task_id;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_camp.advertiser_id FOR UPDATE;

    IF p_new_status IN ('cancelled', 'suspended') THEN
        SELECT COUNT(*) INTO v_pending_cnt
        FROM public.submissions
        WHERE task_id = v_camp.task_id AND status = 'pending';

        IF v_camp.reserved_remaining > 0 THEN
            v_per_slot_cap := CASE
                WHEN v_is_upfront THEN v_camp.reward_per_worker
                ELSE CEIL((v_camp.gross_budget / GREATEST(1, v_camp.total_slots)) * 10000.0) / 10000.0
            END;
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
                    format('camp_cancel_ref_%s_%s', v_camp.id::text, p_new_status),
                    'advertiser_campaign',
                    v_camp.id::text,
                    format('Unused worker reward budget refund on campaign %s (%s pending kept held)', p_new_status, v_pending_cnt)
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

        IF v_is_upfront AND v_pending_cnt = 0 THEN
            PERFORM public.release_advertiser_referral_commission_atomic(p_campaign_id);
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
            'billing_model', COALESCE(v_camp.billing_model, 'legacy_per_completion'),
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

-- ----------------------------------------------------------------------------
-- 11. ADMIN PLATFORM FEE REFUND + PROPORTIONAL REFERRAL REVERSAL RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_refund_advertiser_campaign_fee_atomic(
    p_admin_id UUID,
    p_campaign_id UUID,
    p_refund_fee_usd NUMERIC(14, 4) DEFAULT NULL,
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
    v_comm public.advertiser_referral_commissions%ROWTYPE;
    v_referrer public.users%ROWTYPE;
    v_clean_reason TEXT := COALESCE(NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), ''), 'Admin approved platform fee refund');
    v_remaining_fee NUMERIC(14, 4);
    v_refund_fee NUMERIC(14, 4);
    v_new_avail NUMERIC(14, 4);
    v_idem_key TEXT;
    v_ratio NUMERIC(20, 8) := 0;
    v_comm_reverse NUMERIC(20, 8) := 0;
    v_net_reverse NUMERIC(20, 8) := 0;
    v_rem_deduct NUMERIC(20, 8) := 0;
    v_wallet_deduct NUMERIC(14, 4) := 0;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Administrator account invalid or inactive.');
    END IF;

    SELECT * INTO v_camp FROM public.advertiser_campaigns WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'CAMPAIGN_NOT_FOUND', 'error', 'Campaign not found.');
    END IF;

    IF COALESCE(v_camp.billing_model, 'legacy_per_completion') != 'upfront_fee' THEN
        RETURN jsonb_build_object('success', false, 'code', 'LEGACY_CAMPAIGN', 'error', 'Only upfront-billed campaigns have separate refundable platform fees.');
    END IF;

    v_remaining_fee := GREATEST(0.0000, v_camp.platform_fee_amount - COALESCE(v_camp.refunded_fee_amount, 0.0000));
    IF v_remaining_fee <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'NO_FEE_REMAINING', 'error', 'All platform fees for this campaign have already been refunded.');
    END IF;

    v_refund_fee := ROUND(COALESCE(p_refund_fee_usd, v_remaining_fee), 4);
    IF v_refund_fee <= 0 OR v_refund_fee > v_remaining_fee THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_REFUND_AMOUNT',
            'error', format('Fee refund must be between $0.0001 and $%s.', v_remaining_fee)
        );
    END IF;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_camp.advertiser_id FOR UPDATE;
    v_new_avail := v_wallet.available_balance + v_refund_fee;
    v_idem_key := format('camp_feeref_%s_%s', v_camp.id::text, COALESCE(v_camp.refunded_fee_amount, 0.0000)::text);

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        total_refunded = total_refunded + v_refund_fee,
        updated_at = NOW()
    WHERE advertiser_id = v_camp.advertiser_id;

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        v_camp.advertiser_id,
        'fee_refund',
        v_refund_fee,
        v_wallet.available_balance,
        v_new_avail,
        v_wallet.reserved_balance,
        v_wallet.reserved_balance,
        v_idem_key,
        'advertiser_campaign',
        v_camp.id::text,
        format('Platform fee refund ($%s): %s', v_refund_fee, v_clean_reason)
    );

    -- Proportionally reverse referral commission + Payvora net revenue
    SELECT * INTO v_comm
    FROM public.advertiser_referral_commissions
    WHERE campaign_id = v_camp.id
    FOR UPDATE;

    IF FOUND AND v_comm.status != 'reversed' AND v_camp.platform_fee_amount > 0 THEN
        v_ratio := v_refund_fee::numeric(20, 8) / v_camp.platform_fee_amount::numeric(20, 8);
        v_comm_reverse := LEAST(
            v_comm.commission_amount,
            ROUND(v_comm.commission_amount * v_ratio, 8)
        );

        IF v_comm.status = 'available' AND v_comm_reverse > 0 THEN
            SELECT * INTO v_referrer FROM public.users WHERE id = v_comm.referrer_user_id FOR UPDATE;
            IF FOUND THEN
                v_rem_deduct := LEAST(COALESCE(v_referrer.fractional_referral_remainder, 0), v_comm_reverse);
                v_wallet_deduct := LEAST(v_referrer.wallet_balance, ROUND(v_comm_reverse - v_rem_deduct, 4));
                UPDATE public.users
                SET fractional_referral_remainder = GREATEST(0, COALESCE(fractional_referral_remainder, 0) - v_rem_deduct),
                    wallet_balance = GREATEST(0, wallet_balance - v_wallet_deduct),
                    last_active_at = NOW()
                WHERE id = v_referrer.id;

                IF v_wallet_deduct > 0 THEN
                    INSERT INTO public.transactions (
                        user_id, amount, type, status, balance_before, balance_after,
                        idempotency_key, reference_id, description
                    ) VALUES (
                        v_referrer.id,
                        -v_wallet_deduct,
                        'advertiser_referral_reversal',
                        'reversed',
                        v_referrer.wallet_balance,
                        GREATEST(0, v_referrer.wallet_balance - v_wallet_deduct),
                        format('adv_ref_rev_%s_%s', v_comm.id::text, extract(epoch from clock_timestamp())::text),
                        v_camp.id::text,
                        format('Referral reversal for refunded campaign fee (%s)', v_clean_reason)
                    );
                END IF;
            END IF;
        END IF;

        UPDATE public.advertiser_referral_commissions
        SET commission_amount = GREATEST(0, commission_amount - v_comm_reverse),
            reversed_amount = reversed_amount + v_comm_reverse,
            payvora_net_revenue = GREATEST(0, payvora_net_revenue - GREATEST(0, v_refund_fee::numeric(20, 8) - v_comm_reverse)),
            status = CASE
                WHEN (v_remaining_fee - v_refund_fee) <= 0 OR (commission_amount - v_comm_reverse) <= 0 THEN 'reversed'
                ELSE status
            END,
            reversed_at = CASE
                WHEN (v_remaining_fee - v_refund_fee) <= 0 OR (commission_amount - v_comm_reverse) <= 0 THEN NOW()
                ELSE reversed_at
            END,
            reversal_reason = v_clean_reason,
            updated_at = NOW()
        WHERE id = v_comm.id;
    END IF;

    v_net_reverse := GREATEST(0.00000000, v_refund_fee::numeric(20, 8) - v_comm_reverse);

    UPDATE public.advertiser_campaigns
    SET refunded_fee_amount = COALESCE(refunded_fee_amount, 0.0000) + v_refund_fee,
        refunded_amount = refunded_amount + v_refund_fee,
        referral_commission_amount = GREATEST(0.00000000, referral_commission_amount - v_comm_reverse),
        payvora_net_revenue = GREATEST(0.00000000, payvora_net_revenue - v_net_reverse),
        updated_at = NOW()
    WHERE id = v_camp.id;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_admin_id,
        'admin',
        'advertiser_campaign_fee_refunded',
        'advertiser_campaign',
        v_camp.id::text,
        jsonb_build_object(
            'refunded_fee_usd', v_refund_fee,
            'reversed_referral_commission', v_comm_reverse,
            'reversed_payvora_net', v_net_reverse,
            'reason', v_clean_reason
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'campaign_id', v_camp.id,
        'refunded_fee_usd', v_refund_fee,
        'reversed_referral_commission', v_comm_reverse,
        'available_balance', v_new_avail
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_refund_advertiser_campaign_fee_atomic(UUID, UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_refund_advertiser_campaign_fee_atomic(UUID, UUID, NUMERIC, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 12. AUTHENTICATED WORKER RPC: ADVERTISER CAMPAIGN REFERRAL SUMMARY
--     Returns exact precision totals + anonymized campaign referral records (NO PII).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_advertiser_referral_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_user public.users%ROWTYPE;
    v_cfg JSONB;
    v_rate_pct NUMERIC(6, 2) := 10.0;
    v_pending NUMERIC(20, 8) := 0;
    v_available NUMERIC(20, 8) := 0;
    v_reversed NUMERIC(20, 8) := 0;
    v_adv_count INTEGER := 0;
    v_items JSONB := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('error', 'Unauthorized');
    END IF;

    SELECT * INTO v_user FROM public.users WHERE id = v_uid AND status != 'suspended';
    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'Unauthorized');
    END IF;

    SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'advertiser_config';
    IF v_cfg IS NOT NULL THEN
        v_rate_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_cfg->>'advertiser_referral_commission_percent')::numeric, 10.0)));
    END IF;

    SELECT COUNT(*)::integer INTO v_adv_count
    FROM public.advertisers a
    WHERE a.referred_by_user_id = v_uid;

    SELECT
        COALESCE(SUM(CASE WHEN c.status = 'pending' THEN c.commission_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN c.status = 'available' THEN c.commission_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN c.reversed_amount > 0 THEN c.reversed_amount WHEN c.status = 'reversed' THEN c.commission_amount ELSE 0 END), 0)
    INTO v_pending, v_available, v_reversed
    FROM public.advertiser_referral_commissions c
    WHERE c.referrer_user_id = v_uid;

    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', c.id,
            'campaign_id', c.campaign_id,
            'campaign_ref', LEFT(c.campaign_id::text, 8),
            'source_type', c.source_type,
            'platform_fee_amount', c.platform_fee_amount,
            'commission_rate', c.commission_rate,
            'commission_amount', c.commission_amount,
            'reversed_amount', c.reversed_amount,
            'status', c.status,
            'created_at', c.created_at,
            'released_at', c.released_at
        ) AS row_obj
        FROM public.advertiser_referral_commissions c
        WHERE c.referrer_user_id = v_uid
        ORDER BY c.created_at DESC
        LIMIT 25
    ) sub;

    RETURN jsonb_build_object(
        'commission_percent', v_rate_pct,
        'referred_advertisers_count', v_adv_count,
        'pending_usd', v_pending,
        'available_usd', v_available,
        'reversed_usd', v_reversed,
        'fractional_remainder_usd', COALESCE(v_user.fractional_referral_remainder, 0),
        'items', v_items
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_advertiser_referral_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_advertiser_referral_summary() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 13. UPGRADE get_admin_unit_economics() WITH REFERRAL & NET FEE TELEMETRY
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_unit_economics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_liability NUMERIC(14, 4) := 0;
    v_pending_withdrawals_usd NUMERIC(14, 4) := 0;
    v_adv_avail NUMERIC(14, 4) := 0;
    v_adv_reserved NUMERIC(14, 4) := 0;
    v_adv_deposited NUMERIC(14, 4) := 0;
    v_adv_fee_revenue NUMERIC(14, 4) := 0;
    v_adv_fee_refunded NUMERIC(14, 4) := 0;
    v_adv_ref_pending NUMERIC(20, 8) := 0;
    v_adv_ref_available NUMERIC(20, 8) := 0;
    v_adv_ref_reversed NUMERIC(20, 8) := 0;
    v_adv_net_fee_revenue NUMERIC(20, 8) := 0;
    v_offerwall_gross NUMERIC(14, 4) := 0;
    v_offerwall_margin NUMERIC(14, 4) := 0;
    v_stale_adv_subs BIGINT := 0;
    v_top_earners JSONB := '[]'::jsonb;
BEGIN
    SELECT COALESCE(SUM(wallet_balance), 0.0000) INTO v_user_liability FROM public.users;
    SELECT COALESCE(SUM(amount), 0.0000) INTO v_pending_withdrawals_usd FROM public.withdrawals WHERE status = 'pending';

    SELECT
        COALESCE(SUM(available_balance), 0.0000),
        COALESCE(SUM(reserved_balance), 0.0000),
        COALESCE(SUM(total_deposited), 0.0000)
    INTO v_adv_avail, v_adv_reserved, v_adv_deposited
    FROM public.advertiser_wallets;

    SELECT
        COALESCE(SUM(CASE WHEN entry_type = 'fee_charge' THEN ABS(amount) ELSE 0 END), 0.0000),
        COALESCE(SUM(CASE WHEN entry_type = 'fee_refund' THEN ABS(amount) ELSE 0 END), 0.0000)
    INTO v_adv_fee_revenue, v_adv_fee_refunded
    FROM public.advertiser_wallet_ledger;

    SELECT
        COALESCE(SUM(CASE WHEN status = 'pending' THEN commission_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN status = 'available' THEN commission_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN reversed_amount > 0 THEN reversed_amount WHEN status = 'reversed' THEN commission_amount ELSE 0 END), 0)
    INTO v_adv_ref_pending, v_adv_ref_available, v_adv_ref_reversed
    FROM public.advertiser_referral_commissions;

    v_adv_net_fee_revenue := GREATEST(0, (v_adv_fee_revenue - v_adv_fee_refunded)::numeric(20, 8) - (v_adv_ref_pending + v_adv_ref_available));

    SELECT
        COALESCE(SUM(provider_reward), 0.0000),
        COALESCE(SUM(payvora_commission), 0.0000)
    INTO v_offerwall_gross, v_offerwall_margin
    FROM public.offer_completions
    WHERE status IN ('credited', 'partially_reversed');

    SELECT COUNT(*)
    INTO v_stale_adv_subs
    FROM public.submissions s
    JOIN public.tasks t ON t.id = s.task_id
    WHERE s.status = 'pending'
      AND s.submitted_at <= (NOW() - INTERVAL '72 hours')
      AND COALESCE(t.source_type, 'admin') = 'advertiser';

    SELECT COALESCE(jsonb_agg(row_to_json(te)), '[]'::jsonb)
    INTO v_top_earners
    FROM (
        SELECT id, telegram_id, username, first_name, wallet_balance, total_earned, status
        FROM public.users
        ORDER BY COALESCE(total_earned, 0) DESC
        LIMIT 5
    ) te;

    RETURN jsonb_build_object(
        'userLiabilityUsd', ROUND(v_user_liability, 4),
        'pendingWithdrawalsUsd', ROUND(v_pending_withdrawals_usd, 4),
        'advertiserEscrowAvailableUsd', ROUND(v_adv_avail, 4),
        'advertiserEscrowReservedUsd', ROUND(v_adv_reserved, 4),
        'advertiserTotalDepositedUsd', ROUND(v_adv_deposited, 4),
        'advertiserFeeRevenueUsd', ROUND(GREATEST(0, v_adv_fee_revenue - v_adv_fee_refunded), 4),
        'advertiserFeeRefundedUsd', ROUND(v_adv_fee_refunded, 4),
        'advertiserReferralPendingUsd', v_adv_ref_pending,
        'advertiserReferralAvailableUsd', v_adv_ref_available,
        'advertiserReferralReversedUsd', v_adv_ref_reversed,
        'advertiserReferralTotalUsd', (v_adv_ref_pending + v_adv_ref_available),
        'advertiserNetFeeRevenueUsd', ROUND(v_adv_net_fee_revenue, 6),
        'offerwallGrossRevenueUsd', ROUND(v_offerwall_gross, 4),
        'offerwallNetMarginUsd', ROUND(v_offerwall_margin, 4),
        'platformNetRevenueUsd', ROUND(v_adv_net_fee_revenue + v_offerwall_margin, 4),
        'stalePendingAdvertiserSubs', v_stale_adv_subs,
        'topEarners', v_top_earners
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_unit_economics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_unit_economics() TO service_role;
