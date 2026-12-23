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
          }
        : q
    );
    localStorage.setItem(localMatch.storageKey, JSON.stringify(updatedArr));
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export const PublicQuoteView: React.FC<PublicQuoteViewProps> = ({ token, onExitPortal }) => {
  const [loading, setLoading] = useState(true);
  const [quote, setQuote] = useState<any | null>(null);
  const [approverName, setApproverName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [sitePhotos, setSitePhotos] = useState<QuotationSitePhoto[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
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
              ? 'Quotation link is invalid, expired, or has not been synced to Supabase Cloud yet.'
              : 'Quotation link not found in this browser (external customer sharing requires Supabase Cloud Auth).'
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
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to compress and attach site photo.');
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

  return (
    <div className="min-h-screen bg-slate-100 py-6 sm:py-8 px-3 sm:px-4">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        <div className="p-5 sm:p-6 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
          <div>
            {onExitPortal && (
              <button
                type="button"
                onClick={onExitPortal}
                className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to App</span>
              </button>
            )}
            <div className="text-xs font-bold text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              <span>Customer Quotation Approval Portal • Rev {quote.revisionNumber || 1}</span>
            </div>
            <h1 className="text-xl font-extrabold mt-1">{profile.shopName || 'uPVC Fabrication Quotation'}</h1>
            <p className="text-xs text-slate-300">
              {profile.address} {profile.city} {profile.gstin ? `• GSTIN: ${profile.gstin}` : ''}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono text-lg font-extrabold text-emerald-300">{quote.quoteNumber}</div>
            <div className="text-xs text-slate-300">
              Date: {quote.date} • Valid Until: {quote.validUntil}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-6 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-4">
            <div>
              <div className="font-bold text-slate-500 uppercase text-[10px]">Prepared For</div>
              <div className="font-bold text-sm text-slate-900">{customer.companyName || customer.name}</div>
              <div className="text-slate-600">{customer.address}, {customer.city}</div>
              {customer.gstin && <div className="font-mono text-slate-700 mt-0.5">GSTIN: {customer.gstin}</div>}
            </div>
            <div className="text-right">
              <div className="font-bold text-slate-500 uppercase text-[10px]">Grand Total (Incl. GST)</div>
              <div className="font-mono text-2xl font-extrabold text-blue-700">{formatINR(Number(quote.grandTotal || 0))}</div>
              <div className="text-[11px] text-slate-500">Total Area: {Number(quote.totalAreaSqFt || 0).toFixed(1)} Sq.Ft</div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-bold text-sm text-slate-900">Itemized Specifications &amp; Elevations ({items.length})</h3>
            {items.map((it: any, idx: number) => (
              <div key={it.id || idx} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-4">
                <div className="w-24 h-20 flex items-center justify-center bg-slate-50 rounded-lg border border-slate-200 p-1">
                  <ElevationDiagram item={{
                    ...it,
                    typologyId: it.typology_id || it.typologyId || '2track-sliding-win',
                    widthInInches: Number(it.width_inches ?? it.widthInInches ?? 48),
                    heightInInches: Number(it.height_inches ?? it.heightInInches ?? 48),
                    colorFoil: it.color_foil || it.colorFoil || 'white',
                    trackCount: Number(it.track_count ?? it.trackCount ?? 2),
                    panelCount: Number(it.panel_count ?? it.panelCount ?? 2),
                    openingDirection: it.opening_direction || it.openingDirection || 'slide-left',
                    accessories: it.accessories || {},
                  }} />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <div className="font-bold text-slate-900 text-sm">
                    {idx + 1}. {it.name} {it.location_tag || it.locationTag ? `(${it.location_tag || it.locationTag})` : ''}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Size: {it.width_inches ?? it.widthInInches}&quot; × {it.height_inches ?? it.heightInInches}&quot; • Qty: {it.quantity} • Area:{' '}
                    {it.total_area_sqft ?? it.totalAreaSqFt} Sq.Ft
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Profile: {it.profile_brand || it.profileBrand} • Glass: {it.glass_package || it.glassPackage}
                  </div>
                </div>
                <div className="text-right font-mono font-bold text-sm text-slate-900">
                  {formatINR(Number(it.item_total ?? it.itemTotal ?? 0))}
                </div>
              </div>
            ))}
          </div>

          {/* Site Reference Photos (Up to 3) */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-blue-600" />
                  <span>Site Reference Photos ({sitePhotos.length}/{MAX_QUOTE_SITE_PHOTOS})</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Attach up to {MAX_QUOTE_SITE_PHOTOS} opening / wall photos (compressed automatically before upload).
                </p>
              </div>
              {sitePhotos.length < MAX_QUOTE_SITE_PHOTOS && (
                <>
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer disabled:opacity-60"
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
                  <div key={photo.id || idx} className="relative rounded-xl border border-slate-200 bg-white p-2 shadow-2xs">
                    <img
                      src={photo.url}
                      alt={photo.caption || `Site Reference ${idx + 1}`}
                      className="w-full h-36 object-cover rounded-lg border border-slate-100"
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
            <div className="p-4 sm:p-5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 space-y-3">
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
            <div className="p-4 sm:p-5 rounded-xl bg-blue-50 border border-blue-200 space-y-4">
              <div>
                <div className="font-bold text-blue-950 text-sm flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>Customer E-Signature &amp; Order Approval</span>
                </div>
                <p className="text-blue-800 mt-0.5">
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
                  className="h-10 px-3 rounded-xl border border-blue-300 bg-white text-slate-900 flex-1 min-w-[200px]"
                />
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => void handleApprove()}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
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
