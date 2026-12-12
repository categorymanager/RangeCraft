import React from 'react';
import { Plus, Upload, Info } from 'lucide-react';
import { ThemeMode } from '../types';

interface EmptyRangeNoticeCardProps {
  title: string;
  description: string;
  currentTheme?: ThemeMode | string;
  onAddSku?: () => void;
  onImportCsv?: () => void;
  compact?: boolean;
}

export const EmptyRangeNoticeCard: React.FC<EmptyRangeNoticeCardProps> = ({
  title,
  description,
  currentTheme = 'light',
  onAddSku,
  onImportCsv,
  compact = false,
}) => {
  const isLight = String(currentTheme).includes('light');

  return (
    <div
      className={`rounded-2xl border ${compact ? 'p-5' : 'p-6 sm:p-7'} ${
        isLight
          ? 'bg-white border-slate-200 text-slate-900'
          : 'bg-[#1d1440] border-slate-800 text-slate-100'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#3b1d8f] dark:text-blue-400">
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
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#3b1d8f] hover:bg-[#2b1470] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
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
        </div>
      </div>
    </div>
  );
};
