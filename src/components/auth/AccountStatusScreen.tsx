import React, { useState } from 'react';
import { AuthUser } from '../../types';
import { Clock, Ban, RefreshCw, LogOut, Building2, Mail } from 'lucide-react';

interface AccountStatusScreenProps {
  user: AuthUser;
  onRefreshStatus: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const AccountStatusScreen: React.FC<AccountStatusScreenProps> = ({
  user,
  onRefreshStatus,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);
  const isSuspended = user.status === 'suspended';

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-7 flex flex-col items-center text-center gap-5 text-slate-900 dark:text-slate-100">
        <div
          className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
            isSuspended
              ? 'bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400'
              : 'bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400'
          }`}
        >
          {isSuspended ? <Ban className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
        </div>

        <div className="space-y-1.5">
          <h2 className="text-xl font-extrabold tracking-tight">
            {isSuspended ? 'Account Access Suspended' : 'Account Pending Admin Approval'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {isSuspended
              ? 'Your workshop access has been temporarily suspended by the administrator. Contact your platform admin to restore access.'
              : 'Your workshop account has been registered and is awaiting activation by the platform administrator.'}
          </p>
        </div>

        <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 text-left space-y-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="font-bold truncate">{user.shopName}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-mono">
            <Mail className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">{user.email}</span>
          </div>
        </div>

        <div className="w-full flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={checking}
            className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Check Status'}</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
