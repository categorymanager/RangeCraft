import React from 'react';
import {
  LayoutDashboard,
  SlidersHorizontal,
  Package,
  CalendarDays,
  Calculator,
  TrendingUp,
  FileText,
  Lightbulb,
  Users,
  Link2,
  Settings,
  ShieldCheck,
  LogOut,
  Zap,
  HelpCircle,
  ScanBarcode,
  Activity,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { AppTab, UserProfile } from '../types';
import { RangeCraftLogo } from './RangeCraftLogo';
import { canClaimFreeTrial, getTrialCountdown } from '../utils/entitlements';

interface EnterpriseSidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  user: UserProfile | null;
  onOpenAuthModal: () => void;
  onOpenPricingModal: () => void;
  onLogout: () => void;
  skusAtRiskCount?: number;
  clashCount?: number;
  productsCount?: number;
  isContactAdmin?: boolean;
}

export const EnterpriseSidebar: React.FC<EnterpriseSidebarProps> = ({
  activeTab,
  onSelectTab,
  user,
  onOpenAuthModal,
  onOpenPricingModal,
  onLogout,
  skusAtRiskCount = 0,
  clashCount = 0,
  productsCount = 0,
  isContactAdmin = false,
}) => {
  const trialEligible = canClaimFreeTrial(user);
  const trialCountdown = getTrialCountdown(user);
  const isGuest = !user || user.uid === 'guest-local';

  const mainNav: Array<{
    id: AppTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
    matchTabs?: AppTab[];
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, matchTabs: ['dashboard', 'directory'] },
    { id: 'promotion-builder', label: 'Promotions', icon: SlidersHorizontal, matchTabs: ['promotion-builder', 'week-studio', 'commercial-journey'] },
    { id: 'catalog', label: 'Products', icon: Package, matchTabs: ['catalog', 'deletion-engine'] },
    { id: 'scan-order', label: 'Scan & Order', icon: ScanBarcode },
    { id: 'calendar', label: 'Retail Calendar', icon: CalendarDays },
    { id: 'breakeven-basket', label: 'Margin Simulator', icon: Calculator },
    { id: 'analytics', label: 'Trade Spend', icon: TrendingUp },
    { id: 'executive-briefing', label: 'Reports', icon: FileText },
    {
      id: 'commercial-insights',
      label: 'Commercial Insights',
      icon: Lightbulb,
      badge: skusAtRiskCount + clashCount > 0 ? skusAtRiskCount + clashCount : undefined,
      matchTabs: ['commercial-insights', 'market-intel'],
    },
  ];

  const orgNav: Array<{
    id: AppTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    matchTabs?: AppTab[];
    badge?: number;
  }> = [
    { id: 'crm', label: 'Team & CRM', icon: Users },
    { id: 'wholesale', label: 'Wholesale & POs', icon: Link2 },
    { id: 'clashes', label: 'Custom Rules', icon: ShieldCheck, badge: clashCount > 0 ? clashCount : undefined },
    { id: 'billing', label: 'Billing & Plans', icon: Settings },
    { id: 'contact', label: 'Support Messages', icon: MessageSquare },
    ...(isContactAdmin
      ? [
          { id: 'admin-messages' as AppTab, label: 'Admin Messages', icon: ShieldCheck },
          { id: 'admin-visibility' as AppTab, label: 'Live SEO & Demand', icon: Sparkles },
        ]
      : []),
    { id: 'activity-log', label: 'Tracking & Health', icon: Activity },
  ];

  const isNavActive = (item: { id: AppTab; matchTabs?: AppTab[] }) => {
    if (activeTab === item.id) return true;
    return item.matchTabs ? item.matchTabs.includes(activeTab) : false;
  };

  const planLabel = trialCountdown.isTrialing
    ? `Trial · ${trialCountdown.badgeLabel}`
    : isGuest
    ? 'Signed Out'
    : user?.subscriptionTier === 'enterprise_tier'
    ? 'Enterprise'
    : user?.subscriptionTier === 'pro_planner'
    ? 'Growth'
    : user?.subscriptionTier === 'starter_plan'
    ? 'Starter'
    : 'Free Plan';

  return (
    <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:shrink-0 bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] border-r border-[var(--rc-border)] min-h-[calc(100vh-4rem)] select-none transition-colors">
      {/* Workspace Brand & Tenant */}
      <div className="px-5 pt-5 pb-4 border-b border-[var(--rc-border-subtle)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className="text-left cursor-pointer focus:outline-none"
        >
          <RangeCraftLogo size="sm" showSubtitle={false} />
        </button>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <nav aria-label="Primary Workspace" className="space-y-1">
          {mainNav.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                className={`w-full min-h-[40px] px-3.5 py-2 rounded-2xl text-sm font-medium flex items-center justify-between gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--rc-accent-primary)] text-white font-semibold shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:bg-[var(--rc-surface-subtle)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[var(--rc-ink-dim)]'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 ? (
                  <span
                    className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-lg ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div>
          <div className="px-3.5 mb-2 text-[11px] font-bold tracking-wider uppercase text-[var(--rc-ink-dim)]">
            Organisation
          </div>
          <nav aria-label="Organisation Settings" className="space-y-1">
            {orgNav.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={item.label}
                  className={`w-full min-h-[40px] px-3.5 py-2 rounded-2xl text-sm font-medium flex items-center justify-between gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--rc-accent-primary)] text-white font-semibold shadow-xs'
                      : 'text-[var(--rc-ink-muted)] hover:bg-[var(--rc-surface-subtle)] hover:text-[var(--rc-ink-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[var(--rc-ink-dim)]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 ? (
                    <span
                      className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-lg ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Account / Plan Card */}
      <div className="p-3 border-t border-[var(--rc-border-subtle)] space-y-2.5">
        <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--rc-ink-primary)] truncate">
              {!isGuest
                ? user?.companyName || user?.displayName || 'Commercial Team'
                : 'Account'}
            </span>
            <span
              className={`text-[11px] font-bold shrink-0 tabular-nums px-2 py-0.5 rounded-lg ${
                trialCountdown.isTrialing
                  ? trialCountdown.urgency === 'warning'
                    ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                    : 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                  : 'bg-[var(--rc-surface)] text-[var(--rc-accent-primary)] border border-[var(--rc-border)]'
              }`}
            >
              {planLabel}
            </span>
          </div>

          {trialCountdown.isTrialing ? (
            <div className="text-[11px] text-[var(--rc-bar-net)] font-semibold leading-snug tabular-nums">
              {trialCountdown.detailLabel}
            </div>
          ) : !isGuest && user ? (
            <div className="text-xs text-[var(--rc-ink-muted)] flex items-center justify-between tabular-nums">
              <span>Scenario credits</span>
              <span className="text-[var(--rc-ink-primary)] font-bold">
                {user.unlimitedAi ? 'Unlimited' : (user.aiGenerationsRemaining ?? 0) + (user.aiTopUpCredits ?? 0)}
              </span>
            </div>
          ) : null}

          {(isGuest || user?.subscriptionTier === 'free_trial') && (
            <div className="space-y-1.5 pt-0.5">
              {trialEligible && (
                <button
                  type="button"
                  onClick={onOpenPricingModal}
                  className="w-full min-h-[36px] px-3 py-1.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Start 14-Day Free Trial</span>
                </button>
              )}
              {isGuest && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="w-full min-h-[34px] px-3 py-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Sign In to Account
                </button>
              )}
              {!isGuest && !trialEligible && (
                <button
                  type="button"
                  onClick={onOpenPricingModal}
                  className="w-full min-h-[36px] px-3 py-1.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Upgrade Plan</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => onSelectTab('directory')}
            className="text-xs text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] flex items-center gap-1.5 cursor-pointer py-1 font-medium"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Workspace Hub</span>
          </button>
          {!isGuest && (
            <button
              type="button"
              onClick={onLogout}
              className="text-xs text-[var(--rc-ink-muted)] hover:text-[var(--rc-bar-discount)] flex items-center gap-1 cursor-pointer py-1 font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
