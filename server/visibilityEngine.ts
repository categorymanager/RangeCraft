import fs from 'fs';
import path from 'path';
import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import firebaseConfig from '../firebase-applet-config.json';
import { AUSTRALIAN_52_WEEKS } from '../src/data/calendarEvents';
import {
  ROUTE_SEO_REGISTRY,
  applyRouteOverlay,
  getRouteSeoEntry,
  type RouteKey,
} from '../src/shared/seoRoutes';
import {
  ENHANCEABLE_PUBLIC_ROUTES,
  PROTECTED_VISIBILITY_ROUTES,
  type AdminVisibilityStateResponse,
  type GroundedTrendCitation,
  type GroundedTrendItem,
  type LiveVisibilitySnapshot,
  type PublicVisibilityPayload,
  type RouteVisibilityOverlay,
  type SeasonalSpotlightWindow,
  type VisibilityAdminConfig,
  type VisibilityHistoryEntry,
  type VisibilityRouteKey,
} from '../src/shared/visibilityTypes';
import { getAggregatedDemandTelemetry, recordServerTelemetry } from './analyticsBridge';
import { verifyIdToken } from './firestoreStore';
import { rateLimit, requireAuth, type AuthedRequest } from './http';

const PRIMARY_ADMIN_EMAIL = 'jzaf666@gmail.com';
const CACHE_FILE_PATH = path.join(process.cwd(), '.rangecraft-visibility-cache.json');
const MAX_HISTORY_SNAPSHOTS = 20;
const SCHEDULER_POLL_MS = 30 * 60 * 1000; // Check every 30 min whether refresh interval has elapsed

interface PersistedVisibilityStore {
  config: VisibilityAdminConfig;
  activeSnapshot: LiveVisibilitySnapshot | null;
  history: LiveVisibilitySnapshot[];
}

const DEFAULT_ADMIN_CONFIG: VisibilityAdminConfig = {
  autoRefreshEnabled: true,
  refreshIntervalHours: 24,
  excludedTerms: [],
  pinnedKeywordsByRoute: {},
  lockedRoutes: [],
  manualRouteOverrides: {},
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

let store: PersistedVisibilityStore = {
  config: { ...DEFAULT_ADMIN_CONFIG },
  activeSnapshot: null,
  history: [],
};

let cacheLoadedFromDisk = false;
let activeRefreshPromise: Promise<LiveVisibilitySnapshot> | null = null;
let schedulerStarted = false;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function loadStoreFromDisk(): void {
  if (cacheLoadedFromDisk) return;
  cacheLoadedFromDisk = true;
  try {
    if (fs.existsSync(CACHE_FILE_PATH)) {
      const raw = fs.readFileSync(CACHE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        store = {
          config: {
            ...DEFAULT_ADMIN_CONFIG,
            ...(parsed.config || {}),
            excludedTerms: Array.isArray(parsed.config?.excludedTerms) ? parsed.config.excludedTerms : [],
            pinnedKeywordsByRoute: parsed.config?.pinnedKeywordsByRoute || {},
            lockedRoutes: Array.isArray(parsed.config?.lockedRoutes) ? parsed.config.lockedRoutes : [],
            manualRouteOverrides: parsed.config?.manualRouteOverrides || {},
          },
          activeSnapshot: parsed.activeSnapshot || null,
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY_SNAPSHOTS) : [],
        };
      }
    }
  } catch {
    // Non-fatal fallback to in-memory cache
  }
}

