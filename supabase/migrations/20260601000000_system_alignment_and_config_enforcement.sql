-- ============================================================================
-- PAYVORA: RUNTIME APP_SETTINGS ENFORCEMENT & SYSTEM ALIGNMENT
-- Migration: 20260601000000_system_alignment_and_config_enforcement.sql
--
-- Aligns database RPCs with app_settings keys edited in the Admin Panel:
--   1. atomic_wallet_credit  -> reads referral_config (active, commission_percent)
--   2. request_withdrawal    -> reads payout_config (min_withdrawal, withdrawals_enabled, supported_methods)
--                               and anti_fraud_config (max_daily_withdrawals)
--   3. claim_daily_reward    -> reads daily_checkin_config (reward_usd, points)
--   4. Seeds missing operational app_settings defaults safely
-- ============================================================================

INSERT INTO public.app_settings (key, value, description)
VALUES
  (
    'daily_checkin_config',
    '{"reward_usd": 0.01, "points": 10, "enabled": true}'::jsonb,
    'Daily check-in reward amount ($0.01 = 10 PTS) and toggle'
  ),
  (
    'maintenance_mode',
    '{"enabled": false, "message": "Payvora is undergoing scheduled maintenance. Please check back shortly."}'::jsonb,
    'Platform maintenance banner and payout pause control'
  )
ON CONFLICT (key) DO NOTHING;

