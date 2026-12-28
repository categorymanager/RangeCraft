import React, { useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, Sparkles } from 'lucide-react';
import {
  applyGstDisplayMode,
  calculateUnifiedUnitEconomics,
  evaluateHiatusSpacing,
} from '../shared/formulaEngine';

interface DemoProductConfig {
  id: string;
  name: string;
  rrp: number;
  cost: number;
  discountPct: number;
  weeklyBaselineUnits: number;
  activeClass: string;
  swatchClass: string;
  initialWeeks: number[];
}

const DEMO_PRODUCTS: DemoProductConfig[] = [
  {
    id: 'olive-oil',
    name: 'Olive oil',
    rrp: 24,
    cost: 12,
    discountPct: 25,
    weeklyBaselineUnits: 80,
    activeClass: 'bg-[#9df0d3] text-[#0f3b2e] border-[#45b990]',
    swatchClass: 'bg-[#9df0d3] border-[#45b990]',
    initialWeeks: [2, 6, 11, 16, 22, 29, 36, 44, 50],
  },
  {
    id: 'coffee',
    name: 'Coffee',
    rrp: 18,
    cost: 9,
    discountPct: 20,
    weeklyBaselineUnits: 120,
    activeClass: 'bg-[#ffe58a] text-[#3f2d00] border-[#d4a017]',
    swatchClass: 'bg-[#ffe58a] border-[#d4a017]',
    initialWeeks: [4, 9, 15, 20, 27, 34, 41, 48],
  },
  {
    id: 'soda',
    name: 'Soda',
    rrp: 12,
    cost: 5.5,
    discountPct: 30,
    weeklyBaselineUnits: 160,
    activeClass: 'bg-[#ff9ec4] text-[#4a0e28] border-[#e0528a]',
    swatchClass: 'bg-[#ff9ec4] border-[#e0528a]',
    initialWeeks: [3, 5, 12, 18, 25, 31, 39, 46],
  },
  {
    id: 'tonic',
    name: 'Tonic',
    rrp: 9.5,
    cost: 4.5,
    discountPct: 25,
    weeklyBaselineUnits: 110,
    activeClass: 'bg-[#d9ccff] text-[#1d1440] border-[#8b6ee8]',
    swatchClass: 'bg-[#d9ccff] border-[#8b6ee8]',
    initialWeeks: [7, 13, 19, 24, 32, 38, 45, 51],
  },
];

type ViewRange = 13 | 26 | 52;
const MIN_CLEAR_WEEKS = 2;

const VIEW_OPTIONS: { value: ViewRange; label: string }[] = [
  { value: 13, label: 'Weeks 1–13' },
  { value: 26, label: 'Weeks 1–26' },
  { value: 52, label: 'All 52 weeks' },
];

function buildInitialSelection(): Record<string, number[]> {
  return DEMO_PRODUCTS.reduce<Record<string, number[]>>((acc, product) => {
    acc[product.id] = [...product.initialWeeks];
    return acc;
  }, {});
}

interface DemoPlannerWidgetProps {
  onStartFree: () => void;
  primaryCtaLabel?: string;
}

