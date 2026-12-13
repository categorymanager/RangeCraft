import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { AppTab, CheckoutPlanType, StrategyKPIs, ThemeMode, UserProfile } from '../types';
import { PromoReslotterSandbox } from './PromoReslotterSandbox';
import { AI_TOPUP_PACK } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import { canClaimFreeTrial, hasActivePaidSubscription } from '../utils/entitlements';

import supermarketProduceImg from '../assets/images/supermarket_produce_aisle_1795331011651.jpg';
import heroRetailShowcaseImg from '../assets/images/hero_retail_showcase_1795833146177.jpg';
import buyerMeetingImg from '../assets/images/buyer_meeting_charts_1795331012756.jpg';

interface LandingPageViewProps {
  kpis: StrategyKPIs;
  currentTheme: ThemeMode;
  user: UserProfile | null;
  onNavigateTab: (tab: AppTab) => void;
  onOpenAiOptimizer: () => void;
  onOpenUploadModal: () => void;
  onAutoFixClashes: () => void;
  onOpenAuthModal: () => void;
  onOpenPricingModal: () => void;
  onOpenAboutModal?: () => void;
  onOpenEnterpriseQuote?: () => void;
  onStartCheckout?: (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => void;
}

const EXCEL_COMPARISON = [
  {
    capability: 'Margin & Rebate Math',
    excel: 'Manual formulas prone to silent breaks',
    rangecraft: 'Live dead-net waterfall & scan rebate guardrails',
  },
  {
    capability: '52-Week Calendar',
    excel: 'Static tabs with copy-paste errors',
    rangecraft: 'Auto-formulated 52-week plan & 1-click reslotter',
  },
  {
    capability: 'Custom Scheduling Rules',
    excel: 'Checked manually after buyer feedback',
    rangecraft: 'Automatic hiatus spacing & conflict alerts',
  },
  {
    capability: 'Trade Spend Visibility',
    excel: 'Co-op & over-and-above spend fragmented',
    rangecraft: 'Unified rebate, O&A & invoice deduction view',
  },
  {
    capability: 'Scenario Modelling',
    excel: 'Duplicate workbooks for each what-if',
    rangecraft: 'Instant discount depth & volume uplift testing',
  },
  {
    capability: 'Buyer Review Packs',
    excel: 'Hours rebuilding charts into slides',
    rangecraft: 'PDF & Excel executive reports',
  },
];

interface QuarterLineConfig {
  name: string;
  activeTileClass: string;
  initialWeeks: number[];
}

const QUARTER_LINES: QuarterLineConfig[] = [
  {
    name: 'Olive oil',
    activeTileClass: 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]',
    initialWeeks: [2, 6, 11],
  },
  {
    name: 'Coffee',
    activeTileClass: 'bg-[var(--rc-tile-peach)] text-[var(--rc-tile-peach-ink)]',
    initialWeeks: [4, 9],
  },
  {
    name: 'Soda',
    activeTileClass: 'bg-[var(--rc-band-pink)] text-[var(--rc-band-pink-ink)]',
    initialWeeks: [3, 5],
  },
  {
    name: 'Tonic',
    activeTileClass: 'bg-[var(--rc-tile-sky)] text-[var(--rc-tile-sky-ink)]',
    initialWeeks: [7, 12],
  },
];

const WATERFALL_PRODUCTS = {
  'Olive oil': { sellPrice: 9.0, costToMake: 5.4, defaultRebate: 1.5 },
  Coffee: { sellPrice: 14.5, costToMake: 7.2, defaultRebate: 2.3 },
  'Canned soda': { sellPrice: 6.0, costToMake: 2.8, defaultRebate: 1.1 },
} as const;

