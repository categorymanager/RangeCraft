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

export function getStoredGuestProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && parsed.uid === GUEST_LOCAL_UID) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveGuestProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function clearGuestSession(): void {
  try {
    localStorage.removeItem(GUEST_SESSION_KEY);
    localStorage.removeItem(GUEST_PENDING_KEY);
  } catch {
    // ignore storage errors
  }
}

function getPendingGuestCheckout(): PendingGuestCheckout {
  try {
    const raw = localStorage.getItem(GUEST_PENDING_KEY);
    if (raw) return JSON.parse(raw) as PendingGuestCheckout;
  } catch {
    // ignore
  }
  return { updatedAt: new Date().toISOString() };
}

function buildBaseGuestProfile(existing?: UserProfile | null): UserProfile {
  if (existing && existing.uid === GUEST_LOCAL_UID) return existing;
  const now = new Date().toISOString();
  return {
    uid: GUEST_LOCAL_UID,
    email: 'guest@local.rangecraft',
    displayName: 'Guest Planner',
    subscriptionTier: 'free_trial',
    subscriptionStatus: 'active',
    aiGenerationsRemaining: 1,
    aiMonthlyAllowance: 1,
    aiTopUpCredits: 0,
    unlimitedAi: false,
    canExportPdf: false,
    canAutoReslot: false,
    maxSkusAllowed: 1,
    unlockedExports: [],
    trialExpiresAt: '',
    trialUsed: false,
    createdAt: now,
    lastLoginAt: now,
  };
}

export function executeGuestCheckout(opts: {
  planKey: 'starter_plan' | 'pro_planner' | null;
  productId?: string;
  isTrial?: boolean;
}): { profile: UserProfile; updatedFields: Partial<UserProfile> } {
  const base = buildBaseGuestProfile(getStoredGuestProfile());
  const pending = getPendingGuestCheckout();
  let updatedFields: Partial<UserProfile> = {};

  if (opts.isTrial) {
    const trialExpiresAt = new Date(Date.now() + FOURTEEN_DAYS_MS).toISOString();
    updatedFields = {
      subscriptionTier: 'pro_planner',
      subscriptionStatus: 'trialing',
      trialUsed: true,
      trialExpiresAt,
      aiGenerationsRemaining: 150,
      aiMonthlyAllowance: 150,
      canExportPdf: true,
      canAutoReslot: true,
      maxSkusAllowed: 1000,
      unlimitedAi: false,
    };
    pending.planKey = 'pro_planner';
    pending.isTrial = true;
    pending.trialExpiresAt = trialExpiresAt;
  } else if (opts.planKey) {
    const isStarter = opts.planKey === 'starter_plan';
    const allowance = isStarter ? 30 : 150;
    updatedFields = {
      subscriptionTier: opts.planKey,
      subscriptionStatus: 'active',
      aiGenerationsRemaining: allowance,
      aiMonthlyAllowance: allowance,
      canExportPdf: true,
      canAutoReslot: true,
      maxSkusAllowed: isStarter ? 150 : 1000,
    };
    pending.planKey = opts.planKey;
    pending.isTrial = false;
  } else if (opts.productId === 'ai_topup_50') {
    const nextTopUp = Math.min(100000, Number(base.aiTopUpCredits ?? 0) + 50);
    updatedFields = { aiTopUpCredits: nextTopUp };
    pending.topUpPacksCount = (pending.topUpPacksCount || 0) + 1;
  } else if (opts.productId) {
    const nextUnlocked = Array.from(new Set([...(base.unlockedExports || []), opts.productId])).slice(0, 100);
    updatedFields = { unlockedExports: nextUnlocked };
    pending.unlockedExports = Array.from(new Set([...(pending.unlockedExports || []), opts.productId])).slice(0, 100);
  }

  pending.updatedAt = new Date().toISOString();
  const nextProfile: UserProfile = {
    ...base,
    ...updatedFields,
    lastLoginAt: new Date().toISOString(),
  };

  saveGuestProfile(nextProfile);
  try {
    localStorage.setItem(GUEST_PENDING_KEY, JSON.stringify(pending));
  } catch {
    // ignore
  }

  return { profile: nextProfile, updatedFields };
}

