import React from 'react';
import { AppTab, ThemeMode } from '../types';
import { Palette } from 'lucide-react';
import { RangeCraftLogo } from './RangeCraftLogo';

interface FooterProps {
  currentTheme: ThemeMode;
  activeTab?: AppTab;
  isAuthenticated?: boolean;
  onNavigateTab: (tab: AppTab) => void;
  onNavigateHomeSection?: (sectionId: string) => void;
  onOpenPricingModal: () => void;
  onOpenUploadModal?: () => void;
  onOpenAboutModal?: () => void;
  onOpenThemeModal: () => void;
  onOpenAuthModal: () => void;
  onOpenAiOptimizer?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  activeTab,
  isAuthenticated = false,
  onNavigateTab,
  onNavigateHomeSection,
  onOpenPricingModal,
  onOpenThemeModal,
  onOpenAuthModal,
}) => {
  const isPublicPage = !activeTab || activeTab === 'overview' || activeTab === 'who-its-for' || activeTab === 'about' || activeTab === 'resources' || activeTab === 'sitemap' || activeTab === 'contact' || activeTab === 'terms' || activeTab === 'privacy' || activeTab === 'copyright';

  const handleSectionLink = (sectionId: string) => {
    if (isAuthenticated && sectionId === 'pricing') {
      onOpenPricingModal();
      return;
    }
    if (onNavigateHomeSection) {
      onNavigateHomeSection(sectionId);
      return;
    }
    onNavigateTab('overview');
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  const publicLinks: Array<
    | { label: string; kind: 'section'; sectionId: string; href: string }
    | { label: string; kind: 'tab'; tab: AppTab; href: string }
  > = [
    { label: 'Home', kind: 'tab', tab: 'overview', href: '/' },
    { label: 'Solutions', kind: 'section', sectionId: 'solutions', href: '/#solutions' },
    { label: "Who it's for", kind: 'tab', tab: 'who-its-for', href: '/who-its-for' },
    { label: 'Resources', kind: 'tab', tab: 'resources', href: '/resources' },
    { label: 'About', kind: 'tab', tab: 'about', href: '/about' },
    { label: 'Contact', kind: 'tab', tab: 'contact', href: '/contact' },
    { label: 'Pricing', kind: 'section', sectionId: 'pricing', href: '/#pricing' },
    { label: 'Sitemap', kind: 'tab', tab: 'sitemap', href: '/sitemap' },
  ];

  const workspaceLinks: { label: string; tab: AppTab }[] = [
    { label: 'Dashboard', tab: 'dashboard' },
    { label: 'Products', tab: 'catalog' },
    { label: 'Calendar', tab: 'calendar' },
    { label: 'Rules', tab: 'clashes' },
    { label: 'Insights', tab: 'commercial-insights' },
    { label: 'Waterfall', tab: 'analytics' },
    { label: 'Wholesale', tab: 'wholesale' },
    { label: 'CRM', tab: 'crm' },
    { label: 'Billing', tab: 'billing' },
  ];

  return (
    <footer
      id="global-website-footer"
      className={`rc-dark-surface bg-[var(--rc-dark-band)] text-white border-t border-white/10 print:hidden ${
        isAuthenticated && !isPublicPage ? 'pb-24 md:pb-12' : 'pb-12'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 space-y-8">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <a
              href={isAuthenticated ? '/dashboard' : '/'}
              onClick={(e) => {
                e.preventDefault();
                onNavigateTab(isAuthenticated ? 'dashboard' : 'overview');
              }}
              className="inline-flex items-center rounded-lg"
              aria-label="RangeCraft Home"
            >
              <RangeCraftLogo variant="spoke" size="md" themeVariant="white" showSubtitle={false} />
            </a>
            <p className="text-base text-[#d9ccff] leading-relaxed">
              Promotion calendar and per-unit margin planner for Australian brands, wholesalers and online sellers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              id="footer-cta-get-started"
              type="button"
              onClick={() => (isAuthenticated ? onNavigateTab('dashboard') : onOpenAuthModal())}
              className="rc-btn-pill bg-white text-[#1d1440] hover:bg-[#efe9ff]"
            >
              {isAuthenticated ? 'Open app' : 'Start free'}
            </button>
          </div>
        </div>

        <nav
          aria-label="Footer navigation"
          className="pt-6 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-3 text-base font-bold"
        >
          {publicLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              onClick={(e) => {
                e.preventDefault();
                if (link.kind === 'tab') {
                  onNavigateTab(link.tab);
                } else {
                  handleSectionLink(link.sectionId);
                }
              }}
              className="text-white/90 hover:text-[#ffe58a] transition-colors py-1 rounded-md"
            >
              {link.label}
            </a>
          ))}

          <button
            type="button"
            onClick={() => (isAuthenticated ? onNavigateTab('dashboard') : onOpenAuthModal())}
            className="text-white/90 hover:text-[#ffe58a] transition-colors cursor-pointer py-1 rounded-md"
          >
            {isAuthenticated ? 'Open app' : 'Sign in'}
          </button>

          <button
            type="button"
            onClick={onOpenThemeModal}
            className="text-white/85 hover:text-[#ffe58a] transition-colors inline-flex items-center gap-1.5 cursor-pointer py-1 rounded-md"
          >
            <Palette className="w-4 h-4 text-[#ffe58a]" />
            <span>Theme</span>
          </button>
        </nav>

        {isAuthenticated && (
          <nav
            aria-label="Workspace shortcuts"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-white/75"
          >
            {workspaceLinks.map((link) => (
              <button
                key={link.tab}
                type="button"
                onClick={() => onNavigateTab(link.tab)}
                className="hover:text-white transition-colors cursor-pointer py-0.5 rounded"
              >
                {link.label}
              </button>
            ))}
          </nav>
        )}

        <div className="pt-6 border-t border-white/15 space-y-3 text-sm text-[#d9ccff]/90">
          <p className="max-w-3xl leading-relaxed">
            RangeCraft cannot promise sales results. Estimates and Custom Rules support internal planning review only and are not legal or financial advice. Built in Melbourne, Australia. Prices include GST and carry Australian Consumer Law guarantees.
          </p>
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-white/75">
            <div>© 2026 RangeCraft B2B Commercial Trade Platform · Melbourne, Australia. All rights reserved.</div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateTab('terms');
                }}
                className="hover:text-white transition-colors rounded underline underline-offset-4 decoration-white/30 hover:decoration-white"
              >
                Terms &amp; Conditions
              </a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateTab('privacy');
                }}
                className="hover:text-white transition-colors rounded underline underline-offset-4 decoration-white/30 hover:decoration-white"
              >
                Privacy Policy
              </a>
              <a
                href="/copyright"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateTab('copyright');
                }}
                className="hover:text-white transition-colors rounded underline underline-offset-4 decoration-white/30 hover:decoration-white"
              >
                Copyright Notice
              </a>
              <a
                href="/contact"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateTab('contact');
                }}
                className="hover:text-white transition-colors rounded underline underline-offset-4 decoration-white/30 hover:decoration-white"
              >
                Contact us
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
