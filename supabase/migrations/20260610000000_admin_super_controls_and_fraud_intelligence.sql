-- ============================================================================
-- PAYVORA: ADMIN SUPER CONTROLS, FULL TRACEABILITY & 360° FRAUD INTELLIGENCE
-- Migration: 20260610000000_admin_super_controls_and_fraud_intelligence.sql
-- ============================================================================
-- Implements:
--   1. Worker IP-hash & country tracking (`users.last_ip_hash`, `last_country_code`)
--      for multi-account IP cluster correlation in Fraud Radar.
--   2. Persistent internal `public.admin_notes` table (FORCE RLS, admin-only).
--   3. `admin_adjust_advertiser_balance_atomic()` — safe atomic credit/debit on
--      advertiser_wallets with immutable ledger + audit trail.
--   4. `admin_cascade_freeze_advertiser_atomic()` — atomically freezes/unfreezes
--      an advertiser, all non-terminal campaigns, and optionally a linked worker.
--   5. `admin_override_advertiser_submission_atomic()` — admin dispute resolution
--      for pending or unfairly rejected advertiser submissions using escrow.
--   6. `get_admin_fraud_intelligence()` — 360° fraud radar covering shared wallets,
--      shared IP hashes, reused proof hashes, advertiser-worker collusion,
--      high-rejection advertisers, high-velocity/VPN workers, and risky task URLs.
--   7. `get_admin_entity_timeline()` — unified chronological traceability across
--      audit logs, wallet ledgers, submissions, withdrawals, and admin notes.
-- ============================================================================

-- 1. Worker IP Hash & Country Traceability Columns
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS last_ip_hash TEXT,
    ADD COLUMN IF NOT EXISTS last_country_code TEXT;

CREATE INDEX IF NOT EXISTS idx_users_last_ip_hash
    ON public.users(last_ip_hash)
    WHERE last_ip_hash IS NOT NULL;

-- 2. Persistent Admin Investigation Notes & Strike History
CREATE TABLE IF NOT EXISTS public.admin_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    target_type TEXT NOT NULL CHECK (target_type IN ('user', 'advertiser', 'campaign', 'submission', 'withdrawal', 'task')),
    target_id UUID NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'strike', 'critical')),
    note TEXT NOT NULL CHECK (length(trim(note)) >= 2),
    created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_notes_target
    ON public.admin_notes(target_type, target_id, created_at DESC);

ALTER TABLE public.admin_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_notes FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Admins manage admin_notes" ON public.admin_notes;
CREATE POLICY "Admins manage admin_notes"
    ON public.admin_notes
    FOR ALL
    USING (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE auth_user_id = auth.uid() AND status = 'active'));

