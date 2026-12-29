import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import { verifyIdToken } from "./server/firestoreStore";
import { requireAuth, rateLimit, type AuthedRequest } from "./server/http";
import dotenv from "dotenv";
import firebaseConfig from "./firebase-applet-config.json";
import { autoReslotAndFixClashes, generateDefault52WeekPlan, generateOptimalScheduleWithPreferences } from "./src/utils/promoPlannerEngine";
import { AUSTRALIAN_52_WEEKS } from "./src/data/calendarEvents";
import { Product, WeekPromotion, SchedulePreferences, AiParsedConstraints } from "./src/types";
import { registerAnalyticsRoutes, recordServerTelemetry } from "./server/analyticsBridge";
import { injectRouteSeoIntoHtml, registerDiscoveryAndRedirectRoutes } from "./server/seoMiddleware";
import { registerVisibilityRoutes } from "./server/visibilityEngine";
import { registerPayPalRoutes } from "./server/paypal";
import {
  reserveAiCredit,
  commitAiCredit,
  refundAiCredit,
  extractBearerToken,
  type CreditReservation,
} from "./server/entitlementGuard";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Cloud Run sits behind one proxy.
app.set("trust proxy", 1);

// Canonical Domain & HTTPS Redirection Middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  const host = req.headers.host || '';
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const isLocal = host.includes('localhost') || host.includes('127.0.0.1') || host.includes('.run.app') || host.includes('ais-');

  if (!isLocal && (host === 'www.rangecraft.ai.studio' || proto === 'http')) {
    return res.redirect(301, `https://rangecraft.ai.studio${req.originalUrl}`);
  }
  next();
});

app.use(express.json({ limit: "6mb" }));
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("Permissions-Policy", "camera=*");
  next();
});

registerPayPalRoutes(app);

// Server analytics (GA4 mp/collect + IP exclusion + site health), live demand visibility & SEO/GEO/LLM discovery
registerAnalyticsRoutes(app);
registerVisibilityRoutes(app);
registerDiscoveryAndRedirectRoutes(app);

// Every AI route verifies Firebase ID token (no IAM required) and enforces IP + per-user rate limits.
const aiGuards = [
  rateLimit(60, 60_000, (r) => `ip:${r.ip}`),
  requireAuth(verifyIdToken),
  rateLimit(10, 60_000, (r) => `uid:${r.user!.uid}`),
];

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
  let creditReservation: CreditReservation | null = null;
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

    const uid = (req as AuthedRequest).user?.uid || "";
    const idToken = extractBearerToken(req.headers.authorization);
    const reservationResult = await reserveAiCredit(uid, idToken);
    if ('error' in reservationResult) {
      return res.status(reservationResult.status).json({
        error: reservationResult.error,
        creditStatus: reservationResult.creditStatus,
      });
    }
    creditReservation = reservationResult.reservation;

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
    let customPromptFailed = false;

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
      } else {
        customPromptFailed = true;
      }
    }

    const { promotions, summaryRationale } = generateOptimalScheduleWithPreferences(
      products,
      mergedPreferences,
      parsedAiDirectives
    );

    void recordServerTelemetry({
      req,
      source: "server",
      category: "feature",
      eventName: "ai_strategy_run",
      routePath: "/calendar",
      userId: (req as AuthedRequest).user?.uid,
      summary: `Generated 52-week promo schedule for ${products.length} SKUs.`,
      params: { sku_count: products.length, has_custom_prompt: userPromptRuleText.length > 0 },
    });

    const creditStatus =
      customPromptFailed || !Array.isArray(promotions) || promotions.length === 0
        ? refundAiCredit(
            creditReservation,
            "No credit was used because the AI could not parse your custom rules right now — a standard schedule was created instead."
          )
        : await commitAiCredit(creditReservation);

    return res.json({
      rationale: summaryRationale,
      promotions,
      appliedDirectives: parsedAiDirectives || null,
      creditStatus,
    });
  } catch (error: any) {
    console.error("Error generating strategy:", error);
    const creditStatus = creditReservation
      ? refundAiCredit(creditReservation, "No credit was used because the AI strategy run encountered an error.")
      : undefined;
    void recordServerTelemetry({
      req,
      source: "server",
      category: "error",
      eventName: "ai_strategy_run",
      routePath: "/calendar",
      isIssue: true,
      summary: `Strategy generator fell back after error: ${error?.message || "unknown"}`,
      params: { used_fallback: true },
    });
    try {
      const { promotions, summaryRationale } = generateOptimalScheduleWithPreferences(
        req.body.products || [],
        req.body.preferences
      );
      return res.json({
        rationale: summaryRationale,
        promotions,
        creditStatus,
      });
    } catch {
      return res.status(500).json({
        error: "Strategy generation failed. No credit was used.",
        creditStatus,
      });
    }
  }
});

