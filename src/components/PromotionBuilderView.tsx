import React, { useMemo, useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ArrowLeft,
  ArrowRight,
  Save,
  RotateCcw,
  Plus,
  Edit3,
  Boxes,
  Check,
  X,
} from 'lucide-react';
import { AppTab, CaseDealType, MechanicType, Product, ThemeMode, WeekPromotion } from '../types';
import { formatAud, formatNumber } from '../utils/formatters';
import { calculateCaseDealUnitSavings } from '../utils/promoPlannerEngine';
import {
  buildSkuPromoDemandMap,
  computeSkuInventoryForecast,
  normalizeOptionalStock,
} from '../utils/inventoryForecast';
import {
  calculateUnifiedLiftMultiplier,
  calculateUnifiedUnitEconomics,
} from '../shared/formulaEngine';

interface PromotionBuilderViewProps {
  products: Product[];
  promotions: WeekPromotion[];
  selectedWeekNum: number;
  currentTheme: ThemeMode;
  onSavePromotion: (updatedWeek: WeekPromotion) => void;
  onUpdateProduct?: (product: Product) => void;
  onSelectTab: (tab: AppTab) => void;
  onOpenAddProductModal: () => void;
  showToast: (msg: string, type?: 'success' | 'info') => void;
  preloadedConfig?: {
    sku?: string;
    weekNumber?: number;
    discountPercent?: number;
    triggeredAt?: number;
  } | null;
}

const GENERIC_CHANNELS = [
  { id: 'national_supermarkets', name: 'National Supermarkets', minMargin: 25, liftBonus: 1.35 },
  { id: 'metro_grocery', name: 'Metro Grocery', minMargin: 24, liftBonus: 1.2 },
  { id: 'independent_grocers', name: 'Independent Grocers', minMargin: 22, liftBonus: 1.1 },
  { id: 'warehouse_clubs', name: 'Warehouse Clubs', minMargin: 20, liftBonus: 1.45 },
  { id: 'online_marketplaces', name: 'Online Marketplaces', minMargin: 22, liftBonus: 1.25 },
];

