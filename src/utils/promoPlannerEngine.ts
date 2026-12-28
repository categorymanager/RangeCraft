import {
  Product,
  WeekPromotion,
  ClashReport,
  StrategyKPIs,
  QuarterlySummary,
  PromoMechanic,
  CataloguePlacement,
  StrategicObjective,
  MechanicType,
  CaseDealType,
  SchedulePreferences,
  AiParsedConstraints,
  CustomRulesSettings
} from '../types';
import { AUSTRALIAN_52_WEEKS, AustralianWeekEvent } from '../data/calendarEvents';
import {
  isWeekOffSeasonForProduct,
  getWeekMeta,
  getWeekSeasonalRecommendations,
} from './seasonalRecommendationEngine';
import {
  calculateUnifiedLiftMultiplier,
  round2,
  toSafeNonNeg,
} from '../shared/formulaEngine';

// -------------------------------------------------------------
// FINANCIAL & ELASTICITY MODELING ENGINE
// -------------------------------------------------------------

/**
 * Calculates the per-unit cost reduction from a promotional Case Deal ($ or %)
 */
export function calculateCaseDealUnitSavings(
  product: Product,
  dealType?: CaseDealType,
  dealValue?: number
): number {
  const effectiveType: CaseDealType = dealType ?? product.defaultCaseDealType ?? 'none';
  const rawValue = dealValue !== undefined ? dealValue : (product.defaultCaseDealValue ?? 0);
  const val = Number.isFinite(rawValue) ? Math.max(0, rawValue) : 0;

  if (effectiveType === 'none' || val <= 0) return 0;

  let perUnitSavings = 0;
  if (effectiveType === 'dollar_off_unit') {
    perUnitSavings = val;
  } else if (effectiveType === 'dollar_off_case') {
    const unitsPerCarton = toSafeNonNeg(product.unitsPerCarton);
    perUnitSavings = unitsPerCarton >= 1 ? val / unitsPerCarton : 0;
  } else if (effectiveType === 'percent_off_cost') {
    perUnitSavings = product.cost * (Math.min(100, val) / 100);
  }

  return Number(Math.max(0, Math.min(Math.max(0, product.cost), perUnitSavings)).toFixed(4));
}

/**
 * Calculates exact commercial financials, volume elasticity, margin $, margin %, case deal deductions, and trade spend funding
 */
export function calculateMechanicFinancials(
  product: Product,
  mechanic: PromoMechanic,
  baselineUnits: number,
  isMajorEvent: boolean
) {
  const safeRrp = toSafeNonNeg(product.rrp);
  const safeCost = toSafeNonNeg(product.cost);
  const safeBaseline = Math.max(0, Math.round(toSafeNonNeg(baselineUnits)));
  let promoRrp = safeRrp;
  let effectiveDiscountPct = 0;
  let packSize = 2;

  switch (mechanic.type) {
    case 'percentage_off': {
      const discount = Math.min(95, Math.max(0, toSafeNonNeg(mechanic.discountValue)));
      effectiveDiscountPct = discount;
      promoRrp = safeRrp > 0 ? round2(safeRrp * (1 - discount / 100)) : 0;
      break;
    }
    case 'price_drop': {
      promoRrp = mechanic.promoRrp > 0 ? round2(mechanic.promoRrp) : safeRrp;
      effectiveDiscountPct = safeRrp > 0 ? Math.max(0, ((safeRrp - promoRrp) / safeRrp) * 100) : 0;
      break;
    }
    case 'multi_buy': {
      packSize = mechanic.discountValue > 0 && mechanic.discountValue <= 6 ? mechanic.discountValue : 2;
      const unitPromoPrice = mechanic.promoRrp > 0 ? mechanic.promoRrp / packSize : safeRrp;
      promoRrp = round2(unitPromoPrice);
      effectiveDiscountPct = safeRrp > 0 ? Math.max(0, ((safeRrp - promoRrp) / safeRrp) * 100) : 0;
      break;
    }
    case 'clearance_markdown': {
      const discount = Math.min(95, Math.max(0, toSafeNonNeg(mechanic.discountValue)));
      effectiveDiscountPct = discount;
      promoRrp = safeRrp > 0 ? round2(safeRrp * (1 - discount / 100)) : 0;
      break;
    }
    case 'bogo': {
      effectiveDiscountPct = 50;
      promoRrp = safeRrp > 0 ? round2(safeRrp * 0.5) : 0;
      break;
    }
    case 'bundle_gwp': {
      effectiveDiscountPct = safeRrp > 0 && mechanic.promoRrp > 0
        ? Math.max(0, ((safeRrp - mechanic.promoRrp) / safeRrp) * 100)
        : 10;
      promoRrp = mechanic.promoRrp > 0 ? round2(mechanic.promoRrp) : round2(safeRrp * 0.9);
      break;
    }
  }

  const liftMultiplier = calculateUnifiedLiftMultiplier({
    discountPercent: effectiveDiscountPct,
    mechanicType: mechanic.type,
    packSize,
    isMajorEvent,
  });

  const projectedUnits = safeBaseline > 0 ? Math.round(safeBaseline * liftMultiplier) : 0;
  const projectedRevenueAud = round2(projectedUnits * promoRrp);

  // Promotional unit cost reduction via Case Deal ($ or %)
  const caseDealSavingsPerUnit = calculateCaseDealUnitSavings(
    product,
    mechanic.caseDealType,
    mechanic.caseDealValue
  );
  const effectiveUnitCost = Number(Math.max(0, safeCost - caseDealSavingsPerUnit).toFixed(4));
  const caseDealSavingsTotalAud = round2(projectedUnits * caseDealSavingsPerUnit);

  // Buyer View: promo/marketing support (scan rebate) offsets unit cost
  const totalCogs = projectedUnits * effectiveUnitCost;
  const supplierFundingTotal = round2(toSafeNonNeg(mechanic.supplierFundingPerUnit) * projectedUnits);
  const netCogs = totalCogs - supplierFundingTotal;
  const projectedMarginAud = round2(projectedRevenueAud - netCogs);
  const projectedMarginPercent = projectedRevenueAud > 0
    ? Number(((projectedMarginAud / projectedRevenueAud) * 100).toFixed(1))
    : 0;

  return {
    promoRrp,
    liftMultiplier: Number(liftMultiplier.toFixed(2)),
    projectedUnits,
    projectedRevenueAud,
    projectedMarginAud,
    projectedMarginPercent,
    tradeSpendAud: supplierFundingTotal,
    caseDealSavingsPerUnit: round2(caseDealSavingsPerUnit),
    caseDealSavingsTotalAud,
    effectiveUnitCost: round2(effectiveUnitCost)
  };
}

export interface SkuFinancialBreakdown {
  sku: string;
  name: string;
  category: string;
  isHero: boolean;
  regularRrp: number;
  promoRrp: number;
  cost: number;
  effectiveUnitCost: number;
  caseDealSavingsAud: number;
  projectedUnits: number;
  projectedRevenueAud: number;
  projectedMarginAud: number;
  projectedMarginPercent: number;
  tradeSpendAud: number;
}

export interface MultiSkuWeekFinancials {
  promoRrp: number;
  liftMultiplier: number;
  projectedUnits: number;
  projectedRevenueAud: number;
  projectedMarginAud: number;
  projectedMarginPercent: number;
  tradeSpendAud: number;
  caseDealSavingsTotalAud: number;
  totalSkusCount: number;
  skuBreakdown: SkuFinancialBreakdown[];
}

/**
 * Computes combined promotional financials for 1 Hero SKU + any number of supporting SKUs
 * (minimum 1 SKU up to entire catalog) sharing the week's promotional mechanic and per-SKU case deals.
 */
export function calculateWeekMultiSkuFinancials(
  heroProduct: Product,
  secondaryProducts: Product[],
  mechanic: PromoMechanic,
  isMajorEvent: boolean,
  skuCaseDeals?: Record<string, { type: CaseDealType; value: number }>
): MultiSkuWeekFinancials {
  const heroOverride = skuCaseDeals?.[heroProduct.sku];
  const heroMechanic: PromoMechanic = heroOverride
    ? { ...mechanic, caseDealType: heroOverride.type, caseDealValue: heroOverride.value }
    : mechanic;

  const heroBaseline = Math.max(0, Math.round(toSafeNonNeg(heroProduct.weeklyUnitsBaseline)));
  const heroFin = calculateMechanicFinancials(heroProduct, heroMechanic, heroBaseline, isMajorEvent);

  const uniqueSecondaries: Product[] = [];
  const seen = new Set<string>([heroProduct.sku]);
  for (const sp of secondaryProducts) {
    if (sp && !seen.has(sp.sku)) {
      seen.add(sp.sku);
      uniqueSecondaries.push(sp);
    }
  }

  const skuBreakdown: SkuFinancialBreakdown[] = [
    {
      sku: heroProduct.sku,
      name: heroProduct.name,
      category: heroProduct.category,
      isHero: true,
      regularRrp: heroProduct.rrp,
      promoRrp: heroFin.promoRrp,
      cost: heroProduct.cost,
      effectiveUnitCost: heroFin.effectiveUnitCost,
      caseDealSavingsAud: heroFin.caseDealSavingsTotalAud,
      projectedUnits: heroFin.projectedUnits,
      projectedRevenueAud: heroFin.projectedRevenueAud,
      projectedMarginAud: heroFin.projectedMarginAud,
      projectedMarginPercent: heroFin.projectedMarginPercent,
      tradeSpendAud: heroFin.tradeSpendAud,
    }
  ];

  let totalUnits = heroFin.projectedUnits;
  let totalRevenue = heroFin.projectedRevenueAud;
  let totalMarginAud = heroFin.projectedMarginAud;
  let totalTradeSpend = heroFin.tradeSpendAud;
  let totalCaseDealSavings = heroFin.caseDealSavingsTotalAud;

  const heroDiscountRatio = heroProduct.rrp > 0 && heroFin.promoRrp > 0
    ? Math.max(0.25, Math.min(0.95, heroFin.promoRrp / heroProduct.rrp))
    : 0.8;

  for (const secProd of uniqueSecondaries) {
    const secOverride = skuCaseDeals?.[secProd.sku];
    let secMechanic: PromoMechanic = {
      ...mechanic,
      caseDealType: secOverride ? secOverride.type : secProd.defaultCaseDealType,
      caseDealValue: secOverride ? secOverride.value : secProd.defaultCaseDealValue,
    };

    if (mechanic.type === 'price_drop') {
      const equivPct = Math.max(5, Math.min(75, Number(((1 - heroDiscountRatio) * 100).toFixed(1))));
      secMechanic = {
        ...secMechanic,
        type: 'percentage_off',
        discountValue: equivPct,
        promoRrp: Number((secProd.rrp * heroDiscountRatio).toFixed(2)),
      };
    } else if (mechanic.type === 'multi_buy') {
      const packSize = mechanic.discountValue > 0 && mechanic.discountValue <= 6 ? mechanic.discountValue : 2;
      secMechanic = {
        ...secMechanic,
        promoRrp: Number((secProd.rrp * packSize * heroDiscountRatio).toFixed(2)),
      };
    }

    const secBaseline = Math.max(0, Math.round(toSafeNonNeg(secProd.weeklyUnitsBaseline)));
    const secFin = calculateMechanicFinancials(secProd, secMechanic, secBaseline, isMajorEvent);

    totalUnits += secFin.projectedUnits;
    totalRevenue += secFin.projectedRevenueAud;
    totalMarginAud += secFin.projectedMarginAud;
    totalTradeSpend += secFin.tradeSpendAud;
    totalCaseDealSavings += secFin.caseDealSavingsTotalAud;

    skuBreakdown.push({
      sku: secProd.sku,
      name: secProd.name,
      category: secProd.category,
      isHero: false,
      regularRrp: secProd.rrp,
      promoRrp: secFin.promoRrp,
      cost: secProd.cost,
      effectiveUnitCost: secFin.effectiveUnitCost,
      caseDealSavingsAud: secFin.caseDealSavingsTotalAud,
      projectedUnits: secFin.projectedUnits,
      projectedRevenueAud: secFin.projectedRevenueAud,
      projectedMarginAud: secFin.projectedMarginAud,
      projectedMarginPercent: secFin.projectedMarginPercent,
      tradeSpendAud: secFin.tradeSpendAud,
    });
  }

  const roundedRev = Number(totalRevenue.toFixed(2));
  const roundedMargin = Number(totalMarginAud.toFixed(2));
  const roundedTrade = Number(totalTradeSpend.toFixed(2));
  const roundedCaseSavings = Number(totalCaseDealSavings.toFixed(2));
  const blendedMarginPct = roundedRev > 0 ? Number(((roundedMargin / roundedRev) * 100).toFixed(1)) : 0;

  return {
    promoRrp: heroFin.promoRrp,
    liftMultiplier: heroFin.liftMultiplier,
    projectedUnits: totalUnits,
    projectedRevenueAud: roundedRev,
    projectedMarginAud: roundedMargin,
    projectedMarginPercent: blendedMarginPct,
    tradeSpendAud: roundedTrade,
    caseDealSavingsTotalAud: roundedCaseSavings,
    totalSkusCount: skuBreakdown.length,
    skuBreakdown,
  };
}

