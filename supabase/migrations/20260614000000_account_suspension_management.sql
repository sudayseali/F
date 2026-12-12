-- ============================================================================
-- PAYVORA: ACCOUNT SUSPENSION TYPES, CASE IDs & UNDER-REVIEW SUPPORT
-- Migration: 20260614000000_account_suspension_management.sql
-- ============================================================================
-- Adds structured suspension state management to `public.users`:
--   1. `suspension_type` ('temporary' | 'permanent' | 'under_review')
--   2. `suspension_reason`, `suspension_notes`, `suspension_case_id` (#PV-XXXXX)
--   3. `suspended_at`, `suspended_until`, `suspension_appeal_allowed`
--   4. Updates `users.status` check constraint & trigger so restricting an account
--      auto-bumps `token_version` and guarantees a unique `#PV-XXXXX` Case ID.
--   5. Adds `case_id` linkage to `public.support_messages` for appeals.
-- ============================================================================

-- 1. Add structured suspension columns to public.users
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS suspension_type TEXT,
    ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
    ADD COLUMN IF NOT EXISTS suspension_case_id TEXT,
    ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS suspension_appeal_allowed BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS suspension_notes TEXT,
    ADD COLUMN IF NOT EXISTS suspension_reviewed_at TIMESTAMPTZ;

-- 2. Add CHECK constraint for suspension_type safely
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.users'::regclass
          AND conname = 'users_suspension_type_check'
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_suspension_type_check
            CHECK (suspension_type IS NULL OR suspension_type IN ('temporary', 'permanent', 'under_review'));
    END IF;
END $$;

-- 3. Update users.status CHECK constraint to allow 'under_review' alongside 'active', 'suspended', 'pending'
-- NOTE: PostgreSQL POSIX regex word boundary is \y (not \b, which means backspace in Postgres).
DO $$
DECLARE
    c RECORD;
BEGIN
    ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_status_check;

    FOR c IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.users'::regclass
          AND contype = 'c'
          AND conname <> 'users_suspension_type_check'
          AND pg_get_constraintdef(oid) ~* '\ystatus\y'
    LOOP
        EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS %I', c.conname);
    END LOOP;

    UPDATE public.users
    SET status = 'active'
    WHERE status IS NULL OR trim(status) = '';

    ALTER TABLE public.users
        ADD CONSTRAINT users_status_check
        CHECK (status IN ('active', 'suspended', 'under_review', 'pending'));
END $$;

CREATE INDEX IF NOT EXISTS idx_users_suspended_until
    ON public.users (suspended_until)
    WHERE suspended_until IS NOT NULL;

-- 4. Deterministic / collision-safe Case ID helper
CREATE OR REPLACE FUNCTION public.generate_payvora_case_id(p_user_id UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_candidate TEXT;
    v_exists BOOLEAN;
    v_attempt INTEGER := 0;
BEGIN
    IF p_user_id IS NOT NULL THEN
        v_candidate := 'PV-' || UPPER(SUBSTRING(REPLACE(p_user_id::text, '-', ''), 1, 5));
        SELECT EXISTS(
            SELECT 1 FROM public.users
            WHERE suspension_case_id = v_candidate
              AND id IS DISTINCT FROM p_user_id
        ) INTO v_exists;
        IF NOT v_exists THEN
            RETURN v_candidate;
        END IF;
    END IF;

    LOOP
        v_attempt := v_attempt + 1;
        v_candidate := 'PV-' || LPAD((FLOOR(RANDOM() * 90000)::INTEGER + 10000)::TEXT, 5, '0');
        SELECT EXISTS(
            SELECT 1 FROM public.users
            WHERE suspension_case_id = v_candidate
        ) INTO v_exists;
        EXIT WHEN NOT v_exists OR v_attempt >= 12;
    END LOOP;

    IF v_exists THEN
        v_candidate := 'PV-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 6));
    END IF;

    RETURN v_candidate;
END;
$$;

-- 5. Backfill existing suspended/under_review accounts cleanly & collision-free
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT id, status, suspension_type, suspension_case_id, suspended_at, suspended_until, suspension_reason
        FROM public.users
        WHERE status IN ('suspended', 'under_review')
        ORDER BY created_at ASC NULLS LAST, id ASC
    LOOP
        UPDATE public.users
        SET
            suspension_type = COALESCE(
                r.suspension_type,
                CASE
                    WHEN r.status = 'under_review' THEN 'under_review'
                    WHEN r.suspended_until IS NOT NULL THEN 'temporary'
                    ELSE 'permanent'
                END
            ),
            suspension_case_id = COALESCE(
                NULLIF(trim(r.suspension_case_id), ''),
                public.generate_payvora_case_id(r.id)
            ),
            suspended_at = COALESCE(r.suspended_at, NOW()),
            suspension_reason = COALESCE(NULLIF(trim(r.suspension_reason), ''), 'Policy Violation')
        WHERE id = r.id;
    END LOOP;
END $$;

-- 6. Unique index on non-null Case IDs for instant lookup (created after collision-safe backfill)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_suspension_case_id
    ON public.users (suspension_case_id)
    WHERE suspension_case_id IS NOT NULL;

-- 7. Trigger: revoke JWTs, set suspended_at & guarantee unique Case ID on restriction
CREATE OR REPLACE FUNCTION public.bump_user_token_version_on_suspend()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.status IN ('suspended', 'under_review') THEN
        IF OLD.status IS DISTINCT FROM NEW.status AND (OLD.status IS NULL OR OLD.status NOT IN ('suspended', 'under_review')) THEN
            NEW.token_version := GREATEST(1, COALESCE(OLD.token_version, 1) + 1);
            NEW.suspended_at := COALESCE(NEW.suspended_at, NOW());
        END IF;

        IF NEW.suspension_case_id IS NULL OR trim(NEW.suspension_case_id) = '' THEN
            NEW.suspension_case_id := COALESCE(
                NULLIF(trim(OLD.suspension_case_id), ''),
                public.generate_payvora_case_id(NEW.id)
            );
        END IF;

        IF NEW.suspension_type IS NULL THEN
            NEW.suspension_type := CASE
                WHEN NEW.status = 'under_review' THEN 'under_review'
                WHEN NEW.suspended_until IS NOT NULL THEN 'temporary'
                ELSE 'permanent'
            END;
        END IF;

        IF NEW.suspended_at IS NULL THEN
            NEW.suspended_at := NOW();
        END IF;
    ELSIF NEW.status = 'active' AND OLD.status IN ('suspended', 'under_review') THEN
        NEW.suspension_type := NULL;
        NEW.suspension_reason := NULL;
        NEW.suspended_until := NULL;
        NEW.suspension_notes := NULL;
        NEW.suspension_reviewed_at := NOW();
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_bump_token_version_on_suspend ON public.users;
CREATE TRIGGER trg_users_bump_token_version_on_suspend
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.bump_user_token_version_on_suspend();

-- 8. Link appeal/support messages to Case ID cleanly
ALTER TABLE public.support_messages
    ADD COLUMN IF NOT EXISTS case_id TEXT;

CREATE INDEX IF NOT EXISTS idx_support_messages_case_id
    ON public.support_messages (case_id)
    WHERE case_id IS NOT NULL;
