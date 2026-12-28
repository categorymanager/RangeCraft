import { MechanicType } from '../types';
import { computeAudGstBreakdown } from './commercialCatalog';

export { computeAudGstBreakdown };

/**
 * Broad audience-friendly margin perspective.
 * - 'buyer': Retailer, wholesaler, or online store buying stock to sell (promo/marketing support credits reduce net cost).
 * - 'seller': Brand or supplier selling stock into a store or funding a campaign (marketing/promo support is a seller cost deduction).
 */
export type MarginPerspective = 'buyer' | 'seller';

export type LegacyPerspective = MarginPerspective | 'retailer' | 'supplier';

export function normalizePerspective(p?: LegacyPerspective): MarginPerspective {
  if (p === 'seller' || p === 'supplier') return 'seller';
  return 'buyer';
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * Coerces blank, null, undefined, NaN, or negative values strictly to 0.
 * Zero hidden non-zero fallback numbers.
 */
export function toSafeNonNeg(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : parseFloat(String(value).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, num);
}

/**
 * Coerces blank, null, undefined, or NaN values to 0 while preserving signed values.
 */
export function toSafeNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : parseFloat(String(value).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(num)) return 0;
  return num;
}

/**
 * Converts an AUD inc. GST amount into its ex. GST value using Australia's exact 1/11th GST split.
 * Preserves signed values (e.g. negative net profit or losses).
 */
export function applyGstDisplayMode(amountIncGst: number, mode: 'inc_gst' | 'ex_gst'): number {
  if (!Number.isFinite(amountIncGst)) return 0;
  if (mode === 'inc_gst') return round2(amountIncGst);
  const sign = amountIncGst < 0 ? -1 : 1;
  const abs = Math.abs(amountIncGst);
  const { subtotalExGstAud } = computeAudGstBreakdown(abs);
  return round2(sign * subtotalExGstAud);
}

export interface LiftCurveInput {
  discountPercent: number;
  mechanicType?: MechanicType;
  packSize?: number;
  isMajorEvent?: boolean;
  channelMultiplier?: number;
  /** Optional explicit user override for elasticity multiplier (e.g. slider). */
  elasticityFactor?: number;
}

/**
 * Single shared volume-lift formula used across calculators, planner engine, comparison cards, and forecasts.
 * Strictly returns 1.0x when discount is 0% (no phantom lift).
 */
export function calculateUnifiedLiftMultiplier(input: LiftCurveInput): number {
  const discount = Math.max(0, Math.min(95, toSafeNonNeg(input.discountPercent)));
  const mechanic = input.mechanicType ?? 'percentage_off';
  const channelMult = input.channelMultiplier !== undefined && input.channelMultiplier > 0 ? input.channelMultiplier : 1;
  const eventBoost = input.isMajorEvent ? 1.45 : 1;

  if (discount === 0 && mechanic !== 'multi_buy' && mechanic !== 'bundle_gwp') {
    return 1;
  }

  let baseLift = 1;

  if (input.elasticityFactor !== undefined && Number.isFinite(input.elasticityFactor) && input.elasticityFactor >= 0) {
    // Explicit elasticity slider mode: linear around 1.0x at 0% discount
    baseLift = 1 + (discount / 100) * input.elasticityFactor;
  } else {
    const d = discount / 100;
    switch (mechanic) {
      case 'percentage_off':
        baseLift = 1 + d * 2.9 + d * d * 1.5;
        break;
      case 'price_drop':
        baseLift = 1 + d * 2.6 + d * d * 0.9;
        break;
      case 'multi_buy': {
        const pack = Math.max(2, Math.min(6, Math.round(toSafeNonNeg(input.packSize) || 2)));
        baseLift = 1.65 + (pack > 2 ? 0.55 : 0.25) + d * 1.4;
        break;
      }
      case 'clearance_markdown':
        baseLift = 1.2 + d * 3.4 + d * d * 1.2;
        break;
      case 'bogo':
        baseLift = 3.8 + d * 0.8;
        break;
      case 'bundle_gwp':
        baseLift = 1.85 + d * 0.8;
        break;
      default:
        baseLift = 1 + d * 2.9 + d * d * 1.5;
    }
  }

  return round2(Math.max(1, baseLift * channelMult * eventBoost));
}

