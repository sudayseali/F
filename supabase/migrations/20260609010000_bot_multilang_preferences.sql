-- supabase/migrations/20260609010000_bot_multilang_preferences.sql
-- Adds persistent Telegram Bot preferred_language storage for both Workers (public.users)
-- and Advertisers (public.advertisers) across all 10 supported Payvora Bot languages:
-- en, so, ar, ru, es, pt, hi, id, tr, fr.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS preferred_language TEXT;

ALTER TABLE public.advertisers
  ADD COLUMN IF NOT EXISTS preferred_language TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_preferred_language_check'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_preferred_language_check
      CHECK (
        preferred_language IS NULL
        OR preferred_language IN ('en', 'so', 'ar', 'ru', 'es', 'pt', 'hi', 'id', 'tr', 'fr')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'advertisers_preferred_language_check'
  ) THEN
    ALTER TABLE public.advertisers
      ADD CONSTRAINT advertisers_preferred_language_check
      CHECK (
        preferred_language IS NULL
        OR preferred_language IN ('en', 'so', 'ar', 'ru', 'es', 'pt', 'hi', 'id', 'tr', 'fr')
      );
  END IF;
END $$;

COMMENT ON COLUMN public.users.preferred_language IS
  'Explicitly chosen Worker Telegram Bot language (ISO 639-1 code). NULL falls back to Telegram language_code.';

COMMENT ON COLUMN public.advertisers.preferred_language IS
  'Explicitly chosen Advertiser Telegram Bot language (ISO 639-1 code). Preserved across register_or_sync_advertiser updates.';
