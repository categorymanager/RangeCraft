import React, { useEffect, useState } from 'react';
import {
  X,
  Building2,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  Loader2,
  Lock,
} from 'lucide-react';
import { ThemeMode, UserProfile } from '../types';
import { canClaimFreeTrial, hasActivePaidSubscription } from '../utils/entitlements';
import { submitContactMessage } from '../lib/contactService';

interface AboutCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTheme: ThemeMode;
  userProfile?: UserProfile | null;
  onOpenFreeTrial: () => void;
  onOpenContact?: () => void;
}

export const AboutCompanyModal: React.FC<AboutCompanyModalProps> = ({
  isOpen,
  onClose,
  currentTheme,
  userProfile,
  onOpenFreeTrial,
  onOpenContact,
}) => {
  const isLight = currentTheme.includes('light');
  const trialEligible = canClaimFreeTrial(userProfile);
  const isPaidActive = hasActivePaidSubscription(userProfile);
  const [demoName, setDemoName] = useState(userProfile?.displayName || '');
  const [demoEmail, setDemoEmail] = useState(userProfile?.email || '');
  const [demoCompany, setDemoCompany] = useState(userProfile?.companyName || '');
  const [demoChannel, setDemoChannel] = useState('Supermarket & Grocery');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (!demoName && userProfile?.displayName) setDemoName(userProfile.displayName);
    if (!demoEmail && userProfile?.email) setDemoEmail(userProfile.email);
    if (!demoCompany && userProfile?.companyName) setDemoCompany(userProfile.companyName);
  }, [isOpen, userProfile]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = demoName.trim();
    const trimmedEmail = demoEmail.trim();
    const trimmedCompany = demoCompany.trim();

    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please provide a valid work email address.');
      return;
    }
    if (trimmedCompany.length < 2) {
      setError('Please enter your brand or company name.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    const structuredMessage = [
      '15-Minute Tailored Strategy Demo Request',
      `Brand / Company: ${trimmedCompany}`,
      `Primary Retail Channel: ${demoChannel}`,
      `Requested via: About RangeCraft Modal`,
    ].join('\n');

    try {
      const saved = await submitContactMessage({
        name: trimmedName,
        email: trimmedEmail,
        company: trimmedCompany,
        topic: 'SKU range & promo calendar',
        message: structuredMessage,
        honeypot,
      });
      setSubmittedRef(saved.refCode);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to send your demo request right now. Please try again.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setSubmittedRef(null);
    setError(null);
    setIsSubmitting(false);
    onClose();
  };

  const inputClass = isLight
    ? 'w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500'
    : 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500';

  return (
    <div className="fixed inset-0 z-[90] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className={`relative w-full h-[100dvh] sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl rounded-none sm:rounded-3xl border-0 sm:border shadow-2xl flex flex-col overflow-hidden transition-all ${
        isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0f1422] border-[#1e2638] text-white'
      }`}>
        {/* Fixed Top Close Bar */}
        <div className={`shrink-0 px-4 py-3.5 sm:px-6 sm:py-5 border-b flex items-center justify-between gap-3 bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-transparent ${
          isLight ? 'border-slate-200' : 'border-slate-800/80'
        }`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white font-black shadow-lg shadow-blue-500/25 shrink-0">
              AU
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black truncate">About RangeCraft B2B Commercial Trade Platform</h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                Est. 2024 · Melbourne, Australia · Commercial &amp; Promotional Strategy Software
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close about modal"
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
              isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-8 space-y-8">
          {/* Mission & Purpose */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-500 dark:text-blue-400">
              <Building2 className="w-4 h-4" />
              <span>Our Mission</span>
            </div>
            <h3 className="text-2xl font-black tracking-tight leading-snug">
              Eliminating Trade Spend Leakage &amp; Empowering Suppliers to Win at the Shelf.
            </h3>
            <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              RangeCraft was built around real-world Australian FMCG commercial planning workflows, bridging supplier profitability with retail buyer expectations across grocery channels, wholesale networks, pharmacy &amp; wellness banners, and multi-channel ecommerce.
            </p>
          </div>

          {/* Core Trust Pillars */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={`p-4 rounded-2xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/80 border-slate-800'}`}>
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500 dark:text-blue-400 mb-3">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold mb-1">Custom Rules Enforced</h4>
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Built-in mathematical checks for configurable hiatus spacing, category clashes, and margin floors.</p>
            </div>

            <div className={`p-4 rounded-2xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/80 border-slate-800'}`}>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 dark:text-emerald-400 mb-3">
                <Sparkles className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold mb-1">Commercial Forecast Engine</h4>
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Simulate discount depth, scan rebates, and volume lifts across 52 annual promotional cycles.</p>
            </div>

            <div className={`p-4 rounded-2xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/80 border-slate-800'}`}>
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 dark:text-amber-400 mb-3">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold mb-1">Private Brand Ledgers</h4>
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Margin inputs and buyer proposals stay scoped to your signed-in workspace account.</p>
            </div>
          </div>

          {/* Honest Software Standards */}
          <div className={`p-6 rounded-2xl border ${isLight ? 'bg-blue-50/50 border-blue-200' : 'bg-blue-950/20 border-blue-800/40'}`}>
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-500 dark:text-blue-400 mb-4">How RangeCraft Works</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div>
                <div className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">52 Wks</div>
                <div className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Calendar Planning Horizon</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black font-mono text-blue-600 dark:text-blue-400">1/11th</div>
                <div className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>AUD GST Split Built In</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black font-mono text-purple-600 dark:text-purple-400">1 Engine</div>
                <div className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Shared Across Every Tool</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black font-mono text-amber-600 dark:text-amber-400">0 Fake #s</div>
                <div className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Blank Inputs Default to 0</div>
              </div>
            </div>
          </div>

          {/* Interactive Demo Request Form */}
          <div className={`p-6 rounded-3xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
            {submittedRef ? (
              <div className="text-center py-6 space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  DEMO REQUEST SAVED · REF {submittedRef}
                </p>
                <h4 className="text-lg font-bold">Strategy Demo Request Received!</h4>
                <p className={`text-xs max-w-md mx-auto ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  Our Australian commercial team has received your request for <span className="font-semibold">{demoCompany}</span> and will reach out to <span className="font-semibold">{demoEmail}</span> within 1 business day.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {onOpenContact && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenContact();
                      }}
                      className={`px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        isLight
                          ? 'border-slate-300 text-slate-700 hover:bg-white'
                          : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      Track in Contact Inbox
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onOpenFreeTrial();
                    }}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md cursor-pointer"
                  >
                    {isPaidActive
                      ? 'View Plan & Billing'
                      : trialEligible
                      ? 'Start 14-Day Free Trial While You Wait'
                      : 'View Plans & Upgrade'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="hidden" aria-hidden="true">
                  <label>
                    Leave empty
                    <input
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </label>
                </div>

                <div>
                  <h4 className="text-base font-bold">Book a 15-Minute Tailored Strategy Demo</h4>
                  <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    See how RangeCraft fits your specific retail channels and SKU range.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Your Name</label>
                    <input
                      type="text"
                      required
                      value={demoName}
                      onChange={(e) => setDemoName(e.target.value)}
                      placeholder="e.g. Sarah Jenkins"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Work Email</label>
                    <input
                      type="email"
                      required
                      value={demoEmail}
                      onChange={(e) => setDemoEmail(e.target.value)}
                      placeholder="sarah@yourbrand.com.au"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Brand / Company</label>
                    <input
                      type="text"
                      required
                      value={demoCompany}
                      onChange={(e) => setDemoCompany(e.target.value)}
                      placeholder="e.g. Byron Bay Organics"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Primary Retail Channel</label>
                    <select
                      value={demoChannel}
                      onChange={(e) => setDemoChannel(e.target.value)}
                      className={`${inputClass} cursor-pointer`}
                    >
                      <option value="Supermarket & Grocery">Supermarket &amp; Grocery Channels</option>
                      <option value="Independent Distributors">Independent Grocers &amp; Wholesale network</option>
                      <option value="Pharmacy & Wellness">National Pharmacy &amp; Health networks</option>
                      <option value="Hardware & Mass Merchant">Mass Merchants &amp; Hardware networks</option>
                      <option value="Amazon / D2C">E-commerce / Multi-Channel / D2C</option>
                      <option value="Wholesale Distributor">Wholesale &amp; Foodservice</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className={`flex items-center gap-2 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <span>Saved directly to Admin Inbox · No sales pitch</span>
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs shadow-md cursor-pointer transition-all"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isSubmitting ? 'Sending...' : 'Request Free Strategy Session'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
