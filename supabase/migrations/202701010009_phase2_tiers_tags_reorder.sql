-- ==============================================================================
-- Migration 0009: Phase 2 Package Comparison Tiers, Project Tags & Reorder Level
-- ==============================================================================

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS package_tiers JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS selected_package_tier_id TEXT,
  ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.crm_leads
  ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.raw_material_stock
  ADD COLUMN IF NOT EXISTS reorder_level NUMERIC(12, 2);