-- 1. Enforce dynamic referral_config in atomic_wallet_credit
CREATE OR REPLACE FUNCTION public.atomic_wallet_credit(
    p_user_id UUID,
    p_amount NUMERIC(14, 4),
    p_type TEXT,
    p_idempotency_key TEXT,
    p_reference_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT NULL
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

    -- Read runtime referral_config (defaults to active=true, 10%)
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

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'credited_amount', p_amount,
        'wallet_balance', v_new_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 2. Enforce payout_config & anti_fraud_config.max_daily_withdrawals in request_withdrawal
CREATE OR REPLACE FUNCTION public.request_withdrawal(
    user_id_param UUID,
    amount_param NUMERIC(12, 2),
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
    v_new_balance NUMERIC(14, 4);
    v_withdrawal_id UUID;
    v_pending_count INTEGER;
    v_daily_count INTEGER;
    v_payout_cfg JSONB;
    v_fraud_cfg JSONB;
    v_maint_cfg JSONB;
    v_withdrawals_enabled BOOLEAN := true;
    v_min_withdrawal NUMERIC(12, 2) := 1.00;
    v_max_daily_wd INTEGER := 3;
    v_method_allowed BOOLEAN := false;
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
    IF v_jwt_role != 'service_role' AND auth.uid() IS DISTINCT FROM user_id_param THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Cannot initiate withdrawal for another user.');
    END IF;

    SELECT value INTO v_maint_cfg FROM app_settings WHERE key = 'maintenance_mode';
    IF COALESCE((v_maint_cfg->>'enabled')::boolean, false) THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'MAINTENANCE_MODE',
            'error', COALESCE(NULLIF(v_maint_cfg->>'message', ''), 'Withdrawals are paused during scheduled maintenance.')
        );
    END IF;

    SELECT value INTO v_payout_cfg FROM app_settings WHERE key = 'payout_config';
    IF v_payout_cfg IS NOT NULL THEN
        v_withdrawals_enabled := COALESCE((v_payout_cfg->>'withdrawals_enabled')::boolean, true);
        v_min_withdrawal := GREATEST(0.01, COALESCE((v_payout_cfg->>'min_withdrawal')::numeric, 1.00));
    END IF;

    IF NOT v_withdrawals_enabled THEN
        RETURN jsonb_build_object('success', false, 'code', 'WITHDRAWALS_DISABLED', 'error', 'Withdrawals are currently paused by administrators. Please try again later.');
    END IF;

    IF amount_param < v_min_withdrawal THEN
        RETURN jsonb_build_object('success', false, 'error', format('Minimum withdrawal amount is $%s', trim(to_char(v_min_withdrawal, 'FM999990.00'))));
    END IF;

    IF amount_param > 5000.00 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Maximum withdrawal amount is $5,000.00 per request');
    END IF;

    IF v_payout_cfg IS NOT NULL AND jsonb_typeof(v_payout_cfg->'supported_methods') = 'array' THEN
        SELECT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(v_payout_cfg->'supported_methods') m WHERE lower(m) = lower(method)
        ) INTO v_method_allowed;
    ELSE
        v_method_allowed := method IN ('usdt', 'usdt_bep20', 'trx');
    END IF;

    IF NOT v_method_allowed OR method NOT IN ('usdt', 'usdt_bep20', 'trx') THEN
        RETURN jsonb_build_object('success', false, 'error', 'This payment method is currently unavailable.');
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

    -- Enforce daily withdrawal request limit from anti_fraud_config
    SELECT value INTO v_fraud_cfg FROM app_settings WHERE key = 'anti_fraud_config';
    IF v_fraud_cfg IS NOT NULL THEN
        v_max_daily_wd := LEAST(50, GREATEST(1, COALESCE((v_fraud_cfg->>'max_daily_withdrawals')::integer, 3)));
    END IF;

    SELECT COUNT(*) INTO v_daily_count
    FROM withdrawals
    WHERE user_id = user_id_param
      AND requested_at >= NOW() - INTERVAL '24 hours'
      AND status != 'rejected';

    IF v_daily_count >= v_max_daily_wd THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'DAILY_WITHDRAWAL_LIMIT',
            'error', format('Daily limit of %s withdrawal request(s) per 24 hours reached. Please try again tomorrow.', v_max_daily_wd)
        );
    END IF;

    IF v_user.wallet_balance < amount_param THEN
        RETURN jsonb_build_object('success', false, 'error', 'Insufficient wallet balance.');
    END IF;

    v_new_balance := v_user.wallet_balance - amount_param;

    UPDATE users
    SET wallet_balance = v_new_balance,
        last_active_at = NOW()
    WHERE id = user_id_param;

    INSERT INTO withdrawals (
        user_id, amount, method, wallet_address, status
    ) VALUES (
        user_id_param, amount_param, method, wallet_address, 'pending'
    ) RETURNING id INTO v_withdrawal_id;

    INSERT INTO transactions (
        user_id, amount, type, status, balance_before, balance_after, idempotency_key, reference_id, description
    ) VALUES (
        user_id_param, -amount_param, 'withdrawal_request', 'pending', v_user.wallet_balance, v_new_balance,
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

-- 3. Enforce daily_checkin_config in claim_daily_reward (default $0.01 / 10 PTS)
CREATE OR REPLACE FUNCTION public.claim_daily_reward(
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_checkin_cfg JSONB;
    v_enabled BOOLEAN := true;
    v_reward NUMERIC(12, 4) := 0.0100;
    v_points INTEGER := 10;
    v_new_balance NUMERIC(14, 4);
    v_idempotency_key TEXT;
    v_hours_since_last NUMERIC;
BEGIN
    IF auth.uid() IS NOT NULL AND auth.uid() != p_user_id THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Identity mismatch.');
    END IF;

    SELECT value INTO v_checkin_cfg FROM app_settings WHERE key = 'daily_checkin_config';
    IF v_checkin_cfg IS NOT NULL THEN
        v_enabled := COALESCE((v_checkin_cfg->>'enabled')::boolean, true);
        v_reward := LEAST(10.0000, GREATEST(0.0010, COALESCE((v_checkin_cfg->>'reward_usd')::numeric, 0.0100)));
        v_points := GREATEST(1, ROUND(v_reward * 1000)::integer);
    END IF;

    IF NOT v_enabled THEN
        RETURN jsonb_build_object('success', false, 'error', 'Daily check-in is temporarily paused.');
    END IF;

    SELECT * INTO v_user FROM users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User account not found.');
    END IF;

    IF v_user.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is suspended.');
    END IF;

    IF v_user.last_daily_claim_at IS NOT NULL THEN
        IF v_user.last_daily_claim_at > NOW() - INTERVAL '24 hours' THEN
            v_hours_since_last := ROUND(EXTRACT(EPOCH FROM (NOW() - v_user.last_daily_claim_at)) / 3600, 1);
            RETURN jsonb_build_object(
                'success', false,
                'error', 'Daily check-in reward already claimed. Please return in ' || (24 - v_hours_since_last)::TEXT || ' hours.',
                'already_claimed', true,
                'last_claim_at', v_user.last_daily_claim_at
            );
        END IF;
    END IF;

    v_idempotency_key := 'daily_' || p_user_id::text || '_' || to_char(NOW(), 'YYYY-MM-DD');

    IF EXISTS (SELECT 1 FROM transactions WHERE idempotency_key = v_idempotency_key) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Daily reward already claimed today.',
            'already_claimed', true
        );
    END IF;

    v_new_balance := v_user.wallet_balance + v_reward;

    UPDATE users
    SET wallet_balance = v_new_balance,
        total_earned = total_earned + v_reward,
        last_daily_claim_at = NOW(),
        last_active_at = NOW()
    WHERE id = p_user_id;

    INSERT INTO transactions (
        user_id, amount, type, status, balance_before, balance_after,
        idempotency_key, reference_id, description
    ) VALUES (
        p_user_id, v_reward, 'task_reward', 'completed', v_user.wallet_balance, v_new_balance,
        v_idempotency_key, 'daily_checkin', format('Daily Check-In Reward (+%s PTS / $%s)', v_points, trim(to_char(v_reward, 'FM990.00##')))
    );

    INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (p_user_id, 'user', 'daily_reward_claimed', 'wallet', p_user_id::text,
            jsonb_build_object('amount', v_reward, 'points', v_points));

    RETURN jsonb_build_object(
        'success', true,
        'reward_amount', v_reward,
        'points', v_points,
        'new_balance', v_new_balance,
        'claimed_at', NOW()
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_daily_reward(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_reward(UUID) TO service_role;
