-- ============================================================================
-- PAYVORA: REFERRAL ATTRIBUTION DURABILITY, SUB-CENT PRECISION & PROFIT BASIS
-- Migration: 20260612000000_referral_attribution_precision_and_profit_basis.sql
-- ============================================================================
-- Implements:
--   1. Durable `public.pending_bot_referrals` table so bot `/start ref_...` links
--      survive channel-join delays (>15 min), `/language`, `/help`, or Bot Menu
--      Button Mini App launches, while strictly keeping first-referrer immutability.
--   2. Enhances `public.atomic_wallet_credit` with:
--      - Sub-4-decimal precision accrual via `users.fractional_referral_remainder`
--        (`TRUNC` + carry-over remainder), eliminating zero-rounding losses on
--        micro-tasks and small offerwall/survey rewards.
--      - `p_referral_base_amount NUMERIC(14, 4) DEFAULT NULL` and `referral_config`
--        `commission_basis` ('payvora_profit' default vs 'user_reward') so
--        offerwalls/surveys calculate 10% from Payvora's net platform margin
--        when provided, while preserving `p_skip_referral = true` isolation for
--        upfront advertiser campaigns (handled via `advertiser_referral_commissions`).
--   3. Updates `public.process_offer_conversion_atomic` to forward
--      `v_clean_comm` (`p_payvora_commission`) as `p_referral_base_amount`.
--   4. Updates `public.process_offer_reversal_atomic` to proportionally claw back
--      only the actual referral commission originally credited on that offer.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DURABLE PENDING BOT REFERRAL ATTRIBUTION TABLE (FIRST-REFERRER WINS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pending_bot_referrals (
    telegram_id BIGINT PRIMARY KEY,
    referrer_telegram_id BIGINT NOT NULL CHECK (referrer_telegram_id > 0 AND referrer_telegram_id != telegram_id),
    start_param TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pending_bot_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_bot_referrals FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pending_bot_referrals FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.pending_bot_referrals TO service_role;

-- ----------------------------------------------------------------------------
-- 2. ENSURE referral_config INCLUDES commission_basis ('payvora_profit')
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_existing JSONB := '{}'::jsonb;
    v_basis TEXT;
    v_merged JSONB;
BEGIN
    SELECT COALESCE(value, '{}'::jsonb)
    INTO v_existing
    FROM public.app_settings
    WHERE key = 'referral_config';

    v_basis := CASE
        WHEN COALESCE(v_existing->>'commission_basis', '') = 'user_reward' THEN 'user_reward'
        ELSE 'payvora_profit'
    END;

    v_merged := v_existing || jsonb_build_object(
        'active', COALESCE((v_existing->>'active')::boolean, true),
        'commission_percent', LEAST(50.0, GREATEST(0.0, COALESCE((v_existing->>'commission_percent')::numeric, 10.0))),
        'commission_basis', v_basis
    );

    INSERT INTO public.app_settings (key, value, description, updated_at)
    VALUES (
        'referral_config',
        v_merged,
        'Global worker referral active toggle, commission percent, and calculation basis (payvora_profit or user_reward)',
        NOW()
    )
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        description = EXCLUDED.description,
        updated_at = NOW();
END $$;

-- ----------------------------------------------------------------------------
-- 3. UPGRADE atomic_wallet_credit WITH FRACTIONAL PRECISION & PROFIT BASIS
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC);

CREATE OR REPLACE FUNCTION public.atomic_wallet_credit(
    p_user_id UUID,
    p_amount NUMERIC(14, 4),
    p_type TEXT,
    p_idempotency_key TEXT,
    p_reference_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT NULL,
    p_skip_referral BOOLEAN DEFAULT false,
    p_referral_base_amount NUMERIC(14, 4) DEFAULT NULL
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
    v_referrer users%ROWTYPE;
    v_commission NUMERIC(14, 4) := 0.0000;
    v_exact_commission NUMERIC(20, 8) := 0.00000000;
    v_ref_pool NUMERIC(20, 8) := 0.00000000;
    v_new_remainder NUMERIC(20, 8) := 0.00000000;
    v_ref_before NUMERIC(14, 4);
    v_ref_after NUMERIC(14, 4);
    v_ref_idem_key TEXT;
    v_existing_tx transactions%ROWTYPE;
    v_ref_cfg JSONB;
    v_ref_active BOOLEAN := true;
    v_ref_pct NUMERIC(6, 2) := 10.0;
    v_ref_basis TEXT := 'payvora_profit';
    v_ref_base NUMERIC(14, 4) := 0.0000;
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
            v_ref_basis := CASE
                WHEN COALESCE(v_ref_cfg->>'commission_basis', '') = 'user_reward' THEN 'user_reward'
                ELSE 'payvora_profit'
            END;
        END IF;

        IF v_ref_active AND v_ref_pct > 0 AND p_type IN ('task_reward', 'survey_reward', 'offer_reward') AND p_amount > 0 THEN
            SELECT referrer_id INTO v_referrer_id FROM referrals WHERE referred_user_id = p_user_id;
            IF v_referrer_id IS NOT NULL AND v_referrer_id != p_user_id THEN
                IF p_referral_base_amount IS NOT NULL AND v_ref_basis = 'payvora_profit' THEN
                    v_ref_base := GREATEST(0.0000, p_referral_base_amount);
                ELSE
                    v_ref_base := GREATEST(0.0000, p_amount);
                END IF;

                v_exact_commission := ROUND(v_ref_base * (v_ref_pct / 100.0), 8);

                IF v_exact_commission > 0 THEN
                    SELECT * INTO v_referrer
                    FROM users
                    WHERE id = v_referrer_id
                    FOR UPDATE;

                    IF FOUND AND v_referrer.status != 'suspended' THEN
                        v_ref_pool := COALESCE(v_referrer.fractional_referral_remainder, 0.00000000) + v_exact_commission;
                        v_commission := TRUNC(v_ref_pool, 4);
                        v_new_remainder := v_ref_pool - v_commission;
                        v_ref_before := v_referrer.wallet_balance;
                        v_ref_after := v_referrer.wallet_balance + v_commission;

                        UPDATE users
                        SET wallet_balance = v_ref_after,
                            total_earned = total_earned + v_commission,
                            fractional_referral_remainder = v_new_remainder
                        WHERE id = v_referrer_id;

                        IF v_commission > 0 THEN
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
                                p_idempotency_key,
                                CASE
                                    WHEN p_referral_base_amount IS NOT NULL AND v_ref_basis = 'payvora_profit'
                                        THEN format('%s%% referral share from Payvora profit (+%s Coins)', trim(to_char(v_ref_pct, 'FM990.##')), trim(to_char(ROUND(v_commission * 1000, 2), 'FM999,999,990.##')))
                                    ELSE format('%s%% referral bonus (+%s Coins)', trim(to_char(v_ref_pct, 'FM990.##')), trim(to_char(ROUND(v_commission * 1000, 2), 'FM999,999,990.##')))
                                END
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
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'credited_amount', p_amount,
        'wallet_balance', v_new_balance,
        'referral_commission', v_commission
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. FORWARD PAYVORA COMMISSION FROM process_offer_conversion_atomic
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_offer_conversion_atomic(
    p_provider_id UUID,
    p_provider_key TEXT,
    p_user_id UUID,
    p_offer_id UUID,
    p_click_id UUID,
    p_external_tx_id TEXT,
    p_provider_reward NUMERIC(12, 4),
    p_user_reward NUMERIC(12, 4),
    p_payvora_commission NUMERIC(12, 4),
    p_tx_type TEXT DEFAULT 'offer_reward',
    p_description TEXT DEFAULT NULL,
    p_raw_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user public.users%ROWTYPE;
    v_existing_comp public.offer_completions%ROWTYPE;
    v_idem_key TEXT := format('offer_%s_%s', lower(p_provider_key), p_external_tx_id);
    v_credit_res JSONB;
    v_comp_id UUID;
    v_now TIMESTAMPTZ := NOW();
    v_clean_user_reward NUMERIC(12, 4) := ROUND(COALESCE(p_user_reward, 0.0000), 4);
    v_clean_prov_reward NUMERIC(12, 4) := ROUND(COALESCE(p_provider_reward, 0.0000), 4);
    v_clean_comm NUMERIC(12, 4) := ROUND(COALESCE(p_payvora_commission, 0.0000), 4);
BEGIN
    IF v_clean_user_reward <= 0 OR v_clean_prov_reward < 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Reward amounts must be positive.', 'code', 'INVALID_AMOUNT');
    END IF;

    IF p_tx_type NOT IN ('offer_reward', 'survey_reward') THEN
        p_tx_type := 'offer_reward';
    END IF;

    SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;

    IF v_user.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'error', 'User account is suspended.', 'code', 'USER_SUSPENDED');
    END IF;

    SELECT * INTO v_existing_comp
    FROM public.offer_completions
    WHERE provider_id = p_provider_id
      AND external_transaction_id = p_external_tx_id;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'completion_id', v_existing_comp.id,
            'wallet_balance', v_user.wallet_balance
        );
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.offerwall_logs
        WHERE provider = lower(p_provider_key)
          AND external_transaction_id = p_external_tx_id
    ) THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'wallet_balance', v_user.wallet_balance
        );
    END IF;

    v_credit_res := public.atomic_wallet_credit(
        p_user_id,
        v_clean_user_reward,
        p_tx_type,
        v_idem_key,
        p_external_tx_id,
        COALESCE(p_description, format('%s Offer Reward (Tx: %s)', UPPER(p_provider_key), p_external_tx_id)),
        false,
        v_clean_comm
    );

    IF COALESCE((v_credit_res->>'already_processed')::boolean, false) THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance)
        );
    END IF;

    BEGIN
        INSERT INTO public.offer_completions (
            user_id, offer_id, provider_id, external_transaction_id, click_id,
            provider_reward, user_reward, payvora_commission, status, credited_at
        ) VALUES (
            p_user_id, p_offer_id, p_provider_id, p_external_tx_id, p_click_id,
            v_clean_prov_reward, v_clean_user_reward, v_clean_comm, 'credited', v_now
        )
        RETURNING id INTO v_comp_id;
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance)
        );
    END;

    IF p_click_id IS NOT NULL THEN
        UPDATE public.offer_clicks
        SET status = 'converted'
        WHERE id = p_click_id AND status = 'clicked';
    END IF;

    IF p_offer_id IS NOT NULL THEN
        INSERT INTO public.offer_user_status (
            user_id, offer_id, click_id, progress_status, reward_amount,
            status_note, started_at, completed_at, last_updated_at
        ) VALUES (
            p_user_id, p_offer_id, p_click_id, 'completed', v_clean_user_reward,
            format('Credited via %s', UPPER(p_provider_key)), v_now, v_now, v_now
        )
        ON CONFLICT (user_id, offer_id) DO UPDATE
        SET click_id = COALESCE(EXCLUDED.click_id, offer_user_status.click_id),
            progress_status = 'completed',
            reward_amount = offer_user_status.reward_amount + EXCLUDED.reward_amount,
            status_note = EXCLUDED.status_note,
            completed_at = v_now,
            last_updated_at = v_now;
    END IF;

    INSERT INTO public.offerwall_logs (
        provider, external_transaction_id, user_id, amount, status, raw_payload
    ) VALUES (
        lower(p_provider_key), p_external_tx_id, p_user_id, v_clean_user_reward, 'credited', COALESCE(p_raw_payload, '{}'::jsonb)
    )
    ON CONFLICT (provider, external_transaction_id) DO NOTHING;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'completion_id', v_comp_id,
        'credited_amount', v_clean_user_reward,
        'referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
        'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance + v_clean_user_reward)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_offer_conversion_atomic(UUID, TEXT, UUID, UUID, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_offer_conversion_atomic(UUID, TEXT, UUID, UUID, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, JSONB) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. PROPORTIONAL REFERRAL CLAWBACK BASED ON ACTUAL CREDITED AMOUNT ON REVERSALS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_offer_reversal_atomic(
    p_provider_id UUID,
    p_provider_key TEXT,
    p_user_id UUID,
    p_external_tx_id TEXT,
    p_reversal_user_amount NUMERIC(12, 4),
    p_reversal_tx_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user public.users%ROWTYPE;
    v_comp public.offer_completions%ROWTYPE;
    v_has_comp BOOLEAN := false;
    v_orig_reward NUMERIC(14, 4) := 0.0000;
    v_already_reversed NUMERIC(14, 4) := 0.0000;
    v_remaining_reversible NUMERIC(14, 4) := 0.0000;
    v_target_reverse NUMERIC(14, 4) := 0.0000;
    v_actual_deduct NUMERIC(14, 4) := 0.0000;
    v_deficit NUMERIC(14, 4) := 0.0000;
    v_new_balance NUMERIC(14, 4);
    v_new_reversed_total NUMERIC(14, 4);
    v_rev_status TEXT;
    v_rev_key TEXT;
    v_referrer_id UUID;
    v_ref_user public.users%ROWTYPE;
    v_orig_ref_comm NUMERIC(14, 4) := 0.0000;
    v_comm_reversal NUMERIC(14, 4) := 0.0000;
    v_actual_comm_deduct NUMERIC(14, 4) := 0.0000;
    v_ref_new_balance NUMERIC(14, 4);
    v_ref_rev_key TEXT;
    v_orig_idem_prefix TEXT := lower(p_provider_key) || '_' || p_external_tx_id;
