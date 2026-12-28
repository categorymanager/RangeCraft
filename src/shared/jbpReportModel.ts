import type { Product, StrategyKPIs, WeekPromotion } from '../types';
import { computeAudGstBreakdown } from './commercialCatalog';
import { applyGstDisplayMode, round1, round2, toSafeNonNeg } from './formulaEngine';

export type QuarterKey = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface QuarterBrandMeta {
  key: QuarterKey;
  weekRange: string;
  startWeek: number;
  endWeek: number;
  seasonLabel: string;
  demandDriver: string;
  pricingRationale: string;
  bgHex: string;
  inkHex: string;
  borderHex: string;
  bgRgb: [number, number, number];
  inkRgb: [number, number, number];
  borderRgb: [number, number, number];
}

export const RANGECRAFT_BRAND_RGB = {
  indigo: [59, 29, 143] as [number, number, number], // #3b1d8f
  indigoHover: [31, 13, 85] as [number, number, number], // #1f0d55
  inkPrimary: [29, 20, 64] as [number, number, number], // #1d1440
  inkMuted: [70, 58, 112] as [number, number, number], // #463a70
  inkDim: [97, 85, 140] as [number, number, number], // #61558c
  lilacBg: [239, 233, 255] as [number, number, number], // #efe9ff
  lilacSoft: [247, 244, 255] as [number, number, number], // #f7f4ff
  border: [217, 204, 255] as [number, number, number], // #d9ccff
  emerald: [20, 155, 99] as [number, number, number], // #149b63
  emeraldBg: [224, 248, 239] as [number, number, number],
  emeraldInk: [15, 59, 46] as [number, number, number],
  coral: [241, 99, 65] as [number, number, number], // #f16341
  crimson: [217, 45, 65] as [number, number, number],
  crimsonBg: [255, 235, 237] as [number, number, number],
  amberBg: [255, 244, 209] as [number, number, number],
  amberInk: [110, 68, 0] as [number, number, number],
};

export const QUARTER_META: Record<QuarterKey, QuarterBrandMeta> = {
  Q1: {
    key: 'Q1',
    weekRange: 'W1–W13',
    startWeek: 1,
    endWeek: 13,
    seasonLabel: 'Summer & Reset',
    demandDriver: 'Summer BBQ entertaining, Australia Day weekend, Back to School & Valentine’s gifting.',
    pricingRationale: 'Lead with hero price drops and multi-buy pantry builders while protecting core RRP post-Christmas.',
    bgHex: '#9df0d3',
    inkHex: '#0f3b2e',
    borderHex: '#6bd8b2',
    bgRgb: [157, 240, 211],
    inkRgb: [15, 59, 46],
    borderRgb: [107, 216, 178],
  },
  Q2: {
    key: 'Q2',
    weekRange: 'W14–W26',
    startWeek: 14,
    endWeek: 26,
    seasonLabel: 'Autumn & EOFY',
    demandDriver: 'Easter long weekend, Mother’s Day gifting, cooler weather transition & EOFY stocktake.',
    pricingRationale: 'Pair gifting bundles in May with disciplined EOFY clearance markdowns on slow-moving tail SKUs.',
    bgHex: '#b8e0ff',
    inkHex: '#0e3252',
    borderHex: '#84c5fa',
    bgRgb: [184, 224, 255],
    inkRgb: [14, 50, 82],
    borderRgb: [132, 197, 250],
  },
  Q3: {
    key: 'Q3',
    weekRange: 'W27–W39',
    startWeek: 27,
    endWeek: 39,
    seasonLabel: 'Winter & Finals',
    demandDriver: 'Winter comfort peaks, Father’s Day retail push & AFL/NRL Footy Finals entertaining.',
    pricingRationale: 'Preserve margin floors with shallower feature-page promos and co-op scan support on volume heroes.',
    bgHex: '#ffe58a',
    inkHex: '#3f2d00',
    borderHex: '#e9c75a',
    bgRgb: [255, 229, 138],
    inkRgb: [63, 45, 0],
    borderRgb: [233, 199, 90],
  },
  Q4: {
    key: 'Q4',
    weekRange: 'W40–W52',
    startWeek: 40,
    endWeek: 52,
    seasonLabel: 'Spring & Peak Festive',
    demandDriver: 'Spring entertaining, Halloween, Black Friday / Cyber Week & Christmas / Boxing Day peak.',
    pricingRationale: 'Concentrate funded front-cover placements on proven peak events while holding 4-week hiatus gaps.',
    bgHex: '#ffb884',
    inkHex: '#441b05',
    borderHex: '#e89659',
    bgRgb: [255, 184, 132],
    inkRgb: [68, 27, 5],
    borderRgb: [232, 150, 89],
  },
};

