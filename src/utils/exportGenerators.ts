import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Product, WeekPromotion, StrategyKPIs, UserProfile } from '../types';
import { trackExportDownload } from './analytics';
import {
  buildJbpReportDataset,
  QUARTER_META,
  RANGECRAFT_BRAND_RGB,
  type QuarterKey,
} from '../shared/jbpReportModel';

export interface SkuDeletionRecord {
  sku: string;
  name: string;
  category: string;
  rrp: number;
  cost: number;
  marginPercent: number;
  weeklyUnits: number;
  inventoryUnits: number;
  workingCapitalAud: number;
  annualHoldingCostAud: number;
  deletionScore: number;
  recommendedAction: 'Immediate Delist' | 'Targeted Clearance' | 'Bundle Drain' | 'Price Reposition';
  rationalisationReason: string;
}

/**
 * 1. Generates a multi-sheet, enterprise-grade 52-Week Master Commercial Plan Excel Workbook (.xlsx)
 */
export function generate52WeekCommercialPlanExcel(
  promotions: WeekPromotion[],
  products: Product[],
  kpis?: StrategyKPIs,
  filename = 'RangeCraft_AU_52Week_Master_Commercial_Plan_2026.xlsx'
): void {
  const getProduct = (sku: string) => products.find(p => p.sku === sku);

  // Sheet 1: Master 52-Week Promotion Schedule
  const promoRows = promotions.map(p => {
    const hero = getProduct(p.heroSku);
    return {
      'Week Number': p.weekNumber,
      'Quarter': p.quarter,
      'Month': p.month,
      'Date Range': `${p.startDate} - ${p.endDate}`,
      'Australian Retail Event': p.australianEvent || 'Standard Trade',
      'Campaign Theme': p.campaignTheme,
      'Strategic Objective': p.strategicObjective,
      'Hero SKU': p.heroSku,
      'Hero Product Name': hero?.name || 'Assorted Range',
      'Category': hero?.category || 'General Merchandise',
      'Subcategory': hero?.subcategory || '',
      'Regular RRP (AUD)': hero?.rrp || 0,
      'Promo RRP (AUD)': p.mechanic?.promoRrp || 0,
      'Discount Mechanic': p.mechanic?.label || 'Special',
      'Discount %': hero && hero.rrp > 0 ? Math.round(((hero.rrp - (p.mechanic?.promoRrp || hero.rrp)) / hero.rrp) * 100) : 0,
      'Projected Units': p.projectedUnits,
      'Projected Revenue (AUD)': p.projectedRevenueAud,
      'Gross Margin %': p.projectedMarginPercent,
      'Gross Profit (AUD)': p.projectedMarginAud,
      'Supplier Co-Op Scan Funding (AUD)': p.tradeSpendAud,
      'Catalogue Placement': p.cataloguePlacement,
      'Active Channels': p.activeChannels.join(', '),
      'Custom Rules / Clash Status': p.clashWarnings.length === 0 ? 'Clear (No Spacing Clashes)' : `CONFLICT: ${p.clashWarnings.map(c => c.message).join(' | ')}`
    };
  });

  // Sheet 2: Master SKU Range & Margin Catalog
  const catalogRows = products.map(p => ({
    'SKU Code': p.sku,
    'Product Name': p.name,
    'Category': p.category,
    'Subcategory': p.subcategory,
    'RRP (AUD)': p.rrp,
    'Unit Cost (AUD)': p.cost,
    'Gross Margin %': p.marginPercent,
    'Baseline Weekly Units': p.weeklyUnitsBaseline,
    'Annual Baseline Revenue (AUD)': Math.round(p.weeklyUnitsBaseline * 52 * p.rrp),
    'Performance Tier': p.performanceTier,
    'Seasonal Peak Window': p.seasonalPeak,
    'Supplier Co-Op Eligible': p.supplierCoOpEligible ? 'YES (Scan Rebate)' : 'NO',
    'Min Hiatus Gap (Weeks)': p.minPromoGapWeeks || 4,
    'Target Promotional Weeks': (p.targetWeeks || []).join(', ')
  }));

  // Sheet 3: Financial & Commercial Summary KPIs (with exact 1/11th GST split)
  const activePromos = promotions.filter((p) => !p.isPromoSkipped && p.heroSku);
  const clashesFound = activePromos.reduce((sum, p) => sum + (p.clashWarnings?.length || 0), 0);
  const clearWeeks = activePromos.filter((p) => (p.clashWarnings?.length || 0) === 0).length;
  const clearPct = activePromos.length > 0 ? Math.round((clearWeeks / activePromos.length) * 100) : 100;
  const revIncGst = Math.max(0, Number((kpis?.annualProjectedRevenueAud ?? 0).toFixed(2)));
  const revGst = Number((revIncGst / 11).toFixed(2));
  const revExGst = Number((revIncGst - revGst).toFixed(2));

  const summaryRows = [
    { 'Commercial Metric': 'Total Annual Projected Revenue (AUD inc. GST)', 'Value': `$${Math.round(revIncGst).toLocaleString()}`, 'Benchmark / Notes': 'Sum of scheduled active promo weeks' },
    { 'Commercial Metric': 'Revenue ex. GST (1/11th split)', 'Value': `$${Math.round(revExGst).toLocaleString()}`, 'Benchmark / Notes': `GST component: $${Math.round(revGst).toLocaleString()} AUD` },
    { 'Commercial Metric': 'Blended Promotional Gross Margin %', 'Value': `${Number(kpis?.blendedPromoMarginPercent ?? 0).toFixed(1)}%`, 'Benchmark / Notes': 'Computed live from scheduled weeks' },
    { 'Commercial Metric': 'Total Projected Gross Profit (AUD inc. GST)', 'Value': `$${Math.round(kpis?.totalGrossProfitAud ?? 0).toLocaleString()}`, 'Benchmark / Notes': 'Gross profit before marketing / extra fees' },
    { 'Commercial Metric': 'Annual Projected Promotional Units', 'Value': `${Math.round(kpis?.annualProjectedUnits ?? 0).toLocaleString()} units`, 'Benchmark / Notes': 'Total units across scheduled promo weeks' },
    { 'Commercial Metric': 'Overall Volume Lift %', 'Value': `${(kpis?.overallLiftPercent ?? 0) >= 0 ? '+' : ''}${Number(kpis?.overallLiftPercent ?? 0).toFixed(1)}%`, 'Benchmark / Notes': 'Compared to matching active-week baseline' },
    { 'Commercial Metric': 'Marketing / Promo Support Credit (AUD)', 'Value': `$${Math.round(kpis?.totalTradeSpendFundingAud ?? 0).toLocaleString()}`, 'Benchmark / Notes': 'Entered scan / promo support allowances' },
    { 'Commercial Metric': 'Custom Rules Spacing Check', 'Value': `${clearPct}% Clear (${clashesFound} conflict${clashesFound === 1 ? '' : 's'})`, 'Benchmark / Notes': 'Based on your configured gap & frequency rules' },
    { 'Commercial Metric': 'Total Range Active Products', 'Value': `${products.length} products`, 'Benchmark / Notes': 'Imported & active catalogue' }
  ];

  // Sheet 4: Custom Rules & Price Spacing Audit
  const complianceRows = promotions.map(p => {
    const hero = getProduct(p.heroSku);
    const hasClash = p.clashWarnings.length > 0;
    return {
      'Week': p.weekNumber,
      'Dates': `${p.startDate} - ${p.endDate}`,
      'Campaign': p.campaignTheme,
      'Hero SKU': p.heroSku,
      'Product': hero?.name || 'N/A',
      'Normal RRP (Was Price)': `$${(hero?.rrp ?? 0).toFixed(2)}`,
      'Promotional Price (Now Price)': `$${(p.mechanic?.promoRrp ?? 0).toFixed(2)}`,
      'Discount Applied': `${hero && hero.rrp > 0 ? Math.round(((hero.rrp - p.mechanic.promoRrp) / hero.rrp) * 100) : 0}% Off`,
      'Custom Rules Status': hasClash ? 'CONFLICT / CLASH DETECTED' : 'CLEAR',
      'Audit Notes': hasClash ? p.clashWarnings.map(c => c.message).join('; ') : 'Meets configured spacing rule.'
    };
  });

  const wb = XLSX.utils.book_new();

  const wsPromos = XLSX.utils.json_to_sheet(promoRows);
  const wsCatalog = XLSX.utils.json_to_sheet(catalogRows);
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsCompliance = XLSX.utils.json_to_sheet(complianceRows);

  XLSX.utils.book_append_sheet(wb, wsPromos, '52-Week Master Schedule');
  XLSX.utils.book_append_sheet(wb, wsCatalog, 'SKU Range & Margins');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Executive KPIs & Funding');
  XLSX.utils.book_append_sheet(wb, wsCompliance, 'Custom Rules Audit');

  XLSX.writeFile(wb, filename);
  trackExportDownload('52_week_commercial_plan', 'xlsx', filename);
}

