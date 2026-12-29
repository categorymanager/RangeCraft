import type { AppTab, CheckoutPlanType } from '../types';
import {
  PROTECTED_VISIBILITY_ROUTES,
  type PublicVisibilityPayload,
} from './visibilityTypes';

export const DEFAULT_CANONICAL_ORIGIN = 'https://rangecraft.ai.studio';
export const OG_IMAGE_PATH = '/assets/og-rangecraft.jpg';

export type RouteKey = AppTab | 'checkout';

export interface RouteFaqItem {
  question: string;
  answer: string;
}

export type SitemapGroup = 'public' | 'pricing' | 'key-tool' | 'secondary';

export interface RouteSeoEntry {
  key: RouteKey;
  path: string;
  label: string;
  title: string;
  description: string;
  keywords: string[];
  aliases: string[];
  indexable: boolean;
  sitemapGroup?: SitemapGroup;
  sitemapPriority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  audienceTags: string[];
  howToName?: string;
  howToSteps?: string[];
  faqItems?: RouteFaqItem[];
}

export interface OfferCatalogEntry {
  id: string;
  name: string;
  priceAud: number;
  planType: CheckoutPlanType;
  billingCycle: 'monthly' | 'one_off';
  description: string;
  checkoutQuery: string;
}

export const AUD_COMMERCIAL_OFFERS: OfferCatalogEntry[] = [
  {
    id: 'pro_planner',
    name: 'Growth Plan (14-Day Free Trial, then Monthly)',
    priceAud: 149,
    planType: 'pro_subscription',
    billingCycle: 'monthly',
    description:
      'Up to 1,000 SKUs, full 52-week promotional calendar, 1-click clash reslotter, custom hiatus rules, PDF/Excel exports, and 150 monthly AI scenario runs.',
    checkoutQuery: '?plan=pro_planner',
  },
  {
    id: 'starter_plan',
    name: 'Starter Plan',
    priceAud: 59,
    planType: 'starter_subscription',
    billingCycle: 'monthly',
    description:
      'Up to 150 SKUs, interactive 52-week calendar, CSV/Excel exports, and 30 monthly AI scenario runs for growing retail brands.',
    checkoutQuery: '?plan=starter_plan',
  },
  {
    id: 'enterprise_tier',
    name: 'Enterprise Commercial Suite',
    priceAud: 499,
    planType: 'enterprise_subscription',
    billingCycle: 'monthly',
    description:
      'Unlimited SKUs, unlimited AI strategy runs, multi-brand team collaboration, and dedicated retail buyer governance.',
    checkoutQuery: '?plan=enterprise_tier',
  },
  {
    id: 'ai_topup_50',
    name: '50 AI Scenario Top-Up Credits',
    priceAud: 29,
    planType: 'ai_topup',
    billingCycle: 'one_off',
    description: 'One-off bundle of 50 extra AI promotional strategy and photo recognition runs.',
    checkoutQuery: '?type=ai_topup&exportId=ai_topup_50',
  },
  {
    id: 'single_export',
    name: 'Single Buyer-Ready Report Export',
    priceAud: 19,
    planType: 'single_export',
    billingCycle: 'one_off',
    description: 'Pay-per-export unlock for a full Excel trade planner or executive PDF deck.',
    checkoutQuery: '?type=single_export&exportId=excel_trade_planner',
  },
  {
    id: 'service_custom_import',
    name: 'Product Catalogue & Data Setup Service',
    priceAud: 299,
    planType: 'one_off_service',
    billingCycle: 'one_off',
    description: 'Same-day product catalogue formatting from Excel, POS, Shopify, or ERP into RangeCraft AU.',
    checkoutQuery: '?service=service_custom_import',
  },
  {
    id: 'service_accc_audit',
    name: 'Promotional Schedule & Rule Audit Service',
    priceAud: 450,
    planType: 'one_off_service',
    billingCycle: 'one_off',
    description: '24-hour commercial audit across all 52 weeks for hiatus spacing, category overlap, and submission readiness.',
    checkoutQuery: '?service=service_accc_audit',
  },
  {
    id: 'service_jbp_review',
    name: 'Retail Buyer Pitch & JBP Review Service',
    priceAud: 899,
    planType: 'one_off_service',
    billingCycle: 'one_off',
    description: '48-hour commercial review of margin waterfalls, co-op spend, and Joint Business Plan buyer slides.',
    checkoutQuery: '?service=service_jbp_review',
  },
];