function saveStoreToDisk(): void {
  try {
    fs.writeFileSync(CACHE_FILE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Safe fallback on read-only containers
  }
}

function getMelbourneDateParts(): { year: number; month: number; day: number; formatted: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  const year = getNum('year') || now.getUTCFullYear();
  const month = getNum('month') || now.getUTCMonth() + 1;
  const day = getNum('day') || now.getUTCDate();
  const formatted = now.toLocaleString('en-AU', {
    timeZone: 'Australia/Melbourne',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return { year, month, day, formatted };
}

function getCurrentMelbourneWeekNumber(): number {
  const { year, month, day } = getMelbourneDateParts();
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  const dayOfYear = Math.max(1, Math.floor((current - start) / 86_400_000) + 1);
  return Math.min(52, Math.max(1, Math.ceil(dayOfYear / 7)));
}

export function computeAustralianSeasonalWindow() {
  const currentWeekNumber = getCurrentMelbourneWeekNumber();
  const currentWeekEntry =
    AUSTRALIAN_52_WEEKS.find((w) => w.weekNumber === currentWeekNumber) || AUSTRALIAN_52_WEEKS[0];

  const toWindow = (ev: (typeof AUSTRALIAN_52_WEEKS)[number], weeksAway: number): SeasonalSpotlightWindow => ({
    weekNumber: ev.weekNumber,
    quarter: ev.quarter,
    month: ev.month,
    season: ev.season,
    startDate: ev.startDate,
    endDate: ev.endDate,
    eventName: ev.eventName || ev.defaultTheme,
    defaultTheme: ev.defaultTheme,
    seasonalContext: ev.seasonalContext,
    targetCategoryAffinities: ev.targetCategoryAffinities || [],
    keyShopperDrivers: ev.keyShopperDrivers || [],
    isMajorRetailMoment: Boolean(ev.isMajorRetailMoment),
    weeksAway,
  });

  const activeEvents: SeasonalSpotlightWindow[] = [];
  const upcomingEvents: SeasonalSpotlightWindow[] = [];

  for (let offset = 0; offset <= 6; offset++) {
    const wrappedWeek = ((currentWeekNumber - 1 + offset) % 52) + 1;
    const found = AUSTRALIAN_52_WEEKS.find((w) => w.weekNumber === wrappedWeek);
    if (!found) continue;
    const mapped = toWindow(found, offset);
    if (offset <= 1) {
      activeEvents.push(mapped);
    }
    if (offset >= 1 && (found.isMajorRetailMoment || offset <= 3)) {
      upcomingEvents.push(mapped);
    }
  }

  return {
    currentWeekNumber,
    currentMonth: currentWeekEntry.month,
    currentSeason: currentWeekEntry.season,
    activeEvents: activeEvents.slice(0, 2),
    upcomingEvents: upcomingEvents.slice(0, 4),
  };
}

function cleanKeyword(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

function filterAllowedKeywords(keywords: string[], excludedTerms: string[]): string[] {
  const excludedLower = excludedTerms.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of keywords) {
    const cleaned = cleanKeyword(raw);
    if (!cleaned || cleaned.length < 3) continue;
    const lower = cleaned.toLowerCase();
    if (excludedLower.some((ex) => lower.includes(ex))) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(cleaned);
  }
  return out;
}

function clampTitle(raw: string, fallback: string): string {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= 68) return clean;
  return `${clean.slice(0, 65).trim()}…`;
}

function clampDescription(raw: string, fallback: string): string {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= 165) return clean;
  return `${clean.slice(0, 162).trim()}…`;
}

function parseJsonSafely(rawText?: string): any {
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start !== -1 && end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}

async function fetchGroundedAustralianRetailTrends(
  calendarWindow: ReturnType<typeof computeAustralianSeasonalWindow>,
  siteDemand: ReturnType<typeof getAggregatedDemandTelemetry>
): Promise<{
  groundingUsed: boolean;
  groundingModel?: string;
  groundingNote?: string;
  trends: GroundedTrendItem[];
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      groundingUsed: false,
      groundingNote: 'GEMINI_API_KEY not configured — using live AU 52-week retail calendar and site demand telemetry.',
      trends: [],
    };
  }

  const upcomingSummary = calendarWindow.upcomingEvents
    .map((e) => `Week ${e.weekNumber} (${e.startDate}): ${e.eventName} [${e.targetCategoryAffinities.slice(0, 3).join(', ')}]`)
    .join('; ');

  const topInterestSummary =
    siteDemand.topInterests.length > 0
      ? siteDemand.topInterests.slice(0, 5).map((i) => i.topic).join(', ')
      : '52-week promotional calendar, unit margin calculator, clash rules, wholesale barcode ordering';

  const prompt = [
    `Search live Australian retail, FMCG grocery, wholesale, Shopify/Etsy Australia, and consumer promotional demand trends right now (${calendarWindow.currentMonth}, ${calendarWindow.currentSeason} in Australia, Trade Week ${calendarWindow.currentWeekNumber}).`,
    `Upcoming AU retail milestones: ${upcomingSummary || 'Seasonal AU grocery & consumer retail promotions'}.`,
    `Top platform visitor interests: ${topInterestSummary}.`,
    'Identify 4 concrete, high-intent Australian retail planning & promotional search topics or seasonal shopper drivers currently trending.',
    'Do NOT invent synthetic search volumes or percentages unless citing a verified public source. Do NOT name private third-party SaaS competitors. Keep terms practical for Australian FMCG brands, wholesalers, online sellers, and retail buyers.',
    'Respond ONLY with JSON matching this structure: { "trends": [ { "keyword": "short 2-5 word AU search phrase", "topicSummary": "1 concise sentence describing current AU demand", "categoryTag": "e.g. Seasonal Retail | Margin & Cost | Grocery & FMCG | Online Sellers | Inventory & PO", "relevanceNote": "why this matters to promo timing or margin planning", "targetRoutes": ["overview", "calendar"] } ] }',
    'Valid targetRoutes values: overview, who-its-for, calendar, promotion-builder, clashes, scan-order, breakeven-basket, analytics, market-intel.',
  ].join('\n');

  const responseSchema = {
    type: 'object',
    properties: {
      trends: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            keyword: { type: 'string' },
            topicSummary: { type: 'string' },
            categoryTag: { type: 'string' },
            relevanceNote: { type: 'string' },
            targetRoutes: { type: 'array', items: { type: 'string' } },
          },
          required: ['keyword', 'topicSummary', 'categoryTag', 'relevanceNote'],
        },
      },
    },
    required: ['trends'],
  };

  try {
    let interaction: any;
    try {
      interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        tools: [{ type: 'google_search' }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
        store: false,
      });
    } catch {
      // Safe fallback if strict JSON schema conflicts with grounding on transient model behavior
      interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        tools: [{ type: 'google_search' }],
        store: false,
      });
    }

    const citationsByUrl = new Map<string, GroundedTrendCitation>();
    for (const step of interaction?.steps ?? []) {
      if (step?.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block?.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url.startsWith('http')) {
                citationsByUrl.set(ann.url, {
                  url: ann.url,
                  title: typeof ann.title === 'string' ? ann.title.slice(0, 120) : undefined,
                });
              }
            }
          }
        }
      }
    }
    const extractedCitations = Array.from(citationsByUrl.values()).slice(0, 6);

    const parsed = parseJsonSafely(interaction?.output_text);
    const rawList = Array.isArray(parsed?.trends) ? parsed.trends : [];

    const trends: GroundedTrendItem[] = rawList
      .slice(0, 5)
      .map((item: any, idx: number): GroundedTrendItem | null => {
        const kw = cleanKeyword(item?.keyword || '');
        const summary = String(item?.topicSummary || '').trim().slice(0, 220);
        if (!kw || !summary) return null;

        const validRoutes = (Array.isArray(item?.targetRoutes) ? item.targetRoutes : ['overview', 'calendar'])
          .filter((r: string): r is VisibilityRouteKey =>
            ENHANCEABLE_PUBLIC_ROUTES.includes(r as VisibilityRouteKey)
          );

        return {
          id: `trend-${Date.now()}-${idx}`,
          keyword: kw,
          topicSummary: summary,
          categoryTag: cleanKeyword(item?.categoryTag || 'AU Retail Trend') || 'AU Retail Trend',
          relevanceNote: String(item?.relevanceNote || '').trim().slice(0, 180),
          origin: 'search_grounding',
          targetRoutes: validRoutes.length > 0 ? validRoutes : ['overview', 'calendar'],
          citations: extractedCitations.slice(0, 3),
        };
      })
      .filter((x: GroundedTrendItem | null): x is GroundedTrendItem => x !== null);

    if (trends.length > 0) {
      return {
        groundingUsed: true,
        groundingModel: 'gemini-helium',
        groundingNote:
          extractedCitations.length > 0
            ? `Grounded with ${extractedCitations.length} live web source citation(s).`
            : 'Grounded via Google Search tool.',
        trends,
      };
    }

    return {
      groundingUsed: false,
      groundingModel: 'gemini-helium',
      groundingNote: 'Search grounding returned empty trends; retained calendar & site demand signals.',
      trends: [],
    };
  } catch (err: any) {
    return {
      groundingUsed: false,
      groundingModel: 'gemini-helium',
      groundingNote: `Search grounding paused (${String(err?.message || 'temporary upstream limit').slice(0, 90)}); using calendar & site demand signals.`,
      trends: [],
    };
  }
}

