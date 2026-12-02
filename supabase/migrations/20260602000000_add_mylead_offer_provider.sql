-- ============================================================================
-- PAYVORA: ADD MYLEAD OFFERWALL REWARDS PROVIDER
-- Migration: 20260602000000_add_mylead_offer_provider.sql
-- ============================================================================

INSERT INTO public.offer_providers (
    provider_key,
    display_name,
    integration_type,
    status,
    api_enabled,
    custom_listing_enabled,
    sync_enabled,
    hosted_wall_url_template,
    allowed_redirect_domains,
    metadata
)
VALUES (
    'mylead',
    'MyLead',
    'hosted_wall',
    'active',
    false,
    false,
    false,
    'https://reward-me.eu/{locker_id}?player_id={user_id}',
    ARRAY['reward-me.eu', 'mylead.global', 'mylead.eu'],
    '{
      "hosted_only": true,
      "categories": ["games", "apps", "surveys", "registration"],
      "note": "MyLead OfferWall Rewards hosted wall with verified S2S conversion and reversal postbacks."
    }'::jsonb
)
ON CONFLICT (provider_key) DO NOTHING;
