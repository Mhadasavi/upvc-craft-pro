import React, { useState } from 'react';
import { SubscriptionTier } from '../../types';
import {
  FREE_TIER_QUOTATION_MONTHLY_LIMIT,
  getMonthlyAiLimit,
  SUBSCRIPTION_PLANS,
  SubscriptionHealth,
} from '../../utils/subscription';
import { ModalShell } from '../common/ModalShell';
import { Check, Crown, Sparkles, ShieldCheck, CreditCard, AlertCircle } from 'lucide-react';

interface BillingUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTier: SubscriptionTier;
  subscriptionHealth?: SubscriptionHealth;
  quotesUsedThisMonth?: number;
  aiUsedThisMonth?: number;
  isLocalOrDemo?: boolean;
  lockedFeatureLabel?: string | null;
  onSelectPlanPreview?: (tier: SubscriptionTier) => void;
}

export const BillingUpgradeModal: React.FC<BillingUpgradeModalProps> = ({
  isOpen,
  onClose,
  currentTier,
  subscriptionHealth,
  quotesUsedThisMonth = 0,
  aiUsedThisMonth = 0,
  isLocalOrDemo = false,
  lockedFeatureLabel = null,
  onSelectPlanPreview,
}) => {
  const aiLimit = getMonthlyAiLimit(currentTier);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handlePlanAction = (tier: SubscriptionTier, priceInr: number) => {
    if (tier === currentTier) return;
    if (isLocalOrDemo && onSelectPlanPreview) {
      onSelectPlanPreview(tier);
      setCheckoutNotice(
        `Switched local workspace preview to ${tier.toUpperCase()} plan. Online billing requires a signed-in shop account.`
      );
      return;
    }
    setCheckoutNotice(
      `${tier.toUpperCase()} plan (₹${priceInr.toLocaleString('en-IN')}/${
        billingCycle === 'monthly' ? 'mo' : 'yr'
      }) selected — online Razorpay UPI/Card billing is not enabled for this workspace yet. Contact support to activate.`
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Subscription Plans and Razorpay Billing"
      maxWidthClass="max-w-5xl"
      headerClassName="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white"
      bodyClassName="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1"
      icon={
        <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300/30 flex items-center justify-center text-amber-300">
          <Crown className="w-5 h-5" />
        </div>
      }
      title="uPVC Craft Pro — Plans & Razorpay Billing"
      subtitle={
        <span>
          Current Plan:{' '}
          <strong className="uppercase text-emerald-300">
            {subscriptionHealth ? subscriptionHealth.badgeLabel : currentTier}
          </strong>
          {currentTier === 'free' &&
            ` • ${quotesUsedThisMonth}/${FREE_TIER_QUOTATION_MONTHLY_LIMIT} quotes/mo`}
          {` • AI: ${aiUsedThisMonth}/${aiLimit}/mo`}
          {subscriptionHealth?.formattedExpiry && !subscriptionHealth.isExpired && (
            <> • Valid till {subscriptionHealth.formattedExpiry}</>
          )}
        </span>
      }
      headerRight={
        <div className="inline-flex rounded-xl bg-white/10 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
              billingCycle === 'monthly' ? 'bg-white text-slate-900' : 'text-blue-100 hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('annual')}
            className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
              billingCycle === 'annual' ? 'bg-emerald-400 text-slate-950' : 'text-blue-100 hover:text-white'
            }`}
          >
            Annual (2 Mos Free)
          </button>
        </div>
      }
    >
          {subscriptionHealth?.noticeLevel !== 'none' && subscriptionHealth?.noticeTitle && (
            <div
              role="alert"
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 font-medium ${
                subscriptionHealth.noticeLevel === 'danger'
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : subscriptionHealth.noticeLevel === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>{subscriptionHealth.noticeTitle}:</strong> {subscriptionHealth.noticeMessage}
              </span>
            </div>
          )}

          {lockedFeatureLabel && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center gap-2 font-semibold">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>{lockedFeatureLabel}</strong> requires an upgraded plan. Choose a plan below to unlock it.
              </span>
            </div>
          )}

          {checkoutNotice && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{checkoutNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const isCurrent = plan.tier === currentTier;
              const price = billingCycle === 'monthly' ? plan.monthlyPriceInr : plan.annualPriceInr;
              const isHighlighted = plan.tier === 'pro';

              return (
                <div
                  key={plan.tier}
                  className={`rounded-2xl p-4 border flex flex-col justify-between gap-4 transition-all ${
                    isCurrent
                      ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                      : isHighlighted
                      ? 'border-blue-500 bg-blue-50/30 shadow-sm'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-sm text-slate-900">{plan.name}</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{plan.tagline}</p>
                      </div>
                      {plan.badge && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-mono text-[9.5px] font-extrabold shrink-0">
                          {plan.badge}
                        </span>
                      )}
                    </div>

                    <div className="pt-1 border-t border-slate-100">
                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-extrabold font-mono text-slate-900">
                          ₹{price.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs text-slate-500">
                          {price === 0 ? '/ forever' : billingCycle === 'monthly' ? '/ month' : '/ year'}
                        </span>
                      </div>
                      {price > 0 && (
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">+ 18% GST as applicable</div>
                      )}
                    </div>

                    <ul className="space-y-1.5 text-[11.5px] text-slate-700">
                      {plan.highlights.map((h) => (
                        <li key={h} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => handlePlanAction(plan.tier, price)}
                    className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-600 text-white opacity-90 cursor-default'
                        : isHighlighted
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">
                      {isCurrent
                        ? 'Active Plan'
                        : isLocalOrDemo
                        ? `Use ${plan.name.split(' ')[0]} Plan`
                        : price === 0
                        ? 'Downgrade to Free'
                        : `Pay ₹${price.toLocaleString('en-IN')}`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Webhook-verified recurring UPI AutoPay, Cards &amp; NetBanking powered by Razorpay.</span>
            </span>
            <span className="font-mono">Plans: Free • ₹799 • ₹1,499 • ₹2,499</span>
          </div>
    </ModalShell>
  );
};
