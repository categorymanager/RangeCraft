import React, { useState, useRef } from 'react';
import { safeFetch } from '../utils/api';
import { Product, SubscriptionTier, ThemeMode } from '../types';
import {
  buildOverLimitHeadline,
  getPlanLimitDef,
  getRecommendedPlanForCount,
  type PendingImportMode,
} from '../shared/planLimits';
import {
  parseProductsCsv,
  generateProductCsvTemplate,
  analyzeProductRangePortfolio,
  RangePortfolioAnalysis,
} from '../utils/csvHelpers';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Sparkles,
  X,
  ArrowRight,
  Lock,
} from 'lucide-react';

interface SkuRangeUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportAndGeneratePlan: (importedProducts: Product[]) => void;
  onImportOnly: (importedProducts: Product[]) => void;
  onOpenAiWithRange?: (importedProducts: Product[]) => void;
  onOpenImportTutorial?: () => void;
  currentTheme: ThemeMode;
  maxProductsAllowed?: number;
  currentTier?: SubscriptionTier;
  onOverLimitUpgrade?: (info: {
    products: Product[];
    fileName: string;
    mode: PendingImportMode;
  }) => void;
}

export const SkuRangeUploadModal: React.FC<SkuRangeUploadModalProps> = ({
  isOpen,
  onClose,
  onImportAndGeneratePlan,
  onImportOnly,
  onOpenImportTutorial,
  maxProductsAllowed,
  currentTier,
  onOverLimitUpgrade,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [parsedProducts, setParsedProducts] = useState<Product[] | null>(null);
  const [portfolioAnalysis, setPortfolioAnalysis] = useState<RangePortfolioAnalysis | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<any | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const currentPlanDef = getPlanLimitDef(currentTier);
  const effectiveLimit =
    typeof maxProductsAllowed === 'number' && maxProductsAllowed > 0
      ? maxProductsAllowed
      : currentPlanDef.maxProducts;

  const detectedCount = parsedProducts?.length ?? 0;
  const isOverPlanLimit = parsedProducts !== null && detectedCount > effectiveLimit;
  const recommendedPlan = parsedProducts ? getRecommendedPlanForCount(detectedCount) : null;
  const overLimitHeadline = isOverPlanLimit
    ? buildOverLimitHeadline({
        detectedCount,
        currentLimit: effectiveLimit,
        context: 'import',
      })
    : '';

  const currentStep: 1 | 2 = parsedProducts ? 2 : 1;

  const handleAiAnalysis = async () => {
    if (!parsedProducts) return;
    setIsAnalyzing(true);
    setErrorMessage(null);
    try {
      const data = await safeFetch<any>('/api/analyze-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products: parsedProducts }),
      });
      setAiAnalysis(data);
    } catch (err: any) {
      setErrorMessage(err?.message || 'AI portfolio check is unavailable right now. No credit was used.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownloadTemplate = () => {
    const templateContent = generateProductCsvTemplate();
    const blob = new Blob([templateContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `RangeCraft_Product_Range_Template_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const processFile = (file: File) => {
    setErrorMessage(null);
    setAiAnalysis(null);
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('spreadsheet')) {
      setErrorMessage('Please upload a standard .csv file.');
      return;
    }

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const products = parseProductsCsv(text);
        if (products.length === 0) {
          setErrorMessage(
            'No valid product rows were found. Check that your CSV matches the column headers in our template.'
          );
          setParsedProducts(null);
          setPortfolioAnalysis(null);
          return;
        }

        const analysis = analyzeProductRangePortfolio(products);
        setParsedProducts(products);
        setPortfolioAnalysis(analysis);
      } catch (err: any) {
        setErrorMessage('Could not read CSV: ' + (err?.message || 'Invalid formatting'));
        setParsedProducts(null);
        setPortfolioAnalysis(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleReset = () => {
    setParsedProducts(null);
    setPortfolioAnalysis(null);
    setAiAnalysis(null);
    setFileName(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCommitAction = (mode: PendingImportMode) => {
    if (!parsedProducts) return;
    if (isOverPlanLimit && onOverLimitUpgrade) {
      onOverLimitUpgrade({
        products: parsedProducts,
        fileName: fileName || 'products.csv',
        mode,
      });
      onClose();
      return;
    }

    if (mode === 'import_and_build') {
      onImportAndGeneratePlan(parsedProducts);
    } else {
      onImportOnly(parsedProducts);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[90dvh] sm:max-w-4xl bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
                Import your product list (CSV)
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Current plan allows up to {effectiveLimit.toLocaleString()}{' '}
                {effectiveLimit === 1 ? 'product' : 'products'} ({currentPlanDef.shortLabel}).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close product import modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Simple 3-Step Progress Strip */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <ol className="grid grid-cols-3 gap-2 text-[11px] sm:text-xs font-bold">
            {[
              { step: 1, label: '1. Upload CSV file', active: currentStep === 1, done: currentStep > 1 },
              { step: 2, label: '2. Check products & fit', active: currentStep === 2, done: false },
              { step: 3, label: '3. Choose how to import', active: currentStep === 2, done: false },
            ].map((item) => (
              <li
                key={item.step}
                className={`flex items-center justify-center sm:justify-start gap-1.5 px-2.5 py-2 rounded-xl border text-center sm:text-left ${
                  item.done
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                    : item.active
                    ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                {item.done && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{item.label}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Error Message */}
          {errorMessage && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!parsedProducts ? (
            /* STEP 1: Upload or Download Template */
            <div className="space-y-4">
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-10 text-center transition-all cursor-pointer ${
                  dragActive
                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10'
                    : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 bg-slate-50 dark:bg-slate-950/40 hover:bg-slate-100/70 dark:hover:bg-slate-950/60'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Drop your product CSV here, or click to choose a file
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Works with product names, product codes (SKUs), RRP, wholesale costs, and weekly sales estimates.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Don&apos;t have a CSV ready yet?
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Download our sample spreadsheet with the exact columns ready to fill in.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {onOpenImportTutorial && (
                    <button
                      type="button"
                      onClick={onOpenImportTutorial}
                      className="min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/40 text-xs font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                      <span>See guide</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 text-xs font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Download CSV template</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 2: Review Products & Plan Fit */
            <div className="space-y-4">
              {/* File Info Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{fileName}</span>
                  <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    ({detectedCount.toLocaleString()} {detectedCount === 1 ? 'product' : 'products'} detected)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 font-semibold cursor-pointer"
                >
                  Choose different file
                </button>
              </div>

              {/* Plan Fit Banner */}
              {isOverPlanLimit && recommendedPlan ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400/80 text-amber-950 dark:text-amber-100 space-y-3">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm sm:text-base font-extrabold">{overLimitHeadline}</p>
                      <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                        Previewing <strong>Row 1</strong> below. Your current <strong>{currentPlanDef.shortLabel}</strong> plan covers{' '}
                        {effectiveLimit.toLocaleString()} {effectiveLimit === 1 ? 'product' : 'products'}. We&apos;ll save this file so all{' '}
                        {detectedCount.toLocaleString()} products import straight into the <strong>AI Promo Plan Builder</strong> after checkout.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] pt-1">
                    <div className="rounded-xl bg-white/90 dark:bg-slate-900/70 border border-amber-300/70 dark:border-amber-700/50 p-3">
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        Starter — $59/mo (under $14/week)
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        Up to 150 products · Full 52-week planner · 30 AI scenario runs/mo.
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/90 dark:bg-slate-900/70 border border-indigo-300/70 dark:border-indigo-700/50 p-3">
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        Growth (Pro) — $149/mo
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        Up to 1,000 products · 1-click conflict reslotter · 150 AI runs/mo &amp; buyer decks.
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-900/85 dark:text-amber-200/85 leading-relaxed">
                    <strong>Why it pays for itself:</strong> Most businesses overlook a structured promotional schedule — yet planned, well-spaced sales are one of the highest-leverage profit gains available with minimal extra work or risk compared to ad-hoc discounting or no planned sales at all, while saving hours of weekly spreadsheet admin.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Fits your {currentPlanDef.shortLabel} plan ({detectedCount.toLocaleString()} of{' '}
                    {effectiveLimit.toLocaleString()} product slots used). Ready to import!
                  </span>
                </div>
              )}

              {/* Quick Summary Metrics */}
              {portfolioAnalysis && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Products Found
                    </div>
                    <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {portfolioAnalysis.totalSkus.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      in {portfolioAnalysis.categoriesCount} categories
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Avg Gross Margin
                    </div>
                    <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {portfolioAnalysis.overallAvgMargin}%
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Avg RRP: ${portfolioAnalysis.overallAvgRrp}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Est. Yearly Sales
                    </div>
                    <div className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                      ${(portfolioAnalysis.totalAnnualBaselineRevenueAud / 1000000).toFixed(2)}M
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {portfolioAnalysis.totalAnnualBaselineUnits.toLocaleString()} units/yr
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Rebate Eligible
                    </div>
                    <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                      {portfolioAnalysis.coOpEligiblePercent}%
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {portfolioAnalysis.coOpEligibleCount} of {portfolioAnalysis.totalSkus} products
                    </div>
                  </div>
                </div>
              )}

              {/* Validation Notices */}
              {portfolioAnalysis && portfolioAnalysis.validationIssues.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Heads-up on your file ({portfolioAnalysis.validationIssues.length})
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] pl-1">
                    {portfolioAnalysis.validationIssues.slice(0, 3).map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                    {portfolioAnalysis.validationIssues.length > 3 && (
                      <li>...and {portfolioAnalysis.validationIssues.length - 3} more rows tidied automatically.</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>
                    {isOverPlanLimit
                      ? `Previewing Row 1 of ${parsedProducts.length.toLocaleString()} detected products`
                      : `Preview (first ${Math.min(5, parsedProducts.length)} of ${parsedProducts.length} products)`}
                  </span>
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Unentered numbers stay $0 (no hidden defaults)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] text-slate-700 dark:text-slate-300">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2 px-3">Product Code (SKU)</th>
                        <th className="py-2 px-3">Product Name</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3">RRP</th>
                        <th className="py-2 px-3">Cost</th>
                        <th className="py-2 px-3">Margin</th>
                        <th className="py-2 px-3">Units / Wk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono tabular-nums">
                      {parsedProducts.slice(0, isOverPlanLimit ? 1 : 5).map((p, idx) => (
                        <tr key={`preview-sku-${p.sku}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-bold text-amber-600 dark:text-amber-400">{p.sku}</td>
                          <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-white max-w-[200px] truncate">
                            {p.name}
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-300">{p.category}</td>
                          <td className="py-2 px-3 text-slate-900 dark:text-white">${p.rrp.toFixed(2)}</td>
                          <td className="py-2 px-3 text-slate-500 dark:text-slate-400">${p.cost.toFixed(2)}</td>
                          <td className="py-2 px-3 text-emerald-600 dark:text-emerald-400 font-bold">
                            {p.marginPercent}%
                          </td>
                          <td className="py-2 px-3 text-blue-600 dark:text-blue-300">{p.weeklyUnitsBaseline}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Optional AI Check */}
              <div className="p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/30">
                {!aiAnalysis ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-bold text-indigo-900 dark:text-indigo-200">Optional:</span> Get quick AI feedback on margin risks and promo opportunities (uses 1 AI credit only if it completes).
                    </div>
                    <button
                      type="button"
                      onClick={handleAiAnalysis}
                      disabled={isAnalyzing}
                      className="min-h-[40px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isAnalyzing ? 'Checking...' : 'Check range with AI'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      AI Product Range Insights
                    </h4>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{aiAnalysis.executiveSummary}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2.5 bg-white dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">Opportunities:</span>{' '}
                        {aiAnalysis.keyOpportunities?.join(', ')}
                      </div>
                      <div className="p-2.5 bg-white dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="font-bold text-rose-600 dark:text-rose-400">Risks:</span>{' '}
                        {aiAnalysis.portfolioRisks?.join(', ')}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* STEP 3: Clear Footer Choice */}
        <div className="shrink-0 px-4 py-4 sm:px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 space-y-3">
          {parsedProducts ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Step 3: Choose what happens next
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isOverPlanLimit && recommendedPlan
                      ? `Upgrade to ${recommendedPlan.shortLabel} to unlock all ${detectedCount.toLocaleString()} products — your file stays saved and imports automatically.`
                      : 'Saves your products and builds a draft 52-week schedule you can edit anytime.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCommitAction('import_only')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {isOverPlanLimit
                      ? 'Save file & upgrade (products only)'
                      : "Just import products — I'll plan manually"}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCommitAction('import_and_build')}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-[#3b1d8f] hover:bg-[#1f0d55] text-white font-bold text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4 text-[#ffe58a]" />
                    <span>
                      {isOverPlanLimit && recommendedPlan
                        ? `Upgrade to ${recommendedPlan.shortLabel} & import ${detectedCount.toLocaleString()}`
                        : 'Import & build my promo plan'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Upload a CSV file to see your product count and plan fit.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
