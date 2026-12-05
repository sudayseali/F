-- ============================================================================
-- PAYVORA: 72H ADVERTISER SLA AUTO-APPROVAL, DEPOSIT RECONCILIATION,
--          UNIT ECONOMICS & MULTI-ACCOUNT FRAUD RADAR
-- Migration: 20260606000000_admin_upgrades_and_advertiser_sla.sql
-- ============================================================================
-- Implements:
--   1. Extends `task_reviews.reviewer_type` to allow `'system_sla'` and makes
--      `reviewer_id` nullable for automated SLA approvals.
--   2. Adds resolution metadata (`resolved_by`, `resolved_at`, `resolution_note`)
--      to `public.payment_reconciliation_logs`.
--   3. Adds `sla_auto_approve_hours` (default 72) to `advertiser_config`.
--   4. Creates `auto_approve_stale_advertiser_submissions(p_sla_hours, p_limit)`
--      to atomically approve & pay pending advertiser submissions past 72 hours.
--   5. Creates `admin_resolve_deposit_discrepancy_atomic(...)` for safe manual
--      reconciliation or dismissal of deposit discrepancies.
--   6. Creates `get_admin_unit_economics()` and `get_admin_fraud_radar()` SQL
--      analytics/security RPCs (strictly restricted to `service_role`).
-- ============================================================================

-- 1. Extend task_reviews for automated 72h SLA approvals
DO $$
DECLARE
    v_con TEXT;
BEGIN
    FOR v_con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.task_reviews'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%reviewer_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.task_reviews DROP CONSTRAINT IF EXISTS %I', v_con);
    END LOOP;

    ALTER TABLE public.task_reviews
        ADD CONSTRAINT task_reviews_reviewer_type_check
        CHECK (reviewer_type IN ('advertiser', 'admin', 'system_sla'));
END $$;

ALTER TABLE public.task_reviews
    ALTER COLUMN reviewer_id DROP NOT NULL;

-- 2. Extend payment_reconciliation_logs with resolution tracking
ALTER TABLE public.payment_reconciliation_logs
    ADD COLUMN IF NOT EXISTS resolved_by UUID,
    ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS resolution_note TEXT;

-- 3. Non-destructively enrich advertiser_config with sla_auto_approve_hours = 72
INSERT INTO public.app_settings (key, value, description)
VALUES (
    'advertiser_config',
    '{
        "platform_fee_percent": 5.0,
        "min_deposit_usd": 5.0,
        "max_deposit_usd": 5000.0,
        "min_task_reward_usd": 0.005,
        "max_task_reward_usd": 50.0,
        "min_task_slots": 5,
        "max_task_slots": 10000,
        "underpayment_tolerance_percent": 1.0,
        "auto_credit_overpayments": true,
        "invoice_expiry_minutes": 60,
        "sla_auto_approve_hours": 72,
        "support_handle": "@PayvoraSupport"
    }'::jsonb,
    'Advertiser Telegram Bot, task budget fee, 72h SLA auto-approval, and deposit policy configuration'
)
ON CONFLICT (key) DO UPDATE
SET value = jsonb_build_object('sla_auto_approve_hours', 72) || COALESCE(public.app_settings.value, '{}'::jsonb),
    updated_at = NOW();

