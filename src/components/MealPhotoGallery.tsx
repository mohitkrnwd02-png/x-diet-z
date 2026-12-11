import React, { useMemo, useState } from 'react';
import { MealCategory, MealItem } from '../types';
import { formatDateLabel, formatFullDateLabel, getTodayDateKey } from '../utils/date';
import { FoodVisualBadge } from './FoodVisualBadge';
import {
  ArrowLeft,
  CalendarDays,
  Camera,
  Image as ImageIcon,
  Sparkles,
} from 'lucide-react';

interface MealPhotoGalleryProps {
  meals: MealItem[];
  onSelectDate?: (dateKey: string) => void;
  columnsClassName?: string;
}

type PhotoFilter = 'all' | 'photos';
type CategoryFilter = 'All' | MealCategory;

export const MealPhotoGallery: React.FC<MealPhotoGalleryProps> = ({
  meals,
  onSelectDate,
  columnsClassName = 'grid-cols-2 sm:grid-cols-3',
}) => {
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [selectedMeal, setSelectedMeal] = useState<MealItem | null>(null);

  const todayKey = getTodayDateKey();

  const sortedMeals = useMemo(() => {
    return [...meals].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.timestamp || '').localeCompare(a.timestamp || '');
    });
  }, [meals]);

  const photosCount = useMemo(
    () => sortedMeals.filter((m) => Boolean(m.thumbnailDataUrl || m.imageUrl)).length,
    [sortedMeals]
  );

  const filteredMeals = useMemo(() => {
    return sortedMeals.filter((meal) => {
      if (photoFilter === 'photos' && !(meal.thumbnailDataUrl || meal.imageUrl)) return false;
      if (categoryFilter !== 'All' && meal.category !== categoryFilter) return false;
      return true;
    });
  }, [sortedMeals, photoFilter, categoryFilter]);

  // Detail Lightbox View for a selected meal thumbnail
  if (selectedMeal) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedMeal(null)}
            className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Gallery</span>
          </button>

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

        <div className="glass-subcard rounded-2xl overflow-hidden border border-[rgba(205,203,202,0.18)]">
          {(selectedMeal.thumbnailDataUrl || selectedMeal.imageUrl) ? (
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
            <div className="relative px-5 pt-6 pb-4 bg-gradient-to-br from-[#D41514]/14 via-[#080808] to-[rgba(205,203,202,0.06)] border-b border-[rgba(205,203,202,0.12)] flex items-center justify-between">
              <FoodVisualBadge
                category={selectedMeal.category}
                foodName={selectedMeal.foodName}
                size={56}
              />
              <span className="text-xs text-[#8E8D8C] tabular-nums">
                {selectedMeal.weightGrams}g logged via text or preset
              </span>
            </div>
          )}

          <div className="p-4 sm:p-5 space-y-4">
            <div>
              <p className="text-xs text-[#8E8D8C] tabular-nums">
                {selectedMeal.category} · {formatFullDateLabel(selectedMeal.date, todayKey)} ·{' '}
                {selectedMeal.weightGrams}g
              </p>
              <h3 className="text-base sm:text-lg font-bold text-[#CDCBCA] mt-1 leading-snug">
                {selectedMeal.foodName}
              </h3>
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
    );
  }

  return (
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
            const totalMacroGrams = Math.max(
              1,
              Number(meal.protein) + Number(meal.carbs) + Number(meal.fats)
            );
            const proteinPct = Math.round((Number(meal.protein) / totalMacroGrams) * 100);
            const carbsPct = Math.round((Number(meal.carbs) / totalMacroGrams) * 100);
            const fatsPct = Math.max(0, 100 - proteinPct - carbsPct);

            return (
              <button
                key={meal.id}
                type="button"
                onClick={() => setSelectedMeal(meal)}
                className="glass-subcard cascade-card group relative aspect-square rounded-2xl overflow-hidden text-left cursor-pointer border border-[rgba(205,203,202,0.16)]"
              >
                {hasPhoto ? (
                  <>
                    <img
                      src={photoSrc}
                      alt={meal.foodName}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#080808] via-[#080808]/45 to-black/15"
                    />
                  </>
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-br from-[#D41514]/16 via-[#080808] to-[rgba(205,203,202,0.06)]"
                  />
                )}

                <div className="relative z-10 h-full p-3 flex flex-col justify-between">
                  {/* Top Row: Category & Date as clean unboxed text */}
                  <div className="flex items-center justify-between gap-1.5 text-[11px] text-[#CDCBCA]/85 tabular-nums">
                    <span className="truncate font-medium">{meal.category}</span>
                    <span className="shrink-0 text-[#8E8D8C]">{dateLabel}</span>
                  </div>

                  {/* Center Visual Anchor for meals logged without a camera photo */}
                  {!hasPhoto && (
                    <div className="my-auto space-y-2 py-1">
                      <FoodVisualBadge
                        category={meal.category}
                        foodName={meal.foodName}
                        size={44}
                      />
                      <div className="glass-tube w-full h-1.5 rounded-full overflow-hidden flex">
                        <div className="liquid-fill-crimson h-full" style={{ width: `${proteinPct}%` }} />
                        <div className="liquid-fill-silver h-full" style={{ width: `${carbsPct}%` }} />
                        <div className="bg-[#8E8D8C]/55 h-full" style={{ width: `${fatsPct}%` }} />
                      </div>
                    </div>
                  )}

                  {/* Bottom Title & Calorie Summary */}
                  <div className="space-y-0.5 min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-[#CDCBCA] line-clamp-2 leading-snug">
                      {meal.foodName}
                    </h3>
                    <p className="text-[11px] tabular-nums text-[#8E8D8C] truncate">
                      <span className="text-[#E63946] font-bold">{meal.calories} kcal</span>
                      <span aria-hidden="true"> · </span>
                      <span>P {Number(meal.protein).toFixed(0)}g</span>
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
