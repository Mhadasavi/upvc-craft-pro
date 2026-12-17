-- ==============================================================================
-- Migration 0001: Multi-Tenant Organizations, Roles, GSTIN Registry & Hardened RLS
--Safe / Idempotent: Preserves all existing user_id records by creating a default
-- organization for every existing user and backfilling `org_id` everywhere.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. ORGANIZATIONS, MEMBERSHIPS & GSTINS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  industry_type TEXT NOT NULL DEFAULT 'upvc_fenestration',
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'accountant', 'staff')) DEFAULT 'staff',
  status TEXT NOT NULL CHECK (status IN ('active', 'invited', 'suspended')) DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user_id ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org_id ON public.organization_members(org_id);

CREATE TABLE IF NOT EXISTS public.org_gstins (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  gstin VARCHAR(15) NOT NULL,
  legal_name TEXT,
  trade_name TEXT,
  state_code VARCHAR(2),
  is_default BOOLEAN NOT NULL DEFAULT false,
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')) DEFAULT 'sandbox',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, gstin)
);

CREATE INDEX IF NOT EXISTS idx_org_gstins_org_id ON public.org_gstins(org_id);

-- ------------------------------------------------------------------------------
-- 2. ADD `org_id` TO ALL TENANT BUSINESS TABLES
-- ------------------------------------------------------------------------------
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.rate_sheet_items ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.business_profile ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.custom_gst_registry ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.purchase_entries ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.credit_debit_notes ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.vendors ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.customer_receipts ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_customers_org_id ON public.customers(org_id);
CREATE INDEX IF NOT EXISTS idx_quotations_org_id ON public.quotations(org_id);
CREATE INDEX IF NOT EXISTS idx_invoices_org_id ON public.invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_rate_sheet_org_id ON public.rate_sheet_items(org_id);
CREATE INDEX IF NOT EXISTS idx_business_profile_org_id ON public.business_profile(org_id);
CREATE INDEX IF NOT EXISTS idx_app_settings_org_id ON public.app_settings(org_id);
CREATE INDEX IF NOT EXISTS idx_custom_gst_registry_org_id ON public.custom_gst_registry(org_id);
CREATE INDEX IF NOT EXISTS idx_purchase_entries_org_id ON public.purchase_entries(org_id);
CREATE INDEX IF NOT EXISTS idx_credit_debit_notes_org_id ON public.credit_debit_notes(org_id);
CREATE INDEX IF NOT EXISTS idx_vendors_org_id ON public.vendors(org_id);
CREATE INDEX IF NOT EXISTS idx_customer_receipts_org_id ON public.customer_receipts(org_id);

-- ------------------------------------------------------------------------------
-- 3. BACKFILL EXISTING USERS & HISTORICAL RECORDS SAFELY (ZERO ORPHANED ROWS)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  rec RECORD;
  v_org_id UUID;
BEGIN
  -- Ensure every auth user who lacks an active membership gets a default owner organization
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
      ON CONFLICT (org_id, user_id) DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- Helper map backfill for every business table where org_id is NULL
UPDATE public.customers c
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = c.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE c.org_id IS NULL;

UPDATE public.quotations q
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = q.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE q.org_id IS NULL;

UPDATE public.invoices i
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = i.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE i.org_id IS NULL;

UPDATE public.rate_sheet_items r
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = r.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE r.org_id IS NULL;

UPDATE public.business_profile bp
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = bp.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE bp.org_id IS NULL;

UPDATE public.app_settings s
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = s.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE s.org_id IS NULL;

UPDATE public.custom_gst_registry g
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = g.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE g.org_id IS NULL;

UPDATE public.purchase_entries pe
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = pe.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE pe.org_id IS NULL;

UPDATE public.credit_debit_notes cdn
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = cdn.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE cdn.org_id IS NULL;

UPDATE public.vendors v
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = v.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE v.org_id IS NULL;

UPDATE public.customer_receipts cr
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = cr.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE cr.org_id IS NULL;

