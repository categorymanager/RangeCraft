import React, { useEffect } from 'react';
import {
  ArrowRight,
  Copyright,
  FileText,
  Mail,
  Printer,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import type { AppTab } from '../types';

export type LegalDocKey = 'terms' | 'privacy' | 'copyright';

interface LegalSectionBlock {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  callout?: {
    label: string;
    body: string;
  };
}

interface LegalDocumentSpec {
  key: LegalDocKey;
  path: string;
  tabLabel: string;
  title: string;
  subtitle: string;
  summary: string;
  lastUpdated: string;
  jurisdiction: string;
  sections: LegalSectionBlock[];
}

const ENTITY_NAME = 'RangeCraft B2B Commercial Trade Platform';
const ENTITY_LOCATION = 'Melbourne, Victoria, Australia';
const EFFECTIVE_DATE = '28 December 2026';

const LEGAL_DOCUMENTS: Record<LegalDocKey, LegalDocumentSpec> = {
  terms: {
    key: 'terms',
    path: '/terms',
    tabLabel: 'Terms & Conditions',
    title: 'Terms & Conditions',
    subtitle: 'Commercial licence, Australian Consumer Law guarantees, PayPal billing & disclaimers',
    summary:
      'These Terms & Conditions govern your access to and use of the RangeCraft web platform, promotional planning tools, calculators, exports, and commercial services operated by RangeCraft B2B Commercial Trade Platform in Melbourne, Australia.',
    lastUpdated: EFFECTIVE_DATE,
    jurisdiction: 'Victoria, Australia',
    sections: [
      {
        id: 'terms-operator',
        number: '01',
        title: 'Operator Identity, Entity Status & Governing Law',
        paragraphs: [
          `RangeCraft is operated by ${ENTITY_NAME}, based in ${ENTITY_LOCATION}. References to "RangeCraft", "we", "us", or "our" mean ${ENTITY_NAME}.`,
          'These Terms are governed by and construed in accordance with the laws in force in the State of Victoria, Australia, and applicable Commonwealth of Australia legislation. Both parties submit to the non-exclusive jurisdiction of the courts of Victoria.',
          'Business registration notice: Formal ABN/ACN details are maintained for Australian tax invoicing and are available upon request via the Contact page prior to enterprise procurement or supplier vendor onboarding.',
        ],
      },
      {
        id: 'terms-licence',
        number: '02',
        title: 'Platform Scope & Commercial Licence',
        paragraphs: [
          'Subject to your compliance with these Terms and any active subscription or single-export purchase, RangeCraft grants you a non-exclusive, non-transferable, revocable licence to use the workspace for internal retail, wholesale, FMCG, and e-commerce promotional planning.',
          'You may generate, export, and share Excel trade calendars, PDF buyer Joint Business Plan (JBP) dossiers, and Australian Purchase Orders with your team, suppliers, distributors, and retail buyers for legitimate commercial workflows.',
        ],
        bullets: [
          'Free tier accounts cover 1 active SKU and a preview of the 52-week planning workspace.',
          'Paid subscriptions (Starter A$59/mo, Growth A$149/mo with a 14-day free trial, and Enterprise A$499/mo) and once-off exports or onboarding services unlock expanded SKU limits, AI scenario runs, and full-year deliverables.',
          'Account credentials are for your organisation and must not be shared across unrelated third-party businesses outside your plan allowance.',
        ],
      },
      {
        id: 'terms-disclaimers',
        number: '03',
        title: 'Financial Estimates, Sample Data & Non-Legal-Advice Disclaimer',
        paragraphs: [
          'RangeCraft provides analytical modelling tools designed around Australian retail and wholesale conventions—including 1/11th AUD GST calculations, net margin waterfalls, breakeven unit lift curves, inventory cover alerts, and configurable promotional hiatus guardrails.',
          'All forecasts, volume lift projections, scan rebate totals, and illustrative sample datasets are estimates only. RangeCraft cannot promise or guarantee retail buyer acceptance, sell-through volume, revenue lift, or commercial profit.',
        ],
        callout: {
          label: 'Important non-legal and non-regulatory advice notice',
          body: 'Custom Rules, hiatus spacing warnings (such as 4-week gaps), and two-price prompts flag items strictly according to rules you configure for internal team review. RangeCraft does not provide legal, regulatory, ACCC, tax, accounting, or financial advice. Always verify final figures, inventory counts, and Australian Consumer Law obligations with qualified advisers before launching campaigns.',
        },
      },
      {
        id: 'terms-pricing-paypal',
        number: '04',
        title: 'Pricing, Australian GST & PayPal Checkout',
        paragraphs: [
          'All advertised subscription tiers, once-off report unlocks (A$19), AI scenario credit packs (A$29), and done-for-you onboarding/audit services (A$299–A$899) are billed in Australian Dollars (AUD) and are inclusive of 10% Australian Goods and Services Tax (GST) where applicable.',
          'Payments are processed securely through PayPal (including PayPal balance and eligible debit/credit cards supported by PayPal). RangeCraft does not directly store your raw credit card number on platform servers. Upon verified capture, a downloadable AUD GST receipt summary is generated inside your Billing view.',
        ],
        bullets: [
          'Monthly subscriptions renew automatically each billing cycle until cancelled before the next renewal date.',
          'Once-off single-export unlocks, AI credit top-ups, and commercial services are charged once at checkout.',
          'Done-for-you CSV onboarding or schedule audit services depend on timely receipt of accurate source files from your team.',
        ],
      },
      {
        id: 'terms-acl-refunds',
        number: '05',
        title: 'Australian Consumer Law (ACL) & Refund Policy',
        paragraphs: [
          'Nothing in these Terms excludes, restricts, or modifies any consumer guarantee, right, or remedy conferred on you by the Australian Consumer Law (Schedule 2 of the Competition and Consumer Act 2010 (Cth)) or any other applicable Australian law that cannot lawfully be excluded.',
          'Where you acquire services or digital deliverables as a consumer under the ACL, our services come with statutory guarantees that they will be provided with due care and skill and be fit for their disclosed purpose.',
        ],
        bullets: [
          'Major technical or delivery failure: If an exported PDF/Excel file fails to generate, a verified PayPal charge fails to unlock your purchased entitlement, or a digital service suffers a major failure, you are entitled to an immediate fix, replacement delivery, or full refund.',
          'Duplicate or accidental charges: Verified duplicate PayPal transactions reported promptly via our Contact page will be refunded in full to the original payment method.',
          'Change of mind & cancellations: Monthly plans can be cancelled at any time to prevent future billing. Except where required by the ACL or agreed in writing, partial-month fees or completed custom data setup services are non-refundable once delivered.',
        ],
      },
      {
        id: 'terms-acceptable-use',
        number: '06',
        title: 'Acceptable Use, Accuracy of Inputs & Service Changes',
        paragraphs: [
          'You are solely responsible for the accuracy of SKU costs, recommended retail prices, supplier ABNs, payment terms, and order quantities you enter into RangeCraft—including any Purchase Orders generated using Store Scan & PO Builder.',
          'You must not attempt to reverse-engineer, scrape, overload, bypass entitlement checks, probe security controls, or upload unlawful or infringing material into the platform.',
          'We may update platform features, pricing for future billing cycles, or these Terms from time to time. Material changes will be posted on this page with an updated effective date.',
        ],
      },
      {
        id: 'terms-liability',
        number: '07',
        title: 'Limitation of Liability',
        paragraphs: [
          'To the maximum extent permitted by law and subject always to your non-excludable rights under the Australian Consumer Law, RangeCraft excludes liability for indirect or consequential loss, lost profits, missed retailer promotional slots, stockouts, or trading margin shortfalls resulting from reliance on unverified estimates or user-entered inputs.',
          'Where liability cannot be excluded under the ACL for non-PDH (non-personal, domestic, or household) business services, RangeCraft’s liability is limited, at our election, to re-supplying the relevant digital service or paying the cost of having the service supplied again.',
        ],
      },
    ],
  },
  privacy: {
    key: 'privacy',
    path: '/privacy',
    tabLabel: 'Privacy Policy',
    title: 'Privacy Policy',
    subtitle: 'Privacy Act 1988 (Cth), Australian Privacy Principles, analytics & commercial confidentiality',
    summary:
      'RangeCraft B2B Commercial Trade Platform handles personal and commercial data in accordance with the Privacy Act 1988 (Cth) and the Australian Privacy Principles (APPs). We keep your SKU margins, trade spend, and buyer plans private to your workspace.',
    lastUpdated: EFFECTIVE_DATE,
    jurisdiction: 'Commonwealth of Australia (Privacy Act 1988)',
    sections: [
      {
        id: 'privacy-scope',
        number: '01',
        title: 'Australian Privacy Principles (APPs) Commitment',
        paragraphs: [
          `${ENTITY_NAME} (${ENTITY_LOCATION}) respects your privacy and complies with the Privacy Act 1988 (Cth) and the 13 Australian Privacy Principles (APPs) in relation to personal information we collect through our website, workspace, checkout, and contact channels.`,
          'Where you provide business-only commercial data (such as product SKUs, unit COGS, or promotional calendars), we also treat that commercial information as strictly confidential workspace data.',
        ],
      },
      {
        id: 'privacy-collection',
        number: '02',
        title: 'What Information We Collect & Why',
        paragraphs: [
          'We only collect information reasonably necessary to operate your RangeCraft account, deliver planning and PO features, verify payments, and respond to your support requests.',
        ],
        bullets: [
          'Account & authentication details: Name, work email address, and authentication identifiers (via Google Sign-In or Email/Password through Firebase Authentication).',
          'Commercial workspace records: SKU catalogues, pricing, rebates, 52-week calendars, CRM partner notes, wholesale carton orders, and purchase order drafts you choose to create or import.',
          'Billing & PayPal transaction metadata: Billing company/ABN fields you supply, selected plan/service, PayPal order/capture IDs, and AUD GST receipt records.',
          'Contact & support threads: Name, email, optional company name, enquiry topic, and message history submitted via our /contact form (viewable only by you when signed in and authorised RangeCraft administrators).',
          'Store Scan camera & photo inputs: Barcode scans or front-of-pack product photos you submit in Store Scan & PO Builder are processed strictly to identify the product and populate your draft order.',
        ],
      },
      {
        id: 'privacy-confidentiality',
        number: '03',
        title: 'Zero Data Sale & Commercial Workspace Isolation',
        paragraphs: [
          'RangeCraft never sells, rents, trades, or brokers your personal contact details, unit costs, wholesale prices, scan rebates, or retail buyer negotiation plans to competitors, data brokers, or advertising networks.',
          'Signed-out visitors start with a zero-retained-data experience, and signed-in workspaces are isolated per authenticated user account with server-side entitlement verification.',
        ],
      },
      {
        id: 'privacy-cookies-analytics',
        number: '04',
        title: 'Cookies, Local Storage, Google Analytics 4 & Microsoft Clarity',
        paragraphs: [
          'RangeCraft uses essential browser storage alongside third-party web analytics strictly to keep the app working reliably and understand where users encounter friction.',
        ],
        bullets: [
          'Essential browser storage (localStorage & sessionStorage): Stores your Light/Dark theme preference, active currency display, and temporary signed-in workspace cache (which is purged upon sign-out).',
          'Google Analytics 4 (Measurement ID G-VBHXZT3CNY): Collects aggregated page-view, funnel, and feature usage events to help improve RangeCraft performance and onboarding.',
          'Microsoft Clarity (Project ID zrqxyj67gu): Records privacy-filtered interaction diagnostics (such as scroll depth and dead clicks) to fix layout or usability issues.',
          'Your controls: You can block cookies or clear local storage via your browser settings, use Google Analytics opt-out tools, or enable Do Not Track / privacy extensions at any time. Essential workspace login may require session cookies/storage.',
        ],
      },
      {
        id: 'privacy-security-overseas',
        number: '05',
        title: 'Security, Third-Party Processors & APP 8 Disclosure',
        paragraphs: [
          'We protect stored data using HTTPS/TLS encryption in transit, authenticated access rules, and scoped server-side endpoints. However, no internet transmission is completely immune from risk, so please protect your account password.',
          'To deliver cloud authentication, database storage, PayPal AUD checkout, AI scenario generation, and analytics, trusted service providers (including Google Cloud / Firebase, PayPal, and Microsoft) may process data on infrastructure located in Australia or overseas jurisdictions such as the United States or Asia-Pacific regions.',
        ],
      },
      {
        id: 'privacy-rights',
        number: '06',
        title: 'Access, Correction, Deletion & Privacy Complaints (OAIC)',
        paragraphs: [
          'Under APP 12 and APP 13, you may request access to personal information we hold about you or ask us to correct inaccurate details. You can also edit workspace records directly inside your account or submit an account/data deletion request through our /contact page.',
          'If you have a privacy concern or complaint, please contact us via /contact first so we can investigate and respond within a reasonable timeframe (typically within 1–5 business days, and no later than 30 days for formal privacy requests).',
          'If you are not satisfied with our response, you may contact the Office of the Australian Information Commissioner (OAIC) at oaic.gov.au.',
        ],
      },
    ],
  },
  copyright: {
    key: 'copyright',
    path: '/copyright',
    tabLabel: 'Copyright Notice',
    title: 'Australian Copyright & IP Notice',
    subtitle: 'Copyright Act 1968 (Cth), platform intellectual property & customer ownership of exports',
    summary:
      'Notice of copyright ownership under the Copyright Act 1968 (Cth) for the RangeCraft platform, calculation methodologies, visual design, and the clear boundary between RangeCraft software IP and your own business data.',
    lastUpdated: EFFECTIVE_DATE,
    jurisdiction: 'Commonwealth of Australia (Copyright Act 1968)',
    sections: [
      {
        id: 'copyright-notice',
        number: '01',
        title: 'Copyright Ownership Statement',
        paragraphs: [
          `© 2026 ${ENTITY_NAME} · ${ENTITY_LOCATION}. All rights reserved.`,
          'All software source code, user interface layouts, promotional calendar logic, clash-detection algorithms, trade spend waterfall engines, copywriting, graphics, icons, and documentation published on RangeCraft are protected as original works under the Copyright Act 1968 (Cth) and international copyright conventions.',
        ],
      },
      {
        id: 'copyright-customer-data',
        number: '02',
        title: 'Your Ownership of SKU Data & Business Inputs',
        paragraphs: [
          'You retain 100% ownership and copyright in all original product catalogues, brand names, logos, pricing tables, notes, and commercial inputs you upload or enter into RangeCraft.',
          'RangeCraft claims no ownership over your commercial data and only processes it to render your workspace, run requested calculations, and generate your chosen exports.',
        ],
      },
      {
        id: 'copyright-permitted-exports',
        number: '03',
        title: 'Permitted Use of Exported Plans, JBP Decks & Purchase Orders',
        paragraphs: [
          'When you export a 52-week Excel planner (.xlsx), CSV file, Executive Joint Business Plan PDF memo, or Australian Purchase Order from RangeCraft, we grant you a perpetual, royalty-free licence to distribute, print, and adapt those exported business documents internally and with your retail buyers, wholesalers, or suppliers.',
        ],
        bullets: [
          'Allowed: Presenting JBP PDFs to supermarket/wholesale buyers, emailing POs to suppliers, and importing exported CSV/Excel plans into your ERP or accounting tools.',
          'Not allowed: Reselling RangeCraft templates, calculators, or automated software outputs as a competing SaaS product, automated API service, or paid template pack without written consent.',
        ],
      },
      {
        id: 'copyright-trademarks-restrictions',
        number: '04',
        title: 'Trademarks, Scraping & Fair Dealing Boundaries',
        paragraphs: [
          'The RangeCraft name, spoke logo mark, and product suite identifiers belong to RangeCraft B2B Commercial Trade Platform. Any third-party retail event names or industry terms referenced for Australian seasonal calendar alignment remain the descriptive terms or property of their respective owners.',
          'Except as permitted by fair dealing provisions under the Copyright Act 1968 (Cth) or mandatory statutory exceptions under Australian law, you must not copy, mirror, frame, scrape, decompile, or redistribute substantial parts of the RangeCraft application.',
        ],
      },
      {
        id: 'copyright-enquiries',
        number: '05',
        title: 'Permissions & Copyright / IP Enquiries',
        paragraphs: [
          'If you wish to request permission for educational, media, or partnership reuse—or if you believe any material accessible through RangeCraft infringes your copyright or intellectual property rights—please submit full particulars through our Contact page (/contact).',
          'Please include your name, contact email, a description of the copyrighted work, the exact URL or screen location, and your ownership authority so our Melbourne team can review promptly.',
        ],
      },
    ],
  },
};

interface LegalPageViewProps {
  activeSection: LegalDocKey;
  isAuthenticated: boolean;
  onNavigateTab: (tab: AppTab) => void;
  onOpenAuthModal: () => void;
}

export const LegalPageView: React.FC<LegalPageViewProps> = ({
  activeSection,
  isAuthenticated,
  onNavigateTab,
  onOpenAuthModal,
}) => {
  const doc = LEGAL_DOCUMENTS[activeSection];

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeSection]);

  const tabs: Array<{ key: LegalDocKey; label: string; href: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'terms', label: 'Terms & Conditions', href: '/terms', icon: Scale },
    { key: 'privacy', label: 'Privacy Policy', href: '/privacy', icon: ShieldCheck },
    { key: 'copyright', label: 'Copyright Notice', href: '/copyright', icon: Copyright },
  ];

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="rc-public-page w-full min-h-screen transition-colors duration-200">
      {/* Header & Document Switcher */}
      <section className="pt-10 sm:pt-14 pb-8 sm:pb-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="space-y-6">
          <nav
            aria-label="Breadcrumb"
            className="no-print flex flex-wrap items-center gap-2 text-sm font-bold text-[var(--rc-ink-muted)]"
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
              {doc.tabLabel}
            </span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <h1 className="rc-public-hero-title text-[var(--rc-ink-primary)]">
                {doc.title}
              </h1>
              <p className="rc-public-lead text-[var(--rc-ink-muted)]">
                {doc.subtitle}
              </p>
              <p className="text-sm font-semibold text-[var(--rc-ink-dim)] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>{ENTITY_NAME}</span>
                <span aria-hidden="true">·</span>
                <span>{ENTITY_LOCATION}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Effective {doc.lastUpdated}</span>
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                className="rc-btn-pill border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-sm"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Print or save PDF</span>
              </button>
              <a
                href="/contact"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateTab('contact');
                }}
                className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm"
              >
                <Mail className="w-4 h-4" aria-hidden="true" />
                <span>Legal enquiry</span>
              </a>
            </div>
          </div>

          {/* Segmented Legal Document Switcher */}
          <div
            role="navigation"
            aria-label="Australian legal documents"
            className="no-print inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--rc-surface)] border border-[var(--rc-border)]"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.key === activeSection;
              return (
                <a
                  key={tab.key}
                  href={tab.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateTab(tab.key);
                  }}
                  className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[var(--rc-accent-primary)] text-white'
                      : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Content Split: Sticky TOC & Entity Summary + Editorial Legal Document */}
      <section className="pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Rail: Quick Section Outline & Australian Entity Info */}
          <aside className="no-print lg:col-span-4 lg:sticky lg:top-24 space-y-6">
            <div className="rounded-[24px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--rc-ink-primary)]">
                <FileText className="w-4 h-4 text-[var(--rc-accent-primary)]" aria-hidden="true" />
                <span>On this page</span>
              </div>
              <nav aria-label="Document sections" className="space-y-1">
                {doc.sections.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => scrollToSection(section.id)}
                    className="w-full text-left flex items-baseline gap-2.5 px-2.5 py-2 rounded-lg text-sm font-semibold text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)] hover:bg-[var(--rc-surface-hover)] transition-colors cursor-pointer"
                  >
                    <span className="font-mono text-xs text-[var(--rc-ink-dim)] tabular-nums shrink-0">
                      {section.number}
                    </span>
                    <span>{section.title}</span>
                  </button>
                ))}
              </nav>
            </div>

            <div className="rounded-[24px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 space-y-3 text-sm">
              <h2 className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                Australian Entity &amp; Contact
              </h2>
              <dl className="space-y-2 text-[var(--rc-ink-muted)]">
                <div>
                  <dt className="text-xs font-semibold text-[var(--rc-ink-dim)]">Operator</dt>
                  <dd className="font-semibold text-[var(--rc-ink-primary)]">{ENTITY_NAME}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[var(--rc-ink-dim)]">Location</dt>
                  <dd>{ENTITY_LOCATION}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[var(--rc-ink-dim)]">Governing Law</dt>
                  <dd>{doc.jurisdiction}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[var(--rc-ink-dim)]">ABN / Registration</dt>
                  <dd>Available upon request via Contact for B2B supplier onboarding</dd>
                </div>
              </dl>
              <div className="pt-2 border-t border-[var(--rc-border-subtle)]">
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateTab('contact');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--rc-accent-primary)] hover:text-[var(--rc-accent-primary-hover)]"
                >
                  <span>Send a privacy, refund, or IP enquiry</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </aside>

          {/* Right Column: Legal Prose Card */}
          <article className="lg:col-span-8 rounded-[26px] bg-[var(--rc-surface)] border border-[var(--rc-border)] p-6 sm:p-10 space-y-8">
            <div className="pb-6 border-b border-[var(--rc-border-subtle)] space-y-3 max-w-[72ch]">
              <p className="text-base sm:text-[17px] leading-relaxed text-[var(--rc-ink-primary)] font-medium">
                {doc.summary}
              </p>
              <p className="text-xs font-semibold text-[var(--rc-ink-dim)]">
                Document URL: <span className="font-mono">{doc.path}</span> · Last updated {doc.lastUpdated}
              </p>
            </div>

            <div className="divide-y divide-[var(--rc-border-subtle)] max-w-[72ch]">
              {doc.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="py-7 first:pt-0 last:pb-0 space-y-3.5 scroll-mt-24"
                >
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--rc-ink-primary)] leading-snug flex items-baseline gap-3">
                    <span className="font-mono text-sm text-[var(--rc-accent-primary)] tabular-nums shrink-0">
                      {section.number}.
                    </span>
                    <span>{section.title}</span>
                  </h2>

                  {section.paragraphs.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-[15px] sm:text-base leading-relaxed text-[var(--rc-ink-muted)]"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="space-y-2 pt-1 pl-5 list-disc text-[15px] sm:text-base leading-relaxed text-[var(--rc-ink-muted)]">
                      {section.bullets.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}

                  {section.callout && (
                    <div className="mt-3 rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] p-4 sm:p-5 space-y-1.5">
                      <p className="text-sm font-bold text-[var(--rc-ink-primary)]">
                        {section.callout.label}
                      </p>
                      <p className="text-sm leading-relaxed text-[var(--rc-ink-muted)]">
                        {section.callout.body}
                      </p>
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* Bottom Action Bar */}
            <div className="no-print pt-6 border-t border-[var(--rc-border-subtle)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[var(--rc-ink-primary)]">
                  Need clarification or formal vendor documentation?
                </p>
                <p className="text-sm text-[var(--rc-ink-muted)]">
                  Our Melbourne team replies within 1 business day (AEST/AEDT).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateTab('contact');
                  }}
                  className="rc-btn-pill border border-[var(--rc-border)] bg-[var(--rc-canvas)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-sm"
                >
                  Contact us
                </a>
                <button
                  type="button"
                  onClick={() => (isAuthenticated ? onNavigateTab('dashboard') : onOpenAuthModal())}
                  className="rc-btn-pill bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm"
                >
                  <span>{isAuthenticated ? 'Open workspace' : 'Start free'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
};