function buildCalendarTrendFallbackItems(
  calendarWindow: ReturnType<typeof computeAustralianSeasonalWindow>
): GroundedTrendItem[] {
  const combined = [...calendarWindow.activeEvents, ...calendarWindow.upcomingEvents];
  const seen = new Set<string>();
  const items: GroundedTrendItem[] = [];

  for (const ev of combined) {
    if (seen.has(ev.eventName)) continue;
    seen.add(ev.eventName);
    items.push({
      id: `cal-w${ev.weekNumber}`,
      keyword: `${ev.eventName} AU promo planning`,
      topicSummary: ev.seasonalContext.slice(0, 200),
      categoryTag: ev.targetCategoryAffinities[0] || `${ev.month} Retail`,
      relevanceNote: ev.keyShopperDrivers.slice(0, 2).join(' · ') || ev.defaultTheme,
      origin: 'calendar',
      targetRoutes: ['overview', 'calendar', 'promotion-builder'],
      citations: [],
    });
    if (items.length >= 3) break;
  }
  return items;
}

function synthesizeSnapshot(opts: {
  triggerMode: LiveVisibilitySnapshot['triggerMode'];
  config: VisibilityAdminConfig;
  calendarWindow: ReturnType<typeof computeAustralianSeasonalWindow>;
  siteDemand: ReturnType<typeof getAggregatedDemandTelemetry>;
  groundedResult: {
    groundingUsed: boolean;
    groundingModel?: string;
    groundingNote?: string;
    trends: GroundedTrendItem[];
  };
  previousSnapshot?: LiveVisibilitySnapshot | null;
}): LiveVisibilitySnapshot {
  const nowIso = new Date().toISOString();
  const intervalHours = Math.min(168, Math.max(6, Number(opts.config.refreshIntervalHours || 24)));
  const nextRefreshIso = new Date(Date.now() + intervalHours * 3600 * 1000).toISOString();

  // Merge grounded search trends with seasonal calendar cues & top site interest items
  const rawTrends: GroundedTrendItem[] = [...opts.groundedResult.trends];

  if (rawTrends.length === 0 && opts.previousSnapshot?.trendingTopics?.length) {
    // Keep prior healthy search-grounded trends if current call fell back
    const priorSearchTrends = opts.previousSnapshot.trendingTopics.filter(
      (t) => t.origin === 'search_grounding'
    );
    rawTrends.push(...priorSearchTrends);
  }

  const calendarFallbackTrends = buildCalendarTrendFallbackItems(opts.calendarWindow);
  for (const cTrend of calendarFallbackTrends) {
    if (!rawTrends.some((t) => t.keyword.toLowerCase() === cTrend.keyword.toLowerCase())) {
      rawTrends.push(cTrend);
    }
  }

  if (opts.siteDemand.topInterests.length > 0) {
    const topInterest = opts.siteDemand.topInterests[0];
    rawTrends.push({
      id: `demand-top-${Date.now()}`,
      keyword: `${topInterest.topic} workflow`,
      topicSummary: `Top visitor interest across public calculators and workspace sessions (${topInterest.count} recorded demand signal${topInterest.count === 1 ? '' : 's'}).`,
      categoryTag: 'Site Demand Signal',
      relevanceNote: 'Surfaced from aggregated privacy-safe visitor interest.',
      origin: 'site_demand',
      targetRoutes: ['overview', 'breakeven-basket', 'calendar'],
      citations: [],
    });
  }

  const excludedLower = opts.config.excludedTerms.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const filteredTrends = rawTrends.filter(
    (t) => !excludedLower.some((ex) => t.keyword.toLowerCase().includes(ex) || t.topicSummary.toLowerCase().includes(ex))
  );

  const nextMajor = opts.calendarWindow.upcomingEvents[0] || opts.calendarWindow.activeEvents[0];
  const primaryAffinity = nextMajor?.targetCategoryAffinities?.slice(0, 2).join(' & ') || 'FMCG & Retail';

  const globalTopKeywords = filterAllowedKeywords(
    [
      ...(nextMajor ? [`${nextMajor.eventName} AU`, ...nextMajor.targetCategoryAffinities.slice(0, 3)] : []),
      ...filteredTrends.map((t) => t.keyword),
      ...opts.siteDemand.topInterests.slice(0, 4).map((i) => i.topic),
      ...Object.values(opts.config.pinnedKeywordsByRoute || {}).flatMap((list) => list || []),
    ],
    opts.config.excludedTerms
  ).slice(0, 18);

  const routeOverlays: Partial<Record<VisibilityRouteKey, RouteVisibilityOverlay>> = {};
  const changeSummary: string[] = [];

  for (const entry of ROUTE_SEO_REGISTRY) {
    const key = entry.key as VisibilityRouteKey;
    if (PROTECTED_VISIBILITY_ROUTES.includes(key)) {
      continue;
    }

    const isLocked = opts.config.lockedRoutes.includes(key);
    const manual = opts.config.manualRouteOverrides?.[key];
    const pins = opts.config.pinnedKeywordsByRoute?.[key] || [];

    if (manual && (manual.title || manual.description || (manual.keywords && manual.keywords.length > 0))) {
      const mergedKeywords = filterAllowedKeywords(
        [...pins, ...(manual.keywords || []), ...entry.keywords],
        opts.config.excludedTerms
      );
      routeOverlays[key] = {
        routeKey: key,
        effectiveTitle: clampTitle(manual.title || entry.title, entry.title),
        effectiveDescription: clampDescription(manual.description || entry.description, entry.description),
        effectiveKeywords: mergedKeywords,
        addedKeywords: filterAllowedKeywords([...pins, ...(manual.keywords || [])], opts.config.excludedTerms),
        dynamicFaqs: [],
        sourceMode: 'admin_override',
        lockedByAdmin: isLocked,
        lastUpdatedAt: nowIso,
      };
      changeSummary.push(`Applied manual admin override on ${entry.path}`);
      continue;
    }

    if (isLocked) {
      routeOverlays[key] = {
        routeKey: key,
        effectiveTitle: entry.title,
        effectiveDescription: entry.description,
        effectiveKeywords: filterAllowedKeywords([...pins, ...entry.keywords], opts.config.excludedTerms),
        addedKeywords: filterAllowedKeywords(pins, opts.config.excludedTerms),
        dynamicFaqs: [],
        sourceMode: 'baseline',
        lockedByAdmin: true,
        lastUpdatedAt: nowIso,
      };
      continue;
    }

    // Dynamic automatic enhancement tailored by route role + live demand
    const routeTrends = filteredTrends.filter((t) => t.targetRoutes.includes(key));
    const seasonalAddonKeywords: string[] = [];
    if (key === 'overview' || key === 'calendar' || key === 'promotion-builder' || key === 'clashes') {
      if (nextMajor) {
        seasonalAddonKeywords.push(`${nextMajor.eventName} AU`, `${nextMajor.month} promo calendar`);
        seasonalAddonKeywords.push(...nextMajor.targetCategoryAffinities.slice(0, 2));
      }
    }
    if (key === 'scan-order' || key === 'catalog') {
      seasonalAddonKeywords.push(`${opts.calendarWindow.currentMonth} stock replenishment AU`);
    }

    const candidateAdded = filterAllowedKeywords(
      [
        ...pins,
        ...seasonalAddonKeywords,
        ...routeTrends.map((t) => t.keyword),
        ...opts.siteDemand.topInterests.slice(0, 2).map((i) => i.topic),
      ],
      opts.config.excludedTerms
    ).slice(0, 8);

    const effectiveKeywords = filterAllowedKeywords(
      [...pins, ...entry.keywords, ...candidateAdded],
      opts.config.excludedTerms
    ).slice(0, 16);

    let effectiveTitle = entry.title;
    let effectiveDescription = entry.description;
    const dynamicFaqs: Array<{ question: string; answer: string }> = [];
    let sitemapPriorityOverride: string | undefined;

    if (key === 'overview' && nextMajor) {
      const topTrendKw = routeTrends[0]?.keyword;
      effectiveDescription = clampDescription(
        `${entry.description} Pre-load ${nextMajor.eventName} (${nextMajor.month}) & ${primaryAffinity} promos in AUD.${topTrendKw ? ` Covers ${topTrendKw}.` : ''}`,
        entry.description
      );
      dynamicFaqs.push({
        question: `How does RangeCraft help plan for ${nextMajor.eventName} in Australia?`,
        answer: `RangeCraft highlights Week ${nextMajor.weekNumber} (${nextMajor.startDate}) on the 52-week Australian retail calendar so teams can time ${primaryAffinity} promos, model net margin after rebates, and check stock readiness early.`,
      });
    } else if (key === 'calendar' && nextMajor) {
      effectiveTitle = clampTitle(
        `52-Week AU Promo Calendar (${nextMajor.month}: ${nextMajor.eventName}) | RangeCraft AU`,
        entry.title
      );
      effectiveDescription = clampDescription(
        `Plan 52 weeks of Australian retail promotions including ${nextMajor.eventName} (Week ${nextMajor.weekNumber}), Easter, EOFY, Black Friday, and Boxing Day with custom hiatus spacing.`,
        entry.description
      );
    } else if (key === 'scan-order' && routeTrends.some((t) => t.targetRoutes.includes('scan-order'))) {
      effectiveDescription = clampDescription(
        `${entry.description} Ready for ${opts.calendarWindow.currentMonth} seasonal restocks and supplier GST orders.`,
        entry.description
      );
    }

    // Slight sitemap priority boost for most visited public key-tool route
    const isTopDemandedRoute = opts.siteDemand.topRoutes
      .slice(0, 2)
      .some((r) => r.path === entry.path && r.count >= 3);
    if (isTopDemandedRoute && entry.sitemapPriority !== '1.0') {
      const boosted = Math.min(0.95, Number(entry.sitemapPriority || '0.7') + 0.05).toFixed(2);
      sitemapPriorityOverride = boosted;
    }

    routeOverlays[key] = {
      routeKey: key,
      effectiveTitle,
      effectiveDescription,
      effectiveKeywords,
      addedKeywords: candidateAdded,
      dynamicFaqs,
      llmsHighlight: nextMajor
        ? `Week ${nextMajor.weekNumber}: ${nextMajor.eventName} (${primaryAffinity})`
        : undefined,
      sitemapPriorityOverride,
      sourceMode: pins.length > 0 || candidateAdded.length > 0 ? 'auto_demand' : 'baseline',
      lockedByAdmin: false,
      lastUpdatedAt: nowIso,
    };
  }

  if (nextMajor) {
    changeSummary.push(
      `Aligned seasonal cues to AU Week ${opts.calendarWindow.currentWeekNumber} & upcoming ${nextMajor.eventName} (W${nextMajor.weekNumber})`
    );
  }
  if (opts.groundedResult.groundingUsed) {
    changeSummary.push(
      `Blended ${opts.groundedResult.trends.length} Google Search-grounded AU retail trend(s)`
    );
  }
  if (opts.siteDemand.totalSignals > 0) {
    changeSummary.push(
      `Incorporated ${opts.siteDemand.totalSignals} aggregated site demand signal(s)`
    );
  }

  const llmsSeasonalBrief = nextMajor
    ? `Active focus for Australia (${opts.calendarWindow.currentMonth}, ${opts.calendarWindow.currentSeason}): preparing ${primaryAffinity} promotions ahead of ${nextMajor.eventName} (Week ${nextMajor.weekNumber}, ${nextMajor.startDate}) with margin floor and custom hiatus safeguards.`
    : `Active focus for Australia (${opts.calendarWindow.currentMonth}): 52-week promotional margin and inventory readiness.`;

  return {
    snapshotId: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    generatedAt: nowIso,
    nextScheduledRefreshAt: nextRefreshIso,
    triggerMode: opts.triggerMode,
    groundingUsed: opts.groundedResult.groundingUsed,
    groundingModel: opts.groundedResult.groundingModel,
    groundingNote: opts.groundedResult.groundingNote,
    activeCalendarWindow: opts.calendarWindow,
    trendingTopics: filteredTrends.slice(0, 8),
    siteDemand: opts.siteDemand,
    routeOverlays,
    globalTopKeywords,
    llmsSeasonalBrief,
    changeSummary,
  };
}

