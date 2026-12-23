-- ==============================================================================
-- Migration 0005: SaaS Subscription Tiers, Razorpay Webhook Event Log,
-- and Organization Billing Columns (`subscription_tier`, `subscription_status`).
-- ==============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL
    CHECK (subscription_tier IN ('free', 'starter', 'pro', 'business')) DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL
    CHECK (subscription_status IN ('active', 'trialing', 'past_due', 'cancelled')) DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS razorpay_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_updated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id TEXT PRIMARY KEY,
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_type TEXT NOT NULL,
  razorpay_event_id TEXT,
  plan_id TEXT,
  resolved_tier TEXT CHECK (resolved_tier IN ('free', 'starter', 'pro', 'business')),
  subscription_status TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscription_events ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_events_rzp_event
  ON public.subscription_events(razorpay_event_id)
  WHERE razorpay_event_id IS NOT NULL;

ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_events FROM PUBLIC, anon, authenticated;
