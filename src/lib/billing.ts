// Client-side Firestore billing, PayPal Orders v2 capture, receipts, and trial helpers.
import { sendEmailVerification } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  ensureAuthInitialized,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { resolveClientEntitlements } from '../utils/entitlements';
import {
  computeAudGstBreakdown,
  resolveCatalogItem,
} from '../shared/commercialCatalog';
import type {
  CheckoutLineItem,
  CheckoutPlanType,
  OrderReceipt,
  OrderReceiptLineItem,
  UserProfile,
} from '../types';

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const GUEST_SESSION_KEY = 'rangecraft_guest_session';
const GUEST_PENDING_KEY = 'rangecraft_guest_pending_entitlements';
const PENDING_PAYPAL_CHECKOUT_KEY = 'rangecraft_pending_paypal_checkout_v1';
const ORDER_RECEIPTS_PREFIX = 'rangecraft_order_receipts_';
export const GUEST_LOCAL_UID = 'guest-local';

export interface PendingGuestCheckout {
  planKey?: 'starter_plan' | 'pro_planner';
  isTrial?: boolean;
  trialExpiresAt?: string;
  topUpPacksCount?: number;
  unlockedExports?: string[];
  updatedAt: string;
}

export interface PayPalRuntimeConfig {
  enabled: boolean;
  env: 'sandbox' | 'live';
  clientId: string | null;
  currency: 'AUD';
  subscriptionsConfigured: boolean;
  webhookConfigured: boolean;
  missingEnvVars: string[];
}

export interface BillingProfileInput {
  firstName?: string;
  lastName?: string;
  companyName?: string;
  abn?: string;
  streetAddress?: string;
  country?: string;
  phoneNumber?: string;
  acceptedTermsAt?: string;
}

export interface CreatePayPalOrderResponse {
  orderId: string;
  referenceId: string;
  status: string;
  approveUrl: string | null;
  totalAud: number;
  subtotalExGstAud: number;
  gstAud: number;
  currency: 'AUD';
  items: Array<{
    id: string;
    name: string;
    category: 'subscription' | 'credits' | 'service' | 'export';
    billingCycle: 'monthly' | 'one_off';
    unitPriceAud: number;
    quantity: number;
    lineTotalAud: number;
  }>;
}