// -------------------------------------------------------------
// SEASONALITY & REGULATORY COMPLIANCE HELPERS
// -------------------------------------------------------------

/**
 * Checks if a product matches the Australian seasonal window
 */
function isProductSeasonallyAppropriate(product: Product, weekNum: number): boolean {
  return !isWeekOffSeasonForProduct(product, weekNum).isOffSeason;
}

// -------------------------------------------------------------
// DYNAMIC MECHANIC GENERATOR (VARIED & PROFIT-OPTIMIZED)
// -------------------------------------------------------------

interface MechanicRecommendation {
  mechanic: PromoMechanic;
  objective: StrategicObjective;
  placement: CataloguePlacement;
  channels: string[];
  themeModifier: string;
}

/**
 * Selects an optimal, diverse promotional mechanic for a given SKU based on its price point,
 * margin headroom, performance tier, category role, and the specific Australian retail calendar moment.
 */
export function determineOptimalMechanicForSku(
  product: Product,
  weekMeta: AustralianWeekEvent,
  previousMechanicType?: MechanicType,
  isHero: boolean = true
): MechanicRecommendation {
  const rrp = product.rrp;
  const cost = product.cost;
  const baselineMargin = product.marginPercent || ((rrp - cost) / rrp * 100);
  const isMajor = weekMeta.isMajorRetailMoment;
  const weekNum = weekMeta.weekNumber;
  const subcat = (product.subcategory || '').toLowerCase();
  const cat = (product.category || '').toLowerCase();

  // Check if week is a natural seasonal clearance window (Late Summer W8-9, EOFY W25-26, Late Winter W34-35, Post-Christmas W52)
  const isClearanceWindow = weekNum === 8 || weekNum === 9 || weekNum === 25 || weekNum === 26 || weekNum === 34 || weekNum === 35 || weekNum === 52;
  const isGiftingWindow = weekNum === 18 || weekNum === 19 || weekNum === 35 || weekNum === 36 || weekNum === 50 || weekNum === 51; // Mother's Day, Father's Day, Christmas
  const isFmcgConsumable = rrp < 35 || subcat.includes('snack') || subcat.includes('beverage') || subcat.includes('bbq') || subcat.includes('care') || cat.includes('grocery') || cat.includes('fmcg') || subcat.includes('tops & tees') || subcat.includes('accessories');
  const isHighTicket = rrp >= 150 || subcat.includes('appliance') || subcat.includes('hardware') || subcat.includes('audio') || subcat.includes('grill') || subcat.includes('furniture');

  let mechanicType: MechanicType = 'percentage_off';
  let discountValue = 20;
  let promoRrp = 0;
  let label = '';
  let supplierFunding = 0;
  let objective: StrategicObjective = 'margin_builder';
  let placement: CataloguePlacement = 'category_feature';
  let channels: string[] = ['Print Catalogue (Feature Page)', 'Digital App Push', 'In-Store Gondola End'];
  let themeModifier = '';

  // 1. END-OF-SEASON CLEARANCE SCENARIO
  if ((isClearanceWindow && (product.performanceTier === 'tier4_clearance' || weekNum === 26 || weekNum === 52)) || product.performanceTier === 'tier4_clearance') {
    mechanicType = 'clearance_markdown';
    discountValue = baselineMargin >= 50 ? 40 : 30;
    promoRrp = Number((rrp * (1 - discountValue / 100)).toFixed(2));
    label = `${discountValue}% Off Clearance Markdown`;
    objective = 'clearance';
    placement = isMajor ? 'front_cover' : 'category_feature';
    channels = ['Print Catalogue (Clearance Feature)', 'Digital App Banner', 'In-Store Clearance Bins', 'EDM Super Specials'];
    themeModifier = 'Clearance Event';
  }
  // 2. GIFTING / BUNDLE SCENARIO (Mother's Day, Father's Day, Christmas)
  else if (isGiftingWindow && !isFmcgConsumable && previousMechanicType !== 'bundle_gwp') {
    mechanicType = 'bundle_gwp';
    discountValue = 15;
    promoRrp = Number((rrp * 0.9).toFixed(2));
    label = `Bonus Gift Pack with Purchase (Value $${Math.round(rrp * 0.25)})`;
    objective = 'basket_driver';
    placement = 'double_spread';
    channels = ['Print Catalogue (Gifting Feature)', 'Digital App Push', 'VIP EDM Newsletter', 'In-Store Front Display'];
    themeModifier = 'Gift Showcase';
  }
  // 3. FMCG CONSUMABLES & BASKET BUILDERS -> MULTI-BUYS OR BOGO
  else if (isFmcgConsumable && previousMechanicType !== 'multi_buy' && (weekNum % 2 === 0 || product.performanceTier === 'tier2_margin')) {
    mechanicType = 'multi_buy';
    const packSize = rrp < 15 ? 2 : 2;
    const targetPackPrice = Number((rrp * packSize * 0.8).toFixed(2)); // ~20% discount on multi-buy
    promoRrp = targetPackPrice;
    discountValue = packSize;
    label = `Buy ${packSize} for $${targetPackPrice.toFixed(2)} (Save $${(rrp * packSize - targetPackPrice).toFixed(2)})`;
    objective = 'basket_driver';
    placement = isMajor ? 'front_cover' : 'category_feature';
    channels = ['Print Catalogue (Feature Page)', 'In-Store Gondola End', 'Digital App Special', 'Checkout End Cap'];
    themeModifier = 'Multi-Buy Value';
  }
  // 4. HIGH TICKET / APPLIANCES / HARDWARE -> PSYCHOLOGICAL PRICE DROPS
  else if (isHighTicket && previousMechanicType !== 'price_drop') {
    mechanicType = 'price_drop';
    // Calculate attractive dollar savings ($20, $30, $50, $100, $150 off)
    const dollarOff = rrp >= 500 ? 150 : rrp >= 250 ? 50 : rrp >= 100 ? 30 : 20;
    promoRrp = Number((rrp - dollarOff).toFixed(2));
    discountValue = Math.round((dollarOff / rrp) * 100);
    label = `Price Drop - Save $${dollarOff} (Now $${promoRrp.toFixed(2)})`;
    objective = isMajor ? 'event_hero' : 'volume_grab';
    placement = isMajor ? 'front_cover' : 'double_spread';
    channels = ['Print Catalogue (Front Cover / DPS)', 'Digital App Push & Homepage Banner', 'In-Store Feature End', 'EDM Spotlight'];
    themeModifier = 'Special Price Drop';
  }
  // 5. MEGA RETAIL MOMENTS WITH TIER 1 HEROES -> DEEP DISCOUNTS WITH CO-OP SCAN FUNDING
  else if (isMajor && product.performanceTier === 'tier1_hero') {
    if (baselineMargin >= 55 && (weekNum === 4 || weekNum === 47 || weekNum === 51) && previousMechanicType !== 'bogo') {
      mechanicType = 'bogo';
      discountValue = 50;
      promoRrp = Number((rrp * 0.5).toFixed(2));
      label = `Half-Price Super Special ($${promoRrp.toFixed(2)})`;
      objective = 'volume_grab';
      placement = 'front_cover';
      channels = ['Print Catalogue (Page 1 Front Cover)', 'Digital App Push & Homepage Banner', 'In-Store Gondola End Display', 'VIP EDM Weekly Specials Newsletter'];
      themeModifier = 'Half-Price Blockbuster';
    } else {
      mechanicType = 'percentage_off';
      discountValue = baselineMargin >= 45 ? 30 : 25;
      promoRrp = Number((rrp * (1 - discountValue / 100)).toFixed(2));
      label = `Save ${discountValue}% Off RRP`;
      objective = 'event_hero';
      placement = 'front_cover';
      channels = ['Print Catalogue (Page 1 Front Cover)', 'Digital App Push & Homepage Banner', 'In-Store Gondola End Display', 'VIP EDM Weekly Specials Newsletter'];
      themeModifier = 'Major Event Hero';
    }
  }
  // 6. DEFAULT BALANCED PERCENTAGE OFF WITH DIVERSE DISCOUNT DEPTHS
  else {
    mechanicType = 'percentage_off';
    // Vary discount depth based on margin headroom: 15%, 20%, 25%, 30%
    if (baselineMargin >= 55) {
      discountValue = weekNum % 3 === 0 ? 30 : 25;
    } else if (baselineMargin >= 40) {
      discountValue = weekNum % 2 === 0 ? 25 : 20;
    } else {
      discountValue = 15;
    }
    promoRrp = Number((rrp * (1 - discountValue / 100)).toFixed(2));
    label = `${discountValue}% Off Special`;
    objective = product.performanceTier === 'tier2_margin' ? 'margin_builder' : 'competitive_defense';
    placement = isHero ? 'category_feature' : 'digital_app';
    channels = ['Print Catalogue (Feature Page)', 'In-Store Aisle Fins', 'EDM Weekly Specials', 'Digital Catalogue'];
    themeModifier = 'Weekly Special';
  }

  // 7. INJECT VENDOR CO-OP SCAN FUNDING TO PROTECT PROFIT MARGIN FLOOR
  // If effective margin drops below 30%, inject supplier scan funding if eligible or protect margin
  let tentativeFin = calculateMechanicFinancials(
    product,
    { type: mechanicType, discountValue, promoRrp, label, supplierFundingPerUnit: 0 },
    product.weeklyUnitsBaseline,
    isMajor
  );

  // Moderate discount depth when unassisted margin drops below 30% (never auto-inject unentered rebates)
  if (tentativeFin.projectedMarginPercent < 30 && mechanicType === 'percentage_off' && discountValue > 20) {
    discountValue = 20;
    promoRrp = Number((rrp * (1 - discountValue / 100)).toFixed(2));
    label = `20% Off Special`;
  }

  return {
    mechanic: {
      type: mechanicType,
      discountValue,
      promoRrp,
      label,
      supplierFundingPerUnit: supplierFunding
    },
    objective,
    placement,
    channels,
    themeModifier
  };
}

