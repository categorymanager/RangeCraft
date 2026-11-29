import express, { Request, Response } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { createPayPalClient } from "./server/paypal";
import { createBilling } from "./server/billing";
import { createFirestoreStore, verifyIdToken } from "./server/firestoreStore";
import { mountWebhook, mountBillingRoutes, requireAuth, rateLimit, sendError, type AuthedRequest } from "./server/http";
import dotenv from "dotenv";
import { autoReslotAndFixClashes, generateDefault52WeekPlan, generateOptimalScheduleWithPreferences } from "./src/utils/promoPlannerEngine";
import { AUSTRALIAN_52_WEEKS } from "./src/data/calendarEvents";
import { Product, WeekPromotion, SchedulePreferences, AiParsedConstraints } from "./src/types";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const paypal = createPayPalClient();
const billing = createBilling({ store: createFirestoreStore(), paypal });

// Cloud Run sits behind one proxy.
app.set("trust proxy", 1);
mountWebhook(app, paypal, billing); // before the JSON parser
app.use(express.json({ limit: "2mb" }));
mountBillingRoutes(app, {
  paypal,
  billing,
  verify: verifyIdToken,
  appUrl: () => {
    const url = (process.env.APP_URL || "").replace(/\/+$/, "");
    if (/^https:\/\//.test(url)) return url;
    return process.env.NODE_ENV !== "production" ? `http://localhost:${PORT}` : null;
  },
});

// Every AI route: signed in, rate limited, and counted against the user's allowance.
const aiGuards = [
  rateLimit(60, 60_000, (r) => `ip:${r.ip}`),
  requireAuth(verifyIdToken),
  rateLimit(10, 60_000, (r) => `uid:${r.user!.uid}`),
  async (req: AuthedRequest, res: Response, next: () => void) => {
    try {
      const refund = await billing.consumeAi(req.user!);
      res.locals.refundAi = refund;
      // Give the run back if the request fails or only sample data is returned.
      res.on("finish", () => {
        if (res.statusCode >= 400 || res.locals.usedSample) refund().catch((e) => console.error("AI refund failed", e));
      });
      next();
    } catch (e) {
      sendError(res, e);
    }
  },
];

function sendSample(res: Response, body: object) {
  res.locals.usedSample = true;
  return res.json({ ...body, isSample: true });
}

// Helper to get GoogleGenAI client
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function parseJsonSafely(rawText: string | undefined): any {
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    // Strip markdown code fences if present
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      // Find outermost JSON object or array
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}

/**
 * Resilient Gemini caller that handles 503 high demand, rate limits, and network spikes
 * by attempting alternate models and retry backoff before returning null (which triggers domain fallbacks).
 */
async function callGeminiWithResilience(
  prompt: string,
  options?: {
    models?: string[];
    temperature?: number;
    responseMimeType?: string;
  }
): Promise<any | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  // Prioritize Gemini 4 Hydrogen with fast flash fallback
  const candidateModels = options?.models || ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];

  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config: Record<string, any> = {
          responseMimeType: options?.responseMimeType || "application/json",
        };
        if (!model.startsWith("gemini-4") && options?.temperature !== undefined) {
          config.temperature = options.temperature;
        }
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config,
        });

        const parsed = parseJsonSafely(response.text);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          return parsed;
        }
      } catch (err: any) {
        // High demand 503 or transient network throttle - failover quietly to next model/fallback
        if (attempt < 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }
  }

  return null;
}

