// One-off: creates the two monthly plans in your PayPal account and prints their IDs.
// Run:  node --env-file=.env scripts/paypal-setup.mjs
const { PAYPAL_CLIENT_ID: id, PAYPAL_CLIENT_SECRET: secret, PAYPAL_ENV } = process.env;
if (!id || !secret) throw new Error('Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in .env');
const base = PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

async function req(path, options) {
  const res = await fetch(base + path, options);
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}
const { access_token } = await req('/v1/oauth2/token', {
  method: 'POST',
  headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'grant_type=client_credentials',
});
const post = (path, body, key) => req(path, {
  method: 'POST',
  // The request id stops an immediate re-run creating duplicates.
  headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': key },
  body: JSON.stringify(body),
});

const product = await post('/v1/catalogs/products', { name: 'RangeCraft', type: 'SERVICE', category: 'SOFTWARE' }, 'rangecraft-product-v1');
for (const [envVar, name, price] of [['PAYPAL_PLAN_STARTER', 'RangeCraft Starter', '59.00'], ['PAYPAL_PLAN_GROWTH', 'RangeCraft Growth', '149.00']]) {
  const plan = await post('/v1/billing/plans', {
    product_id: product.id,
    name,
    billing_cycles: [{
      frequency: { interval_unit: 'MONTH', interval_count: 1 },
      tenure_type: 'REGULAR', sequence: 1, total_cycles: 0,
      pricing_scheme: { fixed_price: { value: price, currency_code: 'AUD' } },
    }],
    payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 },
  }, `rangecraft-${envVar}-v1`);
  console.log(`${envVar}="${plan.id}"`);
}
