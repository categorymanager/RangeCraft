import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createBilling, BillingError } from '../server/billing';
import { createPayPalClient } from '../server/paypal';
import { createMemoryStore } from '../server/store';
import { mountBillingRoutes, mountWebhook } from '../server/http';

const DAY = 86_400_000;
const env = { PAYPAL_PLAN_STARTER: 'P-START', PAYPAL_PLAN_GROWTH: 'P-GROW' } as any;
const user = { uid: 'alice', email: 'a@example.com', emailVerified: true, name: 'Alice' };

function setup() {
  let time = Date.parse('2026-11-28T00:00:00Z');
  const subs: any = {}; const orders: any = {}; const captures: any = {}; const sales: any = {}; const cancelled: string[] = [];
  const paypal: any = {
    configured: () => true,
    getSubscription: async (id: string) => structuredClone(subs[id]),
    cancelSubscription: async (id: string) => { cancelled.push(id); if (subs[id].status !== 'CANCELLED') subs[id].status = 'CANCELLED'; },
    createSubscription: async () => ({ links: [{ rel: 'approve', href: 'https://paypal.test/a' }] }),
    createOrder: async (amount: number, customId: string) => { orders.last = { amount, customId }; return { links: [{ rel: 'payer-action', href: 'https://paypal.test/o' }] }; },
    getOrder: async (id: string) => structuredClone(orders[id]),
    captureOrder: async (id: string) => structuredClone(orders[id]),
    getCapture: async (id: string) => structuredClone(captures[id]),
    getSale: async (id: string) => sales[id],
  };
  const store = createMemoryStore();
  const billing = createBilling({ store, paypal, env, now: () => time });
  const makeSub = (id: string, over: any = {}) => (subs[id] = {
    id, status: 'ACTIVE', plan_id: 'P-GROW', custom_id: 'alice',
    billing_info: { next_billing_time: new Date(time + 30 * DAY).toISOString(), last_payment: { time: new Date(time).toISOString() }, failed_payments_count: 0 }, ...over,
  });
  const makeOrder = (id: string, product: string, value: string, over: any = {}) => {
    const cap = { id: `CAP-${id}`, status: 'COMPLETED', custom_id: `alice|${product}`, amount: { currency_code: 'AUD', value }, ...over };
    captures[cap.id] = cap;
    orders[id] = { status: 'COMPLETED', purchase_units: [{ custom_id: cap.custom_id, payments: { captures: [cap] } }] };
  };
  return { billing, paypal, store, subs, captures, sales, cancelled, makeSub, makeOrder, advance: (ms: number) => { time += ms; },
    profile: () => billing.refresh(user) };
}
const status = (code: number) => (e: any) => e instanceof BillingError && e.status === code;