type ProviderProbeResult = {
  supported: boolean;
  enabled: boolean;
  reason?: string;
};

let authProvidersCache: {
  data: { google: ProviderProbeResult; emailPassword: ProviderProbeResult; checkedAt: number };
  expiresAt: number;
} | null = null;

function hasOperationNotAllowedText(message: unknown): boolean {
  const text = String(message || "").toUpperCase();
  return (
    text.includes("OPERATION_NOT_ALLOWED") ||
    text.includes("ADMIN_ONLY_OPERATION") ||
    text.includes("CONFIGURATION_NOT_FOUND")
  );
}

function hasInvalidConfigText(message: unknown): boolean {
  const text = String(message || "").toUpperCase();
  return text.includes("API_KEY_INVALID") || text.includes("PROJECT_NOT_FOUND");
}

app.get("/api/auth/providers", async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === "true";
  const now = Date.now();
  if (!forceRefresh && authProvidersCache && authProvidersCache.expiresAt > now) {
    return res.json(authProvidersCache.data);
  }

  const apiKey = firebaseConfig?.apiKey;
  const authDomain = firebaseConfig?.authDomain;
  if (!apiKey || !authDomain || firebaseConfig?.projectId === "remixed-project-id") {
    return res.status(503).json({
      google: { supported: false, enabled: false, reason: "Firebase configuration is missing." },
      emailPassword: { supported: false, enabled: false, reason: "Firebase configuration is missing." },
      checkedAt: now,
    });
  }

  const probeGoogle = async (): Promise<ProviderProbeResult> => {
    try {
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: "provider-check@example.com",
            continueUri: `https://${authDomain}`,
            providerId: "google.com",
          }),
          signal: AbortSignal.timeout(5000),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.authUri) {
        return { supported: true, enabled: true };
      }
      const errMsg = data?.error?.message;
      if (hasInvalidConfigText(errMsg)) {
        return {
          supported: false,
          enabled: false,
          reason: "Firebase API key or project configuration is invalid.",
        };
      }
      if (hasOperationNotAllowedText(errMsg) || response.ok) {
        return {
          supported: true,
          enabled: false,
          reason: "Google sign-in is disabled in Firebase Console (Authentication → Sign-in method).",
        };
      }
      return { supported: true, enabled: true };
    } catch {
      return { supported: true, enabled: true };
    }
  };

  const probeEmailPassword = async (): Promise<ProviderProbeResult> => {
    try {
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "provider-check@invalid.example",
            password: "provider-check-invalid",
          }),
          signal: AbortSignal.timeout(5000),
        }
      );
      const data = await response.json().catch(() => ({}));
      const errMsg = data?.error?.message;
      if (hasInvalidConfigText(errMsg)) {
        return {
          supported: false,
          enabled: false,
          reason: "Firebase API key or project configuration is invalid.",
        };
      }
      if (hasOperationNotAllowedText(errMsg)) {
        return {
          supported: true,
          enabled: false,
          reason: "Email/Password sign-in is disabled in Firebase Console (Authentication → Sign-in method).",
        };
      }
      return { supported: true, enabled: true };
    } catch {
      return { supported: true, enabled: true };
    }
  };

  const [google, emailPassword] = await Promise.all([probeGoogle(), probeEmailPassword()]);
  const payload = { google, emailPassword, checkedAt: Date.now() };
  authProvidersCache = { data: payload, expiresAt: Date.now() + 60_000 };
  return res.json(payload);
});