export async function applyPendingGuestCheckoutToUser(uid: string): Promise<Partial<UserProfile> | null> {
  if (!uid || uid === GUEST_LOCAL_UID) return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(GUEST_PENDING_KEY);
  } catch {
    return null;
  }
  if (!raw) {
    clearGuestSession();
    return null;
  }

  let pending: PendingGuestCheckout;
  try {
    pending = JSON.parse(raw) as PendingGuestCheckout;
  } catch {
    clearGuestSession();
    return null;
  }

  await ensureAuthInitialized();
  const current = auth.currentUser;
  if (!current || current.uid !== uid) return null;

  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const mergedFields: Partial<UserProfile> = {};

  try {
    const snap = await getDoc(userRef);
    const existingData = snap.exists() ? (snap.data() as Partial<UserProfile>) : {};

    if (pending.planKey) {
      if (pending.isTrial) {
        await current.reload().catch(() => {});
        const alreadyUsedTrial = Boolean(existingData.trialUsed);
        if (current.emailVerified && !alreadyUsedTrial && (existingData.subscriptionTier || 'free_trial') === 'free_trial') {
          const trialFields = {
            subscriptionTier: 'pro_planner' as const,
            subscriptionStatus: 'trialing' as const,
            trialUsed: true,
            trialExpiresAt: pending.trialExpiresAt || new Date(Date.now() + FOURTEEN_DAYS_MS).toISOString(),
            aiGenerationsRemaining: 150,
            aiMonthlyAllowance: 150,
            canExportPdf: true,
            canAutoReslot: true,
            maxSkusAllowed: 1000,
            unlimitedAi: false,
          };
          await updateDoc(userRef, trialFields);
          Object.assign(mergedFields, trialFields);
        }
      } else {
        const isStarter = pending.planKey === 'starter_plan';
        const allowance = isStarter ? 30 : 150;
        const planFields = {
          subscriptionTier: pending.planKey,
          subscriptionStatus: 'active' as const,
          aiGenerationsRemaining: allowance,
          aiMonthlyAllowance: allowance,
          canExportPdf: true,
          canAutoReslot: true,
          maxSkusAllowed: isStarter ? 150 : 1000,
        };
        await updateDoc(userRef, planFields);
        Object.assign(mergedFields, planFields);
      }
    }

    if (pending.topUpPacksCount && pending.topUpPacksCount > 0) {
      let runningTopUp = Number(existingData.aiTopUpCredits ?? 0);
      for (let i = 0; i < pending.topUpPacksCount; i++) {
        runningTopUp = Math.min(100000, runningTopUp + 50);
        await updateDoc(userRef, { aiTopUpCredits: runningTopUp });
      }
      mergedFields.aiTopUpCredits = runningTopUp;
    }

    if (pending.unlockedExports && pending.unlockedExports.length > 0) {
      const existingUnlocked = Array.isArray(existingData.unlockedExports) ? existingData.unlockedExports : [];
      const combined = Array.from(new Set([...existingUnlocked, ...pending.unlockedExports])).slice(0, 100);
      await updateDoc(userRef, { unlockedExports: combined });
      mergedFields.unlockedExports = combined;
    }

    clearGuestSession();
    return Object.keys(mergedFields).length > 0 ? mergedFields : null;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    console.warn('Could not sync pending guest checkout to account:', err);
    return null;
  }
}

export async function fetchEntitlements(): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) {
    const guest = getStoredGuestProfile();
    return guest ? resolveClientEntitlements(guest) : resolveClientEntitlements({});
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

export async function subscribeWithPayPal(planKey: string): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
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

export async function buyWithPayPal(productId: string): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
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
    const guest = getStoredGuestProfile();
    if (guest && guest.subscriptionStatus === 'trialing') {
      saveGuestProfile({ ...guest, subscriptionStatus: 'cancelled' });
    }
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
    const guest = getStoredGuestProfile();
    if (!guest) return null;
    if (guest.unlimitedAi) return guest.aiGenerationsRemaining;
    if ((guest.aiGenerationsRemaining ?? 0) > 0) {
      const next = guest.aiGenerationsRemaining - 1;
      saveGuestProfile({ ...guest, aiGenerationsRemaining: next });
      return next;
    }
    if ((guest.aiTopUpCredits ?? 0) > 0) {
      const nextTopUp = (guest.aiTopUpCredits ?? 0) - 1;
      saveGuestProfile({ ...guest, aiTopUpCredits: nextTopUp });
      return nextTopUp;
    }
    return 0;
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
