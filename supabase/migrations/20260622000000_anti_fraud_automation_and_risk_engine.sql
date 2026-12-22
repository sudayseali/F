-- ============================================================================
-- Migration: Anti-Fraud Automation, VPN Auto-Escalation & Dynamic Risk Engine
-- ============================================================================
-- Adds configurable ON/OFF automated fraud enforcement, VPN strike escalation,
-- country-hopping detection, per-user dynamic Risk Score (0-100), withdrawal
-- risk annotations, offer reversal kill-switch, and admin whitelist overrides.
-- ============================================================================

-- 1. Extend public.users with cooldown, withdrawal freeze, whitelist & geo tracking
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS fraud_whitelisted BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS fraud_whitelisted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS fraud_whitelisted_by UUID,
    ADD COLUMN IF NOT EXISTS fraud_whitelist_note TEXT,
    ADD COLUMN IF NOT EXISTS offer_cooldown_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS offer_cooldown_reason TEXT,
    ADD COLUMN IF NOT EXISTS withdrawals_frozen BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS withdrawals_frozen_reason TEXT,
    ADD COLUMN IF NOT EXISTS last_country_changed_at TIMESTAMPTZ;

-- 2. Extend public.withdrawals with computed risk annotations
ALTER TABLE public.withdrawals
    ADD COLUMN IF NOT EXISTS risk_score INTEGER,
    ADD COLUMN IF NOT EXISTS risk_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS is_high_risk BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_withdrawals_high_risk_pending
    ON public.withdrawals(is_high_risk, requested_at DESC)
    WHERE status = 'pending';