type WaterfallProductKey = keyof typeof WATERFALL_PRODUCTS;

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  currentTheme,
  user,
  onNavigateTab,
  onOpenPricingModal,
  onOpenEnterpriseQuote,
  onStartCheckout,
}) => {
  const trialEligible = canClaimFreeTrial(user);
  const isPaidActive = hasActivePaidSubscription(user);

  // Interactive Conversion Tools state
  const [demoMode, setDemoMode] = useState<'recovery_calc' | 'margin_audit' | 'reslotter'>('recovery_calc');

  // Profit Recovery Calculator state
  const [annualPromoRev, setAnnualPromoRev] = useState<number>(1500000);
  const [annualPromoCount, setAnnualPromoCount] = useState<number>(28);
  const [activeSkuCount, setActiveSkuCount] = useState<number>(18);

  const estimatedLeakPct = Math.min(8.5, 2.4 + annualPromoCount * 0.08 + activeSkuCount * 0.05);
  const estimatedMarginLeakageAud = Math.round(annualPromoRev * (estimatedLeakPct / 100));
  const recoverableProfitAud = Math.round(estimatedMarginLeakageAud * 0.68);
  const protectedMarginLiftPts = Number((estimatedLeakPct * 0.68).toFixed(1));

  // Promotion Profit Checker state
  const [auditDiscount, setAuditDiscount] = useState<number>(30);
  const [auditScanRebate, setAuditScanRebate] = useState<number>(1.85);
  const [auditRrp] = useState<number>(8.5);
  const [auditCogs] = useState<number>(3.1);

  const promoShelfPrice = auditRrp * (1 - auditDiscount / 100);
  const retailExGst = promoShelfPrice / 1.1;
  const retailerTargetCost = retailExGst * 0.68;
  const netSupplierInvoice = Math.max(0, retailerTargetCost - auditScanRebate);
  const supplierUnitProfit = netSupplierInvoice - auditCogs;
  const supplierNetMarginPct =
    netSupplierInvoice > 0 ? (supplierUnitProfit / netSupplierInvoice) * 100 : 0;
  const isMarginHealthy = supplierNetMarginPct >= 25;

  const billingCycle = 'monthly' as 'monthly' | 'annual';
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Mockup H Waterfall state
  const [selectedWaterfallProduct, setSelectedWaterfallProduct] = useState<WaterfallProductKey>('Olive oil');
  const [interactiveRebate, setInteractiveRebate] = useState<number>(1.5);

  const activeWaterfall = WATERFALL_PRODUCTS[selectedWaterfallProduct];
  const basePrice = activeWaterfall.sellPrice;
  const costToMake = activeWaterfall.costToMake;
  const maxRebateForProduct = Number(Math.max(0.5, basePrice - costToMake - 0.2).toFixed(2));
  const clampedRebate = Math.min(interactiveRebate, maxRebateForProduct);
  const youKeep = Number(Math.max(0.2, basePrice - costToMake - clampedRebate).toFixed(2));

  const cogsPct = (costToMake / basePrice) * 100;
  const rebatePct = (clampedRebate / basePrice) * 100;
  const keepPct = Math.max(0, 100 - cogsPct - rebatePct);

  const handleSelectWaterfallProduct = (prod: WaterfallProductKey) => {
    setSelectedWaterfallProduct(prod);
    setInteractiveRebate(WATERFALL_PRODUCTS[prod].defaultRebate);
  };

  // Mockup G Interactive Quarter Grid ("Go on, plan a quarter")
  const [activeWeeksByLine, setActiveWeeksByLine] = useState<Record<string, number[]>>(() =>
    QUARTER_LINES.reduce<Record<string, number[]>>((acc, line) => {
      acc[line.name] = [...line.initialWeeks];
      return acc;
    }, {})
  );

  const handleToggleWeek = (productName: string, weekNum: number) => {
    setActiveWeeksByLine((prev) => {
      const current = prev[productName] || [];
      const exists = current.includes(weekNum);
      const next = exists
        ? current.filter((w) => w !== weekNum)
        : [...current, weekNum].sort((a, b) => a - b);
      return { ...prev, [productName]: next };
    });
  };

  // Dynamically compute Promotions count, Clashes count (< 2 empty weeks between promos), and colliding week sets
  const quarterStats = useMemo(() => {
    let totalPromos = 0;
    let totalClashes = 0;
    const clashingWeeksByLine: Record<string, Set<number>> = {};

    QUARTER_LINES.forEach((line) => {
      const sortedWeeks = [...(activeWeeksByLine[line.name] || [])].sort((a, b) => a - b);
      totalPromos += sortedWeeks.length;
      const clashes = new Set<number>();
      for (let i = 1; i < sortedWeeks.length; i++) {
        // Leaving at least 2 empty weeks between week A and week B requires weekB - weekA >= 3
        if (sortedWeeks[i] - sortedWeeks[i - 1] <= 2) {
          clashes.add(sortedWeeks[i]);
          totalClashes += 1;
        }
      }
      clashingWeeksByLine[line.name] = clashes;
    });

    return {
      totalPromos,
      totalClashes,
      clashingWeeksByLine,
    };
  }, [activeWeeksByLine]);

  const triggerCheckoutOrPricing = (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => {
    if (onStartCheckout) {
      onStartCheckout({ ...opts, excludesGst: false });
    } else {
      onOpenPricingModal();
    }
  };

  const FAQS = [
    {
      q: 'How is GST shown across RangeCraft plans and packages?',
      a: 'Every price displayed across subscriptions, top-up packs, and one-off advisory packages is a single GST-inclusive AUD price (inc. GST) with no hidden add-ons at checkout.',
    },
    {
      q: 'What does the 52-week auto-formulation engine do?',
      a: 'Once you add your SKUs, RangeCraft formulates an optimal 52-week promotional calendar that respects your custom hiatus spacing rules, avoids intra-brand cannibalisation, and protects your target net margin floor.',
    },
    {
      q: 'Are Custom Scheduling Rules configurable for our business?',
      a: 'Yes. You can configure hiatus week gaps, discount depth ceilings, and category spacing thresholds inside Custom Rules. RangeCraft flags potential scheduling conflicts and margin risks automatically.',
    },
    {
      q: 'How does billing work?',
      a: 'Plans are billed monthly in Australian dollars through PayPal. There is no lock-in: cancel any time and keep access until the end of the period you paid for.',
    },
    {
      q: 'Are Done-For-You Setup & Advisory packages separate from software plans?',
      a: 'Yes. Range Setup ($299 inc. GST), Schedule & Rule Audits ($450 inc. GST), and JBP Pitch Reviews ($899 inc. GST) are optional one-off services you can book individually.',
    },
  ];

  return (
    <div className="min-h-screen w-full transition-colors duration-200 pb-20 md:pb-0 bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)]">
      {/* ===================================================================== */}
      {/* 1. HERO SECTION: Mockup G ("Go on, plan a quarter")                    */}
      {/* ===================================================================== */}
      <section className="pt-6 sm:pt-10 pb-14 sm:pb-20 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-10 sm:space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <h1
            className="font-display text-4xl sm:text-5xl lg:text-[4rem] font-extrabold tracking-tight leading-[1.05] text-[var(--rc-ink-primary)]"
            style={{ textWrap: 'balance' }}
          >
            Go on, plan a quarter
          </h1>
          <p className="text-sm sm:text-base font-medium max-w-xl mx-auto text-[var(--rc-ink-muted)]">
            Tap a week to add or remove a promotion. Leave at least 2 weeks between them.
          </p>
        </div>

        {/* Big White Rounded Interactive Grid Card (Mockup G exact geometry) */}
        <div className="bg-[var(--rc-surface)] rounded-[2rem] border border-[var(--rc-border)] shadow-[0_24px_60px_-24px_rgba(30,19,72,0.14)] p-5 sm:p-8 space-y-6">
          {/* Dynamic Status Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 sm:gap-4">
            <div className="sm:col-span-1 bg-[var(--rc-accent-primary)] text-white rounded-2xl p-5 flex flex-col justify-between">
              <span className="text-xs font-semibold text-white/80">Promotions</span>
              <span className="font-display text-3xl sm:text-4xl font-extrabold mt-2 tabular-nums">
                {quarterStats.totalPromos}
              </span>
            </div>

            <div className="sm:col-span-1 bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] rounded-2xl p-5 flex flex-col justify-between">
              <span className="text-xs font-semibold opacity-85">Clashes</span>
              <span className="font-display text-3xl sm:text-4xl font-extrabold mt-2 tabular-nums">
                {quarterStats.totalClashes}
              </span>
            </div>

            <div
              className={`sm:col-span-2 rounded-2xl p-5 flex items-center transition-colors ${
                quarterStats.totalClashes > 0
                  ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                  : 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
              }`}
            >
              <span className="font-display text-sm sm:text-base font-bold leading-snug">
                {quarterStats.totalClashes > 0
                  ? 'Too close. Move the red ones.'
                  : 'Clean spacing. Every run has 2+ weeks clear.'}
              </span>
            </div>
          </div>

          {/* 13-Week Interactive Matrix */}
          <div className="overflow-x-auto pt-1">
            <div className="min-w-[660px] space-y-3">
              {QUARTER_LINES.map((line) => {
                const activeSet = new Set(activeWeeksByLine[line.name] || []);
                const clashingSet = quarterStats.clashingWeeksByLine[line.name] || new Set<number>();

                return (
                  <div key={line.name} className="grid grid-cols-14 items-center gap-2">
                    <div className="col-span-2 text-xs sm:text-sm font-bold truncate text-[var(--rc-ink-primary)] pr-2">
                      {line.name}
                    </div>
                    <div className="col-span-12 grid grid-cols-13 gap-1.5 sm:gap-2">
                      {Array.from({ length: 13 }, (_, idx) => idx + 1).map((weekNum) => {
                        const isActive = activeSet.has(weekNum);
                        const isClash = clashingSet.has(weekNum);

                        let cellStyle =
                          'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-border-subtle)]';
                        let label = String(weekNum);

                        if (isClash) {
                          cellStyle = 'bg-[#EF4444] text-white font-extrabold shadow-xs';
                          label = '!';
                        } else if (isActive) {
                          cellStyle = `${line.activeTileClass} font-bold`;
                          label = '%';
                        }

                        return (
                          <button
                            key={weekNum}
                            type="button"
                            onClick={() => handleToggleWeek(line.name, weekNum)}
                            className={`h-10 sm:h-11 rounded-xl text-xs font-bold tabular-nums flex items-center justify-center transition-colors cursor-pointer ${cellStyle}`}
                            title={`Week ${weekNum} (${line.name}): Tap to toggle promotion`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Centered Pill CTA */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              if (isPaidActive) {
                onNavigateTab('calendar');
              } else {
                triggerCheckoutOrPricing({
                  exportId: 'pro_planner',
                  itemName: 'Growth Plan',
                  priceAud: 149,
                  planType: 'pro_subscription',
                  billingCycle,
                  excludesGst: false,
                });
              }
            }}
            className="px-8 py-3.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Plan all 52 weeks</span>
          </button>
        </div>

        {/* Grocery Brand Split Card Row (Mockup G) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch pt-2">
          <div className="lg:col-span-6 rounded-[2rem] overflow-hidden border border-[var(--rc-border)] bg-[var(--rc-surface)] min-h-[260px]">
            <img
              src={supermarketProduceImg}
              alt="FMCG food and beverage product range"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="lg:col-span-6 rounded-[2rem] bg-[var(--rc-band-pink)] text-[var(--rc-band-pink-ink)] p-8 sm:p-11 flex flex-col justify-center space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              For food and grocery brands
            </h2>
            <p className="text-sm sm:text-base font-medium leading-relaxed opacity-90">
              RangeCraft keeps your promotion calendar and margins together, then exports them for your supermarket buyer.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigateTab('catalog')}
                className="px-6 py-3 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>Explore Range Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. LIME WATERFALL BAND: Mockup H ("See where every dollar goes")      */}
      {/* ===================================================================== */}
      <section
        id="how-it-works"
        className="w-full bg-[var(--rc-band-lime)] text-[var(--rc-band-lime-ink)] pt-16 sm:pt-20 pb-0"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 pb-16 sm:pb-20">
          <div className="max-w-3xl space-y-5">
            <h2
              className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]"
              style={{ textWrap: 'balance' }}
            >
              See where every dollar of a promotion goes
            </h2>

            <div className="flex flex-wrap gap-2.5">
              {(Object.keys(WATERFALL_PRODUCTS) as WaterfallProductKey[]).map((prod) => {
                const isSelected = selectedWaterfallProduct === prod;
                return (
                  <button
                    key={prod}
                    type="button"
                    onClick={() => handleSelectWaterfallProduct(prod)}
                    className={`px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#1C1F17] text-white dark:bg-[#ECF7A8] dark:text-[#1C1F17]'
                        : 'border border-[var(--rc-band-lime-ink)]/40 text-[var(--rc-band-lime-ink)] hover:bg-black/5'
                    }`}
                  >
                    {prod}
                  </button>
                );
              })}
            </div>
          </div>

          {/* White Waterfall Card (Mockup H exact layout) */}
          <div className="bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] rounded-[2rem] p-6 sm:p-9 shadow-sm space-y-7">
            <h3 className="font-display text-lg sm:text-xl font-bold tabular-nums">
              {selectedWaterfallProduct}: you sell it to the retailer for ${basePrice.toFixed(2)}
            </h3>

            {/* Proportional 3-Segment Horizontal Stacked Bar */}
            <div className="h-14 w-full rounded-2xl overflow-hidden flex bg-[var(--rc-surface-subtle)]">
              <div
                style={{ width: `${cogsPct}%` }}
                className="h-full bg-[var(--rc-bar-cogs)] transition-all duration-150"
                title={`Cost to make: $${costToMake.toFixed(2)}`}
              />
              <div
                style={{ width: `${rebatePct}%` }}
                className="h-full bg-[var(--rc-bar-rebate)] transition-all duration-150"
                title={`Scan rebate: $${clampedRebate.toFixed(2)}`}
              />
              <div
                style={{ width: `${keepPct}%` }}
                className="h-full bg-[var(--rc-bar-net)] transition-all duration-150"
                title={`You keep: $${youKeep.toFixed(2)}`}
              />
            </div>

            {/* 3 Color-Coded Breakdown Columns */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-1">
              <div>
                <div className="h-1 w-full rounded-full bg-[var(--rc-bar-cogs)] mb-2.5" />
                <span className="text-xs font-medium text-[var(--rc-ink-muted)] block">Cost to make</span>
                <span className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5 block tabular-nums">
                  ${costToMake.toFixed(2)}
                </span>
              </div>

              <div>
                <div className="h-1 w-full rounded-full bg-[var(--rc-bar-rebate)] mb-2.5" />
                <span className="text-xs font-medium text-[var(--rc-ink-muted)] block">Scan rebate</span>
                <span className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5 block tabular-nums">
                  ${clampedRebate.toFixed(2)}
                </span>
              </div>

              <div>
                <div className="h-1 w-full rounded-full bg-[var(--rc-bar-net)] mb-2.5" />
                <span className="text-xs font-medium text-[var(--rc-ink-muted)] block">You keep</span>
                <span className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5 block tabular-nums">
                  ${youKeep.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Slider Control */}
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Slide to change the rebate</span>
                <span className="font-mono text-[var(--rc-bar-rebate)] tabular-nums">
                  A${clampedRebate.toFixed(2)} / unit
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={maxRebateForProduct}
                step={0.1}
                value={clampedRebate}
                onChange={(e) => setInteractiveRebate(Number(e.target.value))}
                className="w-full rc-slider cursor-pointer"
              />
              <p className="text-[11px] text-[var(--rc-ink-dim)] pt-1">
                Example figures per unit. Leaves out freight and fixed fees.
              </p>
            </div>
          </div>
        </div>

        {/* Full-Bleed Product Photography Strip (Mockup H) */}
        <div className="w-full h-56 sm:h-72 overflow-hidden bg-[var(--rc-surface-subtle)]">
          <img
            src={heroRetailShowcaseImg}
            alt="Retail shelf range and grocery buyer presentation"
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. LINE UP THE WHOLE YEAR SPLIT SECTION (Mockup H)                    */}
      {/* ===================================================================== */}
      <section className="w-full bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] py-16 sm:py-20 border-b border-[var(--rc-border-subtle)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Then line up the whole year
            </h2>
            <p className="text-sm sm:text-base text-[var(--rc-ink-muted)] leading-relaxed max-w-md">
              Put each promotion on a 52-week calendar, catch clashes, and export a PDF or Excel pack for your buyer.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigateTab(user ? 'calendar' : 'catalog')}
                className="px-7 py-3 rounded-full bg-[#1C1F17] hover:bg-black dark:bg-[var(--rc-accent-primary)] dark:hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Start free
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-3xl overflow-hidden border border-[var(--rc-border)] shadow-sm">
              <img
                src={buyerMeetingImg}
                alt="Category buyer reviewing promotional calendar and margin pack"
                className="w-full h-64 sm:h-72 object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. PASTEL PRICING CARDS SECTION (Mockups G + H)                       */}
      {/* ===================================================================== */}
      <section id="pricing-section" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">
            Simple, transparent pricing
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--rc-ink-primary)]">
            Plans built for every stage of growth
          </h2>
        </div>

        {/* 4 Core Tiers (Mockup G pastel tiles + Mockup H highlighted Growth card) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {/* Free */}
          <div className="rounded-3xl bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] p-7 flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold block opacity-85">Free</span>
              <div className="font-display text-4xl font-extrabold mt-2 tabular-nums">$0</div>
              <p className="text-xs font-semibold mt-1 opacity-90">1 product</p>
              <p className="text-xs mt-4 opacity-85 leading-relaxed">
                Explore core calendar preview and single SKU promotional scheduling.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('catalog')}
              className="mt-6 w-full py-3 rounded-full bg-[var(--rc-tile-mint-ink)] text-white dark:bg-white dark:text-[#0B3D27] font-bold text-xs cursor-pointer transition-opacity hover:opacity-90"
            >
              Get Started Free
            </button>
          </div>

          {/* Starter */}
          <div className="rounded-3xl bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] p-7 flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold block opacity-85">Starter</span>
              <div className="font-display text-4xl font-extrabold mt-2 tabular-nums">$59</div>
              <p className="text-xs font-semibold mt-1 opacity-90">A month, 150 products</p>
              <p className="text-xs mt-4 opacity-85 leading-relaxed">
                Full 52-week promotional calendar and custom hiatus spacing rules.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                triggerCheckoutOrPricing({
                  exportId: 'starter_plan',
                  itemName: 'Starter Plan',
                  priceAud: 59,
                  planType: 'starter_subscription',
                  billingCycle,
                })
              }
              className="mt-6 w-full py-3 rounded-full bg-[var(--rc-tile-yellow-ink)] text-white dark:bg-white dark:text-[#4A3408] font-bold text-xs cursor-pointer transition-opacity hover:opacity-90"
            >
              Choose Starter
            </button>
          </div>

          {/* Growth (Dark Indigo Focal Card matching Mockup H) */}
          <div className="rounded-3xl bg-[var(--rc-accent-primary)] text-white p-7 flex flex-col justify-between shadow-md">
            <div>
              <span className="text-xs font-bold block text-white/80">Growth</span>
              <div className="font-display text-4xl font-extrabold mt-2 tabular-nums">$149</div>
              <p className="text-xs font-semibold mt-1 text-white/85">A month, 1,000 products</p>
              <p className="text-xs mt-4 text-white/80 leading-relaxed">
                Unlimited scenario formulation, scan rebate audits, and buyer JBP export decks.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                triggerCheckoutOrPricing({
                  exportId: 'pro_planner',
                  itemName: 'Growth Plan',
                  priceAud: 149,
                  planType: 'pro_subscription',
                  billingCycle,
                })
              }
              className="mt-6 w-full py-3 rounded-full bg-white text-[#1E1348] hover:bg-[#F4EEFF] font-bold text-xs cursor-pointer transition-colors"
            >
              Choose Growth
            </button>
          </div>

          {/* Enterprise */}
          <div className="rounded-3xl bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] border border-[var(--rc-border)] p-7 flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold block text-[var(--rc-ink-muted)]">Enterprise</span>
              <div className="font-display text-4xl font-extrabold mt-2">Ask</div>
              <p className="text-xs font-semibold mt-1 text-[var(--rc-ink-muted)]">5,000 products</p>
              <p className="text-xs mt-4 text-[var(--rc-ink-muted)] leading-relaxed">
                Custom retail channel ERP integrations, dedicated account manager, and multi-tenant governance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (onOpenEnterpriseQuote) onOpenEnterpriseQuote();
                else onOpenPricingModal();
              }}
              className="mt-6 w-full py-3 rounded-full bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] border border-[var(--rc-border)] text-[var(--rc-ink-primary)] font-bold text-xs cursor-pointer transition-colors"
            >
              Contact Enterprise
            </button>
          </div>
        </div>

        <div className="text-center text-xs font-medium text-[var(--rc-ink-muted)]">
          All prices include GST. Billed monthly via PayPal.
        </div>

        {/* Preserved Scenario Credits & Done-For-You Services Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4">
          <div className="lg:col-span-5 rounded-3xl bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--rc-accent-primary)]">
                  Scenario Top-Up Pack
                </span>
                <span className="font-display text-xl font-extrabold tabular-nums">
                  ${AI_TOPUP_PACK.priceAud} inc. GST
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-[var(--rc-ink-primary)]">
                {AI_TOPUP_PACK.name}
              </h3>
              <p className="text-xs text-[var(--rc-ink-muted)] leading-relaxed">
                {AI_TOPUP_PACK.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                triggerCheckoutOrPricing({
                  exportId: AI_TOPUP_PACK.id,
                  itemName: AI_TOPUP_PACK.name,
                  priceAud: AI_TOPUP_PACK.priceAud,
                  planType: 'ai_topup',
                })
              }
              className="w-full py-2.5 px-5 rounded-full bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] border border-[var(--rc-border)] text-[var(--rc-ink-primary)] font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
              <span>Add +50 Scenario Credits</span>
            </button>
          </div>

          <div className="lg:col-span-7 rounded-3xl bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--rc-accent-primary)]">
                  Done-For-You Services
                </span>
                <h3 className="font-display text-lg font-bold text-[var(--rc-ink-primary)]">
                  Commercial Range &amp; JBP Advisory Packages
                </h3>
              </div>
              <ShieldCheck className="w-5 h-5 text-[var(--rc-bar-net)] shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ONE_OFF_SERVICES.map((svc) => (
                <div
                  key={svc.id}
                  className="p-4 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="font-display text-lg font-extrabold tabular-nums text-[var(--rc-ink-primary)]">
                      ${svc.priceAud}
                      <span className="text-[11px] font-medium text-[var(--rc-ink-dim)] ml-1">inc. GST</span>
                    </div>
                    <div className="text-xs font-bold text-[var(--rc-ink-primary)] mt-1 leading-snug">
                      {svc.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCheckoutOrPricing({
                        exportId: svc.id,
                        itemName: svc.title,
                        priceAud: svc.priceAud,
                        planType: 'one_off_service',
                      })
                    }
                    className="w-full py-2 px-3 rounded-full bg-[var(--rc-surface)] hover:bg-[var(--rc-accent-primary)] hover:text-white border border-[var(--rc-border)] text-[var(--rc-ink-primary)] font-bold text-[11px] transition-colors cursor-pointer"
                  >
                    Book Package
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. WHY NOT EXCEL COMPARISON                                           */}
      {/* ===================================================================== */}
      <section id="why-rangecraft" className="py-14 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">
            Built for grocery commercial teams
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--rc-ink-primary)]">
            Why RangeCraft replaces fragile spreadsheets
          </h2>
        </div>

        <div className="rounded-[2rem] border border-[var(--rc-border)] bg-[var(--rc-surface)] overflow-hidden shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 border-b border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
            <div className="md:col-span-4">Commercial Workflow</div>
            <div className="md:col-span-4 hidden md:block">Legacy Excel Workbooks</div>
            <div className="md:col-span-4 hidden md:block text-[var(--rc-accent-primary)]">RangeCraft OS</div>
          </div>
          <div className="divide-y divide-[var(--rc-border-subtle)]">
            {EXCEL_COMPARISON.map((row) => (
              <div key={row.capability} className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-6 py-4 items-center text-xs sm:text-sm">
                <div className="md:col-span-4 font-bold text-[var(--rc-ink-primary)]">{row.capability}</div>
                <div className="md:col-span-4 flex items-center gap-2 text-[var(--rc-ink-muted)]">
                  <X className="w-4 h-4 text-[var(--rc-bar-discount)] shrink-0" />
                  <span>{row.excel}</span>
                </div>
                <div className="md:col-span-4 flex items-center gap-2 font-semibold text-[var(--rc-ink-primary)]">
                  <CheckCircle2 className="w-4 h-4 text-[var(--rc-bar-net)] shrink-0" />
                  <span>{row.rangecraft}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 6. INTERACTIVE PROFIT RECOVERY & PROMOTION CHECKER                    */}
      {/* ===================================================================== */}
      <section id="roi-demonstrator-section" className="py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">
              Commercial Profit Tools
            </p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-[var(--rc-ink-primary)]">
              Find Margin Leaks Before Approval
            </h2>
          </div>

          <div className="inline-flex p-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] self-start md:self-auto overflow-x-auto max-w-full">
            {[
              { id: 'recovery_calc', label: 'Profit Recovery Calculator' },
              { id: 'margin_audit', label: 'Promotion Profit Checker' },
              { id: 'reslotter', label: '1-Click Promo Reslotter' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDemoMode(tab.id as any)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  demoMode === tab.id
                    ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {demoMode === 'recovery_calc' && (
          <div className="rounded-[2rem] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 shadow-sm">
            <div className="lg:col-span-6 space-y-5">
              <div>
                <h3 className="font-display text-xl font-bold text-[var(--rc-ink-primary)]">
                  How Much Profit Are You Losing Today?
                </h3>
                <p className="text-sm mt-1 text-[var(--rc-ink-muted)]">
                  Adjust your promotional run rate to estimate annual margin leakage from over-discounting and rebate clashes.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-[var(--rc-ink-muted)]">Annual Promotional Revenue</span>
                    <span className="font-mono text-[var(--rc-accent-primary)] tabular-nums font-bold">
                      A${annualPromoRev.toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={250000}
                    max={10000000}
                    step={250000}
                    value={annualPromoRev}
                    onChange={(e) => setAnnualPromoRev(Number(e.target.value))}
                    className="w-full rc-slider cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-[var(--rc-ink-muted)]">Promotions Per Year</span>
                    <span className="font-mono text-[var(--rc-accent-primary)] tabular-nums font-bold">
                      {annualPromoCount} slots
                    </span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={52}
                    step={2}
                    value={annualPromoCount}
                    onChange={(e) => setAnnualPromoCount(Number(e.target.value))}
                    className="w-full rc-slider cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-[var(--rc-ink-muted)]">Active SKUs</span>
                    <span className="font-mono text-[var(--rc-accent-primary)] tabular-nums font-bold">
                      {activeSkuCount} SKUs
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={80}
                    step={1}
                    value={activeSkuCount}
                    onChange={(e) => setActiveSkuCount(Number(e.target.value))}
                    className="w-full rc-slider cursor-pointer"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab(user ? 'dashboard' : 'catalog')}
                className="px-6 py-3 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <span>Open Profit Recovery Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 content-center">
              <div className="p-5 rounded-2xl bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]">
                <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                  Estimated Margin Leakage
                </span>
                <p className="font-display text-3xl font-extrabold mt-1 tabular-nums">
                  A${estimatedMarginLeakageAud.toLocaleString()}
                </p>
                <p className="text-xs mt-1 opacity-85">
                  ~{estimatedLeakPct.toFixed(1)}% lost to unvalidated promo depth
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]">
                <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                  Recoverable Profit / Year
                </span>
                <p className="font-display text-3xl font-extrabold mt-1 tabular-nums">
                  +A${recoverableProfitAud.toLocaleString()}
                </p>
                <p className="text-xs mt-1 opacity-85">
                  +{protectedMarginLiftPts}% net margin improvement
                </p>
              </div>

              <div className="sm:col-span-2 p-4 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] flex items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                    Projected ROI on Growth Plan
                  </span>
                  <p className="text-sm font-bold mt-0.5 text-[var(--rc-ink-primary)] tabular-nums">
                    {Math.round(recoverableProfitAud / (149 * 12))}x annual return on Growth plan
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] text-xs font-bold">
                  <Zap className="w-3 h-3" />
                  <span>inc. GST</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {demoMode === 'margin_audit' && (
          <div className="rounded-[2rem] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 shadow-sm">
            <div className="lg:col-span-6 space-y-5">
              <div>
                <h3 className="font-display text-xl font-bold text-[var(--rc-ink-primary)]">
                  Will This Promotion Make Money?
                </h3>
                <p className="text-sm mt-1 text-[var(--rc-ink-muted)]">
                  Interactive Margin Calculator (RRP $8.50 · COGS $3.10 baseline). Test discount depth and scan rebate funding live.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-[var(--rc-ink-muted)]">Promotional Discount Depth</span>
                    <span className="font-mono text-[var(--rc-accent-primary)] tabular-nums font-bold">
                      {auditDiscount}% Off
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    step={5}
                    value={auditDiscount}
                    onChange={(e) => setAuditDiscount(Number(e.target.value))}
                    className="w-full rc-slider cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className="text-[var(--rc-ink-muted)]">Funded Scan Rebate / Unit</span>
                    <span className="font-mono text-[var(--rc-bar-net)] tabular-nums font-bold">
                      A${auditScanRebate.toFixed(2)} / unit
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3.5}
                    step={0.15}
                    value={auditScanRebate}
                    onChange={(e) => setAuditScanRebate(Number(e.target.value))}
                    className="w-full rc-slider cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab('promotion-builder')}
                  className="px-6 py-3 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Open Promotion Builder
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 gap-4 content-center">
              <div className="p-4 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)]">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                  Promo Shelf Price
                </p>
                <p className="font-display text-2xl font-extrabold mt-1 tabular-nums text-[var(--rc-ink-primary)]">
                  A${promoShelfPrice.toFixed(2)}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)]">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                  Net Take-Home / Unit
                </p>
                <p className="font-display text-2xl font-extrabold mt-1 tabular-nums text-[var(--rc-ink-primary)]">
                  A${netSupplierInvoice.toFixed(2)}
                </p>
              </div>

              <div
                className={`col-span-2 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isMarginHealthy
                    ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                    : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                    {isMarginHealthy ? 'PROMOTION APPROVED · MARGIN SAFE' : 'BELOW 25% MARGIN FLOOR'}
                  </p>
                  <p className="font-display text-2xl font-extrabold mt-0.5 tabular-nums">
                    {supplierNetMarginPct.toFixed(1)}% Net Margin ({supplierUnitProfit >= 0 ? '+' : ''}A${supplierUnitProfit.toFixed(2)}/u)
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {demoMode === 'reslotter' && (
          <PromoReslotterSandbox
            currentTheme={currentTheme}
            userProfile={user}
            onOpenPricingModal={onOpenPricingModal}
            onNavigateTab={onNavigateTab}
          />
        )}
      </section>

      {/* ===================================================================== */}
      {/* 7. FAQ SECTION                                                        */}
      {/* ===================================================================== */}
      <section id="faq-section" className="py-16 px-4 sm:px-6 lg:px-8 bg-[var(--rc-canvas)]">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">FAQ</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--rc-ink-primary)]">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={faq.q}
                  className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm sm:text-base cursor-pointer text-[var(--rc-ink-primary)]"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--rc-ink-dim)] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-[var(--rc-accent-primary)]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 pt-2 text-sm border-t border-[var(--rc-border-subtle)] text-[var(--rc-ink-muted)]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
