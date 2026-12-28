import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { StrategyKPIs, ThemeMode, UserProfile, AppTab } from '../types';
import { useActiveCurrency, CURRENCY_CONFIGS } from '../utils/currency';
import { canClaimFreeTrial, getTrialCountdown, hasActivePaidSubscription } from '../utils/entitlements';
import {
  Building2,
  ShieldCheck,
  Sparkles,
  ChevronDown,
  Moon,
  Sun,
  Check,
  Menu,
  X,
  Layers,
  Calendar,
  FileText,
  Lock,
  Clock,
  CheckCircle2,
  TrendingUp,
  BarChart3,
  Users,
  Tag,
  Activity,
  ArrowRight,
  Zap,
  SlidersHorizontal,
  Compass,
  Boxes,
  ShoppingCart,
  LayoutGrid,
  HelpCircle,
  ScanBarcode,
} from 'lucide-react';

import { RangeCraftLogo } from './RangeCraftLogo';
import { UserAccountMenu } from './UserAccountMenu';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  kpis: StrategyKPIs;
  user: UserProfile | null;
  onOpenAuthModal: () => void;
  onOpenPricingModal: () => void;
  onSignOut: () => void;
  onOpenAiOptimizer: () => void;
  onExportCsv?: () => void;
  onOpenAddSku?: () => void;
  onOpenUploadModal?: () => void;
  onOpenAboutModal?: () => void;
  onOpenAdminDashboard?: () => void;
  onOpenInventoryManager?: () => void;
  onOpenEditRange?: () => void;
  selectedWeekNum?: number;
  currentTheme: ThemeMode;
  onOpenThemeModal?: () => void;
  onSelectTheme: (theme: ThemeMode) => void;
  isLandingPage?: boolean;
  onNavigateHomeSection?: (sectionId: string) => void;
  isSaving?: boolean;
  lastSyncedTime?: string | null;
  productsCount?: number;
  isContactAdmin?: boolean;
}

export interface WorkflowStep {
  id: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  tab: AppTab;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'step-1',
    stepNumber: 1,
    title: '1. Range Diagnostics',
    subtitle: 'SKUs, COGS & Margins',
    tab: 'catalog',
    badge: 'Range',
    icon: Layers,
  },
  {
    id: 'step-2',
    stepNumber: 2,
    title: '2. Promotional Planner',
    subtitle: '52-Week Calendar',
    tab: 'calendar',
    badge: '52W Grid',
    icon: Calendar,
  },
  {
    id: 'step-3',
    stepNumber: 3,
    title: '3. Schedule Guard',
    subtitle: 'Custom Rules Checks',
    tab: 'clashes',
    badge: 'Rules',
    icon: ShieldCheck,
  },
  {
    id: 'step-4',
    stepNumber: 4,
    title: '4. Executive JBP Deck',
    subtitle: 'Buyer Pitch Export',
    tab: 'executive-briefing',
    badge: 'JBP Deck',
    icon: FileText,
  },
  {
    id: 'step-5',
    stepNumber: 5,
    title: '5. Trade Waterfall',
    subtitle: 'Scan Rebates & Terms',
    tab: 'analytics',
    badge: 'Lock Plan',
    icon: Lock,
  },
];

