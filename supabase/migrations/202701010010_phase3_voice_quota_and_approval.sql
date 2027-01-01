-- ==============================================================================
-- Migration 0010: Phase 3 Voice-to-Estimate AI Quotas & Maker-Checker Approval
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.ai_usage_monthly (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year_month TEXT NOT NULL,
  usage_count INT NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_usage_org_month
  ON public.ai_usage_monthly(org_id, year_month);

ALTER TABLE public.ai_usage_monthly ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_usage_select_org" ON public.ai_usage_monthly;
CREATE POLICY "ai_usage_select_org" ON public.ai_usage_monthly
  FOR SELECT USING (public.is_org_member(org_id));

REVOKE ALL ON public.ai_usage_monthly FROM PUBLIC, anon;
GRANT SELECT ON public.ai_usage_monthly TO authenticated;
GRANT ALL ON public.ai_usage_monthly TO service_role;

-- Extend quotations status CHECK constraint (safely) if present to support pending_approval
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quotations_status_check'
      AND conrelid = 'public.quotations'::regclass
  ) THEN
    ALTER TABLE public.quotations DROP CONSTRAINT quotations_status_check;
    ALTER TABLE public.quotations
      ADD CONSTRAINT quotations_status_check
      CHECK (status IN ('draft', 'pending_approval', 'sent', 'confirmed', 'invoiced'));
  END IF;
END $$;
