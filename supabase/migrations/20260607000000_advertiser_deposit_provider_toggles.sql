-- ============================================================================
-- Migration: 20260607000000_advertiser_deposit_provider_toggles.sql
-- Purpose:
--   Adds admin-controlled visibility/enable flags for Advertiser Deposit
--   payment providers (`enable_nowpayments_deposit` & `enable_faucetpay_deposit`)
--   inside `public.app_settings` (`key = 'advertiser_config'`).
--   Default is `true` for both so existing flows stay unaffected until admin
--   explicitly hides either FaucetPay or NOWPayments.
-- ============================================================================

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
        "enable_nowpayments_deposit": true,
        "enable_faucetpay_deposit": true,
        "support_handle": "@PayvoraSupport"
    }'::jsonb,
    'Advertiser Telegram Bot, task budget fee, 72h SLA auto-approval, and deposit provider visibility configuration'
)
ON CONFLICT (key) DO UPDATE
SET value = jsonb_build_object(
        'enable_nowpayments_deposit', true,
        'enable_faucetpay_deposit', true
    ) || COALESCE(public.app_settings.value, '{}'::jsonb),
    updated_at = NOW();
