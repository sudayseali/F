-- Migration: Optional Proof Comment (up to 500 chars) + Up to 3 Proof Screenshots
-- Preserves full backward compatibility with proof_text, proof_hash, and submitted_username.
-- Advertiser task creation is intentionally unchanged (no required screenshot count setting).

-- 1. Add nullable JSONB column to store all uploaded screenshots (1..3 items: [{ path, hash }])
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS proof_files JSONB DEFAULT NULL;

-- 2. Replace 5-arg submit_task_atomic with 6-arg version (p_proof_files DEFAULT NULL)
--    so existing 5-arg callers remain unambiguous and working.
DROP FUNCTION IF EXISTS public.submit_task_atomic(UUID, UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.submit_task_atomic(
    p_user_id UUID,
    p_task_id UUID,
    p_proof_text TEXT,
    p_proof_hash TEXT DEFAULT NULL,
    p_submitted_username TEXT DEFAULT NULL,
    p_proof_files JSONB DEFAULT NULL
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
    -- Widened from 64 -> 500 chars so submitted_username cleanly stores optional Proof Comment/Report
    v_clean_comment TEXT := NULLIF(LEFT(trim(COALESCE(p_submitted_username, '')), 500), '');
    v_proof_files JSONB := NULL;
    v_all_hashes TEXT[] := ARRAY[]::TEXT[];
    v_item JSONB;
    v_item_path TEXT;
    v_item_hash TEXT;
    v_constraint_name TEXT;
    v_next_attempt INTEGER := 1;
    v_old_proof_text TEXT := NULL;
    v_old_proof_files JSONB := NULL;
BEGIN
    SELECT * INTO v_user FROM users WHERE id = p_user_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found.', 'code', 'USER_NOT_FOUND');
    END IF;
    IF v_user.status IN ('suspended', 'under_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is restricted.', 'code', 'ACCOUNT_SUSPENDED');
    END IF;

    -- Build normalized proof_files array (max 3 entries) and collect all SHA-256 hashes
    IF p_proof_files IS NOT NULL AND jsonb_typeof(p_proof_files) = 'array' AND jsonb_array_length(p_proof_files) > 0 THEN
        v_proof_files := '[]'::jsonb;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_proof_files) LIMIT 3
        LOOP
            v_item_path := NULLIF(trim(COALESCE(v_item->>'path', '')), '');
            v_item_hash := NULLIF(lower(trim(COALESCE(v_item->>'hash', ''))), '');
            IF v_item_path IS NOT NULL THEN
                v_proof_files := v_proof_files || jsonb_build_array(
                    jsonb_build_object('path', v_item_path, 'hash', v_item_hash)
                );
                IF v_item_hash IS NOT NULL THEN
                    v_all_hashes := array_append(v_all_hashes, v_item_hash);
                END IF;
            END IF;
        END LOOP;
        IF jsonb_array_length(v_proof_files) = 0 THEN
            v_proof_files := NULL;
        END IF;
    END IF;

    IF v_clean_hash IS NOT NULL AND NOT (v_clean_hash = ANY(v_all_hashes)) THEN
        v_all_hashes := array_append(v_all_hashes, v_clean_hash);
    END IF;

    -- Pre-check duplicate submission before heavy work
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

    -- Enforce duplicate screenshot protection across ALL submitted screenshots (1..3)
    IF array_length(v_all_hashes, 1) > 0 THEN
        SELECT s.id INTO v_dup_sub_id
        FROM submissions s
        WHERE s.task_id = p_task_id
          AND s.user_id != p_user_id
          AND s.status IN ('pending', 'approved')
          AND (
              s.proof_hash = ANY(v_all_hashes)
              OR (
                  s.proof_files IS NOT NULL
                  AND jsonb_typeof(s.proof_files) = 'array'
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(s.proof_files) AS pf
                      WHERE lower(COALESCE(pf->>'hash', '')) = ANY(v_all_hashes)
                  )
              )
          )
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
                    'proof_hash_prefix', LEFT(v_all_hashes[1], 16)
                )
            );

            RETURN jsonb_build_object(
                'success', false,
                'error', 'One of these screenshots has already been submitted for this task. Please upload your own original proof.',
                'code', 'DUPLICATE_SCREENSHOT_PROOF'
            );
        END IF;

        SELECT s.user_id INTO v_cross_user_id
        FROM submissions s
        WHERE s.user_id != p_user_id
          AND (
              s.proof_hash = ANY(v_all_hashes)
              OR (
                  s.proof_files IS NOT NULL
                  AND jsonb_typeof(s.proof_files) = 'array'
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(s.proof_files) AS pf
                      WHERE lower(COALESCE(pf->>'hash', '')) = ANY(v_all_hashes)
                  )
              )
          )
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
                    'proof_hash_prefix', LEFT(v_all_hashes[1], 16)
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
        v_old_proof_files := v_existing.proof_files;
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
            proof_files = v_proof_files,
            submitted_username = v_clean_comment,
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
            task_id, user_id, proof_text, proof_hash, proof_files, submitted_username, attempt_count, status, submitted_at
        ) VALUES (
            p_task_id, p_user_id, p_proof_text, v_clean_hash, v_proof_files, v_clean_comment, 1, 'pending', v_submitted_at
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
        'replaced_proof_files', v_old_proof_files,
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

REVOKE EXECUTE ON FUNCTION public.submit_task_atomic(UUID, UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_task_atomic(UUID, UUID, TEXT, TEXT, TEXT, JSONB) TO service_role;
