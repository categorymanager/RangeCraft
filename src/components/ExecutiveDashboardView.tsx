import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  DollarSign,
  TrendingUp,
  CalendarDays,
  AlertTriangle,
  Plus,
  Upload,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Lightbulb,
} from 'lucide-react';
import { AppTab, Product, StrategyKPIs, ThemeMode, UserProfile, WeekPromotion } from '../types';
import { formatAud, formatNumber } from '../utils/formatters';
import { buildSkuPromoDemandMap, computeSkuInventoryForecast } from '../utils/inventoryForecast';
import { findNextClashFreeWeek } from '../utils/promoPlannerEngine';
import { trackEvent } from '../utils/analytics';
import { isExamplePortfolio } from '../data/exampleProducts';
import { FlaskConical, Trash2, Check, FileSpreadsheet } from 'lucide-react';

interface ExecutiveDashboardViewProps {
  user: UserProfile | null;
  products: Product[];
  promotions: WeekPromotion[];
  kpis: StrategyKPIs;
  currentTheme: ThemeMode;
  onSelectTab: (tab: AppTab) => void;
  onOpenWeekStudio: (weekNum: number) => void;
  onOpenUploadModal: () => void;
  onOpenAddProductModal: () => void;
  onAutoFormulatePlan: () => void;
  onLoadSampleRange?: () => void;
  onClearSampleRange?: () => void;
  onOpenPromotionBuilderWithConfig?: (config: { sku: string; weekNumber?: number; discountPercent?: number }) => void;
}

const GENERIC_CHANNELS = [
  'National Supermarkets',
  'Metro Grocery',
  'Independent Grocers',
  'Warehouse Clubs',
  'Online Marketplaces',
];

