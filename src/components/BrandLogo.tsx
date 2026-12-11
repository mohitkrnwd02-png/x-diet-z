import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  align?: 'left' | 'center';
  showTagline?: boolean;
  tagline?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  align = 'left',
  showTagline = true,
  tagline = 'PRECISION MACRO HUD',
  className = '',
}) => {
  const isCentered = align === 'center';

  const flankSizeClass =
    size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs' : 'text-[11px] sm:text-xs';
  const hairlineClass = size === 'sm' ? 'h-2.5' : size === 'lg' ? 'h-3.5' : 'h-3';
  const wordmarkSizeClass =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-lg sm:text-xl';

  return (
    <div
      className={`inline-flex flex-col ${
        isCentered ? 'items-center text-center' : 'items-start text-left'
      } select-none ${className}`}
    >
      <div className="inline-flex items-center gap-2 leading-none">
        <span
          className={`text-[#CDCBCA]/75 font-mono tracking-[0.22em] uppercase leading-none ${flankSizeClass}`}
        >
          x
        </span>
        <span aria-hidden="true" className={`w-[1px] ${hairlineClass} bg-[#CDCBCA]/25 shrink-0`} />
        <span className="relative inline-flex flex-col items-center">
          <span className={`text-[#CDCBCA] font-bold tracking-tight leading-none ${wordmarkSizeClass}`}>
            Diet
          </span>
          <span aria-hidden="true" className="mt-1 flex items-center gap-1 w-full justify-center">
            <span className="h-[2px] flex-1 rounded-full bg-[#D41514] shadow-[0_0_10px_#D41514]" />
            <span className="w-1 h-1 rounded-full bg-[#D41514] shadow-[0_0_10px_#D41514] shrink-0" />
          </span>
        </span>
        <span aria-hidden="true" className={`w-[1px] ${hairlineClass} bg-[#CDCBCA]/25 shrink-0`} />
        <span
          className={`text-[#CDCBCA]/75 font-mono tracking-[0.22em] uppercase leading-none ${flankSizeClass}`}
        >
          z
        </span>
      </div>

      {showTagline && (
        <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#CDCBCA]/55 mt-1.5 leading-none">
          {tagline}
        </span>
      )}
    </div>
  );
};
