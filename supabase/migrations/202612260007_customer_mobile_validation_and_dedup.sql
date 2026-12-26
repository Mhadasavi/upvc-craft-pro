-- ==============================================================================
-- Migration 0007: Backend Indian Mobile Validation & Customer Dedup Protection
-- Safe / Idempotent: Normalizes legacy phone numbers, enforces 10-digit Indian
-- mobile format (starting 6-9) on INSERT/UPDATE for customers & crm_leads, and
-- prevents exact duplicate customer inserts (same GSTIN or Name + Mobile) per org
-- while preserving upserts of existing customer IDs and intentional shared-phone
-- contacts with distinct names.
-- ==============================================================================

-- 1. Helper to extract clean 10-digit local Indian mobile numbers
CREATE OR REPLACE FUNCTION public.normalize_indian_mobile(raw_input TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  digits TEXT;
BEGIN
  digits := regexp_replace(COALESCE(raw_input, ''), '[^0-9]', '', 'g');
  IF length(digits) = 12 AND left(digits, 2) = '91' THEN
    digits := substring(digits FROM 3 FOR 10);
  ELSIF length(digits) = 11 AND left(digits, 1) = '0' THEN
    digits := substring(digits FROM 2 FOR 10);
  END IF;
  RETURN digits;
END;
$$;

-- 2. Backfill existing legacy formatted rows safely (only when valid 10-digit result)
DO $$
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    UPDATE public.customers
    SET mobile = public.normalize_indian_mobile(mobile)
    WHERE mobile IS DISTINCT FROM public.normalize_indian_mobile(mobile)
      AND public.normalize_indian_mobile(mobile) ~ '^[6-9][0-9]{9}$';
  END IF;

  IF to_regclass('public.crm_leads') IS NOT NULL THEN
    UPDATE public.crm_leads
    SET phone = public.normalize_indian_mobile(phone)
    WHERE phone IS DISTINCT FROM public.normalize_indian_mobile(phone)
      AND public.normalize_indian_mobile(phone) ~ '^[6-9][0-9]{9}$';
  END IF;
END $$;

-- 3. Trigger function to normalize & validate 10-digit Indian mobile on writes
CREATE OR REPLACE FUNCTION public.trg_enforce_indian_mobile()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  cleaned TEXT;
BEGIN
  IF TG_TABLE_NAME = 'customers' THEN
    cleaned := public.normalize_indian_mobile(NEW.mobile);
    IF cleaned !~ '^[6-9][0-9]{9}$' THEN
      RAISE EXCEPTION 'Invalid Indian mobile number: %. Must be 10 digits starting with 6-9.', COALESCE(NEW.mobile, '')
        USING ERRCODE = '23514';
    END IF;
    NEW.mobile := cleaned;
  ELSIF TG_TABLE_NAME = 'crm_leads' THEN
    cleaned := public.normalize_indian_mobile(NEW.phone);
    IF cleaned !~ '^[6-9][0-9]{9}$' THEN
      RAISE EXCEPTION 'Invalid Indian mobile number: %. Must be 10 digits starting with 6-9.', COALESCE(NEW.phone, '')
        USING ERRCODE = '23514';
    END IF;
    NEW.phone := cleaned;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_enforce_indian_mobile_customers ON public.customers;
    CREATE TRIGGER trg_enforce_indian_mobile_customers
      BEFORE INSERT OR UPDATE OF mobile ON public.customers
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_enforce_indian_mobile();
  END IF;

  IF to_regclass('public.crm_leads') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_enforce_indian_mobile_crm_leads ON public.crm_leads;
    CREATE TRIGGER trg_enforce_indian_mobile_crm_leads
      BEFORE INSERT OR UPDATE OF phone ON public.crm_leads
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_enforce_indian_mobile();
  END IF;
END $$;

-- 4. Lookup indexes & exact-duplicate protection on brand-new customer inserts
DO $$
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_customers_org_mobile
      ON public.customers(org_id, mobile);
    CREATE INDEX IF NOT EXISTS idx_customers_org_gstin
      ON public.customers(org_id, upper(trim(gstin)))
      WHERE gstin IS NOT NULL AND trim(gstin) <> '';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_prevent_exact_duplicate_customer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  clean_gstin TEXT;
  clean_name TEXT;
  is_existing_row BOOLEAN := false;
BEGIN
  -- Allow upserts updating an existing customer ID without breaking sync/edits
  SELECT EXISTS(SELECT 1 FROM public.customers c WHERE c.id = NEW.id)
    INTO is_existing_row;
  IF is_existing_row THEN
    RETURN NEW;
  END IF;

  clean_gstin := upper(trim(COALESCE(NEW.gstin, '')));
  clean_name := lower(trim(COALESCE(NEW.name, '')));

  -- Block brand-new duplicate with identical 15-char GSTIN in same org (or user scope)
  IF length(clean_gstin) = 15 THEN
    IF EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id <> NEW.id
        AND upper(trim(COALESCE(c.gstin, ''))) = clean_gstin
        AND (
          (NEW.org_id IS NOT NULL AND c.org_id = NEW.org_id) OR
          (NEW.org_id IS NULL AND c.user_id = NEW.user_id)
        )
    ) THEN
      RAISE EXCEPTION 'A customer with GSTIN % already exists in this organization.', clean_gstin
        USING ERRCODE = '23505';
    END IF;
  END IF;

  -- Block brand-new exact duplicate (identical Name + 10-digit Mobile in same org)
  IF clean_name <> '' AND NEW.mobile IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id <> NEW.id
        AND lower(trim(c.name)) = clean_name
        AND public.normalize_indian_mobile(c.mobile) = NEW.mobile
        AND (
          (NEW.org_id IS NOT NULL AND c.org_id = NEW.org_id) OR
          (NEW.org_id IS NULL AND c.user_id = NEW.user_id)
        )
    ) THEN
      RAISE EXCEPTION 'Customer "%" with mobile % already exists.', NEW.name, NEW.mobile
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_prevent_exact_duplicate_customer ON public.customers;
    CREATE TRIGGER trg_prevent_exact_duplicate_customer
      BEFORE INSERT ON public.customers
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_prevent_exact_duplicate_customer();
  END IF;
END $$;
