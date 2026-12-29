import React, { useMemo, useRef, useState } from 'react';
import { safeFetch } from '../utils/api';
import { Product, SubscriptionTier, ThemeMode } from '../types';
import {
  buildOverLimitHeadline,
  getPlanLimitDef,
  getRecommendedPlanForCount,
  type PendingImportMode,
} from '../shared/planLimits';
import {
  CSV_FIELD_DEFINITIONS,
  autoDetectCsvColumnMapping,
  buildProductsFromMappedRows,
  detectSourcePreset,
  generateProductCsvTemplate,
  analyzeProductRangePortfolio,
  parseSpreadsheetFile,
  type CsvColumnMapping,
  type CsvMappedFieldKey,
  type ParsedImportWorkbook,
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
  SlidersHorizontal,
  RotateCcw,
  Loader2,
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
  const [workbook, setWorkbook] = useState<ParsedImportWorkbook | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [columnMapping, setColumnMapping] = useState<CsvColumnMapping | null>(null);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [isMapperExpanded, setIsMapperExpanded] = useState(true);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<any | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSheet = useMemo(() => {
    if (!workbook || workbook.sheets.length === 0) return null;
    return workbook.sheets[activeSheetIdx] || workbook.sheets[0];
  }, [workbook, activeSheetIdx]);

  const parsedProducts = useMemo(() => {
    if (!activeSheet || !columnMapping) return null;
    const products = buildProductsFromMappedRows(activeSheet.headers, activeSheet.rows, columnMapping);
    return products.length > 0 ? products : null;
  }, [activeSheet, columnMapping]);

  const portfolioAnalysis = useMemo(() => {
    if (!parsedProducts) return null;
    return analyzeProductRangePortfolio(parsedProducts);
  }, [parsedProducts]);

  const detectedPreset = useMemo(() => {
    if (!activeSheet) return null;
    return detectSourcePreset(activeSheet.headers);
  }, [activeSheet]);

  const mappedFieldCount = useMemo(() => {
    if (!columnMapping) return 0;
    return (Object.values(columnMapping) as number[]).filter((idx) => idx >= 0).length;
  }, [columnMapping]);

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

  const currentStep: 1 | 2 = workbook && activeSheet ? 2 : 1;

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

  const processFile = async (file: File) => {
    setErrorMessage(null);
    setAiAnalysis(null);

    const lower = file.name.toLowerCase();
    const allowed =
      lower.endsWith('.csv') ||
      lower.endsWith('.tsv') ||
      lower.endsWith('.xlsx') ||
      lower.endsWith('.xls') ||
      file.type.includes('csv') ||
      file.type.includes('spreadsheet') ||
      file.type.includes('excel');

    if (!allowed) {
      setErrorMessage('Please upload a .csv, .tsv, .xlsx, or .xls spreadsheet file.');
      return;
    }

    setIsParsingFile(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.sheets.length === 0) {
        setErrorMessage(
          'No valid header and product rows were found in that file. Check that Row 1 has column names and at least one product row.'
        );
        setWorkbook(null);
        setColumnMapping(null);
        return;
      }

      const firstSheet = parsed.sheets[0];
      const detectedMap = autoDetectCsvColumnMapping(firstSheet.headers);
      setWorkbook(parsed);
      setActiveSheetIdx(0);
      setColumnMapping(detectedMap);
    } catch (err: any) {
      setErrorMessage('Could not read file: ' + (err?.message || 'Invalid spreadsheet formatting'));
      setWorkbook(null);
      setColumnMapping(null);
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleSheetChange = (idx: number) => {
    if (!workbook || !workbook.sheets[idx]) return;
    setActiveSheetIdx(idx);
    setColumnMapping(autoDetectCsvColumnMapping(workbook.sheets[idx].headers));
    setAiAnalysis(null);
  };

  const handleMappingChange = (fieldKey: CsvMappedFieldKey, colIndex: number) => {
    if (!columnMapping) return;
    setColumnMapping({ ...columnMapping, [fieldKey]: colIndex });
    setAiAnalysis(null);
  };

  const handleResetAutoMapping = () => {
    if (!activeSheet) return;
    setColumnMapping(autoDetectCsvColumnMapping(activeSheet.headers));
    setAiAnalysis(null);
  };

  const getFirstSampleForColumn = (colIndex: number): string => {
    if (!activeSheet || colIndex < 0) return '';
    for (let r = 0; r < Math.min(activeSheet.rows.length, 6); r++) {
      const val = (activeSheet.rows[r][colIndex] || '').trim();
      if (val.length > 0) {
        return val.length > 26 ? `${val.slice(0, 26)}…` : val;
      }
    }
    return 'Empty';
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
    setWorkbook(null);
    setActiveSheetIdx(0);
    setColumnMapping(null);
    setAiAnalysis(null);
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
        fileName: workbook?.fileName || 'products.csv',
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

  const visibleMappingFields = CSV_FIELD_DEFINITIONS.filter(
    (f) => showAdvancedFields || f.group === 'core'
  );

  return (
    <div className="fixed inset-0 z-[90] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-5xl bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
                Import your product range (CSV &amp; Excel)
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Auto-maps Shopify, WooCommerce &amp; Excel columns · Plan allows up to{' '}
                {effectiveLimit.toLocaleString()} {effectiveLimit === 1 ? 'product' : 'products'} ({currentPlanDef.shortLabel}).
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
              { step: 1, label: '1. Upload CSV / Excel', active: currentStep === 1, done: currentStep > 1 },
              { step: 2, label: '2. Map columns & review', active: currentStep === 2, done: false },
              { step: 3, label: '3. Import to workspace', active: currentStep === 2, done: false },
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

          {!workbook || !activeSheet ? (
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
                  accept=".csv,.tsv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                <div className="max-w-lg mx-auto space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                    {isParsingFile ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                  </div>
                  <div>
                    <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {isParsingFile
                        ? 'Reading spreadsheet & auto-detecting columns...'
                        : 'Drop your CSV or Excel (.xlsx / .xls) file here, or click to browse'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Works straight out of Shopify Product Exports, WooCommerce, and custom supplier Excel sheets — adjust any mapped column before importing.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Prefer a blank RangeCraft spreadsheet?
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Download our clean CSV template with ready-to-fill SKU, RRP, COGS, stock, and case deal columns.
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
            /* STEP 2: Smart Column Auto-Mapper, Portfolio Diagnostics & Plan Fit */
            <div className="space-y-4">
              {/* File Info Bar + Sheet Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{workbook.fileName}</span>
                  {detectedPreset && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                      {detectedPreset}
                    </span>
                  )}
                  <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    ({detectedCount.toLocaleString()} {detectedCount === 1 ? 'product' : 'products'} detected)
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {workbook.sheets.length > 1 && (
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>Sheet:</span>
                      <select
                        value={activeSheetIdx}
                        onChange={(e) => handleSheetChange(Number(e.target.value))}
                        className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {workbook.sheets.map((s, idx) => (
                          <option key={s.sheetName} value={idx}>
                            {s.sheetName} ({s.rows.length} rows)
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleReset}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 font-semibold cursor-pointer"
                  >
                    Choose different file
                  </button>
                </div>
              </div>

              {/* Interactive Column Auto-Mapper Panel */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Column Auto-Mapper ({mappedFieldCount} of {CSV_FIELD_DEFINITIONS.length} fields matched)
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Verify or adjust which spreadsheet column feeds each RangeCraft field.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedFields((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      {showAdvancedFields ? 'Hide Advanced Fields' : `Show All (${CSV_FIELD_DEFINITIONS.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetAutoMapping}
                      title="Re-run automatic header detection"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Auto-Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMapperExpanded((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {isMapperExpanded ? 'Collapse' : 'Expand'}
                    </button>
                  </div>
                </div>

                {isMapperExpanded && columnMapping && (
                  <div className="p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {visibleMappingFields.map((field) => {
                      const mappedColIdx = columnMapping[field.key];
                      const sampleVal = getFirstSampleForColumn(mappedColIdx);
                      const isMapped = mappedColIdx >= 0;
                      return (
                        <div
                          key={field.key}
                          className={`p-2.5 rounded-xl border text-xs ${
                            isMapped
                              ? 'bg-white dark:bg-slate-900 border-emerald-300/70 dark:border-emerald-800/60'
                              : 'bg-white/60 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                              {field.label}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isMapped
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {isMapped ? 'Mapped' : 'Default 0'}
                            </span>
                          </div>
                          <select
                            value={mappedColIdx}
                            onChange={(e) => handleMappingChange(field.key, Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
                          >
                            <option value={-1}>-- Leave Blank / Default --</option>
                            {activeSheet.headers.map((h, colIdx) => (
                              <option key={`${field.key}-${colIdx}`} value={colIdx}>
                                {h}
                              </option>
                            ))}
                          </select>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                            {isMapped ? `Sample: "${sampleVal}"` : field.requiredHint || 'Optional field'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
                        {effectiveLimit.toLocaleString()} {effectiveLimit === 1 ? 'product' : 'products'}. We&apos;ll save this mapped range so all{' '}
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
                    <strong>Why it pays for itself:</strong> Most businesses overlook a structured promotional schedule — yet planned, well-spaced sales help protect retail margin compared to reactive ad-hoc discounting while saving hours of weekly spreadsheet admin.
                  </p>
                </div>
              ) : parsedProducts ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Fits your {currentPlanDef.shortLabel} plan ({detectedCount.toLocaleString()} of{' '}
                    {effectiveLimit.toLocaleString()} product slots used). Ready to import!
                  </span>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                  No importable rows matched with the current column mapping. Adjust your SKU / Product Name columns above.
                </div>
              )}

              {/* Quick Summary Metrics */}
              {portfolioAnalysis && parsedProducts && (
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
              {parsedProducts && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>
                      {isOverPlanLimit
                        ? `Previewing Row 1 of ${parsedProducts.length.toLocaleString()} detected products`
                        : `Live Mapped Preview (first ${Math.min(5, parsedProducts.length)} of ${parsedProducts.length} products)`}
                    </span>
                    <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      Unmapped numbers stay $0 (no hidden defaults)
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
                          <th className="py-2 px-3">Stock</th>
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
                            <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                              {p.stockLevel !== undefined ? p.stockLevel.toLocaleString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Optional AI Check */}
              {parsedProducts && (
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
              )}
            </div>
          )}
        </div>

        {/* STEP 3: Clear Footer Choice */}
        <div className="shrink-0 px-4 py-4 sm:px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 space-y-3">
          {parsedProducts ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Step 3: Choose what happens next
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isOverPlanLimit && recommendedPlan
                    ? `Upgrade to ${recommendedPlan.shortLabel} to unlock all ${detectedCount.toLocaleString()} products — your mapped range stays saved and imports automatically.`
                    : 'Saves your mapped products and builds a draft 52-week schedule you can edit anytime.'}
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
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Upload a CSV or Excel file to map columns and preview your products.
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

