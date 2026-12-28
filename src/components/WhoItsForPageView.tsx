import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { AppTab } from '../types';
import { AUDIENCE_PROFILES } from './PublicContentData';
import { AudienceMedia } from './PublicMediaSlot';

type PlanRangeKey = '1' | '150' | '1000' | '5000';

const PLAN_FIT_OPTIONS: {
  key: PlanRangeKey;
  buttonLabel: string;
  planName: string;
  price: string;
  priceNote: string;
  summary: string;
}[] = [
  {
    key: '1',
    buttonLabel: '1 product',
    planName: 'Free',
    price: '$0',
    priceNote: 'AUD · no card needed',
    summary: 'One product and a preview of the 52-week calendar.',
  },
  {
    key: '150',
    buttonLabel: 'Up to 150',
    planName: 'Starter',
    price: '$59',
    priceNote: 'AUD / month · inc. GST',
    summary: 'Up to 150 products, full 52-week calendar and margin view.',
  },
  {
    key: '1000',
    buttonLabel: 'Up to 1,000',
    planName: 'Growth',
    price: '$149',
    priceNote: 'AUD / month · inc. GST',
    summary: 'Up to 1,000 products, 14-day trial and no card needed.',
  },
  {
    key: '5000',
    buttonLabel: 'Up to 5,000',
    planName: 'Enterprise',
    price: 'Ask us',
    priceNote: 'Custom AUD quote · inc. GST',
    summary: 'Up to 5,000 products for larger ranges and wholesalers.',
  },
];

interface WhoItsForPageViewProps {
  isAuthenticated: boolean;
  onOpenAuthModal: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onNavigateHomeSection: (sectionId: string) => void;
}

