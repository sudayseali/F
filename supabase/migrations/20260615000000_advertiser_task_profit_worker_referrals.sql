-- ============================================================================
-- PAYVORA: PROFIT-BASIS WORKER REFERRAL COMMISSIONS FOR ADVERTISER TASKS
-- Migration: 20260615000000_advertiser_task_profit_worker_referrals.sql
-- ============================================================================
-- Solution 1 ("Xalka 1"):
--   1. Upgrade `public.atomic_wallet_credit` so `p_referral_base_amount` supports
--      full 8-decimal precision (`NUMERIC(20, 8)`) and enforces profit-basis
--      protection whenever `p_referral_base_amount < p_amount` (guarantees
--      Payvora NEVER loses money on 5%-fee advertiser campaigns even if global
--      commission_basis is misconfigured).
--   2. Update `advertiser_review_submission_atomic()`,
--      `auto_approve_stale_advertiser_submissions()`, and
--      `admin_override_advertiser_submission_atomic()` so upfront advertiser
--      tasks DO pay worker referrers their configured share (default 10%) strictly
--      from Payvora's net per-slot platform fee profit (`v_slot_profit`),
--      preserving 80%-90%+ net fee revenue for Payvora while crediting Coins
--      (and carrying sub-0.1 Coin remainder in `fractional_referral_remainder`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ENHANCE atomic_wallet_credit WITH 8-DECIMAL PROFIT BASE PRECISION
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC);

