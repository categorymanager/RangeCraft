/**
 * Entitlements. Two documents per user:
 *   billing/{uid}  – the server's private record (clients have no access)
 *   users/{uid}    – profile; its plan fields are a copy written ONLY by this server
 * Access is always recalculated from billing/{uid}, so it expires even if a webhook is missed.
 */
import { createHash } from 'node:crypto';
import { PLANS, PRODUCTS, TIER_LIMITS, planKeyForPayPalPlanId, type PlanKey, type Tier } from './catalog';
import type { PayPalClient } from './paypal';
import type { Store, Tx } from './store';
import type { AuthedUser } from './firestoreStore';

export class BillingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const DAY = 86_400_000;
const GRACE = 3 * DAY; // allows for late renewal notifications and payment retries
export const TRIAL_DAYS = 14;

export interface BillingRecord {
  sub?: { id: string; plan: PlanKey; status: 'active' | 'past_due' | 'cancelled' | 'ended'; paidThrough: number } | null;
  trial?: { endsAt: number } | null;
  revokedSubs?: string[];
  exports?: string[];
  credits?: number;
  usage?: { month: string; used: number };
}

export function effectiveAccess(rec: BillingRecord, now: number) {
  let tier: Tier = 'free_trial';
  let status: 'active' | 'trialing' | 'past_due' | 'cancelled' = 'active';
  if (rec.sub && rec.sub.status !== 'ended' && rec.sub.paidThrough > now) {
    tier = rec.sub.plan;
    status = rec.sub.status as 'active' | 'past_due' | 'cancelled'; // 'ended' is excluded above
  } else if (rec.trial && rec.trial.endsAt > now) {
    tier = 'pro_planner';
    status = 'trialing';
  }
  return { tier, status };
}

const monthKey = (now: number) => new Date(now).toISOString().slice(0, 7);

export function profileFields(rec: BillingRecord, now: number) {
  const { tier, status } = effectiveAccess(rec, now);
  const limits = TIER_LIMITS[tier];
  const used = rec.usage?.month === monthKey(now) ? rec.usage.used : 0;
  return {
    subscriptionTier: tier,
    subscriptionStatus: status,
    unlimitedAi: false,
    canExportPdf: limits.exportPdf || (rec.exports?.length ?? 0) > 0,
    canAutoReslot: limits.autoReslot,
    maxSkusAllowed: limits.maxSkus,
    aiMonthlyAllowance: limits.monthlyAi,
    aiGenerationsRemaining: Math.max(0, limits.monthlyAi - used),
    aiTopUpCredits: rec.credits ?? 0,
    unlockedExports: rec.exports ?? [],
    trialUsed: Boolean(rec.trial || rec.sub),
    trialExpiresAt: rec.trial ? new Date(rec.trial.endsAt).toISOString() : '',
  };
}

