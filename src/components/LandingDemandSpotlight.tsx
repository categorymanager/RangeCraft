import React, { useMemo } from 'react';
import { ArrowRight, CalendarDays, ExternalLink, Globe, TrendingUp } from 'lucide-react';
import { AUSTRALIAN_52_WEEKS } from '../data/calendarEvents';
import { usePublicVisibility } from '../lib/visibilityClient';
import type { VisibilitySignalOrigin } from '../shared/visibilityTypes';
import { trackDemandInterest } from '../utils/analytics';

interface LandingDemandSpotlightProps {
  isAuthenticated: boolean;
  onStartFree: () => void;
  onOpenDemoPlanner: () => void;
  onOpenCalendarTab: () => void;
}

const ORIGIN_LABEL: Record<VisibilitySignalOrigin, { label: string; className: string }> = {
  calendar: {
    label: '52-Week AU Calendar',
    className: 'bg-[var(--rc-tile-lavender)] text-[var(--rc-tile-lavender-ink)]',
  },
  search_grounding: {
    label: 'Search-Grounded Web Trend',
    className: 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]',
  },
  site_demand: {
    label: 'Site Demand Signal',
    className: 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]',
  },
  admin_pin: {
    label: 'Featured Focus',
    className: 'bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] border border-[var(--rc-border)]',
  },
};

function getClientFallbackWeek(): number {
  try {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const dayOfYear = Math.max(1, Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1);
    return Math.min(52, Math.max(1, Math.ceil(dayOfYear / 7)));
  } catch {
    return 1;
  }
}