// Health check endpoint
app.get("/api/health", (req: Request, res: Response) => {
  res.json({
    status: "ok",
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

function withTimeoutPromise<T>(promise: Promise<T>, ms: number, label = "Operation"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Rate-limited optional-auth guard for Store Scan barcode lookup & photo AI
const scanLookupGuards = [
  rateLimit(60, 60_000, (r) => `ip:${r.ip}`),
  async (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
    if (token) {
      try {
        req.user = await withTimeoutPromise(verifyIdToken(token), 1500, "verifyIdToken");
      } catch {
        // Proceed cleanly as guest store terminal if token verification times out/fails
      }
    }
    next();
  },
];

function buildServerBarcodeVariants(raw: string): string[] {
  const clean = String(raw || "").replace(/[\s-]+/g, "").trim();
  if (!clean) return [];
  const variants = new Set<string>([clean]);
  if (/^\d+$/.test(clean)) {
    const noLeadingZeros = clean.replace(/^0+/, "");
    if (noLeadingZeros.length >= 7) variants.add(noLeadingZeros);
    if (clean.length === 12) variants.add(`0${clean}`);
    if (clean.length === 13 && clean.startsWith("0")) variants.add(clean.slice(1));
    if (clean.length === 14) {
      const g13 = clean.slice(1);
      variants.add(g13);
      if (g13.startsWith("0")) variants.add(g13.slice(1));
    }
  }
  return Array.from(variants);
}

function inferServerAuGstStatus(name: string, category?: string): { gstApplicable: boolean; rationale: string } {
  const haystack = `${name} ${category || ""}`.toLowerCase();
  const taxableRegex =
    /\b(chocolate|loll(y|ies)|candy|confection|biscuit|cookie|crisp|chips?|pretzel|popcorn|corn\s*chip|cheezel|muesli\s*bar|snack\s*bar|protein\s*bar|soft\s*drink|soda|cola|lemonade|energy\s*drink|sports\s*drink|iced\s*tea|cordial|ice\s*cream|gelato|sorbet|cake|pastry|muffin|donut|doughnut|pie|sausage\s*roll|alcohol|beer|wine|cider|spirits|cleaner|detergent|laundry|dishwash|shampoo|soap|toothpaste|deodorant|toilet\s*paper|paper\s*towel|pet\s*food|dog\s*food|cat\s*food|hardware|stationery|battery|batteries)\b/i;

  if (taxableRegex.test(haystack)) {
    return {
      gstApplicable: true,
      rationale: "10% GST estimate (confectionery, snacks, soft drinks, bakery treats, or non-food). Verify invoice.",
    };
  }

  const gstFreeRegex =
    /\b(cereal|coco\s*pops|corn\s*flakes|weet-?bix|oats|muesli|porridge|flour|sugar|pasta|spaghetti|noodle|rice|olive\s*oil|canola\s*oil|vegetable\s*oil|vinegar|bread|milk|cheese|yoghurt|yogurt|butter|egg|eggs|apple|banana|fruit|vegetable|tomato|potato|onion|coffee|tea|water|tuna|salmon|soup|baked\s*beans|honey|jam|vegemite|peanut\s*butter)\b/i;

  if (gstFreeRegex.test(haystack)) {
    return {
      gstApplicable: false,
      rationale: "GST-Free basic food estimate under AU GST grocery rules. Verify invoice.",
    };
  }

  return {
    gstApplicable: true,
    rationale: "Default 10% GST estimate — verify against supplier tax invoice.",
  };
}

interface ExternalBarcodeHit {
  source: "openfoodfacts" | "upcitemdb";
  matchedBarcode: string;
  productName: string;
  brand: string;
  uomLabel: string;
  category: string;
  imageUrl?: string;
}

async function queryOpenFoodFactsSingle(code: string): Promise<ExternalBarcodeHit | null> {
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
      code
    )}.json?fields=code,product_name,product_name_en,brands,quantity,categories,image_front_small_url,image_url`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": "RangeCraft-AU-StoreScan/1.0 (+https://rangecraft.app)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return null;
    const data: any = await resp.json().catch(() => null);
    if (!data || data.status !== 1 || !data.product) return null;

    const p = data.product;
    const rawName = String(p.product_name_en || p.product_name || "").trim();
    const rawBrand = String(p.brands || "")
      .split(",")[0]
      .trim();
    const rawQty = String(p.quantity || "").trim();
    const rawCategory = String(p.categories || "")
      .split(",")
      .slice(-2)
      .join(" > ")
      .trim();
    const rawImg = String(p.image_front_small_url || p.image_url || "").trim();

    if (!rawName && !rawBrand) return null;

    return {
      source: "openfoodfacts",
      matchedBarcode: String(data.code || code),
      productName: rawName || `${rawBrand} Product`,
      brand: rawBrand,
      uomLabel: rawQty,
      category: rawCategory,
      imageUrl: rawImg.startsWith("https://") ? rawImg : undefined,
    };
  } catch {
    return null;
  }
}

async function queryOpenFoodFacts(variants: string[]): Promise<ExternalBarcodeHit | null> {
  const results = await Promise.all(variants.slice(0, 2).map((code) => queryOpenFoodFactsSingle(code)));
  return results.find(Boolean) || null;
}

async function queryUpcItemDbSingle(code: string): Promise<ExternalBarcodeHit | null> {
  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": "RangeCraft-AU-StoreScan/1.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return null;
    const data: any = await resp.json().catch(() => null);
    const item = Array.isArray(data?.items) ? data.items[0] : null;
    if (!item) return null;

    const rawName = String(item.title || "").trim();
    const rawBrand = String(item.brand || "").trim();
    const rawQty = String(item.size || "").trim();
    const rawCategory = String(item.category || "").trim();
    const firstImg = Array.isArray(item.images)
      ? String(item.images.find((u: any) => typeof u === "string" && u.startsWith("https://")) || "")
      : "";

    if (!rawName && !rawBrand) return null;

    return {
      source: "upcitemdb",
      matchedBarcode: String(item.upc || item.ean || code),
      productName: rawName || `${rawBrand} Product`,
      brand: rawBrand,
      uomLabel: rawQty,
      category: rawCategory,
      imageUrl: firstImg || undefined,
    };
  } catch {
    return null;
  }
}

async function queryUpcItemDb(variants: string[]): Promise<ExternalBarcodeHit | null> {
  const results = await Promise.all(variants.slice(0, 2).map((code) => queryUpcItemDbSingle(code)));
  return results.find(Boolean) || null;
}

const SCAN_ENRICHMENT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedBarcode: {
      type: Type.STRING,
      description: "Digits of any visible barcode on the packaging/label, or empty string if unreadable.",
    },
    productName: {
      type: Type.STRING,
      description: "Clean retail product name including net weight or pack size (e.g., 'Kellogg\\'s Coco Pops 375g').",
    },
    brand: {
      type: Type.STRING,
      description: "Consumer brand name (e.g., 'Kellogg\\'s', 'Coca-Cola', 'Nestlé').",
    },
    uomLabel: {
      type: Type.STRING,
      description: "Net weight, volume, or pack format (e.g., '375g', '1L', '12-pack').",
    },
    retailCategory: {
      type: Type.STRING,
      description: "Concise Australian retail category (e.g., 'Breakfast Cereal', 'Soft Drinks', 'Confectionery').",
    },
    gstApplicable: {
      type: Type.BOOLEAN,
      description: "False for GST-free Australian basic foods (e.g., breakfast cereals, plain milk, oats, olive oil); true for 10% GST items (confectionery, biscuits, soft drinks, snacks, non-food).",
    },
    gstRationale: {
      type: Type.STRING,
      description: "Brief 1-sentence reason for the Australian GST classification note.",
    },
    identified: {
      type: Type.BOOLEAN,
      description: "True if a specific retail product could be identified.",
    },
  },
  required: [
    "productName",
    "brand",
    "uomLabel",
    "retailCategory",
    "gstApplicable",
    "gstRationale",
    "identified",
  ],
};

async function callGeminiScanEnrichment(
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  options?: { perModelTimeoutMs?: number; maxTotalMs?: number }
): Promise<any | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const perModelTimeoutMs = options?.perModelTimeoutMs ?? 4500;
  const maxTotalMs = options?.maxTotalMs ?? 7500;
  const deadline = Date.now() + maxTotalMs;
  const candidateModels = ["gemini-2.5-flash", "gemini-3.1-flash-lite", "gemini-4-hydrogen"];

  for (const model of candidateModels) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 800) break;
    const callBudget = Math.min(perModelTimeoutMs, remainingMs);

    try {
      const response = await withTimeoutPromise(
        ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            responseMimeType: "application/json",
            responseSchema: SCAN_ENRICHMENT_RESPONSE_SCHEMA,
          },
        }),
        callBudget,
        `Gemini ${model}`
      );
      const parsed = parseJsonSafely(response.text);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch {
      // Fail over quickly to the next model or deterministic fallback
    }
  }
  return null;
}

// Step 2 + Step 3: Public Barcode DB Lookup + Clean Packaging Normalization (No Unconfirmed Supplier Guessing)
app.post("/api/scan/lookup-barcode", ...scanLookupGuards, async (req: Request, res: Response) => {
  try {
    const rawBarcode = String(req.body?.barcode || "").trim();
    const variants = buildServerBarcodeVariants(rawBarcode);
    if (variants.length === 0) {
      return res.status(400).json({ error: "Barcode is required for lookup." });
    }

    // Step 2: Query Open Food Facts API v2 and UPCitemdb concurrently for lowest latency
    const [offHit, upcHit] = await Promise.all([
      queryOpenFoodFacts(variants),
      queryUpcItemDb(variants),
    ]);

    const externalHit = offHit || upcHit;
    if (!externalHit) {
      void recordServerTelemetry({
        req,
        source: "server",
        category: "api_health",
        eventName: "scan_lookup_miss",
        routePath: "/scan-order",
        userId: (req as AuthedRequest).user?.uid,
        summary: `Barcode ${variants[0]} not found in public food/product registries.`,
        params: { barcode_length: variants[0].length },
      });
      return res.json({
        found: false,
        barcode: variants[0],
        externalApisChecked: ["openfoodfacts", "upcitemdb"],
        message: "Barcode not found in public product registries. Snap or upload a product photo for AI recognition, or complete Quick Add.",
      });
    }

    // Combine verified product fields from primary and secondary external hits
    const combinedName = offHit?.productName || upcHit?.productName || "";
    const combinedBrand = offHit?.brand || upcHit?.brand || "";
    const combinedUom = offHit?.uomLabel || upcHit?.uomLabel || "";
    const combinedCategory = offHit?.category || upcHit?.category || "";
    const imageUrl = offHit?.imageUrl || upcHit?.imageUrl;

    // Step 3: Clean up observable packaging identity ONLY (never guess supplier, cost, or pack size)
    const enrichmentPrompt = `
You are an Australian retail packaging data cleaner. Clean up raw barcode registry metadata into crisp retail fields.
Do NOT invent or guess wholesale suppliers, distributors, prices, or carton pack quantities.

BARCODE: ${variants[0]}
RAW DATABASE SOURCE: ${externalHit.source}
RAW PRODUCT NAME: ${combinedName || "Unknown"}
RAW BRAND: ${combinedBrand || "Unknown"}
RAW QUANTITY / SIZE: ${combinedUom || "Unknown"}
RAW CATEGORY: ${combinedCategory || "Unknown"}

INSTRUCTIONS:
1. Clean up 'productName' into clear Australian retail style including net weight/volume if known (e.g., "Kellogg's Coco Pops 375g").
2. Extract clean 'brand', 'uomLabel' (e.g., "375g", "1L", "12-pack"), and concise 'retailCategory'.
3. Note likely Australian GST classification for 'gstApplicable' (false for GST-free basic foods such as breakfast cereals, plain milk, oats, flour, pasta, rice, cooking oils; true for 10% GST confectionery, biscuits, soft drinks, snacks, non-food) and a brief 'gstRationale'.
4. Set 'identified': true.
`;

    const aiResult = await callGeminiScanEnrichment([{ text: enrichmentPrompt }]);

    const cleanName =
      (aiResult?.productName && String(aiResult.productName).trim()) ||
      (combinedBrand && !combinedName.toLowerCase().includes(combinedBrand.toLowerCase())
        ? `${combinedBrand} ${combinedName}${combinedUom && !combinedName.includes(combinedUom) ? ` ${combinedUom}` : ""}`
        : `${combinedName}${combinedUom && !combinedName.includes(combinedUom) ? ` ${combinedUom}` : ""}`
      ).trim();

    const cleanBrand = (aiResult?.brand && String(aiResult.brand).trim()) || combinedBrand;
    const cleanUom = (aiResult?.uomLabel && String(aiResult.uomLabel).trim()) || combinedUom;
    const cleanCategory = (aiResult?.retailCategory && String(aiResult.retailCategory).trim()) || combinedCategory || "Grocery";

    const fallbackGst = inferServerAuGstStatus(cleanName, cleanCategory);
    const gstApplicable =
      typeof aiResult?.gstApplicable === "boolean" ? aiResult.gstApplicable : fallbackGst.gstApplicable;
    const gstRationale =
      (aiResult?.gstRationale && String(aiResult.gstRationale).trim()) || fallbackGst.rationale;

    void recordServerTelemetry({
      req,
      source: "server",
      category: "api_health",
      eventName: "scan_lookup_hit",
      routePath: "/scan-order",
      userId: (req as AuthedRequest).user?.uid,
      summary: `Matched barcode ${variants[0]} via ${externalHit.source}.`,
      params: { registry_source: externalHit.source, ai_cleaned: Boolean(aiResult) },
    });

    return res.json({
      found: true,
      source: externalHit.source,
      aiEnriched: Boolean(aiResult),
      item: {
        barcode: variants[0],
        sku: `EAN-${variants[0].slice(-6)}`,
        name: cleanName,
        brand: cleanBrand || undefined,
        uomLabel: cleanUom || undefined,
        category: cleanCategory || undefined,
        imageUrl,
        supplierName: "",
        supplierEmail: "",
        supplierFax: "",
        supplierPhone: "",
        supplierAbn: "",
        supplierContact: "",
        supplierAccountNumber: "",
        supplierAddress: "",
        packSize: 1,
        unitCostExGst: 0,
        gstApplicable,
        source: externalHit.source,
        estimatedFields: {
          supplier: true,
          unitCost: true,
          packSize: true,
          gst: true,
        },
        aiNotes: gstRationale,
      },
    });
  } catch (err) {
    console.error("Error in /api/scan/lookup-barcode:", err);
    void recordServerTelemetry({
      req,
      source: "server",
      category: "error",
      eventName: "scan_lookup_error",
      routePath: "/scan-order",
      isIssue: true,
      summary: "Barcode lookup request failed on the server.",
    });
    return res.status(500).json({ error: "Barcode lookup failed unexpectedly." });
  }
});

// Step 3 (Multimodal Photo Fallback): Identify observable packaging details only (no unconfirmed supplier guessing)
app.post("/api/scan/identify-photo", ...scanLookupGuards, async (req: Request, res: Response) => {
  try {
    const rawImage = String(req.body?.imageBase64 || "").trim();
    const fallbackBarcode = String(req.body?.barcode || "").replace(/[\s-]+/g, "").trim();

    if (!rawImage) {
      return res.status(400).json({ error: "Product photo is required." });
    }

    let mimeType = String(req.body?.mimeType || "image/jpeg").trim();
    let base64Data = rawImage;
    const dataUrlMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(rawImage);
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1];
      base64Data = dataUrlMatch[2];
    }

    if (!base64Data || base64Data.length < 100) {
      return res.status(400).json({ error: "Invalid image data supplied." });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: "AI image recognition is not configured on the server." });
    }

    const photoPrompt = `
You are an Australian retail packaging vision assistant.
Examine this photo of a retail product front, packaging, or shelf label and extract ONLY directly observable product identity details.
Do NOT invent or guess wholesale suppliers, distributors, unit costs, or carton quantities.

${fallbackBarcode ? `SCANNED BARCODE (if not visible in photo): ${fallbackBarcode}` : "No barcode was pre-scanned; read any barcode digits if visible on the pack or shelf ticket."}

INSTRUCTIONS:
- Extract exact visible 'productName' including size/flavour (e.g., "Kellogg's Coco Pops 375g").
- Extract 'brand', 'uomLabel' (e.g., "375g", "1L", "12-pack"), and 'retailCategory'.
- Extract 'detectedBarcode' if barcode digits are clearly printed, otherwise leave empty string.
- Note likely Australian GST classification ('gstApplicable': false for GST-free basic foods like breakfast cereal, oats, plain dairy, oils, pasta; true for 10% GST confectionery, soft drinks, snacks, biscuits, non-food) and concise 'gstRationale'.
- If the image clearly shows no identifiable retail product, set 'identified': false.
`;

    const aiResult = await callGeminiScanEnrichment(
      [
        { inlineData: { mimeType, data: base64Data } },
        { text: photoPrompt },
      ],
      { perModelTimeoutMs: 9000, maxTotalMs: 14000 }
    );

    if (!aiResult || aiResult.identified === false || !aiResult.productName) {
      void recordServerTelemetry({
        req,
        source: "server",
        category: "api_health",
        eventName: "scan_photo_miss",
        routePath: "/scan-order",
        userId: (req as AuthedRequest).user?.uid,
        summary: "Product photo could not be identified clearly.",
      });
      return res.status(422).json({
        found: false,
        error: "Could not clearly identify a retail product from that photo. Try getting closer to the front label or entering the details manually.",
      });
    }

    const detectedDigits = String(aiResult.detectedBarcode || "").replace(/\D/g, "");
    const resolvedBarcode =
      fallbackBarcode ||
      (detectedDigits.length >= 8 && detectedDigits.length <= 14 ? detectedDigits : `PHOTO-${Date.now().toString().slice(-8)}`);

    const cleanName = String(aiResult.productName).trim();
    const cleanBrand = String(aiResult.brand || "").trim();
    const cleanUom = String(aiResult.uomLabel || "").trim();
    const cleanCategory = String(aiResult.retailCategory || "Grocery").trim();
    const fallbackGst = inferServerAuGstStatus(cleanName, cleanCategory);

    void recordServerTelemetry({
      req,
      source: "server",
      category: "api_health",
      eventName: "scan_photo_hit",
      routePath: "/scan-order",
      userId: (req as AuthedRequest).user?.uid,
      summary: `Identified product photo (${cleanCategory}).`,
      params: { category: cleanCategory },
    });

    return res.json({
      found: true,
      source: "gemini_photo",
      item: {
        barcode: resolvedBarcode,
        sku: `AI-${resolvedBarcode.slice(-6)}`,
        name:
          cleanUom && !cleanName.toLowerCase().includes(cleanUom.toLowerCase())
            ? `${cleanName} ${cleanUom}`
            : cleanName,
        brand: cleanBrand || undefined,
        uomLabel: cleanUom || undefined,
        category: cleanCategory || undefined,
        supplierName: "",
        supplierEmail: "",
        supplierFax: "",
        supplierPhone: "",
        supplierAbn: "",
        supplierContact: "",
        supplierAccountNumber: "",
        supplierAddress: "",
        packSize: 1,
        unitCostExGst: 0,
        gstApplicable:
          typeof aiResult.gstApplicable === "boolean" ? aiResult.gstApplicable : fallbackGst.gstApplicable,
        source: "gemini_photo",
        estimatedFields: {
          supplier: true,
          unitCost: true,
          packSize: true,
          gst: true,
        },
        aiNotes:
          String(aiResult.gstRationale || "").trim() || fallbackGst.rationale,
      },
    });
  } catch (err) {
    console.error("Error in /api/scan/identify-photo:", err);
    void recordServerTelemetry({
      req,
      source: "server",
      category: "error",
      eventName: "scan_photo_error",
      routePath: "/scan-order",
      isIssue: true,
      summary: "Photo recognition failed on the server.",
    });
    return res.status(500).json({ error: "Photo recognition failed. Please try again or enter manually." });
  }
});

// AI Product Data Analyzer
app.post("/api/analyze-data", ...aiGuards, async (req: Request, res: Response) => {
  let creditReservation: CreditReservation | null = null;
  try {
    const { products } = req.body;
    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: "Invalid product data" });
    }

    const uid = (req as AuthedRequest).user?.uid || "";
    const idToken = extractBearerToken(req.headers.authorization);
    const reservationResult = await reserveAiCredit(uid, idToken);
    if ('error' in reservationResult) {
      return res.status(reservationResult.status).json({
        error: reservationResult.error,
        creditStatus: reservationResult.creditStatus,
      });
    }
    creditReservation = reservationResult.reservation;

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
    if (!result) {
      const creditStatus = refundAiCredit(
        creditReservation,
        "No credit was used because AI analysis is unavailable right now."
      );
      return res.status(502).json({
        error: "AI analysis is unavailable right now. No credit was used.",
        creditStatus,
      });
    }
    const creditStatus = await commitAiCredit(creditReservation);
    return res.json({ ...result, creditStatus });
  } catch (error: any) {
    console.error("Error analyzing data:", error);
    const creditStatus = creditReservation
      ? refundAiCredit(creditReservation, "No credit was used because the analysis failed.")
      : undefined;
    return res.status(500).json({ error: "Analysis failed. No credit was used.", creditStatus });
  }
});

// AI estimate of market and competitor mechanics (no live data source)
app.post("/api/analyze-market", ...aiGuards, async (req: Request, res: Response) => {
  let creditReservation: CreditReservation | null = null;
  try {
    const { category, subcategory, sku, productName, currentRrp } = req.body;

    const uid = (req as AuthedRequest).user?.uid || "";
    const idToken = extractBearerToken(req.headers.authorization);
    const reservationResult = await reserveAiCredit(uid, idToken);
    if ('error' in reservationResult) {
      return res.status(reservationResult.status).json({
        error: reservationResult.error,
        creditStatus: reservationResult.creditStatus,
      });
    }
    creditReservation = reservationResult.reservation;

    const prompt = `
Analyze current Australian retail market promotional benchmarks, competitive dynamics, price elasticity, and discount mechanics for:
Product: ${productName || "General Retail Range"}
SKU: ${sku || "N/A"}
Category: ${category || "General Merchandise"}
Subcategory: ${subcategory || "All"}
Current RRP: AUD $${currentRrp || 0}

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
      const creditStatus = await commitAiCredit(creditReservation);
      return res.json({ ...result, creditStatus });
    }

    const creditStatus = refundAiCredit(
      creditReservation,
      "No credit was used because AI market analysis is unavailable right now."
    );
    return res.status(502).json({
      error: "AI market analysis is unavailable right now. No credit was used.",
      creditStatus,
    });
  } catch (error: any) {
    console.error("Error analyzing market:", error);
    const creditStatus = creditReservation
      ? refundAiCredit(creditReservation, "No credit was used because market analysis failed.")
      : undefined;
    return res.status(500).json({ error: "Market analysis failed. No credit was used.", creditStatus });
  }
});

