import firebaseConfig from '../firebase-applet-config.json';
import { getPlanLimitDef } from '../src/shared/planLimits';
import type { SubscriptionTier } from '../src/types';

/**
 * Safe Zero-IAM Firestore REST Entitlement & Credit Guard.
 *
 * Works on BOTH Starter Tier (Google-hosted) and user-owned Firebase projects
 * by verifying the caller's Firebase ID token and querying Firestore REST using
 * that caller's own Bearer token (strictly obeying firestore.rules).
 *
 * Upgrade Seam: Once cobalt-hologram-vt8c4 is confirmed as a user-owned GCP
 * project with roles/datastore.user granted to the server service account, this
 * module can be switched to firebase-admin Firestore transactions and client
 * billing writes in firestore.rules can be turned off completely.
 */

export interface VerifiedEntitlementSnapshot {
  uid: string;
  subscriptionTier: SubscriptionTier;
  subscriptionStatus: string;
  aiGenerationsRemaining: number;
  aiTopUpCredits: number;
  unlimitedAi: boolean;
  maxSkusAllowed: number;
  foundInFirestore: boolean;
}

export interface CreditReservation {
  id: string;
  uid: string;
  idToken: string;
  bucket: 'monthly' | 'topup' | 'unlimited' | 'none';
  previousMonthly: number;
  previousTopUp: number;
  snapshot: VerifiedEntitlementSnapshot;
  committed: boolean;
  refunded: boolean;
}

export interface CreditStatusPayload {
  remaining: number;
  topUpRemaining: number;
  totalRemaining: number | null;
  unlimited: boolean;
  refunded: boolean;
  deducted: boolean;
  source: 'firestore_verified' | 'reservation_fallback';
  message?: string;
}

// Per-user in-flight reservations to prevent concurrent double-spend across simultaneous requests
const inFlightMonthlyByUid = new Map<string, number>();
const inFlightTopUpByUid = new Map<string, number>();
let reservationSeq = 0;

