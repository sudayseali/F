-- Configurable, server-enforced administrator idle timeout policy
-- Allows super_admin to configure separate inactivity timeouts for super_admin and other admin roles.

-- 1. Track per-session last activity timestamps on admin_users (no extra table needed)
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS session_activity JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Seed default admin_session_policy in app_settings (safe, preserves any customized policy)
INSERT INTO public.app_settings (key, value, description, updated_at)
VALUES (
  'admin_session_policy',
  jsonb_build_object(
    'super_admin_timeout_minutes', 30,
    'default_admin_timeout_minutes', 30,
    'role_overrides', '{}'::jsonb
  ),
  'Configurable administrator idle timeout durations (minutes) for super_admin and other admin roles',
  NOW()
)
ON CONFLICT (key) DO NOTHING;

-- 3. Lock direct writes to admin_session_policy to active super_admin only (prevent ordinary admin RLS bypass)
DROP POLICY IF EXISTS "Admins manage settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins insert non-security settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins update non-security settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins delete non-security settings" ON public.app_settings;

CREATE POLICY "Admins insert non-security settings"
ON public.app_settings FOR INSERT
WITH CHECK (
  (
    key <> 'admin_session_policy'
    AND EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.auth_user_id = auth.uid()
        AND a.status = 'active'
        AND a.role IN ('super_admin', 'admin')
    )
  )
  OR (
    key = 'admin_session_policy'
    AND public.is_active_super_admin()
  )
);

CREATE POLICY "Admins update non-security settings"
ON public.app_settings FOR UPDATE
USING (
  (
    key <> 'admin_session_policy'
    AND EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.auth_user_id = auth.uid()
        AND a.status = 'active'
        AND a.role IN ('super_admin', 'admin')
    )
  )
  OR (
    key = 'admin_session_policy'
    AND public.is_active_super_admin()
  )
)
WITH CHECK (
  (
    key <> 'admin_session_policy'
    AND EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.auth_user_id = auth.uid()
        AND a.status = 'active'
        AND a.role IN ('super_admin', 'admin')
    )
  )
  OR (
    key = 'admin_session_policy'
    AND public.is_active_super_admin()
  )
);

CREATE POLICY "Admins delete non-security settings"
ON public.app_settings FOR DELETE
USING (
  (
    key <> 'admin_session_policy'
    AND EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.auth_user_id = auth.uid()
        AND a.status = 'active'
        AND a.role IN ('super_admin', 'admin')
    )
  )
  OR (
    key = 'admin_session_policy'
    AND public.is_active_super_admin()
  )
);