export const LandingDemandSpotlight: React.FC<LandingDemandSpotlightProps> = ({
  isAuthenticated,
  onStartFree,
  onOpenDemoPlanner,
  onOpenCalendarTab,
}) => {
  const visibility = usePublicVisibility();

  const fallbackWindow = useMemo(() => {
    const curWeek = getClientFallbackWeek();
    const upcoming = [];
    for (let offset = 0; offset <= 4; offset++) {
      const idx = ((curWeek - 1 + offset) % 52) + 1;
      const ev = AUSTRALIAN_52_WEEKS.find((w) => w.weekNumber === idx);
      if (ev) {
        upcoming.push({
          ...ev,
          eventName: ev.eventName || ev.defaultTheme,
          weeksAway: offset,
        });
      }
    }
    const curEntry = AUSTRALIAN_52_WEEKS.find((w) => w.weekNumber === curWeek) || AUSTRALIAN_52_WEEKS[0];
    return {
      currentWeekNumber: curWeek,
      currentMonth: curEntry.month,
      currentSeason: curEntry.season,
      activeEvents: upcoming.slice(0, 1),
      upcomingEvents: upcoming.slice(1, 4),
    };
  }, []);

  const calendarWindow = visibility?.activeCalendarWindow || fallbackWindow;
  const upcomingCards =
    calendarWindow.upcomingEvents.length > 0
      ? calendarWindow.upcomingEvents.slice(0, 3)
      : calendarWindow.activeEvents.slice(0, 3);

  const searchGroundedTrends = useMemo(
    () => (visibility?.trendingTopics || []).filter((t) => t.origin === 'search_grounding').slice(0, 3),
    [visibility]
  );

  const siteInterests = useMemo(
    () => (visibility?.siteDemand?.topInterests || []).slice(0, 5),
    [visibility]
  );

  const handleExploreEvent = (eventName: string) => {
    trackDemandInterest(eventName, '/');
    if (isAuthenticated) {
      onOpenCalendarTab();
    } else {
      onOpenDemoPlanner();
    }
  };

  return (
    <section
      id="seasonal-demand"
      aria-labelledby="seasonal-demand-heading"
      className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex flex-wrap items-center gap-2 text-xs font-extrabold uppercase tracking-[0.06em] text-[var(--rc-accent-primary)]">
            <CalendarDays className="w-4 h-4" aria-hidden="true" />
            <span>
              Australian Trade Week {calendarWindow.currentWeekNumber} · {calendarWindow.currentMonth} ({calendarWindow.currentSeason})
            </span>
          </div>
          <h2 id="seasonal-demand-heading" className="rc-public-section-title text-[var(--rc-ink-primary)]">
            What Australian buyers and sellers are planning next
          </h2>
          <p className="rc-public-lead text-[var(--rc-ink-muted)]">
            Upcoming promotional windows from the 52-week Australian retail calendar paired with live search-grounded merchandising topics. Every signal clearly states its source.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={isAuthenticated ? onOpenCalendarTab : onOpenDemoPlanner}
            className="rc-btn-pill bg-[var(--rc-surface)] border border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)]"
          >
            <span>{isAuthenticated ? 'Open 52-week calendar' : 'Preview in demo'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={onStartFree}
              className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
            >
              <span>Start free</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Upcoming AU Retail Windows */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {upcomingCards.map((ev) => (
          <article
            key={`spot-w${ev.weekNumber}`}
            className="rounded-[24px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 flex flex-col justify-between gap-4 hover:border-[var(--rc-accent-primary)]/50 transition-colors"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold bg-[var(--rc-tile-lavender)] text-[var(--rc-tile-lavender-ink)]">
                  52-Week AU Calendar
                </span>
                <span className="text-xs font-bold text-[var(--rc-ink-dim)] tabular-nums">
                  Week {ev.weekNumber} · {ev.startDate}
                </span>
              </div>

              <h3 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)] leading-snug">
                {ev.eventName}
              </h3>

              <p className="text-sm leading-relaxed text-[var(--rc-ink-muted)] line-clamp-3">
                {ev.seasonalContext}
              </p>

              {ev.targetCategoryAffinities.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ev.targetCategoryAffinities.slice(0, 3).map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[var(--rc-canvas)] border border-[var(--rc-border-subtle)] text-xs font-semibold text-[var(--rc-ink-muted)]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleExploreEvent(ev.eventName)}
              className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[var(--rc-accent-primary)] hover:text-[var(--rc-accent-primary-hover)] transition-colors cursor-pointer pt-1 self-start"
            >
              <span>Plan Week {ev.weekNumber} timing</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>

      {/* Live Search-Grounded Trends & Site Demand */}
      {(searchGroundedTrends.length > 0 || siteInterests.length > 0) && (
        <div className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="w-5 h-5 text-[var(--rc-accent-primary)]" aria-hidden="true" />
              <h3 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)]">
                Live Australian Retail Signals
              </h3>
            </div>
            {visibility?.generatedAt && (
              <span className="text-xs font-semibold text-[var(--rc-ink-dim)]">
                Updated{' '}
                {new Date(visibility.generatedAt).toLocaleDateString('en-AU', {
                  timeZone: 'Australia/Melbourne',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            )}
          </div>

          {searchGroundedTrends.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {searchGroundedTrends.map((trend) => {
                const badge = ORIGIN_LABEL[trend.origin] || ORIGIN_LABEL.search_grounding;
                return (
                  <div
                    key={trend.id}
                    className="rounded-2xl bg-[var(--rc-canvas)] border border-[var(--rc-border-subtle)] p-4 space-y-2.5 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${badge.className}`}>
                        <Globe className="w-3 h-3" aria-hidden="true" />
                        <span>{badge.label}</span>
                      </span>
                      <div className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                        {trend.keyword}
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--rc-ink-muted)]">
                        {trend.topicSummary}
                      </p>
                    </div>

                    {trend.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--rc-border-subtle)]">
                        {trend.citations.slice(0, 2).map((cite, idx) => (
                          <a
                            key={`${trend.id}-cite-${idx}`}
                            href={cite.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--rc-accent-primary)] hover:underline truncate max-w-full"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{cite.title || 'Source reference'}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {siteInterests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-extrabold text-[var(--rc-ink-muted)] uppercase tracking-wide mr-1">
                Active Visitor Interests:
              </span>
              {siteInterests.map((item) => (
                <button
                  key={item.topic}
                  type="button"
                  onClick={() => handleExploreEvent(item.topic)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] text-xs font-bold cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <span>{item.topic}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
