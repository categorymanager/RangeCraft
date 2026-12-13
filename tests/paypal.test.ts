// Run: npx tsx tests/paypal.test.ts
// Fake PayPal + in-memory Firestore. Proves grant-once, refund, wrong-user and webhook rules. Not a replacement for the sandbox checklist.
import http from 'http';
import express from 'express';
import assert from 'node:assert/strict';

process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 's'; process.env.PAYPAL_WEBHOOK_ID = 'wh';
process.env.PAYPAL_PLAN_STARTER = 'P-START'; process.env.PAYPAL_PLAN_GROWTH = 'P-GROW'; process.env.APP_URL = 'https://app.test';

// ---- in-memory firestore ----
const store: Record<string, Record<string, any>> = {};
const col = (n: string) => (store[n] ||= {});
function applyData(old: any, data: any, merge: boolean) {
  const out = merge ? { ...(old || {}) } : {};
  for (const [k, v] of Object.entries<any>(data)) {
    const n = v?.constructor?.name || '';
    if (n.includes('NumericIncrement')) out[k] = Number(out[k] || 0) + Number(v.operand ?? v.value ?? 0);
    else if (n.includes('ArrayUnion')) out[k] = Array.from(new Set([...(out[k] || []), ...(v.elements || [])]));
    else if (n.includes('ArrayRemove')) out[k] = (out[k] || []).filter((x: any) => !(v.elements || []).includes(x));
    else out[k] = v;
  }
  return out;
}
const docRef = (c: string, id: string) => ({
  id,
  async get() { const d = col(c)[id]; return { exists: d !== undefined, data: () => d, id }; },
  async set(data: any, opts?: any) { col(c)[id] = applyData(col(c)[id], data, Boolean(opts?.merge)); },
});
const fakeDb = {
  collection: (c: string) => ({
    doc: (id: string) => docRef(c, id),
    where: (f: string, _op: string, v: any) => ({ limit: () => ({ async get() {
      const docs = Object.entries(col(c)).filter(([, d]) => d[f] === v).map(([id, d]) => ({ id, data: () => d }));
      return { empty: docs.length === 0, docs };
    } }) }),
  }),
  async runTransaction(fn: any) {
    return fn({ get: (r: any) => r.get(), set: (r: any, d: any) => r.set(d) });
  },
};

// ---- fake PayPal ----
const orders: Record<string, any> = {};
const subs: Record<string, any> = {};
let verifyResult = 'SUCCESS';
const pay = express(); pay.use(express.json());
pay.post('/v1/oauth2/token', (_q, r) => r.json({ access_token: 't', expires_in: 3000 }));
pay.post('/v2/checkout/orders', (q, r) => { const id = 'ORD' + Object.keys(orders).length; orders[id] = { id, status: 'CREATED', purchase_units: [{ custom_id: q.body.purchase_units[0].custom_id, amount: q.body.purchase_units[0].amount }] }; r.json({ id, links: [{ rel: 'payer-action', href: 'https://pp/approve/' + id }] }); });
pay.get('/v2/checkout/orders/:id', (q, r) => r.json(orders[q.params.id]));
pay.post('/v2/checkout/orders/:id/capture', (q, r) => { const o = orders[q.params.id]; o.status = 'COMPLETED'; o.purchase_units[0].payments = { captures: [{ id: 'CAP' + o.id, status: 'COMPLETED', amount: o.purchase_units[0].amount }] }; r.json(o); });
pay.post('/v1/billing/subscriptions', (q, r) => { const id = 'I-' + Object.keys(subs).length; subs[id] = { id, plan_id: q.body.plan_id, custom_id: q.body.custom_id, status: 'APPROVAL_PENDING', billing_info: { next_billing_time: new Date(Date.now() + 30 * 864e5).toISOString() } }; r.json({ id, links: [{ rel: 'approve', href: 'https://pp/sub/' + id }] }); });
pay.get('/v1/billing/subscriptions/:id', (q, r) => r.json(subs[q.params.id]));
pay.post('/v1/billing/subscriptions/:id/cancel', (q, r) => { subs[q.params.id].status = 'CANCELLED'; r.status(204).end(); });
pay.post('/v1/notifications/verify-webhook-signature', (_q, r) => r.json({ verification_status: verifyResult }));

