import React, { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  extractItemsFromDataUrlViaEdge,
  extractItemsFromPhotoViaEdge,
  OcrDocumentKind,
  OcrExtractedRow,
  OcrMeasurementUnit,
} from '../../services/geminiOcrService';
import { pickGalleryPhotoDataUrl, takePhotoDataUrl } from '../../utils/nativeMedia';
import { useLanguage } from '../../context/LanguageContext';
import { ModalShell } from '../common/ModalShell';
import { ErrorAlert } from '../common/ErrorAlert';
import {
  Camera,
  Check,
  CheckSquare,
  Loader2,
  Sparkles,
  Square,
  Upload,
  AlertCircle,
  Plus,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';

interface EditableOcrRow extends OcrExtractedRow {
  selected: boolean;
}

interface OcrImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentKind: OcrDocumentKind;
  orgId?: string;
  hideRates?: boolean;
  onConfirmRows: (rows: OcrExtractedRow[]) => void;
}

export const OcrImportModal: React.FC<OcrImportModalProps> = ({
  isOpen,
  onClose,
  documentKind,
  orgId,
  hideRates = false,
  onConfirmRows,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableOcrRow[]>([]);

  if (!isOpen) return null;

  const isRateCard = documentKind === 'rate_card';

  const runExtractionResult = (res: Awaited<ReturnType<typeof extractItemsFromPhotoViaEdge>>) => {
    setIsExtracting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not extract items from image.');
      return;
    }
    if (res.items.length === 0) {
      setErrorMsg('No structured rows were recognized. You can add rows manually below or try a clearer photo.');
    }
    setRows(res.items.map((item) => ({ ...item, selected: true })));
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setRows([]);
    try {
      const reader = new FileReader();
      reader.onload = () => setPreviewUrl(String(reader.result || ''));
      reader.readAsDataURL(file);
    } catch {}

    setIsExtracting(true);
    const res = await extractItemsFromPhotoViaEdge({
      file,
      documentKind,
      orgId,
    });
    runExtractionResult(res);
  };

  const handleTakePhotoClick = async () => {
    if (Capacitor.isNativePlatform()) {
      const dataUrl = await takePhotoDataUrl();
      if (!dataUrl) return;
      setErrorMsg(null);
      setRows([]);
      setPreviewUrl(dataUrl);
      setIsExtracting(true);
      const res = await extractItemsFromDataUrlViaEdge({
        dataUrl,
        documentKind,
        orgId,
      });
      runExtractionResult(res);
      return;
    }
    cameraInputRef.current?.click();
  };

  const handleChooseGalleryClick = async () => {
    if (Capacitor.isNativePlatform()) {
      const dataUrl = await pickGalleryPhotoDataUrl();
      if (!dataUrl) return;
      setErrorMsg(null);
      setRows([]);
      setPreviewUrl(dataUrl);
      setIsExtracting(true);
      const res = await extractItemsFromDataUrlViaEdge({
        dataUrl,
        documentKind,
        orgId,
      });
      runExtractionResult(res);
      return;
    }
    fileInputRef.current?.click();
  };

  const updateRow = <K extends keyof EditableOcrRow>(idx: number, key: K, val: EditableOcrRow[K]) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  };

  const handleAddBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        selected: true,
        typology: isRateCard ? '2-Track Sliding Window' : '2-Track Sliding Window',
        width: isRateCard ? 0 : 48,
        height: isRateCard ? 0 : 60,
        unit: isRateCard ? 'ft' : 'in',
        qty: 1,
        rate: isRateCard ? 420 : 0,
      },
    ]);
  };

  const handleConfirm = () => {
    const confirmed = rows
      .filter((r) => r.selected && r.typology.trim())
      .map(({ selected: _sel, ...rest }) => rest);
    if (confirmed.length === 0) return;
    onConfirmRows(confirmed);
    onClose();
  };

  const selectedCount = rows.filter((r) => r.selected).length;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isHi ? 'फोटो माप और रेट कार्ड स्कैनर' : 'Photo Measurement & Rate Card Importer'}
      maxWidthClass="max-w-4xl"
      headerClassName="bg-gradient-to-r from-indigo-900 to-blue-900 text-white"
      bodyClassName="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1"
      icon={
        <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
          <Sparkles className="w-5 h-5 text-amber-300" />
        </div>
      }
      title={
        isRateCard
          ? isHi
            ? 'प्रिंटेड रेट कार्ड स्कैन करें'
            : 'AI Scan Printed Rate Card'
          : isHi
          ? 'माप शीट / फोटो स्कैन करें'
          : 'AI Scan Measurement Sheet / Photo'
      }
      subtitle={
        isHi
          ? 'सहेजने से पहले निकाली गई पंक्तियाँ जांचें और संपादित करें'
          : 'Review & edit extracted rows before saving'
      }
      footer={
        <div className="w-full flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 font-mono">
            {isHi
              ? `${selectedCount} पंक्तियाँ चुनी गईं`
              : `${selectedCount} row${selectedCount === 1 ? '' : 's'} selected`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleConfirm}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {isRateCard
                  ? isHi
                    ? 'पुष्ट दरें लागू करें'
                    : 'Apply Confirmed Rates'
                  : isHi
                  ? 'कोटेशन में जोड़ें'
                  : 'Import to Quotation'}
              </span>
            </button>
          </div>
        </div>
      }
    >
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={isHi ? 'स्कैन किए गए दस्तावेज़ का पूर्वावलोकन' : 'Scanned document preview'}
                  className="w-14 h-14 object-cover rounded-lg border border-slate-300 shrink-0"
                />
              )}
              <div>
                <div className="font-bold text-slate-900">
                  {isRateCard
                    ? isHi
                      ? 'अपने प्रिंटेड रेट कार्ड की फोटो खींचें या अपलोड करें'
                      : 'Upload or capture a photo of your printed rate card'
                    : isHi
                    ? 'हाथ से लिखी खिड़की/दरवाज़ा माप शीट की फोटो खींचें या अपलोड करें'
                    : 'Upload or capture a photo of a handwritten window measurement sheet'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => void handleTakePhotoClick()}
                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>
                  {isExtracting
                    ? isHi
                      ? 'स्कैन हो रहा है...'
                      : 'Scanning...'
                    : isHi
                    ? 'फोटो लें'
                    : 'Take Photo'}
                </span>
              </button>
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => void handleChooseGalleryClick()}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
                <span>{isHi ? 'गैलरी' : 'Gallery'}</span>
              </button>
              <button
                type="button"
                onClick={handleAddBlankRow}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHi ? 'पंक्ति जोड़ें' : 'Add Row'}</span>
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFilePicked}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFilePicked}
              />
            </div>
          </div>

          {errorMsg && <ErrorAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />}

          {rows.length > 0 ? (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[10.5px] font-bold uppercase text-slate-600">
                    <th className="p-2.5 text-center w-10">{isHi ? 'चुनें' : 'Use'}</th>
                    <th className="p-2.5">{isHi ? 'प्रकार / उत्पाद का नाम' : 'Typology / Product Name'}</th>
                    {!isRateCard && <th className="p-2.5 w-20">{isHi ? 'चौड़ाई' : 'Width'}</th>}
                    {!isRateCard && <th className="p-2.5 w-20">{isHi ? 'ऊँचाई' : 'Height'}</th>}
                    <th className="p-2.5 w-24">{isHi ? 'इकाई' : 'Unit'}</th>
                    {!isRateCard && <th className="p-2.5 w-16">{isHi ? 'मात्रा' : 'Qty'}</th>}
                    {!hideRates && <th className="p-2.5 w-24">{isHi ? 'दर (₹)' : 'Rate (₹)'}</th>}
                    <th className="p-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, idx) => (
                    <tr key={idx} className={row.selected ? 'bg-white' : 'bg-slate-50 opacity-60'}>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => updateRow(idx, 'selected', !row.selected)}
                          className="text-blue-600 cursor-pointer"
                          aria-label={`Toggle row ${idx + 1}`}
                        >
                          {row.selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                        </button>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={row.typology}
                          onChange={(e) => updateRow(idx, 'typology', e.target.value)}
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-slate-900 font-semibold"
                        />
                      </td>
                      {!isRateCard && (
                        <td className="p-2">
                          <input
                            type="number"
                            inputMode="decimal"
                            value={row.width}
                            onChange={(e) => updateRow(idx, 'width', Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 font-mono text-slate-900"
                          />
                        </td>
                      )}
                      {!isRateCard && (
                        <td className="p-2">
                          <input
                            type="number"
                            inputMode="decimal"
                            value={row.height}
                            onChange={(e) => updateRow(idx, 'height', Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 font-mono text-slate-900"
                          />
                        </td>
                      )}
                      <td className="p-2">
                        <select
                          value={row.unit}
                          onChange={(e) => updateRow(idx, 'unit', e.target.value as OcrMeasurementUnit)}
                          className="w-full h-8 px-1.5 rounded-lg border border-slate-200 bg-white text-slate-900 font-semibold"
                        >
                          <option value="in">in</option>
                          <option value="in-soot">in+soot</option>
                          <option value="soot">soot</option>
                          <option value="mm">mm</option>
                          <option value="cm">cm</option>
                          <option value="ft">ft</option>
                        </select>
                      </td>
                      {!isRateCard && (
                        <td className="p-2">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={row.qty}
                            onChange={(e) => updateRow(idx, 'qty', Math.max(1, parseInt(e.target.value, 10) || 1))}
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 font-mono text-slate-900"
                          />
                        </td>
                      )}
                      {!hideRates && (
                        <td className="p-2">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            value={row.rate}
                            onChange={(e) => updateRow(idx, 'rate', Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 font-mono text-slate-900"
                          />
                        </td>
                      )}
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 rounded-xl border-2 border-dashed border-slate-200 text-center text-slate-500 space-y-2">
              <Upload className="w-7 h-7 mx-auto text-slate-400" />
              <div className="font-semibold text-slate-700">
                {isHi ? 'अभी कोई आइटम नहीं निकाला गया' : 'No items extracted yet'}
              </div>
              <p className="text-[11px]">
                {isHi ? (
                  <>
                    शीट स्कैन करने के लिए ऊपर <strong>फोटो लें</strong> या <strong>गैलरी</strong> पर टैप करें, या स्वयं दर्ज करने के लिए{' '}
                    <strong>पंक्ति जोड़ें</strong> पर क्लिक करें।
                  </>
                ) : (
                  <>
                    Tap <strong>Take Photo</strong> or <strong>Gallery</strong> above to scan a sheet, or click{' '}
                    <strong>Add Row</strong> to enter rows manually.
                  </>
                )}
              </p>
            </div>
          )}
    </ModalShell>
  );
};
