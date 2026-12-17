-- ==============================================================================
-- uPVC Craft Pro — Multi-Tenant Supabase PostgreSQL Schema
-- Run this ENTIRE script once in Supabase Dashboard -> SQL Editor -> New Query
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 0. User Profiles & Role Access Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  role TEXT CHECK (role IN ('super_admin', 'user')) DEFAULT 'user',
  status TEXT CHECK (status IN ('active', 'pending', 'suspended')) DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 1. Customers Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name TEXT NOT NULL,
  company_name TEXT,
  mobile TEXT NOT NULL,
  email TEXT,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  gstin VARCHAR(15),
  shipping_address TEXT,
  shipping_city TEXT,
  shipping_state TEXT,
  same_as_billing BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Quotations Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.quotations (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  quote_number TEXT NOT NULL,
  customer_id TEXT REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_snapshot JSONB,
  date TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  status TEXT CHECK (status IN ('draft', 'sent', 'confirmed', 'invoiced')) DEFAULT 'draft',
  notes TEXT,
  delivery_timeline TEXT DEFAULT '7-10 Working Days',
  payment_terms TEXT DEFAULT '50% Advance, 40% Dispatch, 10% Handover',
  extra_charges JSONB DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_area_sqft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, quote_number)
);

-- 3. Quotation Line Items (Engineering & CAD Data)
CREATE TABLE IF NOT EXISTS public.quotation_items (
  id TEXT PRIMARY KEY,
  quotation_id TEXT REFERENCES public.quotations(id) ON DELETE CASCADE,
  item_number INT NOT NULL,
  name TEXT NOT NULL,
  location_tag TEXT,
  typology_id TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'in',
  raw_width NUMERIC(8, 2) NOT NULL,
  raw_height NUMERIC(8, 2) NOT NULL,
  width_inches NUMERIC(8, 2) NOT NULL,
  height_inches NUMERIC(8, 2) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  area_per_unit_sqft NUMERIC(8, 2) NOT NULL,
  total_area_sqft NUMERIC(8, 2) NOT NULL,
  glass_package TEXT NOT NULL,
  profile_brand TEXT NOT NULL,
  color_foil TEXT NOT NULL DEFAULT 'white',
  accessories JSONB NOT NULL DEFAULT '{}'::jsonb,
  rate_per_sqft NUMERIC(10, 2) NOT NULL,
  hardware_cost_per_unit NUMERIC(10, 2) NOT NULL DEFAULT 0,
  fitting_cost_per_sqft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  mesh_cost_per_sqft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(12, 2) NOT NULL,
  gst_amount NUMERIC(12, 2) NOT NULL,
  item_total NUMERIC(12, 2) NOT NULL,
  track_count INT DEFAULT 2,
  panel_count INT DEFAULT 2,
  opening_direction TEXT DEFAULT 'slide-left',
  profile_series TEXT,
  reinforcement_thickness TEXT
);

-- 4. Invoices Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.invoices (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  invoice_number TEXT NOT NULL,
  quotation_id TEXT,
  quote_number TEXT,
  customer_id TEXT REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_snapshot JSONB,
  date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  vehicle_number TEXT,
  place_of_supply TEXT,
  eway_bill_number TEXT,
  eway_bill_date TEXT,
  eway_bill_valid_upto TEXT,
  eway_distance_km NUMERIC(8, 2),
  transport_mode TEXT DEFAULT 'Road',
  vehicle_type TEXT DEFAULT 'Regular',
  transporter_id TEXT,
  transporter_name TEXT,
  trans_doc_no TEXT,
  trans_doc_date TEXT,
  reverse_charge BOOLEAN DEFAULT false,
  round_off NUMERIC(8, 2) DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL,
  advance_received NUMERIC(12, 2) DEFAULT 0,
  balance_due NUMERIC(12, 2) NOT NULL,
  status TEXT CHECK (status IN ('pending', 'partially_paid', 'paid', 'cancelled')) DEFAULT 'pending',
  notes TEXT,
  extra_charges JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, invoice_number)
);

-- 5. Invoice Line Items
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT REFERENCES public.invoices(id) ON DELETE CASCADE,
  item_number INT NOT NULL,
  name TEXT NOT NULL,
  location_tag TEXT,
  typology_id TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'in',
  raw_width NUMERIC(8, 2) NOT NULL,
  raw_height NUMERIC(8, 2) NOT NULL,
  width_inches NUMERIC(8, 2) NOT NULL,
  height_inches NUMERIC(8, 2) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  area_per_unit_sqft NUMERIC(8, 2) NOT NULL,
  total_area_sqft NUMERIC(8, 2) NOT NULL,
  glass_package TEXT NOT NULL,
  profile_brand TEXT NOT NULL,
  color_foil TEXT NOT NULL DEFAULT 'white',
  accessories JSONB NOT NULL DEFAULT '{}'::jsonb,
  rate_per_sqft NUMERIC(10, 2) NOT NULL,
  hardware_cost_per_unit NUMERIC(10, 2) NOT NULL DEFAULT 0,
  fitting_cost_per_sqft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  mesh_cost_per_sqft NUMERIC(10, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(12, 2) NOT NULL,
  gst_amount NUMERIC(12, 2) NOT NULL,
  item_total NUMERIC(12, 2) NOT NULL,
  track_count INT DEFAULT 2,
  panel_count INT DEFAULT 2,
  opening_direction TEXT DEFAULT 'slide-left',
  profile_series TEXT,
  reinforcement_thickness TEXT
);

