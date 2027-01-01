import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import { computeQuotationTotals } from '../utils/calculations';
import { sanitizeAppSettingsForStorage } from '../utils/storage';
import { validateIndianMobile } from '../utils/phoneValidation';
import {
  AdminUserAccount,
  AppSettings,
  AuditEvent,
  BankTransaction,
  BusinessProfile,
  CreditDebitNote,
  CrmLead,
  Customer,
  CustomerReceipt,
  DeliveryChallan,
  ExpenseEntry,
  FabricationJobCard,
  Invoice,
  OffcutInventoryItem,
  OrgGstinRecord,
  OrgMemberRecord,
  OrgRole,
  PaymentRecord,
  PurchaseEntry,
  Quotation,
  QuotationSitePhoto,
  QuotationStatus,
  RateSheetItem,
  RawMaterialStockItem,
  ServiceTicket,
  StockMovement,
  SubscriptionStatus,
  SubscriptionTier,
  Vendor,
} from '../types';

/**
 * Multi-Tenant Supabase Data Service
 * Tenant isolation is enforced at the database layer via PostgreSQL Row Level Security
 * (`org_id` membership & RBAC roles). Optional `orgId` scopes queries when switching orgs.
 */

function applyOrgScope(query: any, orgId?: string) {
  return orgId ? query.eq('org_id', orgId) : query;
}

// ================= CUSTOMERS =================

export async function dbFetchCustomers(userId: string, orgId?: string): Promise<Customer[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('customers').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('customers').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      companyName: row.company_name || undefined,
      mobile: row.mobile,
      email: row.email || undefined,
      address: row.address,
      city: row.city,
      gstin: row.gstin || undefined,
      shippingAddress: row.shipping_address || undefined,
      shippingCity: row.shipping_city || undefined,
      shippingState: row.shipping_state || undefined,
      sameAsBilling: row.same_as_billing ?? true,
      ...(row.metadata && typeof row.metadata === 'object' ? row.metadata : {}),
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch customers:', err);
    return null;
  }
}

export async function dbSaveCustomer(userId: string, cust: Customer): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId || !cust.id) return false;
  const mobileCheck = validateIndianMobile(cust.mobile);
  if (!mobileCheck.valid) {
    console.warn('[Supabase] Refused to save customer: invalid 10-digit Indian mobile number.');
    return false;
  }
  try {
    const metadata = {
      ...(cust.state ? { state: cust.state } : {}),
      ...(cust.customerType ? { customerType: cust.customerType } : {}),
      ...(cust.shippingPinCode ? { shippingPinCode: cust.shippingPinCode } : {}),
      ...(cust.shippingGstin ? { shippingGstin: cust.shippingGstin } : {}),
      ...(cust.deliverySites && cust.deliverySites.length > 0 ? { deliverySites: cust.deliverySites } : {}),
      ...(cust.creditLimit !== undefined ? { creditLimit: cust.creditLimit } : {}),
      ...(cust.paymentTermsDays !== undefined ? { paymentTermsDays: cust.paymentTermsDays } : {}),
      ...(cust.openingBalance !== undefined ? { openingBalance: cust.openingBalance } : {}),
      ...(cust.gstinVerifiedAt ? { gstinVerifiedAt: cust.gstinVerifiedAt } : {}),
      ...(cust.gstinVerificationNote ? { gstinVerificationNote: cust.gstinVerificationNote } : {}),
      ...(cust.sezLutNumber ? { sezLutNumber: cust.sezLutNumber } : {}),
    };
    const baseRow = {
      id: cust.id,
      user_id: userId,
      name: cust.name,
      company_name: cust.companyName || null,
      mobile: mobileCheck.digits,
      email: cust.email || null,
      address: cust.address,
      city: cust.city,
      gstin: cust.gstin || null,
      shipping_address: cust.shippingAddress || null,
      shipping_city: cust.shippingCity || null,
      shipping_state: cust.shippingState || null,
      same_as_billing: cust.sameAsBilling ?? true,
    };
    let { error } = await supabase.from('customers').upsert({ ...baseRow, metadata });
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('customers').upsert(baseRow);
      error = retry.error;
    }
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save customer:', err);
    return false;
  }
}

export async function dbDeleteCustomer(userId: string, customerId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('customers')
      .delete()
      .eq('id', customerId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete customer:', err);
    return false;
  }
}

// ================= SHARED ROW MAPPERS =================

function mapCustomerSnapshotOrJoined(joined: any, snap: any, fallbackCustomerId?: string): Customer {
  if (joined) {
    return {
      id: joined.id,
      name: joined.name,
      companyName: joined.company_name || undefined,
      mobile: joined.mobile || '',
      email: joined.email || undefined,
      address: joined.address || '',
      city: joined.city || '',
      gstin: joined.gstin || undefined,
      shippingAddress: joined.shipping_address || snap?.shippingAddress || undefined,
      shippingCity: joined.shipping_city || snap?.shippingCity || undefined,
      shippingState: joined.shipping_state || snap?.shippingState || undefined,
      shippingPinCode: snap?.shippingPinCode || undefined,
      shippingGstin: snap?.shippingGstin || undefined,
      customerType: snap?.customerType || undefined,
      state: snap?.state || undefined,
      deliverySites: snap?.deliverySites || undefined,
      creditLimit: snap?.creditLimit !== undefined ? Number(snap.creditLimit) : undefined,
      paymentTermsDays: snap?.paymentTermsDays !== undefined ? Number(snap.paymentTermsDays) : undefined,
      openingBalance: snap?.openingBalance !== undefined ? Number(snap.openingBalance) : undefined,
      gstinVerifiedAt: snap?.gstinVerifiedAt || undefined,
      gstinVerificationNote: snap?.gstinVerificationNote || undefined,
      sezLutNumber: snap?.sezLutNumber || undefined,
      sameAsBilling: joined.same_as_billing ?? snap?.sameAsBilling ?? true,
    };
  }
  const s = snap || {};
  return {
    id: s.id || fallbackCustomerId || '',
    name: s.name || 'Customer',
    companyName: s.companyName || undefined,
    mobile: s.mobile || '',
    email: s.email || undefined,
    address: s.address || '',
    city: s.city || '',
    state: s.state || undefined,
    gstin: s.gstin || undefined,
    customerType: s.customerType || undefined,
    shippingAddress: s.shippingAddress || undefined,
    shippingCity: s.shippingCity || undefined,
    shippingState: s.shippingState || undefined,
    shippingPinCode: s.shippingPinCode || undefined,
    shippingGstin: s.shippingGstin || undefined,
    sameAsBilling: s.sameAsBilling ?? true,
  };
}

function mapLineItemRow(i: any) {
  const rawAcc = { ...(i.accessories || {}) };
  delete rawAcc.__pricingMode;
  delete rawAcc.__fixedUnitPrice;
  delete rawAcc.__hsnCode;
  delete rawAcc.__gstRate;
  delete rawAcc.__taxCategory;
  delete rawAcc.__taxPricingMode;
  delete rawAcc.__discountType;
  delete rawAcc.__discountValue;
  delete rawAcc.__uqc;
  return {
    id: i.id,
    itemNumber: i.item_number,
    name: i.name,
    locationTag: i.location_tag || '',
    typologyId: i.typology_id,
    category: i.category,
    unit: i.unit,
    rawWidth: Number(i.raw_width),
    rawHeight: Number(i.raw_height),
    widthInInches: Number(i.width_inches),
    heightInInches: Number(i.height_inches),
    quantity: i.quantity,
    areaPerUnitSqFt: Number(i.area_per_unit_sqft),
    totalAreaSqFt: Number(i.total_area_sqft),
    glassPackage: i.glass_package,
    profileBrand: i.profile_brand,
    colorFoil: i.color_foil,
    accessories: rawAcc,
    pricingMode: i.accessories?.__pricingMode || 'auto',
    fixedUnitPrice: i.accessories?.__fixedUnitPrice !== undefined ? Number(i.accessories.__fixedUnitPrice) : undefined,
    hsnCode: i.hsn_code || i.accessories?.__hsnCode || undefined,
    gstRate: i.accessories?.__gstRate !== undefined ? Number(i.accessories.__gstRate) : undefined,
    taxCategory: i.accessories?.__taxCategory || undefined,
    taxPricingMode: i.accessories?.__taxPricingMode || undefined,
    discountType: i.accessories?.__discountType || undefined,
    discountValue: i.accessories?.__discountValue !== undefined ? Number(i.accessories.__discountValue) : undefined,
    uqc: i.accessories?.__uqc || undefined,
    ratePerSqFt: Number(i.rate_per_sqft),
    hardwareCostPerUnit: Number(i.hardware_cost_per_unit),
    fittingCostPerSqFt: Number(i.fitting_cost_per_sqft),
    meshCostPerSqFt: Number(i.mesh_cost_per_sqft),
    subtotal: Number(i.subtotal),
    gstAmount: Number(i.gst_amount),
    itemTotal: Number(i.item_total),
    trackCount: i.track_count,
    panelCount: i.panel_count,
    openingDirection: i.opening_direction,
    profileSeries: i.profile_series,
    reinforcementThickness: i.reinforcement_thickness,
  };
}

// ================= QUOTATIONS =================

