import React, { useState, useMemo } from 'react';
import { AppTab, WeekPromotion, Product, StrategyKPIs, ThemeMode, UserProfile } from '../types';
import { safeFetch } from '../utils/api';
import { formatAud, formatNumber, formatPrice } from '../utils/formatters';
import { WorkspacePageHero } from './WorkspacePageHero';
import { EmptyRangeNoticeCard } from './EmptyRangeNoticeCard';
import { RangeCraftLogo } from './RangeCraftLogo';
import {
  buildJbpReportDataset,
  QUARTER_META,
  type QuarterKey,
  type NormalizedPromoRow,
} from '../shared/jbpReportModel';
import { generateExecutiveJbpPdf } from '../utils/exportGenerators';
import {
  FileText,
  Sparkles,
  Download,
  Printer,
  CheckCircle2,
  Copy,
  Check,
  Search,
  ExternalLink,
  Layers,
  RefreshCw,
  DollarSign,
  ShieldCheck,
  Award,
  Lock,
  Zap,
  FileSpreadsheet,
  Presentation,
  AlertTriangle,
  ArrowRight,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';

interface ExecutiveReportViewProps {
  promotions: WeekPromotion[];
  products: Product[];
  kpis: StrategyKPIs;
  onExportCsv: () => void;
  onOpenWeekStudio?: (weekNum: number) => void;
  userProfile?: UserProfile | null;
  onUnlockExport?: (exportId: string, itemName: string, priceAud: number) => void;
  currentTheme?: ThemeMode;
  onSelectTab?: (tab: AppTab) => void;
  onOpenPricingModal?: () => void;
  onAddSku?: () => void;
  onImportCsv?: () => void;
}

const STEP_ITEMS: Array<{ step: 1 | 2 | 3 | 4; id: string; code: string; label: string }> = [
  { step: 1, id: 'jbp-page-01', code: '01', label: 'Targets' },
  { step: 2, id: 'jbp-page-02', code: '02', label: 'Seasonality & Rules' },
  { step: 3, id: 'jbp-page-03', code: '03', label: '52-Week Calendar' },
  { step: 4, id: 'jbp-page-04', code: '04', label: 'SKU Actions' },
];

export const ExecutiveReportView: React.FC<ExecutiveReportViewProps> = ({
  promotions,
  products,
  kpis,
  onExportCsv,
  onOpenWeekStudio,
  userProfile,
  onUnlockExport,
  currentTheme = 'light',
  onSelectTab,
  onAddSku,
  onImportCsv,
}) => {
  const isLight = currentTheme.includes('light');

  const isPro = userProfile?.subscriptionTier === 'pro_planner' || userProfile?.subscriptionTier === 'enterprise_tier';
  const isUnlockedPdf = isPro || userProfile?.unlockedExports?.includes('white_label_pdf');
  const isUnlockedExcel = isPro || userProfile?.unlockedExports?.includes('excel_trade_planner');
  const isUnlockedDeck = isPro || userProfile?.unlockedExports?.includes('white_label_pdf');

  // Strategic memo & branding configuration state
  const [strategicObjective, setStrategicObjective] = useState<string>('Balanced Growth & Margin Governance');
  const [retailerChannel, setRetailerChannel] = useState<string>(
    'Australian National Retail Channels (Grocery, Hardware, Electronics)'
  );
  const [preparedBy, setPreparedBy] = useState<string>(
    userProfile?.companyName || userProfile?.displayName || 'National Merchandising & Commercial Strategy Division'
  );
  const [targetYear, setTargetYear] = useState<number>(2026);
  const [brandingMode, setBrandingMode] = useState<'rangecraft' | 'white_label'>('rangecraft');
  const [customBrandName, setCustomBrandName] = useState<string>(userProfile?.companyName || 'Commercial Partner');
  const [customBrandTagline, setCustomBrandTagline] = useState<string>('Executive Joint Business Plan');
  const [gstDisplayMode, setGstDisplayMode] = useState<'inc_gst' | 'ex_gst'>('inc_gst');

  // Planning assumptions (editable, clearly labeled as illustrative)
  const [baseMultiplier, setBaseMultiplier] = useState<number>(0.75);
  const [stretchMultiplier, setStretchMultiplier] = useState<number>(1.2);
  const [minMarginFloorPercent, setMinMarginFloorPercent] = useState<number>(25);

  // AI Generation State
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiBriefing, setAiBriefing] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [pdfSuccess, setPdfSuccess] = useState(false);

  // Page 04 Table Filter & Search State (screen-only; print always outputs full reconciled 52 weeks)
  const [selectedQuarter, setSelectedQuarter] = useState<'all' | QuarterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'week' | 'revenue' | 'margin' | 'units'>('week');

  // Single source of truth dataset reconciled across Pages 01-04
  const dataset = useMemo(
    () =>
      buildJbpReportDataset({
        promotions,
        products,
        kpis,
        baseMultiplier,
        stretchMultiplier,
        minMarginFloorPercent,
      }),
    [promotions, products, kpis, baseMultiplier, stretchMultiplier, minMarginFloorPercent]
  );

  const { rows: allRows, totals, quarters, scenarios } = dataset;

  const isExGst = gstDisplayMode === 'ex_gst';
  const gstScale = isExGst ? 10 / 11 : 1;
  const gstTag = isExGst ? 'ex. GST' : 'inc. GST';
  const fmtMoney = (incGstValue: number) => formatAud(incGstValue * gstScale);
  const fmtUnitPrice = (incGstValue: number) => formatPrice(incGstValue * gstScale);

  const brandDisplayName =
    brandingMode === 'white_label' ? customBrandName.trim() || 'Commercial Partner' : 'RangeCraft';
  const brandDisplayTagline =
    brandingMode === 'white_label'
      ? customBrandTagline.trim() || 'Executive Joint Business Plan'
      : 'AU Joint Business Planning Studio';

  const dateStr = useMemo(
    () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }),
    []
  );

  // Filtered & Sorted Rows for Page 04 on-screen exploration
  const filteredRows = useMemo(() => {
    return allRows
      .filter((r) => {
        if (selectedQuarter !== 'all' && r.quarter !== selectedQuarter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            r.campaignTheme.toLowerCase().includes(q) ||
            r.eventLabel.toLowerCase().includes(q) ||
            r.skuCode.toLowerCase().includes(q) ||
            r.cleanProductName.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            r.mechanicSummary.toLowerCase().includes(q) ||
            r.weekId.toLowerCase().includes(q) ||
            `week ${r.weekNumber}`.includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'revenue') return b.projectedRevenueAud - a.projectedRevenueAud;
        if (sortBy === 'margin') return b.projectedMarginPercent - a.projectedMarginPercent;
        if (sortBy === 'units') return b.projectedUnits - a.projectedUnits;
        return a.weekNumber - b.weekNumber;
      });
  }, [allRows, selectedQuarter, searchQuery, sortBy]);

  const isTableFiltered = selectedQuarter !== 'all' || searchQuery.trim().length > 0 || sortBy !== 'week';

  const scrollToPage = (elementId: string) => {
    const el = document.getElementById(elementId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // AI Briefing Generator Call (preserved contract)
  const handleGenerateAiBriefing = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      const result = await safeFetch<any>('/api/generate-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promotions: promotions.slice(0, 16),
          kpis,
          focusObjective: strategicObjective,
          retailerName: retailerChannel,
          year: targetYear,
          preparedBy,
        }),
      });
      setAiBriefing(result);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Briefing generator encountered an error.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Build unified Markdown Memo from live reconciled dataset
  const buildMarkdownMemo = (includeFullSchedule: boolean) => {
    const objectives =
      aiBriefing?.keyObjectives || [
        `Deliver AUD ${formatAud(totals.revenueIncGst)} (inc. GST) / ${formatAud(totals.revenueExGst)} (ex. GST) promotional turnover at ${totals.blendedMarginPercent.toFixed(1)}% blended margin.`,
        `Capture seasonal demand peaks across Q1–Q4 (${quarters.map((q) => `${q.quarter} peak ${q.peakWeekId}`).join(', ')}).`,
        `Maintain 4-week regular price hiatus & ${minMarginFloorPercent}% margin floor governance (${totals.clashesCount} active clashes detected).`,
        `Coordinate AUD ${formatAud(totals.tradeSpendCoOpAud)} in trade co-op / scan rebate marketing support.`,
      ];

    const header = `# ${aiBriefing?.documentTitle || `${targetYear} Executive JBP & 52-Week Commercial Plan`}
**Brand:** ${brandDisplayName} · ${brandDisplayTagline}
**Prepared by:** ${preparedBy}
**Retail Target Channels:** ${retailerChannel}
**Strategic Focus:** ${strategicObjective}
**Date:** ${dateStr}
**Flow:** 01 Targets → 02 Seasonality & Rules → 03 52-Week Calendar → 04 SKU Actions

---

## 01. Targets & Scorecard (AUD, 1/11th GST Split)
- Projected Annual Turnover (inc. GST): AUD ${formatAud(totals.revenueIncGst)}
- GST Component (1/11th): AUD ${formatAud(totals.revenueGst)}
- Projected Annual Turnover (ex. GST): AUD ${formatAud(totals.revenueExGst)}
- Blended Promotional Margin: ${totals.blendedMarginPercent.toFixed(1)}% (Gross Profit: AUD ${formatAud(totals.grossProfitIncGst)} inc. GST / ${formatAud(totals.grossProfitExGst)} ex. GST)
- Expected Growth / Lift: ${totals.overallLiftPercent >= 0 ? '+' : ''}${totals.overallLiftPercent.toFixed(1)}% (+${formatNumber(totals.incrementalUnitsEst)} est. incremental units)
- Trade Co-Op / Scan Rebate Support: AUD ${formatAud(totals.tradeSpendCoOpAud)} (co-op = fixed placement/display investment; scan rebate = per-unit marketing/advertising support reconciled to actual POS scans)
- Plan Reconciliation: ${totals.isReconciled ? 'RECONCILED ($0 variance vs KPI totals)' : `Variance AUD ${formatAud(totals.varianceVsKpiRevenue)}`}

${aiBriefing?.executiveThesis || `This ${targetYear} Joint Business Plan sequences targets, seasonal governance, 52-week timing, and reconciled SKU actions for ${retailerChannel}. Active promotional schedule sums to AUD ${formatAud(totals.revenueIncGst)} inc. GST across ${totals.activeWeeksCount} active weeks (${totals.uniqueHeroSkusCount} hero SKUs) with ${totals.clashesCount} active rule clashes.`}

### Key Strategic Objectives
${objectives.map((o: string) => `- ${o}`).join('\n')}

## 02. Seasonality & Pricing Governance
${quarters
  .map(
    (q) =>
      `- **${q.quarter} (${q.meta.weekRange} · ${q.meta.seasonLabel}):** AUD ${formatAud(q.revenueIncGst)} (${q.sharePercent}% share) · ${q.blendedMarginPercent.toFixed(1)}% margin · Peak ${q.peakWeekId} · Mechanics: ${q.topMechanics.join(', ') || 'None'}`
  )
  .join('\n')}
- **Governance:** 4-week hiatus breaches: ${totals.hiatusBreachesCount} · Below ${minMarginFloorPercent}% margin floor: ${totals.marginFloorBreachesCount} weeks · Active clashes: ${totals.clashesCount}.

## 03. Scenario Forecast Outcomes (Illustrative Multipliers)
${scenarios
  .map(
    (s) =>
      `- **${s.label} (${s.multiplier.toFixed(2)}×):** AUD ${formatAud(s.revenueIncGst)} inc. GST · ${formatAud(s.revenueExGst)} ex. GST · ${formatNumber(s.totalUnits)} units · Peak wk ${formatNumber(s.peakWeekUnits)} units · Buffer ${formatNumber(s.stockCoverBufferUnits)} units`
  )
  .join('\n')}`;

    if (!includeFullSchedule) {
      return `${header}\n\n*Footnote: AUD figures shown with 1/11th GST split where applicable. Scenario multipliers (${baseMultiplier.toFixed(2)}× Base / ${stretchMultiplier.toFixed(2)}× Stretch), stock buffers, and working capital estimates are illustrative planning assumptions.*`.trim();
    }

    const scheduleTable = `

## 04. Full 52-Week SKU Execution & Buyer Actions
| Week | Qtr | Theme / Event | Hero SKU | Product | Mechanic | RRP | Promo ea | Disc % | Units | Revenue (inc. GST) | Margin % | Action |
|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---|
${allRows
  .map(
    (r) =>
      `| ${r.weekId} | ${r.quarter} | ${r.eventLabel || r.campaignTheme} | ${r.skuCode} | ${r.shortProductName}${r.secondaryCount > 0 ? ` (+${r.secondaryCount} more)` : ''} | ${r.mechanicSummary} | $${r.rrp.toFixed(2)} | $${r.unitPromoPrice.toFixed(2)} | ${r.discountBadgeLabel} | ${formatNumber(r.projectedUnits)} | $${Math.round(r.projectedRevenueAud).toLocaleString('en-AU')} | ${r.projectedMarginPercent.toFixed(1)}% | ${r.buyerAction} |`
  )
  .join('\n')}
| **TOTAL** | **FY** | **${totals.activeWeeksCount} active weeks** | — | **${totals.uniqueHeroSkusCount} hero SKUs** | — | — | — | — | **${formatNumber(totals.totalUnits)}** | **$${Math.round(totals.revenueIncGst).toLocaleString('en-AU')}** | **${totals.blendedMarginPercent.toFixed(1)}%** | — |

*Footnote: Australian GST (10%) is included in RRP/promo retail values; GST component = Total inc. GST ÷ 11. Multi-buy discounts are normalised to effective per-unit savings against single-unit RRP. Scenario multipliers (${baseMultiplier.toFixed(2)}× Base / ${stretchMultiplier.toFixed(2)}× Stretch) and buffer estimates are illustrative planning assumptions.*`;

    return `${header}${scheduleTable}`.trim();
  };

  const handleCopyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownMemo(false));
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 3000);
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
    }
  };

  const handleDownloadMarkdown = () => {
    const memoContent = buildMarkdownMemo(true);
    const blob = new Blob([memoContent], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${brandingMode === 'white_label' ? brandDisplayName.replace(/[^a-z0-9]+/gi, '_') : 'RangeCraft_AU'}_JBP_Briefing_${targetYear}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadDirectPdf = () => {
    if (!isUnlockedPdf && onUnlockExport) {
      onUnlockExport('white_label_pdf', 'White-Label JBP Executive Strategy PDF Report', 19);
      return;
    }
    const safePrefix =
      brandingMode === 'white_label'
        ? brandDisplayName.replace(/[^a-z0-9]+/gi, '_')
        : 'RangeCraft_AU';
    generateExecutiveJbpPdf(
      aiBriefing || {},
      kpis,
      promotions,
      products,
      `${safePrefix}_Executive_JBP_Deck_${targetYear}.pdf`,
      userProfile,
      {
        brandingMode,
        customBrandName,
        customBrandTagline,
        preparedBy,
        retailerChannel,
        strategicObjective,
        targetYear,
        baseMultiplier,
        stretchMultiplier,
        minMarginFloorPercent,
        gstDisplayMode,
      }
    );
    setPdfSuccess(true);
    setTimeout(() => setPdfSuccess(false), 3000);
  };

  const handleExportPdfPrint = () => {
    if (!isUnlockedPdf && onUnlockExport) {
      onUnlockExport('white_label_pdf', 'White-Label JBP Executive Strategy PDF Report', 19);
      return;
    }
    handlePrint();
  };

  const handleExportExcelPlanner = () => {
    if (!isUnlockedExcel && onUnlockExport) {
      onUnlockExport('excel_trade_planner', '52-Week Master Trade Excel / CSV Model', 19);
      return;
    }
    onExportCsv();
  };

  const handleExportPitchDeck = () => {
    if (!isUnlockedDeck && onUnlockExport) {
      onUnlockExport('white_label_pdf', 'JBP Executive Strategy PDF', 19);
      return;
    }
    handleDownloadMarkdown();
  };

  // Visual theme tokens tailored to RangeCraft palette on screen, pure white/indigo on print
  const sheetClass = isLight
    ? 'jbp-sheet rounded-3xl border border-[#d9ccff] bg-white text-[#1d1440] shadow-[0_12px_36px_rgba(29,20,64,0.08)] p-5 sm:p-8 space-y-5'
    : 'jbp-sheet rounded-3xl border border-[#32285a] bg-[#141028] text-[#f3effe] shadow-[0_12px_36px_rgba(0,0,0,0.35)] p-5 sm:p-8 space-y-5 print:bg-white print:text-[#1d1440]';

  const subtleCardClass = isLight
    ? 'rounded-2xl border border-[#e5dcff] bg-[#f7f4ff] text-[#1d1440]'
    : 'rounded-2xl border border-[#2f2554] bg-[#1b1536] text-[#f3effe] print:bg-[#f7f4ff] print:border-[#d9ccff] print:text-[#1d1440]';

  const mutedTextClass = isLight
    ? 'text-[#463a70]'
    : 'text-[#bfb4e8] print:text-[#463a70]';

  const dimTextClass = isLight
    ? 'text-[#61558c]'
    : 'text-[#9d90cc] print:text-[#61558c]';

  const tableBorderClass = isLight
    ? 'border-[#e5dcff]'
    : 'border-[#2d2450] print:border-[#d9ccff]';

  // Reusable Header (div, NOT <header>, so @media print never hides it)
  const renderPageHeader = (activeStep: 1 | 2 | 3 | 4, pageTitle: string, pageSubtitle: string) => (
    <div className="space-y-3 pb-4 border-b-2 border-[#3b1d8f]/20 print:border-[#3b1d8f]/35 jbp-avoid-break">
      {/* Top indigo brand strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {brandingMode === 'rangecraft' ? (
            <RangeCraftLogo
              variant="spoke"
              size="sm"
              themeVariant={isLight ? 'light' : 'white'}
              className="print:hidden"
            />
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#3b1d8f]" />
              <span className="font-display font-bold text-sm sm:text-base tracking-tight">
                {brandDisplayName}
              </span>
            </div>
          )}
          {brandingMode === 'rangecraft' && (
            <div className="hidden print:flex items-center gap-2">
              <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 text-[#3b1d8f]" aria-hidden="true">
                <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="3.77" y1="7.25" x2="20.23" y2="16.75" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="20.23" y1="7.25" x2="3.77" y2="16.75" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <span className="font-display font-semibold text-sm text-[#1d1440]">RangeCraft</span>
            </div>
          )}
          <span className={`text-[11px] font-medium truncate ${dimTextClass}`}>
            {brandDisplayTagline} · {targetYear} · {dateStr}
          </span>
        </div>

        <span
          className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
            isLight
              ? 'bg-[#efe9ff] text-[#3b1d8f] border-[#d9ccff]'
              : 'bg-[#3b1d8f]/30 text-[#d9ccff] border-[#5134a6] print:bg-[#efe9ff] print:text-[#3b1d8f] print:border-[#d9ccff]'
          }`}
        >
          Page 0{activeStep} of 04
        </span>
      </div>

      {/* 4-Step Breadcrumb Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="tablist" aria-label="JBP Deck flow">
        {STEP_ITEMS.map((item) => {
          const isActive = item.step === activeStep;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToPage(item.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-1 border transition-colors cursor-pointer text-left ${
                isActive
                  ? 'bg-[#3b1d8f] text-white border-[#3b1d8f] shadow-xs'
                  : isLight
                  ? 'bg-[#f7f4ff] text-[#463a70] border-[#e5dcff] hover:border-[#3b1d8f]/40'
                  : 'bg-[#1c1638] text-[#bfb4e8] border-[#2f2554] hover:border-[#5b3ec2] print:bg-[#f7f4ff] print:text-[#463a70] print:border-[#e5dcff]'
              }`}
            >
              <span className="truncate">
                <span className={`font-mono mr-1 ${isActive ? 'text-[#ffe58a]' : 'opacity-70'}`}>
                  {item.code}
                </span>
                {item.label}
              </span>
              {item.step < 4 && (
                <ArrowRight className={`w-3 h-3 shrink-0 hidden sm:inline ${isActive ? 'text-white/80' : 'opacity-40'}`} />
              )}
            </button>
          );
        })}
      </div>

      {/* Title + Pinned 3-Chip KPI Anchor */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight leading-tight">
            {pageTitle}
          </h2>
          <p className={`text-xs mt-0.5 ${mutedTextClass}`}>{pageSubtitle}</p>
        </div>

        {/* Pinned 3-chip KPI anchor */}
        <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2 shrink-0">
          <div
            className={`px-3 py-1.5 rounded-xl border text-right ${
              isLight
                ? 'bg-[#efe9ff] border-[#d9ccff]'
                : 'bg-[#211942] border-[#3d2d73] print:bg-[#efe9ff] print:border-[#d9ccff]'
            }`}
          >
            <div className={`text-[9px] font-bold uppercase tracking-wider ${dimTextClass}`}>
              Turnover ({gstTag})
            </div>
            <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#3b1d8f] dark:text-[#d9ccff] print:text-[#3b1d8f]">
              AUD {fmtMoney(totals.revenueIncGst)}
            </div>
          </div>

          <div
            className={`px-3 py-1.5 rounded-xl border text-right ${
              isLight
                ? 'bg-[#e0f8ef] border-[#9df0d3]'
                : 'bg-[#0e3629] border-[#1f6a4f] print:bg-[#e0f8ef] print:border-[#9df0d3]'
            }`}
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#0f3b2e] dark:text-[#9df0d3] print:text-[#0f3b2e]">
              Blended Margin
            </div>
            <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#149b63] dark:text-[#9df0d3] print:text-[#0f3b2e]">
              {totals.blendedMarginPercent.toFixed(1)}%
            </div>
          </div>

          <div
            className={`px-3 py-1.5 rounded-xl border text-right ${
              totals.clashesCount === 0
                ? isLight
                  ? 'bg-[#e0f8ef] border-[#9df0d3]'
                  : 'bg-[#0e3629] border-[#1f6a4f] print:bg-[#e0f8ef] print:border-[#9df0d3]'
                : isLight
                ? 'bg-[#ffebed] border-[#ffb8bf]'
                : 'bg-[#42151d] border-[#7a2332] print:bg-[#ffebed] print:border-[#ffb8bf]'
            }`}
          >
            <div
              className={`text-[9px] font-bold uppercase tracking-wider ${
                totals.clashesCount === 0
                  ? 'text-[#0f3b2e] dark:text-[#9df0d3] print:text-[#0f3b2e]'
                  : 'text-[#8c1d2a] dark:text-[#ffb8bf] print:text-[#8c1d2a]'
              }`}
            >
              Active Clashes
            </div>
            <div
              className={`font-mono tabular-nums text-xs sm:text-sm font-bold ${
                totals.clashesCount === 0
                  ? 'text-[#149b63] dark:text-[#9df0d3] print:text-[#0f3b2e]'
                  : 'text-[#ff3b4a] dark:text-[#ff9aa3] print:text-[#d92d41]'
              }`}
            >
              {totals.clashesCount} {totals.clashesCount === 1 ? 'clash' : 'clashes'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Reusable bottom bridge callout + assumption footnote (div, NOT <footer>)
  const renderPageBridge = (feedsFrom: string, feedsInto: string, extraFootnote?: string) => (
    <div className="pt-3 border-t border-[#d9ccff] dark:border-[#2f2554] print:border-[#d9ccff] space-y-1.5 jbp-avoid-break">
      <div
        className={`px-3 py-2 rounded-xl border text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
          isLight
            ? 'bg-[#f7f4ff] border-[#e5dcff] text-[#1d1440]'
            : 'bg-[#1c1638] border-[#2f2554] text-[#ede8fc] print:bg-[#f7f4ff] print:border-[#e5dcff] print:text-[#1d1440]'
        }`}
      >
        <span>
          <strong className="text-[#3b1d8f] dark:text-[#c7b3ff] print:text-[#3b1d8f] uppercase text-[9.5px] tracking-wider mr-1.5">
            Feeds from:
          </strong>
          {feedsFrom}
        </span>
        <span className="sm:text-right">
          <strong className="text-[#149b63] dark:text-[#9df0d3] print:text-[#0f3b2e] uppercase text-[9.5px] tracking-wider mr-1.5">
            Feeds into:
          </strong>
          {feedsInto}
        </span>
      </div>
      <div className={`text-[9.5px] leading-snug ${dimTextClass}`}>
        <strong>GST &amp; Assumptions:</strong> AUD retail figures include 10% Australian GST by default (GST component = Total inc. GST ÷ 11).
        Multi-buy promos are normalised to effective unit savings vs single-unit RRP.
        {extraFootnote ? ` ${extraFootnote}` : ''}
      </div>
    </div>
  );

  const renderExecutionRow = (row: NormalizedPromoRow) => {
    const qMeta = QUARTER_META[row.quarter];
    const hasClash = row.clashCount > 0;
    const isBelowFloor = !row.isPromoSkipped && row.projectedMarginPercent < minMarginFloorPercent;
    return (
      <tr
        key={`wk-${row.weekNumber}`}
        className={`border-b ${tableBorderClass} transition-colors ${
          hasClash
            ? isLight
              ? 'bg-[#fff5f6]'
              : 'bg-[#36151c]/50 print:bg-[#fff5f6]'
            : row.isMajorRetailMoment
            ? isLight
              ? 'bg-[#fcfaff]'
              : 'bg-[#1e173b]/60 print:bg-[#f7f4ff]'
            : ''
        } hover:bg-[#efe9ff]/50 dark:hover:bg-[#231b45]/60 print:hover:bg-transparent`}
      >
        {/* Week ID + Quarter badge */}
        <td className="py-1.5 px-2 align-top whitespace-nowrap">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono"
              style={{ backgroundColor: qMeta.bgHex, color: qMeta.inkHex }}
            >
              {row.quarter}
            </span>
            <span className="font-mono font-bold text-[11px]">{row.weekId}</span>
            {hasClash && <AlertTriangle className="w-3 h-3 text-[#ff3b4a] shrink-0" />}
          </div>
          <div className={`text-[9px] font-mono ${dimTextClass}`}>{row.startDate}</div>
        </td>

        {/* Theme / Event */}
        <td className="py-1.5 px-2 align-top max-w-[155px]">
          <div className="text-[11px] font-semibold leading-tight truncate">
            {row.eventLabel || row.campaignTheme}
          </div>
          {row.eventLabel && (
            <div className={`text-[9px] truncate ${dimTextClass}`}>{row.campaignTheme}</div>
          )}
        </td>

        {/* Clean Hero SKU + Short Title */}
        <td className="py-1.5 px-2 align-top max-w-[190px]">
          <div className="flex items-center gap-1 flex-wrap">
            <span className={`font-mono text-[9.5px] font-semibold ${mutedTextClass}`}>
              {row.skuCode}
            </span>
            {row.secondaryCount > 0 && (
              <span
                className={`text-[8.5px] font-bold px-1 py-0 rounded ${
                  isLight
                    ? 'bg-[#efe9ff] text-[#3b1d8f]'
                    : 'bg-[#3b1d8f]/40 text-[#d9ccff] print:bg-[#efe9ff] print:text-[#3b1d8f]'
                }`}
              >
                +{row.secondaryCount} more
              </span>
            )}
          </div>
          <div className="text-[10.5px] leading-tight truncate" title={row.cleanProductName}>
            {row.shortProductName}
          </div>
        </td>

        {/* Mechanic (fixed multi-buy pack vs unit display) */}
        <td className="py-1.5 px-2 align-top whitespace-nowrap">
          <div className="text-[10.5px] font-semibold">{row.mechanicSummary}</div>
          <div className="mt-0.5">
            <span
              className={`inline-block font-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                row.isPromoSkipped
                  ? 'bg-slate-200 text-slate-700'
                  : row.effectiveDiscountPct >= 30
                  ? 'bg-[#ffebed] text-[#d92d41]'
                  : 'bg-[#efe9ff] text-[#3b1d8f]'
              }`}
            >
              {row.discountBadgeLabel}
            </span>
          </div>
        </td>

        {/* Right-aligned Numeric Columns */}
        <td className="py-1.5 px-2 align-top text-right font-mono tabular-nums text-[10.5px] whitespace-nowrap">
          {row.isPromoSkipped ? '—' : fmtUnitPrice(row.rrp)}
        </td>
        <td className="py-1.5 px-2 align-top text-right font-mono tabular-nums text-[10.5px] font-semibold whitespace-nowrap">
          {row.isPromoSkipped ? '—' : fmtUnitPrice(row.unitPromoPrice)}
        </td>
        <td className="py-1.5 px-2 align-top text-right font-mono tabular-nums text-[10.5px] whitespace-nowrap">
          {row.isPromoSkipped ? '0' : formatNumber(row.projectedUnits)}
        </td>
        <td className="py-1.5 px-2 align-top text-right font-mono tabular-nums text-[10.5px] font-semibold whitespace-nowrap">
          {row.isPromoSkipped ? '—' : fmtMoney(row.projectedRevenueAud)}
        </td>
        <td
          className={`py-1.5 px-2 align-top text-right font-mono tabular-nums text-[10.5px] font-bold whitespace-nowrap ${
            row.isPromoSkipped
              ? dimTextClass
              : isBelowFloor
              ? 'text-[#f16341]'
              : 'text-[#149b63] dark:text-[#7ee8be] print:text-[#0f3b2e]'
          }`}
        >
          {row.isPromoSkipped ? '—' : `${row.projectedMarginPercent.toFixed(1)}%`}
        </td>

        {/* Buyer Action */}
        <td className="py-1.5 px-2 align-top whitespace-nowrap">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded border ${
                hasClash
                  ? 'bg-[#ffebed] text-[#8c1d2a] border-[#ffb8bf]'
                  : isBelowFloor
                  ? 'bg-[#fff4d1] text-[#6e4400] border-[#e9c75a]'
                  : isLight
                  ? 'bg-white text-[#463a70] border-[#d9ccff]'
                  : 'bg-[#1c1638] text-[#d9ccff] border-[#3d2d73] print:bg-white print:text-[#463a70] print:border-[#d9ccff]'
              }`}
            >
              {row.buyerAction}
            </span>
            {onOpenWeekStudio && (
              <button
                type="button"
                onClick={() => onOpenWeekStudio(row.weekNumber)}
                title={`Open Week ${row.weekNumber} in Week Studio`}
                className="print:hidden p-1 rounded hover:bg-[#efe9ff] dark:hover:bg-[#3b1d8f]/40 text-[#3b1d8f] dark:text-[#c7b3ff] cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-6">
      {/* Screen-only Hero */}
      <div className="print:hidden">
        <WorkspacePageHero
          stepLabel="Step 4 of 5 · Buyer Pitch Studio"
          title="Executive JBP Pitch Deck"
          subtitle="Generate RangeCraft-branded or White-Label 4-page Joint Business Plans flowing from targets and governance through 52-week execution."
          accent="violet"
          currentTheme={currentTheme}
          activeStep={4}
          onSelectTab={onSelectTab}
          FallbackIcon={FileText}
          actions={
            <>
              <button
                type="button"
                onClick={handleDownloadDirectPdf}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3b1d8f] hover:bg-[#1f0d55] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {pdfSuccess ? <Check className="w-4 h-4 text-[#9df0d3]" /> : <Download className="w-4 h-4" />}
                <span>
                  {isUnlockedPdf
                    ? pdfSuccess
                      ? 'PDF Downloaded'
                      : 'Download JBP PDF (A4)'
                    : 'Unlock PDF Report ($19)'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportExcelPlanner}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#149b63] hover:bg-[#0f7d4f] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{isUnlockedExcel ? 'Export Master Excel' : 'Unlock Excel Model ($19)'}</span>
              </button>
            </>
          }
        />
      </div>

      {products.length === 0 && (
        <div className="print:hidden">
          <EmptyRangeNoticeCard
            title="Add SKUs to build your Executive JBP Pitch Deck"
            description="Add at least one SKU or import a CSV range to populate promotional financials, category review memos, and buyer exports."
            currentTheme={currentTheme}
            onAddSku={onAddSku}
            onImportCsv={onImportCsv}
            compact
          />
        </div>
      )}

      {/* EXPORT PACKAGES CARDS (preserved paywall contracts, RangeCraft palette) */}
      <div
        className={`border rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 print:hidden transition-colors ${
          isLight
            ? 'bg-white border-[#d9ccff] text-[#1d1440]'
            : 'bg-[#141028] border-[#32285a] text-[#f3effe]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <Download className="w-4 h-4 text-[#3b1d8f] dark:text-[#c7b3ff] shrink-0" />
              <span>Commercial Strategy Export &amp; Briefing Packages</span>
            </h3>
            <p className={`text-xs ${mutedTextClass}`}>
              Export 4-page A4 Portrait deliverables reconciled directly to your live 52-week schedule.
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-md border self-start sm:self-auto bg-[#e0f8ef] text-[#0f3b2e] border-[#9df0d3]">
            Included in Pro OR $19 One-Time Download
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Card 1: White-Label / RangeCraft A4 PDF */}
          <div className={`p-4 rounded-2xl border flex flex-col justify-between space-y-3 ${subtleCardClass}`}>
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#3b1d8f] dark:text-[#c7b3ff] shrink-0" />
                  4-Page JBP PDF Report
                </span>
                <span className={`text-[10px] font-mono shrink-0 ${dimTextClass}`}>
                  {isUnlockedPdf ? 'UNLOCKED' : '$19 AUD'}
                </span>
              </div>
              <p className={`text-[11px] leading-relaxed ${mutedTextClass}`}>
                RangeCraft-branded or White-Label A4 portrait PDF covering Targets, Rules, 52-Week Calendar &amp; full SKU Actions.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadDirectPdf}
                className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-[#3b1d8f] hover:bg-[#1f0d55] text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
              >
                {isUnlockedPdf ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{isUnlockedPdf ? 'Download PDF' : 'Unlock — $19'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdfPrint}
                title="Print or Save PDF via browser"
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                  isLight
                    ? 'bg-white border-[#d9ccff] text-[#3b1d8f] hover:bg-[#efe9ff]'
                    : 'bg-[#1f1840] border-[#423278] text-[#e5dcff] hover:bg-[#2a2054]'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Print</span>
              </button>
            </div>
          </div>

          {/* Card 2: Excel Trade Planner */}
          <div className={`p-4 rounded-2xl border flex flex-col justify-between space-y-3 ${subtleCardClass}`}>
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-[#149b63] shrink-0" />
                  52-Week Master Excel
                </span>
                <span className={`text-[10px] font-mono shrink-0 ${dimTextClass}`}>
                  {isUnlockedExcel ? 'UNLOCKED' : '$19 AUD'}
                </span>
              </div>
              <p className={`text-[11px] leading-relaxed ${mutedTextClass}`}>
                Complete financial workbook with formulas, scan rebates, and volume elasticity curves.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportExcelPlanner}
              className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#149b63] hover:bg-[#0f7d4f] text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
            >
              {isUnlockedExcel ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isUnlockedExcel ? 'Export Excel Planner' : 'Unlock Excel — $19'}</span>
            </button>
          </div>

          {/* Card 3: Markdown Pitch Deck */}
          <div className={`p-4 rounded-2xl border flex flex-col justify-between space-y-3 ${subtleCardClass}`}>
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                <span className="flex items-center gap-1.5">
                  <Presentation className="w-4 h-4 text-[#f16341] shrink-0" />
                  Buyer JBP Briefing (.md)
                </span>
                <span className={`text-[10px] font-mono shrink-0 ${dimTextClass}`}>
                  {isUnlockedDeck ? 'UNLOCKED' : '$19 AUD'}
                </span>
              </div>
              <p className={`text-[11px] leading-relaxed ${mutedTextClass}`}>
                Reconciled Markdown deck including GST 1/11th split, scenario matrix, and 52-week execution table.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportPitchDeck}
              className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#f16341] hover:bg-[#d95030] text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
            >
              {isUnlockedDeck ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isUnlockedDeck ? 'Export Briefing (.md)' : 'Unlock Deck — $19'}</span>
            </button>
          </div>
        </div>

        <div
          className={`pt-2 border-t flex items-center justify-center gap-3 sm:gap-4 text-[11px] font-semibold flex-wrap ${
            isLight ? 'border-[#e5dcff] text-[#61558c]' : 'border-[#2f2554] text-[#bfb4e8]'
          }`}
        >
          <span className="flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#149b63]" />
            Payments by PayPal
          </span>
          <span className="opacity-40">•</span>
          <span className="flex items-center gap-1">
            <Zap className="w-3 h-3 text-[#3b1d8f] dark:text-[#c7b3ff]" />
            Instant Download
          </span>
          <span className="opacity-40">•</span>
          <span className="flex items-center gap-1 text-[#149b63]">
            <ShieldCheck className="w-3 h-3" />
            Reconciled Live Totals
          </span>
        </div>
      </div>

      {/* INTERACTIVE CONTROLS & BRANDING TOOLBAR */}
      <div
        className={`p-5 rounded-3xl border shadow-sm space-y-4 print:hidden transition-colors ${
          isLight
            ? 'bg-white border-[#d9ccff] text-[#1d1440]'
            : 'bg-[#141028] border-[#32285a] text-[#f3effe]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#efe9ff] dark:bg-[#3b1d8f]/35 text-[#3b1d8f] dark:text-[#d9ccff] border border-[#d9ccff] dark:border-[#5134a6]">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold tracking-tight">
                Deck Controls, Branding &amp; Planning Assumptions
              </h2>
              <p className={`text-xs ${mutedTextClass}`}>
                Configure White-Label branding, GST view, margin floor, and Base/Stretch scenario multipliers — every page updates live.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleGenerateAiBriefing}
              disabled={isGenerating}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3b1d8f] hover:bg-[#1f0d55] text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Synthesizing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#ffe58a]" />
                  <span>{aiBriefing ? 'Regenerate AI Memo' : 'Generate AI Memo'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyToClipboard}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                copySuccess
                  ? 'bg-[#e0f8ef] border-[#149b63] text-[#0f3b2e]'
                  : isLight
                  ? 'bg-[#f7f4ff] hover:bg-[#efe9ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#1c1638] hover:bg-[#271e4f] border-[#3d2d73] text-[#ede8fc]'
              }`}
            >
              {copySuccess ? <Check className="w-3.5 h-3.5 text-[#149b63]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copySuccess ? 'Copied!' : 'Copy Memo'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                isLight
                  ? 'bg-[#f7f4ff] hover:bg-[#efe9ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#1c1638] hover:bg-[#271e4f] border-[#3d2d73] text-[#ede8fc]'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-[#3b1d8f] dark:text-[#c7b3ff]" />
              <span>Download (.md)</span>
            </button>

            <button
              type="button"
              onClick={onExportCsv}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                isLight
                  ? 'bg-[#f7f4ff] hover:bg-[#efe9ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#1c1638] hover:bg-[#271e4f] border-[#3d2d73] text-[#ede8fc]'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-[#149b63]" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdfPrint}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1d1440] hover:bg-[#3b1d8f] text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {/* Row 1: Strategic metadata */}
        <div
          className={`pt-3 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs ${
            isLight ? 'border-[#e5dcff]' : 'border-[#2f2554]'
          }`}
        >
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Strategic Objective</label>
            <select
              value={strategicObjective}
              onChange={(e) => setStrategicObjective(e.target.value)}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            >
              <option value="Balanced Growth & Margin Governance">Balanced Growth &amp; Margin Governance</option>
              <option value="Aggressive Volume & Market Share Capture">Aggressive Volume &amp; Market Share</option>
              <option value="Maximum Gross Margin & Profit Harvesting">Maximum Gross Margin &amp; Profit</option>
              <option value="Inventory Velocity & EOFY Stock Clearance">Inventory Velocity &amp; Clearance</option>
            </select>
          </div>

          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Target Retail Channel</label>
            <select
              value={retailerChannel}
              onChange={(e) => setRetailerChannel(e.target.value)}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            >
              <option value="Australian National Retail Channels (Grocery, Hardware, Electronics)">
                Australian National Channels (All)
              </option>
              <option value="Tier-1 Supermarket & Grocery Networks">Tier-1 Supermarket &amp; Grocery Networks</option>
              <option value="Hardware & Home Improvement Centers">Hardware &amp; Home Improvement Centers</option>
              <option value="Consumer Electronics & Tech Chains">Consumer Electronics &amp; Tech Chains</option>
              <option value="Mass General Variety & Apparel Channels">Mass General Variety &amp; Apparel Channels</option>
            </select>
          </div>

          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Prepared By</label>
            <input
              type="text"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              placeholder="e.g. Merchandising Division"
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            />
          </div>

          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Target Fiscal Year</label>
            <select
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            >
              <option value={2026}>CY 2026 / FY 2026-27</option>
              <option value={2027}>CY 2027 / FY 2027-28</option>
              <option value={2025}>CY 2025 Retrospective</option>
            </select>
          </div>
        </div>

        {/* Row 2: Branding toggle, GST toggle, editable scenario multipliers & margin floor */}
        <div
          className={`pt-3 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end ${
            isLight ? 'border-[#e5dcff]' : 'border-[#2f2554]'
          }`}
        >
          {/* Branding Toggle */}
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Branding Mode</label>
            <div
              className={`grid grid-cols-2 p-0.5 rounded-lg border ${
                isLight ? 'bg-[#f7f4ff] border-[#d9ccff]' : 'bg-[#0f0b20] border-[#3d2d73]'
              }`}
            >
              <button
                type="button"
                onClick={() => setBrandingMode('rangecraft')}
                className={`py-1 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  brandingMode === 'rangecraft'
                    ? 'bg-[#3b1d8f] text-white'
                    : mutedTextClass
                }`}
              >
                RangeCraft
              </button>
              <button
                type="button"
                onClick={() => setBrandingMode('white_label')}
                className={`py-1 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  brandingMode === 'white_label'
                    ? 'bg-[#3b1d8f] text-white'
                    : mutedTextClass
                }`}
              >
                White-Label
              </button>
            </div>
          </div>

          {/* GST Split Toggle */}
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>GST Display Mode</label>
            <div
              className={`grid grid-cols-2 p-0.5 rounded-lg border ${
                isLight ? 'bg-[#f7f4ff] border-[#d9ccff]' : 'bg-[#0f0b20] border-[#3d2d73]'
              }`}
            >
              <button
                type="button"
                onClick={() => setGstDisplayMode('inc_gst')}
                className={`py-1 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  gstDisplayMode === 'inc_gst' ? 'bg-[#149b63] text-white' : mutedTextClass
                }`}
              >
                inc. GST
              </button>
              <button
                type="button"
                onClick={() => setGstDisplayMode('ex_gst')}
                className={`py-1 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  gstDisplayMode === 'ex_gst' ? 'bg-[#149b63] text-white' : mutedTextClass
                }`}
              >
                ex. GST
              </button>
            </div>
          </div>

          {/* Margin Floor */}
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Margin Floor (%)</label>
            <input
              type="number"
              min={0}
              max={80}
              step={1}
              value={minMarginFloorPercent}
              onChange={(e) => setMinMarginFloorPercent(Math.max(0, Math.min(80, Number(e.target.value) || 0)))}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            />
          </div>

          {/* Base Scenario Multiplier */}
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Base Mult. (0.3–1.0×)</label>
            <input
              type="number"
              min={0.3}
              max={1.0}
              step={0.05}
              value={baseMultiplier}
              onChange={(e) => setBaseMultiplier(Math.max(0.3, Math.min(1.0, Number(e.target.value) || 0.75)))}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            />
          </div>

          {/* Stretch Scenario Multiplier */}
          <div>
            <label className={`block font-semibold mb-1 ${mutedTextClass}`}>Stretch Mult. (1.0–2.0×)</label>
            <input
              type="number"
              min={1.0}
              max={2.0}
              step={0.05}
              value={stretchMultiplier}
              onChange={(e) => setStretchMultiplier(Math.max(1.0, Math.min(2.0, Number(e.target.value) || 1.2)))}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                isLight
                  ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                  : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
              }`}
            />
          </div>
        </div>

        {/* Optional White-Label inputs */}
        {brandingMode === 'white_label' && (
          <div
            className={`pt-3 border-t grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs ${
              isLight ? 'border-[#e5dcff]' : 'border-[#2f2554]'
            }`}
          >
            <div>
              <label className={`block font-semibold mb-1 ${mutedTextClass}`}>White-Label Brand Name</label>
              <input
                type="text"
                value={customBrandName}
                onChange={(e) => setCustomBrandName(e.target.value)}
                placeholder="Your company or agency name"
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                  isLight
                    ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                    : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
                }`}
              />
            </div>
            <div>
              <label className={`block font-semibold mb-1 ${mutedTextClass}`}>White-Label Tagline</label>
              <input
                type="text"
                value={customBrandTagline}
                onChange={(e) => setCustomBrandTagline(e.target.value)}
                placeholder="e.g. Joint Business Plan · FY26"
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                  isLight
                    ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                    : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#ffebed] border border-[#ffb8bf] text-[#8c1d2a] text-xs print:hidden">
          {error}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4-PAGE SEQUENTIAL EXECUTIVE JBP DECK (.jbp-print-deck)                */}
      {/* Cause -> Governance -> Timing -> Execution                            */}
      {/* ===================================================================== */}
      <div className="jbp-print-deck space-y-6 print:space-y-0">
        {/* ------------------------------------------------------------------- */}
        {/* PAGE 01: TARGETS & SCORECARD                                        */}
        {/* ------------------------------------------------------------------- */}
        <section id="jbp-page-01" className={sheetClass}>
          {renderPageHeader(
            1,
            aiBriefing?.documentTitle || `${targetYear} Targets & Commercial Scorecard`,
            `Prepared by ${preparedBy} · ${retailerChannel} · Focus: ${strategicObjective}`
          )}

          {/* Hero KPI Scorecard */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 jbp-avoid-break">
            <div className={`p-4 rounded-2xl border ${subtleCardClass}`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider ${dimTextClass}`}>
                Promo Turnover ({gstTag})
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1 text-[#3b1d8f] dark:text-[#d9ccff] print:text-[#1d1440]">
                {fmtMoney(totals.revenueIncGst)}
              </div>
              <div className={`text-[10px] mt-0.5 ${mutedTextClass}`}>
                AUD · {totals.activeWeeksCount} active weeks
              </div>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCardClass}`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider ${dimTextClass}`}>
                Blended Margin
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1 text-[#149b63]">
                {totals.blendedMarginPercent.toFixed(1)}%
              </div>
              <div className={`text-[10px] mt-0.5 ${mutedTextClass}`}>
                GP {fmtMoney(totals.grossProfitIncGst)} ({gstTag})
              </div>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCardClass}`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider ${dimTextClass}`}>
                Expected Growth Lift
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1 text-[#149b63]">
                {totals.overallLiftPercent >= 0 ? '+' : ''}
                {totals.overallLiftPercent.toFixed(1)}%
              </div>
              <div className={`text-[10px] mt-0.5 ${mutedTextClass}`}>
                +{formatNumber(totals.incrementalUnitsEst)} est. incr. units
              </div>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCardClass}`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider ${dimTextClass}`}>
                Trade Support / Rebate
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1 text-[#f16341]">
                {fmtMoney(totals.tradeSpendCoOpAud)}
              </div>
              <div className={`text-[10px] mt-0.5 ${mutedTextClass}`}>
                {totals.uniqueHeroSkusCount} hero SKUs · {totals.uniquePromotedSkusCount} total
              </div>
            </div>
          </div>

          {/* Commercial Thesis */}
          <div className={`p-4 sm:p-5 rounded-2xl border space-y-2.5 jbp-avoid-break ${subtleCardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display font-bold text-sm text-[#3b1d8f] dark:text-[#d9ccff] print:text-[#3b1d8f]">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Commercial Thesis &amp; Strategic Rationale</span>
              </div>
              <span className="text-[9.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#3b1d8f] text-white">
                Boardroom Ready
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${isLight ? 'text-[#2b2054]' : 'text-[#e5dcff] print:text-[#1d1440]'}`}>
              {aiBriefing?.executiveThesis ||
                `This ${targetYear} Joint Business Plan establishes a disciplined, reconciled promotional calendar for ${retailerChannel}. Anchored in "${strategicObjective}", the active schedule delivers AUD ${formatAud(totals.revenueIncGst)} (inc. GST) / ${formatAud(totals.revenueExGst)} (ex. GST) at a ${totals.blendedMarginPercent.toFixed(1)}% blended margin with ${totals.overallLiftPercent >= 0 ? '+' : ''}${totals.overallLiftPercent.toFixed(1)}% expected volume lift over baseline.`}
            </p>
          </div>

          {/* Two-column: GST 1/11th Split Table + Trade Co-op vs Scan Rebate Note */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 jbp-avoid-break">
            <div className={`p-4 rounded-2xl border space-y-2.5 ${subtleCardClass}`}>
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-[#149b63]" />
                <span>Australian GST Split (1/11th Breakdown)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className={`border-b ${tableBorderClass} text-[10px] uppercase ${dimTextClass}`}>
                      <th className="text-left py-1.5 font-semibold">Metric (AUD)</th>
                      <th className="text-right py-1.5 font-semibold">inc. GST</th>
                      <th className="text-right py-1.5 font-semibold">GST (1/11)</th>
                      <th className="text-right py-1.5 font-semibold">ex. GST</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    <tr className={`border-b ${tableBorderClass}`}>
                      <td className="py-1.5 font-sans font-medium">Promo Turnover</td>
                      <td className="py-1.5 text-right font-semibold">{formatAud(totals.revenueIncGst)}</td>
                      <td className="py-1.5 text-right">{formatAud(totals.revenueGst)}</td>
                      <td className="py-1.5 text-right">{formatAud(totals.revenueExGst)}</td>
                    </tr>
                    <tr className={`border-b ${tableBorderClass}`}>
                      <td className="py-1.5 font-sans font-medium">Gross Profit</td>
                      <td className="py-1.5 text-right font-semibold text-[#149b63]">
                        {formatAud(totals.grossProfitIncGst)}
                      </td>
                      <td className="py-1.5 text-right">{formatAud(totals.grossProfitGst)}</td>
                      <td className="py-1.5 text-right">{formatAud(totals.grossProfitExGst)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 font-sans font-medium">Baseline Revenue</td>
                      <td className="py-1.5 text-right">{formatAud(totals.baselineRevenueIncGst)}</td>
                      <td className="py-1.5 text-right">{formatAud(totals.baselineRevenueIncGst / 11)}</td>
                      <td className="py-1.5 text-right">{formatAud((totals.baselineRevenueIncGst * 10) / 11)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className={`p-4 rounded-2xl border space-y-2.5 ${subtleCardClass}`}>
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#f16341]" />
                <span>Trade Co-Op vs. Scan Rebate / Marketing Support</span>
              </div>
              <div className={`space-y-2 text-[11px] leading-relaxed ${mutedTextClass}`}>
                <p>
                  <strong className={isLight ? 'text-[#1d1440]' : 'text-white print:text-[#1d1440]'}>
                    Fixed Trade Co-Op:
                  </strong>{' '}
                  Upfront placement funding covering front-cover features, printed/digital catalogue tiles, end-caps, and display builds.
                </p>
                <p>
                  <strong className={isLight ? 'text-[#1d1440]' : 'text-white print:text-[#1d1440]'}>
                    Scan Rebate / Marketing Support:
                  </strong>{' '}
                  Variable per-unit allowance settled against actual POS scan-down units sold during the promotional window to protect net margin.
                </p>
                <div className={`pt-2 border-t ${tableBorderClass} flex items-center justify-between text-[11px]`}>
                  <span>Live Scheduled Trade Support</span>
                  <span className="font-mono tabular-nums font-bold text-[#f16341]">
                    AUD {formatAud(totals.tradeSpendCoOpAud)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Strategic Objectives */}
          <div className={`p-4 rounded-2xl border space-y-2 jbp-avoid-break ${subtleCardClass}`}>
            <div className="font-display text-xs font-bold flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#3b1d8f] dark:text-[#c7b3ff]" />
              <span>Key Strategic Objectives ({targetYear})</span>
            </div>
            <ul className={`grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] leading-snug ${mutedTextClass}`}>
              {(
                aiBriefing?.keyObjectives || [
                  `Deliver AUD ${formatAud(totals.revenueIncGst)} (inc. GST) turnover at ${totals.blendedMarginPercent.toFixed(1)}% blended margin across ${totals.activeWeeksCount} active weeks.`,
                  `Convert seasonal peaks across Q1–Q4 (${quarters.map((q) => `${q.quarter}: ${q.peakWeekId}`).join(', ')}) into repeatable category growth.`,
                  `Enforce custom 4-week regular-price hiatus and ${minMarginFloorPercent}% margin floor governance before catalogue sign-off.`,
                  `Align AUD ${formatAud(totals.tradeSpendCoOpAud)} in co-op & per-unit scan rebate support with verified weekly POS scan reconciliation.`,
                ]
              ).map((obj: string, i: number) => (
                <li
                  key={i}
                  className={`flex items-start gap-2 p-2 rounded-lg border ${
                    isLight
                      ? 'bg-white border-[#e5dcff]'
                      : 'bg-[#141028] border-[#2d2450] print:bg-white print:border-[#d9ccff]'
                  }`}
                >
                  <span className="font-mono font-bold text-[10px] text-[#3b1d8f] dark:text-[#c7b3ff] mt-0.5">
                    0{i + 1}
                  </span>
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Reconciliation Check Strip */}
          <div
            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] jbp-avoid-break ${
              totals.isReconciled
                ? 'bg-[#e0f8ef] border-[#9df0d3] text-[#0f3b2e]'
                : 'bg-[#fff4d1] border-[#e9c75a] text-[#6e4400]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {totals.isReconciled ? (
                <CheckCircle2 className="w-4 h-4 text-[#149b63] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>
                {totals.isReconciled
                  ? 'Plan Reconciliation Check: PASSED — Page 01 totals match sum of Q1–Q4 (Page 02) & 52-week execution table (Page 04).'
                  : `Plan Reconciliation Notice: Live 52-week sum differs from KPI summary by AUD ${formatAud(totals.varianceVsKpiRevenue)}.`}
              </span>
            </div>
            <span className="font-mono tabular-nums font-bold shrink-0">
              {formatNumber(totals.totalUnits)} total units
            </span>
          </div>

          {renderPageBridge(
            'Live workspace range, baseline velocity & KPI targets',
            'Page 02 · Q1–Q4 seasonal demand drivers & pricing governance rules'
          )}
        </section>

        {/* ------------------------------------------------------------------- */}
        {/* PAGE 02: SEASONAL PILLARS & PRICING STRATEGY                        */}
        {/* ------------------------------------------------------------------- */}
        <section id="jbp-page-02" className={sheetClass}>
          {renderPageHeader(
            2,
            'Seasonal Pillars, Pricing Strategy & Governance',
            'Real quarter-by-quarter totals summed directly from your active 52-week schedule plus custom rule guardrails.'
          )}

          {/* Real Q1-Q4 Pastel Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 jbp-avoid-break">
            {quarters.map((q) => (
              <div
                key={q.quarter}
                className="rounded-2xl border p-4 space-y-2 jbp-exact-colors"
                style={{
                  backgroundColor: q.meta.bgHex,
                  borderColor: q.meta.borderHex,
                  color: q.meta.inkHex,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm">
                    {q.quarter} · {q.meta.weekRange}
                  </span>
                  <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/60">
                    {q.sharePercent.toFixed(1)}% share
                  </span>
                </div>
                <div className="text-[11px] font-semibold opacity-90">{q.meta.seasonLabel}</div>
                <div className="pt-1 border-t border-black/10 space-y-0.5 font-mono tabular-nums">
                  <div className="text-base font-bold">{fmtMoney(q.revenueIncGst)}</div>
                  <div className="text-[10px]">
                    {q.blendedMarginPercent.toFixed(1)}% margin · {formatNumber(q.totalUnits)} units
                  </div>
                  <div className="text-[10px]">
                    Peak: <strong>{q.peakWeekId}</strong> ({fmtMoney(q.peakWeekRevenue)})
                  </div>
                </div>
                <p className="text-[10.5px] leading-snug opacity-90 pt-1">
                  <strong>Demand:</strong> {q.meta.demandDriver}
                </p>
                <p className="text-[10px] leading-snug opacity-85">
                  <strong>Pricing:</strong> {q.meta.pricingRationale}
                </p>
                <div className="pt-1 border-t border-black/10 text-[9.5px] font-semibold">
                  <div>Mechanics: {q.topMechanics.length > 0 ? q.topMechanics.join(' · ') : 'None scheduled'}</div>
                  {q.keyEvents.length > 0 && (
                    <div className="opacity-80 truncate mt-0.5">Events: {q.keyEvents.join(', ')}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Two-column: Governance & Custom Rules Table + Channel Merchandising Roles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 jbp-avoid-break">
            <div className={`p-4 rounded-2xl border space-y-3 ${subtleCardClass}`}>
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#149b63]" />
                <span>Pricing Governance &amp; Custom Rules Audit</span>
              </div>
              <p className={`text-[11px] leading-relaxed ${mutedTextClass}`}>
                {aiBriefing?.governanceAndCompliance ||
                  'Checks below reflect your live custom rules settings across the 52-week plan (hiatus intervals, margin floors, multi-buy equivalence, and active clashes).'}
              </p>
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className={`border-b ${tableBorderClass} text-[10px] uppercase ${dimTextClass}`}>
                    <th className="text-left py-1.5 font-semibold">Rule Check</th>
                    <th className="text-right py-1.5 font-semibold">Count</th>
                    <th className="text-right py-1.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className={`border-b ${tableBorderClass}`}>
                    <td className="py-1.5">4-Week Regular-Price Hiatus Gap</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{totals.hiatusBreachesCount}</td>
                    <td className="py-1.5 text-right">
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                          totals.hiatusBreachesCount === 0
                            ? 'bg-[#e0f8ef] text-[#0f3b2e]'
                            : 'bg-[#ffebed] text-[#8c1d2a]'
                        }`}
                      >
                        {totals.hiatusBreachesCount === 0 ? 'PASS' : 'REVIEW'}
                      </span>
                    </td>
                  </tr>
                  <tr className={`border-b ${tableBorderClass}`}>
                    <td className="py-1.5">Margin Floor (&lt; {minMarginFloorPercent}% weeks)</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{totals.marginFloorBreachesCount}</td>
                    <td className="py-1.5 text-right">
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                          totals.marginFloorBreachesCount === 0
                            ? 'bg-[#e0f8ef] text-[#0f3b2e]'
                            : 'bg-[#fff4d1] text-[#6e4400]'
                        }`}
                      >
                        {totals.marginFloorBreachesCount === 0 ? 'PASS' : 'WATCH'}
                      </span>
                    </td>
                  </tr>
                  <tr className={`border-b ${tableBorderClass}`}>
                    <td className="py-1.5">Total Active Rule Clashes</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{totals.clashesCount}</td>
                    <td className="py-1.5 text-right">
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                          totals.clashesCount === 0
                            ? 'bg-[#e0f8ef] text-[#0f3b2e]'
                            : 'bg-[#ffebed] text-[#8c1d2a]'
                        }`}
                      >
                        {totals.clashesCount === 0 ? 'CLEAR' : 'ACTION'}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5">Multi-Buy Unit Equivalence</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">Normalised</td>
                    <td className="py-1.5 text-right">
                      <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#efe9ff] text-[#3b1d8f]">
                        ACTIVE
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className={`p-4 rounded-2xl border space-y-3 ${subtleCardClass}`}>
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#3b1d8f] dark:text-[#c7b3ff]" />
                <span>Channel Merchandising Roles</span>
              </div>
              <div className="space-y-2 text-[11px]">
                {(
                  aiBriefing?.omniChannelDirectives || [
                    {
                      channel: 'Printed & Digital Catalogues',
                      frequency: 'Weekly Wed drop',
                      role: 'Primary awareness and mass footfall driver for hero price drops.',
                    },
                    {
                      channel: 'In-Store End-Caps & Off-Location',
                      frequency: 'Fortnightly rotation',
                      role: 'Impulse capture and multi-buy pantry builder placement.',
                    },
                    {
                      channel: 'Loyalty App & Targeted Offers',
                      frequency: 'Event-triggered',
                      role: 'Basket expansion and repeat frequency without eroding full RRP.',
                    },
                    {
                      channel: 'Click & Collect / Online Banners',
                      frequency: 'Synchronous weekly',
                      role: 'Convert planned promo intent with clear per-unit savings.',
                    },
                  ]
                ).map((d: any, idx: number) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-xl border ${
                      isLight
                        ? 'bg-white border-[#e5dcff]'
                        : 'bg-[#141028] border-[#2d2450] print:bg-white print:border-[#d9ccff]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="text-[#3b1d8f] dark:text-[#d9ccff] print:text-[#3b1d8f]">
                        {d.channel}
                      </span>
                      <span className={`text-[10px] font-mono ${dimTextClass}`}>{d.frequency}</span>
                    </div>
                    <p className={`text-[10.5px] mt-0.5 ${mutedTextClass}`}>{d.role}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {renderPageBridge(
            'Page 01 · Annual turnover, blended margin & trade support targets',
            'Page 03 · 52-week calendar reflection & Base / Promo / Stretch scenario outcomes',
            'Quarter totals sum exactly to Page 01 totals (no fixed placeholder splits).'
          )}
        </section>

        {/* ------------------------------------------------------------------- */}
        {/* PAGE 03: 52-WEEK CALENDAR REFLECTION & SCENARIOS                    */}
        {/* ------------------------------------------------------------------- */}
        <section id="jbp-page-03" className={sheetClass}>
          {renderPageHeader(
            3,
            '52-Week Calendar Reflection & Forecast Scenarios',
            'Annual cadence pulse map (W1–W52), editable Base / Planned / Stretch multipliers, inventory buffers & live clash check.'
          )}

          {/* 52-Week Pulse Map (4 x 13 grid) */}
          <div className={`p-4 rounded-2xl border space-y-3 jbp-avoid-break ${subtleCardClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-xs font-bold">
                52-Week Promotional Cadence Pulse Map ({targetYear})
              </div>
              <div className={`flex flex-wrap items-center gap-3 text-[10px] ${dimTextClass}`}>
                {(['Q1', 'Q2', 'Q3', 'Q4'] as QuarterKey[]).map((qk) => (
                  <span key={qk} className="inline-flex items-center gap-1 font-semibold">
                    <span
                      className="w-2.5 h-2.5 rounded-sm inline-block jbp-exact-colors"
                      style={{ backgroundColor: QUARTER_META[qk].bgHex }}
                    />
                    {qk}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1 font-semibold text-[#ff3b4a]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#ff3b4a] inline-block" />
                  Clash
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              {(['Q1', 'Q2', 'Q3', 'Q4'] as QuarterKey[]).map((qKey) => {
                const qMeta = QUARTER_META[qKey];
                const qRows = allRows.filter((r) => r.quarter === qKey);
                return (
                  <div key={qKey} className="grid grid-cols-[44px_1fr] gap-2 items-center">
                    <div
                      className="text-[10px] font-bold font-mono text-center py-1 rounded jbp-exact-colors"
                      style={{ backgroundColor: qMeta.bgHex, color: qMeta.inkHex }}
                    >
                      {qKey}
                    </div>
                    <div className="grid grid-cols-13 gap-1">
                      {qRows.map((r) => {
                        const hasClash = r.clashCount > 0;
                        const isPeak = totals.peakWeek?.weekNumber === r.weekNumber;
                        return (
                          <button
                            key={r.weekNumber}
                            type="button"
                            onClick={() => onOpenWeekStudio?.(r.weekNumber)}
                            title={`${r.weekId}: ${r.eventLabel || r.campaignTheme} · ${r.discountBadgeLabel} · ${formatAud(r.projectedRevenueAud)}`}
                            className={`rounded-md p-1 text-center transition-transform hover:scale-105 cursor-pointer border jbp-exact-colors ${
                              hasClash
                                ? 'bg-[#ffebed] border-[#ff3b4a] text-[#8c1d2a]'
                                : r.isPromoSkipped
                                ? 'bg-slate-100 border-slate-300 text-slate-500'
                                : isPeak
                                ? 'border-[#3b1d8f] ring-1 ring-[#3b1d8f]'
                                : ''
                            }`}
                            style={
                              !hasClash && !r.isPromoSkipped
                                ? {
                                    backgroundColor: qMeta.bgHex,
                                    borderColor: isPeak ? '#3b1d8f' : qMeta.borderHex,
                                    color: qMeta.inkHex,
                                  }
                                : undefined
                            }
                          >
                            <div className="font-mono font-bold text-[8.5px] leading-none">{r.weekId}</div>
                            <div className="font-mono text-[7.5px] leading-tight opacity-85 mt-0.5 truncate">
                              {r.isPromoSkipped ? '—' : r.discountBadgeLabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scenario Forecast Matrix (Editable Multipliers) */}
          <div className={`p-4 rounded-2xl border space-y-3 jbp-avoid-break ${subtleCardClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display text-xs font-bold">
                  Scenario Forecast Outcomes (Base / Planned Promo / Stretch)
                </div>
                <p className={`text-[10.5px] ${mutedTextClass}`}>
                  Base ({baseMultiplier.toFixed(2)}×) and Stretch ({stretchMultiplier.toFixed(2)}×) multipliers are editable illustrative planning assumptions anchored to your live 52-week forecast.
                </p>
              </div>
              <span className="text-[9.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#fff4d1] text-[#6e4400] border border-[#e9c75a]">
                Illustrative Scenarios
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className={`border-b-2 border-[#3b1d8f]/30 text-[10px] uppercase ${dimTextClass}`}>
                    <th className="text-left py-2 px-2 font-semibold">Scenario</th>
                    <th className="text-right py-2 px-2 font-semibold">Mult.</th>
                    <th className="text-right py-2 px-2 font-semibold">Turnover inc. GST</th>
                    <th className="text-right py-2 px-2 font-semibold">Turnover ex. GST</th>
                    <th className="text-right py-2 px-2 font-semibold">Gross Profit</th>
                    <th className="text-right py-2 px-2 font-semibold">Margin %</th>
                    <th className="text-right py-2 px-2 font-semibold">Total Units</th>
                    <th className="text-right py-2 px-2 font-semibold">Peak Wk Units</th>
                    <th className="text-right py-2 px-2 font-semibold">Safety Buffer</th>
                    <th className="text-right py-2 px-2 font-semibold">Est. Wk Capital</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {scenarios.map((s) => {
                    const isPlanned = s.key === 'promo';
                    return (
                      <tr
                        key={s.key}
                        className={`border-b ${tableBorderClass} ${
                          isPlanned
                            ? isLight
                              ? 'bg-[#efe9ff]/70 font-semibold'
                              : 'bg-[#3b1d8f]/25 font-semibold print:bg-[#efe9ff]'
                            : ''
                        }`}
                      >
                        <td className="py-2 px-2 font-sans">
                          <div className="font-bold text-[11px]">{s.label}</div>
                          <div className={`text-[9.5px] font-normal ${dimTextClass}`}>{s.subtitle}</div>
                        </td>
                        <td className="py-2 px-2 text-right">{s.multiplier.toFixed(2)}×</td>
                        <td className="py-2 px-2 text-right font-bold">{formatAud(s.revenueIncGst)}</td>
                        <td className="py-2 px-2 text-right">{formatAud(s.revenueExGst)}</td>
                        <td className="py-2 px-2 text-right text-[#149b63]">{formatAud(s.grossProfitIncGst)}</td>
                        <td className="py-2 px-2 text-right">{s.marginPercent.toFixed(1)}%</td>
                        <td className="py-2 px-2 text-right">{formatNumber(s.totalUnits)}</td>
                        <td className="py-2 px-2 text-right">{formatNumber(s.peakWeekUnits)}</td>
                        <td className="py-2 px-2 text-right">{formatNumber(s.stockCoverBufferUnits)}</td>
                        <td className="py-2 px-2 text-right">{formatAud(s.estWorkingCapitalAud)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Two-column: Inventory & Cash-Flow Trade-Offs + Compliance Check */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 jbp-avoid-break">
            <div className={`p-4 rounded-2xl border space-y-2 ${subtleCardClass}`}>
              <div className="font-display text-xs font-bold">Inventory &amp; Cash-Flow Trade-Offs</div>
              <ul className={`space-y-1.5 text-[11px] leading-snug ${mutedTextClass}`}>
                <li>
                  <strong>Peak week demand:</strong>{' '}
                  {totals.peakWeek
                    ? `${totals.peakWeek.weekId} (${totals.peakWeek.eventLabel || totals.peakWeek.campaignTheme}) at ${formatNumber(totals.peakWeek.projectedUnits)} units / ${fmtMoney(totals.peakWeek.projectedRevenueAud)}.`
                    : 'No active promotional weeks scheduled yet.'}
                </li>
                <li>
                  <strong>Pre-build lead time:</strong> Confirm supplier POs 4–6 weeks ahead of Q2 EOFY and Q4 Festive peaks to avoid stockouts on funded placements.
                </li>
                <li>
                  <strong>Cash-flow smoothing:</strong> Avg unit cost est. AUD {formatPrice(totals.avgUnitCostAud)} · Planned working capital buffer is sized around weekly turn rather than full-year stockholding.
                </li>
              </ul>
            </div>

            <div
              className={`p-4 rounded-2xl border space-y-2 ${
                totals.clashesCount === 0
                  ? 'bg-[#e0f8ef] border-[#9df0d3] text-[#0f3b2e]'
                  : 'bg-[#ffebed] border-[#ffb8bf] text-[#8c1d2a]'
              }`}
            >
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                {totals.clashesCount === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-[#149b63]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#ff3b4a]" />
                )}
                <span>Live Schedule Compliance Check</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-center">
                <div className="p-2 rounded-lg bg-white/70">
                  <div className="text-lg font-bold">{totals.clashesCount}</div>
                  <div className="text-[9px] font-sans font-semibold uppercase">Active Clashes</div>
                </div>
                <div className="p-2 rounded-lg bg-white/70">
                  <div className="text-lg font-bold">{totals.hiatusBreachesCount}</div>
                  <div className="text-[9px] font-sans font-semibold uppercase">Hiatus Gaps</div>
                </div>
                <div className="p-2 rounded-lg bg-white/70">
                  <div className="text-lg font-bold">{totals.marginFloorBreachesCount}</div>
                  <div className="text-[9px] font-sans font-semibold uppercase">Below {minMarginFloorPercent}%</div>
                </div>
              </div>
              <p className="text-[10.5px] leading-snug opacity-90">
                {totals.clashesCount === 0
                  ? 'Zero active clashes detected across the scheduled 52 weeks under your current custom rules.'
                  : 'Review flagged crimson weeks in the pulse map above or Page 04 buyer actions before locking front-cover stock.'}
              </p>
            </div>
          </div>

          {renderPageBridge(
            'Page 02 · Q1–Q4 seasonal demand drivers & pricing governance rules',
            'Page 04 · Full 52-week reconciled SKU execution & buyer actions table',
            `Scenario multipliers (${baseMultiplier.toFixed(2)}× / ${stretchMultiplier.toFixed(2)}×), safety buffers (10%/20%/35% of peak week), and working capital estimates are illustrative planning assumptions.`
          )}
        </section>

        {/* ------------------------------------------------------------------- */}
        {/* PAGE 04: SKU EXECUTION & BUYER ACTIONS (FULL 52-WEEK TABLE)         */}
        {/* ------------------------------------------------------------------- */}
        <section id="jbp-page-04" className={sheetClass}>
          {renderPageHeader(
            4,
            '52-Week SKU Execution & Buyer Actions',
            'Complete schedule reconciled to Page 01 totals — multi-buy pack prices normalised to per-unit savings vs single-unit RRP.'
          )}

          {/* Screen-only Filter & Search Bar */}
          <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'Q1', 'Q2', 'Q3', 'Q4'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setSelectedQuarter(q)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    selectedQuarter === q
                      ? 'bg-[#3b1d8f] text-white border-[#3b1d8f]'
                      : isLight
                      ? 'bg-[#f7f4ff] text-[#463a70] border-[#d9ccff] hover:bg-[#efe9ff]'
                      : 'bg-[#1c1638] text-[#bfb4e8] border-[#3d2d73] hover:bg-[#271e4f]'
                  }`}
                >
                  {q === 'all' ? 'All 52 Wks' : q}
                </button>
              ))}
              {isTableFiltered && (
                <span className={`text-[10.5px] font-medium ml-1 ${dimTextClass}`}>
                  Showing {filteredRows.length}/{allRows.length} on screen (print always includes all {allRows.length} weeks)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${dimTextClass}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, event, W24..."
                  className={`pl-8 pr-3 py-1.5 rounded-lg border text-xs w-48 focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                    isLight
                      ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                      : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
                  }`}
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#3b1d8f]/40 ${
                  isLight
                    ? 'bg-[#f7f4ff] border-[#d9ccff] text-[#1d1440]'
                    : 'bg-[#0f0b20] border-[#3d2d73] text-[#f3effe]'
                }`}
              >
                <option value="week">Sort: Week (W1–W52)</option>
                <option value="revenue">Sort: Revenue ↓</option>
                <option value="margin">Sort: Margin ↓</option>
                <option value="units">Sort: Units ↓</option>
              </select>
            </div>
          </div>

          {/* Reconciled 52-Week Execution Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#d9ccff] dark:border-[#2f2554] print:border-[#d9ccff] print:overflow-visible">
            <table className="jbp-table w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#1d1440] text-white text-[9.5px] uppercase tracking-wider jbp-exact-colors">
                  <th className="py-2 px-2 font-semibold">Qtr / Wk</th>
                  <th className="py-2 px-2 font-semibold">Theme / Event</th>
                  <th className="py-2 px-2 font-semibold">Hero SKU</th>
                  <th className="py-2 px-2 font-semibold">Mechanic &amp; Eff. Disc.</th>
                  <th className="py-2 px-2 font-semibold text-right">RRP</th>
                  <th className="py-2 px-2 font-semibold text-right">Promo ea</th>
                  <th className="py-2 px-2 font-semibold text-right">Units</th>
                  <th className="py-2 px-2 font-semibold text-right">Revenue ({gstTag})</th>
                  <th className="py-2 px-2 font-semibold text-right">Margin %</th>
                  <th className="py-2 px-2 font-semibold">Buyer Action</th>
                </tr>
              </thead>

              {/* On-screen filtered rows */}
              <tbody className="print:hidden">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className={`py-8 text-center text-xs ${mutedTextClass}`}>
                      No promotional weeks match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(renderExecutionRow)
                )}
              </tbody>

              {/* Print-only full unfiltered 52-week continuation rows */}
              <tbody className="hidden print:table-row-group">
                {allRows.map(renderExecutionRow)}
              </tbody>

              {/* Reconciled Totals Footer matching Page 01 */}
              <tfoot>
                <tr className="bg-[#efe9ff] text-[#1d1440] font-bold text-[10.5px] border-t-2 border-[#3b1d8f] jbp-exact-colors">
                  <td colSpan={6} className="py-2 px-2 font-display">
                    RECONCILED TOTAL · {totals.activeWeeksCount} active weeks · {totals.uniqueHeroSkusCount} hero SKUs
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">
                    {formatNumber(totals.totalUnits)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-[#3b1d8f]">
                    {fmtMoney(totals.revenueIncGst)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-[#0f3b2e]">
                    {totals.blendedMarginPercent.toFixed(1)}%
                  </td>
                  <td className="py-2 px-2 text-[9.5px] font-semibold">
                    {totals.clashesCount} {totals.clashesCount === 1 ? 'clash' : 'clashes'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {renderPageBridge(
            'Page 03 · 52-week calendar reflection & Base / Promo / Stretch scenario outcomes',
            'Buyer review sign-off, POS scan reconciliation & Week Studio execution',
            'All multi-buy discounts (e.g. 2 for $X) display pack price plus per-unit effective price and true unit saving vs single-unit RRP.'
          )}
        </section>
      </div>
    </div>
  );
};
