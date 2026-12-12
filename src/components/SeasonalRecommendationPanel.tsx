import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Sun,
  Snowflake,
  Leaf,
  Flower2,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Tag,
  ShieldCheck,
  RefreshCw,
  Plus,
  Check,
} from 'lucide-react';
import { MechanicType, Product, WeekPromotion } from '../types';
import { AUSTRALIAN_52_WEEKS, AustralianSeason } from '../data/calendarEvents';
import {
  classifyProductSeasonAndHolidays,
  getCalendarSeasonalInsights,
  getWeekMeta,
  getWeekSeasonalRecommendations,
  isWeekOffSeasonForProduct,
} from '../utils/seasonalRecommendationEngine';
import {
  autoAlignCalendarWithSeasons,
  calculateWeekMultiSkuFinancials,
  convertOffSeasonPromotionsToClearance,
} from '../utils/promoPlannerEngine';

interface SeasonalRecommendationPanelProps {
  mode: 'calendar' | 'week';
  products: Product[];
  promotions: WeekPromotion[];
  weekNumber?: number;
  currentTheme?: string;
  currentHeroSku?: string;
  currentSecondarySkus?: string[];
  currentMechanicType?: MechanicType;
  isPromoSkipped?: boolean;
  onOpenWeekStudio?: (weekNum: number) => void;
  onSelectHeroSku?: (sku: string) => void;
  onToggleSecondarySku?: (sku: string) => void;
  onConvertWeekToClearance?: () => void;
  onApplyPlan?: (nextPromos: WeekPromotion[], logMessage: string) => void;
  onAddSku?: () => void;
}

const SEASON_META: Record<
  AustralianSeason,
  { label: string; Icon: React.FC<{ className?: string }>; textClass: string; boxClass: string }
> = {
  summer: {
    label: 'Australian Summer',
    Icon: Sun,
    textClass: 'text-amber-600 dark:text-amber-400',
    boxClass: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30',
  },
  autumn: {
    label: 'Australian Autumn',
    Icon: Leaf,
    textClass: 'text-orange-600 dark:text-orange-400',
    boxClass: 'bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30',
  },
  winter: {
    label: 'Australian Winter',
    Icon: Snowflake,
    textClass: 'text-sky-600 dark:text-sky-400',
    boxClass: 'bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/30',
  },
  spring: {
    label: 'Australian Spring',
    Icon: Flower2,
    textClass: 'text-emerald-600 dark:text-emerald-400',
    boxClass: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30',
  },
};

