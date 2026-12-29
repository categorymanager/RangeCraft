import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, Search, X } from 'lucide-react';
import type { AppTab } from '../types';
import {
  ROUTE_SEO_REGISTRY,
  type RouteSeoEntry,
  getRouteSeoEntry,
} from '../shared/seoRoutes';
import type { AudienceId } from './PublicContentData';

interface SitemapPageViewProps {
  isAuthenticated: boolean;
  onOpenAuthModal: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onNavigateHomeSection: (sectionId: string) => void;
  onNavigateWhoItsFor: (audienceId: AudienceId) => void;
  onOpenCheckout: () => void;
}

interface HomeSectionShortcut {
  id: string;
  label: string;
  href: string;
}

interface AudienceShortcut {
  id: AudienceId;
  label: string;
  href: string;
}

interface PublicSitemapItem {
  key: 'overview' | 'who-its-for' | 'about' | 'contact' | 'sitemap' | 'terms' | 'privacy' | 'copyright';
  entry: RouteSeoEntry;
  homeShortcuts?: HomeSectionShortcut[];
  audienceShortcuts?: AudienceShortcut[];
}

interface PricingSitemapItem {
  id: 'billing' | 'checkout' | 'pricing-overview';
  label: string;
  path: string;
  description: string;
  keywords: string[];
  note?: string;
}

interface CrawlerFeedItem {
  label: string;
  path: string;
  description: string;
  keywords: string[];
}

const HOME_SECTIONS: HomeSectionShortcut[] = [
  { id: 'planner', label: 'Demo planner', href: '/#planner' },
  { id: 'steps', label: 'How it works', href: '/#steps' },
  { id: 'solutions', label: 'Solutions', href: '/#solutions' },
  { id: 'seasonal-demand', label: 'AU seasonal demand', href: '/#seasonal-demand' },
  { id: 'who', label: "Who it's for", href: '/#who' },
  { id: 'pricing', label: 'Pricing', href: '/#pricing' },
  { id: 'faq', label: 'FAQ', href: '/#faq' },
];

const AUDIENCE_SHORTCUTS: AudienceShortcut[] = [
  { id: 'brands', label: 'Supplier brands', href: '/who-its-for#brands' },
  { id: 'wholesalers', label: 'Wholesalers', href: '/who-its-for#wholesalers' },
  { id: 'online', label: 'Online sellers', href: '/who-its-for#online' },
  { id: 'creators', label: 'Etsy and creators', href: '/who-its-for#creators' },
];

const CRAWLER_FEEDS: CrawlerFeedItem[] = [
  {
    label: 'XML sitemap',
    path: '/sitemap.xml',
    description: 'Machine-readable index of the canonical public, pricing, and key tool URLs.',
    keywords: ['xml', 'sitemap', 'crawler', 'google', 'search engine', 'index'],
  },
  {
    label: 'Robots.txt',
    path: '/robots.txt',
    description: 'Search engine crawl directives and the canonical XML sitemap location.',
    keywords: ['robots', 'crawl', 'seo', 'bot'],
  },
  {
    label: 'LLMs directory',
    path: '/llms.txt',
    description: 'Concise plain-text summary of RangeCraft AU pages, tools, and AUD pricing.',
    keywords: ['llm', 'ai', 'markdown', 'text', 'summary'],
  },
  {
    label: 'LLMs full guide',
    path: '/llms-full.txt',
    description: 'Extended plain-text reference covering workflows, spacing rules, and FAQs.',
    keywords: ['llm', 'ai', 'full', 'guide', 'faq', 'workflow'],
  },
];

function matchesQuery(query: string, fields: string[]): boolean {
  if (!query) return true;
  return fields.some((field) => field.toLowerCase().includes(query));
}

