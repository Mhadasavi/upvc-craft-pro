import React, { useEffect, useState } from 'react';
import { computeQuotationTotals, formatINR } from '../../utils/calculations';
import { dbApprovePublicQuoteByToken, dbFetchPublicQuoteByToken } from '../../services/supabaseService';
import { isSupabaseConfigured } from '../../utils/supabaseClient';
import { ElevationDiagram } from '../../utils/elevationSvg';
import { CheckCircle2, FileText, Loader2, ShieldCheck, AlertCircle } from 'lucide-react';

interface PublicQuoteViewProps {
  token: string;
  onExitPortal?: () => void;
}

function findLocalQuoteByToken(token: string): { quote: any; storageKey: string } | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('upvc_quotations_v1')) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) continue;
      const hit = arr.find((q: any) => q?.shareToken === token);
      if (hit) {
        let profile: any = {};
        const suffix = k.slice('upvc_quotations_v1'.length);
        const profRaw = localStorage.getItem(`upvc_business_profile_v1${suffix}`) || localStorage.getItem('upvc_business_profile_v1');
        if (profRaw) {
          try {
            profile = JSON.parse(profRaw);
          } catch {}
        }
        const snap = computeQuotationTotals(hit, profile, 18);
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

export const PublicQuoteView: React.FC<PublicQuoteViewProps> = ({ token, onExitPortal }) => {
  const [loading, setLoading] = useState(true);
  const [quote, setQuote] = useState<any | null>(null);
  const [approverName, setApproverName] = useState('');
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const data = isSupabaseConfigured ? await dbFetchPublicQuoteByToken(token) : null;
      if (!active) return;
      if (data) {
        setQuote(data);
        setApprovedSuccess(data.status === 'confirmed' || data.status === 'invoiced');
      } else {
        const localMatch = findLocalQuoteByToken(token);
        if (localMatch) {
          setQuote(localMatch.quote);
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

  const handleApprove = async () => {
    setApproving(true);
    setErrorMsg(null);
    if (quote?.isLocalPreview || !isSupabaseConfigured) {
      const localMatch = findLocalQuoteByToken(token);
      if (localMatch) {
        try {
          const arr = JSON.parse(localStorage.getItem(localMatch.storageKey) || '[]');
          const updatedArr = arr.map((q: any) =>
            q?.shareToken === token
              ? {
                  ...q,
                  status: q.status === 'invoiced' ? 'invoiced' : 'confirmed',
                  approvedAt: q.approvedAt || new Date().toISOString(),
                  approvedByName: approverName.trim() || 'Customer',
                }
              : q
          );
          localStorage.setItem(localMatch.storageKey, JSON.stringify(updatedArr));
        } catch {}
      }
      setApproving(false);
      setApprovedSuccess(true);
      setQuote((prev: any) => (prev ? { ...prev, status: 'confirmed' } : prev));
      return;
    }
    const res = await dbApprovePublicQuoteByToken(token, approverName.trim() || 'Customer');
    setApproving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not confirm approval.');
      return;
    }
    setApprovedSuccess(true);
    setQuote((prev: any) => (prev ? { ...prev, status: res.status || 'confirmed' } : prev));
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

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        <div className="p-6 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
          <div>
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

        <div className="p-6 space-y-6 text-xs">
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

          {approvedSuccess ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold text-sm">Quotation Approved &amp; Confirmed</div>
                <div>
                  Thank you! This order has been marked as <strong>Confirmed</strong> for fabrication scheduling.
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <div className="font-bold text-blue-950 text-sm flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>1-Click Customer Order Approval</span>
                </div>
                <p className="text-blue-800 mt-0.5">Confirm specifications and authorize workshop fabrication.</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Your Name"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-blue-300 bg-white text-slate-900"
                />
                <button
                  type="button"
                  disabled={approving}
                  onClick={handleApprove}
                  className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                >
                  {approving ? 'Confirming...' : '1-Click Approve Quote'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