function recordSnapshot(snapshot: LiveVisibilitySnapshot): void {
  store.activeSnapshot = snapshot;
  store.history = [snapshot, ...store.history.filter((s) => s.snapshotId !== snapshot.snapshotId)].slice(
    0,
    MAX_HISTORY_SNAPSHOTS
  );
  saveStoreToDisk();
}

export function getActiveVisibilitySnapshot(): LiveVisibilitySnapshot {
  loadStoreFromDisk();
  if (!store.activeSnapshot) {
    const calendarWindow = computeAustralianSeasonalWindow();
    const siteDemand = getAggregatedDemandTelemetry();
    const baselineSnapshot = synthesizeSnapshot({
      triggerMode: 'startup',
      config: store.config,
      calendarWindow,
      siteDemand,
      groundedResult: {
        groundingUsed: false,
        groundingNote: process.env.GEMINI_API_KEY
          ? 'Initialised with AU seasonal calendar; live web grounding queued.'
          : 'Running with AU 52-week retail calendar and aggregated site demand.',
        trends: [],
      },
    });
    recordSnapshot(baselineSnapshot);
  }
  return store.activeSnapshot!;
}

export function getPublicVisibilityPayload(): PublicVisibilityPayload {
  const snap = getActiveVisibilitySnapshot();
  return {
    snapshotId: snap.snapshotId,
    generatedAt: snap.generatedAt,
    nextScheduledRefreshAt: snap.nextScheduledRefreshAt,
    groundingUsed: snap.groundingUsed,
    activeCalendarWindow: snap.activeCalendarWindow,
    trendingTopics: snap.trendingTopics,
    siteDemand: snap.siteDemand,
    routeOverlays: snap.routeOverlays,
    globalTopKeywords: snap.globalTopKeywords,
    llmsSeasonalBrief: snap.llmsSeasonalBrief,
  };
}

