-- ============================================================================
-- PAYVORA: MICRO-TASK $0.001 MINIMUM REWARD & 4-DECIMAL LEDGER PRECISION
-- Migration: 20260526000000_micro_task_reward_precision_0001.sql
-- ============================================================================
-- Upgrades tasks, wallets, ledger transactions, referral commissions,
-- notifications, and financial RPCs from 2 decimal places (NUMERIC(..., 2))
-- to 4 decimal places (NUMERIC(..., 4)) so micro-task rewards down to $0.001
-- and their 10% referral commissions ($0.0001) are never rounded or truncated.
-- Minimum withdrawal payout ($1.00) remains strictly enforced.
-- ============================================================================

-- 1. Upgrade column scales cleanly (safe when no dependent views exist)
ALTER TABLE public.tasks
  ALTER COLUMN reward TYPE NUMERIC(12, 4);

DO $$
DECLARE
  v_con TEXT;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.tasks'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%reward%'
  LOOP
    EXECUTE format('ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS %I', v_con);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM public.tasks WHERE reward < 0.001) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_reward_min_0001_check CHECK (reward >= 0.001);
  ELSE
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_reward_positive_check CHECK (reward > 0);
  END IF;
END $$;

ALTER TABLE public.users
  ALTER COLUMN wallet_balance TYPE NUMERIC(14, 4),
  ALTER COLUMN total_earned TYPE NUMERIC(14, 4),
  ALTER COLUMN total_withdrawn TYPE NUMERIC(14, 4);

ALTER TABLE public.transactions
  ALTER COLUMN amount TYPE NUMERIC(14, 4),
  ALTER COLUMN balance_before TYPE NUMERIC(14, 4),
  ALTER COLUMN balance_after TYPE NUMERIC(14, 4);

ALTER TABLE public.referrals
  ALTER COLUMN total_commission_earned TYPE NUMERIC(14, 4);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_notifications'
  ) THEN
    ALTER TABLE public.user_notifications
      ALTER COLUMN amount TYPE NUMERIC(14, 4);
  END IF;
END $$;

-- 2. Recreate table-returning task & referral RPCs with NUMERIC(12,4) / NUMERIC(14,4)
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
    created_at TIMESTAMPTZ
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
        t.created_at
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
    created_at TIMESTAMPTZ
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
        t.created_at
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

DROP FUNCTION IF EXISTS public.get_my_task_submissions();
CREATE FUNCTION public.get_my_task_submissions()
RETURNS TABLE (
    submission_id UUID,
    task_id UUID,
    task_title TEXT,
    task_category TEXT,
    task_reward NUMERIC(12, 4),
    task_status TEXT,
    submission_status TEXT,
    earned_amount NUMERIC(14, 4),
    admin_comment TEXT,
    submitted_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    attempt_count INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = v_uid AND u.status != 'suspended'
    ) THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        s.id AS submission_id,
        s.task_id,
        COALESCE(t.title, 'Micro-Task') AS task_title,
        COALESCE(t.category, 'Other') AS task_category,
        COALESCE(t.reward, 0.0000)::NUMERIC(12, 4) AS task_reward,
        COALESCE(t.status, 'completed') AS task_status,
        s.status AS submission_status,
        CASE
            WHEN s.status = 'approved' THEN
                COALESCE(
                    (
                        SELECT tx.amount
                        FROM public.transactions tx
                        WHERE tx.user_id = v_uid
                          AND tx.type = 'task_reward'
                          AND (
                              tx.idempotency_key = format('sub_%s', s.id)
                              OR tx.reference_id = s.id::text
                          )
                        ORDER BY tx.created_at DESC
                        LIMIT 1
                    ),
                    t.reward,
                    0.0000
                )::NUMERIC(14, 4)
            ELSE 0.0000::NUMERIC(14, 4)
        END AS earned_amount,
        s.admin_comment,
        s.submitted_at,
        s.reviewed_at,
        COALESCE(s.attempt_count, 1)::INTEGER AS attempt_count
    FROM public.submissions s
    LEFT JOIN public.tasks t ON t.id = s.task_id
    WHERE s.user_id = v_uid
    ORDER BY s.submitted_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_task_submissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_task_submissions() TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_my_referrals();