BEGIN
    SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;

    v_rev_key := CASE
        WHEN p_reversal_tx_id IS NOT NULL AND length(trim(p_reversal_tx_id)) > 0
            THEN format('rev_%s_%s_%s', lower(p_provider_key), p_external_tx_id, trim(p_reversal_tx_id))
        ELSE format('rev_%s_%s', lower(p_provider_key), p_external_tx_id)
    END;

    IF EXISTS (SELECT 1 FROM public.transactions WHERE idempotency_key = v_rev_key) THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'deducted', 0, 'wallet_balance', v_user.wallet_balance);
    END IF;

    SELECT * INTO v_comp
    FROM public.offer_completions
    WHERE provider_id = p_provider_id
      AND external_transaction_id = p_external_tx_id
    FOR UPDATE;

    IF FOUND THEN
        v_has_comp := true;
        v_orig_reward := COALESCE(v_comp.user_reward, 0.0000);
        v_already_reversed := COALESCE(v_comp.reversed_amount, 0.0000);
    ELSE
        SELECT COALESCE(amount, 0.0000) INTO v_orig_reward
        FROM public.offerwall_logs
        WHERE provider = lower(p_provider_key)
          AND external_transaction_id = p_external_tx_id
        LIMIT 1;

        IF NOT FOUND OR v_orig_reward <= 0 THEN
            RETURN jsonb_build_object('success', true, 'already_processed', false, 'deducted', 0, 'note', 'No prior credited transaction found');
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.offerwall_logs
            WHERE provider = lower(p_provider_key)
              AND external_transaction_id = p_external_tx_id
              AND status = 'reversed'
        ) THEN
            RETURN jsonb_build_object('success', true, 'already_processed', true, 'deducted', 0, 'wallet_balance', v_user.wallet_balance);
        END IF;
    END IF;

    v_remaining_reversible := GREATEST(0.0000, v_orig_reward - v_already_reversed);
    IF v_remaining_reversible <= 0 THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'deducted', 0, 'wallet_balance', v_user.wallet_balance);
    END IF;

    IF COALESCE(p_reversal_user_amount, 0.0000) > 0 THEN
        v_target_reverse := LEAST(v_remaining_reversible, ROUND(p_reversal_user_amount, 4));
    ELSE
        v_target_reverse := v_remaining_reversible;
    END IF;

    v_actual_deduct := LEAST(GREATEST(v_user.wallet_balance, 0.0000), v_target_reverse);
    v_deficit := ROUND(GREATEST(0.0000, v_target_reverse - v_actual_deduct), 4);
    v_new_balance := ROUND(GREATEST(0.0000, v_user.wallet_balance - v_actual_deduct), 4);

    IF v_actual_deduct > 0 THEN
        UPDATE public.users
        SET wallet_balance = v_new_balance
        WHERE id = p_user_id;
    END IF;

    BEGIN
        INSERT INTO public.transactions (
            user_id, amount, type, status, balance_before, balance_after,
            idempotency_key, reference_id, description
        ) VALUES (
            p_user_id, -v_actual_deduct, 'manual_adjustment', 'reversed',
            v_user.wallet_balance, v_new_balance, v_rev_key,
            p_external_tx_id,
            format('%s Offer Reversal (Tx: %s%s)',
                UPPER(p_provider_key),
                p_external_tx_id,
                CASE WHEN v_deficit > 0 THEN format(', unrecovered deficit: $%s', v_deficit) ELSE '' END
            )
        );
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'deducted', 0, 'wallet_balance', v_user.wallet_balance);
    END;

    SELECT referrer_id INTO v_referrer_id FROM public.referrals WHERE referred_user_id = p_user_id;
    IF v_referrer_id IS NOT NULL AND v_referrer_id != p_user_id THEN
        SELECT COALESCE(amount, 0.0000) INTO v_orig_ref_comm
        FROM public.transactions
        WHERE user_id = v_referrer_id
          AND type = 'referral_commission'
          AND (reference_id = 'offer_' || v_orig_idem_prefix OR reference_id = v_orig_idem_prefix)
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_orig_ref_comm > 0 AND v_orig_reward > 0 THEN
            v_comm_reversal := ROUND(v_orig_ref_comm * LEAST(1.0, v_target_reverse / v_orig_reward), 4);
            v_ref_rev_key := 'ref_' || v_rev_key;

            IF v_comm_reversal > 0 THEN
                SELECT * INTO v_ref_user FROM public.users WHERE id = v_referrer_id FOR UPDATE;
                IF FOUND THEN
                    v_actual_comm_deduct := LEAST(GREATEST(v_ref_user.wallet_balance, 0.0000), v_comm_reversal);
                    v_ref_new_balance := ROUND(GREATEST(0.0000, v_ref_user.wallet_balance - v_actual_comm_deduct), 4);

                    IF v_actual_comm_deduct > 0 THEN
                        UPDATE public.users
                        SET wallet_balance = v_ref_new_balance
                        WHERE id = v_referrer_id;
                    END IF;

                    INSERT INTO public.transactions (
                        user_id, amount, type, status, balance_before, balance_after,
                        idempotency_key, reference_id, description
                    ) VALUES (
                        v_referrer_id, -v_actual_comm_deduct, 'manual_adjustment', 'reversed',
                        v_ref_user.wallet_balance, v_ref_new_balance, v_ref_rev_key,
                        p_external_tx_id,
                        format('Referral commission clawback for reversed %s offer (Tx: %s)', UPPER(p_provider_key), p_external_tx_id)
                    )
                    ON CONFLICT (idempotency_key) DO NOTHING;

                    UPDATE public.referrals
                    SET total_commission_earned = GREATEST(0.0000, total_commission_earned - v_actual_comm_deduct)
                    WHERE referrer_id = v_referrer_id AND referred_user_id = p_user_id;
                END IF;
            END IF;
        END IF;
    END IF;

    v_new_reversed_total := LEAST(v_orig_reward, v_already_reversed + v_target_reverse);
    v_rev_status := CASE WHEN v_new_reversed_total >= v_orig_reward THEN 'reversed' ELSE 'partially_reversed' END;

    IF v_has_comp THEN
        UPDATE public.offer_completions
        SET reversed_amount = v_new_reversed_total,
            status = v_rev_status,
            reversed_at = NOW()
        WHERE id = v_comp.id;

        IF v_comp.offer_id IS NOT NULL AND v_rev_status = 'reversed' THEN
            UPDATE public.offer_user_status
            SET progress_status = 'reversed',
                status_note = format('Reversed by %s (Tx: %s)', UPPER(p_provider_key), p_external_tx_id),
                last_updated_at = NOW()
            WHERE user_id = p_user_id AND offer_id = v_comp.offer_id;
        END IF;
    END IF;

    UPDATE public.offerwall_logs
    SET status = 'reversed'
    WHERE provider = lower(p_provider_key) AND external_transaction_id = p_external_tx_id;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'status', v_rev_status,
        'requested_reversal', v_target_reverse,
        'deducted', v_actual_deduct,
        'unrecovered_deficit', v_deficit,
        'referral_commission_reversed', v_actual_comm_deduct,
        'wallet_balance', v_new_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_offer_reversal_atomic(UUID, TEXT, UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_offer_reversal_atomic(UUID, TEXT, UUID, TEXT, NUMERIC, TEXT) TO service_role;
