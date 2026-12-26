import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Languages, UserCheck } from 'lucide-react';
import { Customer } from '../../types';
import { DuplicateCustomerMatch } from '../../utils/customerDedup';
import { useLanguage } from '../../context/LanguageContext';
import { AppLanguage } from '../../utils/language';
import { translateErrorMessage } from '../../utils/errorTranslator';

interface DuplicateCustomerAlertProps {
  match: DuplicateCustomerMatch | null;
  onUseExisting?: (customer: Customer) => void;
  useExistingLabel?: string;
  sharedMobileConfirmed?: boolean;
  onConfirmSharedMobile?: () => void;
}

export const DuplicateCustomerAlert: React.FC<DuplicateCustomerAlertProps> = ({
  match,
  onUseExisting,
  useExistingLabel = 'Use Existing Customer',
  sharedMobileConfirmed = false,
  onConfirmSharedMobile,
}) => {
  const { language } = useLanguage();
  const [overrideLang, setOverrideLang] = useState<AppLanguage | null>(null);

  useEffect(() => {
    setOverrideLang(null);
  }, [match?.message, match?.customer?.id]);

  if (!match) return null;

  const isExact = match.isExact;
  const activeLang: AppLanguage = overrideLang ?? language;
  const nextToggleLang: AppLanguage = activeLang === 'hi' ? 'en' : 'hi';

  const heading =
    activeLang === 'hi'
      ? isExact
        ? match.reason === 'gstin'
          ? 'डुप्लिकेट GSTIN मिला'
          : 'यह ग्राहक पहले से पंजीकृत है'
        : 'मोबाइल नंबर पहले से दूसरे ग्राहक से जुड़ा है'
      : isExact
      ? match.reason === 'gstin'
        ? 'Duplicate GSTIN Detected'
        : 'Existing Customer Already Registered'
      : 'Mobile Number Already Linked to Another Customer';

  const bodyText = translateErrorMessage(match.message, activeLang);

  const resolvedUseLabel =
    activeLang === 'hi'
      ? useExistingLabel.toLowerCase().includes('open')
        ? 'मौजूदा ग्राहक खोलें'
        : 'मौजूदा ग्राहक चुनें'
      : useExistingLabel;

  return (
    <div
      role="alert"
      className={`rounded-xl border p-3 text-xs flex flex-col gap-2 ${
        isExact
          ? 'bg-red-50/90 border-red-300 text-red-950'
          : 'bg-amber-50/90 border-amber-300 text-amber-950'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isExact ? 'text-red-600' : 'text-amber-600'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="font-bold leading-snug">{heading}</div>
            <p className="text-[11px] mt-0.5 opacity-90 leading-relaxed">{bodyText}</p>
            <div className="mt-1.5 text-[11px] font-medium opacity-85">
              {activeLang === 'hi' ? 'मौजूदा रिकॉर्ड:' : 'Existing record:'}{' '}
              <span className="font-bold">{match.customer.name}</span>
              {match.customer.companyName ? ` (${match.customer.companyName})` : ''} •{' '}
              <span className="font-mono">{match.customer.mobile}</span>
              {match.customer.city ? ` • ${match.customer.city}` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOverrideLang(nextToggleLang)}
          title={
            nextToggleLang === 'hi'
              ? 'Translate warning to Hindi'
              : 'Show English warning'
          }
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 hover:bg-white border border-current/25 text-[10.5px] font-bold cursor-pointer shrink-0 shadow-2xs"
        >
          <Languages className="w-3 h-3 shrink-0" />
          <span>{nextToggleLang === 'hi' ? 'हिंदी' : 'EN'}</span>
        </button>
      </div>

      {(onUseExisting || (!isExact && onConfirmSharedMobile)) && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          {onUseExisting && (
            <button
              type="button"
              onClick={() => onUseExisting(match.customer)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold shadow-xs cursor-pointer transition-colors"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{resolvedUseLabel}</span>
            </button>
          )}

          {!isExact && onConfirmSharedMobile && (
            sharedMobileConfirmed ? (
              <span className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {activeLang === 'hi'
                    ? 'अलग ग्राहक के रूप में पुष्ट (एक ही नंबर)'
                    : 'Confirmed separate customer sharing this phone'}
                </span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onConfirmSharedMobile}
                className="inline-flex items-center h-8 px-3 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold cursor-pointer transition-colors"
              >
                {activeLang === 'hi' ? 'अलग रिकॉर्ड के रूप में सहेजें' : 'Save Separate Record Anyway'}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
};