-- 3. Create structured user_fraud_events ledger (supports deduped strikes & analytics)
CREATE TABLE IF NOT EXISTS public.user_fraud_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'vpn_block',
            'country_hopping',
            'offer_chargeback',
            'auto_cooldown',
            'auto_review',
            'withdrawal_high_risk',
            'offer_kill_switch'
        )
    ),
    context TEXT,
    ip_hash TEXT,
    country_code TEXT,
    prev_country_code TEXT,
    risk_score INTEGER,
    dedup_key TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_fraud_events_user_type_time
    ON public.user_fraud_events(user_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_fraud_events_dedup
    ON public.user_fraud_events(user_id, dedup_key, created_at DESC)
    WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_fraud_events_recent_type
    ON public.user_fraud_events(event_type, created_at DESC);

ALTER TABLE public.user_fraud_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_fraud_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_fraud_events TO service_role;

-- 4. Upgrade anti_fraud_config in app_settings safely (preserving any existing keys)
INSERT INTO public.app_settings (key, value, description, updated_at)
VALUES (
    'anti_fraud_config',
    jsonb_build_object(
        'vpn_detection_enabled', true,
        'max_daily_withdrawals', 3,
        'block_vpn_on_offers', true,
        'block_vpn_on_tasks', true,
        'block_vpn_on_checkin', true,
        'block_vpn_on_withdraw', true,
        'block_vpn_on_auth', false,
        'block_hosting_ips', true,
        'vpn_risk_threshold', 66,
        'strict_fail_closed', false,
        'auto_escalate_vpn_enabled', true,
        'vpn_cooldown_strikes_24h', 3,
        'vpn_cooldown_minutes', 120,
        'vpn_auto_suspend_strikes_24h', 5,
        'vpn_auto_suspend_mode', 'under_review',
        'country_hopping_detection_enabled', true,
        'country_hopping_block_enabled', false,
        'country_hopping_window_hours', 2,
        'country_hopping_distinct_24h_limit', 3,
        'risk_scoring_enabled', true,
        'auto_hold_high_risk_withdrawals', true,
        'high_risk_threshold', 60,
        'auto_pause_high_reversal_offers', true,
        'offer_reversal_min_conversions', 5,
        'offer_reversal_rate_threshold_percent', 40,
        'auto_flag_chargeback_users', true,
        'user_reversal_review_threshold', 2,
        'telegram_admin_alerts_enabled', true,
        'telegram_alert_chat_ids', '[]'::jsonb
    ),
    'Multi-layer VPN, Proxy, auto-escalation, and anti-fraud controls',
    NOW()
)
ON CONFLICT (key) DO UPDATE
SET value = jsonb_build_object(
        'vpn_detection_enabled', true,
        'max_daily_withdrawals', 3,
        'block_vpn_on_offers', true,
        'block_vpn_on_tasks', true,
        'block_vpn_on_checkin', true,
        'block_vpn_on_withdraw', true,
        'block_vpn_on_auth', false,
        'block_hosting_ips', true,
        'vpn_risk_threshold', 66,
        'strict_fail_closed', false,
        'auto_escalate_vpn_enabled', true,
        'vpn_cooldown_strikes_24h', 3,
        'vpn_cooldown_minutes', 120,
        'vpn_auto_suspend_strikes_24h', 5,
        'vpn_auto_suspend_mode', 'under_review',
        'country_hopping_detection_enabled', true,
        'country_hopping_block_enabled', false,
        'country_hopping_window_hours', 2,
        'country_hopping_distinct_24h_limit', 3,
        'risk_scoring_enabled', true,
        'auto_hold_high_risk_withdrawals', true,
        'high_risk_threshold', 60,
        'auto_pause_high_reversal_offers', true,
        'offer_reversal_min_conversions', 5,
        'offer_reversal_rate_threshold_percent', 40,
        'auto_flag_chargeback_users', true,
        'user_reversal_review_threshold', 2,
        'telegram_admin_alerts_enabled', true,
        'telegram_alert_chat_ids', '[]'::jsonb
    ) || COALESCE(public.app_settings.value, '{}'::jsonb),
    updated_at = NOW();

-- 5. RPC: Record deduped VPN strike and apply configurable auto-escalation
CREATE OR REPLACE FUNCTION public.record_vpn_strike_and_evaluate(
    p_user_id UUID,
    p_ip_hash TEXT,
    p_context TEXT,
    p_risk_score INTEGER DEFAULT 0,
    p_is_tor BOOLEAN DEFAULT false,
    p_reason TEXT DEFAULT NULL,
    p_auto_escalate BOOLEAN DEFAULT true,
    p_cooldown_strikes INTEGER DEFAULT 3,
    p_cooldown_minutes INTEGER DEFAULT 120,
    p_suspend_strikes INTEGER DEFAULT 5,
    p_suspend_mode TEXT DEFAULT 'under_review'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user RECORD;
    v_dedup_key TEXT;
    v_recently_recorded BOOLEAN := false;
    v_strikes_24h INTEGER := 0;
    v_cooldown_until TIMESTAMPTZ;
    v_new_status TEXT;
    v_new_susp_type TEXT;
    v_susp_until TIMESTAMPTZ := NULL;
    v_case_id TEXT;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('action_taken', 'none', 'strikes_24h', 0);
    END IF;

    SELECT
        id,
        telegram_id,
        username,
        status,
        fraud_whitelisted,
        offer_cooldown_until,
        suspension_case_id
    INTO v_user
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('action_taken', 'none', 'strikes_24h', 0);
    END IF;

    IF COALESCE(v_user.fraud_whitelisted, false) = true THEN
        RETURN jsonb_build_object(
            'action_taken', 'whitelisted',
            'whitelisted', true,
            'strikes_24h', 0
        );
    END IF;

    v_dedup_key := format('vpn:%s:%s', COALESCE(NULLIF(trim(p_ip_hash), ''), 'unknown'), COALESCE(NULLIF(trim(p_context), ''), 'any'));

    SELECT EXISTS (
        SELECT 1
        FROM public.user_fraud_events e
        WHERE e.user_id = p_user_id
          AND e.event_type = 'vpn_block'
          AND e.dedup_key = v_dedup_key
          AND e.created_at >= NOW() - INTERVAL '10 minutes'
    ) INTO v_recently_recorded;

    IF NOT v_recently_recorded THEN
        INSERT INTO public.user_fraud_events (
            user_id,
            event_type,
            context,
            ip_hash,
            risk_score,
            dedup_key,
            details
        ) VALUES (
            p_user_id,
            'vpn_block',
            p_context,
            NULLIF(trim(p_ip_hash), ''),
            GREATEST(0, LEAST(100, COALESCE(p_risk_score, 0))),
            v_dedup_key,
            jsonb_build_object(
                'isTor', COALESCE(p_is_tor, false),
                'reason', COALESCE(p_reason, 'VPN/Proxy blocked')
            )
        );
    END IF;

    SELECT COUNT(*)::integer
    INTO v_strikes_24h
    FROM public.user_fraud_events e
    WHERE e.user_id = p_user_id
      AND e.event_type = 'vpn_block'
      AND e.created_at >= NOW() - INTERVAL '24 hours';

    IF NOT COALESCE(p_auto_escalate, true) THEN
        RETURN jsonb_build_object(
            'action_taken', 'recorded_only',
            'deduped', v_recently_recorded,
            'strikes_24h', v_strikes_24h
        );
    END IF;

    -- Tier 3: Escalate to Under Review or Temporary 24h Suspension
    IF v_user.status = 'active' AND (
        v_strikes_24h >= GREATEST(2, COALESCE(p_suspend_strikes, 5))
        OR (COALESCE(p_is_tor, false) = true AND v_strikes_24h >= 2)
    ) THEN
        IF COALESCE(p_suspend_mode, 'under_review') = 'temporary_24h' THEN
            v_new_status := 'suspended';
            v_new_susp_type := 'temporary';
            v_susp_until := NOW() + INTERVAL '24 hours';
        ELSE
            v_new_status := 'under_review';
            v_new_susp_type := 'under_review';
            v_susp_until := NULL;
        END IF;

        v_case_id := COALESCE(
            NULLIF(v_user.suspension_case_id, ''),
            'PV-' || UPPER(SUBSTRING(REPLACE(p_user_id::text, '-', '') FROM 1 FOR 5))
        );

        UPDATE public.users
        SET status = v_new_status,
            suspension_type = v_new_susp_type,
            suspension_reason = format('Automated security review: %s VPN/Proxy attempts detected within 24 hours.', v_strikes_24h),
            suspension_case_id = v_case_id,
            suspended_at = NOW(),
            suspended_until = v_susp_until,
            suspension_appeal_allowed = true,
            token_version = COALESCE(token_version, 0) + 1
        WHERE id = p_user_id;

        INSERT INTO public.user_fraud_events (
            user_id, event_type, context, ip_hash, risk_score, details
        ) VALUES (
            p_user_id,
            'auto_review',
            p_context,
            NULLIF(trim(p_ip_hash), ''),
            GREATEST(0, LEAST(100, COALESCE(p_risk_score, 0))),
            jsonb_build_object(
                'strikes_24h', v_strikes_24h,
                'mode', v_new_susp_type,
                'case_id', v_case_id,
                'isTor', COALESCE(p_is_tor, false)
            )
        );

        INSERT INTO public.audit_logs (
            actor_id, actor_type, action, target_type, target_id, details
        ) VALUES (
            p_user_id,
            'system',
            'vpn_auto_escalated_review',
            'user',
            p_user_id::text,
            jsonb_build_object(
                'strikes_24h', v_strikes_24h,
                'status', v_new_status,
                'suspension_type', v_new_susp_type,
                'case_id', v_case_id,
                'context', p_context
            )
        );

        RETURN jsonb_build_object(
            'action_taken', 'auto_suspended',
            'strikes_24h', v_strikes_24h,
            'status', v_new_status,
            'suspension_type', v_new_susp_type,
            'case_id', v_case_id,
            'telegram_id', v_user.telegram_id,
            'username', v_user.username
        );
    END IF;

    -- Tier 2: Temporary Offer/Task Cooldown
    IF v_user.status = 'active' AND v_strikes_24h >= GREATEST(2, COALESCE(p_cooldown_strikes, 3)) THEN
        v_cooldown_until := GREATEST(
            COALESCE(v_user.offer_cooldown_until, NOW()),
            NOW() + make_interval(mins => GREATEST(15, LEAST(1440, COALESCE(p_cooldown_minutes, 120))))
        );

        UPDATE public.users
        SET offer_cooldown_until = v_cooldown_until,
            offer_cooldown_reason = format('Temporary cooldown after %s VPN/Proxy attempts in 24h', v_strikes_24h)
        WHERE id = p_user_id;

        IF NOT v_recently_recorded THEN
            INSERT INTO public.user_fraud_events (
                user_id, event_type, context, ip_hash, risk_score, details
            ) VALUES (
                p_user_id,
                'auto_cooldown',
                p_context,
                NULLIF(trim(p_ip_hash), ''),
                GREATEST(0, LEAST(100, COALESCE(p_risk_score, 0))),
                jsonb_build_object(
                    'strikes_24h', v_strikes_24h,
                    'cooldown_until', v_cooldown_until
                )
            );
        END IF;

        RETURN jsonb_build_object(
            'action_taken', 'cooldown',
            'deduped', v_recently_recorded,
            'strikes_24h', v_strikes_24h,
            'cooldown_until', v_cooldown_until,
            'telegram_id', v_user.telegram_id,
            'username', v_user.username
        );
    END IF;

    RETURN jsonb_build_object(
        'action_taken', 'strike_recorded',
        'deduped', v_recently_recorded,
        'strikes_24h', v_strikes_24h
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_vpn_strike_and_evaluate(UUID, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_vpn_strike_and_evaluate(UUID, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, TEXT) TO service_role;

-- 6. RPC: Record country transitions and detect Country-Hopping / Impossible Travel
CREATE OR REPLACE FUNCTION public.record_country_event_and_check_hopping(
    p_user_id UUID,
    p_new_country TEXT,
    p_window_hours INTEGER DEFAULT 2,
    p_distinct_limit INTEGER DEFAULT 3,
    p_block_enabled BOOLEAN DEFAULT false,
    p_cooldown_minutes INTEGER DEFAULT 360
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user RECORD;
    v_clean_cc TEXT := UPPER(TRIM(COALESCE(p_new_country, '')));
    v_prev_cc TEXT;
    v_ref_time TIMESTAMPTZ;
    v_minutes_apart INTEGER := NULL;
    v_distinct_24h INTEGER := 1;
    v_hopping_detected BOOLEAN := false;
    v_blocked BOOLEAN := false;
    v_dedup_key TEXT;
    v_recently_logged BOOLEAN := false;
BEGIN
    IF p_user_id IS NULL OR v_clean_cc !~ '^[A-Z]{2}$' THEN
        RETURN jsonb_build_object('hopping_detected', false, 'blocked', false);
    END IF;

    SELECT
        id,
        telegram_id,
        username,
        last_country_code,
        last_country_changed_at,
        last_active_at,
        fraud_whitelisted
    INTO v_user
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('hopping_detected', false, 'blocked', false);
    END IF;

    IF COALESCE(v_user.fraud_whitelisted, false) = true THEN
        UPDATE public.users
        SET last_country_code = v_clean_cc
        WHERE id = p_user_id AND (last_country_code IS DISTINCT FROM v_clean_cc);
        RETURN jsonb_build_object('hopping_detected', false, 'blocked', false, 'whitelisted', true);
    END IF;

    v_prev_cc := UPPER(TRIM(COALESCE(v_user.last_country_code, '')));
    IF v_prev_cc ~ '^[A-Z]{2}$' AND v_prev_cc <> v_clean_cc THEN
        v_ref_time := COALESCE(v_user.last_country_changed_at, v_user.last_active_at);
        IF v_ref_time IS NOT NULL THEN
            v_minutes_apart := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - v_ref_time)) / 60.0)::integer);
            IF v_minutes_apart <= (GREATEST(1, LEAST(24, COALESCE(p_window_hours, 2))) * 60) THEN
                v_hopping_detected := true;
            END IF;
        END IF;

        UPDATE public.users
        SET last_country_code = v_clean_cc,
            last_country_changed_at = NOW()
        WHERE id = p_user_id;
    ELSIF v_prev_cc = '' THEN
        UPDATE public.users
        SET last_country_code = v_clean_cc,
            last_country_changed_at = NOW()
        WHERE id = p_user_id;
    END IF;

    IF v_hopping_detected THEN
        v_dedup_key := format('hop:%s:%s', v_prev_cc, v_clean_cc);
        SELECT EXISTS (
            SELECT 1
            FROM public.user_fraud_events e
            WHERE e.user_id = p_user_id
              AND e.event_type = 'country_hopping'
              AND e.dedup_key = v_dedup_key
              AND e.created_at >= NOW() - INTERVAL '30 minutes'
        ) INTO v_recently_logged;

        IF NOT v_recently_logged THEN
            INSERT INTO public.user_fraud_events (
                user_id,
                event_type,
                context,
                country_code,
                prev_country_code,
                dedup_key,
                details
            ) VALUES (
                p_user_id,
                'country_hopping',
                'geo_guard',
                v_clean_cc,
                v_prev_cc,
                v_dedup_key,
                jsonb_build_object(
                    'from', v_prev_cc,
                    'to', v_clean_cc,
                    'minutesApart', v_minutes_apart
                )
            );

            INSERT INTO public.audit_logs (
                actor_id, actor_type, action, target_type, target_id, details
            ) VALUES (
                p_user_id,
                'system',
                'country_hopping_detected',
                'user',
                p_user_id::text,
                jsonb_build_object(
                    'from', v_prev_cc,
                    'to', v_clean_cc,
                    'minutesApart', v_minutes_apart
                )
            );
        END IF;
    END IF;

    SELECT COUNT(DISTINCT cc)::integer
    INTO v_distinct_24h
    FROM (
        SELECT v_clean_cc AS cc
        UNION ALL
        SELECT e.country_code AS cc
        FROM public.user_fraud_events e
        WHERE e.user_id = p_user_id
          AND e.event_type = 'country_hopping'
          AND e.created_at >= NOW() - INTERVAL '24 hours'
          AND e.country_code IS NOT NULL
        UNION ALL
        SELECT e.prev_country_code AS cc
        FROM public.user_fraud_events e
        WHERE e.user_id = p_user_id
          AND e.event_type = 'country_hopping'
          AND e.created_at >= NOW() - INTERVAL '24 hours'
          AND e.prev_country_code IS NOT NULL
    ) sub;

    IF COALESCE(p_block_enabled, false) = true AND v_distinct_24h >= GREATEST(2, COALESCE(p_distinct_limit, 3)) THEN
        v_blocked := true;
        UPDATE public.users
        SET offer_cooldown_until = GREATEST(
                COALESCE(offer_cooldown_until, NOW()),
                NOW() + make_interval(mins => GREATEST(30, LEAST(1440, COALESCE(p_cooldown_minutes, 360))))
            ),
            offer_cooldown_reason = format('Frequent country changes detected (%s countries in 24h)', v_distinct_24h)
        WHERE id = p_user_id;
    END IF;

    RETURN jsonb_build_object(
        'hopping_detected', v_hopping_detected,
        'blocked', v_blocked,
        'from_country', NULLIF(v_prev_cc, ''),
        'to_country', v_clean_cc,
        'minutes_apart', v_minutes_apart,
        'distinct_countries_24h', v_distinct_24h,
        'telegram_id', v_user.telegram_id,
        'username', v_user.username
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_country_event_and_check_hopping(UUID, TEXT, INTEGER, INTEGER, BOOLEAN, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_country_event_and_check_hopping(UUID, TEXT, INTEGER, INTEGER, BOOLEAN, INTEGER) TO service_role;

-- 7. RPC: Batch User Risk Evaluator (0-100) for Withdrawals, Users & Alerts
CREATE OR REPLACE FUNCTION public.get_admin_users_risk_batch(
    p_user_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows JSONB := '[]'::jsonb;
BEGIN
    IF p_user_ids IS NULL OR array_length(p_user_ids, 1) IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(scored), '[]'::jsonb)
    INTO v_rows
    FROM (
        WITH target_users AS (
            SELECT
                u.id,
                u.telegram_id,
                u.username,
                u.first_name,
                u.status,
                u.wallet_balance,
                u.last_ip_hash,
                u.last_country_code,
                u.offer_cooldown_until,
                u.withdrawals_frozen,
                u.withdrawals_frozen_reason,
                COALESCE(u.fraud_whitelisted, false) AS fraud_whitelisted
            FROM public.users u
            WHERE u.id = ANY(p_user_ids)
        ),
        vpn_counts AS (
            SELECT
                user_id,
                COUNT(*)::integer AS cnt
            FROM (
                SELECT e.user_id, e.created_at
                FROM public.user_fraud_events e
                WHERE e.user_id = ANY(p_user_ids)
                  AND e.event_type = 'vpn_block'
                  AND e.created_at >= NOW() - INTERVAL '7 days'
            ) t
            GROUP BY user_id
        ),
        audit_vpn_fallback AS (
            SELECT
                al.actor_id AS user_id,
                COUNT(*)::integer AS cnt
            FROM public.audit_logs al
            WHERE al.actor_id = ANY(p_user_ids)
              AND al.action = 'vpn_access_blocked'
              AND al.created_at >= NOW() - INTERVAL '7 days'
            GROUP BY al.actor_id
        ),
        hop_counts AS (
            SELECT
                e.user_id,
                COUNT(*)::integer AS cnt
            FROM public.user_fraud_events e
            WHERE e.user_id = ANY(p_user_ids)
              AND e.event_type = 'country_hopping'
              AND e.created_at >= NOW() - INTERVAL '7 days'
            GROUP BY e.user_id
        ),
        rev_counts AS (
            SELECT
                oc.user_id,
                COUNT(*)::integer AS cnt
            FROM public.offer_completions oc
            WHERE oc.user_id = ANY(p_user_ids)
              AND oc.status IN ('reversed', 'partially_reversed')
              AND oc.created_at >= NOW() - INTERVAL '30 days'
            GROUP BY oc.user_id
        ),
        ip_clusters AS (
            SELECT
                tu.id AS user_id,
                (
                    SELECT COUNT(*)::integer
                    FROM public.users u2
                    WHERE u2.last_ip_hash = tu.last_ip_hash
                ) AS shared_ip_count
            FROM target_users tu
            WHERE tu.last_ip_hash IS NOT NULL AND length(tu.last_ip_hash) >= 16
        ),
        wallet_clusters AS (
            SELECT
                w1.user_id,
                MAX(addr_cnt)::integer AS max_shared_wallet_users
            FROM (
                SELECT
                    w.user_id,
                    LOWER(TRIM(w.wallet_address)) AS norm_addr
                FROM public.withdrawals w
                WHERE w.user_id = ANY(p_user_ids)
                  AND w.wallet_address IS NOT NULL
                GROUP BY w.user_id, LOWER(TRIM(w.wallet_address))
            ) w1
            JOIN (
                SELECT
                    LOWER(TRIM(w2.wallet_address)) AS norm_addr,
                    COUNT(DISTINCT w2.user_id)::integer AS addr_cnt
                FROM public.withdrawals w2
                WHERE w2.wallet_address IS NOT NULL
                GROUP BY LOWER(TRIM(w2.wallet_address))
                HAVING COUNT(DISTINCT w2.user_id) >= 2
            ) w2c ON w2c.norm_addr = w1.norm_addr
            GROUP BY w1.user_id
        ),
        proof_reuse AS (
            SELECT
                s.user_id,
                COUNT(*)::integer AS cnt
            FROM public.submissions s
            WHERE s.user_id = ANY(p_user_ids)
              AND s.proof_hash IS NOT NULL
              AND EXISTS (
                  SELECT 1
                  FROM public.submissions s2
                  WHERE s2.proof_hash = s.proof_hash
                    AND s2.user_id <> s.user_id
              )
            GROUP BY s.user_id
        ),
        combined AS (
            SELECT
                tu.*,
                GREATEST(COALESCE(vc.cnt, 0), COALESCE(avf.cnt, 0)) AS vpn_strikes_7d,
                COALESCE(hc.cnt, 0) AS country_hops_7d,
                COALESCE(rc.cnt, 0) AS reversals_30d,
                COALESCE(ic.shared_ip_count, 1) AS shared_ip_count,
                COALESCE(wc.max_shared_wallet_users, 1) AS shared_wallet_count,
                COALESCE(pr.cnt, 0) AS reused_proof_count
            FROM target_users tu
            LEFT JOIN vpn_counts vc ON vc.user_id = tu.id
            LEFT JOIN audit_vpn_fallback avf ON avf.user_id = tu.id
            LEFT JOIN hop_counts hc ON hc.user_id = tu.id
            LEFT JOIN rev_counts rc ON rc.user_id = tu.id
            LEFT JOIN ip_clusters ic ON ic.user_id = tu.id
            LEFT JOIN wallet_clusters wc ON wc.user_id = tu.id
            LEFT JOIN proof_reuse pr ON pr.user_id = tu.id
        ),
        calculated AS (
            SELECT
                c.*,
                CASE
                    WHEN c.fraud_whitelisted THEN 0
                    ELSE LEAST(
                        100,
                        LEAST(45, c.vpn_strikes_7d * 15)
                        + LEAST(40, c.country_hops_7d * 20)
                        + LEAST(50, c.reversals_30d * 25)
                        + CASE WHEN c.shared_ip_count >= 2 THEN 20 ELSE 0 END
                        + CASE WHEN c.shared_wallet_count >= 2 THEN 30 ELSE 0 END
                        + CASE WHEN c.reused_proof_count >= 1 THEN 25 ELSE 0 END
                    )
                END AS risk_score
            FROM combined c
        )
        SELECT jsonb_build_object(
            'user_id', calc.id,
            'telegram_id', calc.telegram_id,
            'username', calc.username,
            'first_name', calc.first_name,
            'status', calc.status,
            'wallet_balance', COALESCE(calc.wallet_balance, 0),
            'last_country_code', calc.last_country_code,
            'offer_cooldown_until', calc.offer_cooldown_until,
            'withdrawals_frozen', calc.withdrawals_frozen,
            'withdrawals_frozen_reason', calc.withdrawals_frozen_reason,
            'fraud_whitelisted', calc.fraud_whitelisted,
            'risk_score', calc.risk_score,
            'risk_level', CASE
                WHEN calc.fraud_whitelisted THEN 'whitelisted'
                WHEN calc.risk_score >= 80 THEN 'critical'
                WHEN calc.risk_score >= 60 THEN 'high'
                WHEN calc.risk_score >= 30 THEN 'medium'
                ELSE 'low'
            END,
            'vpn_strikes_7d', calc.vpn_strikes_7d,
            'country_hops_7d', calc.country_hops_7d,
            'reversals_30d', calc.reversals_30d,
            'shared_ip_count', calc.shared_ip_count,
            'shared_wallet_count', calc.shared_wallet_count,
            'reused_proof_count', calc.reused_proof_count,
            'risk_reasons', (
                SELECT COALESCE(jsonb_agg(r), '[]'::jsonb)
                FROM (
                    SELECT format('%s VPN blocks (7d)', calc.vpn_strikes_7d) AS r WHERE calc.vpn_strikes_7d > 0
                    UNION ALL
                    SELECT format('%s country hops (7d)', calc.country_hops_7d) AS r WHERE calc.country_hops_7d > 0
                    UNION ALL
                    SELECT format('%s offer chargebacks (30d)', calc.reversals_30d) AS r WHERE calc.reversals_30d > 0
                    UNION ALL
                    SELECT format('Shared IP (%s accounts)', calc.shared_ip_count) AS r WHERE calc.shared_ip_count >= 2
                    UNION ALL
                    SELECT format('Shared wallet (%s accounts)', calc.shared_wallet_count) AS r WHERE calc.shared_wallet_count >= 2
                    UNION ALL
                    SELECT format('Reused screenshot proof (%s)', calc.reused_proof_count) AS r WHERE calc.reused_proof_count > 0
                ) reasons
            )
        ) AS scored
        FROM calculated calc
    ) q;

    RETURN v_rows;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_users_risk_batch(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_users_risk_batch(UUID[]) TO service_role;

-- 8. RPC: Admin High-Risk Queue (discover top risky users across entire platform)
CREATE OR REPLACE FUNCTION public.get_admin_user_risk_queue(
    p_limit INTEGER DEFAULT 50,
    p_min_score INTEGER DEFAULT 15,
    p_include_whitelisted BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_limit INTEGER := GREATEST(5, LEAST(100, COALESCE(p_limit, 50)));
    v_min_score INTEGER := GREATEST(0, LEAST(100, COALESCE(p_min_score, 15)));
    v_candidate_ids UUID[];
    v_batch JSONB;
    v_filtered JSONB := '[]'::jsonb;
BEGIN
    SELECT ARRAY(
        SELECT DISTINCT uid
        FROM (
            SELECT e.user_id AS uid
            FROM public.user_fraud_events e
            WHERE e.created_at >= NOW() - INTERVAL '7 days'
            UNION
            SELECT al.actor_id AS uid
            FROM public.audit_logs al
            WHERE al.action = 'vpn_access_blocked'
              AND al.actor_id IS NOT NULL
              AND al.created_at >= NOW() - INTERVAL '7 days'
            UNION
            SELECT oc.user_id AS uid
            FROM public.offer_completions oc
            WHERE oc.status IN ('reversed', 'partially_reversed')
              AND oc.created_at >= NOW() - INTERVAL '30 days'
            UNION
            SELECT u.id AS uid
            FROM public.users u
            WHERE u.last_ip_hash IN (
                SELECT last_ip_hash
                FROM public.users
                WHERE last_ip_hash IS NOT NULL AND length(last_ip_hash) >= 16
                GROUP BY last_ip_hash
                HAVING COUNT(*) >= 2
            )
            UNION
            SELECT DISTINCT w.user_id AS uid
            FROM public.withdrawals w
            WHERE LOWER(TRIM(w.wallet_address)) IN (
                SELECT LOWER(TRIM(wallet_address))
                FROM public.withdrawals
                WHERE wallet_address IS NOT NULL
                GROUP BY LOWER(TRIM(wallet_address))
                HAVING COUNT(DISTINCT user_id) >= 2
            )
            UNION
            SELECT u.id AS uid
            FROM public.users u
            WHERE u.withdrawals_frozen = true
               OR (u.offer_cooldown_until IS NOT NULL AND u.offer_cooldown_until > NOW())
        ) cand
        WHERE uid IS NOT NULL
        LIMIT 300
    ) INTO v_candidate_ids;

    IF v_candidate_ids IS NULL OR array_length(v_candidate_ids, 1) IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT public.get_admin_users_risk_batch(v_candidate_ids) INTO v_batch;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_filtered
    FROM (
        SELECT el AS item
        FROM jsonb_array_elements(v_batch) el
        WHERE (
            (COALESCE(p_include_whitelisted, false) AND COALESCE((el->>'fraud_whitelisted')::boolean, false))
            OR COALESCE((el->>'risk_score')::integer, 0) >= v_min_score
        )
        ORDER BY COALESCE((el->>'risk_score')::integer, 0) DESC,
                 COALESCE((el->>'vpn_strikes_7d')::integer, 0) DESC
        LIMIT v_limit
    ) sorted;

    RETURN v_filtered;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_user_risk_queue(INTEGER, INTEGER, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_user_risk_queue(INTEGER, INTEGER, BOOLEAN) TO service_role;

-- 9. RPC: Offer Reversal Kill-Switch
CREATE OR REPLACE FUNCTION public.evaluate_offer_reversal_kill_switch(
    p_offer_id UUID,
    p_min_conversions INTEGER DEFAULT 5,
    p_rate_threshold_percent INTEGER DEFAULT 40,
    p_auto_pause BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_offer RECORD;
    v_total INTEGER := 0;
    v_reversed INTEGER := 0;
    v_rate_percent NUMERIC := 0;
    v_paused BOOLEAN := false;
BEGIN
    IF p_offer_id IS NULL THEN
        RETURN jsonb_build_object('triggered', false, 'paused', false);
    END IF;

    SELECT id, title, provider_id, is_active
    INTO v_offer
    FROM public.offers
    WHERE id = p_offer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('triggered', false, 'paused', false);
    END IF;

    SELECT
        COUNT(*)::integer,
        COUNT(*) FILTER (WHERE status IN ('reversed', 'partially_reversed'))::integer
    INTO v_total, v_reversed
    FROM public.offer_completions
    WHERE offer_id = p_offer_id;

    IF v_total < GREATEST(3, COALESCE(p_min_conversions, 5)) THEN
        RETURN jsonb_build_object(
            'triggered', false,
            'paused', false,
            'total_conversions', v_total,
            'reversed_count', v_reversed
        );
    END IF;

    v_rate_percent := ROUND((v_reversed::numeric / v_total::numeric) * 100.0, 2);

    IF v_rate_percent >= GREATEST(15, LEAST(95, COALESCE(p_rate_threshold_percent, 40))) THEN
        IF COALESCE(p_auto_pause, true) AND v_offer.is_active = true THEN
            UPDATE public.offers
            SET is_active = false,
                updated_at = NOW()
            WHERE id = p_offer_id;
            v_paused := true;

            INSERT INTO public.audit_logs (
                actor_id, actor_type, action, target_type, target_id, details
            ) VALUES (
                NULL,
                'system',
                'offer_reversal_kill_switch',
                'offer',
                p_offer_id::text,
                jsonb_build_object(
                    'offer_title', v_offer.title,
                    'total_conversions', v_total,
                    'reversed_count', v_reversed,
                    'reversal_rate_percent', v_rate_percent
                )
            );
        END IF;

        RETURN jsonb_build_object(
            'triggered', true,
            'paused', v_paused,
            'already_inactive', NOT v_offer.is_active,
            'offer_id', v_offer.id,
            'offer_title', v_offer.title,
            'total_conversions', v_total,
            'reversed_count', v_reversed,
            'rate_percent', v_rate_percent
        );
    END IF;

    RETURN jsonb_build_object(
        'triggered', false,
        'paused', false,
        'total_conversions', v_total,
        'reversed_count', v_reversed,
        'rate_percent', v_rate_percent
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.evaluate_offer_reversal_kill_switch(UUID, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_offer_reversal_kill_switch(UUID, INTEGER, INTEGER, BOOLEAN) TO service_role;

-- 10. RPC: User Repeat Chargeback Auto-Hold Guard
CREATE OR REPLACE FUNCTION public.evaluate_user_chargeback_guard(
    p_user_id UUID,
    p_threshold INTEGER DEFAULT 2,
    p_auto_flag BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user RECORD;
    v_rev_count INTEGER := 0;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('triggered', false, 'reversal_count', 0);
    END IF;

    SELECT id, telegram_id, username, fraud_whitelisted, withdrawals_frozen
    INTO v_user
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND OR COALESCE(v_user.fraud_whitelisted, false) = true THEN
        RETURN jsonb_build_object('triggered', false, 'reversal_count', 0);
    END IF;

    SELECT COUNT(*)::integer
    INTO v_rev_count
    FROM public.offer_completions
    WHERE user_id = p_user_id
      AND status IN ('reversed', 'partially_reversed')
      AND created_at >= NOW() - INTERVAL '30 days';

    INSERT INTO public.user_fraud_events (
        user_id, event_type, context, details
    ) VALUES (
        p_user_id,
        'offer_chargeback',
        'postback_reversal',
        jsonb_build_object('reversals_30d', v_rev_count)
    );

    IF COALESCE(p_auto_flag, true) AND v_rev_count >= GREATEST(1, COALESCE(p_threshold, 2)) THEN
        IF COALESCE(v_user.withdrawals_frozen, false) = false THEN
            UPDATE public.users
            SET withdrawals_frozen = true,
                withdrawals_frozen_reason = format('Auto-held: %s offerwall reversals/chargebacks in last 30 days', v_rev_count)
            WHERE id = p_user_id;

            INSERT INTO public.audit_logs (
                actor_id, actor_type, action, target_type, target_id, details
            ) VALUES (
                p_user_id,
                'system',
                'user_withdrawals_auto_frozen_chargeback',
                'user',
                p_user_id::text,
                jsonb_build_object('reversals_30d', v_rev_count)
            );
        END IF;

        RETURN jsonb_build_object(
            'triggered', true,
            'frozen_now', NOT COALESCE(v_user.withdrawals_frozen, false),
            'reversal_count', v_rev_count,
            'telegram_id', v_user.telegram_id,
            'username', v_user.username
        );
    END IF;

    RETURN jsonb_build_object('triggered', false, 'reversal_count', v_rev_count);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.evaluate_user_chargeback_guard(UUID, INTEGER, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_user_chargeback_guard(UUID, INTEGER, BOOLEAN) TO service_role;