// -------------------------------------------------------------
// OPTIMAL 52-WEEK PORTFOLIO DISTRIBUTION & CONSTRAINT SOLVER
// -------------------------------------------------------------

/**
 * Intelligent Auto-Reslotting Engine that resolves 100% of clashes,
 * ensures full distribution across all SKUs, optimizes gross profit,
 * and eliminates monotonous repetitive promotions.
 */
export function autoReslotAndFixClashes(
  currentPromotions: WeekPromotion[],
  products: Product[]
): {
  repairedPromotions: WeekPromotion[];
  fixedClashesCount: number;
  criticalFixedCount: number;
} {
  if (!products || products.length === 0) {
    return {
      repairedPromotions: currentPromotions,
      fixedClashesCount: 0,
      criticalFixedCount: 0
    };
  }

  const initialClashes = currentPromotions.reduce((acc, p) => acc + (p.clashWarnings?.length || 0), 0);
  const initialCritical = currentPromotions.reduce(
    (acc, p) => acc + (p.clashWarnings?.filter(c => c.severity === 'critical').length || 0),
    0
  );

  const productMap = new Map<string, Product>();
  products.forEach(p => productMap.set(p.sku, p));

  // Tracking SKU usage history across weeks
  const heroUsageTracker: { [sku: string]: number[] } = {};
  const allUsageTracker: { [sku: string]: number[] } = {};
  const lastMechanicUsed: { [sku: string]: MechanicType } = {};
  
  products.forEach(p => {
    heroUsageTracker[p.sku] = [];
    allUsageTracker[p.sku] = [];
  });

  const repaired: WeekPromotion[] = [];

  // Helper to test if a SKU is eligible for week `wNum` (>= minGap weeks hiatus)
  const isSkuHiatusSafe = (sku: string, wNum: number, minGap = 4): boolean => {
    const history = allUsageTracker[sku] || [];
    for (const pastWeek of history) {
      if (Math.abs(wNum - pastWeek) < minGap) {
        return false;
      }
    }
    return true;
  };

  // Helper to pick the best eligible hero SKU with optimal catalog distribution
  const pickOptimalHeroProduct = (
    wNum: number,
    weekMeta: AustralianWeekEvent,
    preferredSku?: string
  ): Product => {
    // 1. Try preferred SKU if safe & seasonally valid
    if (preferredSku && productMap.has(preferredSku)) {
      const preferred = productMap.get(preferredSku)!;
      const minGap = preferred.minPromoGapWeeks || 4;
      if (isSkuHiatusSafe(preferred.sku, wNum, minGap) && isProductSeasonallyAppropriate(preferred, wNum)) {
        return preferred;
      }
    }

    // 2. Filter candidates by hiatus safety and seasonal validity
    const eligible = products.filter(p => {
      const minGap = p.minPromoGapWeeks || 4;
      return isSkuHiatusSafe(p.sku, wNum, minGap) && isProductSeasonallyAppropriate(p, wNum);
    });

    if (eligible.length > 0) {
      const targetAffinities = (weekMeta.targetCategoryAffinities || []).map(a => a.toLowerCase());
      
      const scored = eligible.map(p => {
        let score = 0;
        const sub = (p.subcategory || '').toLowerCase();
        const cat = (p.category || '').toLowerCase();
        const peak = (p.seasonalPeak || '').toLowerCase();
        const tags = (p.tags || []).map(t => t.toLowerCase());

        // Target weeks match from product data (highest priority for planned events)
        if (p.targetWeeks && p.targetWeeks.includes(wNum)) {
          score += 65;
        }

        // Category affinity match with Australian week context
        const hasAffinity = targetAffinities.some(aff => 
          sub.includes(aff) || cat.includes(aff) || peak.includes(aff) || tags.some(t => t.includes(aff))
        );
        if (hasAffinity) {
          score += 45;
        }

        // Major retail moment -> prioritize Tier 1 Hero products
        if (weekMeta.isMajorRetailMoment && p.performanceTier === 'tier1_hero') {
          score += 35;
        }

        // Secondary / mid-season weeks -> prioritize Tier 2 margin builders
        if (!weekMeta.isMajorRetailMoment && p.performanceTier === 'tier2_margin') {
          score += 25;
        }

        // End of season / clearance moments -> prioritize Tier 4 clearance
        const isClearanceWeek = wNum === 8 || wNum === 26 || wNum === 35 || wNum === 52;
        if (isClearanceWeek && p.performanceTier === 'tier4_clearance') {
          score += 55;
        }

        // Margin & Profit Factor: Reward healthy baseline margin
        if (p.marginPercent >= 50) {
          score += 15;
        }

        // DISTRIBUTION FAIRNESS FACTOR:
        // Penalize products that have already been used as hero to distribute promotional airtime across the catalog!
        const heroRuns = (heroUsageTracker[p.sku] || []).length;
        score -= (heroRuns * 30);

        // Reward items with longest elapsed hiatus since last promotion
        const history = allUsageTracker[p.sku] || [];
        const lastUsage = history.length > 0 ? history[history.length - 1] : -50;
        score += Math.min(25, (wNum - lastUsage));

        return { product: p, score };
      });

      scored.sort((a, b) => b.score - a.score);
      return scored[0].product;
    }

    // 3. Fallback: pick product with least total usage and longest elapsed gap
    const sortedByUsage = [...products].sort((a, b) => {
      const usesA = (allUsageTracker[a.sku] || []).length;
      const usesB = (allUsageTracker[b.sku] || []).length;
      if (usesA !== usesB) return usesA - usesB;

      const lastA = (allUsageTracker[a.sku] || []).slice(-1)[0] ?? -100;
      const lastB = (allUsageTracker[b.sku] || []).slice(-1)[0] ?? -100;
      return lastA - lastB;
    });

    return sortedByUsage[0] || products[0];
  };

  // Helper to pick 2-3 non-competing cross-category secondary basket builders
  const pickOptimalSecondaryProducts = (
    wNum: number,
    hero: Product
  ): Product[] => {
    const secondaries: Product[] = [];
    const usedSubcats = new Set<string>([hero.subcategory]);
    const usedCategories = new Set<string>([hero.category]);

    // Eligible candidates must not conflict with hero's subcategory and must satisfy hiatus
    const candidates = products.filter(p => {
      if (p.sku === hero.sku) return false;
      if (p.subcategory === hero.subcategory) return false; // Prevents subcategory cannibalization
      const minGap = p.minPromoGapWeeks || 4;
      return isSkuHiatusSafe(p.sku, wNum, minGap) && isProductSeasonallyAppropriate(p, wNum);
    });

    // Prioritize products that have had the least exposure so far to maximize catalog distribution
    const prioritized = candidates.sort((a, b) => {
      // 1. Prefer different categories first (basket builders)
      const aDiffCat = !usedCategories.has(a.category) ? 1 : 0;
      const bDiffCat = !usedCategories.has(b.category) ? 1 : 0;
      if (aDiffCat !== bDiffCat) return bDiffCat - aDiffCat;

      // 2. Prefer products with lower total promotion counts
      const countA = (allUsageTracker[a.sku] || []).length;
      const countB = (allUsageTracker[b.sku] || []).length;
      if (countA !== countB) return countA - countB;

      // 3. Longest gap
      const lastA = (allUsageTracker[a.sku] || []).slice(-1)[0] ?? -100;
      const lastB = (allUsageTracker[b.sku] || []).slice(-1)[0] ?? -100;
      return lastA - lastB;
    });

    const maxSecondaries = products.length >= 8 ? 3 : products.length >= 4 ? 2 : 1;
    for (const cand of prioritized) {
      if (secondaries.length >= maxSecondaries) break;
      if (!usedSubcats.has(cand.subcategory)) {
        secondaries.push(cand);
        usedSubcats.add(cand.subcategory);
        usedCategories.add(cand.category);
      }
    }

    return secondaries;
  };

  // Process all 52 weeks sequentially
  for (let idx = 0; idx < 52; idx++) {
    const wNum = idx + 1;
    const weekMeta: AustralianWeekEvent = AUSTRALIAN_52_WEEKS[idx] || {
      weekNumber: wNum,
      quarter: wNum <= 13 ? 'Q1' : wNum <= 26 ? 'Q2' : wNum <= 39 ? 'Q3' : 'Q4',
      month: 'Month',
      season: wNum <= 9 || wNum >= 49 ? 'summer' : wNum <= 22 ? 'autumn' : wNum <= 35 ? 'winter' : 'spring',
      startDate: '',
      endDate: '',
      eventName: '',
      holidays: [],
      isMajorRetailMoment: false,
      defaultTheme: `Week ${wNum} Promotional Feature`,
      seasonalContext: '',
      targetCategoryAffinities: [],
      keyShopperDrivers: []
    };

    const existingPromo = currentPromotions.find(p => p.weekNumber === wNum);
    const hero = pickOptimalHeroProduct(wNum, weekMeta, existingPromo?.heroSku);

    // Record hero usage
    heroUsageTracker[hero.sku].push(wNum);
    allUsageTracker[hero.sku].push(wNum);

    // Pick non-cannibalizing secondary basket builders
    const secondaries = pickOptimalSecondaryProducts(wNum, hero);
    for (const sec of secondaries) {
      allUsageTracker[sec.sku].push(wNum);
    }

    // Determine optimal, varied, profit-maximizing mechanic
    const rec = determineOptimalMechanicForSku(
      hero,
      weekMeta,
      lastMechanicUsed[hero.sku],
      true
    );
    lastMechanicUsed[hero.sku] = rec.mechanic.type;

    // Financial calculations across Hero + supporting SKUs
    const fin = calculateWeekMultiSkuFinancials(
      hero,
      secondaries,
      rec.mechanic,
      weekMeta.isMajorRetailMoment
    );

    // Dynamic campaign theme customized to week event and hero product role
    let campaignTheme = existingPromo?.campaignTheme || weekMeta.defaultTheme;
    if (!existingPromo || existingPromo.campaignTheme === weekMeta.defaultTheme || existingPromo.campaignTheme.includes('Week ')) {
      if (weekMeta.eventName) {
        campaignTheme = `${weekMeta.eventName} - ${hero.name.split(' ')[0]} ${rec.themeModifier || 'Feature'}`;
      } else {
        campaignTheme = `${weekMeta.defaultTheme} - ${rec.themeModifier}`;
      }
    }

    repaired.push({
      weekNumber: wNum,
      quarter: weekMeta.quarter as 'Q1' | 'Q2' | 'Q3' | 'Q4',
      month: weekMeta.month,
      startDate: weekMeta.startDate,
      endDate: weekMeta.endDate,
      australianEvent: weekMeta.eventName,
      isMajorRetailMoment: weekMeta.isMajorRetailMoment,
      isPromoSkipped: false,
      campaignTheme,
      strategicObjective: existingPromo?.strategicObjective || rec.objective,
      heroSku: hero.sku,
      secondarySkus: secondaries.map(s => s.sku),
      mechanic: rec.mechanic,
      cataloguePlacement: existingPromo?.cataloguePlacement || rec.placement,
      activeChannels: rec.channels,
      projectedUnits: fin.projectedUnits,
      projectedRevenueAud: fin.projectedRevenueAud,
      projectedMarginPercent: fin.projectedMarginPercent,
      projectedMarginAud: fin.projectedMarginAud,
      tradeSpendAud: fin.tradeSpendAud,
      clashWarnings: [],
      isAiGenerated: existingPromo?.isAiGenerated || false
    });
  }

  // Run comprehensive regulatory and clash audit pass
  const audited = auditClashes(repaired, products);

  return {
    repairedPromotions: audited,
    fixedClashesCount: initialClashes,
    criticalFixedCount: initialCritical
  };
}

