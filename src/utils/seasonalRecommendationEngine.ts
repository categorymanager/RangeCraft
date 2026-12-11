import { Product, WeekPromotion } from '../types';
import { AUSTRALIAN_52_WEEKS, AustralianSeason, AustralianWeekEvent } from '../data/calendarEvents';

export interface ProductSeasonalProfile {
  seasons: AustralianSeason[];
  offSeasons: AustralianSeason[];
  matchedHolidayKeywords: string[];
  seasonalLabel: string;
  isAllYear: boolean;
}

export interface SeasonalRecommendationItem {
  product: Product;
  weekNumber: number;
  score: number; // 0 to 100
  fitTier: 'prime_holiday' | 'strong_season' | 'neutral' | 'off_season_clash';
  matchedHolidays: string[];
  reasons: string[];
  clashStatus: 'clean' | 'hiatus_risk' | 'category_overlap' | 'off_season';
  clashDetail?: string;
}

export interface OffSeasonConflictItem {
  weekNumber: number;
  month: string;
  season: AustralianSeason;
  eventName: string;
  promo: WeekPromotion;
  product: Product;
  reason: string;
  isClearanceFlagged: boolean;
}

export interface CalendarSeasonalInsightsSummary {
  alignmentScore: number; // 0..100
  alignedWeeksCount: number;
  offSeasonConflicts: OffSeasonConflictItem[];
  holidayCoverageGaps: Array<{
    weekNumber: number;
    eventName: string;
    holidays: string[];
    bestMatches: SeasonalRecommendationItem[];
  }>;
  topRecommendations: SeasonalRecommendationItem[];
}

function getCombinedProductText(product: Product): string {
  return [
    product.name,
    product.category,
    product.subcategory,
    product.seasonalPeak,
    product.description || '',
    ...(product.tags || []),
  ]
    .join(' ')
    .toLowerCase();
}

const WINTER_REGEX = /\b(heater|heaters|heating|radiant|oil column|electric blanket|flannel|winter|puffer|parka|down jacket|beanie|gloves|scarf|thermal|merino|firepit|fire pit|slow cooker|soup|snow|ski|alpine|warmth|hearth)\b/i;
const SUMMER_REGEX = /\b(fan|fans|pedestal fan|air con|aircon|evaporative cooling|cooling|beach|cabana|umbrella|sunscreen|sunblock|spf|pool|swimwear|boardshorts|bikini|esky|cooler|hydration|ice box|mosquito|insect repellent|citronella|barbecue|bbq|summer)\b/i;
const TRANSITIONAL_OUTDOOR_REGEX = /\b(bbq|barbecue|grill|charcoal|firelighter|outdoor|patio|camping|camp|picnic|gazebo|garden)\b/i;