// AI Promotional Strategy Generator
app.post("/api/generate-strategy", ...aiGuards, async (req: Request, res: Response) => {
  try {
    const {
      products,
      strategicObjective,
      retailerModel,
      customConstraints,
      preferences,
    } = req.body as {
      products?: Product[];
      strategicObjective?: SchedulePreferences['strategicObjective'];
      retailerModel?: string;
      customConstraints?: string;
      preferences?: Partial<SchedulePreferences>;
    };

    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: "No products provided for promotional strategy planning" });
    }

    const mergedPreferences: Partial<SchedulePreferences> = {
      preventCategoryCannibalization: preferences?.preventCategoryCannibalization ?? false,
      preventSubcategoryCannibalization: preferences?.preventSubcategoryCannibalization ?? true,
      preventBrandSupplierClash: preferences?.preventBrandSupplierClash ?? true,
      preventVariantClash: preferences?.preventVariantClash ?? true,
      cadenceMode: preferences?.cadenceMode ?? 'every_week',
      gapIntervalWeeks: preferences?.gapIntervalWeeks ?? 3,
      minHiatusWeeks: preferences?.minHiatusWeeks ?? 4,
      maxPromosPerSkuPerYear: preferences?.maxPromosPerSkuPerYear ?? 14,
      strategicObjective: preferences?.strategicObjective || strategicObjective || 'balanced_growth',
      retailerModel: preferences?.retailerModel || retailerModel || 'National Supermarkets & Metro Grocery',
      aiPromptRuleText: preferences?.aiPromptRuleText ?? customConstraints ?? '',
    };

    const userPromptRuleText = (mergedPreferences.aiPromptRuleText || '').trim();
    let parsedAiDirectives: AiParsedConstraints | undefined = undefined;

    if (userPromptRuleText.length > 0) {
      const productCatalogSummary = products.map((p: Product) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        subcategory: p.subcategory,
        supplierBrand: p.supplierBrand || '',
        variantGroup: p.variantGroup || '',
        rrp: p.rrp,
        cost: p.cost,
        defaultCaseDealType: p.defaultCaseDealType || 'none',
        defaultCaseDealValue: p.defaultCaseDealValue || 0,
        marginPercent: p.marginPercent || Number((((p.rrp - p.cost) / p.rrp) * 100).toFixed(1)),
        performanceTier: p.performanceTier,
        seasonalPeak: p.seasonalPeak,
        targetWeeks: p.targetWeeks || [],
        minPromoGapWeeks: p.minPromoGapWeeks || 4,
      }));

      const ruleExtractionPrompt = `
        You are an expert retail category strategist interpreting a commercial manager's custom scheduling rules.
        Translate their natural-language prompt and preferences into exact structured scheduling constraints.
        Use generic retail channel names only (never mention specific real-world supermarkets or government bodies).

        USER CUSTOM PROMPT RULES:
        "${userPromptRuleText}"

        STRUCTURED UI PREFERENCES ALREADY SELECTED:
        ${JSON.stringify(mergedPreferences)}

        PRODUCT CATALOG SUMMARY:
        ${JSON.stringify(productCatalogSummary, null, 2)}

        Respond ONLY with valid JSON conforming to this schema:
        {
          "preferredCadenceMode": "every_week" | "with_gaps" | null,
          "gapIntervalWeeks": number | null,
          "minHiatusWeeks": number | null,
          "maxPromosPerSkuPerYear": number | null,
          "preventCategoryCannibalization": boolean | null,
          "preventSubcategoryCannibalization": boolean | null,
          "preventBrandSupplierClash": boolean | null,
          "preventVariantClash": boolean | null,
          "excludedWeeks": [1..52 numbers to skip as non-promo gap weeks],
          "pinnedWeeks": [{ "weekNumber": 1..52, "sku": "EXACT-SKU-FROM-CATALOG" }],
          "minMarginFloorPercent": number | null,
          "maxDiscountPercent": number | null,
          "strategicObjective": "balanced_growth" | "margin_protection" | "volume_maximization" | "accc_fortress" | null,
          "rationale": "Concise 2-sentence explanation of how your custom rules and profit optimization directives were applied."
        }
      `;

      const aiExtracted = await callGeminiWithResilience(ruleExtractionPrompt, {
        models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
      });

      if (aiExtracted && typeof aiExtracted === "object") {
        parsedAiDirectives = {
          ...(aiExtracted.preferredCadenceMode === "every_week" || aiExtracted.preferredCadenceMode === "with_gaps"
            ? { preferredCadenceMode: aiExtracted.preferredCadenceMode }
            : {}),
          ...(typeof aiExtracted.gapIntervalWeeks === "number" ? { gapIntervalWeeks: aiExtracted.gapIntervalWeeks } : {}),
          ...(typeof aiExtracted.minHiatusWeeks === "number" ? { minHiatusWeeks: aiExtracted.minHiatusWeeks } : {}),
          ...(typeof aiExtracted.maxPromosPerSkuPerYear === "number" ? { maxPromosPerSkuPerYear: aiExtracted.maxPromosPerSkuPerYear } : {}),
          ...(typeof aiExtracted.preventCategoryCannibalization === "boolean" ? { preventCategoryCannibalization: aiExtracted.preventCategoryCannibalization } : {}),
          ...(typeof aiExtracted.preventSubcategoryCannibalization === "boolean" ? { preventSubcategoryCannibalization: aiExtracted.preventSubcategoryCannibalization } : {}),
          ...(typeof aiExtracted.preventBrandSupplierClash === "boolean" ? { preventBrandSupplierClash: aiExtracted.preventBrandSupplierClash } : {}),
          ...(typeof aiExtracted.preventVariantClash === "boolean" ? { preventVariantClash: aiExtracted.preventVariantClash } : {}),
          ...(Array.isArray(aiExtracted.excludedWeeks) ? { excludedWeeks: aiExtracted.excludedWeeks.filter((n: any) => typeof n === "number") } : {}),
          ...(Array.isArray(aiExtracted.pinnedWeeks) ? { pinnedWeeks: aiExtracted.pinnedWeeks.filter((p: any) => p && typeof p.weekNumber === "number" && typeof p.sku === "string") } : {}),
          ...(typeof aiExtracted.minMarginFloorPercent === "number" ? { minMarginFloorPercent: aiExtracted.minMarginFloorPercent } : {}),
          ...(typeof aiExtracted.maxDiscountPercent === "number" ? { maxDiscountPercent: aiExtracted.maxDiscountPercent } : {}),
          ...(aiExtracted.strategicObjective ? { strategicObjective: aiExtracted.strategicObjective } : {}),
          ...(typeof aiExtracted.rationale === "string" && aiExtracted.rationale.trim() ? { rationale: aiExtracted.rationale } : {}),
        };
      }
    }

    const { promotions, summaryRationale } = generateOptimalScheduleWithPreferences(
      products,
      mergedPreferences,
      parsedAiDirectives
    );

    return res.json({
      rationale: summaryRationale,
      promotions,
      appliedDirectives: parsedAiDirectives || null,
    });
  } catch (error: any) {
    console.error("Error generating strategy:", error);
    try {
      const { promotions, summaryRationale } = generateOptimalScheduleWithPreferences(
        req.body.products || [],
        req.body.preferences
      );
      return res.json({
        rationale: summaryRationale,
        promotions,
      });
    } catch {
      return res.status(500).json({ error: "Strategy generation failed" });
    }
  }
});

