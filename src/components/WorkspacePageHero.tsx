import React, { useState } from 'react';
import { AppTab, ThemeMode } from '../types';
import { LucideIcon } from 'lucide-react';

export type HeroAccent = 'indigo' | 'blue' | 'emerald' | 'amber' | 'rose' | 'violet';

interface FunnelStepItem {
  step: number;
  label: string;
  tab: AppTab;
}

const FUNNEL_STEPS: FunnelStepItem[] = [
  { step: 1, label: '1. Range', tab: 'catalog' },
  { step: 2, label: '2. Planner', tab: 'calendar' },
  { step: 3, label: '3. Audit', tab: 'clashes' },
  { step: 4, label: '4. JBP Deck', tab: 'executive-briefing' },
  { step: 5, label: '5. Trade ROI', tab: 'analytics' },
];

interface WorkspacePageHeroProps {
  title: string;
  subtitle: string;
  stepLabel: string;
  accent?: HeroAccent;
  currentTheme?: ThemeMode | string;
  activeStep?: number;
  onSelectTab?: (tab: AppTab) => void;
  heroImageSrc?: string;
  heroImageAlt?: string;
  FallbackIcon?: LucideIcon;
  metaStrip?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

const ACCENT_STYLES: Record<
  HeroAccent,
  {
    kicker: string;
    iconBox: string;
  }
> = {
  indigo: {
    kicker: 'text-[var(--rc-accent-primary)]',
    iconBox: 'bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] border-[var(--rc-border)]',
  },
  blue: {
    kicker: 'text-[var(--rc-accent-primary)]',
    iconBox: 'bg-[var(--rc-tile-sky)] text-[var(--rc-tile-sky-ink)] border-[var(--rc-border)]',
  },
  emerald: {
    kicker: 'text-[var(--rc-bar-net)]',
    iconBox: 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] border-[var(--rc-border)]',
  },
  amber: {
    kicker: 'text-[var(--rc-tile-yellow-ink)]',
    iconBox: 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] border-[var(--rc-border)]',
  },
  rose: {
    kicker: 'text-[var(--rc-bar-discount)]',
    iconBox: 'bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] border-[var(--rc-border)]',
  },
  violet: {
    kicker: 'text-[var(--rc-accent-primary)]',
    iconBox: 'bg-[var(--rc-surface-subtle)] text-[var(--rc-accent-primary)] border-[var(--rc-border)]',
  },
};

export const WorkspacePageHero: React.FC<WorkspacePageHeroProps> = ({
  title,
  subtitle,
  stepLabel,
  accent = 'indigo',
  currentTheme = 'light',
  activeStep,
  onSelectTab,
  heroImageSrc,
  heroImageAlt,
  FallbackIcon,
  metaStrip,
  actions,
  children,
}) => {
  const palette = ACCENT_STYLES[accent] || ACCENT_STYLES.indigo;
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section
      data-theme-mode={String(currentTheme).includes('dark') ? 'dark' : 'light'}
      className="rounded-3xl bg-[var(--rc-surface)] border border-[var(--rc-border)] shadow-xs overflow-hidden transition-colors"
    >
      <div className="px-4 py-6 sm:px-8 sm:py-8 space-y-5">
        {/* Optional Funnel Step Breadcrumb Rail */}
        {activeStep && onSelectTab && (
          <nav
            aria-label="Commercial Funnel Steps"
            className="flex items-center justify-center gap-1.5 flex-wrap"
          >
            {FUNNEL_STEPS.map((item, idx) => {
              const isCurrent = item.step === activeStep;
              return (
                <React.Fragment key={item.tab}>
                  <button
                    type="button"
                    onClick={() => onSelectTab(item.tab)}
                    className={`min-h-[34px] px-3.5 py-1 rounded-full border text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)] shadow-xs'
                        : 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border)] text-[var(--rc-ink-muted)] hover:border-[var(--rc-accent-primary)] hover:text-[var(--rc-ink-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                  {idx < FUNNEL_STEPS.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="text-xs hidden sm:inline text-[var(--rc-ink-dim)]"
                    >
                      →
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}

        {/* Centered Display Hero Stack */}
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <p
            className={`text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.16em] ${palette.kicker}`}
          >
            {stepLabel}
          </p>

          <h1 className="text-2xl sm:text-4xl font-display font-black tracking-tight leading-tight text-balance text-[var(--rc-ink-primary)]">
            {title}
          </h1>

          <p className="text-xs sm:text-sm max-w-xl mx-auto leading-relaxed text-[var(--rc-ink-muted)]">
            {subtitle}
          </p>

          {metaStrip && (
            <div className="pt-0.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-[var(--rc-ink-muted)]">
              {metaStrip}
            </div>
          )}

          {/* Centered Custom Illustration */}
          {heroImageSrc && !imgFailed ? (
            <div className="pt-2">
              <div className="w-full max-w-[220px] sm:max-w-[260px] aspect-[4/3] mx-auto rounded-2xl overflow-hidden border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] shadow-xs">
                <img
                  src={heroImageSrc}
                  alt={heroImageAlt || title}
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          ) : FallbackIcon ? (
            <div className="pt-1 flex justify-center">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${palette.iconBox}`}
              >
                <FallbackIcon className="w-6 h-6" />
              </div>
            </div>
          ) : null}

          {/* Centered Actions Row */}
          {actions && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              {actions}
            </div>
          )}
        </div>
      </div>

      {/* Optional Contrast Control Tray (View switchers, range selectors, sub-tabs) */}
      {children && (
        <div className="px-4 py-3.5 sm:px-6 border-t border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
          {children}
        </div>
      )}
    </section>
  );
};