const HOLIDAY_SIGNALS: Array<{
  id: string;
  label: string;
  keywords: RegExp;
  weekNumbers: number[];
}> = [
  {
    id: 'pancake_day',
    label: 'National Pancake Day',
    keywords: /\b(pancake|maple syrup|syrup|waffle|crepe|flour|batter|breakfast|brunch|jam|spread|honey|topping|griddle|frypan|skillet)\b/i,
    weekNumbers: [7, 19, 51],
  },
  {
    id: 'australia_day',
    label: 'Australia Day',
    keywords: /\b(australia day|bbq|barbecue|charcoal|esky|cooler|snag|sausage|beer|cider|soda|chips|snack|beach|cabana|speaker|camping|outdoor)\b/i,
    weekNumbers: [4],
  },
  {
    id: 'valentines',
    label: "Valentine's Day",
    keywords: /\b(valentine|chocolate|truffle|praline|fragrance|perfume|rose|linen|sheets|gift|espresso|coffee)\b/i,
    weekNumbers: [7],
  },
  {
    id: 'easter',
    label: 'Easter Long Weekend',
    keywords: /\b(easter|hot cross|chocolate|egg|bunny|camp|camping|firelighter|bbq|cooler|rain|seafood|baking)\b/i,
    weekNumbers: [13, 14],
  },
  {
    id: 'anzac',
    label: 'Anzac Day',
    keywords: /\b(anzac|biscuit|oats|golden syrup|baking|camp|outdoor|breakfast)\b/i,
    weekNumbers: [16, 17],
  },
  {
    id: 'mothers_day',
    label: "Mother's Day",
    keywords: /\b(mother|mum|espresso|coffee|tea|mug|linen|quilt|bedding|chocolate|gift|kitchen|mixer|cookware|skincare|candle)\b/i,
    weekNumbers: [18, 19],
  },
  {
    id: 'winter_warmers',
    label: 'Winter Warmers & Cold Snap',
    keywords: WINTER_REGEX,
    weekNumbers: [18, 20, 21, 22, 23, 25, 26, 28, 29],
  },
  {
    id: 'eofy',
    label: 'EOFY Tax Time',
    keywords: /\b(eofy|tax|power tool|drill|toolkit|saw|laptop|tv|television|vacuum|appliance|espresso|hardware|office)\b/i,
    weekNumbers: [23, 24, 25, 26],
  },
  {
    id: 'world_chocolate_day',
    label: 'World Chocolate Day',
    keywords: /\b(chocolate|cocoa|fudge|brownie|biscuit|confectionery|candy|sweet|treat)\b/i,
    weekNumbers: [27],
  },
  {
    id: 'beer_day',
    label: 'International Beer Day',
    keywords: /\b(beer|lager|ale|ipa|cider|ginger beer|craft|pretzel|chips|jerky|nuts|snacks|cooler)\b/i,
    weekNumbers: [32],
  },
  {
    id: 'fathers_day',
    label: "Father's Day",
    keywords: /\b(father|dad|drill|tool|hardware|bbq|grill|speaker|audio|headphone|coffee|beer|whisky|jerky|gift)\b/i,
    weekNumbers: [34, 35, 36],
  },
  {
    id: 'footy_finals',
    label: 'Footy Finals & Grand Final',
    keywords: /\b(footy|final|tv|television|soundbar|chips|corn chips|dip|soda|beer|pizza|pie|bbq|snacks|confectionery)\b/i,
    weekNumbers: [36, 37, 39],
  },
  {
    id: 'spring_clean',
    label: 'National Spring Clean',
    keywords: /\b(vacuum|floorcare|mop|cleaner|detergent|bleach|laundry|pest|spray|storage|organis|pressure washer)\b/i,
    weekNumbers: [38, 39],
  },
  {
    id: 'coffee_day',
    label: 'International Coffee Day',
    keywords: /\b(coffee|espresso|latte|barista|beans|pods|capsule|grinder|frother|kettle|mug)\b/i,
    weekNumbers: [40],
  },
  {
    id: 'halloween',
    label: 'Halloween',
    keywords: /\b(halloween|trick|lolly|lollies|candy|chocolate|confectionery|pumpkin|party|soda)\b/i,
    weekNumbers: [42, 43, 44],
  },
  {
    id: 'melbourne_cup',
    label: 'Melbourne Cup',
    keywords: /\b(cup|carnival|sparkling|beverage|cheese|cracker|platter|chips|cooler|bbq)\b/i,
    weekNumbers: [44],
  },
  {
    id: 'black_friday',
    label: 'Black Friday & Cyber Week',
    keywords: /\b(black friday|cyber|tv|television|speaker|vacuum|espresso|power tool|headphone|tech|gift|appliance)\b/i,
    weekNumbers: [46, 47, 48],
  },
  {
    id: 'christmas_boxing',
    label: 'Christmas & Boxing Day',
    keywords: /\b(christmas|xmas|boxing day|festive|gift|hamper|seafood|esky|cooler|beach|cabana|speaker|bbq|chocolate|beverage)\b/i,
    weekNumbers: [49, 50, 51, 52],
  },
];

/**
 * Classifies any product into Australian seasons & national/retail holidays
 * using category, subcategory, name, description, tags, and seasonalPeak.
 */
