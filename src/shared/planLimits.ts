import type { CheckoutPlanType, SubscriptionTier, UserProfile } from '../types';

export interface PlanLimitDefinition {
  tier: SubscriptionTier;
  label: string;
  shortLabel: string;
  maxProducts: number;
  aiMonthlyAllowance: number;
  unlimitedAi: boolean;
  priceAud: number;
  priceLabel: string;
  canStartTrial: boolean;
  checkoutId: string;
  checkoutPlanType?: CheckoutPlanType;
}

export const PLAN_LIMITS: Record<SubscriptionTier, PlanLimitDefinition> = {
  free_trial: {
    tier: 'free_trial',
    label: 'Free Plan',
    shortLabel: 'Free',
    maxProducts: 1,
    aiMonthlyAllowance: 1,
    unlimitedAi: false,
    priceAud: 0,
    priceLabel: '$0 / month',
    canStartTrial: false,
    checkoutId: 'free_trial',
  },
  starter_plan: {
    tier: 'starter_plan',
    label: 'Starter Plan',
    shortLabel: 'Starter',
    maxProducts: 150,
    aiMonthlyAllowance: 30,
    unlimitedAi: false,
    priceAud: 59,
    priceLabel: '$59 / month',
    canStartTrial: false,
    checkoutId: 'starter_plan',
    checkoutPlanType: 'starter_subscription',
  },
  pro_planner: {
    tier: 'pro_planner',
    label: 'Growth Plan',
    shortLabel: 'Growth',
    maxProducts: 1000,
    aiMonthlyAllowance: 150,
    unlimitedAi: false,
    priceAud: 149,
    priceLabel: '$149 / month',
    canStartTrial: true,
    checkoutId: 'pro_planner',
    checkoutPlanType: 'pro_subscription',
  },
  enterprise_tier: {
    tier: 'enterprise_tier',
    label: 'Enterprise Plan',
    shortLabel: 'Enterprise',
    maxProducts: 5000,
    aiMonthlyAllowance: 999999,
    unlimitedAi: true,
    priceAud: 499,
    priceLabel: 'Custom quote',
    canStartTrial: false,
    checkoutId: 'enterprise_tier',
    checkoutPlanType: 'enterprise_subscription',
  },
};

export const PLAN_ORDER: SubscriptionTier[] = [
  'free_trial',
  'starter_plan',
  'pro_planner',
  'enterprise_tier',
];

export function getPlanLimitDef(tier?: SubscriptionTier | null): PlanLimitDefinition {
  if (tier && tier in PLAN_LIMITS) {
    return PLAN_LIMITS[tier];
  }
  return PLAN_LIMITS.free_trial;
}

export function getMaxProductsForUser(user?: Partial<UserProfile> | null): number {
  if (!user) return PLAN_LIMITS.free_trial.maxProducts;
  const tierDef = getPlanLimitDef(user.subscriptionTier);
  if (user.subscriptionTier === 'enterprise_tier') {
    return Math.max(tierDef.maxProducts, Number(user.maxSkusAllowed || 0));
  }
  const explicit = Number(user.maxSkusAllowed);
  if (Number.isFinite(explicit) && explicit > 0) {
    // Never exceed the canonical cap for the declared tier on the client side
    return Math.min(explicit, tierDef.maxProducts);
  }
  return tierDef.maxProducts;
}

export function getRecommendedPlanForCount(productCount: number): PlanLimitDefinition {
  const safeCount = Math.max(1, Math.floor(productCount));
  if (safeCount <= PLAN_LIMITS.free_trial.maxProducts) return PLAN_LIMITS.free_trial;
  if (safeCount <= PLAN_LIMITS.starter_plan.maxProducts) return PLAN_LIMITS.starter_plan;
  if (safeCount <= PLAN_LIMITS.pro_planner.maxProducts) return PLAN_LIMITS.pro_planner;
  return PLAN_LIMITS.enterprise_tier;
}

export function buildOverLimitHeadline(params: {
  detectedCount: number;
  currentLimit: number;
  context: 'import' | 'add';
}): string {
  const { detectedCount, currentLimit, context } = params;
  const recommended = getRecommendedPlanForCount(detectedCount);
  const word = detectedCount === 1 ? 'product' : 'products';

  if (detectedCount > PLAN_LIMITS.enterprise_tier.maxProducts) {
    return context === 'import'
      ? `Your file has ${detectedCount.toLocaleString()} ${word}—talk to us about Enterprise for large ranges`
      : `You're at ${currentLimit.toLocaleString()} ${word}—talk to us about Enterprise for large ranges`;
  }

  if (context === 'import') {
    return `Your file has ${detectedCount.toLocaleString()} ${word}—upgrade to ${recommended.shortLabel} to import all ${detectedCount.toLocaleString()}`;
  }

  return `You're using ${currentLimit.toLocaleString()} of ${currentLimit.toLocaleString()} ${currentLimit === 1 ? 'product' : 'products'}—upgrade to ${recommended.shortLabel} to add more`;
}

export const PENDING_IMPORT_STORAGE_KEY_PREFIX = 'rangecraft_pending_product_import_v1_';

export type PendingImportMode = 'import_only' | 'import_and_build';

export interface PendingProductImportInfo {
  uid: string;
  fileName: string;
  productCount: number;
  mode: PendingImportMode;
  recommendedTier: SubscriptionTier;
  createdAt: string;
}