export function getQuarterForWeek(weekNumber: number): QuarterKey {
  if (weekNumber <= 13) return 'Q1';
  if (weekNumber <= 26) return 'Q2';
  if (weekNumber <= 39) return 'Q3';
  return 'Q4';
}

export function cleanProductTitle(rawName: string | undefined, fallbackSku: string): string {
  const cleaned = String(rawName || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-|/]+\s*$/, '')
    .trim();
  if (!cleaned) return fallbackSku || 'Unnamed product';
  return cleaned;
}

export function shortenForTable(text: string, maxLen = 38): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface NormalizedPromoRow {
  weekNumber: number;
  weekId: string;
  quarter: QuarterKey;
  month: string;
  startDate: string;
  endDate: string;
  campaignTheme: string;
  eventLabel: string;
  isMajorRetailMoment: boolean;
  isPromoSkipped: boolean;
  skuCode: string;
  cleanProductName: string;
  shortProductName: string;
  secondaryCount: number;
  category: string;
  rrp: number;
  unitPromoPrice: number;
  packPromoPrice: number | null;
  packSize: number;
  effectiveDiscountPct: number;
  discountBadgeLabel: string;
  mechanicType: string;
  mechanicSummary: string;
  projectedUnits: number;
  projectedRevenueAud: number;
  projectedMarginAud: number;
  projectedMarginPercent: number;
  tradeSpendAud: number;
  clashCount: number;
  hiatusClashCount: number;
  marginClashCount: number;
  clashSummary: string;
  buyerAction: string;
}

/**
 * Normalises a promotional week row so multi-buy pack sizes are never confused
 * with percentage discounts, unit promo prices always compare apples-to-apples
 * against single-unit RRP, and SKU codes/titles render cleanly without mashups.
 */