export function classifyProductSeasonAndHolidays(product: Product): ProductSeasonalProfile {
  const text = getCombinedProductText(product);
  const peak = (product.seasonalPeak || '').toLowerCase();

  const isWinterExplicit =
    WINTER_REGEX.test(text) ||
    peak.includes('winter') ||
    peak.includes('snow') ||
    peak.includes('heating') ||
    peak.includes('chill');

  const isSummerStrict =
    SUMMER_REGEX.test(text) ||
    peak.includes('summer') ||
    peak.includes('australia day') ||
    peak.includes('beach');

  // BBQ & outdoor gear works best in Summer & Spring (and mild Autumn), whereas heaters/puffers clash in Summer
  const isBbqOrCamping = TRANSITIONAL_OUTDOOR_REGEX.test(text);

  const seasons = new Set<AustralianSeason>();
  const offSeasons = new Set<AustralianSeason>();

  if (isWinterExplicit && !isSummerStrict) {
    seasons.add('winter');
    seasons.add('autumn');
    offSeasons.add('summer');
  } else if (isSummerStrict && !isWinterExplicit) {
    seasons.add('summer');
    seasons.add('spring');
    // Beach, pools, and fans are strictly off-season in Winter; BBQs/camping are acceptable in Autumn/Spring
    if (/\b(beach|cabana|swim|pool|fan|cooling|air con|sunscreen|spf)\b/i.test(text) && !isBbqOrCamping) {
      offSeasons.add('winter');
    } else if (!isBbqOrCamping) {
      offSeasons.add('winter');
    }
  } else if (isBbqOrCamping) {
    seasons.add('summer');
    seasons.add('spring');
    seasons.add('autumn');
  }

  // Spring signals
  if (/\b(spring|clean|vacuum|mop|garden|allergy|linen)\b/i.test(text) || peak.includes('spring')) {
    seasons.add('spring');
  }
  if (/\b(autumn|easter|rain|shell|anzac)\b/i.test(text) || peak.includes('autumn')) {
    seasons.add('autumn');
  }

  const matchedHolidayKeywords: string[] = [];
  for (const sig of HOLIDAY_SIGNALS) {
    if (sig.keywords.test(text)) {
      matchedHolidayKeywords.push(sig.label);
    }
  }

  const isAllYear =
    seasons.size === 0 ||
    peak.includes('all year') ||
    peak.includes('year round') ||
    peak.includes('evergreen');

  if (seasons.size === 0) {
    seasons.add('summer');
    seasons.add('autumn');
    seasons.add('winter');
    seasons.add('spring');
  }

  let seasonalLabel = 'Year-Round Trade';
  if (offSeasons.has('summer')) seasonalLabel = 'Autumn / Winter Peak';
  else if (offSeasons.has('winter')) seasonalLabel = 'Spring / Summer Peak';
  else if (seasons.has('summer') && seasons.has('spring') && !seasons.has('winter')) seasonalLabel = 'Warm Weather / Outdoor';

  return {
    seasons: Array.from(seasons),
    offSeasons: Array.from(offSeasons),
    matchedHolidayKeywords,
    seasonalLabel,
    isAllYear: isAllYear && offSeasons.size === 0,
  };
}

export function getWeekMeta(weekNumber: number): AustralianWeekEvent {
  return AUSTRALIAN_52_WEEKS.find((w) => w.weekNumber === weekNumber) || AUSTRALIAN_52_WEEKS[0];
}

