import React, { useEffect, useRef, useState } from 'react';
import { computeQuotationTotals, formatINR } from '../../utils/calculations';
import {
  dbApprovePublicQuoteByToken,
  dbAttachPublicQuotePhotosByToken,
  dbFetchPublicQuoteByToken,
} from '../../services/supabaseService';
import {
  MAX_QUOTE_SITE_PHOTOS,
  uploadOrEncodeQuotationSitePhoto,
  uploadOrEncodeSignatureDataUrl,
} from '../../services/mediaStorageService';
import { buildDocumentFilename, generateQuotationPrintHtml, printDocument } from '../../utils/printDocument';
import { isSupabaseConfigured } from '../../utils/supabaseClient';
import { ElevationDiagram } from '../../utils/elevationSvg';
import { SignaturePadCanvas } from '../quotation/SignaturePadCanvas';
import { ErrorAlert } from '../common/ErrorAlert';
import { QuotationSitePhoto } from '../../types';
import {
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Camera,
  Trash2,
  Printer,
  ArrowLeft,
  Image as ImageIcon,
} from 'lucide-react';

interface PublicQuoteViewProps {
  token: string;
  onExitPortal?: () => void;
  initialQuote?: any;
}

function findLocalQuoteByToken(token: string): { quote: any; storageKey: string } | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || (!k.startsWith('upvc_craft_quotations') && !k.startsWith('upvc_quotations_v1'))) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) continue;
      const hit = arr.find((q: any) => q?.shareToken === token);
      if (hit) {
        let profile: any = {};
        const suffix = k.startsWith('upvc_craft_quotations')
          ? k.slice('upvc_craft_quotations'.length)
          : k.slice('upvc_quotations_v1'.length);
        const profRaw =
          localStorage.getItem(`upvc_craft_profile${suffix}`) ||
          localStorage.getItem('upvc_craft_profile') ||
          localStorage.getItem(`upvc_business_profile_v1${suffix}`) ||
          localStorage.getItem('upvc_business_profile_v1');
        if (profRaw) {
          try {
            profile = JSON.parse(profRaw);
          } catch {}
        }
        const snap = computeQuotationTotals(hit, profile, hit.gstRate ?? 18);
        return {
          storageKey: k,
          quote: {
            ...hit,
            grandTotal: snap.grandTotal,
            totalAreaSqFt: (hit.items || []).reduce((s: number, it: any) => s + (Number(it.totalAreaSqFt) || 0), 0),
            businessProfile: profile,
            isLocalPreview: true,
          },
        };
      }
    }
  } catch {}
  return null;
}

