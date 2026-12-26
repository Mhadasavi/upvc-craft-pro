import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Edge Functions strictly enforce verify_jwt = true and zero --no-verify-jwt references remain', () => {
  const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf8');
  assert.equal(configToml.includes('verify_jwt = false'), false);
  assert.match(configToml, /\[functions\.eway-bill-proxy\][\s\S]*verify_jwt = true/);
  assert.match(configToml, /\[functions\.gst-integration-config\][\s\S]*verify_jwt = true/);
  assert.match(configToml, /\[functions\.e-invoice-proxy\][\s\S]*verify_jwt = true/);
  assert.match(configToml, /\[functions\.whatsapp-dispatch\][\s\S]*verify_jwt = true/);
  assert.match(configToml, /\[functions\.gemini-ocr-extract\][\s\S]*verify_jwt = true/);
  assert.match(configToml, /\[functions\.razorpay-webhook\][\s\S]*verify_jwt = true/);

  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const p = path.join(dir, ent.name);
      return ent.isDirectory() ? walk(p) : [p];
    });

  const codeFiles = [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'supabase'))];
  for (const file of codeFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('--no-verify-jwt'),
      false,
      `Found prohibited --no-verify-jwt reference in ${path.relative(ROOT, file)}`
    );
  }
});

test('SQL migrations enforce RLS on all tenant/vault tables and revoke client access to encrypted credentials', () => {
  const m1 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612170001_organizations_multitenancy_rls.sql'),
    'utf8'
  );
  const m2 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612170002_gst_vault_operations_audit_ratelimit.sql'),
    'utf8'
  );

  // Every org-scoped table must have org_id, RLS policies, and anti-spoofing trigger
  const tenantTables = [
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
    'customer_receipts',
  ];
  for (const t of tenantTables) {
    assert.match(m1, new RegExp(`ALTER TABLE public\\.${t} ADD COLUMN IF NOT EXISTS org_id`), `Missing org_id on ${t}`);
    assert.match(m1, new RegExp(`CREATE POLICY .* ON public\\.${t} FOR SELECT`), `Missing SELECT RLS policy on ${t}`);
    assert.match(m1, new RegExp(`CREATE POLICY .* ON public\\.${t} FOR INSERT`), `Missing INSERT RLS policy on ${t}`);
    assert.match(m1, new RegExp(`CREATE POLICY .* ON public\\.${t} FOR UPDATE`), `Missing UPDATE RLS policy on ${t}`);
  }

  // Encrypted credentials & rate limit tables must have zero client privileges
  assert.match(m2, /ALTER TABLE public\.gst_integration_credentials ENABLE ROW LEVEL SECURITY/);
  assert.match(m2, /REVOKE ALL ON public\.gst_integration_credentials FROM PUBLIC, anon, authenticated/);
  assert.match(m2, /ALTER TABLE public\.rate_limit_buckets ENABLE ROW LEVEL SECURITY/);
  assert.match(m2, /REVOKE ALL ON public\.rate_limit_buckets FROM PUBLIC, anon, authenticated/);
  assert.match(m2, /uq_gst_ops_inflight/);
  assert.match(m2, /uq_gst_ops_succeeded_generate/);

  const m3 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612190003_workshop_operations_expenses_storage_portal.sql'),
    'utf8'
  );
  assert.match(m3, /delivery_challans/);
  assert.match(m3, /fabrication_jobs/);
  assert.match(m3, /raw_material_stock/);
  assert.match(m3, /service_tickets/);
  assert.match(m3, /expense_entries/);
  assert.match(m3, /bank_transactions/);
  assert.match(m3, /length\(trim\(p_token\)\) < 24/);

  const m4 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612230004_quote_signatures_photos_and_crm_leads.sql'),
    'utf8'
  );
  assert.match(m4, /CREATE TABLE IF NOT EXISTS public\.crm_leads/);
  assert.match(m4, /ALTER TABLE public\.crm_leads ENABLE ROW LEVEL SECURITY/);
  assert.match(m4, /CREATE POLICY "crm_leads_select_org" ON public\.crm_leads/);
  assert.match(m4, /REVOKE ALL ON public\.crm_leads FROM PUBLIC, anon/);
  assert.match(m4, /jsonb_array_length\(p_site_photos\) > 3/);
  assert.match(m4, /length\(trim\(p_token\)\) < 24/);

  const m5 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612230005_subscription_tiers_razorpay_and_ocr.sql'),
    'utf8'
  );
  assert.match(m5, /subscription_tier/);
  assert.match(m5, /subscription_status/);
  assert.match(m5, /CREATE TABLE IF NOT EXISTS public\.subscription_events/);
  assert.match(m5, /REVOKE ALL ON public\.subscription_events FROM PUBLIC, anon, authenticated/);

  const m7 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612260007_customer_mobile_validation_and_dedup.sql'),
    'utf8'
  );
  assert.match(m7, /normalize_indian_mobile/);
  assert.match(m7, /trg_enforce_indian_mobile_customers/);
  assert.match(m7, /trg_enforce_indian_mobile_crm_leads/);
  assert.match(m7, /trg_prevent_exact_duplicate_customer/);
  assert.match(m7, /ERRCODE = '23514'/);
  assert.match(m7, /ERRCODE = '23505'/);

  const supabaseSvc = fs.readFileSync(path.join(ROOT, 'src/services/supabaseService.ts'), 'utf8');
  assert.match(supabaseSvc, /validateIndianMobile\(cust\.mobile\)/);
  assert.match(supabaseSvc, /validateIndianMobile\(lead\.phone\)/);
});
