-- ============================================================================
-- Migration: 20260618000000_task_device_targeting.sql
-- Purpose: Add device targeting (all, android, ios, mobile, desktop) to tasks
--          so Auto CPA Postback (e.g. CPAGrip) and micro-tasks only show and
--          launch on matching user devices.
--          Idempotent & preserves all existing RPC columns, locks, and grants.
-- ============================================================================

-- 1. Add allowed_devices column to public.tasks (default: '{all}')
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS allowed_devices TEXT[] NOT NULL DEFAULT '{all}';

-- Ensure any legacy NULL values are backfilled before enforcing CHECK constraint
UPDATE public.tasks
SET allowed_devices = '{all}'
WHERE allowed_devices IS NULL OR COALESCE(array_length(allowed_devices, 1), 0) = 0;

-- 2. Validate allowed device tokens (idempotent constraint)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tasks_allowed_devices_valid_check'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_allowed_devices_valid_check
      CHECK (
        COALESCE(array_length(allowed_devices, 1), 0) >= 1
        AND allowed_devices <@ ARRAY['all', 'android', 'ios', 'mobile', 'desktop']::TEXT[]
      );
  END IF;
END;
$$;

-- 3. GIN index for fast device filtering
CREATE INDEX IF NOT EXISTS idx_tasks_allowed_devices
  ON public.tasks USING GIN (allowed_devices);

-- 4. Update get_active_tasks_with_slots() to expose allowed_devices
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
    allowed_devices TEXT[],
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
        COALESCE(NULLIF(t.allowed_devices, '{}'::TEXT[]), ARRAY['all']::TEXT[]) AS allowed_devices,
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

-- 5. Update get_task_with_slots(UUID) to expose allowed_devices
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
    allowed_devices TEXT[],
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
        COALESCE(NULLIF(t.allowed_devices, '{}'::TEXT[]), ARRAY['all']::TEXT[]) AS allowed_devices,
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
