import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AppTab, CheckoutPlanType, UserProfile } from '../types';
import { AI_TOPUP_PACK, PRICING_PLANS } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import {
  buyWithPayPal,
  executeGuestCheckout,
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
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<'pay' | 'trial' | null>(null);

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

  const executePay = (forceGuest = false) =>
    run(async () => {
      const useGuest = forceGuest || !user || isGuestUser(user);
      if (useGuest) {
        const res = executeGuestCheckout({
          planKey,
          productId: planKey ? undefined : resolvedProductId,
          isTrial: false,
        });
        onPaymentSuccess?.(res.profile, name, true);
        return;
      }

      const fields = planKey
        ? await subscribeWithPayPal(planKey)
        : await buyWithPayPal(resolvedProductId);
      onPaymentSuccess?.(fields, name, false);
    });

  const executeTrial = (forceGuest = false) =>
    run(async () => {
      const useGuest = forceGuest || !user || isGuestUser(user);
      if (useGuest) {
        const res = executeGuestCheckout({
          planKey: 'pro_planner',
          isTrial: true,
        });
        onPaymentSuccess?.(res.profile, name, true);
        return;
      }

      await startFreeTrial();
      onTrialStarted();
    });

  // Client-side verification middleware: prompt Sign-In modal overlay if unauthenticated
  const verifyAndExecute = (actionKind: 'pay' | 'trial') => {
    if (!user) {
      setPendingAction(actionKind);
      setShowAuthModal(true);
      return;
    }
    if (actionKind === 'pay') {
      void executePay(isGuestUser(user));
    } else {
      void executeTrial(isGuestUser(user));
    }
  };

  const pay = () => verifyAndExecute('pay');
  const trial = () => verifyAndExecute('trial');

  const isGuestSession = !user || isGuestUser(user);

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

          <label className="flex items-start gap-2 text-sm text-slate-600 pt-2">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-1"
            />
            I accept the terms of service and privacy policy.
          </label>

          {enabled !== false && (
            <button
              type="button"
              onClick={pay}
              disabled={busy || !accepted || !enabled}
              className="w-full min-h-[48px] rounded-xl bg-[#FFC439] hover:bg-[#f4bc34] text-slate-900 font-bold disabled:opacity-50 cursor-pointer shadow-sm"
            >
              {busy ? 'Please wait…' : planKey ? 'Subscribe with PayPal' : 'Pay with PayPal'}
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

          {isGuestSession && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-900 flex items-center justify-between gap-2">
              <span>Checking out as guest. Create an account anytime to sync across devices.</span>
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

      {/* Auth Verification & Sign-In Modal Overlay */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-slate-900 border border-slate-100">
            <div className="space-y-1">
              <h2 className="text-lg font-black tracking-tight">Please Sign-In to Secure Checkout</h2>
              <p className="text-xs text-slate-500">
                Sign in or create an account to save this purchase to your workspace, or continue as a guest and create an account afterwards.
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const isTrial = pendingAction === 'trial';
                  setShowAuthModal(false);
                  setPendingAction(null);
                  onRequireAuth(isTrial);
                }}
                className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer shadow-sm"
              >
                Sign In or Create Account
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextKind = pendingAction;
                  setShowAuthModal(false);
                  setPendingAction(null);
                  if (nextKind === 'pay') {
                    void executePay(true);
                  } else if (nextKind === 'trial') {
                    void executeTrial(true);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm cursor-pointer"
              >
                Continue as Guest &amp; Create Account Later
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAuthModal(false);
                  setPendingAction(null);
                }}
                className="w-full py-2 text-xs text-slate-400 hover:text-slate-600 font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
