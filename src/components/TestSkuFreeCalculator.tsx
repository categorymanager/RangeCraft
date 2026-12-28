import React, { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  applyGstDisplayMode,
  calculateUnifiedUnitEconomics,
  MarginPerspective,
} from '../shared/formulaEngine';

interface CustomCostRow {
  id: string;
  label: string;
  amount: string;
  mode: 'per_unit' | 'fixed_total';
}

interface TestSkuFreeCalculatorProps {
  onStartFree: () => void;
  onImportCsv?: () => void;
  isAuthenticated?: boolean;
}

const SAMPLE_PRESET = {
  name: 'Cold-Pressed Olive Oil 500ml',
  rrp: '24.00',
  cost: '12.00',
  discountPct: '25',
  marketingCost: '2.00',
  freight: '0.75',
  fixedFee: '0',
  weeklyUnits: '80',
};

function fmtMoney(val: number): string {
  const abs = Math.abs(val).toFixed(2);
  return val < 0 ? `-$${abs}` : `$${abs}`;
}

export const TestSkuFreeCalculator: React.FC<TestSkuFreeCalculatorProps> = ({
  onStartFree,
  onImportCsv,
  isAuthenticated = false,
}) => {
  const [productName, setProductName] = useState('');
  const [rrp, setRrp] = useState('');
  const [cost, setCost] = useState('');
  const [discountPct, setDiscountPct] = useState('');
  const [marketingCost, setMarketingCost] = useState('');
  const [freight, setFreight] = useState('');
  const [fixedFee, setFixedFee] = useState('');
  const [weeklyUnits, setWeeklyUnits] = useState('');
  const [customCosts, setCustomCosts] = useState<CustomCostRow[]>([]);
  const [showExtras, setShowExtras] = useState(false);
  const [perspective, setPerspective] = useState<MarginPerspective>('buyer');
  const [gstMode, setGstMode] = useState<'inc_gst' | 'ex_gst'>('inc_gst');
  const [usingSample, setUsingSample] = useState(false);

  const loadSample = () => {
    setProductName(SAMPLE_PRESET.name);
    setRrp(SAMPLE_PRESET.rrp);
    setCost(SAMPLE_PRESET.cost);
    setDiscountPct(SAMPLE_PRESET.discountPct);
    setMarketingCost(SAMPLE_PRESET.marketingCost);
    setFreight(SAMPLE_PRESET.freight);
    setFixedFee(SAMPLE_PRESET.fixedFee);
    setWeeklyUnits(SAMPLE_PRESET.weeklyUnits);
    setShowExtras(true);
    setUsingSample(true);
  };

  const clearAll = () => {
    setProductName('');
    setRrp('');
    setCost('');
    setDiscountPct('');
    setMarketingCost('');
    setFreight('');
    setFixedFee('');
    setWeeklyUnits('');
    setCustomCosts([]);
    setUsingSample(false);
  };

  const addCustomCost = () => {
    setShowExtras(true);
    setCustomCosts((prev) => [
      ...prev,
      { id: `cc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, label: '', amount: '', mode: 'per_unit' },
    ]);
  };

  const updateCustomCost = (id: string, patch: Partial<Omit<CustomCostRow, 'id'>>) => {
    setUsingSample(false);
    setCustomCosts((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeCustomCost = (id: string) => {
    setCustomCosts((prev) => prev.filter((row) => row.id !== id));
  };

  const econ = useMemo(() => {
    const customPerUnitFees = customCosts
      .filter((c) => c.mode === 'per_unit')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);
    const customFixedFeesTotal = customCosts
      .filter((c) => c.mode === 'fixed_total')
      .reduce((sum, c) => sum + Math.max(0, parseFloat(c.amount) || 0), 0);

    return calculateUnifiedUnitEconomics({
      rrp,
      cost,
      discountPercent: discountPct,
      marketingSupportPerUnit: marketingCost,
      freightPerUnit: freight,
      fixedFeeTotal: fixedFee,
      customPerUnitFees,
      customFixedFeesTotal,
      weeklyBaselineUnits: weeklyUnits,
      durationWeeks: 1,
      perspective,
    });
  }, [rrp, cost, discountPct, marketingCost, freight, fixedFee, weeklyUnits, customCosts, perspective]);

  const d = (amountIncGst: number) => applyGstDisplayMode(amountIncGst, gstMode);
  const gstLabel = gstMode === 'inc_gst' ? 'inc. GST' : 'ex. GST';

  const handleField = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setUsingSample(false);
    setter(e.target.value);
  };

  return (
    <div
      id="test-sku-calculator"
      className="rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] p-5 sm:p-6 shadow-[0_24px_60px_-34px_rgba(29,20,64,0.22)] space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.06em] text-[var(--rc-accent-primary)]">
              <Calculator className="w-4 h-4" />
              Test 1 SKU Free
            </span>
            {usingSample && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ffe58a] text-[#3f2d00] border border-[#d4a017]/50">
                Sample Data
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--rc-ink-muted)] leading-snug">
            No login or credit card. Blank fields stay $0 — zero hidden assumptions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSample}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-[var(--rc-canvas)] hover:bg-[var(--rc-tile-lavender)] text-[var(--rc-ink-primary)] border border-[var(--rc-border)] cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
            <span>Try Sample Data</span>
          </button>
          {(rrp || cost || discountPct || marketingCost || freight || fixedFee || weeklyUnits || productName) && (
            <button
              type="button"
              onClick={clearAll}
              aria-label="Clear calculator inputs"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-canvas)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Buyer / Seller + GST Mode Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div
          role="group"
          aria-label="Margin perspective"
          className="inline-flex rounded-full bg-[var(--rc-canvas)] p-0.5 border border-[var(--rc-border)]"
        >
          <button
            type="button"
            aria-pressed={perspective === 'buyer'}
            onClick={() => setPerspective('buyer')}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              perspective === 'buyer'
                ? 'bg-[var(--rc-accent-primary)] text-white'
                : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
            }`}
          >
            Buyer view
          </button>
          <button
            type="button"
            aria-pressed={perspective === 'seller'}
            onClick={() => setPerspective('seller')}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              perspective === 'seller'
                ? 'bg-[var(--rc-accent-primary)] text-white'
                : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
            }`}
          >
            Seller view
          </button>
        </div>

        <div
          role="group"
          aria-label="GST display mode"
          className="inline-flex rounded-full bg-[var(--rc-canvas)] p-0.5 border border-[var(--rc-border)]"
        >
          <button
            type="button"
            aria-pressed={gstMode === 'inc_gst'}
            onClick={() => setGstMode('inc_gst')}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              gstMode === 'inc_gst'
                ? 'bg-[#0f3b2e] text-white'
                : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
            }`}
          >
            AUD inc. GST
          </button>
          <button
            type="button"
            aria-pressed={gstMode === 'ex_gst'}
            onClick={() => setGstMode('ex_gst')}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              gstMode === 'ex_gst'
                ? 'bg-[#0f3b2e] text-white'
                : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
            }`}
          >
            ex. GST (1/11)
          </button>
        </div>
      </div>

      {/* Inputs */}
      <div className="space-y-3">
        <div>
          <label htmlFor="free-sku-name" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
            Product name (optional)
          </label>
          <input
            id="free-sku-name"
            type="text"
            value={productName}
            onChange={handleField(setProductName)}
            placeholder="e.g. Organic Honey 500g"
            className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/75 focus:outline-none focus:border-[var(--rc-accent-primary)]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label htmlFor="free-sku-rrp" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
              Shelf price ($)
            </label>
            <input
              id="free-sku-rrp"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={rrp}
              onChange={handleField(setRrp)}
              placeholder="0.00"
              className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm font-mono tabular-nums text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/70 focus:outline-none focus:border-[var(--rc-accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="free-sku-cost" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
              Unit cost ($)
            </label>
            <input
              id="free-sku-cost"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={cost}
              onChange={handleField(setCost)}
              placeholder="0.00"
              className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm font-mono tabular-nums text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/70 focus:outline-none focus:border-[var(--rc-accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="free-sku-disc" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
              Discount (%)
            </label>
            <input
              id="free-sku-disc"
              type="number"
              inputMode="decimal"
              min="0"
              max="95"
              step="1"
              value={discountPct}
              onChange={handleField(setDiscountPct)}
              placeholder="0"
              className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm font-mono tabular-nums text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/70 focus:outline-none focus:border-[var(--rc-accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="free-sku-units" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
              Units / week
            </label>
            <input
              id="free-sku-units"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={weeklyUnits}
              onChange={handleField(setWeeklyUnits)}
              placeholder="0"
              className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm font-mono tabular-nums text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/70 focus:outline-none focus:border-[var(--rc-accent-primary)]"
            />
          </div>
        </div>

        {/* Marketing / Advertising Costs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="free-sku-mkt" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
              {perspective === 'buyer'
                ? 'Marketing / promo support credit ($/unit)'
                : 'Marketing / advertising costs ($/unit)'}
            </label>
            <input
              id="free-sku-mkt"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={marketingCost}
              onChange={handleField(setMarketingCost)}
              placeholder="0.00"
              className="w-full h-10 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)]/55 px-3 text-sm font-mono tabular-nums text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)]/70 focus:outline-none focus:border-[var(--rc-accent-primary)]"
            />
            <span className="block text-[10px] text-[var(--rc-ink-dim)] mt-0.5">
              Optional — e.g. scan rebates, catalogue fees, paid ads, or co-op support.
            </span>
          </div>

          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={() => setShowExtras((s) => !s)}
              className="h-10 rounded-xl border border-dashed border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] px-3 text-xs font-bold text-[var(--rc-accent-primary)] cursor-pointer transition-colors"
            >
              {showExtras ? 'Hide freight & extra fees' : '+ Add freight, fixed or custom fees'}
            </button>
          </div>
        </div>

        {showExtras && (
          <div className="p-3 rounded-2xl bg-[var(--rc-canvas)]/60 border border-[var(--rc-border-subtle)] space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="free-sku-freight" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
                  Freight ($/unit)
                </label>
                <input
                  id="free-sku-freight"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={freight}
                  onChange={handleField(setFreight)}
                  placeholder="0.00"
                  className="w-full h-9 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-surface)] px-2.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="free-sku-fixed" className="block text-[11px] font-bold text-[var(--rc-ink-muted)] mb-1">
                  Fixed promo fee ($)
                </label>
                <input
                  id="free-sku-fixed"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="1"
                  value={fixedFee}
                  onChange={handleField(setFixedFee)}
                  placeholder="0.00"
                  className="w-full h-9 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-surface)] px-2.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            {customCosts.map((row) => (
              <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => updateCustomCost(row.id, { label: e.target.value })}
                  placeholder="Cost label"
                  className="col-span-5 h-8 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-surface)] px-2 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.amount}
                  onChange={(e) => updateCustomCost(row.id, { amount: e.target.value })}
                  placeholder="0.00"
                  className="col-span-3 h-8 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-surface)] px-2 text-xs font-mono tabular-nums"
                />
                <select
                  value={row.mode}
                  onChange={(e) =>
                    updateCustomCost(row.id, { mode: e.target.value === 'fixed_total' ? 'fixed_total' : 'per_unit' })
                  }
                  className="col-span-3 h-8 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-surface)] px-1.5 text-[11px] font-semibold"
                >
                  <option value="per_unit">/ unit</option>
                  <option value="fixed_total">fixed</option>
                </select>
                <button
                  type="button"
                  onClick={() => removeCustomCost(row.id)}
                  aria-label="Remove custom cost"
                  className="col-span-1 flex items-center justify-center text-[var(--rc-ink-dim)] hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addCustomCost}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--rc-accent-primary)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add custom cost field
            </button>
          </div>
        )}
      </div>

      {/* Live Outputs — Ordered as a Clear 4-Step Story */}
      <div className="space-y-2 pt-3 border-t border-[var(--rc-border-subtle)]">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-dim)]">
          Your pricing story ({perspective === 'buyer' ? 'Buyer view' : 'Seller view'} · AUD {gstLabel})
        </p>

        <ol className="space-y-2 text-xs">
          {/* Step 1: Everyday (no sale) */}
          <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--rc-canvas)]/65 px-3.5 py-2.5 border border-[var(--rc-border-subtle)]">
            <div className="min-w-0">
              <span className="font-extrabold text-[var(--rc-ink-primary)] block">1. Everyday price (no sale)</span>
              <span className="text-[11px] text-[var(--rc-ink-muted)] font-mono tabular-nums">
                {fmtMoney(d(econ.rrp))} shelf − {fmtMoney(d(econ.unitCost))} cost
              </span>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums">
              <div className="font-extrabold text-[var(--rc-ink-primary)]">{econ.regularGpPercent.toFixed(1)}% GP</div>
              <div className="text-[11px] text-[var(--rc-ink-muted)]">{fmtMoney(d(econ.regularGpPerUnit))} / unit</div>
            </div>
          </li>

          {/* Step 2: On sale */}
          <li className="flex items-center justify-between gap-2 rounded-xl bg-[#ffe58a]/40 px-3.5 py-2.5 border border-[#d4a017]/35">
            <div className="min-w-0">
              <span className="font-extrabold text-[#3f2d00] block">
                2. On sale {econ.discountPercent > 0 ? `(${econ.discountPercent}% off)` : '(no discount entered)'}
              </span>
              <span className="text-[11px] text-[#3f2d00]/80 font-mono tabular-nums">
                {fmtMoney(d(econ.promoPrice))} promo price
                {econ.hasBaselineUnits ? ` · ~${econ.promoWeeklyUnits} units/wk (${econ.liftMultiplier}x lift)` : ''}
              </span>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums text-[#3f2d00]">
              <div className="font-extrabold">{econ.promoGpBeforeSupportPercent.toFixed(1)}% GP</div>
              <div className="text-[11px]">{fmtMoney(d(econ.promoGpBeforeSupportPerUnit))} / unit</div>
            </div>
          </li>

          {/* Step 3: Marketing / advertising & extra fees */}
          <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--rc-canvas)]/65 px-3.5 py-2.5 border border-[var(--rc-border-subtle)]">
            <div className="min-w-0">
              <span className="font-extrabold text-[var(--rc-ink-primary)] block">
                3. Marketing / advertising &amp; extra fees
              </span>
              <span className="text-[11px] text-[var(--rc-ink-muted)] font-mono tabular-nums">
                {perspective === 'buyer' ? '+' : '−'}
                {fmtMoney(d(econ.marketingSupportPerUnit))} support · −{fmtMoney(d(econ.totalPerUnitExtra + econ.allocatedFixedPerUnit))} fees/u
              </span>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums">
              <div className="font-extrabold text-[var(--rc-ink-primary)]">
                {econ.marginImpactFromSupportPts >= 0 ? '+' : ''}
                {econ.marginImpactFromSupportPts.toFixed(1)} pts
              </div>
              <div className="text-[11px] text-[var(--rc-ink-muted)]">
                {econ.isNegativeNetCost ? 'Support > cost!' : 'support impact'}
              </div>
            </div>
          </li>

          {/* Step 4: What you actually keep */}
          <li
            className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-3 border-2 ${
              econ.netProfitPerUnit >= 0
                ? 'bg-[#9df0d3]/60 border-[#45b990] text-[#0f3b2e]'
                : 'bg-[#ff8a8e]/45 border-[#ff3b4a] text-[#470a10]'
            }`}
          >
            <div className="min-w-0">
              <span className="font-extrabold text-sm block">4. What you actually keep (Net Margin)</span>
              <span className="text-[11px] opacity-85 font-mono tabular-nums">
                {econ.hasBaselineUnits
                  ? `${fmtMoney(d(econ.netProfitPeriod))}/wk (${econ.incrementalNetProfitPeriod >= 0 ? '+' : ''}${fmtMoney(d(econ.incrementalNetProfitPeriod))} vs regular)`
                  : `Add units/week above to see weekly profit`}
              </span>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums">
              <div className="font-display text-xl font-bold leading-none">
                {econ.netMarginPercent.toFixed(1)}%
              </div>
              <div className="text-[11px] font-bold mt-0.5">{fmtMoney(d(econ.netProfitPerUnit))} / unit</div>
            </div>
          </li>
        </ol>

        {/* Exact 1/11th GST Split Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--rc-canvas)]/45 text-[11px] text-[var(--rc-ink-muted)] font-mono tabular-nums">
          <span>Promo shelf GST split (1/11th):</span>
          <span>
            {fmtMoney(econ.promoPriceGst.totalIncGstAud)} inc. = {fmtMoney(econ.promoPriceGst.subtotalExGstAud)} ex. + {fmtMoney(econ.promoPriceGst.gstAud)} GST
          </span>
        </div>
      </div>

      {/* Contextual Bridge CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onImportCsv ?? onStartFree}
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--rc-accent-primary)] hover:text-[var(--rc-accent-primary-hover)] underline underline-offset-4 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Preview a multi-product CSV (Row 1 free)</span>
        </button>

        <button
          type="button"
          onClick={onStartFree}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-extrabold cursor-pointer transition-colors"
        >
          <span>{isAuthenticated ? 'Open planner' : 'Save & plan 52 weeks'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
