import { CrmLead, LEAD_STAGES, LeadStage } from '../types';

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isLeadFollowUpDue(lead: CrmLead, referenceDateIso: string = todayIsoDate()): boolean {
  if (lead.stage === 'Won' || lead.stage === 'Lost') return false;
  if (lead.stage === 'Follow-Up Due') return true;
  const due = (lead.nextFollowUpDate || '').trim();
  if (!due) return false;
  return due <= referenceDateIso;
}

export function getLeadStageCounts(leads: CrmLead[]): Record<LeadStage, number> {
  const counts = Object.fromEntries(LEAD_STAGES.map((stage) => [stage, 0])) as Record<LeadStage, number>;
  for (const lead of leads) {
    if (lead.stage in counts) {
      counts[lead.stage] += 1;
    }
  }
  return counts;
}

export function normalizeIndianWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Generates a bilingual Hindi/English WhatsApp follow-up reminder message for a CRM lead.
 */
export function buildLeadWhatsAppReminderMessage(
  lead: CrmLead,
  shopName: string = 'uPVC Craft Pro',
  language: 'en' | 'hi' = 'en'
): string {
  const safeShop = (shopName || 'uPVC Craft Pro').trim();
  const areaPart = lead.siteArea ? ` (${lead.siteArea})` : '';
  const sqFtPart = lead.estimatedSqFt > 0 ? ` — approx. ${lead.estimatedSqFt} Sq.Ft` : '';

  if (language === 'hi') {
    const hiSqFt = lead.estimatedSqFt > 0 ? ` (लगभग ${lead.estimatedSqFt} Sq.Ft)` : '';
    const hiArea = lead.siteArea ? `${lead.siteArea} साइट` : 'साइट';
    return (
      `नमस्ते ${lead.customerName} जी,\n\n` +
      `${safeShop} से आपके ${hiArea} के uPVC खिड़की/दरवाज़े प्रोजेक्ट${hiSqFt} के बारे में फॉलो-अप रिमाइंडर।\n` +
      `वर्तमान स्टेज: ${lead.stage}\n\n` +
      `कृपया बताएं कि साइट विज़िट या कोटेशन फाइनल करने के लिए कौन-सा समय सही रहेगा?\n` +
      `धन्यवाद — ${safeShop}`
    );
  }

  return (
    `Hello ${lead.customerName},\n\n` +
    `Follow-up reminder from ${safeShop} for your uPVC windows & doors enquiry${areaPart}${sqFtPart} (${lead.stage}).\n\n` +
    `नमस्ते ${lead.customerName} जी, आपके ${lead.siteArea || 'साइट'} के uPVC कोटेशन/माप के लिए रिमाइंडर।\n\n` +
    `Please let us know a convenient time to take site measurements or finalize your quotation.\n` +
    `Thank you — ${safeShop}`
  );
}

export function buildLeadWhatsAppUrl(
  lead: CrmLead,
  shopName: string = 'uPVC Craft Pro',
  language: 'en' | 'hi' = 'en'
): string {
  const phone = normalizeIndianWhatsAppPhone(lead.phone);
  const text = encodeURIComponent(buildLeadWhatsAppReminderMessage(lead, shopName, language));
  return phone.length >= 10 ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