export function isWeekOffSeasonForProduct(product: Product, weekNumber: number): {
  isOffSeason: boolean;
  reason?: string;
} {
  const week = getWeekMeta(weekNumber);
  const profile = classifyProductSeasonAndHolidays(product);

  // Explicit Peak Winter goods in Summer (e.g. Week 48-52, 1-8)
  if (profile.offSeasons.includes(week.season)) {
    if (week.season === 'summer') {
      return {
        isOffSeason: true,
        reason: `${product.name} is a ${profile.seasonalLabel} item slotted in peak Australian summer (Week ${weekNumber}, ${week.month}). Switch to Clearance Markdown or move to May–Aug.`,
      };
    }
    if (week.season === 'winter') {
      return {
        isOffSeason: true,
        reason: `${product.name} is a ${profile.seasonalLabel} item slotted in Australian winter (Week ${weekNumber}, ${week.month}). Switch to Clearance Markdown or move to Oct–Feb.`,
      };
    }
  }

  // Strict winter deep window (Jun-Jul: W22-W31) vs summer beach/fans
  if (weekNumber >= 22 && weekNumber <= 31 && /\b(beach|cabana|cooling|pedestal fan|air con|swim|sunscreen)\b/i.test(getCombinedProductText(product))) {
    return {
      isOffSeason: true,
      reason: `${product.name} is a summer cooling/beach line promoted during deep winter (Week ${weekNumber}).`,
    };
  }

  // Strict summer window (Dec-Feb: W48-52, W1-8) vs heating/puffers/blankets
  if ((weekNumber >= 48 || weekNumber <= 8) && WINTER_REGEX.test(getCombinedProductText(product))) {
    return {
      isOffSeason: true,
      reason: `${product.name} is a winter heating/apparel line promoted during Australian summer (Week ${weekNumber}).`,
    };
  }

  return { isOffSeason: false };
}

/**
 * Evaluates both seasonal/holiday alignment AND scheduling clashes (hiatus, category, brand, variant)
 * for placing `product` inside `weekNumber`.
 */
export function evaluateSkuWeekAlignment(
  product: Product,
  weekNumber: number,
  allPromotions: WeekPromotion[]
): SeasonalRecommendationItem {
  const week = getWeekMeta(weekNumber);
  const profile = classifyProductSeasonAndHolidays(product);
  const text = getCombinedProductText(product);
  const reasons: string[] = [];
  const matchedHolidays: string[] = [];

  let score = 45;

  // 1. Off-season check first
  const offCheck = isWeekOffSeasonForProduct(product, weekNumber);
  if (offCheck.isOffSeason) {
    score = 10;
    if (offCheck.reason) reasons.push(offCheck.reason);
  } else if (profile.seasons.includes(week.season) && !profile.isAllYear) {
    score += 18;
    reasons.push(`Matches ${week.season} demand window`);
  } else if (profile.isAllYear) {
    score += 8;
  }

  // 2. Category affinity match against week's targetCategoryAffinities
  const subLower = (product.subcategory || '').toLowerCase();
  const catLower = (product.category || '').toLowerCase();
  const affinityHit = week.targetCategoryAffinities.some((aff) => {
    const a = aff.toLowerCase();
    return (
      subLower.includes(a) ||
      a.includes(subLower) ||
      catLower.includes(a) ||
      a.split(/[&\s]+/).some((tok) => tok.length > 3 && text.includes(tok))
    );
  });
  if (affinityHit) {
    score += 16;
    reasons.push(`Strong category fit for ${week.eventName || week.month}`);
  }

  // 3. Holiday signal matching (Australia Day, National Pancake Day, World Chocolate Day, Mother's/Father's Day, etc.)
  for (const sig of HOLIDAY_SIGNALS) {
    if (sig.weekNumbers.includes(weekNumber) && sig.keywords.test(text)) {
      score += 22;
      matchedHolidays.push(sig.label);
      reasons.push(`Direct ${sig.label} shopper match`);
    }
  }

  // Direct text overlap with week holidays
  for (const h of week.holidays) {
    const tokens = h.toLowerCase().split(/[\s/&()]+/).filter((t) => t.length > 3);
    if (tokens.some((tok) => text.includes(tok)) && !matchedHolidays.includes(h)) {
      score += 15;
      matchedHolidays.push(h);
      reasons.push(`Matches ${h} calendar event`);
    }
  }

  // 4. Explicit SKU targetWeeks bonus
  if ((product.targetWeeks || []).includes(weekNumber)) {
    score += 12;
    reasons.push(`Configured target week (W${weekNumber})`);
  }

  // 5. Clash checks against surrounding weeks and same-week co-SKUs
  const requiredGap = product.minPromoGapWeeks || 4;
  let clashStatus: SeasonalRecommendationItem['clashStatus'] = offCheck.isOffSeason ? 'off_season' : 'clean';
  let clashDetail: string | undefined = offCheck.reason;

  const hiatusConflict = allPromotions.find((p) => {
    if (p.isPromoSkipped || p.weekNumber === weekNumber) return false;
    if (Math.abs(p.weekNumber - weekNumber) > requiredGap) return false;
    return p.heroSku === product.sku || (p.secondarySkus || []).includes(product.sku);
  });

  if (hiatusConflict) {
    score -= 22;
    if (clashStatus === 'clean') {
      clashStatus = 'hiatus_risk';
      clashDetail = `Hiatus conflict with Week ${hiatusConflict.weekNumber} (${requiredGap}w min gap)`;
    }
  }

  const currentWeekPromo = allPromotions.find((p) => p.weekNumber === weekNumber && !p.isPromoSkipped);
  if (currentWeekPromo) {
    const otherSkus = Array.from(
      new Set([currentWeekPromo.heroSku, ...(currentWeekPromo.secondarySkus || [])].filter((s) => s && s !== product.sku))
    );
    if (otherSkus.length > 0 && clashStatus === 'clean') {
      // Check variant / subcategory overlap
      const promoTextMatch = otherSkus.some((s) => s === product.sku);
      if (!promoTextMatch && currentWeekPromo.heroSku && currentWeekPromo.heroSku !== product.sku) {
        // lightweight check handled when product list passed
      }
    }
  }

  const clampedScore = Math.max(0, Math.min(100, score));
  let fitTier: SeasonalRecommendationItem['fitTier'] = 'neutral';
  if (offCheck.isOffSeason) fitTier = 'off_season_clash';
  else if (matchedHolidays.length > 0 || clampedScore >= 80) fitTier = 'prime_holiday';
  else if (clampedScore >= 62) fitTier = 'strong_season';

  return {
    product,
    weekNumber,
    score: clampedScore,
    fitTier,
    matchedHolidays,
    reasons: reasons.slice(0, 3),
    clashStatus,
    clashDetail,
  };
}

