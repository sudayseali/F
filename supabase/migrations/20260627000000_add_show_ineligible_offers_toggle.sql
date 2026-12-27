-- Adds show_ineligible_offers (default false) to anti_fraud_config in app_settings.
-- When false (OFF, default): offers_api hides offers the user is ineligible for (wrong country, excluded country, VPN/unverified country, wrong device).
-- When true (ON): offers_api returns ineligible offers marked eligible=false so they display as locked/dimmed with ineligible_reason (offer_click still strictly blocks launches).

UPDATE public.app_settings
SET
    value = jsonb_build_object('show_ineligible_offers', false) || COALESCE(value, '{}'::jsonb),
    updated_at = NOW()
WHERE key = 'anti_fraud_config';
