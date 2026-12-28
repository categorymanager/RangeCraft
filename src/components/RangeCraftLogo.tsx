import React from 'react';

interface RangeCraftLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  variant?: 'full' | 'icon-only' | 'wordmark' | 'spoke';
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

  const spokeSizeMap = {
    xs: 'w-4 h-4',
    sm: 'w-5 h-5',
    md: 'w-6 h-6',
    lg: 'w-7 h-7',
    xl: 'w-9 h-9',
    '2xl': 'w-11 h-11',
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

  if (variant === 'spoke') {
    return (
      <div className={`${hasDisplayOverride ? '' : 'inline-flex '}items-center gap-2 sm:gap-2.5 select-none ${className}`}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 ${spokeSizeMap[size]} ${
            isWhite ? 'text-white' : 'text-[var(--rc-accent-primary)]'
          }`}
        >
          <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="3.77" y1="7.25" x2="20.23" y2="16.75" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="20.23" y1="7.25" x2="3.77" y2="16.75" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <span
          className={`font-display font-semibold tracking-[-0.02em] leading-none ${textTitleSizeMap[size]} ${
            isWhite ? 'text-white' : 'text-[var(--rc-ink-primary)]'
          }`}
        >
          RangeCraft
        </span>
      </div>
    );
  }

  if (variant === 'wordmark') {
    return (
      <div className={`${hasDisplayOverride ? '' : 'inline-flex '}items-center select-none ${className}`}>
        <span
          className={`font-display font-semibold tracking-[-0.02em] ${textTitleSizeMap[size]} ${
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
      <div
        className={`relative shrink-0 ${iconSizeMap[size]} rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
          isWhite
            ? 'bg-white text-[#3b1d8f] shadow-xs'
            : 'bg-[var(--rc-accent-primary)] text-white shadow-xs'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="w-3/5 h-3/5"
        >
          <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="3.77" y1="7.25" x2="20.23" y2="16.75" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="20.23" y1="7.25" x2="3.77" y2="16.75" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>

      {variant === 'full' && (
        <div className="flex flex-col text-left leading-tight">
          <div className={`font-display font-semibold tracking-[-0.02em] flex items-center ${textTitleSizeMap[size]}`}>
            <span className={isWhite ? 'text-white' : 'text-[var(--rc-ink-primary)]'}>
              Range
            </span>
            <span className={isWhite ? 'text-[#ffe58a]' : 'text-[var(--rc-accent-primary)]'}>
              Craft
            </span>
          </div>

          {showSubtitle && (
            <div
              className={`font-semibold tracking-wide flex items-center gap-1.5 -mt-0.5 ${textSubtitleSizeMap[size]} ${
                isWhite ? 'text-white/75' : 'text-[var(--rc-ink-muted)]'
              }`}
            >
              <span>Promotion &amp; Margin Planner</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
