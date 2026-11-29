import { randomUUID } from 'node:crypto';

export class PayPalError extends Error {
  constructor(message: string, public status: number, public body?: unknown) { super(message); }
}

type FetchLike = typeof fetch;

export function createPayPalClient(env: NodeJS.ProcessEnv = process.env, fetchImpl: FetchLike = fetch) {
  // Sandbox unless PAYPAL_ENV is exactly "live".
  const base = env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  let token: { value: string; expiresAt: number } | null = null;

  const configured = () => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.PAYPAL_WEBHOOK_ID);

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > Date.now()) return token.value;
    const basic = Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64');
    const res = await fetchImpl(`${base}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new PayPalError('PayPal sign-in failed', res.status);
    token = { value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in || 300) - 60) * 1000 };
    return token.value;
  }

  async function call(method: string, path: string, body?: string, requestId?: string): Promise<any> {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(requestId ? { 'PayPal-Request-Id': requestId } : {}),
      },
      body,
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON body */ }
    if (!res.ok) throw new PayPalError(data?.message || `PayPal request failed (${res.status})`, res.status, data);
    return data;
  }

  const enc = encodeURIComponent;

  return {
    configured,
    createSubscription: (planId: string, uid: string, returnUrl: string, cancelUrl: string) =>
      call('POST', '/v1/billing/subscriptions', JSON.stringify({
        plan_id: planId,
        custom_id: uid,
        application_context: { brand_name: 'RangeCraft', user_action: 'SUBSCRIBE_NOW', shipping_preference: 'NO_SHIPPING', return_url: returnUrl, cancel_url: cancelUrl },
      }), randomUUID()),
    getSubscription: (id: string) => call('GET', `/v1/billing/subscriptions/${enc(id)}`),
    cancelSubscription: (id: string, reason: string) =>
      call('POST', `/v1/billing/subscriptions/${enc(id)}/cancel`, JSON.stringify({ reason })),
    createOrder: (amountAud: number, customId: string, description: string, returnUrl: string, cancelUrl: string) =>
      call('POST', '/v2/checkout/orders', JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{ custom_id: customId, description: description.slice(0, 127), amount: { currency_code: 'AUD', value: amountAud.toFixed(2) } }],
        payment_source: { paypal: { experience_context: { brand_name: 'RangeCraft', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', return_url: returnUrl, cancel_url: cancelUrl } } },
      }), randomUUID()),
    getOrder: (id: string) => call('GET', `/v2/checkout/orders/${enc(id)}`),
    captureOrder: (id: string) => call('POST', `/v2/checkout/orders/${enc(id)}/capture`, '{}', `capture-${id}`),
    getCapture: (id: string) => call('GET', `/v2/payments/captures/${enc(id)}`),
    getSale: (id: string) => call('GET', `/v1/payments/sale/${enc(id)}`),

    /** The raw event text is spliced in unchanged: re-serialising it can break verification. */
    async verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: string): Promise<boolean> {
      const h = (name: string) => String(headers[name] ?? '');
      const fields = {
        transmission_id: h('paypal-transmission-id'),
        transmission_time: h('paypal-transmission-time'),
        cert_url: h('paypal-cert-url'),
        transmission_sig: h('paypal-transmission-sig'),
        auth_algo: h('paypal-auth-algo'),
        webhook_id: env.PAYPAL_WEBHOOK_ID || '',
      };
      if (Object.values(fields).some((v) => !v)) return false;
      try { JSON.parse(rawBody); } catch { return false; }
      const body = `${JSON.stringify(fields).slice(0, -1)},"webhook_event":${rawBody}}`;
      const result = await call('POST', '/v1/notifications/verify-webhook-signature', body);
      return result.verification_status === 'SUCCESS';
    },
  };
}

export type PayPalClient = ReturnType<typeof createPayPalClient>;
