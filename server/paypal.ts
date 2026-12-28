import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import { verifyIdToken } from './firestoreStore';
import { rateLimit, requireAuth, type AuthedRequest } from './http';
import { resolveCatalogItem, computeAudGstBreakdown } from '../src/shared/commercialCatalog';
import { resolveServerOrigin } from '../src/shared/seoRoutes';
import { recordServerTelemetry } from './analyticsBridge';

type PayPalEnv = 'sandbox' | 'live';

interface PayPalServerSettings {
  clientId: string;
  clientSecret: string;
  env: PayPalEnv;
  baseUrl: string;
  webhookId: string;
  starterPlanId: string;
  growthPlanId: string;
}

function getPayPalSettings(): PayPalServerSettings {
  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const env: PayPalEnv =
    String(process.env.PAYPAL_ENV || '').trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
  const baseUrl =
    env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const webhookId = String(process.env.PAYPAL_WEBHOOK_ID || '').trim();
  const starterPlanId = String(process.env.PAYPAL_STARTER_PLAN_ID || '').trim();
  const growthPlanId = String(process.env.PAYPAL_GROWTH_PLAN_ID || '').trim();

  return {
    clientId,
    clientSecret,
    env,
    baseUrl,
    webhookId,
    starterPlanId,
    growthPlanId,
  };
}

let cachedToken: { token: string; expiresAt: number; envKey: string } | null = null;

