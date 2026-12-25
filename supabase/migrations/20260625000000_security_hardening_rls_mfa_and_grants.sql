-- ============================================================================
-- PAYVORA: RLS MFA (AAL2) + ROLE HARDENING, ANON GRANT REVOCATION & PROOFS CAP
-- Migration: 20260625000000_security_hardening_rls_mfa_and_grants.sql
-- ============================================================================
-- Hardens:
--   1. Non-recursive SECURITY DEFINER helpers requiring BOTH active admin status
--      AND AAL2 (two-factor verified) JWT assurance level for direct REST access.
--   2. public.offer_providers & public.offers: SELECT restricted to AAL2 admins;
--      INSERT/UPDATE/DELETE restricted to AAL2 super_admin / admin roles only.
--   3. public.offer_clicks, public.provider_sync_logs, public.provider_postbacks:
--      SELECT restricted to AAL2 admins.
--   4. public.app_settings writes: require AAL2 (super_admin-only for admin_session_policy).
--   5. Explicit REVOKE INSERT, UPDATE, DELETE, TRUNCATE FROM anon on all public tables
--      plus ALTER DEFAULT PRIVILEGES so future tables do not inherit anon write grants.
--   6. Explicit REVOKE SELECT FROM anon on sensitive financial/admin tables.
--   7. Per-user upload count cap (60 objects max) on private storage bucket 'proofs'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. NON-RECURSIVE AAL2 + ROLE RLS HELPERS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_aal2_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT
        COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
        AND EXISTS (
            SELECT 1
            FROM public.admin_users a
            WHERE a.auth_user_id = auth.uid()
              AND a.status = 'active'
        );
$$;

CREATE OR REPLACE FUNCTION public.is_active_aal2_admin_with_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT
        COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
        AND EXISTS (
            SELECT 1
            FROM public.admin_users a
            WHERE a.auth_user_id = auth.uid()
              AND a.status = 'active'
              AND a.role = ANY(allowed_roles)
        );
$$;

