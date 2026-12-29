/**
 * Unified Client + Server Analytics, Developer IP Blocking & Site Health Telemetry
 * - Browser: Google Analytics 4 (gtag.js) + Microsoft Clarity
 * - Server: GA4 Measurement Protocol (/api/analytics/collect -> mp/collect)
 * - Privacy & Accuracy: Blocks developer IP / browser traffic cleanly when enabled
 */

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    dataLayer?: any[];
    clarity?: (...args: any[]) => void;
    __RANGECRAFT_BOOT__?: {
      canonicalOrigin?: string;
      analyticsBlocked?: boolean;
      measurementId?: string;
      clarityProjectId?: string;
      hasServerSecret?: boolean;
      visibility?: import('../shared/visibilityTypes').PublicVisibilityPayload;
    };
  }
}

export const GA4_MEASUREMENT_ID =
  (typeof window !== 'undefined' && window.__RANGECRAFT_BOOT__?.measurementId) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GA4_MEASUREMENT_ID) ||
  'G-VBHXZT3CNY';

export const CLARITY_PROJECT_ID =
  (typeof window !== 'undefined' && window.__RANGECRAFT_BOOT__?.clarityProjectId) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_CLARITY_PROJECT_ID) ||
  'zrqxyj67gu';

const CLIENT_ID_STORAGE_KEY = 'rangecraft_ga_client_id';
const VISITOR_ID_STORAGE_KEY = 'rangecraft_visitor_id';
const LOCAL_OPT_OUT_KEY = 'rangecraft_analytics_excluded';

export interface AnalyticsExclusionState {
  detectedIp: string;
  isBlocked: boolean;
  blockedByEnv: boolean;
  blockedByToggle: boolean;
  blockedByCookie: boolean;
  blockedByLocalBrowser: boolean;
}

export interface TelemetryEventRow {
  id: string;
  timestamp: string;
  source: 'browser' | 'server';
  category: 'funnel' | 'feature' | 'api_health' | 'error';
  eventName: string;
  routePath: string;
  userTier: string;
  status: 'working' | 'ignored_blocked_ip' | 'needs_api_key' | 'issue';
  durationMs?: number;
  summary: string;
  mpSent: boolean;
}

export interface TrackingHealthSnapshot {
  config: {
    measurementId: string;
    clarityProjectId: string;
    hasServerSecret: boolean;
  };
  exclusion: AnalyticsExclusionState;
  lastMpAttempt: {
    timestamp: string;
    status: 'sent' | 'needs_api_key' | 'error' | 'blocked_ip';
    detail: string;
  } | null;
  counts: {
    pageVisits: number;
    checkoutsStarted: number;
    trialsOrPurchases: number;
    scansFound: number;
    scansMissed: number;
    aiRuns: number;
    aiFallbacks: number;
    errorsFound: number;
    blockedVisitsIgnored: number;
  };
  events: TelemetryEventRow[];
  checkedAt: string;
}

let isInitialized = false;
let hasConfiguredGtag = false;
let currentUserTier = 'guest';
let currentUserId = '';
let cachedBlocked = false;

function hasLocalBrowserOptOut(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(LOCAL_OPT_OUT_KEY) === '1') return true;
  } catch {
    // ignore storage errors
  }
  return document.cookie.split(';').some((part) => part.trim().startsWith('rangecraft_block_analytics=1'));
}

export function isAnalyticsBlocked(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    cachedBlocked ||
      window.__RANGECRAFT_BOOT__?.analyticsBlocked ||
      hasLocalBrowserOptOut() ||
      (window as any)[`ga-disable-${GA4_MEASUREMENT_ID}`] === true ||
      (window as any)['ga-disable-G-VBHXZT3CNY'] === true
  );
}

function applyBrowserBlockingFlags(blocked: boolean): void {
  cachedBlocked = blocked;
  if (typeof window === 'undefined') return;
  (window as any)[`ga-disable-${GA4_MEASUREMENT_ID}`] = blocked;
  (window as any)['ga-disable-G-VBHXZT3CNY'] = blocked;
  if (window.__RANGECRAFT_BOOT__) {
    window.__RANGECRAFT_BOOT__.analyticsBlocked = blocked;
  }
  try {
    window.clarity?.('consent', !blocked);
  } catch {
    // ignore
  }
}