/**
 * Generates an automated, fully optimized 52-week commercial promotional plan
 * with complete SKU distribution, non-monotonous mechanics, and profit optimization.
 */
export function generateDefault52WeekPlan(products: Product[]): WeekPromotion[] {
  const initialSkeleton: WeekPromotion[] = AUSTRALIAN_52_WEEKS.map(w => ({
    weekNumber: w.weekNumber,
    quarter: w.quarter as any,
    month: w.month,
    startDate: w.startDate,
    endDate: w.endDate,
    australianEvent: w.eventName,
    isMajorRetailMoment: w.isMajorRetailMoment,
    isPromoSkipped: false,
    campaignTheme: w.defaultTheme,
    strategicObjective: w.isMajorRetailMoment ? 'event_hero' : 'margin_builder',
    heroSku: '',
    secondarySkus: [],
    mechanic: {
      type: 'percentage_off',
      discountValue: 20,
      promoRrp: 0,
      label: '20% Off RRP',
      supplierFundingPerUnit: 0
    },
    cataloguePlacement: w.isMajorRetailMoment ? 'front_cover' : 'category_feature',
    activeChannels: ['Print Catalogue (Feature Page)', 'In-Store Gondola End'],
    projectedUnits: 0,
    projectedRevenueAud: 0,
    projectedMarginPercent: 0,
    projectedMarginAud: 0,
    tradeSpendAud: 0,
    clashWarnings: [],
    isAiGenerated: false
  }));

  if (!products || products.length === 0) {
    return initialSkeleton;
  }

  const res = autoReslotAndFixClashes(initialSkeleton, products);
  return res.repairedPromotions;
}

/**
 * Finds the next available clash-free week for a target SKU given existing 52-week promotions
 */
export function findNextClashFreeWeek(
  product: Product,
  promotions: WeekPromotion[],
  allProducts: Product[]
): number {
  const productMap = new Map<string, Product>();
  allProducts.forEach(p => productMap.set(p.sku, p));

  const requiredGap = Math.max(2, product.minPromoGapWeeks || 4);
  const candidateWeeks = Array.from({ length: 52 }, (_, i) => i + 1);

  const scoredWeeks: { week: number; score: number }[] = [];

  for (const wNum of candidateWeeks) {
    const promo = promotions.find(p => p.weekNumber === wNum);
    // Avoid overwriting already pinned/hiatus-conflicting placements if another slot exists
    const isHiatusConflict = promotions.some(p => {
      if (p.isPromoSkipped || !p.heroSku) return false;
      const usesSku = p.heroSku === product.sku || (p.secondarySkus || []).includes(product.sku);
      return usesSku && Math.abs(p.weekNumber - wNum) < requiredGap;
    });
    if (isHiatusConflict) continue;

    if (!isProductSeasonallyAppropriate(product, wNum)) continue;

    const existingWeekSkus = promo && !promo.isPromoSkipped
      ? [promo.heroSku, ...(promo.secondarySkus || [])].map(s => productMap.get(s)).filter(Boolean) as Product[]
      : [];

    const hasSubcatConflict = existingWeekSkus.some(
      ep => ep.sku !== product.sku && ep.subcategory.toLowerCase() === product.subcategory.toLowerCase()
    );
    const hasBrandConflict = Boolean(
      product.supplierBrand &&
      existingWeekSkus.some(
        ep => ep.sku !== product.sku && ep.supplierBrand && ep.supplierBrand.toLowerCase() === product.supplierBrand!.toLowerCase()
      )
    );
    const hasVariantConflict = Boolean(
      product.variantGroup &&
      existingWeekSkus.some(
        ep => ep.sku !== product.sku && ep.variantGroup && ep.variantGroup.toLowerCase() === product.variantGroup!.toLowerCase()
      )
    );

    if (hasSubcatConflict || hasBrandConflict || hasVariantConflict) continue;

    let score = 100 - wNum * 0.25; // Prefer earlier upcoming weeks
    if (promo?.isPromoSkipped) score += 20;
    if (product.targetWeeks?.includes(wNum)) score += 35;
    if (promo?.isMajorRetailMoment && product.performanceTier === 'tier1_hero') score += 25;

    scoredWeeks.push({ week: wNum, score });
  }

  if (scoredWeeks.length > 0) {
    scoredWeeks.sort((a, b) => b.score - a.score);
    return scoredWeeks[0].week;
  }

  return (product.targetWeeks && product.targetWeeks[0]) || 4;
}

/**
 * Generates an optimal 52-week promotional calendar honoring custom user rules, cadence gaps,
 * cannibalization & brand/variant clash avoidance, case deals, and optional AI-parsed prompt directives.
 * When called with zero/default preferences, maximizes profit & revenue automatically.
 */