export const WhoItsForPageView: React.FC<WhoItsForPageViewProps> = ({
  isAuthenticated,
  onOpenAuthModal,
  onNavigateTab,
  onNavigateHomeSection,
}) => {
  const [selectedRange, setSelectedRange] = useState<PlanRangeKey>('150');

  const handleStart = () => {
    if (isAuthenticated) {
      onNavigateTab('dashboard');
      return;
    }
    onOpenAuthModal();
  };

  const scrollToAudience = (id: string) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/who-its-for#${id}`);
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="rc-public-page w-full min-h-screen transition-colors duration-200">
      {/* Hero */}
      <section className="pt-10 sm:pt-16 pb-10 sm:pb-14 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto text-center space-y-5">
        <p className="text-sm sm:text-[15px] font-extrabold text-[var(--rc-accent-primary)]">
          Who it&apos;s for
        </p>
        <h1 className="rc-public-hero-title text-[var(--rc-ink-primary)]">
          Built for the people who sell.
        </h1>
        <p className="rc-public-lead text-[var(--rc-ink-muted)] max-w-2xl mx-auto">
          Whether you supply supermarkets, manage a wholesale range, run a Shopify store or make small batches on Etsy, RangeCraft gives you one clear plan matched to the size of your range.
        </p>

        {/* Jump Links */}
        <nav
          aria-label="Jump to an audience"
          className="pt-3 flex flex-wrap items-center justify-center gap-2.5"
        >
          {AUDIENCE_PROFILES.map((profile) => (
            <a
              key={profile.id}
              href={`#${profile.id}`}
              onClick={(e) => {
                e.preventDefault();
                scrollToAudience(profile.id);
              }}
              className="rc-btn-pill bg-[var(--rc-surface)] border border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)] text-sm sm:text-base"
            >
              {profile.tabLabel}
            </a>
          ))}
        </nav>
      </section>

      {/* Which Plan Fits? */}
      <section className="pb-14 sm:pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="rounded-[28px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 sm:p-10 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
                Which plan fits?
              </h2>
              <p className="text-[var(--rc-ink-muted)]">
                Pick how many products you plan to sell to see the matching plan highlighted below.
              </p>
            </div>

            <div
              role="group"
              aria-label="Select product count"
              className="flex flex-wrap gap-2"
            >
              {PLAN_FIT_OPTIONS.map((opt) => {
                const isSelected = selectedRange === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedRange(opt.key)}
                    className={`min-h-[48px] px-4 sm:px-5 rounded-full text-sm sm:text-base font-extrabold transition-colors cursor-pointer whitespace-nowrap border ${
                      isSelected
                        ? 'bg-[#3b1d8f] text-white border-[#3b1d8f]'
                        : 'bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] border-[var(--rc-border)] hover:bg-[var(--rc-tile-lavender)]'
                    }`}
                  >
                    {opt.buttonLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLAN_FIT_OPTIONS.map((opt) => {
              const isHighlighted = selectedRange === opt.key;
              return (
                <div
                  key={opt.key}
                  className={`rounded-[24px] p-6 border-2 transition-colors space-y-2 ${
                    isHighlighted
                      ? 'rc-dark-surface bg-[#3b1d8f] text-white border-[#3b1d8f]'
                      : 'bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] border-[var(--rc-border)]'
                  }`}
                >
                  <p
                    className={`text-sm font-extrabold uppercase tracking-[0.06em] ${
                      isHighlighted ? 'text-[#ffe58a]' : 'text-[var(--rc-ink-muted)]'
                    }`}
                  >
                    {opt.planName}
                  </p>
                  <p className="font-display text-3xl sm:text-4xl font-semibold tabular-nums">
                    {opt.price}
                  </p>
                  <p
                    className={`text-sm font-bold ${
                      isHighlighted ? 'text-[#d9ccff]' : 'text-[var(--rc-ink-muted)]'
                    }`}
                  >
                    {opt.priceNote}
                  </p>
                  <p
                    className={`pt-2 text-sm sm:text-base leading-relaxed ${
                      isHighlighted ? 'text-white/95' : 'text-[var(--rc-ink-muted)]'
                    }`}
                  >
                    {opt.summary}
                  </p>
                </div>
              );
            })}
          </div>

          <p className="text-sm sm:text-base font-bold text-[var(--rc-ink-muted)]">
            Prices include GST. Plans are billed monthly and you can cancel any time. The product count is a limit, not a minimum.
          </p>
        </div>
      </section>

      {/* Four Alternating Audience Sections */}
      <div className="space-y-8 sm:space-y-12 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        {AUDIENCE_PROFILES.map((profile, idx) => {
          const isReversed = idx % 2 === 1;
          return (
            <section
              key={profile.id}
              id={profile.id}
              className="scroll-mt-24 rounded-[28px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
            >
              <div className={`lg:col-span-6 space-y-5 ${isReversed ? 'lg:order-2' : ''}`}>
                <span className={`inline-flex items-center px-3.5 py-1 rounded-full text-sm font-extrabold ${profile.badgeClass}`}>
                  {profile.eyebrow}
                </span>

                <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
                  {profile.heading}
                </h2>

                <p className="text-[var(--rc-ink-muted)] leading-relaxed">
                  {profile.pageParagraph}
                </p>

                <ul className="space-y-3 pt-1">
                  {profile.pageBullets.map((bullet) => (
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
                  {profile.ctaAction === 'pricing' ? (
                    <a
                      href="/#pricing"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigateHomeSection('pricing');
                      }}
                      className="rc-btn-pill rc-btn-primary-lg bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
                    >
                      <span>{profile.ctaLabel}</span>
                      <ArrowRight className="w-5 h-5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStart}
                      className="rc-btn-pill rc-btn-primary-lg bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
                    >
                      <span>{isAuthenticated ? 'Open app' : profile.ctaLabel}</span>
                      <ArrowRight className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>

              <div className={`lg:col-span-6 ${isReversed ? 'lg:order-1' : ''}`}>
                <AudienceMedia kind={profile.id} />
              </div>
            </section>
          );
        })}
      </div>

      {/* Closing CTA Band */}
      <section className="pb-20 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="rc-dark-surface rounded-[28px] bg-[var(--rc-cta-band)] text-white px-6 py-12 sm:px-12 sm:py-16 text-center space-y-6">
          <h2 className="rc-public-section-title text-white">
            Not sure which one you are?
          </h2>
          <p className="rc-public-lead text-[#d9ccff] max-w-xl mx-auto">
            Start free with one product and test your calendar first. You can change or cancel your plan any time.
          </p>
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={handleStart}
              className="rc-btn-pill rc-btn-primary-lg bg-white text-[#1d1440] hover:bg-[#efe9ff]"
            >
              <span>{isAuthenticated ? 'Open app' : 'Start free'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
