-- ============================================================================
-- PAYVORA: SECURITY AUDIT REMEDIATION & CPA CLICK EXPIRY
-- Migration: 20260617000000_security_audit_remediation.sql
-- ============================================================================
-- Fixes verified security & operational audit findings:
--   1. Revoke active JWT sessions when user status transitions to 'under_review'
--      as well as 'suspended'.
--   2. Harden complete_auto_cpa_task_atomic():
--        - Reject expired clicks (status = 'expired' or created_at > 14 days old)
--        - Verify atomic_wallet_credit returned success=true before marking click credited
--   3. Create telegram_bot_updates idempotency table (service_role only) for worker bot retries.
--   4. Add get_stale_cpa_tasks() helper RPC (service_role only) for dead-offer detection.
-- ============================================================================

-- 1. Revoke sessions on transition into BOTH 'suspended' and 'under_review'
CREATE OR REPLACE FUNCTION public.bump_user_token_version_on_suspend()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.status IN ('suspended', 'under_review')
       AND OLD.status IS DISTINCT FROM NEW.status THEN
        NEW.token_version := GREATEST(1, COALESCE(OLD.token_version, 1) + 1);
    END IF;
    RETURN NEW;
END;
$$;

-- 2. Harden complete_auto_cpa_task_atomic() with click expiry + credit result guard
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
  v_clean_tx TEXT := LEFT(trim(COALESCE(p_external_tx_id, '')), 180);
  v_proof_label TEXT;
BEGIN
  IF trim(COALESCE(p_click_id, '')) = '' OR v_clean_tx = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Click ID and Transaction ID are required.', 'code', 'MISSING_PARAMS');
  END IF;

  -- 1. Lock click row FOR UPDATE to guarantee idempotency across concurrent retries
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

  -- Enforce click expiration (status='expired' or older than 14 days)
  IF v_click.status = 'expired' THEN
    RETURN jsonb_build_object('success', false, 'error', 'CPA task click has expired.', 'code', 'CLICK_EXPIRED');
  END IF;

  IF v_click.created_at < (v_now - INTERVAL '14 days') THEN
    UPDATE public.task_cpa_clicks
    SET status = 'expired'
    WHERE id = v_click.id;
    RETURN jsonb_build_object('success', false, 'error', 'CPA task click has expired.', 'code', 'CLICK_EXPIRED');
  END IF;

  -- 2. Verify user is active
  SELECT * INTO v_user FROM public.users WHERE id = v_click.user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
  END IF;
  IF v_user.status IN ('suspended', 'under_review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'User account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
  END IF;

  -- 3. Lock task row FOR UPDATE & validate mode/quota
  SELECT * INTO v_task FROM public.tasks WHERE id = v_click.task_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task not found.', 'code', 'TASK_NOT_FOUND');
  END IF;

  IF COALESCE(v_task.verification_type, 'manual_screenshot') != 'auto_cpa_postback' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task is not configured for CPA postback verification.', 'code', 'INVALID_VERIFICATION_TYPE');
  END IF;

  -- 4. Check existing submission for (task_id, user_id)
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

  v_proof_label := format('auto_cpa_postback:%s:%s', LEFT(v_clean_network, 32), LEFT(v_clean_tx, 120));

  -- 5. Record immediately approved submission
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

  -- 6. Increment completions & close task when quota reached
  UPDATE public.tasks
  SET current_completions = COALESCE(current_completions, 0) + 1,
      status = CASE
        WHEN COALESCE(current_completions, 0) + 1 >= COALESCE(max_completions, 100) THEN 'completed'
        ELSE status
      END
  WHERE id = v_task.id;

  -- 7. Credit advertised `tasks.reward` atomically + verify result BEFORE committing state
  SELECT public.atomic_wallet_credit(
    v_click.user_id,
    v_task.reward,
    'task_reward',
    format('cpa_task_%s_%s', v_task.id, v_click.user_id),
    v_clean_tx,
    format('CPA Task completed: %s', v_task.title)
  ) INTO v_credit_res;

  IF v_credit_res IS NULL OR NOT COALESCE((v_credit_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'CPA wallet credit failed for click % (response: %)', v_click.opaque_click_id, COALESCE(v_credit_res::text, 'null');
  END IF;

  IF COALESCE((v_credit_res->>'already_processed')::boolean, false) THEN
    -- Ensure click reflects already-processed credit idempotently without re-notifying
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

  -- 8. Mark click credited
  UPDATE public.task_cpa_clicks
  SET status = 'credited',
      credited_submission_id = v_sub_id,
      external_transaction_id = v_clean_tx,
      cpa_network = v_clean_network,
      credited_at = v_now
  WHERE id = v_click.id;

  -- 9. Immutable audit entry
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
      'user_reward_usd', v_task.reward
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
    'payvora_profit_basis', v_credit_res->>'payvora_profit_basis',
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

-- 3. Worker Telegram Bot webhook update_id idempotency guard
CREATE TABLE IF NOT EXISTS public.telegram_bot_updates (
  bot_key TEXT NOT NULL DEFAULT 'worker',
  update_id BIGINT NOT NULL,
  telegram_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bot_key, update_id)
);

CREATE INDEX IF NOT EXISTS idx_telegram_bot_updates_created_at
  ON public.telegram_bot_updates (created_at);

ALTER TABLE public.telegram_bot_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_bot_updates FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.telegram_bot_updates TO service_role;

-- 4. Dead/stale CPA task detector (service_role only)
CREATE OR REPLACE FUNCTION public.get_stale_cpa_tasks(
  p_min_clicks INTEGER DEFAULT 40,
  p_window_hours INTEGER DEFAULT 72
)
RETURNS TABLE (
  task_id UUID,
  title TEXT,
  cpa_network TEXT,
  recent_clicks BIGINT,
  recent_conversions BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    t.id AS task_id,
    t.title,
    t.cpa_network,
    COUNT(c.id) AS recent_clicks,
    COUNT(c.id) FILTER (WHERE c.status = 'credited') AS recent_conversions
  FROM public.tasks t
  JOIN public.task_cpa_clicks c
    ON c.task_id = t.id
   AND c.created_at >= NOW() - make_interval(hours => GREATEST(1, LEAST(720, p_window_hours)))
  WHERE t.verification_type = 'auto_cpa_postback'
    AND t.status = 'active'
  GROUP BY t.id, t.title, t.cpa_network
  HAVING COUNT(c.id) >= GREATEST(5, p_min_clicks)
     AND COUNT(c.id) FILTER (WHERE c.status = 'credited') = 0
  ORDER BY recent_clicks DESC;
$$;

REVOKE EXECUTE ON FUNCTION public.get_stale_cpa_tasks(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_stale_cpa_tasks(INTEGER, INTEGER) TO service_role;