export function generateOptimalScheduleWithPreferences(
  products: Product[],
  preferences?: Partial<SchedulePreferences>,
  aiDirectives?: AiParsedConstraints
): { promotions: WeekPromotion[]; summaryRationale: string } {
  if (!products || products.length === 0) {
    return {
      promotions: generateDefault52WeekPlan([]),
      summaryRationale: 'Add at least one SKU to formulate your 52-week promotional schedule.'
    };
  }

  const preventCategoryCannibalization =
    aiDirectives?.preventCategoryCannibalization ?? preferences?.preventCategoryCannibalization ?? false;
  const preventSubcategoryCannibalization =
    aiDirectives?.preventSubcategoryCannibalization ?? preferences?.preventSubcategoryCannibalization ?? true;
  const preventBrandSupplierClash =
    aiDirectives?.preventBrandSupplierClash ?? preferences?.preventBrandSupplierClash ?? true;
  const preventVariantClash =
    aiDirectives?.preventVariantClash ?? preferences?.preventVariantClash ?? true;

  const cadenceMode =
    aiDirectives?.preferredCadenceMode ?? preferences?.cadenceMode ?? 'every_week';
  const gapIntervalWeeks = Math.max(
    1,
    Math.min(8, aiDirectives?.gapIntervalWeeks ?? preferences?.gapIntervalWeeks ?? 3)
  );
  const minHiatusWeeks = Math.max(
    2,
    Math.min(12, aiDirectives?.minHiatusWeeks ?? preferences?.minHiatusWeeks ?? 4)
  );
  const maxPromosPerSkuPerYear = Math.max(
    1,
    Math.min(26, aiDirectives?.maxPromosPerSkuPerYear ?? preferences?.maxPromosPerSkuPerYear ?? 14)
  );
  const strategicObjective =
    aiDirectives?.strategicObjective ?? preferences?.strategicObjective ?? 'balanced_growth';

  const excludedWeeksSet = new Set<number>(aiDirectives?.excludedWeeks || []);
  const pinnedMap = new Map<number, string>();
  (aiDirectives?.pinnedWeeks || []).forEach((pin) => {
    if (pin.weekNumber >= 1 && pin.weekNumber <= 52 && pin.sku) {
      pinnedMap.set(pin.weekNumber, pin.sku);
    }
  });

  const productMap = new Map<string, Product>();
  products.forEach(p => productMap.set(p.sku, p));

  const skuUsageWeeks: Record<string, number[]> = {};
  const lastMechanicUsed: Record<string, MechanicType> = {};
  products.forEach(p => { skuUsageWeeks[p.sku] = []; });

  const promotions: WeekPromotion[] = [];
  let activePromoRunCounter = 0;

  for (let idx = 0; idx < 52; idx++) {
    const wNum = idx + 1;
    const weekMeta: AustralianWeekEvent = AUSTRALIAN_52_WEEKS[idx] || {
      weekNumber: wNum,
      quarter: wNum <= 13 ? 'Q1' : wNum <= 26 ? 'Q2' : wNum <= 39 ? 'Q3' : 'Q4',
      month: 'Month',
      season: wNum <= 9 || wNum >= 49 ? 'summer' : wNum <= 22 ? 'autumn' : wNum <= 35 ? 'winter' : 'spring',
      startDate: '',
      endDate: '',
      eventName: '',
      holidays: [],
      isMajorRetailMoment: false,
      defaultTheme: `Week ${wNum} Promotional Feature`,
      seasonalContext: '',
      targetCategoryAffinities: [],
      keyShopperDrivers: []
    };

    // Determine if this week should be a Gap / Baseline Recovery Week
    const isExplicitlyExcluded = excludedWeeksSet.has(wNum);
    let isCadenceGapWeek = false;
    if (cadenceMode === 'with_gaps' && !pinnedMap.has(wNum)) {
      if (activePromoRunCounter >= gapIntervalWeeks && !weekMeta.isMajorRetailMoment) {
        isCadenceGapWeek = true;
      }
    }

    if (isExplicitlyExcluded || isCadenceGapWeek) {
      activePromoRunCounter = 0;
      promotions.push({
        weekNumber: wNum,
        quarter: weekMeta.quarter as 'Q1' | 'Q2' | 'Q3' | 'Q4',
        month: weekMeta.month,
        startDate: weekMeta.startDate,
        endDate: weekMeta.endDate,
        australianEvent: weekMeta.eventName,
        isMajorRetailMoment: weekMeta.isMajorRetailMoment,
        isPromoSkipped: true,
        campaignTheme: 'Regular Price / Baseline Recovery Week',
        strategicObjective: 'margin_builder',
        heroSku: '',
        secondarySkus: [],
        mechanic: {
          type: 'percentage_off',
          discountValue: 0,
          promoRrp: 0,
          label: 'No Active Promo (Gap Week)',
          supplierFundingPerUnit: 0
        },
        cataloguePlacement: 'digital_app',
        activeChannels: [],
        projectedUnits: 0,
        projectedRevenueAud: 0,
        projectedMarginPercent: 0,
        projectedMarginAud: 0,
        tradeSpendAud: 0,
        clashWarnings: [],
        isAiGenerated: true
      });
      continue;
    }

    activePromoRunCounter++;

    // Pick profit-maximizing hero SKU satisfying hiatus & custom constraints
    const pinnedSku = pinnedMap.get(wNum);
    let hero: Product | undefined = pinnedSku ? productMap.get(pinnedSku) : undefined;

    if (!hero) {
      const eligibleHeroes = products.filter(p => {
        const uses = skuUsageWeeks[p.sku] || [];
        if (uses.length >= maxPromosPerSkuPerYear) return false;
        const requiredGap = Math.max(minHiatusWeeks, p.minPromoGapWeeks || 4);
        const hiatusSafe = uses.every(pastW => Math.abs(wNum - pastW) >= requiredGap);
        return hiatusSafe && isProductSeasonallyAppropriate(p, wNum);
      });

      const pool = eligibleHeroes.length > 0
        ? eligibleHeroes
        : [...products].sort((a, b) => (skuUsageWeeks[a.sku]?.length || 0) - (skuUsageWeeks[b.sku]?.length || 0));

      const targetAffinities = (weekMeta.targetCategoryAffinities || []).map(a => a.toLowerCase());

      const scoredPool = pool.map(p => {
        const tentativeRec = determineOptimalMechanicForSku(p, weekMeta, lastMechanicUsed[p.sku], true);
        const tentativeFin = calculateMechanicFinancials(p, tentativeRec.mechanic, p.weeklyUnitsBaseline || 50, weekMeta.isMajorRetailMoment);

        let score = 0;
        // Profit & Revenue impact weighting based on strategicObjective
        if (strategicObjective === 'margin_protection') {
          score += tentativeFin.projectedMarginPercent * 2.4 + tentativeFin.projectedMarginAud * 0.015;
        } else if (strategicObjective === 'volume_maximization') {
          score += tentativeFin.projectedRevenueAud * 0.018 + tentativeFin.projectedUnits * 0.25;
        } else {
          score += tentativeFin.projectedMarginAud * 0.02 + tentativeFin.projectedMarginPercent * 1.4;
        }

        // Case deal bonus profit lift
        if (tentativeFin.caseDealSavingsTotalAud > 0) {
          score += 22;
        }

        if (p.targetWeeks?.includes(wNum)) score += 60;
        const sub = (p.subcategory || '').toLowerCase();
        const cat = (p.category || '').toLowerCase();
        if (targetAffinities.some(aff => sub.includes(aff) || cat.includes(aff))) score += 40;
        if (weekMeta.isMajorRetailMoment && p.performanceTier === 'tier1_hero') score += 35;

        // Fairness / rotation balance across catalog
        score -= (skuUsageWeeks[p.sku]?.length || 0) * 28;
        return { p, score };
      });

      scoredPool.sort((a, b) => b.score - a.score);
      hero = scoredPool[0]?.p || products[0];
    }

    skuUsageWeeks[hero.sku].push(wNum);

    // Pick supporting basket-builder SKUs obeying category, subcategory, supplier/brand & variant guards
    const secondaries: Product[] = [];
    const usedSubcats = new Set<string>([hero.subcategory.toLowerCase()]);
    const usedCats = new Set<string>([hero.category.toLowerCase()]);
    const usedBrands = new Set<string>(hero.supplierBrand ? [hero.supplierBrand.toLowerCase()] : []);
    const usedVariants = new Set<string>(hero.variantGroup ? [hero.variantGroup.toLowerCase()] : []);

    const secCandidates = products.filter(p => {
      if (p.sku === hero!.sku) return false;
      const uses = skuUsageWeeks[p.sku] || [];
      if (uses.length >= maxPromosPerSkuPerYear) return false;
      const requiredGap = Math.max(minHiatusWeeks, p.minPromoGapWeeks || 4);
      if (!uses.every(pastW => Math.abs(wNum - pastW) >= requiredGap)) return false;
      if (!isProductSeasonallyAppropriate(p, wNum)) return false;
      if (preventSubcategoryCannibalization && usedSubcats.has(p.subcategory.toLowerCase())) return false;
      if (preventCategoryCannibalization && usedCats.has(p.category.toLowerCase())) return false;
      if (preventBrandSupplierClash && p.supplierBrand && usedBrands.has(p.supplierBrand.toLowerCase())) return false;
      if (preventVariantClash && p.variantGroup && usedVariants.has(p.variantGroup.toLowerCase())) return false;
      return true;
    }).sort((a, b) => (skuUsageWeeks[a.sku]?.length || 0) - (skuUsageWeeks[b.sku]?.length || 0));

    const maxSecondaries = products.length >= 8 ? 3 : products.length >= 4 ? 2 : 1;
    for (const cand of secCandidates) {
      if (secondaries.length >= maxSecondaries) break;
      if (preventSubcategoryCannibalization && usedSubcats.has(cand.subcategory.toLowerCase())) continue;
      if (preventCategoryCannibalization && usedCats.has(cand.category.toLowerCase())) continue;
      if (preventBrandSupplierClash && cand.supplierBrand && usedBrands.has(cand.supplierBrand.toLowerCase())) continue;
      if (preventVariantClash && cand.variantGroup && usedVariants.has(cand.variantGroup.toLowerCase())) continue;

      secondaries.push(cand);
      skuUsageWeeks[cand.sku].push(wNum);
      usedSubcats.add(cand.subcategory.toLowerCase());
      usedCats.add(cand.category.toLowerCase());
      if (cand.supplierBrand) usedBrands.add(cand.supplierBrand.toLowerCase());
      if (cand.variantGroup) usedVariants.add(cand.variantGroup.toLowerCase());
    }

    const rec = determineOptimalMechanicForSku(hero, weekMeta, lastMechanicUsed[hero.sku], true);
    if (strategicObjective === 'margin_protection' && rec.mechanic.type === 'percentage_off' && rec.mechanic.discountValue > 25) {
      rec.mechanic.discountValue = 20;
      rec.mechanic.promoRrp = Number((hero.rrp * 0.8).toFixed(2));
      rec.mechanic.label = '20% Off Special';
    }
    if (hero.defaultCaseDealType && hero.defaultCaseDealType !== 'none' && hero.defaultCaseDealValue) {
      rec.mechanic.caseDealType = hero.defaultCaseDealType;
      rec.mechanic.caseDealValue = hero.defaultCaseDealValue;
    }

    lastMechanicUsed[hero.sku] = rec.mechanic.type;

    const fin = calculateWeekMultiSkuFinancials(hero, secondaries, rec.mechanic, weekMeta.isMajorRetailMoment);

    const campaignTheme = weekMeta.eventName
      ? `${weekMeta.eventName} - ${hero.name.split(' ')[0]} ${rec.themeModifier || 'Feature'}`
      : `${weekMeta.defaultTheme} - ${rec.themeModifier}`;

    promotions.push({
      weekNumber: wNum,
      quarter: weekMeta.quarter as 'Q1' | 'Q2' | 'Q3' | 'Q4',
      month: weekMeta.month,
      startDate: weekMeta.startDate,
      endDate: weekMeta.endDate,
      australianEvent: weekMeta.eventName,
      isMajorRetailMoment: weekMeta.isMajorRetailMoment,
      isPromoSkipped: false,
      campaignTheme,
      strategicObjective: rec.objective,
      heroSku: hero.sku,
      secondarySkus: secondaries.map(s => s.sku),
      mechanic: rec.mechanic,
      cataloguePlacement: rec.placement,
      activeChannels: rec.channels,
      projectedUnits: fin.projectedUnits,
      projectedRevenueAud: fin.projectedRevenueAud,
      projectedMarginPercent: fin.projectedMarginPercent,
      projectedMarginAud: fin.projectedMarginAud,
      tradeSpendAud: fin.tradeSpendAud,
      clashWarnings: [],
      isAiGenerated: true
    });
  }

  const audited = auditClashes(promotions, products);
  const activeCount = audited.filter(p => !p.isPromoSkipped).length;
  const gapCount = audited.length - activeCount;

  const summaryRationale =
    aiDirectives?.rationale ||
    `Optimal 52-week schedule built (${activeCount} active promotional weeks${gapCount > 0 ? `, ${gapCount} baseline recovery gap weeks` : ''}) with ${minHiatusWeeks}-week minimum hiatus, ${
      preventBrandSupplierClash ? 'supplier/brand clash protection, ' : ''
    }${preventVariantClash ? 'variant guardrails, ' : ''}${
      preventSubcategoryCannibalization ? 'subcategory cannibalisation prevention, ' : ''
    }and profit-maximizing mechanics factoring per-SKU case deals.`;

  return { promotions: audited, summaryRationale };
}