export async function dbFetchQuotations(userId: string, orgId?: string): Promise<Quotation[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let rows: any[] | null = null;
    const { data, error } = await applyOrgScope(
      supabase
        .from('quotations')
        .select('*, customer:customers(*), items:quotation_items(*)')
        .order('created_at', { ascending: false }),
      orgId
    );

    if (!error) {
      rows = data || [];
    } else {
      // Fallback if PostgREST embedded relation cache hasn't refreshed after schema setup
      console.warn('[Supabase] Embedded quotation join failed, using separate queries:', error.message);
      let { data: baseQuotes, error: baseErr } = await applyOrgScope(
        supabase.from('quotations').select('*').order('created_at', { ascending: false }),
        orgId
      );
      if (baseErr && (String(baseErr.code || '') === '42703' || String(baseErr.code || '') === 'PGRST204')) {
        const retry = await supabase.from('quotations').select('*').eq('user_id', userId).order('created_at', { ascending: false });
        baseQuotes = retry.data;
        baseErr = retry.error;
      }
      if (baseErr) throw baseErr;

      const quoteList = baseQuotes || [];
      const quoteIds = quoteList.map((q: any) => q.id);
      let itemsByQuoteId = new Map<string, any[]>();
      let customersById = new Map<string, any>();

      if (quoteIds.length > 0) {
        const [{ data: rawItems }, { data: rawCusts }] = await Promise.all([
          supabase.from('quotation_items').select('*').in('quotation_id', quoteIds),
          applyOrgScope(supabase.from('customers').select('*'), orgId),
        ]);
        (rawItems || []).forEach((it: any) => {
          const arr = itemsByQuoteId.get(it.quotation_id) || [];
          arr.push(it);
          itemsByQuoteId.set(it.quotation_id, arr);
        });
        (rawCusts || []).forEach((c: any) => {
          customersById.set(c.id, c);
        });
      }

      rows = quoteList.map((q: any) => ({
        ...q,
        customer: q.customer_id ? customersById.get(q.customer_id) || null : null,
        items: itemsByQuoteId.get(q.id) || [],
      }));
    }

    return (rows || []).map((row) => ({
      id: row.id,
      quoteNumber: row.quote_number,
      date: row.date,
      validUntil: row.valid_until,
      status: row.status,
      notes: row.notes || '',
      deliveryTimeline: row.delivery_timeline || '7-10 Working Days',
      paymentTerms: row.payment_terms || '50% Advance, 40% Dispatch, 10% Handover',
      createdAt: row.created_at,
      extraCharges: Array.isArray(row.extra_charges) ? row.extra_charges : [],
      shareToken: row.share_token || undefined,
      revisionNumber: row.revision_number !== undefined ? Number(row.revision_number) : undefined,
      revisions: Array.isArray(row.revisions) ? row.revisions : undefined,
      approvedAt: row.approved_at || undefined,
      approvedByName: row.approved_by_name || undefined,
      customerSignatureUrl: row.customer_signature_url || undefined,
      sitePhotos: Array.isArray(row.site_photos) ? row.site_photos : undefined,
      packageTiers: Array.isArray(row.package_tiers)
        ? row.package_tiers
        : Array.isArray(row.customer_snapshot?.__packageTiers)
        ? row.customer_snapshot.__packageTiers
        : undefined,
      selectedPackageTierId: row.selected_package_tier_id || row.customer_snapshot?.__selectedPackageTierId || undefined,
      tags: Array.isArray(row.tags)
        ? row.tags
        : Array.isArray(row.customer_snapshot?.__tags)
        ? row.customer_snapshot.__tags
        : undefined,
      supplyNature: row.customer_snapshot?.__supplyNature || undefined,
      taxPricingMode: row.customer_snapshot?.__taxPricingMode || undefined,
      gstRate: row.customer_snapshot?.__gstRate !== undefined ? Number(row.customer_snapshot.__gstRate) : undefined,
      discountType: row.customer_snapshot?.__discountType || undefined,
      discountValue: row.customer_snapshot?.__discountValue !== undefined ? Number(row.customer_snapshot.__discountValue) : undefined,
      autoRoundOff: row.customer_snapshot?.__autoRoundOff !== undefined ? Boolean(row.customer_snapshot.__autoRoundOff) : undefined,
      roundOff: row.round_off !== undefined ? Number(row.round_off) : row.customer_snapshot?.__roundOff !== undefined ? Number(row.customer_snapshot.__roundOff) : undefined,
      customer: mapCustomerSnapshotOrJoined(row.customer, row.customer_snapshot, row.customer_id),
      items: (row.items || [])
        .slice()
        .sort((a: any, b: any) => (a.item_number || 0) - (b.item_number || 0))
        .map(mapLineItemRow),
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch quotations:', err);
    return null;
  }
}

export async function dbSaveQuotation(userId: string, quote: Quotation, gstRate = 18): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    if (quote.customer?.id) {
      await dbSaveCustomer(userId, quote.customer);
    }

    const totalArea = quote.items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
    const quoteSnap = computeQuotationTotals(quote, undefined, gstRate);
    const subtotal = quoteSnap.taxableSubtotal;
    const gstAmount = quoteSnap.totalGst;
    const roundOff = quoteSnap.roundOff;
    const grandTotal = quoteSnap.grandTotal;
    const quoteCustomerSnap = {
      ...quote.customer,
      ...(quote.autoRoundOff !== undefined ? { __autoRoundOff: Boolean(quote.autoRoundOff) } : {}),
      __roundOff: quote.roundOff !== undefined ? quote.roundOff : roundOff,
      ...(quote.supplyNature ? { __supplyNature: quote.supplyNature } : {}),
      ...(quote.taxPricingMode ? { __taxPricingMode: quote.taxPricingMode } : {}),
      ...(quote.gstRate !== undefined ? { __gstRate: quote.gstRate } : {}),
      ...(quote.discountType ? { __discountType: quote.discountType } : {}),
      ...(quote.discountValue !== undefined ? { __discountValue: quote.discountValue } : {}),
      ...(quote.packageTiers ? { __packageTiers: quote.packageTiers } : {}),
      ...(quote.selectedPackageTierId ? { __selectedPackageTierId: quote.selectedPackageTierId } : {}),
      ...(quote.tags ? { __tags: quote.tags } : {}),
    };

    const baseQuoteRow = {
      id: quote.id,
      user_id: userId,
      quote_number: quote.quoteNumber,
      customer_id: quote.customer?.id || null,
      customer_snapshot: quoteCustomerSnap,
      date: quote.date,
      valid_until: quote.validUntil,
      status: quote.status,
      notes: quote.notes || '',
      delivery_timeline: quote.deliveryTimeline || '7-10 Working Days',
      payment_terms: quote.paymentTerms || '50% Advance, 40% Dispatch, 10% Handover',
      extra_charges: quote.extraCharges || [],
      subtotal,
      gst_amount: gstAmount,
      grand_total: grandTotal,
      total_area_sqft: totalArea,
    };
    const portalFields = {
      ...(quote.shareToken ? { share_token: quote.shareToken } : {}),
      ...(quote.revisionNumber !== undefined ? { revision_number: quote.revisionNumber } : {}),
      ...(quote.revisions ? { revisions: quote.revisions } : {}),
      ...(quote.customerSignatureUrl ? { customer_signature_url: quote.customerSignatureUrl } : {}),
      ...(quote.sitePhotos ? { site_photos: quote.sitePhotos } : {}),
    };
    let { error: quoteErr } = await supabase.from('quotations').upsert({ ...baseQuoteRow, ...portalFields });
    if (quoteErr && (String(quoteErr.code || '') === '42703' || String(quoteErr.code || '') === 'PGRST204')) {
      const retry = await supabase.from('quotations').upsert(baseQuoteRow);
      quoteErr = retry.error;
    }
    if (quoteErr) throw quoteErr;

    // Replace quotation_items cleanly so removed line items do not linger
    await supabase.from('quotation_items').delete().eq('quotation_id', quote.id);

    if (quote.items.length > 0) {
      const itemsPayload = quote.items.map((i, idx) => ({
        id: i.id,
        quotation_id: quote.id,
        item_number: i.itemNumber || idx + 1,
        name: i.name,
        location_tag: i.locationTag || '',
        typology_id: i.typologyId,
        category: i.category,
        unit: i.unit,
        raw_width: i.rawWidth,
        raw_height: i.rawHeight,
        width_inches: i.widthInInches,
        height_inches: i.heightInInches,
        quantity: i.quantity,
        area_per_unit_sqft: i.areaPerUnitSqFt,
        total_area_sqft: i.totalAreaSqFt,
        glass_package: i.glassPackage,
        profile_brand: i.profileBrand,
        color_foil: i.colorFoil,
        accessories: {
          ...i.accessories,
          ...(i.pricingMode && i.pricingMode !== 'auto' ? { __pricingMode: i.pricingMode } : {}),
          ...(i.fixedUnitPrice !== undefined ? { __fixedUnitPrice: i.fixedUnitPrice } : {}),
          ...(i.hsnCode ? { __hsnCode: i.hsnCode } : {}),
          ...(i.gstRate !== undefined ? { __gstRate: i.gstRate } : {}),
          ...(i.taxCategory ? { __taxCategory: i.taxCategory } : {}),
          ...(i.taxPricingMode ? { __taxPricingMode: i.taxPricingMode } : {}),
          ...(i.discountType ? { __discountType: i.discountType } : {}),
          ...(i.discountValue !== undefined ? { __discountValue: i.discountValue } : {}),
          ...(i.uqc ? { __uqc: i.uqc } : {}),
        },
        rate_per_sqft: i.ratePerSqFt,
        hardware_cost_per_unit: i.hardwareCostPerUnit,
        fitting_cost_per_sqft: i.fittingCostPerSqFt,
        mesh_cost_per_sqft: i.meshCostPerSqFt,
        subtotal: i.subtotal,
        gst_amount: i.gstAmount,
        item_total: i.itemTotal,
        track_count: i.trackCount,
        panel_count: i.panelCount,
        opening_direction: i.openingDirection,
        profile_series: i.profileSeries,
        reinforcement_thickness: i.reinforcementThickness,
      }));
      const { error: itemsErr } = await supabase.from('quotation_items').upsert(itemsPayload);
      if (itemsErr) throw itemsErr;
    }
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save quotation:', err);
    return false;
  }
}