-- 3. Atomic Advertiser Wallet Adjustment RPC
CREATE OR REPLACE FUNCTION public.admin_adjust_advertiser_balance_atomic(
    p_admin_id UUID,
    p_advertiser_id UUID,
    p_amount NUMERIC(14, 4),
    p_reason TEXT,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_clean_reason TEXT := COALESCE(NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), ''), 'Manual admin adjustment');
    v_idem TEXT := COALESCE(
        NULLIF(LEFT(trim(COALESCE(p_idempotency_key, '')), 120), ''),
        format('adv_adj_%s_%s', p_advertiser_id::text, extract(epoch from clock_timestamp())::text)
    );
    v_new_avail NUMERIC(14, 4);
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Administrator account invalid or inactive.');
    END IF;

    IF p_amount IS NULL OR p_amount = 0 OR ABS(p_amount) > 10000.0000 THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_AMOUNT', 'error', 'Adjustment amount must be non-zero and within +/- $10,000.');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser not found.');
    END IF;

    INSERT INTO public.advertiser_wallets (advertiser_id)
    VALUES (p_advertiser_id)
    ON CONFLICT (advertiser_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = p_advertiser_id FOR UPDATE;

    IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_idem) THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'available_balance', v_wallet.available_balance,
            'reserved_balance', v_wallet.reserved_balance
        );
    END IF;

    v_new_avail := v_wallet.available_balance + p_amount;
    IF v_new_avail < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INSUFFICIENT_FUNDS',
            'error', format('Insufficient available balance ($%s) for deduction of $%s.', v_wallet.available_balance, ABS(p_amount))
        );
    END IF;

    UPDATE public.advertiser_wallets
    SET available_balance = v_new_avail,
        updated_at = NOW()
    WHERE advertiser_id = p_advertiser_id;

    INSERT INTO public.advertiser_wallet_ledger (
        advertiser_id, entry_type, amount, balance_before, balance_after,
        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
    ) VALUES (
        p_advertiser_id,
        'admin_adjustment',
        p_amount,
        v_wallet.available_balance,
        v_new_avail,
        v_wallet.reserved_balance,
        v_wallet.reserved_balance,
        v_idem,
        'admin_user',
        p_admin_id::text,
        format('Admin adjustment: %s', v_clean_reason)
    );

    INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
    VALUES (
        p_admin_id,
        'admin',
        'advertiser_balance_adjusted',
        'advertiser',
        p_advertiser_id::text,
        jsonb_build_object(
            'amount', p_amount,
            'balance_before', v_wallet.available_balance,
            'balance_after', v_new_avail,
            'reason', v_clean_reason
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'advertiser_id', p_advertiser_id,
        'telegram_id', v_adv.telegram_id,
        'amount', p_amount,
        'available_balance', v_new_avail,
        'reserved_balance', v_wallet.reserved_balance
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_adjust_advertiser_balance_atomic(UUID, UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_advertiser_balance_atomic(UUID, UUID, NUMERIC, TEXT, TEXT) TO service_role;

-- 4. Atomic Cascade Freeze / Unfreeze Advertiser + Campaigns (+ Optional Linked Worker)
CREATE OR REPLACE FUNCTION public.admin_cascade_freeze_advertiser_atomic(
    p_admin_id UUID,
    p_advertiser_id UUID,
    p_reason TEXT,
    p_freeze BOOLEAN DEFAULT true,
    p_also_suspend_linked_user BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_adv public.advertisers%ROWTYPE;
    v_clean_reason TEXT := COALESCE(NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), ''), 'Admin enforcement action');
    v_camp_id UUID;
    v_frozen_campaigns INTEGER := 0;
    v_linked_user_id UUID := NULL;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Administrator account invalid or inactive.');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser not found.');
    END IF;

    IF p_freeze THEN
        UPDATE public.advertisers
        SET status = 'suspended',
            fraud_flags = fraud_flags + 1,
            suspicion_note = v_clean_reason,
            updated_at = NOW()
        WHERE id = p_advertiser_id;

        FOR v_camp_id IN
            SELECT id FROM public.advertiser_campaigns
            WHERE advertiser_id = p_advertiser_id
              AND status IN ('active', 'paused', 'flagged')
        LOOP
            PERFORM public.update_advertiser_campaign_status_atomic(
                v_camp_id,
                'admin',
                p_admin_id,
                'suspended',
                format('Cascade freeze: %s', v_clean_reason)
            );
            v_frozen_campaigns := v_frozen_campaigns + 1;
        END LOOP;

        IF p_also_suspend_linked_user AND v_adv.telegram_id IS NOT NULL THEN
            UPDATE public.users
            SET status = 'suspended'
            WHERE telegram_id = v_adv.telegram_id
              AND status != 'suspended'
            RETURNING id INTO v_linked_user_id;
        END IF;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_admin_id,
            'admin',
            'advertiser_cascade_frozen',
            'advertiser',
            p_advertiser_id::text,
            jsonb_build_object(
                'frozen_campaigns', v_frozen_campaigns,
                'linked_user_suspended', v_linked_user_id,
                'reason', v_clean_reason
            )
        );
    ELSE
        UPDATE public.advertisers
        SET status = 'active',
            suspicion_note = NULL,
            updated_at = NOW()
        WHERE id = p_advertiser_id;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_admin_id,
            'admin',
            'advertiser_unfrozen',
            'advertiser',
            p_advertiser_id::text,
            jsonb_build_object('reason', v_clean_reason)
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'advertiser_id', p_advertiser_id,
        'telegram_id', v_adv.telegram_id,
        'status', CASE WHEN p_freeze THEN 'suspended' ELSE 'active' END,
        'frozen_campaigns', v_frozen_campaigns,
        'linked_user_suspended', v_linked_user_id
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_cascade_freeze_advertiser_atomic(UUID, UUID, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cascade_freeze_advertiser_atomic(UUID, UUID, TEXT, BOOLEAN, BOOLEAN) TO service_role;

-- 5. Admin Dispute Override for Advertiser Task Submissions (Pending or Unfairly Rejected -> Approved/Rejected)
CREATE OR REPLACE FUNCTION public.admin_override_advertiser_submission_atomic(
    p_admin_id UUID,
    p_submission_id UUID,
    p_decision TEXT,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sub public.submissions%ROWTYPE;
    v_task public.tasks%ROWTYPE;
    v_campaign public.advertiser_campaigns%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_is_upfront BOOLEAN := false;
    v_new_completions INTEGER;
    v_release_total NUMERIC(14, 4) := 0.0000;
    v_fee_portion NUMERIC(14, 4) := 0.0000;
    v_new_reserved_wallet NUMERIC(14, 4);
    v_new_reserved_camp NUMERIC(14, 4);
    v_new_avail_wallet NUMERIC(14, 4);
    v_credit_res JSONB;
    v_payout_key TEXT;
    v_pending_after INTEGER := 0;
    v_per_slot_cap NUMERIC(14, 4);
    v_required_hold NUMERIC(14, 4);
    v_auto_refund NUMERIC(14, 4) := 0.0000;
    v_clean_reason TEXT := COALESCE(NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), ''), 'Admin dispute override');
    v_prev_status TEXT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admin_users
        WHERE (id = p_admin_id OR auth_user_id = p_admin_id)
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Administrator account invalid or inactive.');
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_DECISION', 'error', 'Decision must be approved or rejected.');
    END IF;

    SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'SUBMISSION_NOT_FOUND', 'error', 'Submission not found.');
    END IF;

    v_prev_status := v_sub.status;
    IF v_prev_status = 'approved' THEN
        RETURN jsonb_build_object('success', false, 'code', 'ALREADY_APPROVED', 'error', 'Approved submissions cannot be reversed.');
    END IF;
    IF v_prev_status = 'rejected' AND p_decision = 'rejected' THEN
        RETURN jsonb_build_object('success', false, 'code', 'ALREADY_REJECTED', 'error', 'Submission is already rejected.');
    END IF;

    SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'TASK_NOT_FOUND', 'error', 'Associated task not found.');
    END IF;

    IF COALESCE(v_task.source_type, 'admin') != 'advertiser' OR v_task.advertiser_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'NOT_ADVERTISER_TASK', 'error', 'Use standard review_submission for platform tasks.');
    END IF;

    SELECT * INTO v_campaign
    FROM public.advertiser_campaigns
    WHERE task_id = v_task.id AND advertiser_id = v_task.advertiser_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'CAMPAIGN_NOT_FOUND', 'error', 'Associated advertiser campaign not found.');
    END IF;

    v_is_upfront := (COALESCE(v_campaign.billing_model, 'legacy_per_completion') = 'upfront_fee');
    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = v_task.advertiser_id FOR UPDATE;

    IF p_decision = 'approved' THEN
        IF COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            RETURN jsonb_build_object('success', false, 'code', 'QUOTA_REACHED', 'error', 'All task completion slots are already filled.');
        END IF;

        IF v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            RETURN jsonb_build_object('success', false, 'code', 'INSUFFICIENT_RESERVED_FUNDS', 'error', 'Insufficient reserved campaign escrow for payout.');
        END IF;

        v_payout_key := format('adv_payout_%s', p_submission_id::text);
        IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_payout_key) THEN
            RETURN jsonb_build_object('success', false, 'code', 'ALREADY_PAID', 'error', 'Payout already recorded for this submission.');
        END IF;

        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_is_upfront THEN
            v_release_total := v_task.reward;
            v_fee_portion := 0.0000;
        ELSE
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
        END IF;

        v_new_reserved_wallet := v_wallet.reserved_balance - v_release_total;
        v_new_reserved_camp := v_campaign.reserved_remaining - v_release_total;

        UPDATE public.submissions
        SET status = 'approved',
            admin_comment = format('Admin override (%s -> approved): %s', v_prev_status, v_clean_reason),
            reviewed_by = p_admin_id,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        UPDATE public.tasks
        SET current_completions = v_new_completions,
            status = CASE WHEN v_new_completions >= max_completions THEN 'completed' ELSE status END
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
            p_submission_id::text,
            format('Admin dispute override payout for "%s" (%s)', LEFT(v_task.title, 55), LEFT(p_submission_id::text, 8))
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
                format('adv_fee_%s', p_submission_id::text),
                'submission',
                p_submission_id::text,
                format('Platform fee for admin-overridden "%s"', LEFT(v_task.title, 55))
            );
        END IF;

        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', p_submission_id),
            p_submission_id::text,
            format('Task approved via Admin Review: %s', v_task.title),
            v_is_upfront
        ) INTO v_credit_res;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'admin', p_admin_id, 'approved', v_clean_reason, v_task.reward
        );

        IF v_is_upfront AND v_new_completions >= v_campaign.total_slots THEN
            PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
        END IF;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_admin_id,
            'admin',
            'admin_override_advertiser_submission',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'previous_status', v_prev_status,
                'decision', 'approved',
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'advertiser_id', v_task.advertiser_id,
                'worker_id', v_sub.user_id,
                'reward', v_task.reward,
                'reason', v_clean_reason
            )
        );

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'approved',
            'previous_status', v_prev_status,
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'reward_credited', v_task.reward,
            'advertiser_id', v_task.advertiser_id
        );
    ELSE
        -- Admin rejects pending advertiser submission
        UPDATE public.submissions
        SET status = 'rejected',
            admin_comment = format('Admin override (rejected): %s', v_clean_reason),
            reviewed_by = p_admin_id,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'admin', p_admin_id, 'rejected', v_clean_reason, 0.0000
        );

        IF v_campaign.status IN ('cancelled', 'suspended') AND v_campaign.reserved_remaining > 0 THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            v_per_slot_cap := CASE
                WHEN v_is_upfront THEN v_campaign.reward_per_worker
                ELSE CEIL((v_campaign.gross_budget / GREATEST(1, v_campaign.total_slots)) * 10000.0) / 10000.0
            END;
            v_required_hold := CASE
                WHEN v_pending_after = 0 THEN 0.0000
                ELSE LEAST(v_campaign.reserved_remaining, ROUND(v_pending_after * v_per_slot_cap, 4))
            END;
            v_auto_refund := LEAST(v_wallet.reserved_balance, GREATEST(0.0000, v_campaign.reserved_remaining - v_required_hold));
            IF v_auto_refund > 0 THEN
                v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                v_new_reserved_wallet := v_wallet.reserved_balance - v_auto_refund;
                UPDATE public.advertiser_wallets
                SET available_balance = v_new_avail_wallet,
                    reserved_balance = v_new_reserved_wallet,
                    total_refunded = total_refunded + v_auto_refund,
                    updated_at = NOW()
                WHERE advertiser_id = v_task.advertiser_id;

                UPDATE public.advertiser_campaigns
                SET reserved_remaining = reserved_remaining - v_auto_refund,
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
                    v_wallet.reserved_balance,
                    v_new_reserved_wallet,
                    format('camp_postrev_ref_%s_%s', v_campaign.id::text, p_submission_id::text),
                    'advertiser_campaign',
                    v_campaign.id::text,
                    'Released unused reserve after admin override rejection'
                );
            END IF;
        END IF;

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_admin_id,
            'admin',
            'admin_override_advertiser_submission',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'previous_status', v_prev_status,
                'decision', 'rejected',
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'advertiser_id', v_task.advertiser_id,
                'worker_id', v_sub.user_id,
                'reason', v_clean_reason
            )
        );

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'rejected',
            'previous_status', v_prev_status,
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'auto_refunded', v_auto_refund
        );
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_override_advertiser_submission_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_override_advertiser_submission_atomic(UUID, UUID, TEXT, TEXT) TO service_role;