/**
 * 2. Generates a comprehensive SKU Deletion & Range Rationalisation Excel Workbook (.xlsx)
 */
export function generateSkuDeletionExcel(
  deletionRecords: SkuDeletionRecord[],
  totalWorkingCapitalAud: number,
  totalHoldingCostAud: number,
  filename = 'RangeCraft_AU_SKU_Deletion_Rationalisation_Audit_2026.xlsx'
): void {
  const rows = deletionRecords.map(r => ({
    'SKU Code': r.sku,
    'Product Name': r.name,
    'Category': r.category,
    'RRP (AUD)': r.rrp,
    'Unit Cost (AUD)': r.cost,
    'Gross Margin %': r.marginPercent,
    'Baseline Weekly Units': r.weeklyUnits,
    'Current Stock (Units)': r.inventoryUnits,
    'Tied Working Capital (AUD)': r.workingCapitalAud,
    'Annual Holding Cost (AUD)': r.annualHoldingCostAud,
    'Deletion Health Score': `${r.deletionScore}/100`,
    'Recommended Action': r.recommendedAction,
    'Rationalisation Rationale': r.rationalisationReason
  }));

  const summary = [
    { 'Rationalisation Audit Metric': 'Total Rationalised / Flagged SKUs', 'Value': `${deletionRecords.length} SKUs` },
    { 'Rationalisation Audit Metric': 'Total Working Capital to Unlock (AUD)', 'Value': `$${Math.round(totalWorkingCapitalAud).toLocaleString()}` },
    { 'Rationalisation Audit Metric': 'Annual Carrying Cost Savings (AUD)', 'Value': `$${Math.round(totalHoldingCostAud).toLocaleString()}` },
    { 'Rationalisation Audit Metric': 'Average Gross Margin of Flagged Items', 'Value': `${deletionRecords.length > 0 ? (deletionRecords.reduce((acc, i) => acc + i.marginPercent, 0) / deletionRecords.length).toFixed(1) : 0}%` },
    { 'Rationalisation Audit Metric': 'Audit Standard', 'Value': 'Australian FMCG & Retail Rationalisation Framework' }
  ];

  const wb = XLSX.utils.book_new();
  const wsItems = XLSX.utils.json_to_sheet(rows);
  const wsSummary = XLSX.utils.json_to_sheet(summary);

  XLSX.utils.book_append_sheet(wb, wsItems, 'Delisted & Flagged SKUs');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Capital Recovery Summary');

  XLSX.writeFile(wb, filename);
  trackExportDownload('sku_deletion_audit', 'xlsx', filename);
}

/**
 * 3. Generates Breakeven & Price Elasticity Simulation Excel (.xlsx)
 */
export function generateBreakevenExcel(
  simulationData: any[],
  filename = 'RangeCraft_AU_Breakeven_Elasticity_Model_2026.xlsx'
): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(simulationData);
  XLSX.utils.book_append_sheet(wb, ws, 'Breakeven Simulation');
  XLSX.writeFile(wb, filename);
  trackExportDownload('breakeven_elasticity_model', 'xlsx', filename);
}

export interface JbpPdfOptions {
  brandingMode?: 'rangecraft' | 'white_label';
  customBrandName?: string;
  customBrandTagline?: string;
  preparedBy?: string;
  retailerChannel?: string;
  strategicObjective?: string;
  targetYear?: number;
  baseMultiplier?: number;
  stretchMultiplier?: number;
  minMarginFloorPercent?: number;
  gstDisplayMode?: 'inc_gst' | 'ex_gst';
}

function drawSixSpokeMark(doc: jsPDF, cx: number, cy: number, r: number, rgb: [number, number, number]) {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  doc.setLineWidth(1.6);
  const dx = r * 0.866;
  const dy = r * 0.5;
  doc.line(cx, cy - r, cx, cy + r);
  doc.line(cx - dx, cy - dy, cx + dx, cy + dy);
  doc.line(cx + dx, cy - dy, cx - dx, cy + dy);
}

