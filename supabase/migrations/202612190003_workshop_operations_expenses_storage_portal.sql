-- ==============================================================================
-- Migration 0003: Workshop Operations (Rule 55 Challans, Fabrication Jobs,
-- Raw Material Stock, Service Tickets), Non-GST Expenses & Bank Book,
-- Quote Revisions & Share Portal RPCs, and Supabase Storage Media Buckets.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. QUOTATIONS: REVISION HISTORY & SECURE SHARE TOKEN PORTAL
-- ------------------------------------------------------------------------------
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS share_token TEXT;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS revision_number INT NOT NULL DEFAULT 1;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS revisions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS approved_by_name TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_quotations_share_token
  ON public.quotations(share_token)
  WHERE share_token IS NOT NULL;

-- Read-only public quote view via exact unguessable share_token (never exposes other org rows)
CREATE OR REPLACE FUNCTION public.get_public_quote_by_token(p_token TEXT)
RETURNS JSONB AS $$
DECLARE
  v_quote public.quotations%ROWTYPE;
  v_items JSONB;
  v_profile JSONB;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 24 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_quote
  FROM public.quotations
  WHERE share_token = trim(p_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(qi) ORDER BY qi.item_number ASC), '[]'::jsonb)
  INTO v_items
  FROM public.quotation_items qi
  WHERE qi.quotation_id = v_quote.id;

  SELECT jsonb_build_object(
    'shopName', bp.shop_name,
    'tagline', bp.tagline,
    'mobile', bp.mobile,
    'email', bp.email,
    'address', bp.address,
    'city', bp.city,
    'state', bp.state,
    'gstin', bp.gstin,
    'bankName', bp.bank_name,
    'accountNo', bp.account_no,
    'ifscCode', bp.ifsc_code,
    'upiId', bp.upi_id,
    'companyLogoUrl', bp.company_logo_url,
    'termsAndConditions', bp.terms_and_conditions
  ) INTO v_profile
  FROM public.business_profile bp
  WHERE bp.org_id = v_quote.org_id OR bp.user_id = v_quote.user_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'id', v_quote.id,
    'quoteNumber', v_quote.quote_number,
    'date', v_quote.date,
    'validUntil', v_quote.valid_until,
    'status', v_quote.status,
    'notes', v_quote.notes,
    'deliveryTimeline', v_quote.delivery_timeline,
    'paymentTerms', v_quote.payment_terms,
    'extraCharges', v_quote.extra_charges,
    'subtotal', v_quote.subtotal,
    'gstAmount', v_quote.gst_amount,
    'grandTotal', v_quote.grand_total,
    'totalAreaSqFt', v_quote.total_area_sqft,
    'revisionNumber', v_quote.revision_number,
    'approvedAt', v_quote.approved_at,
    'approvedByName', v_quote.approved_by_name,
    'customer', v_quote.customer_snapshot,
    'items', v_items,
    'businessProfile', COALESCE(v_profile, '{}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.approve_public_quote_by_token(
  p_token TEXT,
  p_approver_name TEXT DEFAULT 'Customer'
)
RETURNS JSONB AS $$
DECLARE
  v_quote public.quotations%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 24 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid approval token');
  END IF;

  SELECT * INTO v_quote
  FROM public.quotations
  WHERE share_token = trim(p_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quotation not found');
  END IF;

  IF v_quote.status = 'invoiced' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'invoiced', 'alreadyApproved', true);
  END IF;

  UPDATE public.quotations
  SET
    status = 'confirmed',
    approved_at = COALESCE(approved_at, now()),
    approved_by_name = COALESCE(NULLIF(trim(p_approver_name), ''), 'Customer')
  WHERE id = v_quote.id;

  INSERT INTO public.audit_logs (
    id, org_id, actor_user_id, entity_type, entity_id, entity_label,
    action, outcome, details
  )
  VALUES (
    'aud-' || extract(epoch from now())::bigint::text || '-' || substr(md5(random()::text), 1, 6),
    v_quote.org_id,
    v_quote.user_id,
    'quotation',
    v_quote.id,
    v_quote.quote_number,
    'QUOTE_CLIENT_APPROVED',
    'success',
    'Customer approved quotation via secure share link (' || COALESCE(NULLIF(trim(p_approver_name), ''), 'Customer') || ').'
  );

  RETURN jsonb_build_object('ok', true, 'status', 'confirmed', 'quoteNumber', v_quote.quote_number);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.get_public_quote_by_token(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_quote_by_token(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.approve_public_quote_by_token(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_public_quote_by_token(TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. B1: DELIVERY CHALLANS (CGST RULE 55)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_challans (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  challan_number TEXT NOT NULL,
  challan_date TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('installation_batch', 'job_work', 'warranty_replacement', 'own_use', 'return')),
  customer_id TEXT,
  customer_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  place_of_supply TEXT,
  vehicle_number TEXT,
  transporter_name TEXT,
  transporter_id TEXT,
  eway_bill_number TEXT,
  status TEXT NOT NULL CHECK (status IN ('open', 'delivered', 'invoiced', 'cancelled')) DEFAULT 'open',
  linked_invoice_id TEXT,
  linked_invoice_number TEXT,
  notes TEXT,
  total_estimated_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_challans_org_id ON public.delivery_challans(org_id);

-- ------------------------------------------------------------------------------
-- 3. B2: FABRICATION JOB CARDS & SITE MEASUREMENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fabrication_jobs (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_number TEXT NOT NULL,
  quotation_id TEXT,
  quote_number TEXT,
  invoice_id TEXT,
  invoice_number TEXT,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  site_label TEXT,
  stage TEXT NOT NULL CHECK (stage IN ('measured', 'confirmed', 'cutting', 'welding', 'glazing', 'qc_passed', 'dispatched', 'installed')) DEFAULT 'measured',
  scheduled_start_date TEXT,
  target_handover_date TEXT,
  installed_date TEXT,
  assigned_team TEXT,
  measurements JSONB NOT NULL DEFAULT '[]'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  bar_length_mm INT NOT NULL DEFAULT 6000,
  estimated_material_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  actual_material_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  labour_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  wastage_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  quoted_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fabrication_jobs_org_id ON public.fabrication_jobs(org_id);

-- ------------------------------------------------------------------------------
-- 4. B3: RAW MATERIAL INVENTORY & STOCK MOVEMENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.raw_material_stock (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  material_type TEXT NOT NULL CHECK (material_type IN ('profile_bar', 'glass_sheet', 'reinforcement', 'hardware', 'mesh_gasket', 'consumable')),
  unit TEXT NOT NULL DEFAULT 'NOS',
  standard_length_mm INT,
  current_qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
  min_alert_qty NUMERIC(12, 2) NOT NULL DEFAULT 5,
  avg_unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  brand TEXT,
  color_foil TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_raw_material_stock_org_id ON public.raw_material_stock(org_id);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  stock_item_id TEXT NOT NULL REFERENCES public.raw_material_stock(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('inward_purchase', 'issue_to_job', 'offcut_return', 'scrap_wastage', 'adjustment')),
  quantity NUMERIC(12, 2) NOT NULL,
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reference_id TEXT,
  reference_label TEXT,
  notes TEXT,
  movement_date TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_org_id ON public.stock_movements(org_id);

-- ------------------------------------------------------------------------------
-- 5. B4: WARRANTY TRACKING & SERVICE TICKETS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_tickets (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  ticket_number TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  invoice_id TEXT,
  invoice_number TEXT,
  job_id TEXT,
  handover_date TEXT NOT NULL,
  issue_summary TEXT NOT NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('free_warranty', 'chargeable_repair')) DEFAULT 'free_warranty',
  status TEXT NOT NULL CHECK (status IN ('open', 'scheduled', 'resolved', 'closed')) DEFAULT 'open',
  visit_date TEXT,
  charge_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  linked_challan_id TEXT,
  linked_invoice_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_tickets_org_id ON public.service_tickets(org_id);

-- ------------------------------------------------------------------------------
-- 6. C1: NON-GST EXPENSES, CASH/BANK BOOK & BANK RECONCILIATION
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expense_entries (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  expense_date TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  payee_name TEXT,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'NEFT', 'Cheque', 'Card')) DEFAULT 'Cash',
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ref_no TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expense_entries_org_id ON public.expense_entries(org_id);

CREATE TABLE IF NOT EXISTS public.bank_transactions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  txn_date TEXT NOT NULL,
  description TEXT NOT NULL,
  ref_no TEXT,
  credit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  debit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN ('unmatched', 'matched_receipt', 'matched_vendor', 'matched_expense', 'ignored')) DEFAULT 'unmatched',
  matched_entity_id TEXT,
  matched_entity_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_transactions_org_id ON public.bank_transactions(org_id);

-- ------------------------------------------------------------------------------
-- 7. ATTACH ANTI-SPOOFING ORG OWNERSHIP TRIGGERS & RLS TO ALL NEW TABLES
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  new_tbls TEXT[] := ARRAY[
    'delivery_challans',
    'fabrication_jobs',
    'raw_material_stock',
    'stock_movements',
    'service_tickets',
    'expense_entries',
    'bank_transactions'
  ];
BEGIN
  FOREACH t IN ARRAY new_tbls LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_org_ownership ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_enforce_org_ownership BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_org_ownership();',
      t
    );

    EXECUTE format('DROP POLICY IF EXISTS "%s_select_org" ON public.%I;', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_org" ON public.%I;', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_org" ON public.%I;', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_org" ON public.%I;', t, t);

    EXECUTE format('CREATE POLICY "%s_select_org" ON public.%I FOR SELECT USING (public.is_org_member(org_id));', t, t);
    EXECUTE format('CREATE POLICY "%s_insert_org" ON public.%I FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY[''owner'',''admin'',''accountant'',''staff'']));', t, t);
    EXECUTE format('CREATE POLICY "%s_update_org" ON public.%I FOR UPDATE USING (public.has_org_role(org_id, ARRAY[''owner'',''admin'',''accountant'',''staff''])) WITH CHECK (public.has_org_role(org_id, ARRAY[''owner'',''admin'',''accountant'',''staff'']));', t, t);
    EXECUTE format('CREATE POLICY "%s_delete_org" ON public.%I FOR DELETE USING (public.has_org_role(org_id, ARRAY[''owner'',''admin'',''accountant'']));', t, t);
  END LOOP;
END $$;

REVOKE ALL ON
  public.delivery_challans,
  public.fabrication_jobs,
  public.raw_material_stock,
  public.stock_movements,
  public.service_tickets,
  public.expense_entries,
  public.bank_transactions
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.delivery_challans,
  public.fabrication_jobs,
  public.raw_material_stock,
  public.stock_movements,
  public.service_tickets,
  public.expense_entries,
  public.bank_transactions
TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. SUPABASE STORAGE MEDIA BUCKETS (`company-logos` & `user-avatars`)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('company-logos', 'company-logos', true), ('user-avatars', 'user-avatars', true)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "Org members upload company logos" ON storage.objects;
    CREATE POLICY "Org members upload company logos" ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id IN ('company-logos', 'user-avatars')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "Users update own media objects" ON storage.objects;
    CREATE POLICY "Users update own media objects" ON storage.objects FOR UPDATE
      TO authenticated
      USING (
        bucket_id IN ('company-logos', 'user-avatars')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "Users delete own media objects" ON storage.objects;
    CREATE POLICY "Users delete own media objects" ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id IN ('company-logos', 'user-avatars')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;