export async function dbUpdateQuotationStatus(
  userId: string,
  quoteId: string,
  status: QuotationStatus
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('quotations')
      .update({ status })
      .eq('id', quoteId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to update quotation status:', err);
    return false;
  }
}

export async function dbDeleteQuotation(userId: string, quoteId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('quotations')
      .delete()
      .eq('id', quoteId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete quotation:', err);
    return false;
  }
}

// ================= INVOICES & PAYMENTS =================

export async function dbFetchInvoices(userId: string, orgId?: string): Promise<Invoice[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let rows: any[] | null = null;
    const { data, error } = await applyOrgScope(
      supabase
        .from('invoices')
        .select('*, customer:customers(*), items:invoice_items(*), payments:invoice_payments(*)')
        .order('created_at', { ascending: false }),
      orgId
    );

    if (!error) {
      rows = data || [];
    } else {
      console.warn('[Supabase] Embedded invoice join failed, using separate queries:', error.message);
      let { data: baseInvoices, error: baseErr } = await applyOrgScope(
        supabase.from('invoices').select('*').order('created_at', { ascending: false }),
        orgId
      );
      if (baseErr && (String(baseErr.code || '') === '42703' || String(baseErr.code || '') === 'PGRST204')) {
        const retry = await supabase.from('invoices').select('*').eq('user_id', userId).order('created_at', { ascending: false });
        baseInvoices = retry.data;
        baseErr = retry.error;
      }
      if (baseErr) throw baseErr;

      const invList = baseInvoices || [];
      const invIds = invList.map((inv: any) => inv.id);
      let itemsByInvId = new Map<string, any[]>();
      let paymentsByInvId = new Map<string, any[]>();
      let customersById = new Map<string, any>();

      if (invIds.length > 0) {
        const [{ data: rawItems }, { data: rawPayments }, { data: rawCusts }] = await Promise.all([
          supabase.from('invoice_items').select('*').in('invoice_id', invIds),
          supabase.from('invoice_payments').select('*').in('invoice_id', invIds),
          applyOrgScope(supabase.from('customers').select('*'), orgId),
        ]);
        (rawItems || []).forEach((it: any) => {
          const arr = itemsByInvId.get(it.invoice_id) || [];
          arr.push(it);
          itemsByInvId.set(it.invoice_id, arr);
        });
        (rawPayments || []).forEach((pm: any) => {
          const arr = paymentsByInvId.get(pm.invoice_id) || [];
          arr.push(pm);
          paymentsByInvId.set(pm.invoice_id, arr);
        });
        (rawCusts || []).forEach((c: any) => {
          customersById.set(c.id, c);
        });
      }

      rows = invList.map((inv: any) => ({
        ...inv,
        customer: inv.customer_id ? customersById.get(inv.customer_id) || null : null,
        items: itemsByInvId.get(inv.id) || [],
        payments: paymentsByInvId.get(inv.id) || [],
      }));
    }

    return (rows || []).map((row) => ({
      id: row.id,
      invoiceNumber: row.invoice_number,
      quotationId: row.quotation_id || '',
      quoteNumber: row.quote_number || '',
      date: row.date,
      dueDate: row.due_date,
      vehicleNumber: (row.vehicle_number || row.customer_snapshot?.__vehicleNumber || undefined) as string | undefined,
      placeOfSupply: (row.place_of_supply || row.customer_snapshot?.__placeOfSupply || undefined) as string | undefined,
      eWayBillNumber: (row.eway_bill_number || row.customer_snapshot?.__eWayBillNumber || undefined) as string | undefined,
      eWayBillDate: (row.eway_bill_date || row.customer_snapshot?.__eWayBillDate || undefined) as string | undefined,
      eWayBillValidUpto: (row.eway_bill_valid_upto || row.customer_snapshot?.__eWayBillValidUpto || undefined) as string | undefined,
      eWayBillDistanceKm:
        row.eway_distance_km !== undefined && row.eway_distance_km !== null
          ? Number(row.eway_distance_km)
          : row.customer_snapshot?.__eWayBillDistanceKm !== undefined
          ? Number(row.customer_snapshot.__eWayBillDistanceKm)
          : undefined,
      transportMode: (row.transport_mode || row.customer_snapshot?.__transportMode || undefined) as Invoice['transportMode'],
      vehicleType: (row.vehicle_type || row.customer_snapshot?.__vehicleType || undefined) as Invoice['vehicleType'],
      eWayBillPartMode: row.customer_snapshot?.__eWayBillPartMode || undefined,
      eWayBillSubSupplyType: row.customer_snapshot?.__eWayBillSubSupplyType || undefined,
      deliveryDate: row.customer_snapshot?.__deliveryDate || undefined,
      shipToGstin: row.customer_snapshot?.__shipToGstin || undefined,
      transporterId: (row.transporter_id || row.customer_snapshot?.__transporterId || undefined) as string | undefined,
      transporterName: (row.transporter_name || row.customer_snapshot?.__transporterName || undefined) as string | undefined,
      transDocNo: (row.trans_doc_no || row.customer_snapshot?.__transDocNo || undefined) as string | undefined,
      transDocDate: (row.trans_doc_date || row.customer_snapshot?.__transDocDate || undefined) as string | undefined,
      reverseCharge: Boolean(row.reverse_charge ?? row.customer_snapshot?.__reverseCharge ?? false),
      roundOff: row.round_off !== undefined ? Number(row.round_off) : row.customer_snapshot?.__roundOff !== undefined ? Number(row.customer_snapshot.__roundOff) : undefined,
      totalAmount: Number(row.total_amount),
      advanceReceived: Number(row.advance_received),
      balanceDue: Number(row.balance_due),
      status: row.customer_snapshot?.__isDraft ? 'draft' : row.status,
      isDraft: Boolean(row.customer_snapshot?.__isDraft || row.status === 'draft'),
      documentType: row.customer_snapshot?.__documentType || undefined,
      supplyNature: row.customer_snapshot?.__supplyNature || undefined,
      isSezWithoutTax: row.customer_snapshot?.__isSezWithoutTax !== undefined ? Boolean(row.customer_snapshot.__isSezWithoutTax) : undefined,
      lutNumber: row.customer_snapshot?.__lutNumber || undefined,
      issuedAt: row.customer_snapshot?.__issuedAt || undefined,
      cancelledAt: row.customer_snapshot?.__cancelledAt || undefined,
      cancelReason: row.customer_snapshot?.__cancelReason || undefined,
      discountType: row.customer_snapshot?.__discountType || undefined,
      discountValue: row.customer_snapshot?.__discountValue !== undefined ? Number(row.customer_snapshot.__discountValue) : undefined,
      taxSnapshot: row.customer_snapshot?.__taxSnapshot || undefined,
      irn: row.customer_snapshot?.__irn || undefined,
      ackNo: row.customer_snapshot?.__ackNo || undefined,
      ackDate: row.customer_snapshot?.__ackDate || undefined,
      signedQrData: row.customer_snapshot?.__signedQrData || undefined,
      eInvoiceStatus: row.customer_snapshot?.__eInvoiceStatus || undefined,
      notes: row.notes || undefined,
      extraCharges: Array.isArray(row.extra_charges) ? row.extra_charges : [],
      customer: mapCustomerSnapshotOrJoined(row.customer, row.customer_snapshot, row.customer_id),
      items: (row.items || [])
        .slice()
        .sort((a: any, b: any) => (a.item_number || 0) - (b.item_number || 0))
        .map(mapLineItemRow),
      payments: (row.payments || []).map((p: any) => {
        const rawNotes = String(p.notes || '');
        const isCardFallback = rawNotes.startsWith('[Mode:Card]');
        const cleanNotes = isCardFallback ? rawNotes.replace(/^\[Mode:Card\]\s*/, '') : rawNotes;
        return {
          id: p.id,
          date: p.payment_date,
          amount: Number(p.amount),
          mode: isCardFallback ? 'Card' : p.payment_mode,
          refNo: p.ref_no,
          notes: cleanNotes || undefined,
        };
      }),
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch invoices:', err);
    return null;
  }
}

export async function dbSaveInvoice(userId: string, inv: Invoice): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    if (inv.customer?.id) {
      await dbSaveCustomer(userId, inv.customer);
    }

    const trimmedVehicle = inv.vehicleNumber?.trim().toUpperCase();
    const trimmedPlaceOfSupply = inv.placeOfSupply?.trim();
    const trimmedEway = inv.eWayBillNumber?.trim().toUpperCase();
    const isDraftFlag = inv.status === 'draft' || Boolean(inv.isDraft);
    const customerSnapshot = {
      ...inv.customer,
      ...(trimmedVehicle ? { __vehicleNumber: trimmedVehicle } : {}),
      ...(trimmedPlaceOfSupply ? { __placeOfSupply: trimmedPlaceOfSupply } : {}),
      ...(trimmedEway ? { __eWayBillNumber: trimmedEway } : {}),
      ...(inv.eWayBillDate ? { __eWayBillDate: inv.eWayBillDate } : {}),
      ...(inv.eWayBillValidUpto ? { __eWayBillValidUpto: inv.eWayBillValidUpto } : {}),
      ...(inv.eWayBillDistanceKm !== undefined ? { __eWayBillDistanceKm: inv.eWayBillDistanceKm } : {}),
      ...(inv.transportMode ? { __transportMode: inv.transportMode } : {}),
      ...(inv.vehicleType ? { __vehicleType: inv.vehicleType } : {}),
      ...(inv.eWayBillPartMode ? { __eWayBillPartMode: inv.eWayBillPartMode } : {}),
      ...(inv.eWayBillSubSupplyType ? { __eWayBillSubSupplyType: inv.eWayBillSubSupplyType } : {}),
      ...(inv.deliveryDate ? { __deliveryDate: inv.deliveryDate } : {}),
      ...(inv.shipToGstin ? { __shipToGstin: inv.shipToGstin } : {}),
      ...(inv.transporterId ? { __transporterId: inv.transporterId } : {}),
      ...(inv.transporterName ? { __transporterName: inv.transporterName } : {}),
      ...(inv.transDocNo ? { __transDocNo: inv.transDocNo } : {}),
      ...(inv.transDocDate ? { __transDocDate: inv.transDocDate } : {}),
      ...(inv.reverseCharge ? { __reverseCharge: true } : {}),
      ...(inv.roundOff !== undefined ? { __roundOff: inv.roundOff } : {}),
      ...(isDraftFlag ? { __isDraft: true } : {}),
      ...(inv.documentType ? { __documentType: inv.documentType } : {}),
      ...(inv.supplyNature ? { __supplyNature: inv.supplyNature } : {}),
      ...(inv.isSezWithoutTax ? { __isSezWithoutTax: true } : {}),
      ...(inv.lutNumber ? { __lutNumber: inv.lutNumber } : {}),
      ...(inv.issuedAt ? { __issuedAt: inv.issuedAt } : {}),
      ...(inv.cancelledAt ? { __cancelledAt: inv.cancelledAt } : {}),
      ...(inv.cancelReason ? { __cancelReason: inv.cancelReason } : {}),
      ...(inv.discountType ? { __discountType: inv.discountType } : {}),
      ...(inv.discountValue !== undefined ? { __discountValue: inv.discountValue } : {}),
      ...(inv.taxSnapshot ? { __taxSnapshot: inv.taxSnapshot } : {}),
      ...(inv.irn ? { __irn: inv.irn } : {}),
      ...(inv.ackNo ? { __ackNo: inv.ackNo } : {}),
      ...(inv.ackDate ? { __ackDate: inv.ackDate } : {}),
      ...(inv.signedQrData ? { __signedQrData: inv.signedQrData } : {}),
      ...(inv.eInvoiceStatus ? { __eInvoiceStatus: inv.eInvoiceStatus } : {}),
    };

    const baseRow = {
      id: inv.id,
      user_id: userId,
      invoice_number: inv.invoiceNumber,
      quotation_id: inv.quotationId || null,
      quote_number: inv.quoteNumber || null,
      customer_id: inv.customer?.id || null,
      customer_snapshot: customerSnapshot,
      date: inv.date,
      due_date: inv.dueDate,
      total_amount: inv.totalAmount,
      advance_received: inv.advanceReceived,
      balance_due: inv.balanceDue,
      status: inv.status,
      notes: inv.notes || null,
      extra_charges: inv.extraCharges || [],
    };
    let { error: invErr } = await supabase.from('invoices').upsert(baseRow);
    if (invErr && isDraftFlag && String(invErr.code || '') === '23514') {
      // Fallback for older databases whose status check doesn't include 'draft' yet
      const retry = await supabase.from('invoices').upsert({ ...baseRow, status: 'pending' });
      invErr = retry.error;
    }
    if (invErr) throw invErr;

    await supabase.from('invoice_items').delete().eq('invoice_id', inv.id);
    if (inv.items.length > 0) {
      const itemsPayload = inv.items.map((i, idx) => ({
        id: i.id,
        invoice_id: inv.id,
        item_number: i.itemNumber || idx + 1,
        name: i.name,
        location_tag: i.locationTag || '',
        typology_id: i.typologyId,
        category: i.category,
        unit: i.unit,
        raw_width: i.rawWidth,
        raw_height: i.rawHeight,
        width_inches: i.widthInInches,
        height_inches: i.heightInInches,
        quantity: i.quantity,
        area_per_unit_sqft: i.areaPerUnitSqFt,
        total_area_sqft: i.totalAreaSqFt,
        glass_package: i.glassPackage,
        profile_brand: i.profileBrand,
        color_foil: i.colorFoil,
        accessories: {
          ...i.accessories,
          ...(i.pricingMode && i.pricingMode !== 'auto' ? { __pricingMode: i.pricingMode } : {}),
          ...(i.fixedUnitPrice !== undefined ? { __fixedUnitPrice: i.fixedUnitPrice } : {}),
          ...(i.hsnCode ? { __hsnCode: i.hsnCode } : {}),
          ...(i.gstRate !== undefined ? { __gstRate: i.gstRate } : {}),
          ...(i.taxCategory ? { __taxCategory: i.taxCategory } : {}),
          ...(i.taxPricingMode ? { __taxPricingMode: i.taxPricingMode } : {}),
          ...(i.discountType ? { __discountType: i.discountType } : {}),
          ...(i.discountValue !== undefined ? { __discountValue: i.discountValue } : {}),
          ...(i.uqc ? { __uqc: i.uqc } : {}),
        },
        rate_per_sqft: i.ratePerSqFt,
        hardware_cost_per_unit: i.hardwareCostPerUnit,
        fitting_cost_per_sqft: i.fittingCostPerSqFt,
        mesh_cost_per_sqft: i.meshCostPerSqFt,
        subtotal: i.subtotal,
        gst_amount: i.gstAmount,
        item_total: i.itemTotal,
        track_count: i.trackCount,
        panel_count: i.panelCount,
        opening_direction: i.openingDirection,
        profile_series: i.profileSeries,
        reinforcement_thickness: i.reinforcementThickness,
      }));
      await supabase.from('invoice_items').upsert(itemsPayload);
    }

    await supabase.from('invoice_payments').delete().eq('invoice_id', inv.id);
    if (inv.payments.length > 0) {
      const payPayload = inv.payments.map((p: PaymentRecord) => ({
        id: p.id,
        invoice_id: inv.id,
        amount: p.amount,
        payment_date: p.date,
        payment_mode: p.mode,
        ref_no: p.refNo,
        notes: p.notes || null,
      }));
      const { error: payErr } = await supabase.from('invoice_payments').upsert(payPayload);
      if (payErr && String(payErr.code || '') === '23514') {
        // Fallback when payment_mode CHECK hasn't been upgraded to allow 'Card'
        const safePayload = inv.payments.map((p: PaymentRecord) => ({
          id: p.id,
          invoice_id: inv.id,
          amount: p.amount,
          payment_date: p.date,
          payment_mode: p.mode === 'Card' ? 'NEFT' : p.mode,
          ref_no: p.refNo,
          notes: p.mode === 'Card' ? `[Mode:Card] ${p.notes || ''}`.trim() : p.notes || null,
        }));
        await supabase.from('invoice_payments').upsert(safePayload);
      }
    }
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save invoice:', err);
    return false;
  }
}

