import React, { useMemo, useState } from 'react';
import { Calculator, ChevronDown, HelpCircle, Info, Plus, Trash2 } from 'lucide-react';
import { Product } from '../types';
import { applyGstDisplayMode, calculateUnifiedUnitEconomics } from '../shared/formulaEngine';

interface CustomCostRow {
  id: string;
  label: string;
  amount: string;
  type: 'per_unit' | 'fixed_total';
}

interface ScanRebateSimulatorProps {
  initialCost?: number;
  initialRrp?: number;
  products?: Product[];
}

export const ScanRebateMarginSimulator: React.FC<ScanRebateSimulatorProps> = ({
  initialCost = 0,
  initialRrp = 0,
  products = [],
}) => {
  const [selectedSkuCode, setSelectedSkuCode] = useState<string>('');
  const [cost, setCost] = useState(initialCost);
  const [rrp, setRrp] = useState(initialRrp);
  const [promoPrice, setPromoPrice] = useState(initialRrp > 0 ? Number((initialRrp * 0.8).toFixed(2)) : 0);
  const [scanRebate, setScanRebate] = useState(0);
  const [freightPerUnit, setFreightPerUnit] = useState(0);
  const [fixedFeePerUnit, setFixedFeePerUnit] = useState(0);
  const [promoUnits, setPromoUnits] = useState(0);
  const [customCosts, setCustomCosts] = useState<CustomCostRow[]>([]);
  const [showRebateExplainer, setShowRebateExplainer] = useState(false);
  const [gstMode, setGstMode] = useState<'inc_gst' | 'ex_gst'>('inc_gst');

  const handleSelectProduct = (sku: string) => {
    setSelectedSkuCode(sku);
    const match = products.find((p) => p.sku === sku);
    if (match) {
      setCost(Number(match.cost.toFixed(2)));
      setRrp(Number(match.rrp.toFixed(2)));
      setPromoPrice(Number((match.rrp * 0.8).toFixed(2)));
      if (match.weeklyUnitsBaseline > 0) {
        setPromoUnits(Math.round(match.weeklyUnitsBaseline));
      }
    }
  };

  const handleAddCustomCost = () => {
    const newId = `scan_cost_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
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

  const results = useMemo(() => {
    const safeUnits = Math.max(0, Math.floor(promoUnits || 0));
    const safeFreight = Math.max(0, Number(freightPerUnit) || 0);
    const safeFixedPerUnit = Math.max(0, Number(fixedFeePerUnit) || 0);

    const customPerUnit = customCosts
      .filter((c) => c.type === 'per_unit')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);

    const customFixedTotal = customCosts
      .filter((c) => c.type === 'fixed_total')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);

    const econ = calculateUnifiedUnitEconomics({
      rrp,
      cost,
      promoPriceOverride: promoPrice > 0 || rrp > 0 ? promoPrice : undefined,
      marketingSupportPerUnit: scanRebate,
      freightPerUnit: safeFreight,
      customPerUnitFees: safeFixedPerUnit + customPerUnit,
      customFixedFeesTotal: customFixedTotal,
      promoUnitsOverride: safeUnits,
      durationWeeks: 1,
      perspective: 'buyer',
    });

    const d = (val: number) => applyGstDisplayMode(val, gstMode);

    return {
      safeUnits: econ.totalPromoUnits,
      totalExtraPerUnit: d(econ.totalPerUnitExtra + econ.allocatedFixedPerUnit),
      customFixedTotal: d(customFixedTotal),
      regularGpDollar: d(econ.regularGpPerUnit),
      regularGpPct: econ.regularGpPercent,
      regularGpTotal: d(econ.regularGpPerUnit * safeUnits),
      promoGpNoRebateDollar: d(econ.promoGpBeforeSupportPerUnit),
      promoGpNoRebatePct: econ.promoGpBeforeSupportPercent,
      promoGpNoRebateTotal: d(econ.promoGpBeforeSupportPeriod),
      promoGpWithRebateDollar: d(econ.promoGpAfterSupportPerUnit),
      promoGpWithRebatePct: econ.promoGpAfterSupportPercent,
      promoGpWithRebateTotal: d(econ.promoGpAfterSupportPeriod),
      netUnitDollar: d(econ.netProfitPerUnit),
      netUnitPct: econ.netMarginPercent,
      netTotal: d(econ.netProfitPeriod),
    };
  }, [cost, rrp, promoPrice, scanRebate, freightPerUnit, fixedFeePerUnit, promoUnits, customCosts, gstMode]);

  return (
    <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="p-2.5 sm:p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-500/20 shrink-0">
            <Calculator className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Scan Rebate &amp; Net Profit Simulator
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Compare regular gross profit (GP), promo GP, and net profit after marketing / promo support, freight, fixed fees, and custom costs.
            </p>
            <div className="inline-flex mt-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setGstMode('inc_gst')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${gstMode === 'inc_gst' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
              >
                AUD inc. GST
              </button>
              <button
                type="button"
                onClick={() => setGstMode('ex_gst')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${gstMode === 'ex_gst' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
              >
                ex. GST (1/11th split)
              </button>
            </div>
          </div>
        </div>

        {products.length > 0 && (
          <div className="sm:w-64 shrink-0">
            <label htmlFor="sim-pick-product" className="sr-only">
              Load product from your active range
            </label>
            <select
              id="sim-pick-product"
              value={selectedSkuCode}
              onChange={(e) => handleSelectProduct(e.target.value)}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer truncate"
            >
              <option value="">Load product from your range...</option>
              {products.map((p) => (
                <option key={p.sku} value={p.sku}>
                  {p.name} ({p.sku}) · ${p.rrp.toFixed(2)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Plain-English Scan Rebate Explainer */}
      <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRebateExplainer((prev) => !prev)}
          aria-expanded={showRebateExplainer}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left text-xs font-bold text-indigo-900 dark:text-indigo-200 cursor-pointer hover:bg-indigo-100/60 dark:hover:bg-indigo-900/30 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>What is a scan rebate &amp; how does it work?</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${showRebateExplainer ? 'rotate-180' : ''}`}
          />
        </button>

        {showRebateExplainer && (
          <div className="px-4 pb-4 pt-1 text-xs text-slate-700 dark:text-slate-300 space-y-2.5 border-t border-indigo-200/60 dark:border-indigo-800/50 leading-relaxed">
            <p>
              A <strong>scan rebate</strong> (also called scan funding or a promotional allowance) is an agreed dollar amount a supplier credits back for <strong>each unit actually scanned through the checkout during a promotion</strong>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white mb-1">Simple supermarket example</div>
                <p>
                  A jar normally costs <strong>$10</strong> and sells for <strong>$20</strong>. During a promo, shelf price drops to <strong>$16</strong>. With a <strong>$1.50 scan rebate</strong>, the supplier credits $1.50 for every jar scanned at the till—so your effective promo GP rises from $6.00 to <strong>$7.50 per jar</strong> before extra fees.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white mb-1">Scan rebate vs off-invoice discount</div>
                <p>
                  An <strong>off-invoice discount</strong> lowers your wholesale cost on every case ordered (even if stock sits in the back room). A <strong>scan rebate</strong> only applies to units actually sold on promotion during the agreed dates.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Core Pricing Inputs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
        {[
          { label: 'Product Cost ($/unit)', value: cost, setter: setCost, step: '0.01' },
          { label: 'Regular RRP ($)', value: rrp, setter: setRrp, step: '0.01' },
          { label: 'Promo Price ($)', value: promoPrice, setter: setPromoPrice, step: '0.01' },
          { label: 'Scan Rebate ($/unit)', value: scanRebate, setter: setScanRebate, step: '0.01' },
          { label: 'Est. Promo Units', value: promoUnits, setter: setPromoUnits, step: '1' },
        ].map((input) => (
          <div key={input.label} className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block truncate">
              {input.label}
            </label>
            <input
              type="number"
              step={input.step}
              min="0"
              value={input.value}
              onChange={(e) => input.setter(Number(e.target.value))}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white font-mono tabular-nums focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
        ))}
      </div>

      {/* Optional Freight, Fixed Fees & Custom Cost Fields */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              Optional Freight, Fixed Fees &amp; Custom Costs
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Defaults to $0.00 unless entered. Add your own fields (e.g. packaging, commission, ads).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddCustomCost}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add custom cost</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              Freight / Logistics ($/unit, optional)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={freightPerUnit}
              onChange={(e) => setFreightPerUnit(Number(e.target.value))}
              className="w-full min-h-[40px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
              Fixed / Handling Fee ($/unit, optional)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={fixedFeePerUnit}
              onChange={(e) => setFixedFeePerUnit(Number(e.target.value))}
              className="w-full min-h-[40px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
        </div>

        {customCosts.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
            {customCosts.map((row) => (
              <div key={row.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => handleUpdateCustomCost(row.id, { label: e.target.value })}
                  placeholder="Custom fee label (e.g. Display fee, Ads)"
                  className="sm:col-span-5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={row.amount}
                  onChange={(e) => handleUpdateCustomCost(row.id, { amount: e.target.value })}
                  className="sm:col-span-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                />
                <select
                  value={row.type}
                  onChange={(e) =>
                    handleUpdateCustomCost(row.id, {
                      type: e.target.value === 'fixed_total' ? 'fixed_total' : 'per_unit',
                    })
                  }
                  className="sm:col-span-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-semibold cursor-pointer"
                >
                  <option value="per_unit">$ per unit</option>
                  <option value="fixed_total">$ fixed total</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleRemoveCustomCost(row.id)}
                  aria-label="Remove custom cost"
                  className="sm:col-span-1 flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Regular GP, Promo GP & Net Profit Outputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
        {[
          {
            label: 'Regular GP',
            pct: results.regularGpPct,
            unitDollar: results.regularGpDollar,
            totalDollar: results.regularGpTotal,
            color: 'text-slate-800 dark:text-slate-100',
            border: 'border-slate-200/80 dark:border-slate-800',
          },
          {
            label: 'Promo GP (No Rebate)',
            pct: results.promoGpNoRebatePct,
            unitDollar: results.promoGpNoRebateDollar,
            totalDollar: results.promoGpNoRebateTotal,
            color: 'text-rose-600 dark:text-rose-400',
            border: 'border-rose-200/70 dark:border-rose-900/40',
          },
          {
            label: 'Promo GP (With Rebate)',
            pct: results.promoGpWithRebatePct,
            unitDollar: results.promoGpWithRebateDollar,
            totalDollar: results.promoGpWithRebateTotal,
            color: 'text-indigo-700 dark:text-indigo-300',
            border: 'border-indigo-200/70 dark:border-indigo-900/40',
          },
          {
            label: 'Net Profit (After Fees)',
            pct: results.netUnitPct,
            unitDollar: results.netUnitDollar,
            totalDollar: results.netTotal,
            color:
              results.netUnitDollar >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400',
            border:
              results.netUnitDollar >= 0
                ? 'border-emerald-300/70 dark:border-emerald-800/50'
                : 'border-rose-300/70 dark:border-rose-800/50',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3.5 sm:p-4 border ${stat.border} space-y-1`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">
              {stat.label}
            </div>
            <div className={`text-xl sm:text-2xl font-black tabular-nums ${stat.color}`}>
              {stat.pct.toFixed(1)}%
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 font-semibold">
              ${stat.unitDollar.toFixed(2)} / unit
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              ${stat.totalDollar.toFixed(0)} across {results.safeUnits} units
            </div>
          </div>
        ))}
      </div>

      {/* Honest Caveat Strip */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
        <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800 dark:text-slate-200">Estimate note:</strong> Freight and fixed fees default to $0.00 until entered ({results.totalExtraPerUnit > 0 ? `currently $${results.totalExtraPerUnit.toFixed(2)}/unit deducted` : 'none entered yet'}). Figures are pre-overhead unit estimates and exclude payment/marketplace commissions, shrinkage, or GST adjustments unless added as custom costs.
        </p>
      </div>
    </div>
  );
};
