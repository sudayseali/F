-- ============================================================================
-- PAYVORA: COMPLETE AAL2 (MFA) + LEAST-PRIVILEGE ROLE RLS HARDENING
-- Migration: 20260626000000_complete_aal2_rls_and_hardening.sql
-- ============================================================================
-- Extends 20260625000000_security_hardening_rls_mfa_and_grants.sql to cover
-- ALL remaining direct-REST admin RLS policies, storage proofs SELECT policy,
-- advertiser/payment table anon revocations, and legacy function privileges.
--
-- Note: Admins can still read their OWN row in public.admin_users via
-- auth_user_id = auth.uid() during initial MFA enrollment; listing all admins
-- and accessing every other admin table requires active status + AAL2 + role.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. REQUIRE AAL2 IN public.is_active_super_admin()
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_super_admin()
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
              AND a.role = 'super_admin'
              AND a.status = 'active'
        );
$$;

REVOKE EXECUTE ON FUNCTION public.is_active_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_super_admin() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. CORE PLATFORM TABLES: AAL2 + LEAST-PRIVILEGE ROLE POLICIES
-- ----------------------------------------------------------------------------

-- public.users: replace broad FOR ALL admin policy with scoped SELECT + UPDATE
DROP POLICY IF EXISTS "Admins full access users" ON public.users;
DROP POLICY IF EXISTS "AAL2 admins read users" ON public.users;
DROP POLICY IF EXISTS "AAL2 admins update users" ON public.users;

CREATE POLICY "AAL2 admins read users"
    ON public.users FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support', 'finance_admin', 'finance']));

CREATE POLICY "AAL2 admins update users"
    ON public.users FOR UPDATE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']))
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));

-- public.transactions & public.withdrawals: finance/admin read-only + AAL2
DROP POLICY IF EXISTS "Finance admins read transactions" ON public.transactions;
CREATE POLICY "Finance admins read transactions"
    ON public.transactions FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));

DROP POLICY IF EXISTS "Finance admins read withdrawals" ON public.withdrawals;
CREATE POLICY "Finance admins read withdrawals"
    ON public.withdrawals FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));

-- public.tasks: AAL2 required for admin read branch & writes
DROP POLICY IF EXISTS "Users read active or submitted tasks" ON public.tasks;
CREATE POLICY "Users read active or submitted tasks"
    ON public.tasks FOR SELECT
    USING (
        status = 'active'
        OR (
            auth.uid() IS NOT NULL
            AND EXISTS (
                SELECT 1 FROM public.submissions s
                WHERE s.task_id = tasks.id AND s.user_id = auth.uid()
            )
        )
        OR public.is_active_aal2_admin()
    );

DROP POLICY IF EXISTS "Admins write tasks" ON public.tasks;
CREATE POLICY "Admins write tasks"
    ON public.tasks FOR ALL
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']))
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));

-- public.submissions: replace FOR ALL with SELECT + UPDATE only + AAL2
DROP POLICY IF EXISTS "Admins full access submissions" ON public.submissions;
DROP POLICY IF EXISTS "AAL2 admins read submissions" ON public.submissions;
DROP POLICY IF EXISTS "AAL2 admins update submissions" ON public.submissions;

CREATE POLICY "AAL2 admins read submissions"
    ON public.submissions FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']));

CREATE POLICY "AAL2 admins update submissions"
    ON public.submissions FOR UPDATE
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']))
    WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));

-- public.referrals: replace FOR ALL with read-only + AAL2
DROP POLICY IF EXISTS "Admins full access referrals" ON public.referrals;
DROP POLICY IF EXISTS "AAL2 admins read referrals" ON public.referrals;

CREATE POLICY "AAL2 admins read referrals"
    ON public.referrals FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));

-- public.app_settings: read requires AAL2 + senior admin role
DROP POLICY IF EXISTS "Admins read settings" ON public.app_settings;
CREATE POLICY "Admins read settings"
    ON public.app_settings FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));

-- public.audit_logs & public.offerwall_logs: read requires AAL2 + role
DROP POLICY IF EXISTS "Admins read audit logs" ON public.audit_logs;
CREATE POLICY "Admins read audit logs"
    ON public.audit_logs FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));

DROP POLICY IF EXISTS "Admins read offerwall_logs" ON public.offerwall_logs;
CREATE POLICY "Admins read offerwall_logs"
    ON public.offerwall_logs FOR SELECT
    USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));