export async function dbDeleteInvoice(userId: string, invoiceId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('invoices')
      .delete()
      .eq('id', invoiceId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete invoice:', err);
    return false;
  }
}

// ================= BUSINESS PROFILE =================

export async function dbFetchBusinessProfile(userId: string, orgId?: string): Promise<BusinessProfile | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await (orgId
      ? supabase.from('business_profile').select('*').eq('org_id', orgId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : supabase.from('business_profile').select('*').eq('user_id', userId).maybeSingle());
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('business_profile').select('*').eq('user_id', userId).maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    if (!data) return null;
    return {
      shopName: data.shop_name,
      tagline: data.tagline || '',
      ownerName: data.owner_name,
      role: data.role || 'Proprietor',
      mobile: data.mobile || '',
      email: data.email || '',
      address: data.address || '',
      city: data.city || '',
      state: data.state || '',
      pinCode: data.pin_code || '',
      gstin: data.gstin || '',
      bankName: data.bank_name || '',
      accountNo: data.account_no || '',
      ifscCode: data.ifsc_code || '',
      upiId: data.upi_id || '',
      rateTier: data.rate_tier || 'Standard Commercial',
      termsAndConditions: Array.isArray(data.terms_and_conditions) ? data.terms_and_conditions : [],
      logoUrl: data.logo_url || undefined,
      companyLogoUrl: data.company_logo_url || undefined,
      avatarUrl: data.avatar_url || undefined,
    };
  } catch (err) {
    console.warn('[Supabase] Failed to fetch business profile:', err);
    return null;
  }
}

