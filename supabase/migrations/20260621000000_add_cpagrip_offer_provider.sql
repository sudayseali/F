-- ============================================================================
-- PAYVORA: ADD CPAGRIP HYBRID OFFER PROVIDER (JSON OFFER FEED API + POSTBACK)
-- Migration: 20260621000000_add_cpagrip_offer_provider.sql
-- ============================================================================

INSERT INTO public.offer_providers (
    provider_key,
    display_name,
    integration_type,
    status,
    is_visible,
    api_enabled,
    custom_listing_enabled,
    sync_enabled,
    hosted_wall_url_template,
    allowed_redirect_domains,
    metadata
)
VALUES (
    'cpagrip',
    'CPAGrip',
    'hybrid',
    'active',
    true,
    true,
    true,
    true,
    'https://www.cpagrip.com/show.php?l={locker_id}&tracking_id={user_id}',
    ARRAY[
      'cpagrip.com',
      'www.cpagrip.com',
      'filetrkr.com',
      'getafilenow.com',
      'fastfile.co',
      'trkfiles.com',
      'bigfilez.com',
      'verifylink.co',
      'appverify.co'
    ],
    '{
      "categories": ["apps", "games", "surveys", "registration"],
      "note": "CPAGrip JSON Offer Feed API renders offers natively inside Payvora with 70/30 reward split and verified S2S postbacks."
    }'::jsonb
)
ON CONFLICT (provider_key) DO NOTHING;
