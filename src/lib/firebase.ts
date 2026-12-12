import { initializeApp, getApps, getApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  type Firestore,
  type FirestoreSettings,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { UserProfile, SubscriptionTier, WeekPromotion, SkuCatalog } from '../types';
import { resolveClientEntitlements } from '../utils/entitlements';

const { firebaseAppOptions, validatedDatabaseId } = (() => {
  const { apiKey, authDomain, projectId, appId, firestoreDatabaseId, storageBucket, messagingSenderId } =
    firebaseConfig || {};

  if (!apiKey || !authDomain || !projectId || !appId || projectId === 'remixed-project-id') {
    throw new Error(
      'Firebase client configuration is missing or contains placeholder values. Provision Firebase before authenticating.'
    );
  }

  const appOptions: FirebaseOptions = {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
  };

  const databaseId =
    firestoreDatabaseId && firestoreDatabaseId !== 'remixed-firestore-database-id'
      ? firestoreDatabaseId
      : '(default)';

  return {
    firebaseAppOptions: appOptions,
    validatedDatabaseId: databaseId,
  };
})();

let verifiedAppInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let firestoreInstance: Firestore | null = null;
let authInitPromise: Promise<Auth> | null = null;

/**
 * Verifies and initializes the Firebase App singleton before Auth or Firestore use it.
 */
export function getVerifiedFirebaseApp(): FirebaseApp {
  if (verifiedAppInstance) {
    return verifiedAppInstance;
  }

  const candidate = getApps().length === 0 ? initializeApp(firebaseAppOptions) : getApp();
  if (
    !candidate ||
    !candidate.name ||
    !candidate.options?.apiKey ||
    !candidate.options?.authDomain ||
    !candidate.options?.projectId ||
    !candidate.options?.appId
  ) {
    throw new Error('Firebase App instance verification failed: missing required app options.');
  }

  verifiedAppInstance = candidate;
  return verifiedAppInstance;
}

/**
 * Initializes and returns the Firebase Auth singleton after Firebase App is verified,
 * using resilient web persistence (browserLocal -> browserSession -> inMemory).
 */
export function getVerifiedAuth(): Auth {
  const verifiedApp = getVerifiedFirebaseApp();
  if (getApps().length === 0 || !verifiedApp?.name) {
    throw new Error('Firebase App instance must be initialized before accessing getAuth().');
  }

  if (!authInstance) {
    try {
      authInstance = initializeAuth(verifiedApp, {
        persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      });
    } catch (err: any) {
      if (err?.code && err.code !== 'auth/already-initialized') {
        console.warn('Firebase initializeAuth fallback to getAuth:', err);
      }
      authInstance = getAuth(verifiedApp);
    }
  }
  if (authInstance.app.name !== verifiedApp.name) {
    throw new Error('Firebase Auth is bound to a mismatched Firebase App instance.');
  }
  return authInstance;
}

// Strict initialization ordering: Firebase App -> Firebase Auth -> Firestore
export const app: FirebaseApp = getVerifiedFirebaseApp();
export const auth: Auth = getVerifiedAuth();

/**
 * Guarantees the Firebase App is verified, Auth persistence is settled,
 * and auth state is ready before any provider interaction.
 */
export function ensureAuthInitialized(forceReverify = false): Promise<Auth> {
  if (forceReverify) {
    authInitPromise = null;
  }

  if (!authInitPromise) {
    authInitPromise = (async () => {
      const verifiedApp = getVerifiedFirebaseApp();
      const verifiedAuth = getVerifiedAuth();
      if (verifiedAuth.app.name !== verifiedApp.name) {
        throw new Error('Firebase Auth is bound to an unverified App instance.');
      }

      if (typeof verifiedAuth.authStateReady === 'function') {
        try {
          await verifiedAuth.authStateReady();
        } catch (err) {
          console.warn('Firebase auth state readiness fallback:', err);
          try {
            await setPersistence(verifiedAuth, browserLocalPersistence);
          } catch {
            await setPersistence(verifiedAuth, inMemoryPersistence).catch(() => {});
          }
        }
      }

      return verifiedAuth;
    })();
  }

  return authInitPromise;
}

void ensureAuthInitialized();

function createFirestoreInstance(): Firestore {
  if (firestoreInstance) return firestoreInstance;
  const verifiedApp = getVerifiedFirebaseApp();
  const isBrowser = typeof window !== 'undefined';
  const settings = {
    ...(isBrowser ? { experimentalForceLongPolling: true, useFetchStreams: false } : {}),
    ignoreUndefinedProperties: true,
  } as FirestoreSettings;

  try {
    firestoreInstance =
      validatedDatabaseId === '(default)'
        ? initializeFirestore(verifiedApp, settings)
        : initializeFirestore(verifiedApp, settings, validatedDatabaseId);
  } catch {
    firestoreInstance =
      validatedDatabaseId === '(default)'
        ? getFirestore(verifiedApp)
        : getFirestore(verifiedApp, validatedDatabaseId);
  }
  return firestoreInstance;
}

export const db: Firestore = createFirestoreInstance();

export async function testConnection() {
  if (typeof window === 'undefined') {
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// Only Google Sign-In and Email/Password providers are supported in RangeCraft.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export type AuthProviderKind = 'google' | 'emailPassword';

export interface AuthProviderStatus {
  supported: boolean;
  enabled: boolean;
  reason?: string;
}

export interface AuthProviderCapabilities {
  google: AuthProviderStatus;
  emailPassword: AuthProviderStatus;
  checkedAt: number;
}

export class AuthProviderUnavailableError extends Error {
  code = 'auth/operation-not-allowed';
  provider: AuthProviderKind;
  capabilities: AuthProviderCapabilities;

  constructor(provider: AuthProviderKind, capabilities: AuthProviderCapabilities, message?: string) {
    super(
      message ||
        (provider === 'google'
          ? 'Google sign-in is currently disabled or unsupported in this environment.'
          : 'Email/Password sign-in is currently disabled in this Firebase project.')
    );
    this.name = 'AuthProviderUnavailableError';
    this.provider = provider;
    this.capabilities = capabilities;
  }
}

const PROVIDER_CACHE_TTL_MS = 60_000;
let cachedCapabilities: AuthProviderCapabilities | null = null;
let capabilitiesInFlight: Promise<AuthProviderCapabilities> | null = null;

function isOperationNotAllowedMessage(message: unknown): boolean {
  const text = String(message || '').toUpperCase();
  return (
    text.includes('OPERATION_NOT_ALLOWED') ||
    text.includes('OPERATION-NOT-ALLOWED') ||
    text.includes('ADMIN_ONLY_OPERATION') ||
    text.includes('ADMIN-RESTRICTED-OPERATION') ||
    text.includes('CONFIGURATION_NOT_FOUND')
  );
}

function isInvalidProjectConfigMessage(message: unknown): boolean {
  const text = String(message || '').toUpperCase();
  return text.includes('API_KEY_INVALID') || text.includes('PROJECT_NOT_FOUND');
}

function isEmailPasswordActiveResponse(message: unknown): boolean {
  const text = String(message || '').toUpperCase();
  return (
    text.includes('INVALID_LOGIN_CREDENTIALS') ||
    text.includes('EMAIL_NOT_FOUND') ||
    text.includes('INVALID_PASSWORD') ||
    text.includes('USER_DISABLED') ||
    text.includes('TOO_MANY_ATTEMPTS_TRY_LATER')
  );
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isOperationNotAllowedError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof AuthProviderUnavailableError) return true;
  const code = String((err as any)?.code || '').toLowerCase();
  const message = (err as any)?.message;
  return (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation' ||
    isOperationNotAllowedMessage(message)
  );
}

export function getCachedAuthProviderCapabilities(): AuthProviderCapabilities | null {
  if (!cachedCapabilities) return null;
  if (Date.now() - cachedCapabilities.checkedAt > PROVIDER_CACHE_TTL_MS) {
    return null;
  }
  return cachedCapabilities;
}

async function probeProvidersViaServer(forceRefresh: boolean): Promise<AuthProviderCapabilities | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }
  try {
    const res = await fetchWithTimeout(
      `/api/auth/providers${forceRefresh ? '?refresh=true' : ''}`,
      { method: 'GET' },
      5000
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (
      data &&
      typeof data.google?.enabled === 'boolean' &&
      typeof data.emailPassword?.enabled === 'boolean'
    ) {
      return {
        google: data.google,
        emailPassword: data.emailPassword,
        checkedAt: typeof data.checkedAt === 'number' ? data.checkedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function probeGoogleProviderDirect(apiKey: string, authDomain: string): Promise<AuthProviderStatus> {
  const hasBrowserWindow = typeof window !== 'undefined' && typeof fetch === 'function';
  if (!hasBrowserWindow) {
    return { supported: false, enabled: false, reason: 'Browser popup environment unavailable.' };
  }

  try {
    const res = await fetchWithTimeout(
      `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'provider-check@example.com',
          continueUri: `https://${authDomain}`,
          providerId: 'google.com',
        }),
      },
      6000
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.authUri) {
      return { supported: true, enabled: true };
    }
    const errMsg = data?.error?.message;
    if (isInvalidProjectConfigMessage(errMsg)) {
      return {
        supported: false,
        enabled: false,
        reason: 'Firebase API key or project configuration is invalid.',
      };
    }
    if (isOperationNotAllowedMessage(errMsg) || res.ok) {
      return {
        supported: true,
        enabled: false,
        reason: 'Google sign-in is disabled in Firebase Console (Authentication → Sign-in method).',
      };
    }
    return { supported: true, enabled: true };
  } catch {
    return { supported: true, enabled: true };
  }
}

async function probeEmailPasswordProviderDirect(apiKey: string): Promise<AuthProviderStatus> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return { supported: false, enabled: false, reason: 'Browser environment unavailable.' };
  }

  try {
    const res = await fetchWithTimeout(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'provider-check@invalid.example',
          password: 'provider-check-invalid',
        }),
      },
      6000
    );
    const data = await res.json().catch(() => ({}));
    const errMsg = data?.error?.message;
    if (isInvalidProjectConfigMessage(errMsg)) {
      return {
        supported: false,
        enabled: false,
        reason: 'Firebase API key or project configuration is invalid.',
      };
    }
    if (isOperationNotAllowedMessage(errMsg)) {
      return {
        supported: true,
        enabled: false,
        reason: 'Email/Password sign-in is disabled in Firebase Console (Authentication → Sign-in method).',
      };
    }
    if (res.ok || isEmailPasswordActiveResponse(errMsg)) {
      return { supported: true, enabled: true };
    }
    return { supported: true, enabled: true };
  } catch {
    return { supported: true, enabled: true };
  }
}

