import React from 'react';
import { Plus, Upload, Sparkles, Info } from 'lucide-react';
import { ThemeMode } from '../types';

interface EmptyRangeNoticeCardProps {
  title: string;
  description: string;
  currentTheme?: ThemeMode | string;
  onAddSku?: () => void;
  onImportCsv?: () => void;
  onLoadExample?: () => void;
  compact?: boolean;
}

export const EmptyRangeNoticeCard: React.FC<EmptyRangeNoticeCardProps> = ({
  title,
  description,
  currentTheme = 'light',
  onAddSku,
  onImportCsv,
  onLoadExample,
  compact = false,
}) => {
  const isLight = String(currentTheme).includes('light');

  return (
    <div
      className={`rounded-2xl border ${compact ? 'p-5' : 'p-6 sm:p-7'} ${
        isLight
          ? 'bg-white border-slate-200 text-slate-900'
          : 'bg-[#111726] border-slate-800 text-slate-100'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] dark:text-blue-400">
            <Info className="w-4 h-4 shrink-0" />
            <span>No Products in Active Catalog</span>
          </div>
          <h3 className={`text-base sm:text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {title}
          </h3>
          <p className={`text-xs sm:text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            {description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onAddSku && (
            <button
              type="button"
              onClick={onAddSku}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Single SKU</span>
            </button>
          )}
          {onImportCsv && (
            <button
              type="button"
              onClick={onImportCsv}
              className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Import CSV Range</span>
            </button>
          )}
          {onLoadExample && (
            <button
              type="button"
              onClick={onLoadExample}
              className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-amber-950/30 border-amber-700/60 text-amber-200 hover:bg-amber-900/40'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Load Example Range</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
