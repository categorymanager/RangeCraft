import React, { useEffect, useState } from 'react';
import type { UserProfile } from '../types';
import { PRICING_PLANS } from '../lib/firebase';
import { cancelSubscription, fetchEntitlements, isGuestUser, paymentsEnabled, startFreeTrial } from '../lib/billing';
import { canClaimFreeTrial, getTrialCountdown } from '../utils/entitlements';

interface Props {
  user: UserProfile | null;
  onStartCheckout?: (opts: any) => void;
  onRequireAuth?: (opts?: { isTrialIntent?: boolean }) => void;
  onChanged: (user: UserProfile) => void;
  showToast: (message: string, type?: 'success' | 'info') => void;
}

export const SubscriptionPanel: React.FC<Props> = ({ user, onStartCheckout, onRequireAuth, onChanged, showToast }) => {
  const [busy, setBusy] = useState(false);
  const [billingOnline, setBillingOnline] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    paymentsEnabled().then(setBillingOnline).catch(() => setBillingOnline(false));
  }, []);

  if (!user || isGuestUser(user)) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-slate-900 dark:text-slate-100">
        <div>
          <h3 className="text-lg font-black">Guest Mode · Cloud Account &amp; Trial</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            You can explore every RangeCraft page and build catalogs or POs on this device. Sign in or create a free account to sync your local work to the cloud, start a 14-day Growth trial, or manage billing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onRequireAuth?.({ isTrialIntent: true })}
            className="min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs sm:text-sm font-bold text-white cursor-pointer"
          >
            Sign In / Start 14-Day Free Trial
          </button>
          <button
            type="button"
            onClick={() => onRequireAuth?.({ isTrialIntent: false })}
            className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Sign In to Sync Data
          </button>
        </div>
      </div>
    );
  }

  const current = PRICING_PLANS.find((p) => p.id === user.subscriptionTier);
  const subscribed = user.subscriptionTier !== 'free_trial' && user.subscriptionStatus !== 'trialing';
  const canTrial = canClaimFreeTrial(user);
  const trialCountdown = getTrialCountdown(user);

  const activateTrial = async () => {
    setBusy(true);
    try {
      await startFreeTrial();
      onChanged({ ...user, ...(await fetchEntitlements()) });
      showToast('Your 14-day Growth free trial is now active.', 'success');
    } catch (e: any) {
      showToast(e.message || 'Could not activate free trial.', 'info');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await cancelSubscription();
      onChanged({ ...user, ...(await fetchEntitlements()) });
      setConfirmCancel(false);
      showToast('Trial cancelled.', 'success');
    } catch (e: any) { showToast(e.message, 'info'); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-slate-900">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-black">Current plan: {current?.name ?? 'Free'}{user.subscriptionStatus === 'trialing' ? ' (14-Day Free Trial)' : ''}</h3>
          {trialCountdown.isTrialing && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold tabular-nums">
              {trialCountdown.detailLabel}
            </span>
          )}
        </div>
        {user.subscriptionStatus === 'past_due' && <p className="text-sm text-amber-700">There's a problem with your last payment. Check your PayPal account.</p>}
        {user.subscriptionStatus === 'cancelled' && <p className="text-sm text-slate-600">Cancelled. Access ends when your active period finishes.</p>}
        {!billingOnline && (
          <p className="text-sm text-slate-600">
            Online card and PayPal billing are currently paused on this Starter Tier setup.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canTrial && (
          <button
            type="button"
            disabled={busy}
            onClick={activateTrial}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Activating…' : 'Start 14-Day Free Growth Trial'}
          </button>
        )}
        {billingOnline && PRICING_PLANS.filter((p) => p.id === 'starter_plan' || p.id === 'pro_planner')
          .filter((p) => !(subscribed && p.id === user.subscriptionTier && user.subscriptionStatus === 'active'))
          .map((p) => (
            <button key={p.id} type="button" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white cursor-pointer"
              onClick={() => onStartCheckout?.({ exportId: p.id, itemName: p.name, priceAud: p.priceAud, planType: p.id === 'starter_plan' ? 'starter_subscription' : 'pro_subscription' })}>
              {p.name}: A${p.priceAud}/month
            </button>
          ))}
        {billingOnline && (
          <button type="button" className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold cursor-pointer"
            onClick={() => onStartCheckout?.({ exportId: 'ai_topup_50', itemName: '+50 AI runs', priceAud: 29, planType: 'ai_topup' })}>
            +50 AI runs: A$29
          </button>
        )}
        {user.subscriptionStatus === 'trialing' && !confirmCancel && (
          <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className="rounded-xl px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50 cursor-pointer">
            Cancel trial
          </button>
        )}
      </div>
      {user.subscriptionStatus === 'trialing' && confirmCancel && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900">
          <span className="font-semibold">Cancel your active 14-day trial? Access to Growth trial features will end immediately.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancel(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Keep Trial
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={cancel}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Cancelling…' : 'Confirm Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