REVOKE EXECUTE ON FUNCTION public.is_active_aal2_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_aal2_admin() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.is_active_aal2_admin_with_role(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_aal2_admin_with_role(TEXT[]) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. TIGHTEN offer_providers & offers RLS TO AAL2 + ROLE
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins manage offer_providers" ON public.offer_providers;
DROP POLICY IF EXISTS "AAL2 admins read offer_providers" ON public.offer_providers;
DROP POLICY IF EXISTS "AAL2 senior admins insert offer_providers" ON public.offer_providers;
DROP POLICY IF EXISTS "AAL2 senior admins update offer_providers" ON public.offer_providers;
DROP POLICY IF EXISTS "AAL2 senior admins delete offer_providers" ON public.offer_providers;

CREATE POLICY "AAL2 admins read offer_providers"
    ON public.offer_providers FOR SELECT
    USING (public.is_active_aal2_admin());

CREATE POLICY "AAL2 senior admins insert offer_providers"
    ON public.offer_providers FOR INSERT
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

CREATE POLICY "AAL2 senior admins update offer_providers"
    ON public.offer_providers FOR UPDATE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']))
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

CREATE POLICY "AAL2 senior admins delete offer_providers"
    ON public.offer_providers FOR DELETE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

DROP POLICY IF EXISTS "Admins manage offers" ON public.offers;
DROP POLICY IF EXISTS "AAL2 admins read offers" ON public.offers;
DROP POLICY IF EXISTS "AAL2 senior admins insert offers" ON public.offers;
DROP POLICY IF EXISTS "AAL2 senior admins update offers" ON public.offers;
DROP POLICY IF EXISTS "AAL2 senior admins delete offers" ON public.offers;

CREATE POLICY "AAL2 admins read offers"
    ON public.offers FOR SELECT
    USING (public.is_active_aal2_admin());

CREATE POLICY "AAL2 senior admins insert offers"
    ON public.offers FOR INSERT
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

CREATE POLICY "AAL2 senior admins update offers"
    ON public.offers FOR UPDATE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']))
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

CREATE POLICY "AAL2 senior admins delete offers"
    ON public.offers FOR DELETE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

-- ----------------------------------------------------------------------------
-- 3. TIGHTEN OFFER TELEMETRY & LOG TABLES TO AAL2 ADMINS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins view offer_clicks" ON public.offer_clicks;
CREATE POLICY "Admins view offer_clicks"
    ON public.offer_clicks FOR SELECT
    USING (public.is_active_aal2_admin());

DROP POLICY IF EXISTS "Admins read provider_sync_logs" ON public.provider_sync_logs;
CREATE POLICY "Admins read provider_sync_logs"
    ON public.provider_sync_logs FOR SELECT
    USING (public.is_active_aal2_admin());

DROP POLICY IF EXISTS "Admins read provider_postbacks" ON public.provider_postbacks;
CREATE POLICY "Admins read provider_postbacks"
    ON public.provider_postbacks FOR SELECT
    USING (public.is_active_aal2_admin());

-- ----------------------------------------------------------------------------
-- 4. TIGHTEN app_settings WRITE POLICIES TO AAL2 + ROLE
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins insert non-security settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins update non-security settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins delete non-security settings" ON public.app_settings;

CREATE POLICY "Admins insert non-security settings"
    ON public.app_settings FOR INSERT
    WITH CHECK (
        (
            key <> 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin'])
        )
        OR (
            key = 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin'])
        )
    );

CREATE POLICY "Admins update non-security settings"
    ON public.app_settings FOR UPDATE
    USING (
        (
            key <> 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin'])
        )
        OR (
            key = 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin'])
        )
    )
    WITH CHECK (
        (
            key <> 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin'])
        )
        OR (
            key = 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin'])
        )
    );

CREATE POLICY "Admins delete non-security settings"
    ON public.app_settings FOR DELETE
    USING (
        (
            key <> 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin'])
        )
        OR (
            key = 'admin_session_policy'
            AND public.is_active_aal2_admin_with_role(ARRAY['super_admin'])
        )
    );

-- ----------------------------------------------------------------------------
-- 5. EXPLICITLY REVOKE ANON WRITE GRANTS ON ALL PUBLIC TABLES & DEFAULT GRANTS
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    r RECORD;
    v_private_tables TEXT[] := ARRAY[
        'admin_users',
        'audit_logs',
        'users',
        'transactions',
        'withdrawals',
        'referrals',
        'submissions',
        'offer_providers',
        'offers',
        'offer_clicks',
        'offer_completions',
        'offer_user_status',
        'provider_sync_logs',
        'provider_postbacks',
        'offer_disputes',
        'offerwall_logs',
        'support_messages',
        'admin_notes',
        'user_fraud_events',
        'pending_bot_referrals',
        'telegram_bot_updates'
    ];
    v_tbl TEXT;
BEGIN
    FOR r IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon', r.tablename);
    END LOOP;

    FOREACH v_tbl IN ARRAY v_private_tables
    LOOP
        IF to_regclass(format('public.%I', v_tbl)) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
        END IF;
    END LOOP;
END;
$$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon;

-- ----------------------------------------------------------------------------
-- 6. PER-USER FILE COUNT CAP ON PRIVATE 'proofs' STORAGE BUCKET (MAX 60 FILES)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_proofs_object_count(p_owner_folder TEXT)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = storage, public, pg_temp
AS $$
    SELECT COUNT(*)
    FROM storage.objects o
    WHERE o.bucket_id = 'proofs'
      AND (storage.foldername(o.name))[1] = p_owner_folder;
$$;

REVOKE EXECUTE ON FUNCTION public.user_proofs_object_count(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_proofs_object_count(TEXT) TO authenticated, service_role;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Authenticated users upload task proofs" ON storage.objects;
    CREATE POLICY "Authenticated users upload task proofs"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'proofs'
        AND auth.uid() IS NOT NULL
        AND (storage.foldername(name))[1] = auth.uid()::text
        AND public.user_proofs_object_count(auth.uid()::text) < 60
    );
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
