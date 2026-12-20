-- ============================================================================
-- PAYVORA: DEEP LOGIC AUDIT REMEDIATION
-- Migration: 20260619000000_logic_audit_fixes.sql
-- ============================================================================
-- Fixes verified business-logic, accounting, and consistency bugs:
--   1. Restore 4-decimal precision (NUMERIC(14, 4)) on request_withdrawal()
--      so MAX/micro-balances never round up to $0.01 increments or fail.
--   2. Harden complete_auto_cpa_task_atomic():
--        - Require positive p_network_payout (> 0)
--        - Verify p_network matches task_cpa_clicks.cpa_network (when specific)
--        - Guard against negative margin (p_network_payout < tasks.reward)
--        - Pass net profit (p_network_payout - tasks.reward) as
--          p_referral_base_amount to atomic_wallet_credit()
--   3. Narrow admin_approve_withdrawal() transaction update to
--      type = 'withdrawal_request'.
--   4. Consistently restrict both 'suspended' and 'under_review' users across
--      request_withdrawal, claim_daily_reward, submit_task_atomic, and
--      complete_auto_telegram_task_atomic.
-- ============================================================================

-- 1. Restore 4-decimal precision & consistent status guard on request_withdrawal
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
    v_daily_count INTEGER;
    v_payout_cfg JSONB;
    v_fraud_cfg JSONB;
    v_maint_cfg JSONB;
    v_withdrawals_enabled BOOLEAN := true;
    v_min_withdrawal NUMERIC(14, 4) := 1.0000;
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
        v_min_withdrawal := GREATEST(0.0100, COALESCE((v_payout_cfg->>'min_withdrawal')::numeric, 1.0000));
    END IF;

    IF NOT v_withdrawals_enabled THEN
        RETURN jsonb_build_object('success', false, 'code', 'WITHDRAWALS_DISABLED', 'error', 'Withdrawals are currently paused by administrators. Please try again later.');
    END IF;

    v_clean_amount := ROUND(COALESCE(amount_param, 0.0000), 4);

    IF v_clean_amount < v_min_withdrawal THEN
        RETURN jsonb_build_object('success', false, 'error', format('Minimum withdrawal amount is $%s', trim(to_char(v_min_withdrawal, 'FM999990.00##'))));
    END IF;

    IF v_clean_amount > 5000.0000 THEN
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

    IF v_user.status IN ('suspended', 'under_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
    END IF;

    SELECT COUNT(*) INTO v_pending_count
    FROM withdrawals
    WHERE user_id = user_id_param AND status = 'pending';

    IF v_pending_count > 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'An existing pending withdrawal is currently under review.');
    END IF;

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