/**
 * Checks whether Google and Email/Password providers are supported and enabled in the verified
 * Firebase project before rendering Auth UI components or initiating login/signup flows.
 */
export async function checkAuthProviderCapabilities(forceRefresh = false): Promise<AuthProviderCapabilities> {
  const verifiedApp = getVerifiedFirebaseApp();
  await ensureAuthInitialized(forceRefresh);

  const freshCache = !forceRefresh ? getCachedAuthProviderCapabilities() : null;
  if (freshCache) {
    return freshCache;
  }

  if (!forceRefresh && capabilitiesInFlight) {
    return capabilitiesInFlight;
  }

  const apiKey = String(verifiedApp.options.apiKey || '');
  const authDomain = String(verifiedApp.options.authDomain || '');

  capabilitiesInFlight = (async () => {
    try {
      const serverCaps = await probeProvidersViaServer(forceRefresh);
      if (serverCaps) {
        cachedCapabilities = serverCaps;
        return serverCaps;
      }

      const [google, emailPassword] = await Promise.all([
        probeGoogleProviderDirect(apiKey, authDomain),
        probeEmailPasswordProviderDirect(apiKey),
      ]);
      const result: AuthProviderCapabilities = {
        google,
        emailPassword,
        checkedAt: Date.now(),
      };
      cachedCapabilities = result;
      return result;
    } finally {
      capabilitiesInFlight = null;
    }
  })();

  return capabilitiesInFlight;
}