CREATE FUNCTION public.get_my_referrals()
RETURNS TABLE (
    id UUID,
    referrer_id UUID,
    referred_user_id UUID,
    total_commission_earned NUMERIC(14, 4),
    created_at TIMESTAMPTZ,
    referred_first_name TEXT,
    referred_username TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.status != 'suspended') THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        r.id,
        r.referrer_id,
        r.referred_user_id,
        r.total_commission_earned::NUMERIC(14, 4),
        r.created_at,
        u.first_name AS referred_first_name,
        u.username AS referred_username
    FROM public.referrals r
    JOIN public.users u ON u.id = r.referred_user_id
    WHERE r.referrer_id = v_uid
    ORDER BY r.created_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_referrals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_referrals() TO authenticated, service_role;

-- 3. Update atomic_wallet_credit & ledger RPCs to preserve 4 decimal places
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

    -- 10% Lifetime Referral Commission rounded to 4 decimals ($0.001 task -> $0.0001 bonus)
    IF p_type IN ('task_reward', 'survey_reward', 'offer_reward') AND p_amount > 0 THEN
        SELECT referrer_id INTO v_referrer_id FROM referrals WHERE referred_user_id = p_user_id;
        IF v_referrer_id IS NOT NULL AND v_referrer_id != p_user_id THEN
            v_commission := ROUND(p_amount * 0.10, 4);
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
                        p_idempotency_key, '10% referral bonus from invitee activity'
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

