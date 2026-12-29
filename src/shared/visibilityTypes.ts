import type { AppTab, CheckoutPlanType } from '../types';

export type VisibilityRouteKey = AppTab | 'checkout';

export type VisibilitySignalOrigin = 'calendar' | 'search_grounding' | 'site_demand' | 'admin_pin';

export interface SeasonalSpotlightWindow {
  weekNumber: number;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  month: string;
  season: 'summer' | 'autumn' | 'winter' | 'spring';
  startDate: string;
  endDate: string;
  eventName: string;
  defaultTheme: string;
  seasonalContext: string;
  targetCategoryAffinities: string[];
  keyShopperDrivers: string[];
  isMajorRetailMoment: boolean;
  weeksAway: number;
}

export interface GroundedTrendCitation {
  title?: string;
  url: string;
}

export interface GroundedTrendItem {
  id: string;
  keyword: string;
  topicSummary: string;
  categoryTag: string;
  relevanceNote: string;
  origin: VisibilitySignalOrigin;
  targetRoutes: VisibilityRouteKey[];
  citations: GroundedTrendCitation[];
}

export interface RouteFaqAddon {
  question: string;
  answer: string;
}

export interface RouteVisibilityOverlay {
  routeKey: VisibilityRouteKey;
  effectiveTitle: string;
  effectiveDescription: string;
  effectiveKeywords: string[];
  addedKeywords: string[];
  dynamicFaqs: RouteFaqAddon[];
  llmsHighlight?: string;
  sitemapPriorityOverride?: string;
  sourceMode: 'baseline' | 'auto_demand' | 'admin_override';
  lockedByAdmin?: boolean;
  lastUpdatedAt: string;
}

export interface AggregatedDemandStats {
  topRoutes: Array<{ path: string; label: string; count: number }>;
  topInterests: Array<{ topic: string; count: number }>;
  topReferrers: Array<{ source: string; count: number }>;
  totalSignals: number;
  lastSignalAt: string | null;
}

export interface ManualRouteMetaOverride {
  title?: string;
  description?: string;
  keywords?: string[];
}

export interface VisibilityAdminConfig {
  autoRefreshEnabled: boolean;
  refreshIntervalHours: number;
  excludedTerms: string[];
  pinnedKeywordsByRoute: Partial<Record<VisibilityRouteKey, string[]>>;
  lockedRoutes: VisibilityRouteKey[];
  manualRouteOverrides: Partial<Record<VisibilityRouteKey, ManualRouteMetaOverride>>;
  updatedAt: string;
  updatedBy?: string;
}

export interface LiveVisibilitySnapshot {
  snapshotId: string;
  generatedAt: string;
  nextScheduledRefreshAt: string;
  triggerMode: 'startup' | 'scheduled' | 'manual_admin' | 'config_update' | 'rollback';
  groundingUsed: boolean;
  groundingModel?: string;
  groundingNote?: string;
  activeCalendarWindow: {
    currentWeekNumber: number;
    currentMonth: string;
    currentSeason: 'summer' | 'autumn' | 'winter' | 'spring';
    activeEvents: SeasonalSpotlightWindow[];
    upcomingEvents: SeasonalSpotlightWindow[];
  };
  trendingTopics: GroundedTrendItem[];
  siteDemand: AggregatedDemandStats;
  routeOverlays: Partial<Record<VisibilityRouteKey, RouteVisibilityOverlay>>;
  globalTopKeywords: string[];
  llmsSeasonalBrief: string;
  changeSummary: string[];
}

export interface PublicVisibilityPayload {
  snapshotId: string;
  generatedAt: string;
  nextScheduledRefreshAt: string;
  groundingUsed: boolean;
  activeCalendarWindow: LiveVisibilitySnapshot['activeCalendarWindow'];
  trendingTopics: GroundedTrendItem[];
  siteDemand: AggregatedDemandStats;
  routeOverlays: Partial<Record<VisibilityRouteKey, RouteVisibilityOverlay>>;
  globalTopKeywords: string[];
  llmsSeasonalBrief: string;
}

export interface VisibilityHistoryEntry {
  snapshotId: string;
  generatedAt: string;
  triggerMode: LiveVisibilitySnapshot['triggerMode'];
  groundingUsed: boolean;
  globalTopKeywords: string[];
  changeSummary: string[];
  routesEnhancedCount: number;
}

export interface AdminVisibilityStateResponse {
  activeSnapshot: LiveVisibilitySnapshot;
  config: VisibilityAdminConfig;
  history: VisibilityHistoryEntry[];
  hasGeminiKey: boolean;
  serverNowMelbourne: string;
}

export const PROTECTED_VISIBILITY_ROUTES: VisibilityRouteKey[] = [
  'terms',
  'privacy',
  'copyright',
  'checkout',
  'admin-messages',
  'admin-visibility',
  'activity-log',
];

export const ENHANCEABLE_PUBLIC_ROUTES: VisibilityRouteKey[] = [
  'overview',
  'who-its-for',
  'about',
  'calendar',
  'promotion-builder',
  'analytics',
  'clashes',
  'scan-order',
  'breakeven-basket',
  'market-intel',
  'executive-briefing',
  'catalog',
  'dashboard',
  'sitemap',
  'contact',
];

export type VisibilityCheckoutPlanRef = CheckoutPlanType;