export async function refreshLiveVisibility(
  triggerMode: LiveVisibilitySnapshot['triggerMode'] = 'scheduled'
): Promise<LiveVisibilitySnapshot> {
  loadStoreFromDisk();
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const calendarWindow = computeAustralianSeasonalWindow();
      const siteDemand = getAggregatedDemandTelemetry();
      const groundedResult = await fetchGroundedAustralianRetailTrends(calendarWindow, siteDemand);
      const snapshot = synthesizeSnapshot({
        triggerMode,
        config: store.config,
        calendarWindow,
        siteDemand,
        groundedResult,
        previousSnapshot: store.activeSnapshot,
      });
      recordSnapshot(snapshot);
      return snapshot;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export function startVisibilityScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  loadStoreFromDisk();
  // Hydrate initial baseline synchronously so SSR requests always have seasonal data
  const current = getActiveVisibilitySnapshot();

  // Schedule non-blocking initial live grounding refresh if stale or ungrounded
  const isStaleOrUngrounded =
    !current.groundingUsed ||
    Date.now() - new Date(current.generatedAt).getTime() >= 6 * 3600 * 1000;

  if (process.env.GEMINI_API_KEY && isStaleOrUngrounded && store.config.autoRefreshEnabled) {
    setTimeout(() => {
      void refreshLiveVisibility('startup');
    }, 8000).unref?.();
  }

  setInterval(() => {
    loadStoreFromDisk();
    if (!store.config.autoRefreshEnabled) return;
    const active = getActiveVisibilitySnapshot();
    const dueMs = new Date(active.nextScheduledRefreshAt).getTime();
    if (!Number.isFinite(dueMs) || Date.now() >= dueMs) {
      void refreshLiveVisibility('scheduled');
    }
  }, SCHEDULER_POLL_MS).unref?.();
}

