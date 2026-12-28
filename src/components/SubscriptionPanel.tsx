import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { UserProfile } from '../types';
import { PRICING_PLANS } from '../lib/firebase';
import {
  cancelSubscription,
  fetchEntitlements,
  getPayPalConfig,
  isGuestUser,
  startFreeTrial,
  type PayPalRuntimeConfig,
} from '../lib/billing';
import { canClaimFreeTrial, getTrialCountdown } from '../utils/entitlements';

interface Props {
  user: UserProfile | null;
  onStartCheckout?: (opts: any) => void;
  onRequireAuth?: (opts?: { isTrialIntent?: boolean }) => void;
  onChanged: (user: UserProfile) => void;
  showToast: (message: string, type?: 'success' | 'info') => void;
}

export const SubscriptionPanel: React.FC<Props> = ({
  user,
  onStartCheckout,
  onRequireAuth,
  onChanged,
  showToast,
}) => {
  const [busy, setBusy] = useState(false);
  const [paypalConfig, setPaypalConfig] = useState<PayPalRuntimeConfig | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    getPayPalConfig()
      .then(setPaypalConfig)
      .catch(() => setPaypalConfig(null));
  }, []);

  if (!user || isGuestUser(user)) {
    return (
      <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-4 text-[var(--rc-ink-primary)]">
        <div>
          <h3 className="font-display text-lg font-extrabold">Sign In Required · Cloud Account &amp; Trial</h3>
          <p className="text-sm text-[var(--rc-ink-muted)] mt-1">
            You are not signed in. Workspace pages remain blank with no retained or sample data until you sign in or create an account to save catalogs, build POs, or start a 14-day Growth trial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onRequireAuth?.({ isTrialIntent: true })}
            className="min-h-[42px] rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] px-5 py-2 text-xs sm:text-sm font-bold text-white cursor-pointer"
          >
            Sign In / Start 14-Day Free Trial
          </button>
          <button
            type="button"
            onClick={() => onRequireAuth?.({ isTrialIntent: false })}
            className="min-h-[42px] rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] px-5 py-2 text-xs sm:text-sm font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] cursor-pointer"
          >
            Sign In to Open Workspace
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
    } catch (e: any) {
      showToast(e.message, 'info');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-5 text-[var(--rc-ink-primary)] shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg sm:text-xl font-extrabold">
              Current plan: {current?.name ?? 'Free'}
              {user.subscriptionStatus === 'trialing' ? ' (14-Day Free Trial)' : ''}
            </h3>
            {trialCountdown.isTrialing && (
              <span className="inline-flex items-center px-3 py-0.5 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] text-xs font-bold tabular-nums">
                {trialCountdown.detailLabel}
              </span>
            )}
          </div>
          {user.subscriptionStatus === 'past_due' && (
            <p className="text-sm text-amber-700 mt-1">
              There is a problem with your last payment. Check your PayPal account.
            </p>
          )}
          {user.subscriptionStatus === 'cancelled' && (
            <p className="text-sm text-[var(--rc-ink-muted)] mt-1">
              Cancelled. Access ends when your active period finishes.
            </p>
          )}
          {paypalConfig && !paypalConfig.enabled && (
            <p className="text-xs text-[var(--rc-ink-muted)] mt-1">
              PayPal checkout awaits server credentials ({paypalConfig.missingEnvVars.join(', ') || 'PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET'} in Settings → Secrets). You can still start a 14-day Growth trial.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {canTrial && (
          <button
            type="button"
            disabled={busy}
            onClick={activateTrial}
            className="rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] px-5 py-2.5 text-xs sm:text-sm font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--rc-band-lime)]" />
            <span>{busy ? 'Activating…' : 'Start 14-Day Free Growth Trial'}</span>
          </button>
        )}

        {PRICING_PLANS.filter((p) => p.id === 'starter_plan' || p.id === 'pro_planner')
          .filter((p) => !(subscribed && p.id === user.subscriptionTier && user.subscriptionStatus === 'active'))
          .map((p) => (
            <button
              key={p.id}
              type="button"
              className="rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              onClick={() =>
                onStartCheckout?.({
                  exportId: p.id,
                  itemName: p.name,
                  priceAud: p.priceAud,
                  planType: p.id === 'starter_plan' ? 'starter_subscription' : 'pro_subscription',
                })
              }
            >
              {p.name}: A${p.priceAud}/mo
            </button>
          ))}

        <button
          type="button"
          className="rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] px-4 py-2 text-xs font-bold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] cursor-pointer"
          onClick={() =>
            onStartCheckout?.({
              exportId: 'ai_topup_50',
              itemName: '+50 AI runs',
              priceAud: 29,
              planType: 'ai_topup',
            })
          }
        >
          +50 AI runs: A$29
        </button>

        {user.subscriptionStatus === 'trialing' && !confirmCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmCancel(true)}
            className="rounded-full px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            Cancel trial
          </button>
        )}
      </div>

      {user.subscriptionStatus === 'trialing' && confirmCancel && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900"
        >
          <span className="font-semibold">
            Cancel your active 14-day trial? Access to Growth trial features will end immediately.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancel(false)}
              className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Keep Trial
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={cancel}
              className="rounded-full bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Cancelling…' : 'Confirm Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
