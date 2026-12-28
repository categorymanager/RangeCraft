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
      className="rounded-2xl bg-[var(--rc-surface)] border border-[var(--rc-border)] shadow-2xs overflow-hidden transition-colors"
    >
      <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Compact Title & Subtitle Stack */}
        <div className="space-y-1 min-w-0 flex-1">
          {stepLabel && (
            <p className={`text-[10px] font-extrabold uppercase tracking-[0.14em] ${palette.kicker}`}>
              {stepLabel}
            </p>
          )}

          <h1 className="text-xl sm:text-2xl font-display font-black tracking-tight text-[var(--rc-ink-primary)] truncate">
            {title}
          </h1>

          <p className="text-xs sm:text-sm text-[var(--rc-ink-muted)] line-clamp-1">
            {subtitle}
          </p>

          {metaStrip && (
            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[var(--rc-ink-muted)]">
              {metaStrip}
            </div>
          )}
        </div>

        {/* Right: Actions or Compact Illustration */}
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {heroImageSrc && !imgFailed ? (
            <div className="w-16 h-12 rounded-xl overflow-hidden border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] shrink-0 hidden sm:block">
              <img
                src={heroImageSrc}
                alt={heroImageAlt || title}
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          ) : FallbackIcon ? (
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 hidden sm:flex ${palette.iconBox}`}>
              <FallbackIcon className="w-5 h-5" />
            </div>
          ) : null}

          {actions}
        </div>
      </div>

      {/* Optional Contrast Control Tray (View switchers, range selectors, sub-tabs) */}
      {children && (
        <div className="px-4 py-2.5 sm:px-6 border-t border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)]">
          {children}
        </div>
      )}
    </section>
  );
};
