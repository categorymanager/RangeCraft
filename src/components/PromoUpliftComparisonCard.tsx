import React from 'react';
import { 
  TrendingUp, 
  ArrowUpRight, 
  DollarSign, 
  Percent, 
  Layers, 
  Sparkles, 
  CheckCircle2, 
  AlertCircle,
  HelpCircle,
  BarChart3,
  Zap
} from 'lucide-react';
import { Product, WeekPromotion, ThemeMode } from '../types';
import { formatAud, formatPrice } from '../utils/formatters';
import { calculateUnifiedUnitEconomics } from '../shared/formulaEngine';

interface PromoUpliftComparisonCardProps {
  product: Product;
  promotion?: WeekPromotion | null;
  customDiscountPercent?: number;
  customPromoUnits?: number;
  currentTheme?: ThemeMode;
  className?: string;
}

export const PromoUpliftComparisonCard: React.FC<PromoUpliftComparisonCardProps> = ({
  product,
  promotion,
  customDiscountPercent,
  customPromoUnits,
  currentTheme = 'light',
  className = ''
}) => {
  const isLight = currentTheme.includes('light');

  // Unified shared formula engine (Buyer View — zero hidden unit or rebate defaults)
  const baselinePrice = Math.max(0, product.rrp || 0);
  const baselineUnits = Math.max(0, product.weeklyUnitsBaseline || 0);
  const discountDepth = customDiscountPercent ?? (promotion?.plannedDiscountPercent ?? 0);
  const explicitPromoUnits = customPromoUnits ?? (promotion?.projectedUnits !== undefined ? promotion.projectedUnits : undefined);
  const enteredSupportPerUnit = promotion?.scanDealRateAud ?? promotion?.mechanic?.supplierFundingPerUnit ?? 0;

  const econ = calculateUnifiedUnitEconomics({
    rrp: baselinePrice,
    cost: product.cost,
    discountPercent: discountDepth,
    marketingSupportPerUnit: enteredSupportPerUnit,
    weeklyBaselineUnits: baselineUnits,
    durationWeeks: 1,
    promoUnitsOverride: explicitPromoUnits,
    perspective: 'buyer',
  });

  const baselineRevenue = econ.regularRevenuePeriod;
  const baselineMarginAud = econ.regularGpPeriod;
  const baselineMarginPercent = econ.regularGpPercent;
  const promoPrice = econ.promoPrice;
  const promoUnits = econ.totalPromoUnits;
  const unitUpliftAbsolute = Math.max(0, promoUnits - baselineUnits);
  const unitUpliftPercent = econ.estimatedLiftPercent;
  const unitLiftMultiplier = baselineUnits > 0 ? Number((promoUnits / baselineUnits).toFixed(1)) : econ.liftMultiplier;
  const promoRevenue = econ.promoRevenuePeriod;
  const incrementalRevenue = econ.incrementalRevenuePeriod;
  const promoTotalMarginAud = econ.promoGpAfterSupportPeriod;
  const promoMarginPercent = econ.promoGpAfterSupportPercent;
  const incrementalProfitAud = promoTotalMarginAud - baselineMarginAud;

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 shadow-xs ${
      isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#13192a] border-slate-800 text-white'
    } ${className}`}>
      {/* HEADER WITH PRODUCT & BADGE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 whitespace-nowrap">
              Promo Uplift Benchmark
            </span>
            <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
              {product.sku}
            </span>
          </div>
          <h4 className="font-black text-sm text-slate-900 dark:text-white truncate">
            {product.name}
          </h4>
        </div>

        {/* Uplift Summary */}
        <div className="flex items-center gap-2 sm:text-right shrink-0">
          <div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">Forecast Volume Lift</span>
            <span className="text-sm font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              +{unitUpliftPercent}% ({unitLiftMultiplier}x)
            </span>
          </div>
        </div>
      </div>

      {/* SIDE-BY-SIDE COMPARISON CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {/* 1. NON-PROMO BASELINE */}
        <div className={`p-3.5 rounded-xl border ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0f1422] border-slate-800/80'
        }`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              1. Non-Promo Week
            </span>
            <span className="text-[10px] font-mono bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300 shrink-0">
              Regular Shelf
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Shelf RRP:</span>
              <span className="font-mono font-bold tabular-nums">{formatPrice(baselinePrice)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Weekly Baseline:</span>
              <span className="font-mono font-bold tabular-nums">{baselineUnits.toLocaleString()} units</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Weekly Revenue:</span>
              <span className="font-mono font-bold tabular-nums">{formatAud(baselineRevenue)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 font-semibold">Gross Profit:</span>
              <span className="font-mono font-black tabular-nums text-indigo-600 dark:text-indigo-400">
                {formatAud(baselineMarginAud)} ({baselineMarginPercent.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* 2. ON-PROMOTION ACTIVE PROGRAM */}
        <div className={`p-3.5 rounded-xl border relative overflow-hidden ${
          isLight ? 'bg-indigo-50/40 border-indigo-200' : 'bg-indigo-950/20 border-indigo-800/50'
        }`}>
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                2. On-Promo
              </span>
              <span className="text-[10px] font-bold bg-indigo-600 text-white px-1.5 py-0.5 rounded">
                -{discountDepth}% OFF
              </span>
            </div>
            <span className="text-[10px] font-mono bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold">
              +{unitUpliftAbsolute.toLocaleString()} units
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Promo Price:</span>
              <span className="font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-300">
                {formatPrice(promoPrice)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Total Demand:</span>
              <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {promoUnits.toLocaleString()} units
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Promo Revenue:</span>
              <span className="font-mono font-bold tabular-nums">{formatAud(promoRevenue)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-indigo-200 dark:border-indigo-800/50">
              <span className="text-slate-500 font-semibold">Net Promo Margin:</span>
              <span className="font-mono font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatAud(promoTotalMarginAud)} ({promoMarginPercent.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* COMPARATIVE IMPACT BAR & ROI METRICS */}
      <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
        isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-[#0e1320] border-slate-800'
      }`}>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-4 text-xs">
          <div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider block">Incremental Rev</span>
            <span className="font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
              +{formatAud(incrementalRevenue)}
            </span>
          </div>
          <div className="hidden sm:block h-6 w-px bg-slate-300 dark:bg-slate-700" />
          <div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider block">Net Profit Lift</span>
            <span className={`font-mono font-bold tabular-nums ${incrementalProfitAud >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
              {incrementalProfitAud >= 0 ? '+' : ''}{formatAud(incrementalProfitAud)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>Marketing / promo support: {formatPrice(enteredSupportPerUnit)}/unit</span>
        </div>
      </div>
    </div>
  );
};
