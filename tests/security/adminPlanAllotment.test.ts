import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getSubscriptionHealth,
  resolveEffectiveSubscriptionTier,
} from '../../src/utils/subscription.ts';
import { BillingUpgradeModal } from '../../src/components/modals/BillingUpgradeModal.tsx';

test('resolveEffectiveSubscriptionTier enforces DB source of truth in cloud mode, auto-expiry, and super_admin bypass', () => {
  // Cloud Super Admin gets business access automatically (never locked out of their own app)
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'super_admin',
      isLocalMode: false,
      orgTier: 'free',
      orgStatus: 'active',
    }),
    'business'
  );

  // Cloud Super Admin can still explicitly preview a lower tier
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'super_admin',
      isLocalMode: false,
      orgTier: 'free',
      settingsTierOverride: 'starter',
    }),
    'starter'
  );

  // Cloud regular shop: client appSettings override CANNOT elevate DB tier!
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'user',
      isLocalMode: false,
      orgTier: 'free',
      orgStatus: 'active',
      settingsTierOverride: 'business',
    }),
    'free'
  );

  // Cloud regular shop with allotted active Pro tier gets Pro
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'user',
      isLocalMode: false,
      orgTier: 'pro',
      orgStatus: 'active',
      orgExpiresAt: '2099-01-01T00:00:00.000Z',
    }),
    'pro'
  );

  // Expired plan gracefully falls back to free
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'user',
      isLocalMode: false,
      orgTier: 'business',
      orgStatus: 'trialing',
      orgExpiresAt: '2020-01-01T00:00:00.000Z',
      now: new Date('2027-01-01T00:00:00.000Z'),
    }),
    'free'
  );

  // Cancelled plan falls back to free
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'user',
      isLocalMode: false,
      orgTier: 'pro',
      orgStatus: 'cancelled',
    }),
    'free'
  );

  // Local/demo mode allows preview tier switching
  assert.equal(
    resolveEffectiveSubscriptionTier({
      userRole: 'user',
      isLocalMode: true,
      orgTier: 'free',
      settingsTierOverride: 'pro',
    }),
    'pro'
  );
});

test('getSubscriptionHealth produces accurate expiry, expiring-soon, cancelled, past_due, and trialing notices', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');

  // Expired Starter plan falls back to Free with danger alert
  const expired = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'starter',
    orgStatus: 'active',
    orgExpiresAt: '2026-12-31T23:59:59.000Z',
    now,
  });
  assert.equal(expired.effectiveTier, 'free');
  assert.equal(expired.assignedTier, 'starter');
  assert.equal(expired.isExpired, true);
  assert.equal(expired.noticeLevel, 'danger');
  assert.match(expired.badgeLabel, /Starter \(Expired → Free\)/);
  assert.match(expired.noticeTitle || '', /Starter plan expired/i);

  // Expiring in 4 days shows warning banner while keeping Starter active
  const expiringSoon = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'starter',
    orgStatus: 'active',
    orgExpiresAt: '2027-01-05T12:00:00.000Z',
    now,
  });
  assert.equal(expiringSoon.effectiveTier, 'starter');
  assert.equal(expiringSoon.isExpired, false);
  assert.equal(expiringSoon.isExpiringSoon, true);
  assert.equal(expiringSoon.daysRemaining, 4);
  assert.equal(expiringSoon.noticeLevel, 'warning');
  assert.match(expiringSoon.noticeTitle || '', /4 days/i);

  // Expiring in 30 days (active) shows no warning
  const healthy = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'pro',
    orgStatus: 'active',
    orgExpiresAt: '2027-01-31T23:59:59.000Z',
    now,
  });
  assert.equal(healthy.effectiveTier, 'pro');
  assert.equal(healthy.isExpiringSoon, false);
  assert.equal(healthy.noticeLevel, 'none');

  // Cancelled paid plan falls back to Free with danger alert
  const cancelled = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'pro',
    orgStatus: 'cancelled',
    now,
  });
  assert.equal(cancelled.effectiveTier, 'free');
  assert.equal(cancelled.isCancelled, true);
  assert.equal(cancelled.noticeLevel, 'danger');
  assert.match(cancelled.badgeLabel, /Cancelled → Free/);

  // Past due keeps assigned tier with danger reminder
  const pastDue = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'business',
    orgStatus: 'past_due',
    now,
  });
  assert.equal(pastDue.effectiveTier, 'business');
  assert.equal(pastDue.isPastDue, true);
  assert.equal(pastDue.noticeLevel, 'danger');

  // Trialing > 7 days shows info banner
  const trialing = getSubscriptionHealth({
    userRole: 'user',
    isLocalMode: false,
    orgTier: 'pro',
    orgStatus: 'trialing',
    orgExpiresAt: '2027-01-25T23:59:59.000Z',
    now,
  });
  assert.equal(trialing.effectiveTier, 'pro');
  assert.equal(trialing.isTrialing, true);
  assert.equal(trialing.noticeLevel, 'info');

  // Super Admin bypass suppresses customer-facing expiry banner
  const adminBypass = getSubscriptionHealth({
    userRole: 'super_admin',
    isLocalMode: false,
    orgTier: 'free',
    orgStatus: 'active',
    now,
  });
  assert.equal(adminBypass.effectiveTier, 'business');
  assert.equal(adminBypass.isSuperAdminBypass, true);
  assert.equal(adminBypass.noticeLevel, 'none');

  // BillingUpgradeModal renders the expired notice cleanly
  const modalHtml = renderToStaticMarkup(
    React.createElement(BillingUpgradeModal, {
      isOpen: true,
      onClose: () => {},
      currentTier: expired.effectiveTier,
      subscriptionHealth: expired,
      quotesUsedThisMonth: 7,
      aiUsedThisMonth: 2,
    })
  );
  assert.match(modalHtml, /Starter plan expired/i);
  assert.match(modalHtml, /AI: 2\/5\/mo/);
});

test('VoiceEstimateModal receives effective subscriptionTier and AuthContext preserves org plan on switchOrganization', () => {
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  const builderSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/views/NewQuotationBuilder.tsx'),
    'utf8'
  );
  const authSrc = fs.readFileSync(path.join(process.cwd(), 'src/context/AuthContext.tsx'), 'utf8');

  assert.match(appSrc, /<NewQuotationBuilder[\s\S]*?subscriptionTier=\{effectiveSubscriptionTier\}/);
  assert.match(builderSrc, /<VoiceEstimateModal[\s\S]*?subscriptionTier=\{subscriptionTier\}/);
  assert.match(authSrc, /subscriptionTier:\s*target\.subscriptionTier/);
  assert.match(authSrc, /subscriptionStatus:\s*target\.subscriptionStatus/);
  assert.match(authSrc, /subscriptionExpiresAt:\s*target\.subscriptionExpiresAt/);
});

test('Migration 0012 secures admin_set_org_subscription & admin_list_user_plans with super_admin check & audit log', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/202701010012_admin_manual_plan_allotment.sql'),
    'utf8'
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS subscription_expires_at/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS subscription_notes/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_list_user_plans\(\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_set_org_subscription\(/);
  assert.match(sql, /v_caller_role IS DISTINCT FROM 'super_admin'/);
  assert.match(sql, /'manual_admin'/);
  assert.match(sql, /'admin\.plan_allotted'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_list_user_plans\(\) FROM PUBLIC, anon/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_set_org_subscription\(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT\) FROM PUBLIC, anon/);
});