const MONTHS_ORDER = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({
  user,
  products,
  promotions,
  kpis,
  currentTheme,
  onSelectTab,
  onOpenWeekStudio,
  onOpenUploadModal,
  onOpenAddProductModal,
  onAutoFormulatePlan,
  onLoadSampleRange,
  onClearSampleRange,
  onOpenPromotionBuilderWithConfig,
}) => {
  const isLight = currentTheme.includes('light');
  const [timeframeFilter, setTimeframeFilter] = useState<'all' | 'H1' | 'H2'>('all');

  const hasData = products.length > 0;
  const isSampleActive = useMemo(() => isExamplePortfolio(products), [products]);
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.sku, p));
    return map;
  }, [products]);

  const skuPromoDemandMap = useMemo(
    () => buildSkuPromoDemandMap(products, promotions),
    [products, promotions]
  );

  const filteredPromos = useMemo(() => {
    if (timeframeFilter === 'H1') return promotions.filter((p) => p.weekNumber <= 26);
    if (timeframeFilter === 'H2') return promotions.filter((p) => p.weekNumber > 26);
    return promotions;
  }, [promotions, timeframeFilter]);

  const activePromos = useMemo(
    () => filteredPromos.filter((p) => !p.isPromoSkipped && Boolean(p.heroSku) && productMap.has(p.heroSku)),
    [filteredPromos, productMap]
  );

  // Compute monthly trend series from actual promotions
  const monthlySeries = useMemo(() => {
    const bucket = new Map<string, { month: string; revenue: number; profit: number }>();
    MONTHS_ORDER.forEach((m) => bucket.set(m, { month: m, revenue: 0, profit: 0 }));

    activePromos.forEach((p) => {
      const m = MONTHS_ORDER.includes(p.month) ? p.month : MONTHS_ORDER[Math.min(11, Math.floor((p.weekNumber - 1) / 4.34))];
      const entry = bucket.get(m)!;
      entry.revenue += p.projectedRevenueAud || 0;
      entry.profit += p.projectedMarginAud || 0;
    });

    return MONTHS_ORDER.filter((m) => {
      if (timeframeFilter === 'H1') return MONTHS_ORDER.indexOf(m) < 6;
      if (timeframeFilter === 'H2') return MONTHS_ORDER.indexOf(m) >= 6;
      return true;
    }).map((m) => {
      const entry = bucket.get(m)!;
      return {
        month: entry.month,
        revenue: Math.round(entry.revenue),
        profit: Math.round(entry.profit),
      };
    });
  }, [activePromos, timeframeFilter]);

  // Promotion status breakdown
  const statusCounts = useMemo(() => {
    let onTrack = 0;
    let atRisk = 0;
    let conflict = 0;
    let completed = 0;

    activePromos.forEach((p, idx) => {
      const hasClash = (p.clashWarnings || []).length > 0;
      const isLowMargin = (p.projectedMarginPercent || 0) < 28;
      if (hasClash) conflict++;
      else if (isLowMargin) atRisk++;
      else if (idx < 2 && p.weekNumber <= 4) completed++;
      else onTrack++;
    });

    return { onTrack, atRisk, conflict, completed, total: activePromos.length };
  }, [activePromos]);

  const donutData = useMemo(
    () =>
      [
        { name: 'On Track', value: statusCounts.onTrack, color: isLight ? '#149B63' : '#18B776' },
        { name: 'At Risk', value: statusCounts.atRisk, color: isLight ? '#F16341' : '#FB714E' },
        { name: 'Conflict', value: statusCounts.conflict, color: isLight ? '#E14949' : '#F87171' },
        { name: 'Completed', value: statusCounts.completed, color: isLight ? '#736A99' : '#8D83B8' },
      ].filter((d) => d.value > 0),
    [statusCounts, isLight]
  );

  const skusAtRisk = useMemo(() => {
    const riskSet = new Set<string>();
    products.forEach((p) => {
      if (p.marginPercent < (p.minMarginPercent || 28)) riskSet.add(p.sku);
      const inv = computeSkuInventoryForecast(p, skuPromoDemandMap.get(p.sku));
      if (inv.hasInventory && inv.stockStatus === 'CRITICAL') {
        riskSet.add(p.sku);
      }
    });
    activePromos.forEach((promo) => {
      if ((promo.projectedMarginPercent || 0) < 28) {
        if (promo.heroSku) riskSet.add(promo.heroSku);
      }
      (promo.clashWarnings || []).forEach((w) => {
        (w.affectedSkus || []).forEach((s) => riskSet.add(s));
      });
    });
    return riskSet.size;
  }, [products, activePromos, skuPromoDemandMap]);

  // Upcoming promotions table rows
  const upcomingRows = useMemo(() => {
    return activePromos.slice(0, 6).map((p, idx) => {
      const hero = productMap.get(p.heroSku);
      const hasClash = (p.clashWarnings || []).length > 0;
      const isRisk = (p.projectedMarginPercent || 0) < 28;
      const discountPct =
        hero && hero.rrp > 0 && p.mechanic?.promoRrp
          ? Math.max(0, Math.round(((hero.rrp - p.mechanic.promoRrp) / hero.rrp) * 100))
          : p.mechanic?.discountValue || 20;

      const status: 'On Track' | 'Review' | 'At Risk' = hasClash
        ? 'At Risk'
        : isRisk
        ? 'Review'
        : 'On Track';

      return {
        weekNumber: p.weekNumber,
        productName: hero?.name || p.heroSku,
        channel: GENERIC_CHANNELS[idx % GENERIC_CHANNELS.length],
        period: `${p.startDate} – ${p.endDate}`,
        discount: `${discountPct}%`,
        margin: `${Number(p.projectedMarginPercent || 0).toFixed(1)}%`,
        status,
      };
    });
  }, [activePromos, productMap]);

  // Commercial Insights (Quantified outcomes, never AI-first)
  const insights = useMemo(() => {
    const list: Array<{
      id: string;
      category: 'risk' | 'stockout' | 'conflict' | 'recovery' | 'healthy';
      sku?: string;
      weekNumber?: number;
      impactAud: number;
      kind: 'Margin Risk Alert' | 'Stockout Risk Alert' | 'Profit Recovery Opportunity' | 'Promotion Clash' | 'Revenue Impact Analysis';
      tone: 'red' | 'amber' | 'blue' | 'green';
      headline: string;
      detail: string;
      impactLabel: string;
      actionLabel: string;
      onAction: () => void;
    }> = [];

    const lowMarginPromo = activePromos.find((p) => (p.projectedMarginPercent || 0) < 28);
    if (lowMarginPromo) {
      const hero = productMap.get(lowMarginPromo.heroSku);
      const gapPct = Math.max(2, Math.round(28 - (lowMarginPromo.projectedMarginPercent || 20)));
      const estRecovery = Math.round(((lowMarginPromo.projectedRevenueAud || 18000) * gapPct) / 100);
      const suggestedDiscount = Math.max(10, (lowMarginPromo.mechanic?.discountValue || 25) - 5);
      list.push({
        id: `risk-w${lowMarginPromo.weekNumber}`,
        category: 'risk',
        sku: lowMarginPromo.heroSku,
        weekNumber: lowMarginPromo.weekNumber,
        impactAud: estRecovery,
        kind: 'Margin Risk Alert',
        tone: 'red',
        headline: `${hero?.name || lowMarginPromo.heroSku} projected below target margin`,
        detail: `Week ${lowMarginPromo.weekNumber} runs at ${lowMarginPromo.projectedMarginPercent}% gross margin. Reduce discount depth by 5% or add case deal / scan co-op.`,
        impactLabel: `Potential recovery: +${formatAud(estRecovery)}`,
        actionLabel: 'Fix in Promotion Builder',
        onAction: () => {
          if (onOpenPromotionBuilderWithConfig && lowMarginPromo.heroSku) {
            onOpenPromotionBuilderWithConfig({
              sku: lowMarginPromo.heroSku,
              weekNumber: lowMarginPromo.weekNumber,
              discountPercent: suggestedDiscount,
            });
          } else {
            onSelectTab('promotion-builder');
          }
        },
      });
    }

    const stockoutSku = products.find((p) => {
      const inv = computeSkuInventoryForecast(p, skuPromoDemandMap.get(p.sku));
      return inv.hasInventory && inv.stockStatus === 'CRITICAL';
    });
    if (stockoutSku) {
      const inv = computeSkuInventoryForecast(stockoutSku, skuPromoDemandMap.get(stockoutSku.sku));
      list.push({
        id: `stockout-${stockoutSku.sku}`,
        category: 'stockout',
        sku: stockoutSku.sku,
        impactAud: 0,
        kind: 'Stockout Risk Alert',
        tone: 'red',
        headline: `${stockoutSku.name} inventory threatens promotional supply`,
        detail:
          inv.currentStock === 0
            ? `${stockoutSku.sku} is entered at 0 units on hand with ${formatNumber(inv.allocatedForPromo)} promo units forecasted.`
            : `${formatNumber(inv.currentStock || 0)} units on hand covers ${inv.weeksOfCover} weeks vs. ${formatNumber(inv.allocatedForPromo)} forecasted promo units.`,
        impactLabel:
          inv.annualShortfallUnits > 0
            ? `Short ${formatNumber(inv.annualShortfallUnits)} units`
            : `${inv.weeksOfCover} wks cover`,
        actionLabel: 'Adjust SKU Inventory',
        onAction: () => onSelectTab('catalog'),
      });
    }

    const clashPromo = activePromos.find((p) => (p.clashWarnings || []).length > 0);
    if (clashPromo) {
      list.push({
        id: `clash-w${clashPromo.weekNumber}`,
        category: 'conflict',
        sku: clashPromo.heroSku,
        weekNumber: clashPromo.weekNumber,
        impactAud: Math.round(clashPromo.projectedMarginAud || 0),
        kind: 'Promotion Clash',
        tone: 'amber',
        headline: `Rule spacing conflict detected in Week ${clashPromo.weekNumber}`,
        detail: clashPromo.clashWarnings[0]?.message || 'Adjacent promotional hiatus rule requires reslotting.',
        impactLabel: `${kpis.totalClashesCount} active conflict${kpis.totalClashesCount === 1 ? '' : 's'}`,
        actionLabel: 'Resolve Conflicts',
        onAction: () => onSelectTab('clashes'),
      });
    }

    const highMarginCandidate = products.find(
      (p) => p.marginPercent >= 45 && !activePromos.some((a) => a.heroSku === p.sku || (a.secondarySkus || []).includes(p.sku))
    );
    if (highMarginCandidate) {
      const targetWeek = findNextClashFreeWeek(highMarginCandidate, promotions, products);
      const potentialRev = Math.round(highMarginCandidate.weeklyUnitsBaseline * highMarginCandidate.rrp * 1.45);
      list.push({
        id: `unscheduled-${highMarginCandidate.sku}`,
        category: 'recovery',
        sku: highMarginCandidate.sku,
        weekNumber: targetWeek,
        impactAud: potentialRev,
        kind: 'Profit Recovery Opportunity',
        tone: 'green',
        headline: `${highMarginCandidate.name} has unscheduled high-margin capacity`,
        detail: `${highMarginCandidate.marginPercent}% baseline margin with zero scheduled feature weeks. Suggested clash-free slot: Week ${targetWeek}.`,
        impactLabel: `Revenue upside: +${formatAud(potentialRev)}`,
        actionLabel: `Schedule in Week ${targetWeek}`,
        onAction: () => {
          if (onOpenPromotionBuilderWithConfig) {
            onOpenPromotionBuilderWithConfig({
              sku: highMarginCandidate.sku,
              weekNumber: targetWeek,
              discountPercent: 20,
            });
          } else {
            onSelectTab('promotion-builder');
          }
        },
      });
    }

    if (list.length === 0 && hasData) {
      list.push({
        id: 'healthy-portfolio',
        category: 'healthy',
        impactAud: Math.round(kpis.totalGrossProfitAud || 0),
        kind: 'Revenue Impact Analysis',
        tone: 'blue',
        headline: 'Active promotional schedule meets margin guardrails',
        detail: `Blended promotional margin sits at ${kpis.blendedPromoMarginPercent.toFixed(1)}% across ${activePromos.length} active weeks.`,
        impactLabel: `Forecast profit: ${formatAud(kpis.totalGrossProfitAud)}`,
        actionLabel: 'Review Full Insights',
        onAction: () => onSelectTab('commercial-insights'),
      });
    }

    return list.slice(0, 3);
  }, [activePromos, products, promotions, productMap, skuPromoDemandMap, kpis, hasData, onSelectTab, onOpenPromotionBuilderWithConfig]);

  const handleDashboardInsightClick = (ins: (typeof insights)[number]) => {
    trackEvent('insight_action_clicked', {
      source: 'executive_dashboard',
      insight_id: ins.id,
      category: ins.category,
      sku: ins.sku || '',
      week_number: ins.weekNumber ?? 0,
      impact_aud: ins.impactAud,
    });
    ins.onAction();
  };

  const firstName = user?.firstName || user?.displayName?.split(' ')[0] || 'there';

  const cardClass = 'bg-[var(--rc-surface)] border border-[var(--rc-border)] shadow-xs';
  const chartRevColor = isLight ? '#2B1B72' : '#6D5DF6';
  const chartProfitColor = isLight ? '#149B63' : '#18B776';

  const forecastRev = activePromos.reduce((s, p) => s + (p.projectedRevenueAud || 0), 0);
  const forecastProfit = activePromos.reduce((s, p) => s + (p.projectedMarginAud || 0), 0);
  const blendedMargin = forecastRev > 0 ? ((forecastProfit / forecastRev) * 100).toFixed(1) : '0.0';

  const setupChecklist = [
    {
      id: 'skus',
      step: '1',
      title: 'Load SKU range',
      detail: hasData ? `${products.length} SKU${products.length === 1 ? '' : 's'} active` : 'Add 1 SKU or import CSV / Excel',
      done: hasData,
      ctaLabel: hasData ? 'Manage Range' : 'Import CSV / Excel',
      onClick: () => (hasData ? onSelectTab('catalog') : onOpenUploadModal()),
    },
    {
      id: 'calendar',
      step: '2',
      title: 'Build 52-week calendar',
      detail: activePromos.length > 0 ? `${activePromos.length} active weeks scheduled` : 'Map promo cadence & seasonality',
      done: activePromos.length > 0,
      ctaLabel: activePromos.length > 0 ? 'View Calendar' : 'Open Promo Builder',
      onClick: () => (activePromos.length > 0 ? onSelectTab('calendar') : onSelectTab('promotion-builder')),
    },
    {
      id: 'rules',
      step: '3',
      title: 'Check Custom Rules',
      detail:
        hasData && activePromos.length > 0
          ? kpis.totalClashesCount === 0
            ? 'Zero clashes & margin floor set'
            : `${kpis.totalClashesCount} item${kpis.totalClashesCount === 1 ? '' : 's'} flagged for review`
          : 'Verify hiatus spacing & margin floor',
      done: hasData && activePromos.length > 0 && kpis.totalClashesCount === 0,
      ctaLabel: 'Open Rules Audit',
      onClick: () => onSelectTab('clashes'),
    },
    {
      id: 'pitch',
      step: '4',
      title: 'Export Buyer Pitch or PO',
      detail: 'Share aligned calendar & GST split',
      done: hasData && activePromos.length > 0 && skusAtRisk === 0,
      ctaLabel: 'Buyer Pitch Studio',
      onClick: () => onSelectTab('reports'),
    },
  ];
  const completedStepsCount = setupChecklist.filter((item) => item.done).length;

  return (
    <div className="space-y-6 pb-12">
      {/* Executive Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--rc-ink-primary)]" style={{ textWrap: 'balance' }}>
            {user ? `Good morning, ${firstName}` : 'Commercial Executive Dashboard'}
          </h1>
          <p className="text-sm mt-1 text-[var(--rc-ink-muted)]">
            Monitor forecast profit, spot at-risk promotions early, and recover leaking margin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Horizon Segmented Filter */}
          <div className="inline-flex items-center p-1 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)]">
            {(['all', 'H1', 'H2'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframeFilter(tf)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  timeframeFilter === tf
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                {tf === 'all' ? 'Full Year (52W)' : tf === 'H1' ? 'H1 (W1–26)' : 'H2 (W27–52)'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('promotion-builder')}
            className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Promotion</span>
          </button>
        </div>
      </div>

      {/* Clearly Labelled Illustrative Sample Notice Banner */}
      {isSampleActive && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/30 px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Illustrative Sample Data Active
              </div>
              <p className="text-xs text-amber-900/85 dark:text-amber-200/85 mt-0.5">
                Numbers shown use illustrative sample SKUs for exploring the workspace. Import your own CSV/Excel range or clear sample data anytime.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="px-3.5 py-2 rounded-xl bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import My CSV / Excel</span>
            </button>
            {onClearSampleRange && (
              <button
                type="button"
                onClick={onClearSampleRange}
                className="px-3.5 py-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Sample Data</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Guided 60-Second Workspace Setup Checklist (when catalog is blank OR promo plan not yet built) */}
      {(!hasData || activePromos.length === 0) && (
        <div className={`rounded-3xl p-6 sm:p-7 space-y-5 ${cardClass}`}>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block px-3 py-1 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] text-[11px] font-bold uppercase tracking-wider">
                  60-Second Guided Setup · {completedStepsCount} of {setupChecklist.length} Ready
                </span>
              </div>
              <h2 className="font-display text-xl font-extrabold text-[var(--rc-ink-primary)]">
                {!hasData
                  ? 'Add your SKUs to calculate live revenue, margin, and promo risk'
                  : 'Your SKU range is loaded — build your 52-week promo calendar next'}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--rc-ink-muted)]">
                {!hasData
                  ? 'Every new workspace starts completely blank with zero hidden numbers. Add one SKU, import a Shopify or Excel spreadsheet, or load illustrative sample data to explore first.'
                  : 'Generate a clash-checked 52-week plan in one click or schedule your first campaign inside Promotion Builder.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!hasData ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenAddProductModal}
                    className="min-h-[42px] px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add First SKU</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenUploadModal}
                    className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Import CSV / Excel</span>
                  </button>
                  {onLoadSampleRange && (
                    <button
                      type="button"
                      onClick={onLoadSampleRange}
                      className="min-h-[42px] px-4 py-2 rounded-full border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>Try Illustrative Sample Data</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onAutoFormulatePlan}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Auto-Build 52-Week Plan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTab('promotion-builder')}
                    className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <span>Open Promotion Builder</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 4-Step Compact Interactive Checklist */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
            {setupChecklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                  item.done
                    ? 'border-emerald-300/70 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20'
                    : 'border-[var(--rc-border)] bg-[var(--rc-surface-subtle)]/60 hover:border-[var(--rc-accent-primary)]'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 mt-0.5 ${
                    item.done
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--rc-surface)] border border-[var(--rc-border)] text-[var(--rc-ink-muted)]'
                  }`}
                >
                  {item.done ? <Check className="w-3.5 h-3.5" /> : item.step}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--rc-ink-primary)] truncate">{item.title}</div>
                  <div className="text-[11px] text-[var(--rc-ink-muted)] mt-0.5 line-clamp-1">{item.detail}</div>
                  <div className="text-[11px] font-semibold text-[var(--rc-accent-primary)] mt-1.5 inline-flex items-center gap-1">
                    <span>{item.ctaLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Forecast Revenue */}
        <div className={`rounded-3xl p-5 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--rc-ink-muted)]">
              Forecast Revenue
            </span>
            <div className="w-9 h-9 rounded-2xl bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-[var(--rc-ink-primary)]">
            {formatAud(forecastRev)}
          </div>
          <div className="text-xs mt-1.5 flex items-center gap-1.5 tabular-nums">
            <span className="font-bold text-[var(--rc-bar-net)]">
              {hasData ? `+${Math.round(kpis.overallLiftPercent)}% lift` : 'Awaiting SKUs'}
            </span>
            <span className="text-[var(--rc-ink-dim)]">vs. baseline run-rate</span>
          </div>
        </div>

        {/* KPI 2: Forecast Profit */}
        <div className={`rounded-3xl p-5 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--rc-ink-muted)]">
              Forecast Profit
            </span>
            <div className="w-9 h-9 rounded-2xl bg-[var(--rc-tile-sky)] text-[var(--rc-tile-sky-ink)] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-[var(--rc-ink-primary)]">
            {formatAud(forecastProfit)}
          </div>
          <div className="text-xs mt-1.5 flex items-center gap-1.5 tabular-nums">
            <span className="font-bold text-[var(--rc-accent-primary)]">{blendedMargin}% blended margin</span>
            <span className="text-[var(--rc-ink-dim)]">net of rebates</span>
          </div>
        </div>

        {/* KPI 3: Active Promotions */}
        <div className={`rounded-3xl p-5 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--rc-ink-muted)]">
              Active Promotions
            </span>
            <div className="w-9 h-9 rounded-2xl bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] flex items-center justify-center">
              <CalendarDays className="w-4 h-4" />
            </div>
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-[var(--rc-ink-primary)]">
            {formatNumber(activePromos.length)}
          </div>
          <div className="text-xs mt-1.5 flex items-center gap-1.5 tabular-nums">
            <span className={`font-bold ${statusCounts.atRisk + statusCounts.conflict > 0 ? 'text-[var(--rc-bar-rebate)]' : 'text-[var(--rc-bar-net)]'}`}>
              {statusCounts.atRisk + statusCounts.conflict > 0
                ? `${statusCounts.atRisk + statusCounts.conflict} need review`
                : 'Schedule clear'}
            </span>
            <span className="text-[var(--rc-ink-dim)]">
              across {products.length} SKUs
            </span>
          </div>
        </div>

        {/* KPI 4: SKUs At Risk */}
        <div className={`rounded-3xl p-5 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--rc-ink-muted)]">
              SKUs At Risk
            </span>
            <div className="w-9 h-9 rounded-2xl bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tabular-nums text-[var(--rc-ink-primary)]">
            {formatNumber(skusAtRisk)}
          </div>
          <div className="text-xs mt-1.5 flex items-center gap-1.5">
            <span className={`font-bold ${skusAtRisk > 0 ? 'text-[var(--rc-bar-discount)]' : 'text-[var(--rc-bar-net)]'}`}>
              {skusAtRisk > 0 ? 'Action required' : 'Margin floor protected'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row: Profit Forecast Trend + Promotion Status Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Profit Forecast Trend */}
        <div className={`lg:col-span-8 min-w-0 rounded-3xl p-5 sm:p-6 ${cardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--rc-ink-primary)]">
                Profit Forecast Trend
              </h2>
              <p className="text-xs text-[var(--rc-ink-muted)]">
                Projected promotional revenue vs. net commercial profit over time
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-[var(--rc-ink-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: chartRevColor }} />
                Revenue
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: chartProfitColor }} />
                Net Profit
              </span>
            </div>
          </div>

          {hasData && activePromos.length > 0 ? (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minHeight={200}>
                <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartRevColor} stopOpacity={0.2} />
                      <stop offset="95%" stopColor={chartRevColor} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="dashProfitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartProfitColor} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={chartProfitColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#EAE2FA' : '#231E40'} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: isLight ? '#52487A' : '#B9B0DC' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: isLight ? '#52487A' : '#B9B0DC' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`)}
                  />
                  <Tooltip
                    formatter={(val: number, name: string) => [
                      formatAud(val),
                      name === 'revenue' ? 'Revenue' : 'Net Profit',
                    ]}
                    contentStyle={{
                      backgroundColor: isLight ? '#FFFFFF' : '#161329',
                      borderColor: isLight ? '#DFD5F5' : '#2E2852',
                      color: isLight ? '#1E1348' : '#F5F2FF',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={chartRevColor}
                    strokeWidth={2.5}
                    fill="url(#dashRevGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    stroke={chartProfitColor}
                    strokeWidth={2.5}
                    fill="url(#dashProfitGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[var(--rc-border)] bg-[var(--rc-surface-subtle)]/50 rounded-2xl p-6">
              <p className="text-sm font-bold text-[var(--rc-ink-primary)]">
                No promotional forecast plotted yet
              </p>
              <p className="text-xs mt-1 mb-4 text-[var(--rc-ink-muted)] max-w-md">
                Add products and auto-formulate your 52-week schedule to inspect monthly revenue and margin curves.
              </p>
              <button
                type="button"
                onClick={() => (hasData ? onAutoFormulatePlan() : onOpenAddProductModal())}
                className="px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{hasData ? 'Auto-Formulate 52-Week Calendar' : 'Add Products'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Promotion Status Donut */}
        <div className={`lg:col-span-4 min-w-0 rounded-3xl p-5 sm:p-6 flex flex-col justify-between ${cardClass}`}>
          <div>
            <h2 className="font-display text-base font-bold text-[var(--rc-ink-primary)]">
              Promotion Status
            </h2>
            <p className="text-xs text-[var(--rc-ink-muted)]">
              Rule and margin health across active weeks
            </p>
          </div>

          {donutData.length > 0 ? (
            <div className="my-2 flex items-center justify-center relative h-48 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minHeight={180}>
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number, name: string) => [`${val} promos`, name]}
                    contentStyle={{
                      backgroundColor: isLight ? '#FFFFFF' : '#161329',
                      borderColor: isLight ? '#DFD5F5' : '#2E2852',
                      color: isLight ? '#1E1348' : '#F5F2FF',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-display text-2xl font-extrabold tabular-nums text-[var(--rc-ink-primary)]">
                  {statusCounts.total}
                </span>
                <span className="text-[11px] text-[var(--rc-ink-dim)]">Promotions</span>
              </div>
            </div>
          ) : (
            <div className="my-4 h-44 flex items-center justify-center text-xs text-[var(--rc-ink-dim)] border border-dashed border-[var(--rc-border)] bg-[var(--rc-surface-subtle)]/40 rounded-2xl">
              0 active promotions scheduled
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-[var(--rc-border-subtle)] text-xs">
            {[
              { label: 'On Track', count: statusCounts.onTrack, color: isLight ? '#149B63' : '#18B776' },
              { label: 'At Risk', count: statusCounts.atRisk, color: isLight ? '#F16341' : '#FB714E' },
              { label: 'Conflict', count: statusCounts.conflict, color: isLight ? '#E14949' : '#F87171' },
              { label: 'Completed', count: statusCounts.completed, color: isLight ? '#736A99' : '#8D83B8' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[var(--rc-ink-muted)]">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span>{item.label}</span>
                </span>
                <span className="font-bold tabular-nums text-[var(--rc-ink-primary)]">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Upcoming Promotions Table + Commercial Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Upcoming Promotions Table */}
        <div className={`lg:col-span-7 rounded-3xl overflow-hidden ${cardClass}`}>
          <div className="px-6 py-4 border-b border-[var(--rc-border-subtle)] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--rc-ink-primary)]">
                Upcoming Promotions
              </h2>
              <p className="text-xs text-[var(--rc-ink-muted)]">
                Next scheduled retail channel events and estimated margins
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('calendar')}
              className="text-xs font-bold text-[var(--rc-accent-primary)] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>View all promotions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-dim)]">
                  <tr className="border-b border-[var(--rc-border-subtle)]">
                    <th className="py-3 px-5 font-bold">Product</th>
                    <th className="py-3 px-3 font-bold">Channel</th>
                    <th className="py-3 px-3 font-bold">Period</th>
                    <th className="py-3 px-3 font-bold text-right">Discount</th>
                    <th className="py-3 px-3 font-bold text-right">Est. Margin</th>
                    <th className="py-3 px-5 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rc-border-subtle)]">
                  {upcomingRows.map((row) => (
                    <tr
                      key={row.weekNumber}
                      onClick={() => onOpenWeekStudio(row.weekNumber)}
                      className="cursor-pointer transition-colors hover:bg-[var(--rc-surface-hover)]"
                    >
                      <td className="py-3.5 px-5 font-bold text-[var(--rc-ink-primary)]">
                        {row.productName}
                      </td>
                      <td className="py-3.5 px-3 text-[var(--rc-ink-muted)]">
                        {row.channel}
                      </td>
                      <td className="py-3.5 px-3 text-[var(--rc-ink-dim)] tabular-nums whitespace-nowrap">{row.period}</td>
                      <td className="py-3.5 px-3 text-right font-bold tabular-nums">{row.discount}</td>
                      <td className="py-3.5 px-3 text-right font-bold tabular-nums">{row.margin}</td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            row.status === 'On Track'
                              ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                              : row.status === 'Review'
                              ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                              : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                          }`}
                        >
                          {row.status === 'On Track' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" />
                          )}
                          <span>{row.status}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-[var(--rc-ink-dim)]">
              No upcoming promotions scheduled. Add SKUs or open the Promotion Builder to create one.
            </div>
          )}
        </div>

        {/* Commercial Insights Panel */}
        <div className={`lg:col-span-5 rounded-3xl p-5 sm:p-6 flex flex-col justify-between ${cardClass}`}>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[var(--rc-accent-primary)]" />
              <h2 className="font-display text-base font-bold text-[var(--rc-ink-primary)]">
                Commercial Insights
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('commercial-insights')}
              className="text-xs font-bold text-[var(--rc-accent-primary)] hover:underline cursor-pointer"
            >
              See all
            </button>
          </div>

          {insights.length > 0 ? (
            <div className="space-y-3">
              {insights.map((ins) => (
                <div
                  key={ins.id}
                  className="p-4 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span
                      className={`px-2 py-0.5 rounded-lg ${
                        ins.tone === 'red'
                          ? 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                          : ins.tone === 'amber'
                          ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                          : ins.tone === 'green'
                          ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                          : 'bg-[var(--rc-tile-sky)] text-[var(--rc-tile-sky-ink)]'
                      }`}
                    >
                      {ins.kind}
                    </span>
                    <span className="tabular-nums text-[var(--rc-ink-primary)]">
                      {ins.impactLabel}
                    </span>
                  </div>
                  <div className="text-xs font-bold mt-2 text-[var(--rc-ink-primary)]">
                    {ins.headline}
                  </div>
                  <p className="text-xs mt-1 leading-relaxed text-[var(--rc-ink-muted)]">
                    {ins.detail}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDashboardInsightClick(ins)}
                    className="mt-2.5 text-xs font-bold text-[var(--rc-accent-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{ins.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[var(--rc-ink-dim)]">
              Commercial profit recovery alerts and margin risk flags will appear here as soon as your range is added.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