// SKU Advisor: Deep tactical recommendation for a specific SKU in a given promotional slot
app.post("/api/sku-advisor", ...aiGuards, async (req: Request, res: Response) => {
  let creditReservation: CreditReservation | null = null;
  try {
    const { product, targetWeek, australianEvent, objective } = req.body;

    if (!product) {
      return res.status(400).json({ error: "Product details are required" });
    }

    const uid = (req as AuthedRequest).user?.uid || "";
    const idToken = extractBearerToken(req.headers.authorization);
    const reservationResult = await reserveAiCredit(uid, idToken);
    if ('error' in reservationResult) {
      return res.status(reservationResult.status).json({
        error: reservationResult.error,
        creditStatus: reservationResult.creditStatus,
      });
    }
    creditReservation = reservationResult.reservation;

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
      const creditStatus = await commitAiCredit(creditReservation);
      return res.json({ ...result, creditStatus });
    }

    const creditStatus = refundAiCredit(
      creditReservation,
      "No credit was used because the AI product advisor is unavailable right now."
    );
    return res.status(502).json({
      error: "AI product advisor is unavailable right now. No credit was used.",
      creditStatus,
    });
  } catch (error: any) {
    console.error("Error in SKU advisor:", error);
    const creditStatus = creditReservation
      ? refundAiCredit(creditReservation, "No credit was used because the product advisor failed.")
      : undefined;
    return res.status(500).json({ error: "Product advisor failed. No credit was used.", creditStatus });
  }
});

