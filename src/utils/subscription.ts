import { Quotation, SubscriptionStatus, SubscriptionTier } from '../types';

export type SubscriptionFeature =
  | 'unlimited_quotes'
  | 'clean_pdf_footer'
  | 'workshop_optimizer'
  | 'rule55_challans'
  | 'ca_reports'
  | 'e_invoicing';

export interface SubscriptionPlanMeta {
  tier: SubscriptionTier;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  badge?: string;
  highlights: string[];
}

export const FREE_TIER_QUOTATION_MONTHLY_LIMIT = 10;
export const AI_ESTIMATE_MONTHLY_LIMITS: Record<SubscriptionTier, number> = {
  free: 5,
  starter: 20,
  pro: 100,
  business: 500,
};

export function getMonthlyAiLimit(tier: SubscriptionTier | undefined): number {
  return AI_ESTIMATE_MONTHLY_LIMITS[tier || 'business'];
}

export function canUseAiEstimate(
  tier: SubscriptionTier | undefined,
  usedThisMonth: number
): { allowed: boolean; usedThisMonth: number; limit: number; remaining: number } {
  const limit = getMonthlyAiLimit(tier);
  const safeUsed = Math.max(0, Math.floor(usedThisMonth || 0));
  return {
    allowed: safeUsed < limit,
    usedThisMonth: safeUsed,
    limit,
    remaining: Math.max(0, limit - safeUsed),
  };
}

function getAiUsageStorageKey(orgScope?: string): string {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `upvc_ai_usage_${ym}${orgScope ? `__${orgScope}` : ''}`;
}

export function getLocalAiUsageThisMonth(orgScope?: string): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(getAiUsageStorageKey(orgScope));
    return Math.max(0, parseInt(raw || '0', 10) || 0);
  } catch {
    return 0;
  }
}

export function incrementLocalAiUsage(orgScope?: string): number {
  const next = getLocalAiUsageThisMonth(orgScope) + 1;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getAiUsageStorageKey(orgScope), String(next));
    }
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export const FREE_TIER_PDF_FOOTER_NOTE =
  'Generated with uPVC Craft Pro (Free Plan) — Upgrade at Settings → Plan & Billing to remove this footer';

export const TIER_RANK: Record<SubscriptionTier, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  business: 3,
};

export const SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = [
  {
    tier: 'free',
    name: 'Free Trial / Micro',
    tagline: 'Try CAD quotes & CRM pipeline with small shops',
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    highlights: [
      'Up to 10 quotations / month',
      'Parametric CAD elevations & Soot units',
      'CRM Lead Pipeline & WhatsApp reminders',
      'Includes uPVC Craft Pro footer note on PDFs',
    ],
  },
  {
    tier: 'starter',
    name: 'Starter Shop',
    tagline: 'Unlimited quotes, invoices & branded PDFs',
    monthlyPriceInr: 799,
    annualPriceInr: 7990,
    highlights: [
      'Unlimited quotations & GST invoices',
      'Clean branded PDFs (no free-plan footer)',
      'Digital E-Signature & 3 site photos per quote',
      'Multi-invoice receipts & WhatsApp PDF sharing',
    ],
  },
  {
    tier: 'pro',
    name: 'Workshop Pro',
    tagline: 'Full shopfloor fabrication, cut-list & stock ERP',
    monthlyPriceInr: 1499,
    annualPriceInr: 14990,
    badge: 'MOST POPULAR',
    highlights: [
      'Everything in Starter Shop',
      'Workshop Job Cards & 8-stage tracker',
      '1D 6m Bar Nesting Optimizer & Scrap Saver',
      'Raw Material Stock & Service Warranty Tickets',
    ],
  },
  {
    tier: 'business',
    name: 'Business GST & CA',
    tagline: 'Complete GST compliance, Challans & CA exports',
    monthlyPriceInr: 2499,
    annualPriceInr: 24990,
    badge: 'FULL SUITE',
    highlights: [
      'Everything in Workshop Pro',
      'CGST Rule 55 Delivery Challans & Batch Billing',
      'CA Reports (GSTR-1/3B, HSN Table 12, Bank Reco)',
      'NIC E-Invoicing (IRN/QR) & E-Way Bill Proxy',
    ],
  },
];

const FEATURE_REQUIRED_TIER: Record<SubscriptionFeature, SubscriptionTier> = {
  unlimited_quotes: 'starter',
  clean_pdf_footer: 'starter',
  workshop_optimizer: 'pro',
  rule55_challans: 'business',
  ca_reports: 'business',
  e_invoicing: 'business',
};

export function requiredTierForFeature(feature: SubscriptionFeature): SubscriptionTier {
  return FEATURE_REQUIRED_TIER[feature];
}