export async function dbSaveBusinessProfile(
  userId: string,
  profile: BusinessProfile,
  orgId?: string
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { success: false, error: 'Online account session is not active.' };
  }
  try {
    const cleanGstin = (profile.gstin || '').trim().toUpperCase().slice(0, 15);
    const payload = {
      shop_name: (profile.shopName || 'My uPVC Workshop').trim(),
      tagline: (profile.tagline || '').trim(),
      owner_name: (profile.ownerName || 'Shop Owner').trim(),
      role: (profile.role || 'Proprietor').trim(),
      mobile: (profile.mobile || '').trim(),
      email: (profile.email || '').trim(),
      address: (profile.address || '').trim(),
      city: (profile.city || '').trim(),
      state: (profile.state || '').trim(),
      pin_code: (profile.pinCode || '').trim(),
      gstin: cleanGstin,
      bank_name: (profile.bankName || '').trim(),
      account_no: (profile.accountNo || '').trim(),
      ifsc_code: (profile.ifscCode || '').trim().toUpperCase(),
      upi_id: (profile.upiId || '').trim(),
      rate_tier: profile.rateTier || 'Standard Commercial',
      terms_and_conditions: Array.isArray(profile.termsAndConditions) ? profile.termsAndConditions : [],
      logo_url: profile.logoUrl || null,
      company_logo_url: profile.companyLogoUrl || null,
      avatar_url: profile.avatarUrl || null,
      updated_at: new Date().toISOString(),
    };
    if (orgId) {
      const { data: updatedRows, error: updErr } = await supabase
        .from('business_profile')
        .update(payload)
        .eq('org_id', orgId)
        .select('user_id');
      if (!updErr && Array.isArray(updatedRows) && updatedRows.length > 0) {
        return { success: true };
      }
    }
    const { error } = await supabase
      .from('business_profile')
      .upsert({ user_id: userId, ...payload }, { onConflict: 'user_id' });
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('[Supabase] Failed to save business profile:', err);
    return { success: false, error: err?.message || 'Failed to save business profile to Supabase.' };
  }
}

// ================= RATE SHEET =================

export async function dbFetchRateSheet(userId: string, orgId?: string): Promise<RateSheetItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(supabase.from('rate_sheet_items').select('*'), orgId);
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('rate_sheet_items').select('*').eq('user_id', userId);
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      typologyId: row.typology_id,
      name: row.name,
      baseRatePerSqFt: Number(row.base_rate_per_sqft),
      category: row.category,
      ...(row.metadata && typeof row.metadata === 'object' ? row.metadata : {}),
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch rate sheet:', err);
    return null;
  }
}

export async function dbSaveRateSheet(userId: string, rates: RateSheetItem[]): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const basePayload = rates.map((r) => ({
      id: `${userId}__${r.typologyId}`,
      user_id: userId,
      typology_id: r.typologyId,
      name: r.name,
      base_rate_per_sqft: r.baseRatePerSqFt,
      category: r.category,
    }));
    const fullPayload = rates.map((r, idx) => ({
      ...basePayload[idx],
      metadata: {
        ...(r.sku ? { sku: r.sku } : {}),
        ...(r.itemType ? { itemType: r.itemType } : {}),
        ...(r.uqc ? { uqc: r.uqc } : {}),
        ...(r.defaultHsnSac ? { defaultHsnSac: r.defaultHsnSac } : {}),
        ...(r.defaultGstRate !== undefined ? { defaultGstRate: r.defaultGstRate } : {}),
        ...(r.defaultTaxCategory ? { defaultTaxCategory: r.defaultTaxCategory } : {}),
        ...(r.defaultPricingMode ? { defaultPricingMode: r.defaultPricingMode } : {}),
        ...(r.effectiveFrom ? { effectiveFrom: r.effectiveFrom } : {}),
        ...(r.isCustom ? { isCustom: true } : {}),
      },
    }));
    let { error } = await supabase.from('rate_sheet_items').upsert(fullPayload);
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('rate_sheet_items').upsert(basePayload);
      error = retry.error;
    }
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save rate sheet:', err);
    return false;
  }
}

// ================= APP SETTINGS =================

export async function dbFetchAppSettings(userId: string, orgId?: string): Promise<AppSettings | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await (orgId
      ? supabase.from('app_settings').select('settings').eq('org_id', orgId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : supabase.from('app_settings').select('settings').eq('user_id', userId).maybeSingle());
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('app_settings').select('settings').eq('user_id', userId).maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return data?.settings ? sanitizeAppSettingsForStorage(data.settings as AppSettings) : null;
  } catch (err) {
    console.warn('[Supabase] Failed to fetch app settings:', err);
    return null;
  }
}

export async function dbSaveAppSettings(userId: string, settings: AppSettings, orgId?: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const cleanSettings = sanitizeAppSettingsForStorage(settings);
    const nowIso = new Date().toISOString();
    if (orgId) {
      const { data: updatedRows, error: updErr } = await supabase
        .from('app_settings')
        .update({ settings: cleanSettings, updated_at: nowIso })
        .eq('org_id', orgId)
        .select('user_id');
      if (!updErr && Array.isArray(updatedRows) && updatedRows.length > 0) {
        return true;
      }
    }
    const { error } = await supabase.from('app_settings').upsert({
      user_id: userId,
      settings: cleanSettings,
      updated_at: nowIso,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save app settings:', err);
    return false;
  }
}

export async function dbSaveAuditLog(
  userId: string,
  orgId: string | undefined,
  evt: AuditEvent
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId || !orgId) return false;
  try {
    const { error } = await supabase.from('audit_logs').insert({
      id: evt.id,
      org_id: orgId,
      actor_user_id: userId,
      operation_id: evt.operationId || null,
      entity_type: evt.entityType,
      entity_id: evt.entityId,
      entity_label: evt.entityLabel,
      action: evt.action,
      provider: evt.provider || null,
      environment: evt.environment || null,
      outcome: evt.outcome || 'success',
      details: evt.details,
      created_at: evt.timestamp,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to persist audit log:', err);
    return false;
  }
}

export async function dbFetchAuditLogs(orgId?: string): Promise<AuditEvent[] | null> {
  if (!isSupabaseConfigured || !supabase || !orgId) return null;
  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      timestamp: row.created_at,
      orgId: row.org_id || undefined,
      operationId: row.operation_id || undefined,
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityLabel: row.entity_label,
      action: row.action,
      provider: row.provider || undefined,
      environment: row.environment || undefined,
      outcome: row.outcome || undefined,
      details: row.details,
    }));
  } catch {
    return null;
  }
}

// ================= PURCHASE / ITC ENTRIES =================

export async function dbFetchPurchases(userId: string, orgId?: string): Promise<PurchaseEntry[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('purchase_entries').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('purchase_entries').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      billNumber: row.bill_number,
      billDate: row.bill_date,
      vendorName: row.vendor_name,
      vendorGstin: row.vendor_gstin || undefined,
      placeOfSupply: row.place_of_supply || undefined,
      hsnCode: row.hsn_code || '39162099',
      category: row.category || 'Profiles & Extrusions',
      taxableAmount: Number(row.taxable_amount || 0),
      gstRate: Number(row.gst_rate || 18),
      cgst: Number(row.cgst || 0),
      sgst: Number(row.sgst || 0),
      igst: Number(row.igst || 0),
      totalAmount: Number(row.total_amount || 0),
      itcEligible: row.itc_eligible !== false,
      notes: row.notes || undefined,
      createdAt: row.created_at,
      ...(row.metadata && typeof row.metadata === 'object' ? row.metadata : {}),
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch purchase entries:', err);
    return null;
  }
}

export async function dbSavePurchase(userId: string, entry: PurchaseEntry): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const metadata = {
      ...(entry.vendorId ? { vendorId: entry.vendorId } : {}),
      ...(entry.items && entry.items.length > 0 ? { items: entry.items } : {}),
      ...(entry.gstr2bStatus ? { gstr2bStatus: entry.gstr2bStatus } : {}),
      ...(entry.paidAmount !== undefined ? { paidAmount: entry.paidAmount } : {}),
      ...(entry.paymentStatus ? { paymentStatus: entry.paymentStatus } : {}),
      ...(entry.payments && entry.payments.length > 0 ? { payments: entry.payments } : {}),
    };
    const baseRow = {
      id: entry.id,
      user_id: userId,
      bill_number: entry.billNumber,
      bill_date: entry.billDate,
      vendor_name: entry.vendorName,
      vendor_gstin: entry.vendorGstin || null,
      place_of_supply: entry.placeOfSupply || null,
      hsn_code: entry.hsnCode || '39162099',
      category: entry.category,
      taxable_amount: entry.taxableAmount,
      gst_rate: entry.gstRate,
      cgst: entry.cgst,
      sgst: entry.sgst,
      igst: entry.igst,
      total_amount: entry.totalAmount,
      itc_eligible: entry.itcEligible,
      notes: entry.notes || null,
    };
    let { error } = await supabase.from('purchase_entries').upsert({ ...baseRow, metadata });
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('purchase_entries').upsert(baseRow);
      error = retry.error;
    }
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save purchase entry:', err);
    return false;
  }
}

export async function dbDeletePurchase(userId: string, purchaseId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('purchase_entries')
      .delete()
      .eq('id', purchaseId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete purchase entry:', err);
    return false;
  }
}

// ================= CREDIT / DEBIT NOTES =================

export async function dbFetchNotes(userId: string, orgId?: string): Promise<CreditDebitNote[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('credit_debit_notes').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('credit_debit_notes').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      noteNumber: row.note_number,
      type: row.note_type === 'debit' ? 'debit' : 'credit',
      noteDate: row.note_date,
      originalInvoiceId: row.original_invoice_id,
      originalInvoiceNumber: row.original_invoice_number,
      originalInvoiceDate: row.original_invoice_date,
      customerName: row.customer_name,
      customerGstin: row.customer_gstin || undefined,
      placeOfSupply: row.place_of_supply || undefined,
      supplyType: (row.supply_type as CreditDebitNote['supplyType']) || 'intra',
      hsnCode: row.hsn_code || '39252000',
      reason: row.reason,
      taxableAmount: Number(row.taxable_amount || 0),
      gstRate: Number(row.gst_rate || 18),
      cgst: Number(row.cgst || 0),
      sgst: Number(row.sgst || 0),
      igst: Number(row.igst || 0),
      totalAmount: Number(row.total_amount || 0),
      status: row.status === 'cancelled' ? 'cancelled' : 'issued',
      notes: row.notes || undefined,
      createdAt: row.created_at,
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch credit/debit notes:', err);
    return null;
  }
}

