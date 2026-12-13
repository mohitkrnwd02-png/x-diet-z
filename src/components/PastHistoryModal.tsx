import React, { useEffect, useMemo, useState } from 'react';
import { MealItem, MealsByDate } from '../types';
import { summarizeMeals } from '../utils/nutrition';
import { formatFullDateLabel, getTodayDateKey } from '../utils/date';
import { MealPhotoGallery } from './MealPhotoGallery';
import { History, X, ChevronRight, CalendarDays, Droplets, LayoutGrid, List } from 'lucide-react';

interface PastHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  mealsByDate: MealsByDate;
  waterLogs: Record<string, number>;
  calorieTarget: number;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  onDeleteMealPhotos?: (mealIds: string[]) => void;
  onDeleteMeals?: (mealIds: string[]) => void;
}

interface DaySummaryRow {
  dateKey: string;
  mealCount: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  waterMl: number;
}

export const PastHistoryModal: React.FC<PastHistoryModalProps> = ({
  isOpen,
  onClose,
  mealsByDate,
  waterLogs,
  calorieTarget,
  selectedDate,
  onSelectDate,
  onDeleteMealPhotos,
  onDeleteMeals,
}) => {
  const [viewMode, setViewMode] = useState<'days' | 'gallery'>('days');
  const todayKey = getTodayDateKey();

  useEffect(() => {
    if (!isOpen) {
      setViewMode('days');
    }
  }, [isOpen]);

  // Lock background page scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  const rows: DaySummaryRow[] = useMemo(() => {
    const dateSet = new Set<string>();
    for (const [dateKey, list] of Object.entries(mealsByDate)) {
      if (Array.isArray(list) && list.length > 0) {
        dateSet.add(dateKey);
      }
    }
    for (const [dateKey, ml] of Object.entries(waterLogs)) {
      if (Number(ml) > 0) {
        dateSet.add(dateKey);
      }
    }

    const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    return sortedDates.map((dateKey) => {
      const dayMeals = mealsByDate[dateKey] || [];
      const completedDayMeals = dayMeals.filter((m) => m.isCompleted === true);
      const summary = summarizeMeals(completedDayMeals);
      return {
        dateKey,
        mealCount: dayMeals.length,
        calories: summary.calories,
        protein: summary.protein,
        carbs: summary.carbs,
        fats: summary.fats,
        waterMl: Number(waterLogs[dateKey]) || 0,
      };
    });
  }, [mealsByDate, waterLogs]);

  const allMeals: MealItem[] = useMemo(() => {
    const list: MealItem[] = [];
    for (const dayMeals of Object.values(mealsByDate)) {
      if (Array.isArray(dayMeals)) {
        list.push(...dayMeals);
      }
    }
    return list;
  }, [mealsByDate]);

  if (!isOpen) return null;

  const totalRecordedMeals = rows.reduce((sum, r) => sum + r.mealCount, 0);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="past-history-modal-title"
    >
      <div className="glass-modal w-full h-[100dvh] sm:h-auto sm:max-h-[88vh] sm:max-w-xl rounded-none sm:rounded-[32px] flex flex-col overflow-hidden">
        {/* 1. Pinned Frosted Header */}
        <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-b border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pb-3.5 pt-[max(1rem,env(safe-area-inset-top))] sm:py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div id="past-history-modal-title" className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
                <History className="w-5 h-5 text-[#D41514] shrink-0" />
                <span>Past History</span>
              </div>
              <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                {rows.length} {rows.length === 1 ? 'recorded day' : 'recorded days'} · {totalRecordedMeals}{' '}
                {totalRecordedMeals === 1 ? 'meal' : 'meals'} logged
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="glass-btn-silver min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full shrink-0"
              aria-label="Close past history"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Segmented View Toggle: Daily Log vs Photo Gallery */}
          <div className="glass-well p-1 rounded-2xl grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('days')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                viewMode === 'days'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Daily Summary</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                viewMode === 'gallery'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Photo Gallery</span>
            </button>
          </div>
        </div>

        {/* 2. Single Internal Scrollable Body */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-3">
          {viewMode === 'gallery' ? (
            <MealPhotoGallery
              meals={allMeals}
              onSelectDate={(dateKey) => {
                onSelectDate(dateKey);
                onClose();
              }}
              onDeleteMealPhotos={onDeleteMealPhotos}
              onDeleteMeals={onDeleteMeals}
              columnsClassName="grid-cols-2 sm:grid-cols-3"
            />
          ) : rows.length === 0 ? (
            <div className="glass-subcard rounded-2xl p-6 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-[#D41514] mx-auto opacity-85" />
              <h3 className="text-sm font-semibold text-[#CDCBCA]">No Recorded Days Yet</h3>
              <p className="text-xs text-[#8E8D8C] leading-relaxed">
                Log your first meal or water glass on any day and your full daily history will stay saved here forever.
              </p>
            </div>
          ) : (
            rows.map((row) => {
              const isSelected = row.dateKey === selectedDate;
              const pct =
                calorieTarget > 0 ? Math.min(100, Math.round((row.calories / calorieTarget) * 100)) : 0;

              return (
                <button
                  key={row.dateKey}
                  type="button"
                  onClick={() => {
                    onSelectDate(row.dateKey);
                    onClose();
                  }}
                  className={`glass-subcard cascade-card w-full rounded-2xl p-4 text-left transition-all cursor-pointer ${
                    isSelected ? 'ring-1 ring-[#D41514] shadow-[0_0_20px_rgba(212,21,20,0.28)]' : ''
                  }`}
                >
                  <div className="relative z-10 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#CDCBCA] truncate">
                          {formatFullDateLabel(row.dateKey, todayKey)}
                        </h3>
                        <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {row.mealCount} {row.mealCount === 1 ? 'meal' : 'meals'}
                          </span>
                          {row.waterMl > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Droplets className="w-3 h-3 text-[#D41514]" />
                                {row.waterMl} ml
                              </span>
                            </>
                          )}
                          {isSelected && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#E63946] font-semibold">Viewing</span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right tabular-nums">
                          <span className="cascade-t3 text-base font-extrabold text-[#E63946] block leading-tight">
                            {row.calories}
                          </span>
                          <span className="cascade-t2 text-[11px] text-[#8E8D8C]">kcal</span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#8E8D8C]" />
                      </div>
                    </div>

                    {/* Macro breakdown row */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[rgba(205,203,202,0.12)] text-xs tabular-nums">
                      <div className="glass-well rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[#8E8D8C]">P</span>
                        <span className="font-semibold text-[#CDCBCA]">{row.protein.toFixed(1)}g</span>
                      </div>
                      <div className="glass-well rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[#8E8D8C]">C</span>
                        <span className="font-semibold text-[#CDCBCA]">{row.carbs.toFixed(1)}g</span>
                      </div>
                      <div className="glass-well rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[#8E8D8C]">F</span>
                        <span className="font-semibold text-[#CDCBCA]">{row.fats.toFixed(1)}g</span>
                      </div>
                    </div>

                    {/* Mini progress tube */}
                    {calorieTarget > 0 && (
                      <div className="glass-tube w-full h-1.5 rounded-full overflow-hidden p-[0.5px]">
                        <div
                          className="liquid-fill-crimson h-full rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