export function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'server.100000';
  try {
    // Prefer genuine _ga cookie client ID so browser + server mp/collect share the same user session
    const gaCookie = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('_ga='));
    if (gaCookie) {
      const val = decodeURIComponent(gaCookie.slice(4));
      const parts = val.split('.');
      if (parts.length >= 4) {
        return `${parts[2]}.${parts[3]}`;
      }
    }
    const stored = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (stored && /^\d+\.\d+$/.test(stored)) return stored;
    const generated = `${Math.floor(100000000 + Math.random() * 900000000)}.${Math.floor(Date.now() / 1000)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `${Math.floor(100000000 + Math.random() * 900000000)}.${Math.floor(Date.now() / 1000)}`;
  }
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'server_visitor';
  try {
    let stored = localStorage.getItem(VISITOR_ID_STORAGE_KEY);
    if (!stored) {
      stored = `vis_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`;
      localStorage.setItem(VISITOR_ID_STORAGE_KEY, stored);
    }
    return stored;
  } catch {
    return 'vis_fallback';
  }
}

function sanitizeClientParams(params?: Record<string, any>): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  if (!params || typeof params !== 'object') return safe;
  for (const [k, v] of Object.entries(params)) {
    const keyLower = k.toLowerCase();
    if (
      keyLower.includes('email') ||
      keyLower.includes('phone') ||
      keyLower.includes('fax') ||
      keyLower.includes('abn') ||
      keyLower.includes('password') ||
      keyLower.includes('token')
    ) {
      continue;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
      safe[k] = v;
    } else if (typeof v === 'boolean') {
      safe[k] = v;
    } else if (typeof v === 'string') {
      safe[k] = v.slice(0, 120);
    }
  }
  return safe;
}

function loadThirdPartyTagsIfAllowed(): void {
  if (typeof window === 'undefined' || isAnalyticsBlocked()) return;

  // 1. Google Tag (gtm.js / gtag.js loaded once via <head> in index.html; configure without duplicating)
  try {
    if (!window.dataLayer) window.dataLayer = [];
    if (!window.gtag) {
      window.gtag = function () {
        window.dataLayer?.push(arguments);
      };
      window.gtag('js', new Date());
    }
    if (!hasConfiguredGtag) {
      hasConfiguredGtag = true;
      window.gtag('config', GA4_MEASUREMENT_ID, {
        send_page_view: false, // Explicit clean-path page_view sync handles every route
        currency: 'AUD',
        app_name: 'RangeCraft AU',
      });
    }

    if (
      !document.getElementById('ga4-script') &&
      !document.querySelector('script[src*="googletagmanager.com/"]')
    ) {
      const script = document.createElement('script');
      script.id = 'ga4-script';
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtm.js?id=${GA4_MEASUREMENT_ID}`;
      document.head.appendChild(script);
    }
  } catch {
    // Safe fail
  }

  // 2. Microsoft Clarity is loaded once via <head> in index.html; sync consent only
  try {
    window.clarity?.('consent', true);
  } catch {
    // Safe fail
  }
}

