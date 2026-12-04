-- ============================================================================
-- PAYVORA: SECURITY AUDIT HARDENING & RLS REMEDIATION
-- Migration: 20260605000000_security_audit_fixes.sql
-- ============================================================================
-- Closes verified audit findings cleanly & idempotently:
--   1. Drop public `USING (true)` SELECT policy on `public.app_settings` and
--      restrict reads to active administrators (Mini App receives safe runtime
--      config directly from the `auth` Edge Function via service_role).
--   2. Add revocable `token_version` column on `public.users` + automatic
--      trigger bumping `token_version` whenever a user is suspended.
--   3. Require authenticated non-suspended session (`auth.uid()`) to read
--      `public.tasks` directly, blocking anonymous catalog scraping.
--   4. Pin `search_path = public, pg_temp` on trigger/definer functions.
-- ============================================================================

-- 1. Restrict public.app_settings SELECT to active administrators only
DROP POLICY IF EXISTS "Public read app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins read settings" ON public.app_settings;
CREATE POLICY "Admins read settings"
ON public.app_settings FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.admin_users a
        WHERE a.auth_user_id = auth.uid()
          AND a.status = 'active'
    )
);

-- 2. Revocable JWT token_version on public.users
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.users'::regclass
          AND conname = 'users_token_version_positive'
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_token_version_positive CHECK (token_version >= 1);
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.bump_user_token_version_on_suspend()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.status = 'suspended' AND OLD.status IS DISTINCT FROM 'suspended' THEN
        NEW.token_version := GREATEST(1, COALESCE(OLD.token_version, 1) + 1);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_bump_token_version_on_suspend ON public.users;
CREATE TRIGGER trg_users_bump_token_version_on_suspend
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.bump_user_token_version_on_suspend();

-- 3. Require authenticated non-suspended user or active admin to read public.tasks
DROP POLICY IF EXISTS "Users read active or submitted tasks" ON public.tasks;
CREATE POLICY "Users read active or submitted tasks"
ON public.tasks FOR SELECT
USING (
    (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.status != 'suspended'
        )
        AND (
            status = 'active'
            OR EXISTS (
                SELECT 1 FROM public.submissions s
                WHERE s.task_id = tasks.id AND s.user_id = auth.uid()
            )
        )
    )
    OR EXISTS (
        SELECT 1 FROM public.admin_users a
        WHERE a.auth_user_id = auth.uid() AND a.status = 'active'
    )
);

-- 4. Pin search_path on advertiser ledger trigger & all SECURITY DEFINER RPCs
DO $$
BEGIN
    ALTER FUNCTION public.prevent_advertiser_ledger_mutation() SET search_path = public, pg_temp;
EXCEPTION WHEN undefined_function THEN NULL; END $$;

DO $$
DECLARE
    fn RECORD;
BEGIN
    FOR fn IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prosecdef = true
    LOOP
        EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn.sig);
    END LOOP;
END $$;
