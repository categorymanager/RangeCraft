// Client-side Firestore billing, guest checkout sync, and trial helpers.
import { sendEmailVerification } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { auth, db, ensureAuthInitialized, handleFirestoreError, OperationType } from './firebase';
import { resolveClientEntitlements } from '../utils/entitlements';
import type { UserProfile } from '../types';

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const GUEST_SESSION_KEY = 'rangecraft_guest_session';
const GUEST_PENDING_KEY = 'rangecraft_guest_pending_entitlements';
export const GUEST_LOCAL_UID = 'guest-local';

export interface PendingGuestCheckout {
  planKey?: 'starter_plan' | 'pro_planner';
  isTrial?: boolean;
  trialExpiresAt?: string;
  topUpPacksCount?: number;
  unlockedExports?: string[];
  updatedAt: string;
}

function isPermissionDenied(err: unknown): boolean {
  const code = (err as any)?.code;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

export function isGuestUser(user?: UserProfile | null): boolean {
  return Boolean(user && user.uid === GUEST_LOCAL_UID);
}

export function clearGuestSession(): void {
  try {
    localStorage.removeItem(GUEST_SESSION_KEY);
    localStorage.removeItem(GUEST_PENDING_KEY);
    localStorage.removeItem('rangecraft_auth_user');
  } catch {
    // ignore storage errors
  }
}

export async function fetchEntitlements(): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) {
    return resolveClientEntitlements({});
  }

  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    let snap = await getDoc(userRef);
    if (snap.exists() && snap.data()?.subscriptionStatus === 'cancelled' && snap.data()?.subscriptionTier !== 'free_trial') {
      // Ends access if the paid period of a cancelled plan is over (server decides).
      try {
        const s = await authedPost('/api/paypal/sync', {});
        if (s?.downgraded) snap = await getDoc(userRef);
      } catch { /* keep going with what we have */ }
    }
    if (!snap.exists()) {
      return resolveClientEntitlements({});
    }
    const data = snap.data() as Partial<UserProfile>;
    const resolved = resolveClientEntitlements(data);

    if (
      data.subscriptionStatus === 'trialing' &&
      resolved.subscriptionTier === 'free_trial' &&
      resolved.subscriptionStatus === 'active'
    ) {
      try {
        await updateDoc(userRef, {
          subscriptionTier: 'free_trial',
          subscriptionStatus: 'active',
          aiGenerationsRemaining: resolved.aiGenerationsRemaining,
          aiMonthlyAllowance: 1,
          canExportPdf: false,
          canAutoReslot: false,
          maxSkusAllowed: 1,
        });
      } catch (err) {
        if (isPermissionDenied(err)) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    }

    return resolved;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    console.warn('Could not fetch client entitlements:', err);
    return resolveClientEntitlements({});
  }
}

let paymentsEnabledCache: boolean | null = null;
export async function paymentsEnabled(): Promise<boolean> {
  if (paymentsEnabledCache !== null) return paymentsEnabledCache;
  try {
    const r = await fetch('/api/paypal/config');
    const j = await r.json();
    paymentsEnabledCache = Boolean(j?.enabled);
  } catch {
    paymentsEnabledCache = false;
  }
  return paymentsEnabledCache;
}

async function authedPost(path: string, body: unknown): Promise<any> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const token = await user.getIdToken();
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || 'Something went wrong. Please try again.');
  return j;
}

// Sends the buyer to PayPal. Nothing is granted here: the server confirms with PayPal after they come back.
export async function subscribeWithPayPal(planKey: string): Promise<never> {
  const j = await authedPost('/api/paypal/checkout', { planKey });
  window.location.assign(j.approveUrl);
  return new Promise<never>(() => {});
}

export async function buyWithPayPal(productId: string): Promise<never> {
  const j = await authedPost('/api/paypal/checkout', { productId });
  window.location.assign(j.approveUrl);
  return new Promise<never>(() => {});
}

export async function cancelSubscription(): Promise<void> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) {
    return;
  }
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (snap.exists() && snap.data()?.subscriptionStatus === 'trialing') {
      await updateDoc(userRef, { subscriptionStatus: 'cancelled' });
    } else if (snap.exists() && snap.data()?.subscriptionTier !== 'free_trial') {
      await authedPost('/api/paypal/cancel', {});
    }
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function startFreeTrial(): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  await user.reload();
  if (!user.emailVerified) {
    await sendEmailVerification(user);
    throw new Error('We sent you a verification email. Click its link, then start the trial again.');
  }
  await user.getIdToken(true);

  const path = `users/${user.uid}`;
  const trialFields: Partial<UserProfile> = {
    subscriptionTier: 'pro_planner',
    subscriptionStatus: 'trialing',
    trialUsed: true,
    trialExpiresAt: new Date(Date.now() + FOURTEEN_DAYS_MS).toISOString(),
    aiGenerationsRemaining: 150,
    aiMonthlyAllowance: 150,
    canExportPdf: true,
    canAutoReslot: true,
    maxSkusAllowed: 1000,
    unlimitedAi: false,
  };

  try {
    const userRef = doc(db, 'users', user.uid);
    await updateDoc(userRef, trialFields);
    return trialFields;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function consumeClientAiRun(): Promise<number | null> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) {
    return null;
  }
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<UserProfile>;
    if (data.unlimitedAi) return data.aiGenerationsRemaining ?? null;
    const current = Number(data.aiGenerationsRemaining ?? 0);
    if (current > 0) {
      const next = current - 1;
      await updateDoc(userRef, { aiGenerationsRemaining: next });
      return next;
    }
    const currentTopUp = Number(data.aiTopUpCredits ?? 0);
    if (currentTopUp > 0) {
      const nextTopUp = currentTopUp - 1;
      await updateDoc(userRef, { aiTopUpCredits: nextTopUp });
      return nextTopUp;
    }
    return 0;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    console.warn('Could not update AI run balance:', err);
    return null;
  }
}

export type ReturnResult = { kind: 'success' | 'info'; message: string } | null;

export async function handlePayPalReturn(): Promise<ReturnResult> {
  const params = new URLSearchParams(window.location.search);
  const flag = params.get('paypal');
  const subscriptionId = params.get('subscription_id');
  const orderId = params.get('paypal') === 'return' && params.get('kind') === 'order' ? params.get('token') : null;
  if (!flag && !subscriptionId) return null;

  const clean = () => {
    const url = new URL(window.location.href);
    ['paypal', 'kind', 'token', 'PayerID', 'subscription_id', 'ba_token'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState({}, '', url.pathname + (url.search || '') + url.hash);
  };

  if (flag === 'cancel') {
    clean();
    return { kind: 'info', message: 'Payment cancelled. You have not been charged.' };
  }
  try {
    const j = await authedPost('/api/paypal/confirm', subscriptionId ? { subscriptionId } : { orderId });
    clean();
    if (j.status === 'ACTIVE' || j.status === 'COMPLETED') {
      return {
        kind: 'success',
        message: j.kind === 'subscription' ? 'Payment received. Your plan is now active.' : 'Payment received. Your purchase is unlocked.',
      };
    }
    return { kind: 'info', message: 'PayPal is still processing your payment. Your plan will switch on automatically as soon as it clears.' };
  } catch (e: any) {
    clean();
    return { kind: 'info', message: e?.message || 'We could not confirm your payment yet. If you were charged, it will appear automatically shortly; contact us if not.' };
  }
}
