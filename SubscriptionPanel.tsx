import React, { useState } from 'react';
import type { UserProfile } from '../types';
import { PRICING_PLANS } from '../lib/firebase';
import { cancelSubscription, fetchEntitlements } from '../lib/billing';

interface Props {
  user: UserProfile | null;
  onStartCheckout?: (opts: any) => void;
  onChanged: (user: UserProfile) => void;
  showToast: (message: string, type?: 'success' | 'info') => void;
}

export const SubscriptionPanel: React.FC<Props> = ({ user, onStartCheckout, onChanged, showToast }) => {
  const [busy, setBusy] = useState(false);
  if (!user) return <p className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">Sign in to manage your subscription.</p>;

  const current = PRICING_PLANS.find((p) => p.id === user.subscriptionTier);
  const subscribed = user.subscriptionTier !== 'free_trial' && user.subscriptionStatus !== 'trialing';

  const cancel = async () => {
    if (!window.confirm('Cancel your subscription? You keep access until the end of the period you paid for.')) return;
    setBusy(true);
    try {
      await cancelSubscription();
      onChanged({ ...user, ...(await fetchEntitlements()) });
      showToast('Subscription cancelled. You will not be billed again.', 'success');
    } catch (e: any) { showToast(e.message, 'info'); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-slate-900">
      <div>
        <h3 className="text-lg font-black">Current plan: {current?.name ?? 'Free'}{user.subscriptionStatus === 'trialing' ? ' (free trial)' : ''}</h3>
        {user.subscriptionStatus === 'past_due' && <p className="text-sm text-amber-700">There's a problem with your last payment. Check your PayPal account.</p>}
        {user.subscriptionStatus === 'cancelled' && <p className="text-sm text-slate-600">Cancelled. Access ends when your paid period finishes.</p>}
        <p className="text-sm text-slate-600">Payment receipts are in your PayPal account.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {PRICING_PLANS.filter((p) => p.id === 'starter_plan' || p.id === 'pro_planner')
          .filter((p) => !(subscribed && p.id === user.subscriptionTier && user.subscriptionStatus === 'active'))
          .map((p) => (
            <button key={p.id} type="button" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white cursor-pointer"
              onClick={() => onStartCheckout?.({ exportId: p.id, itemName: p.name, priceAud: p.priceAud, planType: p.id === 'starter_plan' ? 'starter_subscription' : 'pro_subscription' })}>
              {p.name}: A${p.priceAud}/month
            </button>
          ))}
        <button type="button" className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold cursor-pointer"
          onClick={() => onStartCheckout?.({ exportId: 'ai_topup_50', itemName: '+50 AI runs', priceAud: 29, planType: 'ai_topup' })}>
          +50 AI runs: A$29
        </button>
        {subscribed && user.subscriptionStatus !== 'cancelled' && (
          <button type="button" disabled={busy} onClick={cancel} className="rounded-xl px-4 py-2 text-sm font-bold text-rose-700 cursor-pointer">
            Cancel subscription
          </button>
        )}
      </div>
    </div>
  );
};