export interface SubscriptionHealth {
  assignedTier: SubscriptionTier;
  effectiveTier: SubscriptionTier;
  status: SubscriptionStatus;
  expiresAt?: string;
  formattedExpiry?: string;
  isExpired: boolean;
  isCancelled: boolean;
  isPastDue: boolean;
  isTrialing: boolean;
  isExpiringSoon: boolean;
  daysRemaining: number | null;
  isSuperAdminBypass: boolean;
  isLocalPreview: boolean;
  noticeLevel: 'none' | 'info' | 'warning' | 'danger';
  badgeLabel: string;
  noticeTitle: string | null;
  noticeMessage: string | null;
}

const EXPIRING_SOON_DAYS = 7;

export function formatSubscriptionDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return undefined;
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function tierDisplayName(tier: SubscriptionTier): string {
  switch (tier) {
    case 'starter':
      return 'Starter';
    case 'pro':
      return 'Workshop Pro';
    case 'business':
      return 'Business';
    default:
      return 'Free';
  }
}

/**
 * Single source of truth for effective subscription tier:
 * - In cloud mode, DB `organizations.subscription_tier` ALWAYS wins over client `appSettings`
 *   so shops cannot self-upgrade via localStorage.
 * - Super Admin accounts automatically unlock `business` tier unless explicitly previewing a tier.
 * - Cancelled or expired plans gracefully fall back to `free` without deleting any data.
 */
export function resolveEffectiveSubscriptionTier(params: {
  userRole?: 'super_admin' | 'user';
  isLocalMode?: boolean;
  isDemoUser?: boolean;
  orgTier?: SubscriptionTier;
  orgStatus?: SubscriptionStatus;
  orgExpiresAt?: string;
  settingsTierOverride?: SubscriptionTier;
  now?: Date;
}): SubscriptionTier {
  return getSubscriptionHealth(params).effectiveTier;
}

/**
 * Computes full subscription health, expiry state, days remaining, and user-facing
 * notification copy so Admin Console, top banner, Sidebar, Settings, and Billing Modal
 * always agree 100%.
 */
