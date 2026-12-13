// Run once per PayPal environment: npm run paypal:setup
// Creates the RangeCraft product and the two monthly plans in PayPal, then prints the two lines to store as secrets.
import dotenv from 'dotenv';
dotenv.config();

const ENV = (process.env.PAYPAL_ENV || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox';
const BASE = ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
const id = process.env.PAYPAL_CLIENT_ID;
const secret = process.env.PAYPAL_CLIENT_SECRET;
if (!id || !secret) {
  console.error('Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET first (in .env or your shell).');
  process.exit(1);
}

async function call(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `setup-${path}-${JSON.stringify(body).length}-${Date.now()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`${method} ${path} failed: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

(async () => {
  const t = await fetch(`${BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const tj: any = await t.json();
  if (!t.ok) throw new Error(`Could not sign in to PayPal (${ENV}): ${JSON.stringify(tj)}`);
  const token = tj.access_token;

  const product = await call('POST', '/v1/catalogs/products', token, {
    name: 'RangeCraft subscription',
    description: 'RangeCraft promotional planning software',
    type: 'SERVICE',
    category: 'SOFTWARE',
  });

  const mk = (name: string, price: string) => call('POST', '/v1/billing/plans', token, {
    product_id: product.id,
    name,
    status: 'ACTIVE',
    billing_cycles: [{
      frequency: { interval_unit: 'MONTH', interval_count: 1 },
      tenure_type: 'REGULAR',
      sequence: 1,
      total_cycles: 0,
      pricing_scheme: { fixed_price: { value: price, currency_code: 'AUD' } },
    }],
    payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 },
    taxes: { percentage: '0', inclusive: false }, // prices are GST-inclusive; shown to the customer as the full price
  });

  const starter = await mk('RangeCraft Starter (monthly)', '59.00');
  const growth = await mk('RangeCraft Growth (monthly)', '149.00');
  console.log(`\nDone (${ENV}). Store these as server secrets:\n`);
  console.log(`PAYPAL_PLAN_STARTER=${starter.id}`);
  console.log(`PAYPAL_PLAN_GROWTH=${growth.id}\n`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
