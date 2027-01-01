import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AdminUserAccount, AuthUser, OrgRole, SubscriptionStatus, SubscriptionTier } from '../types';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import { getScopedKey, setActiveStorageUser, STORAGE_KEYS } from '../utils/storage';
import { addOperationBreadcrumb, reportOperationFailure } from '../lib/monitoring';

interface SignUpParams {
  email: string;
  password: string;
  fullName: string;
  shopName: string;
}

interface AuthActionResult {
  success: boolean;
  error?: string;
  info?: string;
}

interface LocalAccountRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  shopName: string;
  role: 'super_admin' | 'user';
  status: 'active' | 'pending' | 'suspended';
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionExpiresAt?: string;
  subscriptionNotes?: string;
  createdAt: string;
}

export interface AuthOrgMembership {
  orgId: string;
  orgName: string;
  role: OrgRole;
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionExpiresAt?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  organizations: AuthOrgMembership[];
  loading: boolean;
  isCloudAuth: boolean;
  isPasswordRecovery: boolean;
  profileSyncWarning: string | null;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (params: SignUpParams) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  resendVerificationEmail: (email: string) => Promise<AuthActionResult>;
  launchDemoSession: () => void;
  refreshUserProfile: () => Promise<void>;
  switchOrganization: (orgId: string) => void;
}

const LOCAL_USERS_KEY = 'upvc_local_auth_users_v1';
const LOCAL_SESSION_KEY = 'upvc_local_auth_session_v1';

const DEMO_USER: AuthUser = {
  id: 'demo-local',
  email: 'demo@apexupvc.in',
  name: 'Rajesh Verma',
  shopName: 'Apex uPVC & Aluminium Fabrications',
  role: 'super_admin',
  status: 'active',
  subscriptionTier: 'business',
  subscriptionStatus: 'active',
  isLocalMode: true,
};

async function hashPassword(raw: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltHex = Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('');
      const baseKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(raw),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        baseKey,
        256
      );
      const hashHex = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
      return `pbkdf2_sha256$${saltHex}$${hashHex}`;
    }
  } catch {}
  return btoa(unescape(encodeURIComponent(raw)));
}

async function verifyPasswordHash(raw: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('pbkdf2_sha256$') && typeof crypto !== 'undefined' && crypto.subtle) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const saltHex = parts[1];
    const expectedHex = parts[2];
    const salt = new Uint8Array(saltHex.length / 2);
    for (let i = 0; i < salt.length; i++) {
      salt[i] = parseInt(saltHex.slice(i * 2, i * 2 + 2), 16);
    }
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(raw),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      256
    );
    const actualHex = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return actualHex === expectedHex;
  }
  // Backward compatible verification for pre-hardening local accounts
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      const legacyHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      if (legacyHex === storedHash) return true;
    }
  } catch {}
  return btoa(unescape(encodeURIComponent(raw))) === storedHash;
}

