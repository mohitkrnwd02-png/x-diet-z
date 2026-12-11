import React from 'react';
import { Droplets, X, Clock, Plus } from 'lucide-react';

interface HydrationPromptBannerProps {
  visible: boolean;
  consumedMl: number;
  targetMl: number;
  onLogWater: (amountMl: number) => void;
  onSnooze: (minutes: number) => void;
  onDismiss: () => void;
}

export const HydrationPromptBanner: React.FC<HydrationPromptBannerProps> = ({
  visible,
  consumedMl,
  targetMl,
  onLogWater,
  onSnooze,
  onDismiss,
}) => {
  if (!visible) return null;

  const safeTarget = Math.max(250, targetMl || 3000);
  const safeConsumed = Math.max(0, consumedMl || 0);
  const remainingMl = Math.max(0, safeTarget - safeConsumed);
  const remainingGlasses = Math.ceil(remainingMl / 250);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 w-[92%] max-w-md z-[60]"
    >
      <div className="glass-modal cascade-card rounded-3xl p-4 ring-1 ring-[#D41514]/75 shadow-[0_18px_46px_rgba(212,21,20,0.34)]">
        <div className="relative z-10 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="glass-btn-crimson cascade-t3 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                <Droplets className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-[#CDCBCA] leading-tight">Hydration Check-In</h4>
                <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5 truncate">
                  {remainingMl > 0
                    ? `${remainingMl} ml left (${remainingGlasses} glasses) · ${safeConsumed}/${safeTarget} ml`
                    : `Daily hydration target complete (${safeConsumed} ml)`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="glass-btn-silver min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full shrink-0"
              aria-label="Dismiss hydration reminder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onLogWater(250)}
              className="glass-btn-crimson flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 tabular-nums"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>1 Glass (250ml)</span>
            </button>
            <button
              type="button"
              onClick={() => onLogWater(500)}
              className="glass-btn-silver py-2 px-3 rounded-xl text-xs font-semibold tabular-nums"
            >
              +500ml
            </button>
            <button
              type="button"
              onClick={() => onSnooze(15)}
              className="glass-btn-silver py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0"
              aria-label="Snooze reminder for 15 minutes"
            >
              <Clock className="w-3.5 h-3.5 text-[#D41514]" />
              <span>15m</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