function persistLocalPortalPatch(
  token: string,
  patch: {
    status?: string;
    approvedAt?: string;
    approvedByName?: string;
    customerSignatureUrl?: string;
    sitePhotos?: QuotationSitePhoto[];
    selectedPackageTierId?: string;
  }
): void {
  const localMatch = findLocalQuoteByToken(token);
  if (!localMatch) return;
  try {
    const arr = JSON.parse(localStorage.getItem(localMatch.storageKey) || '[]');
    const updatedArr = arr.map((q: any) =>
      q?.shareToken === token
        ? {
            ...q,
            ...(patch.status ? { status: patch.status } : {}),
            ...(patch.approvedAt ? { approvedAt: patch.approvedAt } : {}),
            ...(patch.approvedByName ? { approvedByName: patch.approvedByName } : {}),
            ...(patch.customerSignatureUrl !== undefined ? { customerSignatureUrl: patch.customerSignatureUrl } : {}),
            ...(patch.sitePhotos !== undefined ? { sitePhotos: patch.sitePhotos } : {}),
            ...(patch.selectedPackageTierId !== undefined ? { selectedPackageTierId: patch.selectedPackageTierId } : {}),
          }
        : q
    );
    localStorage.setItem(localMatch.storageKey, JSON.stringify(updatedArr));
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export const PublicQuoteView: React.FC<PublicQuoteViewProps> = ({
  token,
  onExitPortal,
  initialQuote,
}) => {
  const [loading, setLoading] = useState(!initialQuote);
  const [quote, setQuote] = useState<any | null>(initialQuote || null);
  const [approverName, setApproverName] = useState(initialQuote?.approvedByName || '');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(
    initialQuote?.customerSignatureUrl || null
  );
  const [sitePhotos, setSitePhotos] = useState<QuotationSitePhoto[]>(
    Array.isArray(initialQuote?.sitePhotos)
      ? initialQuote.sitePhotos.slice(0, MAX_QUOTE_SITE_PHOTOS)
      : []
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(
    initialQuote?.status === 'confirmed' || initialQuote?.status === 'invoiced'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTierId, setSelectedTierId] = useState<string | undefined>(
    initialQuote?.selectedPackageTierId || initialQuote?.selected_package_tier_id
  );
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialQuote) return;
    let active = true;
    (async () => {
      setLoading(true);
      const data = isSupabaseConfigured ? await dbFetchPublicQuoteByToken(token) : null;
      if (!active) return;
      if (data) {
        setQuote(data);
        setSitePhotos(Array.isArray(data.sitePhotos) ? data.sitePhotos.slice(0, MAX_QUOTE_SITE_PHOTOS) : []);
        if (data.approvedByName) setApproverName(data.approvedByName);
        if (data.customerSignatureUrl) setSignatureDataUrl(data.customerSignatureUrl);
        setApprovedSuccess(data.status === 'confirmed' || data.status === 'invoiced');
      } else {
        const localMatch = findLocalQuoteByToken(token);
        if (localMatch) {
          setQuote(localMatch.quote);
          setSitePhotos(
            Array.isArray(localMatch.quote.sitePhotos)
              ? localMatch.quote.sitePhotos.slice(0, MAX_QUOTE_SITE_PHOTOS)
              : []
          );
          if (localMatch.quote.approvedByName) setApproverName(localMatch.quote.approvedByName);
          if (localMatch.quote.customerSignatureUrl) setSignatureDataUrl(localMatch.quote.customerSignatureUrl);
          setApprovedSuccess(localMatch.quote.status === 'confirmed' || localMatch.quote.status === 'invoiced');
        } else {
          setErrorMsg(
            isSupabaseConfigured
              ? 'This quotation link is invalid, expired, or not yet synced by the shop.'
              : 'Quotation link was not found in this browser (shareable customer links require online sign-in).'
          );
        }
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSitePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || !quote) return;

    const remainingSlots = MAX_QUOTE_SITE_PHOTOS - sitePhotos.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum ${MAX_QUOTE_SITE_PHOTOS} site-reference photos allowed per quotation.`);
      return;
    }

    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const uploaded: QuotationSitePhoto[] = [];
      for (const file of files.slice(0, remainingSlots)) {
        const { photo } = await uploadOrEncodeQuotationSitePhoto({
          file,
          quoteId: quote.id || token,
        });
        uploaded.push(photo);
      }
      const nextPhotos = [...sitePhotos, ...uploaded].slice(0, MAX_QUOTE_SITE_PHOTOS);
      setSitePhotos(nextPhotos);
      setQuote((prev: any) => (prev ? { ...prev, sitePhotos: nextPhotos } : prev));
      persistLocalPortalPatch(token, { sitePhotos: nextPhotos });

      if (!quote.isLocalPreview && isSupabaseConfigured) {
        await dbAttachPublicQuotePhotosByToken(token, nextPhotos);
      }
    } catch {
      setErrorMsg('Could not process this photo. Please try a smaller image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    const nextPhotos = sitePhotos.filter((p) => p.id !== photoId);
    setSitePhotos(nextPhotos);
    setQuote((prev: any) => (prev ? { ...prev, sitePhotos: nextPhotos } : prev));
    persistLocalPortalPatch(token, { sitePhotos: nextPhotos });
    if (!quote?.isLocalPreview && isSupabaseConfigured) {
      await dbAttachPublicQuotePhotosByToken(token, nextPhotos);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    setErrorMsg(null);
    const cleanApprover = approverName.trim() || quote?.customer?.name || 'Customer';

    let finalSignatureUrl = signatureDataUrl;
    if (signatureDataUrl) {
      const sigResult = await uploadOrEncodeSignatureDataUrl({
        dataUrl: signatureDataUrl,
        quoteId: quote?.id || token,
      });
      finalSignatureUrl = sigResult.url;
    }

    if (quote?.isLocalPreview || !isSupabaseConfigured) {
      const approvedAt = quote?.approvedAt || new Date().toISOString();
      const nextStatus = quote?.status === 'invoiced' ? 'invoiced' : 'confirmed';
      persistLocalPortalPatch(token, {
        status: nextStatus,
        approvedAt,
        approvedByName: cleanApprover,
        customerSignatureUrl: finalSignatureUrl || undefined,
        sitePhotos,
        selectedPackageTierId: selectedTierId,
      });
      setApproving(false);
      setApprovedSuccess(true);
      setQuote((prev: any) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              approvedAt,
              approvedByName: cleanApprover,
              customerSignatureUrl: finalSignatureUrl || prev.customerSignatureUrl,
              sitePhotos,
            }
          : prev
      );
      return;
    }

    const res = await dbApprovePublicQuoteByToken(token, cleanApprover, finalSignatureUrl, sitePhotos);
    setApproving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not confirm approval.');
      return;
    }
    const approvedAt = res.approvedAt || new Date().toISOString();
    setApprovedSuccess(true);
    setQuote((prev: any) =>
      prev
        ? {
            ...prev,
            status: res.status || 'confirmed',
            approvedAt,
            approvedByName: res.approvedByName || cleanApprover,
            customerSignatureUrl: res.customerSignatureUrl || finalSignatureUrl || prev.customerSignatureUrl,
            sitePhotos: res.sitePhotos || sitePhotos,
          }
        : prev
    );
  };

  const handlePrintApprovedPdf = () => {
    if (!quote) return;
    const normalizedItems = (Array.isArray(quote.items) ? quote.items : []).map((it: any, idx: number) => ({
      id: it.id || `item-${idx}`,
      itemNumber: it.item_number ?? it.itemNumber ?? idx + 1,
      name: it.name || 'uPVC Unit',
      locationTag: it.location_tag || it.locationTag || '',
      typologyId: it.typology_id || it.typologyId || '2track-sliding-win',
      category: it.category || 'windows',
      unit: it.unit || 'in',
      rawWidth: Number(it.raw_width ?? it.rawWidth ?? it.width_inches ?? it.widthInInches ?? 48),
      rawHeight: Number(it.raw_height ?? it.rawHeight ?? it.height_inches ?? it.heightInInches ?? 48),
      widthInInches: Number(it.width_inches ?? it.widthInInches ?? 48),
      heightInInches: Number(it.height_inches ?? it.heightInInches ?? 48),
      quantity: Number(it.quantity ?? 1),
      areaPerUnitSqFt: Number(it.area_per_unit_sqft ?? it.areaPerUnitSqFt ?? 0),
      totalAreaSqFt: Number(it.total_area_sqft ?? it.totalAreaSqFt ?? 0),
      glassPackage: it.glass_package || it.glassPackage || '5mm Clear Float (Toughened)',
      profileBrand: it.profile_brand || it.profileBrand || 'Kommerling White',
      colorFoil: it.color_foil || it.colorFoil || 'white',
      accessories: it.accessories || {
        heavyDutyRollers: true,
        crescentLock: true,
        mosquitoMesh: false,
        siteFitting: true,
        steelReinforcement: true,
        georgianBars: false,
        exhaustFanCutout: false,
      },
      ratePerSqFt: Number(it.rate_per_sqft ?? it.ratePerSqFt ?? 0),
      fittingCostPerSqFt: Number(it.fitting_cost_per_sqft ?? it.fittingCostPerSqFt ?? 40),
      itemTotal: Number(it.item_total ?? it.itemTotal ?? 0),
      trackCount: Number(it.track_count ?? it.trackCount ?? 2),
      panelCount: Number(it.panel_count ?? it.panelCount ?? 2),
      openingDirection: it.opening_direction || it.openingDirection || 'slide-left',
      profileSeries: it.profile_series || it.profileSeries || '60mm',
      reinforcementThickness: it.reinforcement_thickness || it.reinforcementThickness || '1.5mm GI',
    }));

    const html = generateQuotationPrintHtml(
      quote.quoteNumber,
      quote.date,
      quote.validUntil,
      quote.customer || { id: 'portal-cust', name: 'Customer', mobile: '', address: '', city: '' },
      normalizedItems,
      quote.businessProfile || {},
      Array.isArray(quote.extraCharges) ? quote.extraCharges : [],
      'architectural',
      {
        template: 'architectural',
        showCadDiagrams: true,
        showBankDetails: true,
        showTerms: true,
        dimensionUnit: 'in-mm',
        gstRate: quote.gstRate ?? 18,
        approvedAt: quote.approvedAt,
        approvedByName: quote.approvedByName,
        customerSignatureUrl: quote.customerSignatureUrl || signatureDataUrl || undefined,
        sitePhotos,
      },
      quote.notes
    );
    const filename = buildDocumentFilename(
      quote.customer?.companyName || quote.customer?.name,
      quote.quoteNumber
    );
    printDocument(html, filename);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>Loading Quotation Portal...</span>
        </div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">Quotation Not Available</h2>
          <p className="text-xs text-slate-600">{errorMsg}</p>
          {onExitPortal && (
            <button
              type="button"
              onClick={onExitPortal}
              className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Return to App
            </button>
          )}
        </div>
      </div>
    );
  }

  const profile = quote.businessProfile || {};
  const customer = quote.customer || {};
  const items = Array.isArray(quote.items) ? quote.items : [];
  const activeSignature = quote.customerSignatureUrl || signatureDataUrl;

  const rawAddress = (customer.address || '').trim();
  const rawCity = (customer.city || '').trim();
  const formattedCustomerLocation =
    rawAddress && rawCity
      ? rawAddress.toLowerCase().includes(rawCity.toLowerCase())
        ? rawAddress
        : `${rawAddress}, ${rawCity}`
      : rawAddress || rawCity;

  const shopAddressLine = [profile.address, profile.city]
    .filter(Boolean)
    .join(', ')
    .trim();

  const itemsTotalSum = items.reduce(
    (sum: number, it: any) => sum + (Number(it.item_total ?? it.itemTotal) || 0),
    0
  );
  const grandTotalNum = Number(quote.grandTotal || 0);
  const extraChargesList = Array.isArray(quote.extraCharges) ? quote.extraCharges : [];
  const extraChargesSum = extraChargesList.reduce(
    (sum: number, c: any) => sum + (Number(c.amount) || 0),
    0
  );

  return (
    <div className="min-h-screen bg-slate-100/90 py-4 sm:py-8 px-3 sm:px-5">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
        {/* Clean Light Architectural Proposal Header */}
        <div className="p-5 sm:p-6 bg-white border-b border-slate-200 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {onExitPortal && (
                <button
                  type="button"
                  onClick={onExitPortal}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to App</span>
                </button>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  approvedSuccess
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>
                  {approvedSuccess ? 'Approved & Signed' : 'Customer Quotation Portal'} • Rev{' '}
                  {quote.revisionNumber || 1}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs tabular-nums">
              <span className="font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                {quote.quoteNumber}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                {profile.shopName || 'uPVC Fabrication Quotation'}
              </h1>
              {(shopAddressLine || profile.gstin) && (
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {shopAddressLine}
                  {shopAddressLine && profile.gstin ? ' • ' : ''}
                  {profile.gstin ? `GSTIN: ${profile.gstin}` : ''}
                </p>
              )}
            </div>

            <div className="text-xs text-slate-500 tabular-nums sm:text-right shrink-0">
              <span>Date: <strong className="text-slate-800 font-semibold">{quote.date}</strong></span>
              {quote.validUntil ? (
                <span>
                  {' '}• Valid Until:{' '}
                  <strong className="text-slate-800 font-semibold">{quote.validUntil}</strong>
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5 text-xs">
          {errorMsg && (
            <ErrorAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />
          )}

          {/* Client & Grand Total Summary Card */}
          <div className="p-4 rounded-xl bg-slate-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">
                Prepared For
              </div>
              <div className="font-bold text-base text-slate-900">
                {customer.companyName || customer.name}
              </div>
              {formattedCustomerLocation && (
                <div className="text-xs text-slate-600">{formattedCustomerLocation}</div>
              )}
              {(customer.mobile || customer.gstin) && (
                <div className="text-[11px] text-slate-500 tabular-nums pt-0.5">
                  {customer.mobile ? `Phone: ${customer.mobile}` : ''}
                  {customer.mobile && customer.gstin ? ' • ' : ''}
                  {customer.gstin ? `GSTIN: ${customer.gstin}` : ''}
                </div>
              )}
            </div>

            <div className="sm:text-right shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-200/80 tabular-nums">
              <div className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
                Grand Total (Incl. GST)
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-0.5">
                {formatINR(grandTotalNum)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {items.length} {items.length === 1 ? 'Item' : 'Items'} • Total Area:{' '}
                {Number(quote.totalAreaSqFt || 0).toFixed(2)} Sq.Ft
              </div>
            </div>
          </div>

          {/* Itemized Specifications */}
          <div className="space-y-3">
            <h3 className="font-bold text-sm text-slate-900">
              Itemized Specifications
            </h3>

            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-white overflow-hidden">
              {items.map((it: any, idx: number) => {
                const wIn = Number(it.width_inches ?? it.widthInInches ?? 48);
                const hIn = Number(it.height_inches ?? it.heightInInches ?? 48);
                const areaPerUnit = Number(it.area_per_unit_sqft ?? it.areaPerUnitSqFt ?? 0);
                const totalArea = Number(it.total_area_sqft ?? it.totalAreaSqFt ?? 0);
                const qty = Number(it.quantity ?? 1);
                const itemTotal = Number(it.item_total ?? it.itemTotal ?? 0);
                const locationTag = (it.location_tag || it.locationTag || '').trim();
                const showLocationChip =
                  Boolean(locationTag) &&
                  locationTag.toLowerCase() !== (it.name || '').trim().toLowerCase();
                const itemTypeId = it.typology_id || it.typologyId || '2track-sliding-win';
                const isSliding =
                  itemTypeId.includes('sliding') && itemTypeId !== 'combination-win';
                const trackCount = Number(it.track_count ?? it.trackCount ?? 2);
                const panelCount = Number(it.panel_count ?? it.panelCount ?? 2);

                return (
                  <div
                    key={it.id || idx}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4"
                  >
                    {/* Self-contained Elevation Thumbnail (prevents SVG bounding overflow) */}
                    <ElevationDiagram
                      className="w-full sm:w-36 h-28 sm:h-28 shrink-0 overflow-hidden [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full"
                      item={{
                        ...it,
                        typologyId: itemTypeId,
                        widthInInches: wIn,
                        heightInInches: hIn,
                        areaPerUnitSqFt: areaPerUnit,
                        totalAreaSqFt: totalArea,
                        colorFoil: it.color_foil || it.colorFoil || 'white',
                        trackCount,
                        panelCount,
                        sashTypes: it.sash_types || it.sashTypes,
                        sashDirections: it.sash_directions || it.sashDirections,
                        openingDirection:
                          it.opening_direction || it.openingDirection || 'slide-left',
                        accessories: it.accessories || {},
                      }}
                    />

                    {/* Technical Specifications */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums text-[11px] font-bold text-slate-400">
                          #{idx + 1}
                        </span>
                        <span className="font-bold text-slate-900 text-sm">{it.name}</span>
                        {showLocationChip && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-medium">
                            {locationTag}
                          </span>
                        )}
                      </div>

                      <div className="text-slate-600 tabular-nums text-xs">
                        Size:{' '}
                        <strong className="font-semibold text-slate-800">
                          {wIn}&quot; × {hIn}&quot;
                        </strong>{' '}
                        • Qty: <strong className="font-semibold text-slate-800">{qty}</strong> • Area:{' '}
                        <strong className="font-semibold text-slate-800">
                          {totalArea.toFixed(2)} Sq.Ft
                        </strong>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 pt-0.5">
                        <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-600">
                          {it.profile_brand || it.profileBrand}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-600">
                          {it.glass_package || it.glassPackage}
                        </span>
                        {isSliding && (
                          <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-600 tabular-nums">
                            {trackCount}T • {panelCount}S
                          </span>
                        )}
                        {it.accessories?.mosquitoMesh && (
                          <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-600">
                            SS304 Mesh
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Line Item Amount */}
                    <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0 text-right tabular-nums">
                      <span className="text-[11px] text-slate-400 sm:hidden">Line Total</span>
                      <div className="font-bold text-base text-slate-900">
                        {formatINR(itemTotal)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Transparent Subtotal & GST Reconciliation Footer */}
              <div className="px-4 py-3 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-slate-600 font-medium">
                  Items Subtotal: <strong className="text-slate-900">{formatINR(itemsTotalSum)}</strong>
                  {extraChargesSum > 0
                    ? ` + Extra Charges: ${formatINR(extraChargesSum)}`
                    : ''}
                  {grandTotalNum > itemsTotalSum + extraChargesSum
                    ? ` + GST & Round-off: ${formatINR(
                        grandTotalNum - itemsTotalSum - extraChargesSum
                      )}`
                    : ''}
                </span>
                <span className="font-bold text-slate-900">
                  Total Payable: {formatINR(grandTotalNum)}
                </span>
              </div>
            </div>
          </div>

          {/* Package Comparison Options (if present) */}
          {(() => {
            const tiers: any[] = Array.isArray(quote.packageTiers)
              ? quote.packageTiers
              : Array.isArray(quote.package_tiers)
              ? quote.package_tiers
              : [];
            if (tiers.length === 0) return null;
            return (
              <div className="space-y-2.5">
                <h3 className="font-bold text-sm text-slate-900">
                  Compare &amp; Choose Your Preferred Package
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {tiers.map((tier: any) => {
                    const isPicked = selectedTierId === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => {
                          setSelectedTierId(tier.id);
                          persistLocalPortalPatch(token, {
                            ...(quote.status ? { status: quote.status } : {}),
                            selectedPackageTierId: tier.id,
                          });
                        }}
                        className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          isPicked
                            ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20'
                            : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs text-slate-900">{tier.label}</span>
                          {isPicked && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white">
                              Selected
                            </span>
                          )}
                        </div>
                        {tier.description && (
                          <p className="text-[11px] text-slate-500 mt-1 leading-snug">{tier.description}</p>
                        )}
                        <div className="mt-2.5 text-lg font-extrabold font-mono text-emerald-700">
                          {formatINR(Number(tier.grandTotal) || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Incl. GST ({formatINR(Number(tier.gstAmount) || 0)})
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Site Reference Photos (Up to 3) */}
          <div className="p-4 rounded-xl bg-slate-50/90 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-blue-600" />
                  <span>Site Reference Photos ({sitePhotos.length}/{MAX_QUOTE_SITE_PHOTOS})</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Attach up to {MAX_QUOTE_SITE_PHOTOS} opening or wall photos for site verification.
                </p>
              </div>
              {sitePhotos.length < MAX_QUOTE_SITE_PHOTOS && (
                <>
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 font-semibold text-xs cursor-pointer disabled:opacity-60 shadow-2xs"
                  >
                    {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 text-blue-600" />}
                    <span>{uploadingPhoto ? 'Compressing...' : 'Add Site Photo'}</span>
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleSitePhotoChange}
                  />
                </>
              )}
            </div>

            {sitePhotos.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {sitePhotos.map((photo, idx) => (
                  <div key={photo.id || idx} className="relative rounded-xl border border-slate-200/80 bg-white p-2 shadow-2xs">
                    <img
                      src={photo.url}
                      alt={photo.caption || `Site Reference ${idx + 1}`}
                      className="w-full h-36 object-cover rounded-lg"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-700 truncate">
                        {photo.caption || `Site Photo #${idx + 1}`}
                      </span>
                      {!approvedSuccess && (
                        <button
                          type="button"
                          onClick={() => void handleRemovePhoto(photo.id)}
                          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Remove photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-3 text-center text-[11px] text-slate-500">
                No site reference photos attached yet.
              </div>
            )}
          </div>

          {approvedSuccess ? (
            <div className="p-4 sm:p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">Quotation Approved &amp; Digitally Signed</div>
                    <div className="text-xs text-emerald-900 mt-0.5">
                      Confirmed by <strong>{quote.approvedByName || approverName || 'Customer'}</strong>
                      {quote.approvedAt ? ` on ${new Date(quote.approvedAt).toLocaleString('en-IN')}` : ''}.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handlePrintApprovedPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save Approved PDF</span>
                </button>
              </div>
              {activeSignature && (
                <div className="pt-2 border-t border-emerald-200/80">
                  <div className="text-[10px] font-bold uppercase text-emerald-800 mb-1">Customer Signature</div>
                  <img
                    src={activeSignature}
                    alt="Customer Signature"
                    className="h-16 max-w-[220px] object-contain bg-white rounded-lg border border-emerald-200 p-1.5"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 sm:p-5 rounded-xl bg-blue-50/75 border border-blue-200/80 space-y-4">
              <div>
                <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Customer E-Signature &amp; Order Approval</span>
                </div>
                <p className="text-slate-600 mt-0.5">
                  Sign below on screen, attach site photos if needed, and confirm fabrication.
                </p>
              </div>

              <SignaturePadCanvas value={signatureDataUrl} onChange={setSignatureDataUrl} disabled={approving} />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <input
                  type="text"
                  placeholder="Your Full Name (Signatory)"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 flex-1 min-w-[200px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => void handleApprove()}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer shadow-xs"
                >
                  {approving ? 'Confirming & Saving...' : 'Sign & Approve Quote'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