async function main() {
  const ppServer = http.createServer(pay); await new Promise<void>((r) => ppServer.listen(0, r));
  process.env.PAYPAL_API_BASE = `http://127.0.0.1:${(ppServer.address() as any).port}`;
  const mod = await import('../server/paypal');
  mod.__setDbForTests(fakeDb);
  const app = express(); app.use(express.json());
  mod.registerPayPalRoutes(app, (async (tok: string) => ({ uid: tok, email: tok + '@x.com', emailVerified: true, name: tok })) as any);
  const srv = http.createServer(app); await new Promise<void>((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${(srv.address() as any).port}`;
  const post = async (path: string, body: any, tok?: string) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };

  // 0. config on, and no anonymous checkout
  assert.equal((await (await fetch(base + '/api/paypal/config')).json()).enabled, true);
  assert.equal((await post('/api/paypal/checkout', { productId: 'white_label_pdf' })).status, 401);

  // 1. buy a $19 export: pays once, refresh does not pay twice
  const c1 = await post('/api/paypal/checkout', { productId: 'white_label_pdf' }, 'alice');
  assert.ok(c1.json.approveUrl.includes('ORD0'));
  orders.ORD0.status = 'APPROVED';
  const k1 = await post('/api/paypal/confirm', { orderId: 'ORD0' }, 'alice');
  assert.equal(k1.json.status, 'COMPLETED');
  assert.deepEqual(col('users').alice.unlockedExports, ['white_label_pdf']);
  await post('/api/paypal/confirm', { orderId: 'ORD0' }, 'alice');
  assert.equal(Object.keys(col('payments')).length, 1, 'payment recorded exactly once');

  // 2. another user cannot claim alice's payment
  const steal = await post('/api/paypal/confirm', { orderId: 'ORD0' }, 'mallory');
  assert.equal(steal.status, 400);
  assert.equal(col('users').mallory, undefined);

  // 3. unknown product and tampered price are impossible: price comes from server
  assert.equal((await post('/api/paypal/checkout', { productId: 'free_everything' }, 'alice')).status, 400);
  await post('/api/paypal/checkout', { productId: 'ai_topup_50' }, 'alice');
  orders.ORD1.purchase_units[0].amount.value = '1.00'; orders.ORD1.status = 'APPROVED';
  assert.equal((await post('/api/paypal/confirm', { orderId: 'ORD1' }, 'alice')).status, 400, 'underpaid order rejected');
  assert.equal(col('users').alice.aiTopUpCredits, undefined);

  // 4. top-up for the right amount, then refund via webhook removes it
  await post('/api/paypal/checkout', { productId: 'ai_topup_50' }, 'alice');
  orders.ORD2.status = 'APPROVED';
  await post('/api/paypal/confirm', { orderId: 'ORD2' }, 'alice');
  assert.equal(col('users').alice.aiTopUpCredits, 50);
  const wh = (event_type: string, resource: any) => post('/api/paypal/webhook', { event_type, resource });
  assert.equal((await wh('PAYMENT.CAPTURE.REFUNDED', { id: 'R1', links: [{ href: 'https://x/v2/payments/captures/CAPORD2' }] })).status, 200);
  assert.equal(col('users').alice.aiTopUpCredits, 0);
  assert.equal(col('payments').CAPORD2.status, 'refunded');

  // 5. subscription: activate, double-confirm safe, upgrade cancels old, cancel keeps access, renewal, refund downgrades
  await post('/api/paypal/checkout', { planKey: 'starter_plan' }, 'bob');
  subs['I-0'].status = 'ACTIVE';
  const s1 = await post('/api/paypal/confirm', { subscriptionId: 'I-0' }, 'bob');
  assert.equal(s1.json.status, 'ACTIVE');
  assert.equal(col('users').bob.subscriptionTier, 'starter_plan');
  assert.equal(col('users').bob.maxSkusAllowed, 150);
  await post('/api/paypal/checkout', { planKey: 'pro_planner' }, 'bob');
  subs['I-1'].status = 'ACTIVE';
  await post('/api/paypal/confirm', { subscriptionId: 'I-1' }, 'bob');
  assert.equal(col('users').bob.subscriptionTier, 'pro_planner');
  assert.equal(subs['I-0'].status, 'CANCELLED', 'old subscription stopped so bob is not billed twice');
  assert.equal((await post('/api/paypal/confirm', { subscriptionId: 'I-1' }, 'mallory')).status, 400);
  subs['I-1'].plan_id = 'P-START';
  assert.equal((await post('/api/paypal/confirm', { subscriptionId: 'I-1' }, 'bob')).status, 400, 'plan mismatch rejected');
  subs['I-1'].plan_id = 'P-GROW';

  col('users').bob.aiGenerationsRemaining = 3;
  await wh('PAYMENT.SALE.COMPLETED', { id: 'SALE1', billing_agreement_id: 'I-1', amount: { total: '149.00', currency: 'AUD' } });
  assert.equal(col('users').bob.aiGenerationsRemaining, 150, 'renewal refreshes monthly allowance');
  await wh('PAYMENT.SALE.COMPLETED', { id: 'SALE1', billing_agreement_id: 'I-1', amount: { total: '149.00', currency: 'AUD' } });
  assert.equal(Object.keys(col('payments')).filter((k) => k.startsWith('sale_')).length, 1, 'renewal recorded once');

  const cn = await post('/api/paypal/cancel', {}, 'bob');
  assert.equal(cn.json.ok, true);
  assert.equal(col('users').bob.subscriptionStatus, 'cancelled');
  assert.equal(col('users').bob.subscriptionTier, 'pro_planner', 'still has access until period ends');
  col('billing').bob.accessUntil = new Date(Date.now() - 1000).toISOString();
  assert.equal((await post('/api/paypal/sync', {}, 'bob')).json.downgraded, true);
  assert.equal(col('users').bob.subscriptionTier, 'free_trial');

  // 6. webhook with a bad signature is refused and changes nothing
  verifyResult = 'FAILURE';
  const bad = await wh('BILLING.SUBSCRIPTION.EXPIRED', { id: 'I-1' });
  assert.equal(bad.status, 400);
  verifyResult = 'SUCCESS';

  console.log('All PayPal tests passed');
  srv.close(); ppServer.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
