-- ==============================================================================
-- Migration 0011: Phase 4 Consolidation — Approval Columns, Site Variance Log,
-- AI Usage Audit Logs & Aluminium Catalog Presets (Idempotent + Org-Scoped RLS)
-- ==============================================================================

-- 1. Quotation Maker-Checker Approval Metadata
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS quote_approval_status TEXT DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS approved_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quotations_approval_status_check'
      AND conrelid = 'public.quotations'::regclass
  ) THEN
    ALTER TABLE public.quotations
      ADD CONSTRAINT quotations_approval_status_check
      CHECK (quote_approval_status IN ('not_required', 'pending_approval', 'approved', 'rejected'));
  END IF;
END $$;

-- 2. Site-vs-Quote Measurement Variance Audit Log
CREATE TABLE IF NOT EXISTS public.site_measurement_variance (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  opening_tag TEXT NOT NULL,
  quoted_width_mm NUMERIC(10, 2) NOT NULL,
  quoted_height_mm NUMERIC(10, 2) NOT NULL,
  site_width_mm NUMERIC(10, 2) NOT NULL,
  site_height_mm NUMERIC(10, 2) NOT NULL,
  delta_width_mm NUMERIC(10, 2) NOT NULL,
  delta_height_mm NUMERIC(10, 2) NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('ok', 'amber', 'red')) DEFAULT 'ok',
  override_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_variance_org_id
  ON public.site_measurement_variance(org_id);

ALTER TABLE public.site_measurement_variance ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_enforce_org_ownership ON public.site_measurement_variance;
CREATE TRIGGER trg_enforce_org_ownership
  BEFORE INSERT OR UPDATE ON public.site_measurement_variance
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_org_ownership();

DROP POLICY IF EXISTS "site_variance_select_org" ON public.site_measurement_variance;
DROP POLICY IF EXISTS "site_variance_insert_org" ON public.site_measurement_variance;
DROP POLICY IF EXISTS "site_variance_update_org" ON public.site_measurement_variance;
DROP POLICY IF EXISTS "site_variance_delete_org" ON public.site_measurement_variance;

CREATE POLICY "site_variance_select_org" ON public.site_measurement_variance
  FOR SELECT USING (public.is_org_member(org_id));
CREATE POLICY "site_variance_insert_org" ON public.site_measurement_variance
  FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));
CREATE POLICY "site_variance_update_org" ON public.site_measurement_variance
  FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));
CREATE POLICY "site_variance_delete_org" ON public.site_measurement_variance
  FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner','admin']));

REVOKE ALL ON public.site_measurement_variance FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_measurement_variance TO authenticated;
GRANT ALL ON public.site_measurement_variance TO service_role;

-- 3. AI Usage Logs (OCR & Voice-to-Estimate Quota Auditing)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK (feature IN ('ocr_extract', 'voice_estimate')),
  model_used TEXT,
  year_month TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'quota_exceeded', 'error')) DEFAULT 'success',
  item_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_org_month
  ON public.ai_usage_logs(org_id, year_month);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_usage_logs_select_org" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_select_org" ON public.ai_usage_logs
  FOR SELECT USING (public.is_org_member(org_id));

REVOKE ALL ON public.ai_usage_logs FROM PUBLIC, anon;
GRANT SELECT ON public.ai_usage_logs TO authenticated;
GRANT ALL ON public.ai_usage_logs TO service_role;

-- 4. Aluminium Catalog Presets (Global read-only seed for authenticated shops)
CREATE TABLE IF NOT EXISTS public.aluminium_catalog_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  series_depth_mm TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('windows', 'doors', 'custom')),
  default_hsn TEXT NOT NULL DEFAULT '76101000',
  default_gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18,
  default_uqc TEXT NOT NULL DEFAULT 'SQF',
  base_rate_per_sqft NUMERIC(10, 2) NOT NULL,
  section_weight_kg_per_sqft NUMERIC(6, 3) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.aluminium_catalog_presets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "alu_presets_read_authenticated" ON public.aluminium_catalog_presets;
CREATE POLICY "alu_presets_read_authenticated" ON public.aluminium_catalog_presets
  FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.aluminium_catalog_presets FROM PUBLIC, anon;
GRANT SELECT ON public.aluminium_catalog_presets TO authenticated;
GRANT ALL ON public.aluminium_catalog_presets TO service_role;

INSERT INTO public.aluminium_catalog_presets
  (id, name, series_depth_mm, category, default_hsn, default_gst_rate, default_uqc, base_rate_per_sqft, section_weight_kg_per_sqft)
VALUES
  ('alu-jindal-20x50-sliding', 'Jindal 20x50mm 2-Track Sliding Window', '50mm', 'windows', '76101000', 18, 'SQF', 360, 0.620),
  ('alu-domal-27x65-sliding', 'Domal 27x65mm 2-Track Sliding Window', '65mm', 'windows', '76101000', 18, 'SQF', 480, 0.920),
  ('alu-domal-3track-mesh', 'Domal 3-Track Sliding Window with SS Mesh', '92mm', 'windows', '76101000', 18, 'SQF', 590, 1.180),
  ('alu-euro-casement-60', 'Euro Groove Casement Window (60mm)', '60mm', 'windows', '76101000', 18, 'SQF', 620, 1.050),
  ('alu-thermal-break-65', 'Thermal Break Architectural System (65mm)', '65mm', 'windows', '76101000', 18, 'SQF', 980, 1.480),
  ('alu-slimline-lift-slide', 'Slimline Interlock Lift & Slide Door (140mm)', '140mm', 'doors', '76101000', 18, 'SQF', 1280, 1.950),
  ('alu-bifold-70', 'Aluminium Slide & Fold / Bi-Fold Door (70mm)', '70mm', 'doors', '76101000', 18, 'SQF', 1120, 1.650),
  ('alu-office-partition', 'Aluminium Glazed Office Partition (45mm)', '45mm', 'custom', '76109090', 18, 'SQF', 320, 0.580)
ON CONFLICT (id) DO NOTHING;
