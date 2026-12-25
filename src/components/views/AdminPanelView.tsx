import React, { useState, useEffect, useCallback } from 'react';
import { AdminUserAccount, AuthUser } from '../../types';
import {
  dbFetchAdminUsers,
  dbUpdateAdminUserAccess,
} from '../../services/supabaseService';
import {
  listLocalUsersForAdmin,
  updateLocalUserForAdmin,
} from '../../context/AuthContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useLanguage } from '../../context/LanguageContext';
import {
  ShieldCheck,
  Users,
  CheckCircle2,
  Clock,
  Ban,
  RefreshCw,
  Search,
  Shield,
  Building2,
  AlertCircle,
  Copy,
  Check,
  KeyRound,
} from 'lucide-react';

interface AdminPanelViewProps {
  currentUser: AuthUser;
  onNotify?: (msg: string) => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({ currentUser, onNotify }) => {
  const { t } = useLanguage();
  const [accounts, setAccounts] = useState<AdminUserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'suspended'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState<'pending' | 'active' | null>(null);
  const [roleConfirmTarget, setRoleConfirmTarget] = useState<{
    user: AdminUserAccount;
    nextRole: 'super_admin' | 'user';
  } | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (!currentUser.isLocalMode) {
      const res = await dbFetchAdminUsers();
      if (res.error) {
        setErrorMsg(
          `Could not load all registered accounts (${res.error}). Make sure the Phase 2 admin policies & RPC in supabase_schema.sql have been run.`
        );
      } else {
        setAccounts(res.users);
      }
    } else {
      setAccounts(listLocalUsersForAdmin());
    }
    setLoading(false);
  }, [currentUser.isLocalMode]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleUpdateStatus = async (
    target: AdminUserAccount,
    nextStatus: 'active' | 'pending' | 'suspended'
  ) => {
    if (target.id === currentUser.id && nextStatus !== 'active') {
      setErrorMsg('You cannot suspend or deactivate your own active admin account.');
      return;
    }
    setErrorMsg(null);
    setUpdatingId(target.id);
    if (!currentUser.isLocalMode) {
      const res = await dbUpdateAdminUserAccess(target.id, { status: nextStatus });
      if (!res.success) {
        setErrorMsg(`Failed updating status: ${res.error}`);
        setUpdatingId(null);
        return;
      }
    } else {
      updateLocalUserForAdmin(target.id, { status: nextStatus });
    }
    setAccounts((prev) =>
      prev.map((a) => (a.id === target.id ? { ...a, status: nextStatus } : a))
    );
    setUpdatingId(null);
    if (onNotify) {
      onNotify(`${target.shopName} (${target.email}) is now ${nextStatus.toUpperCase()}`);
    }
  };

  const handleToggleRole = async (target: AdminUserAccount) => {
    if (target.id === currentUser.id) {
      setErrorMsg('You cannot change your own admin role.');
      return;
    }
    setErrorMsg(null);
    const nextRole: 'super_admin' | 'user' = target.role === 'super_admin' ? 'user' : 'super_admin';
    setRoleConfirmTarget({ user: target, nextRole });
  };

  const executeToggleRole = async () => {
    if (!roleConfirmTarget) return;
    const { user: target, nextRole } = roleConfirmTarget;
    setUpdatingId(target.id);
    if (!currentUser.isLocalMode) {
      const res = await dbUpdateAdminUserAccess(target.id, { role: nextRole });
      if (!res.success) {
        setErrorMsg(`Failed updating role: ${res.error}`);
        setUpdatingId(null);
        return;
      }
    } else {
      updateLocalUserForAdmin(target.id, { role: nextRole });
    }
    setAccounts((prev) =>
      prev.map((a) => (a.id === target.id ? { ...a, role: nextRole } : a))
    );
    setUpdatingId(null);
    if (onNotify) {
      onNotify(`Updated ${target.email} role to ${nextRole === 'super_admin' ? 'ADMIN' : 'SHOP USER'}`);
    }
  };

  const handleCopySql = (mode: 'pending' | 'active') => {
    const sql =
      mode === 'pending'
        ? `ALTER TABLE public.profiles ALTER COLUMN status SET DEFAULT 'pending';\nCREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$\nBEGIN\n  INSERT INTO public.profiles (id, email, full_name, shop_name, role, status)\n  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data->>'full_name', 'Shop Owner'), COALESCE(NEW.raw_user_meta_data->>'shop_name', 'My uPVC Workshop'), 'user', 'pending')\n  ON CONFLICT (id) DO NOTHING;\n  RETURN NEW;\nEND;\n$$ LANGUAGE plpgsql SECURITY DEFINER;`
        : `ALTER TABLE public.profiles ALTER COLUMN status SET DEFAULT 'active';\nCREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$\nBEGIN\n  INSERT INTO public.profiles (id, email, full_name, shop_name, role, status)\n  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data->>'full_name', 'Shop Owner'), COALESCE(NEW.raw_user_meta_data->>'shop_name', 'My uPVC Workshop'), 'user', 'active')\n  ON CONFLICT (id) DO NOTHING;\n  RETURN NEW;\nEND;\n$$ LANGUAGE plpgsql SECURITY DEFINER;`;
    navigator.clipboard?.writeText(sql);
    setCopiedSql(mode);
    setTimeout(() => setCopiedSql(null), 2000);
  };

