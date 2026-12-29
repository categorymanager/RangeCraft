import { Product } from '../types';

/**
 * Disabled mock starter products array — all accounts begin completely blank.
 */
export const EXAMPLE_STARTER_PRODUCTS: Product[] = [];

/**
 * Strictly opt-in illustrative sample SKUs for exploring the 52-week planner,
 * inventory alerts, GST margin engine, and JBP Buyer Pitch Studio.
 */
export const ILLUSTRATIVE_SAMPLE_RANGE: Product[] = [
  {
    sku: 'SKU-EXAMPLE-SPF50',
    name: 'Daily Mineral SPF50+ 200ml (Illustrative Sample)',
    category: 'Health & Beauty',
    subcategory: 'Sun Care',
    supplierBrand: 'Sample Botanicals',
    variantGroup: 'Mineral SPF50',
    unitsPerCarton: 12,
    defaultCaseDealType: 'percent_off_cost',
    defaultCaseDealValue: 10,
    rrp: 29.95,
    cost: 12.1,
    marginPercent: 59.6,
    weeklyUnitsBaseline: 125,
    stockLevel: 4200,
    performanceTier: 'tier1_hero',
    seasonalPeak: 'Spring / Summer UV Peak',
    targetWeeks: [4, 13, 39, 46, 51],
    minPromoGapWeeks: 4,
    supplierCoOpEligible: true,
    tags: ['Illustrative Sample', 'Example Data', 'SPF50', 'Hero SKU'],
    minMarginPercent: 32,
    maxDiscountDepthPercent: 30,
    targetVolumeLiftPercent: 35,
  },
  {
    sku: 'SKU-EXAMPLE-CHIPS',
    name: 'Sea Salt & Cider Kettle Chips 165g (Illustrative Sample)',
    category: 'Food & FMCG',
    subcategory: 'Snacks & Confectionery',
    supplierBrand: 'Sample Pantry',
    variantGroup: 'Kettle Chips 165g',
    unitsPerCarton: 18,
    defaultCaseDealType: 'dollar_off_case',
    defaultCaseDealValue: 5.4,
    rrp: 5.95,
    cost: 2.45,
    marginPercent: 58.8,
    weeklyUnitsBaseline: 310,
    stockLevel: 5400,
    performanceTier: 'tier2_margin',
    seasonalPeak: 'All Year / Footy Finals',
    targetWeeks: [7, 15, 24, 36, 48],
    minPromoGapWeeks: 4,
    supplierCoOpEligible: true,
    tags: ['Illustrative Sample', 'Example Data', 'Snacks', 'Impulse'],
    minMarginPercent: 30,
    maxDiscountDepthPercent: 30,
    targetVolumeLiftPercent: 45,
  },
  {
    sku: 'SKU-EXAMPLE-BBQ04',
    name: 'Hardwood Lump BBQ Charcoal 4kg (Illustrative Sample)',
    category: 'Outdoor & Hardware',
    subcategory: 'BBQ & Outdoor',
    supplierBrand: 'Sample Flame',
    variantGroup: 'BBQ Fuel',
    unitsPerCarton: 6,
    defaultCaseDealType: 'dollar_off_unit',
    defaultCaseDealValue: 1.5,
    rrp: 24.95,
    cost: 11.4,
    marginPercent: 54.3,
    weeklyUnitsBaseline: 95,
    stockLevel: 1950,
    performanceTier: 'tier1_hero',
    seasonalPeak: 'Summer / Easter / Long Weekends',
    targetWeeks: [3, 14, 29, 43],
    minPromoGapWeeks: 4,
    supplierCoOpEligible: true,
    tags: ['Illustrative Sample', 'Example Data', 'BBQ', 'Seasonal'],
    minMarginPercent: 30,
    maxDiscountDepthPercent: 25,
    targetVolumeLiftPercent: 40,
  },
  {
    sku: 'SKU-EXAMPLE-TUMBLR',
    name: 'Insulated Travel Tumbler 900ml (Illustrative Sample)',
    category: 'Home & Living',
    subcategory: 'Drinkware',
    supplierBrand: 'Sample Everyday',
    variantGroup: 'Insulated Drinkware',
    unitsPerCarton: 8,
    defaultCaseDealType: 'none',
    defaultCaseDealValue: 0,
    rrp: 39.95,
    cost: 15.8,
    marginPercent: 60.5,
    weeklyUnitsBaseline: 72,
    stockLevel: 1400,
    performanceTier: 'tier2_margin',
    seasonalPeak: 'Q4 Gifting & Back to School',
    targetWeeks: [5, 19, 34, 47],
    minPromoGapWeeks: 4,
    supplierCoOpEligible: false,
    tags: ['Illustrative Sample', 'Example Data', 'Drinkware', 'Gifting'],
    minMarginPercent: 35,
    maxDiscountDepthPercent: 25,
    targetVolumeLiftPercent: 30,
  },
];

export function getIllustrativeSampleForLimit(maxProducts: number): Product[] {
  const safeMax = Number.isFinite(maxProducts) && maxProducts >= 1 ? Math.floor(maxProducts) : 1;
  return ILLUSTRATIVE_SAMPLE_RANGE.slice(0, Math.min(ILLUSTRATIVE_SAMPLE_RANGE.length, safeMax));
}

export function isExamplePortfolio(products: Product[]): boolean {
  if (!products || products.length === 0) return false;
  return products.every(
    (p) =>
      p.sku.startsWith('SKU-EXAMPLE-') ||
      (p.tags || []).includes('Example Data') ||
      (p.tags || []).includes('Illustrative Sample')
  );
}