export interface UnitEconomicsInput {
  /** Everyday shelf price (AUD inc. GST). Defaults strictly to 0. */
  rrp: unknown;
  /** Unit cost / COGS (AUD). Defaults strictly to 0. */
  cost: unknown;
  /** Optional per-unit case deal reduction off unit cost (AUD). Defaults strictly to 0. */
  caseDealSavingsPerUnit?: unknown;
  /** Promo discount percentage (0–95). Ignored if promoPriceOverride is explicitly > 0. */
  discountPercent?: unknown;
  /** Optional explicit dollar promo selling price (AUD inc. GST). */
  promoPriceOverride?: unknown;
  /**
   * Optional marketing / advertising / promo support amount per unit (AUD).
   * In Buyer View: credit offsetting promo cost (e.g. scan rebate / co-op support).
   * In Seller View: marketing / advertising / scan funding cost paid by the seller.
   */
  marketingSupportPerUnit?: unknown;
  /** Optional freight / logistics cost per unit (AUD). Defaults to 0. */
  freightPerUnit?: unknown;
  /** Optional fixed promo / listing / ad fee total across promo period (AUD). Defaults to 0. */
  fixedFeeTotal?: unknown;
  /** Optional additional custom per-unit costs (AUD). Defaults to 0. */
  customPerUnitFees?: unknown;
  /** Optional additional custom fixed costs across promo period (AUD). Defaults to 0. */
  customFixedFeesTotal?: unknown;
  /** Optional everyday baseline units per week. Defaults to 0 (no hidden default). */
  weeklyBaselineUnits?: unknown;
  /** Promo duration in weeks. Defaults to 1. */
  durationWeeks?: unknown;
  /** Promo mechanic type. Defaults to 'percentage_off'. */
  mechanicType?: MechanicType;
  /** Pack size for multi-buy promotions. */
  packSize?: number;
  /** Whether the promo falls on a major retail event week. */
  isMajorEvent?: boolean;
  /** Optional channel lift multiplier. */
  channelMultiplier?: number;
  /** Optional explicit elasticity factor slider value. */
  elasticityFactor?: number;
  /** Optional explicit promo units override (if caller passes an exact forecast). */
  promoUnitsOverride?: unknown;
  /** Broad vernacular margin perspective: 'buyer' (default) or 'seller'. */
  perspective?: LegacyPerspective;
  /** Optional sell-in / wholesale price used in Seller View (defaults to promoPrice). */
  sellInPrice?: unknown;
}

export interface UnitEconomicsResult {
  perspective: MarginPerspective;
  hasPrice: boolean;
  hasBaselineUnits: boolean;

  // Step 1: Everyday price (no sale)
  rrp: number;
  unitCost: number;
  effectiveUnitCost: number;
  caseDealSavingsPerUnit: number;
  regularGpPerUnit: number;
  regularGpPercent: number;
  regularNetPerUnit: number;
  regularNetPercent: number;
  regularUnitsPeriod: number;
  regularRevenuePeriod: number;
  regularGpPeriod: number;
  regularNetPeriod: number;
  regularPriceGst: ReturnType<typeof computeAudGstBreakdown>;

  // Step 2: On sale (promo price)
  discountPercent: number;
  discountDollarPerUnit: number;
  promoPrice: number;
  sellingBasisPrice: number;
  liftMultiplier: number;
  estimatedLiftPercent: number;
  durationWeeks: number;
  baselineWeeklyUnits: number;
  promoWeeklyUnits: number;
  totalPromoUnits: number;
  promoRevenuePeriod: number;
  promoGpBeforeSupportPerUnit: number;
  promoGpBeforeSupportPercent: number;
  promoGpBeforeSupportPeriod: number;
  promoPriceGst: ReturnType<typeof computeAudGstBreakdown>;

  // Step 3: Marketing / advertising costs, support & extra fees
  marketingSupportPerUnit: number;
  marketingSupportTotal: number;
  freightPerUnit: number;
  fixedFeeTotal: number;
  customPerUnitFees: number;
  customFixedFeesTotal: number;
  totalFixedExtra: number;
  allocatedFixedPerUnit: number;
  totalPerUnitExtra: number;
  totalExtraCostsPeriod: number;
  promoGpAfterSupportPerUnit: number;
  promoGpAfterSupportPercent: number;
  promoGpAfterSupportPeriod: number;
  marginImpactFromSupportPts: number;
  isNegativeNetCost: boolean;

