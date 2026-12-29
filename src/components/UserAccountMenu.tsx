import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  User,
  CheckCircle2,
  CreditCard,
  ChevronRight,
  LogOut,
  Crown,
  Boxes,
  Sliders,
  Sparkles,
  X,
  MessageSquare,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import { ThemeMode, UserProfile } from '../types';
import { canClaimFreeTrial, getTrialCountdown, hasActivePaidSubscription } from '../utils/entitlements';

interface UserAccountMenuProps {
  user?: UserProfile | null;
  userEmail?: string;
  onOpenPricingModal?: () => void;
  onOpenInventoryManager?: () => void;
  onOpenEditRange?: () => void;
  onSelectTab?: (tab: any) => void;
  currentTheme?: ThemeMode;
  onSignOut?: () => void;
  onOpenAuthModal?: () => void;
  isContactAdmin?: boolean;
}

export const UserAccountMenu: React.FC<UserAccountMenuProps> = ({
  user,
  userEmail,
  onOpenPricingModal,
  onOpenInventoryManager,
  onOpenEditRange,
  onSelectTab,
  currentTheme = 'light',
  onSignOut,
  onOpenAuthModal,
  isContactAdmin = false,
}) => {
  const isLight = currentTheme.includes('light');
  const [isOpen, setIsOpen] = useState(false);
  const [activePlanTab, setActivePlanTab] = useState<'inclusions' | 'pricing'>('inclusions');
  const menuRef = useRef<HTMLDivElement>(null);
  const mobilePortalRef = useRef<HTMLDivElement>(null);

  const isGuest = !user || user.uid === 'guest-local';
  const effectiveEmail = !user || user.uid === 'guest-local'
    ? 'Not Signed In'
    : user.email || userEmail || 'Commercial Account';
  const tier = user?.subscriptionTier || 'free_trial';
  const trialCountdown = getTrialCountdown(user);

  const tierBadge = trialCountdown.isTrialing
    ? `TRIAL · ${trialCountdown.badgeLabel.toUpperCase()}`
    : tier === 'enterprise_tier'
    ? 'ENTERPRISE'
    : tier === 'pro_planner'
    ? 'GROWTH ACTIVE'
    : tier === 'starter_plan'
    ? 'STARTER'
    : isGuest
    ? 'SIGN IN'
    : 'FREE FOREVER';

  const tierTitle = trialCountdown.isTrialing
    ? `14-Day Growth Trial · ${trialCountdown.badgeLabel}`
    : tier === 'enterprise_tier'
    ? 'Enterprise Portfolio Plan'
    : tier === 'pro_planner'
    ? 'Growth Plan ($149/mo inc. GST)'
    : tier === 'starter_plan'
    ? 'Starter Plan ($59/mo inc. GST)'
    : isGuest
    ? 'Sign in to access workspace'
    : 'Free Forever ($0)';

  const aiCreditsTotal = user?.unlimitedAi
    ? 'Unlimited'
    : `${(user?.aiGenerationsRemaining ?? 1) + (user?.aiTopUpCredits ?? 0)} credits`;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedInsideTrigger = menuRef.current?.contains(target);
      const clickedInsideMobilePortal = mobilePortalRef.current?.contains(target);
      if (!clickedInsideTrigger && !clickedInsideMobilePortal) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeInclusions =
    tier === 'enterprise_tier'
      ? [
          { title: 'Up to 5,000+ SKUs', desc: 'Multi-brand teams and shared master calendars' },
          { title: '1,000 AI Runs / Month', desc: 'Priority strategist modeling & custom retail feeds' },
          { title: 'Full JBP PDF & Excel Exports', desc: 'Un-watermarked executive packs' },
        ]
      : tier === 'pro_planner'
      ? [
          { title: '1,000 Active SKUs', desc: 'Full 52-week master planner across categories' },
          { title: '150 AI Scenarios / Month', desc: 'Promo optimisation & Schedule Guard reslotting' },
          { title: 'Un-watermarked JBP Decks', desc: 'Executive PDF & Excel downloads' },
          { title: '1-Click Schedule Guard', desc: 'Automated minimum hiatus compliance engine' },
        ]
      : tier === 'starter_plan'
      ? [
          { title: '150 Active SKUs', desc: 'Full 52-week promo planner & CSV import/export' },
          { title: '30 AI Scenarios / Month', desc: 'Upgradeable anytime with +50 AI Top-Up packs ($29)' },
          { title: 'Clean Excel & CSV Exports', desc: 'Clean PDF schedule export' },
        ]
      : [
          { title: '1 Active SKU Sandbox', desc: 'Interactive Q1 & Q2 preview & Margin Leak Audit' },
          { title: '1 Free AI Scenario Run', desc: 'Test 52-week automated slot generation' },
          { title: 'Wholesale Orders Hub', desc: 'Track carton POs and volume break tiers' },
        ];

  const trialEligible = canClaimFreeTrial(user);
  const isPaidActive = hasActivePaidSubscription(user);

  const pricingTiers = [
    ...(!trialEligible || isPaidActive
      ? []
      : [
          {
            name: 'Free Forever',
            price: '$0',
            period: '/mo',
            badge: tier === 'free_trial' ? 'CURRENT' : 'Sandbox',
            isCurrent: tier === 'free_trial',
            features: ['1 Active SKU', '1 AI Scenario', 'Q1 & Q2 preview'],
          },
        ]),
    {
      name: 'Starter Plan',
      price: '$59',
      period: '/mo inc. GST',
      badge: tier === 'starter_plan' ? 'CURRENT' : '$590/yr',
      isCurrent: tier === 'starter_plan',
      features: ['150 SKUs', '30 Scenario Runs/mo', 'Full 52W Planner & Excel'],
    },
    {
      name: 'Growth Plan',
      price: '$149',
      period: '/mo inc. GST',
      badge: tier === 'pro_planner' ? 'CURRENT' : trialEligible ? '14-Day Trial' : 'Popular',
      isCurrent: tier === 'pro_planner',
      features: ['1,000 SKUs', '150 Scenario Runs/mo', 'Un-watermarked JBP & Custom Rules'],
    },
    {
      name: 'Enterprise',
      price: 'Custom',
      period: 'Quote',
      badge: tier === 'enterprise_tier' ? 'CURRENT' : 'Multi-Brand',
      isCurrent: tier === 'enterprise_tier',
      features: ['Unlimited SKUs & Teams', '1,000 AI Runs / Month', 'ERP / POS Data Integration'],
    },
  ];

  const renderPanelContent = (isMobileSheet: boolean) => (
    <>
      {/* Header Banner */}
      <div className="p-4 sm:p-5 bg-[#2B1B72] text-white shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-white/15 text-white flex items-center justify-center font-black text-base border border-white/25 shrink-0">
              {effectiveEmail.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-sm tracking-tight truncate text-white">
                {user && !isGuest ? effectiveEmail : 'RangeCraft Account'}
              </h4>
              <span className="text-[11px] text-white/75 font-medium block truncate">
                {user?.companyName || (isGuest ? 'Sign in or create a free account' : 'RangeCraft AU Workspace')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#9FF7C9]/20 text-[#9FF7C9] border border-[#9FF7C9]/30 text-[10px] font-bold tabular-nums">
                  <Crown className="w-3 h-3 text-[#D2E46E]" />
                  {tierTitle}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white/90 text-[10px] font-semibold">
                  <Sparkles className="w-3 h-3 text-[#D2E46E]" />
                  {aiCreditsTotal}
                </span>
              </div>
              {trialCountdown.isTrialing && (
                <p className="text-[11px] text-[#9FF7C9] font-semibold mt-1.5 tabular-nums">
                  {trialCountdown.detailLabel}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close account sheet"
            className={`${
              isMobileSheet ? 'min-h-[44px] min-w-[44px]' : 'p-1.5'
            } flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-xs font-bold shrink-0 text-[var(--rc-ink-muted)]">
        <button
          type="button"
          onClick={() => setActivePlanTab('inclusions')}
          className={`flex-1 min-h-[42px] py-2.5 text-center transition-colors cursor-pointer border-b-2 ${
            activePlanTab === 'inclusions'
              ? 'border-[var(--rc-accent-primary)] text-[var(--rc-accent-primary)] bg-[var(--rc-surface)]'
              : 'border-transparent hover:text-[var(--rc-ink-primary)]'
          }`}
        >
          Active Inclusions
        </button>
        <button
          type="button"
          onClick={() => setActivePlanTab('pricing')}
          className={`flex-1 min-h-[42px] py-2.5 text-center transition-colors cursor-pointer border-b-2 ${
            activePlanTab === 'pricing'
              ? 'border-[var(--rc-accent-primary)] text-[var(--rc-accent-primary)] bg-[var(--rc-surface)]'
              : 'border-transparent hover:text-[var(--rc-ink-primary)]'
          }`}
        >
          Plans & Top-Ups
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 flex-1 overflow-y-auto overscroll-contain min-h-0 space-y-2.5 sm:max-h-[300px]">
        {activePlanTab === 'inclusions' ? (
          <div className="space-y-2">
            {activeInclusions.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-[var(--rc-bar-net)] shrink-0 mt-0.5" />
                <div className="text-xs leading-tight">
                  <div className="font-bold text-[var(--rc-ink-primary)]">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[var(--rc-ink-dim)] mt-0.5">
                    {item.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {pricingTiers.map((t, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-2xl border ${
                  t.isCurrent
                    ? 'border-[var(--rc-accent-primary)] bg-[var(--rc-surface-subtle)] ring-1 ring-[var(--rc-accent-primary)]/25'
                    : 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border-subtle)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h5 className="font-bold text-xs truncate text-[var(--rc-ink-primary)]">{t.name}</h5>
                    <span
                      className={`text-[9px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                        t.isCurrent
                          ? 'bg-[var(--rc-accent-primary)] text-white'
                          : 'bg-[var(--rc-surface)] text-[var(--rc-ink-muted)] border border-[var(--rc-border)]'
                      }`}
                    >
                      {t.badge}
                    </span>
                  </div>
                  <div className="font-mono font-black text-xs tabular-nums whitespace-nowrap shrink-0 text-[var(--rc-ink-primary)]">
                    {t.price} <span className="text-[10px] font-normal text-[var(--rc-ink-dim)]">{t.period}</span>
                  </div>
                </div>

                <p className="text-[11px] text-[var(--rc-ink-muted)] my-1.5">
                  {t.features.join(' · ')}
                </p>

                {!t.isCurrent && onOpenPricingModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onOpenPricingModal();
                    }}
                    className="w-full mt-1.5 min-h-[38px] py-1.5 rounded-full font-bold text-[11px] transition-colors cursor-pointer bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] border border-[var(--rc-border)] text-[var(--rc-ink-primary)]"
                  >
                    Select {t.name}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Quick Actions */}
      <div className="p-3 border-t border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] space-y-1 shrink-0">
        {!isGuest && onSelectTab && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onSelectTab('dashboard');
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
          >
            <span>Open Executive Dashboard</span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-ink-dim)]" />
          </button>
        )}

        {!isGuest && onOpenInventoryManager && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenInventoryManager();
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[var(--rc-accent-primary)]" />
              <span>SKU Stock Manager</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-ink-dim)]" />
          </button>
        )}

        {!isGuest && onOpenEditRange && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenEditRange();
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--rc-accent-primary)]" />
              <span>Edit Product Range & RRPs</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-ink-dim)]" />
          </button>
        )}

        {onOpenPricingModal && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenPricingModal();
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[var(--rc-bar-net)]" />
              <span>Plans, Top-Ups & Invoices</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-ink-dim)]" />
          </button>
        )}

        {onSelectTab && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onSelectTab('contact');
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--rc-accent-primary)]" />
              <span>{isGuest ? 'Contact Support' : 'My Messages & Support'}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-ink-dim)]" />
          </button>
        )}

        {!isGuest && isContactAdmin && onSelectTab && (
          <>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onSelectTab('admin-messages');
              }}
              className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                <span>Admin Messages Inbox</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onSelectTab('admin-visibility');
              }}
              className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface)] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                <span>Live SEO &amp; Demand Console</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
            </button>
          </>
        )}

        {!isGuest && onSignOut ? (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onSignOut();
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-[var(--rc-bar-discount)] hover:bg-[var(--rc-surface)]"
          >
            <div className="flex items-center gap-2">
              <LogOut className="w-4 h-4 text-[var(--rc-bar-discount)]" />
              <span>Sign Out</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          </button>
        ) : onOpenAuthModal ? (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenAuthModal();
            }}
            className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer text-[var(--rc-accent-primary)] hover:bg-[var(--rc-surface)]"
          >
            <span>Sign In / Create Free Account</span>
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          </button>
        ) : null}
      </div>
    </>
  );

  const mobileAccountSheetPortal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div key="mobile-account-sheet-wrapper" className="sm:hidden fixed inset-0 z-[80]">
            <div
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              aria-hidden="true"
            />
            <div
              ref={mobilePortalRef}
              role="dialog"
              aria-modal="true"
              aria-label="Account and Plan Sheet"
              className="fixed inset-x-3 top-3 z-[81] max-h-[calc(100dvh-24px)] rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl flex flex-col overflow-hidden"
            >
              {renderPanelContent(true)}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative inline-block" ref={menuRef}>
      <button
        id="header-account-menu-btn"
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label="Account & Plan Menu"
        className={`flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 sm:px-2.5 sm:py-1.5 rounded-full border transition-all cursor-pointer select-none whitespace-nowrap shrink-0 ${
          isOpen
            ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)] shadow-sm'
            : 'bg-[var(--rc-surface)] border-[var(--rc-border)] hover:bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)]'
        }`}
        title="Account & Plan Status"
      >
        <div className="w-7 h-7 rounded-full bg-[var(--rc-accent-primary)] text-white flex items-center justify-center font-bold text-xs shrink-0">
          <User className="w-4 h-4" />
        </div>

        <div className="hidden md:flex flex-col text-left leading-tight pr-1">
          <span className="text-[11px] font-bold truncate max-w-[110px]">
            {isGuest ? 'Sign In' : effectiveEmail.split('@')[0]}
          </span>
          <span className={`text-[9px] font-bold tabular-nums ${isOpen ? 'text-white/85' : trialCountdown.urgency === 'warning' ? 'text-[var(--rc-bar-rebate)]' : 'text-[var(--rc-bar-net)]'}`}>
            {tierBadge}
          </span>
        </div>
      </button>

      {/* Desktop Anchored Popover */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="desktop-account-popover"
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.14 }}
            className="hidden sm:flex flex-col absolute right-0 mt-2 w-96 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-5.5rem)] rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-2xl z-[80] overflow-hidden"
          >
            {renderPanelContent(false)}
          </motion.div>
        )}
      </AnimatePresence>

      {mobileAccountSheetPortal}
    </div>
  );
};
