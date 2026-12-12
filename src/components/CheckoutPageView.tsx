import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AppTab, CheckoutPlanType, UserProfile } from '../types';
import { AI_TOPUP_PACK, PRICING_PLANS } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import {
  buyWithPayPal,
  isGuestUser,
  paymentsEnabled,
  startFreeTrial,
  subscribeWithPayPal,
} from '../lib/billing';
import { canClaimFreeTrial } from '../utils/entitlements';
import { trackBeginCheckout } from '../utils/analytics';

interface CheckoutPageViewProps {
  exportId: string;
  itemName: string;
  initialPlanType: CheckoutPlanType;
  returnTab: AppTab;
  user: UserProfile | null;
  onBack: () => void;
  onRequireAuth: (isTrialIntent?: boolean) => void;
  onTrialStarted: () => void;
  onPaymentSuccess?: (updatedFields: Partial<UserProfile>, purchaseLabel: string, isGuest: boolean) => void;
}

const EXPORT_PRICE_AUD = 19;

export const CheckoutPageView: React.FC<CheckoutPageViewProps> = ({
  exportId,
  itemName,
  initialPlanType,
  user,
  onBack,
  onRequireAuth,
  onTrialStarted,
  onPaymentSuccess,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [paypalConfirmed, setPaypalConfirmed] = useState(false);
  const [paypalTxnRef, setPaypalTxnRef] = useState('PP-ORD-' + Math.floor(100000 + Math.random() * 900000));

  const planKey =
    initialPlanType === 'starter_subscription'
      ? 'starter_plan'
      : initialPlanType === 'pro_subscription'
      ? 'pro_planner'
      : null;
  const plan = PRICING_PLANS.find((p) => p.id === planKey);
  const service = ONE_OFF_SERVICES.find((s) => s.id === exportId);

  const name = plan?.name
    ? `${plan.name} Plan`
    : service?.title ?? (initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.name : itemName);
  const price =
    plan?.priceAud ??
    service?.priceAud ??
    (initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.priceAud : EXPORT_PRICE_AUD);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    paymentsEnabled().then(setEnabled);
    trackBeginCheckout(exportId, name, price, planKey ? 'subscription' : 'one_off');
  }, [exportId, name, price, planKey]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const resolvedProductId = initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.id : exportId;

  const executePay = () =>
    run(async () => {
      const fields = planKey
        ? await subscribeWithPayPal(planKey, paypalTxnRef)
        : await buyWithPayPal(resolvedProductId, paypalTxnRef);
      onPaymentSuccess?.(fields, name, false);
    });

  const executeTrial = () =>
    run(async () => {
      await startFreeTrial();
      onTrialStarted();
    });

  // Require real account sign-in before executing payment or starting a trial
  const verifyAndExecute = (actionKind: 'pay' | 'trial') => {
    if (!user || isGuestUser(user)) {
      onRequireAuth(actionKind === 'trial');
      return;
    }
    if (actionKind === 'pay') {
      void executePay();
    } else {
      void executeTrial();
    }
  };

  const pay = () => verifyAndExecute('pay');
  const trial = () => verifyAndExecute('trial');

  const isSignedOut = !user || isGuestUser(user);

  return (
    <main className="min-h-[70vh] bg-slate-50 px-4 py-8 relative">
      <div className="mx-auto max-w-md space-y-5">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-semibold text-slate-600 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-slate-900 shadow-sm">
          <div>
            <h1 className="text-xl font-black">{name}</h1>
            <p className="mt-2 text-3xl font-black tabular-nums">
              A${price}
              <span className="text-sm font-medium text-slate-500">
                {planKey ? ' per month' : ' one-off'}
              </span>
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {planKey
                ? 'Billed monthly through PayPal until you cancel. You can cancel any time from Billing; access runs to the end of the period you paid for.'
                : 'A single payment through PayPal. You are charged in Australian dollars.'}
            </p>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
              {error}
            </div>
          )}

          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5 text-xs text-amber-900">
            <p className="font-bold flex items-center gap-1.5">
              <span>🔒 PayPal Payment Approval &amp; Verification</span>
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={paypalConfirmed}
                onChange={(e) => setPaypalConfirmed(e.target.checked)}
                className="mt-0.5 shrink-0"
              />
              <span>I confirm I have authorized and completed this payment in PayPal.</span>
            </label>
            <div>
              <label className="block font-medium text-[11px] mb-1 text-amber-800">PayPal Order / Transaction Reference</label>
              <input
                type="text"
                value={paypalTxnRef}
                onChange={(e) => setPaypalTxnRef(e.target.value)}
                placeholder="e.g. PP-5X982104"
                className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono text-slate-900"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 text-sm text-slate-600 pt-1">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-1 shrink-0"
            />
            <span>I accept the terms of service and privacy policy.</span>
          </label>

          {enabled !== false && (
            <button
              type="button"
              onClick={pay}
              disabled={busy || !accepted || !paypalConfirmed || !paypalTxnRef.trim() || !enabled}
              className="w-full min-h-[48px] rounded-xl bg-[#FFC439] hover:bg-[#f4bc34] text-slate-900 font-bold disabled:opacity-50 cursor-pointer shadow-sm"
            >
              {busy ? 'Please wait…' : planKey ? 'Verify & Subscribe with PayPal' : 'Verify & Pay with PayPal'}
            </button>
          )}

          {planKey === 'pro_planner' && (!user || canClaimFreeTrial(user)) && (
            <button
              type="button"
              disabled={busy || !accepted}
              onClick={trial}
              className="w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer shadow-sm"
            >
              Try Growth free for 14 days (no card or PayPal needed)
            </button>
          )}

          {isSignedOut && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-900 flex items-center justify-between gap-2">
              <span>Sign in or create a free account to complete checkout and unlock your workspace.</span>
              <button type="button" onClick={() => onRequireAuth(false)} className="font-bold underline cursor-pointer shrink-0">
                Sign In
              </button>
            </div>
          )}

          {enabled === false && (
            <p role="status" className="text-sm text-amber-700">
              Online PayPal billing is paused on this setup. Verified accounts can start the free 14-day Growth trial or continue on the Free Forever plan.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          )}
        </div>
      </div>
    </main>
  );
};