  // Step 4: What you actually keep (Net Margin)
  netProfitPerUnit: number;
  netMarginPercent: number;
  netProfitPeriod: number;
  incrementalRevenuePeriod: number;
  incrementalNetProfitPeriod: number;
  breakevenWeeklyUnits: number;
  isProfitableVsRegular: boolean;
  unitNetGst: ReturnType<typeof computeAudGstBreakdown>;
  periodRevenueGst: ReturnType<typeof computeAudGstBreakdown>;
}

/**
 * Single shared unit-economics engine feeding:
 *  - Landing "Test 1 SKU Free" calculator
 *  - Product Profitability Calculator
 *  - Scan Rebate / Promo Support Simulator
 *  - Promotion Builder
 *  - Promo Uplift Comparison Card
 *  - Calendar & Report exports
 *
 * Strictly zero hidden defaults: every unentered value resolves to 0.
 */
export function calculateUnifiedUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const perspective = normalizePerspective(input.perspective);
  const rrp = round2(toSafeNonNeg(input.rrp));
  const unitCost = round2(toSafeNonNeg(input.cost));
  const caseDealSavingsPerUnit = round2(Math.min(unitCost, toSafeNonNeg(input.caseDealSavingsPerUnit)));
  const effectiveUnitCost = round2(unitCost - caseDealSavingsPerUnit);

  const hasExplicitPromoPrice =
    input.promoPriceOverride !== undefined &&
    input.promoPriceOverride !== null &&
    input.promoPriceOverride !== '';

  let promoPrice = rrp;
  let discountPercent = Math.min(95, Math.max(0, toSafeNonNeg(input.discountPercent)));

  if (hasExplicitPromoPrice) {
    promoPrice = round2(toSafeNonNeg(input.promoPriceOverride));
    discountPercent = rrp > 0 ? round1(Math.max(0, ((rrp - promoPrice) / rrp) * 100)) : 0;
  } else {
    promoPrice = rrp > 0 ? round2(Math.max(0, rrp * (1 - discountPercent / 100))) : 0;
  }

  const discountDollarPerUnit = round2(Math.max(0, rrp - promoPrice));
  const sellingBasisPrice =
    perspective === 'seller' &&
    input.sellInPrice !== undefined &&
    input.sellInPrice !== null &&
    input.sellInPrice !== ''
      ? round2(toSafeNonNeg(input.sellInPrice))
      : promoPrice;

  const durationWeeks = Math.max(1, Math.round(toSafeNonNeg(input.durationWeeks) || 1));
  const baselineWeeklyUnits = Math.round(toSafeNonNeg(input.weeklyBaselineUnits));
  const hasBaselineUnits = baselineWeeklyUnits > 0;

  const liftMultiplier = calculateUnifiedLiftMultiplier({
    discountPercent,
    mechanicType: input.mechanicType,
    packSize: input.packSize,
    isMajorEvent: input.isMajorEvent,
    channelMultiplier: input.channelMultiplier,
    elasticityFactor: input.elasticityFactor,
  });

  const hasExplicitUnits =
    input.promoUnitsOverride !== undefined &&
    input.promoUnitsOverride !== null &&
    input.promoUnitsOverride !== '';

  const totalPromoUnits = hasExplicitUnits
    ? Math.max(0, Math.round(toSafeNonNeg(input.promoUnitsOverride)))
    : Math.max(0, Math.round(baselineWeeklyUnits * liftMultiplier * durationWeeks));

  const promoWeeklyUnits = durationWeeks > 0 ? Math.round(totalPromoUnits / durationWeeks) : 0;
  const estimatedLiftPercent =
    baselineWeeklyUnits > 0
      ? Math.round(((promoWeeklyUnits - baselineWeeklyUnits) / baselineWeeklyUnits) * 100)
      : Math.round((liftMultiplier - 1) * 100);

  // Costs & marketing/advertising support
  const marketingSupportPerUnit = round2(toSafeNonNeg(input.marketingSupportPerUnit));
  const freightPerUnit = round2(toSafeNonNeg(input.freightPerUnit));
  const fixedFeeTotal = round2(toSafeNonNeg(input.fixedFeeTotal));
  const customPerUnitFees = round2(toSafeNonNeg(input.customPerUnitFees));
  const customFixedFeesTotal = round2(toSafeNonNeg(input.customFixedFeesTotal));

  const totalPerUnitExtra = round2(freightPerUnit + customPerUnitFees);
  const totalFixedExtra = round2(fixedFeeTotal + customFixedFeesTotal);
  const allocatedFixedPerUnit = totalPromoUnits > 0 ? round2(totalFixedExtra / totalPromoUnits) : 0;

  // Step 1: Everyday (no sale)
  const regularGpPerUnit = round2(rrp - unitCost);
  const regularGpPercent = rrp > 0 ? round1((regularGpPerUnit / rrp) * 100) : 0;
  const regularNetPerUnit = round2(regularGpPerUnit - totalPerUnitExtra);
  const regularNetPercent = rrp > 0 ? round1((regularNetPerUnit / rrp) * 100) : 0;
  const regularUnitsPeriod = baselineWeeklyUnits * durationWeeks;
  const regularRevenuePeriod = round2(rrp * regularUnitsPeriod);
  const regularGpPeriod = round2(regularGpPerUnit * regularUnitsPeriod);
  const regularNetPeriod = round2(regularNetPerUnit * regularUnitsPeriod);

  // Step 2: Promo GP before marketing/advertising support
  const promoRevenuePeriod = round2(sellingBasisPrice * totalPromoUnits);
  const promoGpBeforeSupportPerUnit = round2(sellingBasisPrice - effectiveUnitCost);
  const promoGpBeforeSupportPercent =
    sellingBasisPrice > 0 ? round1((promoGpBeforeSupportPerUnit / sellingBasisPrice) * 100) : 0;
  const promoGpBeforeSupportPeriod = round2(promoGpBeforeSupportPerUnit * totalPromoUnits);

  // Step 3: Marketing / advertising / promo support
  // Buyer view: support credits reduce net cost (add to margin).
  // Seller view: support is a cost funded by the seller (subtracted from margin).
  const signedSupportPerUnit =
    perspective === 'buyer' ? marketingSupportPerUnit : -marketingSupportPerUnit;

  const isNegativeNetCost =
    perspective === 'buyer' && effectiveUnitCost - marketingSupportPerUnit < 0;

  const promoGpAfterSupportPerUnit = round2(promoGpBeforeSupportPerUnit + signedSupportPerUnit);
  const promoGpAfterSupportPercent =
    sellingBasisPrice > 0 ? round1((promoGpAfterSupportPerUnit / sellingBasisPrice) * 100) : 0;
  const promoGpAfterSupportPeriod = round2(promoGpAfterSupportPerUnit * totalPromoUnits);
  const marketingSupportTotal = round2(marketingSupportPerUnit * totalPromoUnits);
  const marginImpactFromSupportPts = round1(promoGpAfterSupportPercent - promoGpBeforeSupportPercent);

  // Step 4: Net Margin after freight, fixed & custom fees
  // When no units are entered (totalPromoUnits === 0), unit net shows per-unit deductions cleanly
  // without blowing up division by zero on fixed fees.
  const netProfitPerUnit = round2(promoGpAfterSupportPerUnit - totalPerUnitExtra - allocatedFixedPerUnit);
  const netMarginPercent =
    sellingBasisPrice > 0 ? round1((netProfitPerUnit / sellingBasisPrice) * 100) : 0;

  const totalExtraCostsPeriod = round2(totalPerUnitExtra * totalPromoUnits + totalFixedExtra);
  const netProfitPeriod = round2(promoGpAfterSupportPeriod - totalExtraCostsPeriod);

  const incrementalRevenuePeriod = round2(promoRevenuePeriod - regularRevenuePeriod);
  const incrementalNetProfitPeriod = round2(netProfitPeriod - regularNetPeriod);

  // Breakeven weekly units needed for promo net profit >= regular net profit (after fixed fees)
  const unitNetBeforeFixed = promoGpAfterSupportPerUnit - totalPerUnitExtra;
  const weeklyFixedShare = durationWeeks > 0 ? totalFixedExtra / durationWeeks : 0;
  const breakevenWeeklyUnits =
    unitNetBeforeFixed > 0 && hasBaselineUnits
      ? Math.max(0, Math.ceil((regularNetPerUnit * baselineWeeklyUnits + weeklyFixedShare) / unitNetBeforeFixed))
      : unitNetBeforeFixed > 0 && weeklyFixedShare > 0
      ? Math.ceil(weeklyFixedShare / unitNetBeforeFixed)
      : 0;

  const isProfitableVsRegular =
    unitNetBeforeFixed > 0 && (hasBaselineUnits ? netProfitPeriod >= regularNetPeriod : netProfitPerUnit > 0);

  return {
    perspective,
    hasPrice: rrp > 0,
    hasBaselineUnits,

    rrp,
    unitCost,
    effectiveUnitCost,
    caseDealSavingsPerUnit,
    regularGpPerUnit,
    regularGpPercent,
    regularNetPerUnit,
    regularNetPercent,
    regularUnitsPeriod,
    regularRevenuePeriod,
    regularGpPeriod,
    regularNetPeriod,
    regularPriceGst: computeAudGstBreakdown(rrp),

    discountPercent,
    discountDollarPerUnit,
    promoPrice,
    sellingBasisPrice,
    liftMultiplier,
    estimatedLiftPercent,
    durationWeeks,
    baselineWeeklyUnits,
    promoWeeklyUnits,
    totalPromoUnits,
    promoRevenuePeriod,
    promoGpBeforeSupportPerUnit,
    promoGpBeforeSupportPercent,
    promoGpBeforeSupportPeriod,
    promoPriceGst: computeAudGstBreakdown(sellingBasisPrice),

    marketingSupportPerUnit,
    marketingSupportTotal,
    freightPerUnit,
    fixedFeeTotal,
    customPerUnitFees,
    customFixedFeesTotal,
    totalFixedExtra,
    allocatedFixedPerUnit,
    totalPerUnitExtra,
    totalExtraCostsPeriod,
    promoGpAfterSupportPerUnit,
    promoGpAfterSupportPercent,
    promoGpAfterSupportPeriod,
    marginImpactFromSupportPts,
    isNegativeNetCost,

    netProfitPerUnit,
    netMarginPercent,
    netProfitPeriod,
    incrementalRevenuePeriod,
    incrementalNetProfitPeriod,
    breakevenWeeklyUnits,
    isProfitableVsRegular,
    unitNetGst: computeAudGstBreakdown(Math.max(0, netProfitPerUnit)),
    periodRevenueGst: computeAudGstBreakdown(Math.max(0, promoRevenuePeriod)),
  };
}