export const DemoPlannerWidget: React.FC<DemoPlannerWidgetProps> = ({
  onStartFree,
  primaryCtaLabel = 'Build my free promo plan',
}) => {
  const [viewWeeks, setViewWeeks] = useState<ViewRange>(13);
  const [selectedWeeks, setSelectedWeeks] = useState<Record<string, number[]>>(buildInitialSelection);
  const [gstMode, setGstMode] = useState<'inc_gst' | 'ex_gst'>('inc_gst');
  const [isDirty, setIsDirty] = useState(false);

  const toggleWeek = (productId: string, week: number) => {
    setIsDirty(true);
    setSelectedWeeks((prev) => {
      const current = prev[productId] || [];
      const exists = current.includes(week);
      const next = exists
        ? current.filter((w) => w !== week)
        : [...current, week].sort((a, b) => a - b);
      return { ...prev, [productId]: next };
    });
  };

  const resetSample = () => {
    setSelectedWeeks(buildInitialSelection());
    setIsDirty(false);
  };

  const autoFixSpacing = () => {
    setIsDirty(true);
    setSelectedWeeks((prev) => {
      const next: Record<string, number[]> = {};
      DEMO_PRODUCTS.forEach((product) => {
        const sorted = Array.from<number>(new Set(prev[product.id] || [])).sort((a, b) => a - b);
        const kept: number[] = [];
        for (const wk of sorted) {
          if (kept.length === 0 || wk - kept[kept.length - 1] - 1 >= MIN_CLEAR_WEEKS) {
            kept.push(wk);
          } else {
            const shifted = kept[kept.length - 1] + MIN_CLEAR_WEEKS + 1;
            if (shifted <= 52 && !sorted.includes(shifted)) {
              kept.push(shifted);
            }
          }
        }
        next[product.id] = kept.sort((a, b) => a - b);
      });
      return next;
    });
  };

  const stats = useMemo(() => {
    let salesPlanned = 0;
    let clashCount = 0;
    let totalPromoRevenue = 0;
    let totalPromoGp = 0;
    const clashingWeeksByProduct: Record<string, Set<number>> = {};
    const productMarginPct: Record<string, number> = {};

    DEMO_PRODUCTS.forEach((product) => {
      const visibleSorted = (selectedWeeks[product.id] || [])
        .filter((w) => w <= viewWeeks)
        .sort((a, b) => a - b);

      salesPlanned += visibleSorted.length;
      const { clashingWeeks, clashPairs } = evaluateHiatusSpacing(visibleSorted, MIN_CLEAR_WEEKS);
      clashingWeeksByProduct[product.id] = clashingWeeks;
      clashCount += clashPairs.length;

      const econ = calculateUnifiedUnitEconomics({
        rrp: product.rrp,
        cost: product.cost,
        discountPercent: product.discountPct,
        weeklyBaselineUnits: product.weeklyBaselineUnits,
        durationWeeks: 1,
        perspective: 'buyer',
      });
      productMarginPct[product.id] = econ.promoGpBeforeSupportPercent;
      totalPromoRevenue += econ.promoRevenuePeriod * visibleSorted.length;
      totalPromoGp += econ.promoGpBeforeSupportPeriod * visibleSorted.length;
    });

    const displayedRev = applyGstDisplayMode(totalPromoRevenue, gstMode);
    const displayedGp = applyGstDisplayMode(totalPromoGp, gstMode);
    const blendedGpPct = displayedRev > 0 ? Number(((displayedGp / displayedRev) * 100).toFixed(1)) : 0;

    let statusText = 'All sales meet the 2-week gap rule.';
    if (salesPlanned === 0) {
      statusText = 'Tap any week to schedule a sale.';
    } else if (clashCount > 0) {
      statusText = `${clashCount} spacing clash${clashCount === 1 ? '' : 'es'} detected — tap Auto-fix or adjust red weeks.`;
    }

    return {
      salesPlanned,
      clashCount,
      clashingWeeksByProduct,
      productMarginPct,
      displayedRev,
      displayedGp,
      blendedGpPct,
      statusText,
    };
  }, [selectedWeeks, viewWeeks, gstMode]);

  const bands = useMemo(() => {
    const count = viewWeeks / 13;
    return Array.from({ length: count }, (_, idx) => {
      const start = idx * 13 + 1;
      const end = start + 12;
      return {
        key: `q${idx + 1}`,
        label: `Weeks ${start}–${end}`,
        weeks: Array.from({ length: 13 }, (_, wIdx) => start + wIdx),
      };
    });
  }, [viewWeeks]);

  return (
    <div className="space-y-7">
      <div className="rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] p-5 sm:p-8 shadow-[0_18px_50px_-32px_rgba(29,20,64,0.22)] space-y-6">
        {/* Top Controls: View Range + Sample Data Badge + GST + Auto-fix */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Choose number of weeks to display"
              className="inline-flex flex-wrap items-center gap-2"
            >
              {VIEW_OPTIONS.map((option) => {
                const isSelected = viewWeeks === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setViewWeeks(option.value)}
                    className={`min-h-[44px] px-4 rounded-full text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap border ${
                      isSelected
                        ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)]'
                        : 'bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] border-[var(--rc-border)] hover:bg-[var(--rc-tile-lavender)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#ffe58a] text-[#3f2d00] border border-[#d4a017]/50">
              Sample Data
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-[var(--rc-canvas)] p-0.5 border border-[var(--rc-border)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setGstMode('inc_gst')}
                className={`px-3 py-1.5 rounded-full cursor-pointer ${gstMode === 'inc_gst' ? 'bg-[#0f3b2e] text-white' : 'text-[var(--rc-ink-muted)]'}`}
              >
                inc. GST
              </button>
              <button
                type="button"
                onClick={() => setGstMode('ex_gst')}
                className={`px-3 py-1.5 rounded-full cursor-pointer ${gstMode === 'ex_gst' ? 'bg-[#0f3b2e] text-white' : 'text-[var(--rc-ink-muted)]'}`}
              >
                ex. GST
              </button>
            </div>

            {stats.clashCount > 0 && (
              <button
                type="button"
                onClick={autoFixSpacing}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-extrabold cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#ffe58a]" />
                <span>Auto-fix spacing</span>
              </button>
            )}

            {isDirty && (
              <button
                type="button"
                onClick={resetSample}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-full text-xs font-bold text-[var(--rc-accent-primary)] hover:bg-[var(--rc-canvas)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Planner KPI Strip (Powered by Shared Formula Engine) */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 items-stretch">
          <div className="col-span-1 lg:col-span-2 rounded-[20px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] px-4 py-3.5">
            <span className="text-xs font-bold text-[var(--rc-ink-muted)] block">Sales planned</span>
            <span className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--rc-ink-primary)] mt-0.5 block">
              {stats.salesPlanned}
            </span>
          </div>

          <div
            className={`col-span-1 lg:col-span-2 rounded-[20px] px-4 py-3.5 border-2 transition-colors ${
              stats.clashCount > 0
                ? 'bg-[#ff8a8e] text-[#470a10] border-[#ff3b4a]'
                : 'bg-[#9df0d3] text-[#0f3b2e] border-[#45b990]'
            }`}
          >
            <span className="text-xs font-extrabold block">Gap clashes</span>
            <span className="font-display text-2xl sm:text-3xl font-semibold tabular-nums mt-0.5 block">
              {stats.clashCount}
            </span>
          </div>

          <div className="col-span-1 lg:col-span-3 rounded-[20px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] px-4 py-3.5">
            <span className="text-xs font-bold text-[var(--rc-ink-muted)] block">
              Promo sales ({gstMode === 'inc_gst' ? 'inc.' : 'ex.'} GST)
            </span>
            <span className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[var(--rc-ink-primary)] mt-0.5 block">
              ${Math.round(stats.displayedRev).toLocaleString()}
            </span>
          </div>

          <div className="col-span-1 lg:col-span-2 rounded-[20px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] px-4 py-3.5">
            <span className="text-xs font-bold text-[var(--rc-ink-muted)] block">Blended GP</span>
            <span className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[var(--rc-accent-primary)] mt-0.5 block">
              {stats.blendedGpPct}%
            </span>
          </div>

          <div
            role="status"
            aria-live="polite"
            className={`col-span-2 lg:col-span-3 rounded-[20px] px-4 py-3.5 flex items-center border transition-colors ${
              stats.salesPlanned === 0
                ? 'bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] border-[var(--rc-border)]'
                : stats.clashCount > 0
                ? 'bg-[#ffe58a] text-[#3f2d00] border-[#d4a017]'
                : 'bg-[#9df0d3]/65 text-[#0f3b2e] border-[#45b990]'
            }`}
          >
            <p className="text-xs sm:text-sm font-bold leading-snug">{stats.statusText}</p>
          </div>
        </div>

        {/* 13-Week Quarter Bands with True Discount & Margin Metadata */}
        <div className="space-y-5">
          {bands.map((band) => (
            <div key={band.key} className="space-y-2">
              {bands.length > 1 && (
                <h3 className="text-xs font-extrabold text-[var(--rc-ink-muted)] uppercase tracking-[0.06em]">
                  {band.label}
                </h3>
              )}

              <div className="overflow-x-auto pb-1">
                <div className="min-w-[760px] space-y-2">
                  <div className="grid grid-cols-[175px_repeat(13,minmax(40px,1fr))] gap-1.5 items-center">
                    <div className="sticky left-0 z-10 bg-[var(--rc-surface)] pr-2 text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
                      Sample Product · GP%
                    </div>
                    {band.weeks.map((wk) => (
                      <div
                        key={wk}
                        className="text-center text-xs font-mono font-bold text-[var(--rc-ink-muted)] tabular-nums"
                      >
                        W{wk}
                      </div>
                    ))}
                  </div>

                  {DEMO_PRODUCTS.map((product) => {
                    const activeSet = new Set(selectedWeeks[product.id] || []);
                    const clashingSet = stats.clashingWeeksByProduct[product.id] || new Set<number>();

                    return (
                      <div
                        key={`${band.key}-${product.id}`}
                        className="grid grid-cols-[175px_repeat(13,minmax(40px,1fr))] gap-1.5 items-center"
                      >
                        <div className="sticky left-0 z-10 bg-[var(--rc-surface)] pr-3 py-1.5 flex items-center justify-between gap-2 border-r border-[var(--rc-border-subtle)]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className={`w-2.5 h-2.5 rounded-full border shrink-0 ${product.swatchClass}`}
                            />
                            <span className="text-xs sm:text-sm font-extrabold text-[var(--rc-ink-primary)] truncate">
                              {product.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-[var(--rc-ink-muted)] tabular-nums shrink-0">
                            {stats.productMarginPct[product.id]}%
                          </span>
                        </div>

                        {band.weeks.map((wk) => {
                          const isActive = activeSet.has(wk);
                          const isClash = clashingSet.has(wk);

                          let cellClasses =
                            'bg-[var(--rc-canvas)] text-[var(--rc-ink-muted)] border border-[var(--rc-border-subtle)] hover:border-[var(--rc-accent-primary)] hover:text-[var(--rc-ink-primary)]';
                          let cellText = String(wk);
                          let ariaLabel = `${product.name}, Week ${wk}: empty. Tap to schedule ${product.discountPct}% off.`;

                          if (isClash) {
                            cellClasses =
                              'bg-[#ff8a8e] text-[#470a10] border-2 border-[#ff3b4a] font-extrabold';
                            cellText = `!`;
                            ariaLabel = `${product.name}, Week ${wk}: clash warning — less than ${MIN_CLEAR_WEEKS} clear weeks from another sale. Tap to remove.`;
                          } else if (isActive) {
                            cellClasses = `${product.activeClass} border font-extrabold`;
                            cellText = `-${product.discountPct}%`;
                            ariaLabel = `${product.name}, Week ${wk}: ${product.discountPct}% off scheduled. Tap to remove.`;
                          }

                          return (
                            <button
                              key={wk}
                              type="button"
                              aria-pressed={isActive}
                              aria-label={ariaLabel}
                              onClick={() => toggleWeek(product.id, wk)}
                              className={`h-11 rounded-xl text-[11px] font-mono tabular-nums flex items-center justify-center transition-colors cursor-pointer select-none ${cellClasses}`}
                            >
                              {cellText}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Legend + Bridge */}
        <div className="pt-4 border-t border-[var(--rc-border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-bold text-[var(--rc-ink-muted)]">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="w-4 h-4 rounded-md bg-[#9df0d3] border border-[#45b990] inline-block" />
              <span>Scheduled sale (% off)</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-md bg-[#ff8a8e] border-2 border-[#ff3b4a] text-[#470a10] text-[10px] font-extrabold inline-flex items-center justify-center"
              >
                !
              </span>
              <span>Spacing clash (&lt;{MIN_CLEAR_WEEKS} clear wks)</span>
            </span>
            <span className="text-[11px] font-normal text-[var(--rc-ink-dim)]">
              Rule: min {MIN_CLEAR_WEEKS} clear weeks · Powered by RangeCraft&apos;s shared formula engine
            </span>
          </div>

          <button
            type="button"
            onClick={onStartFree}
            className="inline-flex items-center text-left md:text-right text-sm font-extrabold text-[var(--rc-accent-primary)] hover:text-[var(--rc-accent-primary-hover)] underline underline-offset-4 decoration-2 transition-colors cursor-pointer"
          >
            Save your own 52-week plan with your products → Start free
          </button>
        </div>
      </div>

      {/* Primary CTA Below Widget */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onStartFree}
          className="rc-btn-pill rc-btn-primary-lg bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
        >
          <span>{primaryCtaLabel}</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