export function normalizePromoRowDisplay(
  promo: WeekPromotion,
  productMap: Map<string, Product>
): NormalizedPromoRow {
  const weekNumber = promo.weekNumber;
  const quarter = promo.quarter || getQuarterForWeek(weekNumber);
  const hero = productMap.get(promo.heroSku);
  const rrp = round2(toSafeNonNeg(hero?.rrp));
  const rawType = promo.mechanic?.type || 'percentage_off';
  const rawPromoRrp = round2(toSafeNonNeg(promo.mechanic?.promoRrp));
  const rawDiscountValue = toSafeNonNeg(promo.mechanic?.discountValue);
  const isSkipped = Boolean(promo.isPromoSkipped || !promo.heroSku);

  let packSize = 1;
  let packPromoPrice: number | null = null;
  let unitPromoPrice = rrp;
  let effectiveDiscountPct = 0;
  let mechanicSummary = promo.mechanic?.label || 'Feature';

  if (isSkipped) {
    unitPromoPrice = rrp;
    effectiveDiscountPct = 0;
    mechanicSummary = 'Regular price hiatus';
  } else if (rawType === 'multi_buy') {
    packSize = rawDiscountValue >= 2 && rawDiscountValue <= 12 ? Math.round(rawDiscountValue) : 2;
    const totalPackPrice = rawPromoRrp > 0 ? rawPromoRrp : rrp * packSize;
    packPromoPrice = round2(totalPackPrice);
    unitPromoPrice = round2(totalPackPrice / packSize);
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : 0;
    mechanicSummary = `${packSize} for $${packPromoPrice.toFixed(2)} ($${unitPromoPrice.toFixed(2)} ea)`;
  } else if (rawType === 'bogo') {
    packSize = 2;
    unitPromoPrice = rawPromoRrp > 0 && rawPromoRrp < rrp ? rawPromoRrp : round2(rrp * 0.5);
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : 50;
    mechanicSummary = `Buy 1 Get 1 (${effectiveDiscountPct}% eff.)`;
  } else if (rawType === 'bundle_gwp') {
    unitPromoPrice = rawPromoRrp > 0 ? rawPromoRrp : rrp;
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : 0;
    mechanicSummary = `Bundle / Bonus Gift`;
  } else if (rawType === 'price_drop') {
    unitPromoPrice = rawPromoRrp > 0 ? rawPromoRrp : rrp;
    const dollarOff = Math.max(0, round2(rrp - unitPromoPrice));
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : 0;
    mechanicSummary = dollarOff > 0 ? `Save $${dollarOff.toFixed(2)} ea` : (promo.mechanic?.label || 'Price drop');
  } else if (rawType === 'clearance_markdown') {
    unitPromoPrice = rawPromoRrp > 0 ? rawPromoRrp : round2(rrp * (1 - Math.min(95, rawDiscountValue) / 100));
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : Math.round(rawDiscountValue);
    mechanicSummary = `Clearance (${effectiveDiscountPct}% off)`;
  } else {
    unitPromoPrice = rawPromoRrp > 0 ? rawPromoRrp : round2(rrp * (1 - Math.min(95, rawDiscountValue) / 100));
    effectiveDiscountPct = rrp > 0 ? Math.max(0, Math.round(((rrp - unitPromoPrice) / rrp) * 100)) : Math.round(rawDiscountValue);
    mechanicSummary = effectiveDiscountPct > 0 ? `${effectiveDiscountPct}% Off RRP` : (promo.mechanic?.label || 'Feature');
  }

  const cleanName = cleanProductTitle(hero?.name, promo.heroSku);
  const secondaryUnique = Array.isArray(promo.secondarySkus)
    ? Array.from(new Set(promo.secondarySkus.filter((s) => s && s !== promo.heroSku)))
    : [];
  const clashes = Array.isArray(promo.clashWarnings) ? promo.clashWarnings : [];
  const hiatusClashCount = clashes.filter((c) => c.type === 'hiatus_breach').length;
  const marginClashCount = clashes.filter((c) => c.type === 'margin_dilution').length;

  let buyerAction = 'Confirm slot & POS';
  if (isSkipped) {
    buyerAction = 'Hold regular RRP';
  } else if (hiatusClashCount > 0) {
    buyerAction = 'Re-slot (hiatus gap)';
  } else if (marginClashCount > 0) {
    buyerAction = 'Request scan top-up';
  } else if (promo.isMajorRetailMoment) {
    buyerAction = 'Lock front-cover stock';
  } else if (rawType === 'clearance_markdown') {
    buyerAction = 'Clear tail stock';
  } else if (promo.tradeSpendAud > 0) {
    buyerAction = 'Verify scan claim';
  }

  return {
    weekNumber,
    weekId: `W${weekNumber}`,
    quarter,
    month: promo.month || '',
    startDate: promo.startDate || '',
    endDate: promo.endDate || '',
    campaignTheme: promo.campaignTheme || `Week ${weekNumber} Feature`,
    eventLabel: promo.australianEvent || '',
    isMajorRetailMoment: Boolean(promo.isMajorRetailMoment),
    isPromoSkipped: isSkipped,
    skuCode: promo.heroSku || '—',
    cleanProductName: isSkipped ? 'No promo scheduled' : cleanName,
    shortProductName: isSkipped ? 'No promo scheduled' : shortenForTable(cleanName, 36),
    secondaryCount: secondaryUnique.length,
    category: hero?.category || 'General',
    rrp,
    unitPromoPrice,
    packPromoPrice,
    packSize,
    effectiveDiscountPct,
    discountBadgeLabel: isSkipped ? '0%' : effectiveDiscountPct > 0 ? `-${effectiveDiscountPct}%` : '0%',
    mechanicType: rawType,
    mechanicSummary,
    projectedUnits: Math.max(0, Math.round(toSafeNonNeg(promo.projectedUnits))),
    projectedRevenueAud: round2(toSafeNonNeg(promo.projectedRevenueAud)),
    projectedMarginAud: round2(promo.projectedMarginAud || 0),
    projectedMarginPercent: round1(promo.projectedMarginPercent || 0),
    tradeSpendAud: round2(toSafeNonNeg(promo.tradeSpendAud)),
    clashCount: clashes.length,
    hiatusClashCount,
    marginClashCount,
    clashSummary: clashes.map((c) => c.message).join(' · '),
    buyerAction,
  };
}

