// Browser side of billing. The browser only asks; the server decides prices and access.
import { sendEmailVerification } from 'firebase/auth';
import { auth } from './firebaseApp';
import type { UserProfile } from '../types';
import { safeFetch } from '../utils/api';

const post = <T,>(path: string, body: object = {}) =>
  safeFetch<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function fetchEntitlements(): Promise<Partial<UserProfile>> {
  return (await post<{ profile: Partial<UserProfile> }>('/api/account/refresh')).profile;
}

export async function paymentsEnabled(): Promise<boolean> {
  try { return (await safeFetch<{ enabled: boolean }>('/api/paypal/config', {})).enabled; } catch { return false; }
}

async function goToPayPal(path: string, body: object) {
  const { url } = await post<{ url: string }>(path, body);
  window.location.assign(url);
}
export const subscribeWithPayPal = (planKey: string) => goToPayPal('/api/paypal/subscribe', { planKey });
export const buyWithPayPal = (productId: string) => goToPayPal('/api/paypal/order', { productId });
export const cancelSubscription = () => post('/api/paypal/cancel');

export async function startFreeTrial() {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first');
  await user.reload();
  if (!user.emailVerified) {
    await sendEmailVerification(user);
    throw new Error('We sent you a verification email. Click its link, then start the trial again.');
  }
  await user.getIdToken(true); // include the verified flag
  return post('/api/account/start-trial');
}

export type ReturnResult = { kind: 'success' | 'info'; message: string } | null;

/** Call after sign-in has loaded. Confirms a payment when PayPal sends the buyer back. */
export async function handlePayPalReturn(): Promise<ReturnResult> {
  const params = new URLSearchParams(window.location.search);
  const kind = params.get('paypal');
  if (!kind) return null;
  const done = () => window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
  if (kind === 'cancelled') { done(); return { kind: 'info', message: 'PayPal checkout was cancelled.' }; }
  try {
    if (kind === 'subscription') {
      const r = await post<{ activated: boolean }>('/api/paypal/confirm-subscription', { subscriptionId: params.get('subscription_id') });
      done();
      return r.activated
        ? { kind: 'success', message: 'Payment received. Your plan is active.' }
        : { kind: 'info', message: 'PayPal is still processing your payment. Your plan will update once it clears. Refresh in a few minutes.' };
    }
    if (kind === 'order') {
      const r = await post<{ kind: string }>('/api/paypal/confirm-order', { orderId: params.get('token') });
      done();
      return { kind: 'success', message: r.kind === 'service' ? 'Payment received. We will contact you to arrange your service.' : 'Payment received. Your purchase is ready.' };
    }
    return null;
  } catch (e: any) {
    // Leave the address as is, so refreshing retries the confirmation.
    return { kind: 'info', message: `${e.message}. If PayPal charged you, refresh this page.` };
  }
}
