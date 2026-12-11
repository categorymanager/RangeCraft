import { UserProfile } from '../types';

export function hasActivePaidSubscription(user?: UserProfile | null): boolean {
  if (!user) return false;
  return user.subscriptionTier !== 'free_trial' && user.subscriptionStatus === 'active';
}

export function hasUsedFreeTrial(user?: UserProfile | null): boolean {
  return Boolean(user?.trialUsed) || hasActivePaidSubscription(user);
}

export function canClaimFreeTrial(user?: UserProfile | null): boolean {
  return !hasUsedFreeTrial(user);
}

export interface TrialCountdownInfo {
  isTrialing: boolean;
  isExpired: boolean;
  daysRemaining: number;
  hoursRemaining: number;
  msRemaining: number;
  badgeLabel: string;
  detailLabel: string;
  urgency: 'normal' | 'warning' | 'expired';
  expiresAtIso: string;
}

export function getTrialCountdown(user?: UserProfile | null, nowMs = Date.now()): TrialCountdownInfo {
  const empty: TrialCountdownInfo = {
    isTrialing: false,
    isExpired: false,
    daysRemaining: 0,
    hoursRemaining: 0,
    msRemaining: 0,
    badgeLabel: '',
    detailLabel: '',
    urgency: 'normal',
    expiresAtIso: '',
  };

  if (!user || user.subscriptionStatus !== 'trialing') {
    return empty;
  }

  const parsedMs = user.trialExpiresAt ? Date.parse(String(user.trialExpiresAt)) : NaN;
  const fallbackMs = nowMs + 14 * 24 * 60 * 60 * 1000;
  const targetMs = Number.isFinite(parsedMs) ? parsedMs : fallbackMs;
  const msRemaining = targetMs - nowMs;

  if (msRemaining <= 0) {
    return {
      isTrialing: false,
      isExpired: true,
      daysRemaining: 0,
      hoursRemaining: 0,
      msRemaining: 0,
      badgeLabel: 'Trial Ended',
      detailLabel: 'Your 14-day Growth trial has ended',
      urgency: 'expired',
      expiresAtIso: new Date(targetMs).toISOString(),
    };
  }

  const hoursRemaining = Math.max(1, Math.ceil(msRemaining / (60 * 60 * 1000)));
  const daysRemaining = Math.max(1, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));

  const badgeLabel =
    msRemaining < 24 * 60 * 60 * 1000
      ? hoursRemaining <= 1
        ? '<1h left'
        : `${hoursRemaining}h left`
      : `${daysRemaining}d left`;

  const detailLabel =
    msRemaining < 24 * 60 * 60 * 1000
      ? `${hoursRemaining} ${hoursRemaining === 1 ? 'hour' : 'hours'} remaining in 14-day Growth trial`
      : `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} remaining in 14-day Growth trial`;

  return {
    isTrialing: true,
    isExpired: false,
    daysRemaining,
    hoursRemaining,
    msRemaining,
    badgeLabel,
    detailLabel,
    urgency: daysRemaining <= 3 ? 'warning' : 'normal',
    expiresAtIso: new Date(targetMs).toISOString(),
  };
}

export function resolveClientEntitlements(data: Partial<UserProfile>): Partial<UserProfile> {
  const isTrialing = data.subscriptionStatus === 'trialing';
  const trialExpired =
    isTrialing &&
    Boolean(data.trialExpiresAt) &&
    Number.isFinite(Date.parse(String(data.trialExpiresAt))) &&
    Date.parse(String(data.trialExpiresAt)) <= Date.now();

  if (trialExpired) {
    return {
      subscriptionTier: 'free_trial',
      subscriptionStatus: 'active',
      aiMonthlyAllowance: 1,
      aiGenerationsRemaining: Math.min(Number(data.aiGenerationsRemaining ?? 1), 1),
      canExportPdf: false,
      canAutoReslot: false,
      maxSkusAllowed: 1,
      unlimitedAi: false,
    };
  }

  const tier = data.subscriptionTier || 'free_trial';
  const defaultLimits =
    tier === 'enterprise_tier'
      ? { aiMonthlyAllowance: 999999, unlimitedAi: true, canExportPdf: true, canAutoReslot: true, maxSkusAllowed: 5000 }
      : tier === 'pro_planner'
      ? { aiMonthlyAllowance: 150, unlimitedAi: false, canExportPdf: true, canAutoReslot: true, maxSkusAllowed: 1000 }
      : tier === 'starter_plan'
      ? { aiMonthlyAllowance: 30, unlimitedAi: false, canExportPdf: true, canAutoReslot: true, maxSkusAllowed: 150 }
      : { aiMonthlyAllowance: 1, unlimitedAi: false, canExportPdf: false, canAutoReslot: false, maxSkusAllowed: 1 };

  return {
    subscriptionTier: tier,
    subscriptionStatus: data.subscriptionStatus || 'active',
    aiMonthlyAllowance: data.aiMonthlyAllowance ?? defaultLimits.aiMonthlyAllowance,
    aiGenerationsRemaining: data.aiGenerationsRemaining ?? defaultLimits.aiMonthlyAllowance,
    aiTopUpCredits: data.aiTopUpCredits ?? 0,
    unlimitedAi: data.unlimitedAi ?? defaultLimits.unlimitedAi,
    canExportPdf: data.canExportPdf ?? defaultLimits.canExportPdf,
    canAutoReslot: data.canAutoReslot ?? defaultLimits.canAutoReslot,
    maxSkusAllowed: data.maxSkusAllowed ?? defaultLimits.maxSkusAllowed,
    unlockedExports: data.unlockedExports ?? [],
    trialExpiresAt: data.trialExpiresAt ?? '',
    trialUsed: Boolean(data.trialUsed),
  };
}