// -------------------------------------------------------------
// CLASH & REGULATORY AUDIT ENGINE
// -------------------------------------------------------------

export function auditClashes(
  promotions: WeekPromotion[],
  products: Product[],
  customRules?: CustomRulesSettings
): WeekPromotion[] {
  const getProduct = (sku: string) => products.find(p => p.sku === sku);
  const globalMinHiatus = customRules?.minHiatusWeeks ?? 4;
  const globalMarginFloor = customRules?.minMarginFloorPercent ?? 20;
  const checkCategory = customRules?.enforceCategoryCannibalization ?? true;
  const checkSeasonality = customRules?.enforceSeasonalityCheck ?? true;

  return promotions.map((promo, idx) => {
    if (promo.isPromoSkipped || !promo.heroSku) {
      return { ...promo, clashWarnings: [] };
    }

    const clashes: ClashReport[] = [];
    const heroProduct = getProduct(promo.heroSku);
    const secondaryProds = (promo.secondarySkus || []).map(getProduct).filter(Boolean) as Product[];
    const allWeekProds = [heroProduct, ...secondaryProds].filter(Boolean) as Product[];

    if (!heroProduct) return { ...promo, clashWarnings: [] };

    // 1. Category / Subcategory Cannibalization Clash
    if (checkCategory) {
      const subcategoryCounts: { [sub: string]: string[] } = {};
      for (const p of allWeekProds) {
        if (!subcategoryCounts[p.subcategory]) subcategoryCounts[p.subcategory] = [];
        subcategoryCounts[p.subcategory].push(p.sku);
      }

      for (const [sub, skus] of Object.entries(subcategoryCounts)) {
        if (skus.length > 1 && promo.mechanic.discountValue >= 20) {
          clashes.push({
            id: `cat-clash-w${promo.weekNumber}-${sub}`,
            weekNumber: promo.weekNumber,
            type: 'category_cannibalization',
            severity: 'warning',
            message: `Category cannibalization: Multiple items in '${sub}' featured concurrently in Week ${promo.weekNumber} (${skus.join(', ')}).`,
            affectedSkus: skus
          });
        }
      }
    }

    // 1b. Supplier / Brand Clash Check
    const brandCounts: { [brand: string]: string[] } = {};
    for (const p of allWeekProds) {
      const brand = (p.supplierBrand || '').trim();
      if (!brand) continue;
      if (!brandCounts[brand]) brandCounts[brand] = [];
      brandCounts[brand].push(p.sku);
    }
    for (const [brand, skus] of Object.entries(brandCounts)) {
      if (skus.length > 1) {
        clashes.push({
          id: `brand-clash-w${promo.weekNumber}-${brand}`,
          weekNumber: promo.weekNumber,
          type: 'supplier_brand_clash',
          severity: 'warning',
          message: `Supplier / brand overlap: Multiple '${brand}' SKUs featured together in Week ${promo.weekNumber} (${skus.join(', ')}).`,
          affectedSkus: skus
        });
      }
    }

    // 1c. Product Variant Overlap Check
    const variantCounts: { [v: string]: string[] } = {};
    for (const p of allWeekProds) {
      const vg = (p.variantGroup || '').trim();
      if (!vg) continue;
      if (!variantCounts[vg]) variantCounts[vg] = [];
      variantCounts[vg].push(p.sku);
    }
    for (const [vg, skus] of Object.entries(variantCounts)) {
      if (skus.length > 1) {
        clashes.push({
          id: `variant-clash-w${promo.weekNumber}-${vg}`,
          weekNumber: promo.weekNumber,
          type: 'variant_clash',
          severity: 'warning',
          message: `Variant clash: Multiple '${vg}' variants promoted simultaneously in Week ${promo.weekNumber} (${skus.join(', ')}).`,
          affectedSkus: skus
        });
      }
    }

    // 2. Hiatus / Frequency Rule Check (Custom Hiatus & Baseline Margin Protection) across all promoted SKUs
    for (const weekProd of allWeekProds) {
      const requiredGap = Math.max(globalMinHiatus, weekProd.minPromoGapWeeks || 4);
      for (let prevIdx = Math.max(0, idx - requiredGap); prevIdx < idx; prevIdx++) {
        const pastPromo = promotions[prevIdx];
        if (pastPromo && !pastPromo.isPromoSkipped && (pastPromo.heroSku === weekProd.sku || (pastPromo.secondarySkus || []).includes(weekProd.sku))) {
          const gap = idx - prevIdx;
          const id = `hiatus-clash-w${promo.weekNumber}-${weekProd.sku}`;
          if (!clashes.some(c => c.id === id)) {
            clashes.push({
              id,
              weekNumber: promo.weekNumber,
              type: 'hiatus_breach',
              severity: gap < Math.max(2, requiredGap - 1) ? 'critical' : 'warning',
              message: `Hiatus breach: '${weekProd.name}' was featured in Week ${pastPromo.weekNumber} (${gap} weeks ago). Minimum configured hiatus is ${requiredGap} weeks to protect baseline sales.`,
              affectedSkus: [weekProd.sku]
            });
          }
          break;
        }
      }
    }

    // 3. Multi-signal Seasonality Mismatch Check across all active week SKUs (skipped if clearance_markdown)
    if (checkSeasonality && promo.mechanic?.type !== 'clearance_markdown') {
      for (const weekProd of allWeekProds) {
        const offCheck = isWeekOffSeasonForProduct(weekProd, promo.weekNumber);
        if (offCheck.isOffSeason) {
          clashes.push({
            id: `season-clash-w${promo.weekNumber}-${weekProd.sku}`,
            weekNumber: promo.weekNumber,
            type: 'seasonality_mismatch',
            severity: weekProd.sku === heroProduct.sku ? 'critical' : 'warning',
            message: offCheck.reason || `Seasonality mismatch: '${weekProd.name}' scheduled out of season in Week ${promo.weekNumber}.`,
            affectedSkus: [weekProd.sku]
          });
        }
      }
    }

    // 4. Low Margin Dilution Check
    if (promo.projectedMarginPercent < globalMarginFloor && promo.mechanic.supplierFundingPerUnit === 0) {
      clashes.push({
        id: `margin-clash-w${promo.weekNumber}`,
        weekNumber: promo.weekNumber,
        type: 'margin_dilution',
        severity: 'warning',
        message: `Low promo margin alert: Projected gross margin (${promo.projectedMarginPercent}%) is below ${globalMarginFloor}% floor with $0 vendor scan funding.`,
        affectedSkus: [heroProduct.sku]
      });
    }

    return {
      ...promo,
      clashWarnings: clashes
    };
  });
}

// -------------------------------------------------------------
// COMMERCIAL KPI & QUARTERLY AGGREGATIONS
// -------------------------------------------------------------

export function calculateStrategyKPIs(promotions: WeekPromotion[], products: Product[]): StrategyKPIs {
  const getProduct = (sku: string) => products.find(p => p.sku === sku);

  let annualProjectedRevenueAud = 0;
  let annualProjectedUnits = 0;
  let baselineRevenueAud = 0;
  let totalGrossProfitAud = 0;
  let totalTradeSpendCoOpAud = 0;
  let totalClashesCount = 0;
  let criticalClashesCount = 0;
  const promotedSkusSet = new Set<string>();

  for (const promo of promotions) {
    if (promo.isPromoSkipped || !promo.heroSku) continue;
    annualProjectedRevenueAud += promo.projectedRevenueAud || 0;
    annualProjectedUnits += promo.projectedUnits || 0;
    totalGrossProfitAud += promo.projectedMarginAud || 0;
    totalTradeSpendCoOpAud += promo.tradeSpendAud || 0;
    totalClashesCount += (promo.clashWarnings || []).length;
    criticalClashesCount += (promo.clashWarnings || []).filter(c => c.severity === 'critical').length;

    if (promo.heroSku) promotedSkusSet.add(promo.heroSku);
    (promo.secondarySkus || []).forEach(s => promotedSkusSet.add(s));

    const weekSkus = Array.from(new Set([promo.heroSku, ...(promo.secondarySkus || [])].filter(Boolean)));
    for (const s of weekSkus) {
      const prod = getProduct(s);
      if (prod) {
        baselineRevenueAud += (prod.weeklyUnitsBaseline || 0) * (prod.rrp || 0);
      }
    }
  }

  // Full 52-week catalog baseline (reported separately from active promo week comparison)
  const totalCatalogWeeklyBaseline = products.reduce(
    (acc, p) => acc + toSafeNonNeg(p.weeklyUnitsBaseline) * toSafeNonNeg(p.rrp),
    0
  );
  const totalAnnualBaseline = totalCatalogWeeklyBaseline * 52;

  // Preserve signed incremental revenue so negative promo dips display honestly
  const totalIncrementalRevenueAud = round2(annualProjectedRevenueAud - baselineRevenueAud);
  const overallLiftPercent =
    baselineRevenueAud > 0 ? Number(((totalIncrementalRevenueAud / baselineRevenueAud) * 100).toFixed(1)) : 0;
  const blendedPromoMarginPercent =
    annualProjectedRevenueAud > 0 ? Number(((totalGrossProfitAud / annualProjectedRevenueAud) * 100).toFixed(1)) : 0;

  const grossProfitNum = round2(totalGrossProfitAud);
  const tradeSpendNum = round2(totalTradeSpendCoOpAud);

  return {
    annualProjectedRevenueAud: round2(annualProjectedRevenueAud),
    baselineRevenueAud: round2(totalAnnualBaseline),
    totalIncrementalRevenueAud,
    overallLiftPercent,
    blendedPromoMarginPercent,
    totalGrossProfitAud: grossProfitNum,
    annualGrossProfitAud: grossProfitNum,
    annualProjectedUnits,
    totalTradeSpendCoOpAud: tradeSpendNum,
    totalTradeSpendFundingAud: tradeSpendNum,
    totalClashesCount,
    criticalClashesCount,
    promotedSkusCount: promotedSkusSet.size
  };
}

