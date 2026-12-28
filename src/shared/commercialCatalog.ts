import type { CheckoutPlanType } from '../types';

export type CommercialItemCategory = 'subscription' | 'credits' | 'service' | 'export';

export interface CommercialCatalogItem {
  id: string;
  name: string;
  shortName: string;
  category: CommercialItemCategory;
  planType: CheckoutPlanType;
  billingCycle: 'monthly' | 'one_off';
  priceAud: number;
  maxQuantity: number;
  description: string;
  highlights: string[];
  badge?: string;
}

export const COMMERCIAL_CATALOG: CommercialCatalogItem[] = [
  {
    id: 'starter_plan',
    name: 'Starter Plan',
    shortName: 'Starter',
    category: 'subscription',
    planType: 'starter_subscription',
    billingCycle: 'monthly',
    priceAud: 59,
    maxQuantity: 1,
    badge: 'Monthly Plan',
    description:
      'Full 52-week promotional calendar, custom hiatus spacing rules, margin simulator, and 30 AI scenario runs per month for up to 150 active SKUs.',
    highlights: [
      'Up to 150 active SKUs & CSV import',
      'Full 52-week drag-and-drop calendar',
      '30 AI scenario runs / month',
      'Clean PDF & Excel schedule exports',
    ],
  },
  {
    id: 'pro_planner',
    name: 'Growth Plan',
    shortName: 'Growth',
    category: 'subscription',
    planType: 'pro_subscription',
    billingCycle: 'monthly',
    priceAud: 149,
    maxQuantity: 1,
    badge: 'Most Popular · 14-Day Trial Available',
    description:
      'Complete retail commercial suite for up to 1,000 active SKUs with trade spend & scan rebate modelling, 1-click conflict resolution, JBP buyer packs, and 150 AI runs/mo.',
    highlights: [
      'Up to 1,000 active SKUs',
      '1-click custom rule conflict reslotter',
      '150 AI scenario runs / month',
      'Buyer-ready JBP PDF & Excel decks',
    ],
  },
  {
    id: 'ai_topup_50',
    name: 'Scenario Simulation Top-Up (+50 Runs)',
    shortName: '+50 AI Scenario Credits',
    category: 'credits',
    planType: 'ai_topup',
    billingCycle: 'one_off',
    priceAud: 29,
    maxQuantity: 10,
    badge: 'One-Off Credits',
    description:
      'Non-expiring bundle of 50 AI scenario planning and packaging recognition credits stacked on top of your monthly allowance.',
    highlights: [
      '50 non-expiring credits per pack',
      'Stacks cleanly on any plan tier',
      'Instant account activation',
    ],
  },
  {
    id: 'service_custom_import',
    name: 'Product Catalogue & Data Setup',
    shortName: 'Catalogue & Data Setup',
    category: 'service',
    planType: 'one_off_service',
    billingCycle: 'one_off',
    priceAud: 299,
    maxQuantity: 5,
    badge: 'Same-Day Advisory',
    description:
      'Done-for-you formatting of your Excel, Shopify, POS, or ERP catalogue into RangeCraft AU with landed cost, wholesale, and RRP mapping.',
    highlights: [
      'Same-day setup turnaround',
      'Landed cost, wholesale & RRP mapping',
      'Category & seasonality tag configuration',
    ],
  },
  {
    id: 'service_accc_audit',
    name: 'Promotional Schedule & Rule Audit',
    shortName: '52-Week Schedule Audit',
    category: 'service',
    planType: 'one_off_service',
    billingCycle: 'one_off',
    priceAud: 450,
    maxQuantity: 5,
    badge: '24-Hour Audit',
    description:
      'Full 52-week commercial audit checking promotional frequency, hiatus spacing rules, product overlaps, and supermarket submission readiness.',
    highlights: [
      '24-hour commercial turnaround',
      'Full 52-week gap & clash audit',
      'Submission-ready sign-off report',
    ],
  },
  {
    id: 'service_jbp_review',
    name: 'Retail Buyer Pitch & JBP Review',
    shortName: 'Buyer Pitch & JBP Review',
    category: 'service',
    planType: 'one_off_service',
    billingCycle: 'one_off',
    priceAud: 899,
    maxQuantity: 5,
    badge: '48-Hour Express',
    description:
      '1-on-1 commercial review of your margin waterfalls, scan rebates, and Joint Business Plan presentation deck ahead of retail buyer meetings.',
    highlights: [
      '48-hour express delivery',
      'Buyer-ready PDF presentation deck',
      '1-hour live commercial review call',
    ],
  },
  {
    id: 'excel_trade_planner',
    name: 'Buyer-Ready Excel Trade Planner Export',
    shortName: 'Excel Trade Planner Export',
    category: 'export',
    planType: 'single_export',
    billingCycle: 'one_off',
    priceAud: 19,
    maxQuantity: 1,
    badge: 'Single Export',
    description:
      'Un-watermarked once-off download of your 52-week promotional calendar, SKU economics, and margin waterfall in Excel (.xlsx) format.',
    highlights: [
      'Instant Excel (.xlsx) unlock',
      'Full 52-week promotional matrix',
      'No recurring commitment',
    ],
  },
  {
    id: 'q3_q4_calendar',
    name: 'Full-Year Q3–Q4 Calendar Unlock',
    shortName: 'Q3–Q4 Calendar Export',
    category: 'export',
    planType: 'single_export',
    billingCycle: 'one_off',
    priceAud: 19,
    maxQuantity: 1,
    badge: 'Single Export',
    description: 'Once-off unlock for full-year Q3 and Q4 promotional schedule exports.',
    highlights: ['Unlocks Q3–Q4 schedule export', 'One-off AUD payment'],
  },
  {
    id: 'sku_deletion_audit',
    name: 'SKU Rationalisation Audit Pack',
    shortName: 'SKU Audit Export',
    category: 'export',
    planType: 'single_export',
    billingCycle: 'one_off',
    priceAud: 19,
    maxQuantity: 1,
    badge: 'Single Export',
    description: 'Clean executive export of your SKU rationalisation and margin deletion report.',
    highlights: ['Clean PDF & Excel export', 'One-off AUD payment'],
  },
  {
    id: 'white_label_pdf',
    name: 'Executive JBP Buyer Pitch Deck (PDF)',
    shortName: 'JBP Buyer Pitch PDF',
    category: 'export',
    planType: 'single_export',
    billingCycle: 'one_off',
    priceAud: 19,
    maxQuantity: 1,
    badge: 'Single Export',
    description: 'Un-watermarked buyer-ready PDF Joint Business Plan presentation deck.',
    highlights: ['Clean un-watermarked PDF', 'Board & buyer ready'],
  },
];

