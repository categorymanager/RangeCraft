// Single source of truth for what can be bought. Prices never come from the browser.
export type PlanKey = 'starter_plan' | 'pro_planner';
export type Tier = 'free_trial' | PlanKey | 'enterprise_tier';

export const PLANS: Record<PlanKey, { name: string; priceAud: number; envVar: string }> = {
  starter_plan: { name: 'Starter Plan', priceAud: 59, envVar: 'PAYPAL_PLAN_STARTER' },
  pro_planner: { name: 'Growth Plan', priceAud: 149, envVar: 'PAYPAL_PLAN_GROWTH' },
};

export type Product =
  | { kind: 'export'; name: string; priceAud: number }
  | { kind: 'topup'; name: string; priceAud: number; credits: number }
  | { kind: 'service'; name: string; priceAud: number };

export const PRODUCTS: Record<string, Product> = {
  white_label_pdf: { kind: 'export', name: 'JBP Executive Strategy PDF', priceAud: 19 },
  excel_trade_planner: { kind: 'export', name: '52-Week Trade Excel Model', priceAud: 19 },
  sku_deletion_audit: { kind: 'export', name: 'SKU Rationalisation Audit', priceAud: 19 },
  ai_topup_50: { kind: 'topup', name: 'Scenario Top-Up (+50 runs)', priceAud: 29, credits: 50 },
  service_custom_import: { kind: 'service', name: 'Product Catalogue & Data Setup', priceAud: 299 },
  service_accc_audit: { kind: 'service', name: 'Promotional Schedule & Rule Audit', priceAud: 450 },
  service_jbp_review: { kind: 'service', name: 'Retail Buyer Pitch & JBP Review', priceAud: 899 },
};

export const TIER_LIMITS: Record<Tier, { monthlyAi: number; maxSkus: number; autoReslot: boolean; exportPdf: boolean }> = {
  free_trial: { monthlyAi: 1, maxSkus: 1, autoReslot: false, exportPdf: false },
  starter_plan: { monthlyAi: 30, maxSkus: 150, autoReslot: false, exportPdf: true },
  pro_planner: { monthlyAi: 150, maxSkus: 1000, autoReslot: true, exportPdf: true },
  enterprise_tier: { monthlyAi: 1000, maxSkus: 5000, autoReslot: true, exportPdf: true },
};

export function planKeyForPayPalPlanId(planId: string, env: NodeJS.ProcessEnv = process.env): PlanKey | null {
  if (!planId) return null;
  return (Object.keys(PLANS) as PlanKey[]).find((k) => env[PLANS[k].envVar] === planId) ?? null;
}
