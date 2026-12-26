export interface MobileValidationResult {
  valid: boolean;
  digits: string;
  error: string | null;
}

/**
 * Extracts normalized 10-digit Indian mobile digits when +91 or leading 0 prefixes are present.
 */
export function extractIndianMobileDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Enforces a space-free, digit-only 10-digit Indian mobile input.
 * - Blocks spaces, hyphens, '+' and alphabetic characters while typing.
 * - Still lets users paste formatted numbers like '+91   8802435439' or '08802435439'
 *   and immediately normalizes them down to the 10 local mobile digits ('8802435439').
 */
export function sanitizePhoneInput(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  if (digits.length >= 11 && digits.startsWith('0')) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

/**
 * Validates that a mobile number is an exact 10-digit Indian mobile number (starting with 6-9).
 * Accepts formatted strings like '+91 98765 43210' or '09876543210' on legacy records.
 */
export function validateIndianMobile(raw: string): MobileValidationResult {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      digits: '',
      error: 'Please enter a 10-digit mobile number.',
    };
  }
  if (/[A-Za-z]/.test(trimmed)) {
    return {
      valid: false,
      digits: '',
      error: 'Mobile number must contain digits only (no letters).',
    };
  }

  const digits = extractIndianMobileDigits(trimmed);
  if (digits.length !== 10) {
    return {
      valid: false,
      digits,
      error: `Enter a valid 10-digit mobile number (${digits.length}/10 digits).`,
    };
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      digits,
      error: '10-digit Indian mobile number must start with 6, 7, 8, or 9.',
    };
  }
  return {
    valid: true,
    digits,
    error: null,
  };
}
