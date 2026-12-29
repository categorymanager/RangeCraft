import React, { useState } from 'react';
import {
  HelpCircle,
  BookOpen,
  Sparkles,
  TrendingUp,
  ArrowRight,
  ShieldAlert,
  Calendar,
  Calculator,
  MessageCircle,
  Lightbulb,
} from 'lucide-react';

interface ResourcesHubViewProps {
  onNavigateTab: (tab: any) => void;
  onOpenAuthModal: () => void;
  isAuthenticated: boolean;
}

interface ResourceArticle {
  id: string;
  question: string;
  category: string;
  readTime: string;
  summary: string;
  content: string[];
  actionLabel: string;
  targetTab: string;
}

export const ResourcesHubView: React.FC<ResourcesHubViewProps> = ({
  onNavigateTab,
  onOpenAuthModal,
  isAuthenticated,
}) => {
  const [activeArticleId, setActiveArticleId] = useState<string>('article-1');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const articles: ResourceArticle[] = [
    {
      id: 'article-1',
      question: 'Are 25% store-wide promos actually killing your repeat customer lifetime value?',
      category: 'Pricing Psychology & Margin',
      readTime: '4 min read',
      summary: 'Why constant discounting trains buyers to wait for markdowns—and how smarter timing and bundle mechanics protect brand equity.',
      content: [
        'We have all been there. Sales slow down for two weeks, panic sets in, and you slap a 25% off banner across your homepage or Amazon store. For three days, revenue spikes. Then, crickets.',
        'Here is the counterintuitive truth: When you discount too often, you are not acquiring loyal customers—you are renting bargain hunters. Worse still, your repeat buyers start feeling foolish for paying full price last Tuesday.',
        'Think outside the box: Instead of slashing your headline price by 25%, what if you maintained your premium positioning while offering exclusive bundled value or early access to seasonal hero SKUs? When you model your net margin in RangeCraft before launching a promo, you quickly see whether that 25% drop leaves you enough cash to cover your unit cost, freight, and 10% GST.'
      ],
      actionLabel: 'Check Net Margin in Simulator',
      targetTab: 'breakeven-basket',
    },
    {
      id: 'article-2',
      question: 'Why planning your 52-week promotional calendar in October prevents January cash flow crunches.',
      category: 'Supply Chain & Cash Flow',
      readTime: '5 min read',
      summary: 'How retail buyer lead times, manufacturing runs, and seasonal promo spacing connect your Q3/Q4 revenue directly to Q1 stability.',
      content: [
        'Most growing FMCG brands and marketplace sellers plan promotions month-to-month. By the time January arrives, inventory is either sitting dead in a warehouse or sold out three days before a major campaign goes live.',
        'Strategic planning isn’t corporate bureaucracy; it is your ultimate cash flow shield. When you map 52 weeks in advance, you spot manufacturing lead times and stock gaps before orders ship.',
        'Imagine knowing in July that your November promotional hero SKU requires 4,200 units, while your current stock on hand is only 1,600. That two-month warning saves you from costly air freight and emergency stockouts.'
      ],
      actionLabel: 'Explore 52-Week Calendar',
      targetTab: 'calendar',
    },
    {
      id: 'article-3',
      question: 'The hidden math of retail rebates: what $10,000 in co-op spend really costs your bottom line.',
      category: 'Wholesale & Trade Spend',
      readTime: '6 min read',
      summary: 'Decoding scan rates, over-and-above vendor allowances, and the true cost of supermarket or marketplace promotional participation.',
      content: [
        'When a retail buyer or wholesale partner asks for a 3% scan rebate plus $5,000 in catalog co-op spend, the handshake feels great. But have you calculated your true net margin after those deductions?',
        'Too many founders look at gross revenue and forget that trade spend compounds. If your gross margin is 42%, a 5% unbudgeted rebate doesn’t just slice 5% off revenue—it eats nearly 12% of your net operating profit.',
        'RangeCraft was built by FMCG buyer veterans to make this math crystal clear. You can simulate scan rates and over-and-above spend instantly so you enter supplier negotiations with absolute confidence.'
      ],
      actionLabel: 'Simulate Trade Spend & Rebates',
      targetTab: 'commercial-insights',
    },
    {
      id: 'article-4',
      question: 'How Shopify and Etsy creators can run flash sales without training buyers to wait for discounts.',
      category: 'E-Commerce & DTC Growth',
      readTime: '4 min read',
      summary: 'Leveraging scarcity, micro-cohort timing, and value-add mechanics instead of margin-destroying markdown wars.',
      content: [
        'If you sell on Shopify, Etsy, or independent marketplaces, you compete against algorithmic noise. The knee-jerk reaction is to discount constantly to maintain conversion rates.',
        'What if you shifted from "discounting" to "event staging"? Tie promotions to genuine moments—new harvest batches, milestone drops, or limited-edition collaborations with a hard expiration.',
        'Use RangeCraft’s promotion builder to test different discount depths (e.g. 15% vs 20%) alongside your actual cost of goods sold (COGS) so you never give away your hard-earned profit for volume that doesn’t convert.'
      ],
      actionLabel: 'Build a Smarter Promo Plan',
      targetTab: 'promotion-builder',
    },
    {
      id: 'article-5',
      question: 'What happens when two of your best SKUs compete for the exact same promotion week?',
      category: 'Category Cannibalization & Clashes',
      readTime: '4 min read',
      summary: 'Avoiding brand self-cannibalization and ensuring your promotional calendar gives every hero product room to breathe.',
      content: [
        'It is a classic growth trap: You put your Top 3 SKUs on promotion during the exact same fortnight because "it is a big shopping holiday." Instead of multiplying sales, they split your customer’s basket and cannibalize each other’s full-price margin.',
        'Smart category management requires proper hiatus spacing. Just like a professional chef balances flavors, a commercial planner spaces out hero promotions so customers discover new products without margin overlap.',
        'RangeCraft’s custom rules engine automatically flags SKU clashes, margin floors, and tight promotional spacing before your team or retail partners lock in commitments.'
      ],
      actionLabel: 'Check Custom Clash Guard',
      targetTab: 'clashes',
    },
  ];

  const filteredArticles = articles.filter((art) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      art.question.toLowerCase().includes(q) ||
      art.summary.toLowerCase().includes(q) ||
      art.category.toLowerCase().includes(q)
    );
  });

  const activeArticle = articles.find((a) => a.id === activeArticleId) || articles[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8 animate-fade-in">
        {/* Header Hero */}
        <div className="bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-800 text-white rounded-3xl p-6 sm:p-10 shadow-xl relative overflow-hidden">
          <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Conversational Commercial Insights</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
              Plan your promotions. Time them well. Think outside the box.
            </h1>
            <p className="text-sm sm:text-base text-blue-100 leading-relaxed">
              For FMCG brands, marketplace online sellers, Shopify operators, and Etsy creators. We break down the unspoken commercial truths of pricing, trade spend, and 52-week momentum in plain English—zero jargon.
            </p>
          </div>
        </div>

        {/* Search & Main Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Article List / Navigation */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
              <div className="relative">
                <HelpCircle className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search buyer questions & guides..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-2">
                {filteredArticles.map((art) => {
                  const isActive = art.id === activeArticleId;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => setActiveArticleId(art.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1.5 ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700 shadow-xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {art.category}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{art.readTime}</span>
                      </div>
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {art.question}
                      </h2>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Article Detail */}
          <div className="lg:col-span-7">
            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-xs font-bold">
                  <Lightbulb className="w-3.5 h-3.5" />
                  {activeArticle.category}
                </span>
                <span className="text-xs font-mono text-slate-400">{activeArticle.readTime}</span>
              </div>

              <div className="space-y-4">
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">
                  {activeArticle.question}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 font-medium italic border-l-4 border-blue-500 pl-4 py-1">
                  "{activeArticle.summary}"
                </p>
              </div>

              <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-2">
                {activeArticle.content.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>

              <div className="pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                <div className="text-xs text-slate-500">
                  Ready to test this in your own commercial range?
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab(activeArticle.targetTab)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg cursor-pointer"
                >
                  <span>{activeArticle.actionLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Conversational Banner */}
        <div className="bg-slate-900 text-white rounded-3xl p-8 text-center space-y-4 shadow-xl">
          <h3 className="text-lg sm:text-2xl font-bold">Stop guessing your margins. Start planning with retail buyer know-how.</h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl mx-auto leading-relaxed">
            RangeCraft calculates 1/11th AUD GST, true net margins after rebates, stock vs promo demand, and custom clash rules in one honest workspace.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('catalog')}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Explore Free Sample Range
            </button>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Sign In Free
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