interface PendingPayPalCheckoutRecord {
  orderId: string;
  items: CheckoutLineItem[];
  billingDetails?: BillingProfileInput;
  createdAt: string;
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

export async function getPayPalConfig(): Promise<PayPalRuntimeConfig> {
  try {
    const resp = await fetch('/api/paypal/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const data = await resp.json();
    return {
      enabled: Boolean(data?.enabled),
      env: data?.env === 'live' ? 'live' : 'sandbox',
      clientId: typeof data?.clientId === 'string' ? data.clientId : null,
      currency: 'AUD',
      subscriptionsConfigured: Boolean(data?.subscriptionsConfigured),
      webhookConfigured: Boolean(data?.webhookConfigured),
      missingEnvVars: Array.isArray(data?.missingEnvVars) ? data.missingEnvVars : [],
    };
  } catch {
    return {
      enabled: false,
      env: 'sandbox',
      clientId: null,
      currency: 'AUD',
      subscriptionsConfigured: false,
      webhookConfigured: false,
      missingEnvVars: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'],
    };
  }
}

export async function paymentsEnabled(): Promise<boolean> {
  const config = await getPayPalConfig();
  return config.enabled;
}

export function getOrderReceipts(uid?: string | null): OrderReceipt[] {
  if (!uid || uid === GUEST_LOCAL_UID || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${ORDER_RECEIPTS_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOrderReceipt(uid: string, receipt: OrderReceipt): void {
  if (!uid || uid === GUEST_LOCAL_UID || typeof window === 'undefined') return;
  try {
    const existing = getOrderReceipts(uid);
    const deduped = existing.filter(
      (r) => r.paypalOrderId !== receipt.paypalOrderId && r.id !== receipt.id
    );
    const next = [receipt, ...deduped].slice(0, 50);
    localStorage.setItem(`${ORDER_RECEIPTS_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function savePendingPayPalCheckout(record: PendingPayPalCheckoutRecord): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PENDING_PAYPAL_CHECKOUT_KEY, JSON.stringify(record));
  } catch {
    // ignore
  }
}

function loadPendingPayPalCheckout(): PendingPayPalCheckoutRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_PAYPAL_CHECKOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    return parsed as PendingPayPalCheckoutRecord;
  } catch {
    return null;
  }
}

function clearPendingPayPalCheckout(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_PAYPAL_CHECKOUT_KEY);
  } catch {
    // ignore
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

function sanitizeProfilePatch(details?: BillingProfileInput): Partial<UserProfile> {
  if (!details) return {};
  const patch: Partial<UserProfile> = {};
  const clip = (val: string | undefined, maxLen: number) =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : undefined;

  const firstName = clip(details.firstName, 64);
  const lastName = clip(details.lastName, 64);
  const companyName = clip(details.companyName, 160);
  const abn = clip(details.abn, 32);
  const streetAddress = clip(details.streetAddress, 160);
  const country = clip(details.country, 64);
  const phoneNumber = clip(details.phoneNumber, 40);
  const acceptedTermsAt = clip(details.acceptedTermsAt, 64);

  if (firstName !== undefined && firstName !== '') patch.firstName = firstName;
  if (lastName !== undefined && lastName !== '') patch.lastName = lastName;
  if (firstName || lastName) {
    const combined = `${firstName || ''} ${lastName || ''}`.trim();
    if (combined) patch.displayName = combined.slice(0, 120);
  }
  if (companyName !== undefined && companyName !== '') patch.companyName = companyName;
  if (abn !== undefined && abn !== '') patch.abn = abn;
  if (streetAddress !== undefined && streetAddress !== '') patch.streetAddress = streetAddress;
  if (country !== undefined && country !== '') patch.country = country;
  if (phoneNumber !== undefined && phoneNumber !== '') patch.phoneNumber = phoneNumber;
  if (acceptedTermsAt !== undefined && acceptedTermsAt !== '') patch.acceptedTermsAt = acceptedTermsAt;

  return patch;
}

async function applyVerifiedOrderEntitlements(
  uid: string,
  items: CheckoutLineItem[],
  billingDetails?: BillingProfileInput
): Promise<Partial<UserProfile>> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const combinedUpdates: Partial<UserProfile> = {};

  try {
    // 1. Save B2B billing & ABN profile fields if supplied (Action 1: profileEditableKeys)
    const profilePatch = sanitizeProfilePatch(billingDetails);
    if (Object.keys(profilePatch).length > 0) {
      await updateDoc(userRef, profilePatch);
      Object.assign(combinedUpdates, profilePatch);
    }

    // 2. Apply highest subscription item if present (Action 6)
    const subItem =
      items.find((i) => i.id === 'pro_planner') ||
      items.find((i) => i.id === 'starter_plan');

    if (subItem) {
      const tier = subItem.id === 'starter_plan' ? 'starter_plan' : 'pro_planner';
      const allowance = tier === 'starter_plan' ? 30 : 150;
      const subFields: Partial<UserProfile> = {
        subscriptionTier: tier,
        subscriptionStatus: 'active',
        aiGenerationsRemaining: allowance,
        aiMonthlyAllowance: allowance,
        canExportPdf: true,
        canAutoReslot: true,
        maxSkusAllowed: tier === 'starter_plan' ? 150 : 1000,
      };
      await updateDoc(userRef, subFields);
      Object.assign(combinedUpdates, subFields);
    }

    // 3. Apply AI top-up packs in +50 increments so each update strictly obeys Firestore Action 8
    const topUpItem = items.find((i) => i.id === 'ai_topup_50');
    if (topUpItem && topUpItem.quantity > 0) {
      const snap = await getDoc(userRef);
      let runningTopUp = snap.exists() ? Number(snap.data()?.aiTopUpCredits ?? 0) : 0;
      const packs = Math.min(10, Math.max(1, topUpItem.quantity));
      for (let idx = 0; idx < packs; idx++) {
        const nextVal = Math.min(100000, Math.max(0, runningTopUp) + 50);
        if (nextVal === runningTopUp) break;
        await updateDoc(userRef, { aiTopUpCredits: nextVal });
        runningTopUp = nextVal;
      }
      combinedUpdates.aiTopUpCredits = runningTopUp;
    }

    // 4. Apply single exports & advisory service unlocks (Action 7)
    const unlockItems = items.filter(
      (i) => i.category === 'export' || i.category === 'service'
    );
    if (unlockItems.length > 0) {
      const snap = await getDoc(userRef);
      const existing = (snap.exists() ? snap.data()?.unlockedExports : []) || [];
      const nextUnlocked = Array.from(
        new Set([...existing, ...unlockItems.map((i) => i.id)])
      ).slice(0, 100);
      await updateDoc(userRef, { unlockedExports: nextUnlocked });
      combinedUpdates.unlockedExports = nextUnlocked;
    }

    return combinedUpdates;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function createPayPalCheckoutOrder(
  items: Array<{
    id: string;
    name?: string;
    planType?: CheckoutPlanType;
    quantity: number;
  }>,
  meta?: {
    billingDetails?: BillingProfileInput;
    itemSnapshot?: CheckoutLineItem[];
  }
): Promise<CreatePayPalOrderResponse> {
  await ensureAuthInitialized();
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    throw new Error('Please sign in first to initialize a PayPal order.');
  }

  const idToken = await firebaseUser.getIdToken();
  const resp = await fetch('/api/paypal/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      items: items.map((i) => ({
        id: i.id,
        name: i.name,
        planType: i.planType,
        quantity: i.quantity,
      })),
    }),
  });

  const data: any = await resp.json().catch(() => null);
  if (!resp.ok || !data?.orderId) {
    throw new Error(
      data?.error || 'Could not create PayPal checkout order. Please try again.'
    );
  }

  const normalizedSnapshot: CheckoutLineItem[] =
    meta?.itemSnapshot && meta.itemSnapshot.length > 0
      ? meta.itemSnapshot
      : (data.items || []).map((li: any) => {
          const cat = resolveCatalogItem(li.id, li.name);
          return {
            id: li.id,
            name: li.name,
            shortName: cat?.shortName || li.name,
            category: li.category,
            planType: cat?.planType || 'single_export',
            billingCycle: li.billingCycle,
            priceAud: Number(li.unitPriceAud),
            quantity: Number(li.quantity),
            maxQuantity: cat?.maxQuantity || 1,
            description: cat?.description || li.name,
          };
        });

  savePendingPayPalCheckout({
    orderId: String(data.orderId),
    items: normalizedSnapshot,
    billingDetails: meta?.billingDetails,
    createdAt: new Date().toISOString(),
  });

  return data as CreatePayPalOrderResponse;
}

export async function capturePayPalCheckoutOrder(
  orderId: string,
  items: CheckoutLineItem[],
  billingDetails?: BillingProfileInput
): Promise<{ updatedFields: Partial<UserProfile>; receipt: OrderReceipt }> {
  await ensureAuthInitialized();
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    throw new Error('Please sign in first to verify your PayPal payment.');
  }

  const idToken = await firebaseUser.getIdToken();
  const resp = await fetch(
    `/api/paypal/orders/${encodeURIComponent(orderId)}/capture`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  const data: any = await resp.json().catch(() => null);
  if (!resp.ok || !data?.verified) {
    throw new Error(
      data?.error || 'PayPal payment could not be captured or verified.'
    );
  }

  // Reconcile line items from server-parsed manifest first, then local snapshot or custom_id
  let resolvedItems = items;
  if (Array.isArray(data.entitlementGrant) && data.entitlementGrant.length > 0) {
    const serverItems: CheckoutLineItem[] = [];
    data.entitlementGrant.forEach((g: any) => {
      const cat = g?.id ? resolveCatalogItem(String(g.id).trim()) : null;
      if (cat) {
        serverItems.push({
          id: cat.id,
          name: cat.name,
          shortName: cat.shortName,
          category: cat.category,
          planType: cat.planType,
          billingCycle: cat.billingCycle,
          priceAud: cat.priceAud,
          quantity: Math.max(1, Math.min(cat.maxQuantity, Number(g.quantity || 1))),
          maxQuantity: cat.maxQuantity,
          description: cat.description,
        });
      }
    });
    if (serverItems.length > 0) {
      resolvedItems = serverItems;
    }
  } else if ((!resolvedItems || resolvedItems.length === 0) && typeof data.customId === 'string') {
    const manifestPart = String(data.customId).split('|')[1] || '';
    const parsedFromManifest: CheckoutLineItem[] = [];
    manifestPart.split(',').forEach((pair) => {
      const [id, qtyStr] = pair.split(':');
      const cat = id ? resolveCatalogItem(id.trim()) : null;
      if (cat) {
        parsedFromManifest.push({
          id: cat.id,
          name: cat.name,
          shortName: cat.shortName,
          category: cat.category,
          planType: cat.planType,
          billingCycle: cat.billingCycle,
          priceAud: cat.priceAud,
          quantity: Math.max(1, Number(qtyStr || 1)),
          maxQuantity: cat.maxQuantity,
          description: cat.description,
        });
      }
    });
    if (parsedFromManifest.length > 0) {
      resolvedItems = parsedFromManifest;
    }
  }

  const updatedFields = data.alreadyClaimed
    ? await fetchEntitlements()
    : await applyVerifiedOrderEntitlements(
        firebaseUser.uid,
        resolvedItems,
        billingDetails
      );

  const receiptItems: OrderReceiptLineItem[] = resolvedItems.map((i) => ({
    id: i.id,
    name: i.name,
    category: i.category,
    billingCycle: i.billingCycle,
    unitPriceAud: i.priceAud,
    quantity: i.quantity,
    lineTotalAud: Number((i.priceAud * i.quantity).toFixed(2)),
  }));

  const breakdown = computeAudGstBreakdown(Number(data.totalAud || 0));
  const addressParts = [billingDetails?.streetAddress, billingDetails?.country]
    .filter(Boolean)
    .join(', ');

  const receipt: OrderReceipt = {
    id: `RC-INV-${String(data.orderId).slice(-8).toUpperCase()}`,
    paypalOrderId: String(data.orderId),
    paypalCaptureId: String(data.captureId || ''),
    env: data.env === 'live' ? 'live' : 'sandbox',
    status: 'COMPLETED',
    createdAt: String(data.capturedAt || new Date().toISOString()),
    currency: 'AUD',
    totalIncGstAud: breakdown.totalIncGstAud,
    subtotalExGstAud: breakdown.subtotalExGstAud,
    gstAud: breakdown.gstAud,
    payerName:
      `${billingDetails?.firstName || ''} ${billingDetails?.lastName || ''}`.trim() ||
      String(data.payerName || firebaseUser.displayName || 'Customer'),
    payerEmail: String(data.payerEmail || firebaseUser.email || ''),
    billingCompany: billingDetails?.companyName || undefined,
    billingAbn: billingDetails?.abn || undefined,
    billingAddress: addressParts || undefined,
    billingCountry: billingDetails?.country || 'Australia',
    items: receiptItems,
  };

  saveOrderReceipt(firebaseUser.uid, receipt);
  clearPendingPayPalCheckout();

  return { updatedFields, receipt };
}

// Preserved signature: verifies a real PayPal order ID on the server rather than trusting client strings
export async function subscribeWithPayPal(
  planKey: string,
  paypalOrderId?: string
): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  if (!paypalOrderId || !paypalOrderId.trim()) {
    throw new Error('Missing PayPal order reference.');
  }
  const cat = resolveCatalogItem(planKey === 'starter_plan' ? 'starter_plan' : 'pro_planner');
  if (!cat) throw new Error('Invalid subscription tier.');
  const { updatedFields } = await capturePayPalCheckoutOrder(
    paypalOrderId.trim(),
    [
      {
        id: cat.id,
        name: cat.name,
        shortName: cat.shortName,
        category: cat.category,
        planType: cat.planType,
        billingCycle: cat.billingCycle,
        priceAud: cat.priceAud,
        quantity: 1,
        maxQuantity: 1,
        description: cat.description,
      },
    ],
    undefined
  );
  return updatedFields;
}

export async function buyWithPayPal(
  productId: string,
  paypalOrderId?: string
): Promise<Partial<UserProfile>> {
  await ensureAuthInitialized();
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  if (!paypalOrderId || !paypalOrderId.trim()) {
    throw new Error('Missing PayPal order reference.');
  }
  const cat = resolveCatalogItem(productId);
  if (!cat) throw new Error(`Unknown catalog item: ${productId}`);
  const { updatedFields } = await capturePayPalCheckoutOrder(
    paypalOrderId.trim(),
    [
      {
        id: cat.id,
        name: cat.name,
        shortName: cat.shortName,
        category: cat.category,
        planType: cat.planType,
        billingCycle: cat.billingCycle,
        priceAud: cat.priceAud,
        quantity: 1,
        maxQuantity: cat.maxQuantity,
        description: cat.description,
      },
    ],
    undefined
  );
  return updatedFields;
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
    throw new Error(
      'We sent you a verification email. Click its link, then start the trial again.'
    );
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

export type ReturnResult = {
  kind: 'success' | 'info';
  message: string;
  receipt?: OrderReceipt;
} | null;

function cleanPayPalQueryFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    [
      'paypal_return',
      'paypal_cancel',
      'token',
      'PayerID',
      'subscription_id',
      'ba_token',
    ].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(
      null,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  } catch {
    // ignore URL errors
  }
}

export async function handlePayPalReturn(): Promise<ReturnResult> {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const isCancel = params.get('paypal_cancel') === '1';
  const isReturn = params.get('paypal_return') === '1';
  const token = params.get('token');
  const subscriptionId = params.get('subscription_id');

  if (!isCancel && !isReturn && !subscriptionId) {
    return null;
  }

  if (isCancel) {
    cleanPayPalQueryFromUrl();
    clearPendingPayPalCheckout();
    return {
      kind: 'info',
      message: 'PayPal checkout was cancelled. Your order items are still saved.',
    };
  }

  await ensureAuthInitialized();
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    return {
      kind: 'info',
      message: 'Please sign in to complete your PayPal return verification.',
    };
  }

  if (subscriptionId) {
    try {
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch(
        `/api/paypal/subscriptions/${encodeURIComponent(subscriptionId)}/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
      const data: any = await resp.json().catch(() => null);
      cleanPayPalQueryFromUrl();
      if (resp.ok && data?.verified && data?.planKey) {
        const cat = resolveCatalogItem(data.planKey);
        if (cat) {
          await applyVerifiedOrderEntitlements(firebaseUser.uid, [
            {
              id: cat.id,
              name: cat.name,
              shortName: cat.shortName,
              category: cat.category,
              planType: cat.planType,
              billingCycle: cat.billingCycle,
              priceAud: cat.priceAud,
              quantity: 1,
              maxQuantity: 1,
              description: cat.description,
            },
          ]);
        }
        return {
          kind: 'success',
          message: 'PayPal subscription verified and activated!',
        };
      }
      return {
        kind: 'info',
        message: data?.error || 'Could not verify PayPal subscription status.',
      };
    } catch (err: any) {
      cleanPayPalQueryFromUrl();
      return {
        kind: 'info',
        message: err?.message || 'Unable to verify PayPal subscription return.',
      };
    }
  }

  if (token) {
    const pending = loadPendingPayPalCheckout();
    try {
      const result = await capturePayPalCheckoutOrder(
        token,
        pending?.items || [],
        pending?.billingDetails
      );
      cleanPayPalQueryFromUrl();
      return {
        kind: 'success',
        message: `PayPal payment verified (Order ${result.receipt.paypalOrderId})! Tax invoice ${result.receipt.id} is ready in Billing.`,
        receipt: result.receipt,
      };
    } catch (err: any) {
      cleanPayPalQueryFromUrl();
      return {
        kind: 'info',
        message:
          err?.message ||
          'PayPal return detected, but payment capture could not be confirmed.',
      };
    }
  }

  cleanPayPalQueryFromUrl();
  return null;
}