function loadLocalUsers(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalUsers(users: LocalAccountRecord[]): void {
  try {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  } catch {}
}

export function listLocalUsersForAdmin(): AdminUserAccount[] {
  const accounts = loadLocalUsers();
  const countStored = (baseKey: string, uid: string): number => {
    try {
      const raw = localStorage.getItem(getScopedKey(baseKey, uid));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  };
  return accounts.map((a) => ({
    id: a.id,
    email: a.email,
    fullName: a.name,
    shopName: a.shopName,
    role: a.role,
    status: a.status,
    createdAt: a.createdAt,
    customerCount: countStored(STORAGE_KEYS.CUSTOMERS, a.id),
    quotationCount: countStored(STORAGE_KEYS.QUOTATIONS, a.id),
    invoiceCount: countStored(STORAGE_KEYS.INVOICES, a.id),
    subscriptionTier: a.subscriptionTier || 'free',
    subscriptionStatus: a.subscriptionStatus || 'active',
    subscriptionExpiresAt: a.subscriptionExpiresAt,
    subscriptionNotes: a.subscriptionNotes,
  }));
}

export function updateLocalUserForAdmin(
  targetId: string,
  updates: {
    role?: 'super_admin' | 'user';
    status?: 'active' | 'pending' | 'suspended';
    subscriptionTier?: SubscriptionTier;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionExpiresAt?: string | null;
    subscriptionNotes?: string;
  }
): boolean {
  const accounts = loadLocalUsers();
  const idx = accounts.findIndex((a) => a.id === targetId);
  if (idx < 0) return false;
  accounts[idx] = {
    ...accounts[idx],
    ...(updates.role ? { role: updates.role } : {}),
    ...(updates.status ? { status: updates.status } : {}),
    ...(updates.subscriptionTier ? { subscriptionTier: updates.subscriptionTier } : {}),
    ...(updates.subscriptionStatus ? { subscriptionStatus: updates.subscriptionStatus } : {}),
    ...(updates.subscriptionExpiresAt !== undefined
      ? { subscriptionExpiresAt: updates.subscriptionExpiresAt || undefined }
      : {}),
    ...(updates.subscriptionNotes !== undefined
      ? { subscriptionNotes: updates.subscriptionNotes || undefined }
      : {}),
  };
  saveLocalUsers(accounts);
  return true;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organizations, setOrganizations] = useState<AuthOrgMembership[]>([]);
  const [rawSupaUser, setRawSupaUser] = useState<{ id: string; email?: string; user_metadata?: any } | null>(null);
  const [authSessionChecked, setAuthSessionChecked] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      return /(?:\?|&|#)(?:type=recovery)\b/i.test(hash) || /(?:\?|&)type=recovery\b/i.test(search);
    } catch {
      return false;
    }
  });
  const [profileSyncWarning, setProfileSyncWarning] = useState<string | null>(null);

  const applyAuthenticatedUser = useCallback((nextUser: AuthUser | null) => {
    setActiveStorageUser(nextUser ? nextUser.id : null);
    setUser(nextUser);
  }, []);

  // Resolve Supabase Auth session -> AuthUser (with profile role & status)
  const buildCloudAuthUser = useCallback(async (supaUser: { id: string; email?: string; user_metadata?: any }): Promise<AuthUser | null> => {
    if (!supabase) return null;
    const meta = supaUser.user_metadata || {};
    let role: 'super_admin' | 'user' = 'user';
    let status: 'active' | 'pending' | 'suspended' = 'active';
    let fullName = meta.full_name || 'Shop Owner';
    let shopName = meta.shop_name || 'My uPVC Workshop';
    let orgId: string | undefined;
    let orgRole: OrgRole | undefined;
    let subscriptionTier: SubscriptionTier | undefined;
    let subscriptionStatus: SubscriptionStatus | undefined;
    let subscriptionExpiresAt: string | undefined;

    try {
      const { data: profileRow, error: profileErr } = await supabase
        .from('profiles')
        .select('role, status, full_name, shop_name')
        .eq('id', supaUser.id)
        .maybeSingle();

      if (profileErr) {
        console.warn('[Auth] Failed querying profiles table:', profileErr.message);
        setProfileSyncWarning(`Profiles query error (${profileErr.code || 'RLS'}): ${profileErr.message}`);
      } else if (profileRow) {
        setProfileSyncWarning(null);
        role = profileRow.role === 'super_admin' ? 'super_admin' : 'user';
        status = (profileRow.status as AuthUser['status']) || 'active';
        if (profileRow.full_name) fullName = profileRow.full_name;
        if (profileRow.shop_name) shopName = profileRow.shop_name;
      } else {
        setProfileSyncWarning('Profile row not readable (check public.profiles SELECT RLS policy or GRANT).');
        // Self-heal missing profile row if user signed up before schema trigger existed
        await supabase.from('profiles').upsert(
          {
            id: supaUser.id,
            email: supaUser.email || '',
            full_name: fullName,
            shop_name: shopName,
            role: 'user',
            status: 'active',
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      }

      // Resolve all active organization memberships (added in Migration 0001; subscription columns in 0005 & 0012)
      let orgMemQuery = await supabase
        .from('organization_members')
        .select('org_id, role, org:organizations(id, name, subscription_tier, subscription_status, subscription_expires_at)')
        .eq('user_id', supaUser.id)
        .eq('status', 'active')
        .order('created_at', { ascending: true });
      if (orgMemQuery.error && String(orgMemQuery.error.code || '') === '42703') {
        orgMemQuery = (await supabase
          .from('organization_members')
          .select('org_id, role, org:organizations(id, name, subscription_tier, subscription_status)')
          .eq('user_id', supaUser.id)
          .eq('status', 'active')
          .order('created_at', { ascending: true })) as typeof orgMemQuery;
      }
      if (orgMemQuery.error && String(orgMemQuery.error.code || '') === '42703') {
        orgMemQuery = (await supabase
          .from('organization_members')
          .select('org_id, role, org:organizations(id, name)')
          .eq('user_id', supaUser.id)
          .eq('status', 'active')
          .order('created_at', { ascending: true })) as typeof orgMemQuery;
      }
      if (orgMemQuery.error) {
        console.warn('[Auth] Failed querying organization_members:', orgMemQuery.error.message);
        reportOperationFailure({
          errorCode: 'AUTH_OPERATION_FAILED',
          operation: 'auth.org_lookup',
          error: new Error(orgMemQuery.error.message),
          severity: 'warning',
          metadata: { upstreamCode: orgMemQuery.error.code || 'ORG_QUERY_ERROR' },
        });
        setProfileSyncWarning('Could not sync workspace permissions right now. Some settings may appear in local mode.');
      }
      const orgMems = orgMemQuery.data;
      if (Array.isArray(orgMems) && orgMems.length > 0) {
        const mappedOrgs: AuthOrgMembership[] = orgMems.map((row: any) => ({
          orgId: row.org_id,
          orgName: row.org?.name || 'Organization Workspace',
          role: (row.role as OrgRole) || 'staff',
          subscriptionTier: (row.org?.subscription_tier as SubscriptionTier) || 'free',
          subscriptionStatus: (row.org?.subscription_status as SubscriptionStatus) || 'active',
          subscriptionExpiresAt: row.org?.subscription_expires_at || undefined,
        }));
        setOrganizations(mappedOrgs);
        const preferredOrgId = (() => {
          try {
            return localStorage.getItem(`upvc_active_org_${supaUser.id}`) || '';
          } catch {
            return '';
          }
        })();
        const chosen = mappedOrgs.find((o) => o.orgId === preferredOrgId) || mappedOrgs[0];
        orgId = chosen.orgId;
        orgRole = chosen.role;
        subscriptionTier = chosen.subscriptionTier;
        subscriptionStatus = chosen.subscriptionStatus;
        subscriptionExpiresAt = chosen.subscriptionExpiresAt;
      } else {
        setOrganizations([]);
      }
    } catch (err: any) {
      console.warn('[Auth] Could not fetch profile metadata:', err);
      reportOperationFailure({
        errorCode: 'AUTH_OPERATION_FAILED',
        operation: 'auth.profile_lookup',
        error: err,
        severity: 'warning',
      });
      setProfileSyncWarning('Could not sync your shop profile right now. Changes stay saved locally.');
    }

    return {
      id: supaUser.id,
      email: supaUser.email || '',
      name: fullName,
      shopName,
      role,
      status,
      orgId,
      orgRole: orgRole || 'owner',
      subscriptionTier,
      subscriptionStatus,
      subscriptionExpiresAt,
      isLocalMode: false,
    };
  }, []);

  // Initialize Auth Session Listener (synchronous state updates only inside onAuthStateChange)
  useEffect(() => {
    let mounted = true;

    if (isSupabaseConfigured && supabase) {
      const client = supabase;
      client.auth.getSession().then(({ data }) => {
        if (!mounted) return;
        setRawSupaUser(data.session?.user ?? null);
        setAuthSessionChecked(true);
      });

      const { data: sub } = client.auth.onAuthStateChange((event, session) => {
        if (!mounted) return;
        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        }
        if (event === 'SIGNED_OUT') {
          setIsPasswordRecovery(false);
        }
        setRawSupaUser(session?.user ?? null);
        setAuthSessionChecked(true);
      });

      return () => {
        mounted = false;
        sub.subscription.unsubscribe();
      };
    } else {
      // Local Multi-Account Mode fallback when Supabase .env is not yet configured
      try {
        const savedSessionId = localStorage.getItem(LOCAL_SESSION_KEY);
        if (savedSessionId === DEMO_USER.id) {
          applyAuthenticatedUser(DEMO_USER);
        } else if (savedSessionId) {
          const accounts = loadLocalUsers();
          const match = accounts.find((a) => a.id === savedSessionId);
          if (match) {
            applyAuthenticatedUser({
              id: match.id,
              email: match.email,
              name: match.name,
              shopName: match.shopName,
              role: match.role,
              status: match.status,
              subscriptionTier: match.subscriptionTier || 'free',
              subscriptionStatus: match.subscriptionStatus || 'active',
              subscriptionExpiresAt: match.subscriptionExpiresAt,
              isLocalMode: true,
            });
          } else {
            localStorage.removeItem(LOCAL_SESSION_KEY);
            applyAuthenticatedUser(null);
          }
        }
      } catch {
        applyAuthenticatedUser(null);
      }
      setLoading(false);
    }

    return () => {
      mounted = false;
    };
  }, [applyAuthenticatedUser]);

  // Hydrate cloud profile (role & status) safely outside onAuthStateChange callback
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !authSessionChecked) return;
    let mounted = true;
    const client = supabase;

    if (!rawSupaUser) {
      applyAuthenticatedUser(null);
      setLoading(false);
      return;
    }

    (async () => {
      const authUser = await buildCloudAuthUser(rawSupaUser);
      if (!mounted) return;
      applyAuthenticatedUser(authUser);
      setLoading(false);
    })();

    return () => {
      mounted = false;
    };
  }, [rawSupaUser, authSessionChecked, applyAuthenticatedUser, buildCloudAuthUser]);

  const signIn = async (email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { success: false, error: 'Please enter both email and password.' };
    }

    if (isSupabaseConfigured && supabase) {
      addOperationBreadcrumb({ category: 'auth', message: 'Supabase email sign-in started' });
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        const isExpectedCreds = /invalid login credentials|email not confirmed/i.test(error.message || '');
        reportOperationFailure({
          errorCode: 'AUTH_OPERATION_FAILED',
          operation: 'auth.sign_in',
          screen: 'auth',
          error: new Error(error.message || 'Sign-in failed'),
          isExpectedValidation: isExpectedCreds,
          severity: 'warning',
        });
        return { success: false, error: error.message };
      }
      if (data.user) {
        const authUser = await buildCloudAuthUser(data.user);
        setRawSupaUser(data.user);
        setAuthSessionChecked(true);
        applyAuthenticatedUser(authUser);
      }
      return { success: true };
    }

    // Local Multi-Account sign-in
    const accounts = loadLocalUsers();
    const match = accounts.find((a) => a.email.toLowerCase() === cleanEmail);
    if (!match) {
      return { success: false, error: 'No account found with this email. Please create an account first.' };
    }
    const valid = await verifyPasswordHash(password, match.passwordHash);
    if (!valid) {
      return { success: false, error: 'Incorrect password. Please try again.' };
    }

    localStorage.setItem(LOCAL_SESSION_KEY, match.id);
    applyAuthenticatedUser({
      id: match.id,
      email: match.email,
      name: match.name,
      shopName: match.shopName,
      role: match.role,
      status: match.status,
      subscriptionTier: match.subscriptionTier || 'free',
      subscriptionStatus: match.subscriptionStatus || 'active',
      subscriptionExpiresAt: match.subscriptionExpiresAt,
      isLocalMode: true,
    });
    return { success: true };
  };

  const signUp = async ({ email, password, fullName, shopName }: SignUpParams): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !fullName.trim() || !shopName.trim()) {
      return { success: false, error: 'Please fill in your full name, shop name, and email.' };
    }
    if (password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    if (isSupabaseConfigured && supabase) {
      addOperationBreadcrumb({ category: 'auth', message: 'Supabase account registration started' });
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: fullName.trim(),
            shop_name: shopName.trim(),
          },
        },
      });
      if (error) {
        const isExpectedInput = /already registered|password|valid email/i.test(error.message || '');
        reportOperationFailure({
          errorCode: 'AUTH_OPERATION_FAILED',
          operation: 'auth.sign_up',
          screen: 'auth',
          error: new Error(error.message || 'Sign-up failed'),
          isExpectedValidation: isExpectedInput,
          severity: 'warning',
        });
        return { success: false, error: error.message };
      }
      if (data.session && data.user) {
        const authUser = await buildCloudAuthUser(data.user);
        setRawSupaUser(data.user);
        setAuthSessionChecked(true);
        applyAuthenticatedUser(authUser);
        return { success: true };
      }
      return {
        success: true,
        info: 'Account created! Please check your email inbox to verify your address before signing in.',
      };
    }

    // Local Multi-Account registration
    const accounts = loadLocalUsers();
    if (accounts.some((a) => a.email.toLowerCase() === cleanEmail) || cleanEmail === DEMO_USER.email) {
      return { success: false, error: 'An account with this email already exists.' };
    }

    const pwdHash = await hashPassword(password);
    const newId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newAccount: LocalAccountRecord = {
      id: newId,
      email: cleanEmail,
      passwordHash: pwdHash,
      name: fullName.trim(),
      shopName: shopName.trim(),
      // First registered local account gets super_admin (after demo), or standard 'user'
      role: accounts.length === 0 ? 'super_admin' : 'user',
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    saveLocalUsers([...accounts, newAccount]);
    localStorage.setItem(LOCAL_SESSION_KEY, newAccount.id);
    applyAuthenticatedUser({
      id: newAccount.id,
      email: newAccount.email,
      name: newAccount.name,
      shopName: newAccount.shopName,
      role: newAccount.role,
      status: newAccount.status,
      subscriptionTier: newAccount.subscriptionTier || 'free',
      subscriptionStatus: newAccount.subscriptionStatus || 'active',
      subscriptionExpiresAt: newAccount.subscriptionExpiresAt,
      isLocalMode: true,
    });
    return { success: true };
  };

  const signOut = async (): Promise<void> => {
    setIsPasswordRecovery(false);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
      setRawSupaUser(null);
    } else {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    }
    applyAuthenticatedUser(null);
  };

  const updatePassword = async (newPassword: string): Promise<AuthActionResult> => {
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return {
          success: false,
          error: error.message || 'Could not update password. Please request a fresh reset link.',
        };
      }
      setIsPasswordRecovery(false);
      try {
        if (typeof window !== 'undefined' && (window.location.hash || window.location.search.includes('type=recovery'))) {
          window.history.replaceState({}, '', window.location.pathname);
        }
      } catch {}
      return {
        success: true,
        info: 'Password updated successfully! Opening your workspace...',
      };
    }
    setIsPasswordRecovery(false);
    return { success: true, info: 'Password updated.' };
  };

  const sendPasswordReset = async (email: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Please enter your registered email address.' };
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });
      if (error) return { success: false, error: error.message };
      return {
        success: true,
        info: 'If an account exists for this email, a password reset link has been sent. Check your inbox or spam folder and wait 60 seconds before resending.',
      };
    }
    return {
      success: false,
      error: 'Password reset via email is unavailable while working in offline mode.',
    };
  };

  const resendVerificationEmail = async (email: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Please enter your email address first.' };
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) return { success: false, error: error.message };
      return {
        success: true,
        info: `Fresh verification link sent to ${cleanEmail}! Check your inbox.`,
      };
    }
    return {
      success: false,
      error: 'Email verification is unavailable while working in offline mode.',
    };
  };

  const launchDemoSession = () => {
    if (isSupabaseConfigured) return;
    localStorage.setItem(LOCAL_SESSION_KEY, DEMO_USER.id);
    applyAuthenticatedUser(DEMO_USER);
  };

  const refreshUserProfile = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !rawSupaUser) {
      // In local mode, reload current user's account record (e.g. after Admin plan edit)
      if (user && user.id !== DEMO_USER.id) {
        const match = loadLocalUsers().find((a) => a.id === user.id);
        if (match) {
          applyAuthenticatedUser({
            ...user,
            role: match.role,
            status: match.status,
            subscriptionTier: match.subscriptionTier || 'free',
            subscriptionStatus: match.subscriptionStatus || 'active',
            subscriptionExpiresAt: match.subscriptionExpiresAt,
          });
        }
      }
      return;
    }
    const authUser = await buildCloudAuthUser(rawSupaUser);
    if (authUser) {
      applyAuthenticatedUser(authUser);
    }
  }, [rawSupaUser, user, buildCloudAuthUser, applyAuthenticatedUser]);

  // Auto-refresh org subscription plan & role when the user returns to the tab (throttled 30s)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !rawSupaUser) return;
    let lastRefreshAt = Date.now();
    const maybeRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastRefreshAt < 30_000) return;
      lastRefreshAt = now;
      void refreshUserProfile();
    };
    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [rawSupaUser, refreshUserProfile]);

  const switchOrganization = useCallback(
    (targetOrgId: string) => {
      const target = organizations.find((o) => o.orgId === targetOrgId);
      if (!target || !user) return;
      try {
        localStorage.setItem(`upvc_active_org_${user.id}`, target.orgId);
      } catch {}
      applyAuthenticatedUser({
        ...user,
        orgId: target.orgId,
        orgRole: target.role,
        subscriptionTier: target.subscriptionTier,
        subscriptionStatus: target.subscriptionStatus,
        subscriptionExpiresAt: target.subscriptionExpiresAt,
      });
    },
    [organizations, user, applyAuthenticatedUser]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        organizations,
        loading,
        isCloudAuth: isSupabaseConfigured,
        isPasswordRecovery,
        profileSyncWarning,
        signIn,
        signUp,
        signOut,
        sendPasswordReset,
        updatePassword,
        resendVerificationEmail,
        launchDemoSession,
        refreshUserProfile,
        switchOrganization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