// Executive Strategy Briefing Generator
app.post("/api/generate-briefing", ...aiGuards, async (req: Request, res: Response) => {
  let creditReservation: CreditReservation | null = null;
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

    const uid = (req as AuthedRequest).user?.uid || "";
    const idToken = extractBearerToken(req.headers.authorization);
    const reservationResult = await reserveAiCredit(uid, idToken);
    if ('error' in reservationResult) {
      return res.status(reservationResult.status).json({
        error: reservationResult.error,
        creditStatus: reservationResult.creditStatus,
      });
    }
    creditReservation = reservationResult.reservation;

    const totalRevenue = reqRevenue ?? kpis?.annualProjectedRevenueAud ?? 0;
    const totalMargin = reqMargin ?? kpis?.blendedPromoMarginPercent ?? 0;
    const totalUnits = reqUnits ?? kpis?.annualIncrementalUnits ?? 0;
    const targetYear = year || 2026;
    const targetRetailer = retailerName || "Australian National Retail Channels (Grocery, Hardware, Electronics)";
    const strategicObjective = focusObjective || "Balanced Growth & Margin Governance";
    const preparedBy = reqPreparedBy || "National Merchandising & Commercial Strategy Division";

    const promoSummary = Array.isArray(promotions) 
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
- Incremental Unit Lift: +${Math.round(kpis?.overallLiftPercent ?? 0)}%
- Total Incremental Units: ${Math.round(totalUnits).toLocaleString()}
- Key Scheduled Weeks:
${promoSummary}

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
      const creditStatus = await commitAiCredit(creditReservation);
      void recordServerTelemetry({
        req,
        source: "server",
        category: "feature",
        eventName: "ai_briefing_run",
        routePath: "/executive-briefing",
        userId: (req as AuthedRequest).user?.uid,
        summary: "Generated buyer executive briefing via Gemini.",
      });
      return res.json({ ...result, creditStatus });
    }

    const creditStatus = refundAiCredit(
      creditReservation,
      "No credit was used because the AI briefing generator is unavailable right now."
    );
    return res.status(502).json({
      error: "AI executive briefing is unavailable right now. No credit was used.",
      creditStatus,
    });
  } catch (error: any) {
    console.error("Error in generate-briefing endpoint:", error);
    const creditStatus = creditReservation
      ? refundAiCredit(creditReservation, "No credit was used because the briefing generator failed.")
      : undefined;
    void recordServerTelemetry({
      req,
      source: "server",
      category: "error",
      eventName: "ai_briefing_error",
      routePath: "/executive-briefing",
      isIssue: true,
      summary: "Briefing generator failed.",
    });
    return res.status(500).json({ error: "Failed to generate executive briefing. No credit was used.", creditStatus });
  }
});