export async function dbSaveNote(userId: string, note: CreditDebitNote): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('credit_debit_notes').upsert({
      id: note.id,
      user_id: userId,
      note_number: note.noteNumber,
      note_type: note.type,
      note_date: note.noteDate,
      original_invoice_id: note.originalInvoiceId,
      original_invoice_number: note.originalInvoiceNumber,
      original_invoice_date: note.originalInvoiceDate,
      customer_name: note.customerName,
      customer_gstin: note.customerGstin || null,
      place_of_supply: note.placeOfSupply || null,
      supply_type: note.supplyType,
      hsn_code: note.hsnCode,
      reason: note.reason,
      taxable_amount: note.taxableAmount,
      gst_rate: note.gstRate,
      cgst: note.cgst,
      sgst: note.sgst,
      igst: note.igst,
      total_amount: note.totalAmount,
      status: note.status,
      notes: note.notes || null,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save credit/debit note:', err);
    return false;
  }
}

export async function dbDeleteNote(userId: string, noteId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase
      .from('credit_debit_notes')
      .delete()
      .eq('id', noteId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete credit/debit note:', err);
    return false;
  }
}

// ================= VENDORS MASTER (A5) =================

export async function dbFetchVendors(userId: string, orgId?: string): Promise<Vendor[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('vendors').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('vendors').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      companyName: row.company_name || undefined,
      gstin: row.gstin || undefined,
      mobile: row.mobile || undefined,
      email: row.email || undefined,
      address: row.address || undefined,
      state: row.state || undefined,
      paymentTermsDays: row.payment_terms_days !== null && row.payment_terms_days !== undefined ? Number(row.payment_terms_days) : undefined,
      notes: row.notes || undefined,
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch vendors:', err);
    return null;
  }
}

export async function dbSaveVendor(userId: string, vendor: Vendor): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('vendors').upsert({
      id: vendor.id,
      user_id: userId,
      name: vendor.name,
      company_name: vendor.companyName || null,
      gstin: vendor.gstin || null,
      mobile: vendor.mobile || null,
      email: vendor.email || null,
      address: vendor.address || null,
      state: vendor.state || null,
      payment_terms_days: vendor.paymentTermsDays ?? null,
      notes: vendor.notes || null,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save vendor:', err);
    return false;
  }
}

export async function dbDeleteVendor(userId: string, vendorId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('vendors').delete().eq('id', vendorId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete vendor:', err);
    return false;
  }
}

// ================= CUSTOMER RECEIPTS (A6) =================

export async function dbFetchReceipts(userId: string, orgId?: string): Promise<CustomerReceipt[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('customer_receipts').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase.from('customer_receipts').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return (data || []).map((row: any) => ({
      id: row.id,
      receiptNumber: row.receipt_number,
      date: row.receipt_date,
      customerId: row.customer_id,
      customerName: row.customer_name,
      customerGstin: row.customer_gstin || undefined,
      totalAmount: Number(row.total_amount || 0),
      mode: row.payment_mode,
      refNo: row.ref_no || '',
      isServiceAdvance: Boolean(row.is_service_advance),
      serviceGstRate: row.service_gst_rate !== null && row.service_gst_rate !== undefined ? Number(row.service_gst_rate) : undefined,
      allocations: Array.isArray(row.allocations) ? row.allocations : [],
      unappliedAmount: Number(row.unapplied_amount || 0),
      notes: row.notes || undefined,
      createdAt: row.created_at,
    }));
  } catch (err) {
    console.warn('[Supabase] Failed to fetch customer receipts:', err);
    return null;
  }
}

export async function dbSaveReceipt(userId: string, receipt: CustomerReceipt): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('customer_receipts').upsert({
      id: receipt.id,
      user_id: userId,
      receipt_number: receipt.receiptNumber,
      receipt_date: receipt.date,
      customer_id: receipt.customerId,
      customer_name: receipt.customerName,
      customer_gstin: receipt.customerGstin || null,
      total_amount: receipt.totalAmount,
      payment_mode: receipt.mode,
      ref_no: receipt.refNo || null,
      is_service_advance: Boolean(receipt.isServiceAdvance),
      service_gst_rate: receipt.serviceGstRate ?? null,
      allocations: receipt.allocations || [],
      unapplied_amount: receipt.unappliedAmount || 0,
      notes: receipt.notes || null,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to save customer receipt:', err);
    return false;
  }
}

export async function dbDeleteReceipt(userId: string, receiptId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('customer_receipts').delete().eq('id', receiptId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete customer receipt:', err);
    return false;
  }
}

// ================= ADMIN CONSOLE =================

export async function dbFetchAdminUsers(): Promise<{ users: AdminUserAccount[]; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { users: [], error: 'Supabase not configured' };
  }
  try {
    const { data: profilesData, error: profErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, shop_name, role, status, created_at')
      .order('created_at', { ascending: false });

    if (profErr) {
      return { users: [], error: profErr.message };
    }

    // Fetch aggregate usage counts via SECURITY DEFINER RPC (safe if RPC isn't installed yet)
    const statsMap = new Map<string, { customers: number; quotes: number; invoices: number }>();
    try {
      const { data: statsData, error: statsErr } = await supabase.rpc('admin_get_user_stats');
      if (!statsErr && Array.isArray(statsData)) {
        statsData.forEach((s: any) => {
          statsMap.set(s.user_id, {
            customers: Number(s.customer_count) || 0,
            quotes: Number(s.quotation_count) || 0,
            invoices: Number(s.invoice_count) || 0,
          });
        });
      }
    } catch {}

    // Fetch org subscription plans & AI usage via Migration 0012 RPC (safe fallback if not run yet)
    const planMap = new Map<
      string,
      {
        orgId?: string;
        orgName?: string;
        subscriptionTier: SubscriptionTier;
        subscriptionStatus: SubscriptionStatus;
        subscriptionExpiresAt?: string;
        subscriptionNotes?: string;
        aiUsageThisMonth?: number;
      }
    >();
    try {
      const { data: planData, error: planErr } = await supabase.rpc('admin_list_user_plans');
      if (!planErr && Array.isArray(planData)) {
        planData.forEach((p: any) => {
          planMap.set(p.user_id, {
            orgId: p.org_id || undefined,
            orgName: p.org_name || undefined,
            subscriptionTier: (p.subscription_tier as SubscriptionTier) || 'free',
            subscriptionStatus: (p.subscription_status as SubscriptionStatus) || 'active',
            subscriptionExpiresAt: p.subscription_expires_at || undefined,
            subscriptionNotes: p.subscription_notes || undefined,
            aiUsageThisMonth: Number(p.ai_usage_this_month) || 0,
          });
        });
      }
    } catch {}

    const users: AdminUserAccount[] = (profilesData || []).map((row: any) => {
      const stats = statsMap.get(row.id);
      const plan = planMap.get(row.id);
      return {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        shopName: row.shop_name,
        role: row.role === 'super_admin' ? 'super_admin' : 'user',
        status: (row.status as AdminUserAccount['status']) || 'active',
        createdAt: row.created_at,
        customerCount: stats?.customers,
        quotationCount: stats?.quotes,
        invoiceCount: stats?.invoices,
        orgId: plan?.orgId,
        orgName: plan?.orgName,
        subscriptionTier: plan?.subscriptionTier || 'free',
        subscriptionStatus: plan?.subscriptionStatus || 'active',
        subscriptionExpiresAt: plan?.subscriptionExpiresAt,
        subscriptionNotes: plan?.subscriptionNotes,
        aiUsageThisMonth: plan?.aiUsageThisMonth,
      };
    });

    return { users };
  } catch (err: any) {
    return { users: [], error: err?.message || 'Failed loading users' };
  }
}

export async function dbUpdateAdminUserAccess(
  targetUserId: string,
  updates: { status?: 'active' | 'pending' | 'suspended'; role?: 'super_admin' | 'user' }
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Supabase not configured' };
  }
  try {
    const { error } = await supabase
      .from('profiles')
      .update({
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.role !== undefined ? { role: updates.role } : {}),
      })
      .eq('id', targetUserId);
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating user access' };
  }
}

export async function dbAdminSetUserPlan(
  targetUserId: string,
  params: {
    tier: SubscriptionTier;
    status: SubscriptionStatus;
    expiresAt?: string | null;
    notes?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Supabase not configured' };
  }
  try {
    const { data, error } = await supabase.rpc('admin_set_org_subscription', {
      p_target_user_id: targetUserId,
      p_tier: params.tier,
      p_status: params.status,
      p_expires_at: params.expiresAt || null,
      p_notes: params.notes?.trim() || null,
    });
    if (error) {
      return { success: false, error: error.message };
    }
    if (data && data.ok === false) {
      return { success: false, error: data.error || 'Could not update plan' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating organization plan' };
  }
}

// ================= TEAM MEMBERSHIPS, MULTI-ORG & MULTI-GSTIN =================

export async function dbFetchUserOrganizations(
  userId: string
): Promise<Array<{ orgId: string; name: string; role: OrgRole }>> {
  if (!isSupabaseConfigured || !supabase || !userId) return [];
  try {
    const { data, error } = await supabase
      .from('organization_members')
      .select('org_id, role, org:organizations(id, name)')
      .eq('user_id', userId)
      .eq('status', 'active');
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      orgId: row.org_id,
      name: row.org?.name || 'Workshop',
      role: (row.role as OrgRole) || 'owner',
    }));
  } catch {
    return [];
  }
}

