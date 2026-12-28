import React, { useState, useMemo } from 'react';
import { Product } from '../types';
import { formatAud } from '../utils/formatters';
import {
  applyGstDisplayMode,
  calculateUnifiedUnitEconomics,
  MarginPerspective,
} from '../shared/formulaEngine';
import {
  Calculator,
  DollarSign,
  TrendingUp,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Plus,
  Trash2,
  Info,
} from 'lucide-react';

interface CustomCostRow {
  id: string;
  label: string;
  amount: string;
  type: 'per_unit' | 'fixed_total';
}

interface SkuProfitabilityCalculatorProps {
  products: Product[];
  currentTheme: string;
}

export const SkuProfitabilityCalculator: React.FC<SkuProfitabilityCalculatorProps> = ({
  products,
}) => {
  const [selectedSkuCode, setSelectedSkuCode] = useState<string>(products[0]?.sku || '');
  const [customRrp, setCustomRrp] = useState<string>(products[0]?.rrp ? products[0].rrp.toString() : '');
  const [customCost, setCustomCost] = useState<string>(products[0]?.cost ? products[0].cost.toString() : '');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [baselineWeeklyUnits, setBaselineWeeklyUnits] = useState<string>(
    products[0]?.weeklyUnitsBaseline ? products[0].weeklyUnitsBaseline.toString() : ''
  );
  const [promoDurationWeeks, setPromoDurationWeeks] = useState<number>(1);
  const [supplierCoOpRebate, setSupplierCoOpRebate] = useState<number>(0);
  const [elasticityFactor, setElasticityFactor] = useState<number>(2.2);
  const [perspective, setPerspective] = useState<MarginPerspective>('buyer');
  const [gstMode, setGstMode] = useState<'inc_gst' | 'ex_gst'>('inc_gst');

  // Optional freight, fixed fees & user-defined additional cost/fee rows
  const [freightPerUnit, setFreightPerUnit] = useState<string>('');
  const [fixedFeeTotal, setFixedFeeTotal] = useState<string>('');
  const [customCosts, setCustomCosts] = useState<CustomCostRow[]>([]);

  const [savedScenario, setSavedScenario] = useState<any | null>(null);

  const handleSelectProduct = (sku: string) => {
    setSelectedSkuCode(sku);
    const found = products.find((p) => p.sku === sku);
    if (found) {
      setCustomRrp(found.rrp.toString());
      setCustomCost(found.cost.toString());
      setBaselineWeeklyUnits(found.weeklyUnitsBaseline.toString());
      setElasticityFactor(2.2);
      setSavedScenario(null);
    }
  };

  const handleAddCustomCost = () => {
    const newId = `cost_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setCustomCosts((prev) => [
      ...prev,
      { id: newId, label: '', amount: '0.00', type: 'per_unit' },
    ]);
  };

  const handleUpdateCustomCost = (
    id: string,
    patch: Partial<Omit<CustomCostRow, 'id'>>
  ) => {
    setCustomCosts((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveCustomCost = (id: string) => {
    setCustomCosts((prev) => prev.filter((row) => row.id !== id));
  };

  const calculations = useMemo(() => {
    const customPerUnitTotal = customCosts
      .filter((c) => c.type === 'per_unit')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);

    const customFixedTotal = customCosts
      .filter((c) => c.type === 'fixed_total')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);

    const econ = calculateUnifiedUnitEconomics({
      rrp: customRrp,
      cost: customCost,
      discountPercent,
      marketingSupportPerUnit: supplierCoOpRebate,
      freightPerUnit,
      fixedFeeTotal,
      customPerUnitFees: customPerUnitTotal,
      customFixedFeesTotal: customFixedTotal,
      weeklyBaselineUnits: baselineWeeklyUnits,
      durationWeeks: promoDurationWeeks,
      elasticityFactor,
      perspective,
    });

    const d = (val: number) => applyGstDisplayMode(val, gstMode);

    return {
      rrp: d(econ.rrp),
      cost: d(econ.unitCost),
      promoRrp: d(econ.promoPrice),
      freightUnit: d(econ.freightPerUnit),
      fixedFee: d(econ.fixedFeeTotal),
      customPerUnitTotal: d(customPerUnitTotal),
      customFixedTotal: d(customFixedTotal),
      totalPerUnitExtra: d(econ.totalPerUnitExtra),
      totalFixedExtra: d(econ.totalFixedExtra),
      totalExtraCostsAcrossPromo: d(econ.totalExtraCostsPeriod),
      allocatedFixedPerUnit: d(econ.allocatedFixedPerUnit),
      totalRebateSupport: d(econ.marketingSupportTotal),
      baselineGrossProfit: d(econ.regularGpPerUnit),
      baselineMarginPct: econ.regularGpPercent,
      baselinePeriodUnits: econ.regularUnitsPeriod,
      baselinePeriodGp: d(econ.regularGpPeriod),
      baselinePeriodNet: d(econ.regularNetPeriod),
      baselineNetPerUnit: d(econ.regularNetPerUnit),
      promoGrossProfit: d(econ.promoGpBeforeSupportPerUnit),
      promoMarginPct: econ.promoGpBeforeSupportPercent,
      totalPromoDurationGp: d(econ.promoGpBeforeSupportPeriod),
      estimatedVolumeLiftPct: econ.estimatedLiftPercent,
      promoWeeklyUnits: econ.promoWeeklyUnits,
      totalPromoUnits: econ.totalPromoUnits,
      netUnitContribution: d(econ.netProfitPerUnit),
      netMarginPct: econ.netMarginPercent,
      totalPromoDurationRev: d(econ.promoRevenuePeriod),
      totalPromoDurationNet: d(econ.netProfitPeriod),
      incrementalPeriodNet: d(econ.incrementalNetProfitPeriod),
      promoRoiPercent:
        econ.regularNetPeriod > 0
          ? (econ.incrementalNetProfitPeriod / econ.regularNetPeriod) * 100
          : 0,
      breakevenUnits: econ.breakevenWeeklyUnits,
      isProfitableLift: econ.isProfitableVsRegular,
      baselineUnits: econ.baselineWeeklyUnits,
      periodRevenueGst: econ.periodRevenueGst.gstAud,
    };
  }, [
    customRrp,
    customCost,
    discountPercent,
    baselineWeeklyUnits,
    promoDurationWeeks,
    supplierCoOpRebate,
    elasticityFactor,
    freightPerUnit,
    fixedFeeTotal,
    customCosts,
    perspective,
    gstMode,
  ]);

  const handleSaveScenario = () => {
    setSavedScenario({
      rrp: customRrp,
      cost: customCost,
      discount: discountPercent,
      baseline: baselineWeeklyUnits,
      duration: promoDurationWeeks,
      rebate: supplierCoOpRebate,
      elasticity: elasticityFactor,
      freight: freightPerUnit,
      fixedFee: fixedFeeTotal,
      calculations: { ...calculations },
    });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 pb-6 border-b border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white flex flex-wrap items-center gap-2">
              Product Profitability &amp; Unit Economics Calculator
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Regular GP · Promo GP · Net Profit
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Compare regular gross profit, promo gross profit, and net profit after rebates, optional freight, fixed fees, and any custom costs you add for this product (SKU).
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPerspective('buyer')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${perspective === 'buyer' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Buyer view
                </button>
                <button
                  type="button"
                  onClick={() => setPerspective('seller')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${perspective === 'seller' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Seller view
                </button>
              </div>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setGstMode('inc_gst')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${gstMode === 'inc_gst' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  AUD inc. GST
                </button>
                <button
                  type="button"
                  onClick={() => setGstMode('ex_gst')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${gstMode === 'ex_gst' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  ex. GST (1/11th split)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Product Selector Dropdown */}
        {products.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-slate-950 p-2 rounded-xl border border-slate-800">
            <span className="text-xs text-slate-400 font-medium pl-1">Load product:</span>
            <select
              value={selectedSkuCode}
              onChange={(e) => handleSelectProduct(e.target.value)}
              className="bg-slate-900 border border-slate-700 text-white rounded-lg px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              {products.map((p) => (
                <option key={p.sku} value={p.sku}>
                  {p.name} ({p.sku}) — ${p.rrp.toFixed(2)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSaveScenario}
              className="bg-amber-500/10 text-amber-400 border border-amber-500/20 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-amber-500/20 cursor-pointer"
            >
              {savedScenario ? 'Update Comparison' : 'Save Scenario'}
            </button>
            {savedScenario && (
              <button
                type="button"
                onClick={() => setSavedScenario(null)}
                className="text-slate-500 hover:text-slate-300 text-xs px-2 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* Primary Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-5">
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Standard RRP ($ AUD)
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={customRrp}
              onChange={(e) => setCustomRrp(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-7 pr-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Product Cost ($/unit)
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={customCost}
              onChange={(e) => setCustomCost(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-7 pr-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
            <span>Promo Discount</span>
            <span className="text-amber-300 font-black">{discountPercent}% OFF</span>
          </label>
          <input
            type="range"
            min="5"
            max="50"
            step="5"
            value={discountPercent}
            onChange={(e) => setDiscountPercent(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500 cursor-pointer mt-2"
          />
          <div className="flex justify-between text-[9px] text-slate-500">
            <span>5%</span>
            <span>25%</span>
            <span>50% (Half price)</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Base Units / Wk</span>
            <span className="text-white font-black">{baselineWeeklyUnits}</span>
          </label>
          <input
            type="range"
            min="0"
            max="500"
            step="10"
            value={baselineWeeklyUnits}
            onChange={(e) => setBaselineWeeklyUnits(e.target.value)}
            className="w-full accent-slate-400 cursor-pointer mt-2"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Promo Length</span>
            <span className="text-white font-black">{promoDurationWeeks} wks</span>
          </label>
          <input
            type="range"
            min="1"
            max="12"
            step="1"
            value={promoDurationWeeks}
            onChange={(e) => setPromoDurationWeeks(parseInt(e.target.value, 10))}
            className="w-full accent-slate-400 cursor-pointer mt-2"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center justify-between">
            <span>Co-Op Rebate ($/u)</span>
            <span className="text-emerald-300 font-black">${supplierCoOpRebate.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min="0"
            max="20"
            step="0.5"
            value={supplierCoOpRebate}
            onChange={(e) => setSupplierCoOpRebate(parseFloat(e.target.value) || 0)}
            className="w-full accent-emerald-500 cursor-pointer mt-2"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-blue-400 uppercase tracking-wider flex items-center justify-between">
            <span>Est. Lift Factor</span>
            <span className="text-blue-300 font-black">{elasticityFactor.toFixed(1)}x</span>
          </label>
          <input
            type="range"
            min="0.5"
            max="5.0"
            step="0.1"
            value={elasticityFactor}
            onChange={(e) => setElasticityFactor(parseFloat(e.target.value) || 0)}
            className="w-full accent-blue-500 cursor-pointer mt-2"
          />
        </div>
      </div>

      {/* Optional Freight, Fixed Fees & Custom Price/Cost Fields */}
      <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              Optional Freight, Fixed Fees &amp; Custom Cost Fields
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Defaults to $0.00 unless entered. Add your own fees (packaging, marketplace commission, ad spend, catalogue slot) for a sharper net profit estimate.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddCustomCost}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add custom cost / fee</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-300 block">
              Freight / Logistics ($ per unit, optional)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs">$</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={freightPerUnit}
                onChange={(e) => setFreightPerUnit(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-7 pr-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-300 block">
              Fixed Promo / Listing Fee ($ total across promo, optional)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs">$</span>
              <input
                type="number"
                step="1"
                min="0"
                value={fixedFeeTotal}
                onChange={(e) => setFixedFeeTotal(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-7 pr-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </div>

        {customCosts.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            {customCosts.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
              >
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => handleUpdateCustomCost(row.id, { label: e.target.value })}
                  placeholder="Cost label (e.g. Packaging, Ads, Commission)"
                  className="sm:col-span-5 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
                <div className="sm:col-span-3 relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={row.amount}
                    onChange={(e) => handleUpdateCustomCost(row.id, { amount: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-7 pr-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
                <select
                  value={row.type}
                  onChange={(e) =>
                    handleUpdateCustomCost(row.id, {
                      type: e.target.value === 'fixed_total' ? 'fixed_total' : 'per_unit',
                    })
                  }
                  className="sm:col-span-3 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-amber-500 cursor-pointer"
                >
                  <option value="per_unit">$ per unit</option>
                  <option value="fixed_total">$ fixed total</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleRemoveCustomCost(row.id)}
                  aria-label="Remove custom cost field"
                  className="sm:col-span-1 flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Side-by-Side GP & Net Contribution Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 pt-2">
        {/* Card 1: Regular GP */}
        <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-2.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Regular Gross Profit (GP)
          </div>
          <div className="text-2xl font-black text-white tabular-nums">
            ${calculations.baselineGrossProfit.toFixed(2)}{' '}
            <span className="text-xs font-semibold text-slate-400">/ unit</span>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
            <span className="text-slate-400">Regular Margin %</span>
            <span className="font-bold text-slate-200">{calculations.baselineMarginPct.toFixed(1)}%</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{promoDurationWeeks}-wk Base GP</span>
            <span className="font-bold text-slate-200">{formatAud(calculations.baselinePeriodGp)}</span>
          </div>
        </div>

        {/* Card 2: Promo GP (before extra fees & rebate) */}
        <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-2.5">
          <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
            <span>Promo Gross Profit (GP)</span>
            <span>-{discountPercent}% off</span>
          </div>
          <div className="text-2xl font-black text-amber-300 tabular-nums">
            ${calculations.promoGrossProfit.toFixed(2)}{' '}
            <span className="text-xs font-semibold text-slate-400">/ unit</span>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
            <span className="text-slate-400">Promo Price / GP %</span>
            <span className="font-bold text-white">
              ${calculations.promoRrp.toFixed(2)} · {calculations.promoMarginPct.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{promoDurationWeeks}-wk Promo GP</span>
            <span className="font-bold text-amber-300">{formatAud(calculations.totalPromoDurationGp)}</span>
          </div>
        </div>

        {/* Card 3: Net Profit / Contribution */}
        <div className="bg-slate-950 p-5 rounded-xl border border-emerald-500/30 space-y-2.5">
          <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5" />
            <span>Net Profit (After Fees &amp; Rebate)</span>
          </div>
          <div
            className={`text-2xl font-black tabular-nums ${
              calculations.netUnitContribution >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            ${calculations.netUnitContribution.toFixed(2)}{' '}
            <span className="text-xs font-semibold text-slate-400">/ unit</span>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
            <span className="text-slate-400">Net Margin %</span>
            <span className="font-bold text-emerald-300">{calculations.netMarginPct.toFixed(1)}%</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{promoDurationWeeks}-wk Total Net</span>
            <span className="font-bold text-white">{formatAud(calculations.totalPromoDurationNet)}</span>
          </div>
        </div>

        {/* Card 4: Volume Lift & ROI */}
        <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-2.5">
          <div className="text-[10px] font-bold text-purple-400 uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Net Change vs Regular</span>
          </div>
          <div
            className={`text-2xl font-black tabular-nums ${
              calculations.incrementalPeriodNet >= 0 ? 'text-purple-300' : 'text-rose-400'
            }`}
          >
            {calculations.incrementalPeriodNet >= 0 ? '+' : ''}
            {formatAud(calculations.incrementalPeriodNet)}
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800">
            <span className="text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-blue-400" />
              Est. Units / Wk
            </span>
            <span className="font-bold text-blue-300">
              {calculations.promoWeeklyUnits} (+{calculations.estimatedVolumeLiftPct}%)
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Breakeven Units / Wk</span>
            <span className="font-bold text-amber-300">{calculations.breakevenUnits} units/wk</span>
          </div>
        </div>
      </div>

      {/* Cost Bridge Line */}
      <div className="rounded-xl bg-slate-950/60 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <span>
          <strong>Extra costs entered:</strong> ${calculations.totalPerUnitExtra.toFixed(2)}/unit
          {' + '}
          {formatAud(calculations.totalFixedExtra)} fixed ({formatAud(calculations.totalExtraCostsAcrossPromo)} over {promoDurationWeeks} wks)
        </span>
        <span>
          <strong>Rebate support:</strong> +{formatAud(calculations.totalRebateSupport)} across {calculations.totalPromoUnits} promo units
        </span>
      </div>

      {/* Comparison Table */}
      {savedScenario && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Scenario Comparison</h4>
            <span className="text-[10px] text-slate-500">
              Saved: {savedScenario.discount}% off, {savedScenario.duration} wks, ${savedScenario.rebate} rebate
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2">Metric</th>
                  <th className="py-2">Current</th>
                  <th className="py-2">Saved</th>
                  <th className="py-2">Variance</th>
                </tr>
              </thead>
              <tbody className="text-white">
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-medium">Promo GP (%)</td>
                  <td className="py-2">{calculations.promoMarginPct.toFixed(1)}%</td>
                  <td className="py-2">{savedScenario.calculations.promoMarginPct.toFixed(1)}%</td>
                  <td
                    className={`py-2 font-bold ${
                      calculations.promoMarginPct - savedScenario.calculations.promoMarginPct >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {(calculations.promoMarginPct - savedScenario.calculations.promoMarginPct).toFixed(1)}%
                  </td>
                </tr>
                <tr className="border-b border-slate-800/50">
                  <td className="py-2 font-medium">Net Margin (%)</td>
                  <td className="py-2">{calculations.netMarginPct.toFixed(1)}%</td>
                  <td className="py-2">{savedScenario.calculations.netMarginPct.toFixed(1)}%</td>
                  <td
                    className={`py-2 font-bold ${
                      calculations.netMarginPct - savedScenario.calculations.netMarginPct >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {(calculations.netMarginPct - savedScenario.calculations.netMarginPct).toFixed(1)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2 font-medium">Total Net Profit</td>
                  <td className="py-2">{formatAud(calculations.totalPromoDurationNet)}</td>
                  <td className="py-2">{formatAud(savedScenario.calculations.totalPromoDurationNet)}</td>
                  <td
                    className={`py-2 font-bold ${
                      calculations.totalPromoDurationNet - savedScenario.calculations.totalPromoDurationNet >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatAud(calculations.totalPromoDurationNet - savedScenario.calculations.totalPromoDurationNet)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Summary Decision Banner */}
      <div
        className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
          calculations.isProfitableLift
            ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-200'
            : 'bg-rose-950/40 border-rose-800/50 text-rose-200'
        }`}
      >
        {calculations.isProfitableLift ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <ShieldCheck className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
        )}
        <div>
          <span className="font-black">
            {calculations.isProfitableLift
              ? 'Estimated Net Profitable Promo: '
              : 'Margin Warning: '}
          </span>
          <span>
            {calculations.isProfitableLift
              ? `At ${discountPercent}% off with an estimated +${calculations.estimatedVolumeLiftPct}% lift, this product projects ${formatAud(calculations.totalPromoDurationNet)} net profit (${formatAud(calculations.incrementalPeriodNet)} vs regular) over ${promoDurationWeeks} weeks.`
              : `Projected lift (+${calculations.estimatedVolumeLiftPct}%) does not cover the discount and entered fees. Reduce the discount, negotiate a higher rebate, or adjust your cost assumptions.`}
          </span>
        </div>
      </div>

      {/* Honest Caveat Strip */}
      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-300">Estimate note ({gstMode === 'inc_gst' ? 'AUD inc. GST' : 'AUD ex. GST — 1/11th GST split'}):</strong> Unentered fields default to $0.00. Viewing <strong>{perspective === 'buyer' ? 'Buyer View' : 'Seller View'}</strong> ({perspective === 'buyer' ? 'marketing / promo support offsets your cost' : 'marketing / promo support is deducted as a campaign cost'}).
        </p>
      </div>
    </div>
  );
};
