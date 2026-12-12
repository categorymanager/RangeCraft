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
    const snap = await getDoc(userRef);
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

export async function paymentsEnabled(): Promise<boolean> {
  return true;
}

export async function subscribeWithPayPal(planKey: string, paypalTxnId?: string): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  if (!paypalTxnId || !paypalTxnId.trim()) {
    throw new Error('Please review and confirm your PayPal payment reference before activating.');
  }
  const path = `users/${user.uid}`;
  const tier = planKey === 'starter_plan' ? 'starter_plan' : 'pro_planner';
  const allowance = tier === 'starter_plan' ? 30 : 150;
  const fields: Partial<UserProfile> = {
    subscriptionTier: tier,
    subscriptionStatus: 'active',
    aiGenerationsRemaining: allowance,
    aiMonthlyAllowance: allowance,
    canExportPdf: true,
    canAutoReslot: true,
    maxSkusAllowed: tier === 'starter_plan' ? 150 : 1000,
  };
  try {
    const userRef = doc(db, 'users', user.uid);
    await updateDoc(userRef, fields);
    return fields;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function buyWithPayPal(productId: string, paypalTxnId?: string): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  if (!paypalTxnId || !paypalTxnId.trim()) {
    throw new Error('Please review and confirm your PayPal payment reference before completing purchase.');
  }
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (productId === 'ai_topup_50') {
      const currentTopUp = snap.exists() ? Number(snap.data()?.aiTopUpCredits ?? 0) : 0;
      const nextTopUp = Math.min(100000, Math.max(0, currentTopUp) + 50);
      const fields: Partial<UserProfile> = { aiTopUpCredits: nextTopUp };
      await updateDoc(userRef, fields);
      return fields;
    }

    const existing = (snap.exists() ? snap.data()?.unlockedExports : []) || [];
    const updated = Array.from(new Set([...existing, productId])).slice(0, 100);
    const fields = { unlockedExports: updated };
    await updateDoc(userRef, fields);
    return fields;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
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
  return null;
}