/**
 * Returns ranked recommendations for a specific week, flagging clashes with co-slotted SKUs.
 */
export function getWeekSeasonalRecommendations(
  weekNumber: number,
  products: Product[],
  allPromotions: WeekPromotion[]
): SeasonalRecommendationItem[] {
  const weekPromo = allPromotions.find((p) => p.weekNumber === weekNumber && !p.isPromoSkipped);
  const currentSkus = weekPromo
    ? [weekPromo.heroSku, ...(weekPromo.secondarySkus || [])].filter(Boolean)
    : [];
  const currentProds = products.filter((p) => currentSkus.includes(p.sku));

  return products
    .map((product) => {
      const base = evaluateSkuWeekAlignment(product, weekNumber, allPromotions);

      // Check subcategory / brand / variant overlap with existing SKUs in the same week
      const sameSubcat = currentProds.find(
        (cp) => cp.sku !== product.sku && cp.subcategory && cp.subcategory === product.subcategory
      );
      const sameBrand = currentProds.find(
        (cp) =>
          cp.sku !== product.sku &&
          cp.supplierBrand &&
          product.supplierBrand &&
          cp.supplierBrand.toLowerCase() === product.supplierBrand.toLowerCase()
      );
      const sameVariant = currentProds.find(
        (cp) =>
          cp.sku !== product.sku &&
          cp.variantGroup &&
          product.variantGroup &&
          cp.variantGroup.toLowerCase() === product.variantGroup.toLowerCase()
      );

      if (base.clashStatus === 'clean' && (sameVariant || sameBrand || sameSubcat)) {
        const conflictProd = sameVariant || sameBrand || sameSubcat!;
        return {
          ...base,
          score: Math.max(5, base.score - 18),
          clashStatus: 'category_overlap' as const,
          clashDetail: sameVariant
            ? `Shares variant group with ${conflictProd.sku}`
            : sameBrand
            ? `Shares supplier brand with ${conflictProd.sku}`
            : `Same subcategory (${product.subcategory}) as ${conflictProd.sku}`,
        };
      }

      return base;
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * Audits all 52 weeks for seasonal alignment, off-season conflicts, and holiday opportunities.
 */
export function getCalendarSeasonalInsights(
  products: Product[],
  allPromotions: WeekPromotion[]
): CalendarSeasonalInsightsSummary {
  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.sku, p));

  const offSeasonConflicts: OffSeasonConflictItem[] = [];
  let activeWeeks = 0;
  let alignedWeeksCount = 0;

  for (const promo of allPromotions) {
    if (promo.isPromoSkipped || !promo.heroSku) continue;
    const weekMeta = getWeekMeta(promo.weekNumber);
    const weekSkus = Array.from(new Set([promo.heroSku, ...(promo.secondarySkus || [])].filter(Boolean)));
    const isClearance = promo.mechanic?.type === 'clearance_markdown';

    let weekHasOffSeason = false;
    activeWeeks++;

    for (const sku of weekSkus) {
      const prod = productMap.get(sku);
      if (!prod) continue;
      const offCheck = isWeekOffSeasonForProduct(prod, promo.weekNumber);
      if (offCheck.isOffSeason) {
        weekHasOffSeason = true;
        offSeasonConflicts.push({
          weekNumber: promo.weekNumber,
          month: promo.month,
          season: weekMeta.season,
          eventName: promo.australianEvent || weekMeta.eventName || promo.campaignTheme,
          promo,
          product: prod,
          reason: offCheck.reason || `Off-season placement in Week ${promo.weekNumber}`,
          isClearanceFlagged: isClearance,
        });
      }
    }

    if (!weekHasOffSeason || isClearance) {
      alignedWeeksCount++;
    }
  }

  // Identify major holiday weeks & top recommendations
  const holidayCoverageGaps: CalendarSeasonalInsightsSummary['holidayCoverageGaps'] = [];
  const allTopRecs: SeasonalRecommendationItem[] = [];

  if (products.length > 0) {
    for (const week of AUSTRALIAN_52_WEEKS) {
      if (!week.isMajorRetailMoment && week.holidays.length === 0) continue;
      const recs = getWeekSeasonalRecommendations(week.weekNumber, products, allPromotions);
      const bestClean = recs.filter((r) => r.fitTier !== 'off_season_clash' && r.score >= 65).slice(0, 3);
      if (bestClean.length > 0) {
        allTopRecs.push(...bestClean.slice(0, 1));
        const currentPromo = allPromotions.find((p) => p.weekNumber === week.weekNumber);
        const currentHero = currentPromo?.heroSku;
        const heroIsTopMatch = bestClean.some((b) => b.product.sku === currentHero && b.score >= 70);
        if (!heroIsTopMatch) {
          holidayCoverageGaps.push({
            weekNumber: week.weekNumber,
            eventName: week.eventName || week.defaultTheme,
            holidays: week.holidays,
            bestMatches: bestClean,
          });
        }
      }
    }
  }

  const unflaggedConflicts = offSeasonConflicts.filter((c) => !c.isClearanceFlagged).length;
  const alignmentScore =
    activeWeeks > 0
      ? Math.max(0, Math.round(((activeWeeks - unflaggedConflicts) / activeWeeks) * 100))
      : 100;

  return {
    alignmentScore,
    alignedWeeksCount,
    offSeasonConflicts,
    holidayCoverageGaps: holidayCoverageGaps.slice(0, 12),
    topRecommendations: allTopRecs.sort((a, b) => b.score - a.score).slice(0, 12),
  };
}
