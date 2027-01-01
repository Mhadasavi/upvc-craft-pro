import type { BusinessProfile, Customer, QuotationItem } from '../types';
import { formatINR } from './calculations';

/**
 * Builds a pre-filled `mailto:` URL for corporate/builder quotation dispatch
 * without requiring server SMTP secrets. Works offline and on Capacitor Android.
 */
export function buildQuotationMailtoUrl(params: {
  quoteNumber: string;
  date: string;
  validUntil: string;
  customer: Customer;
  items: QuotationItem[];
  profile: BusinessProfile;
  grandTotal: number;
}): string {
  const { quoteNumber, date, validUntil, customer, items, profile, grandTotal } = params;
  const to = (customer.email || '').trim();
  const subject = `Quotation ${quoteNumber} from ${profile.shopName || 'uPVC Craft Pro'}`;
  const itemLines = (items || []).map(
    (it, i) =>
      `${i + 1}. ${it.name}${it.locationTag ? ` [${it.locationTag}]` : ''} — ${it.widthInInches}"×${it.heightInInches}" × ${it.quantity} (${it.totalAreaSqFt} sq.ft) = ${formatINR(it.subtotal + it.gstAmount)}`
  );
  const body = [
    `Dear ${customer.companyName || customer.name},`,
    '',
    `Please find our quotation summary below:`,
    `Quote No: ${quoteNumber}`,
    `Date: ${date} | Valid Until: ${validUntil}`,
    '',
    ...itemLines,
    '',
    `Grand Total (Incl. GST): ${formatINR(grandTotal)}`,
    '',
    `Regards,`,
    `${profile.ownerName || ''}`,
    `${profile.shopName || ''}`,
    `${profile.mobile ? `Phone: ${profile.mobile}` : ''}`,
    `${profile.gstin ? `GSTIN: ${profile.gstin}` : ''}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