// Health check endpoint
app.get("/api/health", (req: Request, res: Response) => {
  res.json({
    status: "ok",
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

// AI Product Data Analyzer
app.post("/api/analyze-data", ...aiGuards, async (req: Request, res: Response) => {
  try {
    const { products } = req.body;
    if (!products || !Array.isArray(products)) {
      return res.status(400).json({ error: "Invalid product data" });
    }

    const prompt = `
      You are an expert Australian retail category manager.
      Analyze this list of products and provide a deep strategic analysis of their potential profitability, promotional opportunities, and performance risks.

      Products:
      ${JSON.stringify(products.slice(0, 50), null, 2)}

      Provide a deep analysis covering:
      1. Overall portfolio health (margin, pricing structure).
      2. Key promotional opportunities (SKUs with high margin and volume lift potential).
      3. Portfolio risks (SKUs with low margin, or over-concentration in clearance tiers).
      4. Recommendations for trade funding/supplier co-op opportunities.

      Respond ONLY with valid JSON conforming to this schema:
      {
        "executiveSummary": "Concise summary of the portfolio's strategic health.",
        "keyOpportunities": ["Opportunity 1", "Opportunity 2"],
        "portfolioRisks": ["Risk 1", "Risk 2"],
        "tradeFundingRecommendations": ["Recommendation 1", "Recommendation 2"],
        "categoryPerformanceInsights": {
           "category": "performance summary"
        }
      }
    `;

    const result = await callGeminiWithResilience(prompt, { models: ["gemini-3.1-flash-lite"] });
    if (!result) return res.status(502).json({ error: "AI analysis is unavailable right now" });
    return res.json(result);
  } catch (error: any) {
    console.error("Error analyzing data:", error);
    return res.status(500).json({ error: "Analysis failed" });
  }
});

// AI estimate of market and competitor mechanics (no live data source)
app.post("/api/analyze-market", ...aiGuards, async (req: Request, res: Response) => {
  try {
    const { category, subcategory, sku, productName, currentRrp } = req.body;

    const fallbackMarketData = {
      productAnalysed: productName || "General Range",
      marketOverview: `Competitive Australian retail benchmarks for ${category || 'General Merchandise'}. Key retail channels (National Supermarkets, Department Stores, Big-Box Hardware, E-Commerce Marketplaces) drive promotional velocity via catalogue cycles and targeted digital app specials.`,
      competitorMechanics: [
        {
          competitor: "National Supermarket Chains",
          typicalMechanic: "Half-Price Front Page Feature & Digital Boosters",
          promoFrequency: "1 in 6 weeks rotational cycle",
          priceRange: `$${((currentRrp || 40) * 0.5).toFixed(2)} - $${((currentRrp || 40) * 0.75).toFixed(2)}`
        },
        {
          competitor: "National Hardware & Specialty Stores",
          typicalMechanic: "Price Match Guarantee & Project Package Bundles",
          promoFrequency: "Everyday value + seasonal front of store",
          priceRange: `$${((currentRrp || 40) * 0.85).toFixed(2)} - $${(currentRrp || 40).toFixed(2)}`
        },
        {
          competitor: "Major Online Marketplaces",
          typicalMechanic: "Lightning Deals & Subscribe & Save 10%",
          promoFrequency: "Mid-Year Mega Sale & Cyber Week",
          priceRange: `$${((currentRrp || 40) * 0.7).toFixed(2)} - $${((currentRrp || 40) * 0.9).toFixed(2)}`
        }
      ],
      optimalDiscountMechanics: [
        {
          mechanic: "% Off RRP",
          discountDepth: "25% - 30% Off",
          recommendedPromoPriceAUD: Number(((currentRrp || 40) * 0.75).toFixed(2)),
          expectedVolumeLiftPercent: 110,
          marginProtectionScore: "High",
          bestUsedDuring: "Major seasonal openings (Australia Day, Easter, Footy Finals)"
        },
        {
          mechanic: "Multi-Buy",
          discountDepth: "Buy 2 Save 20%",
          recommendedPromoPriceAUD: Number(((currentRrp || 40) * 1.6).toFixed(2)),
          expectedVolumeLiftPercent: 75,
          marginProtectionScore: "Very High",
          bestUsedDuring: "Mid-season basket building"
        }
      ],
      seasonalTimingRecommendations: [
        {
          seasonOrEvent: "Australia Day & Summer Long Weekends",
          weekNumber: 4,
          rationale: "High consumer footfall for outdoor, entertaining, and summer categories.",
          priority: "Critical"
        },
        {
          seasonOrEvent: "Easter Camping & Autumn Break",
          weekNumber: 13,
          rationale: "Family travel and DIY home improvement spike.",
          priority: "High"
        },
        {
          seasonOrEvent: "EOFY Stocktake & Tax Time",
          weekNumber: 25,
          rationale: "Commercial and consumer spending before end of financial year.",
          priority: "Critical"
        }
      ],
      acccComplianceTips: [
        "Ensure the 'Was' price was genuinely offered for a reasonable uninterrupted period prior to the promotional discount.",
        "Do not advertise consecutive back-to-back promotions that obscure genuine baseline RRP."
      ],
      supplierNegotiationTip: "Seek 10-15% supplier scan co-op funding for catalogue front page or double page spread inclusions to protect retailer gross margin."
    };

    const prompt = `
Analyze current Australian retail market promotional benchmarks, competitive dynamics, price elasticity, and discount mechanics for:
Product: ${productName || "General Retail Range"}
SKU: ${sku || "N/A"}
Category: ${category || "General Merchandise"}
Subcategory: ${subcategory || "All"}
Current RRP: AUD $${currentRrp || 49.99}

Provide Australian retail market intelligence covering (using ONLY generic retail channel labels such as National Supermarkets, Metro Grocery, Specialty Retail, Online Marketplaces — never name specific real-world retailers or external regulatory bodies):
1. Major Australian Competitor Channel Landscape (e.g. national supermarkets, mass department stores, hardware & trade channels, specialty retail, and online marketplaces).
2. Benchmark Promotional Frequencies and Mechanics in Australia (% off, 1/2 price specials, Buy 1 Get 1, Multibuy, Cashbacks).
3. Consumer Price Sensitivity & Current AU Economic Context.
4. Recommended Promo Calendar Windows in Australia for this specific category.
5. Custom Pricing & Hiatus Rule guidance (Custom Scheduling Rules).

Respond ONLY with valid JSON conforming to this schema:
{
  "productAnalysed": "${productName || "General Range"}",
  "marketOverview": "Summary of current Australian retail market dynamics for this category",
  "competitorMechanics": [
    {
      "competitor": "Major National Retail competitor (Grocery / Mass / Hardware / Tech etc)",
      "typicalMechanic": "e.g. Price Beat Guarantee / Half Price Front Page Feature / Everyday Low Price",
      "promoFrequency": "e.g. 1 in 6 weeks / Seasonal catalogue feature",
      "priceRange": "AUD $X - $Y"
    }
  ],
  "optimalDiscountMechanics": [
    {
      "mechanic": "% Off RRP | Price Drop | Multi-Buy | Bundle",
      "discountDepth": "e.g. 25% Off RRP / $10 Off",
      "recommendedPromoPriceAUD": 39.99,
      "expectedVolumeLiftPercent": 95,
      "marginProtectionScore": "High / Medium / Low",
      "bestUsedDuring": "e.g. EOFY, Australia Day, Winter Launch"
    }
  ],
  "seasonalTimingRecommendations": [
    {
      "seasonOrEvent": "e.g. Winter Warmers / Father's Day / Black Friday / Australia Day",
      "weekNumber": 22,
      "rationale": "Why Australian shoppers surge purchasing this line during this specific period",
      "priority": "Critical | High | Medium"
    }
  ],
  "acccComplianceTips": [
    "Guideline on continuous discounted pricing vs true regular selling price"
  ],
  "supplierNegotiationTip": "How Australian retailers can secure trade funding / scan rebate from suppliers for this category"
}
`;

    const result = await callGeminiWithResilience(prompt, { models: ["gemini-3.1-flash-lite"] });
    if (result && result.marketOverview) {
      return res.json(result);
    }

    return sendSample(res, fallbackMarketData);
  } catch (error: any) {
    console.error("Error analyzing market:", error);
    res.locals.usedSample = true;
    return res.json({
      isSample: true,
      productAnalysed: req.body?.productName || "Product",
      marketOverview: "Market benchmarking calibrated with Australian retail category standards.",
      competitorMechanics: [],
      optimalDiscountMechanics: [],
      seasonalTimingRecommendations: [],
      acccComplianceTips: ["Maintain 4-week regular price hiatus between promo drops."]
    });
  }
});

// SKU Advisor: Deep tactical recommendation for a specific SKU in a given promotional slot
app.post("/api/sku-advisor", ...aiGuards, async (req: Request, res: Response) => {
  try {
    const { product, targetWeek, australianEvent, objective } = req.body;

    const discount = 25;
    const promoPrice = product ? Number((product.rrp * (1 - discount / 100)).toFixed(2)) : 39.95;
    const funding = product ? Number((product.cost * 0.1).toFixed(2)) : 2.50;
    const margin = product 
      ? Number((((promoPrice - (product.cost - funding)) / promoPrice) * 100).toFixed(1))
      : 38.5;

    const fallbackAdvice = {
      sku: product?.sku || "SKU-001",
      weekNumber: targetWeek || 1,
      australianEvent: australianEvent || "Standard Trade",
      recommendedMechanic: "% Off RRP",
      promotionalRrp: promoPrice,
      discountPercent: discount,
      projectedWeeklyUnits: Math.round((product?.weeklyUnitsBaseline || 50) * 2.2),
      projectedRevenueAud: Number((promoPrice * (product?.weeklyUnitsBaseline || 50) * 2.2).toFixed(2)),
      projectedGrossMarginPercent: margin,
      projectedGrossProfitAud: Number(((promoPrice - (product?.cost || 20) + funding) * (product?.weeklyUnitsBaseline || 50) * 2.2).toFixed(2)),
      supplierFundingPerUnitAud: funding,
      effectiveMarginWithFundingPercent: margin,
      cataloguePlacement: "Double Page Spread Feature",
      marketingCopyHeadline: `Big Savings on ${product?.name || 'Selected Range'} — Limited Time Only`,
      marketingCallout: `Save ${discount}% Off RRP`,
      merchandisingTip: "High-traffic front of aisle end cap with clear shelf-talker signage.",
      crossSellRecommendations: ["Complementary accessory", "Multipack bundle"],
      clashAssessment: "Safe - No category clash detected in adjacent 4-week window"
    };

    if (!product) {
      return sendSample(res, fallbackAdvice);
    }

    const prompt = `
You are an expert Australian retail category manager.
Provide a tactical promotional execution brief for this product in Week ${targetWeek} (${australianEvent || "Standard Trade Week"}).

PRODUCT DETAILS:
- Name: ${product.name}
- SKU: ${product.sku}
- Category: ${product.category} > ${product.subcategory}
- RRP: $${product.rrp} AUD
- Unit Cost: $${product.cost} AUD
- Baseline Margin: ${product.marginPercent}%
- Baseline Weekly Sales: ${product.weeklyUnitsBaseline} units
- Performance Tier: ${product.performanceTier}
- Seasonal Peak: ${product.seasonalPeak}
- Target Objective: ${objective || "Maximize Gross Profit AUD while driving volume"}

Provide:
1. Optimal Discount Mechanic & Promotional Price Point
2. Projected Sales Uplift (Units & $ Revenue)
3. Projected Net Margin % and Total Gross Profit AUD
4. Catalogue & Omni-Channel Execution
5. Recommended Supplier Co-Op / Trade Funding Scan Allowance
6. Cross-Sell / Merchandising Basket Builder recommendations
7. Risk / Clash Warning (if any)

Respond ONLY with valid JSON:
{
  "sku": "${product.sku}",
  "weekNumber": ${targetWeek},
  "australianEvent": "${australianEvent || "Standard Trade"}",
  "recommendedMechanic": "% Off RRP | Price Drop Special | Multi-Buy | Bundle GWP",
  "promotionalRrp": 34.99,
  "discountPercent": 22.2,
  "projectedWeeklyUnits": 120,
  "projectedRevenueAud": 4198.80,
  "projectedGrossMarginPercent": 36.8,
  "projectedGrossProfitAud": 1545.16,
  "supplierFundingPerUnitAud": 2.50,
  "effectiveMarginWithFundingPercent": 43.9,
  "cataloguePlacement": "Front Page Hero | Double Page Spread Feature | Category Banner | Checkout Hot Buy",
  "marketingCopyHeadline": "Catchy Australian retail headline",
  "marketingCallout": "e.g. Save $15 | Hot Buy",
  "merchandisingTip": "In-store gondola end placement, clip strips",
  "crossSellRecommendations": ["Item 1", "Item 2"],
  "clashAssessment": "Safe - No category clash detected"
}
`;

    const result = await callGeminiWithResilience(prompt);
    if (result && result.promotionalRrp) {
      return res.json(result);
    }

    return sendSample(res, fallbackAdvice);
  } catch (error: any) {
    console.error("Error in SKU advisor:", error);
    res.locals.usedSample = true;
    return res.json({
      isSample: true,
      sku: req.body?.product?.sku || "SKU-001",
      weekNumber: req.body?.targetWeek || 1,
      australianEvent: "Standard Trade",
      recommendedMechanic: "% Off RRP",
      promotionalRrp: 39.95,
      discountPercent: 20,
      merchandisingTip: "Standard endcap display."
    });
  }
});

// Executive Strategy Briefing Generator
app.post("/api/generate-briefing", ...aiGuards, async (req: Request, res: Response) => {
  try {
    const { 
      calendarSummary, 
      promotions, 
      kpis, 
      totalRevenue: reqRevenue, 
      totalMargin: reqMargin, 
      totalUnits: reqUnits, 
      year, 
      focusObjective, 
      retailerName,
      preparedBy: reqPreparedBy
    } = req.body;

    const totalRevenue = reqRevenue || kpis?.annualProjectedRevenueAud || 4850000;
    const totalMargin = reqMargin || kpis?.blendedPromoMarginPercent || 39.4;
    const totalUnits = reqUnits || kpis?.annualIncrementalUnits || 185000;
    const targetYear = year || 2026;
    const targetRetailer = retailerName || "Australian National Retail Channels (Grocery, Hardware, Electronics)";
    const strategicObjective = focusObjective || "Balanced Growth & Margin Governance";
    const preparedBy = reqPreparedBy || "National Merchandising & Commercial Strategy Division";

    const fallbackBriefing = {
      documentTitle: `Executive Commercial Strategy & 52-Week Retail Plan — ${targetYear}`,
      executiveThesis: `The ${targetYear} commercial promotional calendar establishes an authoritative, disciplined promotional cadence across ${targetRetailer}. Grounded in ${strategicObjective}, the model projects AUD $${Math.round(totalRevenue).toLocaleString()} in promotional trade turnover, sustaining a healthy blended margin of ${Number(totalMargin).toFixed(1)}% while generating +${Math.round(kpis?.overallLiftPercent || 145)}% volume lift. Prepared by ${preparedBy}, all 52 promotional cycles adhere to strict Custom Scheduling Rules and pricing integrity standards.`,
      keyObjectives: [
        `Deliver AUD $${Math.round(totalRevenue).toLocaleString()} in top-line promotional revenue at a strict ${Number(totalMargin).toFixed(1)}% blended margin floor.`,
        "Maximize seasonal campaign relevance across Australia Day, Easter, EOFY, Footy Finals, Black Friday, and Christmas.",
        "Maintain 100% Custom Rules compliance with mandatory 4-week regular price hiatus between feature cycles.",
        `Secure AUD $${Math.round(kpis?.totalTradeSpendFundingAud || kpis?.totalTradeSpendCoOpAud || 185000).toLocaleString()} in supplier co-op trade vendor rebate funding across catalogue front covers and major in-store endcaps.`
      ],
      quarterlyRoadmap: [
        { 
          quarter: "Q1", 
          focus: "Summer BBQ Entertaining, Australia Day & Back to School", 
          targetRevenue: `AUD $${Math.round(totalRevenue * 0.24).toLocaleString()}`, 
          keyCampaigns: ["Australia Day BBQ Feast", "Back to School Tech & Stationery", "Valentine's Gifting"] 
        },
        { 
          quarter: "Q2", 
          focus: "Autumn Transition, Easter Long Weekend & EOFY Clearance", 
          targetRevenue: `AUD $${Math.round(totalRevenue * 0.27).toLocaleString()}`, 
          keyCampaigns: ["Easter Camping & Outdoor Gear", "Mother's Day Indulgence", "EOFY Commercial Stocktake"] 
        },
        { 
          quarter: "Q3", 
          focus: "Winter Warmers, Father's Day & AFL/NRL Footy Finals", 
          targetRevenue: `AUD $${Math.round(totalRevenue * 0.23).toLocaleString()}`, 
          keyCampaigns: ["Winter Comfort & Heating", "Father's Day Hardware & Apparel", "Grand Finals Party Essentials"] 
        },
        { 
          quarter: "Q4", 
          focus: "Spring Entertaining, Black Friday Cyber Week & Christmas", 
          targetRevenue: `AUD $${Math.round(totalRevenue * 0.26).toLocaleString()}`, 
          keyCampaigns: ["Halloween Confectionery", "Black Friday Front-Cover Specials", "Christmas Feast & Boxing Day"] 
        }
      ],
      tradeFundingStrategy: "Implement a tiered supplier co-op funding framework: 15% scan rebate for front-cover features, 10% for thematic double-page spreads, and 5% for category feature slots to preserve retailer net margins.",
      omniChannelDirectives: [
        { channel: "Printed & Digital Catalogues", frequency: "Weekly Wednesday release", role: "Primary promotional awareness and mass footfall generator" },
        { channel: "In-Store Merchandising & End Caps", frequency: "Fortnightly rotation", role: "Impulse capture and primary basket-builder" },
        { channel: "Retail Loyalty App & Push Notifications", frequency: "Dynamic real-time triggers", role: "Personalized basket upsell and loyalty retention" },
        { channel: "Click & Collect / Online Banners", frequency: "Continuous synchronous hero spotlight", role: "Digital conversion and average order value enhancement" }
      ],
      governanceAndCompliance: "Custom Scheduling Rules and pricing integrity standards are strictly enforced with automated 4-week regular price hiatus buffers between promotions to protect promotional credibility.",
      categoryRecommendations: [
        "Protect hero SKUs from frequent shallow discounts to preserve brand equity and price integrity.",
        "Prioritize high-lift multi-buys (e.g., Buy 2 Save 20%) on staple consumable SKUs to increase customer basket weight.",
        "Enforce strict SKU exclusivity during major holiday weeks to prevent category cannibalization."
      ]
    };

    const promoSample = Array.isArray(promotions) 
      ? promotions.slice(0, 12).map((p: any) => `W${p.weekNumber} (${p.startDate}): ${p.campaignTheme} (Hero: ${p.heroSku}, Mech: ${p.mechanic?.label || 'Special'}, Rev: AUD $${p.projectedRevenueAud})`).join('\n')
      : (calendarSummary || '52-week calendar distributed across 4 quarters.');

    const prompt = `
You are a Chief Merchandising Officer and Senior Retail Commercial Strategist specializing in the Australian retail market (covering national supermarket, pharmacy, mass merchant, and home improvement channels).
IMPORTANT: Use ONLY generic retail channel labels (never name specific real-world retailers or external government bodies; refer to hiatus/pricing rules as Custom Scheduling Rules).

Generate a comprehensive, executive-ready Commercial Strategy Briefing for ${targetYear}.
Context:
- Target Retail Channels: ${targetRetailer}
- Strategic Priority: ${strategicObjective}
- Prepared By: ${preparedBy}
- Projected Annual Promotional Turnover: AUD $${Math.round(totalRevenue).toLocaleString()}
- Blended Promotional Margin Target: ${Number(totalMargin).toFixed(1)}%
- Incremental Unit Lift: +${Math.round(kpis?.overallLiftPercent || 145)}%
- Total Incremental Units: ${Math.round(totalUnits).toLocaleString()}
- Key Sample Weeks:
${promoSample}

Respond ONLY with a valid JSON object matching this exact schema:
{
  "documentTitle": "string (e.g. 2026 Australian Retail Commercial Strategy & 52-Week Promotional Roadmap)",
  "executiveThesis": "string (3-4 concise, high-impact executive paragraphs detailing the commercial rationale, consumer macroeconomic context, and financial trajectory)",
  "keyObjectives": [
    "string (bullet point 1)",
    "string (bullet point 2)",
    "string (bullet point 3)",
    "string (bullet point 4)"
  ],
  "quarterlyRoadmap": [
    { "quarter": "Q1", "focus": "string", "targetRevenue": "AUD $X", "keyCampaigns": ["string", "string"] },
    { "quarter": "Q2", "focus": "string", "targetRevenue": "AUD $X", "keyCampaigns": ["string", "string"] },
    { "quarter": "Q3", "focus": "string", "targetRevenue": "AUD $X", "keyCampaigns": ["string", "string"] },
    { "quarter": "Q4", "focus": "string", "targetRevenue": "AUD $X", "keyCampaigns": ["string", "string"] }
  ],
  "tradeFundingStrategy": "string (detailed paragraph on supplier co-op funding, scan rebates, and margin governance)",
  "omniChannelDirectives": [
    { "channel": "Printed & Digital Catalogues", "frequency": "string", "role": "string" },
    { "channel": "In-Store Merchandising & End Caps", "frequency": "string", "role": "string" },
    { "channel": "Retail Loyalty App & Push Notifications", "frequency": "string", "role": "string" },
    { "channel": "E-Commerce & Digital Media", "frequency": "string", "role": "string" }
  ],
  "governanceAndCompliance": "string (Custom scheduling rules, price hiatus rules, and two-price integrity governance)",
  "categoryRecommendations": [
    "string",
    "string",
    "string"
  ]
}
`;

    const result = await callGeminiWithResilience(prompt);
    if (result && result.executiveThesis) {
      return res.json(result);
    }

    return sendSample(res, fallbackBriefing);
  } catch (error: any) {
    console.error("Error in generate-briefing endpoint:", error);
    res.locals.usedSample = true;
    return res.json({
      isSample: true,
      documentTitle: "Annual Retail Promotional Commercial Strategy — Australian Market",
      executiveThesis: "Comprehensive commercial overview outlining 52-week promotional roadmap.",
      keyObjectives: ["Deliver revenue target", "Maintain Custom Rules compliance"],
      quarterlyRoadmap: [],
      tradeFundingStrategy: "Target 12-15% supplier co-op funding.",
      omniChannelDirectives: []
    });
  }
});

// Vite middleware & Static serving
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`RangeCraft Server running on http://localhost:${PORT}`);
  });
}

startServer();