export async function initAnalytics(): Promise<void> {
  if (typeof window === 'undefined' || isInitialized) return;
  isInitialized = true;

  // Support quick URL switch e.g. ?dev_exclude=1 or ?dev_exclude=0
  try {
    const params = new URLSearchParams(window.location.search);
    const devParam = params.get('dev_exclude');
    if (devParam === '1') {
      await setMyIpBlocked(true);
    } else if (devParam === '0') {
      await setMyIpBlocked(false);
    }
  } catch {
    // ignore
  }

  const initialBlocked = Boolean(window.__RANGECRAFT_BOOT__?.analyticsBlocked || hasLocalBrowserOptOut());
  applyBrowserBlockingFlags(initialBlocked);

  if (!initialBlocked) {
    loadThirdPartyTagsIfAllowed();
  }

  // Verify live server IP exclusion config cleanly in background
  try {
    const resp = await fetch('/api/analytics/config', { cache: 'no-store' });
    if (resp.ok) {
      const data = await resp.json();
      const serverBlocked = Boolean(data?.isBlocked || hasLocalBrowserOptOut());
      applyBrowserBlockingFlags(serverBlocked);
      if (!serverBlocked) {
        loadThirdPartyTagsIfAllowed();
      }
    }
  } catch {
    // Keep initial boot determination
  }

  // Capture real client errors and unhandled promise rejections
  window.addEventListener('error', (event) => {
    const msg = event?.message || 'Unexpected browser error';
    reportAppError('browser_runtime', msg);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled request failure');
    reportAppError('async_promise', msg);
  });
}