// Vite middleware & Static serving with per-route SEO/GEO/JSON-LD HTML injection
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "custom",
    });
    app.use(vite.middlewares);

    app.get("*", async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith("/api/")) return next();
      try {
        const indexPath = path.join(process.cwd(), "index.html");
        const rawHtml = fs.readFileSync(indexPath, "utf8");
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const enrichedHtml = injectRouteSeoIntoHtml(transformed, req);
        res.status(200).set({ "Content-Type": "text/html; charset=utf-8" }).send(enrichedHtml);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    const distIndexPath = path.join(distPath, "index.html");
    let cachedTemplate = "";
    let cachedMtimeMs = 0;

    const getTemplateHtml = (): string => {
      try {
        if (!fs.existsSync(distIndexPath)) return "";
        const stat = fs.statSync(distIndexPath);
        if (!cachedTemplate || stat.mtimeMs !== cachedMtimeMs) {
          cachedTemplate = fs.readFileSync(distIndexPath, "utf8");
          cachedMtimeMs = stat.mtimeMs;
        }
        return cachedTemplate;
      } catch {
        return cachedTemplate;
      }
    };

    app.use(express.static(distPath, { index: false }));
    app.get("*", (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith("/api/")) return next();
      if (req.path.startsWith("/assets/") || /\.(?:js|mjs|css|map|json|png|jpe?g|webp|svg|ico|woff2?)$/i.test(req.path)) {
        return res.status(404).type("text/plain").send("Asset not found");
      }
      const template = getTemplateHtml();
      if (!template) {
        return res.status(404).send("Application build not found.");
      }
      const enrichedHtml = injectRouteSeoIntoHtml(template, req);
      return res
        .status(200)
        .set({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        })
        .send(enrichedHtml);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`RangeCraft Server running on http://localhost:${PORT}`);
  });
}

startServer();
