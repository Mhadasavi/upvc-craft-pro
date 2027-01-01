import React, { useState, useEffect } from 'react';
import {
  BusinessProfile,
  EWayBillPartMode,
  EWayBillSubSupplyType,
  EWayBillTransportMode,
  EWayBillVehicleType,
  Invoice,
  InvoiceSettings,
} from '../../types';
import { dateStringToIso, formatINR, isoToDisplayDate } from '../../utils/calculations';
import { isValidEWayBillNumber } from '../../utils/gstLookup';
import {
  downloadNicEwayBillJson,
  generateEwayBillSlipHtml,
  generateEwayBillViaGsp,
  reconcileEwayBillOperation,
  validateEwayBillReadiness,
} from '../../utils/ewayBillService';
import { printDocument } from '../../utils/printDocument';
import { useBodyScrollLock } from '../../utils/backNavigation';
import {
  X,
  Truck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  ExternalLink,
  ShieldCheck,
  Send,
  Printer,
} from 'lucide-react';

interface GenerateEWayBillModalProps {
  isOpen: boolean;
  orgId?: string;
  invoice: Invoice;
  businessProfile: BusinessProfile;
  invoiceSettings?: InvoiceSettings;
  onClose: () => void;
  onSaveInvoice: (updated: Invoice) => void;
}