  const filteredAccounts = accounts.filter((acc) => {
    if (statusFilter !== 'all' && acc.status !== statusFilter) return false;
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      acc.email.toLowerCase().includes(term) ||
      acc.fullName.toLowerCase().includes(term) ||
      acc.shopName.toLowerCase().includes(term)
    );
  });

  const activeCount = accounts.filter((a) => a.status === 'active').length;
  const pendingCount = accounts.filter((a) => a.status === 'pending').length;
  const suspendedCount = accounts.filter((a) => a.status === 'suspended').length;

  return (
    <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {t('admin.title')}
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono text-[10px] font-bold border border-amber-300/60 dark:border-amber-500/30">
              SUPER ADMIN
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
            {t('admin.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={loadAccounts}
          className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('admin.refreshBtn')}</span>
        </button>
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-1">
            <div className="font-bold">Admin SQL Migration Needed</div>
            <div>{errorMsg}</div>
          </div>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('admin.kpiTotal')}</span>
            <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              {accounts.length}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              {t('admin.kpiActive')}
            </span>
            <div className="font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
              {activeCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              {t('admin.kpiPending')}
            </span>
            <div className="font-mono text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
              {pendingCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-red-700 dark:text-red-400 uppercase tracking-wider">
              {t('admin.kpiSuspended')}
            </span>
            <div className="font-mono text-2xl font-extrabold text-red-600 dark:text-red-400 mt-0.5">
              {suspendedCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center">
            <Ban className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
          {(['all', 'active', 'pending', 'suspended'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-blue-400 font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by shop, owner, or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-72 h-9 pl-9 pr-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Accounts Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-400 font-semibold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4">Shop &amp; Owner</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4 text-center">Role</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Tenant Usage</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4 text-center w-[210px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {loading ? 'Loading registered accounts...' : 'No registered accounts match your filters.'}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => {
                  const isSelf = acc.id === currentUser.id;
                  const isBusy = updatingId === acc.id;
                  const statusBadge =
                    acc.status === 'active'
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                      : acc.status === 'pending'
                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                      : 'bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30';

                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <span>{acc.shopName}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-mono text-[9px] font-bold">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{acc.fullName}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">{acc.email}</td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                            acc.role === 'super_admin'
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300/60'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {acc.role === 'super_admin' ? 'Admin' : 'Shop User'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${statusBadge}`}>
                          {acc.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {acc.customerCount !== undefined ? (
                          <span>
                            {acc.customerCount}C • {acc.quotationCount}Q • {acc.invoiceCount}I
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {acc.createdAt ? new Date(acc.createdAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        }) : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          {acc.status !== 'active' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateStatus(acc, 'active')}
                              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Approve / Reactivate Account"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{acc.status === 'pending' ? 'Approve' : 'Activate'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || isSelf}
                              onClick={() => handleUpdateStatus(acc, 'suspended')}
                              className="h-7 px-2.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 text-red-700 dark:text-red-300 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              title={isSelf ? 'Cannot suspend your own account' : 'Suspend Account Access'}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Suspend</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy || isSelf}
                            onClick={() => handleToggleRole(acc)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title={
                              isSelf
                                ? 'Cannot change your own role'
                                : acc.role === 'super_admin'
                                ? 'Demote to Shop User'
                                : 'Promote to Admin'
                            }
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signup Distribution Policy Guide */}
      <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-blue-600" />
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
            New Account Signup Policy (Supabase Cloud)
          </h3>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          By default, new signups become <strong>Active</strong> right away. If you want new users to wait on a{' '}
          <strong>Pending Admin Approval</strong> screen until you click <strong>Approve</strong> above, copy and run
          this SQL in Supabase SQL Editor:
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleCopySql('pending')}
            className="h-8 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {copiedSql === 'pending' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSql === 'pending' ? 'Copied Approval-Required SQL!' : 'Copy SQL: Require Admin Approval'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopySql('active')}
            className="h-8 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {copiedSql === 'active' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSql === 'active' ? 'Copied Auto-Active SQL!' : 'Copy SQL: Instant Active (Default)'}</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(roleConfirmTarget)}
        onClose={() => setRoleConfirmTarget(null)}
        onConfirm={() => void executeToggleRole()}
        title={roleConfirmTarget?.nextRole === 'super_admin' ? 'Grant Admin Access?' : 'Revoke Admin Access?'}
        message={
          roleConfirmTarget?.nextRole === 'super_admin'
            ? `Grant Main Admin access to ${roleConfirmTarget.user.email}? They will be able to manage all user accounts.`
            : `Remove Admin access from ${roleConfirmTarget?.user.email || ''} and set them as a standard shop user?`
        }
        confirmLabel={roleConfirmTarget?.nextRole === 'super_admin' ? 'Grant Admin' : 'Set as Shop User'}
        tone="warning"
      />
    </div>
  );
};