export interface QuarterSummaryStats {
  quarter: QuarterKey;
  meta: QuarterBrandMeta;
  weeksCount: number;
  activeWeeksCount: number;
  revenueIncGst: number;
  revenueExGst: number;
  gstComponent: number;
  sharePercent: number;
  grossProfitIncGst: number;
  blendedMarginPercent: number;
  totalUnits: number;
  tradeSpendAud: number;
  clashCount: number;
  peakWeekId: string;
  peakWeekRevenue: number;
  keyEvents: string[];
  topMechanics: string[];
}

export interface ScenarioForecastRow {
  key: 'base' | 'promo' | 'stretch';
  label: string;
  subtitle: string;
  multiplier: number;
  revenueIncGst: number;
  revenueExGst: number;
  grossProfitIncGst: number;
  marginPercent: number;
  totalUnits: number;
  avgWeeklyUnits: number;
  peakWeekUnits: number;
  stockCoverBufferUnits: number;
  estWorkingCapitalAud: number;
}

export interface JbpReportDataset {
  rows: NormalizedPromoRow[];
  totals: {
    revenueIncGst: number;
    revenueExGst: number;
    revenueGst: number;
    grossProfitIncGst: number;
    grossProfitExGst: number;
    grossProfitGst: number;
    blendedMarginPercent: number;
    baselineRevenueIncGst: number;
    incrementalRevenueIncGst: number;
    overallLiftPercent: number;
    totalUnits: number;
    baselineUnitsEst: number;
    incrementalUnitsEst: number;
    tradeSpendCoOpAud: number;
    activeWeeksCount: number;
    skippedWeeksCount: number;
    clashesCount: number;
    criticalClashesCount: number;
    hiatusBreachesCount: number;
    marginFloorBreachesCount: number;
    uniqueHeroSkusCount: number;
    uniquePromotedSkusCount: number;
    peakWeek: NormalizedPromoRow | null;
    avgUnitCostAud: number;
    isReconciled: boolean;
    varianceVsKpiRevenue: number;
  };
  quarters: QuarterSummaryStats[];
  scenarios: ScenarioForecastRow[];
}