-- Backfill org_gstins from business_profile where a 15-char GSTIN exists
INSERT INTO public.org_gstins (org_id, gstin, legal_name, trade_name, state_code, is_default)
SELECT
  bp.org_id,
  upper(trim(bp.gstin)),
  bp.shop_name,
  bp.shop_name,
  CASE WHEN upper(trim(bp.gstin)) ~ '^[0-9]{2}' THEN substr(upper(trim(bp.gstin)), 1, 2) ELSE NULL END,
  true
FROM public.business_profile bp
WHERE bp.org_id IS NOT NULL AND length(trim(COALESCE(bp.gstin, ''))) = 15
ON CONFLICT (org_id, gstin) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. SECURITY HELPER FUNCTIONS (SECURITY DEFINER + FIXED SEARCH PATH)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_org_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.org_id = p_org_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
    )
  END;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id UUID, p_roles TEXT[])
RETURNS BOOLEAN AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_org_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.org_id = p_org_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role = ANY(p_roles)
    )
  END;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.default_org_id_for_user(p_user_id UUID DEFAULT auth.uid())
RETURNS UUID AS $$
  SELECT om.org_id
  FROM public.organization_members om
  WHERE om.user_id = p_user_id AND om.status = 'active'
  ORDER BY
    CASE om.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'accountant' THEN 2 ELSE 3 END,
    om.created_at ASC
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Update handle_new_user to create both profile & default owner organization on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_org_id UUID;
  v_shop_name TEXT;
BEGIN
  v_shop_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'shop_name'), ''), 'My uPVC Workshop');

  INSERT INTO public.profiles (id, email, full_name, shop_name, role, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), 'Shop Owner'),
    v_shop_name,
    'user',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT om.org_id INTO v_org_id
  FROM public.organization_members om
  WHERE om.user_id = NEW.id AND om.status = 'active'
  LIMIT 1;

  IF v_org_id IS NULL THEN
    INSERT INTO public.organizations (name, industry_type, owner_user_id)
    VALUES (v_shop_name, 'upvc_fenestration', NEW.id)
    RETURNING id INTO v_org_id;

    INSERT INTO public.organization_members (org_id, user_id, role, status)
    VALUES (v_org_id, NEW.id, 'owner', 'active')
    ON CONFLICT (org_id, user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Prevent client-supplied org_id / user_id spoofing or cross-org record hijacking
CREATE OR REPLACE FUNCTION public.enforce_tenant_org_ownership()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.org_id IS NULL THEN
        NEW.org_id := public.default_org_id_for_user(auth.uid());
      END IF;
      IF NEW.org_id IS NULL OR NOT public.is_org_member(NEW.org_id) THEN
        RAISE EXCEPTION 'Forbidden: caller is not an active member of target organization';
      END IF;
      NEW.user_id := auth.uid();
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
        RAISE EXCEPTION 'Forbidden: organization ownership cannot be reassigned';
      END IF;
      NEW.org_id := OLD.org_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE
  t TEXT;
  tbls TEXT[] := ARRAY[
    'customers',
    'quotations',
    'invoices',
    'rate_sheet_items',
    'business_profile',
    'app_settings',
    'custom_gst_registry',
    'purchase_entries',
    'credit_debit_notes',
    'vendors',
    'customer_receipts'
  ];
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_org_ownership ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_enforce_org_ownership BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_org_ownership();',
      t
    );
  END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 5. HARDENED ORG-BASED RLS POLICIES (INDEPENDENT SELECT / INSERT / UPDATE / DELETE)
-- ------------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_gstins ENABLE ROW LEVEL SECURITY;

-- Organizations
DROP POLICY IF EXISTS "Org members view own orgs" ON public.organizations;
CREATE POLICY "Org members view own orgs" ON public.organizations FOR SELECT
  USING (public.is_org_member(id));

DROP POLICY IF EXISTS "Users create owned orgs" ON public.organizations;
CREATE POLICY "Users create owned orgs" ON public.organizations FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND owner_user_id = auth.uid());

