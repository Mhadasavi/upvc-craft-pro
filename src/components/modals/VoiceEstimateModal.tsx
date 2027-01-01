import React, { useEffect, useRef, useState } from 'react';
import { ModalShell } from '../common/ModalShell';
import { ErrorAlert } from '../common/ErrorAlert';
import { extractEstimateFromVoice } from '../../services/geminiVoiceService';
import type { OcrExtractedRow } from '../../services/geminiOcrService';
import { canUseAiEstimate, getLocalAiUsageThisMonth } from '../../utils/subscription';
import type { SubscriptionTier } from '../../types';
import { Mic, MicOff, Loader2, Sparkles, Plus, CheckCircle2 } from 'lucide-react';

interface VoiceEstimateModalProps {
  isOpen: boolean;
  onClose: () => void;
  orgId?: string;
  subscriptionTier?: SubscriptionTier;
  onConfirmRows: (rows: OcrExtractedRow[]) => void;
}

export const VoiceEstimateModal: React.FC<VoiceEstimateModalProps> = ({
  isOpen,
  onClose,
  orgId,
  subscriptionTier,
  onConfirmRows,
}) => {
  const [speechLang, setSpeechLang] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [rows, setRows] = useState<OcrExtractedRow[]>([]);
  const [source, setSource] = useState<'cloud_ai' | 'offline_parser' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usedCount, setUsedCount] = useState(() => getLocalAiUsageThisMonth(orgId));
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (isOpen) {
      setUsedCount(getLocalAiUsageThisMonth(orgId));
      setErrorMsg(null);
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
    }
  }, [isOpen, orgId]);

  const quota = canUseAiEstimate(subscriptionTier, usedCount);

  const toggleListening = () => {
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const win = typeof window !== 'undefined' ? (window as any) : null;
    const SpeechRec = win?.SpeechRecognition || win?.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Live microphone dictation is not supported in this browser. Type or paste the spoken estimate below.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = speechLang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += `${event.results[i][0]?.transcript || ''} `;
        }
        setTranscript(combined.trim());
      };
      rec.onerror = () => {
        setIsListening(false);
        setErrorMsg('Could not capture voice audio. Check mic permission or type the estimate below.');
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      setErrorMsg(null);
    } catch {
      setIsListening(false);
      setErrorMsg('Could not start microphone. Type or paste the estimate below.');
    }
  };

  const handleParse = async () => {
    if (!transcript.trim()) {
      setErrorMsg('Speak or enter an estimate description first.');
      return;
    }
    setExtracting(true);
    setErrorMsg(null);
    try {
      const res = await extractEstimateFromVoice({
        transcript,
        language: speechLang,
        orgId,
        subscriptionTier,
      });
      setUsedCount(getLocalAiUsageThisMonth(orgId));
      if (res.error && res.items.length === 0) {
        setErrorMsg(res.error);
      } else {
        setRows(res.items);
        setSource(res.source);
      }
    } finally {
      setExtracting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Voice-to-Estimate (Hindi / English / Hinglish)"
      maxWidthClass="max-w-2xl"
    >
      <div className="p-4 sm:p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSpeechLang('hi-IN')}
              className={`h-7 px-2.5 rounded-lg font-bold cursor-pointer ${
                speechLang === 'hi-IN' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              हिंदी / Hinglish
            </button>
            <button
              type="button"
              onClick={() => setSpeechLang('en-IN')}
              className={`h-7 px-2.5 rounded-lg font-bold cursor-pointer ${
                speechLang === 'en-IN' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              English (IN)
            </button>
          </div>
          <span
            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
              quota.allowed ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            AI Quota: {quota.usedThisMonth} / {quota.limit} this month
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleListening}
              className={`h-10 px-4 rounded-xl font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
                isListening
                  ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{isListening ? 'Stop Listening' : 'Start Mic Dictation'}</span>
            </button>
            <button
              type="button"
              disabled={extracting || !transcript.trim()}
              onClick={handleParse}
              className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>Parse Line Items</span>
            </button>
          </div>

          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder='Example: "do 2 track sliding 48 by 60 inches living room, ek casement 36 by 48 bedroom, teen ventilator 2 by 2 feet bath"'
            className="w-full p-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {errorMsg && <ErrorAlert message={errorMsg} />}

        {rows.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Detected {rows.length} Item(s)
              </span>
              <span className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                {source === 'cloud_ai' ? 'Cloud AI' : 'Offline Smart Parser'}
              </span>
            </div>
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                    <th className="py-2 px-2.5">Typology</th>
                    <th className="py-2 px-2.5">Tag</th>
                    <th className="py-2 px-2.5">Size</th>
                    <th className="py-2 px-2.5 text-center">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={`${r.typology}-${idx}`}>
                      <td className="py-2 px-2.5 font-bold text-slate-900">{r.typology}</td>
                      <td className="py-2 px-2.5 text-slate-600">{r.locationTag || '-'}</td>
                      <td className="py-2 px-2.5 font-mono">{r.width} × {r.height} {r.unit}</td>
                      <td className="py-2 px-2.5 text-center font-mono font-bold">{r.qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onConfirmRows(rows);
                  setRows([]);
                  setTranscript('');
                  onClose();
                }}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add {rows.length} Item(s) to Quote</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
