-- ============================================================================
-- PAYVORA: FULL SYSTEM PRECISION & CONFIG ALIGNMENT
-- Migration: 20260527000000_align_system_precision_and_offers.sql
-- ============================================================================
-- 1. Aligns withdrawals.amount & request_withdrawal() with 4-decimal ledger
--    precision (NUMERIC(14, 4)) so users can withdraw exact micro-task &
--    referral commission balances (e.g. $1.005) without leaving dust.
-- 2. Aligns Custom Offers Engine tables & atomic RPCs (offers, offer_completions,
--    offer_user_status, offerwall_logs, process_offer_conversion_atomic,
--    process_offer_reversal_atomic) to 4 decimal places (NUMERIC(14, 4)).
-- 3. Updates default offerwall_commission_config min_user_reward_usd to 0.001
--    when still at the old 0.01 default.
-- ============================================================================

-- 1. Withdrawals table & RPC (4 decimals, still enforcing $1.00 min)
ALTER TABLE public.withdrawals
  ALTER COLUMN amount TYPE NUMERIC(14, 4);

CREATE OR REPLACE FUNCTION public.request_withdrawal(
    user_id_param UUID,
    amount_param NUMERIC(14, 4),
    method TEXT,
    wallet_address TEXT,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_clean_amount NUMERIC(14, 4);
    v_new_balance NUMERIC(14, 4);
    v_withdrawal_id UUID;
    v_pending_count INTEGER;
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
    IF v_jwt_role != 'service_role' AND auth.uid() IS DISTINCT FROM user_id_param THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Cannot initiate withdrawal for another user.');
    END IF;

    v_clean_amount := ROUND(COALESCE(amount_param, 0.0000), 4);

    IF v_clean_amount < 1.0000 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Minimum withdrawal amount is $1.00');
    END IF;

    IF v_clean_amount > 5000.0000 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Maximum withdrawal amount is $5,000.00 per request');
    END IF;

    IF method NOT IN ('usdt', 'usdt_bep20', 'trx') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid payment method. Supported methods: USDT (TRC20), USDT (BEP20), TRX.');
    END IF;

    IF wallet_address IS NULL OR length(trim(wallet_address)) < 4 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid wallet address provided.');
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM transactions WHERE idempotency_key = p_idempotency_key) THEN
            RETURN jsonb_build_object('success', false, 'error', 'Duplicate withdrawal request detected.', 'code', 'DUPLICATE_REQUEST');
        END IF;
    END IF;

    SELECT * INTO v_user FROM users WHERE id = user_id_param FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.');
    END IF;

    IF v_user.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is suspended.');
    END IF;

    SELECT COUNT(*) INTO v_pending_count
    FROM withdrawals
    WHERE user_id = user_id_param AND status = 'pending';

    IF v_pending_count > 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'An existing pending withdrawal is currently under review.');
    END IF;

    IF v_user.wallet_balance < v_clean_amount THEN
        RETURN jsonb_build_object('success', false, 'error', 'Insufficient wallet balance.');
    END IF;

    v_new_balance := v_user.wallet_balance - v_clean_amount;

    UPDATE users
    SET wallet_balance = v_new_balance,
        last_active_at = NOW()
    WHERE id = user_id_param;

    INSERT INTO withdrawals (
        user_id, amount, method, wallet_address, status
    ) VALUES (
        user_id_param, v_clean_amount, method, wallet_address, 'pending'
    ) RETURNING id INTO v_withdrawal_id;

    INSERT INTO transactions (
        user_id, amount, type, status, balance_before, balance_after, idempotency_key, reference_id, description
    ) VALUES (
        user_id_param, -v_clean_amount, 'withdrawal_request', 'pending', v_user.wallet_balance, v_new_balance,
        COALESCE(p_idempotency_key, 'wd_' || v_withdrawal_id::text),
        v_withdrawal_id::text,
        format('Withdrawal request via %s to %s', UPPER(method), wallet_address)
    );

    RETURN jsonb_build_object(
        'success', true,
        'withdrawal_id', v_withdrawal_id,
        'new_balance', v_new_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_withdrawal(UUID, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(UUID, NUMERIC, TEXT, TEXT, TEXT) TO service_role;

-- 2. Custom Offers Engine tables (4-decimal scale parity)
ALTER TABLE public.offers
  ALTER COLUMN user_reward TYPE NUMERIC(12, 4);

ALTER TABLE public.offer_completions
  ALTER COLUMN user_reward TYPE NUMERIC(12, 4),
  ALTER COLUMN reversed_amount TYPE NUMERIC(12, 4);

ALTER TABLE public.offer_user_status
  ALTER COLUMN reward_amount TYPE NUMERIC(12, 4);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'offerwall_logs' AND column_name = 'amount'
  ) THEN
    ALTER TABLE public.offerwall_logs
      ALTER COLUMN amount TYPE NUMERIC(14, 4);
  END IF;
END $$;

-- 3. Update offerwall_commission_config min_user_reward_usd from 0.01 -> 0.001 if still at default
UPDATE public.app_settings
SET value = jsonb_set(value, '{min_user_reward_usd}', '0.001'::jsonb, true),
    updated_at = NOW()
WHERE key = 'offerwall_commission_config'
  AND COALESCE((value->>'min_user_reward_usd')::numeric, 0.01) = 0.01;

-- 4. Update process_offer_conversion_atomic to preserve 4-decimal user_reward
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
        COALESCE(p_description, format('%s Offer Reward (Tx: %s)', UPPER(p_provider_key), p_external_tx_id))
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
        'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance + v_clean_user_reward)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_offer_conversion_atomic(UUID, TEXT, UUID, UUID, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_offer_conversion_atomic(UUID, TEXT, UUID, UUID, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, JSONB) TO service_role;

-- 5. Update process_offer_reversal_atomic to preserve 4-decimal scale on reversals & referral clawbacks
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
        v_comm_reversal := ROUND(v_target_reverse * 0.10, 4);
        v_ref_rev_key := 'ref_' || v_rev_key;

        IF v_comm_reversal > 0 AND (
            EXISTS (
                SELECT 1 FROM public.transactions
                WHERE user_id = v_referrer_id
                  AND type = 'referral_commission'
                  AND (reference_id = 'offer_' || v_orig_idem_prefix OR reference_id = v_orig_idem_prefix)
            )
        ) THEN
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