CREATE OR REPLACE FUNCTION public.atomic_wallet_credit(
    p_user_id UUID,
    p_amount NUMERIC(14, 4),
    p_type TEXT,
    p_idempotency_key TEXT,
    p_reference_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT NULL,
    p_skip_referral BOOLEAN DEFAULT false,
    p_referral_base_amount NUMERIC(20, 8) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user users%ROWTYPE;
    v_new_balance NUMERIC(14, 4);
    v_referrer_id UUID;
    v_referrer users%ROWTYPE;
    v_commission NUMERIC(14, 4) := 0.0000;
    v_exact_commission NUMERIC(20, 8) := 0.00000000;
    v_ref_pool NUMERIC(20, 8) := 0.00000000;
    v_new_remainder NUMERIC(20, 8) := 0.00000000;
    v_ref_before NUMERIC(14, 4);
    v_ref_after NUMERIC(14, 4);
    v_ref_idem_key TEXT;
    v_existing_tx transactions%ROWTYPE;
    v_ref_cfg JSONB;
    v_ref_active BOOLEAN := true;
    v_ref_pct NUMERIC(6, 2) := 10.0;
    v_ref_basis TEXT := 'payvora_profit';
    v_ref_base NUMERIC(20, 8) := 0.00000000;
    v_used_profit_basis BOOLEAN := false;
BEGIN
    IF p_amount <= 0 AND p_type != 'manual_adjustment' THEN
        RAISE EXCEPTION 'Credit amount must be greater than zero.';
    END IF;

    IF p_amount = 0 THEN
        RAISE EXCEPTION 'Adjustment amount cannot be zero.';
    END IF;

    SELECT * INTO v_user FROM users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found.';
    END IF;

    IF v_user.status = 'suspended' THEN
        RAISE EXCEPTION 'User account is suspended.';
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT * INTO v_existing_tx FROM transactions WHERE idempotency_key = p_idempotency_key;
        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'already_processed', true,
                'wallet_balance', v_user.wallet_balance,
                'referral_commission', 0
            );
        END IF;
    END IF;

    v_new_balance := v_user.wallet_balance + p_amount;

    IF v_new_balance < 0 THEN
        RAISE EXCEPTION 'Insufficient wallet balance for deduction.';
    END IF;

    BEGIN
        INSERT INTO transactions (
            user_id, amount, type, status, balance_before, balance_after,
            idempotency_key, reference_id, description
        ) VALUES (
            p_user_id, p_amount, p_type, 'completed', v_user.wallet_balance, v_new_balance,
            p_idempotency_key, p_reference_id, p_description
        );
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_processed', true,
            'wallet_balance', v_user.wallet_balance,
            'referral_commission', 0
        );
    END;

    UPDATE users
    SET wallet_balance = v_new_balance,
        total_earned = CASE WHEN p_amount > 0 THEN total_earned + p_amount ELSE total_earned END,
        last_active_at = NOW()
    WHERE id = p_user_id;

    -- Read runtime referral_config (Offerwall, surveys, platform tasks, & profit-basis advertiser tasks)
    IF NOT COALESCE(p_skip_referral, false) THEN
        SELECT value INTO v_ref_cfg FROM app_settings WHERE key = 'referral_config';
        IF v_ref_cfg IS NOT NULL THEN
            v_ref_active := COALESCE((v_ref_cfg->>'active')::boolean, true);
            v_ref_pct := LEAST(50.0, GREATEST(0.0, COALESCE((v_ref_cfg->>'commission_percent')::numeric, 10.0)));
            v_ref_basis := CASE
                WHEN COALESCE(v_ref_cfg->>'commission_basis', '') = 'user_reward' THEN 'user_reward'
                ELSE 'payvora_profit'
            END;
        END IF;

        IF v_ref_active AND v_ref_pct > 0 AND p_type IN ('task_reward', 'survey_reward', 'offer_reward') AND p_amount > 0 THEN
            SELECT referrer_id INTO v_referrer_id FROM referrals WHERE referred_user_id = p_user_id;
            IF v_referrer_id IS NOT NULL AND v_referrer_id != p_user_id THEN
                -- Always enforce profit basis if explicit profit cap is lower than user reward
                IF p_referral_base_amount IS NOT NULL AND (v_ref_basis = 'payvora_profit' OR p_referral_base_amount < p_amount) THEN
                    v_ref_base := GREATEST(0.00000000, p_referral_base_amount);
                    v_used_profit_basis := true;
                ELSE
                    v_ref_base := GREATEST(0.00000000, p_amount::numeric(20, 8));
                    v_used_profit_basis := false;
                END IF;

                v_exact_commission := ROUND(v_ref_base * (v_ref_pct / 100.0), 8);

                IF v_exact_commission > 0 THEN
                    SELECT * INTO v_referrer
                    FROM users
                    WHERE id = v_referrer_id
                    FOR UPDATE;

                    IF FOUND AND v_referrer.status != 'suspended' THEN
                        v_ref_pool := COALESCE(v_referrer.fractional_referral_remainder, 0.00000000) + v_exact_commission;
                        v_commission := TRUNC(v_ref_pool, 4);
                        v_new_remainder := v_ref_pool - v_commission;
                        v_ref_before := v_referrer.wallet_balance;
                        v_ref_after := v_referrer.wallet_balance + v_commission;

                        UPDATE users
                        SET wallet_balance = v_ref_after,
                            total_earned = total_earned + v_commission,
                            fractional_referral_remainder = v_new_remainder
                        WHERE id = v_referrer_id;

                        IF v_commission > 0 THEN
                            v_ref_idem_key := CASE
                                WHEN p_idempotency_key IS NOT NULL THEN 'ref_' || p_idempotency_key
                                ELSE NULL
                            END;

                            INSERT INTO transactions (
                                user_id, amount, type, status, balance_before, balance_after,
                                idempotency_key, reference_id, description
                            ) VALUES (
                                v_referrer_id, v_commission, 'referral_commission', 'completed',
                                v_ref_before, v_ref_after, v_ref_idem_key,
                                p_idempotency_key,
                                CASE
                                    WHEN v_used_profit_basis
                                        THEN format('%s%% referral share from Payvora profit (+%s Coins)', trim(to_char(v_ref_pct, 'FM990.##')), trim(to_char(ROUND(v_commission * 1000, 2), 'FM999,999,990.##')))
                                    ELSE format('%s%% referral bonus (+%s Coins)', trim(to_char(v_ref_pct, 'FM990.##')), trim(to_char(ROUND(v_commission * 1000, 2), 'FM999,999,990.##')))
                                END
                            )
                            ON CONFLICT (idempotency_key) DO NOTHING;

                            UPDATE referrals
                            SET total_commission_earned = total_commission_earned + v_commission
                            WHERE referrer_id = v_referrer_id AND referred_user_id = p_user_id;
                        END IF;
                    END IF;
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'credited_amount', p_amount,
        'wallet_balance', v_new_balance,
        'referral_commission', v_commission,
        'exact_referral_commission', v_exact_commission
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_wallet_credit(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, BOOLEAN, NUMERIC) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. UPDATE advertiser_review_submission_atomic() TO PAY PROFIT-BASIS REFERRAL
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.advertiser_review_submission_atomic(
    p_advertiser_id UUID,
    p_submission_id UUID,
    p_decision TEXT,
    p_reason TEXT DEFAULT NULL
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
    v_adv public.advertisers%ROWTYPE;
    v_wallet public.advertiser_wallets%ROWTYPE;
    v_new_completions INTEGER;
    v_is_upfront BOOLEAN := false;
    v_release_total NUMERIC(14, 4) := 0.0000;
    v_fee_portion NUMERIC(14, 4) := 0.0000;
    v_slot_profit NUMERIC(20, 8) := 0.00000000;
    v_new_reserved_wallet NUMERIC(14, 4);
    v_new_reserved_camp NUMERIC(14, 4);
    v_new_avail_wallet NUMERIC(14, 4);
    v_credit_res JSONB;
    v_pending_after INTEGER := 0;
    v_per_slot_cap NUMERIC(14, 4);
    v_required_hold NUMERIC(14, 4);
    v_auto_refund NUMERIC(14, 4) := 0.0000;
    v_clean_reason TEXT := NULLIF(LEFT(trim(COALESCE(p_reason, '')), 250), '');
BEGIN
    IF p_decision NOT IN ('approved', 'rejected') THEN
        RETURN jsonb_build_object('success', false, 'code', 'INVALID_DECISION', 'error', 'Decision must be approved or rejected.');
    END IF;

    SELECT * INTO v_adv FROM public.advertisers WHERE id = p_advertiser_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_NOT_FOUND', 'error', 'Advertiser account not found.');
    END IF;
    IF v_adv.status != 'active' THEN
        RETURN jsonb_build_object('success', false, 'code', 'ADVERTISER_SUSPENDED', 'error', 'Advertiser account is suspended.');
    END IF;

    SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'SUBMISSION_NOT_FOUND', 'error', 'Submission not found.');
    END IF;

    IF v_sub.status != 'pending' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ALREADY_REVIEWED',
            'error', format('Submission has already been %s.', v_sub.status)
        );
    END IF;

    SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'TASK_NOT_FOUND', 'error', 'Task not found.');
    END IF;

    IF COALESCE(v_task.source_type, 'admin') != 'advertiser'
       OR COALESCE(v_task.review_owner_type, 'admin') != 'advertiser'
       OR v_task.advertiser_id IS DISTINCT FROM p_advertiser_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHORIZED_TASK_OWNERSHIP',
            'error', 'Access denied: you can only review submissions for your own advertiser tasks.'
        );
    END IF;

    SELECT * INTO v_campaign
    FROM public.advertiser_campaigns
    WHERE task_id = v_task.id AND advertiser_id = p_advertiser_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'CAMPAIGN_NOT_FOUND', 'error', 'Associated advertiser campaign not found.');
    END IF;

    v_is_upfront := (COALESCE(v_campaign.billing_model, 'legacy_per_completion') = 'upfront_fee');
    SELECT * INTO v_wallet FROM public.advertiser_wallets WHERE advertiser_id = p_advertiser_id FOR UPDATE;

    IF p_decision = 'approved' THEN
        IF COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            RETURN jsonb_build_object('success', false, 'code', 'QUOTA_REACHED', 'error', 'All task completion slots are already filled.');
        END IF;

        IF v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            RETURN jsonb_build_object('success', false, 'code', 'INSUFFICIENT_RESERVED_FUNDS', 'error', 'Insufficient reserved campaign funds for payout.');
        END IF;

        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_is_upfront THEN
            v_release_total := v_task.reward;
            v_fee_portion := 0.0000;
            v_slot_profit := ROUND(
                GREATEST(
                    0.00000000,
                    COALESCE(
                        v_campaign.payvora_net_revenue,
                        GREATEST(0.00000000, COALESCE(v_campaign.platform_fee_amount, 0.0000) - COALESCE(v_campaign.referral_commission_amount, 0.00000000))
                    ) / GREATEST(1, COALESCE(v_campaign.total_slots, 1))
                ),
                8
            );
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
            v_slot_profit := GREATEST(0.00000000, v_fee_portion::numeric(20, 8));
        END IF;

        v_new_reserved_wallet := v_wallet.reserved_balance - v_release_total;
        v_new_reserved_camp := v_campaign.reserved_remaining - v_release_total;

        UPDATE public.submissions
        SET status = 'approved',
            admin_comment = COALESCE(v_clean_reason, 'Approved by advertiser'),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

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
        WHERE advertiser_id = p_advertiser_id;

        INSERT INTO public.advertiser_wallet_ledger (
            advertiser_id, entry_type, amount, balance_before, balance_after,
            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
        ) VALUES (
            p_advertiser_id,
            'campaign_payout',
            -v_task.reward,
            v_wallet.available_balance,
            v_wallet.available_balance,
            v_wallet.reserved_balance,
            v_wallet.reserved_balance - v_task.reward,
            format('adv_payout_%s', p_submission_id::text),
            'submission',
            p_submission_id::text,
            format('Worker payout for "%s" (submission %s)', LEFT(v_task.title, 60), LEFT(p_submission_id::text, 8))
        );

        IF v_fee_portion > 0 THEN
            INSERT INTO public.advertiser_wallet_ledger (
                advertiser_id, entry_type, amount, balance_before, balance_after,
                reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
            ) VALUES (
                p_advertiser_id,
                'fee_charge',
                -v_fee_portion,
                v_wallet.available_balance,
                v_wallet.available_balance,
                v_wallet.reserved_balance - v_task.reward,
                v_new_reserved_wallet,
                format('adv_fee_%s', p_submission_id::text),
                'submission',
                p_submission_id::text,
                format('Platform fee for "%s" completion', LEFT(v_task.title, 60))
            );
        END IF;

        -- Credit Worker wallet & pay worker referrer strictly from Payvora's per-slot profit (v_slot_profit)
        SELECT public.atomic_wallet_credit(
            v_sub.user_id,
            v_task.reward,
            'task_reward',
            format('sub_%s', p_submission_id),
            p_submission_id::text,
            format('Task completed: %s', v_task.title),
            false,
            v_slot_profit
        ) INTO v_credit_res;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'advertiser', p_advertiser_id, 'approved', v_clean_reason, v_task.reward
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_advertiser_id,
            'advertiser',
            'advertiser_submission_approved',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion,
                'payvora_profit_basis', v_slot_profit,
                'worker_referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0)
            )
        );

        IF v_is_upfront AND v_new_completions >= v_campaign.total_slots THEN
            PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
        END IF;

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            IF v_pending_after = 0 THEN
                IF v_new_reserved_camp > 0 THEN
                    v_auto_refund := LEAST(v_new_reserved_camp, v_new_reserved_wallet);
                    IF v_auto_refund > 0 THEN
                        v_new_avail_wallet := v_wallet.available_balance + v_auto_refund;
                        UPDATE public.advertiser_wallets
                        SET available_balance = v_new_avail_wallet,
                            reserved_balance = v_new_reserved_wallet - v_auto_refund,
                            total_refunded = total_refunded + v_auto_refund,
                            updated_at = NOW()
                        WHERE advertiser_id = p_advertiser_id;

                        UPDATE public.advertiser_campaigns
                        SET reserved_remaining = v_new_reserved_camp - v_auto_refund,
                            refunded_amount = refunded_amount + v_auto_refund,
                            updated_at = NOW()
                        WHERE id = v_campaign.id;

                        INSERT INTO public.advertiser_wallet_ledger (
                            advertiser_id, entry_type, amount, balance_before, balance_after,
                            reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                        ) VALUES (
                            p_advertiser_id,
                            'campaign_refund',
                            v_auto_refund,
                            v_wallet.available_balance,
                            v_new_avail_wallet,
                            v_new_reserved_wallet,
                            v_new_reserved_wallet - v_auto_refund,
                            format('camp_postrev_ref_%s_%s', v_campaign.id::text, p_submission_id::text),
                            'advertiser_campaign',
                            v_campaign.id::text,
                            'Released leftover reserved budget after final cancelled-campaign review'
                        );
                    END IF;
                END IF;
                IF v_is_upfront THEN
                    PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
                END IF;
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'approved',
            'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'reward_credited', v_task.reward,
            'payvora_profit_basis', v_slot_profit,
            'referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
            'worker_wallet_balance', COALESCE((v_credit_res->>'wallet_balance')::numeric, 0),
            'auto_refunded', v_auto_refund
        );

    ELSE
        UPDATE public.submissions
        SET status = 'rejected',
            admin_comment = COALESCE(v_clean_reason, 'Proof declined by advertiser'),
            reviewed_by = NULL,
            reviewed_at = NOW()
        WHERE id = p_submission_id;

        INSERT INTO public.task_reviews (
            submission_id, task_id, campaign_id, reviewer_type, reviewer_id, decision, reason, reward_amount
        ) VALUES (
            p_submission_id, v_task.id, v_campaign.id, 'advertiser', p_advertiser_id, 'rejected', v_clean_reason, 0.0000
        );

        INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, details)
        VALUES (
            p_advertiser_id,
            'advertiser',
            'advertiser_submission_rejected',
            'submission',
            p_submission_id::text,
            jsonb_build_object(
                'task_id', v_task.id,
                'campaign_id', v_campaign.id,
                'worker_id', v_sub.user_id,
                'reason', v_clean_reason
            )
        );

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after FROM public.submissions WHERE task_id = v_task.id AND status = 'pending';
            IF v_campaign.reserved_remaining > 0 THEN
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
                    WHERE advertiser_id = p_advertiser_id;

                    UPDATE public.advertiser_campaigns
                    SET reserved_remaining = reserved_remaining - v_auto_refund,
                        refunded_amount = refunded_amount + v_auto_refund,
                        updated_at = NOW()
                    WHERE id = v_campaign.id;

                    INSERT INTO public.advertiser_wallet_ledger (
                        advertiser_id, entry_type, amount, balance_before, balance_after,
                        reserved_before, reserved_after, idempotency_key, reference_type, reference_id, description
                    ) VALUES (
                        p_advertiser_id,
                        'campaign_refund',
                        v_auto_refund,
                        v_wallet.available_balance,
                        v_new_avail_wallet,
                        v_wallet.reserved_balance,
                        v_new_reserved_wallet,
                        format('camp_rej_ref_%s_%s', v_campaign.id::text, p_submission_id::text),
                        'advertiser_campaign',
                        v_campaign.id::text,
                        'Refunded unreserved worker budget after rejecting pending submission on cancelled campaign'
                    );
                END IF;
            END IF;
            IF v_is_upfront AND v_pending_after = 0 THEN
                PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'decision', 'rejected',
            'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
            'submission_id', p_submission_id,
            'task_id', v_task.id,
            'task_title', v_task.title,
            'worker_id', v_sub.user_id,
            'reason', v_clean_reason,
            'auto_refunded', v_auto_refund
        );
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.advertiser_review_submission_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advertiser_review_submission_atomic(UUID, UUID, TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. UPDATE auto_approve_stale_advertiser_submissions() FOR PROFIT-BASIS REFERRAL
-- ----------------------------------------------------------------------------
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
    v_is_upfront BOOLEAN := false;
    v_new_completions INTEGER;
    v_release_total NUMERIC(14, 4);
    v_fee_portion NUMERIC(14, 4);
    v_slot_profit NUMERIC(20, 8) := 0.00000000;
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
        SELECT * INTO v_sub
        FROM public.submissions
        WHERE id = v_cand.id AND status = 'pending'
        FOR UPDATE SKIP LOCKED;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
        IF NOT FOUND
           OR COALESCE(v_task.source_type, 'admin') != 'advertiser'
           OR v_task.advertiser_id IS NULL
           OR COALESCE(v_task.current_completions, 0) >= COALESCE(v_task.max_completions, 1) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_adv FROM public.advertisers WHERE id = v_task.advertiser_id FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        SELECT * INTO v_campaign
        FROM public.advertiser_campaigns
        WHERE task_id = v_task.id AND advertiser_id = v_task.advertiser_id
        FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        SELECT * INTO v_wallet
        FROM public.advertiser_wallets
        WHERE advertiser_id = v_task.advertiser_id
        FOR UPDATE;
        IF NOT FOUND OR v_campaign.reserved_remaining < v_task.reward OR v_wallet.reserved_balance < v_task.reward THEN
            CONTINUE;
        END IF;

        v_payout_key := format('adv_payout_%s', v_sub.id::text);
        IF EXISTS (SELECT 1 FROM public.advertiser_wallet_ledger WHERE idempotency_key = v_payout_key) THEN
            CONTINUE;
        END IF;

        v_is_upfront := (COALESCE(v_campaign.billing_model, 'legacy_per_completion') = 'upfront_fee');
        v_new_completions := COALESCE(v_task.current_completions, 0) + 1;

        IF v_is_upfront THEN
            v_release_total := v_task.reward;
            v_fee_portion := 0.0000;
            v_slot_profit := ROUND(
                GREATEST(
                    0.00000000,
                    COALESCE(
                        v_campaign.payvora_net_revenue,
                        GREATEST(0.00000000, COALESCE(v_campaign.platform_fee_amount, 0.0000) - COALESCE(v_campaign.referral_commission_amount, 0.00000000))
                    ) / GREATEST(1, COALESCE(v_campaign.total_slots, 1))
                ),
                8
            );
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
            v_slot_profit := GREATEST(0.00000000, v_fee_portion::numeric(20, 8));
        END IF;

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
            format('Task auto-approved (%sh SLA): %s', v_sla_hours, v_task.title),
            false,
            v_slot_profit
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
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'advertiser_id', v_task.advertiser_id,
                'worker_id', v_sub.user_id,
                'worker_reward', v_task.reward,
                'platform_fee', v_fee_portion,
                'payvora_profit_basis', v_slot_profit,
                'worker_referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
                'sla_hours', v_sla_hours
            )
        );

        IF v_is_upfront AND v_new_completions >= v_campaign.total_slots THEN
            PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
        END IF;

        IF v_campaign.status IN ('cancelled', 'suspended') THEN
            SELECT COUNT(*) INTO v_pending_after
            FROM public.submissions
            WHERE task_id = v_task.id AND status = 'pending';

            IF v_pending_after = 0 THEN
                IF v_new_reserved_camp > 0 THEN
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
                IF v_is_upfront THEN
                    PERFORM public.release_advertiser_referral_commission_atomic(v_campaign.id);
                END IF;
            END IF;
        END IF;

        v_processed := v_processed || jsonb_build_array(
            jsonb_build_object(
                'submission_id', v_sub.id,
                'task_id', v_task.id,
                'task_title', v_task.title,
                'campaign_id', v_campaign.id,
                'billing_model', COALESCE(v_campaign.billing_model, 'legacy_per_completion'),
                'worker_id', v_sub.user_id,
                'advertiser_id', v_task.advertiser_id,
                'advertiser_telegram_id', v_adv.telegram_id,
                'reward_usd', v_task.reward,
                'payvora_profit_basis', v_slot_profit,
                'referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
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

-- ----------------------------------------------------------------------------
-- 4. UPDATE admin_override_advertiser_submission_atomic() FOR PROFIT-BASIS REFERRAL
-- ----------------------------------------------------------------------------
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
    v_slot_profit NUMERIC(20, 8) := 0.00000000;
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
            v_slot_profit := ROUND(
                GREATEST(
                    0.00000000,
                    COALESCE(
                        v_campaign.payvora_net_revenue,
                        GREATEST(0.00000000, COALESCE(v_campaign.platform_fee_amount, 0.0000) - COALESCE(v_campaign.referral_commission_amount, 0.00000000))
                    ) / GREATEST(1, COALESCE(v_campaign.total_slots, 1))
                ),
                8
            );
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
            v_slot_profit := GREATEST(0.00000000, v_fee_portion::numeric(20, 8));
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
            false,
            v_slot_profit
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
                'payvora_profit_basis', v_slot_profit,
                'worker_referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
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
            'payvora_profit_basis', v_slot_profit,
            'referral_commission', COALESCE((v_credit_res->>'referral_commission')::numeric, 0),
            'advertiser_id', v_task.advertiser_id
        );
    ELSE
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