-- 6. Milestone Payments Table
CREATE TABLE IF NOT EXISTS public.invoice_payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT REFERENCES public.invoices(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL,
  payment_date TEXT NOT NULL,
  payment_mode TEXT CHECK (payment_mode IN ('UPI', 'NEFT', 'Cash', 'Cheque')),
  ref_no TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Master Rate Sheet Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.rate_sheet_items (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  typology_id TEXT NOT NULL,
  name TEXT NOT NULL,
  base_rate_per_sqft NUMERIC(10, 2) NOT NULL,
  category TEXT NOT NULL,
  UNIQUE (user_id, typology_id)
);

-- 8. Business Profile Table (One Per User)
CREATE TABLE IF NOT EXISTS public.business_profile (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  shop_name TEXT NOT NULL,
  tagline TEXT,
  owner_name TEXT NOT NULL,
  role TEXT DEFAULT 'Proprietor',
  mobile TEXT NOT NULL,
  email TEXT,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pin_code TEXT,
  gstin VARCHAR(15),
  bank_name TEXT,
  account_no TEXT,
  ifsc_code TEXT,
  upi_id TEXT,
  rate_tier TEXT DEFAULT 'Standard Commercial',
  terms_and_conditions JSONB DEFAULT '[]'::jsonb,
  logo_url TEXT,
  company_logo_url TEXT,
  avatar_url TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 9. Application Settings Table (One Per User)
CREATE TABLE IF NOT EXISTS public.app_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 10. Custom Verified GST Registry Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.custom_gst_registry (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  gstin VARCHAR(15) NOT NULL,
  company_name TEXT NOT NULL,
  trade_name TEXT,
  name TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  state_code VARCHAR(2),
  mobile TEXT,
  email TEXT,
  tax_payer_type TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, gstin)
);

-- 11. Purchase / Vendor ITC Ledger Table (Tenant-Scoped)
CREATE TABLE IF NOT EXISTS public.purchase_entries (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  bill_number TEXT NOT NULL,
  bill_date TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  vendor_gstin VARCHAR(15),
  place_of_supply TEXT,
  hsn_code TEXT NOT NULL DEFAULT '39162099',
  category TEXT NOT NULL DEFAULT 'Profiles & Extrusions',
  taxable_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18,
  cgst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  igst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  itc_eligible BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_entries_user_id ON public.purchase_entries(user_id);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_customers_user_id ON public.customers(user_id);
CREATE INDEX IF NOT EXISTS idx_quotations_user_id ON public.quotations(user_id);
CREATE INDEX IF NOT EXISTS idx_quotations_customer_id ON public.quotations(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_quotation_id ON public.invoices(quotation_id);
CREATE INDEX IF NOT EXISTS idx_quotation_items_qid ON public.quotation_items(quotation_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invid ON public.invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invid ON public.invoice_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_rate_sheet_user_id ON public.rate_sheet_items(user_id);

-- Auto-create Profile Row on User Signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, shop_name, role, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Shop Owner'),
    COALESCE(NEW.raw_user_meta_data->>'shop_name', 'My uPVC Workshop'),
    'user',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for any users who signed up before this schema ran
INSERT INTO public.profiles (id, email, full_name, shop_name, role, status)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(u.raw_user_meta_data->>'full_name', 'Shop Owner'),
  COALESCE(u.raw_user_meta_data->>'shop_name', 'My uPVC Workshop'),
  'user',
  'active'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_sheet_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_gst_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_entries ENABLE ROW LEVEL SECURITY;

-- Phase 2 Admin Security Helpers (SECURITY DEFINER avoids RLS recursion on profiles)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'super_admin' AND status = 'active'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Prevent non-admin users from changing their own role or status via browser API
CREATE OR REPLACE FUNCTION public.protect_profile_role_status()
RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
      RAISE EXCEPTION 'Only an active super_admin can modify user role or status';
    END IF;
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_profile_role_status ON public.profiles;
CREATE TRIGGER trg_protect_profile_role_status
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role_status();

-- Aggregate usage stats RPC for Admin Console (returns counts only, never private client rows)
CREATE OR REPLACE FUNCTION public.admin_get_user_stats()
RETURNS TABLE (
  user_id UUID,
  customer_count BIGINT,
  quotation_count BIGINT,
  invoice_count BIGINT
) AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: super_admin access required';
  END IF;

  RETURN QUERY
  SELECT
    p.id AS user_id,
    (SELECT COUNT(*) FROM public.customers c WHERE c.user_id = p.id) AS customer_count,
    (SELECT COUNT(*) FROM public.quotations q WHERE q.user_id = p.id) AS quotation_count,
    (SELECT COUNT(*) FROM public.invoices i WHERE i.user_id = p.id) AS invoice_count
  FROM public.profiles p;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Tenant-Isolated & Admin RLS Policies (Idempotent: drop before create)
DROP POLICY IF EXISTS "Users view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users or admin view profiles" ON public.profiles;
CREATE POLICY "Users or admin view profiles" ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_super_admin());

DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users or admin update profiles" ON public.profiles;
CREATE POLICY "Users or admin update profiles" ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_super_admin());

DROP POLICY IF EXISTS "Tenant isolation customers" ON public.customers;
CREATE POLICY "Tenant isolation customers" ON public.customers FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation quotations" ON public.quotations;
CREATE POLICY "Tenant isolation quotations" ON public.quotations FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation quotation_items" ON public.quotation_items;
CREATE POLICY "Tenant isolation quotation_items" ON public.quotation_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND q.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND q.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant isolation invoices" ON public.invoices;
CREATE POLICY "Tenant isolation invoices" ON public.invoices FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation invoice_items" ON public.invoice_items;
CREATE POLICY "Tenant isolation invoice_items" ON public.invoice_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant isolation invoice_payments" ON public.invoice_payments;
CREATE POLICY "Tenant isolation invoice_payments" ON public.invoice_payments FOR ALL
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant isolation rate_sheet_items" ON public.rate_sheet_items;
CREATE POLICY "Tenant isolation rate_sheet_items" ON public.rate_sheet_items FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation business_profile" ON public.business_profile;
CREATE POLICY "Tenant isolation business_profile" ON public.business_profile FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation app_settings" ON public.app_settings;
CREATE POLICY "Tenant isolation app_settings" ON public.app_settings FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation custom_gst_registry" ON public.custom_gst_registry;
CREATE POLICY "Tenant isolation custom_gst_registry" ON public.custom_gst_registry FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tenant isolation purchase_entries" ON public.purchase_entries;
CREATE POLICY "Tenant isolation purchase_entries" ON public.purchase_entries FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 12. Credit & Debit Notes Table (Tenant-Scoped GST Adjustments)
CREATE TABLE IF NOT EXISTS public.credit_debit_notes (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  note_number TEXT NOT NULL,
  note_type TEXT CHECK (note_type IN ('credit', 'debit')) NOT NULL,
  note_date TEXT NOT NULL,
  original_invoice_id TEXT NOT NULL,
  original_invoice_number TEXT NOT NULL,
  original_invoice_date TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_gstin VARCHAR(15),
  place_of_supply TEXT,
  supply_type TEXT DEFAULT 'intra',
  hsn_code TEXT DEFAULT '39252000',
  reason TEXT NOT NULL,
  taxable_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18,
  cgst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  igst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT CHECK (status IN ('issued', 'cancelled')) DEFAULT 'issued',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.credit_debit_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant isolation credit_debit_notes" ON public.credit_debit_notes;
CREATE POLICY "Tenant isolation credit_debit_notes" ON public.credit_debit_notes FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Ensure invoices allows draft status on existing installations
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_status_check
  CHECK (status IN ('draft', 'pending', 'partially_paid', 'paid', 'cancelled'));

-- Ensure invoice_payments allows Card mode on existing installations
ALTER TABLE public.invoice_payments DROP CONSTRAINT IF EXISTS invoice_payments_payment_mode_check;
ALTER TABLE public.invoice_payments ADD CONSTRAINT invoice_payments_payment_mode_check
  CHECK (payment_mode IN ('UPI', 'NEFT', 'Cash', 'Cheque', 'Card'));

-- Ensure A2/A3/A5 metadata JSONB columns exist without breaking older schemas
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.rate_sheet_items ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.purchase_entries ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 13. Vendors Master Table (A5)
CREATE TABLE IF NOT EXISTS public.vendors (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name TEXT NOT NULL,
  company_name TEXT,
  gstin VARCHAR(15),
  mobile TEXT,
  email TEXT,
  address TEXT,
  state TEXT,
  payment_terms_days INT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant isolation vendors" ON public.vendors;
CREATE POLICY "Tenant isolation vendors" ON public.vendors FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 14. Multi-Invoice Customer Receipts & Advance Vouchers (A6)
CREATE TABLE IF NOT EXISTS public.customer_receipts (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  receipt_number TEXT NOT NULL,
  receipt_date TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_gstin VARCHAR(15),
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL,
  ref_no TEXT,
  is_service_advance BOOLEAN DEFAULT false,
  service_gst_rate NUMERIC(5, 2),
  allocations JSONB DEFAULT '[]'::jsonb,
  unapplied_amount NUMERIC(12, 2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.customer_receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant isolation customer_receipts" ON public.customer_receipts;
CREATE POLICY "Tenant isolation customer_receipts" ON public.customer_receipts FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Ensure authenticated & anon roles can access public schema tables (protected by RLS)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin(), public.admin_get_user_stats() TO authenticated;