export function markAuthProviderDisabled(provider: AuthProviderKind, reason?: string): AuthProviderCapabilities {
  const base: AuthProviderCapabilities = cachedCapabilities || {
    google: { supported: true, enabled: true },
    emailPassword: { supported: true, enabled: true },
    checkedAt: Date.now(),
  };

  cachedCapabilities = {
    ...base,
    [provider]: {
      supported: true,
      enabled: false,
      reason:
        reason ||
        (provider === 'google'
          ? 'Google sign-in is disabled in Firebase Console (Authentication → Sign-in method).'
          : 'Email/Password sign-in is disabled in Firebase Console (Authentication → Sign-in method).'),
    },
    checkedAt: Date.now(),
  };
  return cachedCapabilities;
}

/**
 * Guards every Google or Email/Password auth action:
 * 1) Ensures the Firebase App is verified and Auth persistence is ready.
 * 2) Checks that the requested provider is supported & enabled before calling Firebase Auth.
 * 3) On `auth/operation-not-allowed`, retries once after re-verifying App/Auth & capabilities;
 *    if still disabled, updates cached capability state and throws AuthProviderUnavailableError.
 */
export async function runAuthWithProviderGuard<T>(
  provider: AuthProviderKind,
  operation: (verifiedAuth: Auth) => Promise<T>
): Promise<T> {
  const verifiedAuth = await ensureAuthInitialized();
  const capabilities = await checkAuthProviderCapabilities();

  if (!capabilities[provider].supported || !capabilities[provider].enabled) {
    throw new AuthProviderUnavailableError(provider, capabilities, capabilities[provider].reason);
  }

  try {
    return await operation(verifiedAuth);
  } catch (err: any) {
    if (isOperationNotAllowedError(err)) {
      const reverifiedAuth = await ensureAuthInitialized(true);
      const refreshedCapabilities = await checkAuthProviderCapabilities(true);

      if (!refreshedCapabilities[provider].supported || !refreshedCapabilities[provider].enabled) {
        const updated = markAuthProviderDisabled(provider, refreshedCapabilities[provider].reason);
        throw new AuthProviderUnavailableError(provider, updated, updated[provider].reason);
      }

      try {
        return await operation(reverifiedAuth);
      } catch (retryErr: any) {
        if (isOperationNotAllowedError(retryErr)) {
          const updated = markAuthProviderDisabled(provider);
          throw new AuthProviderUnavailableError(provider, updated, updated[provider].reason);
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

export const AI_TOPUP_PACK = {
  id: 'ai_topup_50',
  name: 'Scenario Simulation Top-Up (+50 Runs)',
  runs: 50,
  priceAud: 29,
  description: 'Non-expiring scenario planning credits that stack cleanly on top of your monthly plan allowance.',
};

export const PRICING_PLANS = [
  {
    id: 'free_trial' as SubscriptionTier,
    name: 'Free Forever',
    priceAud: 0,
    annualPriceAud: 0,
    billingPeriod: 'month' as const,
    badgeLabel: 'RISK-FREE EVALUATION',
    tagline: 'Validate margin on 1 product and preview your promotional calendar risk-free.',
    features: [
      { text: '1 active product & margin waterfall check', included: true },
      { text: 'H1 (Q1 & Q2) promotional calendar preview', included: true },
      { text: '1 AI scenario run per month', included: true },
      { text: 'Basic custom rule spacing alerts', included: true },
      { text: 'Watermarked PDF export', included: true },
    ],
    ctaText: 'Start Free',
  },
  {
    id: 'starter_plan' as SubscriptionTier,
    name: 'Starter',
    priceAud: 59,
    annualPriceAud: 590,
    billingPeriod: 'month' as const,
    badgeLabel: 'PROFIT RECOVERY ESSENTIALS',
    tagline: 'For emerging FMCG suppliers replacing brittle spreadsheets with promotional clarity.',
    features: [
      { text: 'Full 52-week calendar with drag-and-drop reslotting', included: true, highlight: true },
      { text: 'Margin simulator & live per-unit waterfall', included: true, highlight: true },
      { text: 'Custom scheduling rules check (hiatus & clashes)', included: true, highlight: true },
      { text: '30 automated scenario runs per month', included: true },
      { text: 'Up to 150 active SKUs & CSV import · clean PDF export', included: true },
    ],
    ctaText: 'Choose Starter',
  },
  {
    id: 'pro_planner' as SubscriptionTier,
    name: 'Growth',
    priceAud: 149,
    annualPriceAud: 1490,
    billingPeriod: 'month' as const,
    popularBadge: 'MOST POPULAR · 14-DAY FREE TRIAL',
    badgeLabel: 'MOST POPULAR · 14-DAY FREE TRIAL',
    tagline: 'For growing FMCG commercial teams protecting margin and winning retail buyer reviews.',
    features: [
      { text: 'Everything in Starter (up to 1,000 active SKUs)', included: true, highlight: true },
      { text: 'Trade spend & scan rebate modelling across channels', included: true, highlight: true },
      { text: 'Commercial Insights & profit recovery alerts', included: true, highlight: true },
      { text: '1-click custom rule conflict resolution (52 weeks)', included: true, highlight: true },
      { text: 'Buyer-ready JBP report in PDF & Excel', included: true, highlight: true },
      { text: 'B2B CRM, trading terms & wholesale order tracking', included: true, highlight: true },
    ],
    ctaText: 'Start 14-Day Free Trial',
  },
  {
    id: 'enterprise_tier' as SubscriptionTier,
    name: 'Enterprise',
    priceAud: 0,
    annualPriceAud: 0,
    billingPeriod: 'month' as const,
    badgeLabel: 'TAILORED COMMERCIAL OS',
    tagline: 'For national manufacturers and distributors managing multi-brand retail portfolios.',
    features: [
      { text: 'Everything in Growth (up to 5,000 SKUs)', included: true, highlight: true },
      { text: 'Custom ERP & POS data ingestion scoped to your team', included: true, highlight: true },
      { text: 'Custom channel rules & multi-team permissions', included: true, highlight: true },
      { text: 'Tailored JBP review packs & commercial onboarding', included: true },
    ],
    ctaText: 'Book a Demo',
  },
];

function isPermissionDeniedError(err: unknown): boolean {
  const code = (err as any)?.code;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function clampString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  return val.slice(0, maxLen);
}

function clampNumber(val: unknown, minVal: number, maxVal: number, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(minVal, Math.min(maxVal, num));
}

function buildBlueprintUserPayload(profile: Partial<UserProfile>, includeIdentity: boolean): Record<string, any> {
  const payload: Record<string, any> = {};
  if (includeIdentity) {
    if (profile.uid) payload.uid = clampString(profile.uid, 128);
    if (profile.createdAt) payload.createdAt = clampString(profile.createdAt, 64);
  }
  if (profile.email !== undefined) payload.email = clampString(profile.email, 254) || '';
  if (profile.displayName !== undefined) payload.displayName = clampString(profile.displayName, 120) || 'Australian Category Planner';
  if (profile.firstName) payload.firstName = clampString(profile.firstName, 80);
  if (profile.lastName) payload.lastName = clampString(profile.lastName, 80);
  if (profile.phoneNumber) payload.phoneNumber = clampString(profile.phoneNumber, 40);
  if (profile.companyName) payload.companyName = clampString(profile.companyName, 160);
  if (profile.abn) payload.abn = clampString(profile.abn, 32);
  if (profile.streetAddress) payload.streetAddress = clampString(profile.streetAddress, 200);
  if (profile.houseNumber) payload.houseNumber = clampString(profile.houseNumber, 40);
  if (profile.country) payload.country = clampString(profile.country, 80);
  if (profile.acceptedTermsAt) payload.acceptedTermsAt = clampString(profile.acceptedTermsAt, 64);
  if (profile.jobRole) payload.jobRole = clampString(profile.jobRole, 100);
  if (includeIdentity) {
    payload.subscriptionTier = 'free_trial';
    payload.subscriptionStatus = 'active';
    payload.aiGenerationsRemaining = 1;
    payload.aiMonthlyAllowance = 1;
    payload.aiTopUpCredits = 0;
    payload.unlimitedAi = false;
    payload.canExportPdf = false;
    payload.canAutoReslot = false;
    payload.maxSkusAllowed = 1;
    payload.trialUsed = false;
  }
  if (profile.lastLoginAt) payload.lastLoginAt = clampString(profile.lastLoginAt, 64);

  return sanitizeFirestoreData(payload);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Recursively removes all `undefined` values from an object or array,
 * which are rejected by Firestore setDoc and updateDoc calls.
 */
export function sanitizeFirestoreData<T>(data: T): T {
  if (data === undefined) return null as any;
  if (data === null || typeof data !== 'object') return data;

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeFirestoreData(item)) as any;
  }

  const cleanObj: Record<string, any> = {};
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value !== undefined) {
      cleanObj[key] = sanitizeFirestoreData(value);
    }
  }
  return cleanObj as T;
}

async function syncExpiredTrialIfNeeded(userRef: ReturnType<typeof doc>, data: Partial<UserProfile>, path: string): Promise<Partial<UserProfile>> {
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
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  }
  return resolved;
}

// Helper to create or get user document
export async function syncUserProfile(
  user: FirebaseUser | UserProfile | { uid: string; email?: string | null; displayName?: string | null }
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const typedUser = user as Partial<UserProfile>;
  const defaultProfile: UserProfile = {
    uid: clampString(user.uid, 128) || user.uid,
    email: clampString(user.email || '', 254) || '',
    displayName:
      clampString(user.displayName || user.email?.split('@')[0] || 'Australian Category Planner', 120) ||
      'Australian Category Planner',
    ...(typedUser.firstName ? { firstName: clampString(typedUser.firstName, 80) } : {}),
    ...(typedUser.lastName ? { lastName: clampString(typedUser.lastName, 80) } : {}),
    ...(typedUser.phoneNumber ? { phoneNumber: clampString(typedUser.phoneNumber, 40) } : {}),
    ...(typedUser.companyName ? { companyName: clampString(typedUser.companyName, 160) } : {}),
    ...(typedUser.abn ? { abn: clampString(typedUser.abn, 32) } : {}),
    ...(typedUser.streetAddress ? { streetAddress: clampString(typedUser.streetAddress, 200) } : {}),
    ...(typedUser.houseNumber ? { houseNumber: clampString(typedUser.houseNumber, 40) } : {}),
    ...(typedUser.country ? { country: clampString(typedUser.country, 80) } : {}),
    ...(typedUser.acceptedTermsAt ? { acceptedTermsAt: clampString(typedUser.acceptedTermsAt, 64) } : {}),
    ...(typedUser.jobRole ? { jobRole: clampString(typedUser.jobRole, 100) } : {}),
    subscriptionTier: typedUser.subscriptionTier || 'free_trial',
    subscriptionStatus: typedUser.subscriptionStatus || 'active',
    aiGenerationsRemaining: clampNumber(typedUser.aiGenerationsRemaining, 0, 1000000, 1),
    aiMonthlyAllowance: clampNumber(
      typedUser.aiMonthlyAllowance,
      0,
      1000000,
      typedUser.subscriptionTier === 'enterprise_tier'
        ? 999999
        : typedUser.subscriptionTier === 'pro_planner'
        ? 150
        : typedUser.subscriptionTier === 'starter_plan'
        ? 30
        : 1
    ),
    aiTopUpCredits: clampNumber(typedUser.aiTopUpCredits, 0, 100000, 0),
    unlimitedAi: typedUser.unlimitedAi ?? false,
    canExportPdf: typedUser.canExportPdf ?? false,
    canAutoReslot: typedUser.canAutoReslot ?? false,
    maxSkusAllowed: clampNumber(typedUser.maxSkusAllowed, 0, 100000, 1),
    unlockedExports: (typedUser.unlockedExports || []).slice(0, 100),
    trialExpiresAt: '',
    ...(typedUser.trialUsed !== undefined ? { trialUsed: typedUser.trialUsed } : {}),
    createdAt: typedUser.createdAt || new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };

  try {
    await ensureAuthInitialized();
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      return defaultProfile;
    }

    const userRef = doc(db, 'users', user.uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.GET, path);
      }
      console.warn('Firestore user fetch notice, using cached/local profile:', err);
    }

    if (snap && snap.exists()) {
      const data = snap.data() as UserProfile;
      const merged: UserProfile = {
        ...data,
        ...(typedUser.firstName ? { firstName: clampString(typedUser.firstName, 80) } : {}),
        ...(typedUser.lastName ? { lastName: clampString(typedUser.lastName, 80) } : {}),
        ...(typedUser.phoneNumber ? { phoneNumber: clampString(typedUser.phoneNumber, 40) } : {}),
        ...(typedUser.companyName ? { companyName: clampString(typedUser.companyName, 160) } : {}),
        ...(typedUser.abn ? { abn: clampString(typedUser.abn, 32) } : {}),
        ...(typedUser.streetAddress ? { streetAddress: clampString(typedUser.streetAddress, 200) } : {}),
        ...(typedUser.houseNumber ? { houseNumber: clampString(typedUser.houseNumber, 40) } : {}),
        ...(typedUser.country ? { country: clampString(typedUser.country, 80) } : {}),
        ...(typedUser.acceptedTermsAt ? { acceptedTermsAt: clampString(typedUser.acceptedTermsAt, 64) } : {}),
        ...(typedUser.jobRole ? { jobRole: clampString(typedUser.jobRole, 100) } : {}),
        ...(typedUser.displayName ? { displayName: clampString(typedUser.displayName, 120)! } : {}),
        lastLoginAt: new Date().toISOString(),
      };
      try {
        const updatePayload = buildBlueprintUserPayload(merged, false);
        await updateDoc(userRef, updatePayload);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
        console.warn('Firestore lastLoginAt update error:', err);
      }
      const resolvedEntitlements = await syncExpiredTrialIfNeeded(userRef, merged, path);
      return { ...merged, ...resolvedEntitlements };
    }

    try {
      await setDoc(userRef, buildBlueprintUserPayload(defaultProfile, true));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
      console.warn('Firestore setDoc user error:', err);
    }

    return { ...defaultProfile, ...resolveClientEntitlements(defaultProfile) };
  } catch (err: any) {
    if (isPermissionDeniedError(err)) {
      throw err;
    }
    console.warn('syncUserProfile error:', err);
    return defaultProfile;
  }
}