export function buildJbpReportDataset(opts: {
  promotions: WeekPromotion[];
  products: Product[];
  kpis?: StrategyKPIs;
  baseMultiplier?: number;
  stretchMultiplier?: number;
  minMarginFloorPercent?: number;
}): JbpReportDataset {
  const { promotions = [], products = [], kpis } = opts;
  const safeBaseMult = Number.isFinite(opts.baseMultiplier)
    ? Math.max(0.3, Math.min(1.0, Number(opts.baseMultiplier)))
    : 0.75;
  const safeStretchMult = Number.isFinite(opts.stretchMultiplier)
    ? Math.max(1.0, Math.min(2.0, Number(opts.stretchMultiplier)))
    : 1.2;
  const marginFloor = Number.isFinite(opts.minMarginFloorPercent)
    ? Math.max(0, Number(opts.minMarginFloorPercent))
    : 25;

  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.sku, p));

  const sortedPromos = [...promotions].sort((a, b) => a.weekNumber - b.weekNumber);
  const rows = sortedPromos.map((p) => normalizePromoRowDisplay(p, productMap));
  const activeRows = rows.filter((r) => !r.isPromoSkipped);

  const revenueIncGst = round2(activeRows.reduce((s, r) => s + r.projectedRevenueAud, 0));
  const grossProfitIncGst = round2(activeRows.reduce((s, r) => s + r.projectedMarginAud, 0));
  const totalUnits = Math.round(activeRows.reduce((s, r) => s + r.projectedUnits, 0));
  const tradeSpendCoOpAud = round2(activeRows.reduce((s, r) => s + r.tradeSpendAud, 0));
  const clashesCount = rows.reduce((s, r) => s + r.clashCount, 0);
  const hiatusBreachesCount = rows.reduce((s, r) => s + r.hiatusClashCount, 0);
  const marginFloorBreachesCount = activeRows.filter((r) => r.projectedMarginPercent < marginFloor).length;

  const criticalClashesCount = sortedPromos.reduce(
    (s, p) => s + (Array.isArray(p.clashWarnings) ? p.clashWarnings.filter((c) => c.severity === 'critical').length : 0),
    0
  );

  const revGstSplit = computeAudGstBreakdown(Math.max(0, revenueIncGst));
  const gpGstSplit = computeAudGstBreakdown(Math.max(0, grossProfitIncGst));
  const gpSign = grossProfitIncGst < 0 ? -1 : 1;

  const blendedMarginPercent =
    revenueIncGst > 0 ? round1((grossProfitIncGst / revenueIncGst) * 100) : round1(kpis?.blendedPromoMarginPercent ?? 0);

  const baselineRevenueIncGst = round2(
    kpis?.baselineRevenueAud && kpis.baselineRevenueAud > 0
      ? kpis.baselineRevenueAud
      : 0
  );
  const incrementalRevenueIncGst = round2(
    kpis?.totalIncrementalRevenueAud !== undefined
      ? kpis.totalIncrementalRevenueAud
      : Math.max(0, revenueIncGst - baselineRevenueIncGst)
  );
  const overallLiftPercent =
    kpis?.overallLiftPercent !== undefined && Number.isFinite(kpis.overallLiftPercent)
      ? round1(kpis.overallLiftPercent)
      : baselineRevenueIncGst > 0
      ? round1(((revenueIncGst - baselineRevenueIncGst) / baselineRevenueIncGst) * 100)
      : 0;

  const liftRatio = 1 + Math.max(0, overallLiftPercent) / 100;
  const baselineUnitsEst = totalUnits > 0 && liftRatio > 0 ? Math.round(totalUnits / liftRatio) : 0;
  const incrementalUnitsEst = Math.max(0, totalUnits - baselineUnitsEst);

  const heroSkuSet = new Set<string>();
  const allPromotedSet = new Set<string>();
  sortedPromos.forEach((p) => {
    if (!p.isPromoSkipped && p.heroSku) {
      heroSkuSet.add(p.heroSku);
      allPromotedSet.add(p.heroSku);
      (p.secondarySkus || []).forEach((s) => s && allPromotedSet.add(s));
    }
  });

  const peakWeek = activeRows.reduce<NormalizedPromoRow | null>(
    (best, row) => (!best || row.projectedRevenueAud > best.projectedRevenueAud ? row : best),
    null
  );

  const avgUnitCostAud =
    products.length > 0
      ? round2(products.reduce((s, p) => s + toSafeNonNeg(p.cost), 0) / products.length)
      : totalUnits > 0 && revenueIncGst > 0
      ? round2(Math.max(0, (revenueIncGst - grossProfitIncGst) / totalUnits))
      : 0;

  const kpiRev = kpis?.annualProjectedRevenueAud;
  const varianceVsKpiRevenue =
    typeof kpiRev === 'number' && Number.isFinite(kpiRev) ? round2(revenueIncGst - kpiRev) : 0;
  const isReconciled = Math.abs(varianceVsKpiRevenue) < 1;

  // Real Q1-Q4 aggregations (strictly sums to annual totals)
  const quarters: QuarterSummaryStats[] = (['Q1', 'Q2', 'Q3', 'Q4'] as QuarterKey[]).map((qKey) => {
    const qRows = rows.filter((r) => r.quarter === qKey);
    const qActive = qRows.filter((r) => !r.isPromoSkipped);
    const qRev = round2(qActive.reduce((s, r) => s + r.projectedRevenueAud, 0));
    const qGp = round2(qActive.reduce((s, r) => s + r.projectedMarginAud, 0));
    const qUnits = Math.round(qActive.reduce((s, r) => s + r.projectedUnits, 0));
    const qTrade = round2(qActive.reduce((s, r) => s + r.tradeSpendAud, 0));
    const qClashes = qRows.reduce((s, r) => s + r.clashCount, 0);
    const qPeak = qActive.reduce<NormalizedPromoRow | null>(
      (best, row) => (!best || row.projectedRevenueAud > best.projectedRevenueAud ? row : best),
      null
    );
    const qGst = computeAudGstBreakdown(Math.max(0, qRev));

    const eventSet = new Set<string>();
    qActive.forEach((r) => {
      if (r.eventLabel) eventSet.add(r.eventLabel);
      else if (r.isMajorRetailMoment && r.campaignTheme) eventSet.add(r.campaignTheme);
    });
    const mechanicCounts = new Map<string, number>();
    qActive.forEach((r) => {
      const label =
        r.mechanicType === 'multi_buy'
          ? 'Multi-buy'
          : r.mechanicType === 'price_drop'
          ? 'Price drop'
          : r.mechanicType === 'clearance_markdown'
          ? 'Clearance'
          : r.mechanicType === 'bundle_gwp'
          ? 'Bundle / GWP'
          : r.mechanicType === 'bogo'
          ? 'BOGO'
          : '% Off RRP';
      mechanicCounts.set(label, (mechanicCounts.get(label) || 0) + 1);
    });
    const topMechanics = Array.from(mechanicCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => `${name} (${count}w)`);

    return {
      quarter: qKey,
      meta: QUARTER_META[qKey],
      weeksCount: qRows.length,
      activeWeeksCount: qActive.length,
      revenueIncGst: qRev,
      revenueExGst: qGst.subtotalExGstAud,
      gstComponent: qGst.gstAud,
      sharePercent: revenueIncGst > 0 ? round1((qRev / revenueIncGst) * 100) : 0,
      grossProfitIncGst: qGp,
      blendedMarginPercent: qRev > 0 ? round1((qGp / qRev) * 100) : 0,
      totalUnits: qUnits,
      tradeSpendAud: qTrade,
      clashCount: qClashes,
      peakWeekId: qPeak ? qPeak.weekId : '—',
      peakWeekRevenue: qPeak ? qPeak.projectedRevenueAud : 0,
      keyEvents: Array.from(eventSet).slice(0, 3),
      topMechanics,
    };
  });

  // Scenario forecast bands (Base / Promo Plan / Stretch)
  const buildScenario = (
    key: ScenarioForecastRow['key'],
    label: string,
    subtitle: string,
    mult: number,
    bufferRatio: number
  ): ScenarioForecastRow => {
    const rev = round2(revenueIncGst * mult);
    const gp = round2(grossProfitIncGst * mult);
    const units = Math.round(totalUnits * mult);
    const avgWk = activeRows.length > 0 ? Math.round(units / activeRows.length) : 0;
    const peakUnits = Math.round((peakWeek?.projectedUnits || 0) * mult);
    const stockBuffer = Math.round(peakUnits * bufferRatio);
    const avgWkCostAud = activeRows.length > 0 ? round2((units / activeRows.length) * avgUnitCostAud * (1 + bufferRatio * 0.5)) : 0;

    return {
      key,
      label,
      subtitle,
      multiplier: round2(mult),
      revenueIncGst: rev,
      revenueExGst: applyGstDisplayMode(rev, 'ex_gst'),
      grossProfitIncGst: gp,
      marginPercent: rev > 0 ? round1((gp / rev) * 100) : 0,
      totalUnits: units,
      avgWeeklyUnits: avgWk,
      peakWeekUnits: peakUnits,
      stockCoverBufferUnits: stockBuffer,
      estWorkingCapitalAud: avgWkCostAud,
    };
  };

  const scenarios: ScenarioForecastRow[] = [
    buildScenario('base', 'Base Case', 'Lower demand / softer lift assumption', safeBaseMult, 0.1),
    buildScenario('promo', 'Planned Promo', 'Live 52-week scheduled forecast', 1, 0.2),
    buildScenario('stretch', 'Stretch Case', 'Peak footfall / strong display execution', safeStretchMult, 0.35),
  ];

  return {
    rows,
    totals: {
      revenueIncGst,
      revenueExGst: revGstSplit.subtotalExGstAud,
      revenueGst: revGstSplit.gstAud,
      grossProfitIncGst,
      grossProfitExGst: round2(gpSign * gpGstSplit.subtotalExGstAud),
      grossProfitGst: round2(gpSign * gpGstSplit.gstAud),
      blendedMarginPercent,
      baselineRevenueIncGst,
      incrementalRevenueIncGst,
      overallLiftPercent,
      totalUnits,
      baselineUnitsEst,
      incrementalUnitsEst,
      tradeSpendCoOpAud,
      activeWeeksCount: activeRows.length,
      skippedWeeksCount: rows.length - activeRows.length,
      clashesCount,
      criticalClashesCount,
      hiatusBreachesCount,
      marginFloorBreachesCount,
      uniqueHeroSkusCount: heroSkuSet.size,
      uniquePromotedSkusCount: allPromotedSet.size,
      peakWeek,
      avgUnitCostAud,
      isReconciled,
      varianceVsKpiRevenue,
    },
    quarters,
    scenarios,
  };
}
