-- ============================================================================
-- PAYVORA: PRIVATE HELP & SUPPORT MESSAGING SYSTEM
-- Migration: 20260528000000_support_messages_system.sql
-- ============================================================================
-- Users can submit private support messages via the authenticated `support`
-- Edge Function (`service_role`), and ONLY active administrators can read,
-- reply to, or manage support messages. All direct anon/regular-user table
-- reads and writes are strictly blocked at PostgreSQL privilege & RLS levels.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'tasks', 'offers', 'withdrawal', 'account', 'bug')),
  subject TEXT NOT NULL
    CHECK (char_length(trim(subject)) BETWEEN 3 AND 120),
  message TEXT NOT NULL
    CHECK (char_length(trim(message)) BETWEEN 5 AND 2000),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  admin_reply TEXT,
  replied_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_user_created
  ON public.support_messages (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_messages_status_created
  ON public.support_messages (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_messages_created
  ON public.support_messages (created_at DESC);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages FORCE ROW LEVEL SECURITY;

-- Strict least-privilege table grants: block all direct anon & user client reads/writes
REVOKE ALL ON TABLE public.support_messages FROM PUBLIC;
REVOKE ALL ON TABLE public.support_messages FROM anon;
REVOKE ALL ON TABLE public.support_messages FROM authenticated;
GRANT ALL ON TABLE public.support_messages TO service_role;

-- Admin-only SELECT policy (regular users & anon receive zero rows even with a JWT)
DROP POLICY IF EXISTS "Admins only can view support messages" ON public.support_messages;
CREATE POLICY "Admins only can view support messages"
  ON public.support_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE (au.auth_user_id = auth.uid() OR au.id = auth.uid())
        AND au.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Admins only can update support messages" ON public.support_messages;
CREATE POLICY "Admins only can update support messages"
  ON public.support_messages
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE (au.auth_user_id = auth.uid() OR au.id = auth.uid())
        AND au.status = 'active'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE (au.auth_user_id = auth.uid() OR au.id = auth.uid())
        AND au.status = 'active'
    )
  );

CREATE OR REPLACE FUNCTION public.touch_support_messages_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_messages_updated_at ON public.support_messages;
CREATE TRIGGER trg_support_messages_updated_at
  BEFORE UPDATE ON public.support_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_support_messages_updated_at();
