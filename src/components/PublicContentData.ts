export const CREDIBILITY_LINE =
  'Built from real Australian FMCG category-buying workflows — for buyers, promotional planners, advertisers, marketers and account managers.';

export interface SharedValueItem {
  id: string;
  title: string;
  description: string;
  topBorderClass: string;
  tagBgClass: string;
  label: string;
}

export const SHARED_VALUES: SharedValueItem[] = [
  {
    id: 'plain-language',
    label: '01',
    title: 'Plain language',
    description:
      'We write like people who sit in buyer reviews, not like a jargon manual. Every label tells you clearly what a number means.',
    topBorderClass: 'border-t-[#3b1d8f]',
    tagBgClass: 'bg-[#d9ccff] text-[#1d1440]',
  },
  {
    id: 'honest-numbers',
    label: '02',
    title: 'Honest numbers',
    description:
      "Where we estimate, we say so. We don't promise sales results.",
    topBorderClass: 'border-t-[#149b63]',
    tagBgClass: 'bg-[#9df0d3] text-[#0f3b2e]',
  },
  {
    id: 'built-for-buyers',
    label: '03',
    title: 'Built for buyers',
    description:
      'Spacing rules, per-unit rebates and clean PDF or Excel exports follow the way Australian retail reviews actually run.',
    topBorderClass: 'border-t-[#d4a017]',
    tagBgClass: 'bg-[#ffe58a] text-[#3f2d00]',
  },
  {
    id: 'your-plan-is-yours',
    label: '04',
    title: 'Your plan is yours',
    description:
      'You choose what to export and who you share it with. Your products, costs and promo dates stay private to your account.',
    topBorderClass: 'border-t-[#e0528a]',
    tagBgClass: 'bg-[#ff9ec4] text-[#1d1440]',
  },
];

export type AudienceId = 'brands' | 'wholesalers' | 'online' | 'creators';

export interface AudienceProfile {
  id: AudienceId;
  tabLabel: string;
  heading: string;
  eyebrow: string;
  summary: string;
  homeBullets: [string, string, string];
  pageParagraph: string;
  pageBullets: string[];
  ctaLabel: string;
  ctaAction: 'auth' | 'pricing';
  badgeClass: string;
}

