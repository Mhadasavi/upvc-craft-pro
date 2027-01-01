-- ==============================================================================
-- Migration 0008: Usable Off-Cut Inventory & Site-vs-Quote Variance Support
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.offcut_inventory (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_brand TEXT NOT NULL,
  profile_series TEXT NOT NULL DEFAULT '60mm',
  finish TEXT NOT NULL DEFAULT 'white',
  length_mm INT NOT NULL CHECK (length_mm > 0),
  quantity INT NOT NULL CHECK (quantity >= 0) DEFAULT 1,
  source_job_id TEXT,
  source_job_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offcut_inventory_org_id
  ON public.offcut_inventory(org_id);

ALTER TABLE public.offcut_inventory ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_enforce_org_ownership ON public.offcut_inventory;
CREATE TRIGGER trg_enforce_org_ownership
  BEFORE INSERT OR UPDATE ON public.offcut_inventory
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_org_ownership();

DROP POLICY IF EXISTS "offcut_inventory_select_org" ON public.offcut_inventory;
DROP POLICY IF EXISTS "offcut_inventory_insert_org" ON public.offcut_inventory;
DROP POLICY IF EXISTS "offcut_inventory_update_org" ON public.offcut_inventory;
DROP POLICY IF EXISTS "offcut_inventory_delete_org" ON public.offcut_inventory;

CREATE POLICY "offcut_inventory_select_org" ON public.offcut_inventory
  FOR SELECT USING (public.is_org_member(org_id));

CREATE POLICY "offcut_inventory_insert_org" ON public.offcut_inventory
  FOR INSERT WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));

CREATE POLICY "offcut_inventory_update_org" ON public.offcut_inventory
  FOR UPDATE USING (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner','admin','accountant','staff']));

CREATE POLICY "offcut_inventory_delete_org" ON public.offcut_inventory
  FOR DELETE USING (public.has_org_role(org_id, ARRAY['owner','admin','accountant']));

REVOKE ALL ON public.offcut_inventory FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.offcut_inventory TO authenticated;
GRANT ALL ON public.offcut_inventory TO service_role;
