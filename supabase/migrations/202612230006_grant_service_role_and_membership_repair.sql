-- ==============================================================================
-- Migration 0006: Ensure service_role Privileges & Repair Organization Membership
-- Safe / Idempotent: Fixes permission denied errors when Edge Functions query
-- organization_members or subscription_events, and repairs any unlinked users.
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- Backfill default owner organization for any auth.users lacking active membership
DO $$
DECLARE
  rec RECORD;
  v_org_id UUID;
BEGIN
  IF to_regclass('public.organizations') IS NULL OR to_regclass('public.organization_members') IS NULL THEN
    RAISE EXCEPTION 'Run migration 202612170001_organizations_multitenancy_rls.sql before 202612230006.';
  END IF;

  FOR rec IN
    SELECT
      u.id AS uid,
      COALESCE(
        NULLIF(trim(bp.shop_name), ''),
        NULLIF(trim(p.shop_name), ''),
        NULLIF(trim(u.raw_user_meta_data->>'shop_name'), ''),
        'My uPVC Workshop'
      ) AS org_name
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    LEFT JOIN public.business_profile bp ON bp.user_id = u.id
  LOOP
    SELECT om.org_id INTO v_org_id
    FROM public.organization_members om
    WHERE om.user_id = rec.uid AND om.status = 'active'
    ORDER BY om.created_at ASC
    LIMIT 1;

    IF v_org_id IS NULL THEN
      INSERT INTO public.organizations (name, industry_type, owner_user_id)
      VALUES (rec.org_name, 'upvc_fenestration', rec.uid)
      RETURNING id INTO v_org_id;

      INSERT INTO public.organization_members (org_id, user_id, role, status)
      VALUES (v_org_id, rec.uid, 'owner', 'active')
      ON CONFLICT (org_id, user_id) DO UPDATE SET status = 'active';
    END IF;
  END LOOP;
END $$;