export const AUDIENCE_PROFILES: AudienceProfile[] = [
  {
    id: 'brands',
    tabLabel: 'Supplier brands',
    heading: 'Supplier brands',
    eyebrow: 'Food, drink and grocery',
    summary:
      'For supplier brands, promotional planners and account managers selling into supermarkets or independent grocers who want one clear 52-week calendar.',
    homeBullets: [
      'Map every product (SKU) across 52 weeks and spot spacing clashes before submission.',
      'Check shelf price, landed cost, scan rebate and what you keep per unit.',
      'Export one clean PDF or Excel plan for buyers and your own team.',
    ],
    pageParagraph:
      'If you supply food, drink or household products into Australian supermarkets or independents, you know how quickly a promotion spreadsheet gets messy. RangeCraft puts your product costs, rebates and 52-week dates in one place so you walk into a review with clear numbers.',
    pageBullets: [
      'Line up promotions across all 52 weeks with your own spacing rules.',
      'See shelf price, cost, scan rebate and per-unit margin side by side.',
      'Flag clashes across your range before sending forms to a buyer.',
      'Download a clean PDF or Excel plan ready for category review meetings.',
    ],
    ctaLabel: 'Plan my supermarket calendar',
    ctaAction: 'auth',
    badgeClass: 'bg-[#d9ccff] text-[#1d1440]',
  },
  {
    id: 'wholesalers',
    tabLabel: 'Wholesalers',
    heading: 'Wholesalers and distributors',
    eyebrow: 'Larger ranges and stockists',
    summary:
      'For teams managing hundreds or thousands of SKUs across multiple brands without losing track of overlap or wholesale margin.',
    homeBullets: [
      'Hold up to 1,000 products on Growth or up to 5,000 on Enterprise.',
      'Catch overlapping deals across brands and sub-categories early.',
      'Share one agreed set of dates with sales reps, ops and retail stockists.',
    ],
    pageParagraph:
      'Running promotions across a wide wholesale catalogue means juggling overlapping deal windows and tight margins across many lines. RangeCraft gives your team one shared schedule so reps and stockists always work from the same dates.',
    pageBullets: [
      'Scale cleanly from 150 products up to 1,000 on Growth or 5,000 on Enterprise.',
      'Spot overlapping runs and thin wholesale margins across your whole range.',
      'Export clear spreadsheets and summaries for sales reps and stockists.',
    ],
    ctaLabel: 'Compare plans',
    ctaAction: 'pricing',
    badgeClass: 'bg-[#9df0d3] text-[#0f3b2e]',
  },
  {
    id: 'online',
    tabLabel: 'Online sellers',
    heading: 'Online sellers',
    eyebrow: 'Shopify and marketplaces',
    summary:
      'For store owners, advertisers and marketers planning Shopify or marketplace promos who want to check real margin before campaigns go live.',
    homeBullets: [
      'Test 15%, 20% or 30% off against unit cost, GST and optional freight or fees.',
      'Space out sales around EOFY, Black Friday and Christmas on one calendar.',
      'Keep wholesale stockist promos, ad calendars and online sales lined up together.',
    ],
    pageParagraph:
      'It is easy to run a weekend sale on Shopify or a marketplace and only notice afterwards that fees and discounts ate the profit. RangeCraft shows what you keep per unit beside your yearly sale calendar before you schedule a single campaign.',
    pageBullets: [
      'Check what you keep per unit after discount, unit cost and estimated fees.',
      'Plan EOFY, Black Friday and seasonal sales across the year without overlap.',
      'Keep retail stockist promos and online discounts aligned in one view.',
    ],
    ctaLabel: 'Plan my store sales',
    ctaAction: 'auth',
    badgeClass: 'bg-[#ffe58a] text-[#3f2d00]',
  },
  {
    id: 'creators',
    tabLabel: 'Etsy and creators',
    heading: 'Etsy and small creators',
    eyebrow: 'Small-batch and solo makers',
    summary:
      'Start free with one product, map out your next few sales and make sure a discount still pays for your materials and time.',
    homeBullets: [
      'Start free with 1 product and a 52-week calendar preview — no card needed.',
      'Pick a handful of calm, well-spaced sale weeks instead of guessing.',
      'See materials, estimated fees and what you keep in plain language.',
    ],
    pageParagraph:
      'You do not need a huge catalogue or a complicated spreadsheet to plan thoughtful sales. Start on the free plan with one hero product, sketch out your quarter, and check that every discount still pays for your materials and time.',
    pageBullets: [
      'Free plan covers 1 product with a calendar preview and no card required.',
      'Plan a few purposeful sales each quarter with breathing room between them.',
      'See a plain-language breakdown of price, costs and what you keep per item.',
    ],
    ctaLabel: 'Start free',
    ctaAction: 'auth',
    badgeClass: 'bg-[#ff9ec4] text-[#1d1440]',
  },
];

export interface PublicFaqItem {
  question: string;
  answer: string;
}

// Kept strictly identical to the Home FAQPage JSON-LD in src/shared/seoRoutes.ts
export const PUBLIC_FAQS: PublicFaqItem[] = [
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
];

export const WHAT_WE_DONT_CLAIM: string[] = [
  "We don't promise sales results. What a promotion sells depends on your product, your shelf spot, your buyer and your market.",
  "We don't pretend estimates are exact. Whenever RangeCraft fills in a cost you didn't enter, we label it clearly as an estimate.",
  "We don't invent testimonials, customer counts or partner logos. RangeCraft stands on its actual tools and the clarity of its numbers.",
];