async function getPayPalAccessToken(settings: PayPalServerSettings): Promise<string> {
  const envKey = `${settings.env}:${settings.clientId.slice(0, 8)}`;
  if (cachedToken && cachedToken.envKey === envKey && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const basic = Buffer.from(`${settings.clientId}:${settings.clientSecret}`).toString('base64');
  const resp = await fetch(`${settings.baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  });

  const data: any = await resp.json().catch(() => null);
  if (!resp.ok || !data?.access_token) {
    const errMsg = data?.error_description || data?.message || 'Failed to authenticate with PayPal API.';
    throw new Error(errMsg);
  }

  const expiresInSec = Number(data.expires_in || 32000);
  cachedToken = {
    token: String(data.access_token),
    expiresAt: Date.now() + Math.max(60, expiresInSec - 120) * 1000,
    envKey,
  };
  return cachedToken.token;
}

interface NormalizedLineItem {
  id: string;
  name: string;
  category: 'subscription' | 'credits' | 'service' | 'export';
  billingCycle: 'monthly' | 'one_off';
  unitPriceAud: number;
  quantity: number;
  lineTotalAud: number;
}

function validateAndPriceLineItems(rawItems: unknown): NormalizedLineItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 20) {
    throw new Error('Cart must contain between 1 and 20 valid items.');
  }

  const merged = new Map<string, NormalizedLineItem>();

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid cart item entry.');
    }
    const id = String((raw as any).id || '').trim();
    const fallbackName = typeof (raw as any).name === 'string' ? (raw as any).name : undefined;
    const fallbackPlanType = typeof (raw as any).planType === 'string' ? (raw as any).planType : undefined;
    const catalogItem = resolveCatalogItem(id, fallbackName, fallbackPlanType);
    if (!catalogItem) {
      throw new Error(`Unsupported checkout item: ${id || 'unknown'}`);
    }

    const rawQty = Number((raw as any).quantity ?? 1);
    const quantity = Number.isInteger(rawQty)
      ? Math.max(1, Math.min(catalogItem.maxQuantity, rawQty))
      : 1;

    const existing = merged.get(catalogItem.id);
    const nextQty = existing
      ? Math.min(catalogItem.maxQuantity, existing.quantity + quantity)
      : quantity;

    merged.set(catalogItem.id, {
      id: catalogItem.id,
      name: catalogItem.name,
      category: catalogItem.category,
      billingCycle: catalogItem.billingCycle,
      unitPriceAud: catalogItem.priceAud,
      quantity: nextQty,
      lineTotalAud: Number((catalogItem.priceAud * nextQty).toFixed(2)),
    });
  }

  return Array.from(merged.values());
}

function resolveRequestAppOrigin(req: Request): string {
  const fromServerEnv = resolveServerOrigin({
    appUrl: process.env.APP_URL,
    forwardedProto: req.headers['x-forwarded-proto'] as string | undefined,
    forwardedHost: req.headers['x-forwarded-host'] as string | undefined,
    hostHeader: req.headers.host,
  });

  // Allow localhost in local dev when APP_URL isn't set
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (
    fromServerEnv === 'https://rangecraft.ai.studio' &&
    host &&
    (host.startsWith('localhost:') || host.startsWith('127.0.0.1:'))
  ) {
    return `http://${host}`;
  }
  return fromServerEnv;
}

export function registerPayPalRoutes(app: Express): void {
  const authedPaymentGuards = [
    rateLimit(40, 60_000, (r) => `ip:${r.ip}`),
    requireAuth(verifyIdToken),
    rateLimit(15, 60_000, (r) => `paypal_uid:${r.user!.uid}`),
  ];

  // Public runtime capabilities check (NEVER returns clientSecret!)
  app.get('/api/paypal/config', (_req: Request, res: Response) => {
    const s = getPayPalSettings();
    const enabled = Boolean(s.clientId && s.clientSecret);
    const missingEnvVars: string[] = [];
    if (!s.clientId) missingEnvVars.push('PAYPAL_CLIENT_ID');
    if (!s.clientSecret) missingEnvVars.push('PAYPAL_CLIENT_SECRET');

    return res.json({
      enabled,
      env: s.env,
      clientId: enabled ? s.clientId : null,
      currency: 'AUD',
      subscriptionsConfigured: Boolean(s.starterPlanId && s.growthPlanId),
      webhookConfigured: Boolean(s.webhookId),
      missingEnvVars,
    });
  });

  // Create authoritative PayPal Orders v2 order for Cart or Direct Checkout
  app.post('/api/paypal/orders', ...authedPaymentGuards, async (req: AuthedRequest, res: Response) => {
    try {
      const s = getPayPalSettings();
      if (!s.clientId || !s.clientSecret) {
        return res.status(503).json({
          error:
            'PayPal API credentials are not configured on this server yet. Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in Settings → Secrets.',
        });
      }

      const items = validateAndPriceLineItems(req.body?.items);
      const totalAud = Number(items.reduce((sum, item) => sum + item.lineTotalAud, 0).toFixed(2));
      if (totalAud <= 0) {
        return res.status(400).json({ error: 'Order total must be greater than A$0.00.' });
      }

      const breakdown = computeAudGstBreakdown(totalAud);
      const accessToken = await getPayPalAccessToken(s);
      const origin = resolveRequestAppOrigin(req);
      const referenceId = `RC-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      // Custom ID encodes uid + compact manifest for capture & webhook cross-verification (max 127 chars in PayPal)
      const manifestSummary = items.map((i) => `${i.id}:${i.quantity}`).join(',');
      const customId = `${req.user!.uid}|${manifestSummary}`.slice(0, 127);

      const paypalOrderPayload = {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: referenceId,
            custom_id: customId,
            description:
              items.length === 1
                ? `RangeCraft AU — ${items[0].name}`
                : `RangeCraft AU Commercial Order (${items.length} items)`,
            amount: {
              currency_code: 'AUD',
              value: totalAud.toFixed(2),
              breakdown: {
                item_total: {
                  currency_code: 'AUD',
                  value: totalAud.toFixed(2),
                },
              },
            },
            items: items.map((item) => ({
              name: item.name.slice(0, 127),
              sku: item.id.slice(0, 127),
              unit_amount: {
                currency_code: 'AUD',
                value: item.unitPriceAud.toFixed(2),
              },
              quantity: String(item.quantity),
              category: 'DIGITAL_GOODS',
            })),
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: 'RangeCraft AU',
              locale: 'en-AU',
              landing_page: 'LOGIN',
              shipping_preference: 'NO_SHIPPING',
              user_action: 'PAY_NOW',
              return_url: `${origin}/checkout?paypal_return=1`,
              cancel_url: `${origin}/checkout?paypal_cancel=1`,
            },
          },
        },
      };

      const ppResp = await fetch(`${s.baseUrl}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'PayPal-Request-Id': referenceId,
        },
        body: JSON.stringify(paypalOrderPayload),
        signal: AbortSignal.timeout(12_000),
      });

      const ppData: any = await ppResp.json().catch(() => null);
      if (!ppResp.ok || !ppData?.id) {
        const msg =
          ppData?.details?.[0]?.description ||
          ppData?.message ||
          'PayPal could not initialize this order.';
        return res.status(502).json({ error: msg });
      }

      const approveLink = Array.isArray(ppData.links)
        ? ppData.links.find((l: any) => l?.rel === 'payer-action' || l?.rel === 'approve')?.href || null
        : null;

      void recordServerTelemetry({
        req,
        source: 'server',
        category: 'funnel',
        eventName: 'paypal_order_created',
        routePath: '/checkout',
        userId: req.user?.uid,
        summary: `Created PayPal order ${ppData.id} for A$${totalAud.toFixed(2)}`,
        params: { order_id: ppData.id, total_aud: totalAud, item_count: items.length },
      });

      return res.json({
        orderId: ppData.id,
        referenceId,
        status: ppData.status,
        approveUrl: approveLink,
        totalAud: breakdown.totalIncGstAud,
        subtotalExGstAud: breakdown.subtotalExGstAud,
        gstAud: breakdown.gstAud,
        currency: 'AUD',
        items,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create PayPal order.' });
    }
  });

  // In-memory replay guard binding captured PayPal orders to their owning Firebase UID
  const capturedOrderClaims = new Map<string, { uid: string; captureId: string; capturedAt: string }>();

  function parseEntitlementGrantFromManifest(customId: string): Array<{ id: string; quantity: number; category: string }> {
    const manifestPart = String(customId || '').split('|')[1] || '';
    if (!manifestPart) return [];
    const grants: Array<{ id: string; quantity: number; category: string }> = [];
    manifestPart.split(',').forEach((pair) => {
      const [rawId, rawQty] = pair.split(':');
      const id = String(rawId || '').trim();
      const cat = id ? resolveCatalogItem(id) : null;
      if (cat) {
        const qtyNum = Number(rawQty || 1);
        const safeQty = Number.isInteger(qtyNum)
          ? Math.max(1, Math.min(cat.maxQuantity, qtyNum))
          : 1;
        grants.push({ id: cat.id, quantity: safeQty, category: cat.category });
      }
    });
    return grants;
  }

  // Capture & verify a PayPal Orders v2 order on the server
  app.post('/api/paypal/orders/:orderID/capture', ...authedPaymentGuards, async (req: AuthedRequest, res: Response) => {
    try {
      const s = getPayPalSettings();
      if (!s.clientId || !s.clientSecret) {
        return res.status(503).json({ error: 'PayPal API credentials are not configured on this server.' });
      }

      const orderID = String(req.params.orderID || '').trim();
      if (!/^[A-Z0-9]{10,32}$/i.test(orderID)) {
        return res.status(400).json({ error: 'Invalid PayPal Order ID format.' });
      }

      const existingClaim = capturedOrderClaims.get(orderID);
      if (existingClaim && existingClaim.uid !== req.user!.uid) {
        return res.status(403).json({ error: 'This PayPal order belongs to a different account.' });
      }

      const accessToken = await getPayPalAccessToken(s);

      // First check order state in case buyer returned after already capturing
      const inspectResp = await fetch(`${s.baseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });
      const existingOrder: any = await inspectResp.json().catch(() => null);
      if (!inspectResp.ok || !existingOrder?.id) {
        return res.status(404).json({ error: 'PayPal order could not be found.' });
      }

      const existingUnit = existingOrder.purchase_units?.[0];
      const existingCustomUid = String(existingUnit?.custom_id || '').split('|')[0];
      if (!existingCustomUid || existingCustomUid !== req.user!.uid) {
        return res.status(403).json({ error: 'This PayPal order belongs to a different account or is missing owner verification.' });
      }

      let finalOrder = existingOrder;
      if (existingOrder.status !== 'COMPLETED') {
        const captureResp = await fetch(
          `${s.baseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
              'PayPal-Request-Id': `CAP-${orderID}`,
            },
            signal: AbortSignal.timeout(12_000),
          }
        );
        finalOrder = await captureResp.json().catch(() => null);
        if (!captureResp.ok || !finalOrder) {
          const msg =
            finalOrder?.details?.[0]?.description ||
            finalOrder?.message ||
            'PayPal payment capture was declined or incomplete.';
          return res.status(402).json({ error: msg });
        }
      }

      const purchaseUnit = finalOrder.purchase_units?.[0];
      const capture = purchaseUnit?.payments?.captures?.[0];
      if (finalOrder.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') {
        return res.status(402).json({
          error: `PayPal payment status is ${capture?.status || finalOrder.status || 'PENDING'}. Payment must be COMPLETED to unlock access.`,
        });
      }

      const capturedAmountAud = Number(capture?.amount?.value ?? purchaseUnit?.amount?.value ?? 0);
      const capturedCurrency = String(capture?.amount?.currency_code ?? 'AUD');
      if (capturedCurrency !== 'AUD' || !Number.isFinite(capturedAmountAud) || capturedAmountAud <= 0) {
        return res.status(400).json({ error: 'Captured PayPal currency or amount mismatch.' });
      }

      const customId = String(purchaseUnit?.custom_id || '');
      const entitlementGrant = parseEntitlementGrantFromManifest(customId);
      const alreadyClaimed = Boolean(existingClaim);
      if (!alreadyClaimed) {
        if (capturedOrderClaims.size > 5000) {
          const oldestKey = capturedOrderClaims.keys().next().value;
          if (oldestKey) capturedOrderClaims.delete(oldestKey);
        }
        capturedOrderClaims.set(orderID, {
          uid: req.user!.uid,
          captureId: String(capture.id || ''),
          capturedAt: String(capture.create_time || new Date().toISOString()),
        });
      }

      const payerEmail = String(finalOrder.payer?.email_address || req.user!.email || '');
      const payerFirst = String(finalOrder.payer?.name?.given_name || '');
      const payerLast = String(finalOrder.payer?.name?.surname || '');
      const payerName = `${payerFirst} ${payerLast}`.trim() || req.user!.name || payerEmail;
      const breakdown = computeAudGstBreakdown(capturedAmountAud);

      void recordServerTelemetry({
        req,
        source: 'server',
        category: 'funnel',
        eventName: 'paypal_order_captured',
        routePath: '/checkout',
        userId: req.user?.uid,
        summary: `Captured PayPal payment ${capture.id} (A$${capturedAmountAud.toFixed(2)})`,
        params: {
          order_id: finalOrder.id,
          capture_id: capture.id,
          amount_aud: capturedAmountAud,
          env: s.env,
          already_claimed: alreadyClaimed,
        },
      });

      return res.json({
        verified: true,
        alreadyClaimed,
        entitlementGrant,
        env: s.env,
        orderId: finalOrder.id,
        captureId: capture.id,
        status: capture.status,
        payerEmail,
        payerName,
        payerId: finalOrder.payer?.payer_id || '',
        totalAud: breakdown.totalIncGstAud,
        subtotalExGstAud: breakdown.subtotalExGstAud,
        gstAud: breakdown.gstAud,
        currency: 'AUD',
        capturedAt: capture.create_time || new Date().toISOString(),
        customId,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to verify PayPal capture.' });
    }
  });

  // Verify PayPal Subscriptions API v1 when returning from a PayPal subscription redirect
  app.post(
    '/api/paypal/subscriptions/:subscriptionID/verify',
    ...authedPaymentGuards,
    async (req: AuthedRequest, res: Response) => {
      try {
        const s = getPayPalSettings();
        if (!s.clientId || !s.clientSecret) {
          return res.status(503).json({ error: 'PayPal API credentials are not configured.' });
        }
        const subscriptionID = String(req.params.subscriptionID || '').trim();
        if (!/^I-[A-Z0-9]{8,32}$/i.test(subscriptionID)) {
          return res.status(400).json({ error: 'Invalid PayPal Subscription ID.' });
        }
        const accessToken = await getPayPalAccessToken(s);
        const resp = await fetch(
          `${s.baseUrl}/v1/billing/subscriptions/${encodeURIComponent(subscriptionID)}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(10_000),
          }
        );
        const sub: any = await resp.json().catch(() => null);
        if (!resp.ok || !sub?.id) {
          return res.status(404).json({ error: 'Subscription not found in PayPal.' });
        }
        if (sub.custom_id && String(sub.custom_id) !== req.user!.uid) {
          return res.status(403).json({ error: 'Subscription belongs to a different account.' });
        }
        if (sub.status !== 'ACTIVE' && sub.status !== 'APPROVED') {
          return res.status(402).json({ error: `Subscription status is ${sub.status}.` });
        }
        const planKey =
          sub.plan_id === s.starterPlanId
            ? 'starter_plan'
            : sub.plan_id === s.growthPlanId
            ? 'pro_planner'
            : null;
        return res.json({
          verified: true,
          subscriptionId: sub.id,
          status: sub.status,
          planKey,
        });
      } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Could not verify PayPal subscription.' });
      }
    }
  );

  // PayPal Webhook signature verification endpoint
  app.post('/api/paypal/webhook', async (req: Request, res: Response) => {
    try {
      const s = getPayPalSettings();
      if (!s.clientId || !s.clientSecret || !s.webhookId) {
        return res.status(503).json({ error: 'PayPal webhook verification not configured.' });
      }

      const transmissionId = req.header('paypal-transmission-id') || '';
      const transmissionTime = req.header('paypal-transmission-time') || '';
      const certUrl = req.header('paypal-cert-url') || '';
      const authAlgo = req.header('paypal-auth-algo') || '';
      const transmissionSig = req.header('paypal-transmission-sig') || '';

      if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) {
        return res.status(400).json({ error: 'Missing PayPal webhook signature headers.' });
      }

      const accessToken = await getPayPalAccessToken(s);
      const verifyResp = await fetch(`${s.baseUrl}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transmission_id: transmissionId,
          transmission_time: transmissionTime,
          cert_url: certUrl,
          auth_algo: authAlgo,
          transmission_sig: transmissionSig,
          webhook_id: s.webhookId,
          webhook_event: req.body,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      const verifyData: any = await verifyResp.json().catch(() => null);
      if (!verifyResp.ok || verifyData?.verification_status !== 'SUCCESS') {
        return res.status(400).json({ error: 'PayPal webhook signature verification failed.' });
      }

      const eventType = String(req.body?.event_type || 'UNKNOWN');
      void recordServerTelemetry({
        req,
        source: 'server',
        category: 'funnel',
        eventName: 'paypal_webhook_verified',
        routePath: '/api/paypal/webhook',
        summary: `Verified PayPal webhook event: ${eventType}`,
        params: { event_type: eventType },
      });

      return res.json({ received: true, verified: true, eventType });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Webhook processing error.' });
    }
  });
}