export const PromotionBuilderView: React.FC<PromotionBuilderViewProps> = ({
  products,
  promotions,
  selectedWeekNum,
  currentTheme,
  onSavePromotion,
  onUpdateProduct,
  onSelectTab,
  onOpenAddProductModal,
  showToast,
  preloadedConfig,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedSku, setSelectedSku] = useState<string>(products[0]?.sku || '');
  const [channelId, setChannelId] = useState<string>(GENERIC_CHANNELS[0].id);
  const [targetWeek, setTargetWeek] = useState<number>(selectedWeekNum || 1);

  // Blank ad-hoc scenario fields when catalog is empty (zero mock data)
  const [scratchName, setScratchName] = useState('');
  const [scratchRrp, setScratchRrp] = useState<number>(0);
  const [scratchCost, setScratchCost] = useState<number>(0);
  const [scratchWeeklyUnits, setScratchWeeklyUnits] = useState<number>(0);
  const [scratchStockLevel, setScratchStockLevel] = useState<string>('');

  // Quick inline inventory editor for active catalog SKU
  const [isEditingCatalogStock, setIsEditingCatalogStock] = useState(false);
  const [catalogStockDraft, setCatalogStockDraft] = useState<string>('');

  // Promo configuration inputs
  const [promoType, setPromoType] = useState<MechanicType>('percentage_off');
  const [discountPercent, setDiscountPercent] = useState<number>(25);
  const [scanRebatePerUnit, setScanRebatePerUnit] = useState<number>(1.05);
  const [tradeSpendTotal, setTradeSpendTotal] = useState<number>(1500);
  const [otherCostsPerUnit, setOtherCostsPerUnit] = useState<number>(0.45);
  const [targetMarginFloor, setTargetMarginFloor] = useState<number>(25);
  const [caseDealType, setCaseDealType] = useState<CaseDealType>('none');
  const [caseDealValue, setCaseDealValue] = useState<number>(0);

  useEffect(() => {
    if (preloadedConfig) {
      if (preloadedConfig.sku && products.some((p) => p.sku === preloadedConfig.sku)) {
        setSelectedSku(preloadedConfig.sku);
      }
      if (preloadedConfig.weekNumber) {
        setTargetWeek(preloadedConfig.weekNumber);
      }
      if (preloadedConfig.discountPercent !== undefined) {
        setDiscountPercent(preloadedConfig.discountPercent);
      }
      // Always jump straight to Step 3 (Promotion Mechanics) when launched from an Insight CTA
      setStep(3);
    }
  }, [preloadedConfig, products]);

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.sku === selectedSku)) {
      setSelectedSku(products[0].sku);
    }
  }, [products, selectedSku]);

  const activeProduct: Product = useMemo(() => {
    const match = products.find((p) => p.sku === selectedSku);
    if (match) return match;
    const parsedScratchStock = normalizeOptionalStock(scratchStockLevel);
    return {
      sku: 'SCENARIO-SKU',
      name: scratchName.trim() || 'No SKU Selected',
      category: '',
      subcategory: '',
      rrp: Math.max(0, scratchRrp),
      cost: Math.max(0, scratchCost),
      marginPercent:
        scratchRrp > 0 ? Number((((scratchRrp - scratchCost) / scratchRrp) * 100).toFixed(1)) : 0,
      weeklyUnitsBaseline: Math.max(0, scratchWeeklyUnits),
      performanceTier: 'tier1_hero' as const,
      seasonalPeak: 'All Year',
      targetWeeks: [targetWeek],
      tags: [],
      minPromoGapWeeks: 4,
      ...(parsedScratchStock !== undefined ? { stockLevel: parsedScratchStock } : {}),
    };
  }, [products, selectedSku, scratchName, scratchRrp, scratchCost, scratchWeeklyUnits, scratchStockLevel, targetWeek]);

  useEffect(() => {
    setCatalogStockDraft(
      activeProduct.stockLevel !== undefined && activeProduct.stockLevel !== null
        ? String(activeProduct.stockLevel)
        : ''
    );
    setIsEditingCatalogStock(false);
    setCaseDealType(activeProduct.defaultCaseDealType || 'none');
    setCaseDealValue(activeProduct.defaultCaseDealValue || 0);
  }, [activeProduct.sku, activeProduct.stockLevel, activeProduct.defaultCaseDealType, activeProduct.defaultCaseDealValue]);

  const activeChannel = useMemo(
    () => GENERIC_CHANNELS.find((c) => c.id === channelId) || GENERIC_CHANNELS[0],
    [channelId]
  );

  const selectedWeekObj = useMemo(
    () => promotions.find((p) => p.weekNumber === targetWeek) || promotions[0],
    [promotions, targetWeek]
  );

  // Live Waterfall & Forecast Engine (Case Deal reduces unit COGS before profit calculation)
  const calc = useMemo(() => {
    if (activeProduct.rrp <= 0) {
      return {
        rrp: 0,
        discountDollar: 0,
        shelfPrice: 0,
        unitsForecast: 0,
        revenueForecast: 0,
        caseDealUnitSavings: 0,
        effectiveUnitCost: 0,
        caseDealSavingsTotalAud: 0,
        tradeSpendPerUnit: 0,
        netProfitPerUnit: 0,
        netMarginPct: 0,
        projectedProfit: 0,
        clashingWeeks: [] as WeekPromotion[],
        approvalState: 'review' as const,
        suggestedSafeDiscount: 20,
      };
    }

    const rrp = Math.max(0, activeProduct.rrp);
    const caseDealUnitSavings = calculateCaseDealUnitSavings(activeProduct, caseDealType, caseDealValue);
    const effectiveUnitCost = Number(Math.max(0, activeProduct.cost - caseDealUnitSavings).toFixed(2));
    const discountDollar = Number((rrp * (discountPercent / 100)).toFixed(2));
    const shelfPrice = Math.max(0, Number((rrp - discountDollar).toFixed(2)));

    // Unified formula engine — Seller View (marketing/scan rebate paid out as a seller promo cost)
    const liftMult = calculateUnifiedLiftMultiplier({
      discountPercent,
      mechanicType: 'percentage_off',
      channelMultiplier: activeChannel.liftBonus,
    });
    const unitsForecast = Math.max(
      0,
      Math.round(Math.max(0, activeProduct.weeklyUnitsBaseline || 0) * liftMult)
    );
    const revenueForecast = Number((unitsForecast * shelfPrice).toFixed(2));
    const caseDealSavingsTotalAud = Number((unitsForecast * caseDealUnitSavings).toFixed(2));
    const tradeSpendPerUnit = unitsForecast > 0 ? Number((tradeSpendTotal / unitsForecast).toFixed(2)) : 0;

    const econ = calculateUnifiedUnitEconomics({
      rrp,
      cost: activeProduct.cost,
      caseDealSavingsPerUnit: caseDealUnitSavings,
      discountPercent,
      marketingSupportPerUnit: scanRebatePerUnit,
      customPerUnitFees: otherCostsPerUnit,
      fixedFeeTotal: tradeSpendTotal,
      weeklyBaselineUnits: Math.max(0, activeProduct.weeklyUnitsBaseline || 0),
      durationWeeks: 1,
      promoUnitsOverride: unitsForecast,
      perspective: 'seller',
    });

    const netProfitPerUnit = econ.netProfitPerUnit;
    const netMarginPct = econ.netMarginPercent;
    const projectedProfit = econ.netProfitPeriod;

    // Check Custom 4-Week Hiatus Clash against existing schedule
    const minGap = activeProduct.minPromoGapWeeks || 4;
    const clashingWeeks = promotions.filter(
      (p) =>
        !p.isPromoSkipped &&
        p.weekNumber !== targetWeek &&
        Math.abs(p.weekNumber - targetWeek) <= minGap &&
        (p.heroSku === activeProduct.sku || (p.secondarySkus || []).includes(activeProduct.sku))
    );

    let approvalState: 'approved' | 'review' | 'at_risk' = 'approved';
    if (netMarginPct < targetMarginFloor - 4 || projectedProfit <= 0 || clashingWeeks.length > 0) {
      approvalState = 'at_risk';
    } else if (netMarginPct < targetMarginFloor) {
      approvalState = 'review';
    }

    const suggestedSafeDiscount = Math.max(
      10,
      Math.min(45, Math.floor(discountPercent - Math.max(0, (targetMarginFloor - netMarginPct) * 0.6)))
    );

    return {
      rrp,
      discountDollar,
      shelfPrice,
      unitsForecast,
      revenueForecast,
      caseDealUnitSavings,
      effectiveUnitCost,
      caseDealSavingsTotalAud,
      tradeSpendPerUnit,
      netProfitPerUnit,
      netMarginPct,
      projectedProfit,
      clashingWeeks,
      approvalState,
      suggestedSafeDiscount,
    };
  }, [
    activeProduct,
    activeChannel,
    discountPercent,
    caseDealType,
    caseDealValue,
    scanRebatePerUnit,
    tradeSpendTotal,
    otherCostsPerUnit,
    targetMarginFloor,
    promotions,
    targetWeek,
  ]);

  const skuPromoDemandMap = useMemo(
    () => buildSkuPromoDemandMap(products, promotions),
    [products, promotions]
  );

  const invForecast = useMemo(
    () =>
      computeSkuInventoryForecast(
        activeProduct,
        skuPromoDemandMap.get(activeProduct.sku),
        calc.unitsForecast
      ),
    [activeProduct, skuPromoDemandMap, calc.unitsForecast]
  );

  const handleSaveInlineStock = (rawValue: string) => {
    const normalized = normalizeOptionalStock(rawValue);
    if (products.length === 0 || activeProduct.sku === 'SCENARIO-SKU') {
      setScratchStockLevel(normalized !== undefined ? String(normalized) : '');
      setIsEditingCatalogStock(false);
      return;
    }
    const updated: Product = { ...activeProduct };
    if (normalized !== undefined) {
      updated.stockLevel = normalized;
    } else {
      delete updated.stockLevel;
    }
    if (onUpdateProduct) {
      onUpdateProduct(updated);
    }
    setIsEditingCatalogStock(false);
    showToast(
      normalized === undefined
        ? `${activeProduct.sku} inventory cleared (unconstrained supply).`
        : `Updated ${activeProduct.sku} inventory to ${formatNumber(normalized)} units.`,
      'info'
    );
  };

  const handleSaveToCalendar = () => {
    if (products.length === 0) {
      onOpenAddProductModal();
      showToast('Add at least one SKU to your catalog before saving to the 52-week plan.', 'info');
      return;
    }

    const base = selectedWeekObj;
    if (!base) return;

    const nextSkuCaseDeals = { ...(base.skuCaseDeals || {}) };
    if (caseDealType !== 'none' && caseDealValue > 0) {
      nextSkuCaseDeals[activeProduct.sku] = { type: caseDealType, value: caseDealValue };
    } else {
      delete nextSkuCaseDeals[activeProduct.sku];
    }

    const updated: WeekPromotion = {
      ...base,
      isPromoSkipped: false,
      heroSku: activeProduct.sku,
      campaignTheme: `${activeChannel.name}: ${activeProduct.name} (${discountPercent}% Off)`,
      mechanic: {
        type: promoType,
        discountValue: discountPercent,
        promoRrp: calc.shelfPrice,
        label:
          promoType === 'multi_buy'
            ? `2 for $${(calc.shelfPrice * 2).toFixed(2)}`
            : promoType === 'bundle_gwp'
            ? `Bundle Save ${discountPercent}%`
            : `${discountPercent}% Off RRP`,
        supplierFundingPerUnit: scanRebatePerUnit,
        caseDealType,
        caseDealValue: caseDealType === 'none' ? 0 : caseDealValue,
      },
      skuCaseDeals: Object.keys(nextSkuCaseDeals).length > 0 ? nextSkuCaseDeals : undefined,
      projectedUnits: calc.unitsForecast,
      projectedRevenueAud: calc.revenueForecast,
      projectedMarginPercent: calc.netMarginPct,
      projectedMarginAud: calc.projectedProfit,
      tradeSpendAud: Number((scanRebatePerUnit * calc.unitsForecast + tradeSpendTotal).toFixed(2)),
    };

    onSavePromotion(updated);
    showToast(`Saved ${activeProduct.name} promotion to Week ${targetWeek} (${activeChannel.name}).`, 'success');
  };

  const handleReset = () => {
    setPromoType('percentage_off');
    setDiscountPercent(25);
    setScanRebatePerUnit(1.05);
    setTradeSpendTotal(1500);
    setOtherCostsPerUnit(0.45);
    setTargetMarginFloor(25);
    setCaseDealType('none');
    setCaseDealValue(0);
  };

  const cardClass = 'bg-[var(--rc-surface)] border border-[var(--rc-border)] shadow-xs';
  const inputClass =
    'w-full px-3.5 py-2.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]';
  const rrpDenominator = Math.max(0.01, calc.rrp);

  const steps = [
    { id: 1 as const, label: 'Product', sub: 'Select a product' },
    { id: 2 as const, label: 'Channel', sub: 'Choose retail channel' },
    { id: 3 as const, label: 'Promotion', sub: 'Set discount & spend' },
    { id: 4 as const, label: 'Review', sub: 'Validate commercial impact' },
  ];

  return (
    <div
      data-theme-mode={currentTheme.includes('dark') ? 'dark' : 'light'}
      className="space-y-6 pb-12"
    >
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[var(--rc-ink-dim)] flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className="hover:text-[var(--rc-accent-primary)] cursor-pointer transition-colors"
            >
              Dashboard
            </button>
            <span>/</span>
            <span>Promotions</span>
            <span>/</span>
            <span className="text-[var(--rc-ink-primary)] font-semibold">
              New Promotion
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-black tracking-tight mt-1 text-balance text-[var(--rc-ink-primary)]">
            Create a New Promotion
          </h1>
          <p className="text-sm mt-0.5 text-[var(--rc-ink-muted)]">
            See the commercial impact and net margin waterfall before you commit.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:border-[var(--rc-accent-primary)] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={handleSaveToCalendar}
            className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save to Week {targetWeek}</span>
          </button>
        </div>
      </div>

      {/* 4-Step Interactive Stepper */}
      <div className={`rounded-3xl p-2.5 grid grid-cols-2 lg:grid-cols-4 gap-2 ${cardClass}`}>
        {steps.map((s) => {
          const active = step === s.id;
          const completed = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`p-3 rounded-2xl text-left flex items-center gap-3 transition-all cursor-pointer border ${
                active
                  ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-accent-primary)]'
                  : 'hover:bg-[var(--rc-surface-hover)] border-transparent'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                  active
                    ? 'bg-[var(--rc-accent-primary)] text-white'
                    : completed
                    ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                    : 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] border border-[var(--rc-border)]'
                }`}
              >
                {s.id}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate text-[var(--rc-ink-primary)]">
                  {s.label}
                </div>
                <div className="text-[11px] text-[var(--rc-ink-dim)] truncate">{s.sub}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Two-Column Flagship Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Guided Step Form */}
        <div className={`lg:col-span-5 rounded-3xl p-6 space-y-5 ${cardClass}`}>
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-extrabold text-[var(--rc-ink-primary)]">
                1. Select Product
              </h2>

              {products.length > 0 ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1.5">
                      Catalog Product
                    </label>
                    <select
                      value={selectedSku}
                      onChange={(e) => setSelectedSku(e.target.value)}
                      className={inputClass}
                    >
                      {products.map((p) => (
                        <option key={p.sku} value={p.sku}>
                          {p.name} ({p.sku}) · RRP ${p.rrp.toFixed(2)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div>
                      <span className="text-[var(--rc-ink-dim)] block">Regular RRP</span>
                      <span className="font-display font-extrabold text-sm text-[var(--rc-ink-primary)]">${activeProduct.rrp.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--rc-ink-dim)] block">Unit Cost</span>
                      <span className="font-display font-extrabold text-sm text-[var(--rc-ink-primary)]">${activeProduct.cost.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--rc-ink-dim)] block">Base Margin</span>
                      <span className="font-display font-extrabold text-sm text-[var(--rc-bar-net)]">
                        {activeProduct.marginPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--rc-ink-dim)] block">Inventory</span>
                      <span className="font-display font-extrabold text-sm text-[var(--rc-ink-primary)]">
                        {invForecast.hasInventory
                          ? `${formatNumber(invForecast.currentStock || 0)} u`
                          : 'Blank'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] text-xs flex items-center justify-between gap-2 font-medium">
                    <span>Catalog empty — model any test SKU below or add to catalog.</span>
                    <button
                      type="button"
                      onClick={onOpenAddProductModal}
                      className="font-bold underline shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Add SKU
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                      Product Name
                    </label>
                    <input
                      type="text"
                      placeholder="Enter product name"
                      value={scratchName}
                      onChange={(e) => setScratchName(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                        RRP ($)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="0.00"
                        value={scratchRrp || ''}
                        onChange={(e) => setScratchRrp(Number(e.target.value) || 0)}
                        className={`${inputClass} tabular-nums px-3 py-2`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                        Unit Cost ($)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="0.00"
                        value={scratchCost || ''}
                        onChange={(e) => setScratchCost(Number(e.target.value) || 0)}
                        className={`${inputClass} tabular-nums px-3 py-2`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                        Base Units/Wk
                      </label>
                      <input
                        type="number"
                        step="10"
                        min="0"
                        placeholder="0"
                        value={scratchWeeklyUnits || ''}
                        onChange={(e) => setScratchWeeklyUnits(Number(e.target.value) || 0)}
                        className={`${inputClass} tabular-nums px-3 py-2`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                        Stock (Opt.)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Blank"
                        value={scratchStockLevel}
                        onChange={(e) => setScratchStockLevel(e.target.value)}
                        className={`${inputClass} tabular-nums px-3 py-2`}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-extrabold text-[var(--rc-ink-primary)]">
                2. Select Channel &amp; Period
              </h2>

              <div>
                <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1.5">
                  Retail Channel
                </label>
                <select
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  className={inputClass}
                >
                  {GENERIC_CHANNELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1.5">
                  Promotion Week (52-Week Calendar)
                </label>
                <select
                  value={targetWeek}
                  onChange={(e) => setTargetWeek(Number(e.target.value))}
                  className={`${inputClass} tabular-nums`}
                >
                  {promotions.map((w) => (
                    <option key={w.weekNumber} value={w.weekNumber}>
                      Week {w.weekNumber} ({w.startDate} – {w.endDate})
                      {w.australianEvent ? ` · ${w.australianEvent}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-extrabold text-[var(--rc-ink-primary)]">
                3. Configure Promotion Mechanics
              </h2>

              <div>
                <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1.5">
                  Discount Type
                </label>
                <select
                  value={promoType}
                  onChange={(e) => setPromoType(e.target.value as MechanicType)}
                  className={inputClass}
                >
                  <option value="percentage_off">Percentage Off</option>
                  <option value="price_drop">Temporary Price Reduction ($ Off)</option>
                  <option value="multi_buy">Multi-Buy Bundle</option>
                  <option value="bundle_gwp">Gift With Purchase / Bundle</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[var(--rc-ink-muted)]">Discount Depth</span>
                  <span className="tabular-nums px-2.5 py-0.5 rounded-full bg-[var(--rc-accent-primary)] text-white font-display font-extrabold">
                    {discountPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Number(e.target.value))}
                  className="w-full rc-slider cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                    Scan Rebate ($/unit)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    value={scanRebatePerUnit}
                    onChange={(e) => setScanRebatePerUnit(Math.max(0, Number(e.target.value) || 0))}
                    className={`${inputClass} tabular-nums px-3 py-2`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                    Fixed Trade Spend ($)
                  </label>
                  <input
                    type="number"
                    step="100"
                    min={0}
                    value={tradeSpendTotal}
                    onChange={(e) => setTradeSpendTotal(Math.max(0, Number(e.target.value) || 0))}
                    className={`${inputClass} tabular-nums px-3 py-2`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                    Other Costs ($/unit)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    value={otherCostsPerUnit}
                    onChange={(e) => setOtherCostsPerUnit(Math.max(0, Number(e.target.value) || 0))}
                    className={`${inputClass} tabular-nums px-3 py-2`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--rc-ink-muted)] mb-1">
                    Margin Floor Target (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={5}
                    max={70}
                    value={targetMarginFloor}
                    onChange={(e) => setTargetMarginFloor(Math.max(5, Number(e.target.value) || 25))}
                    className={`${inputClass} tabular-nums px-3 py-2`}
                  />
                </div>
              </div>

              {/* Promotional Case Deal ($ or % Cost Reduction) */}
              <div className="p-4 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--rc-ink-primary)]">
                    Promotional Case Deal ($ or % Cost Reduction)
                  </span>
                  {calc.caseDealUnitSavings > 0 && (
                    <span className="text-[11px] font-bold font-mono tabular-nums text-[var(--rc-bar-net)]">
                      -${calc.caseDealUnitSavings.toFixed(2)}/unit COGS
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--rc-ink-muted)] mb-1">
                      Case Deal Type
                    </label>
                    <select
                      value={caseDealType}
                      onChange={(e) => {
                        const nextType = e.target.value as CaseDealType;
                        setCaseDealType(nextType);
                        if (nextType === 'none') setCaseDealValue(0);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] text-xs font-medium"
                    >
                      <option value="none">No Case Deal</option>
                      <option value="dollar_off_unit">$ Off Per Unit</option>
                      <option value="dollar_off_case">
                        $ Off Per Carton ({activeProduct.unitsPerCarton || 12} u/ctn)
                      </option>
                      <option value="percent_off_cost">% Off Unit Cost</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--rc-ink-muted)] mb-1">
                      {caseDealType === 'percent_off_cost' ? 'Discount (%)' : 'Allowance ($ AUD)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      disabled={caseDealType === 'none'}
                      value={caseDealType === 'none' ? 0 : caseDealValue}
                      onChange={(e) => setCaseDealValue(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] text-xs tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-extrabold text-[var(--rc-ink-primary)]">
                4. Commercial Review &amp; Sign-Off
              </h2>

              <div className="p-4 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--rc-ink-dim)]">Product</span>
                  <span className="font-bold text-[var(--rc-ink-primary)]">{activeProduct.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rc-ink-dim)]">Channel</span>
                  <span className="font-bold text-[var(--rc-ink-primary)]">{activeChannel.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rc-ink-dim)]">Calendar Slot</span>
                  <span className="font-bold tabular-nums text-[var(--rc-ink-primary)]">Week {targetWeek}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rc-ink-dim)]">Custom 4-Week Hiatus Rule</span>
                  <span
                    className={`font-bold ${
                      calc.clashingWeeks.length === 0 ? 'text-[var(--rc-bar-net)]' : 'text-[var(--rc-bar-discount)]'
                    }`}
                  >
                    {calc.clashingWeeks.length === 0
                      ? 'Clear (No conflict)'
                      : `Conflict in W${calc.clashingWeeks.map((w) => w.weekNumber).join(', W')}`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveToCalendar}
                className="w-full min-h-[44px] py-2.5 px-5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
              >
                <Save className="w-4 h-4" />
                <span>Commit Promotion to Week {targetWeek}</span>
              </button>
            </div>
          )}

          {/* Step Navigation Footer */}
          <div className="pt-4 border-t border-[var(--rc-border-subtle)] flex items-center justify-between">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1) as any)}
              className="px-4 py-2 rounded-full text-xs font-bold text-[var(--rc-ink-muted)] hover:bg-[var(--rc-surface-subtle)] hover:text-[var(--rc-ink-primary)] disabled:opacity-40 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={step === 4}
              onClick={() => setStep((s) => Math.min(4, s + 1) as any)}
              className="px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>Next Step</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Projected Outcome & Live Per-Unit Waterfall */}
        <div className={`lg:col-span-7 rounded-3xl p-6 space-y-6 ${cardClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-extrabold text-[var(--rc-ink-primary)]">
                Projected Outcome
              </h2>
              <p className="text-xs text-[var(--rc-ink-muted)]">
                Updates live as you adjust product, channel, discount, or trade spend
              </p>
            </div>

            {/* Promotion Approval State Badge */}
            <div
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto ${
                calc.approvalState === 'approved'
                  ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                  : calc.approvalState === 'review'
                  ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                  : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
              }`}
            >
              {calc.approvalState === 'approved' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : calc.approvalState === 'review' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
              <span>
                {calc.approvalState === 'approved'
                  ? 'Promotion Approved'
                  : calc.approvalState === 'review'
                  ? 'Review Required'
                  : 'Promotion At Risk'}
              </span>
            </div>
          </div>

          {/* 5 Outcome Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Shelf Price</span>
              <span className="text-lg font-display font-black tabular-nums text-[var(--rc-ink-primary)]">
                ${calc.shelfPrice.toFixed(2)}
              </span>
              <span className="text-[11px] text-[var(--rc-ink-dim)] block tabular-nums">Was ${calc.rrp.toFixed(2)}</span>
            </div>
            <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Units Forecast</span>
              <span className="text-lg font-display font-black tabular-nums text-[var(--rc-ink-primary)]">
                {formatNumber(calc.unitsForecast)}
              </span>
              <span className="text-[11px] text-[var(--rc-bar-net)] font-semibold block">Volume lift</span>
            </div>
            <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Revenue</span>
              <span className="text-lg font-display font-black tabular-nums text-[var(--rc-ink-primary)]">
                {formatAud(calc.revenueForecast)}
              </span>
              <span className="text-[11px] text-[var(--rc-ink-dim)] block truncate">{activeChannel.name}</span>
            </div>
            <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Net Margin</span>
              <span
                className={`text-lg font-display font-black tabular-nums ${
                  calc.netMarginPct >= targetMarginFloor
                    ? 'text-[var(--rc-bar-net)]'
                    : calc.netMarginPct >= targetMarginFloor - 4
                    ? 'text-[var(--rc-tile-yellow-ink)]'
                    : 'text-[var(--rc-bar-discount)]'
                }`}
              >
                {calc.netMarginPct.toFixed(1)}%
              </span>
              <span className="text-[11px] text-[var(--rc-ink-dim)] block tabular-nums">Floor {targetMarginFloor}%</span>
            </div>
            <div className="p-3.5 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] col-span-2 sm:col-span-1">
              <span className="text-[11px] text-[var(--rc-ink-dim)] block">Projected Profit</span>
              <span className="text-lg font-display font-black tabular-nums text-[var(--rc-ink-primary)]">
                {formatAud(calc.projectedProfit)}
              </span>
              <span className="text-[11px] text-[var(--rc-ink-dim)] block tabular-nums">
                ${calc.netProfitPerUnit.toFixed(2)}/unit
              </span>
            </div>
          </div>

          {/* Inventory & Supply Cover Strip */}
          <div
            className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs ${
              !invForecast.hasInventory
                ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border-subtle)]'
                : invForecast.periodShortfallUnits > 0 || invForecast.stockStatus === 'CRITICAL'
                ? 'bg-[var(--rc-tile-coral)]/25 border-[var(--rc-tile-coral)]'
                : invForecast.stockStatus === 'LOW'
                ? 'bg-[var(--rc-tile-yellow)]/30 border-[var(--rc-tile-yellow)]'
                : 'bg-[var(--rc-tile-mint)]/30 border-[var(--rc-tile-mint)]'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Boxes
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  !invForecast.hasInventory
                    ? 'text-[var(--rc-ink-dim)]'
                    : invForecast.periodShortfallUnits > 0 || invForecast.stockStatus === 'CRITICAL'
                    ? 'text-[var(--rc-bar-discount)]'
                    : invForecast.stockStatus === 'LOW'
                    ? 'text-[var(--rc-tile-yellow-ink)]'
                    : 'text-[var(--rc-bar-net)]'
                }`}
              />
              <div className="min-w-0">
                <div className="font-bold flex flex-wrap items-center gap-2 text-[var(--rc-ink-primary)]">
                  <span>
                    {invForecast.hasInventory
                      ? `Inventory On Hand: ${formatNumber(invForecast.currentStock || 0)} units`
                      : 'Inventory: Unconstrained (Blank)'}
                  </span>
                  {invForecast.hasInventory && (
                    <span className="tabular-nums text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--rc-surface)] border border-[var(--rc-border)]">
                      {invForecast.weeksOfCover} wks cover
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--rc-ink-muted)] mt-0.5 tabular-nums">
                  {!invForecast.hasInventory
                    ? 'Stock left blank — forecasting assumes unconstrained supply with zero stockout warnings.'
                    : invForecast.periodShortfallUnits > 0
                    ? `Stockout Warning: Week demand (${formatNumber(calc.unitsForecast)} u) exceeds entered stock by ${formatNumber(invForecast.periodShortfallUnits)} units.`
                    : invForecast.stockStatus === 'CRITICAL' || invForecast.stockStatus === 'LOW'
                    ? `Low Stock Cover: Covers Week ${targetWeek} (${formatNumber(calc.unitsForecast)} u), but falls below safety cover across the plan.`
                    : `Supply Verified: Covers Week ${targetWeek} demand (${formatNumber(calc.unitsForecast)} u) with ${invForecast.weeksOfCover} weeks cover.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isEditingCatalogStock ? (
                <>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Blank"
                    value={catalogStockDraft}
                    onChange={(e) => setCatalogStockDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveInlineStock(catalogStockDraft);
                      } else if (e.key === 'Escape') {
                        setIsEditingCatalogStock(false);
                      }
                    }}
                    className="w-24 px-3 py-1.5 rounded-full bg-[var(--rc-surface)] border border-[var(--rc-accent-primary)] text-xs font-mono tabular-nums text-[var(--rc-ink-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveInlineStock(catalogStockDraft)}
                    className="p-2 rounded-full bg-[var(--rc-bar-net)] hover:opacity-90 text-white cursor-pointer"
                    title="Save stock"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveInlineStock('')}
                    className="px-3 py-1.5 rounded-full bg-[var(--rc-surface)] border border-[var(--rc-border)] text-[11px] font-bold text-[var(--rc-ink-muted)] cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingCatalogStock(false)}
                    className="p-1.5 rounded-full text-[var(--rc-ink-dim)] hover:text-[var(--rc-ink-primary)] cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogStockDraft(
                        invForecast.hasInventory ? String(invForecast.currentStock) : ''
                      );
                      setIsEditingCatalogStock(true);
                    }}
                    className="px-3 py-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:border-[var(--rc-accent-primary)] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{invForecast.hasInventory ? 'Edit Stock' : 'Set Stock'}</span>
                  </button>
                  {invForecast.hasInventory && (
                    <button
                      type="button"
                      onClick={() => handleSaveInlineStock('')}
                      className="px-3 py-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-muted)] hover:border-[var(--rc-accent-primary)] text-[11px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      Clear
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Mockup H Centerpiece: Bold Proportional Live Per-Unit Margin Waterfall */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-display font-extrabold text-[var(--rc-ink-primary)]">
                Live Per-Unit Margin Waterfall
              </h3>
              <span className="text-xs font-mono text-[var(--rc-ink-muted)] tabular-nums">
                RRP ${calc.rrp.toFixed(2)} → Net Take Home ${calc.netProfitPerUnit.toFixed(2)}
              </span>
            </div>

            {/* Bold Mockup H Proportional Stacked Bar */}
            <div className="h-10 sm:h-12 w-full rounded-2xl overflow-hidden flex bg-[var(--rc-surface-subtle)] p-1 gap-0.5 border border-[var(--rc-border-subtle)]">
              <div
                style={{ width: `${Math.min(100, Math.max(0, (calc.discountDollar / rrpDenominator) * 100))}%` }}
                className="h-full rounded-l-xl bg-[var(--rc-bar-discount)] transition-all duration-300"
                title={`Discount -$${calc.discountDollar.toFixed(2)}`}
              />
              <div
                style={{ width: `${Math.min(100, Math.max(0, (scanRebatePerUnit / rrpDenominator) * 100))}%` }}
                className="h-full bg-[var(--rc-bar-rebate)] transition-all duration-300"
                title={`Scan Rebate -$${scanRebatePerUnit.toFixed(2)}`}
              />
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, ((calc.tradeSpendPerUnit + otherCostsPerUnit + calc.effectiveUnitCost) / rrpDenominator) * 100))}%`,
                }}
                className="h-full bg-[var(--rc-bar-cogs)] transition-all duration-300"
                title="Trade Spend + Net COGS + Other Costs"
              />
              <div
                style={{ width: `${Math.max(0, (calc.netProfitPerUnit / rrpDenominator) * 100)}%` }}
                className="h-full rounded-r-xl bg-[var(--rc-bar-net)] transition-all duration-300"
                title={`Net Take Home $${calc.netProfitPerUnit.toFixed(2)}`}
              />
            </div>

            {calc.caseDealSavingsTotalAud > 0 && (
              <div className="p-3 rounded-2xl bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-bold">
                  Case Deal Cost Reduction Active (-${calc.caseDealUnitSavings.toFixed(2)}/unit)
                </span>
                <span className="font-display font-black">
                  Total Savings: +{formatAud(calc.caseDealSavingsTotalAud)} profit lift
                </span>
              </div>
            )}

            {/* Color-Underlined Mockup H Step Breakdown Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-1 text-xs tabular-nums">
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] border-b-4 border-b-[var(--rc-accent-primary)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">RRP</span>
                <span className="font-display font-black text-sm text-[var(--rc-ink-primary)]">${calc.rrp.toFixed(2)}</span>
              </div>
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] border-b-4 border-b-[var(--rc-bar-discount)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">Promo Disc.</span>
                <span className="font-display font-black text-sm text-[var(--rc-bar-discount)]">-${calc.discountDollar.toFixed(2)}</span>
              </div>
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] border-b-4 border-b-[var(--rc-bar-rebate)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">Scan Rebate</span>
                <span className="font-display font-black text-sm text-[var(--rc-bar-rebate)]">-${scanRebatePerUnit.toFixed(2)}</span>
              </div>
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] border-b-4 border-b-[var(--rc-bar-cogs)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">Trade Spend</span>
                <span className="font-display font-black text-sm text-[var(--rc-ink-primary)]">
                  -${calc.tradeSpendPerUnit.toFixed(2)}
                </span>
              </div>
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] border-b-4 border-b-[var(--rc-bar-cogs)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">
                  {calc.caseDealUnitSavings > 0 ? 'Net COGS & Other' : 'COGS & Other'}
                </span>
                <span className="font-display font-black text-sm text-[var(--rc-ink-primary)]">
                  -${(calc.effectiveUnitCost + otherCostsPerUnit).toFixed(2)}
                </span>
              </div>
              <div className="p-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-tile-mint)]/35 border-b-4 border-b-[var(--rc-bar-net)]">
                <span className="text-[11px] text-[var(--rc-ink-dim)] block">Net Take Home</span>
                <span
                  className={`font-display font-black text-sm ${
                    calc.netProfitPerUnit >= 0 ? 'text-[var(--rc-bar-net)]' : 'text-[var(--rc-bar-discount)]'
                  }`}
                >
                  ${calc.netProfitPerUnit.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Commercial Guardrail Banner */}
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              calc.approvalState === 'approved'
                ? 'bg-[var(--rc-tile-mint)]/35 border-[var(--rc-tile-mint)]'
                : calc.approvalState === 'review'
                ? 'bg-[var(--rc-tile-yellow)]/35 border-[var(--rc-tile-yellow)]'
                : 'bg-[var(--rc-tile-coral)]/30 border-[var(--rc-tile-coral)]'
            }`}
          >
            <div className="text-xs space-y-1">
              <div className="font-bold text-[var(--rc-ink-primary)]">
                {calc.approvalState === 'approved'
                  ? `Above your ${targetMarginFloor}% margin floor`
                  : calc.clashingWeeks.length > 0
                  ? `Custom 4-week hiatus conflict with Week ${calc.clashingWeeks.map((w) => w.weekNumber).join(', ')}`
                  : `Below your ${targetMarginFloor}% margin floor (${calc.netMarginPct.toFixed(1)}%)`}
              </div>
              <p className="text-[var(--rc-ink-muted)]">
                {calc.approvalState === 'approved'
                  ? `Projected to deliver ${calc.netMarginPct.toFixed(1)}% net margin and ${formatAud(calc.projectedProfit)} profit.`
                  : `Consider adjusting discount depth toward ${calc.suggestedSafeDiscount}% or negotiating co-op funding to protect margin.`}
              </p>
            </div>
            {calc.approvalState !== 'approved' && discountPercent > calc.suggestedSafeDiscount && (
              <button
                type="button"
                onClick={() => setDiscountPercent(calc.suggestedSafeDiscount)}
                className="px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
              >
                Apply {calc.suggestedSafeDiscount}% Discount
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
