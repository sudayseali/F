-- 20260620000000_user_device_tracking_alerts.sql
-- High-accuracy server-verified device tracking for targeted Telegram Bot task alerts.
-- Adds last_device ('android' | 'ios' | 'desktop' | NULL) and last_device_updated_at
-- so device-restricted broadcasts only notify users recently verified on the target device.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_device TEXT;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_device_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_last_device_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_last_device_check
      CHECK (last_device IS NULL OR last_device IN ('android', 'ios', 'desktop'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_users_active_geo_device
  ON public.users (last_country_code, last_device, last_active_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_users_active_device
  ON public.users (last_device, last_active_at DESC)
  WHERE status = 'active' AND last_device IS NOT NULL;
