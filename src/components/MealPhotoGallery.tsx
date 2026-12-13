import React, { useEffect, useMemo, useState } from 'react';
import { MealCategory, MealItem } from '../types';
import { formatDateLabel, formatFullDateLabel, getTodayDateKey } from '../utils/date';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';
import {
  ArrowLeft,
  CalendarDays,
  Camera,
  Check,
  CheckSquare,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

interface MealPhotoGalleryProps {
  meals: MealItem[];
  onSelectDate?: (dateKey: string) => void;
  onDeleteMealPhotos?: (mealIds: string[]) => void;
  onDeleteMeals?: (mealIds: string[]) => void;
  columnsClassName?: string;
}

type PhotoFilter = 'all' | 'photos';
type CategoryFilter = 'All' | MealCategory;

interface PendingDeleteState {
  mode: 'single' | 'selected' | 'all';
  mealIds: string[];
  mealName?: string;
}

export function formatMacroGrams(value: number): string {
  const num = Number(value) || 0;
  const rounded1 = Math.round(num * 10) / 10;
  return rounded1 % 1 === 0 ? `${Math.round(rounded1)}g` : `${rounded1.toFixed(1)}g`;
}

export const MacroMiniBoxes: React.FC<{
  protein: number;
  carbs: number;
  fats: number;
  compact?: boolean;
}> = ({ protein, carbs, fats, compact = false }) => {
  return (
    <div className={`grid grid-cols-3 ${compact ? 'gap-1' : 'gap-1.5'} w-full`}>
      <div className="rounded-xl px-1 py-1.5 text-center bg-[rgba(212,21,20,0.12)] border border-[rgba(212,21,20,0.35)]">
        <span className="text-xs sm:text-sm font-bold text-white tabular-nums block leading-tight">
          {formatMacroGrams(protein)}
        </span>
        <span className="text-[9px] sm:text-[10px] font-semibold text-[#FF6B6B] block leading-tight mt-0.5">
          Protein
        </span>
      </div>

      <div className="rounded-xl px-1 py-1.5 text-center bg-[rgba(74,222,128,0.10)] border border-[rgba(74,222,128,0.30)]">
        <span className="text-xs sm:text-sm font-bold text-white tabular-nums block leading-tight">
          {formatMacroGrams(carbs)}
        </span>
        <span className="text-[9px] sm:text-[10px] font-semibold text-[#4ADE80] block leading-tight mt-0.5">
          Carbs
        </span>
      </div>

      <div className="rounded-xl px-1 py-1.5 text-center bg-[rgba(250,204,21,0.10)] border border-[rgba(250,204,21,0.30)]">
        <span className="text-xs sm:text-sm font-bold text-white tabular-nums block leading-tight">
          {formatMacroGrams(fats)}
        </span>
        <span className="text-[9px] sm:text-[10px] font-semibold text-[#FACC15] block leading-tight mt-0.5">
          Fat
        </span>
      </div>
    </div>
  );
};

export const MealPhotoGallery: React.FC<MealPhotoGalleryProps> = ({
  meals,
  onSelectDate,
  onDeleteMealPhotos,
  onDeleteMeals,
  columnsClassName = 'grid-cols-2 sm:grid-cols-3',
}) => {
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [selectedMealId, setSelectedMealId] = useState<string | null>(null);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteState | null>(null);

  const todayKey = getTodayDateKey();

  const sortedMeals = useMemo(() => {
    return [...meals].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.timestamp || '').localeCompare(a.timestamp || '');
    });
  }, [meals]);

  const photoMeals = useMemo(
    () => sortedMeals.filter((m) => Boolean(m.thumbnailDataUrl || m.imageUrl)),
    [sortedMeals]
  );

  const photosCount = photoMeals.length;

  const selectedMeal = useMemo(
    () => (selectedMealId ? sortedMeals.find((m) => m.id === selectedMealId) || null : null),
    [sortedMeals, selectedMealId]
  );

  useEffect(() => {
    if (selectedMealId && !selectedMeal) {
      setSelectedMealId(null);
    }
  }, [selectedMealId, selectedMeal]);

  useEffect(() => {
    if (photosCount === 0) {
      setIsSelectMode(false);
      setSelectedPhotoIds(new Set());
      return;
    }
    const validIds = new Set(photoMeals.map((m) => m.id));
    setSelectedPhotoIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [photosCount, photoMeals]);

  useEffect(() => {
    if (!pendingDelete && !selectedMealId) return;
    const handleCloseOverlay = (e: Event) => {
      if (pendingDelete) {
        e.preventDefault();
        setPendingDelete(null);
      } else if (selectedMealId) {
        e.preventDefault();
        setSelectedMealId(null);
      }
    };
    window.addEventListener('xdietz:close-overlay', handleCloseOverlay);
    return () => window.removeEventListener('xdietz:close-overlay', handleCloseOverlay);
  }, [pendingDelete, selectedMealId]);

  const filteredMeals = useMemo(() => {
    return sortedMeals.filter((meal) => {
      if (photoFilter === 'photos' && !(meal.thumbnailDataUrl || meal.imageUrl)) return false;
      if (categoryFilter !== 'All' && meal.category !== categoryFilter) return false;
      return true;
    });
  }, [sortedMeals, photoFilter, categoryFilter]);

  const togglePhotoSelection = (mealId: string) => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setSelectedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(mealId)) {
        next.delete(mealId);
      } else {
        next.add(mealId);
      }
      return next;
    });
  };

  const handleConfirmDeletePhotoOnly = () => {
    if (!pendingDelete) return;
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    onDeleteMealPhotos?.(pendingDelete.mealIds);
    setSelectedPhotoIds(new Set());
    setIsSelectMode(false);
    setPendingDelete(null);
  };

  const handleConfirmDeleteEntireMeal = () => {
    if (!pendingDelete) return;
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    if (selectedMealId && pendingDelete.mealIds.includes(selectedMealId)) {
      setSelectedMealId(null);
    }
    onDeleteMeals?.(pendingDelete.mealIds);
    setSelectedPhotoIds(new Set());
    setIsSelectMode(false);
    setPendingDelete(null);
  };

  const confirmationModalNode = pendingDelete ? (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setPendingDelete(null);
        }
      }}
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-photo-modal-title"
    >
      <div className="max-w-sm w-full rounded-[24px] p-6 space-y-5 bg-[#0E0E0E] border border-[#CDCBCA]/20 shadow-[0_24px_60px_rgba(0,0,0,0.95)] text-[#CDCBCA]">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF6B6B]">
              <Trash2 className="w-3.5 h-3.5 text-[#D41514]" />
              <span>Photo Storage Cleanup</span>
            </div>
            <h3 id="delete-photo-modal-title" className="text-base font-bold text-[#CDCBCA]">
              {pendingDelete.mode === 'all'
                ? `Delete All ${pendingDelete.mealIds.length} Meal Photos?`
                : pendingDelete.mode === 'selected'
                  ? `Delete ${pendingDelete.mealIds.length} Selected Photo${
                      pendingDelete.mealIds.length === 1 ? '' : 's'
                    }?`
                  : 'Delete Meal Photo?'}
            </h3>
            <p className="text-xs text-[#8E8D8C] leading-relaxed">
              {pendingDelete.mode === 'single' && pendingDelete.mealName
                ? `Free up local storage for "${pendingDelete.mealName}". Your logged calories and macros stay safe unless you delete the entire meal.`
                : 'Free up local storage immediately. Your logged meal names, calories, and macro breakdown stay intact unless you delete the entire meal.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPendingDelete(null)}
            className="w-8 h-8 rounded-full bg-white/[0.05] border border-[#CDCBCA]/15 flex items-center justify-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors shrink-0"
            aria-label="Cancel photo deletion"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleConfirmDeletePhotoOnly}
            className="glass-btn-crimson w-full py-3 px-4 rounded-xl font-semibold text-xs sm:text-sm text-white flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(212,21,20,0.4)]"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Photo Only (Keep Macros)</span>
          </button>

          {pendingDelete.mode !== 'all' && onDeleteMeals && (
            <button
              type="button"
              onClick={handleConfirmDeleteEntireMeal}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#FF6B6B] hover:text-white bg-[#D41514]/10 hover:bg-[#D41514]/25 border border-[#D41514]/35 transition-colors"
            >
              Delete Entire Meal
            </button>
          )}

          <button
            type="button"
            onClick={() => setPendingDelete(null)}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#CDCBCA] bg-white/[0.05] hover:bg-white/[0.10] border border-[#CDCBCA]/15 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Detail Lightbox View for a selected meal
  if (selectedMeal) {
    const hasSelectedPhoto = Boolean(selectedMeal.thumbnailDataUrl || selectedMeal.imageUrl);
    return (
      <>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedMealId(null)}
              className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Gallery</span>
            </button>

            <div className="flex items-center gap-2">
              {hasSelectedPhoto && onDeleteMealPhotos && (
                <button
                  type="button"
                  onClick={() => {
                    void playPureDewPluck('tab');
                    triggerNavHaptic('tab');
                    setPendingDelete({
                      mode: 'single',
                      mealIds: [selectedMeal.id],
                      mealName: selectedMeal.foodName,
                    });
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-[#D41514]/15 hover:bg-[#D41514]/25 border border-[#D41514]/50 text-[#FF6B6B] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete This Photo</span>
                </button>
              )}

              {onSelectDate && (
                <button
                  type="button"
                  onClick={() => onSelectDate(selectedMeal.date)}
                  className="glass-btn-crimson px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Open Day in Diary</span>
                </button>
              )}
            </div>
          </div>

          <div className="glass-subcard rounded-2xl overflow-hidden border border-[rgba(205,203,202,0.18)]">
            {hasSelectedPhoto ? (
              <div className="relative w-full aspect-[4/3] max-h-72 bg-[#080808] overflow-hidden">
                <img
                  src={selectedMeal.thumbnailDataUrl || selectedMeal.imageUrl}
                  alt={selectedMeal.foodName}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#080808] via-[#080808]/60 to-transparent"
                />
              </div>
            ) : (
              <div className="p-4 bg-[#0B0B0E] border-b border-[rgba(205,203,202,0.12)] space-y-2">
                <MacroMiniBoxes
                  protein={selectedMeal.protein}
                  carbs={selectedMeal.carbs}
                  fats={selectedMeal.fats}
                />
              </div>
            )}

            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    {selectedMeal.category} · {formatFullDateLabel(selectedMeal.date, todayKey)} ·{' '}
                    {selectedMeal.weightGrams}g
                  </p>
                  <h3 className="text-base sm:text-lg font-bold text-[#CDCBCA] mt-1 leading-snug">
                    {selectedMeal.foodName}
                  </h3>
                </div>
                <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full bg-[rgba(212,21,20,0.16)] border border-[rgba(212,21,20,0.40)] text-xs font-bold text-[#FF6B6B] tabular-nums">
                  {selectedMeal.calories} kcal
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div className="glass-well rounded-xl p-2.5 text-center">
                  <span className="text-[11px] text-[#8E8D8C] block">Calories</span>
                  <span className="text-base font-extrabold text-[#E63946] tabular-nums block mt-0.5">
                    {selectedMeal.calories}
                  </span>
                </div>
                <div className="glass-well rounded-xl p-2.5 text-center">
                  <span className="text-[11px] text-[#8E8D8C] block">Protein</span>
                  <span className="text-base font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {Number(selectedMeal.protein).toFixed(1)}g
                  </span>
                </div>
                <div className="glass-well rounded-xl p-2.5 text-center">
                  <span className="text-[11px] text-[#8E8D8C] block">Carbs</span>
                  <span className="text-base font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {Number(selectedMeal.carbs).toFixed(1)}g
                  </span>
                </div>
                <div className="glass-well rounded-xl p-2.5 text-center">
                  <span className="text-[11px] text-[#8E8D8C] block">Fats</span>
                  <span className="text-base font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {Number(selectedMeal.fats).toFixed(1)}g
                  </span>
                </div>
              </div>

              {selectedMeal.ingredientItems && selectedMeal.ingredientItems.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[rgba(205,203,202,0.12)]">
                  <h4 className="text-xs font-semibold text-[#CDCBCA]">Ingredients</h4>
                  <div className="space-y-1">
                    {selectedMeal.ingredientItems.map((ing) => (
                      <div
                        key={ing.id}
                        className="flex items-center justify-between text-xs text-[#8E8D8C] tabular-nums"
                      >
                        <span className="truncate pr-2">
                          {ing.name} ({ing.weightGrams}g)
                        </span>
                        <span className="shrink-0 text-[#CDCBCA]">
                          {ing.calories} kcal · P {Number(ing.protein).toFixed(1)}g
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedMeal.healthTips && (
                <div className="glass-well rounded-xl p-3 text-xs text-[#CDCBCA]/90 leading-relaxed flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#D41514] shrink-0 mt-0.5" />
                  <span>{selectedMeal.healthTips}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        {confirmationModalNode}
      </>
    );
  }

  return (
    <>
      <div className="space-y-3.5">
        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="glass-well p-1 rounded-xl grid grid-cols-2 gap-1 sm:w-auto">
            <button
              type="button"
              onClick={() => setPhotoFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                photoFilter === 'all'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              All Meals ({sortedMeals.length})
            </button>
            <button
              type="button"
              onClick={() => setPhotoFilter('photos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums flex items-center justify-center gap-1.5 ${
                photoFilter === 'photos'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Photos ({photosCount})</span>
            </button>
          </div>

          <div className="glass-well p-1 rounded-xl flex items-center gap-1 overflow-x-auto">
            {(['All', 'Breakfast', 'Lunch', 'Dinner', 'Snacks'] as CategoryFilter[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all shrink-0 ${
                  categoryFilter === cat
                    ? 'glass-btn-silver text-[#CDCBCA]'
                    : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Gallery Bulk Photo Controls (shown when >= 1 saved meal photo exists) */}
        {photosCount > 0 && onDeleteMealPhotos && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void playPureDewPluck('tab');
                    triggerNavHaptic('tab');
                    setIsSelectMode((prev) => {
                      const next = !prev;
                      if (!next) setSelectedPhotoIds(new Set());
                      return next;
                    });
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                    isSelectMode
                      ? 'glass-btn-crimson'
                      : 'glass-btn-silver text-[#CDCBCA]'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{isSelectMode ? 'Done Selecting' : 'Select Photos'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void playPureDewPluck('tab');
                    triggerNavHaptic('tab');
                    setPendingDelete({
                      mode: 'all',
                      mealIds: photoMeals.map((m) => m.id),
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-[#D41514]/10 hover:bg-[#D41514]/20 border border-[#D41514] text-[#FF6B6B] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All Photos</span>
                </button>
              </div>
            </div>

            {isSelectMode && (
              <div className="glass-subcard rounded-2xl px-3.5 py-2.5 border border-[#D41514]/45 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#CDCBCA] font-medium tabular-nums">
                  {selectedPhotoIds.size === 0
                    ? 'Tap photo cards below to select'
                    : `${selectedPhotoIds.size} photo${selectedPhotoIds.size === 1 ? '' : 's'} selected`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPhotoIds.size === photoMeals.length) {
                        setSelectedPhotoIds(new Set());
                      } else {
                        setSelectedPhotoIds(new Set(photoMeals.map((m) => m.id)));
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#CDCBCA] bg-white/[0.06] hover:bg-white/[0.12] border border-[#CDCBCA]/20 transition-colors"
                  >
                    {selectedPhotoIds.size === photoMeals.length ? 'Clear All' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedPhotoIds.size === 0}
                    onClick={() => {
                      if (selectedPhotoIds.size === 0) return;
                      void playPureDewPluck('tab');
                      triggerNavHaptic('tab');
                      setPendingDelete({
                        mode: 'selected',
                        mealIds: Array.from(selectedPhotoIds),
                      });
                    }}
                    className="glass-btn-crimson px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed tabular-nums"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Selected ({selectedPhotoIds.size})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty States */}
        {sortedMeals.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center space-y-2">
            <ImageIcon className="w-8 h-8 text-[#D41514] mx-auto opacity-85" />
            <h3 className="text-sm font-semibold text-[#CDCBCA]">No Logged Meals Yet</h3>
            <p className="text-xs text-[#8E8D8C] leading-relaxed">
              Scan a food photo or log a meal to build your visual meal gallery.
            </p>
          </div>
        ) : filteredMeals.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center space-y-2">
            <Camera className="w-8 h-8 text-[#D41514] mx-auto opacity-85" />
            <h3 className="text-sm font-semibold text-[#CDCBCA]">
              {photoFilter === 'photos' ? 'No Meal Photos Found' : 'No Matching Meals'}
            </h3>
            <p className="text-xs text-[#8E8D8C] leading-relaxed">
              {photoFilter === 'photos'
                ? 'Use Take a Photo or Upload from Gallery in the AI Meal Scanner to capture food photos.'
                : 'Try clearing your category filter to view all logged meals.'}
            </p>
          </div>
        ) : (
          <div className={`grid ${columnsClassName} gap-3`}>
            {filteredMeals.map((meal) => {
              const photoSrc = meal.thumbnailDataUrl || meal.imageUrl;
              const hasPhoto = Boolean(photoSrc);
              const dateLabel = formatDateLabel(meal.date, todayKey);
              const isSelected = selectedPhotoIds.has(meal.id);

              if (hasPhoto) {
                return (
                  <div
                    key={meal.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (isSelectMode) {
                        togglePhotoSelection(meal.id);
                      } else {
                        setSelectedMealId(meal.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSelectMode) {
                          togglePhotoSelection(meal.id);
                        } else {
                          setSelectedMealId(meal.id);
                        }
                      }
                    }}
                    className={`glass-subcard cascade-card group relative aspect-square min-h-[168px] rounded-2xl overflow-hidden text-left cursor-pointer border transition-all ${
                      isSelectMode && isSelected
                        ? 'border-[#D41514] ring-2 ring-[#D41514] shadow-[0_0_20px_rgba(212,21,20,0.45)]'
                        : 'border-[rgba(205,203,202,0.16)]'
                    }`}
                  >
                    <img
                      src={photoSrc}
                      alt={meal.foodName}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#080808] via-[#080808]/45 to-black/25"
                    />

                    <div className="relative z-10 h-full p-2.5 sm:p-3 flex flex-col justify-between">
                      {/* Top Row: Category/Date + Top-Right Trash or Checkbox */}
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 text-[10px] sm:text-[11px] text-[#CDCBCA]/90 tabular-nums leading-tight">
                          <span className="block truncate font-semibold">{meal.category}</span>
                          <span className="block text-[#CDCBCA]/70">{dateLabel}</span>
                        </div>

                        {isSelectMode ? (
                          <span
                            aria-hidden="true"
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                              isSelected
                                ? 'bg-[#D41514] border-[#D41514] text-white shadow-[0_0_12px_rgba(212,21,20,0.75)]'
                                : 'bg-black/60 border-white/35 text-transparent backdrop-blur-md'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          onDeleteMealPhotos && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void playPureDewPluck('tab');
                                triggerNavHaptic('tab');
                                setPendingDelete({
                                  mode: 'single',
                                  mealIds: [meal.id],
                                  mealName: meal.foodName,
                                });
                              }}
                              className="w-7 h-7 rounded-full bg-black/65 hover:bg-[#D41514]/85 border border-white/15 backdrop-blur-md flex items-center justify-center text-[#CDCBCA] hover:text-white transition-colors shrink-0"
                              aria-label={`Delete photo for ${meal.foodName}`}
                              title="Delete photo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>

                      {/* Bottom Title & Calorie Summary */}
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-[#CDCBCA] line-clamp-2 leading-snug">
                          {meal.foodName}
                        </h3>
                        <p className="text-[11px] tabular-nums text-[#CDCBCA]/80 truncate">
                          <span className="text-[#E63946] font-bold">{meal.calories} kcal</span>
                          <span aria-hidden="true"> · </span>
                          <span>P {formatMacroGrams(meal.protein)}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // Photo-less Meal Card: Separate Color-Coded Macro Mini-Boxes + Title/Meta + Crimson kcal pill
              return (
                <div
                  key={meal.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!isSelectMode) {
                      setSelectedMealId(meal.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!isSelectMode) {
                        setSelectedMealId(meal.id);
                      }
                    }
                  }}
                  className={`glass-subcard cascade-card group relative min-h-[168px] aspect-square rounded-2xl overflow-hidden text-left border border-[rgba(205,203,202,0.16)] transition-opacity ${
                    isSelectMode ? 'opacity-60 cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-br from-[#121216] via-[#09090B] to-[#080808]"
                  />

                  <div className="relative z-10 h-full p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                    {/* 3-Column Color-Coded Macro Mini-Boxes */}
                    <MacroMiniBoxes
                      protein={meal.protein}
                      carbs={meal.carbs}
                      fats={meal.fats}
                      compact
                    />

                    {/* Bottom: Meal Title, Type/Date Metadata, and Crimson Calories Pill */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-[#CDCBCA] line-clamp-2 leading-snug">
                          {meal.foodName}
                        </h3>
                        <p className="text-[10px] sm:text-[11px] text-[#8E8D8C] tabular-nums truncate mt-0.5">
                          {meal.category} · {dateLabel}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[rgba(212,21,20,0.16)] border border-[rgba(212,21,20,0.40)] text-[11px] font-bold text-[#FF6B6B] tabular-nums">
                          {meal.calories} kcal
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmationModalNode}
    </>
  );
};