interface ToolItem {
  name: string;
  description: string;
  tab: AppTab;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface ToolSuiteGroup {
  id: string;
  title: string;
  badge: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  items: ToolItem[];
}

export const TOOL_SUITES: ToolSuiteGroup[] = [
  {
    id: 'strategy-jbp',
    title: 'Commercial OS',
    badge: 'Executive',
    description: 'Executive performance, promotion builder & insights',
    icon: Compass,
    items: [
      {
        name: 'Executive Dashboard',
        description: 'Forecast revenue, profit & SKUs at risk',
        tab: 'dashboard',
        badge: 'Home',
        icon: LayoutGrid,
      },
      {
        name: 'Promotion Builder',
        description: '4-step guided promotion validation & margin waterfall',
        tab: 'promotion-builder',
        badge: 'Builder',
        icon: Zap,
      },
      {
        name: 'Commercial Insights',
        description: 'Quantified profit recovery & margin risk alerts',
        tab: 'commercial-insights',
        badge: 'Insights',
        icon: TrendingUp,
      },
      {
        name: 'Executive Pitch Deck',
        description: 'Buyer JBP slides & category waterfalls',
        tab: 'executive-briefing',
        badge: 'Reports',
        icon: FileText,
      },
    ],
  },
  {
    id: 'trade-compliance',
    title: 'Calendar & Custom Rules',
    badge: 'Custom Rules',
    description: '52-week scheduling and hiatus thresholds',
    icon: ShieldCheck,
    items: [
      {
        name: '52-Week Retail Calendar',
        description: 'Interactive promo matrix with auto-formulate & reslotter',
        tab: 'calendar',
        badge: '52 Weeks',
        icon: Calendar,
      },
      {
        name: 'Custom Rules & Schedule Guard',
        description: 'Automated gap audit & custom scheduling thresholds',
        tab: 'clashes',
        badge: 'Rules',
        icon: ShieldCheck,
      },
      {
        name: 'Week Detail Studio',
        description: 'Weekly mechanics, scan rebates & channel split',
        tab: 'week-studio',
        badge: 'Editor',
        icon: SlidersHorizontal,
      },
    ],
  },
  {
    id: 'sku-margins',
    title: 'Products & Margin',
    badge: 'Profit Engine',
    description: 'Product range, trade spend & carton orders',
    icon: Boxes,
    items: [
      {
        name: 'Product & SKU Matrix',
        description: 'Master SKU catalogue, COGS, RRP & funding tiers',
        tab: 'catalog',
        badge: 'Products',
        icon: Layers,
      },
      {
        name: 'Margin Simulator & Trade Spend',
        description: 'Scan funding, co-op spend & dead net margins',
        tab: 'analytics',
        badge: 'Simulator',
        icon: BarChart3,
      },
      {
        name: 'Wholesale Carton Orders',
        description: 'Volume break tiers, breakeven & settlement tracking',
        tab: 'wholesale',
        badge: 'Orders',
        icon: ShoppingCart,
      },
      {
        name: 'Scan & Order',
        description: 'Mobile barcode scanner & supplier-split PO builder',
        tab: 'scan-order',
        badge: 'Scanner',
        icon: ScanBarcode,
      },
      {
        name: 'Breakeven & Basket Simulator',
        description: 'Volume lift modeling and basket drivers',
        tab: 'breakeven-basket',
        badge: 'Simulator',
        icon: Zap,
      },
      {
        name: 'SKU Deletion Engine',
        description: 'Range rationalisation & tail SKU audit',
        tab: 'deletion-engine',
        badge: 'Audit',
        icon: Tag,
      },
    ],
  },
  {
    id: 'governance-crm',
    title: 'CRM & Governance',
    badge: 'Channels',
    description: 'Channel terms, team & activity logs',
    icon: Users,
    items: [
      {
        name: 'Partner CRM & Terms',
        description: 'Channel buyer contacts, deals & trading terms',
        tab: 'crm',
        badge: 'Channels',
        icon: Building2,
      },
      {
        name: 'Market Intelligence',
        description: 'Category promo depth & pricing benchmarks',
        tab: 'market-intel',
        badge: 'Intel',
        icon: Sparkles,
      },
      {
        name: 'Activity History & Audit Log',
        description: 'Timestamped log of schedule edits and billing',
        tab: 'activity-log',
        badge: 'Logs',
        icon: Activity,
      },
    ],
  },
];

const CORE_STEP_TABS: AppTab[] = ['catalog', 'calendar', 'clashes', 'executive-briefing', 'analytics'];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  user,
  onOpenAuthModal,
  onOpenPricingModal,
  onSignOut,
  onOpenAiOptimizer,
  onOpenAboutModal,
  onOpenInventoryManager,
  onOpenEditRange,
  currentTheme,
  onSelectTheme,
  onNavigateHomeSection,
  isContactAdmin = false,
}) => {
  const isLight = currentTheme.includes('light');
  const trialCountdown = getTrialCountdown(user);
  const { currency, setCurrency } = useActiveCurrency();

  const isAuthenticated = Boolean(user && user.uid !== 'guest-local');
  const isPublicPage = activeTab === 'overview' || activeTab === 'who-its-for' || activeTab === 'about' || activeTab === 'sitemap' || activeTab === 'contact' || activeTab === 'terms' || activeTab === 'privacy' || activeTab === 'copyright';
  const isMinimalLandingHeader = isPublicPage;
  const [isSuitesDropdownOpen, setIsSuitesDropdownOpen] = useState(false);
  const [isCurrencyDropdownOpen, setIsCurrencyDropdownOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'workspaces'>(isAuthenticated ? 'workspaces' : 'overview');

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setDrawerTab(isAuthenticated ? 'workspaces' : 'overview');
    setIsMobileDrawerOpen(false);
    setIsSuitesDropdownOpen(false);
    setIsCurrencyDropdownOpen(false);
  }, [isAuthenticated, activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleViewportChange = () => {
      if (mq.matches) {
        setIsMobileDrawerOpen(false);
      }
    };
    handleViewportChange();
    if (mq.addEventListener) {
      mq.addEventListener('change', handleViewportChange);
      return () => mq.removeEventListener('change', handleViewportChange);
    }
    mq.addListener(handleViewportChange);
    return () => mq.removeListener(handleViewportChange);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setIsSuitesDropdownOpen(false);
        setIsCurrencyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileDrawerOpen(false);
        setIsSuitesDropdownOpen(false);
        setIsCurrencyDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isMobileDrawerOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileDrawerOpen]);

  const currentStepIndex = WORKFLOW_STEPS.findIndex(s => s.tab === activeTab);
  const currencyOptions = Object.values(CURRENCY_CONFIGS);

  const navigateTo = (tab: AppTab) => {
    setActiveTab(tab);
    setIsMobileDrawerOpen(false);
    setIsSuitesDropdownOpen(false);
  };

  const scrollToLandingSection = (sectionId: string) => {
    setIsMobileDrawerOpen(false);
    setIsSuitesDropdownOpen(false);
    if (isAuthenticated && sectionId === 'pricing') {
      onOpenPricingModal();
      return;
    }
    if (onNavigateHomeSection) {
      onNavigateHomeSection(sectionId);
      return;
    }
    if (activeTab !== 'overview') {
      setActiveTab('overview');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const publicNavItems: Array<
    | { label: string; kind: 'section'; sectionId: string; href: string }
    | { label: string; kind: 'tab'; tab: AppTab; href: string }
  > = [
    { label: 'Solutions', kind: 'section', sectionId: 'solutions', href: '/#solutions' },
    { label: "Who it's for", kind: 'tab', tab: 'who-its-for', href: '/who-its-for' },
    { label: 'How it works', kind: 'section', sectionId: 'steps', href: '/#steps' },
    { label: 'About', kind: 'tab', tab: 'about', href: '/about' },
    { label: 'Contact', kind: 'tab', tab: 'contact', href: '/contact' },
    { label: 'Pricing', kind: 'section', sectionId: 'pricing', href: '/#pricing' },
  ];

  const primaryLinks: { label: string; tab: AppTab }[] = [
    { label: 'Dashboard', tab: 'dashboard' },
    { label: 'Promotions', tab: 'promotion-builder' },
    { label: 'Products', tab: 'catalog' },
    { label: 'Calendar', tab: 'calendar' },
    { label: 'Scan & Order', tab: 'scan-order' },
    { label: 'Insights', tab: 'commercial-insights' },
  ];

  const showStepBar = isAuthenticated && activeTab !== 'overview' && CORE_STEP_TABS.includes(activeTab);

  const mobileDrawerPortal =
    isMobileDrawerOpen && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[70]" data-drawer-open="true">
            <div
              onClick={() => setIsMobileDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Mobile Navigation Drawer"
              className="fixed top-0 right-0 bottom-0 z-[71] w-full max-w-sm h-[100dvh] flex flex-col border-l border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl overflow-hidden overscroll-contain"
            >
                  {/* Drawer Header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--rc-border)] bg-[var(--rc-canvas)] shrink-0">
                    <RangeCraftLogo
                      size="sm"
                      variant={isMinimalLandingHeader ? 'spoke' : 'full'}
                      showSubtitle={false}
                    />
                    <button
                      type="button"
                      onClick={() => setIsMobileDrawerOpen(false)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--rc-ink-primary)] hover:bg-[var(--rc-border)]/50 transition-colors cursor-pointer"
                      aria-label="Close navigation menu"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {isMinimalLandingHeader ? (
                    <div className="flex-1 flex flex-col justify-between bg-[var(--rc-canvas)] p-5 overflow-y-auto overscroll-contain">
                      <nav aria-label="Mobile main navigation" className="space-y-2">
                        {publicNavItems.map((item) => {
                          const isCurrent = item.kind === 'tab' && activeTab === item.tab;
                          return (
                            <a
                              key={item.label}
                              href={item.href}
                              aria-current={isCurrent ? 'page' : undefined}
                              onClick={(e) => {
                                e.preventDefault();
                                if (item.kind === 'tab') {
                                  navigateTo(item.tab);
                                } else {
                                  scrollToLandingSection(item.sectionId);
                                }
                              }}
                              className={`w-full min-h-[48px] flex items-center justify-between px-4 py-3 rounded-2xl text-base font-bold transition-colors ${
                                isCurrent
                                  ? 'bg-[var(--rc-surface)] text-[var(--rc-accent-primary)] border border-[var(--rc-border)]'
                                  : 'text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)]/80'
                              }`}
                            >
                              <span>{item.label}</span>
                              <ArrowRight className="w-4 h-4 text-[var(--rc-ink-muted)] shrink-0" />
                            </a>
                          );
                        })}
                      </nav>

                      <div className="pt-6 mt-6 border-t border-[var(--rc-border)] space-y-3">
                        {!isAuthenticated ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setIsMobileDrawerOpen(false);
                                onOpenAuthModal();
                              }}
                              className="rc-btn-pill w-full bg-[var(--rc-surface)] border border-[var(--rc-border)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)]"
                            >
                              Sign in
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsMobileDrawerOpen(false);
                                onOpenAuthModal();
                              }}
                              className="rc-btn-pill rc-btn-primary-lg w-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
                            >
                              Start free
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigateTo('dashboard')}
                            className="rc-btn-pill rc-btn-primary-lg w-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
                          >
                            Open app
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                  <>
                  {/* Scrollable Drawer Content */}
                  <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-5">
                    {/* Mobile Display Preferences & Auto-Formulate Shortcut */}
                    <div className="p-3.5 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                            Display Currency
                          </span>
                          <span className="text-[11px] font-mono font-bold text-[var(--rc-accent-primary)]">
                            {currency}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {currencyOptions.map((opt) => {
                            const selected = currency === opt.code;
                            return (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() => setCurrency(opt.code)}
                                className={`min-h-[38px] px-1.5 py-1 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex flex-col items-center justify-center border ${
                                  selected
                                    ? 'bg-[var(--rc-accent-primary)] border-[var(--rc-accent-primary)] text-white shadow-xs'
                                    : 'bg-[var(--rc-surface)] border-[var(--rc-border)] text-[var(--rc-ink-muted)] hover:bg-[var(--rc-surface-hover)]'
                                }`}
                              >
                                <span className="text-xs leading-none">{opt.flag}</span>
                                <span className="font-mono text-[10px] mt-0.5 leading-none">{opt.code}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onSelectTheme(isLight ? 'dark' : 'light')}
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {isLight ? (
                            <>
                              <Moon className="w-3.5 h-3.5 text-[var(--rc-accent-primary)] shrink-0" />
                              <span>Dark Mode</span>
                            </>
                          ) : (
                            <>
                              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>Light Mode</span>
                            </>
                          )}
                        </button>

                        {isAuthenticated && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileDrawerOpen(false);
                              onOpenAiOptimizer();
                            }}
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface-hover)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span>Auto-Formulate</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {!isAuthenticated ? (
                      <div className="space-y-1.5">
                        {publicNavItems.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() =>
                              item.kind === 'tab'
                                ? navigateTo(item.tab)
                                : scrollToLandingSection(item.sectionId)
                            }
                            className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-3 rounded-2xl text-left text-sm font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer"
                          >
                            <span>{item.label}</span>
                            <ArrowRight className="w-4 h-4 text-[var(--rc-ink-dim)] shrink-0" />
                          </button>
                        ))}

                        <div className="pt-3 border-t border-[var(--rc-border-subtle)] space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileDrawerOpen(false);
                              onOpenAuthModal();
                            }}
                            className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-3 rounded-2xl text-left text-sm font-bold bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <LayoutGrid className="w-4 h-4" />
                              <span>Sign In to Workspace</span>
                            </div>
                            <ArrowRight className="w-4 h-4" />
                          </button>

                          {onOpenAboutModal && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsMobileDrawerOpen(false);
                                onOpenAboutModal();
                              }}
                              className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-3 rounded-2xl text-left text-sm font-semibold text-[var(--rc-ink-muted)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                <HelpCircle className="w-4 h-4 text-[var(--rc-ink-dim)]" />
                                <span>About RangeCraft AU</span>
                              </div>
                              <ArrowRight className="w-4 h-4 text-[var(--rc-ink-dim)]" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => navigateTo('dashboard')}
                          className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-3 rounded-2xl text-left text-sm font-bold cursor-pointer ${
                            activeTab === 'dashboard'
                              ? 'bg-[var(--rc-accent-primary)] text-white'
                              : 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)]'
                          }`}
                        >
                          <span>Executive Dashboard</span>
                          <LayoutGrid className="w-4 h-4" />
                        </button>
                        {primaryLinks.slice(1).map((link) => {
                          return (
                            <button
                              key={link.tab}
                              type="button"
                              onClick={() => navigateTo(link.tab)}
                              className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-left text-xs font-bold cursor-pointer ${
                                activeTab === link.tab
                                  ? 'bg-[var(--rc-accent-primary)] text-white'
                                  : 'hover:bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] border border-[var(--rc-border)]'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                {link.tab === 'scan-order' && <ScanBarcode className="w-3.5 h-3.5 shrink-0" />}
                                <span>{link.label}</span>
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                            </button>
                          );
                        })}
                        <div className="pt-2 space-y-1.5">
                          {TOOL_SUITES.flatMap(s => s.items).map((item) => {
                            const ItemIcon = item.icon;
                            return (
                              <button
                                key={item.name}
                                type="button"
                                onClick={() => navigateTo(item.tab)}
                                className={`w-full min-h-[42px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer ${
                                  activeTab === item.tab
                                    ? 'bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] font-bold'
                                    : 'hover:bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)]'
                                }`}
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <ItemIcon className="w-3.5 h-3.5 text-[var(--rc-accent-primary)] shrink-0" />
                                  <span className="truncate">{item.name}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Drawer Footer CTA */}
                  <div className="p-4 border-t border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] shrink-0 space-y-2.5">
                    {trialCountdown.isTrialing && (
                      <div
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 tabular-nums ${
                          trialCountdown.urgency === 'warning'
                            ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                            : 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>14-Day Growth Trial</span>
                        </span>
                        <span>{trialCountdown.badgeLabel}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileDrawerOpen(false);
                        isAuthenticated ? navigateTo('billing') : onOpenAuthModal();
                      }}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] text-xs font-bold cursor-pointer"
                    >
                      {isAuthenticated ? 'Open My Account & Billing' : 'Sign In / Create Account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileDrawerOpen(false);
                        hasActivePaidSubscription(user) ? navigateTo('billing') : onOpenPricingModal();
                      }}
                      className="w-full min-h-[44px] py-3 px-4 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                    >
                      <Zap className="w-4 h-4 text-[var(--rc-band-lime)]" />
                      <span>
                        {hasActivePaidSubscription(user)
                          ? 'Manage Billing & Plan'
                          : canClaimFreeTrial(user)
                          ? 'Start 14-Day Free Trial'
                          : 'Upgrade Plan'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  </>
                  )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <header
        ref={headerRef}
        id="main-app-header"
        className={
          isMinimalLandingHeader
            ? 'sticky top-0 z-40 bg-[var(--rc-canvas)] border-b border-[var(--rc-border)] text-[var(--rc-ink-primary)] transition-colors duration-200 print:hidden'
            : 'sticky top-0 z-40 border-b border-[var(--rc-border)] text-[var(--rc-ink-primary)] transition-colors duration-200 print:hidden'
        }
      >
        {!isMinimalLandingHeader && (
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 pointer-events-none backdrop-blur-md bg-[var(--rc-surface)]/95 transition-colors duration-200"
          />
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className={`flex items-center justify-between gap-2 sm:gap-4 ${isMinimalLandingHeader ? 'h-16 md:h-[76px]' : 'h-14 sm:h-16'}`}>
            {/* LEFT: Six-spoke mark + RangeCraft on Public Pages; Full Logo in Workspace */}
            <div className="flex items-center min-w-0 shrink-0">
              {isMinimalLandingHeader ? (
                <a
                  id="header-brand-logo"
                  href={isAuthenticated ? '/dashboard' : '/'}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(isAuthenticated ? 'dashboard' : 'overview');
                  }}
                  className="text-left whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center rounded-lg"
                  aria-label={isAuthenticated ? 'RangeCraft Dashboard' : 'RangeCraft Home'}
                >
                  <RangeCraftLogo size="md" variant="spoke" showSubtitle={false} />
                </a>
              ) : (
                <button
                  id="header-brand-logo"
                  type="button"
                  onClick={() => navigateTo(isAuthenticated ? 'dashboard' : 'overview')}
                  className="cursor-pointer text-left whitespace-nowrap shrink-0 min-h-[44px] flex items-center rounded-lg"
                  aria-label={isAuthenticated ? 'RangeCraft Dashboard' : 'RangeCraft Home'}
                >
                  <span className="inline-flex items-center sm:hidden">
                    <RangeCraftLogo size="sm" showSubtitle={false} />
                  </span>
                  <span className="hidden sm:inline-flex items-center">
                    <RangeCraftLogo size="md" showSubtitle={false} />
                  </span>
                </button>
              )}
            </div>

            {isMinimalLandingHeader ? (
              <>
                <nav
                  className="hidden md:flex items-center gap-4 lg:gap-7"
                  aria-label="Main navigation"
                >
                  {publicNavItems.map((item) => {
                    const isCurrent = item.kind === 'tab' && activeTab === item.tab;
                    return (
                      <a
                        key={item.label}
                        href={item.href}
                        aria-current={isCurrent ? 'page' : undefined}
                        onClick={(e) => {
                          e.preventDefault();
                          if (item.kind === 'tab') {
                            navigateTo(item.tab);
                          } else {
                            scrollToLandingSection(item.sectionId);
                          }
                        }}
                        className={`text-[15px] lg:text-base font-bold transition-colors whitespace-nowrap py-1 rounded-md ${
                          isCurrent
                            ? 'text-[var(--rc-accent-primary)] underline decoration-2 underline-offset-8'
                            : 'text-[var(--rc-ink-primary)] hover:text-[var(--rc-accent-primary)]'
                        }`}
                      >
                        {item.label}
                      </a>
                    );
                  })}
                </nav>

                <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                  {!isAuthenticated ? (
                    <>
                      <button
                        type="button"
                        onClick={onOpenAuthModal}
                        className="hidden md:inline-flex items-center justify-center min-h-[48px] px-3 text-[15px] lg:text-base font-bold text-[var(--rc-ink-primary)] hover:text-[var(--rc-accent-primary)] transition-colors cursor-pointer whitespace-nowrap rounded-full"
                      >
                        Sign in
                      </button>

                      <button
                        id="header-landing-trial-cta"
                        type="button"
                        onClick={onOpenAuthModal}
                        className="inline-flex items-center justify-center min-h-[44px] md:min-h-[48px] px-4 md:px-6 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm md:text-[15px] font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Start free
                      </button>
                    </>
                  ) : (
                    <button
                      id="header-landing-trial-cta"
                      type="button"
                      onClick={() => navigateTo('dashboard')}
                      className="inline-flex items-center justify-center min-h-[44px] md:min-h-[48px] px-4 md:px-6 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm md:text-[15px] font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Open app
                    </button>
                  )}

                  {/* Mobile Drawer Trigger */}
                  <button
                    id="header-mobile-menu-toggle-btn"
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(true)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] md:hidden transition-colors cursor-pointer shrink-0"
                    aria-label="Open navigation menu"
                    aria-expanded={isMobileDrawerOpen}
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* CENTER: Workspace Primary Navigation */}
                <nav className="hidden lg:flex items-center gap-1" aria-label="Primary Navigation">
                  {!isAuthenticated ? (
                    <>
                      {[
                        { label: 'Solutions', id: 'solutions' },
                        { label: 'How it works', id: 'steps' },
                        { label: 'Pricing', id: 'pricing' },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => scrollToLandingSection(item.id)}
                          className="px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--rc-ink-muted)] hover:text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {item.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={onOpenAuthModal}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--rc-ink-primary)] hover:text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Sign In
                      </button>
                    </>
                  ) : (
                    <>
                      {primaryLinks.map((link) => {
                        const isActive = activeTab === link.tab;
                        return (
                          <button
                            key={link.tab}
                            type="button"
                            onClick={() => navigateTo(link.tab)}
                            title={link.label}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              isActive
                                ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                                : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)]'
                            }`}
                          >
                            {link.tab === 'scan-order' && <ScanBarcode className="w-3.5 h-3.5 shrink-0" />}
                            <span>{link.label}</span>
                          </button>
                        );
                      })}

                      {/* More Tools Suites Dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCurrencyDropdownOpen(false);
                            setIsSuitesDropdownOpen(prev => !prev);
                          }}
                          className={`flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            isSuitesDropdownOpen
                              ? 'bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)]'
                              : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)]'
                          }`}
                        >
                          <span>Tools</span>
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isSuitesDropdownOpen ? 'rotate-180' : ''}`} />
                        </button>

                        <AnimatePresence>
                          {isSuitesDropdownOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 6, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 4, scale: 0.98 }}
                              transition={{ duration: 0.12 }}
                              className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-[620px] max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl p-4 z-50 grid grid-cols-2 gap-3"
                            >
                              {TOOL_SUITES.map((suite) => {
                                const SuiteIcon = suite.icon;
                                return (
                                  <div
                                    key={suite.id}
                                    className="p-3 rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]"
                                  >
                                    <div className="flex items-center justify-between mb-2 px-1">
                                      <div className="flex items-center gap-1.5">
                                        <SuiteIcon className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                                          {suite.title}
                                        </span>
                                      </div>
                                      <span className="text-[10px] font-bold text-[var(--rc-accent-primary)]">{suite.badge}</span>
                                    </div>
                                    <div className="space-y-1">
                                      {suite.items.map((item) => {
                                        const ItemIcon = item.icon;
                                        const isItemActive = activeTab === item.tab;
                                        return (
                                          <button
                                            key={item.name}
                                            type="button"
                                            onClick={() => navigateTo(item.tab)}
                                            className={`w-full flex items-center gap-2.5 p-2 rounded-xl text-left transition-colors cursor-pointer ${
                                              isItemActive
                                                ? 'bg-[var(--rc-accent-primary)] text-white'
                                                : 'hover:bg-[var(--rc-surface)] text-[var(--rc-ink-primary)]'
                                            }`}
                                          >
                                            <ItemIcon
                                              className={`w-3.5 h-3.5 shrink-0 ${
                                                isItemActive ? 'text-white' : 'text-[var(--rc-accent-primary)]'
                                              }`}
                                            />
                                            <div className="min-w-0 flex-1">
                                              <div className="text-xs font-bold truncate">{item.name}</div>
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </>
                  )}
                </nav>

                {/* RIGHT: Workspace Utilities & Account */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* Currency Switcher */}
                  <div className="relative hidden md:block">
                    <button
                      id="header-currency-dropdown-btn"
                      type="button"
                      onClick={() => {
                        setIsSuitesDropdownOpen(false);
                        setIsCurrencyDropdownOpen(prev => !prev);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      title="Switch Display Currency"
                      aria-label={`Current Currency: ${currency}`}
                    >
                      <span className="text-sm">{CURRENCY_CONFIGS[currency]?.flag || '🇦🇺'}</span>
                      <span className="font-mono text-xs">{currency}</span>
                      <ChevronDown className="w-3 h-3 text-[var(--rc-ink-dim)]" />
                    </button>

                    <AnimatePresence>
                      {isCurrencyDropdownOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.98 }}
                          transition={{ duration: 0.12 }}
                          className="absolute right-0 top-full mt-2 w-48 max-w-[calc(100vw-24px)] max-h-[70dvh] overflow-y-auto rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl p-2 z-50"
                        >
                          <div className="px-2.5 py-1 mb-1 border-b border-[var(--rc-border-subtle)] text-[10px] font-bold text-[var(--rc-ink-dim)] uppercase tracking-wider">
                            Currency
                          </div>
                          <div className="space-y-0.5">
                            {currencyOptions.map((opt) => (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() => {
                                  setCurrency(opt.code);
                                  setIsCurrencyDropdownOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                                  currency === opt.code
                                    ? 'bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] font-bold'
                                    : 'hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-muted)]'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span>{opt.flag}</span>
                                  <span>
                                    {opt.code} ({opt.symbol})
                                  </span>
                                </div>
                                {currency === opt.code && <Check className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />}
                              </button>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Theme Toggle */}
                  <button
                    id="header-theme-toggle-btn"
                    type="button"
                    onClick={() => onSelectTheme(currentTheme.includes('light') ? 'dark' : 'light')}
                    className="p-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer shrink-0 hidden md:inline-flex items-center justify-center"
                    title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                    aria-label="Toggle Theme"
                  >
                    {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
                  </button>

                  {/* Auto-Formulator Button */}
                  {isAuthenticated && (
                    <button
                      id="header-ai-strategist-btn"
                      type="button"
                      onClick={onOpenAiOptimizer}
                      className="p-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface-subtle)] transition-colors cursor-pointer hidden md:flex items-center justify-center shrink-0"
                      title="Auto-Formulate 52-Week Schedule"
                      aria-label="Auto-Formulate 52-Week Schedule"
                    >
                      <Sparkles className="w-4 h-4" />
                    </button>
                  )}

                  {/* 14-Day Free Trial Status Badge */}
                  {trialCountdown.isTrialing && (
                    <button
                      id="header-trial-countdown-badge"
                      type="button"
                      onClick={() => navigateTo('billing')}
                      title={trialCountdown.detailLabel}
                      className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        trialCountdown.urgency === 'warning'
                          ? 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                          : 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>14-Day Trial · {trialCountdown.badgeLabel}</span>
                    </button>
                  )}

                  {/* Primary CTA */}
                  <button
                    id="header-primary-trial-cta"
                    type="button"
                    onClick={() => (hasActivePaidSubscription(user) ? navigateTo('billing') : onOpenPricingModal())}
                    className="hidden md:flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5 text-[var(--rc-band-lime)] shrink-0" />
                    <span>
                      {hasActivePaidSubscription(user)
                        ? 'Manage Plan'
                        : trialCountdown.isTrialing
                        ? 'Upgrade Plan'
                        : canClaimFreeTrial(user)
                        ? 'Start 14-Day Free Trial'
                        : 'Upgrade Plan'}
                    </span>
                  </button>

                  {/* User Account Menu */}
                  <UserAccountMenu
                    user={user}
                    userEmail={user?.email}
                    onOpenPricingModal={onOpenPricingModal}
                    onOpenInventoryManager={onOpenInventoryManager}
                    onOpenEditRange={onOpenEditRange}
                    onSelectTab={setActiveTab}
                    currentTheme={currentTheme}
                    onSignOut={onSignOut}
                    onOpenAuthModal={onOpenAuthModal}
                    isContactAdmin={isContactAdmin}
                  />

                  {/* Mobile Drawer Trigger */}
                  <button
                    id="header-mobile-menu-toggle-btn"
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(true)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-subtle)] lg:hidden transition-colors cursor-pointer shrink-0"
                    aria-label="Open Navigation Drawer"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Tablet & Desktop 5-Step Sequential Progress Bar */}
        {showStepBar && (
          <div className="hidden md:block border-t border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] py-2 px-4 sm:px-6 lg:px-8 transition-colors">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-1 overflow-x-auto no-scrollbar py-0.5">
              {WORKFLOW_STEPS.map((step, index) => {
                const isCompleted = currentStepIndex !== -1 && index < currentStepIndex;
                const isActive = step.tab === activeTab;
                const StepIcon = step.icon;

                return (
                  <React.Fragment key={step.id}>
                    <button
                      id={`header-nav-step-${step.stepNumber}`}
                      type="button"
                      onClick={() => navigateTo(step.tab)}
                      className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full font-bold text-xs transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                        isActive
                          ? 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
                          : isCompleted
                          ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                          : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--rc-bar-net)] shrink-0" />
                      ) : (
                        <StepIcon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-[var(--rc-ink-dim)]'}`} />
                      )}
                      <span>{step.title}</span>
                    </button>
                    {index < WORKFLOW_STEPS.length - 1 && (
                      <div className="w-4 h-px shrink-0 bg-[var(--rc-border)]" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {mobileDrawerPortal}
    </>
  );
};