export const ROUTE_SEO_REGISTRY: RouteSeoEntry[] = [
  {
    key: 'overview',
    path: '/',
    label: 'Home',
    title: 'RangeCraft | 52-Week Promotional Calendar & Margin Planner (AU)',
    description:
      'Promotion calendar and margin calculator for Australian FMCG brands, wholesalers and online sellers. Plan 52 weeks of sales and check what you keep per unit.',
    keywords: [
      '52 week promotional calendar Australia',
      'margin planner Australia',
      'Australian retail promotional planner',
      'FMCG promotion planning software',
      'per-unit margin calculator',
      'promo clash warnings',
      'wholesale trade spend planner',
    ],
    aliases: ['/overview', '/home', '/landing', '/welcome', '/index'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '1.0',
    changefreq: 'daily',
    audienceTags: [
      'Australian FMCG supplier brands',
      'Wholesalers and distributors',
      'Online sellers on Shopify and marketplaces',
      'Etsy sellers and small creators',
    ],
    faqItems: [
      {
        question: 'Do you guarantee sales results?',
        answer:
          'No. RangeCraft helps you plan and check your numbers using real retail buyer know-how. It cannot promise what a promotion will sell.',
      },
      {
        question: 'Are the costs exact?',
        answer:
          'Not always. Where RangeCraft cannot see every cost, it uses smart estimates and labels them as estimates. Check them against your own figures.',
      },
      {
        question: 'Can I start free?',
        answer:
          'Yes. The free plan covers one product and a preview of the 52-week calendar. No card is needed.',
      },
      {
        question: 'Can I import my product list?',
        answer:
          'Yes, from a CSV file. You can also book a product catalogue and data setup service, priced at $299 including GST.',
      },
      {
        question: 'Who can see my plan?',
        answer:
          'Only the people you share it with. You choose what to export and send.',
      },
    ],
  },
  {
    key: 'who-its-for',
    path: '/who-its-for',
    label: "Who it's for",
    title: 'Promotional Planning for FMCG Brands, Wholesalers & Shopify | RangeCraft',
    description:
      'See how RangeCraft helps Australian FMCG supplier brands, wholesalers, online sellers on Shopify and marketplaces, and small creators plan profitable sales.',
    keywords: [
      'promotional planning for FMCG brands',
      'wholesaler promotion calendar Australia',
      'Shopify sale margin planner',
      'small creator promotion planner',
    ],
    aliases: ['/who-it-is-for', '/for-brands', '/audiences'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    audienceTags: [
      'Supplier brands',
      'Wholesalers and distributors',
      'Online sellers (Shopify and marketplaces)',
      'Etsy sellers and small creators',
    ],
  },
  {
    key: 'about',
    path: '/about',
    label: 'About',
    title: 'About RangeCraft | Honest Retail Planning Software',
    description:
      'RangeCraft is promotion planning and margin software built in Australia for food, drink and grocery brands, wholesalers and online sellers.',
    keywords: [
      'about RangeCraft',
      'Australian retail planning software',
      'honest promotion margin tool',
      'grocery buyer calendar software',
    ],
    aliases: ['/about-us', '/company', '/values'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.85',
    changefreq: 'monthly',
    audienceTags: [
      'Australian FMCG brands',
      'Wholesalers and distributors',
      'Online sellers',
    ],
  },
  {
    key: 'sitemap',
    path: '/sitemap',
    label: 'Site map',
    title: 'Sitemap — All Pages & Tools | RangeCraft AU',
    description:
      'Browse all RangeCraft AU public pages, audience guides, key retail promotion planning tools, pricing routes, and the XML sitemap in one place.',
    keywords: [
      'RangeCraft sitemap',
      'RangeCraft pages',
      'Australian retail promo planner links',
      'HTML sitemap',
    ],
    aliases: ['/site-map', '/sitemap.html'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.6',
    changefreq: 'weekly',
    audienceTags: [
      'Visitors',
      'Australian FMCG brands',
      'Search engines',
    ],
  },
  {
    key: 'resources',
    path: '/resources',
    label: 'Resources & Guides',
    title: 'FMCG Promo Strategy & Net Margin Guides | RangeCraft AU',
    description:
      'Conversational Q&A guides on retail promotions, FMCG net margins, 52-week calendar planning, and discounting psychology for brands and online sellers.',
    keywords: [
      'FMCG promotion strategy guides',
      'net margin after retail rebates',
      '52 week promotional calendar advice',
      'discounting psychology e-commerce',
    ],
    aliases: ['/guides', '/blog', '/resources-hub', '/promotional-strategy'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    audienceTags: [
      'Australian FMCG supplier brands',
      'Wholesalers and distributors',
      'Online sellers on Shopify and marketplaces',
      'Etsy sellers and small creators',
    ],
    faqItems: [
      {
        question: 'Are 25% store-wide promos actually killing your repeat customer lifetime value?',
        answer: 'Constant discounting trains buyers to wait for markdowns. Smarter timing and bundle mechanics protect brand equity and repeat profit.',
      },
      {
        question: 'Why planning your 52-week promotional calendar in October prevents January cash flow crunches.',
        answer: 'Mapping 52 weeks in advance spots retail buyer lead times and inventory stock gaps before campaigns go live.',
      },
      {
        question: 'What is the hidden math of retail rebates and co-op spend?',
        answer: 'Unbudgeted rebates and co-op allowances eat directly into net operating profit beyond gross margin reductions.',
      },
    ],
  },
  {
    key: 'contact',
    path: '/contact',
    label: 'Contact',
    title: 'Contact RangeCraft AU | Support, Onboarding & Custom Pricing',
    description:
      'Send a message to the RangeCraft AU team in Melbourne about Enterprise pricing, CSV imports, promo planning support, or partnerships. We reply within 1 business day.',
    keywords: [
      'contact RangeCraft',
      'RangeCraft support',
      'retail promotional planner help Australia',
      'custom pricing FMCG software',
    ],
    aliases: ['/contact-us', '/support', '/help', '/enquire'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.85',
    changefreq: 'monthly',
    audienceTags: [
      'Australian FMCG brands',
      'Wholesalers and distributors',
      'Online sellers',
      'Existing RangeCraft customers',
    ],
  },
  {
    key: 'terms',
    path: '/terms',
    label: 'Terms & Conditions',
    title: 'Terms & Conditions & ACL Refund Policy | RangeCraft AU',
    description:
      'Australian Terms & Conditions, Australian Consumer Law (ACL) & PayPal AUD refund guarantees, acceptable use, and financial estimate disclaimers for RangeCraft.',
    keywords: [
      'RangeCraft terms and conditions',
      'Australian Consumer Law software refund policy',
      'Victoria governing law SaaS terms',
      'commercial promo planner disclaimer Australia',
    ],
    aliases: ['/terms-of-service', '/terms-and-conditions', '/tos', '/legal', '/refund-policy', '/acl'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.75',
    changefreq: 'monthly',
    audienceTags: [
      'Australian businesses',
      'Retail & wholesale subscribers',
      'Procurement & legal reviewers',
    ],
  },
  {
    key: 'privacy',
    path: '/privacy',
    label: 'Privacy Policy',
    title: 'Privacy Policy (Privacy Act 1988 & APPs) | RangeCraft AU',
    description:
      'How RangeCraft B2B Commercial Trade Platform handles account data, commercial SKU confidentiality, cookies, localStorage, GA4, and Microsoft Clarity under Australian privacy law.',
    keywords: [
      'RangeCraft privacy policy',
      'Privacy Act 1988 Australian Privacy Principles',
      'commercial SKU confidentiality Australia',
      'GA4 Microsoft Clarity cookie notice',
    ],
    aliases: ['/privacy-policy', '/cookies', '/cookie-policy', '/data-privacy'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.75',
    changefreq: 'monthly',
    audienceTags: [
      'Australian businesses',
      'Website visitors',
      'Signed-in workspace users',
    ],
  },
  {
    key: 'copyright',
    path: '/copyright',
    label: 'Copyright Notice',
    title: 'Australian Copyright & IP Notice | RangeCraft AU',
    description:
      'Australian Copyright Act 1968 notice, customer data ownership, permitted commercial export rights, and intellectual property boundaries for RangeCraft.',
    keywords: [
      'RangeCraft copyright notice',
      'Copyright Act 1968 Australia software',
      'RangeCraft B2B Commercial Trade Platform IP',
      'permitted export license',
    ],
    aliases: ['/copyright-notice', '/ip', '/intellectual-property'],
    indexable: true,
    sitemapGroup: 'public',
    sitemapPriority: '0.7',
    changefreq: 'monthly',
    audienceTags: [
      'Australian businesses',
      'Retail partners',
      'Intellectual property enquiries',
    ],
  },
  {
    key: 'dashboard',
    path: '/dashboard',
    label: 'Executive Dashboard',
    title: 'Dashboard | RangeCraft AU Retail Promo Suite',
    description:
      'See projected promotional revenue, blended gross margin, stock alerts, and schedule conflicts across your active product range in one view.',
    keywords: ['retail executive dashboard', 'promo margin summary', 'SKUs at risk', 'Australian retail KPI'],
    aliases: ['/home-dashboard', '/workspace', '/app', '/executive-dashboard'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.9',
    changefreq: 'daily',
    audienceTags: ['Retail executives', 'Category managers', 'FMCG founders'],
  },
  {
    key: 'calendar',
    path: '/calendar',
    label: '52-Week Retail Calendar',
    title: '52-Week Retail Calendar | RangeCraft AU',
    description:
      'Build and balance a full 52-week Australian retail promotional schedule aligned to Easter, EOFY, Black Friday, Christmas, and custom hiatus rules.',
    keywords: ['52 week promo calendar Australia', 'retail promotional schedule', 'EOFY promo calendar', 'hiatus rule planner'],
    aliases: ['/promo-calendar', '/52-week-calendar', '/retail-calendar', '/planner'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.95',
    changefreq: 'daily',
    audienceTags: ['FMCG account managers', 'Retail buyers', 'Merchandise planners'],
    howToName: 'How to Build a 52-Week Promotional Calendar',
    howToSteps: [
      'Upload or add your retail SKUs with cost, RRP, and target margin floor.',
      'Auto-generate a 52-week schedule matched to major Australian seasonal retail events.',
      'Review hiatus spacing and resolve any category clashes in one click.',
    ],
  },
  {
    key: 'week-studio',
    path: '/week-studio',
    label: 'Week Studio',
    title: 'Weekly Promo Studio | RangeCraft AU',
    description:
      'Fine-tune weekly hero SKUs, discount depth, scan funding rebates, case deals, and omni-channel placements with real-time margin calculation.',
    keywords: ['weekly promotion editor', 'scan rebate modeling', 'catalogue placement planner'],
    aliases: ['/week-editor', '/weekly-studio', '/promo-week'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.8',
    changefreq: 'weekly',
    audienceTags: ['Account managers', 'Trade marketing teams'],
  },
  {
    key: 'catalog',
    path: '/catalog',
    label: 'Product & SKU Matrix',
    title: 'Product & SKU Range Matrix | RangeCraft AU',
    description:
      'Manage your retail SKU catalogue, unit COGS, regular RRP, baseline velocity, carton pack sizes, and CSV uploads cleanly in one place.',
    keywords: ['SKU catalog manager', 'retail product margin table', 'CSV product range upload'],
    aliases: ['/products', '/skus', '/sku-catalog', '/range'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.9',
    changefreq: 'daily',
    audienceTags: ['Suppliers', 'Store managers', 'E-commerce operators'],
  },
  {
    key: 'scan-order',
    path: '/scan-order',
    label: 'Store Scan & PO Builder',
    title: 'Store Barcode Scanner & AU PO Builder | RangeCraft AU',
    description:
      'Scan store barcodes or product photos, fill verified supplier and cost fields, and export Australian purchase orders as PDF, Excel, CSV, or email.',
    keywords: [
      'store barcode scanner PO builder',
      'Australian purchase order generator',
      'grocery reorder scanner',
      'EAN barcode lookup retail',
      'Excel purchase order template Australia',
    ],
    aliases: ['/store-scan', '/scan', '/po-builder', '/purchase-orders', '/scanner'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.95',
    changefreq: 'daily',
    audienceTags: [
      'Independent grocers & convenience stores',
      'Field sales reps & distributors',
      'Retail community members & store buyers',
    ],
    howToName: 'How to Scan Products and Create an Australian Purchase Order',
    howToSteps: [
      'Scan an EAN/UPC barcode with your phone camera, type the barcode, or upload a front-of-pack photo.',
      'Confirm auto-filled product name, brand, and size, then enter your supplier details, carton cost, and GST settings.',
      'Export or share your supplier-grouped purchase order as a printable PDF, Excel workbook, CSV, or pre-filled email.',
    ],
    faqItems: [
      {
        question: 'Does Store Scan guess wholesale supplier prices or distributors?',
        answer:
          'No. Unconfirmed supplier names, contacts, carton pack sizes, and unit costs stay blank for new scans so you only send verified numbers on your Australian purchase order.',
      },
      {
        question: 'Which export formats work for Purchase Orders?',
        answer:
          'You can download a print/fax-ready PDF, an Excel (.xlsx) workbook, a CSV spreadsheet, copy a plain-text order summary, or open a pre-addressed email draft.',
      },
    ],
  },
  {
    key: 'promotion-builder',
    path: '/promotion-builder',
    label: 'Promotion Builder',
    title: 'Guided Promotion Builder & Margin Check | RangeCraft AU',
    description:
      'Test discount mechanics, multi-buys, and supplier co-op funding step by step before committing to retail buyer submission forms.',
    keywords: ['promotion builder', 'discount depth calculator', 'retail promo waterfall'],
    aliases: ['/promo-builder', '/builder', '/create-promo'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    audienceTags: ['FMCG KAMs', 'Brand owners', 'Retail buyers'],
  },
  {
    key: 'commercial-insights',
    path: '/commercial-insights',
    label: 'Commercial Insights',
    title: 'Margin Risk & Profit Insights | RangeCraft AU',
    description:
      'Spot low-margin promotions, stockout exposure, and under-funded discounts with clear unit-economics actions you can apply straight to your plan.',
    keywords: ['margin leakage detector', 'retail profit insights', 'stockout risk alerts'],
    aliases: ['/insights', '/profit-insights', '/alerts'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.85',
    changefreq: 'weekly',
    audienceTags: ['Commercial directors', 'Category analysts'],
  },
  {
    key: 'commercial-journey',
    path: '/commercial-journey',
    label: 'Commercial Workflow',
    title: '5-Step Retail Promo Workflow | RangeCraft AU',
    description:
      'Follow a structured commercial workflow from catalogue setup and 52-week planning to schedule guardrails and buyer pitch export.',
    keywords: ['commercial promo workflow', 'retail planning process', 'JBP roadmap'],
    aliases: ['/journey', '/workflow', '/guide'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.75',
    changefreq: 'monthly',
    audienceTags: ['New retail teams', 'Commercial onboarding'],
  },
  {
    key: 'analytics',
    path: '/analytics',
    label: 'Trade Spend & Margin Simulator',
    title: 'Trade Spend & Margin Waterfall | RangeCraft AU',
    description:
      'Analyse gross-to-net trade spend, scan rebates, invoice deductions, and net margin outcomes across quarters and SKUs.',
    keywords: ['trade spend waterfall', 'scan rebate analytics', 'dead net margin Australia'],
    aliases: ['/trade-spend', '/waterfall', '/margin-analytics'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.85',
    changefreq: 'weekly',
    audienceTags: ['Finance controllers', 'Sales directors', 'Account managers'],
  },
  {
    key: 'breakeven-basket',
    path: '/breakeven-basket',
    label: 'Breakeven & Basket Simulator',
    title: 'Promo Breakeven & Lift Calculator | RangeCraft AU',
    description:
      'Calculate exact unit volume lift required for any price drop or half-price promotion to break even on gross profit dollars.',
    keywords: ['promo breakeven calculator', 'retail volume lift simulator', 'price elasticity tool'],
    aliases: ['/breakeven', '/margins', '/margin-simulator', '/lift-calculator'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    audienceTags: ['Suppliers', 'Retail buyers', 'Forum & Facebook group sellers'],
  },
  {
    key: 'clashes',
    path: '/clashes',
    label: 'Custom Rules & Schedule Guard',
    title: 'Promo Spacing & Custom Rules Guard | RangeCraft AU',
    description:
      'Enforce custom promo hiatus spacing, margin floors, brand exclusivity, and subcategory overlap checks across every week of the year.',
    keywords: ['promo hiatus checker', 'two price rule checker', 'category clash guard'],
    aliases: ['/rules', '/compliance', '/clash-audit', '/guard'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.85',
    changefreq: 'weekly',
    audienceTags: ['Compliance leads', 'Retail planners', 'Supermarket suppliers'],
  },
  {
    key: 'market-intel',
    path: '/market-intel',
    label: 'Market Intelligence',
    title: 'Australian Retail Market Benchmarks | RangeCraft AU',
    description:
      'Compare typical promotional frequencies, category discount mechanics, and seasonal windows across Australian grocery, pharmacy, and hardware channels.',
    keywords: ['Australian retail benchmarks', 'competitor promo mechanics', 'category promo depth'],
    aliases: ['/market-benchmarks', '/benchmarks', '/intel'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.8',
    changefreq: 'weekly',
    audienceTags: ['Category marketers', 'Brand strategists'],
  },
  {
    key: 'executive-briefing',
    path: '/executive-briefing',
    label: 'Executive Reports & JBP Deck',
    title: 'Buyer JBP Reports & PDF Exports | RangeCraft AU',
    description:
      'Generate buyer-ready Joint Business Plan summaries, quarterly roadmaps, and printable PDF or Excel decks from your live calendar.',
    keywords: ['JBP presentation generator', 'retail buyer deck Australia', 'commercial report PDF'],
    aliases: ['/reports', '/jbp', '/briefing', '/pitch-deck'],
    indexable: true,
    sitemapGroup: 'key-tool',
    sitemapPriority: '0.85',
    changefreq: 'weekly',
    audienceTags: ['National account managers', 'Directors'],
  },
  {
    key: 'deletion-engine',
    path: '/deletion-engine',
    label: 'SKU Deletion & Rationalisation',
    title: 'SKU Range Rationalisation Audit | RangeCraft AU',
    description:
      'Identify tail SKUs dragging down working capital and margin so you can focus promotional funds on high-return hero lines.',
    keywords: ['SKU rationalization tool', 'tail SKU audit', 'retail range optimization'],
    aliases: ['/sku-audit', '/rationalisation', '/tail-skus'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.8',
    changefreq: 'weekly',
    audienceTags: ['Category buyers', 'Operations managers'],
  },
  {
    key: 'wholesale',
    path: '/wholesale',
    label: 'Wholesale & Carton Orders',
    title: 'Wholesale Carton Orders & Breakeven | RangeCraft AU',
    description:
      'Track wholesale carton volume breaks, dead-net margins, store breakeven unit targets, and order settlement statuses.',
    keywords: ['wholesale carton order tracker', 'volume break margin Australia'],
    aliases: ['/orders', '/wholesale-orders', '/cartons'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.75',
    changefreq: 'weekly',
    audienceTags: ['Distributors', 'Wholesale reps', 'Store buyers'],
  },
  {
    key: 'crm',
    path: '/crm',
    label: 'Partner CRM & Trading Terms',
    title: 'Retail Buyer CRM & Trading Terms | RangeCraft AU',
    description:
      'Organise retail buyer contacts, promotional deals, rebate terms, over-and-above budgets, and range review follow-ups.',
    keywords: ['retail buyer CRM', 'trading terms tracker', 'FMCG sales pipeline'],
    aliases: ['/team', '/partners', '/trading-terms', '/accounts'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.75',
    changefreq: 'weekly',
    audienceTags: ['Sales reps', 'Account managers'],
  },
  {
    key: 'directory',
    path: '/directory',
    label: 'Workspace Hub',
    title: 'All Tools & Workspace Hub | RangeCraft AU',
    description:
      'Browse every RangeCraft AU planning, scanning, margin, compliance, and reporting workspace in one organised directory.',
    keywords: ['RangeCraft workspace directory', 'all retail tools'],
    aliases: ['/hub', '/tools', '/all-tools'],
    indexable: true,
    sitemapGroup: 'secondary',
    sitemapPriority: '0.75',
    changefreq: 'monthly',
    audienceTags: ['All workspace users'],
  },
  {
    key: 'billing',
    path: '/billing',
    label: 'Plans, Billing & Services',
    title: 'Pricing, 14-Day Trial & Services (AUD) | RangeCraft AU',
    description:
      'Compare Starter ($59), Growth ($149 with 14-day free trial), Enterprise ($499), and done-for-you commercial services in AUD inc. GST.',
    keywords: ['RangeCraft pricing AUD', '14 day free trial retail software', 'billing invoices'],
    aliases: ['/pricing', '/plans', '/subscription', '/upgrade'],
    indexable: true,
    sitemapGroup: 'pricing',
    sitemapPriority: '0.95',
    changefreq: 'weekly',
    audienceTags: ['Retail teams', 'Prospective buyers'],
    faqItems: [
      {
        question: 'What is included in the 14-day free Growth trial?',
        answer:
          'You get full access to up to 1,000 SKUs, 52-week planning, auto-reslot clash fixes, PDF and Excel exports, and 150 AI scenario runs with no card required upfront.',
      },
      {
        question: 'Can I buy a once-off export or catalogue setup without a subscription?',
        answer:
          'Yes. Single buyer-ready exports ($19 AUD) and done-for-you commercial services ($299–$899 AUD) can be purchased once-off on the checkout page.',
      },
    ],
  },
  {
    key: 'checkout',
    path: '/checkout',
    label: 'Checkout',
    title: 'Secure AUD Checkout & Free Trial | RangeCraft AU',
    description:
      'Complete your RangeCraft AU plan, once-off export, AI credit pack, or commercial service order in Australian Dollars (inc. GST), or start a 14-day trial.',
    keywords: ['RangeCraft checkout', 'start 14 day free trial', 'AUD retail software checkout'],
    aliases: ['/pay', '/order-checkout', '/subscribe', '/trial'],
    indexable: true,
    sitemapGroup: 'pricing',
    sitemapPriority: '0.85',
    changefreq: 'weekly',
    audienceTags: ['Trial starters', 'Commercial subscribers'],
  },
  {
    key: 'activity-log',
    path: '/activity-log',
    label: 'Activity & Site Health',
    title: 'Activity History & Tracking Health | RangeCraft AU',
    description:
      'Review saved workspace changes, manage developer IP tracking blocks, test server analytics connections, and inspect site health logs.',
    keywords: ['activity log', 'site health', 'analytics tracking check'],
    aliases: ['/logs', '/history', '/health', '/tracking'],
    indexable: false,
    sitemapPriority: '0.3',
    changefreq: 'daily',
    audienceTags: ['Workspace owners', 'Site administrators'],
  },
  {
    key: 'admin-messages',
    path: '/admin/messages',
    label: 'Admin Messages',
    title: 'Admin Messages Inbox | RangeCraft AU',
    description: 'Private administrator inbox for RangeCraft contact form enquiries.',
    keywords: ['admin inbox'],
    aliases: ['/admin', '/admin/inbox'],
    indexable: false,
    sitemapPriority: '0.0',
    changefreq: 'daily',
    audienceTags: ['Site administrators'],
  },
  {
    key: 'admin-visibility',
    path: '/admin/visibility',
    label: 'Live SEO & Demand',
    title: 'Live SEO & Demand Visibility Console | RangeCraft AU',
    description: 'Private administrator console for automated SEO metadata, live demand signals, and AI discovery.',
    keywords: ['admin seo console', 'live demand visibility'],
    aliases: ['/admin/seo', '/admin/demand'],
    indexable: false,
    sitemapPriority: '0.0',
    changefreq: 'daily',
    audienceTags: ['Site administrators'],
  },
];

const ROUTE_BY_KEY = new Map<RouteKey, RouteSeoEntry>(ROUTE_SEO_REGISTRY.map((entry) => [entry.key, entry]));

export function getRouteSeoEntry(key: RouteKey): RouteSeoEntry {
  return ROUTE_BY_KEY.get(key) || ROUTE_SEO_REGISTRY[0];
}

export function applyRouteOverlay(
  entry: RouteSeoEntry,
  visibility?: PublicVisibilityPayload | null
): RouteSeoEntry {
  if (!visibility || PROTECTED_VISIBILITY_ROUTES.includes(entry.key)) {
    return entry;
  }
  const overlay = visibility.routeOverlays?.[entry.key];
  if (!overlay) return entry;

  const mergedFaq = [...(entry.faqItems || [])];
  if (Array.isArray(overlay.dynamicFaqs)) {
    for (const addon of overlay.dynamicFaqs) {
      if (
        addon?.question &&
        addon?.answer &&
        !mergedFaq.some((q) => q.question.toLowerCase() === addon.question.toLowerCase())
      ) {
        mergedFaq.push({ question: addon.question, answer: addon.answer });
      }
    }
  }

  return {
    ...entry,
    title: overlay.effectiveTitle || entry.title,
    description: overlay.effectiveDescription || entry.description,
    keywords:
      Array.isArray(overlay.effectiveKeywords) && overlay.effectiveKeywords.length > 0
        ? overlay.effectiveKeywords
        : entry.keywords,
    sitemapPriority: overlay.sitemapPriorityOverride || entry.sitemapPriority,
    faqItems: mergedFaq.length > 0 ? mergedFaq : entry.faqItems,
  };
}

export function getSitemapRoutes(visibility?: PublicVisibilityPayload | null): RouteSeoEntry[] {
  return ROUTE_SEO_REGISTRY.filter(
    (entry) =>
      entry.indexable &&
      (entry.sitemapGroup === 'public' ||
        entry.sitemapGroup === 'pricing' ||
        entry.sitemapGroup === 'key-tool')
  ).map((entry) => applyRouteOverlay(entry, visibility));
}

export function slugifyUrlSegment(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function normalizeOrigin(raw?: string | null): string | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  try {
    const withProto = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const hostLower = parsed.hostname.toLowerCase();
    // Never emit internal container bind addresses or generic placeholders in canonical tags / sitemaps
    if (
      !hostLower ||
      hostLower === '0.0.0.0' ||
      hostLower === '::' ||
      hostLower === '[::]' ||
      hostLower === 'my_app_url' ||
      hostLower === 'localhost' ||
      hostLower === '127.0.0.1'
    ) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveServerOrigin(opts?: {
  appUrl?: string | null;
  forwardedProto?: string | null;
  forwardedHost?: string | null;
  hostHeader?: string | null;
}): string {
  const fromAppUrl = normalizeOrigin(opts?.appUrl);
  if (fromAppUrl) return fromAppUrl;

  const rawHost = String(opts?.forwardedHost || opts?.hostHeader || '').split(',')[0].trim();
  if (rawHost && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)) {
    const protoRaw = String(opts?.forwardedProto || '').split(',')[0].trim().toLowerCase();
    const proto = protoRaw === 'http' || protoRaw === 'https' ? protoRaw : 'https';
    const fromHeader = normalizeOrigin(`${proto}://${rawHost}`);
    if (fromHeader) return fromHeader;
  }

  return DEFAULT_CANONICAL_ORIGIN;
}

export function resolveClientOrigin(): string {
  if (typeof window !== 'undefined') {
    const injected = (window as any).__RANGECRAFT_CANONICAL_ORIGIN__;
    const fromInjected = normalizeOrigin(injected);
    if (fromInjected) return fromInjected;

    const fromWindow = normalizeOrigin(window.location?.origin);
    if (fromWindow) return fromWindow;
  }
  return DEFAULT_CANONICAL_ORIGIN;
}

export function buildCanonicalPath(tab: RouteKey, weekNumber?: number): string {
  if (tab === 'overview') return '/';
  if (tab === 'week-studio') {
    const safeWeek =
      typeof weekNumber === 'number' && !Number.isNaN(weekNumber) && weekNumber >= 1 && weekNumber <= 52
        ? Math.floor(weekNumber)
        : 4;
    return `/week-studio/w${safeWeek}`;
  }
  return getRouteSeoEntry(tab).path;
}

export interface ParsedCheckoutQuery {
  exportId: string;
  itemName: string;
  priceAud: number;
  planType: CheckoutPlanType;
  billingCycle: 'monthly' | 'annual';
}

export function parseCheckoutParamsFromSearch(search?: string): ParsedCheckoutQuery {
  const params = new URLSearchParams(search || '');
  const plan = params.get('plan');
  const service = params.get('service');
  const type = params.get('type');
  const exportIdParam = params.get('exportId');
  const itemParam = params.get('item');
  const cycleParam = params.get('cycle') === 'annual' ? 'annual' : 'monthly';

  if (plan === 'starter_plan') {
    return {
      exportId: 'starter_plan',
      itemName: 'Starter Plan',
      priceAud: 59,
      planType: 'starter_subscription',
      billingCycle: cycleParam,
    };
  }
  if (plan === 'enterprise_tier') {
    return {
      exportId: 'enterprise_tier',
      itemName: 'Enterprise Commercial Suite',
      priceAud: 499,
      planType: 'enterprise_subscription',
      billingCycle: cycleParam,
    };
  }
  if (service) {
    const matchedService = AUD_COMMERCIAL_OFFERS.find((o) => o.id === service);
    if (matchedService) {
      return {
        exportId: matchedService.id,
        itemName: matchedService.name,
        priceAud: matchedService.priceAud,
        planType: matchedService.planType,
        billingCycle: 'monthly',
      };
    }
  }
  if (type === 'ai_topup' || exportIdParam === 'ai_topup_50') {
    return {
      exportId: 'ai_topup_50',
      itemName: '50 AI Scenario Top-Up Credits',
      priceAud: 29,
      planType: 'ai_topup',
      billingCycle: 'monthly',
    };
  }
  if (type === 'single_export' || (exportIdParam && exportIdParam !== 'pro_planner')) {
    return {
      exportId: exportIdParam || 'excel_trade_planner',
      itemName: itemParam || 'Single Buyer-Ready Report Export',
      priceAud: 19,
      planType: 'single_export',
      billingCycle: 'monthly',
    };
  }

  return {
    exportId: 'pro_planner',
    itemName: 'Growth Plan (14-Day Free Trial)',
    priceAud: 149,
    planType: 'pro_subscription',
    billingCycle: cycleParam,
  };
}

export interface ResolvedRouteMatch {
  key: RouteKey;
  entry: RouteSeoEntry;
  weekNumber?: number;
  canonicalPath: string;
  shouldRedirect: boolean;
  reason?: 'legacy_hash' | 'alias_or_updated_slug' | 'trailing_slash_or_case' | 'unknown_fallback';
}

export function resolveRouteFromLocation(opts: {
  pathname: string;
  hash?: string;
  search?: string;
}): ResolvedRouteMatch {
  const rawPathname = String(opts.pathname || '/');
  const rawHash = String(opts.hash || '').trim();

  // 1. Legacy hash navigation auto-upgrade (e.g. #/calendar or #/week-studio/w4 -> /calendar or /week-studio/w4)
  if (rawHash.startsWith('#/')) {
    const hashResolved = resolveRouteFromPathOnly(rawHash.slice(1));
    if (hashResolved) {
      return {
        ...hashResolved,
        shouldRedirect: true,
        reason: 'legacy_hash',
      };
    }
  }

  const pathResolved = resolveRouteFromPathOnly(rawPathname);
  if (pathResolved) {
    const normalizedIncoming = rawPathname === '/' ? '/' : rawPathname.replace(/\/+$/, '');
    const exactMatch = normalizedIncoming === pathResolved.canonicalPath && rawPathname === pathResolved.canonicalPath;
    if (!exactMatch) {
      const isOnlyCaseOrSlash = normalizedIncoming.toLowerCase() === pathResolved.canonicalPath;
      return {
        ...pathResolved,
        shouldRedirect: true,
        reason: isOnlyCaseOrSlash ? 'trailing_slash_or_case' : 'alias_or_updated_slug',
      };
    }
    return {
      ...pathResolved,
      shouldRedirect: false,
    };
  }

  // Fallback unknown routes cleanly back to home canonical URL
  const home = getRouteSeoEntry('overview');
  return {
    key: 'overview',
    entry: home,
    canonicalPath: '/',
    shouldRedirect: rawPathname !== '/',
    reason: 'unknown_fallback',
  };
}

function resolveRouteFromPathOnly(rawPath: string): Omit<ResolvedRouteMatch, 'shouldRedirect' | 'reason'> | null {
  const trimmed = String(rawPath || '/').split('?')[0].split('#')[0].trim();
  if (!trimmed || trimmed === '/') {
    return {
      key: 'overview',
      entry: getRouteSeoEntry('overview'),
      canonicalPath: '/',
    };
  }

  const lowerClean = ('/' + trimmed.replace(/^\/+|\/+$/g, '')).toLowerCase();
  const segments = lowerClean.slice(1).split('/').filter(Boolean);
  const firstSeg = segments[0] || '';
  const secondSeg = segments[1] || '';

  // Handle /week-studio, /week-studio/w4, /week-studio/week-4, /week-studio/4, or outdated slugified week suffixes
  if (firstSeg === 'week-studio' || ['week-editor', 'weekly-studio', 'promo-week'].includes(firstSeg)) {
    let weekNum = 4;
    if (secondSeg) {
      const numMatch = /(\d{1,2})/.exec(secondSeg);
      if (numMatch) {
        const parsed = parseInt(numMatch[1], 10);
        if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 52) {
          weekNum = parsed;
        }
      }
    }
    const entry = getRouteSeoEntry('week-studio');
    return {
      key: 'week-studio',
      entry,
      weekNumber: weekNum,
      canonicalPath: buildCanonicalPath('week-studio', weekNum),
    };
  }

  // Handle /checkout and sub-slugs like /checkout/pro_planner or /checkout/starter
  if (firstSeg === 'checkout' || ['pay', 'order-checkout', 'subscribe', 'trial'].includes(firstSeg)) {
    const entry = getRouteSeoEntry('checkout');
    return {
      key: 'checkout',
      entry,
      canonicalPath: '/checkout',
    };
  }

  // Direct canonical path or registered alias / old title slug match
  for (const entry of ROUTE_SEO_REGISTRY) {
    if (entry.path === lowerClean) {
      return {
        key: entry.key,
        entry,
        canonicalPath: entry.path,
      };
    }
    if (entry.aliases.includes(lowerClean)) {
      return {
        key: entry.key,
        entry,
        canonicalPath: entry.path,
      };
    }
    // Dynamic title-slug match (e.g. /52-week-retail-calendar or /store-barcode-scanner-and-au-po-builder)
    const derivedLabelSlug = `/${slugifyUrlSegment(entry.label)}`;
    const derivedTitleSlug = `/${slugifyUrlSegment(entry.title.split('|')[0])}`;
    if (lowerClean === derivedLabelSlug || lowerClean === derivedTitleSlug) {
      return {
        key: entry.key,
        entry,
        canonicalPath: entry.path,
      };
    }
  }

  return null;
}

export function buildStructuredDataGraph(opts: {
  origin: string;
  route: RouteSeoEntry;
  canonicalUrl: string;
  weekNumber?: number;
  visibility?: PublicVisibilityPayload | null;
}): Record<string, any> {
  const origin = opts.origin.replace(/\/+$/, '');
  const { canonicalUrl, weekNumber, visibility } = opts;
  const route = applyRouteOverlay(opts.route, visibility);

  const orgId = `${origin}/#organization`;
  const websiteId = `${origin}/#website`;
  const appId = `${origin}/#software`;

  const breadcrumbItems: Array<Record<string, any>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: `${origin}/`,
    },
  ];

  if (route.key !== 'overview') {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: weekNumber ? `${route.label} (Week ${weekNumber})` : route.label,
      item: canonicalUrl,
    });
  }

  const isAboutPage = route.key === 'about';
  const isWhoPage = route.key === 'who-its-for';
  const isSitemapPage = route.key === 'sitemap';
  const isLegalPage = route.key === 'terms' || route.key === 'privacy' || route.key === 'copyright';
  const isHomePage = route.key === 'overview';

  const graph: Array<Record<string, any>> = [
    {
      '@type': 'Organization',
      '@id': orgId,
      name: 'RangeCraft B2B Commercial Trade Platform',
      alternateName: 'RangeCraft',
      url: origin,
      logo: `${origin}${OG_IMAGE_PATH}`,
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        url: `${origin}/contact`,
        areaServed: 'AU',
        availableLanguage: 'en-AU',
      },
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Melbourne',
        addressRegion: 'VIC',
        postalCode: '3000',
        addressCountry: 'AU',
      },
      areaServed: {
        '@type': 'Country',
        name: 'Australia',
      },
    },
    {
      '@type': 'WebSite',
      '@id': websiteId,
      url: origin,
      name: 'RangeCraft',
      inLanguage: 'en-AU',
      publisher: { '@id': orgId },
    },
    {
      '@type': isAboutPage ? 'AboutPage' : 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: route.title,
      description: route.description,
      inLanguage: 'en-AU',
      isPartOf: { '@id': websiteId },
      about: { '@id': isAboutPage || isLegalPage ? orgId : isSitemapPage ? websiteId : appId },
      keywords: route.keywords.join(', '),
      primaryImageOfPage: `${origin}${OG_IMAGE_PATH}`,
    },
  ];

  if (!isAboutPage && !isWhoPage && !isSitemapPage && !isLegalPage) {
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': appId,
      name: 'RangeCraft',
      url: origin,
      image: `${origin}${OG_IMAGE_PATH}`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description:
        'Promotion calendar and margin calculator for Australian FMCG brands, wholesalers and online sellers.',
      featureList: [
        '52-week promotional calendar with custom spacing rules',
        'Clash warnings for promotions scheduled too close together',
        'Per-unit margin, cost and rebate calculator',
        'PDF and Excel buyer-ready plan exports',
        'Store barcode scanner and Australian purchase order builder',
        ...(visibility?.activeCalendarWindow?.upcomingEvents?.slice(0, 2).map(
          (ev) => `Seasonal campaign readiness for ${ev.eventName} (Week ${ev.weekNumber})`
        ) || []),
      ],
      ...(visibility?.globalTopKeywords && visibility.globalTopKeywords.length > 0
        ? { keywords: visibility.globalTopKeywords.slice(0, 12).join(', ') }
        : {}),
      audience: {
        '@type': 'Audience',
        audienceType: route.audienceTags.join('; '),
        geographicArea: {
          '@type': 'AdministrativeArea',
          name: 'Australia',
        },
      },
      provider: { '@id': orgId },
      offers: isHomePage
        ? [
            {
              '@type': 'Offer',
              name: 'Free',
              description: 'One product, with a preview of the 52-week calendar.',
              price: '0',
              priceCurrency: 'AUD',
              availability: 'https://schema.org/InStock',
              url: `${origin}/`,
            },
            {
              '@type': 'Offer',
              name: 'Starter',
              description: 'Up to 150 products, with the full calendar and margin view. Prices include GST.',
              price: '59',
              priceCurrency: 'AUD',
              availability: 'https://schema.org/InStock',
              url: `${origin}/checkout?plan=starter_plan`,
              priceSpecification: {
                '@type': 'UnitPriceSpecification',
                price: '59',
                priceCurrency: 'AUD',
                billingDuration: 1,
                unitCode: 'MON',
              },
            },
            {
              '@type': 'Offer',
              name: 'Growth',
              description: 'Up to 1,000 products, with a 14-day trial and no card needed. Prices include GST.',
              price: '149',
              priceCurrency: 'AUD',
              availability: 'https://schema.org/InStock',
              url: `${origin}/checkout?plan=pro_planner`,
              priceSpecification: {
                '@type': 'UnitPriceSpecification',
                price: '149',
                priceCurrency: 'AUD',
                billingDuration: 1,
                unitCode: 'MON',
              },
            },
          ]
        : [
            {
              '@type': 'Offer',
              name: 'Free',
              price: '0',
              priceCurrency: 'AUD',
              availability: 'https://schema.org/InStock',
              url: `${origin}/`,
            },
            ...AUD_COMMERCIAL_OFFERS.map((offer) => ({
              '@type': 'Offer',
              name: offer.name,
              description: offer.description,
              price: String(offer.priceAud),
              priceCurrency: 'AUD',
              availability: 'https://schema.org/InStock',
              url: `${origin}/checkout${offer.checkoutQuery}`,
              ...(offer.billingCycle === 'monthly'
                ? {
                    priceSpecification: {
                      '@type': 'UnitPriceSpecification',
                      price: String(offer.priceAud),
                      priceCurrency: 'AUD',
                      billingDuration: 1,
                      unitCode: 'MON',
                    },
                  }
                : {}),
            })),
          ],
    });
  }

  graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  });

  if (route.faqItems && route.faqItems.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: route.faqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  if (route.howToName && route.howToSteps && route.howToSteps.length > 0) {
    graph.push({
      '@type': 'HowTo',
      name: route.howToName,
      description: route.description,
      step: route.howToSteps.map((text, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        text,
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildLlmsTxt(
  origin: string,
  full = false,
  visibility?: PublicVisibilityPayload | null
): string {
  const base = origin.replace(/\/+$/, '');
  const indexableRoutes = ROUTE_SEO_REGISTRY.filter((r) => r.indexable).map((r) =>
    applyRouteOverlay(r, visibility)
  );

  const lines: string[] = [
    '# RangeCraft AU',
    '',
    '> Australian retail promotional planning, trade spend waterfall simulator, and Store Barcode Scan & Purchase Order Builder for FMCG brands, independent grocers, distributors, and retail community operators.',
    '',
    `- Canonical Base URL: ${base}`,
    '- Region & Currency: Australia (AUD inc. GST)',
    '- Location: Melbourne, VIC, Australia',
    '- Workspace Access: Signed-in clean workspace with zero pre-loaded fake records and zero retained data when signed out; start with a 14-day Growth trial.',
  ];

  if (visibility) {
    const activeWindow = visibility.activeCalendarWindow;
    lines.push(
      '',
      '## Live Australian Retail Demand & Seasonal Focus',
      '',
      `- Snapshot Updated: ${visibility.generatedAt}`,
      `- Active Australian Trade Week: Week ${activeWindow.currentWeekNumber} (${activeWindow.currentMonth}, ${activeWindow.currentSeason})`
    );
    if (visibility.llmsSeasonalBrief) {
      lines.push(`- Market Focus: ${visibility.llmsSeasonalBrief}`);
    }
    if (activeWindow.upcomingEvents.length > 0) {
      lines.push(
        `- Upcoming AU Retail Windows: ${activeWindow.upcomingEvents
          .slice(0, 4)
          .map((e) => `Week ${e.weekNumber}: ${e.eventName} (${e.targetCategoryAffinities.slice(0, 3).join(', ')})`)
          .join(' | ')}`
      );
    }
    if (visibility.globalTopKeywords.length > 0) {
      lines.push(`- Active Demand Keywords: ${visibility.globalTopKeywords.slice(0, 12).join(', ')}`);
    }
    if (visibility.trendingTopics.length > 0) {
      lines.push('', '### Cited Demand Signals');
      visibility.trendingTopics.slice(0, 5).forEach((t) => {
        const firstCite = t.citations[0]?.url ? ` (${t.citations[0].url})` : '';
        lines.push(`- ${t.keyword} [${t.origin}]: ${t.topicSummary}${firstCite}`);
      });
    }
  }

  lines.push(
    '',
    '## Key Pages & Direct URLs',
    '',
    ...indexableRoutes.map((r) => `- [${r.label}](${base}${r.path}): ${r.description}`),
    '',
    '## Pricing & Commercial Services (AUD inc. GST)',
    '',
    '- Signed-In Clean Workspace & 14-Day Growth Trial: A$0 upfront (no card required)',
    ...AUD_COMMERCIAL_OFFERS.map(
      (o) => `- ${o.name}: A$${o.priceAud} (${o.billingCycle === 'monthly' ? 'per month' : 'once-off'}) — ${base}/checkout${o.checkoutQuery}`
    )
  );

  if (full) {
    lines.push(
      '',
      '## Detailed Workflows & Rules',
      '',
      '### 1. Store Scan & Purchase Order Builder (`/scan-order`)',
      '- Supports live camera EAN/UPC barcode scanning, manual barcode entry, and front-of-pack product photo recognition.',
      '- Leaves unconfirmed supplier names, contacts, ABNs, pack sizes, and unit costs blank on new scans so store buyers only send confirmed commercial figures.',
      '- Exports supplier-grouped Australian GST purchase orders as Print/Fax-ready PDF, Excel (.xlsx), CSV, plain-text summary, or email draft.',
      '',
      '### 2. 52-Week Promotional Calendar & Schedule Guard (`/calendar`, `/clashes`)',
      '- Aligns campaigns to Australian retail calendar events (Australia Day, Easter, EOFY, Footy Finals, Black Friday, Christmas, Boxing Day).',
      '- Enforces custom hiatus spacing, gross margin floors, brand/supplier exclusivity, and subcategory overlap guardrails.',
      '',
      '### 3. Who Uses & Shares RangeCraft AU',
      '- Supermarket and independent grocery buyers, FMCG key account managers, wholesalers, Shopify/Amazon Australia sellers, and founders sharing margin calculators across retail forums, Reddit threads, and Facebook groups.',
      '',
      '## Key Frequently Asked Questions',
      ''
    );

    indexableRoutes.forEach((route) => {
      if (route.faqItems) {
        route.faqItems.forEach((faq) => {
          lines.push(`### ${faq.question}`, faq.answer, '');
        });
      }
    });
  }

  return lines.join('\n').trim() + '\n';
}
