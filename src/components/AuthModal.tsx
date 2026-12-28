import React, { useState, useEffect } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
import {
  AuthProviderCapabilities,
  AuthProviderUnavailableError,
  checkAuthProviderCapabilities,
  getCachedAuthProviderCapabilities,
  googleProvider,
  isOperationNotAllowedError,
  markAuthProviderDisabled,
  runAuthWithProviderGuard,
  syncUserProfile,
} from '../lib/firebase';
import { UserProfile, ThemeMode } from '../types';
import {
  Mail,
  KeyRound,
  ShieldCheck,
  X,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { RangeCraftLogo } from './RangeCraftLogo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (profile: UserProfile) => void;
  currentTheme: ThemeMode;
  initialMode?: 'login' | 'signup';
  intendedActionMessage?: string;
  onOpenLegal?: (tab: 'terms' | 'privacy' | 'copyright') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  currentTheme,
  initialMode = 'login',
  intendedActionMessage,
  onOpenLegal,
}) => {
  const isLight = currentTheme.includes('light');
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [loading, setLoading] = useState(false);
  const [checkingProviders, setCheckingProviders] = useState(() => !getCachedAuthProviderCapabilities());
  const [capabilities, setCapabilities] = useState<AuthProviderCapabilities | null>(() =>
    getCachedAuthProviderCapabilities()
  );
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const loadProviderCapabilities = async (forceRefresh = false) => {
    setCheckingProviders(true);
    try {
      const caps = await checkAuthProviderCapabilities(forceRefresh);
      setCapabilities(caps);
      if (!caps.emailPassword.enabled) {
        setMode((prev) => (prev === 'reset' ? 'login' : prev));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to verify Firebase authentication configuration.');
    } finally {
      setCheckingProviders(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setResetSent(false);
      setEmail('');
      setPassword('');
      setDisplayName('');
      const cached = getCachedAuthProviderCapabilities();
      if (cached) {
        setCapabilities(cached);
        setCheckingProviders(false);
      } else {
        setCapabilities(null);
        setCheckingProviders(true);
        void loadProviderCapabilities(false);
      }
    } else {
      setEmail('');
      setPassword('');
      setDisplayName('');
      setError(null);
      setResetSent(false);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const isChecking = checkingProviders || capabilities === null;
  const isGoogleEnabled = Boolean(capabilities?.google.supported && capabilities?.google.enabled);
  const isEmailPasswordEnabled = Boolean(
    capabilities?.emailPassword.supported && capabilities?.emailPassword.enabled
  );
  const noProvidersEnabled = !isChecking && !isGoogleEnabled && !isEmailPasswordEnabled;

  const isUserCancellation = (err: any) =>
    err?.code === 'auth/popup-closed-by-user' ||
    err?.code === 'auth/cancelled-popup-request' ||
    err?.code === 'auth/user-cancelled' ||
    err?.message?.includes('popup-closed-by-user') ||
    err?.message?.includes('cancelled-popup-request');

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await runAuthWithProviderGuard('google', (verifiedAuth) =>
        signInWithPopup(verifiedAuth, googleProvider)
      );
      const profile = await syncUserProfile({
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
      });
      onSuccess(profile);
      onClose();
    } catch (err: any) {
      if (isUserCancellation(err)) {
        setError(null);
        return;
      }
      if (err instanceof AuthProviderUnavailableError) {
        setCapabilities(err.capabilities);
        const emailAvailable =
          err.capabilities.emailPassword.supported && err.capabilities.emailPassword.enabled;
        setError(
          emailAvailable
            ? 'Google sign-in is disabled in Firebase Console. Please sign in with your work email below.'
            : err.message
        );
      } else if (isOperationNotAllowedError(err)) {
        const updated = markAuthProviderDisabled('google');
        setCapabilities(updated);
        const emailAvailable = updated.emailPassword.supported && updated.emailPassword.enabled;
        setError(
          emailAvailable
            ? 'Google sign-in is disabled in Firebase Console. Please sign in with your work email below.'
            : updated.google.reason || 'Google sign-in is disabled in Firebase Console.'
        );
      } else if (err?.code === 'auth/popup-blocked') {
        setError(
          isEmailPasswordEnabled
            ? 'Your browser blocked the Google sign-in popup. Please allow popups or sign in with your work email below.'
            : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
        );
      } else if (err?.code === 'auth/unauthorized-domain') {
        setError(
          isEmailPasswordEnabled
            ? 'This preview domain is not yet authorized for popup sign-in. Please use email & password below.'
            : 'This preview domain is not yet authorized for Google popup sign-in in Firebase Console.'
        );
      } else if (err?.code === 'auth/account-exists-with-different-credential') {
        setError('An account already exists with this email using a password. Please sign in with email and password below.');
      } else {
        console.warn('Google Sign In notice:', err?.code || err?.message || err);
        setError(err?.message || 'Unable to sign in with Google right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (mode !== 'reset' && !password) {
      setError('Please enter your password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    setError(null);
    setResetSent(false);

    try {
      await runAuthWithProviderGuard('emailPassword', async (verifiedAuth) => {
        if (mode === 'signup') {
          try {
            const userCredential = await createUserWithEmailAndPassword(verifiedAuth, trimmedEmail, password);
            const profile = await syncUserProfile({
              uid: userCredential.user.uid,
              email: userCredential.user.email || trimmedEmail,
              displayName: displayName.trim() || userCredential.user.displayName || trimmedEmail.split('@')[0],
            });
            onSuccess(profile);
            onClose();
          } catch (firebaseErr: any) {
            if (firebaseErr?.code === 'auth/email-already-in-use') {
              setMode('login');
              setPassword('');
              setError(
                'An account already exists for this email. Enter your password to sign in, use "Forgot password?", or click "Continue with Google".'
              );
              return;
            }
            throw firebaseErr;
          }
        } else if (mode === 'login') {
          const userCredential = await signInWithEmailAndPassword(verifiedAuth, trimmedEmail, password);
          const profile = await syncUserProfile({
            uid: userCredential.user.uid,
            email: userCredential.user.email || trimmedEmail,
            displayName: userCredential.user.displayName || trimmedEmail.split('@')[0],
          });
          onSuccess(profile);
          onClose();
        } else if (mode === 'reset') {
          await sendPasswordResetEmail(verifiedAuth, trimmedEmail);
          setResetSent(true);
        }
      });
    } catch (err: any) {
      if (err instanceof AuthProviderUnavailableError) {
        setCapabilities(err.capabilities);
        const googleAvailable = err.capabilities.google.supported && err.capabilities.google.enabled;
        if (mode === 'reset') setMode('login');
        setError(
          googleAvailable
            ? 'Email/Password sign-in is disabled in Firebase Console. Please continue with Google below.'
            : err.message
        );
        return;
      }

      if (isOperationNotAllowedError(err)) {
        const updated = markAuthProviderDisabled('emailPassword');
        setCapabilities(updated);
        const googleAvailable = updated.google.supported && updated.google.enabled;
        if (mode === 'reset') setMode('login');
        setError(
          googleAvailable
            ? 'Email/Password sign-in is disabled in Firebase Console. Please continue with Google below.'
            : updated.emailPassword.reason || 'Email/Password sign-in is disabled in Firebase Console.'
        );
        return;
      }

      const code = String(err?.code || '');
      let msg = 'Authentication could not be completed. Please check your details and try again.';
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential'
      ) {
        msg = isGoogleEnabled
          ? 'Incorrect email or password, or this account uses Google Sign-In. Try "Continue with Google", click "Forgot password?", or create a new account.'
          : 'Incorrect email or password. Double-check your details, click "Forgot password?", or create a new account.';
      } else if (code === 'auth/invalid-email') {
        msg = 'Please enter a valid email address.';
      } else if (
        code === 'auth/password-does-not-meet-requirements' ||
        code === 'auth/weak-password'
      ) {
        msg = 'Password must be at least 6 characters and include stronger characters.';
      } else if (code === 'auth/too-many-requests') {
        msg = 'Too many attempts. Please wait a moment or reset your password.';
      } else if (code === 'auth/user-disabled') {
        msg = 'This account has been disabled. Contact support for assistance.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Network error while connecting to authentication service. Check your connection and try again.';
      } else {
        console.warn('Auth notice:', code || err?.message || err);
        if (err?.message) msg = err.message;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in">
      <div
        className={`relative w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-md rounded-none sm:rounded-2xl border-0 sm:border shadow-2xl flex flex-col overflow-hidden ${
          isLight
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-[#0F172A] border-slate-800 text-slate-100'
        }`}
      >
        {/* Top Brand Bar */}
        <div
          className={`shrink-0 px-6 py-4 border-b flex items-center justify-between gap-3 ${
            isLight ? 'bg-white border-slate-200' : 'bg-[#0F172A] border-slate-800'
          }`}
        >
          <RangeCraftLogo size="sm" themeVariant={isLight ? 'light' : 'white'} showSubtitle={false} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
              isLight
                ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              {mode === 'signup'
                ? 'Create your workspace'
                : mode === 'login'
                ? 'Sign in to RangeCraft'
                : 'Reset your password'}
            </h2>
            <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              {intendedActionMessage ||
                'Plan, validate and optimise FMCG promotions with commercial clarity.'}
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-xs font-medium space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span>{error}</span>
              </div>
              {mode === 'login' && isEmailPasswordEnabled && (
                <div className="flex flex-wrap items-center gap-3 pl-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                    }}
                    className="font-semibold underline hover:no-underline cursor-pointer"
                  >
                    Reset password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                    }}
                    className="font-semibold underline hover:no-underline cursor-pointer"
                  >
                    Create new account
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Reset Confirmation */}
          {resetSent && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
              <span>Password reset link sent. Check your inbox to continue.</span>
            </div>
          )}

          {isChecking ? (
            <div className="py-8 text-center text-xs font-medium text-slate-500">
              Verifying enabled sign-in methods...
            </div>
          ) : noProvidersEnabled ? (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs space-y-3">
              <p className="font-semibold text-amber-800 dark:text-amber-200">
                No sign-in providers are currently enabled in this Firebase project.
              </p>
              <p className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                Enable Google or Email/Password under Firebase Console → Authentication → Sign-in method, then refresh below.
              </p>
              <button
                type="button"
                onClick={() => void loadProviderCapabilities(true)}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-check Enabled Providers</span>
              </button>
            </div>
          ) : (
            <>
              {/* Google Sign-In (rendered only if enabled) */}
              {mode !== 'reset' && isGoogleEnabled && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className={`w-full min-h-[44px] flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      isLight
                        ? 'bg-white border-slate-300 hover:bg-slate-50 text-slate-900 shadow-2xs'
                        : 'bg-slate-900 border-slate-700 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  {isEmailPasswordEnabled && (
                    <div className="relative flex items-center py-0.5">
                      <div className={`flex-grow border-t ${isLight ? 'border-slate-200' : 'border-slate-800'}`} />
                      <span className={`px-3 text-xs font-medium ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                        or continue with email
                      </span>
                      <div className={`flex-grow border-t ${isLight ? 'border-slate-200' : 'border-slate-800'}`} />
                    </div>
                  )}
                </>
              )}

              {/* Email & Password Form (rendered only if enabled) */}
              {isEmailPasswordEnabled && (
                <>
                  <form onSubmit={handleSubmitEmailAuth} className="space-y-4">
                    {mode === 'signup' && (
                      <div>
                        <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          Full Name
                        </label>
                        <div className="relative">
                          <UserCheck className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Alex Morgan"
                            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#2563EB] ${
                              isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                                : 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                            }`}
                            required
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        Work Email
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@company.com.au"
                          className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#2563EB] ${
                            isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                              : 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                          }`}
                          required
                        />
                      </div>
                    </div>

                    {mode !== 'reset' && (
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className={`block text-xs font-semibold ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            Password
                          </label>
                          {mode === 'login' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMode('reset');
                                setError(null);
                              }}
                              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <KeyRound className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                          <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#2563EB] ${
                              isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                                : 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                            }`}
                            required
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span>
                        {loading
                          ? 'Signing in...'
                          : mode === 'signup'
                          ? 'Create Workspace'
                          : mode === 'login'
                          ? 'Sign In'
                          : 'Send Reset Link'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {/* Mode Toggle */}
                  <div className={`text-center text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {mode === 'signup' ? (
                      <p>
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('login');
                            setError(null);
                          }}
                          className="text-[#2563EB] font-semibold hover:underline cursor-pointer"
                        >
                          Sign in
                        </button>
                      </p>
                    ) : mode === 'login' ? (
                      <p>
                        New to RangeCraft?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('signup');
                            setError(null);
                          }}
                          className="text-[#2563EB] font-semibold hover:underline cursor-pointer"
                        >
                          Create workspace
                        </button>
                      </p>
                    ) : (
                      <p>
                        Remembered your password?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('login');
                            setError(null);
                            setResetSent(false);
                          }}
                          className="text-[#2563EB] font-semibold hover:underline cursor-pointer"
                        >
                          Back to sign in
                        </button>
                      </p>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* Legal & Security Footer */}
          <div
            className={`space-y-2.5 pt-4 border-t text-center text-xs ${
              isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800 text-slate-400'
            }`}
          >
            <p className="leading-relaxed">
              By creating a workspace or signing in, you agree to our{' '}
              <a
                href="/terms"
                onClick={(e) => {
                  if (onOpenLegal) {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }
                }}
                className="font-semibold text-[#2563EB] hover:underline"
              >
                Terms &amp; Conditions
              </a>{' '}
              and{' '}
              <a
                href="/privacy"
                onClick={(e) => {
                  if (onOpenLegal) {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }
                }}
                className="font-semibold text-[#2563EB] hover:underline"
              >
                Privacy Policy
              </a>
              .
            </p>
            <div className="flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Encrypted workspace · Custom Scheduling Rules ready</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
