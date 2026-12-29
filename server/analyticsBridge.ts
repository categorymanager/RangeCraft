import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import { adminDb } from './firestoreStore';
import { FieldValue } from 'firebase-admin/firestore';

export type TelemetryCategory = 'funnel' | 'feature' | 'api_health' | 'error';
export type TelemetryStatus = 'working' | 'ignored_blocked_ip' | 'needs_api_key' | 'issue';

export interface ServerTelemetryEntry {
  id: string;
  timestamp: string;
  source: 'browser' | 'server';
  category: TelemetryCategory;
  eventName: string;
  routePath: string;
  userTier: string;
  status: TelemetryStatus;
  durationMs?: number;
  summary: string;
  mpSent: boolean;
}

const MAX_LOG_ENTRIES = 250;
const BLOCKED_IPS_STORE_PATH = path.join(process.cwd(), '.rangecraft-blocked-ips.json');
export const ANALYTICS_BLOCK_COOKIE_NAME = 'rangecraft_block_analytics';

const runtimeBlockedIps = new Set<string>();
let blockedIpsLoaded = false;

const healthLogs: ServerTelemetryEntry[] = [];
const memoryVisitors = new Map<string, any>();

function trackVisitorInMemory(opts: {
  visitorId: string;
  ip: string;
  userAgent: string;
  userTier: string;
  userId?: string;
  eventName: string;
  category: TelemetryCategory;
  routePath: string;
  summary: string;
  params: Record<string, any>;
}) {
  const existing = memoryVisitors.get(opts.visitorId) || {
    visitorId: opts.visitorId,
    ip: opts.ip,
    userAgent: opts.userAgent,
    userTier: opts.userTier,
    userId: opts.userId || '',
    firstSeenAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    totalVisits: 0,
    actionCount: 0,
    recentEvents: [],
  };

  existing.lastSeenAt = new Date().toISOString();
  existing.totalVisits += 1;
  existing.actionCount += 1;
  existing.userTier = opts.userTier || existing.userTier;
  existing.userId = opts.userId || existing.userId;
  existing.ip = opts.ip || existing.ip;

  existing.recentEvents.push({
    eventName: opts.eventName,
    category: opts.category,
    routePath: opts.routePath,
    summary: opts.summary,
    timestamp: new Date().toISOString(),
    params: opts.params,
  });
  if (existing.recentEvents.length > 50) {
    existing.recentEvents = existing.recentEvents.slice(-50);
  }

  memoryVisitors.set(opts.visitorId, existing);
}
const funnelCounts = {
  pageVisits: 0,
  checkoutsStarted: 0,
  trialsOrPurchases: 0,
  scansFound: 0,
  scansMissed: 0,
  aiRuns: 0,
  aiFallbacks: 0,
  errorsFound: 0,
  blockedVisitsIgnored: 0,
};

const routeDemandCounts = new Map<string, number>();
const interestDemandCounts = new Map<string, number>();
const referrerDemandCounts = new Map<string, number>();
let totalDemandSignals = 0;
let lastDemandSignalAt: string | null = null;

let lastMpAttempt: {
  timestamp: string;
  status: 'sent' | 'needs_api_key' | 'error' | 'blocked_ip';
  detail: string;
} | null = null;

function ensureBlockedIpsLoaded(): void {
  if (blockedIpsLoaded) return;
  blockedIpsLoaded = true;
  try {
    if (fs.existsSync(BLOCKED_IPS_STORE_PATH)) {
      const raw = fs.readFileSync(BLOCKED_IPS_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((ip) => {
          const clean = normalizeIpAddress(String(ip || ''));
          if (clean) runtimeBlockedIps.add(clean);
        });
      }
    }
  } catch {
    // Safe fallback to in-memory only on read-only containers
  }
}