export function getSubscriptionHealth(params: {
  userRole?: 'super_admin' | 'user';
  isLocalMode?: boolean;
  isDemoUser?: boolean;
  orgTier?: SubscriptionTier;
  orgStatus?: SubscriptionStatus;
  orgExpiresAt?: string;
  settingsTierOverride?: SubscriptionTier;
  now?: Date;
}): SubscriptionHealth {
  const {
    userRole,
    isLocalMode,
    isDemoUser,
    orgTier,
    orgStatus = 'active',
    orgExpiresAt,
    settingsTierOverride,
    now = new Date(),
  } = params;

  const assignedTier: SubscriptionTier = orgTier || 'free';
  const isLocalPreview = Boolean(isLocalMode || isDemoUser);
  const formattedExpiry = formatSubscriptionDate(orgExpiresAt);

  const expDate = orgExpiresAt ? new Date(orgExpiresAt) : null;
  const hasValidExpiry = Boolean(expDate && !Number.isNaN(expDate.getTime()));
  const diffMs = hasValidExpiry && expDate ? expDate.getTime() - now.getTime() : null;
  const isExpired = diffMs !== null && diffMs < 0;
  const daysRemaining =
    diffMs !== null ? (diffMs < 0 ? Math.floor(diffMs / 86400000) : Math.ceil(diffMs / 86400000)) : null;

  const isCancelled = orgStatus === 'cancelled';
  const isPastDue = orgStatus === 'past_due';
  const isTrialing = orgStatus === 'trialing';
  const isPaidAssigned = assignedTier !== 'free';
  const isExpiringSoon =
    Boolean(isPaidAssigned || isTrialing) &&
    !isExpired &&
    !isCancelled &&
    daysRemaining !== null &&
    daysRemaining >= 0 &&
    daysRemaining <= EXPIRING_SOON_DAYS;

  let effectiveTier: SubscriptionTier = assignedTier;
  let isSuperAdminBypass = false;

  if (isLocalPreview) {
    effectiveTier = settingsTierOverride || (userRole === 'super_admin' ? 'business' : orgTier || (isDemoUser ? 'business' : 'free'));
  } else if (userRole === 'super_admin') {
    if (settingsTierOverride) {
      effectiveTier = settingsTierOverride;
    } else {
      effectiveTier = 'business';
      isSuperAdminBypass = assignedTier !== 'business';
    }
  } else {
    if (isCancelled || isExpired) {
      effectiveTier = 'free';
    } else {
      effectiveTier = assignedTier;
    }
  }

  let noticeLevel: SubscriptionHealth['noticeLevel'] = 'none';
  let noticeTitle: string | null = null;
  let noticeMessage: string | null = null;
  let badgeLabel = tierDisplayName(effectiveTier);

  // Skip customer-facing expiry/lock banners only for Super Admin bypass in cloud
  if (!isSuperAdminBypass && !isLocalPreview) {
    if (isCancelled && isPaidAssigned) {
      noticeLevel = 'danger';
      badgeLabel = `${tierDisplayName(assignedTier)} (Cancelled → Free)`;
      noticeTitle = `${tierDisplayName(assignedTier)} plan cancelled`;
      noticeMessage =
        'Your subscription has been cancelled, so your account is currently on the Free plan (10 quotes/month). All your data is safe. Renew or contact support to reactivate.';
    } else if (isExpired && isPaidAssigned) {
      noticeLevel = 'danger';
      badgeLabel = `${tierDisplayName(assignedTier)} (Expired → Free)`;
      noticeTitle = `${tierDisplayName(assignedTier)} plan expired${formattedExpiry ? ` on ${formattedExpiry}` : ''}`;
      noticeMessage =
        'Your account has automatically moved to the Free plan (10 quotes/month, PDF footer note enabled). All your saved data is safe. Renew to unlock your features.';
    } else if (isPastDue) {
      noticeLevel = 'danger';
      badgeLabel = `${tierDisplayName(effectiveTier)} (Past Due)`;
      noticeTitle = `${tierDisplayName(assignedTier)} payment past due`;
      noticeMessage = `Your ${tierDisplayName(assignedTier)} plan payment is overdue. Please renew promptly to avoid falling back to the Free plan.`;
    } else if (isExpiringSoon && daysRemaining !== null) {
      noticeLevel = 'warning';
      badgeLabel = `${tierDisplayName(effectiveTier)} (${daysRemaining === 0 ? 'Expires Today' : `${daysRemaining}d left`})`;
      noticeTitle =
        daysRemaining === 0
          ? `${tierDisplayName(assignedTier)} ${isTrialing ? 'trial' : 'plan'} expires today`
          : `${tierDisplayName(assignedTier)} ${isTrialing ? 'trial' : 'plan'} expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
      noticeMessage = `Valid until ${formattedExpiry}. Renew before expiry to keep uninterrupted access to ${tierDisplayName(assignedTier)} features.`;
    } else if (isTrialing && formattedExpiry && isPaidAssigned) {
      noticeLevel = 'info';
      badgeLabel = `${tierDisplayName(effectiveTier)} (Trial)`;
      noticeTitle = `${tierDisplayName(assignedTier)} trial active`;
      noticeMessage = `Trial ends on ${formattedExpiry}${daysRemaining !== null ? ` (${daysRemaining} days left)` : ''}.`;
    }
  } else if (isLocalPreview && isExpired && isPaidAssigned) {
    noticeLevel = 'danger';
    badgeLabel = `${tierDisplayName(assignedTier)} (Expired)`;
    noticeTitle = `${tierDisplayName(assignedTier)} plan expired${formattedExpiry ? ` on ${formattedExpiry}` : ''}`;
    noticeMessage = 'This local account’s allotted plan has expired. Update it in Admin Console or preview another plan.';
  }

  return {
    assignedTier,
    effectiveTier,
    status: orgStatus,
    expiresAt: orgExpiresAt,
    formattedExpiry,
    isExpired,
    isCancelled,
    isPastDue,
    isTrialing,
    isExpiringSoon,
    daysRemaining,
    isSuperAdminBypass,
    isLocalPreview,
    noticeLevel,
    badgeLabel,
    noticeTitle,
    noticeMessage,
  };
}

export function canAccessFeature(
  tier: SubscriptionTier | undefined,
  feature: SubscriptionFeature
): boolean {
  const effective: SubscriptionTier = tier || 'business';
  return TIER_RANK[effective] >= TIER_RANK[FEATURE_REQUIRED_TIER[feature]];
}

function parseQuotationDate(q: Quotation): Date | null {
  if (q.createdAt) {
    const dt = new Date(q.createdAt);
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  if (q.date) {
    const dt = new Date(q.date);
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  return null;
}

export function countQuotationsInMonth(
  quotations: Quotation[],
  referenceDate: Date = new Date()
): number {
  const targetYear = referenceDate.getFullYear();
  const targetMonth = referenceDate.getMonth();
  return quotations.filter((q) => {
    const dt = parseQuotationDate(q);
    if (!dt) return false;
    return dt.getFullYear() === targetYear && dt.getMonth() === targetMonth;
  }).length;
}

export function canCreateQuotation(
  tier: SubscriptionTier | undefined,
  quotations: Quotation[],
  referenceDate: Date = new Date()
): { allowed: boolean; usedThisMonth: number; limit: number | null; remaining: number | null } {
  const effective: SubscriptionTier = tier || 'business';
  const usedThisMonth = countQuotationsInMonth(quotations, referenceDate);
  if (canAccessFeature(effective, 'unlimited_quotes')) {
    return { allowed: true, usedThisMonth, limit: null, remaining: null };
  }
  const remaining = Math.max(0, FREE_TIER_QUOTATION_MONTHLY_LIMIT - usedThisMonth);
  return {
    allowed: usedThisMonth < FREE_TIER_QUOTATION_MONTHLY_LIMIT,
    usedThisMonth,
    limit: FREE_TIER_QUOTATION_MONTHLY_LIMIT,
    remaining,
  };
}