async function isVerifiedContactAdminUser(email: string, emailVerified: boolean, bearerToken: string): Promise<boolean> {
  if (!emailVerified || !email) return false;
  const lower = email.trim().toLowerCase();
  if (lower === PRIMARY_ADMIN_EMAIL) return true;

  // Check /contactAdmins/{emailKey} via Firestore REST API forwarding the caller's Firebase ID token (zero IAM required)
  const dbId =
    firebaseConfig.firestoreDatabaseId &&
    firebaseConfig.firestoreDatabaseId !== 'remixed-firestore-database-id'
      ? firebaseConfig.firestoreDatabaseId
      : '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(
    dbId
  )}/documents/contactAdmins/${encodeURIComponent(lower)}`;

  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${bearerToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return false;
    const docData: any = await resp.json().catch(() => null);
    return docData?.fields?.active?.booleanValue === true;
  } catch {
    return false;
  }
}

function requireVerifiedAdmin() {
  const authMiddleware = requireAuth(verifyIdToken);
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    authMiddleware(req, res, async () => {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
      const ok = await isVerifiedContactAdminUser(
        req.user?.email || '',
        Boolean(req.user?.emailVerified),
        token
      );
      if (!ok) {
        return res.status(403).json({
          error: 'Verified RangeCraft administrator access is required.',
        });
      }
      return next();
    });
  };
}

function buildAdminStateResponse(): AdminVisibilityStateResponse {
  const activeSnapshot = getActiveVisibilitySnapshot();
  // Always refresh live siteDemand counts cleanly in admin view
  const liveSnapshot: LiveVisibilitySnapshot = {
    ...activeSnapshot,
    siteDemand: getAggregatedDemandTelemetry(),
  };

  const history: VisibilityHistoryEntry[] = store.history.map((s) => ({
    snapshotId: s.snapshotId,
    generatedAt: s.generatedAt,
    triggerMode: s.triggerMode,
    groundingUsed: s.groundingUsed,
    globalTopKeywords: s.globalTopKeywords.slice(0, 8),
    changeSummary: s.changeSummary,
    routesEnhancedCount: Object.keys(s.routeOverlays || {}).length,
  }));

  return {
    activeSnapshot: liveSnapshot,
    config: store.config,
    history,
    hasGeminiKey: Boolean(String(process.env.GEMINI_API_KEY || '').trim()),
    serverNowMelbourne: getMelbourneDateParts().formatted,
  };
}

export function registerVisibilityRoutes(app: Express): void {
  startVisibilityScheduler();

  const adminGuards = [
    rateLimit(30, 60_000, (r) => `vis-admin:${r.ip}`),
    requireVerifiedAdmin(),
  ];

  // 1. Public sanitized live visibility payload (SSR boot + client hydration + landing spotlight)
  app.get('/api/visibility/active', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json(getPublicVisibilityPayload());
  });

  // 2. Admin Console state (live signals, route matrix, config, history)
  app.get('/api/visibility/admin/state', ...adminGuards, (_req: AuthedRequest, res: Response) => {
    return res.json(buildAdminStateResponse());
  });

  // 3. Instant admin refresh (collects live AU retail calendar + site demand + Google Search grounding)
  app.post('/api/visibility/admin/refresh', ...adminGuards, async (req: AuthedRequest, res: Response) => {
    try {
      const snapshot = await refreshLiveVisibility('manual_admin');
      void recordServerTelemetry({
        req,
        source: 'server',
        category: 'feature',
        eventName: 'seo_visibility_refresh',
        routePath: '/admin/visibility',
        userId: req.user?.uid,
        summary: `Admin refreshed live SEO & demand snapshot (${snapshot.groundingUsed ? 'search-grounded' : 'calendar + demand'}).`,
      });
      return res.json(buildAdminStateResponse());
    } catch {
      return res.status(500).json({ error: 'Could not refresh live visibility snapshot right now.' });
    }
  });

  // 4. Update admin automation rules, pinned/excluded keywords, locked routes, or manual overrides
  app.post('/api/visibility/admin/config', ...adminGuards, (req: AuthedRequest, res: Response) => {
    loadStoreFromDisk();
    const body = req.body || {};

    const nextInterval = Number(body.refreshIntervalHours);
    const cleanExcluded = Array.isArray(body.excludedTerms)
      ? body.excludedTerms
          .map((t: unknown) => cleanKeyword(String(t || '')))
          .filter((t: string) => t.length >= 2)
          .slice(0, 60)
      : store.config.excludedTerms;

    const cleanLocked = Array.isArray(body.lockedRoutes)
      ? body.lockedRoutes.filter((r: unknown): r is RouteKey =>
          ENHANCEABLE_PUBLIC_ROUTES.includes(r as RouteKey)
        )
      : store.config.lockedRoutes;

    const cleanPins: VisibilityAdminConfig['pinnedKeywordsByRoute'] = {};
    if (body.pinnedKeywordsByRoute && typeof body.pinnedKeywordsByRoute === 'object') {
      for (const [k, v] of Object.entries(body.pinnedKeywordsByRoute)) {
        if (!ENHANCEABLE_PUBLIC_ROUTES.includes(k as RouteKey) || PROTECTED_VISIBILITY_ROUTES.includes(k as RouteKey)) {
          continue;
        }
        if (Array.isArray(v)) {
          cleanPins[k as RouteKey] = v
            .map((item) => cleanKeyword(String(item || '')))
            .filter((item) => item.length >= 2)
            .slice(0, 12);
        }
      }
    } else {
      Object.assign(cleanPins, store.config.pinnedKeywordsByRoute);
    }

    const cleanManual: VisibilityAdminConfig['manualRouteOverrides'] = {};
    if (body.manualRouteOverrides && typeof body.manualRouteOverrides === 'object') {
      for (const [k, v] of Object.entries(body.manualRouteOverrides)) {
        if (!ENHANCEABLE_PUBLIC_ROUTES.includes(k as RouteKey) || PROTECTED_VISIBILITY_ROUTES.includes(k as RouteKey)) {
          continue;
        }
        if (v && typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 90) : undefined;
          const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 220) : undefined;
          const keywords = Array.isArray(obj.keywords)
            ? obj.keywords.map((kw) => cleanKeyword(String(kw || ''))).filter(Boolean).slice(0, 16)
            : undefined;
          if (title || description || (keywords && keywords.length > 0)) {
            cleanManual[k as RouteKey] = {
              ...(title ? { title } : {}),
              ...(description ? { description } : {}),
              ...(keywords ? { keywords } : {}),
            };
          }
        }
      }
    } else {
      Object.assign(cleanManual, store.config.manualRouteOverrides);
    }

    store.config = {
      autoRefreshEnabled:
        typeof body.autoRefreshEnabled === 'boolean'
          ? body.autoRefreshEnabled
          : store.config.autoRefreshEnabled,
      refreshIntervalHours:
        Number.isFinite(nextInterval) && nextInterval >= 6 && nextInterval <= 168
          ? Math.round(nextInterval)
          : store.config.refreshIntervalHours,
      excludedTerms: cleanExcluded,
      pinnedKeywordsByRoute: cleanPins,
      lockedRoutes: cleanLocked,
      manualRouteOverrides: cleanManual,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || 'admin',
    };

    const current = getActiveVisibilitySnapshot();
    const reSynthesized = synthesizeSnapshot({
      triggerMode: 'config_update',
      config: store.config,
      calendarWindow: computeAustralianSeasonalWindow(),
      siteDemand: getAggregatedDemandTelemetry(),
      groundedResult: {
        groundingUsed: current.groundingUsed,
        groundingModel: current.groundingModel,
        groundingNote: current.groundingNote,
        trends: current.trendingTopics.filter((t) => t.origin === 'search_grounding'),
      },
      previousSnapshot: current,
    });
    recordSnapshot(reSynthesized);

    return res.json(buildAdminStateResponse());
  });

  // 5. Rollback to a historical snapshot
  app.post('/api/visibility/admin/rollback', ...adminGuards, (req: AuthedRequest, res: Response) => {
    loadStoreFromDisk();
    const targetId = String(req.body?.snapshotId || '').trim();
    if (!targetId) {
      return res.status(400).json({ error: 'Snapshot ID is required to restore.' });
    }
    const found = store.history.find((s) => s.snapshotId === targetId);
    if (!found) {
      return res.status(404).json({ error: 'Snapshot not found in history.' });
    }

    const restored: LiveVisibilitySnapshot = {
      ...found,
      snapshotId: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      generatedAt: new Date().toISOString(),
      triggerMode: 'rollback',
      changeSummary: [`Restored visibility snapshot from ${found.generatedAt}`, ...(found.changeSummary || [])].slice(0, 5),
    };
    recordSnapshot(restored);
    return res.json(buildAdminStateResponse());
  });
}

export function getAppliedRouteEntryForServer(key: RouteKey) {
  return applyRouteOverlay(getRouteSeoEntry(key), getPublicVisibilityPayload());
}