/**
 * 4. Generates a RangeCraft-branded (or White-Label) 4-page A4 portrait Joint Business Planning (JBP) Executive PDF Report
 *    flowing strictly: 01 Targets -> 02 Seasonality & Rules -> 03 52-Week Calendar -> 04 SKU Actions.
 */
export function generateExecutiveJbpPdf(
  briefing: {
    documentTitle?: string;
    executiveThesis?: string;
    keyObjectives?: string[];
    quarterlyRoadmap?: Array<{ quarter: string; focus: string; targetRevenue: string; keyCampaigns: string[] }>;
    tradeFundingStrategy?: string;
    omniChannelDirectives?: Array<{ channel: string; frequency: string; role: string }>;
    governanceAndCompliance?: string;
    categoryRecommendations?: string[];
  },
  kpis?: StrategyKPIs,
  promotions?: WeekPromotion[],
  products?: Product[],
  filename = 'RangeCraft_AU_Executive_JBP_Deck_2026.pdf',
  userProfile?: UserProfile | null,
  options?: JbpPdfOptions
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28pt
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89pt
  const margin = 32;
  const contentWidth = pageWidth - margin * 2; // ~531pt
  const targetYear = options?.targetYear || 2026;
  const isWhiteLabel = options?.brandingMode === 'white_label';
  const brandName = (isWhiteLabel ? options?.customBrandName?.trim() : 'RangeCraft') || 'Commercial Partner';
  const brandTagline = isWhiteLabel
    ? options?.customBrandTagline?.trim() || 'Executive Joint Business Plan'
    : 'AU Joint Business Planning Studio';
  const preparedBy = options?.preparedBy || userProfile?.companyName || userProfile?.displayName || 'Commercial Category Team';
  const retailerChannel = options?.retailerChannel || 'Australian National Retail Channels';
  const strategicObjective = options?.strategicObjective || 'Balanced Growth & Margin Governance';
  const dateStr = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  const minMarginFloor = options?.minMarginFloorPercent ?? 25;

  const dataset = buildJbpReportDataset({
    promotions: promotions || [],
    products: products || [],
    kpis,
    baseMultiplier: options?.baseMultiplier ?? 0.75,
    stretchMultiplier: options?.stretchMultiplier ?? 1.2,
    minMarginFloorPercent: minMarginFloor,
  });
  const { totals, quarters, scenarios, rows } = dataset;

  const fmtAud = (n: number) => `$${Math.round(n).toLocaleString('en-AU')}`;
  const fmtSignedPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;

  const C = RANGECRAFT_BRAND_RGB;

  const drawPageChrome = (activeStep: 1 | 2 | 3 | 4, subtitleText: string) => {
    // Top subtle RangeCraft indigo bar
    doc.setFillColor(...C.indigo);
    doc.rect(0, 0, pageWidth, 4, 'F');

    // Brand row
    let y = 26;
    if (!isWhiteLabel) {
      drawSixSpokeMark(doc, margin + 6, y - 3.5, 5.5, C.indigo);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...C.inkPrimary);
      doc.text('RangeCraft', margin + 17, y);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...C.inkPrimary);
      doc.text(brandName, margin, y);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.inkDim);
    doc.text(`${brandTagline}  ·  ${targetYear}  ·  ${dateStr}`, pageWidth - margin, y, { align: 'right' });

    // 4-step breadcrumb ribbon
    y += 10;
    const steps: Array<{ num: string; label: string; step: 1 | 2 | 3 | 4 }> = [
      { num: '01', label: 'Targets', step: 1 },
      { num: '02', label: 'Seasonality & Rules', step: 2 },
      { num: '03', label: '52-Week Calendar', step: 3 },
      { num: '04', label: 'SKU Actions', step: 4 },
    ];
    const segW = (contentWidth - 18) / 4;
    steps.forEach((s, i) => {
      const sx = margin + i * (segW + 6);
      const isAct = s.step === activeStep;
      doc.setFillColor(...(isAct ? C.indigo : C.lilacSoft));
      doc.setDrawColor(...(isAct ? C.indigo : C.border));
      doc.setLineWidth(0.6);
      doc.roundedRect(sx, y, segW, 18, 3, 3, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...(isAct ? ([255, 255, 255] as [number, number, number]) : C.inkMuted));
      doc.text(`${s.num}  ${s.label}`, sx + segW / 2, y + 11.5, { align: 'center' });

      if (i < 3) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...C.inkDim);
        doc.text('›', sx + segW + 3, y + 11.5, { align: 'center' });
      }
    });

    // Pinned 3-chip KPI anchor
    y += 23;
    const chipGap = 6;
    const chipW = (contentWidth - chipGap * 2) / 3;
    const chips: Array<{ label: string; value: string; alert?: boolean; good?: boolean }> = [
      { label: 'ANNUAL TURNOVER (INC. GST)', value: `AUD ${fmtAud(totals.revenueIncGst)}` },
      { label: 'BLENDED MARGIN', value: `${totals.blendedMarginPercent.toFixed(1)}%` },
      {
        label: 'ACTIVE CLASHES',
        value: `${totals.clashesCount} ${totals.clashesCount === 1 ? 'clash' : 'clashes'}`,
        alert: totals.clashesCount > 0,
        good: totals.clashesCount === 0,
      },
    ];
    chips.forEach((ch, idx) => {
      const cx = margin + idx * (chipW + chipGap);
      if (ch.alert) {
        doc.setFillColor(...C.crimsonBg);
        doc.setDrawColor(...C.crimson);
      } else if (ch.good) {
        doc.setFillColor(...C.emeraldBg);
        doc.setDrawColor(145, 219, 190);
      } else {
        doc.setFillColor(...C.lilacBg);
        doc.setDrawColor(...C.border);
      }
      doc.setLineWidth(0.5);
      doc.roundedRect(cx, y, chipW, 24, 3, 3, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(...(ch.alert ? C.crimson : ch.good ? C.emeraldInk : C.inkDim));
      doc.text(ch.label, cx + 8, y + 8.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...(ch.alert ? C.crimson : ch.good ? C.emeraldInk : C.inkPrimary));
      doc.text(ch.value, cx + 8, y + 19);
    });

    // Subtle divider + section subtitle
    y += 32;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.inkDim);
    doc.text(subtitleText, margin, y);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.5);
    doc.line(margin, y + 5, pageWidth - margin, y + 5);

    return y + 18;
  };

  const drawBridgeAndFooter = (
    pageNum: number,
    totalPages: number,
    feedsFrom: string,
    feedsInto: string
  ) => {
    const bridgeY = pageHeight - 44;
    doc.setFillColor(...C.lilacSoft);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, bridgeY, contentWidth, 18, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...C.indigo);
    const bridgeText = feedsFrom
      ? `Feeds from: ${feedsFrom}   |   Feeds into: ${feedsInto}`
      : `Feeds into: ${feedsInto}`;
    doc.text(bridgeText, margin + 8, bridgeY + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...C.inkDim);
    doc.text(
      `AUD inc. GST (1/11th GST split) · Illustrative planning model — confirm figures against actual supplier invoices & POS data`,
      margin,
      pageHeight - 14
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, pageHeight - 14, { align: 'right' });
  };

  // =========================================================================
  // PAGE 01 — TARGETS & SCORECARD
  // =========================================================================
  let y = drawPageChrome(1, `Prepared by ${preparedBy}  ·  ${retailerChannel}  ·  Focus: ${strategicObjective}`);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...C.inkPrimary);
  const titleLines = doc.splitTextToSize(
    briefing.documentTitle || `${targetYear} Executive JBP Commercial Plan & Targets`,
    contentWidth
  );
  doc.text(titleLines, margin, y);
  y += titleLines.length * 20 + 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...C.inkMuted);
  doc.text('01 · Commercial Targets, GST Split & Funding Thesis', margin, y);
  y += 14;

  // 4-box Scorecard Row
  const kpiCards = [
    {
      label: 'TOTAL TURNOVER (INC. GST)',
      val: fmtAud(totals.revenueIncGst),
      sub: `Ex. GST: ${fmtAud(totals.revenueExGst)}`,
      accent: C.indigo,
    },
    {
      label: 'EXPECTED GROWTH LIFT',
      val: fmtSignedPct(totals.overallLiftPercent),
      sub: `${totals.totalUnits.toLocaleString('en-AU')} promo units`,
      accent: C.emerald,
    },
    {
      label: 'PROJECTED GROSS PROFIT',
      val: fmtAud(totals.grossProfitIncGst),
      sub: `${totals.blendedMarginPercent.toFixed(1)}% blended margin`,
      accent: C.inkPrimary,
    },
    {
      label: 'TRADE CO-OP / SCAN SUPPORT',
      val: fmtAud(totals.tradeSpendCoOpAud),
      sub: `${totals.activeWeeksCount} active promo weeks`,
      accent: C.coral,
    },
  ];
  const cardGap = 8;
  const cardW = (contentWidth - cardGap * 3) / 4;
  kpiCards.forEach((kc, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.75);
    doc.roundedRect(cx, y, cardW, 56, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...C.inkDim);
    doc.text(kc.label, cx + 8, y + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...kc.accent);
    doc.text(kc.val, cx + 8, y + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...C.inkMuted);
    doc.text(kc.sub, cx + 8, y + 47);
  });
  y += 72;

  // Commercial Thesis
  doc.setFillColor(...C.lilacSoft);
  doc.setDrawColor(...C.border);
  doc.roundedRect(margin, y, contentWidth, 88, 5, 5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.indigo);
  doc.text('Commercial Thesis & Alignment', margin + 12, y + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...C.inkPrimary);
  const thesisText =
    briefing.executiveThesis ||
    `This ${targetYear} 52-week commercial roadmap connects ${totals.uniquePromotedSkusCount} promoted SKUs across ${retailerChannel} to ${fmtAud(totals.revenueIncGst)} AUD inc. GST projected turnover (${fmtSignedPct(totals.overallLiftPercent)} lift vs. baseline) at ${totals.blendedMarginPercent.toFixed(1)}% blended gross margin. Structured hiatus spacing and clear funding splits keep buyer margins protected while capturing Australia's peak seasonal demand windows.`;
  const splitThesis = doc.splitTextToSize(thesisText, contentWidth - 24);
  doc.text(splitThesis.slice(0, 5), margin + 12, y + 33);
  y += 104;

  // Two-column split: GST 1/11th Breakdown & Trade Co-Op vs Scan Rebate Note
  const halfW = (contentWidth - 12) / 2;

  // Left: GST Split Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Australian GST Breakdown (1/11th Split)', margin, y);

  autoTable(doc, {
    startY: y + 6,
    head: [['Metric', 'Inc. GST', 'GST (1/11)', 'Ex. GST']],
    body: [
      [
        'Annual Turnover',
        fmtAud(totals.revenueIncGst),
        fmtAud(totals.revenueGst),
        fmtAud(totals.revenueExGst),
      ],
      [
        'Gross Profit',
        fmtAud(totals.grossProfitIncGst),
        fmtAud(totals.grossProfitGst),
        fmtAud(totals.grossProfitExGst),
      ],
      [
        'Baseline (Est.)',
        fmtAud(totals.baselineRevenueIncGst),
        fmtAud(totals.baselineRevenueIncGst / 11),
        fmtAud(totals.baselineRevenueIncGst - totals.baselineRevenueIncGst / 11),
      ],
      [
        'Incremental Rev.',
        fmtAud(totals.incrementalRevenueIncGst),
        fmtAud(totals.incrementalRevenueIncGst / 11),
        fmtAud(totals.incrementalRevenueIncGst - totals.incrementalRevenueIncGst / 11),
      ],
    ],
    tableWidth: halfW,
    margin: { left: margin },
    theme: 'grid',
    headStyles: { fillColor: C.indigo, textColor: [255, 255, 255], fontSize: 7, fontStyle: 'bold', halign: 'left' },
    bodyStyles: { fontSize: 7, textColor: C.inkPrimary },
    columnStyles: {
      0: { cellWidth: halfW * 0.34, fontStyle: 'bold' },
      1: { halign: 'right', cellWidth: halfW * 0.22 },
      2: { halign: 'right', cellWidth: halfW * 0.22 },
      3: { halign: 'right', cellWidth: halfW * 0.22 },
    },
  });
  const afterLeftY = (doc as any).lastAutoTable.finalY;

  // Right: Trade Co-op vs Scan Rebate
  const rx = margin + halfW + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Trade Co-Op vs. Scan Rebate Note', rx, y);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...C.border);
  doc.roundedRect(rx, y + 6, halfW, Math.max(92, afterLeftY - (y + 6)), 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.coral);
  doc.text('Scan Rebate / Marketing Support (Per-Unit)', rx + 10, y + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    doc.splitTextToSize(
      'Offsets promotional COGS based on verified POS units scanned. Buyer view reduces net unit cost; Seller view treats support as marketing expense.',
      halfW - 20
    ),
    rx + 10,
    y + 33
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.indigo);
  doc.text('Trade Co-Op / Fixed Placement Fees', rx + 10, y + 61);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    doc.splitTextToSize(
      `Catalogue, end-cap & digital banners funded separately from scan rates. Modelled total support: ${fmtAud(totals.tradeSpendCoOpAud)} AUD.`,
      halfW - 20
    ),
    rx + 10,
    y + 72
  );

  y = Math.max(afterLeftY, y + 98) + 20;

  // Core Strategic Objectives
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Core Strategic Objectives', margin, y);
  y += 12;

  const objectives = briefing.keyObjectives || [
    `Deliver ${fmtAud(totals.revenueIncGst)} AUD (inc. GST) turnover at ${totals.blendedMarginPercent.toFixed(1)}% blended gross margin (${fmtSignedPct(totals.overallLiftPercent)} lift vs. baseline).`,
    'Align featured weeks with Australian demand peaks (Australia Day, Easter, Mother’s/Father’s Day, EOFY, Footy Finals, Black Friday & Christmas).',
    `Maintain configured hiatus spacing & margin floors (current audit: ${totals.clashesCount} active clash${totals.clashesCount === 1 ? '' : 'es'}, ${totals.hiatusBreachesCount} hiatus flag${totals.hiatusBreachesCount === 1 ? '' : 's'}).`,
    `Verify ${fmtAud(totals.tradeSpendCoOpAud)} AUD in entered scan rebate / promotional support funding across active catalogue slots.`,
  ];

  objectives.forEach((obj) => {
    doc.setFillColor(...C.indigo);
    doc.circle(margin + 4, y - 2.5, 2, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...C.inkPrimary);
    const lines = doc.splitTextToSize(obj, contentWidth - 16);
    doc.text(lines, margin + 12, y);
    y += lines.length * 11 + 4;
  });

  // Executive Sign-off / Plan Snapshot strip
  y += 10;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...C.border);
  doc.roundedRect(margin, y, contentWidth, 44, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Plan Reconciliation Check', margin + 12, y + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    `Peak Week: ${totals.peakWeek ? `${totals.peakWeek.weekId} (${fmtAud(totals.peakWeek.projectedRevenueAud)})` : '—'}   ·   Hero SKUs: ${totals.uniqueHeroSkusCount}   ·   Promoted Range: ${totals.uniquePromotedSkusCount} SKUs   ·   Status: ${totals.isReconciled ? 'Reconciled to Page 04 totals' : `Variance ${fmtAud(totals.varianceVsKpiRevenue)}`}`,
    margin + 12,
    y + 30
  );

  // =========================================================================
  // PAGE 02 — SEASONAL PILLARS & PRICING STRATEGY
  // =========================================================================
  doc.addPage();
  y = drawPageChrome(2, `Quarterly Demand Drivers, Promo Mechanics & Governance  ·  ${targetYear}`);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...C.inkPrimary);
  doc.text('02. Seasonal Pillars & Pricing Strategy', margin, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    'Real Q1–Q4 totals summed strictly from the active 52-week schedule (matching Page 01 turnover and Page 04 execution rows).',
    margin,
    y
  );
  y += 14;

  // 2x2 Quarter Cards with exact RangeCraft pastel headers
  const qCardW = (contentWidth - 10) / 2;
  const qCardH = 128;
  quarters.forEach((q, idx) => {
    const col = idx % 2;
    const rowIdx = Math.floor(idx / 2);
    const qx = margin + col * (qCardW + 10);
    const qy = y + rowIdx * (qCardH + 10);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...q.meta.borderRgb);
    doc.setLineWidth(0.8);
    doc.roundedRect(qx, qy, qCardW, qCardH, 4, 4, 'FD');

    // Pastel quarter header band
    doc.setFillColor(...q.meta.bgRgb);
    doc.roundedRect(qx + 0.5, qy + 0.5, qCardW - 1, 24, 3.5, 3.5, 'F');
    doc.rect(qx + 0.5, qy + 18, qCardW - 1, 6.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...q.meta.inkRgb);
    doc.text(`${q.quarter} (${q.meta.weekRange})  ·  ${q.meta.seasonLabel}`, qx + 9, qy + 15.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${q.sharePercent.toFixed(1)}% share`, qx + qCardW - 9, qy + 15.5, { align: 'right' });

    // Key metrics row
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...C.inkPrimary);
    doc.text(fmtAud(q.revenueIncGst), qx + 9, qy + 41);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.inkMuted);
    doc.text(
      `${q.blendedMarginPercent.toFixed(1)}% mgn · ${q.totalUnits.toLocaleString('en-AU')} u · Peak ${q.peakWeekId}`,
      qx + qCardW - 9,
      qy + 41,
      { align: 'right' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.indigo);
    doc.text('DEMAND DRIVERS', qx + 9, qy + 56);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.inkPrimary);
    doc.text(doc.splitTextToSize(q.meta.demandDriver, qCardW - 18), qx + 9, qy + 66);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.indigo);
    doc.text('PRICING & MECHANIC RATIONALE', qx + 9, qy + 89);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...C.inkMuted);
    doc.text(doc.splitTextToSize(q.meta.pricingRationale, qCardW - 18), qx + 9, qy + 99);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...C.inkDim);
    const mechText = q.topMechanics.length > 0 ? `Mix: ${q.topMechanics.join(' · ')}` : 'No active promos';
    doc.text(mechText, qx + 9, qy + 120);
  });

  y += qCardH * 2 + 24;

  // Pricing & Hiatus Governance Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Pricing Governance & Custom Rules Framework', margin, y);
  y += 6;

  autoTable(doc, {
    startY: y,
    head: [['Governance Rule', 'Configured Standard', 'Live Audit Result', 'Commercial Purpose']],
    body: [
      [
        '4-Week Regular Price Hiatus',
        'Min. 4 wks at everyday RRP between promos',
        totals.hiatusBreachesCount === 0 ? 'Pass (0 flags)' : `${totals.hiatusBreachesCount} flag(s) to review`,
        'Maintains credible reference pricing and protects full-price sell-through.',
      ],
      [
        'Category Margin Floor',
        `Target ≥ ${minMarginFloor.toFixed(0)}% net promo margin`,
        totals.marginFloorBreachesCount === 0 ? 'Pass (0 below floor)' : `${totals.marginFloorBreachesCount} week(s) below floor`,
        'Triggers scan-rebate or shallow-discount review before buyer pitch lock.',
      ],
      [
        'Multi-Buy Unit Equivalence',
        'Effective % off = (RRP − Pack÷Qty) ÷ RRP',
        'Normalised on Page 04',
        'Ensures multi-buy promos (e.g., 2 for $X) compare fairly to single-unit RRPs.',
      ],
      [
        'Active Schedule Clashes',
        'Custom spacing & category overlap checks',
        totals.clashesCount === 0 ? '0 active clashes' : `${totals.clashesCount} active clash(es)`,
        'Prevents cannibalisation across sibling SKUs and same-brand variants.',
      ],
    ],
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: C.indigo, textColor: [255, 255, 255], fontSize: 7.2, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.2, textColor: C.inkPrimary },
    columnStyles: {
      0: { cellWidth: 118, fontStyle: 'bold' },
      1: { cellWidth: 122 },
      2: { cellWidth: 96, fontStyle: 'bold' },
      3: { cellWidth: contentWidth - 336 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 18;

  // Channel Merchandising Roles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Channel Merchandising Roles', margin, y);
  y += 6;

  const channelRoles = (briefing.omniChannelDirectives || [
    { channel: 'Printed & Digital Catalogues', frequency: 'Weekly drop', role: 'Mass reach, footfall driver & front-cover price anchor' },
    { channel: 'In-Store Gondola End Caps', frequency: 'Fortnightly rotation', role: 'Impulse pick-up & visual hero block across high-traffic aisles' },
    { channel: 'Loyalty App & Email (EDM)', frequency: 'Event-triggered', role: 'Targeted repeat-buy reminders & member-only bundle lifts' },
    { channel: 'Online / Click & Collect', frequency: 'Continuous sync', role: 'Digital hero banners protecting basket size and availability' },
  ]).map((d) => [d.channel, d.frequency, d.role]);

  autoTable(doc, {
    startY: y,
    head: [['Channel', 'Cadence', 'Commercial Role']],
    body: channelRoles,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: C.inkPrimary, textColor: [255, 255, 255], fontSize: 7.2, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.2, textColor: C.inkPrimary },
    columnStyles: {
      0: { cellWidth: 150, fontStyle: 'bold' },
      1: { cellWidth: 96 },
      2: { cellWidth: contentWidth - 246 },
    },
  });

  // =========================================================================
  // PAGE 03 — PROMO CALENDAR REFLECTION & FORECAST OUTCOMES
  // =========================================================================
  doc.addPage();
  y = drawPageChrome(3, `52-Week Calendar Timing, Scenarios & Cash-Flow Trade-Offs  ·  ${targetYear}`);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...C.inkPrimary);
  doc.text('03. Promo Calendar Reflection & Forecast Outcomes', margin, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    'Trace any week ID (e.g., W1, W24) from the 52-week quarterly pulse strip below directly into the Page 04 execution schedule.',
    margin,
    y
  );
  y += 14;

  // Compact 52-week visual pulse strip (4 rows of 13 weeks)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...C.inkPrimary);
  doc.text('52-Week Quarterly Pulse Map (W1–W52)', margin, y);
  y += 8;

  const maxWkRev = Math.max(1, ...rows.map((r) => r.projectedRevenueAud));
  const cellGap = 3;
  const labelColW = 54;
  const cellW = (contentWidth - labelColW - cellGap * 12) / 13;
  const rowH = 30;

  (['Q1', 'Q2', 'Q3', 'Q4'] as QuarterKey[]).forEach((qKey, qIdx) => {
    const qMeta = QUARTER_META[qKey];
    const ry = y + qIdx * (rowH + 6);

    doc.setFillColor(...qMeta.bgRgb);
    doc.roundedRect(margin, ry, labelColW - 4, rowH, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...qMeta.inkRgb);
    doc.text(qKey, margin + (labelColW - 4) / 2, ry + 12, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.text(qMeta.weekRange, margin + (labelColW - 4) / 2, ry + 21, { align: 'center' });

    const qRows = rows.filter((r) => r.quarter === qKey);
    for (let i = 0; i < 13; i++) {
      const wkNum = qMeta.startWeek + i;
      const r = qRows.find((x) => x.weekNumber === wkNum);
      const cx = margin + labelColW + i * (cellW + cellGap);
      const hasClash = (r?.clashCount || 0) > 0;
      const intensity = r && !r.isPromoSkipped ? Math.max(0.25, r.projectedRevenueAud / maxWkRev) : 0;

      doc.setFillColor(...(hasClash ? C.crimsonBg : r && !r.isPromoSkipped ? qMeta.bgRgb : ([248, 248, 250] as [number, number, number])));
      doc.setDrawColor(...(hasClash ? C.crimson : C.border));
      doc.setLineWidth(hasClash ? 1 : 0.4);
      doc.roundedRect(cx, ry, cellW, rowH, 2, 2, 'FD');

      if (intensity > 0 && !hasClash) {
        const barH = Math.max(3, Math.round(intensity * 10));
        doc.setFillColor(...qMeta.inkRgb);
        doc.rect(cx + 3, ry + rowH - barH - 2, cellW - 6, barH, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(...(hasClash ? C.crimson : C.inkPrimary));
      doc.text(`W${wkNum}`, cx + cellW / 2, ry + 8.5, { align: 'center' });

      if (r && !r.isPromoSkipped) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(4.9);
        doc.setTextColor(...C.inkMuted);
        doc.text(r.discountBadgeLabel, cx + cellW / 2, ry + 15.5, { align: 'center' });
      }
    }
  });

  y += (rowH + 6) * 4 + 14;

  // Scenario Forecast Matrix (Base / Promo Plan / Stretch)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.inkPrimary);
  doc.text('Scenario Forecast Matrix (Base / Planned Promo / Stretch)', margin, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...C.inkDim);
  doc.text(
    'Base and Stretch apply editable illustrative multipliers around the live 52-week Planned Promo forecast.',
    margin,
    y + 8
  );

  autoTable(doc, {
    startY: y + 13,
    head: [[
      'Scenario',
      'Mult.',
      'Turnover (inc. GST)',
      'Ex. GST',
      'Gross Profit',
      'Margin',
      'Total Units',
      'Avg Wk Units',
      'Peak Wk Units',
      'Est. Buffer (u)',
    ]],
    body: scenarios.map((sc) => [
      sc.label,
      `${sc.multiplier.toFixed(2)}×`,
      fmtAud(sc.revenueIncGst),
      fmtAud(sc.revenueExGst),
      fmtAud(sc.grossProfitIncGst),
      `${sc.marginPercent.toFixed(1)}%`,
      sc.totalUnits.toLocaleString('en-AU'),
      sc.avgWeeklyUnits.toLocaleString('en-AU'),
      sc.peakWeekUnits.toLocaleString('en-AU'),
      sc.stockCoverBufferUnits.toLocaleString('en-AU'),
    ]),
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: C.indigo, textColor: [255, 255, 255], fontSize: 6.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 6.8, textColor: C.inkPrimary },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 66 },
      1: { halign: 'right', cellWidth: 32 },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 64 },
      3: { halign: 'right', cellWidth: 56 },
      4: { halign: 'right', cellWidth: 54 },
      5: { halign: 'right', cellWidth: 38 },
      6: { halign: 'right', cellWidth: 54 },
      7: { halign: 'right', cellWidth: 54 },
      8: { halign: 'right', cellWidth: 56 },
      9: { halign: 'right', cellWidth: 57 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 16;

  // Inventory & Cash-Flow Trade-Offs + Compliance Check (2 columns)
  const promoScenario = scenarios[1];
  const stretchScenario = scenarios[2];

  doc.setFillColor(...C.lilacSoft);
  doc.setDrawColor(...C.border);
  doc.roundedRect(margin, y, halfW, 96, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...C.indigo);
  doc.text('Inventory & Cash-Flow Trade-Offs', margin + 10, y + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...C.inkPrimary);
  const invLines = doc.splitTextToSize(
    `• Peak week ${totals.peakWeek?.weekId || '—'} requires ~${promoScenario.peakWeekUnits.toLocaleString('en-AU')} units (up to ${stretchScenario.peakWeekUnits.toLocaleString('en-AU')} in Stretch).\n` +
      `• Recommended peak safety buffer: ${promoScenario.stockCoverBufferUnits.toLocaleString('en-AU')} units (+20% cover) to avoid out-of-stocks.\n` +
      `• Est. weekly working capital (illustrative, avg. cost ${fmtAud(totals.avgUnitCostAud)}/u): ${fmtAud(promoScenario.estWorkingCapitalAud)} AUD.\n` +
      `• Reconcile supplier scan claims weekly to protect short-term cash flow.`,
    halfW - 20
  );
  doc.text(invLines, margin + 10, y + 30);

  const compOk = totals.clashesCount === 0;
  doc.setFillColor(...(compOk ? C.emeraldBg : C.crimsonBg));
  doc.setDrawColor(...(compOk ? ([145, 219, 190] as [number, number, number]) : C.crimson));
  doc.roundedRect(rx, y, halfW, 96, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...(compOk ? C.emeraldInk : C.crimson));
  doc.text(
    compOk ? 'Compliance Check: 0 Active Clashes' : `Compliance Check: ${totals.clashesCount} Clash(es) Found`,
    rx + 10,
    y + 16
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...C.inkPrimary);
  const compLines = doc.splitTextToSize(
    `• Active promo weeks scheduled: ${totals.activeWeeksCount} of ${rows.length || 52} (${totals.skippedWeeksCount} hiatus/skipped).\n` +
      `• Hiatus spacing flags: ${totals.hiatusBreachesCount} · Margin-floor flags (<${minMarginFloor}%): ${totals.marginFloorBreachesCount}.\n` +
      `• Critical conflicts: ${totals.criticalClashesCount}.\n` +
      `• Custom rules reflect your configured workspace thresholds; seek independent legal advice for statutory pricing checks.`,
    halfW - 20
  );
  doc.text(compLines, rx + 10, y + 30);

  // =========================================================================
  // PAGE 04 (+ continuation sheets) — SKU EXECUTION & BUYER ACTIONS
  // =========================================================================
  doc.addPage();
  y = drawPageChrome(4, `Full 52-Week Reconciled SKU Execution Schedule  ·  ${rows.length} Weeks`);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...C.inkPrimary);
  doc.text('04. SKU Execution & Buyer Actions', margin, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.inkMuted);
  doc.text(
    'Multi-buy promos display unit-equivalent promo prices and true effective % off RRP. Continuation sheets repeat column headers automatically.',
    margin,
    y
  );

  const tableRows = rows.map((r) => [
    `${r.quarter}\n${r.weekId}`,
    r.startDate.replace(/\s+\d{4}$/, ''),
    r.campaignTheme,
    `${r.shortProductName}\n${r.skuCode}${r.secondaryCount > 0 ? ` (+${r.secondaryCount} more)` : ''}`,
    `$${r.rrp.toFixed(2)}`,
    `$${r.unitPromoPrice.toFixed(2)}`,
    r.discountBadgeLabel,
    r.mechanicSummary,
    r.projectedUnits.toLocaleString('en-AU'),
    fmtAud(r.projectedRevenueAud),
    `${r.projectedMarginPercent.toFixed(1)}%`,
    r.buyerAction,
  ]);

  autoTable(doc, {
    startY: y + 8,
    head: [[
      'Qtr\nWk',
      'Start',
      'Campaign Theme',
      'Hero Product / SKU',
      'RRP',
      'Promo\n(ea)',
      'Disc.',
      'Mechanic',
      'Units',
      'Revenue\n(AUD)',
      'Mgn',
      'Buyer Action',
    ]],
    body: tableRows,
    foot: [[
      'TOTAL',
      `${totals.activeWeeksCount}w`,
      'Reconciled to Page 01 KPI Anchor',
      `${totals.uniqueHeroSkusCount} hero SKUs (${totals.uniquePromotedSkusCount} total)`,
      '',
      '',
      '',
      totals.isReconciled ? 'Reconciled' : `Δ ${fmtAud(totals.varianceVsKpiRevenue)}`,
      totals.totalUnits.toLocaleString('en-AU'),
      fmtAud(totals.revenueIncGst),
      `${totals.blendedMarginPercent.toFixed(1)}%`,
      `${totals.clashesCount} clash${totals.clashesCount === 1 ? '' : 'es'}`,
    ]],
    showHead: 'everyPage',
    showFoot: 'lastPage',
    margin: { left: margin, right: margin, top: 28, bottom: 52 },
    theme: 'grid',
    headStyles: {
      fillColor: C.indigo,
      textColor: [255, 255, 255],
      fontSize: 6,
      fontStyle: 'bold',
      valign: 'middle',
      cellPadding: 3,
    },
    footStyles: {
      fillColor: C.lilacBg,
      textColor: C.inkPrimary,
      fontSize: 6.2,
      fontStyle: 'bold',
      cellPadding: 3.5,
    },
    bodyStyles: {
      fontSize: 5.9,
      textColor: C.inkPrimary,
      cellPadding: 2.8,
      valign: 'middle',
    },
    alternateRowStyles: { fillColor: [251, 249, 255] },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 29 },
      2: { cellWidth: 68 },
      3: { cellWidth: 88 },
      4: { cellWidth: 32, halign: 'right' },
      5: { cellWidth: 33, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 63 },
      8: { cellWidth: 32, halign: 'right' },
      9: { cellWidth: 44, halign: 'right', fontStyle: 'bold' },
      10: { cellWidth: 29, halign: 'right', fontStyle: 'bold' },
      11: { cellWidth: 61 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 0) {
        const raw = String(data.cell.raw || '');
        const qKey = (raw.slice(0, 2) as QuarterKey);
        if (QUARTER_META[qKey]) {
          data.cell.styles.fillColor = QUARTER_META[qKey].bgRgb;
          data.cell.styles.textColor = QUARTER_META[qKey].inkRgb;
        }
      }
      if (data.section === 'body' && data.column.index === 6) {
        const r = rows[data.row.index];
        if (r && r.effectiveDiscountPct >= 30) {
          data.cell.styles.textColor = C.crimson;
        } else if (r && r.effectiveDiscountPct > 0) {
          data.cell.styles.textColor = C.emerald;
        }
      }
      if (data.section === 'body' && data.column.index === 10) {
        const r = rows[data.row.index];
        if (r && r.projectedMarginPercent < minMarginFloor) {
          data.cell.styles.textColor = C.crimson;
        }
      }
    },
  });

  // Apply repeating bottom "Feeds from / Feeds into" bridges + page numbers across every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i === 1) {
      drawBridgeAndFooter(i, totalPages, '', '02 Seasonality & Rules (how targets are paced by quarter)');
    } else if (i === 2) {
      drawBridgeAndFooter(
        i,
        totalPages,
        '01 Targets & Scorecard',
        '03 52-Week Calendar (timing, scenarios & cash-flow)'
      );
    } else if (i === 3) {
      drawBridgeAndFooter(
        i,
        totalPages,
        '02 Seasonality & Rules',
        '04 SKU Actions (reconciled 52-week execution table)'
      );
    } else {
      drawBridgeAndFooter(
        i,
        totalPages,
        '03 52-Week Calendar',
        'Reconciles back to 01 Targets & Scorecard'
      );
    }
  }

  doc.save(filename);
  trackExportDownload('executive_jbp_pdf', 'pdf', filename);
}

/**
 * 5. Generates an official SKU Deletion & Range Rationalisation PDF Certificate / Audit Report
 */
export function generateSkuDeletionPdf(
  records: SkuDeletionRecord[],
  totalCapital: number,
  totalHolding: number,
  filename = 'RangeCraft_AU_SKU_Deletion_Audit_Report_2026.pdf',
  userProfile?: UserProfile | null
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(225, 29, 72); // rose-600
  doc.rect(0, 0, pageWidth, 75, 'F');
  doc.setFillColor(159, 18, 57); // rose-800 stripe
  doc.rect(0, 75, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('SKU DELETION & RANGE RATIONALISATION AUDIT', margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(254, 205, 211);
  doc.text('AUSTRALIAN RETAIL WORKING CAPITAL RECOVERY CERTIFICATE', margin, 54);

  let currentY = 100;

  // Summary Metrics Bar
  const stats = [
    { label: 'DELISTED / RATIONALISED SKUS', val: `${records.length} SKUs` },
    { label: 'WORKING CAPITAL TO UNLOCK', val: `$${Math.round(totalCapital).toLocaleString()} AUD` },
    { label: 'ANNUAL HOLDING COST SAVINGS', val: `$${Math.round(totalHolding).toLocaleString()} AUD` }
  ];

  const boxWidth = (contentWidth - 20) / 3;
  stats.forEach((s, idx) => {
    const x = margin + idx * (boxWidth + 10);
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(254, 205, 211);
    doc.roundedRect(x, currentY, boxWidth, 44, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(159, 18, 57);
    doc.text(s.label, x + 8, currentY + 15);

    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(s.val, x + 8, currentY + 32);
  });

  currentY += 58;

  // Table of Deleted SKUs
  const tableRows = records.map(r => [
    r.sku,
    r.name,
    r.category,
    `$${r.rrp.toFixed(2)}`,
    `${r.marginPercent.toFixed(1)}%`,
    `$${Math.round(r.workingCapitalAud).toLocaleString()}`,
    r.recommendedAction
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['SKU Code', 'Product Description', 'Category', 'RRP', 'Margin', 'Tied Capital', 'Recommended Action']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [159, 18, 57], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 7.5, textColor: [51, 65, 85] },
    columnStyles: {
      0: { cellWidth: 60, fontStyle: 'bold' },
      1: { cellWidth: 155 },
      2: { cellWidth: 80 },
      3: { cellWidth: 45 },
      4: { cellWidth: 45 },
      5: { cellWidth: 65, fontStyle: 'bold' },
      6: { cellWidth: 65 }
    },
    margin: { left: margin, right: margin }
  });

  currentY = (doc as any).lastAutoTable.finalY + 20;

  if (currentY > pageHeight - 80) {
    doc.addPage();
    currentY = 40;
  }

  // Legal / Compliance Seal
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, currentY, contentWidth, 42, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('AUDIT COMPLIANCE & GOVERNANCE GUARANTEE', margin + 10, currentY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Generated under Australian FMCG Category Review Guidelines • Non-Disclosure & Commercial Data Protected.', margin + 10, currentY + 26);
  doc.text('© 2026 RangeCraft. All rights reserved.', margin + 10, currentY + 36);

  doc.save(filename);
  trackExportDownload('sku_deletion_pdf', 'pdf', filename);
}