-- ----------------------------------------------------------------------------
-- 3. OFFERS ENGINE, SUPPORT & ADMIN NOTES TABLES
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.offer_completions') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Users or admins read offer_completions" ON public.offer_completions;
        CREATE POLICY "Users or admins read offer_completions"
            ON public.offer_completions FOR SELECT
            USING (
                (
                    auth.uid() = user_id
                    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.status != 'suspended')
                )
                OR public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance', 'moderator'])
            );
    END IF;

    IF to_regclass('public.offer_user_status') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Users or admins read offer_user_status" ON public.offer_user_status;
        CREATE POLICY "Users or admins read offer_user_status"
            ON public.offer_user_status FOR SELECT
            USING (
                (
                    auth.uid() = user_id
                    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.status != 'suspended')
                )
                OR public.is_active_aal2_admin()
            );
    END IF;

    IF to_regclass('public.offer_disputes') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Users read own offer_disputes" ON public.offer_disputes;
        CREATE POLICY "Users read own offer_disputes"
            ON public.offer_disputes FOR SELECT
            USING (
                (
                    auth.uid() = user_id
                    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.status != 'suspended')
                )
                OR public.is_active_aal2_admin()
            );
    END IF;

    IF to_regclass('public.support_messages') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins only can view support messages" ON public.support_messages;
        CREATE POLICY "Admins only can view support messages"
            ON public.support_messages FOR SELECT
            TO authenticated
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']));

        DROP POLICY IF EXISTS "Admins only can update support messages" ON public.support_messages;
        CREATE POLICY "Admins only can update support messages"
            ON public.support_messages FOR UPDATE
            TO authenticated
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']))
            WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']));
    END IF;

    IF to_regclass('public.admin_notes') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins manage admin_notes" ON public.admin_notes;
        CREATE POLICY "Admins manage admin_notes"
            ON public.admin_notes FOR ALL
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']))
            WITH CHECK (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator', 'support']));
    END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. ADVERTISER, DEPOSIT & PAYMENT TABLES: AAL2 + ROLE + ANON REVOCATION
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_tbl TEXT;
    v_private_tables TEXT[] := ARRAY[
        'advertisers',
        'advertiser_wallets',
        'advertiser_wallet_ledger',
        'payment_providers',
        'deposit_invoices',
        'payment_events',
        'webhook_logs',
        'payment_reconciliation_logs',
        'advertiser_campaigns',
        'task_reviews',
        'advertiser_notifications',
        'advertiser_referral_commissions',
        'advertiser_bot_sessions',
        'advertiser_telegram_updates',
        'task_cpa_clicks'
    ];
BEGIN
    FOREACH v_tbl IN ARRAY v_private_tables
    LOOP
        IF to_regclass(format('public.%I', v_tbl)) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
        END IF;
    END LOOP;

    IF to_regclass('public.advertisers') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertisers" ON public.advertisers;
        CREATE POLICY "Admins read advertisers"
            ON public.advertisers FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance', 'moderator']));
    END IF;

    IF to_regclass('public.advertiser_wallets') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertiser_wallets" ON public.advertiser_wallets;
        CREATE POLICY "Admins read advertiser_wallets"
            ON public.advertiser_wallets FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.advertiser_wallet_ledger') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertiser_wallet_ledger" ON public.advertiser_wallet_ledger;
        CREATE POLICY "Admins read advertiser_wallet_ledger"
            ON public.advertiser_wallet_ledger FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.payment_providers') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read payment_providers" ON public.payment_providers;
        CREATE POLICY "Admins read payment_providers"
            ON public.payment_providers FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.deposit_invoices') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read deposit_invoices" ON public.deposit_invoices;
        CREATE POLICY "Admins read deposit_invoices"
            ON public.deposit_invoices FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.payment_events') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read payment_events" ON public.payment_events;
        CREATE POLICY "Admins read payment_events"
            ON public.payment_events FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.webhook_logs') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read webhook_logs" ON public.webhook_logs;
        CREATE POLICY "Admins read webhook_logs"
            ON public.webhook_logs FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin']));
    END IF;

    IF to_regclass('public.payment_reconciliation_logs') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read payment_reconciliation_logs" ON public.payment_reconciliation_logs;
        CREATE POLICY "Admins read payment_reconciliation_logs"
            ON public.payment_reconciliation_logs FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;

    IF to_regclass('public.advertiser_campaigns') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertiser_campaigns" ON public.advertiser_campaigns;
        CREATE POLICY "Admins read advertiser_campaigns"
            ON public.advertiser_campaigns FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));
    END IF;

    IF to_regclass('public.task_reviews') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read task_reviews" ON public.task_reviews;
        CREATE POLICY "Admins read task_reviews"
            ON public.task_reviews FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));
    END IF;

    IF to_regclass('public.advertiser_notifications') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertiser_notifications" ON public.advertiser_notifications;
        CREATE POLICY "Admins read advertiser_notifications"
            ON public.advertiser_notifications FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator']));
    END IF;

    IF to_regclass('public.advertiser_referral_commissions') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admins read advertiser_referral_commissions" ON public.advertiser_referral_commissions;
        CREATE POLICY "Admins read advertiser_referral_commissions"
            ON public.advertiser_referral_commissions FOR SELECT
            USING (public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'finance_admin', 'finance']));
    END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. STORAGE 'proofs' SELECT POLICY: REQUIRE AAL2 + REVIEW ROLE FOR ADMINS
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    DROP POLICY IF EXISTS "Owners and admins view task proofs" ON storage.objects;
    CREATE POLICY "Owners and admins view task proofs"
        ON storage.objects FOR SELECT
        USING (
            bucket_id = 'proofs'
            AND auth.uid() IS NOT NULL
            AND (
                (storage.foldername(name))[1] = auth.uid()::text
                OR public.is_active_aal2_admin_with_role(ARRAY['super_admin', 'admin', 'moderator'])
            )
        );
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 6. RE-AFFIRM LEGACY reward_user PRIVILEGE LOCK
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regprocedure('public.reward_user(uuid, numeric)') IS NOT NULL THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION public.reward_user(uuid, numeric) FROM PUBLIC, anon, authenticated';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.reward_user(uuid, numeric) TO service_role';
    END IF;
END;
$$;