function persistBlockedIps(): void {
  try {
    fs.writeFileSync(BLOCKED_IPS_STORE_PATH, JSON.stringify(Array.from(runtimeBlockedIps), null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

export function normalizeIpAddress(raw: string): string {
  let clean = String(raw || '').split(',')[0].trim();
  if (!clean) return '';
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice(7);
  }
  // Strip optional port on IPv4 like 1.2.3.4:5678
  const ipv4Port = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(clean);
  if (ipv4Port) {
    clean = ipv4Port[1];
  }
  return clean.slice(0, 64);
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const ip = normalizeIpAddress(forwarded);
    if (ip) return ip;
  } else if (Array.isArray(forwarded) && forwarded[0]) {
    const ip = normalizeIpAddress(forwarded[0]);
    if (ip) return ip;
  }
  return normalizeIpAddress(req.ip || req.socket?.remoteAddress || '');
}

function getEnvBlockedIps(): Set<string> {
  const raw = String(process.env.ANALYTICS_BLOCKED_IPS || '');
  const result = new Set<string>();
  raw
    .split(',')
    .map((s) => normalizeIpAddress(s))
    .filter(Boolean)
    .forEach((ip) => result.add(ip));
  return result;
}

export function parseCookieFlag(req: Request, cookieName: string): boolean {
  const cookieHeader = String(req.headers.cookie || '');
  if (!cookieHeader) return false;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === cookieName) {
      return rest.join('=') === '1';
    }
  }
  return false;
}

export function getGa4Config() {
  const measurementId =
    process.env.GA4_MEASUREMENT_ID || process.env.VITE_GA4_MEASUREMENT_ID || 'G-VBHXZT3CNY';
  const apiSecret = String(process.env.GA4_API_SECRET || '').trim();
  const clarityProjectId =
    process.env.CLARITY_PROJECT_ID || process.env.VITE_CLARITY_PROJECT_ID || 'zrqxyj67gu';
  return {
    measurementId,
    clarityProjectId,
    hasServerSecret: Boolean(apiSecret),
    apiSecret,
  };
}

export function getIpExclusionStatus(req: Request): {
  detectedIp: string;
  isBlocked: boolean;
  blockedByEnv: boolean;
  blockedByToggle: boolean;
  blockedByCookie: boolean;
} {
  ensureBlockedIpsLoaded();
  const detectedIp = getClientIp(req);
  const envIps = getEnvBlockedIps();
  const blockedByEnv = Boolean(detectedIp && envIps.has(detectedIp));
  const blockedByToggle = Boolean(detectedIp && runtimeBlockedIps.has(detectedIp));
  const blockedByCookie = parseCookieFlag(req, ANALYTICS_BLOCK_COOKIE_NAME);
  return {
    detectedIp,
    isBlocked: blockedByEnv || blockedByToggle || blockedByCookie,
    blockedByEnv,
    blockedByToggle,
    blockedByCookie,
  };
}

export function stripPiiText(raw: string): string {
  return String(raw || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/\b(?:\+?61|0)[2-478](?:[ -]?\d){8}\b/g, '[redacted-phone]')
    .replace(/\b\d{2}\s?\d{3}\s?\d{3}\s?\d{3}\b/g, '[redacted-abn]')
    .slice(0, 240);
}

export function sanitizeTelemetryParams(raw?: Record<string, any>): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== 'object') return safe;
  const blockedKeys = new Set([
    'email',
    'useremail',
    'supplieremail',
    'storeemail',
    'phone',
    'supplierphone',
    'storephone',
    'fax',
    'supplierfax',
    'abn',
    'supplierabn',
    'storeabn',
    'password',
    'token',
    'authorization',
    'imagebase64',
    'notes',
  ]);
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = key.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    if (!cleanKey || blockedKeys.has(cleanKey.toLowerCase())) continue;
    if (typeof value === 'number' && Number.isFinite(value)) {
      safe[cleanKey] = value;
    } else if (typeof value === 'boolean') {
      safe[cleanKey] = value;
    } else if (typeof value === 'string') {
      safe[cleanKey] = stripPiiText(value).slice(0, 100);
    }
  }
  return safe;
}

function pushHealthEntry(entry: ServerTelemetryEntry): void {
  healthLogs.unshift(entry);
  if (healthLogs.length > MAX_LOG_ENTRIES) {
    healthLogs.length = MAX_LOG_ENTRIES;
  }
}

