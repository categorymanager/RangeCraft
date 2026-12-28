import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AppTab } from '../types';
import { SHARED_VALUES, WHAT_WE_DONT_CLAIM } from './PublicContentData';
import { PUBLIC_PHOTOS, PublicPhotoFrame } from './PublicMediaSlot';

interface AboutPageViewProps {
  isAuthenticated: boolean;
  onOpenAuthModal: () => void;
  onNavigateTab: (tab: AppTab) => void;
}

export const AboutPageView: React.FC<AboutPageViewProps> = ({
  isAuthenticated,
  onOpenAuthModal,
  onNavigateTab,
}) => {
  const handleStart = () => {
    if (isAuthenticated) {
      onNavigateTab('dashboard');
      return;
    }
    onOpenAuthModal();
  };

  return (
    <div className="rc-public-page w-full min-h-screen transition-colors duration-200">
      {/* Hero */}
      <section className="pt-10 sm:pt-16 pb-14 sm:pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-sm sm:text-[15px] font-extrabold text-[var(--rc-accent-primary)]">
              About RangeCraft
            </p>
            <h1 className="rc-public-hero-title text-[var(--rc-ink-primary)]">
              Promotions planned on purpose.
            </h1>
            <p className="rc-public-lead text-[var(--rc-ink-muted)] max-w-xl">
              RangeCraft is plain-language promotion planning and margin software built in Australia for the brands, wholesalers and online sellers behind the products.
            </p>
          </div>

          <div className="lg:col-span-6">
            <PublicPhotoFrame
              src={PUBLIC_PHOTOS.freshProduce.src}
              alt={PUBLIC_PHOTOS.freshProduce.alt}
              aspectClass="aspect-[4/3]"
              priority
              className="shadow-[0_24px_60px_-34px_rgba(29,20,64,0.28)]"
            />
          </div>
        </div>
      </section>

      {/* Mission & Why It Exists */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[var(--rc-surface)] border-y border-[var(--rc-border)]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-6 rounded-[28px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] p-7 sm:p-10 space-y-4">
            <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[var(--rc-accent-primary)]">
              Our mission
            </p>
            <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
              Help Australian brands sell more, and keep more of every sale.
            </h2>
            <p className="text-[var(--rc-ink-muted)] leading-relaxed">
              Running a promotion without knowing what it costs you is one of the easiest ways to give away a hard year&apos;s work. We built RangeCraft so you can see the whole 52-week calendar and the margin per unit side by side before a buyer asks or a sale goes live.
            </p>
          </div>

          <div className="lg:col-span-6 rounded-[28px] bg-[var(--rc-canvas)] border border-[var(--rc-border)] p-7 sm:p-10 space-y-4">
            <p className="text-sm font-extrabold uppercase tracking-[0.06em] text-[var(--rc-ink-muted)]">
              Why it exists
            </p>
            <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
              Most plans live in spreadsheets
            </h2>
            <p className="text-[var(--rc-ink-muted)] leading-relaxed">
              Almost every team starts the same way: one spreadsheet for costs, another for promo dates, and a third copy emailed around before a buyer review. Formulas break quietly, two sales end up too close together, and nobody is quite sure which file is current. RangeCraft puts those pieces in one calm place.
            </p>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
        <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
          How we build RangeCraft
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHARED_VALUES.map((val) => (
            <article
              key={val.id}
              className={`rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 ${val.topBorderClass} p-7 sm:p-9 space-y-3`}
            >
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--rc-ink-primary)] leading-snug">
                {val.title}
              </h3>
              <p className="text-[var(--rc-ink-muted)] leading-relaxed">
                {val.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* What we don't claim */}
      <section className="pb-14 sm:pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
        <div className="rounded-[28px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-7 sm:p-10 space-y-6">
          <h2 className="rc-public-section-title text-[var(--rc-ink-primary)]">
            What we don&apos;t claim
          </h2>
          <ul className="space-y-4">
            {WHAT_WE_DONT_CLAIM.map((claim, idx) => (
              <li
                key={claim}
                className="flex items-start gap-4 pb-4 last:pb-0 border-b last:border-b-0 border-[var(--rc-border-subtle)]"
              >
                <span
                  aria-hidden="true"
                  className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] shrink-0 mt-0.5 tabular-nums"
                >
                  0{idx + 1}
                </span>
                <p className="text-[var(--rc-ink-primary)] leading-relaxed">{claim}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Closing CTA Band */}
      <section className="pb-20 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="rc-dark-surface rounded-[28px] bg-[var(--rc-cta-band)] text-white px-6 py-12 sm:px-12 sm:py-16 text-center space-y-6">
          <h2 className="rc-public-section-title text-white">
            Ready to plan your next sale?
          </h2>
          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={handleStart}
              className="rc-btn-pill rc-btn-primary-lg bg-white text-[#1d1440] hover:bg-[#efe9ff]"
            >
              <span>{isAuthenticated ? 'Open app' : 'Start free'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <a
              href={isAuthenticated ? '/dashboard' : '/'}
              onClick={(e) => {
                e.preventDefault();
                onNavigateTab('overview');
              }}
              className="rc-btn-pill rc-btn-primary-lg bg-transparent border-2 border-white/60 hover:border-white text-white"
            >
              Back to home
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