-- 4. Atomic 72-hour SLA Auto-Approval for Stale Pending Advertiser Submissions
--    Ensures workers are always paid from reserved escrow if an advertiser fails
--    to approve or reject within 72 hours (3 days).
CREATE OR REPLACE FUNCTION public.auto_approve_stale_advertiser_submissions(
    p_sla_hours INTEGER DEFAULT NULL,
    p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_cfg JSONB;
    v_sla_hours INTEGER := 72;
    v_limit INTEGER := GREATEST(1, LEAST(200, COALESCE(p_limit, 50)));
    v_cutoff TIMESTAMPTZ;
    v_cand RECORD;
    v_sub public.submissions%ROWTYPE;
    v_task public.tasks%ROWTYPE;
    v_campaign public.advertiser_campaigns%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_new_completions INTEGER;
    v_release_total NUMERIC(14, 4);
    v_fee_portion NUMERIC(14, 4);
    v_new_reserved_wallet NUMERIC(14, 4);
    v_new_reserved_camp NUMERIC(14, 4);
    v_new_avail_wallet NUMERIC(14, 4);
    v_credit_res JSONB;
    v_pending_after INTEGER;
    v_auto_refund NUMERIC(14, 4);
    v_payout_key TEXT;
    v_processed JSONB := '[]'::jsonb;
BEGIN
    IF p_sla_hours IS NOT NULL THEN
        v_sla_hours := GREATEST(24, LEAST(336, p_sla_hours));
    ELSE
        SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'advertiser_config';
        IF v_cfg IS NOT NULL AND (v_cfg->>'sla_auto_approve_hours') ~ '^\d+$' THEN
            v_sla_hours := GREATEST(24, LEAST(336, (v_cfg->>'sla_auto_approve_hours')::integer));
        END IF;
    END IF;

    v_cutoff := NOW() - make_interval(hours => v_sla_hours);

    FOR v_cand IN
        SELECT s.id
        FROM public.submissions s
        JOIN public.tasks t ON t.id = s.task_id
        WHERE s.status = 'pending'
          AND s.submitted_at <= v_cutoff
          AND COALESCE(t.source_type, 'admin') = 'advertiser'
          AND COALESCE(t.review_owner_type, 'admin') = 'advertiser'
          AND t.advertiser_id IS NOT NULL
        ORDER BY s.submitted_at ASC
        LIMIT v_limit
    LOOP
        -- Lock submission cleanly; skip if locked concurrently by advertiser bot
        SELECT * INTO v_sub
        FROM public.submissions
        WHERE id = v_cand.id AND status = 'pending'
        FOR UPDATE SKIP LOCKED;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_task
        FROM public.tasks
        WHERE id = v_sub.task_id
        FOR UPDATE;

        IF NOT FOUND
           OR COALESCE(v_task.source_type, 'admin') != 'advertiser'
           OR v_task.advertiser_id IS NULL
           OR COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_adv
        FROM public.advertisers
        WHERE id = v_task.advertiser_id
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_campaign
        FROM public.advertiser_campaigns
        WHERE task_id = v_task.id AND advertiser_id = v_task.advertiser_id
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_wallet
        FROM public.advertiser_wallets
        WHERE advertiser_id = v_task.advertiser_id
        FOR UPDATE;

        IF NOT FOUND
           OR v_campaign.reserved_remaining < v_task.reward
           OR v_wallet.reserved_balance < v_task.reward THEN
            CONTINUE;
        END IF;

        v_payout_key := format('adv_payout_%s', v_sub.id::text);
        IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_payout_key) THEN
            CONTINUE;
        END IF;

        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_new_completions >= v_campaign.total_slots THEN
            v_release_total := v_campaign.reserved_remaining;
        ELSE
            v_fee_portion := ROUND(v_task.reward * v_campaign.platform_fee_rate, 4);
            v_release_total := LEAST(v_campaign.reserved_remaining, v_task.reward + v_fee_portion);
        END IF;

        IF v_wallet.reserved_balance < v_release_total THEN
            v_release_total := LEAST(v_wallet.reserved_balance, v_campaign.reserved_remaining);
        END IF;

        v_fee_portion := GREATEST(0.0000, v_release_total - v_task.reward);
        v_new_reserved_wallet := v_wallet.reserved_balance - v_release_total;
        v_new_reserved_camp := v_campaign.reserved_remaining - v_release_total;
        v_auto_refund := 0.0000;

        UPDATE public.submissions
        SET status = 'approved',
            admin_comment = format('Auto-approved after %sh advertiser review SLA', v_sla_hours),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = v_sub.id;

        UPDATE public.tasks
        SET current_completions = v_new_completions,
            status = CASE
                WHEN v_new_completions >= max_completions THEN 'completed'
                ELSE status
            END
        WHERE id = v_task.id;

        UPDATE public.advertiser_campaigns
        SET reserved_remaining = v_new_reserved_camp,
            spent_amount = spent_amount + v_release_total,
            status = CASE
                WHEN v_new_completions >= total_slots AND status NOT IN ('cancelled', 'suspended') THEN 'completed'
                ELSE status
            END,
            updated_at = NOW()
        WHERE id = v_campaign.id;

        UPDATE public.advertiser_wallets
        SET reserved_balance = v_new_reserved_wallet,
            total_spent = total_spent + v_release_total,
            updated_at = NOW()
        WHERE advertiser_id = v_task.advertiser_id;

        INSERT INTO public.advertiser_wallet_ledger (
            advertiser_id, entry_type, amount, balance_before, balance_after,
            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
        ) VALUES (
            v_task.advertiser_id,
            'campaign_payout',
            -v_task.reward,
            v_wallet.available_balance,
            v_wallet.available_balance,
            v_wallet.reserved_balance,
            v_wallet.reserved_balance - v_task.reward,
            v_payout_key,
            'submission',
            v_sub.id::text,
            format('Auto-approved SLA worker payout for "%s" (%s)', LEFT(v_task.title, 55), LEFT(v_sub.id::text, 8))
        );

        IF v_fee_portion > 0 THEN
            INSERT INTO public.advertiser_wallet_ledger (
                advertiser_id, entry_type, amount, balance_before, balance_after,
                reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
            ) VALUES (
                v_task.advertiser_id,
                'fee_charge',
                -v_fee_portion,
                v_wallet.available_balance,
                v_wallet.available_balance,
                v_wallet.reserved_balance - v_task.reward,
                v_new_reserved_wallet,
                format('adv_fee_%s', v_sub.id::text),
                'submission',
                v_sub.id::text,
                format('Platform fee for SLA auto-approved "%s"', LEFT(v_task.title, 55))
            );
        END IF;

        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', v_sub.id),
            v_sub.id::text,
            format('Task auto-approved (%sh SLA): %s', v_sla_hours, v_task.title)
        ) INTO v_credit_res;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            v_sub.id,
            v_task.id,
            v_campaign.id,
            'system_sla',
            NULL,
            'approved',
            format('Auto-approved after %sh advertiser inactivity SLA', v_sla_hours),
            v_task.reward
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            NULL,
            'system',
            'advertiser_submission_sla_auto_approved',
            'submission',
            v_sub.id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'advertiser_id', v_task.advertiser_id,
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion,
                'sla_hours', v_sla_hours
            )
        );

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after
            FROM public.submissions
            WHERE task_id = v_task.id AND status = 'pending';

            IF v_pending_after = 0 AND v_new_reserved_camp > 0 THEN
                v_auto_refund := LEAST(v_new_reserved_camp, v_new_reserved_wallet);
                IF v_auto_refund > 0 THEN
                    v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                    UPDATE public.advertiser_wallets
                    SET available_balance = v_new_avail_wallet,
                        reserved_balance = v_new_reserved_wallet - v_auto_refund,
                        total_refunded = total_refunded + v_auto_refund,
                        updated_at = NOW()
                    WHERE advertiser_id = v_task.advertiser_id;

                    UPDATE public.advertiser_campaigns
                    SET reserved_remaining = v_new_reserved_camp - v_auto_refund,
                        refunded_amount = refunded_amount + v_auto_refund,
                        updated_at = NOW()
                    WHERE id = v_campaign.id;

                    INSERT INTO public.advertiser_wallet_ledger (
                        advertiser_id, entry_type, amount, balance_before, balance_after,
                        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                    ) VALUES (
                        v_task.advertiser_id,
                        'campaign_refund',
                        v_auto_refund,
                        v_wallet.available_balance,
                        v_new_avail_wallet,
                        v_new_reserved_wallet,
                        v_new_reserved_wallet - v_auto_refund,
                        format('camp_postrev_ref_%s_%s', v_campaign.id::text, v_sub.id::text),
                        'advertiser_campaign',
                        v_campaign.id::text,
                        'Released leftover reserved budget after SLA settlement on cancelled campaign'
                    );
                END IF;
            END IF;
        END IF;

        v_processed := v_processed || jsonb_build_array(
            jsonb_build_object(
                'submission_id', v_sub.id,
                'task_id', v_task.id,
                'task_title', v_task.title,
                'campaign_id', v_campaign.id,
                'worker_id', v_sub.user_id,
                'advertiser_id', v_task.advertiser_id,
                'advertiser_telegram_id', v_adv.telegram_id,
                'reward_usd', v_task.reward,
                'auto_refunded_usd', v_auto_refund,
                'submitted_at', v_sub.submitted_at
            )
        );
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'sla_hours', v_sla_hours,
        'processed_count', jsonb_array_length(v_processed),
        'items', v_processed
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_approve_stale_advertiser_submissions(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_approve_stale_advertiser_submissions(INTEGER, INTEGER) TO service_role;

-- 5. Atomic Admin Deposit Discrepancy Resolution RPC
CREATE OR REPLACE FUNCTION public.admin_resolve_deposit_discrepancy_atomic(
    p_admin_id UUID,
    p_log_id UUID,
    p_action TEXT,
    p_credit_usd NUMERIC(14, 4) DEFAULT NULL,
    p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_log public.payment_reconciliation_logs%ROWTYPE;
    v_inv public.deposit_invoices%ROWTYPE;
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_clean_note TEXT := NULLIF(LEFT(trim(COALESCE(p_note, '')), 400), '');
    v_credit NUMERIC(14, 4);
    v_idem_std TEXT;
    v_idem_manual TEXT;
    v_new_avail NUMERIC(14, 4);
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Administrator account invalid or inactive.');
    END IF;

    IF p_action NOT IN ('credit_received', 'dismiss') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_ACTION', 'error', 'Action must be credit_received or dismiss.');
    END IF;

    SELECT * INTO v_log FROM public.payment_reconciliation_logs WHERE id = p_log_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'LOG_NOT_FOUND', 'error', 'Reconciliation log entry not found.');
    END IF;

    IF v_log.resolved THEN
        RETURN jsonb_build_object('success', false, 'code', 'ALREADY_RESOLVED', 'error', 'This discrepancy has already been resolved.');
    END IF;

    IF p_action = 'dismiss' THEN
        UPDATE public.payment_reconciliation_logs
        SET resolved = true,
            resolved_by = p_admin_id,
            resolved_at = NOW(),
            policy_action = 'admin_dismissed',
            resolution_note = COALESCE(v_clean_note, notes, 'Dismissed by administrator')
        WHERE id = p_log_id;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_admin_id,
            'admin',
            'deposit_discrepancy_dismissed',
            'payment_reconciliation_log',
            p_log_id::text,
            jsonb_build_object('invoice_id', v_log.invoice_id, 'discrepancy_type', v_log.discrepancy_type, 'note', v_clean_note)
        );

        RETURN jsonb_build_object(
            'success', true,
            'action', 'dismiss',
            'log_id', p_log_id
        );
    END IF;

    -- Action: credit_received (Manual verification of arrived funds)
    IF v_log.invoice_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'NO_LINKED_INVOICE', 'error', 'This log has no linked invoice ID for crediting.');
    END IF;

    v_credit := ROUND(COALESCE(p_credit_usd, v_log.received_usd, 0)::numeric, 4);
    IF v_credit IS NULL OR v_credit <= 0 OR v_credit > 10000 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_CREDIT_AMOUNT', 'error', 'Credit amount must be between $0.0001 and $10,000.00.');
    END IF;

    SELECT * INTO v_inv FROM public.deposit_invoices WHERE id = v_log.invoice_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVOICE_NOT_FOUND', 'error', 'Linked deposit invoice not found.');
    END IF;

    IF v_inv.is_credited OR v_inv.status IN ('refunded', 'chargeback') THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVOICE_NOT_CREDITABLE',
            'error', format('Invoice cannot be manually credited (credited=%s, status=%s).', v_inv.is_credited, v_inv.status)
        );
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = v_inv.advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser account not found.');
    END IF;

    INSERT INTO public.advertiser_wallets (advertiser_id)
    VALUES (v_inv.advertiser_id)
    ON CONFLICT (advertiser_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_inv.advertiser_id FOR UPDATE;

    v_idem_std := format('dep_%s_%s', v_inv.provider, v_inv.id::text);
    v_idem_manual := format('dep_manual_%s_%s', v_inv.provider, v_inv.id::text);
    IF EXISTS (
        SELECT 1 FROM public.advertiser_wallet_ledger
        WHERE idempotency_key IN (v_idem_std, v_idem_manual)
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'ALREADY_CREDITED', 'error', 'A ledger credit already exists for this invoice.');
    END IF;

    v_new_avail := v_wallet.available_balance + v_credit;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        total_deposited = total_deposited + v_credit,
        updated_at = NOW()
    WHERE advertiser_id = v_inv.advertiser_id;

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        v_inv.advertiser_id,
        'deposit_credit',
        v_credit,
        v_wallet.available_balance,
        v_new_avail,
        v_wallet.reserved_balance,
        v_wallet.reserved_balance,
        v_idem_manual,
        'deposit_invoice',
        v_inv.id::text,
        format('Admin reconciled %s deposit (%s): %s', UPPER(v_inv.provider), v_log.discrepancy_type, COALESCE(v_clean_note, 'Verified payment'))
    );

    UPDATE public.deposit_invoices
    SET status = 'finished',
        received_amount_usd = COALESCE(received_amount_usd, v_credit),
        credited_amount_usd = v_credit,
        is_credited = true,
        credited_at = NOW(),
        updated_at = NOW()
    WHERE id = v_inv.id;

    UPDATE public.payment_reconciliation_logs
    SET resolved = true,
        credited_usd = v_credit,
        resolved_by = p_admin_id,
        resolved_at = NOW(),
        policy_action = 'admin_manual_credit',
        resolution_note = COALESCE(v_clean_note, 'Manually credited after verification')
    WHERE id = p_log_id;

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_admin_id,
        'admin',
        'deposit_discrepancy_credited',
        'deposit_invoice',
        v_inv.id::text,
        jsonb_build_object(
            'reconciliation_log_id', p_log_id,
            'advertiser_id', v_inv.advertiser_id,
            'credit_usd', v_credit,
            'discrepancy_type', v_log.discrepancy_type,
            'note', v_clean_note
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'action', 'credit_received',
        'log_id', p_log_id,
        'invoice_id', v_inv.id,
        'advertiser_id', v_inv.advertiser_id,
        'telegram_id', v_adv.telegram_id,
        'credited_amount', v_credit,
        'available_balance', v_new_avail
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_deposit_discrepancy_atomic(UUID, UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_deposit_discrepancy_atomic(UUID, UUID, TEXT, NUMERIC, TEXT) TO service_role;

-- 6. Financial Unit Economics & Treasury Health Aggregation RPC
CREATE OR REPLACE FUNCTION public.get_admin_unit_economics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_liability NUMERIC(14, 4) := 0;
    v_pending_withdrawals_usd NUMERIC(14, 4) := 0;
    v_adv_avail NUMERIC(14, 4) := 0;
    v_adv_reserved NUMERIC(14, 4) := 0;
    v_adv_deposited NUMERIC(14, 4) := 0;
    v_adv_fee_revenue NUMERIC(14, 4) := 0;
    v_offerwall_gross NUMERIC(14, 4) := 0;
    v_offerwall_margin NUMERIC(14, 4) := 0;
    v_stale_adv_subs BIGINT := 0;
    v_top_earners JSONB := '[]'::jsonb;
BEGIN
    SELECT COALESCE(SUM(wallet_balance), 0.0000) INTO v_user_liability FROM public.users;
    SELECT COALESCE(SUM(amount), 0.0000) INTO v_pending_withdrawals_usd FROM public.withdrawals WHERE status = 'pending';

    SELECT
        COALESCE(SUM(available_balance), 0.0000),
        COALESCE(SUM(reserved_balance), 0.0000),
        COALESCE(SUM(total_deposited), 0.0000)
    INTO v_adv_avail, v_adv_reserved, v_adv_deposited
    FROM public.advertiser_wallets;

    SELECT COALESCE(SUM(ABS(amount)), 0.0000)
    INTO v_adv_fee_revenue
    FROM public.advertiser_wallet_ledger
    WHERE entry_type = 'fee_charge';

    SELECT
        COALESCE(SUM(provider_reward), 0.0000),
        COALESCE(SUM(payvora_commission), 0.0000)
    INTO v_offerwall_gross, v_offerwall_margin
    FROM public.offer_completions
    WHERE status IN ('credited', 'partially_reversed');

    SELECT COUNT(*)
    INTO v_stale_adv_subs
    FROM public.submissions s
    JOIN public.tasks t ON t.id = s.task_id
    WHERE s.status = 'pending'
      AND s.submitted_at <= (NOW() - INTERVAL '72 hours')
      AND COALESCE(t.source_type, 'admin') = 'advertiser';

    SELECT COALESCE(jsonb_agg(row_to_json(te)), '[]'::jsonb)
    INTO v_top_earners
    FROM (
        SELECT id, telegram_id, username, first_name, wallet_balance, total_earned, status
        FROM public.users
        ORDER BY COALESCE(total_earned, 0) DESC
        LIMIT 5
    ) te;

    RETURN jsonb_build_object(
        'userLiabilityUsd', ROUND(v_user_liability, 4),
        'pendingWithdrawalsUsd', ROUND(v_pending_withdrawals_usd, 4),
        'advertiserEscrowAvailableUsd', ROUND(v_adv_avail, 4),
        'advertiserEscrowReservedUsd', ROUND(v_adv_reserved, 4),
        'advertiserTotalDepositedUsd', ROUND(v_adv_deposited, 4),
        'advertiserFeeRevenueUsd', ROUND(v_adv_fee_revenue, 4),
        'offerwallGrossRevenueUsd', ROUND(v_offerwall_gross, 4),
        'offerwallNetMarginUsd', ROUND(v_offerwall_margin, 4),
        'platformNetRevenueUsd', ROUND(v_adv_fee_revenue + v_offerwall_margin, 4),
        'stalePendingAdvertiserSubs', v_stale_adv_subs,
        'topEarners', v_top_earners
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_unit_economics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_unit_economics() TO service_role;

-- 7. Multi-Account Fraud Radar RPC (Shared Wallets, Reused Proof Hashes, Flagged Advertisers & IP Cache)
CREATE OR REPLACE FUNCTION public.get_admin_fraud_radar()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_shared_wallets JSONB := '[]'::jsonb;
    v_reused_proofs JSONB := '[]'::jsonb;
    v_flagged_advertisers JSONB := '[]'::jsonb;
    v_ip_cache JSONB := '[]'::jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(cluster_row), '[]'::jsonb)
    INTO v_shared_wallets
    FROM (
        SELECT
            LOWER(TRIM(w.wallet_address)) AS wallet_address,
            COUNT(DISTINCT w.user_id)::integer AS user_count,
            ROUND(COALESCE(SUM(w.amount), 0), 4) AS total_amount_usd,
            MAX(w.requested_at) AS last_requested_at,
            jsonb_agg(DISTINCT jsonb_build_object(
                'id', u.id,
                'telegram_id', u.telegram_id,
                'username', u.username,
                'first_name', u.first_name,
                'status', u.status,
                'wallet_balance', u.wallet_balance
            )) AS users
        FROM public.withdrawals w
        JOIN public.users u ON u.id = w.user_id
        WHERE w.wallet_address IS NOT NULL AND length(trim(w.wallet_address)) >= 6
        GROUP BY LOWER(TRIM(w.wallet_address))
        HAVING COUNT(DISTINCT w.user_id) >= 2
        ORDER BY COUNT(DISTINCT w.user_id) DESC, MAX(w.requested_at) DESC
        LIMIT 25
    ) cluster_row;

    SELECT COALESCE(jsonb_agg(proof_row), '[]'::jsonb)
    INTO v_reused_proofs
    FROM (
        SELECT
            s.proof_hash,
            COUNT(*)::integer AS submission_count,
            COUNT(DISTINCT s.user_id)::integer AS user_count,
            MAX(s.submitted_at) AS last_submitted_at,
            jsonb_agg(DISTINCT s.task_id) AS task_ids,
            jsonb_agg(DISTINCT jsonb_build_object(
                'id', u.id,
                'telegram_id', u.telegram_id,
                'username', u.username,
                'first_name', u.first_name,
                'status', u.status
            )) AS users
        FROM public.submissions s
        JOIN public.users u ON u.id = s.user_id
        WHERE s.proof_hash IS NOT NULL AND length(trim(s.proof_hash)) >= 16
        GROUP BY s.proof_hash
        HAVING COUNT(DISTINCT s.user_id) >= 2
        ORDER BY COUNT(DISTINCT s.user_id) DESC, MAX(s.submitted_at) DESC
        LIMIT 25
    ) proof_row;

    SELECT COALESCE(jsonb_agg(adv_row), '[]'::jsonb)
    INTO v_flagged_advertisers
    FROM (
        SELECT id, telegram_id, username, first_name, status, fraud_flags, suspicion_note, created_at, updated_at
        FROM public.advertisers
        WHERE fraud_flags > 0 OR status IN ('pending_review', 'suspended')
        ORDER BY fraud_flags DESC, updated_at DESC
        LIMIT 25
    ) adv_row;

    SELECT COALESCE(jsonb_agg(ip_row), '[]'::jsonb)
    INTO v_ip_cache
    FROM (
        SELECT ip_hash, is_vpn, is_proxy, is_tor, is_hosting, risk_score, country_code, asn, provider, reason, checked_at, expires_at
        FROM public.ip_risk_cache
        WHERE expires_at > NOW()
          AND (is_vpn = true OR is_proxy = true OR is_tor = true OR is_hosting = true OR risk_score >= 50)
        ORDER BY checked_at DESC
        LIMIT 40
    ) ip_row;

    RETURN jsonb_build_object(
        'sharedWallets', v_shared_wallets,
        'reusedProofs', v_reused_proofs,
        'flaggedAdvertisers', v_flagged_advertisers,
        'flaggedIpCache', v_ip_cache
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_fraud_radar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_fraud_radar() TO service_role;