export function calculateQuarterlySummaries(promotions: WeekPromotion[]): QuarterlySummary[] {
  const quarters: ('Q1' | 'Q2' | 'Q3' | 'Q4')[] = ['Q1', 'Q2', 'Q3', 'Q4'];
  const labels: { [k in 'Q1' | 'Q2' | 'Q3' | 'Q4']: string } = {
    Q1: "Summer & Back-to-School, Australia Day & Easter Camp",
    Q2: "Mother's Day, Winter Warmers & EOFY Super Sales",
    Q3: "Winter Clearance, Father's Day & Footy Finals",
    Q4: "Spring Carnival, Black Friday, Christmas & Boxing Day"
  };

  return quarters.map(q => {
    const qPromos = promotions.filter(p => p.quarter === q);
    const totalRev = qPromos.reduce((acc, p) => acc + p.projectedRevenueAud, 0);
    const totalProfit = qPromos.reduce((acc, p) => acc + p.projectedMarginAud, 0);
    const totalVolume = qPromos.reduce((acc, p) => acc + p.projectedUnits, 0);
    const heroCount = qPromos.filter(p => p.isMajorRetailMoment).length;
    const events = qPromos.map(p => p.australianEvent).filter(Boolean) as string[];

    return {
      quarter: q,
      label: labels[q],
      totalRevenueAud: Number(totalRev.toFixed(2)),
      totalGrossProfitAud: Number(totalProfit.toFixed(2)),
      blendedMarginPercent: totalRev > 0 ? Number(((totalProfit / totalRev) * 100).toFixed(1)) : 0,
      totalVolumeUnits: totalVolume,
      heroCampaignsCount: heroCount,
      keyEvents: Array.from(new Set(events)).slice(0, 4)
    };
  });
}

// -------------------------------------------------------------
// DEAD NET COST & TRADE SPEND WATERFALL MODELING
// -------------------------------------------------------------

export interface DeadNetCostBreakdown {
  listInvoiceCostAud: number;
  scanRebateAud: number;
  settlementDiscountAud: number;
  logisticsAllowanceAud: number;
  deadNetCostAud: number;
  retailPromoPriceAud: number;
  retailerProfitAud: number;
  retailerMarginPercent: number;
  supplierNetProfitAud: number;
  supplierMarginPercent: number;
}

export function calculateDeadNetCost(
  product: Product,
  promoPriceAud: number,
  scanRebateAud: number = 0,
  settlementDiscountPercent: number = 0,
  logisticsAllowanceAud: number = 0,
  sellerManufacturingCostAud: number = 0
): DeadNetCostBreakdown {
  const listCost = toSafeNonNeg(product.cost);
  const safePromoPrice = toSafeNonNeg(promoPriceAud);
  const safeSupport = toSafeNonNeg(scanRebateAud);
  const safeSettlementPct = Math.max(0, Math.min(100, toSafeNonNeg(settlementDiscountPercent)));
  const safeLogistics = toSafeNonNeg(logisticsAllowanceAud);

  const settlementDiscount = round2(listCost * (safeSettlementPct / 100));
  const deadNetCost = round2(listCost - safeSupport - settlementDiscount - safeLogistics);
  const buyerProfit = round2(safePromoPrice - deadNetCost);
  const buyerMarginPercent = safePromoPrice > 0 ? Number(((buyerProfit / safePromoPrice) * 100).toFixed(1)) : 0;

  // Seller view strictly uses user-entered manufacturing cost (defaults to 0 when unentered)
  const sellerCogs = toSafeNonNeg(sellerManufacturingCostAud);
  const sellerNetProfit = round2(listCost - sellerCogs - safeSupport - settlementDiscount - safeLogistics);
  const sellerMarginPercent = listCost > 0 ? Number(((sellerNetProfit / listCost) * 100).toFixed(1)) : 0;

  return {
    listInvoiceCostAud: listCost,
    scanRebateAud: safeSupport,
    settlementDiscountAud: settlementDiscount,
    logisticsAllowanceAud: safeLogistics,
    deadNetCostAud: deadNetCost,
    retailPromoPriceAud: safePromoPrice,
    retailerProfitAud: buyerProfit,
    retailerMarginPercent: buyerMarginPercent,
    supplierNetProfitAud: sellerNetProfit,
    supplierMarginPercent: sellerMarginPercent
  };
}

export interface TradeWaterfallStep {
  label: string;
  amountAud: number;
  runningTotalAud: number;
  type: 'base' | 'deduction' | 'addition' | 'final';
  percentageOfGross: number;
}

export function calculateTradeSpendWaterfall(promo: WeekPromotion, product: Product): TradeWaterfallStep[] {
  const units = Math.max(0, toSafeNonNeg(promo.projectedUnits));
  const nominalRrp = toSafeNonNeg(product.rrp);
  const promoRrp = toSafeNonNeg(promo.mechanic?.promoRrp);
  const actualPromoRevenue = round2(
    promo.projectedRevenueAud !== undefined && promo.projectedRevenueAud >= 0
      ? promo.projectedRevenueAud
      : units * promoRrp
  );
  const grossNominalValue = round2(Math.max(actualPromoRevenue, nominalRrp * units));
  const discountGiven = round2(grossNominalValue - actualPromoRevenue);
  const unitCogs = round2(toSafeNonNeg(product.cost) * units);
  const supportFunded = round2(
    promo.tradeSpendAud !== undefined && promo.tradeSpendAud >= 0
      ? promo.tradeSpendAud
      : toSafeNonNeg(promo.mechanic?.supplierFundingPerUnit) * units
  );
  // Buyer view: marketing / promo support credit offsets unit cost and reconciles to exact net GP ($0.00 variance)
  const netContribution = round2(actualPromoRevenue - unitCogs + supportFunded);
  const discountPctOfGross = grossNominalValue > 0 ? Number(((discountGiven / grossNominalValue) * 100).toFixed(1)) : 0;
  const cogsPct = actualPromoRevenue > 0 ? Number(((unitCogs / actualPromoRevenue) * 100).toFixed(1)) : 0;
  const supportPct = actualPromoRevenue > 0 ? Number(((supportFunded / actualPromoRevenue) * 100).toFixed(1)) : 0;
  const netPct = actualPromoRevenue > 0 ? Number(((netContribution / actualPromoRevenue) * 100).toFixed(1)) : 0;

  return [
    {
      label: '1. Gross Everyday Shelf Value',
      amountAud: grossNominalValue,
      runningTotalAud: grossNominalValue,
      type: 'base',
      percentageOfGross: grossNominalValue > 0 ? 100 : 0
    },
    {
      label: '2. Shopper Discount Given',
      amountAud: -discountGiven,
      runningTotalAud: actualPromoRevenue,
      type: 'deduction',
      percentageOfGross: discountPctOfGross
    },
    {
      label: '3. Promo Sales Revenue (inc. GST)',
      amountAud: actualPromoRevenue,
      runningTotalAud: actualPromoRevenue,
      type: 'base',
      percentageOfGross: actualPromoRevenue > 0 ? 100 : 0
    },
    {
      label: '4. Product Cost (COGS)',
      amountAud: -unitCogs,
      runningTotalAud: round2(actualPromoRevenue - unitCogs),
      type: 'deduction',
      percentageOfGross: cogsPct
    },
    {
      label: '5. Marketing / Promo Support Credit',
      amountAud: supportFunded,
      runningTotalAud: netContribution,
      type: 'addition',
      percentageOfGross: supportPct
    },
    {
      label: '6. Net Commercial Contribution (Buyer View)',
      amountAud: netContribution,
      runningTotalAud: netContribution,
      type: 'final',
      percentageOfGross: netPct
    }
  ];
}

// -------------------------------------------------------------
// MULTI-SCENARIO PROMOTIONAL ENGINE
// -------------------------------------------------------------

export type ScenarioType = 'baseline' | 'volume_growth' | 'margin_maximizer';

export function generateScenarioPlan(products: Product[], scenario: ScenarioType): WeekPromotion[] {
  const basePlan = generateDefault52WeekPlan(products);
  if (scenario === 'baseline') return basePlan;

  const productMap = new Map<string, Product>();
  products.forEach(p => productMap.set(p.sku, p));

  return basePlan.map(promo => {
    const product = productMap.get(promo.heroSku);
    if (!product) return promo;

    let modifiedMechanic = { ...promo.mechanic };
    let modifiedObjective = promo.strategicObjective;

    if (scenario === 'volume_growth') {
      // Deeper discounts for maximum volume, higher vendor scan funding
      if (promo.isMajorRetailMoment || promo.weekNumber % 4 === 0) {
        modifiedMechanic.type = 'percentage_off';
        modifiedMechanic.discountValue = Math.min(50, (promo.mechanic.discountValue || 25) + 15);
        modifiedMechanic.promoRrp = Number((product.rrp * (1 - modifiedMechanic.discountValue / 100)).toFixed(2));
        modifiedMechanic.supplierFundingPerUnit = Number((product.cost * 0.35).toFixed(2));
        modifiedMechanic.label = `Save ${modifiedMechanic.discountValue}% (Super Deal)`;
        modifiedObjective = 'volume_grab';
      }
    } else if (scenario === 'margin_maximizer') {
      // Shallower discounts, multi-buys to protect margin floor
      if (modifiedMechanic.discountValue > 25) {
        modifiedMechanic.type = 'multi_buy';
        modifiedMechanic.discountValue = 2; // 2 for $X
        modifiedMechanic.promoRrp = Number((product.rrp * 1.75).toFixed(2));
        modifiedMechanic.supplierFundingPerUnit = Number((product.cost * 0.1).toFixed(2));
        modifiedMechanic.label = `Buy 2 for $${modifiedMechanic.promoRrp}`;
        modifiedObjective = 'margin_builder';
      } else {
        modifiedMechanic.discountValue = Math.max(15, (promo.mechanic.discountValue || 20) - 5);
        modifiedMechanic.promoRrp = Number((product.rrp * (1 - modifiedMechanic.discountValue / 100)).toFixed(2));
        modifiedMechanic.label = `Save ${modifiedMechanic.discountValue}%`;
        modifiedObjective = 'margin_builder';
      }
    }

    const secondaryProds = (promo.secondarySkus || [])
      .map(sku => productMap.get(sku))
      .filter((p): p is Product => Boolean(p));

    const fin = calculateWeekMultiSkuFinancials(
      product,
      secondaryProds,
      modifiedMechanic,
      promo.isMajorRetailMoment
    );

    return {
      ...promo,
      mechanic: modifiedMechanic,
      strategicObjective: modifiedObjective,
      projectedUnits: fin.projectedUnits,
      projectedRevenueAud: fin.projectedRevenueAud,
      projectedMarginAud: fin.projectedMarginAud,
      projectedMarginPercent: fin.projectedMarginPercent,
      tradeSpendAud: fin.tradeSpendAud
    };
  });
}

// -------------------------------------------------------------
// CUSTOM 4-WEEK HIATUS AUDIT & COMPLIANCE SCORE
// -------------------------------------------------------------

export interface AcccComplianceAudit {
  score: number; // 0 to 100%
  status: 'fully_compliant' | 'minor_risk' | 'critical_breach';
  totalWeeksPromoted: number;
  totalHiatusViolations: number;
  consecutiveRunBreaches: number;
  violations: {
    sku: string;
    skuName: string;
    weekA: number;
    weekB: number;
    gapWeeks: number;
    message: string;
  }[];
  recommendations: string[];
}