-- 2. Harden complete_auto_cpa_task_atomic: payout > 0, network match, margin guard & profit-basis referral
CREATE OR REPLACE FUNCTION public.complete_auto_cpa_task_atomic(
  p_click_id TEXT,
  p_external_tx_id TEXT,
  p_network TEXT DEFAULT 'cpa',
  p_network_payout NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_click public.task_cpa_clicks%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_existing public.submissions%ROWTYPE;
  v_sub_id UUID;
  v_now TIMESTAMPTZ := NOW();
  v_credit_res JSONB;
  v_clean_network TEXT := COALESCE(NULLIF(lower(regexp_replace(trim(COALESCE(p_network, 'cpa')), '[^a-z0-9_-]', '', 'g')), ''), 'cpa');
  v_click_network TEXT;
  v_clean_tx TEXT := LEFT(trim(COALESCE(p_external_tx_id, '')), 180);
  v_proof_label TEXT;
  v_profit_basis NUMERIC(20, 8) := 0.00000000;
BEGIN
  IF trim(COALESCE(p_click_id, '')) = '' OR v_clean_tx = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Click ID and Transaction ID are required.', 'code', 'MISSING_PARAMS');
  END IF;

  IF p_network_payout IS NULL OR p_network_payout <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'A positive network payout is required for CPA task completion.', 'code', 'INVALID_PAYOUT');
  END IF;

  SELECT * INTO v_click
  FROM public.task_cpa_clicks
  WHERE opaque_click_id = trim(p_click_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'CPA task click not found.', 'code', 'CLICK_NOT_FOUND');
  END IF;

  IF v_click.status = 'credited' THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'user_id', v_click.user_id,
      'task_id', v_click.task_id,
      'submission_id', v_click.credited_submission_id
    );
  END IF;

  IF v_click.status = 'expired' THEN
    RETURN jsonb_build_object('success', false, 'error', 'CPA task click has expired.', 'code', 'CLICK_EXPIRED');
  END IF;

  IF v_click.created_at < (v_now - INTERVAL '14 days') THEN
    UPDATE public.task_cpa_clicks
    SET status = 'expired'
    WHERE id = v_click.id;
    RETURN jsonb_build_object('success', false, 'error', 'CPA task click has expired.', 'code', 'CLICK_EXPIRED');
  END IF;

  -- Verify incoming postback network matches the click's recorded network when both are specific
  v_click_network := COALESCE(NULLIF(lower(regexp_replace(trim(COALESCE(v_click.cpa_network, 'cpa')), '[^a-z0-9_-]', '', 'g')), ''), 'cpa');
  IF v_click_network != 'cpa' AND v_clean_network != 'cpa' AND v_click_network != v_clean_network THEN
    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
      v_click.user_id,
      'offerwall',
      'cpa_task_network_mismatch',
      'task',
      v_click.task_id::text,
      jsonb_build_object(
        'click_id', v_click.opaque_click_id,
        'expected_network', v_click_network,
        'received_network', v_clean_network,
        'external_tx_id', v_clean_tx
      )
    );
    RETURN jsonb_build_object('success', false, 'error', 'Postback network does not match task click network.', 'code', 'NETWORK_MISMATCH');
  END IF;

  SELECT * INTO v_user FROM public.users WHERE id = v_click.user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
  END IF;
  IF v_user.status IN ('suspended', 'under_review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'User account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = v_click.task_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task not found.', 'code', 'TASK_NOT_FOUND');
  END IF;

  IF COALESCE(v_task.verification_type, 'manual_screenshot') != 'auto_cpa_postback' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task is not configured for CPA postback verification.', 'code', 'INVALID_VERIFICATION_TYPE');
  END IF;

  SELECT * INTO v_existing
  FROM public.submissions
  WHERE task_id = v_task.id AND user_id = v_click.user_id
  FOR UPDATE;

  IF FOUND AND v_existing.status = 'approved' THEN
    UPDATE public.task_cpa_clicks
    SET status = 'credited',
        credited_submission_id = v_existing.id,
        external_transaction_id = COALESCE(external_transaction_id, v_clean_tx),
        credited_at = COALESCE(credited_at, v_now)
    WHERE id = v_click.id;

    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'user_id', v_click.user_id,
      'task_id', v_task.id,
      'submission_id', v_existing.id
    );
  END IF;

  IF v_task.status != 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'This task is no longer active.', 'code', 'TASK_NOT_ACTIVE');
  END IF;

  IF COALESCE(v_task.current_completions, 0) + COALESCE(v_task.pending_completions, 0) >= COALESCE(v_task.max_completions, 100) THEN
    RETURN jsonb_build_object('success', false, 'error', 'All available slots for this task have been filled.', 'code', 'TASK_QUOTA_FULL');
  END IF;

  -- Prevent negative-margin payouts where network payout is below configured task reward
  IF p_network_payout < v_task.reward THEN
    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
      v_click.user_id,
      'offerwall',
      'cpa_task_payout_below_reward',
      'task',
      v_task.id::text,
      jsonb_build_object(
        'click_id', v_click.opaque_click_id,
        'network', v_clean_network,
        'external_tx_id', v_clean_tx,
        'network_payout_usd', p_network_payout,
        'task_reward_usd', v_task.reward
      )
    );
    RETURN jsonb_build_object('success', false, 'error', 'Network payout is below the configured task reward.', 'code', 'PAYOUT_BELOW_REWARD');
  END IF;

  v_profit_basis := GREATEST(0.00000000, ROUND((p_network_payout - v_task.reward)::numeric, 8));
  v_proof_label := format('auto_cpa_postback:%s:%s', LEFT(v_clean_network, 32), LEFT(v_clean_tx, 120));

  IF FOUND THEN
    UPDATE public.submissions
    SET proof_text = v_proof_label,
        status = 'approved',
        admin_comment = format('Auto-verified via %s CPA Postback', UPPER(v_clean_network)),
        reviewed_at = v_now,
        submitted_at = v_now
    WHERE id = v_existing.id
    RETURNING id INTO v_sub_id;
  ELSE
    INSERT INTO public.submissions (
      task_id,
      user_id,
      proof_text,
      status,
      admin_comment,
      submitted_at,
      reviewed_at
    ) VALUES (
      v_task.id,
      v_click.user_id,
      v_proof_label,
      'approved',
      format('Auto-verified via %s CPA Postback', UPPER(v_clean_network)),
      v_now,
      v_now
    )
    RETURNING id INTO v_sub_id;
  END IF;

  UPDATE public.tasks
  SET current_completions = COALESCE(current_completions, 0) + 1,
      status = CASE
        WHEN COALESCE(current_completions, 0) + 1 >= COALESCE(max_completions, 100) THEN 'completed'
        ELSE status
      END
  WHERE id = v_task.id;

  -- Pay worker the advertised task reward, and base referral commission strictly on net profit
  SELECT public.atomic_wallet_credit(
    v_click.user_id,
    v_task.reward,
    'task_reward',
    format('cpa_task_%s_%s', v_task.id, v_click.user_id),
    v_clean_tx,
    format('CPA Task completed: %s', v_task.title),
    false,
    v_profit_basis
  ) INTO v_credit_res;

  IF v_credit_res IS NULL OR NOT COALESCE((v_credit_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'CPA wallet credit failed for click % (response: %)', v_click.opaque_click_id, COALESCE(v_credit_res::text, 'null');
  END IF;

  IF COALESCE((v_credit_res->>'already_processed')::boolean, false) THEN
    UPDATE public.task_cpa_clicks
    SET status = 'credited',
        credited_submission_id = COALESCE(credited_submission_id, v_sub_id),
        external_transaction_id = COALESCE(external_transaction_id, v_clean_tx),
        credited_at = COALESCE(credited_at, v_now)
    WHERE id = v_click.id;

    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'user_id', v_click.user_id,
      'task_id', v_task.id,
      'submission_id', v_sub_id
    );
  END IF;

  UPDATE public.task_cpa_clicks
  SET status = 'credited',
      credited_submission_id = v_sub_id,
      external_transaction_id = v_clean_tx,
      cpa_network = CASE WHEN v_click_network = 'cpa' THEN v_clean_network ELSE v_click.cpa_network END,
      credited_at = v_now
  WHERE id = v_click.id;

  INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
  VALUES (
    v_click.user_id,
    'offerwall',
    'task_cpa_auto_verified',
    'submission',
    v_sub_id::text,
    jsonb_build_object(
      'task_id', v_task.id,
      'click_id', v_click.opaque_click_id,
      'network', v_clean_network,
      'external_tx_id', v_clean_tx,
      'network_payout_usd', p_network_payout,
      'user_reward_usd', v_task.reward,
      'payvora_profit_basis', v_profit_basis
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'user_id', v_click.user_id,
    'telegram_id', v_user.telegram_id,
    'task_id', v_task.id,
    'task_title', v_task.title,
    'submission_id', v_sub_id,
    'reward', v_task.reward,
    'network', v_clean_network,
    'referral_commission', v_credit_res->>'referral_commission',
    'payvora_profit_basis', v_profit_basis,
    'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance + v_task.reward),
    'status', 'approved',
    'auto_verified', true
  );
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object(
    'success', true,
    'already_processed', true,
    'user_id', v_click.user_id,
    'task_id', v_click.task_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_auto_cpa_task_atomic(TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_auto_cpa_task_atomic(TEXT, TEXT, TEXT, NUMERIC) TO service_role;

-- 3. Narrow admin_approve_withdrawal transaction status update to withdrawal_request rows
CREATE OR REPLACE FUNCTION public.admin_approve_withdrawal(
    p_admin_id UUID,
    p_withdrawal_id UUID,
    p_tx_hash TEXT DEFAULT NULL,
    p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_withdrawal withdrawals%ROWTYPE;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Administrator account invalid or inactive.');
    END IF;

    SELECT * INTO v_withdrawal FROM withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Withdrawal request not found.');
    END IF;

    IF v_withdrawal.status != 'pending' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Withdrawal is not in pending status.');
    END IF;

    UPDATE withdrawals
    SET status = 'completed',
        tx_hash = p_tx_hash,
        admin_note = p_note,
        reviewed_by = p_admin_id,
        reviewed_at = NOW(),
        completed_at = NOW()
    WHERE id = p_withdrawal_id;

    UPDATE users
    SET total_withdrawn = total_withdrawn + v_withdrawal.amount
    WHERE id = v_withdrawal.user_id;

    UPDATE transactions
    SET status = 'completed'
    WHERE reference_id = p_withdrawal_id::text
      AND type = 'withdrawal_request';

    INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (p_admin_id, 'admin', 'withdrawal_approved', 'withdrawal', p_withdrawal_id::text,
            jsonb_build_object('amount', v_withdrawal.amount, 'tx_hash', p_tx_hash));

    RETURN jsonb_build_object('success', true, 'status', 'completed');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_approve_withdrawal(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_withdrawal(UUID, UUID, TEXT, TEXT) TO service_role;

-- 4. Consistently block both 'suspended' and 'under_review' in claim_daily_reward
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

    IF v_user.status IN ('suspended', 'under_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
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

-- 5. Consistently block both 'suspended' and 'under_review' in submit_task_atomic
CREATE OR REPLACE FUNCTION public.submit_task_atomic(
    p_user_id UUID,
    p_task_id UUID,
    p_proof_text TEXT,
    p_proof_hash TEXT DEFAULT NULL,
    p_submitted_username TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_task tasks%ROWTYPE;
    v_existing submissions%ROWTYPE;
    v_dup_sub_id UUID;
    v_cross_user_id UUID;
    v_sub_id UUID;
    v_submitted_at TIMESTAMPTZ := NOW();
    v_clean_hash TEXT := NULLIF(lower(trim(COALESCE(p_proof_hash, ''))), '');
    v_clean_username TEXT := NULLIF(LEFT(trim(COALESCE(p_submitted_username, '')), 64), '');
    v_constraint_name TEXT;
    v_next_attempt INTEGER := 1;
    v_old_proof_text TEXT := NULL;
BEGIN
    SELECT * INTO v_user FROM users WHERE id = p_user_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;
    IF v_user.status IN ('suspended', 'under_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
    END IF;

    SELECT * INTO v_existing
    FROM submissions
    WHERE task_id = p_task_id AND user_id = p_user_id;

    IF FOUND THEN
        IF v_existing.status IN ('pending', 'approved') THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', format('You have already submitted proof for this task (Status: %s).', v_existing.status),
                'code', 'DUPLICATE_SUBMISSION'
            );
        END IF;

        IF COALESCE(v_existing.attempt_count, 1) + 1 > 3 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'Maximum of 3 proof submission attempts reached for this task.',
                'code', 'MAX_RESUBMISSIONS_REACHED'
            );
        END IF;
    END IF;

    IF v_clean_hash IS NOT NULL THEN
        SELECT s.id INTO v_dup_sub_id
        FROM submissions s
        WHERE s.task_id = p_task_id
          AND s.proof_hash = v_clean_hash
          AND s.user_id != p_user_id
          AND s.status IN ('pending', 'approved')
        LIMIT 1;

        IF FOUND THEN
            INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
            VALUES (
                p_user_id,
                'user',
                'duplicate_screenshot_blocked',
                'task',
                p_task_id::text,
                jsonb_build_object(
                    'existing_submission_id', v_dup_sub_id,
                    'proof_hash_prefix', LEFT(v_clean_hash, 16)
                )
            );

            RETURN jsonb_build_object(
                'success', false,
                'error', 'This screenshot has already been submitted for this task. Please upload your own original proof.',
                'code', 'DUPLICATE_SCREENSHOT_PROOF'
            );
        END IF;

        SELECT s.user_id INTO v_cross_user_id
        FROM submissions s
        WHERE s.proof_hash = v_clean_hash
          AND s.user_id != p_user_id
        LIMIT 1;

        IF FOUND THEN
            INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
            VALUES (
                p_user_id,
                'user',
                'suspicious_cross_task_screenshot_reuse',
                'task',
                p_task_id::text,
                jsonb_build_object(
                    'prior_user_id', v_cross_user_id,
                    'proof_hash_prefix', LEFT(v_clean_hash, 16)
                )
            );
        END IF;
    END IF;

    SELECT * INTO v_task FROM tasks WHERE id = p_task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Task not found.', 'code', 'TASK_NOT_FOUND');
    END IF;

    IF v_task.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'error', 'This task is currently paused or completed.', 'code', 'TASK_NOT_ACTIVE');
    END IF;

    SELECT * INTO v_existing
    FROM submissions
    WHERE task_id = p_task_id AND user_id = p_user_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing.status IN ('pending', 'approved') THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', format('You have already submitted proof for this task (Status: %s).', v_existing.status),
                'code', 'DUPLICATE_SUBMISSION'
            );
        END IF;

        v_next_attempt := COALESCE(v_existing.attempt_count, 1) + 1;
        IF v_next_attempt > 3 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'Maximum of 3 proof submission attempts reached for this task.',
                'code', 'MAX_RESUBMISSIONS_REACHED'
            );
        END IF;
        v_old_proof_text := v_existing.proof_text;
    END IF;

    IF COALESCE(v_task.current_completions, 0) + COALESCE(v_task.pending_completions, 0) >= COALESCE(v_task.max_completions, 100) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'All available slots for this task have been filled.',
            'code', 'TASK_QUOTA_FULL'
        );
    END IF;

    IF v_existing.id IS NOT NULL THEN
        UPDATE submissions
        SET proof_text = p_proof_text,
            proof_hash = v_clean_hash,
            submitted_username = COALESCE(v_clean_username, submitted_username),
            status = 'pending',
            admin_comment = NULL,
            reviewed_by = NULL,
            reviewed_at = NULL,
            submitted_at = v_submitted_at,
            attempt_count = v_next_attempt
        WHERE id = v_existing.id
        RETURNING id INTO v_sub_id;
    ELSE
        INSERT INTO submissions (
            task_id, user_id, proof_text, proof_hash, submitted_username, attempt_count, status, submitted_at
        ) VALUES (
            p_task_id, p_user_id, p_proof_text, v_clean_hash, v_clean_username, 1, 'pending', v_submitted_at
        )
        RETURNING id INTO v_sub_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'submission_id', v_sub_id,
        'task_title', v_task.title,
        'status', 'pending',
        'attempt_count', v_next_attempt,
        'replaced_proof_text', v_old_proof_text,
        'submitted_at', v_submitted_at,
        'cross_task_flagged', v_cross_user_id IS NOT NULL
    );
EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
    IF v_constraint_name = 'idx_submissions_task_proof_hash_unique' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'This screenshot has already been submitted for this task. Please upload your own original proof.',
            'code', 'DUPLICATE_SCREENSHOT_PROOF'
        );
    END IF;
    RETURN jsonb_build_object(
        'success', false,
        'error', 'You have already submitted proof for this task.',
        'code', 'DUPLICATE_SUBMISSION'
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_task_atomic(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_task_atomic(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;

-- 6. Consistently block both 'suspended' and 'under_review' in complete_auto_telegram_task_atomic
CREATE OR REPLACE FUNCTION public.complete_auto_telegram_task_atomic(
    p_user_id UUID,
    p_task_id UUID,
    p_chat_id TEXT,
    p_member_status TEXT DEFAULT 'member'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user public.users%ROWTYPE;
    v_task public.tasks%ROWTYPE;
    v_existing public.submissions%ROWTYPE;
    v_sub_id UUID;
    v_now TIMESTAMPTZ := NOW();
    v_credit_res JSONB;
    v_next_attempt INTEGER := 1;
BEGIN
    SELECT * INTO v_user FROM public.users WHERE id = p_user_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;
    IF v_user.status IN ('suspended', 'under_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
    END IF;

    SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Task not found.', 'code', 'TASK_NOT_FOUND');
    END IF;

    IF v_task.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'error', 'This task is currently paused or completed.', 'code', 'TASK_NOT_ACTIVE');
    END IF;

    IF COALESCE(v_task.verification_type, 'manual_screenshot') != 'auto_telegram_join' THEN
        RETURN jsonb_build_object('success', false, 'error', 'This task requires manual proof submission.', 'code', 'INVALID_VERIFICATION_TYPE');
    END IF;

    SELECT * INTO v_existing
    FROM public.submissions
    WHERE task_id = p_task_id AND user_id = p_user_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing.status IN ('pending', 'approved') THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', format('You have already completed or submitted this task (Status: %s).', v_existing.status),
                'code', 'DUPLICATE_SUBMISSION'
            );
        END IF;

        v_next_attempt := COALESCE(v_existing.attempt_count, 1) + 1;
        IF v_next_attempt > 3 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'Maximum verification attempts (3) reached for this task.',
                'code', 'MAX_RESUBMISSIONS_REACHED'
            );
        END IF;
    END IF;

    IF COALESCE(v_task.current_completions, 0) + COALESCE(v_task.pending_completions, 0) >= COALESCE(v_task.max_completions, 100) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'All available slots for this task have been filled.',
            'code', 'TASK_QUOTA_FULL'
        );
    END IF;

    IF v_existing.id IS NOT NULL THEN
        UPDATE public.submissions
        SET proof_text = format('auto_telegram_join:%s:%s', LEFT(COALESCE(p_chat_id, ''), 120), LEFT(COALESCE(p_member_status, 'member'), 32)),
            status = 'approved',
            admin_comment = 'Auto-verified via Telegram Bot getChatMember',
            submitted_at = v_now,
            reviewed_at = v_now,
            attempt_count = v_next_attempt
        WHERE id = v_existing.id
        RETURNING id INTO v_sub_id;
    ELSE
        INSERT INTO public.submissions (
            task_id, user_id, proof_text, status, admin_comment, submitted_at, reviewed_at, attempt_count
        ) VALUES (
            p_task_id,
            p_user_id,
            format('auto_telegram_join:%s:%s', LEFT(COALESCE(p_chat_id, ''), 120), LEFT(COALESCE(p_member_status, 'member'), 32)),
            'approved',
            'Auto-verified via Telegram Bot getChatMember',
            v_now,
            v_now,
            1
        )
        RETURNING id INTO v_sub_id;
    END IF;

    UPDATE public.tasks
    SET current_completions = COALESCE(current_completions, 0) + 1,
        status = CASE
            WHEN COALESCE(current_completions, 0) + 1 >= COALESCE(max_completions, 100) THEN 'completed'
            ELSE status
        END
    WHERE id = p_task_id;

    SELECT public.atomic_wallet_credit(
        p_user_id,
        v_task.reward,
        'task_reward',
        format('sub_%s', v_sub_id),
        v_sub_id::text,
        format('Instant task completed: %s', v_task.title)
    ) INTO v_credit_res;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_user_id,
        'user',
        'task_auto_verified',
        'submission',
        v_sub_id::text,
        jsonb_build_object(
            'task_id', p_task_id,
            'chat_id', p_chat_id,
            'member_status', p_member_status,
            'reward', v_task.reward,
            'attempt_count', v_next_attempt
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'submission_id', v_sub_id,
        'task_title', v_task.title,
        'reward', v_task.reward,
        'wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, v_user.wallet_balance + v_task.reward),
        'status', 'approved',
        'auto_verified', true,
        'attempt_count', v_next_attempt,
        'submitted_at', v_now
    );
EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object(
        'success', false,
        'error', 'You have already completed this task.',
        'code', 'DUPLICATE_SUBMISSION'
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_auto_telegram_task_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_auto_telegram_task_atomic(UUID, UUID, TEXT, TEXT) TO service_role;
