import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AppTab, CheckoutPlanType, UserProfile } from '../types';
import { AI_TOPUP_PACK, PRICING_PLANS } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import { buyWithPayPal, paymentsEnabled, startFreeTrial, subscribeWithPayPal } from '../lib/billing';
import { canClaimFreeTrial } from '../utils/entitlements';
import { trackBeginCheckout } from '../utils/analytics';

interface CheckoutPageViewProps {
  exportId: string;
  itemName: string;
  initialPlanType: CheckoutPlanType;
  returnTab: AppTab;
  user: UserProfile | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onTrialStarted: () => void;
}

const EXPORT_PRICE_AUD = 19;

export const CheckoutPageView: React.FC<CheckoutPageViewProps> = ({
  exportId, itemName, initialPlanType, user, onBack, onRequireAuth, onTrialStarted,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState(false);

  const planKey = initialPlanType === 'starter_subscription' ? 'starter_plan'
    : initialPlanType === 'pro_subscription' ? 'pro_planner' : null;
  const plan = PRICING_PLANS.find((p) => p.id === planKey);
  const service = ONE_OFF_SERVICES.find((s) => s.id === exportId);

  // Display only: the server holds the price that is actually charged.
  const name = plan?.name ? `${plan.name} Plan` : service?.title ?? (initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.name : itemName);
  const price = plan?.priceAud ?? service?.priceAud ?? (initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.priceAud : EXPORT_PRICE_AUD);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    paymentsEnabled().then(setEnabled);
    trackBeginCheckout(exportId, name, price, planKey ? 'subscription' : 'one_off');
  }, [exportId]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e: any) { setError(e.message || 'Something went wrong'); }
    finally { setBusy(false); }
  };

  const pay = () => run(() => (planKey ? subscribeWithPayPal(planKey)
    : buyWithPayPal(initialPlanType === 'ai_topup' ? AI_TOPUP_PACK.id : exportId)));

  return (
    <main className="min-h-[70vh] bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <button type="button" onClick={onBack} className="flex items-center gap-2 text-sm font-semibold text-slate-600 cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-slate-900">
          <div>
            <h1 className="text-xl font-black">{name}</h1>
            <p className="mt-2 text-3xl font-black">A${price}<span className="text-sm font-medium text-slate-500">{planKey ? ' per month' : ' one-off'}</span></p>
            <p className="mt-2 text-sm text-slate-600">
              {planKey ? 'Billed monthly through PayPal until you cancel. You can cancel any time from Billing; access runs to the end of the period you paid for.'
                : 'A single payment through PayPal. You are charged in Australian dollars.'}
            </p>
          </div>

          {!user ? (
            <button type="button" onClick={onRequireAuth} className="w-full min-h-[48px] rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">
              Sign in to continue
            </button>
          ) : (
            <>
              <label className="flex items-start gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1" />
                I accept the terms of service and privacy policy.
              </label>
              <button type="button" onClick={pay} disabled={busy || !accepted || !enabled}
                className="w-full min-h-[48px] rounded-xl bg-[#FFC439] text-slate-900 font-bold disabled:opacity-50 cursor-pointer">
                {busy ? 'Please wait…' : planKey ? 'Subscribe with PayPal' : 'Pay with PayPal'}
              </button>
              {planKey === 'pro_planner' && canClaimFreeTrial(user) && (
                <button type="button" disabled={busy || !accepted}
                  onClick={() => run(async () => { await startFreeTrial(); onTrialStarted(); })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 text-sm font-bold disabled:opacity-50 cursor-pointer">
                  Try Growth free for 14 days (no card or PayPal needed)
                </button>
              )}
            </>
          )}
          {enabled === false && <p role="status" className="text-sm text-amber-700">PayPal payments aren't switched on yet.</p>}
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        </div>
      </div>
    </main>
  );
};
