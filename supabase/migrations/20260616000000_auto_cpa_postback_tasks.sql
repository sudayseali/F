-- ============================================================================
-- PAYVORA: AUTO-VERIFIED CPA POSTBACK MICRO-TASKS (`auto_cpa_postback`)
-- Migration: 20260616000000_auto_cpa_postback_tasks.sql
-- ============================================================================
-- Safely adds `auto_cpa_postback` task verification alongside existing
-- `manual_screenshot` and `auto_telegram_join` modes with ZERO impact on
-- social/screenshot tasks:
--   1. Extends `tasks_verification_type_check` to include 'auto_cpa_postback'
--   2. Adds optional `cpa_network TEXT` column to `public.tasks`
--   3. Creates `public.task_cpa_clicks` for opaque click attribution (`pvt_...`)
--   4. Adds `complete_auto_cpa_task_atomic()` (service_role only) which
--      verifies click attribution, prevents duplicates & replay, credits
--      the advertised `tasks.reward` + referrer commission atomically, and logs
--      expected network payout vs user reward for margin visibility.
-- ============================================================================

-- 1. Extend public.tasks safely
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS cpa_network TEXT;

DO $$
BEGIN
  ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_verification_type_check;
  ALTER TABLE public.tasks
    ADD CONSTRAINT tasks_verification_type_check
    CHECK (verification_type IN ('manual_screenshot', 'auto_telegram_join', 'auto_cpa_postback'));
END $$;

-- 2. Create opaque CPA Task click attribution table
CREATE TABLE IF NOT EXISTS public.task_cpa_clicks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opaque_click_id TEXT UNIQUE NOT NULL,
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  telegram_id BIGINT,
  cpa_network TEXT NOT NULL DEFAULT 'cpa',
  ip_hash TEXT,
  status TEXT NOT NULL DEFAULT 'clicked' CHECK (status IN ('clicked', 'credited', 'expired')),
  credited_submission_id UUID,
  external_transaction_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  credited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_task_cpa_clicks_task_user
  ON public.task_cpa_clicks (task_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_cpa_clicks_tg_task
  ON public.task_cpa_clicks (telegram_id, task_id, created_at DESC)
  WHERE telegram_id IS NOT NULL;

ALTER TABLE public.task_cpa_clicks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own CPA task clicks" ON public.task_cpa_clicks;
CREATE POLICY "Users can view own CPA task clicks"
  ON public.task_cpa_clicks
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. Atomic RPC for S2S CPA Postback Task Completion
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

  -- 7. Credit advertised `tasks.reward` (never raw network payout) atomically + referral commission
  SELECT public.atomic_wallet_credit(
    v_click.user_id,
    v_task.reward,
    'task_reward',
    format('cpa_task_%s_%s', v_task.id, v_click.user_id),
    v_clean_tx,
    format('CPA Task completed: %s', v_task.title)
  ) INTO v_credit_res;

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
