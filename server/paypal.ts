// Real PayPal billing. The server is the only thing that ever grants a paid plan, an export unlock or AI credits.
// The browser can ask to pay, but it can never say "I paid".
import type { Express, Request, Response } from 'express';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { adminApp, verifyIdToken } from './firestoreStore';
import { rateLimit, requireAuth, type AuthedRequest } from './http';

const ENV = (process.env.PAYPAL_ENV || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox';
const BASE = (process.env.PAYPAL_API_BASE || '').trim() || (ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

const env = (k: string) => (process.env[k] || '').trim();

// ---- Server-side price list. Prices come from here, never from the browser. ----
export const PLAN_CATALOG = {
  starter_plan: { name: 'Starter', priceAud: 59, planEnv: 'PAYPAL_PLAN_STARTER', allowance: 30, maxSkus: 150 },
  pro_planner: { name: 'Growth', priceAud: 149, planEnv: 'PAYPAL_PLAN_GROWTH', allowance: 150, maxSkus: 1000 },
} as const;
type PlanKey = keyof typeof PLAN_CATALOG;

export const ONE_OFF_CATALOG: Record<string, { name: string; priceAud: number; kind: 'export' | 'topup' | 'service' }> = {
  white_label_pdf: { name: 'JBP Executive Strategy PDF', priceAud: 19, kind: 'export' },
  excel_trade_planner: { name: '52-Week Master Trade Excel / CSV Model', priceAud: 19, kind: 'export' },
  sku_deletion_audit: { name: 'SKU Deletion & Range Rationalisation Audit', priceAud: 19, kind: 'export' },
  ai_topup_50: { name: 'Scenario Simulation Top-Up (+50 Runs)', priceAud: 29, kind: 'topup' },
  service_custom_import: { name: 'Product Catalogue & Data Setup', priceAud: 299, kind: 'service' },
  service_accc_audit: { name: 'Promotional Schedule & Rule Audit', priceAud: 450, kind: 'service' },
  service_jbp_review: { name: 'Retail Buyer Pitch & JBP Review', priceAud: 899, kind: 'service' },
};

const FREE_PLAN = {
  subscriptionTier: 'free_trial',
  subscriptionStatus: 'active',
  aiMonthlyAllowance: 1,
  canExportPdf: false,
  canAutoReslot: false,
  maxSkusAllowed: 1,
  unlimitedAi: false,
};

export function paypalEnabled(): boolean {
  return Boolean(
    env('PAYPAL_CLIENT_ID') && env('PAYPAL_CLIENT_SECRET') && env('PAYPAL_WEBHOOK_ID') &&
    env('PAYPAL_PLAN_STARTER') && env('PAYPAL_PLAN_GROWTH') && env('APP_URL'),
  );
}

let dbOverride: any = null;
/** Test hook only: lets the test suite swap in an in-memory database. */
export function __setDbForTests(fake: any) { dbOverride = fake; }
function db() {
  if (dbOverride) return dbOverride;
  return getFirestore(adminApp(), (firebaseConfig as any).firestoreDatabaseId);
}

// ---- PayPal REST helpers ----
let tokenCache: { token: string; exp: number } | null = null;
async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  const basic = Buffer.from(`${env('PAYPAL_CLIENT_ID')}:${env('PAYPAL_CLIENT_SECRET')}`).toString('base64');
  const r = await fetch(`${BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`PayPal auth failed: ${r.status} ${JSON.stringify(j)}`);
  tokenCache = { token: j.access_token, exp: Date.now() + Number(j.expires_in || 300) * 1000 };
  return tokenCache.token;
}

async function pp(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  return { ok: r.ok, status: r.status, json };
}

const appUrl = () => env('APP_URL').replace(/\/+$/, '');
const approveLink = (links: any[] = []) =>
  links.find((l) => l.rel === 'payer-action')?.href || links.find((l) => l.rel === 'approve')?.href || '';

// custom_id carries who is paying and for what. It is signed by PayPal's storage, not editable by the buyer.
const encodeCustom = (uid: string, ref: string) => `${uid}|${ref}`;
function decodeCustom(v?: string): { uid: string; ref: string } | null {
  const i = (v || '').indexOf('|');
  if (i < 1) return null;
  return { uid: v!.slice(0, i), ref: v!.slice(i + 1) };
}

// ---- Granting and revoking (all through the Admin SDK, which bypasses the locked rules) ----
function planFields(planKey: PlanKey, resetCredits: boolean) {
  const p = PLAN_CATALOG[planKey];
  const f: Record<string, unknown> = {
    subscriptionTier: planKey,
    subscriptionStatus: 'active',
    aiMonthlyAllowance: p.allowance,
    canExportPdf: true,
    canAutoReslot: true,
    maxSkusAllowed: p.maxSkus,
    unlimitedAi: false,
  };
  if (resetCredits) f.aiGenerationsRemaining = p.allowance;
  return f;
}

async function recordPayment(id: string, data: Record<string, unknown>): Promise<boolean> {
  // Returns true only the first time. This is what stops a page refresh or a repeated webhook paying twice.
  const ref = db().collection('payments').doc(id);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return false;
    tx.set(ref, { ...data, createdAt: new Date().toISOString() });
    return true;
  });
}

async function grantOneOff(uid: string, productId: string, paymentId: string, extra: Record<string, unknown>) {
  const item = ONE_OFF_CATALOG[productId];
  if (!item) throw new Error(`Unknown product ${productId}`);
  const first = await recordPayment(paymentId, {
    uid, kind: item.kind, productId, name: item.name, amountAud: item.priceAud, currency: 'AUD',
    status: 'completed', ...extra,
  });
  if (!first) return { granted: false };
  if (item.kind === 'export') {
    await db().collection('users').doc(uid).set({ unlockedExports: FieldValue.arrayUnion(productId) }, { merge: true });
  } else if (item.kind === 'topup') {
    await db().collection('users').doc(uid).set({ aiTopUpCredits: FieldValue.increment(50) }, { merge: true });
  }
  return { granted: true };
}

async function revokeOneOff(paymentId: string, reason: string) {
  const ref = db().collection('payments').doc(paymentId);
  const snap = await ref.get();
  if (!snap.exists) return;
  const p = snap.data() as any;
  if (p.status === 'refunded') return;
  await ref.set({ status: 'refunded', refundReason: reason, refundedAt: new Date().toISOString() }, { merge: true });
  const userRef = db().collection('users').doc(p.uid);
  if (p.kind === 'export') {
    await userRef.set({ unlockedExports: FieldValue.arrayRemove(p.productId) }, { merge: true });
  } else if (p.kind === 'topup') {
    const u = (await userRef.get()).data() as any;
    await userRef.set({ aiTopUpCredits: Math.max(0, Number(u?.aiTopUpCredits || 0) - 50) }, { merge: true });
  }
}

async function activateSubscription(uid: string, planKey: PlanKey, subscriptionId: string, sub?: any) {
  const billingRef = db().collection('billing').doc(uid);
  const prev = (await billingRef.get()).data() as any;
  const isNewSub = !prev || prev.subscriptionId !== subscriptionId;
  const nextBilling = sub?.billing_info?.next_billing_time || null;
  await billingRef.set(
    { uid, subscriptionId, planKey, status: 'active', accessUntil: nextBilling, updatedAt: new Date().toISOString() },
    { merge: true },
  );
  await db().collection('users').doc(uid).set(planFields(planKey, isNewSub), { merge: true });
  await recordPayment(`sub_${subscriptionId}`, {
    uid, kind: 'subscription', productId: planKey, name: `${PLAN_CATALOG[planKey].name} plan`,
    amountAud: PLAN_CATALOG[planKey].priceAud, currency: 'AUD', status: 'active', paypalSubscriptionId: subscriptionId,
  });
  // Upgrade or switch: stop billing the old subscription so the customer is never charged twice.
  if (prev?.subscriptionId && prev.subscriptionId !== subscriptionId && prev.status !== 'cancelled') {
    const c = await pp('POST', `/v1/billing/subscriptions/${prev.subscriptionId}/cancel`, { reason: 'Changed plan' });
    if (!c.ok) console.error(`ACTION NEEDED: could not cancel old PayPal subscription ${prev.subscriptionId} for ${uid}`, c.json);
  }
}

async function downgradeToFree(uid: string, status: string) {
  await db().collection('users').doc(uid).set(
    { ...FREE_PLAN, aiGenerationsRemaining: 1 },
    { merge: true },
  );
  await db().collection('billing').doc(uid).set({ status, updatedAt: new Date().toISOString() }, { merge: true });
}

async function findBillingBySubscription(subscriptionId: string) {
  const q = await db().collection('billing').where('subscriptionId', '==', subscriptionId).limit(1).get();
  return q.empty ? null : { uid: q.docs[0].id, ...(q.docs[0].data() as any) };
}

// ---- Confirming a buyer who has just come back from PayPal ----
async function captureAndGrantOrder(orderId: string, requesterUid?: string) {
  const got = await pp('GET', `/v2/checkout/orders/${orderId}`);
  if (!got.ok) throw new Error('Could not find that PayPal order');
  const unit = got.json.purchase_units?.[0];
  const who = decodeCustom(unit?.custom_id);
  if (!who) throw new Error('This PayPal order was not created by RangeCraft');
  if (requesterUid && who.uid !== requesterUid) throw new Error('This payment belongs to a different account');
  const item = ONE_OFF_CATALOG[who.ref];
  if (!item) throw new Error('Unknown product on this order');

  let order = got.json;
  if (order.status === 'APPROVED') {
    const cap = await pp('POST', `/v2/checkout/orders/${orderId}/capture`, {}, { 'PayPal-Request-Id': `cap-${orderId}` });
    if (!cap.ok && cap.json?.details?.[0]?.issue !== 'ORDER_ALREADY_CAPTURED') {
      throw new Error('PayPal could not take the payment');
    }
    order = cap.ok ? cap.json : (await pp('GET', `/v2/checkout/orders/${orderId}`)).json;
  }
  if (order.status !== 'COMPLETED') return { status: order.status, granted: false, productId: who.ref };

  const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
  if (!capture || capture.status !== 'COMPLETED') return { status: 'PENDING', granted: false, productId: who.ref };
  // Never trust the browser for the amount: check what PayPal actually collected.
  if (Number(capture.amount?.value) < item.priceAud || capture.amount?.currency_code !== 'AUD') {
    throw new Error('Paid amount does not match the price');
  }
  const r = await grantOneOff(who.uid, who.ref, capture.id, {
    paypalOrderId: orderId, paypalCaptureId: capture.id, email: order.payer?.email_address || null,
  });
  return { status: 'COMPLETED', granted: r.granted, productId: who.ref };
}

async function confirmSubscription(subscriptionId: string, requesterUid?: string) {
  const got = await pp('GET', `/v1/billing/subscriptions/${subscriptionId}`);
  if (!got.ok) throw new Error('Could not find that PayPal subscription');
  const sub = got.json;
  const who = decodeCustom(sub.custom_id);
  if (!who) throw new Error('This subscription was not created by RangeCraft');
  if (requesterUid && who.uid !== requesterUid) throw new Error('This subscription belongs to a different account');
  const planKey = who.ref as PlanKey;
  if (!PLAN_CATALOG[planKey]) throw new Error('Unknown plan');
  if (sub.plan_id !== env(PLAN_CATALOG[planKey].planEnv)) throw new Error('Subscription plan does not match');
  if (sub.status === 'ACTIVE') {
    await activateSubscription(who.uid, planKey, subscriptionId, sub);
    return { status: 'ACTIVE', planKey };
  }
  return { status: sub.status as string, planKey };
}

// ---- Webhook verification (PayPal checks the signature for us) ----
async function verifyWebhook(req: Request): Promise<boolean> {
  const h = req.headers;
  const r = await pp('POST', '/v1/notifications/verify-webhook-signature', {
    auth_algo: h['paypal-auth-algo'],
    cert_url: h['paypal-cert-url'],
    transmission_id: h['paypal-transmission-id'],
    transmission_sig: h['paypal-transmission-sig'],
    transmission_time: h['paypal-transmission-time'],
    webhook_id: env('PAYPAL_WEBHOOK_ID'),
    webhook_event: req.body,
  });
  return r.ok && r.json.verification_status === 'SUCCESS';
}

async function handleEvent(evt: any) {
  const type: string = evt.event_type;
  const res = evt.resource || {};
  switch (type) {
    case 'CHECKOUT.ORDER.APPROVED':
      await captureAndGrantOrder(res.id);
      break;
    case 'PAYMENT.CAPTURE.COMPLETED': {
      const who = decodeCustom(res.custom_id);
      if (who && ONE_OFF_CATALOG[who.ref]) {
        await grantOneOff(who.uid, who.ref, res.id, { paypalCaptureId: res.id, source: 'webhook' });
      }
      break;
    }
    case 'PAYMENT.CAPTURE.REFUNDED':
    case 'PAYMENT.CAPTURE.REVERSED': {
      // A refund event's resource is the refund; the capture id sits in its links.
      const captureId =
        (res.links || []).map((l: any) => /captures\/([A-Z0-9]+)/.exec(l.href || '')?.[1]).find(Boolean) || res.id;
      await revokeOneOff(captureId, type);
      break;
    }
    case 'BILLING.SUBSCRIPTION.ACTIVATED':
    case 'BILLING.SUBSCRIPTION.RE-ACTIVATED':
    case 'BILLING.SUBSCRIPTION.UPDATED': {
      if (res.status === 'ACTIVE') await confirmSubscription(res.id);
      break;
    }
    case 'BILLING.SUBSCRIPTION.CANCELLED': {
      const b = await findBillingBySubscription(res.id);
      if (b) {
        // Keep access until the end of the period that was already paid for.
        await db().collection('billing').doc(b.uid).set(
          { status: 'cancelled', cancelledAt: new Date().toISOString(), accessUntil: b.accessUntil || res.billing_info?.next_billing_time || new Date().toISOString() },
          { merge: true },
        );
        await db().collection('users').doc(b.uid).set({ subscriptionStatus: 'cancelled' }, { merge: true });
      }
      break;
    }
    case 'BILLING.SUBSCRIPTION.SUSPENDED':
    case 'BILLING.SUBSCRIPTION.PAYMENT.FAILED': {
      const b = await findBillingBySubscription(res.id);
      if (b) {
        await db().collection('users').doc(b.uid).set({ subscriptionStatus: 'past_due' }, { merge: true });
        await db().collection('billing').doc(b.uid).set({ status: 'past_due', updatedAt: new Date().toISOString() }, { merge: true });
      }
      break;
    }
    case 'BILLING.SUBSCRIPTION.EXPIRED': {
      const b = await findBillingBySubscription(res.id);
      if (b) await downgradeToFree(b.uid, 'expired');
      break;
    }
    case 'PAYMENT.SALE.COMPLETED': {
      // A monthly renewal was paid: refresh the monthly AI allowance.
      const b = res.billing_agreement_id ? await findBillingBySubscription(res.billing_agreement_id) : null;
      if (b && PLAN_CATALOG[b.planKey as PlanKey]) {
        const sub = await pp('GET', `/v1/billing/subscriptions/${b.subscriptionId}`);
        await db().collection('billing').doc(b.uid).set(
          { status: 'active', accessUntil: sub.json?.billing_info?.next_billing_time || null, updatedAt: new Date().toISOString() },
          { merge: true },
        );
        await db().collection('users').doc(b.uid).set(planFields(b.planKey, true), { merge: true });
        await recordPayment(`sale_${res.id}`, {
          uid: b.uid, kind: 'subscription_renewal', productId: b.planKey, amountAud: Number(res.amount?.total || 0),
          currency: res.amount?.currency || 'AUD', status: 'completed', paypalSaleId: res.id, paypalSubscriptionId: b.subscriptionId,
        });
      }
      break;
    }
    case 'PAYMENT.SALE.REFUNDED':
    case 'PAYMENT.SALE.REVERSED': {
      const b = res.billing_agreement_id ? await findBillingBySubscription(res.billing_agreement_id) : null;
      if (b) {
        await downgradeToFree(b.uid, 'refunded');
        await pp('POST', `/v1/billing/subscriptions/${b.subscriptionId}/cancel`, { reason: 'Payment refunded' });
      }
      break;
    }
    default:
      break;
  }
}

// ---- Routes ----
export function registerPayPalRoutes(app: Express, verify: typeof verifyIdToken = verifyIdToken) {
  const guards = [
    rateLimit(60, 60_000, (r) => `ip:${r.ip}`),
    requireAuth(verify),
    rateLimit(20, 60_000, (r) => `uid:${r.user!.uid}`),
  ];

  app.get('/api/paypal/config', (_req, res) => {
    res.json({ enabled: paypalEnabled(), env: ENV });
  });

  app.post('/api/paypal/checkout', ...guards, async (req: AuthedRequest, res: Response) => {
    try {
      if (!paypalEnabled()) return res.status(503).json({ error: 'Online payments are not switched on yet.' });
      const uid = req.user!.uid;
      const { planKey, productId } = req.body || {};

      if (planKey) {
        const plan = PLAN_CATALOG[planKey as PlanKey];
        if (!plan) return res.status(400).json({ error: 'Unknown plan' });
        const r = await pp('POST', '/v1/billing/subscriptions', {
          plan_id: env(plan.planEnv),
          custom_id: encodeCustom(uid, planKey),
          subscriber: req.user!.email ? { email_address: req.user!.email } : undefined,
          application_context: {
            brand_name: 'RangeCraft',
            locale: 'en-AU',
            user_action: 'SUBSCRIBE_NOW',
            shipping_preference: 'NO_SHIPPING',
            return_url: `${appUrl()}/?paypal=return&kind=subscription`,
            cancel_url: `${appUrl()}/?paypal=cancel`,
          },
        });
        const url = approveLink(r.json.links);
        if (!r.ok || !url) {
          console.error('PayPal create subscription failed', r.status, r.json);
          return res.status(502).json({ error: 'PayPal could not start the subscription. Please try again.' });
        }
        return res.json({ approveUrl: url });
      }

      const item = ONE_OFF_CATALOG[String(productId)];
      if (!item) return res.status(400).json({ error: 'Unknown product' });
      const r = await pp('POST', '/v2/checkout/orders', {
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: encodeCustom(uid, String(productId)),
          description: item.name.slice(0, 120),
          amount: { currency_code: 'AUD', value: item.priceAud.toFixed(2) },
        }],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: 'RangeCraft',
              locale: 'en-AU',
              shipping_preference: 'NO_SHIPPING',
              user_action: 'PAY_NOW',
              return_url: `${appUrl()}/?paypal=return&kind=order`,
              cancel_url: `${appUrl()}/?paypal=cancel`,
            },
          },
        },
      }, { 'PayPal-Request-Id': `ord-${uid}-${productId}-${Date.now()}` });
      const url = approveLink(r.json.links);
      if (!r.ok || !url) {
        console.error('PayPal create order failed', r.status, r.json);
        return res.status(502).json({ error: 'PayPal could not start the payment. Please try again.' });
      }
      return res.json({ approveUrl: url });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'Something went wrong on our side' });
    }
  });

  // Called when the buyer lands back on the site. Safe to call again: nothing is ever granted twice.
  app.post('/api/paypal/confirm', ...guards, async (req: AuthedRequest, res: Response) => {
    try {
      if (!paypalEnabled()) return res.status(503).json({ error: 'Online payments are not switched on yet.' });
      const { orderId, subscriptionId } = req.body || {};
      if (subscriptionId) {
        const r = await confirmSubscription(String(subscriptionId), req.user!.uid);
        return res.json({ kind: 'subscription', ...r });
      }
      if (orderId) {
        const r = await captureAndGrantOrder(String(orderId), req.user!.uid);
        return res.json({ kind: 'order', ...r });
      }
      return res.status(400).json({ error: 'Nothing to confirm' });
    } catch (e: any) {
      console.error(e);
      return res.status(400).json({ error: e?.message || 'Could not confirm the payment' });
    }
  });

  app.post('/api/paypal/cancel', ...guards, async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const b = (await db().collection('billing').doc(uid).get()).data() as any;
      if (!b?.subscriptionId || b.status === 'cancelled') return res.json({ ok: true, alreadyCancelled: true });
      const c = await pp('POST', `/v1/billing/subscriptions/${b.subscriptionId}/cancel`, { reason: 'Cancelled by customer' });
      if (!c.ok && c.json?.details?.[0]?.issue !== 'SUBSCRIPTION_STATUS_INVALID') {
        return res.status(502).json({ error: 'PayPal could not cancel the subscription. Please try again.' });
      }
      const sub = await pp('GET', `/v1/billing/subscriptions/${b.subscriptionId}`);
      const accessUntil = sub.json?.billing_info?.next_billing_time || b.accessUntil || new Date().toISOString();
      await db().collection('billing').doc(uid).set(
        { status: 'cancelled', cancelledAt: new Date().toISOString(), accessUntil }, { merge: true });
      await db().collection('users').doc(uid).set({ subscriptionStatus: 'cancelled' }, { merge: true });
      return res.json({ ok: true, accessUntil });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'Something went wrong on our side' });
    }
  });

  // Called on sign-in: ends access for cancelled plans whose paid period is over.
  app.post('/api/paypal/sync', ...guards, async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const b = (await db().collection('billing').doc(uid).get()).data() as any;
      if (b?.status === 'cancelled' && b.accessUntil && Date.parse(b.accessUntil) <= Date.now()) {
        await downgradeToFree(uid, 'expired');
        return res.json({ downgraded: true });
      }
      return res.json({ downgraded: false });
    } catch (e) {
      console.error(e);
      return res.json({ downgraded: false });
    }
  });

  app.post('/api/paypal/webhook', async (req: Request, res: Response) => {
    try {
      if (!paypalEnabled()) return res.status(503).end();
      if (!(await verifyWebhook(req))) {
        console.warn('PayPal webhook rejected: signature did not verify');
        return res.status(400).end();
      }
      await handleEvent(req.body);
      return res.status(200).end();
    } catch (e) {
      console.error('PayPal webhook handler failed', e);
      return res.status(500).end(); // PayPal retries on non-2xx
    }
  });
}