export function sendServerAnalyticsEvent(opts: {
  eventName: string;
  category?: 'funnel' | 'feature' | 'api_health' | 'error';
  routePath?: string;
  summary?: string;
  params?: Record<string, any>;
  isIssue?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify({
    eventName: opts.eventName,
    category: opts.category || 'feature',
    routePath: opts.routePath || window.location.pathname || '/',
    userTier: currentUserTier,
    userId: currentUserId || undefined,
    clientId: getOrCreateClientId(),
    visitorId: getOrCreateVisitorId(),
    summary: opts.summary || opts.eventName,
    params: sanitizeClientParams(opts.params),
    isIssue: Boolean(opts.isIssue),
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/analytics/collect', blob);
      if (queued) return;
    }
    void fetch('/api/analytics/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

export function trackEvent(
  eventName: string,
  params?: Record<string, any>,
  options?: {
    category?: 'funnel' | 'feature' | 'api_health' | 'error';
    summary?: string;
    sendToServer?: boolean;
    isIssue?: boolean;
  }
): void {
  if (typeof window === 'undefined') return;
  const blocked = isAnalyticsBlocked();

  if (!blocked) {
    try {
      if (window.gtag) {
        window.gtag('event', eventName, {
          ...params,
          timestamp: new Date().toISOString(),
        });
      }
      if (window.clarity) {
        window.clarity('event', eventName);
        if (params) {
          Object.entries(params).forEach(([k, v]) => {
            if (typeof v === 'string' || typeof v === 'number') {
              window.clarity?.('set', k, String(v));
            }
          });
        }
      }
    } catch {
      // Silent fail
    }
  }

  // Forward key funnel, checkout, download, error, and page telemetry to server bridge
  // Server respects IP exclusion and updates diagnostic status accurately.
  if (options?.sendToServer) {
    sendServerAnalyticsEvent({
      eventName,
      category: options.category || 'feature',
      summary: options.summary || eventName,
      params,
      isIssue: options.isIssue,
    });
  }
}

export function trackPageViewPath(routePath: string, title: string, tier?: string): void {
  if (tier) currentUserTier = tier;
  if (typeof window === 'undefined') return;

  if (!isAnalyticsBlocked() && window.gtag) {
    window.gtag('config', GA4_MEASUREMENT_ID, {
      page_path: routePath,
      page_title: title,
      page_location: `${window.location.origin}${routePath}${window.location.search}`,
    });
    window.gtag('event', 'page_view', {
      page_path: routePath,
      page_title: title,
      page_location: `${window.location.origin}${routePath}${window.location.search}`,
    });
  }

  if (!isAnalyticsBlocked() && window.clarity) {
    window.clarity('set', 'routePath', routePath);
  }

  let referrerHost = '';
  try {
    if (document.referrer) {
      referrerHost = new URL(document.referrer).hostname.toLowerCase();
    }
  } catch {
    referrerHost = '';
  }

  sendServerAnalyticsEvent({
    eventName: 'page_view',
    category: 'funnel',
    routePath,
    summary: `Visited ${routePath}`,
    params: {
      page_title: title,
      ...(referrerHost ? { referrer_host: referrerHost } : {}),
    },
  });
}

export function trackDemandInterest(topic: string, routePath?: string): void {
  const clean = String(topic || '').trim().slice(0, 60);
  if (!clean) return;
  sendServerAnalyticsEvent({
    eventName: 'demand_interest',
    category: 'feature',
    routePath: routePath || (typeof window !== 'undefined' ? window.location.pathname : '/'),
    summary: `Explored demand topic: ${clean}`,
    params: { demand_topic: clean },
  });
}

export function trackButtonClick(buttonName: string, module: string, metadata?: Record<string, any>): void {
  trackEvent('button_click', {
    button_name: buttonName,
    module,
    ...metadata,
  });
}

export function trackPaywallView(featureName: string, priceAud: number, userTier: string): void {
  trackEvent(
    'paywall_view',
    {
      feature_name: featureName,
      price_aud: priceAud,
      currency: 'AUD',
      user_tier: userTier,
      value: priceAud,
    },
    {
      category: 'funnel',
      summary: `Viewed upgrade prompt for ${featureName} (A$${priceAud})`,
      sendToServer: true,
    }
  );
}

export function trackBeginCheckout(
  exportId: string,
  itemName: string,
  priceAud: number,
  planType: 'single_export' | 'pro_subscription' | string
): void {
  trackEvent(
    'begin_checkout',
    {
      item_id: exportId,
      item_name: itemName,
      value: priceAud,
      currency: 'AUD',
      plan_type: planType,
      items: [{ item_id: exportId, item_name: itemName, price: priceAud, quantity: 1 }],
    },
    {
      category: 'funnel',
      summary: `Started checkout for ${itemName} (A$${priceAud})`,
      sendToServer: true,
    }
  );
}

export function trackCheckoutAbandoned(itemName: string, priceAud: number, reason = 'left_checkout'): void {
  trackEvent(
    'checkout_abandoned',
    {
      item_name: itemName,
      value: priceAud,
      currency: 'AUD',
      abandon_reason: reason,
    },
    {
      category: 'funnel',
      summary: `Left checkout before finishing ${itemName}`,
      sendToServer: true,
    }
  );
}

export function trackTrialStarted(tierName = 'pro_planner', isGuest = false): void {
  trackEvent(
    'trial_started',
    {
      plan_type: tierName,
      trial_days: 14,
      is_guest: isGuest,
      currency: 'AUD',
      value: 0,
    },
    {
      category: 'funnel',
      summary: `Started 14-day free trial (${isGuest ? 'guest' : 'signed in'})`,
      sendToServer: true,
    }
  );
}

export function trackPurchaseSuccess(
  exportId: string,
  itemName: string,
  priceAud: number,
  transactionId: string,
  paymentMethod = 'paypal'
): void {
  trackEvent(
    'purchase',
    {
      transaction_id: transactionId,
      value: priceAud,
      currency: 'AUD',
      tax: Number((priceAud / 11).toFixed(2)), // Inclusive 10% AU GST component
      shipping: 0,
      payment_type: paymentMethod,
      items: [{ item_id: exportId, item_name: itemName, price: priceAud, quantity: 1 }],
    },
    {
      category: 'funnel',
      summary: `Completed order for ${itemName} (A$${priceAud})`,
      sendToServer: true,
    }
  );
}

export function trackSubscriptionUpgrade(planType: string, priceAud: number, userTier: string): void {
  trackEvent(
    'subscription_upgrade',
    {
      plan_type: planType,
      value: priceAud,
      currency: 'AUD',
      user_tier: userTier,
    },
    {
      category: 'funnel',
      summary: `Upgraded to ${planType} (A$${priceAud}/mo)`,
      sendToServer: true,
    }
  );
}

export function trackModuleAccess(moduleName: string, userTier: string): void {
  currentUserTier = userTier || 'guest';
  trackEvent('module_access', {
    module_name: moduleName,
    user_tier: currentUserTier,
  });
}

export function trackExportDownload(
  exportType: string,
  format: 'xlsx' | 'pdf' | 'csv' | 'pptx',
  filename: string
): void {
  trackEvent(
    'file_download',
    {
      export_type: exportType,
      file_format: format,
      file_name: filename,
    },
    {
      category: 'feature',
      summary: `Downloaded ${format.toUpperCase()} export (${exportType})`,
      sendToServer: true,
    }
  );
}

export function reportAppError(area: string, message: string): void {
  sendServerAnalyticsEvent({
    eventName: 'app_error',
    category: 'error',
    summary: `[${area}] ${String(message || 'Unexpected error').slice(0, 160)}`,
    params: { error_area: area },
    isIssue: true,
  });
}

export function setUserAnalyticsContext(userId: string, tier: string, company?: string): void {
  currentUserId = userId || '';
  currentUserTier = tier || 'guest';
  if (isAnalyticsBlocked()) return;
  try {
    if (window.gtag) {
      window.gtag('set', 'user_properties', {
        user_tier: tier,
        company: company || 'Australian Retailer',
      });
    }
    if (window.clarity) {
      window.clarity('identify', userId, undefined, undefined, tier);
      window.clarity('set', 'userTier', tier);
      if (company) window.clarity('set', 'company', company);
    }
  } catch {
    // ignore
  }
}

export async function setMyIpBlocked(
  block: boolean,
  scope: 'ip_and_browser' | 'browser_only' = 'ip_and_browser'
): Promise<AnalyticsExclusionState> {
  try {
    if (block) {
      localStorage.setItem(LOCAL_OPT_OUT_KEY, '1');
    } else {
      localStorage.removeItem(LOCAL_OPT_OUT_KEY);
    }
  } catch {
    // ignore
  }

  applyBrowserBlockingFlags(block);
  if (!block) {
    loadThirdPartyTagsIfAllowed();
  }

  try {
    const resp = await fetch('/api/analytics/exclusion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: block ? 'block' : 'unblock', scope }),
    });
    if (resp.ok) {
      const data = await resp.json();
      const serverBlocked = Boolean(data.isBlocked || hasLocalBrowserOptOut());
      applyBrowserBlockingFlags(serverBlocked);
      return {
        detectedIp: data.detectedIp || '',
        isBlocked: serverBlocked,
        blockedByEnv: Boolean(data.blockedByEnv),
        blockedByToggle: Boolean(data.blockedByToggle),
        blockedByCookie: Boolean(data.blockedByCookie),
        blockedByLocalBrowser: hasLocalBrowserOptOut(),
      };
    }
  } catch {
    // ignore network error and return local state
  }

  return {
    detectedIp: '',
    isBlocked: isAnalyticsBlocked(),
    blockedByEnv: false,
    blockedByToggle: false,
    blockedByCookie: false,
    blockedByLocalBrowser: hasLocalBrowserOptOut(),
  };
}

export async function fetchTrackingHealth(): Promise<TrackingHealthSnapshot | null> {
  try {
    const resp = await fetch('/api/analytics/health', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = await resp.json();
    const blockedByLocalBrowser = hasLocalBrowserOptOut();
    return {
      ...data,
      exclusion: {
        ...data.exclusion,
        blockedByLocalBrowser,
        isBlocked: Boolean(data?.exclusion?.isBlocked || blockedByLocalBrowser),
      },
    };
  } catch {
    return null;
  }
}

export async function runTrackingTest(): Promise<{
  ok: boolean;
  status: string;
  headline: string;
  detail: string;
}> {
  try {
    const resp = await fetch('/api/analytics/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: getOrCreateClientId() }),
    });
    const data = await resp.json().catch(() => ({}));
    return {
      ok: Boolean(data?.ok),
      status: String(data?.status || (resp.ok ? 'working' : 'issue')),
      headline: String(data?.headline || (resp.ok ? 'Tracking test passed' : 'Could not run test')),
      detail: String(data?.detail || 'Check your connection and try again.'),
    };
  } catch {
    return {
      ok: false,
      status: 'issue',
      headline: 'Could not reach server',
      detail: 'Network error while checking server tracking.',
    };
  }
}
