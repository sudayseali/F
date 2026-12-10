-- ============================================================================
-- PAYVORA: CONCURRENCY, INDEXING, TRIGGER-MAINTAINED COUNTERS & SHORT LOCKS
-- Migration: 20260611000000_concurrency_performance_and_safe_locks.sql
-- ============================================================================
-- Zero-Security-Tradeoff High-Concurrency Optimizations:
--   1. Maintains exact `tasks.pending_completions` counter via transactional
--      AFTER INSERT / UPDATE / DELETE trigger on `public.submissions`, eliminating
--      expensive `LEFT JOIN LATERAL (SELECT COUNT(*) ...)` scans on every task load.
--   2. Optimizes `submit_task_atomic()` & `complete_auto_telegram_task_atomic()`
--      to run pre-flight read checks BEFORE acquiring row-level `FOR UPDATE` locks,
--      keeping strict atomicity, duplicate proof blocking & quota enforcement while
--      cutting lock-hold contention under concurrent surges.
--   3. Adds targeted partial & composite indexes for hot user queries.
--   4. Adds opportunistic batch cleanup of expired rows inside
--      `check_distributed_rate_limit()` to prevent table bloat.
--   5. Adds `get_my_dashboard_summary()` so Dashboard fetches exact counts +
--      daily claim state without downloading all historical submission rows.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TARGETED PARTIAL & COMPOSITE INDEXES FOR HOT PATHS
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_submissions_task_pending
    ON public.submissions(task_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_submissions_user_status
    ON public.submissions(user_id, status);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
    ON public.user_notifications(user_id, created_at DESC)
    WHERE is_read = false;

CREATE INDEX IF NOT EXISTS idx_offers_active_featured
    ON public.offers(is_active, is_featured DESC, user_reward DESC)
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_withdrawals_user_req
    ON public.withdrawals(user_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_offer_user_status_user_offer
    ON public.offer_user_status(user_id, offer_id);

-- ----------------------------------------------------------------------------
-- 2. TRANSACTIONALLY EXACT `tasks.pending_completions` COUNTER & TRIGGER
-- ----------------------------------------------------------------------------
ALTER TABLE public.tasks
    ADD COLUMN IF NOT EXISTS pending_completions INTEGER NOT NULL DEFAULT 0;

-- Backfill accurate pending submission counts for all existing tasks
UPDATE public.tasks t
SET pending_completions = COALESCE((
    SELECT COUNT(*)::INTEGER
    FROM public.submissions s
    WHERE s.task_id = t.id
      AND s.status = 'pending'
), 0);

CREATE OR REPLACE FUNCTION public.sync_task_pending_completions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_delta INTEGER := 0;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'pending' THEN
            UPDATE public.tasks
            SET pending_completions = GREATEST(0, COALESCE(pending_completions, 0) + 1)
            WHERE id = NEW.task_id;
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.status = 'pending' THEN
            UPDATE public.tasks
            SET pending_completions = GREATEST(0, COALESCE(pending_completions, 0) - 1)
            WHERE id = OLD.task_id;
        END IF;
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.task_id IS NOT DISTINCT FROM NEW.task_id THEN
            v_delta :=
                (CASE WHEN NEW.status = 'pending' THEN 1 ELSE 0 END)
                - (CASE WHEN OLD.status = 'pending' THEN 1 ELSE 0 END);
            IF v_delta != 0 THEN
                UPDATE public.tasks
                SET pending_completions = GREATEST(0, COALESCE(pending_completions, 0) + v_delta)
                WHERE id = NEW.task_id;
            END IF;
        ELSE
            IF OLD.status = 'pending' THEN
                UPDATE public.tasks
                SET pending_completions = GREATEST(0, COALESCE(pending_completions, 0) - 1)
                WHERE id = OLD.task_id;
            END IF;
            IF NEW.status = 'pending' THEN
                UPDATE public.tasks
                SET pending_completions = GREATEST(0, COALESCE(pending_completions, 0) + 1)
                WHERE id = NEW.task_id;
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_task_pending_completions ON public.submissions;
CREATE TRIGGER trg_sync_task_pending_completions
    AFTER INSERT OR UPDATE OR DELETE ON public.submissions
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_task_pending_completions();

-- ----------------------------------------------------------------------------
-- 3. FAST SLOT-AWARE TASK DISCOVERY RPCs (NO LATERAL COUNT(*) SCAN)
-- ----------------------------------------------------------------------------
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
        COALESCE(t.pending_completions, 0)::INTEGER AS pending_submissions,
        GREATEST(
            0,
            COALESCE(t.max_completions, 100)
            - COALESCE(t.current_completions, 0)
            - COALESCE(t.pending_completions, 0)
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
    WHERE t.status = 'active'
      AND (
          COALESCE(t.max_completions, 100)
          - COALESCE(t.current_completions, 0)
          - COALESCE(t.pending_completions, 0)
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
        COALESCE(t.pending_completions, 0)::INTEGER AS pending_submissions,
        GREATEST(
            0,
            COALESCE(t.max_completions, 100)
            - COALESCE(t.current_completions, 0)
            - COALESCE(t.pending_completions, 0)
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

-- ----------------------------------------------------------------------------
-- 4. SHORT-LOCK ATOMIC TASK SUBMISSION & AUTO-TELEGRAM VERIFICATION RPCs
--    Runs read-only user/submission/hash checks BEFORE locking `tasks FOR UPDATE`
--    and uses O(1) `pending_completions` instead of scanning `submissions`.
-- ----------------------------------------------------------------------------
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
    -- Pre-flight 1: User status verification (no lock needed)
    SELECT * INTO v_user FROM users WHERE id = p_user_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;
    IF v_user.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is suspended.', 'code', 'ACCOUNT_SUSPENDED');
    END IF;

    -- Pre-flight 2: Lockless check on existing user submission & duplicate proof hash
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

    -- Critical Section: Acquire row lock ONLY for final atomic quota check & write
    SELECT * INTO v_task FROM tasks WHERE id = p_task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Task not found.', 'code', 'TASK_NOT_FOUND');
    END IF;

    IF v_task.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'error', 'This task is currently paused or completed.', 'code', 'TASK_NOT_ACTIVE');
    END IF;

    -- Re-verify user submission under lock to prevent concurrent double-submit/resubmit races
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

    -- O(1) exact slot capacity check using trigger-maintained `pending_completions`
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
    IF v_user.status = 'suspended' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is suspended.', 'code', 'ACCOUNT_SUSPENDED');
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

-- ----------------------------------------------------------------------------
-- 5. SELF-PRUNING DISTRIBUTED RATE LIMIT RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_distributed_rate_limit(
    p_key TEXT,
    p_max_requests INTEGER,
    p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_count INTEGER;
    v_start TIMESTAMPTZ;
    v_now TIMESTAMPTZ := NOW();
    v_window INTERVAL := (GREATEST(1, COALESCE(p_window_seconds, 60)) || ' seconds')::INTERVAL;
BEGIN
    -- Opportunistic bounded batch cleanup (~1% of calls) so expired keys never bloat the table
    IF random() < 0.01 THEN
        DELETE FROM public.rate_limits
        WHERE ctid IN (
            SELECT ctid
            FROM public.rate_limits
            WHERE window_start < v_now - INTERVAL '30 minutes'
            LIMIT 100
        );
    END IF;

    INSERT INTO public.rate_limits (key, count, window_start)
    VALUES (p_key, 1, v_now)
    ON CONFLICT (key) DO UPDATE
    SET count = CASE
            WHEN rate_limits.window_start + v_window < EXCLUDED.window_start THEN 1
            ELSE rate_limits.count + 1
        END,
        window_start = CASE
            WHEN rate_limits.window_start + v_window < EXCLUDED.window_start THEN EXCLUDED.window_start
            ELSE rate_limits.window_start
        END
    RETURNING count, window_start INTO v_count, v_start;

    IF v_count > p_max_requests THEN
        RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'count', v_count);
    ELSE
        RETURN jsonb_build_object('allowed', true, 'remaining', GREATEST(0, p_max_requests - v_count), 'count', v_count);
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_distributed_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_distributed_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. LIGHTWEIGHT DASHBOARD SUMMARY RPC (REPLACES FULL SUBMISSIONS SCAN)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_dashboard_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_last_claim TIMESTAMPTZ;
    v_completed INTEGER := 0;
    v_pending INTEGER := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('completed_count', 0, 'pending_count', 0, 'last_daily_claim_at', NULL);
    END IF;

    SELECT u.last_daily_claim_at INTO v_last_claim
    FROM public.users u
    WHERE u.id = v_uid
      AND u.status != 'suspended';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('completed_count', 0, 'pending_count', 0, 'last_daily_claim_at', NULL);
    END IF;

    SELECT
        COUNT(*) FILTER (WHERE s.status = 'approved')::INTEGER,
        COUNT(*) FILTER (WHERE s.status = 'pending')::INTEGER
    INTO v_completed, v_pending
    FROM public.submissions s
    WHERE s.user_id = v_uid;

    RETURN jsonb_build_object(
        'completed_count', COALESCE(v_completed, 0),
        'pending_count', COALESCE(v_pending, 0),
        'last_daily_claim_at', v_last_claim
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_dashboard_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_dashboard_summary() TO authenticated, service_role;