export async function saveUserProfileToCloud(profile: UserProfile): Promise<void> {
  const path = `users/${profile.uid}`;
  try {
    await ensureAuthInitialized();
    if (auth.currentUser && auth.currentUser.uid === profile.uid) {
      const userRef = doc(db, 'users', profile.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        await updateDoc(userRef, buildBlueprintUserPayload(profile, false));
      } else {
        await setDoc(userRef, buildBlueprintUserPayload(profile, true));
      }
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    console.warn('saveUserProfileToCloud error:', err);
  }
}

// Save user's 52-week plan to Firestore
export async function saveUserPlanToCloud(uid: string, plan: WeekPromotion[]) {
  await ensureAuthInitialized();
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const path = `users/${uid}/plans/active_plan`;
  try {
    const planRef = doc(db, 'users', uid, 'plans', 'active_plan');
    await setDoc(
      planRef,
      sanitizeFirestoreData({
        promotions: plan.slice(0, 60),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    console.warn('saveUserPlanToCloud notice:', err);
  }
}

// Load user's 52-week plan from Firestore
export async function loadUserPlanFromCloud(uid: string): Promise<WeekPromotion[] | null> {
  await ensureAuthInitialized();
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
  const path = `users/${uid}/plans/active_plan`;
  try {
    const planRef = doc(db, 'users', uid, 'plans', 'active_plan');
    const snap = await getDoc(planRef);
    if (snap.exists()) {
      return snap.data().promotions as WeekPromotion[];
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    console.warn('loadUserPlanFromCloud notice:', err);
  }
  return null;
}

// Save user's multi-catalogs to Firestore
export async function saveUserCatalogsToCloud(uid: string, catalogs: SkuCatalog[]) {
  await ensureAuthInitialized();
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const path = `users/${uid}/catalogs/active_catalogs`;
  try {
    const catalogsRef = doc(db, 'users', uid, 'catalogs', 'active_catalogs');
    await setDoc(
      catalogsRef,
      sanitizeFirestoreData({
        catalogs: catalogs.slice(0, 50),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    console.warn('saveUserCatalogsToCloud notice:', err);
  }
}

// Load user's multi-catalogs from Firestore
export async function loadUserCatalogsFromCloud(uid: string): Promise<SkuCatalog[] | null> {
  await ensureAuthInitialized();
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
  const path = `users/${uid}/catalogs/active_catalogs`;
  try {
    const catalogsRef = doc(db, 'users', uid, 'catalogs', 'active_catalogs');
    const snap = await getDoc(catalogsRef);
    if (snap.exists()) {
      return snap.data().catalogs as SkuCatalog[];
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    console.warn('loadUserCatalogsFromCloud notice:', err);
  }
  return null;
}