DROP POLICY IF EXISTS "Org owner/admin update org" ON public.organizations;
CREATE POLICY "Org owner/admin update org" ON public.organizations FOR UPDATE
  USING (public.has_org_role(id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_org_role(id, ARRAY['owner', 'admin']));

-- Organization Members
DROP POLICY IF EXISTS "Org members view memberships" ON public.organization_members;
CREATE POLICY "Org members view memberships" ON public.organization_members FOR SELECT
  USING (user_id = auth.uid() OR public.is_org_member(org_id));

DROP POLICY IF EXISTS "Org owner/admin insert members" ON public.organization_members;
CREATE POLICY "Org owner/admin insert members" ON public.organization_members FOR INSERT
  WITH CHECK (
    public.has_org_role(org_id, ARRAY['owner', 'admin'])
    OR (
      user_id = auth.uid()
      AND role = 'owner'
      AND EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = org_id AND o.owner_user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Org owner/admin update members" ON public.organization_members;
CREATE POLICY "Org owner/admin update members" ON public.organization_members FOR UPDATE
  USING (public.has_org_role(org_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Org owner/admin delete members" ON public.organization_members;
CREATE POLICY "Org owner/admin delete members" ON public.organization_members FOR DELETE
  USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

-- Org GSTINs
DROP POLICY IF EXISTS "Org members view gstins" ON public.org_gstins;
CREATE POLICY "Org members view gstins" ON public.org_gstins FOR SELECT
  USING (public.is_org_member(org_id));

DROP POLICY IF EXISTS "Org admin manage gstins" ON public.org_gstins;
CREATE POLICY "Org admin manage gstins" ON public.org_gstins FOR INSERT
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Org admin update gstins" ON public.org_gstins;
CREATE POLICY "Org admin update gstins" ON public.org_gstins FOR UPDATE
  USING (public.has_org_role(org_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Org admin delete gstins" ON public.org_gstins;
CREATE POLICY "Org admin delete gstins" ON public.org_gstins FOR DELETE
  USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

-- Replace legacy user_id-only policies on tenant tables with explicit SELECT/INSERT/UPDATE/DELETE org policies

-- Customers (Staff+ write, Accountant/Admin/Owner delete)
DROP POLICY IF EXISTS "Tenant isolation customers" ON public.customers;
DROP POLICY IF EXISTS "customers_select_org" ON public.customers;
DROP POLICY IF EXISTS "customers_insert_org" ON public.customers;
DROP POLICY IF EXISTS "customers_update_org" ON public.customers;
DROP POLICY IF EXISTS "customers_delete_org" ON public.customers;
CREATE POLICY "customers_select_org" ON public.customers FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "customers_insert_org" ON public.customers FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "customers_update_org" ON public.customers FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "customers_delete_org" ON public.customers FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));

-- Quotations & Quotation Items
DROP POLICY IF EXISTS "Tenant isolation quotations" ON public.quotations;
DROP POLICY IF EXISTS "quotations_select_org" ON public.quotations;
DROP POLICY IF EXISTS "quotations_insert_org" ON public.quotations;
DROP POLICY IF EXISTS "quotations_update_org" ON public.quotations;
DROP POLICY IF EXISTS "quotations_delete_org" ON public.quotations;
CREATE POLICY "quotations_select_org" ON public.quotations FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "quotations_insert_org" ON public.quotations FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "quotations_update_org" ON public.quotations FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "quotations_delete_org" ON public.quotations FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));

DROP POLICY IF EXISTS "Tenant isolation quotation_items" ON public.quotation_items;
DROP POLICY IF EXISTS "quotation_items_select_org" ON public.quotation_items;
DROP POLICY IF EXISTS "quotation_items_insert_org" ON public.quotation_items;
DROP POLICY IF EXISTS "quotation_items_update_org" ON public.quotation_items;
DROP POLICY IF EXISTS "quotation_items_delete_org" ON public.quotation_items;
CREATE POLICY "quotation_items_select_org" ON public.quotation_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND public.is_org_member(q.org_id)));
CREATE POLICY "quotation_items_insert_org" ON public.quotation_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND public.has_org_role(q.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])));
CREATE POLICY "quotation_items_update_org" ON public.quotation_items FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND public.has_org_role(q.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND public.has_org_role(q.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])));
CREATE POLICY "quotation_items_delete_org" ON public.quotation_items FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND public.has_org_role(q.org_id, ARRAY['owner', 'admin', 'accountant'])));

