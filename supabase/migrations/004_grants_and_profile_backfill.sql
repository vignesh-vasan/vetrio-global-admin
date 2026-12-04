-- ============================================================================
-- VETRIO GLOBAL – BUSINESS MANAGER
-- Migration 004: Explicit Schema/Table/RPC Grants & Existing User Backfill
-- ============================================================================

-- Grant schema, table, and function permissions to authenticated users
-- (Row Level Security policies in 002_rls_policies.sql still enforce row access)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Backfill profiles for any auth.users created before 001_initial_schema.sql ran
INSERT INTO public.profiles (id, full_name, email, phone)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
  u.email,
  u.raw_user_meta_data->>'phone'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Ensure bootstrap_business also backfills caller's profile if missing
CREATE OR REPLACE FUNCTION public.bootstrap_business(
  p_name TEXT DEFAULT 'Vetrio Global',
  p_phone TEXT DEFAULT '',
  p_email TEXT DEFAULT '',
  p_address TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_business_id UUID;
  v_invite RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email, COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1))
  INTO v_user_email, v_user_name
  FROM auth.users WHERE id = v_user_id;

  -- Ensure profile exists before referencing it in business_members
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (v_user_id, COALESCE(v_user_name, ''), COALESCE(v_user_email, ''))
  ON CONFLICT (id) DO NOTHING;

  SELECT business_id INTO v_business_id
  FROM public.business_members
  WHERE user_id = v_user_id AND status = 'active'
  LIMIT 1;

  IF v_business_id IS NOT NULL THEN
    RETURN v_business_id;
  END IF;

  SELECT * INTO v_invite
  FROM public.business_invitations
  WHERE lower(email) = lower(v_user_email)
    AND accepted_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_invite.id IS NOT NULL THEN
    INSERT INTO public.business_members (business_id, user_id, role, status, invited_by)
    VALUES (v_invite.business_id, v_user_id, v_invite.role, 'active', v_invite.invited_by)
    ON CONFLICT (business_id, user_id) DO UPDATE SET status = 'active', role = EXCLUDED.role;

    UPDATE public.business_invitations
    SET accepted_at = NOW()
    WHERE id = v_invite.id;

    RETURN v_invite.business_id;
  END IF;

  IF EXISTS (SELECT 1 FROM public.businesses LIMIT 1) THEN
    RAISE EXCEPTION 'Workspace already initialized. Ask the Vetrio Global owner to invite your email (%).', v_user_email;
  END IF;

  INSERT INTO public.businesses (name, phone, email, address)
  VALUES (
    COALESCE(NULLIF(trim(p_name), ''), 'Vetrio Global'),
    COALESCE(p_phone, ''),
    COALESCE(NULLIF(trim(p_email), ''), v_user_email),
    COALESCE(p_address, '')
  )
  RETURNING id INTO v_business_id;

  INSERT INTO public.business_members (business_id, user_id, role, status)
  VALUES (v_business_id, v_user_id, 'owner', 'active');

  RETURN v_business_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.bootstrap_business(TEXT, TEXT, TEXT, TEXT) TO authenticated;