const CATALOG_MAP = new Map<string, CommercialCatalogItem>(
  COMMERCIAL_CATALOG.map((item) => [item.id, item])
);

const SAFE_DYNAMIC_EXPORT_ID_REGEX = /^[a-zA-Z0-9_-]{2,64}$/;

export function getCatalogItemById(id: string): CommercialCatalogItem | null {
  return CATALOG_MAP.get(id) || null;
}

export function resolveCatalogItem(
  id: string,
  fallbackName?: string,
  fallbackPlanType?: CheckoutPlanType
): CommercialCatalogItem | null {
  const exact = CATALOG_MAP.get(id);
  if (exact) return exact;

  if (id === 'free_trial') return null;

  // Allow safe dynamic single-export IDs (strictly priced on the server at A$19 inc. GST)
  if (
    SAFE_DYNAMIC_EXPORT_ID_REGEX.test(id) &&
    (!fallbackPlanType || fallbackPlanType === 'single_export')
  ) {
    const cleanLabel = String(fallbackName || 'Buyer-Ready Report Export')
      .replace(/[^\w\s&()+-]/g, '')
      .trim()
      .slice(0, 100);
    return {
      id,
      name: cleanLabel || 'Single Buyer-Ready Report Export',
      shortName: cleanLabel || 'Report Export',
      category: 'export',
      planType: 'single_export',
      billingCycle: 'one_off',
      priceAud: 19,
      maxQuantity: 1,
      badge: 'Single Export',
      description: 'Once-off un-watermarked buyer export pack in AUD (inc. GST).',
      highlights: ['Instant unlock', 'Un-watermarked download'],
    };
  }

  return null;
}

export function computeAudGstBreakdown(totalIncGstAud: number): {
  totalIncGstAud: number;
  subtotalExGstAud: number;
  gstAud: number;
} {
  const safeTotal = Math.max(0, Number(totalIncGstAud.toFixed(2)));
  const gstAud = Number((safeTotal / 11).toFixed(2));
  const subtotalExGstAud = Number((safeTotal - gstAud).toFixed(2));
  return {
    totalIncGstAud: safeTotal,
    subtotalExGstAud,
    gstAud,
  };
}
