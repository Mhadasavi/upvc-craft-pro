-- ==============================================================================
-- Migration 0002: Encrypted GST Vault, Document Idempotency Operations,
-- Structured Tenant Audit Logs, and Server-Side Rate Limiting
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. NON-SENSITIVE INTEGRATION STATUS TABLE (Client-Readable via Org RLS)
-- Stores ONLY status, provider, environment, and boolean flags — NEVER secrets.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_integration_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  gstin VARCHAR(15) NOT NULL DEFAULT '',
  integration_kind TEXT NOT NULL CHECK (integration_kind IN ('eway_bill', 'e_invoice')) DEFAULT 'eway_bill',
  provider TEXT NOT NULL CHECK (provider IN ('sandbox', 'cleartax', 'mastersindia')) DEFAULT 'sandbox',
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')) DEFAULT 'sandbox',
  enabled BOOLEAN NOT NULL DEFAULT false,
  default_distance_km INT NOT NULL DEFAULT 25,
  has_api_key BOOLEAN NOT NULL DEFAULT false,
  has_client_id BOOLEAN NOT NULL DEFAULT false,
  has_client_secret BOOLEAN NOT NULL DEFAULT false,
  has_nic_username BOOLEAN NOT NULL DEFAULT false,
  has_nic_password BOOLEAN NOT NULL DEFAULT false,
  credential_hint TEXT,
  key_version INT NOT NULL DEFAULT 1,
  connection_status TEXT NOT NULL CHECK (connection_status IN ('disconnected', 'configured', 'verified', 'error')) DEFAULT 'disconnected',
  last_connected_at TIMESTAMPTZ,
  last_error_summary TEXT,
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, integration_kind, provider, environment, gstin)
);

CREATE INDEX IF NOT EXISTS idx_gst_configs_org_id ON public.gst_integration_configs(org_id);

ALTER TABLE public.gst_integration_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gst_configs_select_org" ON public.gst_integration_configs;
CREATE POLICY "gst_configs_select_org" ON public.gst_integration_configs FOR SELECT
  USING (public.is_org_member(org_id));

