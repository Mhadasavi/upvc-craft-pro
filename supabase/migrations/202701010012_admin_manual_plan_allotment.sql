-- ==============================================================================
-- Migration 0012: Super Admin Manual Plan Allotment (Pre-Razorpay)
-- Adds expiry/notes on organizations and SECURITY DEFINER RPCs restricted to
-- super_admin profiles with immutable audit logging in subscription_events.
-- ==============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_notes TEXT;

-- Super Admin RPC: List every user's primary organization plan + current-month AI usage
CREATE OR REPLACE FUNCTION public.admin_list_user_plans()
RETURNS TABLE (
  user_id UUID,
  org_id UUID,
  org_name TEXT,
  subscription_tier TEXT,
  subscription_status TEXT,
  subscription_expires_at TIMESTAMPTZ,
  subscription_notes TEXT,
  ai_usage_this_month INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_ym TEXT := to_char(now(), 'YYYY-MM');
BEGIN
  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: super_admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (om.user_id)
    om.user_id,
    o.id AS org_id,
    o.name AS org_name,
    COALESCE(o.subscription_tier, 'free')::TEXT AS subscription_tier,
    COALESCE(o.subscription_status, 'active')::TEXT AS subscription_status,
    o.subscription_expires_at,
    o.subscription_notes,
    COALESCE((
      SELECT au.usage_count
      FROM public.ai_usage_monthly au
      WHERE au.org_id = o.id AND au.year_month = v_ym
      LIMIT 1
    ), 0)::INT AS ai_usage_this_month
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.org_id
  WHERE om.status = 'active'
  ORDER BY om.user_id, om.created_at ASC;
END;
$$;

-- Super Admin RPC: Manually allot / update a shop's subscription tier, status & expiry
CREATE OR REPLACE FUNCTION public.admin_set_org_subscription(
  p_target_user_id UUID,
  p_tier TEXT,
  p_status TEXT DEFAULT 'active',
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_org_id UUID;
  v_event_id TEXT := 'adm-sub-' || replace(gen_random_uuid()::TEXT, '-', '');
BEGIN
  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Forbidden: super_admin role required');
  END IF;

  IF p_tier NOT IN ('free', 'starter', 'pro', 'business') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid subscription tier');
  END IF;

  IF p_status NOT IN ('active', 'trialing', 'past_due', 'cancelled') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid subscription status');
  END IF;

  SELECT om.org_id INTO v_org_id
  FROM public.organization_members om
  WHERE om.user_id = p_target_user_id
    AND om.status = 'active'
  ORDER BY om.created_at ASC
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No active organization found for this user');
  END IF;

  UPDATE public.organizations
  SET
    subscription_tier = p_tier,
    subscription_status = p_status,
    subscription_expires_at = p_expires_at,
    subscription_notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
    subscription_updated_at = now()
  WHERE id = v_org_id;

  INSERT INTO public.subscription_events (
    id, org_id, provider, event_type, resolved_tier, subscription_status, payload
  )
  VALUES (
    v_event_id,
    v_org_id,
    'manual_admin',
    'admin.plan_allotted',
    p_tier,
    p_status,
    jsonb_build_object(
      'actor_user_id', auth.uid(),
      'target_user_id', p_target_user_id,
      'expires_at', p_expires_at,
      'notes', NULLIF(trim(COALESCE(p_notes, '')), '')
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'org_id', v_org_id,
    'subscription_tier', p_tier,
    'subscription_status', p_status,
    'subscription_expires_at', p_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_user_plans() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_org_subscription(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_user_plans() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_org_subscription(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT) TO authenticated, service_role;