export const GenerateEWayBillModal: React.FC<GenerateEWayBillModalProps> = ({
  isOpen,
  orgId,
  invoice,
  businessProfile,
  invoiceSettings,
  onClose,
  onSaveInvoice,
}) => {
  const gstRate = invoiceSettings?.defaultGstRate ?? 18;
  const defaultHsn = (invoiceSettings?.hsnCode || '39252000').trim();
  const defaultDistance = invoiceSettings?.ewayGsp?.defaultDistanceKm || 25;
  useBodyScrollLock(isOpen);

  const [toPinCode, setToPinCode] = useState(invoice.customer.shippingPinCode || '');
  const [distanceKm, setDistanceKm] = useState<number>(
    invoice.eWayBillDistanceKm || defaultDistance
  );
  const [transportMode, setTransportMode] = useState<EWayBillTransportMode>(
    invoice.transportMode || 'Road'
  );
  const [vehicleType, setVehicleType] = useState<EWayBillVehicleType>(
    invoice.vehicleType || 'Regular'
  );
  const [vehicleNumber, setVehicleNumber] = useState(invoice.vehicleNumber || '');
  const [transporterId, setTransporterId] = useState(invoice.transporterId || '');
  const [transporterName, setTransporterName] = useState(invoice.transporterName || '');
  const [transDocNo, setTransDocNo] = useState(invoice.transDocNo || '');
  const [transDocDate, setTransDocDate] = useState(invoice.transDocDate || invoice.date);
  const [partMode, setPartMode] = useState<EWayBillPartMode>(invoice.eWayBillPartMode || 'combined');
  const [subSupplyType, setSubSupplyType] = useState<EWayBillSubSupplyType>(
    invoice.eWayBillSubSupplyType || 'supply'
  );
  const [shipToGstin, setShipToGstin] = useState(
    invoice.shipToGstin || invoice.customer.shippingGstin || invoice.customer.gstin || ''
  );
  const [deliveryDate, setDeliveryDate] = useState(invoice.deliveryDate || '');
  const [manualEbn, setManualEbn] = useState(invoice.eWayBillNumber || '');

  const [isCallingApi, setIsCallingApi] = useState(false);
  const [uncertainOpId, setUncertainOpId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info' | 'warning';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setToPinCode(invoice.customer.shippingPinCode || '');
    setDistanceKm(invoice.eWayBillDistanceKm || defaultDistance);
    setTransportMode(invoice.transportMode || 'Road');
    setVehicleType(invoice.vehicleType || 'Regular');
    setVehicleNumber(invoice.vehicleNumber || '');
    setTransporterId(invoice.transporterId || '');
    setTransporterName(invoice.transporterName || '');
    setTransDocNo(invoice.transDocNo || '');
    setTransDocDate(invoice.transDocDate || invoice.date);
    setPartMode(invoice.eWayBillPartMode || 'combined');
    setSubSupplyType(invoice.eWayBillSubSupplyType || 'supply');
    setShipToGstin(invoice.shipToGstin || invoice.customer.shippingGstin || invoice.customer.gstin || '');
    setDeliveryDate(invoice.deliveryDate || '');
    setManualEbn(invoice.eWayBillNumber || '');
    setStatusMessage(null);
  }, [isOpen, invoice, defaultDistance]);

  if (!isOpen) return null;

  const buildUpdatedInvoice = (overrides?: Partial<Invoice>): Invoice => ({
    ...invoice,
    vehicleNumber: vehicleNumber.trim().toUpperCase() || undefined,
    eWayBillNumber: (overrides?.eWayBillNumber ?? manualEbn.trim()) || undefined,
    eWayBillDate: overrides?.eWayBillDate ?? invoice.eWayBillDate,
    eWayBillValidUpto: overrides?.eWayBillValidUpto ?? invoice.eWayBillValidUpto,
    eWayBillDistanceKm: Number(distanceKm) || defaultDistance,
    transportMode,
    vehicleType,
    eWayBillPartMode: partMode,
    eWayBillSubSupplyType: subSupplyType,
    shipToGstin: shipToGstin.trim().toUpperCase() || undefined,
    deliveryDate: deliveryDate.trim() || undefined,
    transporterId: transporterId.trim().toUpperCase() || undefined,
    transporterName: transporterName.trim() || undefined,
    transDocNo: transDocNo.trim() || undefined,
    transDocDate: transDocDate.trim() || undefined,
    customer: {
      ...invoice.customer,
      shippingPinCode: toPinCode.replace(/\D/g, '').slice(0, 6) || undefined,
      shippingGstin: shipToGstin.trim().toUpperCase() || undefined,
    },
  });

  const draftInvoice = buildUpdatedInvoice();
  const readiness = validateEwayBillReadiness(draftInvoice, businessProfile);

  const handleGenerateLiveApi = async () => {
    if (isCallingApi) return;
    if (!readiness.valid) {
      setStatusMessage({
        type: 'error',
        text: readiness.errors.join(' '),
      });
      return;
    }

    setIsCallingApi(true);
    setStatusMessage(null);

    try {
      const result = await generateEwayBillViaGsp({
        orgId,
        invoice: draftInvoice,
        profile: businessProfile,
        gspConfig: invoiceSettings?.ewayGsp,
        gstRate,
        defaultHsn,
      });

      if (result.success && result.ewayBillNo) {
        setUncertainOpId(null);
        setManualEbn(result.ewayBillNo);
        const saved = buildUpdatedInvoice({
          eWayBillNumber: result.ewayBillNo,
          eWayBillDate: result.ewayBillDate,
          eWayBillValidUpto: result.validUpto,
        });
        onSaveInvoice(saved);
        setStatusMessage({
          type: 'success',
          text: `${result.message}${result.validUpto ? ` Valid up to: ${result.validUpto}` : ''}`,
        });
      } else if (result.status === 'outcome_unknown' && result.operationId) {
        setUncertainOpId(result.operationId);
        setStatusMessage({
          type: 'warning',
          text: result.message,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: result.message,
        });
      }
    } finally {
      setIsCallingApi(false);
    }
  };

  const handleDownloadJson = () => {
    downloadNicEwayBillJson(draftInvoice, businessProfile, { gstRate, defaultHsn });
    onSaveInvoice(draftInvoice);
    setStatusMessage({
      type: 'info',
      text: `Downloaded NIC E-Way Bill JSON for ${invoice.invoiceNumber}. Upload it on ewaybillgst.gov.in and paste the generated 12-digit EBN below.`,
    });
  };

  const handleSaveManual = () => {
    const clean = manualEbn.trim();
    if (clean && !isValidEWayBillNumber(clean)) {
      setStatusMessage({
        type: 'error',
        text: 'E-Way Bill Number must be an exact 12-digit numeric code.',
      });
      return;
    }
    const saved = buildUpdatedInvoice({
      eWayBillNumber: clean || undefined,
      eWayBillDate:
        clean && !invoice.eWayBillDate
          ? new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          : invoice.eWayBillDate,
    });
    onSaveInvoice(saved);
    onClose();
  };

  const handlePrintSlip = () => {
    const html = generateEwayBillSlipHtml(draftInvoice, businessProfile, { gstRate, defaultHsn });
    printDocument(html, `EWB_Slip_${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.html`);
  };

  const providerLabel =
    invoiceSettings?.ewayGsp?.provider === 'cleartax'
      ? 'ClearTax GSP'
      : invoiceSettings?.ewayGsp?.provider === 'mastersindia'
      ? 'Masters India GSP'
      : invoiceSettings?.ewayGsp?.provider === 'custom'
      ? 'Custom GSP Proxy'
      : 'Sandbox GSP';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/70 backdrop-blur-xs overflow-hidden overscroll-contain animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col my-auto max-h-[92dvh]">
        {/* Header */}
        <div className="p-4 sm:px-6 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">Generate GST E-Way Bill (CGST Rule 138)</h3>
                <span className="font-mono text-[11px] bg-blue-600/30 text-blue-200 px-2 py-0.5 rounded border border-blue-400/30">
                  {invoice.invoiceNumber}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                {invoice.customer.companyName || invoice.customer.name} • {formatINR(invoice.totalAmount)} •{' '}
                {providerLabel} ({invoiceSettings?.ewayGsp?.environment || 'sandbox'})
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            type="button"
            aria-label="Close E-Way Bill modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Part-A / Part-B Flow + Sub-Supply Type + Warnings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Generation Scope</label>
              <select
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-900 bg-white"
                value={partMode}
                onChange={(e) => setPartMode(e.target.value as EWayBillPartMode)}
              >
                <option value="combined">Combined (Part-A + Part-B Vehicle)</option>
                <option value="part_a">Part-A Slip Only (Transporter fills Part-B)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Sub-Supply Reason</label>
              <select
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-900 bg-white"
                value={subSupplyType}
                onChange={(e) => setSubSupplyType(e.target.value as EWayBillSubSupplyType)}
              >
                <option value="supply">1 - Regular Supply (Sale)</option>
                <option value="job_work">4 - Job Work</option>
                <option value="skd_ckd">9 - SKD / CKD / Lots</option>
                <option value="own_use">5 - For Own Use</option>
                <option value="export">3 - Export</option>
                <option value="others">8 - Others</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Ship-To GSTIN (2026 Rule)</label>
              <input
                type="text"
                maxLength={15}
                placeholder="URP or 15-char GSTIN"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 bg-white"
                value={shipToGstin}
                onChange={(e) => setShipToGstin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
              />
            </div>
          </div>

          {readiness.warnings.length > 0 && (
            <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-[11px] font-medium">
              {readiness.warnings.map((w, idx) => (
                <div key={idx}>⚠️ {w}</div>
              ))}
            </div>
          )}

          {/* Dispatch Readiness Checklist */}
          <div
            className={`p-3 rounded-xl border flex flex-col gap-1.5 ${
              readiness.valid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              {readiness.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>All NIC E-Way Bill dispatch parameters ready</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Complete the fields below before live generation:</span>
                </>
              )}
            </div>
            {!readiness.valid && (
              <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                {readiness.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Dispatch Parameters Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                From PIN (Supplier)
              </label>
              <div className="h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 flex items-center font-mono font-bold text-slate-700">
                {businessProfile.pinCode || 'Missing in Settings'}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Delivery To PIN <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit site PIN"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={toPinCode}
                onChange={(e) => setToPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Approx. Distance (km) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                max="4000"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={distanceKm || ''}
                onChange={(e) => setDistanceKm(parseInt(e.target.value, 10) || 0)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Transport Mode</label>
              <select
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-900 bg-white"
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value as EWayBillTransportMode)}
              >
                <option value="Road">1 - Road</option>
                <option value="Rail">2 - Rail</option>
                <option value="Air">3 - Air</option>
                <option value="Ship">4 - Ship</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Vehicle Type</label>
              <select
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-900 bg-white"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as EWayBillVehicleType)}
              >
                <option value="Regular">Regular</option>
                <option value="Over Dimensional Cargo">ODC (Over Dimensional)</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                Vehicle No. {transportMode === 'Road' && <span className="text-red-500">*</span>}
              </label>
              <input
                type="text"
                placeholder="UP16 AB 1234"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold uppercase text-slate-900 bg-white"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Transporter GSTIN / ID</label>
              <input
                type="text"
                maxLength={15}
                placeholder="Optional 15-char"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 bg-white"
                value={transporterId}
                onChange={(e) => setTransporterId(e.target.value.toUpperCase())}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Transporter Name</label>
              <input
                type="text"
                placeholder="Logistics / Agency"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-slate-900 bg-white"
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">LR / GR / Doc No.</label>
              <input
                type="text"
                placeholder="Optional LR No."
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                value={transDocNo}
                onChange={(e) => setTransDocNo(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Delivery Date</label>
              <input
                type="date"
                className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                value={deliveryDate ? dateStringToIso(deliveryDate) : ''}
                onChange={(e) => setDeliveryDate(isoToDisplayDate(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Trans. Doc Date</label>
              <input
                type="text"
                placeholder="DD MMM YYYY"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                value={transDocDate}
                onChange={(e) => setTransDocDate(e.target.value)}
              />
            </div>
          </div>

          {/* Live / Manual 12-Digit EBN */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1">
              <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Assigned 12-Digit E-Way Bill No.</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                placeholder="Populates automatically via GSP API or paste 12-digit EBN"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white"
                value={manualEbn}
                onChange={(e) => setManualEbn(e.target.value.replace(/\D/g, '').slice(0, 12))}
              />
              {invoice.eWayBillValidUpto && (
                <span className="text-[10.5px] font-mono text-emerald-700 block mt-1">
                  Generated: {invoice.eWayBillDate} • Valid Upto: {invoice.eWayBillValidUpto}
                </span>
              )}
            </div>

            <a
              href="https://ewaybillgst.gov.in/"
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-[11px] flex items-center gap-1.5 shrink-0"
            >
              <span>NIC EWB Portal</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium space-y-2 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : statusMessage.type === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : statusMessage.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <div>{statusMessage.text}</div>
              {uncertainOpId && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-200">
                  <button
                    type="button"
                    onClick={async () => {
                      const clean = manualEbn.trim();
                      if (!isValidEWayBillNumber(clean)) {
                        setStatusMessage({
                          type: 'error',
                          text: 'Enter the 12-digit E-Way Bill No. confirmed on NIC Portal above before marking succeeded.',
                        });
                        return;
                      }
                      const res = await reconcileEwayBillOperation({
                        orgId,
                        invoiceId: invoice.id,
                        operationId: uncertainOpId,
                        resolvedStatus: 'succeeded',
                        ewayBillNo: clean,
                      });
                      if (res.ok) {
                        setUncertainOpId(null);
                        onSaveInvoice(buildUpdatedInvoice({ eWayBillNumber: clean }));
                        setStatusMessage({ type: 'success', text: res.message });
                      } else {
                        setStatusMessage({ type: 'error', text: res.message });
                      }
                    }}
                    className="h-7 px-2.5 rounded-md bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Reconcile with 12-digit EBN
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await reconcileEwayBillOperation({
                        orgId,
                        invoiceId: invoice.id,
                        operationId: uncertainOpId,
                        resolvedStatus: 'failed',
                      });
                      if (res.ok) {
                        setUncertainOpId(null);
                        setStatusMessage({ type: 'info', text: res.message });
                      } else {
                        setStatusMessage({ type: 'error', text: res.message });
                      }
                    }}
                    className="h-7 px-2.5 rounded-md bg-white border border-amber-400 text-amber-900 font-bold text-[11px] cursor-pointer"
                  >
                    Confirm Not Generated on Portal (Allow Retry)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

          {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="h-9 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>NIC JSON</span>
            </button>
            <button
              type="button"
              onClick={handlePrintSlip}
              className="h-9 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-amber-600" />
              <span>View / Print EWB Slip</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveManual}
              className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              Save Dispatch Details
            </button>

            <button
              type="button"
              onClick={handleGenerateLiveApi}
              disabled={isCallingApi}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              {isCallingApi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isCallingApi ? 'Calling GSP API...' : 'Generate Live E-Way Bill (API)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