/**
 * Shared hiatus spacing validator used by both the real 52-week planner and the landing live planner demo.
 */
export function evaluateHiatusSpacing(
  selectedWeeks: number[],
  minGapWeeks: number
): { clashingWeeks: Set<number>; clashPairs: Array<[number, number, number]> } {
  const sorted = Array.from(new Set(selectedWeeks.filter((w) => Number.isFinite(w) && w >= 1 && w <= 52))).sort(
    (a, b) => a - b
  );
  const clashingWeeks = new Set<number>();
  const clashPairs: Array<[number, number, number]> = [];
  const requiredClearWeeks = Math.max(0, Math.round(minGapWeeks));

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const gapWeeks = curr - prev - 1;
    if (gapWeeks < requiredClearWeeks) {
      clashingWeeks.add(prev);
      clashingWeeks.add(curr);
      clashPairs.push([prev, curr, gapWeeks]);
    }
  }

  return { clashingWeeks, clashPairs };
}

/**
 * Exact weighted annual baseline revenue across a list of products.
 */
export function sumProductAnnualRevenue(
  products: Array<{ weeklyUnitsBaseline?: number; rrp?: number }>
): number {
  const total = products.reduce(
    (acc, p) => acc + toSafeNonNeg(p.weeklyUnitsBaseline) * 52 * toSafeNonNeg(p.rrp),
    0
  );
  return round2(total);
}