-- Invoices, Invoice Items & Invoice Payments
DROP POLICY IF EXISTS "Tenant isolation invoices" ON public.invoices;
DROP POLICY IF EXISTS "invoices_select_org" ON public.invoices;
DROP POLICY IF EXISTS "invoices_insert_org" ON public.invoices;
DROP POLICY IF EXISTS "invoices_update_org" ON public.invoices;
DROP POLICY IF EXISTS "invoices_delete_org" ON public.invoices;
CREATE POLICY "invoices_select_org" ON public.invoices FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "invoices_insert_org" ON public.invoices FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "invoices_update_org" ON public.invoices FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "invoices_delete_org" ON public.invoices FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));

DROP POLICY IF EXISTS "Tenant isolation invoice_items" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_select_org" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_insert_org" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_update_org" ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_delete_org" ON public.invoice_items;
CREATE POLICY "invoice_items_select_org" ON public.invoice_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.is_org_member(i.org_id)));
CREATE POLICY "invoice_items_insert_org" ON public.invoice_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])));
CREATE POLICY "invoice_items_update_org" ON public.invoice_items FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])));
CREATE POLICY "invoice_items_delete_org" ON public.invoice_items FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant'])));

DROP POLICY IF EXISTS "Tenant isolation invoice_payments" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_select_org" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_insert_org" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_update_org" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_delete_org" ON public.invoice_payments;
CREATE POLICY "invoice_payments_select_org" ON public.invoice_payments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.is_org_member(i.org_id)));
CREATE POLICY "invoice_payments_insert_org" ON public.invoice_payments FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant', 'staff'])));
CREATE POLICY "invoice_payments_update_org" ON public.invoice_payments FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant'])));
CREATE POLICY "invoice_payments_delete_org" ON public.invoice_payments FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.has_org_role(i.org_id, ARRAY['owner', 'admin', 'accountant'])));

-- Rate Sheet, Business Profile, App Settings (Admin/Owner write)
DROP POLICY IF EXISTS "Tenant isolation rate_sheet_items" ON public.rate_sheet_items;
DROP POLICY IF EXISTS "rate_sheet_select_org" ON public.rate_sheet_items;
DROP POLICY IF EXISTS "rate_sheet_insert_org" ON public.rate_sheet_items;
DROP POLICY IF EXISTS "rate_sheet_update_org" ON public.rate_sheet_items;
DROP POLICY IF EXISTS "rate_sheet_delete_org" ON public.rate_sheet_items;
CREATE POLICY "rate_sheet_select_org" ON public.rate_sheet_items FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "rate_sheet_insert_org" ON public.rate_sheet_items FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));
CREATE POLICY "rate_sheet_update_org" ON public.rate_sheet_items FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));
CREATE POLICY "rate_sheet_delete_org" ON public.rate_sheet_items FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Tenant isolation business_profile" ON public.business_profile;
DROP POLICY IF EXISTS "business_profile_select_org" ON public.business_profile;
DROP POLICY IF EXISTS "business_profile_insert_org" ON public.business_profile;
DROP POLICY IF EXISTS "business_profile_update_org" ON public.business_profile;
CREATE POLICY "business_profile_select_org" ON public.business_profile FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "business_profile_insert_org" ON public.business_profile FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));
CREATE POLICY "business_profile_update_org" ON public.business_profile FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Tenant isolation app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "app_settings_select_org" ON public.app_settings;
DROP POLICY IF EXISTS "app_settings_insert_org" ON public.app_settings;
DROP POLICY IF EXISTS "app_settings_update_org" ON public.app_settings;
CREATE POLICY "app_settings_select_org" ON public.app_settings FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "app_settings_insert_org" ON public.app_settings FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));
CREATE POLICY "app_settings_update_org" ON public.app_settings FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

-- Custom GST Registry
DROP POLICY IF EXISTS "Tenant isolation custom_gst_registry" ON public.custom_gst_registry;
DROP POLICY IF EXISTS "custom_gst_select_org" ON public.custom_gst_registry;
DROP POLICY IF EXISTS "custom_gst_insert_org" ON public.custom_gst_registry;
DROP POLICY IF EXISTS "custom_gst_update_org" ON public.custom_gst_registry;
DROP POLICY IF EXISTS "custom_gst_delete_org" ON public.custom_gst_registry;
CREATE POLICY "custom_gst_select_org" ON public.custom_gst_registry FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "custom_gst_insert_org" ON public.custom_gst_registry FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "custom_gst_update_org" ON public.custom_gst_registry FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "custom_gst_delete_org" ON public.custom_gst_registry FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

