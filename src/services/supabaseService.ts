import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import { computeGstTotals } from '../utils/calculations';
import { sanitizeAppSettingsForStorage } from '../utils/storage';
import {
  AdminUserAccount,
  AppSettings,
  AuditEvent,
  BusinessProfile,
  CreditDebitNote,
  Customer,
  CustomerReceipt,
  Invoice,
  PaymentRecord,
  PurchaseEntry,
  Quotation,
  QuotationStatus,
  RateSheetItem,
  Vendor,
} from '../types';

/**
 * Multi-Tenant Supabase Data Service
 * All reads and writes are scoped by `userId` (`auth.uid()`) so every registered shop
 * has strict tenant isolation in PostgreSQL + RLS.
 */

// ================= CUSTOMERS =================

export async function dbFetchCustomers(userId: string): Promise<Customer[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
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
      mobile: cust.mobile,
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
      .eq('id', customerId)
      .eq('user_id', userId);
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

export async function dbFetchQuotations(userId: string): Promise<Quotation[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let rows: any[] | null = null;
    const { data, error } = await supabase
      .from('quotations')
      .select('*, customer:customers(*), items:quotation_items(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error) {
      rows = data || [];
    } else {
      // Fallback if PostgREST embedded relation cache hasn't refreshed after schema setup
      console.warn('[Supabase] Embedded quotation join failed, using separate queries:', error.message);
      const { data: baseQuotes, error: baseErr } = await supabase
        .from('quotations')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (baseErr) throw baseErr;

      const quoteList = baseQuotes || [];
      const quoteIds = quoteList.map((q) => q.id);
      let itemsByQuoteId = new Map<string, any[]>();
      let customersById = new Map<string, any>();

      if (quoteIds.length > 0) {
        const [{ data: rawItems }, { data: rawCusts }] = await Promise.all([
          supabase.from('quotation_items').select('*').in('quotation_id', quoteIds),
          supabase.from('customers').select('*').eq('user_id', userId),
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

      rows = quoteList.map((q) => ({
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
    const itemsSubtotal = quote.items.reduce((acc, i) => acc + i.itemTotal, 0);
    const extraTotal = (quote.extraCharges || []).reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
    const subtotal = itemsSubtotal + extraTotal;
    const { gstAmount, roundOff, grandTotal } = computeGstTotals(subtotal, gstRate, Boolean(quote.autoRoundOff));
    const quoteCustomerSnap = {
      ...quote.customer,
      ...(quote.autoRoundOff !== undefined ? { __autoRoundOff: Boolean(quote.autoRoundOff) } : {}),
      __roundOff: quote.roundOff !== undefined ? quote.roundOff : roundOff,
      ...(quote.supplyNature ? { __supplyNature: quote.supplyNature } : {}),
      ...(quote.taxPricingMode ? { __taxPricingMode: quote.taxPricingMode } : {}),
      ...(quote.gstRate !== undefined ? { __gstRate: quote.gstRate } : {}),
      ...(quote.discountType ? { __discountType: quote.discountType } : {}),
      ...(quote.discountValue !== undefined ? { __discountValue: quote.discountValue } : {}),
    };

    const { error: quoteErr } = await supabase.from('quotations').upsert({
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
    });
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
      .eq('id', quoteId)
      .eq('user_id', userId);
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
      .eq('id', quoteId)
      .eq('user_id', userId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete quotation:', err);
    return false;
  }
}

// ================= INVOICES & PAYMENTS =================

export async function dbFetchInvoices(userId: string): Promise<Invoice[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    let rows: any[] | null = null;
    const { data, error } = await supabase
      .from('invoices')
      .select('*, customer:customers(*), items:invoice_items(*), payments:invoice_payments(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error) {
      rows = data || [];
    } else {
      console.warn('[Supabase] Embedded invoice join failed, using separate queries:', error.message);
      const { data: baseInvoices, error: baseErr } = await supabase
        .from('invoices')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (baseErr) throw baseErr;

      const invList = baseInvoices || [];
      const invIds = invList.map((inv) => inv.id);
      let itemsByInvId = new Map<string, any[]>();
      let paymentsByInvId = new Map<string, any[]>();
      let customersById = new Map<string, any>();

      if (invIds.length > 0) {
        const [{ data: rawItems }, { data: rawPayments }, { data: rawCusts }] = await Promise.all([
          supabase.from('invoice_items').select('*').in('invoice_id', invIds),
          supabase.from('invoice_payments').select('*').in('invoice_id', invIds),
          supabase.from('customers').select('*').eq('user_id', userId),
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

      rows = invList.map((inv) => ({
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
      .eq('id', invoiceId)
      .eq('user_id', userId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete invoice:', err);
    return false;
  }
}

// ================= BUSINESS PROFILE =================

export async function dbFetchBusinessProfile(userId: string): Promise<BusinessProfile | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('business_profile')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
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
  profile: BusinessProfile
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { success: false, error: 'Supabase cloud auth is not configured.' };
  }
  try {
    const cleanGstin = (profile.gstin || '').trim().toUpperCase().slice(0, 15);
    const { error } = await supabase.from('business_profile').upsert(
      {
        user_id: userId,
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
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    console.warn('[Supabase] Failed to save business profile:', err);
    return { success: false, error: err?.message || 'Failed to save business profile to Supabase.' };
  }
}

// ================= RATE SHEET =================

export async function dbFetchRateSheet(userId: string): Promise<RateSheetItem[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('rate_sheet_items')
      .select('*')
      .eq('user_id', userId);
    if (error) throw error;
    return (data || []).map((row) => ({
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

export async function dbFetchAppSettings(userId: string): Promise<AppSettings | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('settings')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data?.settings ? sanitizeAppSettingsForStorage(data.settings as AppSettings) : null;
  } catch (err) {
    console.warn('[Supabase] Failed to fetch app settings:', err);
    return null;
  }
}

export async function dbSaveAppSettings(userId: string, settings: AppSettings): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;
  try {
    const cleanSettings = sanitizeAppSettingsForStorage(settings);
    const { error } = await supabase.from('app_settings').upsert({
      user_id: userId,
      settings: cleanSettings,
      updated_at: new Date().toISOString(),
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

export async function dbFetchPurchases(userId: string): Promise<PurchaseEntry[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('purchase_entries')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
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
      .eq('id', purchaseId)
      .eq('user_id', userId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete purchase entry:', err);
    return false;
  }
}

// ================= CREDIT / DEBIT NOTES =================

export async function dbFetchNotes(userId: string): Promise<CreditDebitNote[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('credit_debit_notes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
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
      .eq('id', noteId)
      .eq('user_id', userId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete credit/debit note:', err);
    return false;
  }
}

// ================= VENDORS MASTER (A5) =================

export async function dbFetchVendors(userId: string): Promise<Vendor[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('vendors')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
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
    const { error } = await supabase.from('vendors').delete().eq('id', vendorId).eq('user_id', userId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[Supabase] Failed to delete vendor:', err);
    return false;
  }
}

// ================= CUSTOMER RECEIPTS (A6) =================

export async function dbFetchReceipts(userId: string): Promise<CustomerReceipt[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('customer_receipts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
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
    const { error } = await supabase.from('customer_receipts').delete().eq('id', receiptId).eq('user_id', userId);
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

    const users: AdminUserAccount[] = (profilesData || []).map((row: any) => {
      const stats = statsMap.get(row.id);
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
