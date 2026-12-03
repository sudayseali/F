-- ============================================================================
-- PAYVORA: ADMIN SHOW/HIDE VISIBILITY CONTROL FOR OFFERWALL PARTNERS
-- Migration: 20260603000000_offer_provider_visibility.sql
-- ============================================================================

ALTER TABLE public.offer_providers
ADD COLUMN IF NOT EXISTS is_visible BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_offer_providers_visibility
ON public.offer_providers(status, is_visible);
