import { UserProfile } from '../types';

// These checks only control what the screen shows. The server enforces payments, AI limits and database writes.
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
