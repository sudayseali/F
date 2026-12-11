-- ============================================================================
-- PAYVORA: INCLUDE task_target_url IN get_my_task_submissions()
-- Migration: 20260613000000_task_target_url_in_submissions_rpc.sql
-- ============================================================================
-- Allows the Mini App's Pending, Completed, and Declined task tabs to detect
-- task platforms (e.g. YouTube, Telegram, Instagram) directly from target_url
-- as well as task_category, even after a campaign completes or pauses.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_my_task_submissions();
CREATE FUNCTION public.get_my_task_submissions()
RETURNS TABLE (
    submission_id UUID,
    task_id UUID,
    task_title TEXT,
    task_category TEXT,
    task_target_url TEXT,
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
        t.target_url AS task_target_url,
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
