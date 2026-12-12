import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  DollarSign,
  FileText,
  Layers,
  Play,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  TrendingUp,
  UserCheck,
  Wallet,
  X,
  Zap,
  AlertTriangle,
  ScanBarcode,
} from 'lucide-react';
import { AppTab, CheckoutPlanType, StrategyKPIs, ThemeMode, UserProfile } from '../types';
import { PromoReslotterSandbox } from './PromoReslotterSandbox';
import { AI_TOPUP_PACK, PRICING_PLANS } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import { canClaimFreeTrial, hasActivePaidSubscription } from '../utils/entitlements';

import supermarketProduceImg from '../assets/images/supermarket_produce_aisle_1795331011651.jpg';
import warehousePalletImg from '../assets/images/warehouse_pallet_dispatch_1795331011441.jpg';
import heroRetailShowcaseImg from '../assets/images/hero_retail_showcase_1795833146177.jpg';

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

type RoleKey = 'sellers' | 'buyers' | 'distributors';

const GENERIC_CHANNELS = [
  { name: 'National Supermarkets', tag: 'Grocery Chains' },
  { name: 'Metro Grocery', tag: 'Urban Convenience' },
  { name: 'Independent Grocers', tag: 'Wholesale Network' },
  { name: 'Warehouse Clubs', tag: 'Bulk & Club' },
  { name: 'Online Marketplaces', tag: 'Digital Retail' },
];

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

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  kpis,
  currentTheme,
  user,
  onNavigateTab,
  onOpenPricingModal,
  onOpenEnterpriseQuote,
  onOpenAuthModal,
  onStartCheckout,
}) => {
  const isLight = currentTheme.includes('light');
  const trialEligible = canClaimFreeTrial(user);
  const isPaidActive = hasActivePaidSubscription(user);
  const visiblePricingPlans = PRICING_PLANS.filter(
    (p) => (trialEligible && !isPaidActive) || p.id !== 'free_trial'
  );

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

  const [selectedRole, setSelectedRole] = useState<RoleKey>('sellers');
  const billingCycle = 'monthly' as 'monthly' | 'annual';
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Interactive quarter preview grid simulation state
  const [quarterGrid, setQuarterGrid] = useState<Record<string, Array<{ week: number; type: 'normal' | 'promo' | 'clash'; label: string }>>>({
    'Olive oil': [
      { week: 1, type: 'normal', label: '1' },
      { week: 2, type: 'promo', label: '%' },
      { week: 3, type: 'normal', label: '3' },
      { week: 4, type: 'normal', label: '4' },
      { week: 5, type: 'normal', label: '5' },
      { week: 6, type: 'promo', label: '%' },
      { week: 7, type: 'normal', label: '7' },
      { week: 8, type: 'normal', label: '8' },
      { week: 9, type: 'normal', label: '9' },
      { week: 10, type: 'normal', label: '10' },
      { week: 11, type: 'promo', label: '%' },
      { week: 12, type: 'normal', label: '12' },
      { week: 13, type: 'normal', label: '13' },
    ],
    'Coffee': [
      { week: 1, type: 'normal', label: '1' },
      { week: 2, type: 'normal', label: '2' },
      { week: 3, type: 'normal', label: '3' },
      { week: 4, type: 'promo', label: '%' },
      { week: 5, type: 'normal', label: '5' },
      { week: 6, type: 'normal', label: '6' },
      { week: 7, type: 'normal', label: '7' },
      { week: 8, type: 'normal', label: '8' },
      { week: 9, type: 'promo', label: '%' },
      { week: 10, type: 'normal', label: '10' },
      { week: 11, type: 'normal', label: '11' },
      { week: 12, type: 'normal', label: '12' },
      { week: 13, type: 'normal', label: '13' },
    ],
    'Soda': [
      { week: 1, type: 'normal', label: '1' },
      { week: 2, type: 'normal', label: '2' },
      { week: 3, type: 'promo', label: '%' },
      { week: 4, type: 'normal', label: '4' },
      { week: 5, type: 'clash', label: '!' },
      { week: 6, type: 'normal', label: '6' },
      { week: 7, type: 'normal', label: '7' },
      { week: 8, type: 'normal', label: '8' },
      { week: 9, type: 'normal', label: '9' },
      { week: 10, type: 'normal', label: '10' },
      { week: 11, type: 'normal', label: '11' },
      { week: 12, type: 'normal', label: '12' },
      { week: 13, type: 'normal', label: '13' },
    ],
    'Tonic': [
      { week: 1, type: 'normal', label: '1' },
      { week: 2, type: 'normal', label: '2' },
      { week: 3, type: 'normal', label: '3' },
      { week: 4, type: 'normal', label: '4' },
      { week: 5, type: 'normal', label: '5' },
      { week: 6, type: 'normal', label: '6' },
      { week: 7, type: 'promo', label: '%' },
      { week: 8, type: 'normal', label: '8' },
      { week: 9, type: 'normal', label: '9' },
      { week: 10, type: 'normal', label: '10' },
      { week: 11, type: 'normal', label: '11' },
      { week: 12, type: 'promo', label: '%' },
      { week: 13, type: 'normal', label: '13' },
    ],
  });

  const handleToggleWeek = (productName: string, weekNum: number) => {
    setQuarterGrid((prev) => {
      const updated = { ...prev };
      updated[productName] = updated[productName].map((w) => {
        if (w.week === weekNum) {
          const nextType = w.type === 'normal' ? 'promo' : w.type === 'promo' ? 'clash' : 'normal';
          const nextLabel = nextType === 'normal' ? String(weekNum) : nextType === 'promo' ? '%' : '!';
          return { ...w, type: nextType, label: nextLabel };
        }
        return w;
      });
      return updated;
    });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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

  const ROLE_CONTENT: Record<
    RoleKey,
    {
      label: string;
      eyebrow: string;
      metricTitle: string;
      metricSubtitle: string;
      metricValue: string;
      image: string;
      imageAlt: string;
      cards: {
        icon: React.ComponentType<{ className?: string }>;
        title: string;
        desc: string;
        stat: string;
      }[];
    }
  > = {
    sellers: {
      label: 'Suppliers & Brands',
      eyebrow: 'BRAND OWNERS & CATEGORY MANAGERS',
      metricTitle: 'Protect Dead-Net Take-Home on Every Deal',
      metricSubtitle:
        'Validate scan rebates, off-invoice discounts, and custom hiatus spacing before submitting a single slot.',
      metricValue: '$2.18 / unit net',
      image: supermarketProduceImg,
      imageAlt: 'Retail supermarket aisle merchandising display',
      cards: [
        {
          icon: ShieldCheck,
          title: 'Custom Scheduling Rules',
          desc: 'Enforce hiatus spacing between competing flavours and banners automatically.',
          stat: 'W5 Core -> W10 Variant · Clear',
        },
        {
          icon: Layers,
          title: 'Landed Cost & Case Math',
          desc: 'Track freight, carton breaks, and list margins across your entire SKU range.',
          stat: 'COGS $18.40 · List $31.20 · 41% GM',
        },
        {
          icon: BarChart3,
          title: 'Scan Rebate Audit',
          desc: 'Model checkout scan funding alongside active periods before deductions land.',
          stat: '$14,820 Budgeted · Verified',
        },
        {
          icon: FileText,
          title: 'Buyer-Ready JBP Packs',
          desc: 'Export full-year schedules and margin waterfalls to PDF & Excel in seconds.',
          stat: 'PDF + Excel · Ready',
        },
      ],
    },
    buyers: {
      label: 'Buyers & Stores',
      eyebrow: 'RETAIL BUYERS & INDEPENDENT GROUPS',
      metricTitle: 'Verify Store Gross Margin & Carton Breaks',
      metricSubtitle:
        'Evaluate supplier co-funded deals, carton volume discounts, and store breakeven thresholds side by side.',
      metricValue: '34.8% Store GM',
      image: heroRetailShowcaseImg,
      imageAlt: 'Grocery promotional shelf display and store buyer showcase',
      cards: [
        {
          icon: ShoppingCart,
          title: 'Tiered Carton Pricing',
          desc: 'Compare 5+ and 10+ carton volume breaks against expected weekly store sell-through.',
          stat: '10+ Cartons · -10% Wholesale Cost',
        },
        {
          icon: SlidersHorizontal,
          title: 'Store Breakeven Check',
          desc: 'Know exactly how many units clear handling overheads and hit category margin targets.',
          stat: '142 Units / Store · Target W3',
        },
        {
          icon: Calendar,
          title: 'Pre-Booked Promo Windows',
          desc: 'Lock seasonal supplier-funded specials cleanly across quarterly merchandising plans.',
          stat: 'Q2 + Q3 Windows · Co-Funded',
        },
        {
          icon: DollarSign,
          title: '30-Day Trade Settlement',
          desc: 'Align working capital forecasts with net invoice settlement windows.',
          stat: 'Net 30 Days · Reconciled',
        },
      ],
    },
    distributors: {
      label: 'Distributors & Reps',
      eyebrow: 'DISTRIBUTORS & FIELD SALES TEAMS',
      metricTitle: 'Track Territory Volume & Rebate Milestones',
      metricSubtitle:
        'Unify channel trading terms, dispatch schedules, and quarterly bonus targets in one workspace.',
      metricValue: '6.5% Tier-2 Rate',
      image: warehousePalletImg,
      imageAlt: 'Distribution warehouse pallet dispatch',
      cards: [
        {
          icon: Wallet,
          title: 'Rebate Tier Tracking',
          desc: 'Monitor territory carton volume toward quarterly distributor bonus thresholds.',
          stat: '84% to Tier-3 Unlock',
        },
        {
          icon: Building2,
          title: 'Channel Terms Matrix',
          desc: 'Keep buyer contacts, trading terms, and review dates organised by retail channel.',
          stat: '5 Retail Channels · Active',
        },
        {
          icon: ShoppingCart,
          title: 'Wholesale PO Pipeline',
          desc: 'Track incoming store carton orders from confirmation through dispatch.',
          stat: '98.4% On-Time Dispatch',
        },
        {
          icon: TrendingUp,
          title: 'Standardized Sell Sheets',
          desc: 'Share barcode specs, carton dimensions, and promo windows with retail buyers.',
          stat: 'GS1 + Pallet Specs · Ready',
        },
      ],
    },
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

  // Pastel page background matching mockup aesthetic (soft lavender #F5F3FF or dark #090D16)
  const pageBg = isLight ? 'bg-[#F5F3FF] text-[#1E1B4B]' : 'bg-[#090D16] text-slate-100';
  const cardBg = isLight
    ? 'bg-[#FFFFFF] border-[#E2E8F0] shadow-sm'
    : 'bg-[#111726] border-slate-800';
  const subText = isLight ? 'text-slate-600' : 'text-slate-400';
  const headingText = isLight ? 'text-[#1E1B4B]' : 'text-slate-50';
  const activeRoleData = ROLE_CONTENT[selectedRole];

  return (
    <div className={`min-h-screen w-full transition-colors duration-200 pb-20 md:pb-0 ${pageBg}`}>

      {/* ===================================================================== */}
      {/* 1. HERO SECTION: "Go on, plan a quarter" with interactive grid (Mockup G style) */}
      {/* ===================================================================== */}
      <section className="pt-8 sm:pt-12 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <h1
            className={`text-4xl sm:text-5xl lg:text-[4rem] font-black tracking-tight leading-[1.08] ${headingText}`}
            style={{ textWrap: 'balance' }}
          >
            Go on, plan a quarter
          </h1>
          <p className={`text-base sm:text-lg font-medium max-w-xl mx-auto ${subText}`}>
            Tap a week to add or remove a promotion. Leave at least 2 weeks between them.
          </p>
        </div>

        {/* Big White Rounded Interactive Grid Card (Mockup G) */}
        <div className="bg-white dark:bg-[#111726] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-xl p-6 sm:p-8 space-y-6">
          {/* Top Metric Counter Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#2B1B72] text-white rounded-2xl p-5 flex flex-col justify-between shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-purple-200">Promotions</span>
              <span className="text-4xl font-black font-mono mt-2">9</span>
            </div>
            <div className="bg-[#FFA3A3] text-slate-900 rounded-2xl p-5 flex flex-col justify-between shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-900/80">Clashes</span>
              <span className="text-4xl font-black font-mono mt-2">1</span>
            </div>
            <div className="bg-[#FFF3B0] text-slate-900 rounded-2xl p-5 flex flex-col justify-between shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-900/80">Rule Notice</span>
              <span className="text-sm font-bold mt-2">Too close. Move the red ones.</span>
            </div>
          </div>

          {/* 13-Week Quarter Interactive Grid */}
          <div className="overflow-x-auto pt-2">
            <div className="min-w-[640px] space-y-3">
              {Object.entries(quarterGrid).map(([productName, weeks]: [string, Array<{ week: number; type: 'normal' | 'promo' | 'clash'; label: string }>]) => (
                <div key={productName} className="grid grid-cols-14 items-center gap-2">
                  <div className={`col-span-2 text-xs font-bold truncate ${headingText}`}>
                    {productName}
                  </div>
                  <div className="col-span-12 grid grid-cols-13 gap-1.5">
                    {weeks.map((w) => {
                      let cellStyle = 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200';
                      if (w.type === 'promo') {
                        cellStyle = 'bg-[#A7F3D0] dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 font-bold border border-emerald-300 shadow-xs';
                      } else if (w.type === 'clash') {
                        cellStyle = 'bg-[#EF4444] text-white font-extrabold shadow-sm animate-pulse';
                      }
                      return (
                        <button
                          key={w.week}
                          type="button"
                          onClick={() => handleToggleWeek(productName, w.week)}
                          className={`h-10 rounded-xl font-mono text-xs font-bold flex items-center justify-center transition-all cursor-pointer ${cellStyle}`}
                          title={`Week ${w.week} (${productName}): Tap to cycle status`}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Plan all 52 weeks button */}
          <div className="pt-4 flex justify-center">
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
              className="px-8 py-4 rounded-2xl bg-[#2B1B72] hover:bg-[#1E1145] text-white font-bold text-sm shadow-md transition-colors inline-flex items-center gap-2.5 cursor-pointer"
            >
              <span>Plan all 52 weeks</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split Card Showcase (Mockup G bottom layout) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 rounded-[2rem] overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-lg bg-slate-900 min-h-[280px] relative">
            <img
              src={supermarketProduceImg}
              alt="FMCG product range and packaging showcase"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
            <div className="absolute bottom-6 left-6 right-6 text-white flex items-center justify-between">
              <span className="px-3 py-1 rounded-lg bg-emerald-500 text-xs font-bold uppercase tracking-wider">
                Audited &amp; Buyer-Ready
              </span>
              <span className="text-xs font-mono">Australian Grocery Standard</span>
            </div>
          </div>

          {/* Soft Pink Card: "For food and grocery brands" */}
          <div className="lg:col-span-6 rounded-[2rem] bg-[#FFC2D1] text-[#1E1B4B] p-8 sm:p-10 flex flex-col justify-between shadow-lg">
            <div className="space-y-4">
              <span className="inline-block px-3 py-1 rounded-lg bg-white/60 text-xs font-black uppercase tracking-wider">
                FMCG SPECIALIST
              </span>
              <h3 className="text-3xl sm:text-4xl font-black tracking-tight leading-snug">
                For food and grocery brands
              </h3>
              <p className="text-sm sm:text-base font-medium leading-relaxed opacity-90">
                RangeCraft keeps your promotion calendar and margins together, then exports them for your supermarket buyer.
              </p>
            </div>
            <div className="pt-6">
              <button
                type="button"
                onClick={() => onNavigateTab('catalog')}
                className="px-6 py-3.5 rounded-xl bg-[#1E1B4B] hover:bg-black text-white font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <span>Explore Range Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. PASTEL PRICING CARDS SECTION (Mockup G bottom style)               */}
      {/* ===================================================================== */}
      <section id="pricing-section" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            SIMPLE, TRANSPARENT PRICING
          </p>
          <h2 className={`text-3xl sm:text-4xl font-black tracking-tight ${headingText}`}>
            Plans Built for Every Stage of Growth
          </h2>
        </div>

        {/* 4 Pastel Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {/* Free / Trial */}
          <div className="rounded-[2rem] bg-[#C1FFD7] text-[#064E3B] p-7 flex flex-col justify-between shadow-md border border-emerald-300">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/70 px-2.5 py-1 rounded-md">
                Free
              </span>
              <div className="text-4xl font-black font-mono mt-4">$0</div>
              <p className="text-xs font-semibold mt-1">1 product</p>
              <p className="text-xs mt-4 opacity-90 leading-relaxed">
                Explore core calendar preview and single SKU promotional scheduling.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('catalog')}
              className="mt-6 w-full py-3 rounded-xl bg-[#064E3B] hover:bg-emerald-900 text-white font-bold text-xs cursor-pointer"
            >
              Get Started Free
            </button>
          </div>

          {/* Starter */}
          <div className="rounded-[2rem] bg-[#FEF08A] text-[#713F12] p-7 flex flex-col justify-between shadow-md border border-amber-300">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/70 px-2.5 py-1 rounded-md">
                Starter
              </span>
              <div className="text-4xl font-black font-mono mt-4">$59</div>
              <p className="text-xs font-semibold mt-1">a month, 150 products</p>
              <p className="text-xs mt-4 opacity-90 leading-relaxed">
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
              className="mt-6 w-full py-3 rounded-xl bg-[#713F12] hover:bg-yellow-950 text-white font-bold text-xs cursor-pointer"
            >
              Choose Starter
            </button>
          </div>

          {/* Growth */}
          <div className="rounded-[2rem] bg-[#FED7AA] text-[#7C2D12] p-7 flex flex-col justify-between shadow-md border border-orange-300 ring-2 ring-orange-500">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/70 px-2.5 py-1 rounded-md">
                Growth · Most Popular
              </span>
              <div className="text-4xl font-black font-mono mt-4">$149</div>
              <p className="text-xs font-semibold mt-1">a month, 1,000 products</p>
              <p className="text-xs mt-4 opacity-90 leading-relaxed">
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
              className="mt-6 w-full py-3 rounded-xl bg-[#7C2D12] hover:bg-orange-950 text-white font-bold text-xs cursor-pointer"
            >
              Choose Growth
            </button>
          </div>

          {/* Enterprise */}
          <div className={`rounded-[2rem] p-7 flex flex-col justify-between shadow-md border ${cardBg}`}>
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider bg-slate-200 dark:bg-slate-800 px-2.5 py-1 rounded-md text-slate-700 dark:text-slate-300">
                Enterprise
              </span>
              <div className={`text-4xl font-black font-mono mt-4 ${headingText}`}>Ask</div>
              <p className={`text-xs font-semibold mt-1 ${subText}`}>5,000 products</p>
              <p className={`text-xs mt-4 leading-relaxed ${subText}`}>
                Custom retail channel ERP integrations, dedicated account manager, and multi-tenant governance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (onOpenEnterpriseQuote) onOpenEnterpriseQuote();
                else onOpenPricingModal();
              }}
              className={`mt-6 w-full py-3 rounded-xl font-bold text-xs cursor-pointer ${
                isLight ? 'bg-[#1E1B4B] text-white hover:bg-black' : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
            >
              Contact Enterprise
            </button>
          </div>
        </div>

        <div className="text-center text-xs font-semibold text-slate-500 pt-2">
          All prices include GST. Billed monthly via PayPal.
        </div>

        {/* Optional Add-On Packages */}
        <div className={`rounded-[2rem] border p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 ${cardBg}`}>
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-[#2563EB]">
              OPTIONAL SCENARIO CREDITS
            </p>
            <h3 className={`text-xl font-bold mt-1 ${headingText}`}>
              {AI_TOPUP_PACK.name} · A${AI_TOPUP_PACK.priceAud} inc. GST
            </h3>
            <p className={`text-sm mt-1 ${subText}`}>
              Add 50 non-expiring automated scenario formulation runs anytime without changing your plan.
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
            className="px-6 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            Add +50 Runs (A${AI_TOPUP_PACK.priceAud} inc. GST)
          </button>
        </div>

        {/* Done-For-You Advisory Packages */}
        <div className="pt-8 space-y-6">
          <div className="text-center max-w-xl mx-auto space-y-1.5">
            <p className="text-xs font-black uppercase tracking-wider text-[#2563EB]">
              DONE-FOR-YOU SETUP &amp; ADVISORY
            </p>
            <h3 className={`text-2xl font-bold ${headingText}`}>Professional Commercial Services</h3>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {ONE_OFF_SERVICES.map((srv, idx) => (
              <div key={srv.id} className={`rounded-[2rem] border p-7 flex flex-col justify-between ${cardBg}`}>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                      {srv.stepBadge}
                    </span>
                    <span className={`text-xs ${subText}`}>{srv.turnaround}</span>
                  </div>
                  <h4 className={`text-lg font-bold ${headingText}`}>{srv.title}</h4>
                  <div className="my-3 flex items-baseline gap-1.5">
                    <span className={`text-2xl font-black font-mono tabular-nums ${headingText}`}>
                      ${srv.priceAud}
                    </span>
                    <span className={`text-xs ${subText}`}>inc. GST</span>
                  </div>
                  <p className={`text-xs leading-relaxed mb-4 ${subText}`}>{srv.description}</p>
                  <ul className={`space-y-2 text-xs mb-6 ${subText}`}>
                    {srv.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    triggerCheckoutOrPricing({
                      exportId: srv.id,
                      itemName: srv.title,
                      priceAud: srv.priceAud,
                      planType: 'one_off_service',
                    })
                  }
                  className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                >
                  Book Package {idx + 1} (${srv.priceAud} inc. GST)
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. INTERACTIVE PROFIT RECOVERY & PROMOTION CHECKER                    */}
      {/* ===================================================================== */}
      <section id="roi-demonstrator-section" className="py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-black uppercase tracking-wider text-[#2563EB]">
              COMMERCIAL PROFIT TOOLS
            </p>
            <h2 className={`text-3xl font-black tracking-tight ${headingText}`}>
              Find Margin Leaks Before Approval
            </h2>
          </div>

          <div
            className={`inline-flex p-1 rounded-2xl border self-start md:self-auto overflow-x-auto max-w-full ${
              isLight ? 'bg-white border-[#E2E8F0]' : 'bg-slate-900 border-slate-800'
            }`}
          >
            {[
              { id: 'recovery_calc', label: 'Profit Recovery Calculator' },
              { id: 'margin_audit', label: 'Promotion Profit Checker' },
              { id: 'reslotter', label: '1-Click Promo Reslotter' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDemoMode(tab.id as any)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  demoMode === tab.id ? 'bg-[#2563EB] text-white shadow-xs' : subText
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {demoMode === 'recovery_calc' && (
          <div className={`rounded-[2rem] border p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 ${cardBg}`}>
            <div className="lg:col-span-6 space-y-5">
              <div>
                <h3 className={`text-xl font-bold ${headingText}`}>How Much Profit Are You Losing Today?</h3>
                <p className={`text-sm mt-1 ${subText}`}>
                  Adjust your promotional run rate to estimate annual margin leakage from over-discounting and rebate clashes.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className={subText}>Annual Promotional Revenue</span>
                    <span className="font-mono text-[#2563EB] tabular-nums font-bold">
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
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className={subText}>Promotions Per Year</span>
                    <span className="font-mono text-[#2563EB] tabular-nums font-bold">{annualPromoCount} slots</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={52}
                    step={2}
                    value={annualPromoCount}
                    onChange={(e) => setAnnualPromoCount(Number(e.target.value))}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className={subText}>Active SKUs</span>
                    <span className="font-mono text-[#2563EB] tabular-nums font-bold">{activeSkuCount} SKUs</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={80}
                    step={1}
                    value={activeSkuCount}
                    onChange={(e) => setActiveSkuCount(Number(e.target.value))}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab(user ? 'dashboard' : 'catalog')}
                className="px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <span>Open Profit Recovery Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 content-center">
              <div className={`p-5 rounded-2xl border ${isLight ? 'bg-rose-50/70 border-rose-200' : 'bg-rose-950/30 border-rose-900'}`}>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#EF4444]">
                  Estimated Margin Leakage
                </span>
                <p className="text-3xl font-black font-mono text-[#EF4444] mt-1 tabular-nums">
                  A${estimatedMarginLeakageAud.toLocaleString()}
                </p>
                <p className={`text-xs mt-1 ${subText}`}>
                  ~{estimatedLeakPct.toFixed(1)}% lost to unvalidated promo depth
                </p>
              </div>

              <div className={`p-5 rounded-2xl border ${isLight ? 'bg-emerald-50/70 border-emerald-200' : 'bg-emerald-950/30 border-emerald-900'}`}>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#10B981]">
                  Recoverable Profit / Year
                </span>
                <p className="text-3xl font-black font-mono text-[#10B981] mt-1 tabular-nums">
                  +A${recoverableProfitAud.toLocaleString()}
                </p>
                <p className={`text-xs mt-1 ${subText}`}>
                  +{protectedMarginLiftPts}% net margin improvement
                </p>
              </div>

              <div className={`sm:col-span-2 p-4 rounded-2xl border flex items-center justify-between gap-4 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Projected ROI on Growth Plan
                  </span>
                  <p className={`text-sm font-bold mt-0.5 ${headingText}`}>
                    {Math.round(recoverableProfitAud / (149 * 12))}x annual return on Growth plan
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-[#2563EB] tabular-nums">
                  inc. GST
                </span>
              </div>
            </div>
          </div>
        )}

        {demoMode === 'margin_audit' && (
          <div className={`rounded-[2rem] border p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 ${cardBg}`}>
            <div className="lg:col-span-6 space-y-5">
              <div>
                <h3 className={`text-xl font-bold ${headingText}`}>Will This Promotion Make Money?</h3>
                <p className={`text-sm mt-1 ${subText}`}>
                  Interactive Margin Calculator (RRP $8.50 · COGS $3.10 baseline). Test discount depth and scan rebate funding live.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className={subText}>Promotional Discount Depth</span>
                    <span className="font-mono text-[#2563EB] tabular-nums font-bold">{auditDiscount}% Off</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    step={5}
                    value={auditDiscount}
                    onChange={(e) => setAuditDiscount(Number(e.target.value))}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span className={subText}>Funded Scan Rebate / Unit</span>
                    <span className="font-mono text-[#10B981] tabular-nums font-bold">A${auditScanRebate.toFixed(2)} / unit</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3.5}
                    step={0.15}
                    value={auditScanRebate}
                    onChange={(e) => setAuditScanRebate(Number(e.target.value))}
                    className="w-full accent-[#10B981] cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab('promotion-builder')}
                  className="px-4 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Open Promotion Builder
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 gap-4 content-center">
              <div className={`p-4 rounded-2xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Promo Shelf Price</p>
                <p className={`text-2xl font-black font-mono mt-1 tabular-nums ${headingText}`}>
                  A${promoShelfPrice.toFixed(2)}
                </p>
              </div>

              <div className={`p-4 rounded-2xl border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Net Take-Home / Unit</p>
                <p className={`text-2xl font-black font-mono mt-1 tabular-nums ${headingText}`}>
                  A${netSupplierInvoice.toFixed(2)}
                </p>
              </div>

              <div
                className={`col-span-2 p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isMarginHealthy
                    ? isLight
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-emerald-950/30 border-emerald-800'
                    : isLight
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-rose-950/30 border-rose-800'
                }`}
              >
                <div>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${isMarginHealthy ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                    {isMarginHealthy ? 'PROMOTION APPROVED · MARGIN SAFE' : 'BELOW 25% MARGIN FLOOR'}
                  </p>
                  <p className={`text-2xl font-black font-mono mt-0.5 tabular-nums ${headingText}`}>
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
      {/* 4. WHY FMCG TEAMS OUTGROW EXCEL (COMPARISON TABLE)                    */}
      {/* ===================================================================== */}
      <section
        id="why-rangecraft"
        className={`py-16 px-4 sm:px-6 lg:px-8 border-y ${
          isLight ? 'bg-white border-slate-200' : 'bg-[#0C111E] border-slate-800'
        }`}
      >
        <div className="max-w-6xl mx-auto space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-[#2563EB]">
              WHY NOT SPREADSHEETS
            </p>
            <h2 className={`text-3xl font-black tracking-tight ${headingText}`}>
              Why FMCG teams outgrow Excel
            </h2>
          </div>

          <div className={`rounded-[2rem] border overflow-hidden ${cardBg}`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className={isLight ? 'bg-slate-50 border-b border-slate-200' : 'bg-slate-900 border-b border-slate-800'}>
                    <th className={`py-4 px-6 font-bold ${subText}`}>Commercial Workflow</th>
                    <th className="py-4 px-6 font-bold text-rose-600 dark:text-rose-400">Spreadsheets &amp; Excel</th>
                    <th className="py-4 px-6 font-black text-[#2563EB]">RangeCraft OS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {EXCEL_COMPARISON.map((row) => (
                    <tr key={row.capability}>
                      <td className={`py-4 px-6 font-bold ${headingText}`}>{row.capability}</td>
                      <td className={`py-4 px-6 ${subText}`}>
                        <span className="inline-flex items-center gap-2">
                          <X className="w-4 h-4 text-[#EF4444] shrink-0" />
                          <span>{row.excel}</span>
                        </span>
                      </td>
                      <td className={`py-4 px-6 font-semibold ${headingText}`}>
                        <span className="inline-flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                          <span>{row.rangecraft}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. FAQ SECTION                                                        */}
      {/* ===================================================================== */}
      <section
        id="faq-section"
        className={`py-16 px-4 sm:px-6 lg:px-8 ${
          isLight ? 'bg-[#F5F3FF]' : 'bg-[#090D16]'
        }`}
      >
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-black uppercase tracking-wider text-[#2563EB]">FAQ</p>
            <h2 className={`text-2xl sm:text-3xl font-black ${headingText}`}>Frequently Asked Questions</h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={faq.q} className={`rounded-2xl border overflow-hidden ${cardBg}`}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className={`w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm sm:text-base cursor-pointer ${headingText}`}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-[#2563EB]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className={`px-6 pb-5 pt-2 text-sm border-t ${isLight ? 'border-slate-100 text-slate-600' : 'border-slate-800 text-slate-400'}`}>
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
