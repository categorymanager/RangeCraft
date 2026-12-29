import React, { useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { AppTab, CheckoutPlanType, StrategyKPIs, ThemeMode, UserProfile } from '../types';
import { AI_TOPUP_PACK } from '../lib/firebase';
import { ONE_OFF_SERVICES } from '../data/services';
import { canClaimFreeTrial, hasActivePaidSubscription } from '../utils/entitlements';
import {
  AUDIENCE_PROFILES,
  AudienceId,
  CREDIBILITY_LINE,
  PUBLIC_FAQS,
  SHARED_VALUES,
} from './PublicContentData';
import { AudienceMedia, PUBLIC_PHOTOS, PublicPhotoFrame } from './PublicMediaSlot';
import { DemoPlannerWidget } from './DemoPlannerWidget';
import { TestSkuFreeCalculator } from './TestSkuFreeCalculator';
import { LandingDemandSpotlight } from './LandingDemandSpotlight';
import { trackDemandInterest } from '../utils/analytics';

interface LandingPageViewProps {
  kpis: StrategyKPIs;
  currentTheme: ThemeMode;
  user: UserProfile | null;
  onNavigateTab: (tab: AppTab) => void;
  onNavigateWhoItsFor?: (audienceId: AudienceId) => void;
  onOpenAiOptimizer: () => void;
  onOpenUploadModal: () => void;
  onAutoFixClashes: () => void;
  onOpenAuthModal: () => void;
  onOpenPricingModal: () => void;
  onOpenAboutModal?: () => void;
  onOpenEnterpriseQuote?: () => void;
  onStartCheckout?: (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => void;
}

const HERO_CAPABILITIES = [
  '52-week calendar',
  'Clash warnings',
  'Per-unit margin',
  'PDF and Excel export',
];

const THREE_STEPS = [
  {
    number: '1',
    title: 'Add your products',
    description:
      'Enter your cost, wholesale price and shelf price, or import your product list from a CSV file.',
    badgeClass: 'bg-[#9df0d3] text-[#0f3b2e]',
  },
  {
    number: '2',
    title: 'Plan the weeks',
    description:
      'Tap the weeks you want a sale. RangeCraft flags spacing clashes and thin margins as you go.',
    badgeClass: 'bg-[#ffe58a] text-[#3f2d00]',
  },
  {
    number: '3',
    title: 'Take it to the buyer',
    description:
      'Download the plan as a PDF or an Excel file ready for a buyer review or your own team.',
    badgeClass: 'bg-[#d9ccff] text-[#1d1440]',
  },
];

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  user,
  onNavigateTab,
  onNavigateWhoItsFor,
  onOpenAuthModal,
  onOpenPricingModal,
  onOpenUploadModal,
  onOpenEnterpriseQuote,
  onStartCheckout,
}) => {
  const isAuthenticated = Boolean(user && user.uid !== 'guest-local');
  const trialEligible = canClaimFreeTrial(user);
  const isPaidActive = hasActivePaidSubscription(user);

  const [activeAudienceId, setActiveAudienceId] = useState<AudienceId>('brands');
  const [isAddOnsOpen, setIsAddOnsOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeAudience =
    AUDIENCE_PROFILES.find((item) => item.id === activeAudienceId) || AUDIENCE_PROFILES[0];

  const handlePrimaryCta = () => {
    if (isAuthenticated) {
      onNavigateTab('dashboard');
      return;
    }
    onOpenAuthModal();
  };

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const triggerCheckoutOrPricing = (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => {
    if (onStartCheckout) {
      onStartCheckout({ ...opts, excludesGst: false });
    } else {
      onOpenPricingModal();
    }
  };

  const handleAudienceKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const total = AUDIENCE_PROFILES.length;
    let nextIndex = index;

    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % total;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + total) % total;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = total - 1;
    } else {
      return;
    }

    event.preventDefault();
    setActiveAudienceId(AUDIENCE_PROFILES[nextIndex].id);
    tabButtonRefs.current[nextIndex]?.focus();
  };

  const openAudienceGuide = (audienceId: AudienceId) => {
    if (onNavigateWhoItsFor) {
      onNavigateWhoItsFor(audienceId);
      return;
    }
    onNavigateTab('who-its-for');
    setTimeout(() => {
      document.getElementById(audienceId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  return (
    <div className="rc-public-page w-full min-h-screen transition-colors duration-200">
      {/* 1. HERO */}
      <section className="pt-8 sm:pt-12 lg:pt-16 pb-12 sm:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm sm:text-[15px] font-extrabold text-[var(--rc-accent-primary)] leading-snug">
              Promotion planning for brands, wholesalers, online sellers, promo planners, marketers &amp; account managers
            </p>

            <h1 className="rc-public-hero-title text-[var(--rc-ink-primary)]">
              Your whole year of sales, planned on one page.
            </h1>

            <p className="rc-public-lead text-[var(--rc-ink-muted)] max-w-xl">
              Work out what each sale costs you, line up every promotion week by week, and send one clear plan to your buyers and your team.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                id="landing-hero-primary-cta"
                type="button"
                onClick={handlePrimaryCta}
                className="rc-btn-pill rc-btn-primary-lg bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
              >
                <span>{isAuthenticated ? 'Open app' : 'Start free'}</span>
                <ArrowRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('planner')}
                className="rc-btn-pill rc-btn-primary-lg bg-[var(--rc-surface)] border-2 border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)]"
              >
                Try the live demo
              </button>
            </div>

            <ul
              aria-label="Key capabilities"
              className="flex flex-wrap gap-2 pt-1"
            >
              {HERO_CAPABILITIES.map((chip) => (
                <li
                  key={chip}
                  className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[var(--rc-surface)] border border-[var(--rc-border)] text-sm font-bold text-[var(--rc-ink-primary)]"
                >
                  {chip}
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-6">
            <TestSkuFreeCalculator
              isAuthenticated={isAuthenticated}
              onStartFree={handlePrimaryCta}
              onImportCsv={onOpenUploadModal}
            />
          </div>
        </div>

        {/* Honest credibility line */}
        <div className="mt-10 sm:mt-14 pt-6 border-t border-[var(--rc-border)]">
          <p className="text-center text-sm sm:text-base font-bold text-[var(--rc-ink-muted)] max-w-3xl mx-auto">
            {CREDIBILITY_LINE}
          </p>
        </div>
      </section>

      {/* 2. INTERACTIVE DEMO PLANNER (#planner) */}
      <section
        id="planner"
        className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8"
      >
        <div className="max-w-3xl space-y-3">
          <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
            Tap weeks to plan a sale
          </h2>
          <p className="rc-public-lead text-[var(--rc-ink-muted)]">
            A live, functional slice of the planner loaded with <strong>Sample Data</strong>. Tap any week to schedule or remove a sale, watch blended margin and gap clashes update live, or hit Auto-fix spacing.
          </p>
        </div>

        <DemoPlannerWidget
          onStartFree={handlePrimaryCta}
          primaryCtaLabel={isAuthenticated ? 'Open my promo calendar' : 'Build my free promo plan'}
        />
      </section>

      {/* 3. HOW IT WORKS (#steps) */}
      <section
        id="steps"
        className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[var(--rc-surface)] border-y border-[var(--rc-border)]"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-8">
            <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
              Three steps. That&apos;s it.
            </h2>

            <ol className="space-y-6">
              {THREE_STEPS.map((step) => (
                <li key={step.number} className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className={`w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center font-display text-xl font-semibold ${step.badgeClass}`}
                  >
                    {step.number}
                  </span>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--rc-ink-primary)] leading-snug">
                      {step.title}
                    </h3>
                    <p className="text-[var(--rc-ink-muted)] leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:col-span-6">
            <PublicPhotoFrame
              src={PUBLIC_PHOTOS.buyerMeeting.src}
              alt={PUBLIC_PHOTOS.buyerMeeting.alt}
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </section>

      {/* 4. SOLUTIONS (#solutions) */}
      <section
        id="solutions"
        className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10"
      >
        <div className="max-w-2xl space-y-3">
          <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
            Everything for one plan, in one place
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-5">
          <article className="lg:col-span-2 rounded-[26px] bg-[var(--rc-tile-lavender)] text-[var(--rc-tile-lavender-ink)] p-7 sm:p-8 flex flex-col justify-between gap-4 border border-[var(--rc-border)]">
            <h3 className="font-display text-2xl font-semibold leading-snug">
              Promotion calendar
            </h3>
            <p className="leading-relaxed opacity-90">
              A 52-week view of every sale. Add, move or remove weeks, and set your own spacing rules.
            </p>
          </article>

          <article className="lg:col-span-2 rounded-[26px] bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] p-7 sm:p-8 flex flex-col justify-between gap-4">
            <h3 className="font-display text-2xl font-semibold leading-snug">
              Margin per unit
            </h3>
            <p className="leading-relaxed opacity-95">
              See the shelf price, cost, rebate and what you keep for each product. Optional freight and fixed fees default to $0 unless entered; estimates exclude unlisted commissions or overhead.
            </p>
          </article>

          <article className="lg:col-span-2 rounded-[26px] bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] p-7 sm:p-8 flex flex-col justify-between gap-4">
            <h3 className="font-display text-2xl font-semibold leading-snug">
              Buyer-ready exports
            </h3>
            <p className="leading-relaxed opacity-95">
              Download the plan as a PDF or an Excel file to take into a buyer review.
            </p>
          </article>

          <article className="lg:col-span-3 rounded-[26px] bg-[var(--rc-band-pink)] text-[var(--rc-band-pink-ink)] p-7 sm:p-8 flex flex-col justify-between gap-4">
            <h3 className="font-display text-2xl font-semibold leading-snug">
              Shared with your team
            </h3>
            <p className="leading-relaxed opacity-95 max-w-xl">
              Give your team one set of dates to work from, rather than several versions of the same plan.
            </p>
          </article>

          <article className="md:col-span-2 lg:col-span-3 rounded-[26px] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] p-7 sm:p-8 flex flex-col justify-between gap-4 border-2 border-dashed border-[var(--rc-border)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-2xl font-semibold leading-snug">
                Sell sheets and order forms
              </h3>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--rc-canvas)] border border-[var(--rc-border)] text-xs font-extrabold text-[var(--rc-ink-muted)] uppercase tracking-[0.06em]">
                Coming soon
              </span>
            </div>
            <p className="text-[var(--rc-ink-muted)] leading-relaxed max-w-xl">
              Drafts for new or seasonal products. Planned, not yet live.
            </p>
          </article>
        </div>
      </section>

      {/* 4B. LIVE AUSTRALIAN SEASONAL & DEMAND PULSE */}
      <LandingDemandSpotlight
        isAuthenticated={isAuthenticated}
        onStartFree={handlePrimaryCta}
        onOpenDemoPlanner={() => scrollToSection('planner')}
        onOpenCalendarTab={() => onNavigateTab('calendar')}
      />

      {/* 5. WHO IT'S FOR TABS (#who) */}
      <section
        id="who"
        className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8"
      >
        <div className="max-w-2xl">
          <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
            Pick the one that sounds like you
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Who RangeCraft is for"
          className="flex flex-wrap gap-2.5"
        >
          {AUDIENCE_PROFILES.map((profile, idx) => {
            const isSelected = profile.id === activeAudience.id;
            return (
              <button
                key={profile.id}
                ref={(el) => {
                  tabButtonRefs.current[idx] = el;
                }}
                id={`who-tab-${profile.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`who-panel-${profile.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => {
                  setActiveAudienceId(profile.id);
                  trackDemandInterest(profile.tabLabel, '/');
                }}
                onKeyDown={(e) => handleAudienceKeyDown(e, idx)}
                className={`min-h-[48px] px-5 rounded-full text-base font-extrabold transition-colors cursor-pointer whitespace-nowrap border ${
                  isSelected
                    ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)]'
                    : 'bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] border-[var(--rc-border)] hover:bg-[var(--rc-tile-lavender)]'
                }`}
              >
                {profile.tabLabel}
              </button>
            );
          })}
        </div>

        <div
          id={`who-panel-${activeAudience.id}`}
          role="tabpanel"
          aria-labelledby={`who-tab-${activeAudience.id}`}
          className="rounded-[28px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
        >
          <div className="lg:col-span-6 space-y-5">
            <span className={`inline-flex items-center px-3.5 py-1 rounded-full text-sm font-extrabold ${activeAudience.badgeClass}`}>
              {activeAudience.eyebrow}
            </span>

            <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--rc-ink-primary)] leading-tight">
              {activeAudience.heading}
            </h3>

            <p className="text-[var(--rc-ink-muted)] leading-relaxed">
              {activeAudience.summary}
            </p>

            <ul className="space-y-3 pt-1">
              {activeAudience.homeBullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-3 text-[var(--rc-ink-primary)]">
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-full bg-[#9df0d3] text-[#0f3b2e] flex items-center justify-center shrink-0 mt-0.5"
                  >
                    <Check className="w-4 h-4 stroke-[2.75]" />
                  </span>
                  <span className="leading-snug">{bullet}</span>
                </li>
              ))}
            </ul>

            <div className="pt-2">
              <a
                href={`/who-its-for#${activeAudience.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  openAudienceGuide(activeAudience.id);
                }}
                className="rc-btn-pill bg-[var(--rc-canvas)] border border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)]"
              >
                <span>Read the full guide</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <AudienceMedia kind={activeAudience.id} />
          </div>
        </div>
      </section>

      {/* 6. PRICING (#pricing) */}
      <section
        id="pricing"
        className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[var(--rc-surface)] border-y border-[var(--rc-border)]"
      >
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <p className="text-sm sm:text-base font-bold text-[var(--rc-accent-primary)]">
              {CREDIBILITY_LINE}
            </p>
            <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
              Start free. Pay when you need the full year.
            </h2>
            <p className="rc-public-lead text-[var(--rc-ink-muted)] font-bold">
              Prices in AUD (inc. GST). Billed monthly. Cancel any time.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
            {/* Free */}
            <div className="rounded-[26px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
                  Free
                </p>
                <div className="font-display text-4xl sm:text-5xl font-semibold tabular-nums text-[var(--rc-ink-primary)]">
                  $0
                </div>
                <p className="text-sm font-bold text-[var(--rc-ink-muted)]">
                  AUD · no card needed
                </p>
                <p className="pt-2 text-base text-[var(--rc-ink-primary)] leading-relaxed">
                  One product, with a preview of the 52-week calendar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (isAuthenticated ? onNavigateTab('catalog') : onOpenAuthModal())}
                className="rc-btn-pill w-full bg-[var(--rc-surface)] border-2 border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)]"
              >
                {isAuthenticated ? 'Open app' : 'Start free'}
              </button>
            </div>

            {/* Starter */}
            <div className="rounded-[26px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
                  Starter
                </p>
                <div className="font-display text-4xl sm:text-5xl font-semibold tabular-nums text-[var(--rc-ink-primary)]">
                  $59
                </div>
                <p className="text-sm font-bold text-[var(--rc-ink-muted)]">
                  AUD / month · inc. GST
                </p>
                <p className="pt-2 text-base text-[var(--rc-ink-primary)] leading-relaxed">
                  Up to 150 products, with the full calendar and margin view.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerCheckoutOrPricing({
                    exportId: 'starter_plan',
                    itemName: 'Starter Plan',
                    priceAud: 59,
                    planType: 'starter_subscription',
                    billingCycle: 'monthly',
                  })
                }
                className="rc-btn-pill w-full bg-[var(--rc-surface)] border-2 border-[var(--rc-accent-primary)] text-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary)] hover:text-white"
              >
                Choose Starter
              </button>
            </div>

            {/* Growth (Highlighted) */}
            <div className="rc-dark-surface rounded-[26px] bg-[#3b1d8f] text-white border-2 border-[#3b1d8f] p-7 flex flex-col justify-between gap-6 shadow-[0_20px_50px_-28px_rgba(59,29,143,0.55)]">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[#ffe58a]">
                    Growth
                  </p>
                  <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-white/15 text-white">
                    Most popular
                  </span>
                </div>
                <div className="font-display text-4xl sm:text-5xl font-semibold tabular-nums">
                  $149
                </div>
                <p className="text-sm font-bold text-[#d9ccff]">
                  AUD / month · inc. GST
                </p>
                <p className="pt-2 text-base text-white/95 leading-relaxed">
                  Up to 1,000 products, with a 14-day trial and no card needed.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    triggerCheckoutOrPricing({
                      exportId: 'pro_planner',
                      itemName: 'Growth Plan',
                      priceAud: 149,
                      planType: 'pro_subscription',
                      billingCycle: 'monthly',
                    })
                  }
                  className="rc-btn-pill w-full bg-white text-[#1d1440] hover:bg-[#efe9ff]"
                >
                  {isPaidActive ? 'Manage Growth' : 'Choose Growth'}
                </button>
                {trialEligible && !isPaidActive && (
                  <button
                    type="button"
                    onClick={() => (isAuthenticated ? onOpenPricingModal() : onOpenAuthModal())}
                    className="w-full min-h-[40px] text-sm font-bold text-[#ffe58a] hover:text-white underline underline-offset-4 cursor-pointer rounded-lg"
                  >
                    Start 14-day trial (no card)
                  </button>
                )}
              </div>
            </div>

            {/* Enterprise */}
            <div className="rounded-[26px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
                  Enterprise
                </p>
                <div className="font-display text-4xl sm:text-5xl font-semibold text-[var(--rc-ink-primary)]">
                  Ask us
                </div>
                <p className="text-sm font-bold text-[var(--rc-ink-muted)]">
                  Custom AUD quote · inc. GST
                </p>
                <p className="pt-2 text-base text-[var(--rc-ink-primary)] leading-relaxed">
                  Up to 5,000 products, for larger ranges and wholesalers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onOpenEnterpriseQuote) onOpenEnterpriseQuote();
                  else onOpenPricingModal();
                }}
                className="rc-btn-pill w-full bg-[var(--rc-surface)] border-2 border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)]"
              >
                Ask us
              </button>
            </div>
          </div>

          {/* Honest Illustrative Payback Example */}
          <div className="rounded-[24px] border border-[var(--rc-border)] bg-[var(--rc-canvas)] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-3xl">
              <p className="text-xs font-extrabold uppercase tracking-[0.06em] text-[var(--rc-accent-primary)]">
                Illustrative example · not a guarantee
              </p>
              <h3 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)]">
                What does Starter cost compared to a small weekly margin?
              </h3>
              <p className="text-sm sm:text-base text-[var(--rc-ink-muted)] leading-relaxed">
                Say your business brings in around <strong>$300 a week</strong> (~$1,300/month). Starter at <strong>$59/month inc. GST</strong> works out to under <strong>$14/week</strong> — less than 5% of that weekly revenue. Catching even one discount that would have lost money, or saving a couple of hours fixing spreadsheets, can help offset the subscription cost. Actual results always depend on your products, margins and buyers.
              </p>
            </div>
            <div className="shrink-0 rounded-[20px] bg-[var(--rc-surface)] border border-[var(--rc-border)] px-5 py-4 text-center">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--rc-ink-muted)]">
                Starter Plan
              </div>
              <div className="font-display text-3xl font-semibold text-[var(--rc-accent-primary)] tabular-nums">
                &lt;$14
              </div>
              <div className="text-xs font-bold text-[var(--rc-ink-muted)]">
                per week ($59/mo inc. GST)
              </div>
            </div>
          </div>

          {/* Collapsed-by-default Optional Add-Ons & Setup Services */}
          <div className="rounded-[24px] border border-[var(--rc-border)] bg-[var(--rc-canvas)] overflow-hidden">
            <button
              type="button"
              id="pricing-addons-toggle"
              aria-expanded={isAddOnsOpen}
              aria-controls="pricing-addons-panel"
              onClick={() => setIsAddOnsOpen((prev) => !prev)}
              className="w-full px-6 sm:px-8 py-5 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[var(--rc-tile-lavender)]/45 transition-colors"
            >
              <div className="space-y-0.5">
                <span className="font-display text-xl font-semibold text-[var(--rc-ink-primary)] block">
                  Need a hand setting up?
                </span>
                <span className="text-sm sm:text-base text-[var(--rc-ink-muted)] block">
                  Optional one-off setup services and extra AI scenario credits (AUD inc. GST).
                </span>
              </div>
              <ChevronDown
                aria-hidden="true"
                className={`w-6 h-6 text-[var(--rc-accent-primary)] shrink-0 transition-transform duration-200 ${
                  isAddOnsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isAddOnsOpen && (
              <div
                id="pricing-addons-panel"
                role="region"
                aria-labelledby="pricing-addons-toggle"
                className="px-6 sm:px-8 pb-8 pt-4 border-t border-[var(--rc-border)] space-y-6"
              >
                {/* AI Top-Up Pack */}
                <div className="rounded-[22px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <p className="text-xs font-extrabold uppercase tracking-[0.06em] text-[var(--rc-accent-primary)]">
                      Optional AI credits · One-off
                    </p>
                    <h3 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)]">
                      {AI_TOPUP_PACK.name} — A${AI_TOPUP_PACK.priceAud} inc. GST
                    </h3>
                    <p className="text-sm sm:text-base text-[var(--rc-ink-muted)]">
                      {AI_TOPUP_PACK.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCheckoutOrPricing({
                        exportId: AI_TOPUP_PACK.id,
                        itemName: AI_TOPUP_PACK.name,
                        priceAud: AI_TOPUP_PACK.priceAud,
                        planType: 'ai_topup',
                      })
                    }
                    className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white shrink-0"
                  >
                    Buy +50 credits · A${AI_TOPUP_PACK.priceAud}
                  </button>
                </div>

                {/* Done-For-You Services */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {ONE_OFF_SERVICES.map((svc) => (
                    <div
                      key={svc.id}
                      className="rounded-[22px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 flex flex-col justify-between gap-5"
                    >
                      <div className="space-y-2.5">
                        <p className="text-xs font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
                          {svc.turnaround}
                        </p>
                        <div className="font-display text-3xl font-semibold tabular-nums text-[var(--rc-ink-primary)]">
                          A${svc.priceAud}{' '}
                          <span className="text-sm font-sans font-bold text-[var(--rc-ink-muted)]">
                            inc. GST
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[var(--rc-ink-primary)] leading-snug">
                          {svc.title}
                        </h3>
                        <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
                          {svc.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          triggerCheckoutOrPricing({
                            exportId: svc.id,
                            itemName: svc.title,
                            priceAud: svc.priceAud,
                            planType: 'one_off_service',
                          })
                        }
                        className="rc-btn-pill w-full bg-[var(--rc-canvas)] border border-[var(--rc-border)] hover:bg-[var(--rc-accent-primary)] hover:text-white hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)] text-sm"
                      >
                        Book service · A${svc.priceAud}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 7. MISSION & VALUES (#mission / #values) */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-16 sm:space-y-20">
        <div
          id="mission"
          className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center"
        >
          <div className="lg:col-span-6">
            <PublicPhotoFrame
              src={PUBLIC_PHOTOS.oliveOilAndDrinks.src}
              alt={PUBLIC_PHOTOS.oliveOilAndDrinks.alt}
              aspectClass="aspect-[4/3]"
            />
          </div>

          <div className="lg:col-span-6 space-y-5">
            <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
              Help Australian brands sell more, and keep more of every sale.
            </h2>
            <p className="rc-public-lead text-[var(--rc-ink-muted)]">
              Promotions should be planned on purpose. RangeCraft puts the calendar and the margin per unit in one place, so you know what a sale really returns before a buyer asks.
            </p>
          </div>
        </div>

        <div id="values" className="scroll-mt-24 space-y-8">
          <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
            How we build RangeCraft
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SHARED_VALUES.map((val) => (
              <article
                key={val.id}
                className={`rounded-[24px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 ${val.topBorderClass} p-6 sm:p-7 space-y-3`}
              >
                <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--rc-ink-primary)] leading-snug">
                  {val.title}
                </h3>
                <p className="text-base text-[var(--rc-ink-muted)] leading-relaxed">
                  {val.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 8. FAQ (#faq) */}
      <section
        id="faq"
        className="scroll-mt-24 pb-20 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto space-y-8"
      >
        <h2 className="rc-public-section-title text-[var(--rc-ink-primary)] text-center">
          Straight answers
        </h2>

        <div className="space-y-3">
          {PUBLIC_FAQS.map((faq, idx) => {
            const isOpen = openFaqIndex === idx;
            const buttonId = `faq-button-${idx}`;
            const panelId = `faq-panel-${idx}`;
            return (
              <div
                key={faq.question}
                className="rounded-[24px] border border-[var(--rc-border)] bg-[var(--rc-surface)] overflow-hidden"
              >
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full min-h-[60px] px-6 py-4 text-left flex items-center justify-between gap-4 font-display text-lg sm:text-xl font-semibold text-[var(--rc-ink-primary)] cursor-pointer hover:bg-[var(--rc-surface-hover)] transition-colors"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-5 h-5 text-[var(--rc-accent-primary)] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </h3>
                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="px-6 pb-5 pt-2 border-t border-[var(--rc-border-subtle)] text-[var(--rc-ink-muted)] leading-relaxed"
                  >
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