function getFirestoreBaseDocUrl(uid: string): string {
  const projectId = encodeURIComponent(firebaseConfig.projectId);
  const databaseId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/users/${encodeURIComponent(uid)}`;
}

function parseFsNumber(field: any, fallback: number): number {
  if (!field || typeof field !== 'object') return fallback;
  if ('integerValue' in field) {
    const n = Number(field.integerValue);
    return Number.isFinite(n) ? n : fallback;
  }
  if ('doubleValue' in field) {
    const n = Number(field.doubleValue);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function parseFsString(field: any, fallback: string): string {
  if (field && typeof field === 'object' && typeof field.stringValue === 'string') {
    return field.stringValue;
  }
  return fallback;
}

function parseFsBool(field: any, fallback: boolean): boolean {
  if (field && typeof field === 'object' && typeof field.booleanValue === 'boolean') {
    return field.booleanValue;
  }
  return fallback;
}

export async function fetchVerifiedUserEntitlements(
  uid: string,
  idToken: string
): Promise<VerifiedEntitlementSnapshot | null> {
  try {
    const resp = await fetch(getFirestoreBaseDocUrl(uid), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (resp.status === 404) {
      return {
        uid,
        subscriptionTier: 'free_trial',
        subscriptionStatus: 'active',
        aiGenerationsRemaining: 1,
        aiTopUpCredits: 0,
        unlimitedAi: false,
        maxSkusAllowed: 1,
        foundInFirestore: false,
      };
    }

    if (!resp.ok) {
      return null;
    }

    const docData: any = await resp.json().catch(() => null);
    const fields = docData?.fields || {};
    const rawTier = parseFsString(fields.subscriptionTier, 'free_trial') as SubscriptionTier;
    const validTier: SubscriptionTier =
      rawTier === 'starter_plan' || rawTier === 'pro_planner' || rawTier === 'enterprise_tier'
        ? rawTier
        : 'free_trial';

    const status = parseFsString(fields.subscriptionStatus, 'active');
    const trialExpiresAt = parseFsString(fields.trialExpiresAt, '');
    const trialExpired =
      status === 'trialing' &&
      trialExpiresAt.length > 0 &&
      Number.isFinite(Date.parse(trialExpiresAt)) &&
      Date.parse(trialExpiresAt) <= Date.now();

    if (trialExpired) {
      return {
        uid,
        subscriptionTier: 'free_trial',
        subscriptionStatus: 'active',
        aiGenerationsRemaining: Math.min(1, parseFsNumber(fields.aiGenerationsRemaining, 1)),
        aiTopUpCredits: Math.max(0, parseFsNumber(fields.aiTopUpCredits, 0)),
        unlimitedAi: false,
        maxSkusAllowed: 1,
        foundInFirestore: true,
      };
    }

    const tierDef = getPlanLimitDef(validTier);
    const unlimitedAi = validTier === 'enterprise_tier' || parseFsBool(fields.unlimitedAi, tierDef.unlimitedAi);
    const maxSkusRaw = parseFsNumber(fields.maxSkusAllowed, tierDef.maxProducts);
    const maxSkusAllowed =
      validTier === 'enterprise_tier'
        ? Math.max(tierDef.maxProducts, maxSkusRaw)
        : Math.min(Math.max(1, maxSkusRaw), tierDef.maxProducts);

    return {
      uid,
      subscriptionTier: validTier,
      subscriptionStatus: status,
      aiGenerationsRemaining: Math.max(0, Math.floor(parseFsNumber(fields.aiGenerationsRemaining, tierDef.aiMonthlyAllowance))),
      aiTopUpCredits: Math.max(0, Math.floor(parseFsNumber(fields.aiTopUpCredits, 0))),
      unlimitedAi,
      maxSkusAllowed,
      foundInFirestore: true,
    };
  } catch {
    return null;
  }
}

async function patchCreditField(
  uid: string,
  idToken: string,
  field: 'aiGenerationsRemaining' | 'aiTopUpCredits',
  newValue: number
): Promise<boolean> {
  try {
    const url = `${getFirestoreBaseDocUrl(uid)}?updateMask.fieldPaths=${encodeURIComponent(field)}`;
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          [field]: { integerValue: String(Math.max(0, Math.floor(newValue))) },
        },
      }),
      signal: AbortSignal.timeout(6000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Reserves 1 AI scenario credit before invoking Gemini.
 * Returns { ok: false, status: 402, error } if the user has no remaining credits.
 */
export async function reserveAiCredit(
  uid: string,
  idToken: string
): Promise<
  | { ok: true; reservation: CreditReservation }
  | { ok: false; status: number; error: string; creditStatus: CreditStatusPayload }
> {
  const snapshot = await fetchVerifiedUserEntitlements(uid, idToken);

  if (!snapshot) {
    return {
      ok: false,
      status: 503,
      error: 'Could not verify your account credit balance right now. No credit was used — please try again.',
      creditStatus: {
        remaining: 0,
        topUpRemaining: 0,
        totalRemaining: null,
        unlimited: false,
        refunded: true,
        deducted: false,
        source: 'reservation_fallback',
        message: 'Credit check temporarily unavailable. No credit was used.',
      },
    };
  }

  if (snapshot.unlimitedAi) {
    return {
      ok: true,
      reservation: {
        id: `res_${++reservationSeq}_${Date.now()}`,
        uid,
        idToken,
        bucket: 'unlimited',
        previousMonthly: snapshot.aiGenerationsRemaining,
        previousTopUp: snapshot.aiTopUpCredits,
        snapshot,
        committed: false,
        refunded: false,
      },
    };
  }

  const pendingMonthly = inFlightMonthlyByUid.get(uid) || 0;
  const pendingTopUp = inFlightTopUpByUid.get(uid) || 0;
  const effectiveMonthly = snapshot.aiGenerationsRemaining - pendingMonthly;
  const effectiveTopUp = snapshot.aiTopUpCredits - pendingTopUp;

  if (effectiveMonthly > 0) {
    inFlightMonthlyByUid.set(uid, pendingMonthly + 1);
    return {
      ok: true,
      reservation: {
        id: `res_${++reservationSeq}_${Date.now()}`,
        uid,
        idToken,
        bucket: 'monthly',
        previousMonthly: snapshot.aiGenerationsRemaining,
        previousTopUp: snapshot.aiTopUpCredits,
        snapshot,
        committed: false,
        refunded: false,
      },
    };
  }

  if (effectiveTopUp > 0) {
    inFlightTopUpByUid.set(uid, pendingTopUp + 1);
    return {
      ok: true,
      reservation: {
        id: `res_${++reservationSeq}_${Date.now()}`,
        uid,
        idToken,
        bucket: 'topup',
        previousMonthly: snapshot.aiGenerationsRemaining,
        previousTopUp: snapshot.aiTopUpCredits,
        snapshot,
        committed: false,
        refunded: false,
      },
    };
  }

  return {
    ok: false,
    status: 402,
    error: 'You have used all available AI scenario credits. Top up +50 credits or upgrade your plan to continue.',
    creditStatus: {
      remaining: 0,
      topUpRemaining: 0,
      totalRemaining: 0,
      unlimited: false,
      refunded: false,
      deducted: false,
      source: 'firestore_verified',
      message: 'No AI scenario credits remaining.',
    },
  };
}

function releaseInFlight(reservation: CreditReservation): void {
  if (reservation.bucket === 'monthly') {
    const next = Math.max(0, (inFlightMonthlyByUid.get(reservation.uid) || 1) - 1);
    if (next === 0) inFlightMonthlyByUid.delete(reservation.uid);
    else inFlightMonthlyByUid.set(reservation.uid, next);
  } else if (reservation.bucket === 'topup') {
    const next = Math.max(0, (inFlightTopUpByUid.get(reservation.uid) || 1) - 1);
    if (next === 0) inFlightTopUpByUid.delete(reservation.uid);
    else inFlightTopUpByUid.set(reservation.uid, next);
  }
}

/**
 * Releases the in-flight reservation WITHOUT deducting a credit (used whenever an AI call fails).
 */
export function refundAiCredit(
  reservation: CreditReservation,
  reason = 'No credit was used because the AI request did not finish.'
): CreditStatusPayload {
  if (!reservation.refunded && !reservation.committed) {
    reservation.refunded = true;
    releaseInFlight(reservation);
  }
  return {
    remaining: reservation.previousMonthly,
    topUpRemaining: reservation.previousTopUp,
    totalRemaining: reservation.bucket === 'unlimited' ? null : reservation.previousMonthly + reservation.previousTopUp,
    unlimited: reservation.bucket === 'unlimited',
    refunded: true,
    deducted: false,
    source: 'firestore_verified',
    message: reason,
  };
}

/**
 * Commits 1 reserved AI credit to Firestore (matching firestore.rules Action 4 / 4b)
 * after the AI call returns a valid result. Falls back to refunding if the write fails
 * so balances never get silently out of sync.
 */
export async function commitAiCredit(reservation: CreditReservation): Promise<CreditStatusPayload> {
  if (reservation.committed) {
    return {
      remaining: reservation.previousMonthly,
      topUpRemaining: reservation.previousTopUp,
      totalRemaining: reservation.bucket === 'unlimited' ? null : reservation.previousMonthly + reservation.previousTopUp,
      unlimited: reservation.bucket === 'unlimited',
      refunded: false,
      deducted: true,
      source: 'firestore_verified',
    };
  }
  if (reservation.refunded) {
    return refundAiCredit(reservation);
  }

  if (reservation.bucket === 'unlimited' || !reservation.snapshot.foundInFirestore) {
    reservation.committed = true;
    return {
      remaining: reservation.previousMonthly,
      topUpRemaining: reservation.previousTopUp,
      totalRemaining: reservation.bucket === 'unlimited' ? null : reservation.previousMonthly + reservation.previousTopUp,
      unlimited: reservation.bucket === 'unlimited',
      refunded: false,
      deducted: false,
      source: reservation.snapshot.foundInFirestore ? 'firestore_verified' : 'reservation_fallback',
    };
  }

  try {
    if (reservation.bucket === 'monthly') {
      const nextMonthly = Math.max(0, reservation.previousMonthly - 1);
      const ok = await patchCreditField(reservation.uid, reservation.idToken, 'aiGenerationsRemaining', nextMonthly);
      releaseInFlight(reservation);
      reservation.committed = ok;
      if (!ok) {
        reservation.refunded = true;
        return {
          remaining: reservation.previousMonthly,
          topUpRemaining: reservation.previousTopUp,
          totalRemaining: reservation.previousMonthly + reservation.previousTopUp,
          unlimited: false,
          refunded: true,
          deducted: false,
          source: 'reservation_fallback',
          message: 'No credit was deducted because the balance update could not be saved.',
        };
      }
      return {
        remaining: nextMonthly,
        topUpRemaining: reservation.previousTopUp,
        totalRemaining: nextMonthly + reservation.previousTopUp,
        unlimited: false,
        refunded: false,
        deducted: true,
        source: 'firestore_verified',
      };
    }

    const nextTopUp = Math.max(0, reservation.previousTopUp - 1);
    const ok = await patchCreditField(reservation.uid, reservation.idToken, 'aiTopUpCredits', nextTopUp);
    releaseInFlight(reservation);
    reservation.committed = ok;
    if (!ok) {
      reservation.refunded = true;
      return {
        remaining: reservation.previousMonthly,
        topUpRemaining: reservation.previousTopUp,
        totalRemaining: reservation.previousMonthly + reservation.previousTopUp,
        unlimited: false,
        refunded: true,
        deducted: false,
        source: 'reservation_fallback',
        message: 'No credit was deducted because the balance update could not be saved.',
      };
    }
    return {
      remaining: reservation.previousMonthly,
      topUpRemaining: nextTopUp,
      totalRemaining: reservation.previousMonthly + nextTopUp,
      unlimited: false,
      refunded: false,
      deducted: true,
      source: 'firestore_verified',
    };
  } catch {
    return refundAiCredit(reservation, 'No credit was used.');
  }
}

export function extractBearerToken(authHeader?: string): string {
  const match = /^Bearer (.+)$/.exec(authHeader || '');
  return match ? match[1].trim() : '';
}