export async function dbFetchOrgMembers(orgId?: string): Promise<OrgMemberRecord[]> {
  if (!isSupabaseConfigured || !supabase || !orgId) return [];
  try {
    const { data, error } = await supabase
      .from('organization_members')
      .select('id, org_id, user_id, role, status, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: true });
    if (error || !Array.isArray(data)) return [];
    return data.map((r: any) => ({
      id: r.id,
      orgId: r.org_id,
      userId: r.user_id,
      role: r.role as OrgRole,
      status: r.status,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function dbAddOrgMemberByEmail(
  orgId: string,
  email: string,
  role: OrgRole
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !orgId) {
    return { success: false, error: 'Cloud authentication is required for team invitations.' };
  }
  try {
    const cleanEmail = email.trim().toLowerCase();
    const { data: prof, error: profErr } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (profErr || !prof?.id) {
      return {
        success: false,
        error: 'User must register an account with this email first before being added to your workspace.',
      };
    }
    const { error } = await supabase.from('organization_members').upsert(
      {
        org_id: orgId,
        user_id: prof.id,
        role,
        status: 'active',
      },
      { onConflict: 'org_id,user_id' }
    );
    if (error) return { success: false, error: 'Could not add team member right now. Please check permissions and try again.' };
    return { success: true };
  } catch {
    return { success: false, error: 'Could not add team member right now. Please check your internet connection.' };
  }
}

export async function dbUpdateOrgMember(
  memberId: string,
  orgId: string,
  updates: { role?: OrgRole; status?: 'active' | 'invited' | 'suspended' }
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !orgId) return false;
  try {
    const { error } = await supabase
      .from('organization_members')
      .update(updates)
      .eq('id', memberId)
      .eq('org_id', orgId);
    return !error;
  } catch {
    return false;
  }
}

export async function dbFetchOrgGstins(orgId?: string): Promise<OrgGstinRecord[]> {
  if (!isSupabaseConfigured || !supabase || !orgId) return [];
  try {
    const { data, error } = await supabase
      .from('org_gstins')
      .select('*')
      .eq('org_id', orgId)
      .order('is_default', { ascending: false });
    if (error || !Array.isArray(data)) return [];
    return data.map((r: any) => ({
      id: r.id,
      orgId: r.org_id,
      gstin: r.gstin,
      legalName: r.legal_name || undefined,
      tradeName: r.trade_name || undefined,
      stateCode: r.state_code || undefined,
      isDefault: Boolean(r.is_default),
      environment: r.environment === 'production' ? 'production' : 'sandbox',
    }));
  } catch {
    return [];
  }
}

export async function dbSaveOrgGstin(
  orgId: string,
  rec: Omit<OrgGstinRecord, 'id' | 'orgId'> & { id?: string }
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !orgId) return false;
  try {
    const { error } = await supabase.from('org_gstins').upsert(
      {
        ...(rec.id ? { id: rec.id } : {}),
        org_id: orgId,
        gstin: rec.gstin.trim().toUpperCase(),
        legal_name: rec.legalName || null,
        trade_name: rec.tradeName || null,
        state_code: rec.gstin.slice(0, 2),
        is_default: rec.isDefault,
        environment: rec.environment,
      },
      { onConflict: 'org_id,gstin' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteOrgGstin(id: string, orgId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !orgId) return false;
  try {
    const { error } = await supabase.from('org_gstins').delete().eq('id', id).eq('org_id', orgId);
    return !error;
  } catch {
    return false;
  }
}

// ================= PUBLIC QUOTE SHARE PORTAL =================

export async function dbFetchPublicQuoteByToken(token: string): Promise<any | null> {
  if (!isSupabaseConfigured || !supabase || !token) return null;
  try {
    const { data, error } = await supabase.rpc('get_public_quote_by_token', { p_token: token });
    if (error) return null;
    return data || null;
  } catch {
    return null;
  }
}

export async function dbApprovePublicQuoteByToken(
  token: string,
  approverName: string,
  signatureUrl?: string | null,
  sitePhotos?: QuotationSitePhoto[] | null
): Promise<{
  ok: boolean;
  status?: string;
  approvedAt?: string;
  approvedByName?: string;
  customerSignatureUrl?: string;
  sitePhotos?: QuotationSitePhoto[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase || !token) {
    return { ok: false, error: 'Cloud portal connection unavailable.' };
  }
  try {
    const { data, error } = await supabase.rpc('approve_public_quote_by_token', {
      p_token: token,
      p_approver_name: approverName || 'Customer',
      p_signature_url: signatureUrl || null,
      p_site_photos: sitePhotos && sitePhotos.length > 0 ? sitePhotos : null,
    });
    if (error) return { ok: false, error: 'Could not confirm quotation approval right now. Please try again.' };
    return data || { ok: false, error: 'Unexpected portal response' };
  } catch {
    return { ok: false, error: 'Could not connect to approve quotation. Please check your internet connection and try again.' };
  }
}

export async function dbAttachPublicQuotePhotosByToken(
  token: string,
  sitePhotos: QuotationSitePhoto[]
): Promise<{ ok: boolean; sitePhotos?: QuotationSitePhoto[]; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !token) {
    return { ok: false, error: 'Cloud portal connection unavailable.' };
  }
  try {
    const { data, error } = await supabase.rpc('attach_public_quote_photos_by_token', {
      p_token: token,
      p_site_photos: sitePhotos.slice(0, 3),
    });
    if (error) return { ok: false, error: 'Could not upload site photos right now. Please try again.' };
    return data || { ok: false, error: 'Unexpected portal response' };
  } catch {
    return { ok: false, error: 'Could not connect to save site photos. Please check your internet connection and try again.' };
  }
}

// ================= TRACK B & C1 CLOUD PERSISTENCE =================

export async function dbSaveChallan(userId: string, dc: DeliveryChallan): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('delivery_challans').upsert({
      id: dc.id,
      user_id: userId,
      challan_number: dc.challanNumber,
      challan_date: dc.challanDate,
      reason: dc.reason,
      customer_id: dc.customer?.id || null,
      customer_snapshot: dc.customer,
      items: dc.items || [],
      place_of_supply: dc.placeOfSupply || null,
      vehicle_number: dc.vehicleNumber || null,
      transporter_name: dc.transporterName || null,
      transporter_id: dc.transporterId || null,
      eway_bill_number: dc.eWayBillNumber || null,
      status: dc.status,
      linked_invoice_id: dc.linkedInvoiceId || null,
      linked_invoice_number: dc.linkedInvoiceNumber || null,
      notes: dc.notes || null,
      total_estimated_value: dc.totalEstimatedValue,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveJob(userId: string, job: FabricationJobCard): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('fabrication_jobs').upsert({
      id: job.id,
      user_id: userId,
      job_number: job.jobNumber,
      quotation_id: job.quotationId || null,
      quote_number: job.quoteNumber || null,
      invoice_id: job.invoiceId || null,
      invoice_number: job.invoiceNumber || null,
      customer_id: job.customerId || null,
      customer_name: job.customerName,
      site_label: job.siteLabel || null,
      stage: job.stage,
      scheduled_start_date: job.scheduledStartDate || null,
      target_handover_date: job.targetHandoverDate || null,
      installed_date: job.installedDate || null,
      assigned_team: job.assignedTeam || null,
      measurements: job.measurements || [],
      items: job.items || [],
      bar_length_mm: job.barLengthMm || 6000,
      estimated_material_cost: job.estimatedMaterialCost,
      actual_material_cost: job.actualMaterialCost,
      labour_cost: job.labourCost,
      wastage_cost: job.wastageCost,
      quoted_revenue: job.quotedRevenue,
      notes: job.notes || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveStockItem(userId: string, st: RawMaterialStockItem): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('raw_material_stock').upsert({
      id: st.id,
      user_id: userId,
      sku: st.sku,
      name: st.name,
      material_type: st.materialType,
      unit: st.unit,
      standard_length_mm: st.standardLengthMm ?? null,
      current_qty: st.currentQty,
      min_alert_qty: st.minAlertQty,
      avg_unit_cost: st.avgUnitCost,
      brand: st.brand || null,
      color_foil: st.colorFoil || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveStockMovement(userId: string, mv: StockMovement): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('stock_movements').upsert({
      id: mv.id,
      user_id: userId,
      stock_item_id: mv.stockItemId,
      movement_type: mv.movementType,
      quantity: mv.quantity,
      unit_cost: mv.unitCost,
      reference_id: mv.referenceId || null,
      reference_label: mv.referenceLabel || null,
      notes: mv.notes || null,
      movement_date: mv.movementDate,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveServiceTicket(userId: string, tk: ServiceTicket): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('service_tickets').upsert({
      id: tk.id,
      user_id: userId,
      ticket_number: tk.ticketNumber,
      customer_id: tk.customerId || null,
      customer_name: tk.customerName,
      invoice_id: tk.invoiceId || null,
      invoice_number: tk.invoiceNumber || null,
      job_id: tk.jobId || null,
      handover_date: tk.handoverDate,
      issue_summary: tk.issueSummary,
      service_type: tk.serviceType,
      status: tk.status,
      visit_date: tk.visitDate || null,
      charge_amount: tk.chargeAmount,
      linked_challan_id: tk.linkedChallanId || null,
      linked_invoice_id: tk.linkedInvoiceId || null,
      notes: tk.notes || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveExpense(userId: string, exp: ExpenseEntry): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('expense_entries').upsert({
      id: exp.id,
      user_id: userId,
      expense_date: exp.expenseDate,
      category: exp.category,
      description: exp.description,
      payee_name: exp.payeeName || null,
      payment_mode: exp.paymentMode,
      amount: exp.amount,
      ref_no: exp.refNo || null,
      notes: exp.notes || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveBankTxn(userId: string, b: BankTransaction): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('bank_transactions').upsert({
      id: b.id,
      user_id: userId,
      txn_date: b.txnDate,
      description: b.description,
      ref_no: b.refNo || null,
      credit_amount: b.creditAmount,
      debit_amount: b.debitAmount,
      reconciliation_status: b.reconciliationStatus,
      matched_entity_id: b.matchedEntityId || null,
      matched_entity_label: b.matchedEntityLabel || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteChallan(id: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !id) return false;
  try {
    const { error } = await supabase.from('delivery_challans').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteJob(id: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !id) return false;
  try {
    const { error } = await supabase.from('fabrication_jobs').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteExpense(id: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !id) return false;
  try {
    const { error } = await supabase.from('expense_entries').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function dbSaveOffcut(userId: string, oc: OffcutInventoryItem): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const { error } = await supabase.from('offcut_inventory').upsert({
      id: oc.id,
      user_id: userId,
      profile_brand: oc.profileBrand,
      profile_series: oc.profileSeries || '60mm',
      finish: oc.finish || 'white',
      length_mm: Math.max(1, Math.round(oc.lengthMm || 0)),
      quantity: Math.max(0, Math.round(oc.quantity || 0)),
      source_job_id: oc.sourceJobId || null,
      source_job_number: oc.sourceJobNumber || null,
      notes: oc.notes || null,
      updated_at: new Date().toISOString(),
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteOffcut(id: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !id) return false;
  try {
    const { error } = await supabase.from('offcut_inventory').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function dbFetchOffcuts(userId: string, orgId?: string): Promise<OffcutInventoryItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('offcut_inventory').select('*').order('length_mm', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      profileBrand: row.profile_brand || '',
      profileSeries: row.profile_series || '60mm',
      finish: row.finish || 'white',
      lengthMm: Number(row.length_mm) || 0,
      quantity: Number(row.quantity) || 0,
      sourceJobId: row.source_job_id || undefined,
      sourceJobNumber: row.source_job_number || undefined,
      notes: row.notes || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchChallans(userId: string, orgId?: string): Promise<DeliveryChallan[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('delivery_challans').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      challanNumber: row.challan_number,
      challanDate: row.challan_date,
      reason: row.reason,
      customer: row.customer_snapshot || { id: row.customer_id || '', name: '' },
      items: Array.isArray(row.items) ? row.items : [],
      placeOfSupply: row.place_of_supply || undefined,
      vehicleNumber: row.vehicle_number || undefined,
      transporterName: row.transporter_name || undefined,
      transporterId: row.transporter_id || undefined,
      eWayBillNumber: row.eway_bill_number || undefined,
      status: row.status || 'open',
      linkedInvoiceId: row.linked_invoice_id || undefined,
      linkedInvoiceNumber: row.linked_invoice_number || undefined,
      notes: row.notes || undefined,
      totalEstimatedValue: Number(row.total_estimated_value) || 0,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchJobs(userId: string, orgId?: string): Promise<FabricationJobCard[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('fabrication_jobs').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      jobNumber: row.job_number,
      quotationId: row.quotation_id || undefined,
      quoteNumber: row.quote_number || undefined,
      invoiceId: row.invoice_id || undefined,
      invoiceNumber: row.invoice_number || undefined,
      customerId: row.customer_id || undefined,
      customerName: row.customer_name || '',
      siteLabel: row.site_label || undefined,
      stage: row.stage || 'measured',
      scheduledStartDate: row.scheduled_start_date || undefined,
      targetHandoverDate: row.target_handover_date || undefined,
      installedDate: row.installed_date || undefined,
      assignedTeam: row.assigned_team || undefined,
      measurements: Array.isArray(row.measurements) ? row.measurements : [],
      items: Array.isArray(row.items) ? row.items : [],
      barLengthMm: Number(row.bar_length_mm) || 6000,
      estimatedMaterialCost: Number(row.estimated_material_cost) || 0,
      actualMaterialCost: Number(row.actual_material_cost) || 0,
      labourCost: Number(row.labour_cost) || 0,
      wastageCost: Number(row.wastage_cost) || 0,
      quotedRevenue: Number(row.quoted_revenue) || 0,
      notes: row.notes || undefined,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchStockItems(userId: string, orgId?: string): Promise<RawMaterialStockItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('raw_material_stock').select('*').order('name', { ascending: true }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      sku: row.sku,
      name: row.name,
      materialType: row.material_type,
      unit: row.unit || 'NOS',
      standardLengthMm: row.standard_length_mm ?? undefined,
      currentQty: Number(row.current_qty) || 0,
      minAlertQty: Number(row.min_alert_qty) || 0,
      avgUnitCost: Number(row.avg_unit_cost) || 0,
      brand: row.brand || undefined,
      colorFoil: row.color_foil || undefined,
      updatedAt: row.updated_at || row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchStockMovements(userId: string, orgId?: string): Promise<StockMovement[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('stock_movements').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      stockItemId: row.stock_item_id,
      movementType: row.movement_type,
      quantity: Number(row.quantity) || 0,
      unitCost: Number(row.unit_cost) || 0,
      referenceId: row.reference_id || undefined,
      referenceLabel: row.reference_label || undefined,
      notes: row.notes || undefined,
      movementDate: row.movement_date,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchServiceTickets(userId: string, orgId?: string): Promise<ServiceTicket[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('service_tickets').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      ticketNumber: row.ticket_number,
      customerId: row.customer_id || undefined,
      customerName: row.customer_name || '',
      invoiceId: row.invoice_id || undefined,
      invoiceNumber: row.invoice_number || undefined,
      jobId: row.job_id || undefined,
      handoverDate: row.handover_date,
      issueSummary: row.issue_summary,
      serviceType: row.service_type || 'free_warranty',
      status: row.status || 'open',
      visitDate: row.visit_date || undefined,
      chargeAmount: Number(row.charge_amount) || 0,
      linkedChallanId: row.linked_challan_id || undefined,
      linkedInvoiceId: row.linked_invoice_id || undefined,
      notes: row.notes || undefined,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchExpenses(userId: string, orgId?: string): Promise<ExpenseEntry[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('expense_entries').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      expenseDate: row.expense_date,
      category: row.category,
      description: row.description,
      payeeName: row.payee_name || undefined,
      paymentMode: row.payment_mode || 'Cash',
      amount: Number(row.amount) || 0,
      refNo: row.ref_no || undefined,
      notes: row.notes || undefined,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbFetchBankTxns(userId: string, orgId?: string): Promise<BankTransaction[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await applyOrgScope(
      supabase.from('bank_transactions').select('*').order('created_at', { ascending: false }),
      orgId
    );
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      txnDate: row.txn_date,
      description: row.description,
      refNo: row.ref_no || undefined,
      creditAmount: Number(row.credit_amount) || 0,
      debitAmount: Number(row.debit_amount) || 0,
      reconciliationStatus: row.reconciliation_status || 'unmatched',
      matchedEntityId: row.matched_entity_id || undefined,
      matchedEntityLabel: row.matched_entity_label || undefined,
    }));
  } catch {
    return null;
  }
}

// ================= CRM LEAD PIPELINE =================

export async function dbFetchLeads(userId: string, orgId?: string): Promise<CrmLead[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let { data, error } = await applyOrgScope(
      supabase.from('crm_leads').select('*').order('next_follow_up_date', { ascending: true }),
      orgId
    );
    if (error && (String(error.code || '') === '42703' || String(error.code || '') === 'PGRST204')) {
      const retry = await supabase
        .from('crm_leads')
        .select('*')
        .eq('user_id', userId)
        .order('next_follow_up_date', { ascending: true });
      data = retry.data;
      error = retry.error;
    }
    if (error) return null;
    return (data || []).map((row: any) => ({
      id: row.id,
      customerName: row.customer_name,
      phone: row.phone,
      siteArea: row.site_area || '',
      estimatedSqFt: Number(row.estimated_sq_ft) || 0,
      stage: row.stage || 'New Enquiry',
      nextFollowUpDate: row.next_follow_up_date || '',
      notes: row.notes || undefined,
      linkedCustomerId: row.linked_customer_id || undefined,
      linkedQuoteId: row.linked_quote_id || undefined,
      lastContactedAt: row.last_contacted_at || undefined,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

export async function dbSaveLead(userId: string, lead: CrmLead): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId || !lead.id) return false;
  const phoneCheck = validateIndianMobile(lead.phone);
  if (!phoneCheck.valid) {
    console.warn('[Supabase] Refused to save CRM lead: invalid 10-digit Indian mobile number.');
    return false;
  }
  try {
    const { error } = await supabase.from('crm_leads').upsert({
      id: lead.id,
      user_id: userId,
      customer_name: lead.customerName,
      phone: phoneCheck.digits,
      site_area: lead.siteArea || '',
      estimated_sq_ft: Number(lead.estimatedSqFt) || 0,
      stage: lead.stage,
      next_follow_up_date: lead.nextFollowUpDate,
      notes: lead.notes || null,
      linked_customer_id: lead.linkedCustomerId || null,
      linked_quote_id: lead.linkedQuoteId || null,
      last_contacted_at: lead.lastContactedAt || null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function dbDeleteLead(leadId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !leadId) return false;
  try {
    const { error } = await supabase.from('crm_leads').delete().eq('id', leadId);
    return !error;
  } catch {
    return false;
  }
}