-- Writes happen via the authenticated `gst-integration-config` Edge Function, or org owner/admin for non-secret flags
DROP POLICY IF EXISTS "gst_configs_admin_insert" ON public.gst_integration_configs;
CREATE POLICY "gst_configs_admin_insert" ON public.gst_integration_configs FOR INSERT
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "gst_configs_admin_update" ON public.gst_integration_configs;
CREATE POLICY "gst_configs_admin_update" ON public.gst_integration_configs FOR UPDATE
  USING (public.has_org_role(org_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_org_role(org_id, ARRAY['owner', 'admin']));

REVOKE ALL ON public.gst_integration_configs FROM PUBLIC, anon;
GRANT SELECT ON public.gst_integration_configs TO authenticated;
GRANT ALL ON public.gst_integration_configs TO service_role;

-- ------------------------------------------------------------------------------
-- 2. ENCRYPTED CREDENTIALS VAULT (SERVER-SIDE SERVICE_ROLE ONLY — NO CLIENT ACCESS)
-- Stores AES-256-GCM ciphertext with AAD bound to org_id + config_id + key_version.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_integration_credentials (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  config_id UUID NOT NULL UNIQUE REFERENCES public.gst_integration_configs(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key_version INT NOT NULL DEFAULT 1,
  iv_b64 TEXT NOT NULL,
  ciphertext_b64 TEXT NOT NULL,
  auth_tag_b64 TEXT NOT NULL,
  aad_text TEXT NOT NULL,
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gst_creds_org_id ON public.gst_integration_credentials(org_id);

ALTER TABLE public.gst_integration_credentials ENABLE ROW LEVEL SECURITY;

-- Explicitly ensure zero client access to encrypted credential material
REVOKE ALL ON public.gst_integration_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.gst_integration_credentials TO service_role;

-- ------------------------------------------------------------------------------
-- 3. IDEMPOTENT GST DOCUMENT OPERATIONS (E-INVOICE & E-WAY BILL TRACKER)
-- Prevents duplicate concurrent generation and supports outcome_unknown recovery.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_document_operations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  operation_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  invoice_id TEXT NOT NULL,
  doc_kind TEXT NOT NULL CHECK (doc_kind IN ('eway_bill', 'e_invoice')),
  action_type TEXT NOT NULL CHECK (action_type IN ('generate', 'cancel', 'update_part_b', 'reconcile')),
  provider TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')),
  gstin VARCHAR(15) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'succeeded', 'failed', 'outcome_unknown')),
  request_hash TEXT NOT NULL,
  provider_ref TEXT,
  doc_number TEXT,
  doc_date TEXT,
  valid_upto TEXT,
  irn TEXT,
  ack_no TEXT,
  ack_date TEXT,
  signed_qr_code TEXT,
  error_code TEXT,
  error_summary TEXT,
  attempt_count INT NOT NULL DEFAULT 1,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gst_ops_org_invoice ON public.gst_document_operations(org_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_gst_ops_status ON public.gst_document_operations(status, updated_at);

-- Concurrency lock: only 1 queued/processing operation per (org, invoice, doc_kind, action)
CREATE UNIQUE INDEX IF NOT EXISTS uq_gst_ops_inflight
  ON public.gst_document_operations (org_id, invoice_id, doc_kind, action_type)
  WHERE status IN ('queued', 'processing');

-- Prevent duplicate active minting of same invoice unless cancelled first (or distinct action)
CREATE UNIQUE INDEX IF NOT EXISTS uq_gst_ops_succeeded_generate
  ON public.gst_document_operations (org_id, invoice_id, doc_kind)
  WHERE action_type = 'generate' AND status = 'succeeded';

CREATE UNIQUE INDEX IF NOT EXISTS uq_gst_ops_idempotency
  ON public.gst_document_operations (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.gst_document_operations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gst_ops_select_org" ON public.gst_document_operations;
CREATE POLICY "gst_ops_select_org" ON public.gst_document_operations FOR SELECT
  USING (public.is_org_member(org_id));

-- Only Edge Functions (service_role) mutate operation states to prevent client state forgery
REVOKE ALL ON public.gst_document_operations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gst_document_operations TO authenticated;
GRANT ALL ON public.gst_document_operations TO service_role;

-- ------------------------------------------------------------------------------
-- 4. STRUCTURED TENANT AUDIT LOGS (APPEND-ONLY FOR AUTHENTICATED CLIENTS)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  operation_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_label TEXT NOT NULL,
  action TEXT NOT NULL,
  provider TEXT,
  environment TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'blocked', 'unknown')) DEFAULT 'success',
  details TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON public.audit_logs(org_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_logs_select_org" ON public.audit_logs;
CREATE POLICY "audit_logs_select_org" ON public.audit_logs FOR SELECT
  USING (public.is_org_member(org_id));

DROP POLICY IF EXISTS "audit_logs_insert_org" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_org" ON public.audit_logs FOR INSERT
  WITH CHECK (
    public.is_org_member(org_id)
    AND (actor_user_id IS NULL OR actor_user_id = auth.uid())
  );

-- No UPDATE or DELETE policies: audit logs are immutable from client connections
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;

-- ------------------------------------------------------------------------------
-- 5. SERVER-SIDE SLIDING/FIXED WINDOW RATE LIMITER (POSTGRES ATOMIC COUNTER)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  request_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.rate_limit_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.check_and_consume_rate_limit(
  p_bucket_key TEXT,
  p_max_requests INT,
  p_window_seconds INT
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INT,
  retry_after_seconds INT
) AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_window_start TIMESTAMPTZ;
  v_count INT;
  v_retry INT;
BEGIN
  IF p_max_requests <= 0 OR p_window_seconds <= 0 THEN
    RETURN QUERY SELECT false, 0, 60;
    RETURN;
  END IF;

  INSERT INTO public.rate_limit_buckets (bucket_key, window_start, request_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    request_count = CASE
      WHEN public.rate_limit_buckets.window_start + make_interval(secs => p_window_seconds) <= v_now
      THEN 1
      ELSE public.rate_limit_buckets.request_count + 1
    END,
    window_start = CASE
      WHEN public.rate_limit_buckets.window_start + make_interval(secs => p_window_seconds) <= v_now
      THEN v_now
      ELSE public.rate_limit_buckets.window_start
    END,
    updated_at = v_now
  RETURNING window_start, request_count INTO v_window_start, v_count;

  IF v_count > p_max_requests THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_window_start + make_interval(secs => p_window_seconds)) - v_now)))::INT);
    RETURN QUERY SELECT false, 0, v_retry;
  ELSE
    RETURN QUERY SELECT true, GREATEST(0, p_max_requests - v_count), 0;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.check_and_consume_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_consume_rate_limit(TEXT, INT, INT) TO service_role;
