import { Customer } from '../types';
import { extractIndianMobileDigits } from './phoneValidation';

export type DuplicateMatchReason = 'gstin' | 'name_and_mobile' | 'mobile';

export interface DuplicateCustomerMatch {
  customer: Customer;
  reason: DuplicateMatchReason;
  isExact: boolean;
  message: string;
}

export interface CustomerDuplicateCandidate {
  name?: string;
  mobile?: string;
  gstin?: string;
}

/**
 * Checks whether a candidate customer matches an existing customer in the organization.
 *
 * Rules:
 * - Same Name alone is allowed (different people often share names).
 * - Same 15-char GSTIN is treated as an exact duplicate legal/tax entity (`isExact: true`).
 * - Same trimmed Name (case-insensitive) + same 10-digit Mobile is treated as an exact duplicate (`isExact: true`).
 * - Same 10-digit Mobile with a different Name triggers a soft warning (`isExact: false`), since contractors
 *   or family members may intentionally share a phone number.
 */
export function findDuplicateCustomer(
  customers: Customer[],
  candidate: CustomerDuplicateCandidate,
  excludeCustomerId?: string
): DuplicateCustomerMatch | null {
  const cleanName = (candidate.name || '').trim().toLowerCase();
  const digits = extractIndianMobileDigits(candidate.mobile || '');
  const cleanGstin = (candidate.gstin || '').trim().toUpperCase();

  if (cleanGstin.length === 15) {
    const gstinMatch = customers.find(
      (c) =>
        c.id !== excludeCustomerId &&
        (c.gstin || '').trim().toUpperCase() === cleanGstin
    );
    if (gstinMatch) {
      return {
        customer: gstinMatch,
        reason: 'gstin',
        isExact: true,
        message: `GSTIN ${cleanGstin} is already registered to "${gstinMatch.name}"${
          gstinMatch.companyName ? ` (${gstinMatch.companyName})` : ''
        }. Use the existing customer record (with multiple delivery sites if needed) instead of creating a duplicate.`,
      };
    }
  }

  if (digits.length === 10 && cleanName) {
    const exactNameMobile = customers.find(
      (c) =>
        c.id !== excludeCustomerId &&
        c.name.trim().toLowerCase() === cleanName &&
        extractIndianMobileDigits(c.mobile) === digits
    );
    if (exactNameMobile) {
      return {
        customer: exactNameMobile,
        reason: 'name_and_mobile',
        isExact: true,
        message: `"${exactNameMobile.name}" with mobile ${digits} already exists in your customer records.`,
      };
    }
  }

  if (digits.length === 10) {
    const mobileMatch = customers.find(
      (c) =>
        c.id !== excludeCustomerId &&
        extractIndianMobileDigits(c.mobile) === digits
    );
    if (mobileMatch) {
      return {
        customer: mobileMatch,
        reason: 'mobile',
        isExact: false,
        message: `Mobile ${digits} is already linked to "${mobileMatch.name}"${
          mobileMatch.companyName ? ` (${mobileMatch.companyName})` : ''
        }. Creating another customer with the same phone can mix quotes and due balances.`,
      };
    }
  }

  return null;
}