function updateFunnelCounter(eventName: string, category: TelemetryCategory, status: TelemetryStatus, params: Record<string, any>): void {
  if (status === 'ignored_blocked_ip') {
    funnelCounts.blockedVisitsIgnored += 1;
    return;
  }
  if (category === 'error' || eventName === 'app_error' || status === 'issue') {
    funnelCounts.errorsFound += 1;
  }
  switch (eventName) {
    case 'page_view':
      funnelCounts.pageVisits += 1;
      break;
    case 'begin_checkout':
      funnelCounts.checkoutsStarted += 1;
      break;
    case 'purchase':
    case 'trial_started':
    case 'start_trial':
    case 'subscription_upgrade':
      funnelCounts.trialsOrPurchases += 1;
      break;
    case 'scan_lookup_hit':
    case 'scan_photo_hit':
      funnelCounts.scansFound += 1;
      break;
    case 'scan_lookup_miss':
    case 'scan_photo_miss':
      funnelCounts.scansMissed += 1;
      break;
    case 'ai_strategy_run':
    case 'ai_market_analysis':
    case 'ai_briefing_run':
      funnelCounts.aiRuns += 1;
      if (params.used_fallback === true) {
        funnelCounts.aiFallbacks += 1;
      }
      break;
    default:
      break;
  }
}

function classifyReferrerSource(rawReferrer: string): string {
  const lower = String(rawReferrer || '').toLowerCase();
  if (!lower) return 'Direct / Bookmark';
  if (lower.includes('google.')) return 'Google Search';
  if (lower.includes('bing.') || lower.includes('duckduckgo.') || lower.includes('yahoo.')) return 'Bing / Web Search';
  if (lower.includes('chatgpt.') || lower.includes('openai.') || lower.includes('perplexity.') || lower.includes('claude.')) {
    return 'AI Assistant Discovery';
  }
  if (lower.includes('linkedin.')) return 'LinkedIn';
  if (lower.includes('reddit.')) return 'Reddit';
  if (lower.includes('facebook.') || lower.includes('instagram.')) return 'Meta / Social';
  return 'Referral Link';
}

