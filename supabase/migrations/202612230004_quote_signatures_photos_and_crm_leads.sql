-- ==============================================================================
-- Migration 0004: Digital E-Signatures & Site Reference Photos on Quotations,
-- Supabase Storage Buckets (`quote-site-photos`, `quote-signatures`),
-- Updated Token-Gated Portal RPCs, and Multi-Tenant CRM Lead Pipeline (`crm_leads`).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. QUOTATIONS: CUSTOMER DIGITAL SIGNATURE & UP TO 3 SITE REFERENCE PHOTOS
-- ------------------------------------------------------------------------------
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS customer_signature_url TEXT;
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS site_photos JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Read-only public quote view via exact unguessable share_token (includes signature & site photos)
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
    'customerSignatureUrl', v_quote.customer_signature_url,
    'sitePhotos', COALESCE(v_quote.site_photos, '[]'::jsonb),
    'customer', v_quote.customer_snapshot,
    'items', v_items,
    'businessProfile', COALESCE(v_profile, '{}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Replace 2-arg signature cleanly with 4-arg backwards-compatible signature
DROP FUNCTION IF EXISTS public.approve_public_quote_by_token(TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.approve_public_quote_by_token(
  p_token TEXT,
  p_approver_name TEXT DEFAULT 'Customer',
  p_signature_url TEXT DEFAULT NULL,
  p_site_photos JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_quote public.quotations%ROWTYPE;
  v_clean_sig TEXT;
  v_clean_photos JSONB;
  v_approved_at TIMESTAMPTZ;
  v_approver TEXT;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 24 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid approval token');
  END IF;

  v_clean_sig := NULLIF(trim(COALESCE(p_signature_url, '')), '');
  IF v_clean_sig IS NOT NULL THEN
    IF length(v_clean_sig) > 500000 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Signature image exceeds maximum size limit');
    END IF;
    IF NOT (v_clean_sig ~ '^data:image/(png|jpeg|webp);base64,' OR v_clean_sig ~ '^https://') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Invalid signature format');
    END IF;
  END IF;

  IF p_site_photos IS NOT NULL THEN
    IF jsonb_typeof(p_site_photos) <> 'array' OR jsonb_array_length(p_site_photos) > 3 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Maximum 3 site-reference photos allowed per quotation');
    END IF;
    v_clean_photos := p_site_photos;
  END IF;

  SELECT * INTO v_quote
  FROM public.quotations
  WHERE share_token = trim(p_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quotation not found');
  END IF;

  IF v_quote.status = 'invoiced' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 'invoiced',
      'alreadyApproved', true,
      'approvedAt', v_quote.approved_at,
      'approvedByName', v_quote.approved_by_name,
      'customerSignatureUrl', v_quote.customer_signature_url,
      'sitePhotos', COALESCE(v_quote.site_photos, '[]'::jsonb)
    );
  END IF;

  v_approved_at := COALESCE(v_quote.approved_at, now());
  v_approver := COALESCE(NULLIF(trim(p_approver_name), ''), 'Customer');

  UPDATE public.quotations
  SET
    status = 'confirmed',
    approved_at = v_approved_at,
    approved_by_name = v_approver,
    customer_signature_url = COALESCE(v_clean_sig, customer_signature_url),
    site_photos = COALESCE(v_clean_photos, site_photos)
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
    'Customer approved quotation via secure share link (' || v_approver || ')' ||
      CASE WHEN v_clean_sig IS NOT NULL THEN ' with digital signature' ELSE '' END || '.'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'confirmed',
    'quoteNumber', v_quote.quote_number,
    'approvedAt', v_approved_at,
    'approvedByName', v_approver,
    'customerSignatureUrl', COALESCE(v_clean_sig, v_quote.customer_signature_url),
    'sitePhotos', COALESCE(v_clean_photos, v_quote.site_photos, '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.attach_public_quote_photos_by_token(
  p_token TEXT,
  p_site_photos JSONB
)
RETURNS JSONB AS $$
DECLARE
  v_quote public.quotations%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 24 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid portal token');
  END IF;

  IF p_site_photos IS NULL OR jsonb_typeof(p_site_photos) <> 'array' OR jsonb_array_length(p_site_photos) > 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maximum 3 site-reference photos allowed per quotation');
  END IF;

  SELECT * INTO v_quote
  FROM public.quotations
  WHERE share_token = trim(p_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quotation not found');
  END IF;

  UPDATE public.quotations
  SET site_photos = p_site_photos
  WHERE id = v_quote.id;

  RETURN jsonb_build_object('ok', true, 'sitePhotos', p_site_photos);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.get_public_quote_by_token(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_quote_by_token(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.approve_public_quote_by_token(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_public_quote_by_token(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.attach_public_quote_photos_by_token(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_public_quote_photos_by_token(TEXT, JSONB) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. SUPABASE STORAGE MEDIA BUCKETS (`quote-site-photos`, `quote-signatures`)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('quote-site-photos', 'quote-site-photos', true), ('quote-signatures', 'quote-signatures', true)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "Org members upload quote media" ON storage.objects;
    CREATE POLICY "Org members upload quote media" ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id IN ('quote-site-photos', 'quote-signatures')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "Users update own quote media" ON storage.objects;
    CREATE POLICY "Users update own quote media" ON storage.objects FOR UPDATE
      TO authenticated
      USING (
        bucket_id IN ('quote-site-photos', 'quote-signatures')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "Users delete own quote media" ON storage.objects;
    CREATE POLICY "Users delete own quote media" ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id IN ('quote-site-photos', 'quote-signatures')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. CRM LEAD PIPELINE & FOLLOW-UP REMINDERS (`crm_leads`)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_leads (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  site_area TEXT NOT NULL DEFAULT '',
  estimated_sq_ft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  stage TEXT NOT NULL CHECK (stage IN ('New Enquiry', 'Site Measured', 'Quote Sent', 'Follow-Up Due', 'Won', 'Lost')) DEFAULT 'New Enquiry',
  next_follow_up_date TEXT NOT NULL,
  notes TEXT,
  linked_customer_id TEXT,
  linked_quote_id TEXT,
  last_contacted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure org_id exists even if supabase_schema.sql created crm_leads beforehand
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

UPDATE public.crm_leads l
SET org_id = (
  SELECT om.org_id FROM public.organization_members om
  WHERE om.user_id = l.user_id AND om.status = 'active'
  ORDER BY om.created_at ASC LIMIT 1
)
WHERE l.org_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_crm_leads_org_id ON public.crm_leads(org_id);
CREATE INDEX IF NOT EXISTS idx_crm_leads_follow_up ON public.crm_leads(next_follow_up_date);

ALTER TABLE public.crm_leads ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_enforce_org_ownership ON public.crm_leads;
CREATE TRIGGER trg_enforce_org_ownership
  BEFORE INSERT OR UPDATE ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_org_ownership();

DROP POLICY IF EXISTS "crm_leads_select_org" ON public.crm_leads;
CREATE POLICY "crm_leads_select_org" ON public.crm_leads
  FOR SELECT USING (public.is_org_member(org_id));

DROP POLICY IF EXISTS "crm_leads_insert_org" ON public.crm_leads;
CREATE POLICY "crm_leads_insert_org" ON public.crm_leads
  FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));

DROP POLICY IF EXISTS "crm_leads_update_org" ON public.crm_leads;
CREATE POLICY "crm_leads_update_org" ON public.crm_leads
  FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));

DROP POLICY IF EXISTS "crm_leads_delete_org" ON public.crm_leads;
CREATE POLICY "crm_leads_delete_org" ON public.crm_leads
  FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner','admin','accountant']));

REVOKE ALL ON public.crm_leads FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_leads TO authenticated;