CREATE OR REPLACE FUNCTION public.handle_offer_chargeback(
    p_user_id UUID,
    p_provider TEXT,
    p_external_tx_id TEXT,
    p_amount NUMERIC(14, 4)
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_rev_key TEXT := format('rev_%s_%s', p_provider, p_external_tx_id);
    v_orig_key TEXT := format('%s_%s', p_provider, p_external_tx_id);
    v_deduct NUMERIC(14, 4);
    v_new_balance NUMERIC(14, 4);
BEGIN
    SELECT * INTO v_user FROM users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.');
    END IF;

    IF EXISTS (SELECT 1 FROM transactions WHERE idempotency_key = v_rev_key) THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'deducted', 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM transactions WHERE idempotency_key = v_orig_key) THEN
        RETURN jsonb_build_object('success', true, 'already_processed', false, 'deducted', 0, 'note', 'No prior credit found');
    END IF;

    v_deduct := LEAST(GREATEST(v_user.wallet_balance, 0.0000), GREATEST(COALESCE(p_amount, 0.0000), 0.0000));
    v_new_balance := GREATEST(0.0000, v_user.wallet_balance - v_deduct);

    IF v_deduct > 0 THEN
        UPDATE users
        SET wallet_balance = v_new_balance
        WHERE id = p_user_id;
    END IF;

    INSERT INTO transactions (
        user_id, amount, type, status, balance_before, balance_after,
        idempotency_key, reference_id, description
    ) VALUES (
        p_user_id, -v_deduct, 'manual_adjustment', 'reversed',
        v_user.wallet_balance, v_new_balance, v_rev_key,
        p_external_tx_id, format('%s Chargeback Reversal (Tx: %s)', UPPER(p_provider), p_external_tx_id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    UPDATE offerwall_logs
    SET status = 'reversed'
    WHERE provider = p_provider AND external_transaction_id = p_external_tx_id;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'deducted', v_deduct,
        'wallet_balance', v_new_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_offer_chargeback(UUID, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_offer_chargeback(UUID, TEXT, TEXT, NUMERIC) TO service_role;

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
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
    IF v_jwt_role != 'service_role' AND auth.uid() IS DISTINCT FROM user_id_param THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Cannot initiate withdrawal for another user.');
    END IF;

    IF amount_param < 1.00 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Minimum withdrawal amount is $1.00');
    END IF;

    IF amount_param > 5000.00 THEN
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
    v_reward NUMERIC(12, 4) := 0.0500; -- $0.05 = 50 Points
    v_new_balance NUMERIC(14, 4);
    v_idempotency_key TEXT;
    v_hours_since_last NUMERIC;
BEGIN
    IF auth.uid() IS NOT NULL AND auth.uid() != p_user_id THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Identity mismatch.');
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
        v_idempotency_key, 'daily_checkin', 'Daily Check-In Reward (+50 PTS)'
    );

    INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (p_user_id, 'user', 'daily_reward_claimed', 'wallet', p_user_id::text,
            jsonb_build_object('amount', v_reward, 'points', 50));

    RETURN jsonb_build_object(
        'success', true,
        'reward_amount', v_reward,
        'points', 50,
        'new_balance', v_new_balance,
        'claimed_at', NOW()
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_daily_reward(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_reward(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.get_user_task_stats(
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_completed INTEGER := 0;
    v_pending INTEGER := 0;
    v_total_earned NUMERIC(14, 4) := 0.0000;
    v_balance NUMERIC(14, 4) := 0.0000;
BEGIN
    IF auth.uid() IS NOT NULL AND auth.uid() != p_user_id THEN
        IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active') THEN
            RETURN jsonb_build_object('error', 'Unauthorized: Cross-user access denied.');
        END IF;
    END IF;

    SELECT
        COALESCE(wallet_balance, 0.0000),
        COALESCE(total_earned, 0.0000)
    INTO v_balance, v_total_earned
    FROM users
    WHERE id = p_user_id;

    SELECT COUNT(*) INTO v_completed
    FROM submissions
    WHERE user_id = p_user_id AND status = 'approved';

    SELECT COUNT(*) INTO v_pending
    FROM submissions
    WHERE user_id = p_user_id AND status = 'pending';

    RETURN jsonb_build_object(
        'completed_tasks', v_completed,
        'pending_tasks', v_pending,
        'total_earned', v_total_earned,
        'wallet_balance', v_balance
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_withdrawal(
    p_admin_id UUID,
    p_withdrawal_id UUID,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_withdrawal withdrawals%ROWTYPE;
    v_user users%ROWTYPE;
    v_new_balance NUMERIC(14, 4);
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
        RETURN jsonb_build_object('success', false, 'error', 'Only pending withdrawals can be rejected.');
    END IF;

    UPDATE withdrawals
    SET status = 'rejected',
        admin_note = p_reason,
        reviewed_by = p_admin_id,
        reviewed_at = NOW()
    WHERE id = p_withdrawal_id;

    SELECT * INTO v_user FROM users WHERE id = v_withdrawal.user_id FOR UPDATE;
    v_new_balance := v_user.wallet_balance + v_withdrawal.amount;

    UPDATE users
    SET wallet_balance = v_new_balance
    WHERE id = v_withdrawal.user_id;

    INSERT INTO transactions (
        user_id, amount, type, status, balance_before, balance_after, reference_id, description
    ) VALUES (
        v_withdrawal.user_id, v_withdrawal.amount, 'withdrawal_refund', 'completed',
        v_user.wallet_balance, v_new_balance, p_withdrawal_id::text,
        format('Withdrawal refund: %s', COALESCE(p_reason, 'Rejected by administration'))
    );

    UPDATE transactions
    SET status = 'reversed'
    WHERE reference_id = p_withdrawal_id::text AND type = 'withdrawal_request';

    INSERT INTO audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (p_admin_id, 'admin', 'withdrawal_rejected', 'withdrawal', p_withdrawal_id::text,
            jsonb_build_object('amount', v_withdrawal.amount, 'reason', p_reason));

    RETURN jsonb_build_object('success', true, 'status', 'rejected', 'refunded_balance', v_new_balance);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reject_withdrawal(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_withdrawal(UUID, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_aggregates()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_total_users BIGINT := 0;
    v_active_tasks BIGINT := 0;
    v_pending_withdrawals BIGINT := 0;
    v_pending_submissions BIGINT := 0;
    v_total_balance NUMERIC(14, 4) := 0.0000;
    v_total_earned NUMERIC(14, 4) := 0.0000;
    v_total_paid_out NUMERIC(14, 4) := 0.0000;
BEGIN
    SELECT COUNT(*), COALESCE(SUM(wallet_balance), 0.0000), COALESCE(SUM(total_earned), 0.0000)
    INTO v_total_users, v_total_balance, v_total_earned
    FROM public.users;

    SELECT COUNT(*) INTO v_active_tasks
    FROM public.tasks
    WHERE status = 'active';

    SELECT COUNT(*) INTO v_pending_withdrawals
    FROM public.withdrawals
    WHERE status = 'pending';

    SELECT COUNT(*) INTO v_pending_submissions
    FROM public.submissions
    WHERE status = 'pending';

    SELECT COALESCE(SUM(amount), 0.0000) INTO v_total_paid_out
    FROM public.withdrawals
    WHERE status = 'completed';

    RETURN jsonb_build_object(
        'totalUsers', v_total_users,
        'activeTasks', v_active_tasks,
        'pendingWithdrawals', v_pending_withdrawals,
        'pendingSubmissions', v_pending_submissions,
        'totalTreasuryBalance', v_total_balance,
        'totalPlatformEarned', v_total_earned,
        'totalPaidOut', v_total_paid_out
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_aggregates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_aggregates() TO service_role;
