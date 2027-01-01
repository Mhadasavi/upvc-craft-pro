import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ErrorAlert } from '../common/ErrorAlert';
import {
  Building2,
  Lock,
  Mail,
  User,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Cloud,
  HardDrive,
  Sparkles,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';

const RESEND_COOLDOWN_SECONDS = 60;
const RESET_COOLDOWN_KEY = 'upvc_auth_cooldown_reset_until';
const VERIFY_COOLDOWN_KEY = 'upvc_auth_cooldown_verify_until';

function getRemainingCooldownSeconds(storageKey: string): number {
  try {
    const until = parseInt(localStorage.getItem(storageKey) || '0', 10);
    if (!Number.isFinite(until) || until <= Date.now()) return 0;
    return Math.ceil((until - Date.now()) / 1000);
  } catch {
    return 0;
  }
}

function startCooldown(storageKey: string, seconds = RESEND_COOLDOWN_SECONDS): number {
  try {
    localStorage.setItem(storageKey, String(Date.now() + seconds * 1000));
  } catch {}
  return seconds;
}

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    signOut,
    sendPasswordReset,
    updatePassword,
    resendVerificationEmail,
    launchDemoSession,
    isCloudAuth,
    isPasswordRecovery,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState<number>(() =>
    getRemainingCooldownSeconds(RESET_COOLDOWN_KEY)
  );
  const [verifyCooldown, setVerifyCooldown] = useState<number>(() =>
    getRemainingCooldownSeconds(VERIFY_COOLDOWN_KEY)
  );

  // Tick down persisted banking-style resend cooldown timers every second
  useEffect(() => {
    if (resetCooldown <= 0 && verifyCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResetCooldown(getRemainingCooldownSeconds(RESET_COOLDOWN_KEY));
      setVerifyCooldown(getRemainingCooldownSeconds(VERIFY_COOLDOWN_KEY));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldown, verifyCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (isPasswordRecovery) {
      if (!password || password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await updatePassword(password);
        if (!res.success) {
          setErrorMsg(res.error || 'Could not update password. Please request a fresh reset link.');
        } else if (res.info) {
          setInfoMsg(res.info);
          setPassword('');
          setConfirmPassword('');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'reset' && resetCooldown > 0) {
      setErrorMsg(`Please wait ${resetCooldown}s before requesting another reset email.`);
      return;
    }

    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (!res.success) setErrorMsg(res.error || 'Failed to sign in.');
      } else if (mode === 'register') {
        const res = await signUp({ email, password, fullName, shopName });
        if (!res.success) {
          setErrorMsg(res.error || 'Failed to register account.');
        } else if (res.info) {
          setInfoMsg(res.info);
          setVerifyCooldown(startCooldown(VERIFY_COOLDOWN_KEY));
        }
      } else {
        const res = await sendPasswordReset(email);
        if (!res.success) {
          setErrorMsg(res.error || 'Failed to send reset link.');
        } else if (res.info) {
          setInfoMsg(res.info);
          setResetCooldown(startCooldown(RESET_COOLDOWN_KEY));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Compact Mobile Brand Header (< lg) so Sign-In / Register inputs sit immediately above the fold */}
      <div className="lg:hidden bg-gradient-to-br from-[#17253a] via-[#1b2e49] to-[#0f172a] text-white px-5 pt-[calc(1.25rem+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))] pb-5 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30 shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M12 4v16" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold tracking-tight text-white truncate">uPVC Craft Pro</h1>
            <p className="text-[11px] font-medium text-emerald-400 truncate">Quotations • CAD • GST Billing</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10.5px] font-semibold text-slate-200 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>GST Ready</span>
        </span>
      </div>

      {/* Desktop Brand Showcase (lg+) */}
      <div className="hidden lg:flex lg:w-[45%] bg-gradient-to-br from-[#17253a] via-[#1d314d] to-[#0f172a] text-slate-100 p-10 xl:p-12 flex-col justify-between border-r border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M12 4v16" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">uPVC Craft Pro</h1>
            <p className="text-xs font-medium text-emerald-400">Live CAD, Quotation &amp; GST Billing Suite</p>
          </div>
        </div>

        <div className="my-10 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-200 text-xs font-semibold">
            {isCloudAuth ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cloud Backup &amp; Multi-Device Sync</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                <span>Built for Indian Fabrication Shops</span>
              </>
            )}
          </div>

          <h2 className="text-3xl xl:text-4xl font-extrabold leading-tight text-white">
            Fast Window Quotations &amp; GST Billing for Your Shop
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md">
            Create accurate customer quotes with live CAD drawings, soot/mm cut-lists, e-signatures, and GST invoices in minutes.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-lg">
            {[
              'Live parametric uPVC elevation CAD',
              'Soot, Inch, Feet & mm measurements',
              'GST Invoices, E-Way Bill & CA Reports',
              '1-Tap WhatsApp PDF & E-Signature',
            ].map((feat) => (
              <div
                key={feat}
                className="flex items-center gap-2 text-xs text-slate-200 bg-white/5 px-3 py-2.5 rounded-xl border border-white/10"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-slate-400 flex items-center justify-between pt-4 border-t border-white/10">
          <span>uPVC &amp; Aluminium Fenestration Suite</span>
          <span>GST Compliant • EN / हिंदी</span>
        </div>
      </div>

      {/* Right / Primary Auth Form Panel */}
      <div className="flex-1 flex flex-col items-center justify-start lg:justify-center p-4 sm:p-8 pb-[calc(2rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))] bg-slate-50 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl lg:shadow-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 flex flex-col gap-5">
          {/* Tab Switcher */}
          {isPasswordRecovery ? (
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                <ShieldCheck className="w-4 h-4" />
                <h3 className="text-base font-bold">Set New Password</h3>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
              >
                Cancel &amp; Sign Out
              </button>
            </div>
          ) : mode !== 'reset' ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-950 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-950 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Register Shop
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold">Reset Password</h3>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}

          <div>
            <h2 className="text-xl font-extrabold tracking-tight">
              {isPasswordRecovery && 'Create a new password'}
              {!isPasswordRecovery && mode === 'login' && 'Sign in to your workshop'}
              {!isPasswordRecovery && mode === 'register' && 'Register your shop'}
              {!isPasswordRecovery && mode === 'reset' && 'Reset your password'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isPasswordRecovery && 'For your security, please set a new password before entering your workspace.'}
              {!isPasswordRecovery && mode === 'login' && 'Access your quotations, customer records, and GST bills.'}
              {!isPasswordRecovery && mode === 'register' && 'Set up your shop profile, rate card, and GST billing.'}
              {!isPasswordRecovery && mode === 'reset' && 'Enter your email address to receive a password reset link.'}
            </p>
          </div>

          {errorMsg && (
            <div className="flex flex-col gap-1.5">
              <ErrorAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />
              {!isPasswordRecovery && isCloudAuth && errorMsg.toLowerCase().includes('confirm') && email.trim() && (
                <button
                  type="button"
                  disabled={submitting || verifyCooldown > 0}
                  onClick={async () => {
                    if (verifyCooldown > 0) return;
                    setSubmitting(true);
                    setErrorMsg(null);
                    const res = await resendVerificationEmail(email);
                    if (!res.success) {
                      setErrorMsg(res.error || 'Could not resend verification email.');
                    } else if (res.info) {
                      setInfoMsg(res.info);
                      setVerifyCooldown(startCooldown(VERIFY_COOLDOWN_KEY));
                    }
                    setSubmitting(false);
                  }}
                  className="self-start ml-2 text-[11px] font-bold underline text-red-800 dark:text-red-200 hover:opacity-80 cursor-pointer disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                >
                  {verifyCooldown > 0
                    ? `Resend verification available in ${verifyCooldown}s`
                    : `Resend verification email to ${email.trim()}`}
                </button>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isPasswordRecovery ? (
              <>
                <div>
                  <label htmlFor="auth-new-password" className="text-xs font-bold block mb-1">
                    New Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-new-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-10 pl-9 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-confirm-password" className="text-xs font-bold block mb-1">
                    Confirm New Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="text-xs font-bold block mb-1">Owner / Contact Full Name *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      placeholder="e.g. Amit Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-shopname" className="text-xs font-bold block mb-1">Shop / Company Name *</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-shopname"
                      type="text"
                      required
                      placeholder="e.g. Sharma uPVC Windows & Doors"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="text-xs font-bold block mb-1">Email Address *</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  placeholder="shop@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="text-xs font-bold">Password *</label>
                  {mode === 'login' && isCloudAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-10 pl-9 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
              </>
            )}

            <button
              type="submit"
              disabled={submitting || (!isPasswordRecovery && mode === 'reset' && resetCooldown > 0)}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 transition-all cursor-pointer mt-2"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : isPasswordRecovery
                  ? 'Update Password & Continue'
                  : mode === 'login'
                  ? 'Sign In to Workspace'
                  : mode === 'register'
                  ? 'Create Account & Launch'
                  : resetCooldown > 0
                  ? `Resend available in ${resetCooldown}s`
                  : 'Send Recovery Email'}
              </span>
              {!submitting && !(mode === 'reset' && resetCooldown > 0) && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          {!isCloudAuth && mode !== 'reset' && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <button
                type="button"
                onClick={launchDemoSession}
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Explore Demo Shop (Sample Data)</span>
              </button>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed">
                Your quotes, customers, and bills are saved privately on this device.
              </p>
            </div>
          )}
        </div>

        {/* Compact Mobile Highlights (< lg) placed neatly below the primary auth form */}
        <div className="lg:hidden w-full max-w-md mt-4 grid grid-cols-2 gap-2">
          {[
            'Live Window CAD',
            'Soot & mm Cut-Lists',
            'GST Invoices & E-Way',
            'WhatsApp PDF Share',
          ].map((feat) => (
            <div
              key={feat}
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">{feat}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