export const SeasonalRecommendationPanel: React.FC<SeasonalRecommendationPanelProps> = ({
  mode,
  products,
  promotions,
  weekNumber = 1,
  currentTheme = 'light',
  currentHeroSku,
  currentSecondarySkus = [],
  currentMechanicType,
  isPromoSkipped = false,
  onOpenWeekStudio,
  onSelectHeroSku,
  onToggleSecondarySku,
  onConvertWeekToClearance,
  onApplyPlan,
  onAddSku,
}) => {
  const isLight = !currentTheme.includes('dark');
  const [seasonFilter, setSeasonFilter] = useState<'all' | AustralianSeason>('all');
  const [calendarSubView, setCalendarSubView] = useState<'holidays' | 'conflicts' | 'opportunities'>('holidays');
  const [showAllWeekRecs, setShowAllWeekRecs] = useState(false);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.sku, p));
    return map;
  }, [products]);

  const calendarInsights = useMemo(
    () => getCalendarSeasonalInsights(products, promotions),
    [products, promotions]
  );

  const weekMeta = useMemo(() => getWeekMeta(weekNumber), [weekNumber]);
  const weekRecs = useMemo(
    () => (mode === 'week' ? getWeekSeasonalRecommendations(weekNumber, products, promotions) : []),
    [mode, weekNumber, products, promotions]
  );

  const unflaggedConflicts = useMemo(
    () => calendarInsights.offSeasonConflicts.filter((c) => !c.isClearanceFlagged),
    [calendarInsights.offSeasonConflicts]
  );

  // Active Week Off-Season Check (Week Studio mode)
  const activeWeekOffSeasonAlerts = useMemo(() => {
    if (mode !== 'week' || isPromoSkipped) return [];
    const skusToCheck = Array.from(new Set([currentHeroSku, ...currentSecondarySkus].filter(Boolean) as string[]));
    const alerts: Array<{ product: Product; reason: string; isHero: boolean }> = [];
    for (const sku of skusToCheck) {
      const prod = productMap.get(sku);
      if (!prod) continue;
      const check = isWeekOffSeasonForProduct(prod, weekNumber);
      if (check.isOffSeason) {
        alerts.push({
          product: prod,
          reason: check.reason || `Off-season match for Week ${weekNumber}`,
          isHero: sku === currentHeroSku,
        });
      }
    }
    return alerts;
  }, [mode, isPromoSkipped, currentHeroSku, currentSecondarySkus, productMap, weekNumber]);

  const topCleanInSeasonCandidate = useMemo(() => {
    return weekRecs.find((r) => r.fitTier !== 'off_season_clash' && r.clashStatus === 'clean') ||
      weekRecs.find((r) => r.fitTier !== 'off_season_clash');
  }, [weekRecs]);

  const holidayWeeks = useMemo(() => {
    return AUSTRALIAN_52_WEEKS.filter((w) => {
      if (seasonFilter !== 'all' && w.season !== seasonFilter) return false;
      return w.holidays.length > 0 || w.isMajorRetailMoment;
    });
  }, [seasonFilter]);

  const handleApplySkuToWeek = (targetWeekNum: number, sku: string) => {
    if (!onApplyPlan) return;
    const prod = productMap.get(sku);
    const targetPromo = promotions.find((p) => p.weekNumber === targetWeekNum);
    if (!prod || !targetPromo) return;

    const meta = getWeekMeta(targetWeekNum);
    const nextSec = (targetPromo.secondarySkus || []).filter((s) => {
      if (s === sku) return false;
      const sp = productMap.get(s);
      return sp ? sp.subcategory !== prod.subcategory : true;
    });
    const secProds = nextSec.map((s) => productMap.get(s)).filter((p): p is Product => Boolean(p));
    const disc = targetPromo.mechanic?.discountValue || 25;
    const promoRrp = Number((prod.rrp * (1 - disc / 100)).toFixed(2));
    const nextMechanic = {
      ...targetPromo.mechanic,
      type: targetPromo.mechanic?.type === 'clearance_markdown' ? ('percentage_off' as const) : (targetPromo.mechanic?.type || 'percentage_off'),
      discountValue: targetPromo.mechanic?.type === 'clearance_markdown' ? 25 : disc,
      promoRrp,
      label: targetPromo.mechanic?.type === 'clearance_markdown' ? `25% Off RRP` : (targetPromo.mechanic?.label || `${disc}% Off RRP`),
    };
    const fin = calculateWeekMultiSkuFinancials(prod, secProds, nextMechanic, targetPromo.isMajorRetailMoment, targetPromo.skuCaseDeals);

    const nextPromotions = promotions.map((p) =>
      p.weekNumber === targetWeekNum
        ? {
            ...p,
            isPromoSkipped: false,
            heroSku: prod.sku,
            secondarySkus: nextSec,
            campaignTheme: meta.holidays.length > 0 ? `${meta.holidays[0]} — ${prod.subcategory} Feature` : meta.defaultTheme,
            mechanic: nextMechanic,
            projectedUnits: fin.projectedUnits,
            projectedRevenueAud: fin.projectedRevenueAud,
            projectedMarginAud: fin.projectedMarginAud,
            projectedMarginPercent: fin.projectedMarginPercent,
            tradeSpendAud: fin.tradeSpendAud,
          }
        : p
    );

    onApplyPlan(
      nextPromotions,
      `Slotted ${prod.name} (${prod.sku}) into Week ${targetWeekNum} (${meta.holidays[0] || meta.defaultTheme}).`
    );
  };

  const handleConvertSingleWeekToClearance = (targetWeekNum: number) => {
    if (!onApplyPlan) return;
    const targetPromo = promotions.find((p) => p.weekNumber === targetWeekNum);
    if (!targetPromo) return;
    const hero = productMap.get(targetPromo.heroSku);
    if (!hero) return;

    const clearanceRrp = Number((hero.rrp * 0.6).toFixed(2));
    const clearanceMechanic = {
      ...targetPromo.mechanic,
      type: 'clearance_markdown' as const,
      discountValue: 40,
      promoRrp: clearanceRrp,
      label: `Seasonal Clearance 40% Off ($${clearanceRrp.toFixed(2)})`,
    };
    const secProds = (targetPromo.secondarySkus || []).map((s) => productMap.get(s)).filter((p): p is Product => Boolean(p));
    const fin = calculateWeekMultiSkuFinancials(hero, secProds, clearanceMechanic, targetPromo.isMajorRetailMoment, targetPromo.skuCaseDeals);

    const nextPromos = promotions.map((p) =>
      p.weekNumber === targetWeekNum
        ? {
            ...p,
            strategicObjective: 'clearance' as const,
            campaignTheme: p.campaignTheme.includes('Clearance') ? p.campaignTheme : `${p.campaignTheme} · Seasonal Clearance`,
            mechanic: clearanceMechanic,
            projectedUnits: fin.projectedUnits,
            projectedRevenueAud: fin.projectedRevenueAud,
            projectedMarginAud: fin.projectedMarginAud,
            projectedMarginPercent: fin.projectedMarginPercent,
            tradeSpendAud: fin.tradeSpendAud,
          }
        : p
    );

    onApplyPlan(
      nextPromos,
      `Converted off-season Week ${targetWeekNum} (${hero.name}) to Clearance Markdown.`
    );
  };

  const handleBulkClearance = () => {
    if (!onApplyPlan) return;
    const { updatedPromotions, convertedCount } = convertOffSeasonPromotionsToClearance(promotions, products);
    onApplyPlan(
      updatedPromotions,
      convertedCount > 0
        ? `Converted ${convertedCount} off-season promotional ${convertedCount === 1 ? 'week' : 'weeks'} to Clearance Markdown.`
        : 'All off-season weeks are already flagged as Clearance Markdown.'
    );
  };

  const handleAutoAlignAll = () => {
    if (!onApplyPlan) return;
    const { alignedPromotions, swappedWeeks, clearanceConvertedWeeks } = autoAlignCalendarWithSeasons(promotions, products);
    onApplyPlan(
      alignedPromotions,
      `Seasonally aligned 52-week plan: ${swappedWeeks} weeks upgraded to in-season/holiday SKUs, ${clearanceConvertedWeeks} moved to Clearance Markdown.`
    );
  };

  if (products.length === 0) {
    return null;
  }

  // =========================================================================
  // WEEK STUDIO MODE
  // =========================================================================
  if (mode === 'week') {
    const seasonInfo = SEASON_META[weekMeta.season];
    const SeasonIcon = seasonInfo.Icon;
    const visibleRecs = showAllWeekRecs ? weekRecs : weekRecs.slice(0, 6);

    return (
      <section
        aria-label="Week Seasonal & Holiday Recommendation Engine"
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
          isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#1d1440] border-slate-800 shadow-sm'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className={`inline-flex items-center gap-1.5 ${seasonInfo.textClass}`}>
                <SeasonIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{seasonInfo.label}</span>
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                Week {weekMeta.weekNumber} ({weekMeta.startDate} – {weekMeta.endDate})
              </span>
            </div>

            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>Seasonal &amp; Holiday Alignment Engine</span>
            </h3>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              {weekMeta.holidays.length > 0 ? (
                <>
                  <strong className="text-slate-800 dark:text-slate-200">Calendar Moments:</strong>{' '}
                  {weekMeta.holidays.join(' · ')}
                  {' · '}
                </>
              ) : null}
              <span>{weekMeta.shopperDrivers}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Target Categories:</span>
            <span className="font-bold text-slate-900 dark:text-white">
              {weekMeta.targetCategoryAffinities.join(' · ')}
            </span>
          </div>
        </div>

        {/* Off-Season Strict Warning Guard */}
        {activeWeekOffSeasonAlerts.length > 0 && currentMechanicType !== 'clearance_markdown' && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-rose-800 dark:text-rose-300">
                  Off-Season Scheduling Conflict Detected ({activeWeekOffSeasonAlerts.length}{' '}
                  {activeWeekOffSeasonAlerts.length === 1 ? 'SKU' : 'SKUs'})
                </div>
                <p className="text-rose-700 dark:text-rose-200/90">
                  {activeWeekOffSeasonAlerts[0].reason}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onConvertWeekToClearance && (
                <button
                  type="button"
                  onClick={onConvertWeekToClearance}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Convert to Clearance Markdown</span>
                </button>
              )}
              {topCleanInSeasonCandidate && onSelectHeroSku && (
                <button
                  type="button"
                  onClick={() => onSelectHeroSku(topCleanInSeasonCandidate.product.sku)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Swap to {topCleanInSeasonCandidate.product.sku}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {activeWeekOffSeasonAlerts.length > 0 && currentMechanicType === 'clearance_markdown' && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Seasonal Clearance Exception Active:</strong> Off-season inventory is cleared intentionally via Clearance Markdown.
            </span>
          </div>
        )}

        {/* Ranked Recommendations for this Week */}
        {products.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Add SKUs to unlock automated seasonal &amp; holiday product matching for Week {weekNumber}.
            </p>
            {onAddSku && (
              <button
                type="button"
                onClick={onAddSku}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product SKU</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Best Catalog Matches for Week {weekNumber} ({weekRecs.length} SKUs Ranked)
              </h4>
              {weekRecs.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllWeekRecs((prev) => !prev)}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {showAllWeekRecs ? 'Show Top 6' : `Show All ${weekRecs.length}`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleRecs.map((rec) => {
                const isHero = rec.product.sku === currentHeroSku;
                const isSupporting = currentSecondarySkus.includes(rec.product.sku);
                const profile = classifyProductSeasonAndHolidays(rec.product);

                return (
                  <div
                    key={rec.product.sku}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${
                      isHero
                        ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : rec.fitTier === 'off_season_clash'
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/10'
                        : isLight
                        ? 'border-slate-200 bg-slate-50/60'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={rec.product.name}>
                            {rec.product.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {rec.product.sku} · {rec.product.subcategory || rec.product.category}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-black font-mono tabular-nums shrink-0 ${
                            rec.fitTier === 'prime_holiday'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : rec.fitTier === 'strong_season'
                              ? 'text-blue-600 dark:text-blue-400'
                              : rec.fitTier === 'off_season_clash'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {rec.score}/100
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        {rec.matchedHolidays.length > 0 ? (
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                            {rec.matchedHolidays.join(' · ')}
                          </span>
                        ) : (
                          <span>{profile.seasonalLabel}</span>
                        )}
                        {rec.reasons[0] ? ` — ${rec.reasons[0]}` : ''}
                      </div>

                      <div className="text-[11px] font-semibold">
                        {rec.clashStatus === 'clean' ? (
                          <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Zero Rule Conflicts</span>
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{rec.clashDetail || 'Scheduling Check'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                      {onSelectHeroSku && (
                        <button
                          type="button"
                          onClick={() => onSelectHeroSku(rec.product.sku)}
                          disabled={isHero}
                          className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                            isHero
                              ? 'bg-indigo-600 text-white opacity-90 cursor-default'
                              : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
                          }`}
                        >
                          {isHero ? <Check className="w-3 h-3" /> : null}
                          <span>{isHero ? 'Active Hero' : 'Set as Hero'}</span>
                        </button>
                      )}
                      {onToggleSecondarySku && !isHero && (
                        <button
                          type="button"
                          onClick={() => onToggleSecondarySku(rec.product.sku)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                            isSupporting
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {isSupporting ? 'Supporting ✓' : '+ Support'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // 52-WEEK CALENDAR EXPLORER MODE
  // =========================================================================
  return (
    <section
      aria-label="Australian Seasonal & National Holiday Recommendation Engine"
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
        isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-slate-900 border-slate-800 shadow-sm'
      }`}
    >
      {/* Top Engine Summary Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>Australian Seasonal &amp; National Holiday Recommendation Engine</span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            Product-Season Alignment &amp; 52-Week Holiday Intelligence
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Cross-references Australia Day, National Pancake Day, Easter, Winter Warmers, Mother&apos;s &amp; Father&apos;s Day, World Chocolate Day, Black Friday, and Christmas against your SKU catalog while enforcing zero clashes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {products.length > 0 && unflaggedConflicts.length > 0 && onApplyPlan && (
            <button
              type="button"
              onClick={handleBulkClearance}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Convert {unflaggedConflicts.length} Off-Season to Clearance</span>
            </button>
          )}
          {products.length > 0 && onApplyPlan && (
            <button
              type="button"
              onClick={handleAutoAlignAll}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Auto-Align 52 Weeks (Seasons + Zero Clashes)</span>
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className={`rounded-xl border p-3.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Seasonal Alignment Score</div>
          <div className={`text-2xl font-black font-mono mt-0.5 ${calendarInsights.alignmentScore >= 90 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {calendarInsights.alignmentScore}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {calendarInsights.alignedWeeksCount} aligned active weeks
          </div>
        </div>

        <div className={`rounded-xl border p-3.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Off-Season Conflicts</div>
          <div className={`text-2xl font-black font-mono mt-0.5 ${unflaggedConflicts.length === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {unflaggedConflicts.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {calendarInsights.offSeasonConflicts.length - unflaggedConflicts.length} clearance flagged
          </div>
        </div>

        <div className={`rounded-xl border p-3.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Holiday Match Opportunities</div>
          <div className="text-2xl font-black font-mono mt-0.5 text-indigo-600 dark:text-indigo-400">
            {calendarInsights.holidayCoverageGaps.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Weeks with stronger SKU matches
          </div>
        </div>

        <div className={`rounded-xl border p-3.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tracked AU Holidays</div>
          <div className="text-2xl font-black font-mono mt-0.5 text-slate-900 dark:text-white">
            {AUSTRALIAN_52_WEEKS.reduce((acc, w) => acc + w.holidays.length, 0)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            National, food &amp; seasonal moments
          </div>
        </div>
      </div>

      {/* Sub-view Switcher & Season Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'holidays', label: 'AU Holiday Explorer' },
            { id: 'conflicts', label: `Off-Season Guard (${calendarInsights.offSeasonConflicts.length})` },
            { id: 'opportunities', label: `Holiday Opportunities (${calendarInsights.holidayCoverageGaps.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCalendarSubView(tab.id as any)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                calendarSubView === tab.id
                  ? 'bg-indigo-600 text-white'
                  : isLight
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {calendarSubView === 'holidays' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'summer', 'autumn', 'winter', 'spring'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeasonFilter(s)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border transition-colors cursor-pointer ${
                  seasonFilter === s
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : isLight
                    ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {s === 'all' ? 'All Seasons' : s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sub-view 1: AU Holiday Explorer */}
      {calendarSubView === 'holidays' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
          {holidayWeeks.map((week) => {
            const promo = promotions.find((p) => p.weekNumber === week.weekNumber);
            const currentHero = promo && !promo.isPromoSkipped ? productMap.get(promo.heroSku) : undefined;
            const recs = products.length > 0 ? getWeekSeasonalRecommendations(week.weekNumber, products, promotions) : [];
            const topRec = recs.find((r) => r.fitTier !== 'off_season_clash' && r.clashStatus === 'clean') || recs[0];
            const sMeta = SEASON_META[week.season];
            const SIcon = sMeta.Icon;

            return (
              <div
                key={week.weekNumber}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                  isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      Week {week.weekNumber} · {week.startDate}
                    </span>
                    <span className={`inline-flex items-center gap-1 font-semibold capitalize ${sMeta.textClass}`}>
                      <SIcon className="w-3.5 h-3.5" />
                      <span>{week.season}</span>
                    </span>
                  </div>

                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {week.holidays.length > 0 ? week.holidays.join(' · ') : week.eventName || week.defaultTheme}
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Focus: {week.targetCategoryAffinities.join(' · ')}
                  </div>

                  {currentHero && (
                    <div className="text-[11px] text-slate-700 dark:text-slate-300 pt-1">
                      <span className="text-slate-500 dark:text-slate-400">Slotted:</span>{' '}
                      <span className="font-semibold">{currentHero.name}</span>
                    </div>
                  )}

                  {topRec && (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      <span className="font-semibold">Top Match:</span> {topRec.product.name} ({topRec.score}/100)
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {topRec && onApplyPlan && topRec.product.sku !== promo?.heroSku && topRec.fitTier !== 'off_season_clash' && (
                    <button
                      type="button"
                      onClick={() => handleApplySkuToWeek(week.weekNumber, topRec.product.sku)}
                      className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer truncate"
                    >
                      Slot {topRec.product.sku}
                    </button>
                  )}
                  {onOpenWeekStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenWeekStudio(week.weekNumber)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Studio</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sub-view 2: Off-Season Conflicts */}
      {calendarSubView === 'conflicts' && (
        calendarInsights.offSeasonConflicts.length === 0 ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Zero off-season placements detected across all 52 weeks. Heating, cooling, and seasonal stock align cleanly with Australian seasons.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {calendarInsights.offSeasonConflicts.map((c, idx) => (
              <div
                key={`${c.weekNumber}-${c.product.sku}-${idx}`}
                className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      Week {c.weekNumber} ({c.month})
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-900 dark:text-white">{c.product.name}</span>
                    {c.isClearanceFlagged ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">· Clearance Markdown Active</span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">· Off-Season Alert</span>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{c.reason}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!c.isClearanceFlagged && onApplyPlan && (
                    <button
                      type="button"
                      onClick={() => handleConvertSingleWeekToClearance(c.weekNumber)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Clearance Markdown</span>
                    </button>
                  )}
                  {onOpenWeekStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenWeekStudio(c.weekNumber)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      Week Studio
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Sub-view 3: Holiday Coverage Opportunities */}
      {calendarSubView === 'opportunities' && (
        calendarInsights.holidayCoverageGaps.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-600 dark:text-slate-400 text-center">
            {products.length === 0
              ? 'Load your SKU catalog to discover holiday-specific product slotting opportunities.'
              : 'All major holiday moments already feature strong seasonal product matches.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {calendarInsights.holidayCoverageGaps.map((gap) => {
              const best = gap.bestMatches[0];
              return (
                <div
                  key={gap.weekNumber}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                    isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">Week {gap.weekNumber}</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {gap.holidays.join(' · ') || gap.eventName}
                      </span>
                    </div>
                    {best && (
                      <div className="text-xs text-slate-800 dark:text-slate-200">
                        Recommended: <strong>{best.product.name}</strong> ({best.score}/100 fit)
                      </div>
                    )}
                    {best?.reasons[0] && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{best.reasons[0]}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {best && onApplyPlan && (
                      <button
                        type="button"
                        onClick={() => handleApplySkuToWeek(gap.weekNumber, best.product.sku)}
                        className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Apply {best.product.sku} to Week {gap.weekNumber}
                      </button>
                    )}
                    {onOpenWeekStudio && (
                      <button
                        type="button"
                        onClick={() => onOpenWeekStudio(gap.weekNumber)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Inspect
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </section>
  );
};