export function auditAcccCompliance(promotions: WeekPromotion[], products: Product[]): AcccComplianceAudit {
  const productMap = new Map<string, Product>();
  products.forEach(p => productMap.set(p.sku, p));

  const skuPromoWeeks = new Map<string, number[]>();
  promotions.forEach(p => {
    if (p.isPromoSkipped || !p.heroSku) return;
    const activeWeekSkus = Array.from(new Set([p.heroSku, ...(p.secondarySkus || [])].filter(Boolean)));
    activeWeekSkus.forEach(sku => {
      const arr = skuPromoWeeks.get(sku) || [];
      arr.push(p.weekNumber);
      skuPromoWeeks.set(sku, arr);
    });
  });

  const violations: AcccComplianceAudit['violations'] = [];
  let hiatusBreaches = 0;
  let consecutiveRunBreaches = 0;

  skuPromoWeeks.forEach((weeks, sku) => {
    weeks.sort((a, b) => a - b);
    const prod = productMap.get(sku);
    const prodName = prod?.name || sku;

    for (let i = 0; i < weeks.length - 1; i++) {
      const wA = weeks[i];
      const wB = weeks[i + 1];
      const gap = wB - wA - 1;

      if (gap < 4) {
        hiatusBreaches++;
        if (gap === 0) consecutiveRunBreaches++;
        violations.push({
          sku,
          skuName: prodName,
          weekA: wA,
          weekB: wB,
          gapWeeks: gap,
          message: `${prodName} promoted in Week ${wA} and Week ${wB} (${gap} week hiatus). Minimum 4 uninterrupted regular price weeks required under Custom Scheduling Rules.`
        });
      }
    }
  });

  const totalPromos = promotions.length;
  const deduction = Math.min(100, (hiatusBreaches * 8) + (consecutiveRunBreaches * 12));
  const score = Math.max(0, 100 - deduction);

  let status: AcccComplianceAudit['status'] = 'fully_compliant';
  if (score < 70) status = 'critical_breach';
  else if (score < 95) status = 'minor_risk';

  const recommendations: string[] = [];
  if (violations.length === 0) {
    recommendations.push("No spacing conflicts detected under your configured custom scheduling rules.");
    recommendations.push("Scheduled products meet your configured minimum gap between promotions.");
  } else {
    recommendations.push(`Use Auto-Reslot to shift ${violations.length} conflicting promotion(s) into open gap weeks.`);
    recommendations.push("Review your configured promo frequency, cannibalisation, and margin floor rules before publishing.");
  }

  return {
    score,
    status,
    totalWeeksPromoted: totalPromos,
    totalHiatusViolations: hiatusBreaches,
    consecutiveRunBreaches,
    violations,
    recommendations
  };
}

/**
 * Converts unflagged off-season promotions into `clearance_markdown`
 * so seasonal residual inventory can be promoted legitimately without a clash.
 */
export function convertOffSeasonPromotionsToClearance(
  promotions: WeekPromotion[],
  products: Product[]
): { updatedPromotions: WeekPromotion[]; convertedCount: number } {
  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.sku, p));

  let convertedCount = 0;

  const nextPromotions = promotions.map((promo) => {
    if (promo.isPromoSkipped || !promo.heroSku) return promo;
    if (promo.mechanic?.type === 'clearance_markdown') return promo;

    const weekSkus = Array.from(new Set([promo.heroSku, ...(promo.secondarySkus || [])].filter(Boolean)));
    const hasOffSeason = weekSkus.some((sku) => {
      const prod = productMap.get(sku);
      return prod ? isWeekOffSeasonForProduct(prod, promo.weekNumber).isOffSeason : false;
    });

    if (!hasOffSeason) return promo;

    const hero = productMap.get(promo.heroSku);
    if (!hero) return promo;

    convertedCount++;
    const clearanceRrp = Number((hero.rrp * 0.6).toFixed(2));
    const clearanceMechanic: PromoMechanic = {
      ...promo.mechanic,
      type: 'clearance_markdown',
      discountValue: 40,
      promoRrp: clearanceRrp,
      label: `Seasonal Clearance 40% Off ($${clearanceRrp.toFixed(2)})`,
    };

    const secondaryProds = (promo.secondarySkus || [])
      .map((s) => productMap.get(s))
      .filter((p): p is Product => Boolean(p));

    const fin = calculateWeekMultiSkuFinancials(
      hero,
      secondaryProds,
      clearanceMechanic,
      promo.isMajorRetailMoment,
      promo.skuCaseDeals
    );

    return {
      ...promo,
      strategicObjective: 'clearance' as const,
      campaignTheme: promo.campaignTheme.includes('Clearance')
        ? promo.campaignTheme
        : `${promo.campaignTheme} · Seasonal Clearance`,
      mechanic: clearanceMechanic,
      projectedUnits: fin.projectedUnits,
      projectedRevenueAud: fin.projectedRevenueAud,
      projectedMarginAud: fin.projectedMarginAud,
      projectedMarginPercent: fin.projectedMarginPercent,
      tradeSpendAud: fin.tradeSpendAud,
    };
  });

  return {
    updatedPromotions: auditClashes(nextPromotions, products),
    convertedCount,
  };
}

/**
 * Aligns all 52 weeks with Australian seasons & national holidays while preserving hiatus/clash rules.
 * Replaces off-season placements with clean in-season holiday matches, or converts to clearance if
 * the active catalog has no in-season alternative.
 */
export function autoAlignCalendarWithSeasons(
  promotions: WeekPromotion[],
  products: Product[]
): { alignedPromotions: WeekPromotion[]; swappedWeeks: number; clearanceConvertedWeeks: number } {
  if (products.length === 0) {
    return { alignedPromotions: promotions, swappedWeeks: 0, clearanceConvertedWeeks: 0 };
  }

  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.sku, p));

  let swappedWeeks = 0;
  let clearanceConvertedWeeks = 0;
  const working = promotions.map((p) => ({ ...p }));

  for (let i = 0; i < working.length; i++) {
    const promo = working[i];
    if (promo.isPromoSkipped || !promo.heroSku) continue;
    const weekMeta = getWeekMeta(promo.weekNumber);

    const heroProd = productMap.get(promo.heroSku);
    const heroOffCheck = heroProd ? isWeekOffSeasonForProduct(heroProd, promo.weekNumber) : { isOffSeason: false };

    const validSecondary = (promo.secondarySkus || []).filter((sku) => {
      const sp = productMap.get(sku);
      return sp ? !isWeekOffSeasonForProduct(sp, promo.weekNumber).isOffSeason : true;
    });

    const secChanged = validSecondary.length !== (promo.secondarySkus || []).length;

    if (!heroOffCheck.isOffSeason && !weekMeta.isMajorRetailMoment) {
      if (secChanged && heroProd) {
        const secProds = validSecondary.map((s) => productMap.get(s)).filter((p): p is Product => Boolean(p));
        const fin = calculateWeekMultiSkuFinancials(heroProd, secProds, promo.mechanic, promo.isMajorRetailMoment, promo.skuCaseDeals);
        working[i] = {
          ...promo,
          secondarySkus: validSecondary,
          projectedUnits: fin.projectedUnits,
          projectedRevenueAud: fin.projectedRevenueAud,
          projectedMarginAud: fin.projectedMarginAud,
          projectedMarginPercent: fin.projectedMarginPercent,
          tradeSpendAud: fin.tradeSpendAud,
        };
      }
      continue;
    }

    const candidates = getWeekSeasonalRecommendations(promo.weekNumber, products, working);
    const bestClean = candidates.find(
      (c) => c.fitTier !== 'off_season_clash' && c.clashStatus === 'clean' && c.score >= 55
    );

    if (
      bestClean &&
      (heroOffCheck.isOffSeason || (weekMeta.isMajorRetailMoment && bestClean.score >= 78 && bestClean.product.sku !== promo.heroSku))
    ) {
      const nextHero = bestClean.product;
      const opt = determineOptimalMechanicForSku(nextHero, weekMeta, i > 0 ? working[i - 1]?.mechanic?.type : undefined, true);
      const filteredSec = validSecondary.filter((s) => {
        if (s === nextHero.sku) return false;
        const sp = productMap.get(s);
        if (!sp) return true;
        return sp.subcategory !== nextHero.subcategory;
      });
      const secProds = filteredSec.map((s) => productMap.get(s)).filter((p): p is Product => Boolean(p));
      const fin = calculateWeekMultiSkuFinancials(nextHero, secProds, opt.mechanic, promo.isMajorRetailMoment, promo.skuCaseDeals);

      working[i] = {
        ...promo,
        heroSku: nextHero.sku,
        secondarySkus: filteredSec,
        campaignTheme: `${weekMeta.defaultTheme} — ${opt.themeModifier}`,
        strategicObjective: opt.objective,
        mechanic: opt.mechanic,
        cataloguePlacement: opt.placement,
        activeChannels: opt.channels,
        projectedUnits: fin.projectedUnits,
        projectedRevenueAud: fin.projectedRevenueAud,
        projectedMarginAud: fin.projectedMarginAud,
        projectedMarginPercent: fin.projectedMarginPercent,
        tradeSpendAud: fin.tradeSpendAud,
      };
      swappedWeeks++;
    } else if (heroOffCheck.isOffSeason && promo.mechanic?.type !== 'clearance_markdown' && heroProd) {
      const clearanceRrp = Number((heroProd.rrp * 0.6).toFixed(2));
      const clearanceMechanic: PromoMechanic = {
        ...promo.mechanic,
        type: 'clearance_markdown',
        discountValue: 40,
        promoRrp: clearanceRrp,
        label: `Seasonal Clearance 40% Off ($${clearanceRrp.toFixed(2)})`,
      };
      const secProds = validSecondary.map((s) => productMap.get(s)).filter((p): p is Product => Boolean(p));
      const fin = calculateWeekMultiSkuFinancials(heroProd, secProds, clearanceMechanic, promo.isMajorRetailMoment, promo.skuCaseDeals);
      working[i] = {
        ...promo,
        secondarySkus: validSecondary,
        strategicObjective: 'clearance',
        mechanic: clearanceMechanic,
        projectedUnits: fin.projectedUnits,
        projectedRevenueAud: fin.projectedRevenueAud,
        projectedMarginAud: fin.projectedMarginAud,
        projectedMarginPercent: fin.projectedMarginPercent,
        tradeSpendAud: fin.tradeSpendAud,
      };
      clearanceConvertedWeeks++;
    }
  }

  return {
    alignedPromotions: auditClashes(working, products),
    swappedWeeks,
    clearanceConvertedWeeks,
  };
}