test('new account is free with one AI run', async () => {
  const t = setup(); const p = await t.profile();
  assert.equal(p.subscriptionTier, 'free_trial'); assert.equal(p.aiGenerationsRemaining, 1); assert.equal(p.canExportPdf, false);
});
test('paid subscription unlocks the plan; unpaid and pending do not', async () => {
  const t = setup();
  t.makeSub('S0', { billing_info: {} }); await t.billing.syncSubscription('S0');
  assert.equal((await t.profile()).subscriptionTier, 'free_trial');
  t.makeSub('S1', { status: 'APPROVAL_PENDING' }); await t.billing.syncSubscription('S1');
  assert.equal((await t.profile()).subscriptionTier, 'free_trial');
  t.makeSub('S2'); await t.billing.syncSubscription('S2');
  assert.equal((await t.profile()).subscriptionTier, 'pro_planner');
});
test('cannot claim another user\'s subscription or an unknown plan', async () => {
  const t = setup(); t.makeSub('S1', { custom_id: 'bob' });
  await assert.rejects(t.billing.syncSubscription('S1', { expectUid: 'alice' }), status(403));
  t.makeSub('S2', { plan_id: 'P-OTHER' }); await assert.rejects(t.billing.syncSubscription('S2'), status(422));
});
test('cancelling keeps paid time, then access ends', async () => {
  const t = setup(); t.makeSub('S1'); await t.billing.syncSubscription('S1');
  await t.billing.cancel(user);
  assert.equal((await t.profile()).subscriptionStatus, 'cancelled');
  assert.equal((await t.profile()).subscriptionTier, 'pro_planner');
  t.advance(34 * DAY); assert.equal((await t.profile()).subscriptionTier, 'free_trial');
});
test('failed renewal does not extend access', async () => {
  const t = setup(); t.makeSub('S1'); await t.billing.syncSubscription('S1');
  t.advance(31 * DAY);
  t.subs.S1.billing_info.failed_payments_count = 1;
  t.subs.S1.billing_info.next_billing_time = new Date(Date.parse('2027-02-01')).toISOString();
  await t.billing.syncSubscription('S1');
  assert.equal((await t.profile()).subscriptionStatus, 'past_due');
  t.advance(3 * DAY); assert.equal((await t.profile()).subscriptionTier, 'free_trial');
});
test('a missed renewal webhook is recovered on refresh', async () => {
  const t = setup(); t.makeSub('S1'); await t.billing.syncSubscription('S1');
  t.advance(31 * DAY); t.subs.S1.billing_info.next_billing_time = new Date(Date.parse('2027-01-28')).toISOString();
  await t.profile(); t.advance(10 * DAY);
  assert.equal((await t.profile()).subscriptionTier, 'pro_planner');
});
test('upgrade cancels the old plan, and its late cancel event cannot downgrade', async () => {
  const t = setup(); t.makeSub('S1', { plan_id: 'P-START' }); await t.billing.syncSubscription('S1');
  t.makeSub('S2'); await t.billing.syncSubscription('S2');
  assert.deepEqual(t.cancelled, ['S1']);
  await t.billing.handleEvent({ event_type: 'BILLING.SUBSCRIPTION.CANCELLED', resource: { id: 'S1' } });
  const p = await t.profile(); assert.equal(p.subscriptionTier, 'pro_planner'); assert.equal(p.subscriptionStatus, 'active');
});
test('refunded subscription payment removes access and stops billing', async () => {
  const t = setup(); t.makeSub('S1'); await t.billing.syncSubscription('S1');
  t.sales.SALE1 = { billing_agreement_id: 'S1' };
  await t.billing.handleEvent({ event_type: 'PAYMENT.SALE.REFUNDED', resource: { id: 'R1', sale_id: 'SALE1' } });
  assert.equal((await t.profile()).subscriptionTier, 'free_trial'); assert.ok(t.cancelled.includes('S1'));
  t.subs.S1.status = 'ACTIVE'; await t.billing.syncSubscription('S1');
  assert.equal((await t.profile()).subscriptionTier, 'free_trial');
});
test('one-off purchase is granted once even if delivered twice at the same time', async () => {
  const t = setup(); t.makeOrder('O1', 'ai_topup_50', '29.00');
  await Promise.all([t.billing.confirmOrder(user, 'O1'), t.billing.handleEvent({ event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-O1' } })]);
  await t.billing.confirmOrder(user, 'O1');
  assert.equal((await t.profile()).aiTopUpCredits, 50);
});
test('losing the capture race still fulfils the purchase', async () => {
  const t = setup(); t.makeOrder('O1', 'ai_topup_50', '29.00');
  const done = t.paypal.getOrder; let first = true;
  t.paypal.getOrder = async (id: string) => { const o = await done(id); if (first) { first = false; o.status = 'APPROVED'; } return o; };
  t.paypal.captureOrder = async () => { throw new Error('ORDER_ALREADY_CAPTURED'); };
  await t.billing.confirmOrder(user, 'O1');
  assert.equal((await t.profile()).aiTopUpCredits, 50);
});
test('wrong amount, currency, state, product or owner grants nothing', async () => {
  const t = setup();
  t.makeOrder('A', 'ai_topup_50', '1.00'); await assert.rejects(t.billing.confirmOrder(user, 'A'), status(422));
  t.makeOrder('B', 'ai_topup_50', '29.00', { amount: { currency_code: 'USD', value: '29.00' } }); await assert.rejects(t.billing.confirmOrder(user, 'B'), status(422));
  t.makeOrder('C', 'ai_topup_50', '29.00', { status: 'PENDING' }); await assert.rejects(t.billing.confirmOrder(user, 'C'), status(409));
  t.makeOrder('D', '__proto__', '29.00'); await assert.rejects(t.billing.confirmOrder(user, 'D'), status(422));
  t.makeOrder('E', 'ai_topup_50', '29.00'); await assert.rejects(t.billing.confirmOrder({ ...user, uid: 'mallory' }, 'E'), status(403));
  assert.equal((await t.profile()).aiTopUpCredits, 0);
});
test('refund removes an export, including when it arrives before fulfilment', async () => {
  const t = setup(); t.makeOrder('O1', 'white_label_pdf', '19.00'); await t.billing.confirmOrder(user, 'O1');
  assert.deepEqual((await t.profile()).unlockedExports, ['white_label_pdf']);
  const refund = (cap: string) => t.billing.handleEvent({ event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { links: [{ rel: 'up', href: `https://x/v2/payments/captures/${cap}` }] } });
  await refund('CAP-O1'); assert.deepEqual((await t.profile()).unlockedExports, []);
  t.makeOrder('O2', 'excel_trade_planner', '19.00'); await refund('CAP-O2'); await t.billing.confirmOrder(user, 'O2');
  assert.deepEqual((await t.profile()).unlockedExports, []);
});
test('prices and products come from the server', async () => {
  const t = setup();
  await t.billing.startOrder(user, 'service_jbp_review', 'https://app.test');
  await assert.rejects(t.billing.startOrder(user, 'pitch_deck_pptx', 'https://app.test'), status(400));
  await assert.rejects(t.billing.startSubscription(user, 'constructor', 'https://app.test'), status(400));
});
test('AI allowance is enforced under parallel requests, refunds work, and it resets monthly', async () => {
  const t = setup();
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => t.billing.consumeAi(user)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  await (results.find((r) => r.status === 'fulfilled') as any).value();
  await t.billing.consumeAi(user); await assert.rejects(t.billing.consumeAi(user), status(402));
  t.advance(5 * DAY); await t.billing.consumeAi(user);
});
test('trial: verified email, once per email, expires after 14 days', async () => {
  const t = setup();
  await assert.rejects(t.billing.startTrial({ ...user, emailVerified: false }), status(403));
  assert.equal((await t.billing.startTrial(user)).subscriptionStatus, 'trialing');
  await assert.rejects(t.billing.startTrial(user), status(409));
  await assert.rejects(t.billing.startTrial({ ...user, uid: 'alice2' }), status(409));
  t.advance(15 * DAY); assert.equal((await t.profile()).subscriptionTier, 'free_trial');
});
test('HTTP: sign-in required, bad webhook rejected, old fake routes gone', async () => {
  const t = setup(); const app = express();
  t.paypal.verifyWebhook = async (h: any) => h['x-good'] === '1';
  mountWebhook(app, t.paypal, t.billing); app.use(express.json());
  mountBillingRoutes(app, { paypal: t.paypal, billing: t.billing, verify: async (tk) => { if (tk !== 'ok') throw new Error(); return user; }, appUrl: () => 'https://app.test' });
  const server = app.listen(0); const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const post = (p: string, headers: any = {}, body = '{}') => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  try {
    assert.equal((await post('/api/paypal/order')).status, 401);
    assert.equal((await post('/api/paypal/order', { Authorization: 'Bearer bad' })).status, 401);
    assert.equal((await post('/api/paypal/order', { Authorization: 'Bearer ok' }, '{"productId":"ai_topup_50","priceAud":0.01}')).status, 200);
    t.makeSub('S1');
    const event = '{"event_type":"BILLING.SUBSCRIPTION.ACTIVATED","resource":{"id":"S1"}}';
    assert.equal((await post('/api/paypal/webhook', {}, event)).status, 400);
    assert.equal((await t.profile()).subscriptionTier, 'free_trial');
    assert.equal((await post('/api/paypal/webhook', { 'x-good': '1' }, event)).status, 200);
    assert.equal((await t.profile()).subscriptionTier, 'pro_planner');
    for (const gone of ['/api/stripe/direct-payment', '/api/checkout/express']) assert.equal((await post(gone)).status, 404);
  } finally { server.close(); }
});
test('PayPal client: sandbox by default, raw webhook body preserved, missing headers rejected', async () => {
  const sent: any[] = [];
  const fake: any = async (url: string, o: any) => { sent.push({ url, body: o.body }); return { ok: true, status: 200, json: async () => ({ access_token: 't', expires_in: 3600 }), text: async () => '{"verification_status":"SUCCESS"}' }; };
  const c = createPayPalClient({ PAYPAL_WEBHOOK_ID: 'WH' } as any, fake);
  assert.equal(await c.verifyWebhook({}, '{}'), false);
  const headers = Object.fromEntries(['transmission-id', 'transmission-time', 'cert-url', 'transmission-sig', 'auth-algo'].map((k) => [`paypal-${k}`, 'x']));
  const raw = '{"b": 1.50,  "a":"\\u00e9"}';
  assert.equal(await c.verifyWebhook(headers, raw), true);
  assert.ok(sent.at(-1).body.endsWith(`"webhook_event":${raw}}`));
  assert.ok(sent.every((s) => s.url.startsWith('https://api-m.sandbox.paypal.com')));
});
