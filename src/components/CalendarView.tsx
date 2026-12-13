import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar, 
  Search, 
  ChevronRight, 
  ChevronDown,
  ShieldCheck, 
  AlertTriangle, 
  RefreshCw, 
  Sparkles, 
  DollarSign, 
  TrendingUp, 
  Layers,
  ArrowLeftRight,
  Sliders,
  Edit3,
  X,
  LayoutGrid,
  List,
  Sun,
  Moon
} from 'lucide-react';
import { WeekPromotion, Product, UserProfile, AppTab, CheckoutPlanType } from '../types';
import { formatAud } from '../utils/formatters';
import { calculateQuarterlySummaries } from '../utils/promoPlannerEngine';
import { PromoUpliftComparisonCard } from './PromoUpliftComparisonCard';
import { WorkspacePageHero } from './WorkspacePageHero';
import { SeasonalRecommendationPanel } from './SeasonalRecommendationPanel';
import promoPlannerHeroImg from '../assets/images/promo_planner_hero_1795341506267.jpg';

interface CalendarViewProps {
  promotions: WeekPromotion[];
  products: Product[];
  selectedWeekNum: number | null;
  onSelectWeek: (weekNum: number) => void;
  onOpenWeekStudio: (weekNum: number) => void;
  onOpenAiOptimizer?: () => void;
  onAutoFixClashes?: () => void;
  onMovePromotion?: (sourceWeekNum: number, targetWeekNum: number) => void;
  onSavePromotion?: (promotion: WeekPromotion) => void;
  onUpdatePromotions?: (nextPromos: WeekPromotion[], message?: string) => void;
  userProfile?: UserProfile | null;
  onUnlockExport?: (exportId: string, itemName: string, priceAud?: number, planType?: CheckoutPlanType) => void;
  onOpenPricingModal?: () => void;
  onOpenInventoryManager?: () => void;
  onOpenEditRange?: () => void;
  onOpenAddSku?: () => void;
  onOpenUploadModal?: () => void;
  onAutoGeneratePlan?: () => void;
  currentTheme?: string;
  onSelectTheme?: (theme: string) => void;
  activeTab?: string;
  onSelectTab?: (tab: AppTab) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  promotions,
  products,
  selectedWeekNum,
  onSelectWeek,
  onOpenWeekStudio,
  onOpenAiOptimizer,
  onAutoFixClashes,
  onMovePromotion,
  onSavePromotion,
  onUpdatePromotions,
  userProfile,
  onUnlockExport,
  onOpenPricingModal,
  onOpenInventoryManager,
  onOpenEditRange,
  onOpenAddSku,
  onOpenUploadModal,
  onAutoGeneratePlan,
  currentTheme = 'light',
  onSelectTheme,
  activeTab = 'calendar',
  onSelectTab
}) => {
  // 4-Way Segmented Control Switcher — Default to easy-to-read Summary view
  const [workspaceView, setWorkspaceView] = useState<'summary' | 'macro' | 'interactive' | 'financial'>('summary');
  const [displayMode, setDisplayMode] = useState<'grid' | 'list'>('grid');
  const [statusFilter, setStatusFilter] = useState<'all' | 'major' | 'clashes'>('all');

  // In-Place Quick Edit State (open on tap on mobile so the grid isn't covered on first load)
  const [targetReslotWeek, setTargetReslotWeek] = useState<number>(1);
  const [activeReslotWeek, setActiveReslotWeek] = useState<number | null>(null);

  // Filter States
  const [selectedQuarter, setSelectedQuarter] = useState<'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const isLight = !currentTheme.includes('dark');

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach(p => map.set(p.sku, p));
    return map;
  }, [products]);

  const quarterlySummaries = useMemo(() => {
    return calculateQuarterlySummaries(promotions);
  }, [promotions]);

  // Aggregate executive metrics (exclude baseline gap weeks from promo clash/margin counts)
  const executiveMetrics = useMemo(() => {
    const activeWeeks = promotions.filter(p => !p.isPromoSkipped && Boolean(p.heroSku));
    const totalRev = activeWeeks.reduce((acc, p) => acc + (p.projectedRevenueAud || 0), 0);
    const totalMarginAud = activeWeeks.reduce((acc, p) => acc + (p.projectedMarginAud || 0), 0);
    const blendedMargin = totalRev > 0 ? Number(((totalMarginAud / totalRev) * 100).toFixed(1)) : 0;
    const majorEventWeeks = activeWeeks.filter(p => p.isMajorRetailMoment).length;
    const healthyCount = activeWeeks.filter(p => (p.projectedMarginPercent || 0) >= 40 && p.clashWarnings.length === 0).length;
    const moderateCount = activeWeeks.filter(p => (p.projectedMarginPercent || 0) >= 25 && (p.projectedMarginPercent || 0) < 40 && p.clashWarnings.length === 0).length;
    const clashOrLowCount = activeWeeks.filter(p => (p.projectedMarginPercent || 0) < 25 || p.clashWarnings.length > 0).length;

    return {
      totalRev,
      totalMarginAud,
      blendedMargin,
      majorEventWeeks,
      healthyCount,
      moderateCount,
      clashOrLowCount
    };
  }, [promotions]);

  // Handle In-Place Quick Move
  const handleQuickMove = (sourceWeek: number, targetWeek: number) => {
    if (onMovePromotion) {
      onMovePromotion(sourceWeek, targetWeek);
      setActiveReslotWeek(targetWeek);
      onSelectWeek(targetWeek);
    }
  };

  const selectedPromo = useMemo(() => {
    const week = activeReslotWeek || selectedWeekNum || 1;
    return promotions.find(p => p.weekNumber === week) || promotions[0];
  }, [promotions, activeReslotWeek, selectedWeekNum]);

  // 52 Weeks normalized view list (with multi-SKU metadata & baseline gap week styling)
  const weeksList = useMemo(() => {
    return Array.from({ length: 52 }, (_, i) => {
      const weekNum = i + 1;
      const promo = promotions.find(p => p.weekNumber === weekNum);
      const isGapWeek = Boolean(promo?.isPromoSkipped);
      const heroProduct = !isGapWeek && promo ? productMap.get(promo.heroSku) : undefined;
      const extraSkus = isGapWeek ? [] : (promo?.secondarySkus || []).filter(s => s && s !== promo?.heroSku);
      const totalSkusCount = isGapWeek ? 0 : (promo?.heroSku ? 1 : 0) + extraSkus.length;
      const extraSkuNames = extraSkus
        .map(s => productMap.get(s)?.name || s)
        .filter(Boolean);

      const margin = promo?.projectedMarginPercent || 0;
      const hasClash = !isGapWeek && Boolean(promo?.clashWarnings && promo.clashWarnings.length > 0);

      let cardType: 'emerald' | 'amber' | 'crimson' | 'slate' = 'emerald';
      if (isGapWeek) {
        cardType = 'slate';
      } else if (hasClash || margin < 25) {
        cardType = 'crimson';
      } else if (margin < 40) {
        cardType = 'amber';
      }

      const title = isGapWeek
        ? 'Baseline Recovery Week (Gap)'
        : promo?.campaignTheme || promo?.australianEvent || (heroProduct ? heroProduct.name : (promo?.heroSku ? `SKU: ${promo.heroSku}` : `Week ${weekNum} Open`));
      const skuBadgeText = totalSkusCount > 1 ? `${totalSkusCount} SKUs` : (heroProduct?.sku || promo?.heroSku || '1 SKU');
      const subtitle = isGapWeek
        ? 'No Promo · RRP Full Margin'
        : heroProduct
        ? `${skuBadgeText} · ${margin}% GM`
        : (promo?.mechanic?.label ? `${promo.mechanic.label} · ${margin}%` : `Margin: ${margin}%`);

      return {
        weekNum,
        promo,
        isGapWeek,
        heroProduct,
        extraSkuNames,
        totalSkusCount,
        margin,
        hasClash,
        cardType,
        title,
        subtitle
      };
    });
  }, [promotions, productMap]);

  const filteredSummaryWeeks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weeksList.filter(item => {
      if (selectedQuarter === 'Q1' && item.weekNum > 13) return false;
      if (selectedQuarter === 'Q2' && (item.weekNum < 14 || item.weekNum > 26)) return false;
      if (selectedQuarter === 'Q3' && (item.weekNum < 27 || item.weekNum > 39)) return false;
      if (selectedQuarter === 'Q4' && item.weekNum < 40) return false;

      if (statusFilter === 'major' && !item.promo?.isMajorRetailMoment) return false;
      if (statusFilter === 'clashes' && !item.hasClash) return false;

      if (!q) return true;
      const heroName = item.heroProduct?.name?.toLowerCase() || '';
      const heroCode = item.promo?.heroSku?.toLowerCase() || '';
      const eventName = item.promo?.australianEvent?.toLowerCase() || '';
      const theme = item.title.toLowerCase();
      const extraText = item.extraSkuNames.join(' ').toLowerCase();
      return (
        `w${item.weekNum}`.includes(q) ||
        `week ${item.weekNum}`.includes(q) ||
        heroName.includes(q) ||
        heroCode.includes(q) ||
        eventName.includes(q) ||
        theme.includes(q) ||
        extraText.includes(q)
      );
    });
  }, [weeksList, selectedQuarter, statusFilter, searchQuery]);

  const hasAutoFormulated = useMemo(
    () => promotions.some((p) => p.isAiGenerated),
    [promotions]
  );

  return (
    <div className="flex flex-col min-w-0">
      {/* ========================================================================= */}
      {/* MAIN WORKSPACE CONTENT AREA                                               */}
      {/* ========================================================================= */}
      <main className="flex-1 flex flex-col min-w-0 space-y-5 sm:space-y-6">

        {/* 1. CENTERED TOOL HERO & VIEW SWITCHER TRAY (Trial banner removed) */}
        <WorkspacePageHero
          stepLabel="Step 2 of 5 · Promotional Engine"
          title="52-Week Promo Planner"
          subtitle="Map weekly catalogue slots, scan rebate funding, and retail gross margin guardrails across the full commercial calendar."
          accent="indigo"
          currentTheme={currentTheme}
          activeStep={2}
          onSelectTab={onSelectTab}
          heroImageSrc={promoPlannerHeroImg}
          heroImageAlt="52-Week Promotional Calendar Grid Visual"
          FallbackIcon={Calendar}
          actions={
            <>
              {onOpenInventoryManager && (
                <button
                  type="button"
                  onClick={onOpenInventoryManager}
                  className="min-h-[42px] flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-accent-primary)] text-xs font-bold text-[var(--rc-ink-primary)] transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
                  title="Manage SKU Inventory Levels & Promotional Stock Reserves"
                >
                  <Layers className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                  <span>Inventory</span>
                </button>
              )}

              {onOpenEditRange && (
                <button
                  type="button"
                  onClick={onOpenEditRange}
                  className="min-h-[42px] flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-accent-primary)] text-xs font-bold text-[var(--rc-ink-primary)] transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
                  title="Edit Product Range RRPs, COGS & Baselines"
                >
                  <Sliders className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                  <span>Edit Range</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectTheme && onSelectTheme(isLight ? 'dark' : 'light')}
                className="hidden md:inline-flex min-h-[42px] items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-accent-primary)] text-xs font-bold text-[var(--rc-ink-primary)] transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
              >
                {isLight ? <Moon className="w-4 h-4 text-[var(--rc-ink-muted)]" /> : <Sun className="w-4 h-4 text-amber-400" />}
                <span>Theme</span>
              </button>
            </>
          }
        >
          {/* 2. SEGMENTED 4-WAY VIEW SWITCHER + QUARTER FILTER (only shown once user has SKUs and promo slots) */}
          {products.length > 0 && promotions.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-1 p-1 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] shadow-2xs overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setWorkspaceView('summary')}
                className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceView === 'summary'
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                Summary
              </button>

              <button
                type="button"
                onClick={() => setWorkspaceView('macro')}
                className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceView === 'macro'
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                Macro Grid
              </button>

              <button
                type="button"
                onClick={() => setWorkspaceView('interactive')}
                className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceView === 'interactive'
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                <span className="sm:hidden">Canvas</span>
                <span className="hidden sm:inline">Interactive Canvas</span>
              </button>

              <button
                type="button"
                onClick={() => setWorkspaceView('financial')}
                className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceView === 'financial'
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                <span className="sm:hidden">Financials</span>
                <span className="hidden sm:inline">Financials &amp; Rebates</span>
              </button>
            </div>

            {/* Quarter Filter & Macro Grid/List Switcher */}
            <div className="flex items-center gap-1.5 shrink-0">
              {(workspaceView === 'summary' || workspaceView === 'macro') && (
                <select
                  aria-label="Filter by quarter"
                  value={selectedQuarter}
                  onChange={(e) => setSelectedQuarter(e.target.value as any)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]"
                >
                  <option value="ALL">All 52 Wks</option>
                  <option value="Q1">Q1 (W1–13)</option>
                  <option value="Q2">Q2 (W14–26)</option>
                  <option value="Q3">Q3 (W27–39)</option>
                  <option value="Q4">Q4 (W40–52)</option>
                </select>
              )}

              {workspaceView === 'macro' && (
                <>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('grid')}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border transition-all cursor-pointer ${
                      displayMode === 'grid'
                        ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)]'
                        : 'bg-[var(--rc-surface)] border-[var(--rc-border)] text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                    }`}
                    title="Grid View"
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('list')}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border transition-all cursor-pointer ${
                      displayMode === 'list'
                        ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)]'
                        : 'bg-[var(--rc-surface)] border-[var(--rc-border)] text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                    }`}
                    title="List View"
                  >
                    <List className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
          ) : null}
        </WorkspacePageHero>

        {/* AUTO-FORMULATE-FIRST WORKFLOW PROMPT BANNER */}
        {(products.length === 0 || !hasAutoFormulated) && (
          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1 max-w-2xl">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">
                STEP 1 · AUTO-FORMULATE OPTIMAL SCHEDULE
              </p>
              <h2 className="text-base sm:text-lg font-display font-extrabold text-[var(--rc-ink-primary)]">
                {products.length === 0
                  ? 'Add your SKUs first, then auto-formulate your optimal 52-week promotional calendar'
                  : 'Auto-formulate your optimal 52-week promotional program before auditing weeks'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--rc-ink-muted)]">
                {products.length === 0
                  ? 'Start by adding your SKU costs, shelf prices, and target margins so RangeCraft can formulate conflict-free promotional weeks.'
                  : 'Generate a profit-maximising 52-week promotional schedule calibrated to your catalog margins and custom hiatus spacing rules.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {products.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => (onOpenAddSku ? onOpenAddSku() : onSelectTab && onSelectTab('catalog'))}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shadow-xs"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Add Single SKU</span>
                  </button>
                  {onOpenUploadModal && (
                    <button
                      type="button"
                      onClick={onOpenUploadModal}
                      className="min-h-[42px] px-5 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] hover:border-[var(--rc-accent-primary)] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>Import CSV Range</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {promotions.length === 0 && onAutoGeneratePlan ? (
                    <button
                      type="button"
                      onClick={onAutoGeneratePlan}
                      className="px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shadow-xs"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Generate 52-Week Calendar for My SKUs</span>
                    </button>
                  ) : null}
                  {onOpenAiOptimizer && (
                    <button
                      type="button"
                      onClick={onOpenAiOptimizer}
                      className="px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shadow-xs"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Auto-Formulate Optimal 52-Week Calendar</span>
                    </button>
                  )}
                  {onAutoFixClashes && (
                    <button
                      type="button"
                      onClick={onAutoFixClashes}
                      className="px-5 py-2.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] hover:border-[var(--rc-accent-primary)] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ShieldCheck className="w-4 h-4 text-[var(--rc-bar-net)]" />
                      <span>Run Custom Rules Audit</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* CALENDAR SLOTS & VIEWS — HIDDEN UNTIL USER ADDS OWN SKUs & PLAN           */}
        {/* ========================================================================= */}
        {products.length > 0 && promotions.length > 0 && (
        <>
        {workspaceView === 'summary' && (
          <div className="space-y-6 pt-1">
            {/* Mockup G Color-Blocked Trio Telemetry Card */}
            <div className="rounded-3xl bg-[var(--rc-surface)] border border-[var(--rc-border)] p-3.5 sm:p-4 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="rounded-2xl bg-[var(--rc-accent-primary)] text-white p-4 sm:p-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/80 block">
                    52-Week Projected Revenue
                  </span>
                  <span className="text-2xl sm:text-3xl font-display font-black text-white mt-1 block">
                    {formatAud(executiveMetrics.totalRev)}
                  </span>
                </div>
                <div className="rounded-2xl bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] p-4 sm:p-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider opacity-80 block">
                    Blended Gross Margin
                  </span>
                  <span className="text-2xl sm:text-3xl font-display font-black mt-1 block">
                    {executiveMetrics.blendedMargin}%
                  </span>
                </div>
                <div
                  className={`rounded-2xl p-4 sm:p-5 ${
                    executiveMetrics.clashOrLowCount > 0
                      ? 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                      : 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                  }`}
                >
                  <span className="text-[11px] font-bold uppercase tracking-wider opacity-80 block">
                    Compliance &amp; Margin Watch
                  </span>
                  <span className="text-2xl sm:text-3xl font-display font-black mt-1 block">
                    {executiveMetrics.clashOrLowCount > 0 ? `${executiveMetrics.clashOrLowCount} flagged wks` : 'All 52 wks clean'}
                  </span>
                </div>
              </div>
            </div>

            {/* Australian Seasonal & National Holiday Recommendation Engine */}
            <SeasonalRecommendationPanel
              mode="calendar"
              products={products}
              promotions={promotions}
              currentTheme={currentTheme}
              onOpenWeekStudio={onOpenWeekStudio}
              onApplyPlan={onUpdatePromotions}
              onAddSku={onOpenAddSku}
            />

            {/* Quarter Summary Cards (Q1 - Q4) */}
            <section aria-label="Quarterly Promotional Summary" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-display font-extrabold text-[var(--rc-ink-primary)]">
                  Quarterly Rollup (Click a quarter to filter weeks)
                </h2>
                {selectedQuarter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedQuarter('ALL')}
                    className="text-xs font-bold text-[var(--rc-accent-primary)] hover:underline cursor-pointer"
                  >
                    Show All 52 Weeks
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {quarterlySummaries.map(qs => {
                  const isActiveQuarter = selectedQuarter === qs.quarter;
                  const quarterWeeks = promotions.filter(p => p.quarter === qs.quarter);
                  const clashWeeksCount = quarterWeeks.filter(p => (p.clashWarnings || []).length > 0).length;

                  return (
                    <button
                      key={qs.quarter}
                      type="button"
                      onClick={() => setSelectedQuarter(isActiveQuarter ? 'ALL' : qs.quarter)}
                      className={`text-left rounded-3xl border p-4 sm:p-5 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                        isActiveQuarter
                          ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-accent-primary)] ring-2 ring-[var(--rc-accent-primary)]'
                          : 'bg-[var(--rc-surface)] border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] shadow-xs'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-black text-[var(--rc-accent-primary)]">
                            {qs.quarter}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                              clashWeeksCount > 0
                                ? 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                                : 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                            }`}
                          >
                            {clashWeeksCount > 0 ? `${clashWeeksCount} alert${clashWeeksCount > 1 ? 's' : ''}` : 'Clean'}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--rc-ink-muted)] line-clamp-2">
                          {qs.label}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-[var(--rc-border-subtle)] grid grid-cols-2 gap-2 text-xs tabular-nums">
                        <div>
                          <span className="text-[11px] text-[var(--rc-ink-dim)] block">Revenue</span>
                          <span className="font-display font-extrabold text-[var(--rc-ink-primary)]">{formatAud(qs.totalRevenueAud)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-[var(--rc-ink-dim)] block">Blended GM</span>
                          <span className="font-display font-extrabold text-[var(--rc-bar-net)]">{qs.blendedMarginPercent}%</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Search & Quick Filter Bar */}
            <div className="p-3 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[var(--rc-ink-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search week, AU event, SKU name, or theme..."
                  className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                {[
                  { id: 'all', label: 'All Weeks' },
                  { id: 'major', label: 'Major Events' },
                  { id: 'clashes', label: 'Rule Alerts Only' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id as any)}
                    className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === opt.id
                        ? 'bg-[var(--rc-accent-primary)] text-white'
                        : 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Readable Weekly Schedule List */}
            <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] divide-y divide-[var(--rc-border-subtle)] overflow-hidden shadow-xs">
              {filteredSummaryWeeks.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-bold text-[var(--rc-ink-muted)]">
                    No promotional weeks match your current search or filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedQuarter('ALL');
                      setStatusFilter('all');
                    }}
                    className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredSummaryWeeks.map(item => {
                  const promo = item.promo;
                  const rev = promo?.projectedRevenueAud || 0;
                  const clashCount = promo?.clashWarnings?.length || 0;
                  const isMajor = Boolean(promo?.isMajorRetailMoment);

                  return (
                    <div
                      key={item.weekNum}
                      className="p-4 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 hover:bg-[var(--rc-surface-hover)] transition-colors"
                    >
                      {/* Left: Week Info + Campaign & Participating SKUs */}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] font-mono font-black tabular-nums">
                            W{String(item.weekNum).padStart(2, '0')}
                          </span>
                          <span className="text-[var(--rc-ink-dim)] font-mono tabular-nums">
                            {promo?.startDate} – {promo?.endDate} · {promo?.quarter}
                          </span>
                          {isMajor && promo?.australianEvent && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] font-bold text-[11px]">
                              {promo.australianEvent}
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm sm:text-base font-display font-extrabold text-[var(--rc-ink-primary)] leading-snug">
                          {item.title}
                        </h3>

                        {item.isGapWeek ? (
                          <div className="text-xs text-[var(--rc-ink-dim)]">
                            Scheduled non-promo cadence gap · Baseline RRP pricing protects price perception &amp; hiatus rules.
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--rc-ink-muted)]">
                              <span className="font-semibold text-[var(--rc-ink-primary)]">
                                {item.totalSkusCount} {item.totalSkusCount === 1 ? 'SKU' : 'SKUs'} on promo:
                              </span>
                              <span className="truncate max-w-full">
                                {item.heroProduct ? item.heroProduct.name : (promo?.heroSku || 'None')}
                                {item.extraSkuNames.length > 0 && (
                                  <span className="text-[var(--rc-ink-dim)]">
                                    {' '}+ {item.extraSkuNames.slice(0, 2).join(', ')}
                                    {item.extraSkuNames.length > 2 ? ` (+${item.extraSkuNames.length - 2} more)` : ''}
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--rc-ink-dim)]">
                              <span>
                                Offer: <span className="font-semibold text-[var(--rc-ink-primary)]">{promo?.mechanic?.label || '20% Off RRP'}</span>
                                {promo?.mechanic?.promoRrp ? ` · Hero $${promo.mechanic.promoRrp.toFixed(2)}` : ''}
                              </span>
                              {promo?.mechanic?.caseDealType && promo.mechanic.caseDealType !== 'none' && (promo.mechanic.caseDealValue || 0) > 0 && (
                                <span className="font-semibold text-[var(--rc-bar-net)]">
                                  · Case Deal Active ({promo.mechanic.caseDealType === 'percent_off_cost' ? `-${promo.mechanic.caseDealValue}% COGS` : `-$${promo.mechanic.caseDealValue}`})
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Right: Tabular Financials, Semantic Audit & Direct Edit Button */}
                      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[var(--rc-border-subtle)]">
                        {item.isGapWeek ? (
                          <div className="flex items-center gap-4">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--rc-surface-subtle)] text-xs font-semibold text-[var(--rc-ink-muted)]">
                              <ShieldCheck className="w-3.5 h-3.5 text-[var(--rc-bar-net)] shrink-0" />
                              <span>Gap Week · Baseline</span>
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-4 tabular-nums">
                            <div>
                              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Revenue</span>
                              <span className="font-display font-black text-sm text-[var(--rc-ink-primary)]">
                                {formatAud(rev)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Margin</span>
                              <span
                                className={`font-display font-black text-sm ${
                                  item.margin >= 40
                                    ? 'text-[var(--rc-bar-net)]'
                                    : item.margin >= 25
                                    ? 'text-[var(--rc-tile-yellow-ink)]'
                                    : 'text-[var(--rc-bar-discount)]'
                                }`}
                              >
                                {item.margin}%
                              </span>
                            </div>
                            <div className="min-w-[92px]">
                              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Status</span>
                              {clashCount > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] text-xs font-bold">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>{clashCount} Clash</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] text-xs font-bold">
                                  <ShieldCheck className="w-3 h-3 shrink-0" />
                                  <span>Compliant</span>
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenWeekStudio(item.weekNum)}
                          className="min-h-[40px] px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit SKUs &amp; Week</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
        {workspaceView === 'macro' && (
          <div className="relative space-y-4 pt-1">

            {/* Quick Summary KPI Strip for Instant Clarity */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="p-3.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)] block">52-Wk Revenue</span>
                <span className="text-sm sm:text-base font-display font-black tabular-nums text-[var(--rc-ink-primary)]">
                  {formatAud(executiveMetrics.totalRev)}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)] block">Blended GM</span>
                <span className="text-sm sm:text-base font-display font-black tabular-nums text-[var(--rc-bar-net)]">
                  {executiveMetrics.blendedMargin}%
                </span>
              </div>
              <div className="p-3.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)] block">Clashes / Risks</span>
                <span
                  className={`text-sm sm:text-base font-display font-black tabular-nums ${
                    executiveMetrics.clashOrLowCount > 0 ? 'text-[var(--rc-bar-discount)]' : 'text-[var(--rc-bar-net)]'
                  }`}
                >
                  {executiveMetrics.clashOrLowCount} wks
                </span>
              </div>
            </div>

            {displayMode === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2.5 sm:gap-3">
                {weeksList
                  .filter(item => {
                    if (selectedQuarter === 'Q1') return item.weekNum <= 13;
                    if (selectedQuarter === 'Q2') return item.weekNum >= 14 && item.weekNum <= 26;
                    if (selectedQuarter === 'Q3') return item.weekNum >= 27 && item.weekNum <= 39;
                    if (selectedQuarter === 'Q4') return item.weekNum >= 40;
                    return true;
                  })
                  .map((item) => {
                  const isSelected = activeReslotWeek === item.weekNum;
                  
                  const cardBg = item.cardType === 'slate'
                    ? 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] border-[var(--rc-border)]'
                    : item.cardType === 'emerald'
                    ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] border-transparent'
                    : item.cardType === 'amber'
                    ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] border-transparent'
                    : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] border-transparent';

                  return (
                    <div key={item.weekNum} className="space-y-1">
                      <div className="text-center text-[11px] font-bold tabular-nums text-[var(--rc-ink-dim)]">
                        Week {item.weekNum}
                      </div>

                      <div
                        onClick={() => {
                          setActiveReslotWeek(item.weekNum);
                          onSelectWeek(item.weekNum);
                        }}
                        className={`h-24 p-2.5 sm:p-3 rounded-2xl border flex flex-col justify-between cursor-pointer transition-all shadow-2xs ${cardBg} ${
                          isSelected 
                            ? 'ring-2 ring-[var(--rc-accent-primary)] shadow-md scale-[1.01]' 
                            : 'hover:shadow-md'
                        }`}
                      >
                        <div className="font-bold text-xs leading-snug line-clamp-2" title={item.title}>
                          {item.title}
                        </div>

                        <div className="text-[11px] font-semibold opacity-90 truncate tabular-nums" title={item.subtitle}>
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] divide-y divide-[var(--rc-border-subtle)] overflow-hidden shadow-xs">
                {weeksList
                  .filter(item => {
                    if (selectedQuarter === 'Q1') return item.weekNum <= 13;
                    if (selectedQuarter === 'Q2') return item.weekNum >= 14 && item.weekNum <= 26;
                    if (selectedQuarter === 'Q3') return item.weekNum >= 27 && item.weekNum <= 39;
                    if (selectedQuarter === 'Q4') return item.weekNum >= 40;
                    return true;
                  })
                  .map((item) => {
                  const statusChip =
                    item.cardType === 'slate'
                      ? 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)]'
                      : item.cardType === 'emerald'
                      ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                      : item.cardType === 'amber'
                      ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                      : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]';
                  return (
                    <button
                      key={item.weekNum}
                      type="button"
                      onClick={() => {
                        setActiveReslotWeek(item.weekNum);
                        onSelectWeek(item.weekNum);
                      }}
                      className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--rc-surface-hover)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`px-2.5 py-0.5 rounded-full font-mono text-xs font-black tabular-nums shrink-0 ${statusChip}`}>
                          W{item.weekNum}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--rc-ink-primary)] truncate">{item.title}</div>
                          <div className="text-[11px] text-[var(--rc-ink-dim)] truncate tabular-nums">{item.subtitle}</div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--rc-ink-dim)] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}

            {/* FLOATING QUICK EDIT IN-PLACE SHEET (Positioned cleanly above bottom nav on mobile) */}
            <AnimatePresence>
              {activeReslotWeek !== null && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 12 }}
                  className="fixed inset-x-3 bottom-20 w-auto sm:w-80 sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-12 rounded-3xl p-4 sm:p-5 border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl z-50 max-h-[calc(100dvh-10rem)] overflow-y-auto"
                >
                  {/* Pop-up Header */}
                  <div className="flex items-start justify-between pb-3 border-b border-[var(--rc-border-subtle)]">
                    <div>
                      <h3 className="text-sm font-display font-black text-[var(--rc-ink-primary)]">
                        Quick Edit Week {activeReslotWeek}
                      </h3>
                      <p className="text-xs text-[var(--rc-ink-muted)] mt-0.5">
                        Re-slot promo or open full week studio
                      </p>
                    </div>

                    <button
                      onClick={() => setActiveReslotWeek(null)}
                      aria-label="Close quick editor"
                      className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-full text-[var(--rc-ink-dim)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Active Selected Week Info */}
                  <div className="py-3 space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[var(--rc-ink-muted)]">Current Week:</span>
                      <span className="font-bold font-mono tabular-nums text-[var(--rc-accent-primary)] bg-[var(--rc-surface-subtle)] px-2.5 py-0.5 rounded-full border border-[var(--rc-border)]">
                        Week {activeReslotWeek}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[var(--rc-ink-primary)] block">
                        Move to Target Week
                      </label>
                      <div className="relative">
                        <select
                          value={targetReslotWeek}
                          onChange={(e) => setTargetReslotWeek(Number(e.target.value))}
                          className="w-full px-3.5 py-2.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] text-xs font-bold appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]"
                        >
                          {Array.from({ length: 52 }, (_, i) => i + 1).map(w => (
                            <option key={w} value={w}>
                              Week {w} {w === activeReslotWeek ? '(Current)' : ''}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[var(--rc-ink-dim)] pointer-events-none" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-1 gap-2 pt-1">
                      <button
                        onClick={() => handleQuickMove(activeReslotWeek, targetReslotWeek)}
                        className="min-h-[44px] w-full py-2.5 px-4 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-xs tracking-wide shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>Move Promo</span>
                      </button>

                      <button
                        onClick={() => onOpenWeekStudio(activeReslotWeek)}
                        className="min-h-[44px] w-full py-2.5 px-4 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)] text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
                        <span>Week Studio</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* PROMO UPLIFT VS BASELINE NON-PROMO COMPARISON SECTION */}
            {selectedPromo && productMap.get(selectedPromo.heroSku) && (
              <div className="mt-6 pt-4 border-t border-[var(--rc-border-subtle)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[var(--rc-bar-net)] shrink-0" />
                    <h3 className="text-sm font-display font-black text-[var(--rc-ink-primary)]">
                      Product Uplift &amp; Baseline — Week {selectedPromo.weekNumber}
                    </h3>
                  </div>
                  <span className="text-xs text-[var(--rc-ink-muted)] tabular-nums">
                    Non-Promo Base vs. -{selectedPromo.mechanic?.discountValue ?? 25}% Retail Promo
                  </span>
                </div>

                <PromoUpliftComparisonCard
                  product={productMap.get(selectedPromo.heroSku)!}
                  promotion={selectedPromo}
                  currentTheme={isLight ? 'light' : 'dark'}
                />
              </div>
            )}

          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: INTERACTIVE CANVAS & DRAG-AND-DROP EDITOR                        */}
        {/* ========================================================================= */}
        {workspaceView === 'interactive' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-4 rounded-3xl bg-[var(--rc-surface)] border border-[var(--rc-border)] shadow-xs">
              <span className="text-xs font-bold text-[var(--rc-ink-muted)]">
                Operational 52-Week Master Deck · Tap any week to edit
              </span>
              <button
                onClick={onAutoFixClashes}
                className="min-h-[40px] px-4 py-2 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] hover:opacity-90 font-bold text-xs shadow-xs cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Auto-Reslot Custom Rules</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {promotions.map((promo) => {
                const isSelected = selectedWeekNum === promo.weekNumber;
                const isGapWeek = Boolean(promo.isPromoSkipped);
                const hero = !isGapWeek ? productMap.get(promo.heroSku) : undefined;
                const margin = promo.projectedMarginPercent || 0;
                const hasClash = !isGapWeek && promo.clashWarnings.length > 0;

                return (
                  <div
                    key={promo.weekNumber}
                    onClick={() => onSelectWeek(promo.weekNumber)}
                    className={`p-4 rounded-3xl border transition-all cursor-pointer shadow-xs ${
                      isSelected 
                        ? 'border-[var(--rc-accent-primary)] bg-[var(--rc-surface-subtle)] ring-2 ring-[var(--rc-accent-primary)]' 
                        : isGapWeek
                        ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)]'
                        : 'bg-[var(--rc-surface)] border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-xs font-black tabular-nums text-[var(--rc-accent-primary)] bg-[var(--rc-surface-subtle)] px-2.5 py-0.5 rounded-full">
                        Week {promo.weekNumber}
                      </span>
                      {isGapWeek ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--rc-ink-muted)] bg-[var(--rc-surface)] px-2.5 py-0.5 rounded-full border border-[var(--rc-border)]">
                          Gap Week
                        </span>
                      ) : hasClash ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] px-2.5 py-0.5 rounded-full">
                          <AlertTriangle className="w-3 h-3" />
                          Rule Alert
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] px-2.5 py-0.5 rounded-full">
                          <ShieldCheck className="w-3 h-3" />
                          Compliant
                        </span>
                      )}
                    </div>

                    <h4 className="font-display font-bold text-xs text-[var(--rc-ink-primary)] line-clamp-1">
                      {isGapWeek ? 'Baseline Recovery Week' : promo.campaignTheme}
                    </h4>
                    <p className="text-[11px] text-[var(--rc-ink-dim)] font-mono mt-0.5 truncate">
                      {isGapWeek
                        ? 'Regular RRP · Full Margin Window'
                        : `${1 + (promo.secondarySkus?.length || 0)} ${(1 + (promo.secondarySkus?.length || 0)) === 1 ? 'SKU' : 'SKUs'} · ${promo.heroSku} ${hero?.name ? `(${hero.name})` : ''}`}
                    </p>

                    <div className="mt-3 pt-3 border-t border-[var(--rc-border-subtle)] flex items-center justify-between text-xs tabular-nums">
                      <div>
                        <span className="text-[var(--rc-ink-dim)] text-[10px] block">Promo RRP</span>
                        <span className="font-display font-black text-[var(--rc-ink-primary)]">
                          {isGapWeek ? 'Baseline' : `$${(promo.mechanic?.promoRrp || 0).toFixed(2)}`}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--rc-ink-dim)] text-[10px] block">Margin</span>
                        <span className={`font-display font-black ${isGapWeek ? 'text-[var(--rc-ink-dim)]' : margin >= 40 ? 'text-[var(--rc-bar-net)]' : margin >= 25 ? 'text-[var(--rc-tile-yellow-ink)]' : 'text-[var(--rc-bar-discount)]'}`}>
                          {isGapWeek ? 'Full RRP' : `${margin}%`}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenWeekStudio(promo.weekNumber);
                      }}
                      className="w-full mt-3 py-2 rounded-full bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)] hover:text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Configure Week</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 3: FINANCIAL ANALYTICS & SCAN REBATES WATERFALL                     */}
        {/* ========================================================================= */}
        {workspaceView === 'financial' && (
          <div className="bg-[var(--rc-surface)] border border-[var(--rc-border)] rounded-3xl shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[var(--rc-border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--rc-surface-subtle)]">
              <div>
                <h3 className="text-sm font-display font-black text-[var(--rc-ink-primary)] flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-[var(--rc-bar-net)]" />
                  <span>52-Week Scan Rebates &amp; Trade Spend Waterfall</span>
                </h3>
                <p className="text-xs text-[var(--rc-ink-muted)]">
                  Full wholesale schedule accounting for scan funding, co-op marketing, and dead-net margin.
                </p>
              </div>
              <span className="text-xs font-mono font-bold tabular-nums bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] px-3.5 py-1 rounded-full">
                Annual Gross Margin: {formatAud(executiveMetrics.totalMarginAud)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[var(--rc-ink-primary)]">
                <thead className="bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-dim)] uppercase font-bold text-[10px] border-b border-[var(--rc-border)]">
                  <tr>
                    <th className="py-3 px-4">Week</th>
                    <th className="py-3 px-4">SKUs &amp; Theme</th>
                    <th className="py-3 px-4">Promo RRP</th>
                    <th className="py-3 px-4">Supplier Funding</th>
                    <th className="py-3 px-4">Forecast Rev</th>
                    <th className="py-3 px-4">Margin %</th>
                    <th className="py-3 px-4">Custom Rules</th>
                    <th className="py-3 px-4 text-right">Studio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rc-border-subtle)]">
                  {promotions.map((promo) => {
                    const isGapWeek = Boolean(promo.isPromoSkipped);
                    const totalSkus = isGapWeek ? 0 : 1 + (promo.secondarySkus?.length || 0);
                    return (
                    <tr 
                      key={promo.weekNumber}
                      onClick={() => onSelectWeek(promo.weekNumber)}
                      className="hover:bg-[var(--rc-surface-hover)] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold tabular-nums text-[var(--rc-accent-primary)]">
                        W{promo.weekNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[var(--rc-ink-primary)]">
                          {isGapWeek ? 'Baseline Recovery Week (Gap)' : promo.campaignTheme}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--rc-ink-dim)]">
                          {isGapWeek
                            ? 'Regular RRP · No active promo'
                            : `${totalSkus} ${totalSkus === 1 ? 'SKU' : 'SKUs'} · Hero ${promo.heroSku}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[var(--rc-bar-net)]">
                        {isGapWeek ? 'RRP' : `$${(promo.mechanic?.promoRrp || 0).toFixed(2)}`}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[var(--rc-bar-rebate)]">
                        {isGapWeek ? '—' : `$${(promo.mechanic?.supplierFundingPerUnit || 0).toFixed(2)}/u`}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold tabular-nums">
                        {isGapWeek ? 'Baseline' : formatAud(promo.projectedRevenueAud)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold tabular-nums">
                        <span className={isGapWeek ? 'text-[var(--rc-ink-dim)]' : promo.projectedMarginPercent >= 40 ? 'text-[var(--rc-bar-net)]' : 'text-[var(--rc-tile-yellow-ink)]'}>
                          {isGapWeek ? 'Full RRP' : `${promo.projectedMarginPercent}%`}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isGapWeek ? (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] font-bold text-[10px]">Gap</span>
                        ) : promo.clashWarnings.length > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] font-bold text-[10px]">Rule Alert</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] font-bold text-[10px]">OK</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenWeekStudio(promo.weekNumber);
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-[11px] cursor-pointer"
                        >
                          Studio
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </>
        )}

      </main>
    </div>
  );
};