-- Purchases, Vendors, Credit/Debit Notes, Customer Receipts (Accountant/Admin/Owner write)
DROP POLICY IF EXISTS "Tenant isolation purchase_entries" ON public.purchase_entries;
DROP POLICY IF EXISTS "purchases_select_org" ON public.purchase_entries;
DROP POLICY IF EXISTS "purchases_insert_org" ON public.purchase_entries;
DROP POLICY IF EXISTS "purchases_update_org" ON public.purchase_entries;
DROP POLICY IF EXISTS "purchases_delete_org" ON public.purchase_entries;
CREATE POLICY "purchases_select_org" ON public.purchase_entries FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "purchases_insert_org" ON public.purchase_entries FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "purchases_update_org" ON public.purchase_entries FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "purchases_delete_org" ON public.purchase_entries FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));

DROP POLICY IF EXISTS "Tenant isolation vendors" ON public.vendors;
DROP POLICY IF EXISTS "vendors_select_org" ON public.vendors;
DROP POLICY IF EXISTS "vendors_insert_org" ON public.vendors;
DROP POLICY IF EXISTS "vendors_update_org" ON public.vendors;
DROP POLICY IF EXISTS "vendors_delete_org" ON public.vendors;
CREATE POLICY "vendors_select_org" ON public.vendors FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "vendors_insert_org" ON public.vendors FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "vendors_update_org" ON public.vendors FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "vendors_delete_org" ON public.vendors FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Tenant isolation credit_debit_notes" ON public.credit_debit_notes;
DROP POLICY IF EXISTS "notes_select_org" ON public.credit_debit_notes;
DROP POLICY IF EXISTS "notes_insert_org" ON public.credit_debit_notes;
DROP POLICY IF EXISTS "notes_update_org" ON public.credit_debit_notes;
DROP POLICY IF EXISTS "notes_delete_org" ON public.credit_debit_notes;
CREATE POLICY "notes_select_org" ON public.credit_debit_notes FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "notes_insert_org" ON public.credit_debit_notes FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "notes_update_org" ON public.credit_debit_notes FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "notes_delete_org" ON public.credit_debit_notes FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "Tenant isolation customer_receipts" ON public.customer_receipts;
DROP POLICY IF EXISTS "receipts_select_org" ON public.customer_receipts;
DROP POLICY IF EXISTS "receipts_insert_org" ON public.customer_receipts;
DROP POLICY IF EXISTS "receipts_update_org" ON public.customer_receipts;
DROP POLICY IF EXISTS "receipts_delete_org" ON public.customer_receipts;
CREATE POLICY "receipts_select_org" ON public.customer_receipts FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "receipts_insert_org" ON public.customer_receipts FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant', 'staff']));
CREATE POLICY "receipts_update_org" ON public.customer_receipts FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant'])) WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));
CREATE POLICY "receipts_delete_org" ON public.customer_receipts FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner', 'admin', 'accountant']));

-- Restrict RPC privileges cleanly
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_user_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_stats() TO authenticated;

REVOKE ALL ON FUNCTION public.is_org_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.has_org_role(UUID, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_org_role(UUID, TEXT[]) TO authenticated;

REVOKE ALL ON FUNCTION public.default_org_id_for_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.default_org_id_for_user(UUID) TO authenticated;

-- Least-privilege table grants (no anon write/read on business tables)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.organizations,
  public.organization_members,
  public.org_gstins,
  public.customers,
  public.quotations,
  public.quotation_items,
  public.invoices,
  public.invoice_items,
  public.invoice_payments,
  public.rate_sheet_items,
  public.business_profile,
  public.app_settings,
  public.custom_gst_registry,
  public.purchase_entries,
  public.credit_debit_notes,
  public.vendors,
  public.customer_receipts,
  public.profiles
TO authenticated;