-- 6. 360° Fraud Intelligence RPC (Workers + Advertisers + Collusion + Works)
CREATE OR REPLACE FUNCTION public.get_admin_fraud_intelligence()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_base JSONB := '{}'::jsonb;
    v_shared_ip_users JSONB := '[]'::jsonb;
    v_collusion JSONB := '[]'::jsonb;
    v_high_rejection_advs JSONB := '[]'::jsonb;
    v_suspicious_workers JSONB := '[]'::jsonb;
    v_risky_urls JSONB := '[]'::jsonb;
BEGIN
    SELECT public.get_admin_fraud_radar() INTO v_base;

    -- A. Shared IP Hash Clusters (multi-account workers on same IP)
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_shared_ip_users
    FROM (
        SELECT
            u.last_ip_hash AS ip_hash,
            COUNT(*)::integer AS user_count,
            MAX(u.last_active_at) AS last_seen_at,
            jsonb_agg(jsonb_build_object(
                'id', u.id,
                'telegram_id', u.telegram_id,
                'username', u.username,
                'first_name', u.first_name,
                'status', u.status,
                'wallet_balance', u.wallet_balance,
                'last_country_code', u.last_country_code
            ) ORDER BY u.created_at DESC) AS users
        FROM public.users u
        WHERE u.last_ip_hash IS NOT NULL AND length(u.last_ip_hash) >= 16
        GROUP BY u.last_ip_hash
        HAVING COUNT(*) >= 2
        ORDER BY COUNT(*) DESC, MAX(u.last_active_at) DESC
        LIMIT 25
    ) row_obj;

    -- B. Advertiser <-> Worker Collusion (self-dealing or referrer wash-trading)
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_collusion
    FROM (
        SELECT
            a.id AS advertiser_id,
            a.telegram_id AS advertiser_telegram_id,
            a.username AS advertiser_username,
            u.id AS worker_id,
            u.telegram_id AS worker_telegram_id,
            u.username AS worker_username,
            u.status AS worker_status,
            CASE
                WHEN a.telegram_id = u.telegram_id THEN 'same_telegram_id'
                WHEN a.referred_by_user_id = u.id THEN 'referrer_self_task'
                ELSE 'concentrated_activity'
            END AS collusion_type,
            COUNT(s.id)::integer AS submission_count,
            COALESCE(SUM(CASE WHEN s.status = 'approved' THEN t.reward ELSE 0 END), 0) AS total_earned_usd
        FROM public.submissions s
        JOIN public.tasks t ON t.id = s.task_id
        JOIN public.advertisers a ON a.id = t.advertiser_id
        JOIN public.users u ON u.id = s.user_id
        WHERE t.source_type = 'advertiser'
          AND (a.telegram_id = u.telegram_id OR a.referred_by_user_id = u.id)
        GROUP BY a.id, a.telegram_id, a.username, u.id, u.telegram_id, u.username, u.status, a.referred_by_user_id
        ORDER BY COUNT(s.id) DESC
        LIMIT 30
    ) row_obj;

    -- C. High Rejection Abuse Advertisers (>= 5 reviewed submissions & >= 60% rejected)
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_high_rejection_advs
    FROM (
        SELECT
            a.id AS advertiser_id,
            a.telegram_id,
            a.username,
            a.first_name,
            a.status,
            a.fraud_flags,
            COUNT(*) FILTER (WHERE tr.decision IN ('approved', 'rejected'))::integer AS total_reviewed,
            COUNT(*) FILTER (WHERE tr.decision = 'rejected')::integer AS rejected_count,
            ROUND(
                (COUNT(*) FILTER (WHERE tr.decision = 'rejected')::numeric /
                 GREATEST(1, COUNT(*) FILTER (WHERE tr.decision IN ('approved', 'rejected')))::numeric) * 100,
                1
            ) AS rejection_rate_percent
        FROM public.task_reviews tr
        JOIN public.tasks t ON t.id = tr.task_id
        JOIN public.advertisers a ON a.id = t.advertiser_id
        WHERE tr.reviewer_type = 'advertiser'
        GROUP BY a.id, a.telegram_id, a.username, a.first_name, a.status, a.fraud_flags
        HAVING COUNT(*) FILTER (WHERE tr.decision IN ('approved', 'rejected')) >= 5
           AND (COUNT(*) FILTER (WHERE tr.decision = 'rejected')::numeric /
                GREATEST(1, COUNT(*) FILTER (WHERE tr.decision IN ('approved', 'rejected')))::numeric) >= 0.60
        ORDER BY rejection_rate_percent DESC, rejected_count DESC
        LIMIT 25
    ) row_obj;

    -- D. Suspicious Workers (high rejections, rapid 24h velocity, or repeated VPN blocks)
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_suspicious_workers
    FROM (
        SELECT
            u.id AS user_id,
            u.telegram_id,
            u.username,
            u.first_name,
            u.status,
            u.wallet_balance,
            COALESCE(sub_stats.rejected_total, 0)::integer AS rejected_total,
            COALESCE(sub_stats.submitted_24h, 0)::integer AS submitted_24h,
            COALESCE(vpn_stats.vpn_blocks_7d, 0)::integer AS vpn_blocks_7d
        FROM public.users u
        LEFT JOIN (
            SELECT
                user_id,
                COUNT(*) FILTER (WHERE status = 'rejected') AS rejected_total,
                COUNT(*) FILTER (WHERE submitted_at >= NOW() - INTERVAL '24 hours') AS submitted_24h
            FROM public.submissions
            GROUP BY user_id
        ) sub_stats ON sub_stats.user_id = u.id
        LEFT JOIN (
            SELECT actor_id, COUNT(*) AS vpn_blocks_7d
            FROM public.audit_logs
            WHERE action = 'vpn_access_blocked'
              AND actor_id IS NOT NULL
              AND created_at >= NOW() - INTERVAL '7 days'
            GROUP BY actor_id
        ) vpn_stats ON vpn_stats.actor_id = u.id
        WHERE COALESCE(sub_stats.rejected_total, 0) >= 3
           OR COALESCE(sub_stats.submitted_24h, 0) >= 8
           OR COALESCE(vpn_stats.vpn_blocks_7d, 0) >= 2
        ORDER BY (COALESCE(vpn_stats.vpn_blocks_7d, 0) * 3 + COALESCE(sub_stats.rejected_total, 0) * 2 + COALESCE(sub_stats.submitted_24h, 0)) DESC
        LIMIT 30
    ) row_obj;

    -- E. Risky / Shortened Work URLs (Active Tasks & Campaigns)
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_risky_urls
    FROM (
        SELECT
            t.id AS task_id,
            t.title,
            t.source_type,
            t.advertiser_id,
            t.target_url,
            t.reward,
            t.status,
            CASE
                WHEN t.target_url ~* '^https?://(\d{1,3}\.){3}\d{1,3}' THEN 'raw_ip_url'
                ELSE 'url_shortener'
            END AS risk_reason,
            t.created_at
        FROM public.tasks t
        WHERE t.status IN ('active', 'paused')
          AND t.target_url IS NOT NULL
          AND (
              t.target_url ~* '^https?://(bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|is\.gd|shorturl\.at|tiny\.cc|t\.co|goo\.gl)/'
              OR t.target_url ~* '^https?://(\d{1,3}\.){3}\d{1,3}'
          )
        ORDER BY t.created_at DESC
        LIMIT 25
    ) row_obj;

    RETURN v_base || jsonb_build_object(
        'sharedIpUsers', v_shared_ip_users,
        'advertiserWorkerCollusion', v_collusion,
        'highRejectionAdvertisers', v_high_rejection_advs,
        'suspiciousWorkers', v_suspicious_workers,
        'suspiciousWorkUrls', v_risky_urls
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_fraud_intelligence() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_fraud_intelligence() TO service_role;

-- 7. Unified Chronological Entity Timeline RPC
CREATE OR REPLACE FUNCTION public.get_admin_entity_timeline(
    p_target_type TEXT,
    p_target_id UUID,
    p_limit INTEGER DEFAULT 60
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_limit INTEGER := GREATEST(5, LEAST(150, COALESCE(p_limit, 60)));
    v_events JSONB := '[]'::jsonb;
BEGIN
    IF p_target_type NOT IN ('user', 'advertiser', 'campaign', 'task') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid target type.');
    END IF;

    IF p_target_type = 'user' THEN
        SELECT COALESCE(jsonb_agg(ev), '[]'::jsonb)
        INTO v_events
        FROM (
            SELECT * FROM (
                SELECT 'audit' AS source, al.action AS event, al.details AS meta, al.ip_address AS ip, al.created_at
                FROM public.audit_logs al
                WHERE al.actor_id = p_target_id OR al.target_id = p_target_id::text
                UNION ALL
                SELECT 'transaction' AS source, t.type AS event,
                       jsonb_build_object('amount', t.amount, 'status', t.status, 'description', t.description, 'balance_after', t.balance_after) AS meta,
                       NULL::text AS ip, t.created_at
                FROM public.transactions t
                WHERE t.user_id = p_target_id
                UNION ALL
                SELECT 'withdrawal' AS source, format('withdrawal_%s', w.status) AS event,
                       jsonb_build_object('amount', w.amount, 'method', w.method, 'wallet_address', w.wallet_address, 'tx_hash', w.tx_hash, 'admin_note', w.admin_note) AS meta,
                       NULL::text AS ip, w.requested_at AS created_at
                FROM public.withdrawals w
                WHERE w.user_id = p_target_id
                UNION ALL
                SELECT 'submission' AS source, format('submission_%s', s.status) AS event,
                       jsonb_build_object('submission_id', s.id, 'task_id', s.task_id, 'attempt_count', s.attempt_count, 'comment', s.admin_comment) AS meta,
                       NULL::text AS ip, s.submitted_at AS created_at
                FROM public.submissions s
                WHERE s.user_id = p_target_id
                UNION ALL
                SELECT 'admin_note' AS source, format('note_%s', n.severity) AS event,
                       jsonb_build_object('note', n.note, 'severity', n.severity, 'created_by', n.created_by) AS meta,
                       NULL::text AS ip, n.created_at
                FROM public.admin_notes n
                WHERE n.target_type = 'user' AND n.target_id = p_target_id
            ) combined
            ORDER BY created_at DESC
            LIMIT v_limit
        ) ev;
    ELSIF p_target_type = 'advertiser' THEN
        SELECT COALESCE(jsonb_agg(ev), '[]'::jsonb)
        INTO v_events
        FROM (
            SELECT * FROM (
                SELECT 'audit' AS source, al.action AS event, al.details AS meta, al.ip_address AS ip, al.created_at
                FROM public.audit_logs al
                WHERE al.actor_id = p_target_id OR al.target_id = p_target_id::text
                UNION ALL
                SELECT 'ledger' AS source, l.entry_type AS event,
                       jsonb_build_object('amount', l.amount, 'balance_after', l.balance_after, 'reserved_after', l.reserved_after, 'description', l.description) AS meta,
                       NULL::text AS ip, l.created_at
                FROM public.advertiser_wallet_ledger l
                WHERE l.advertiser_id = p_target_id
                UNION ALL
                SELECT 'deposit' AS source, format('deposit_%s', d.status) AS event,
                       jsonb_build_object('provider', d.provider, 'expected_usd', d.expected_amount_usd, 'credited_usd', d.credited_amount_usd, 'tx_hash', d.tx_hash) AS meta,
                       NULL::text AS ip, d.created_at
                FROM public.deposit_invoices d
                WHERE d.advertiser_id = p_target_id
                UNION ALL
                SELECT 'campaign' AS source, format('campaign_%s', c.status) AS event,
                       jsonb_build_object('campaign_id', c.id, 'title', c.title, 'gross_budget', c.gross_budget, 'spent', c.spent_amount) AS meta,
                       NULL::text AS ip, c.created_at
                FROM public.advertiser_campaigns c
                WHERE c.advertiser_id = p_target_id
                UNION ALL
                SELECT 'admin_note' AS source, format('note_%s', n.severity) AS event,
                       jsonb_build_object('note', n.note, 'severity', n.severity, 'created_by', n.created_by) AS meta,
                       NULL::text AS ip, n.created_at
                FROM public.admin_notes n
                WHERE n.target_type = 'advertiser' AND n.target_id = p_target_id
            ) combined
            ORDER BY created_at DESC
            LIMIT v_limit
        ) ev;
    ELSIF p_target_type = 'campaign' THEN
        SELECT COALESCE(jsonb_agg(ev), '[]'::jsonb)
        INTO v_events
        FROM (
            SELECT * FROM (
                SELECT 'audit' AS source, al.action AS event, al.details AS meta, al.ip_address AS ip, al.created_at
                FROM public.audit_logs al
                WHERE al.target_id = p_target_id::text
                UNION ALL
                SELECT 'ledger' AS source, l.entry_type AS event,
                       jsonb_build_object('amount', l.amount, 'balance_after', l.balance_after, 'reserved_after', l.reserved_after, 'description', l.description) AS meta,
                       NULL::text AS ip, l.created_at
                FROM public.advertiser_wallet_ledger l
                WHERE l.reference_id = p_target_id::text
                UNION ALL
                SELECT 'review' AS source, format('%s_%s', tr.reviewer_type, tr.decision) AS event,
                       jsonb_build_object('submission_id', tr.submission_id, 'reward', tr.reward_amount, 'reason', tr.reason) AS meta,
                       NULL::text AS ip, tr.created_at
                FROM public.task_reviews tr
                WHERE tr.campaign_id = p_target_id
                UNION ALL
                SELECT 'admin_note' AS source, format('note_%s', n.severity) AS event,
                       jsonb_build_object('note', n.note, 'severity', n.severity, 'created_by', n.created_by) AS meta,
                       NULL::text AS ip, n.created_at
                FROM public.admin_notes n
                WHERE n.target_type = 'campaign' AND n.target_id = p_target_id
            ) combined
            ORDER BY created_at DESC
            LIMIT v_limit
        ) ev;
    ELSE
        SELECT COALESCE(jsonb_agg(ev), '[]'::jsonb)
        INTO v_events
        FROM (
            SELECT * FROM (
                SELECT 'audit' AS source, al.action AS event, al.details AS meta, al.ip_address AS ip, al.created_at
                FROM public.audit_logs al
                WHERE al.target_id = p_target_id::text
                UNION ALL
                SELECT 'review' AS source, format('%s_%s', tr.reviewer_type, tr.decision) AS event,
                       jsonb_build_object('submission_id', tr.submission_id, 'reward', tr.reward_amount, 'reason', tr.reason) AS meta,
                       NULL::text AS ip, tr.created_at
                FROM public.task_reviews tr
                WHERE tr.task_id = p_target_id
                UNION ALL
                SELECT 'admin_note' AS source, format('note_%s', n.severity) AS event,
                       jsonb_build_object('note', n.note, 'severity', n.severity, 'created_by', n.created_by) AS meta,
                       NULL::text AS ip, n.created_at
                FROM public.admin_notes n
                WHERE n.target_type = 'task' AND n.target_id = p_target_id
            ) combined
            ORDER BY created_at DESC
            LIMIT v_limit
        ) ev;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'target_type', p_target_type,
        'target_id', p_target_id,
        'events', v_events
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_entity_timeline(TEXT, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_entity_timeline(TEXT, UUID, INTEGER) TO service_role;