function recordAggregatedDemandSignal(routePath: string, params: Record<string, any>, refererHeader?: string): void {
  const cleanRoute = String(routePath || '/').split('?')[0].split('#')[0].trim() || '/';
  if (
    cleanRoute.startsWith('/api/') ||
    cleanRoute.startsWith('/admin') ||
    cleanRoute.startsWith('/activity-log')
  ) {
    return;
  }

  routeDemandCounts.set(cleanRoute, (routeDemandCounts.get(cleanRoute) || 0) + 1);
  totalDemandSignals += 1;
  lastDemandSignalAt = new Date().toISOString();

  const candidateTopics = [
    params.demand_topic,
    params.category,
    params.module_name,
    params.search_query,
    params.feature_name,
    params.audience_id,
    params.seasonal_event,
  ];

  for (const rawTopic of candidateTopics) {
    if (typeof rawTopic !== 'string') continue;
    const sanitized = stripPiiText(rawTopic)
      .replace(/\[redacted-[^\]]+\]/gi, '')
      .replace(/[^a-zA-Z0-9 &/+-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
    if (sanitized.length >= 3) {
      interestDemandCounts.set(sanitized, (interestDemandCounts.get(sanitized) || 0) + 1);
    }
  }

  const refRaw = typeof params.referrer_host === 'string' && params.referrer_host
    ? params.referrer_host
    : refererHeader || '';
  const refBucket = classifyReferrerSource(refRaw);
  referrerDemandCounts.set(refBucket, (referrerDemandCounts.get(refBucket) || 0) + 1);
}

const ROUTE_LABEL_FALLBACK: Record<string, string> = {
  '/': 'Home & Live Margin Preview',
  '/calendar': '52-Week Retail Calendar',
  '/promotion-builder': 'Promotion Builder',
  '/clashes': 'Custom Rules & Clash Guard',
  '/scan-order': 'Store Scan & AU PO Builder',
  '/breakeven-basket': 'Margin Simulator',
  '/analytics': 'Trade Spend & Margin',
  '/market-intel': 'Market Intelligence',
  '/executive-briefing': 'Buyer Pitch & Reports',
  '/catalog': 'Product Range',
  '/who-its-for': 'Who RangeCraft Helps',
  '/about': 'About RangeCraft',
  '/sitemap': 'HTML Sitemap',
  '/contact': 'Contact & Support',
  '/checkout': 'AUD Plans & Checkout',
};

export function getAggregatedDemandTelemetry() {
  const topRoutes = Array.from(routeDemandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([routePath, count]) => ({
      path: routePath,
      label: ROUTE_LABEL_FALLBACK[routePath] || routePath,
      count,
    }));

  const topInterests = Array.from(interestDemandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([topic, count]) => ({ topic, count }));

  const topReferrers = Array.from(referrerDemandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([source, count]) => ({ source, count }));

  return {
    topRoutes,
    topInterests,
    topReferrers,
    totalSignals: totalDemandSignals,
    lastSignalAt: lastDemandSignalAt,
  };
}

async function dispatchToGa4Mp(opts: {
  clientId: string;
  eventName: string;
  params: Record<string, string | number | boolean>;
  userId?: string;
  debugMode?: boolean;
}): Promise<{ ok: boolean; status: 'sent' | 'needs_api_key' | 'error'; detail: string; validationMessages?: any[] }> {
  const { measurementId, apiSecret } = getGa4Config();
  if (!apiSecret) {
    lastMpAttempt = {
      timestamp: new Date().toISOString(),
      status: 'needs_api_key',
      detail: 'Add GA4_API_SECRET to environment secrets to enable live server delivery.',
    };
    return {
      ok: false,
      status: 'needs_api_key',
      detail: 'Server tracking key (GA4_API_SECRET) is not set yet.',
    };
  }

  const endpointBase = opts.debugMode
    ? 'https://www.google-analytics.com/debug/mp/collect'
    : 'https://www.google-analytics.com/mp/collect';
  const url = `${endpointBase}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;

  const payload: Record<string, any> = {
    client_id: opts.clientId || `srv.${Date.now()}.${Math.floor(Math.random() * 100000)}`,
    events: [
      {
        name: opts.eventName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40),
        params: {
          ...opts.params,
          engagement_time_msec: typeof opts.params.engagement_time_msec === 'number' ? opts.params.engagement_time_msec : 100,
        },
      },
    ],
  };

  if (opts.userId && opts.userId !== 'guest-local') {
    payload.user_id = String(opts.userId).slice(0, 128);
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });

    if (opts.debugMode) {
      const debugJson: any = await resp.json().catch(() => ({}));
      const messages = Array.isArray(debugJson?.validationMessages) ? debugJson.validationMessages : [];
      if (resp.ok && messages.length === 0) {
        lastMpAttempt = {
          timestamp: new Date().toISOString(),
          status: 'sent',
          detail: 'Google confirmed the test event payload is valid and connected.',
        };
        return {
          ok: true,
          status: 'sent',
          detail: 'Connected and working — Google validated the test tracking event.',
          validationMessages: [],
        };
      }
      const msg = messages[0]?.description || `Google debug check returned HTTP ${resp.status}.`;
      lastMpAttempt = {
        timestamp: new Date().toISOString(),
        status: 'error',
        detail: msg,
      };
      return {
        ok: false,
        status: 'error',
        detail: msg,
        validationMessages: messages,
      };
    }

    if (resp.ok || resp.status === 204) {
      lastMpAttempt = {
        timestamp: new Date().toISOString(),
        status: 'sent',
        detail: `Delivered "${opts.eventName}" to Google Analytics.`,
      };
      return { ok: true, status: 'sent', detail: 'Delivered to Google Analytics server tracking.' };
    }

    lastMpAttempt = {
      timestamp: new Date().toISOString(),
      status: 'error',
      detail: `GA4 server returned HTTP ${resp.status}.`,
    };
    return { ok: false, status: 'error', detail: `GA4 server returned HTTP ${resp.status}.` };
  } catch (err: any) {
    const detail = err?.message || 'Could not reach Google Analytics server endpoint.';
    lastMpAttempt = {
      timestamp: new Date().toISOString(),
      status: 'error',
      detail,
    };
    return { ok: false, status: 'error', detail };
  }
}

export async function recordServerTelemetry(opts: {
  req?: Request;
  source: 'browser' | 'server';
  category: TelemetryCategory;
  eventName: string;
  routePath: string;
  userTier?: string;
  userId?: string;
  clientId?: string;
  durationMs?: number;
  summary: string;
  params?: Record<string, any>;
  isIssue?: boolean;
  bypassIpBlock?: boolean;
}): Promise<ServerTelemetryEntry> {
  const exclusion = opts.req ? getIpExclusionStatus(opts.req) : { isBlocked: false, detectedIp: '' };
  const sanitizedParams = sanitizeTelemetryParams({
    ...opts.params,
    page_location_path: opts.routePath,
    user_tier: opts.userTier || 'guest',
  });

  // Always retain visitor activity history in memory and attempt Firestore sync (ignoring NOT_FOUND / unprovisioned database errors)
  const rawVisId = String(opts.params?.visitorId || opts.clientId || `vis_${opts.req ? getClientIp(opts.req) : 'unknown'}`);
  const visitorId = rawVisId.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  const ip = opts.req ? getClientIp(opts.req) : '';
  const userAgent = opts.req ? String(opts.req.headers['user-agent'] || '').slice(0, 200) : '';

  trackVisitorInMemory({
    visitorId,
    ip,
    userAgent,
    userTier: opts.userTier || 'guest',
    userId: opts.userId,
    eventName: opts.eventName,
    category: opts.category,
    routePath: opts.routePath,
    summary: stripPiiText(opts.summary),
    params: sanitizedParams,
  });

  try {
    const db = adminDb();
    const visitorRef = db.collection('visitors').doc(visitorId);
    const eventPayload = {
      eventName: opts.eventName,
      category: opts.category,
      routePath: opts.routePath,
      summary: stripPiiText(opts.summary),
      timestamp: new Date().toISOString(),
      params: sanitizedParams,
    };
    void visitorRef.set({
      visitorId,
      ip,
      userAgent,
      userTier: opts.userTier || 'guest',
      userId: opts.userId || '',
      lastSeenAt: new Date().toISOString(),
      totalVisits: FieldValue.increment(1),
      actionCount: FieldValue.increment(1),
      recentEvents: FieldValue.arrayUnion(eventPayload),
    }, { merge: true }).catch(() => {});
  } catch {
    // Silently ignore Firestore unprovisioned / NOT_FOUND errors
  }

  if (exclusion.isBlocked && !opts.bypassIpBlock) {
    lastMpAttempt = {
      timestamp: new Date().toISOString(),
      status: 'blocked_ip',
      detail: `Skipped sending "${opts.eventName}" because your IP/device is blocked from tracking.`,
    };
    const entry: ServerTelemetryEntry = {
      id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      source: opts.source,
      category: opts.category,
      eventName: opts.eventName,
      routePath: opts.routePath,
      userTier: opts.userTier || 'guest',
      status: 'ignored_blocked_ip',
      durationMs: opts.durationMs,
      summary: `${stripPiiText(opts.summary)} (ignored — your IP is blocked)`,
      mpSent: false,
    };
    updateFunnelCounter(opts.eventName, opts.category, entry.status, sanitizedParams);
    pushHealthEntry(entry);
    return entry;
  }

  const clientId = opts.clientId || `srv.${Date.now()}.${Math.floor(Math.random() * 100000)}`;
  const mpRes = await dispatchToGa4Mp({
    clientId,
    eventName: opts.eventName,
    params: sanitizedParams,
    userId: opts.userId,
  });

  const entryStatus: TelemetryStatus = opts.isIssue
    ? 'issue'
    : mpRes.status === 'sent'
    ? 'working'
    : mpRes.status === 'needs_api_key'
    ? 'needs_api_key'
    : 'issue';

  const entry: ServerTelemetryEntry = {
    id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    source: opts.source,
    category: opts.category,
    eventName: opts.eventName,
    routePath: opts.routePath,
    userTier: opts.userTier || 'guest',
    status: entryStatus,
    durationMs: opts.durationMs,
    summary: stripPiiText(opts.summary),
    mpSent: mpRes.ok,
  };

  updateFunnelCounter(opts.eventName, opts.category, entry.status, sanitizedParams);
  if (entry.status !== 'ignored_blocked_ip' && entry.category !== 'error') {
    const refererHdr = typeof opts.req?.headers?.referer === 'string' ? opts.req.headers.referer : undefined;
    recordAggregatedDemandSignal(opts.routePath, sanitizedParams, refererHdr);
  }
  pushHealthEntry(entry);
  return entry;
}

export function registerAnalyticsRoutes(app: import('express').Express): void {
  // 1. Public analytics config + detected IP exclusion state (never returns secrets)
  app.get('/api/analytics/config', (req: Request, res: Response) => {
    const gaConfig = getGa4Config();
    const exclusion = getIpExclusionStatus(req);
    res.json({
      measurementId: gaConfig.measurementId,
      clarityProjectId: gaConfig.clarityProjectId,
      hasServerSecret: gaConfig.hasServerSecret,
      ...exclusion,
    });
  });

  // 2. Toggle IP / browser blocking so developer visits never skew user analytics
  app.post('/api/analytics/exclusion', (req: Request, res: Response) => {
    ensureBlockedIpsLoaded();
    const action = req.body?.action === 'unblock' ? 'unblock' : 'block';
    const scope = req.body?.scope === 'browser_only' ? 'browser_only' : 'ip_and_browser';
    const ip = getClientIp(req);

    if (action === 'block') {
      if (scope === 'ip_and_browser' && ip) {
        runtimeBlockedIps.add(ip);
        persistBlockedIps();
      }
      res.cookie(ANALYTICS_BLOCK_COOKIE_NAME, '1', {
        maxAge: 365 * 24 * 60 * 60 * 1000,
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
      });
    } else {
      if (ip) {
        runtimeBlockedIps.delete(ip);
        persistBlockedIps();
      }
      res.clearCookie(ANALYTICS_BLOCK_COOKIE_NAME, { path: '/' });
    }

    return res.json({
      ok: true,
      ...getIpExclusionStatus(req),
    });
  });

  // 3. Client -> Server GA4 Measurement Protocol & Health Collector
  app.post('/api/analytics/collect', async (req: Request, res: Response) => {
    try {
      const eventName = String(req.body?.eventName || '').trim();
      if (!eventName || !/^[a-zA-Z0-9_.-]{2,40}$/.test(eventName)) {
        return res.status(400).json({ error: 'Invalid event name.' });
      }

      const rawCategory = String(req.body?.category || 'feature');
      const category: TelemetryCategory =
        rawCategory === 'funnel' || rawCategory === 'api_health' || rawCategory === 'error'
          ? rawCategory
          : 'feature';

      const routePath = String(req.body?.routePath || '/').slice(0, 120);
      const summary = String(req.body?.summary || eventName).slice(0, 220);
      const clientId = String(req.body?.clientId || '').slice(0, 80);
      const userTier = String(req.body?.userTier || 'guest').slice(0, 40);
      const userId = typeof req.body?.userId === 'string' ? req.body.userId : undefined;
      const isIssue = Boolean(req.body?.isIssue || category === 'error');

      const entry = await recordServerTelemetry({
        req,
        source: 'browser',
        category,
        eventName,
        routePath,
        userTier,
        userId,
        clientId,
        summary,
        params: req.body?.params,
        isIssue,
      });

      return res.json({ ok: true, status: entry.status, mpSent: entry.mpSent });
    } catch {
      return res.status(500).json({ error: 'Could not record tracking event.' });
    }
  });

  // 4. Plain-English "Test Tracking" endpoint (uses Google /debug/mp/collect validator)
  app.post('/api/analytics/test', async (req: Request, res: Response) => {
    const gaConfig = getGa4Config();
    const exclusion = getIpExclusionStatus(req);
    const clientId = String(req.body?.clientId || `test.${Date.now()}.1001`);

    if (!gaConfig.hasServerSecret) {
      await recordServerTelemetry({
        req,
        source: 'server',
        category: 'api_health',
        eventName: 'tracking_test_ping',
        routePath: '/activity-log',
        userTier: 'admin',
        clientId,
        summary: 'Tested server tracking connection (waiting for GA4_API_SECRET).',
        bypassIpBlock: true,
      });

      return res.json({
        ok: false,
        status: 'needs_api_key',
        headline: 'Browser tracking is ready — server tracking needs your GA4 API Secret',
        detail:
          'Add GA4_API_SECRET in your app Secrets to turn on direct server-side conversion tracking. Browser page views and Microsoft Clarity remain unaffected.',
        exclusionActive: exclusion.isBlocked,
      });
    }

    const debugCheck = await dispatchToGa4Mp({
      clientId,
      eventName: 'rangecraft_tracking_test',
      params: {
        test_origin: 'activity_health_panel',
        currency: 'AUD',
      },
      debugMode: true,
    });

    if (debugCheck.ok) {
      // Also send a real non-debug ping if the user explicitly clicked Test Tracking and isn't blocked (or let them know!)
      let liveSent = false;
      if (!exclusion.isBlocked) {
        const liveRes = await dispatchToGa4Mp({
          clientId,
          eventName: 'rangecraft_tracking_test',
          params: { test_origin: 'activity_health_panel', currency: 'AUD' },
          debugMode: false,
        });
        liveSent = liveRes.ok;
      }

      pushHealthEntry({
        id: `tel-${Date.now()}-test`,
        timestamp: new Date().toISOString(),
        source: 'server',
        category: 'api_health',
        eventName: 'rangecraft_tracking_test',
        routePath: '/activity-log',
        userTier: 'developer',
        status: 'working',
        summary: exclusion.isBlocked
          ? 'Google accepted your test tracking setup (your IP remains blocked from live analytics reports).'
          : 'Sent live test event to Google Analytics server tracking.',
        mpSent: liveSent,
      });

      return res.json({
        ok: true,
        status: 'working',
        headline: 'Tracking test passed',
        detail: exclusion.isBlocked
          ? 'Your server tracking key is valid and working. Because your IP is currently blocked, live visits from your IP stay excluded from reports.'
          : 'Google Analytics verified and accepted the test event from your server.',
        exclusionActive: exclusion.isBlocked,
      });
    }

    pushHealthEntry({
      id: `tel-${Date.now()}-test-err`,
      timestamp: new Date().toISOString(),
      source: 'server',
      category: 'error',
      eventName: 'rangecraft_tracking_test',
      routePath: '/activity-log',
      userTier: 'developer',
      status: 'issue',
      summary: `Tracking test failed: ${debugCheck.detail}`,
      mpSent: false,
    });

    return res.status(502).json({
      ok: false,
      status: 'issue',
      headline: 'Server tracking test found an issue',
      detail: debugCheck.detail,
      exclusionActive: exclusion.isBlocked,
    });
  });

  // 5. Health & Funnel Summary for the "Tracking & Site Health" screen
  app.get('/api/analytics/health', (req: Request, res: Response) => {
    const gaConfig = getGa4Config();
    const exclusion = getIpExclusionStatus(req);
    res.json({
      config: {
        measurementId: gaConfig.measurementId,
        clarityProjectId: gaConfig.clarityProjectId,
        hasServerSecret: gaConfig.hasServerSecret,
      },
      exclusion,
      lastMpAttempt,
      counts: { ...funnelCounts },
      events: healthLogs.slice(0, 120),
      checkedAt: new Date().toISOString(),
    });
  });

  // 6. Admin endpoint for unique visitors & retained action history (merging Firestore and in-memory visitors)
  app.get('/api/admin/visitors', async (req: Request, res: Response) => {
    const map = new Map<string, any>();
    memoryVisitors.forEach((v, k) => map.set(k, v));

    try {
      const db = adminDb();
      const snapshot = await db.collection('visitors').orderBy('lastSeenAt', 'desc').limit(200).get();
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        if (data && data.visitorId) {
          map.set(data.visitorId, data);
        }
      });
    } catch {
      // Fallback cleanly to in-memory visitors if Firestore is not provisioned or returns NOT_FOUND
    }

    const visitors = Array.from(map.values()).sort((a: any, b: any) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')));
    return res.json({ visitors, count: visitors.length });
  });
}