export const SitemapPageView: React.FC<SitemapPageViewProps> = ({
  isAuthenticated,
  onOpenAuthModal,
  onNavigateTab,
  onNavigateHomeSection,
  onNavigateWhoItsFor,
  onOpenCheckout,
}) => {
  const [searchText, setSearchText] = useState('');
  const [secondaryExpanded, setSecondaryExpanded] = useState(false);

  const trimmedQuery = searchText.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const hasQuery = normalizedQuery.length > 0;

  const publicItems = useMemo<PublicSitemapItem[]>(
    () => [
      {
        key: 'overview',
        entry: getRouteSeoEntry('overview'),
        homeShortcuts: HOME_SECTIONS,
      },
      {
        key: 'who-its-for',
        entry: getRouteSeoEntry('who-its-for'),
        audienceShortcuts: AUDIENCE_SHORTCUTS,
      },
      {
        key: 'about',
        entry: getRouteSeoEntry('about'),
      },
      {
        key: 'contact',
        entry: getRouteSeoEntry('contact'),
      },
      {
        key: 'terms',
        entry: getRouteSeoEntry('terms'),
      },
      {
        key: 'privacy',
        entry: getRouteSeoEntry('privacy'),
      },
      {
        key: 'copyright',
        entry: getRouteSeoEntry('copyright'),
      },
      {
        key: 'sitemap',
        entry: getRouteSeoEntry('sitemap'),
      },
    ],
    []
  );

  const pricingItems = useMemo<PricingSitemapItem[]>(() => {
    const billingEntry = getRouteSeoEntry('billing');
    const checkoutEntry = getRouteSeoEntry('checkout');
    return [
      {
        id: 'billing',
        label: billingEntry.label,
        path: billingEntry.path,
        description: billingEntry.description,
        keywords: billingEntry.keywords,
        note: isAuthenticated ? 'Workspace billing' : 'Free sign-in required',
      },
      {
        id: 'checkout',
        label: checkoutEntry.label,
        path: checkoutEntry.path,
        description: checkoutEntry.description,
        keywords: checkoutEntry.keywords,
        note: 'AUD inc. GST',
      },
      {
        id: 'pricing-overview',
        label: 'Pricing overview',
        path: '/#pricing',
        description: 'Compare Free, Starter, Growth, and Enterprise tiers side by side on the home page.',
        keywords: ['pricing', 'plans', 'tiers', 'free', 'starter', 'growth', 'enterprise', 'gst'],
        note: 'Home page section',
      },
    ];
  }, [isAuthenticated]);

  const keyTools = useMemo(
    () => ROUTE_SEO_REGISTRY.filter((entry) => entry.indexable && entry.sitemapGroup === 'key-tool'),
    []
  );

  const secondaryTools = useMemo(
    () => ROUTE_SEO_REGISTRY.filter((entry) => entry.indexable && entry.sitemapGroup === 'secondary'),
    []
  );

  const filteredPublic = useMemo(() => {
    if (!hasQuery) return publicItems;
    return publicItems
      .map((item) => {
        const parentMatched = matchesQuery(normalizedQuery, [
          item.entry.label,
          item.entry.path,
          item.entry.description,
          ...item.entry.keywords,
          ...item.entry.audienceTags,
        ]);
        const matchedHome = item.homeShortcuts?.filter((s) =>
          matchesQuery(normalizedQuery, [s.label, s.href, s.id])
        );
        const matchedAudiences = item.audienceShortcuts?.filter((s) =>
          matchesQuery(normalizedQuery, [s.label, s.href, s.id])
        );

        if (parentMatched) return item;
        if ((matchedHome && matchedHome.length > 0) || (matchedAudiences && matchedAudiences.length > 0)) {
          return {
            ...item,
            homeShortcuts: matchedHome,
            audienceShortcuts: matchedAudiences,
          };
        }
        return null;
      })
      .filter((item): item is PublicSitemapItem => item !== null);
  }, [hasQuery, normalizedQuery, publicItems]);

  const filteredPricing = useMemo(() => {
    if (!hasQuery) return pricingItems;
    return pricingItems.filter((item) =>
      matchesQuery(normalizedQuery, [item.label, item.path, item.description, ...item.keywords])
    );
  }, [hasQuery, normalizedQuery, pricingItems]);

  const filteredKeyTools = useMemo(() => {
    if (!hasQuery) return keyTools;
    return keyTools.filter((entry) =>
      matchesQuery(normalizedQuery, [
        entry.label,
        entry.path,
        entry.description,
        ...entry.keywords,
        ...entry.audienceTags,
      ])
    );
  }, [hasQuery, normalizedQuery, keyTools]);

  const filteredSecondary = useMemo(() => {
    if (!hasQuery) return secondaryTools;
    return secondaryTools.filter((entry) =>
      matchesQuery(normalizedQuery, [
        entry.label,
        entry.path,
        entry.description,
        ...entry.keywords,
        ...entry.audienceTags,
      ])
    );
  }, [hasQuery, normalizedQuery, secondaryTools]);

  const filteredFeeds = useMemo(() => {
    if (!hasQuery) return CRAWLER_FEEDS;
    return CRAWLER_FEEDS.filter((feed) =>
      matchesQuery(normalizedQuery, [feed.label, feed.path, feed.description, ...feed.keywords])
    );
  }, [hasQuery, normalizedQuery]);

  const totalMatches =
    filteredPublic.length +
    filteredPricing.length +
    filteredKeyTools.length +
    filteredSecondary.length +
    filteredFeeds.length;

  const isSecondaryOpen = secondaryExpanded || (hasQuery && filteredSecondary.length > 0);
  const showLeftColumn = filteredPublic.length > 0 || filteredPricing.length > 0;
  const showRightColumn =
    filteredKeyTools.length > 0 || filteredSecondary.length > 0 || filteredFeeds.length > 0;

  const handleStart = () => {
    if (isAuthenticated) {
      onNavigateTab('dashboard');
      return;
    }
    onOpenAuthModal();
  };

  const handleRouteEntryClick = (e: React.MouseEvent<HTMLAnchorElement>, entry: RouteSeoEntry) => {
    e.preventDefault();
    if (entry.key === 'checkout') {
      onOpenCheckout();
      return;
    }
    if (entry.key === 'sitemap') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    onNavigateTab(entry.key as AppTab);
  };

  const handlePricingClick = (e: React.MouseEvent<HTMLAnchorElement>, item: PricingSitemapItem) => {
    e.preventDefault();
    if (item.id === 'billing') {
      onNavigateTab('billing');
      return;
    }
    if (item.id === 'checkout') {
      onOpenCheckout();
      return;
    }
    onNavigateHomeSection('pricing');
  };

  const clearSearch = () => {
    setSearchText('');
  };

  return (
    <div className="rc-public-page w-full min-h-screen transition-colors duration-200">
      {/* Header & Instant Filter */}
      <section className="pt-10 sm:pt-14 pb-8 sm:pb-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="space-y-6">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 text-sm font-bold text-[var(--rc-ink-muted)]"
          >
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateTab('overview');
              }}
              className="hover:text-[var(--rc-accent-primary)] transition-colors rounded"
            >
              Home
            </a>
            <span aria-hidden="true" className="text-[var(--rc-ink-dim)]">
              /
            </span>
            <span aria-current="page" className="text-[var(--rc-ink-primary)]">
              Site map
            </span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
            <div className="lg:col-span-7 space-y-4">
              <h1 className="rc-public-hero-title text-[var(--rc-ink-primary)]">
                Site map
              </h1>
              <p className="rc-public-lead text-[var(--rc-ink-muted)] max-w-2xl">
                Every public page, audience guide, pricing route, and planning tool in RangeCraft AU, arranged in one place.
              </p>
              <p className="text-sm sm:text-[15px] font-bold text-[var(--rc-ink-dim)] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{publicItems.length} public pages</span>
                <span aria-hidden="true">·</span>
                <span>2 pricing routes</span>
                <span aria-hidden="true">·</span>
                <span>{keyTools.length} key tools</span>
                <span aria-hidden="true">·</span>
                <a
                  href="/sitemap.xml"
                  className="inline-flex items-center gap-1 text-[var(--rc-accent-primary)] hover:text-[var(--rc-accent-primary-hover)] transition-colors underline underline-offset-4 decoration-[var(--rc-border)] hover:decoration-current rounded"
                >
                  <span>sitemap.xml</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </p>
            </div>

            <div className="lg:col-span-5 space-y-2">
              <label
                htmlFor="sitemap-search"
                className="block text-sm font-extrabold text-[var(--rc-ink-primary)]"
              >
                Find a page or tool
              </label>
              <div className="relative">
                <Search
                  className="w-5 h-5 text-[var(--rc-ink-dim)] pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="sitemap-search"
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchText) {
                      clearSearch();
                    }
                  }}
                  placeholder="Search calendar, margin, pricing, JBP..."
                  autoComplete="off"
                  className="w-full min-h-[52px] rounded-full bg-[var(--rc-surface)] border border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)]/50 focus:border-[var(--rc-accent-primary)] pl-12 pr-12 text-base font-semibold text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] placeholder:font-normal transition-colors [&::-webkit-search-cancel-button]:hidden"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p
                role="status"
                aria-live="polite"
                className={`text-sm font-semibold text-[var(--rc-ink-muted)] tabular-nums ${
                  hasQuery ? 'block' : 'sr-only'
                }`}
              >
                {hasQuery
                  ? totalMatches === 0
                    ? `No matching pages found for "${trimmedQuery}".`
                    : `Showing ${totalMatches} ${totalMatches === 1 ? 'result' : 'results'} for "${trimmedQuery}".`
                  : `Showing all ${publicItems.length} public pages, ${pricingItems.length} pricing links, ${keyTools.length} key tools, ${secondaryTools.length} additional tools, and ${CRAWLER_FEEDS.length} crawler feeds.`}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Sitemap Directory */}
      <section className="pb-14 sm:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        {hasQuery && totalMatches === 0 ? (
          <div className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] px-6 py-12 sm:px-12 sm:py-16 text-center space-y-4 max-w-2xl mx-auto">
            <Search
              className="w-8 h-8 text-[var(--rc-ink-dim)] mx-auto"
              aria-hidden="true"
            />
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--rc-ink-primary)]">
              No matching pages found
            </h2>
            <p className="text-base text-[var(--rc-ink-muted)] max-w-md mx-auto">
              Nothing in the directory matched &ldquo;{trimmedQuery}&rdquo;. Try a shorter word such as calendar, margin, pricing, or buyer.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={clearSearch}
                className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
              >
                Clear search
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left Column: Public Pages & Plans/Pricing */}
            {showLeftColumn && (
              <div
                className={`space-y-6 lg:space-y-8 ${
                  showRightColumn ? 'lg:col-span-5' : 'lg:col-span-12'
                }`}
              >
                {filteredPublic.length > 0 && (
                  <article className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 border-t-[#3b1d8f] p-6 sm:p-8 space-y-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[var(--rc-ink-primary)] leading-snug">
                        Public pages
                      </h2>
                      <span className="text-sm font-bold text-[var(--rc-ink-dim)] tabular-nums shrink-0">
                        {filteredPublic.length} {filteredPublic.length === 1 ? 'page' : 'pages'}
                      </span>
                    </div>

                    <ul className="divide-y divide-[var(--rc-border-subtle)]">
                      {filteredPublic.map((item) => {
                        const isCurrent = item.key === 'sitemap';
                        return (
                          <li key={item.key} className="py-4 first:pt-1 last:pb-0">
                            <a
                              href={item.entry.path}
                              aria-current={isCurrent ? 'page' : undefined}
                              onClick={(e) => handleRouteEntryClick(e, item.entry)}
                              className="group block space-y-1 rounded-lg"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <span className="font-display text-lg sm:text-[19px] font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors leading-snug">
                                  {item.entry.label}
                                </span>
                                <ArrowRight
                                  className="w-4 h-4 text-[var(--rc-ink-dim)] group-hover:text-[var(--rc-accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0 mt-1.5"
                                  aria-hidden="true"
                                />
                              </div>
                              <p className="font-mono text-xs text-[var(--rc-ink-dim)]">
                                {item.entry.path}
                                {isCurrent ? ' · Current page' : ''}
                              </p>
                              <p className="text-[15px] leading-relaxed text-[var(--rc-ink-muted)] pt-0.5">
                                {item.entry.description}
                              </p>
                            </a>

                            {item.homeShortcuts && item.homeShortcuts.length > 0 && (
                              <div
                                aria-label="Home page sections"
                                className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 text-sm font-bold text-[var(--rc-accent-primary)]"
                              >
                                {item.homeShortcuts.map((shortcut) => (
                                  <a
                                    key={shortcut.id}
                                    href={shortcut.href}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      onNavigateHomeSection(shortcut.id);
                                    }}
                                    className="hover:text-[var(--rc-accent-primary-hover)] underline underline-offset-4 decoration-[var(--rc-border)] hover:decoration-current transition-colors rounded"
                                  >
                                    {shortcut.label}
                                  </a>
                                ))}
                              </div>
                            )}

                            {item.audienceShortcuts && item.audienceShortcuts.length > 0 && (
                              <div
                                aria-label="Audience guides"
                                className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 text-sm font-bold text-[var(--rc-accent-primary)]"
                              >
                                {item.audienceShortcuts.map((shortcut) => (
                                  <a
                                    key={shortcut.id}
                                    href={shortcut.href}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      onNavigateWhoItsFor(shortcut.id);
                                    }}
                                    className="hover:text-[var(--rc-accent-primary-hover)] underline underline-offset-4 decoration-[var(--rc-border)] hover:decoration-current transition-colors rounded"
                                  >
                                    {shortcut.label}
                                  </a>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                )}

                {filteredPricing.length > 0 && (
                  <article className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 border-t-[#d4a017] p-6 sm:p-8 space-y-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[var(--rc-ink-primary)] leading-snug">
                        Plans &amp; pricing
                      </h2>
                      <span className="text-sm font-bold text-[var(--rc-ink-dim)] tabular-nums shrink-0">
                        {filteredPricing.length} {filteredPricing.length === 1 ? 'link' : 'links'}
                      </span>
                    </div>

                    <ul className="divide-y divide-[var(--rc-border-subtle)]">
                      {filteredPricing.map((item) => (
                        <li key={item.id} className="py-4 first:pt-1 last:pb-0">
                          <a
                            href={item.path}
                            onClick={(e) => handlePricingClick(e, item)}
                            className="group block space-y-1 rounded-lg"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span className="font-display text-lg sm:text-[19px] font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors leading-snug">
                                {item.label}
                              </span>
                              <ArrowRight
                                className="w-4 h-4 text-[var(--rc-ink-dim)] group-hover:text-[var(--rc-accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0 mt-1.5"
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-xs text-[var(--rc-ink-dim)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono">{item.path}</span>
                              {item.note && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold">{item.note}</span>
                                </>
                              )}
                            </p>
                            <p className="text-[15px] leading-relaxed text-[var(--rc-ink-muted)] pt-0.5">
                              {item.description}
                            </p>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
              </div>
            )}

            {/* Right Column: Key Planning Tools & Secondary / Crawler Feeds */}
            {showRightColumn && (
              <div
                className={`space-y-6 lg:space-y-8 ${
                  showLeftColumn ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
                {filteredKeyTools.length > 0 && (
                  <article className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 border-t-[#149b63] p-6 sm:p-8 space-y-4">
                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-4">
                        <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[var(--rc-ink-primary)] leading-snug">
                          Key planning tools
                        </h2>
                        <span className="text-sm font-bold text-[var(--rc-ink-dim)] tabular-nums shrink-0">
                          {filteredKeyTools.length} {filteredKeyTools.length === 1 ? 'tool' : 'tools'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[var(--rc-ink-dim)]">
                        {isAuthenticated
                          ? 'Included in XML sitemap · Opens directly in your workspace'
                          : 'Included in XML sitemap · Free sign-in required'}
                      </p>
                    </div>

                    <ul className="divide-y divide-[var(--rc-border-subtle)]">
                      {filteredKeyTools.map((entry) => (
                        <li key={entry.key} className="py-4 first:pt-1 last:pb-0">
                          <a
                            href={entry.path}
                            onClick={(e) => handleRouteEntryClick(e, entry)}
                            className="group block space-y-1 rounded-lg"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span className="font-display text-lg sm:text-[19px] font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors leading-snug">
                                {entry.label}
                              </span>
                              <ArrowRight
                                className="w-4 h-4 text-[var(--rc-ink-dim)] group-hover:text-[var(--rc-accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0 mt-1.5"
                                aria-hidden="true"
                              />
                            </div>
                            <p className="font-mono text-xs text-[var(--rc-ink-dim)]">
                              {entry.path}
                            </p>
                            <p className="text-[15px] leading-relaxed text-[var(--rc-ink-muted)] pt-0.5">
                              {entry.description}
                            </p>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}

                {(filteredSecondary.length > 0 || filteredFeeds.length > 0) && (
                  <article className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] border-t-4 border-t-[#e0528a] p-6 sm:p-8 space-y-5">
                    <div className="space-y-1">
                      <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[var(--rc-ink-primary)] leading-snug">
                        More tools &amp; crawler feeds
                      </h2>
                      <p className="text-sm font-semibold text-[var(--rc-ink-dim)]">
                        Additional workspace modules remain live at their URLs, plus machine-readable index files.
                      </p>
                    </div>

                    {filteredSecondary.length > 0 && (
                      <div className="border-t border-[var(--rc-border-subtle)] pt-3">
                        <button
                          type="button"
                          aria-expanded={isSecondaryOpen}
                          aria-controls="sitemap-secondary-tools"
                          onClick={() => setSecondaryExpanded((prev) => !prev)}
                          className="w-full min-h-[48px] flex items-center justify-between gap-4 py-2 text-left rounded-lg cursor-pointer group"
                        >
                          <div className="space-y-0.5">
                            <span className="font-display text-lg font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors block leading-snug">
                              View remaining workspace tools
                            </span>
                            <span className="text-xs font-bold text-[var(--rc-ink-dim)] tabular-nums block">
                              {filteredSecondary.length}{' '}
                              {filteredSecondary.length === 1 ? 'module' : 'modules'} · Not in XML sitemap
                              {!isAuthenticated ? ' · Free sign-in required' : ''}
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-5 h-5 text-[var(--rc-ink-muted)] group-hover:text-[var(--rc-accent-primary)] transition-transform duration-200 shrink-0 ${
                              isSecondaryOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {isSecondaryOpen && (
                          <ul
                            id="sitemap-secondary-tools"
                            className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-4 pb-2 border-t border-[var(--rc-border-subtle)] mt-2"
                          >
                            {filteredSecondary.map((entry) => (
                              <li key={entry.key}>
                                <a
                                  href={entry.path}
                                  onClick={(e) => handleRouteEntryClick(e, entry)}
                                  className="group block space-y-1 rounded-lg"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="font-display text-base sm:text-[17px] font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors leading-snug">
                                      {entry.label}
                                    </span>
                                    <ArrowRight
                                      className="w-4 h-4 text-[var(--rc-ink-dim)] group-hover:text-[var(--rc-accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
                                      aria-hidden="true"
                                    />
                                  </div>
                                  <p className="font-mono text-xs text-[var(--rc-ink-dim)]">
                                    {entry.path}
                                  </p>
                                  <p className="text-sm leading-relaxed text-[var(--rc-ink-muted)]">
                                    {entry.description}
                                  </p>
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {filteredFeeds.length > 0 && (
                      <div className="border-t border-[var(--rc-border-subtle)] pt-4 space-y-2">
                        <h3 className="font-display text-lg font-semibold text-[var(--rc-ink-primary)]">
                          XML sitemap &amp; crawler feeds
                        </h3>
                        <ul className="divide-y divide-[var(--rc-border-subtle)]">
                          {filteredFeeds.map((feed) => (
                            <li key={feed.path} className="py-3.5 first:pt-1 last:pb-0">
                              <a
                                href={feed.path}
                                className="group block space-y-0.5 rounded-lg"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                    <span className="font-display text-base sm:text-[17px] font-semibold text-[var(--rc-ink-primary)] group-hover:text-[var(--rc-accent-primary)] transition-colors">
                                      {feed.label}
                                    </span>
                                    <span className="font-mono text-xs text-[var(--rc-ink-dim)]">
                                      {feed.path}
                                    </span>
                                  </div>
                                  <ArrowUpRight
                                    className="w-4 h-4 text-[var(--rc-ink-dim)] group-hover:text-[var(--rc-accent-primary)] transition-colors shrink-0"
                                    aria-hidden="true"
                                  />
                                </div>
                                <p className="text-sm leading-relaxed text-[var(--rc-ink-muted)]">
                                  {feed.description}
                                </p>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quiet Bottom Action Strip */}
      <section className="pb-20 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] px-6 py-7 sm:px-10 sm:py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--rc-ink-primary)] leading-snug">
              {isAuthenticated ? 'Return to your workspace' : 'Ready to plan your next sale?'}
            </h2>
            <p className="text-base text-[var(--rc-ink-muted)]">
              {isAuthenticated
                ? 'Jump straight back into your saved range, calendar, and reports.'
                : 'Start free with one product and a preview of the 52-week calendar. No card needed.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleStart}
              className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white"
            >
              <span>{isAuthenticated ? 'Open app' : 'Start free'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateTab('overview');
              }}
              className="rc-btn-pill border border-[var(--rc-border)] bg-[var(--rc-canvas)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)]"
            >
              Back to home
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