export function createBilling(deps: { store: Store; paypal: PayPalClient; env?: NodeJS.ProcessEnv; now?: () => number }) {
  const { store, paypal } = deps;
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;

  const bPath = (uid: string) => `billing/${uid}`;
  const read = async (tx: Tx, uid: string) => ((await tx.get(bPath(uid))) ?? {}) as BillingRecord;

  /** Reads the user doc first (transaction rule), then saves both documents. */
  async function save(tx: Tx, uid: string, rec: BillingRecord, userDoc: Record<string, any> | null, user?: AuthedUser) {
    tx.set(bPath(uid), rec as Record<string, any>);
    const identity = userDoc ? {} : {
      uid,
      email: user?.email ?? '',
      displayName: (user?.name || user?.email?.split('@')[0] || 'Planner').slice(0, 120),
      createdAt: new Date(now()).toISOString(),
    };
    tx.set(`users/${uid}`, { ...identity, ...profileFields(rec, now()) });
  }

  async function mutate<T>(uid: string, change: (rec: BillingRecord, tx: Tx) => Promise<{ result: T; after?: () => void }>, user?: AuthedUser): Promise<T> {
    return store.run(async (tx) => {
      const rec = await read(tx, uid);
      const userDoc = await tx.get(`users/${uid}`);
      const { result, after } = await change(rec, tx);
      await save(tx, uid, rec, userDoc, user);
      after?.();
      return result;
    });
  }

  const validUid = (uid: unknown): uid is string => typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid);

  /** Fetches the subscription from PayPal (never trusts the caller or event body) and applies its current state. */
  async function syncSubscription(subscriptionId: string, opts: { expectUid?: string; paidAt?: number } = {}) {
    const s = await paypal.getSubscription(subscriptionId);
    const uid = s.custom_id;
    if (!validUid(uid)) throw new BillingError('Subscription has no valid owner', 422);
    if (opts.expectUid && uid !== opts.expectUid) throw new BillingError('This subscription belongs to another account', 403);
    const plan = planKeyForPayPalPlanId(s.plan_id, env);
    if (!plan) throw new BillingError('Unknown PayPal plan', 422);

    const nextBilling = Date.parse(s.billing_info?.next_billing_time ?? '') || 0;
    const lastPaid = Date.parse(s.billing_info?.last_payment?.time ?? '') || 0;
    const failed = Number(s.billing_info?.failed_payments_count ?? 0) > 0;

    let replaced: string | null = null;
    const access = await mutate(uid, async (rec) => {
      replaced = null; // transactions may retry
      const current = rec.sub;
      const same = current?.id === s.id;
      if (!rec.revokedSubs?.includes(s.id)) {
        if (s.status === 'ACTIVE') {
          // An ACTIVE status alone is not proof of payment.
          if (lastPaid || same) {
            if (current && !same && ['active', 'past_due'].includes(current.status)) replaced = current.id;
            const previous = same ? current!.paidThrough : 0;
            // Only extend access when the last charge succeeded.
            const paidThrough = !failed && nextBilling ? nextBilling + GRACE : previous || lastPaid + 31 * DAY + GRACE;
            rec.sub = { id: s.id, plan, status: failed ? 'past_due' : 'active', paidThrough };
          }
        } else if (same && s.status === 'SUSPENDED') {
          rec.sub = { ...current!, status: 'past_due' }; // keeps access only until paidThrough
        } else if (same && s.status === 'CANCELLED') {
          rec.sub = { ...current!, status: 'cancelled' }; // paid period runs out naturally
        } else if (same && s.status === 'EXPIRED') {
          rec.sub = { ...current!, status: 'ended' };
        }
      }
      return { result: effectiveAccess(rec, now()) };
    });

    if (replaced) {
      try { await paypal.cancelSubscription(replaced, 'Replaced by a new RangeCraft plan'); }
      catch (e) { console.error(`ACTION NEEDED: cancel old PayPal subscription ${replaced} for user ${uid}`, e); }
    }
    return { uid, subscriptionStatus: s.status as string, ...access, activated: access.tier === plan };
  }

  /** Grants a one-off purchase exactly once, after re-checking amount and currency. */
  async function fulfilCapture(capture: any, customId: string, expectUid?: string) {
    const [uid, productId] = String(customId || '').split('|');
    const product = Object.prototype.hasOwnProperty.call(PRODUCTS, productId) ? PRODUCTS[productId] : null;
    if (!validUid(uid) || !product) throw new BillingError('Unrecognised order', 422);
    if (expectUid && uid !== expectUid) throw new BillingError('This order belongs to another account', 403);
    if (capture?.status !== 'COMPLETED') throw new BillingError('PayPal has not completed this payment yet', 409);
    if (capture.amount?.currency_code !== 'AUD' || Number(capture.amount?.value) !== product.priceAud) {
      throw new BillingError('Payment amount does not match the price', 422);
    }
    const key = `payments/${capture.id}`;
    return store.run(async (tx) => {
      const done = await tx.get(key);
      const rec = await read(tx, uid);
      const userDoc = await tx.get(`users/${uid}`);
      if (!done) {
        if (product.kind === 'export') rec.exports = [...new Set([...(rec.exports ?? []), productId])];
        if (product.kind === 'topup') rec.credits = (rec.credits ?? 0) + product.credits;
        // payments/{id} is also your list of paid advisory services still to be delivered.
        tx.set(key, { uid, productId, kind: product.kind, amountAud: product.priceAud, paidAt: new Date(now()).toISOString(), refunded: false });
        await save(tx, uid, rec, userDoc);
      }
      return { uid, productId, kind: product.kind, alreadyProcessed: Boolean(done) };
    });
  }

  async function refundCapture(captureId: string) {
    const key = `payments/${captureId}`;
    await store.run(async (tx) => {
      const payment = await tx.get(key);
      // Record unknown ids too, so a refund that arrives first still blocks fulfilment.
      if (!payment) { tx.set(key, { refunded: true }); return; }
      if (payment.refunded || !payment.uid) return;
      const rec = await read(tx, payment.uid);
      const userDoc = await tx.get(`users/${payment.uid}`);
      const product = PRODUCTS[payment.productId];
      if (product?.kind === 'export') rec.exports = (rec.exports ?? []).filter((x) => x !== payment.productId);
      if (product?.kind === 'topup') rec.credits = Math.max(0, (rec.credits ?? 0) - product.credits);
      tx.set(key, { refunded: true });
      await save(tx, payment.uid, rec, userDoc);
    });
  }

  async function revokeSubscription(subscriptionId: string) {
    const s = await paypal.getSubscription(subscriptionId);
    if (!validUid(s.custom_id)) return;
    await mutate(s.custom_id, async (rec) => {
      rec.revokedSubs = [...new Set([...(rec.revokedSubs ?? []), subscriptionId])].slice(-50);
      if (rec.sub?.id === subscriptionId) rec.sub = { ...rec.sub, status: 'ended', paidThrough: 0 };
      return { result: null };
    });
    if (s.status === 'ACTIVE' || s.status === 'SUSPENDED') {
      await paypal.cancelSubscription(subscriptionId, 'Payment refunded or reversed');
    }
  }

  return {
    syncSubscription,
    refresh: async (user: AuthedUser) => {
      const rec = await store.run((tx) => read(tx, user.uid));
      // If the paid period has lapsed, ask PayPal in case a renewal notification was missed.
      if (rec.sub && ['active', 'past_due'].includes(rec.sub.status) && rec.sub.paidThrough - GRACE < now() && paypal.configured()) {
        try { await syncSubscription(rec.sub.id, { expectUid: user.uid }); } catch (e) { console.error('Subscription refresh failed', e); }
      }
      return mutate(user.uid, async (r) => ({ result: profileFields(r, now()) }), user);
    },

    async startSubscription(user: AuthedUser, planKey: string, origin: string) {
      if (!Object.prototype.hasOwnProperty.call(PLANS, planKey)) throw new BillingError('Unknown plan');
      const planId = env[PLANS[planKey as PlanKey].envVar];
      if (!planId) throw new BillingError('This plan is not available yet', 503);
      const rec = await mutate(user.uid, async (r) => ({ result: r }), user);
      if (rec.sub?.status === 'active' && rec.sub.plan === planKey && rec.sub.paidThrough > now()) {
        throw new BillingError('You already have this plan', 409);
      }
      const s = await paypal.createSubscription(planId, user.uid, `${origin}/?paypal=subscription`, `${origin}/?paypal=cancelled`);
      return approvalUrl(s);
    },

    async startOrder(user: AuthedUser, productId: string, origin: string) {
      if (!Object.prototype.hasOwnProperty.call(PRODUCTS, productId)) throw new BillingError('This item is not for sale');
      const product = PRODUCTS[productId];
      const rec = await mutate(user.uid, async (r) => ({ result: r }), user);
      if (product.kind === 'export' && rec.exports?.includes(productId)) throw new BillingError('You already own this export', 409);
      const o = await paypal.createOrder(product.priceAud, `${user.uid}|${productId}`, product.name, `${origin}/?paypal=order`, `${origin}/?paypal=cancelled`);
      return approvalUrl(o);
    },

    async confirmOrder(user: AuthedUser, orderId: string) {
      let order = await paypal.getOrder(orderId);
      const customId = order.purchase_units?.[0]?.custom_id;
      if (String(customId).split('|')[0] !== user.uid) throw new BillingError('This order belongs to another account', 403);
      if (order.status === 'APPROVED') {
        try {
          order = await paypal.captureOrder(orderId);
        } catch (err) {
          // The webhook and the returning browser can capture at the same moment.
          order = await paypal.getOrder(orderId);
          if (order.status !== 'COMPLETED') throw err;
        }
      }
      const found = order.purchase_units?.[0]?.payments?.captures?.[0];
      if (!found) throw new BillingError('Payment has not been approved', 409);
      // Re-read the capture so a refunded payment can never be fulfilled from stale order data.
      const capture = await paypal.getCapture(found.id);
      return fulfilCapture(capture, customId, user.uid);
    },

    async cancel(user: AuthedUser) {
      const rec = await store.run((tx) => read(tx, user.uid));
      if (!rec.sub || !['active', 'past_due'].includes(rec.sub.status)) throw new BillingError('No active subscription', 404);
      await paypal.cancelSubscription(rec.sub.id, 'Cancelled by customer');
      await syncSubscription(rec.sub.id, { expectUid: user.uid });
    },

    async startTrial(user: AuthedUser) {
      if (!user.emailVerified) throw new BillingError('Verify your email address to start the trial', 403);
      const emailKey = `trials/${createHash('sha256').update(user.email.toLowerCase()).digest('hex')}`;
      return store.run(async (tx) => {
        const claimed = await tx.get(emailKey);
        const rec = await read(tx, user.uid);
        const userDoc = await tx.get(`users/${user.uid}`);
        if (claimed || rec.trial || rec.sub) throw new BillingError('The free trial has already been used', 409);
        rec.trial = { endsAt: now() + TRIAL_DAYS * DAY };
        tx.set(emailKey, { uid: user.uid });
        await save(tx, user.uid, rec, userDoc, user);
        return profileFields(rec, now());
      });
    },

    /** Reserves one AI run. Returns a function that gives it back if the AI call fails. */
    async consumeAi(user: AuthedUser): Promise<() => Promise<void>> {
      const source = await mutate(user.uid, async (rec) => {
        const month = monthKey(now());
        const used = rec.usage?.month === month ? rec.usage.used : 0;
        if (used < TIER_LIMITS[effectiveAccess(rec, now()).tier].monthlyAi) {
          rec.usage = { month, used: used + 1 };
          return { result: 'monthly' as const };
        }
        if ((rec.credits ?? 0) > 0) { rec.credits!--; return { result: 'credit' as const }; }
        throw new BillingError('You have no AI runs left this month', 402);
      }, user);
      return () => mutate(user.uid, async (rec) => {
        if (source === 'credit') rec.credits = (rec.credits ?? 0) + 1;
        else if (rec.usage) rec.usage = { ...rec.usage, used: Math.max(0, rec.usage.used - 1) };
        return { result: undefined };
      });
    },

    /** Call only after the webhook signature has been verified. Safe to receive twice or out of order. */
    async handleEvent(event: any) {
      const type = String(event?.event_type || '');
      const r = event?.resource ?? {};
      if (type.startsWith('BILLING.SUBSCRIPTION.')) {
        await syncSubscription(r.id);
      } else if (type === 'PAYMENT.SALE.COMPLETED' && r.billing_agreement_id) {
        await syncSubscription(r.billing_agreement_id);
      } else if (type === 'PAYMENT.SALE.REFUNDED' || type === 'PAYMENT.SALE.REVERSED') {
        // Refund events describe the refund; the original sale carries the subscription id.
        const saleId = r.sale_id || r.id;
        const subId = r.billing_agreement_id || (await paypal.getSale(saleId)).billing_agreement_id;
        if (subId) await revokeSubscription(subId);
      } else if (type === 'PAYMENT.CAPTURE.COMPLETED') {
        const capture = await paypal.getCapture(r.id);
        if (capture.status === 'COMPLETED') await fulfilCapture(capture, capture.custom_id);
      } else if (type === 'PAYMENT.CAPTURE.REFUNDED' || type === 'PAYMENT.CAPTURE.REVERSED') {
        const up = (r.links ?? []).find((l: any) => l.rel === 'up')?.href as string | undefined;
        const captureId = type.endsWith('REFUNDED') ? up?.split('/').pop() : r.id;
        if (captureId) await refundCapture(captureId);
      } else if (type === 'CHECKOUT.ORDER.APPROVED') {
        // Captures even if the buyer closes the tab before returning.
        const uid = String(r.purchase_units?.[0]?.custom_id || '').split('|')[0];
        if (validUid(uid)) await this.confirmOrder({ uid, email: '', emailVerified: false, name: '' }, r.id);
      }
    },
  };
}

function approvalUrl(resource: any): string {
  const link = (resource.links ?? []).find((l: any) => l.rel === 'approve' || l.rel === 'payer-action');
  if (!link?.href) throw new BillingError('PayPal did not return an approval link', 502);
  return link.href;
}

export type Billing = ReturnType<typeof createBilling>;
