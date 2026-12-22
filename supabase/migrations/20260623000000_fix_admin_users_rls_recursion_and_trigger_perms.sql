-- ============================================================================
-- PAYVORA: FIX admin_users RLS RECURSION (42P17) & TRIGGER FUNCTION PERMISSIONS
-- Migration: 20260623000000_fix_admin_users_rls_recursion_and_trigger_perms.sql
-- ============================================================================
-- Fixes:
--   1. Replaces the self-referencing SELECT policy on public.admin_users with
--      a non-recursive SECURITY DEFINER helper (public.is_active_super_admin())
--      so RLS evaluations no longer fail with SQLSTATE 42P17.
--   2. Revokes direct EXECUTE on trigger function
--      public.sync_task_pending_completions() from PUBLIC, anon, authenticated
--      while preserving automatic trigger execution on public.submissions.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_active_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admin_users a
        WHERE a.auth_user_id = auth.uid()
          AND a.role = 'super_admin'
          AND a.status = 'active'
    );
$$;

REVOKE EXECUTE ON FUNCTION public.is_active_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_super_admin() TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins read own or super_admin all" ON public.admin_users;
CREATE POLICY "Admins read own or super_admin all"
ON public.admin_users FOR SELECT
USING (
    auth_user_id = auth.uid()
    OR public.is_active_super_admin()
);

DO $$
BEGIN
    IF to_regprocedure('public.sync_task_pending_completions()') IS NOT NULL THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION public.sync_task_pending_completions() FROM PUBLIC, anon, authenticated';
    END IF;
END;
$$;
