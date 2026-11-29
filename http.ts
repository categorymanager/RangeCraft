import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { BillingError, type Billing } from './billing';
import { PayPalError, type PayPalClient } from './paypal';
import type { AuthedUser } from './firestoreStore';

export type AuthedRequest = Request & { user?: AuthedUser };

/** In-memory limiter. Per server instance: a brake on abuse, not the quota (that lives in the database). */
export function rateLimit(max: number, windowMs: number, key: (req: AuthedRequest) => string) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const k = key(req);
    let h = hits.get(k);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
    if (++h.n > max) return res.status(429).json({ error: 'Too many requests. Try again shortly.' });
    next();
  };
}

export function requireAuth(verify: (token: string) => Promise<AuthedUser>) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) return res.status(401).json({ error: 'Please sign in first' });
    try { req.user = await verify(token); } catch { return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' }); }
    next();
  };
}

export function sendError(res: Response, error: unknown) {
  if (error instanceof BillingError) return res.status(error.status).json({ error: error.message });
  if (error instanceof PayPalError) {
    console.error('PayPal error', error.status, JSON.stringify(error.body ?? error.message));
    return res.status(502).json({ error: 'PayPal could not complete the request. Please try again.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Something went wrong on our side' });
}

/** Must be mounted BEFORE express.json(): signature checking needs the untouched body. */
export function mountWebhook(app: Express, paypal: PayPalClient, billing: Billing) {
  app.post('/api/paypal/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req: Request, res: Response) => {
    if (!paypal.configured()) return res.status(503).end();
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      if (!(await paypal.verifyWebhook(req.headers, raw))) return res.status(400).json({ error: 'Invalid signature' });
      await billing.handleEvent(JSON.parse(raw));
      res.status(200).json({ received: true });
    } catch (error) {
      // 422 = an event that is not ours (e.g. another product on the same PayPal account): don't retry it.
      if (error instanceof BillingError && error.status === 422) {
        console.warn('Ignored PayPal event:', error.message);
        return res.status(200).json({ ignored: true });
      }
      console.error('Webhook failed; PayPal will retry', error);
      res.status(500).end();
    }
  });
}

export function mountBillingRoutes(
  app: Express,
  deps: { paypal: PayPalClient; billing: Billing; verify: (t: string) => Promise<AuthedUser>; appUrl: () => string | null },
) {
  const { paypal, billing, appUrl } = deps;
  const auth = requireAuth(deps.verify);
  const limit = rateLimit(30, 60_000, (r) => r.user!.uid);
  const id = (v: unknown) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9-]{5,64}$/.test(v)) throw new BillingError('Invalid reference');
    return v;
  };
  const post = (path: string, fn: (req: AuthedRequest) => Promise<unknown>, needsPayPal = true) =>
    app.post(path, auth, limit, async (req: AuthedRequest, res: Response) => {
      try {
        if (needsPayPal && !paypal.configured()) throw new BillingError('Payments are not set up yet', 503);
        res.json(await fn(req));
      } catch (e) { sendError(res, e); }
    });
  // Return links come from server config, never from the browser.
  const origin = () => {
    const url = appUrl();
    if (!url) throw new BillingError('APP_URL is not configured on the server', 503);
    return url;
  };

  app.get('/api/paypal/config', (_req, res) => res.json({ enabled: paypal.configured() }));
  post('/api/paypal/subscribe', async (r) => ({ url: await billing.startSubscription(r.user!, String(r.body?.planKey), origin()) }));
  post('/api/paypal/order', async (r) => ({ url: await billing.startOrder(r.user!, String(r.body?.productId), origin()) }));
  post('/api/paypal/confirm-subscription', (r) => billing.syncSubscription(id(r.body?.subscriptionId), { expectUid: r.user!.uid }));
  post('/api/paypal/confirm-order', (r) => billing.confirmOrder(r.user!, id(r.body?.orderId)));
  post('/api/paypal/cancel', async (r) => { await billing.cancel(r.user!); return { cancelled: true }; });
  post('/api/account/refresh', async (r) => ({ profile: await billing.refresh(r.user!) }), false);
  post('/api/account/start-trial', async (r) => ({ profile: await billing.startTrial(r.user!) }), false);
}
