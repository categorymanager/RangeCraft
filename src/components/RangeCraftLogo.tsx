import React from 'react';

interface RangeCraftLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  variant?: 'full' | 'icon-only' | 'wordmark';
  themeVariant?: 'auto' | 'light' | 'dark' | 'white';
  className?: string;
  showSubtitle?: boolean;
}

export const RangeCraftLogo: React.FC<RangeCraftLogoProps> = ({
  size = 'md',
  variant = 'full',
  themeVariant = 'auto',
  className = '',
  showSubtitle = true,
}) => {
  const iconSizeMap = {
    xs: 'w-6 h-6',
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
    xl: 'w-14 h-14',
    '2xl': 'w-18 h-18',
  };

  const textTitleSizeMap = {
    xs: 'text-sm',
    sm: 'text-base',
    md: 'text-lg sm:text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl',
    '2xl': 'text-4xl',
  };

  const textSubtitleSizeMap = {
    xs: 'text-[9px]',
    sm: 'text-[10px]',
    md: 'text-[11px]',
    lg: 'text-xs',
    xl: 'text-sm',
    '2xl': 'text-base',
  };

  const isWhite = themeVariant === 'white';
  const hasDisplayOverride = /\b(hidden|block|flex|inline-flex|grid)\b/.test(className);

  if (variant === 'wordmark') {
    return (
      <div className={`${hasDisplayOverride ? '' : 'inline-flex '}items-center select-none ${className}`}>
        <span
          className={`font-display font-extrabold tracking-tight ${textTitleSizeMap[size]} ${
            isWhite ? 'text-white' : 'text-[var(--rc-ink-primary)]'
          }`}
        >
          RangeCraft
        </span>
      </div>
    );
  }

  return (
    <div className={`${hasDisplayOverride ? '' : 'inline-flex '}items-center gap-2.5 sm:gap-3 select-none ${className}`}>
      {/* Precision FMCG Shelf Matrix Emblem */}
      <div
        className={`relative shrink-0 ${iconSizeMap[size]} rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
          isWhite
            ? 'bg-white text-[#2B1B72] shadow-sm'
            : 'bg-[var(--rc-accent-primary)] text-white shadow-sm'
        }`}
      >
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-3/5 h-3/5"
        >
          <rect x="6" y="28" width="28" height="4.5" rx="2.25" fill="currentColor" fillOpacity={isWhite ? '0.35' : '0.45'} />
          <rect x="9" y="21" width="22" height="4.5" rx="2.25" fill="currentColor" fillOpacity={isWhite ? '0.68' : '0.75'} />
          <rect x="13" y="14" width="14" height="4.5" rx="2.25" fill="currentColor" fillOpacity="1" />
          <path
            d="M20 5L26 11.5H22V14H18V11.5H14L20 5Z"
            fill={isWhite ? '#2B1B72' : '#D2E46E'}
          />
          <circle cx="20" cy="5" r="2" fill="#9FF7C9" />
        </svg>
      </div>

      {/* Brand Typography */}
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-tight">
          <div className={`font-display font-extrabold tracking-tight flex items-center ${textTitleSizeMap[size]}`}>
            <span className={isWhite ? 'text-white' : 'text-[var(--rc-ink-primary)]'}>
              Range
            </span>
            <span className={isWhite ? 'text-[#D2E46E]' : 'text-[var(--rc-accent-primary)]'}>
              Craft
            </span>
          </div>

          {showSubtitle && (
            <div
              className={`font-medium tracking-wide flex items-center gap-1.5 -mt-0.5 ${textSubtitleSizeMap[size]} ${
                isWhite ? 'text-white/75' : 'text-[var(--rc-ink-muted)]'
              }`}
            >
              <span>FMCG Trade & Promotional Engine</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
