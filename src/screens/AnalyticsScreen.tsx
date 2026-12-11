import React, { useState } from 'react';
import { UserProfile, MealItem } from '../types';
import { summarizeMeals } from '../utils/nutrition';
import { formatLocalDateKey } from '../utils/date';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { MealPhotoGallery } from '../components/MealPhotoGallery';
import { BrandLogo } from '../components/BrandLogo';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import { FoodVisualBadge } from '../components/FoodVisualBadge';
import { BarChart2, Award, Flame, LayoutGrid, List } from 'lucide-react';

interface AnalyticsScreenProps {
  profile: UserProfile;
  meals: MealItem[];
  onSelectDate?: (dateKey: string) => void;
  onOpenApiKeyModal: () => void;
}

export const AnalyticsScreen: React.FC<AnalyticsScreenProps> = ({
  profile,
  meals,
  onSelectDate,
  onOpenApiKeyModal,
}) => {
  const [historyView, setHistoryView] = useState<'list' | 'gallery'>('gallery');
  const today = new Date();
  const pastDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (6 - i));
    const dateStr = formatLocalDateKey(d);
    const dayMeals = meals.filter((m) => m.date === dateStr);
    const { calories } = summarizeMeals(dayMeals);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    return { dateStr, label, calories };
  });

  const maxCalories = Math.max(...pastDays.map((d) => d.calories), profile.calorieTarget, 2500);

  const totalLoggedMealsCount = meals.length;
  const activeDays = pastDays.filter((d) => d.calories > 0);
  const avgCalories =
    activeDays.length > 0 ? activeDays.reduce((acc, d) => acc + d.calories, 0) / activeDays.length : 0;

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-3xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-4 py-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 leading-tight">
              <BrandLogo size="sm" showTagline={false} />
              <ApiKeyStatusPill onClick={onOpenApiKeyModal} />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#CDCBCA] leading-tight mt-1 truncate">
              Analytics &amp; History
            </h1>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Streak & Stats Overview */}
      <div className="grid grid-cols-2 gap-3">
        <SpecularGlassCard className="rounded-2xl p-4 cursor-pointer">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[#D41514]">
              <Flame className="w-4 h-4" />
              <span className="cascade-t2 text-xs font-semibold text-[#8E8D8C]">Current Streak</span>
            </div>
            <span className="cascade-t3 text-2xl font-extrabold text-[#CDCBCA] tabular-nums">
              {profile.streak} Days
            </span>
          </div>
        </SpecularGlassCard>

        <SpecularGlassCard className="rounded-2xl p-4 cursor-pointer">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[#CDCBCA]">
              <Award className="w-4 h-4 text-[#D41514]" />
              <span className="cascade-t2 text-xs font-semibold text-[#8E8D8C]">Total Meals Logged</span>
            </div>
            <span className="cascade-t3 text-2xl font-extrabold text-[#CDCBCA] tabular-nums">
              {totalLoggedMealsCount}
            </span>
          </div>
        </SpecularGlassCard>
      </div>

      {/* Weekly Calorie Bar Chart */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-[#CDCBCA] text-base">Weekly Calorie Intake</h2>
              <p className="text-xs text-[#8E8D8C] tabular-nums">Target: {profile.calorieTarget} kcal / day</p>
            </div>
            <BarChart2 className="w-5 h-5 text-[#D41514]" />
          </div>

          <div className="relative pt-6 pb-2">
            <div
              className="absolute left-0 right-0 border-t border-dashed border-[#D41514]/60 flex justify-end text-[11px] text-[#E63946] pr-1 tabular-nums z-10 pointer-events-none"
              style={{
                bottom: `${(profile.calorieTarget / maxCalories) * 160 + 24}px`,
              }}
            >
              Target ({profile.calorieTarget})
            </div>

            <div className="flex items-end justify-between h-40 pt-4 gap-2">
              {pastDays.map((day, idx) => {
                const heightPercent = Math.min(100, (day.calories / maxCalories) * 100);
                const isUnder = day.calories > 0 && day.calories < profile.calorieTarget - 300;

                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <span className="text-[11px] font-semibold text-[#8E8D8C] tabular-nums">
                      {day.calories > 0 ? day.calories : ''}
                    </span>
                    <div className="glass-tube w-full rounded-lg h-full flex items-end p-0.5 overflow-hidden">
                      <div
                        className={`w-full rounded-md transition-all duration-500 ${
                          day.calories === 0
                            ? 'bg-[rgba(205,203,202,0.14)] h-1'
                            : isUnder
                            ? 'liquid-fill-silver'
                            : 'liquid-fill-crimson'
                        }`}
                        style={{ height: `${Math.max(8, heightPercent)}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-[#8E8D8C] font-medium">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[rgba(205,203,202,0.14)] flex items-center justify-between text-xs text-[#8E8D8C]">
            <span className="cascade-t2">Average Intake:</span>
            <span className="cascade-t3 font-bold text-[#CDCBCA] tabular-nums">{Math.round(avgCalories)} kcal / day</span>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Meal History & Photo Gallery Section */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#CDCBCA]">Meal History</h2>
            <p className="text-xs text-[#8E8D8C] tabular-nums">
              {meals.length} {meals.length === 1 ? 'meal' : 'meals'} recorded
            </p>
          </div>
          <div className="glass-well p-1 rounded-xl flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryView('gallery')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                historyView === 'gallery'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Photo Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryView('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                historyView === 'list'
                  ? 'glass-btn-crimson'
                  : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>

        {historyView === 'gallery' ? (
          <MealPhotoGallery
            meals={meals}
            onSelectDate={onSelectDate}
            columnsClassName="grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
          />
        ) : meals.length === 0 ? (
          <SpecularGlassCard variant="subcard" className="rounded-2xl p-6 text-center text-[#8E8D8C] text-xs">
            No logged meals yet. Start scanning your food with AI!
          </SpecularGlassCard>
        ) : (
          meals.slice(0, 15).map((meal) => {
            const mealPhoto = meal.thumbnailDataUrl || meal.imageUrl;
            return (
            <SpecularGlassCard key={meal.id} variant="subcard" className="rounded-2xl p-4">
              <div className="flex items-center justify-between gap-3">
                {mealPhoto ? (
                  <img
                    src={mealPhoto}
                    alt={meal.foodName}
                    className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[#CDCBCA]/25"
                  />
                ) : (
                  <FoodVisualBadge
                    category={meal.category}
                    foodName={meal.foodName}
                    size={56}
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    {meal.category} · {meal.date}
                  </p>
                  <h3 className="font-semibold text-[#CDCBCA] text-sm truncate mt-0.5">{meal.foodName}</h3>
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    P {Number(meal.protein).toFixed(1)}g · C {Number(meal.carbs).toFixed(1)}g · F{' '}
                    {Number(meal.fats).toFixed(1)}g
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="cascade-t3 text-sm font-bold text-[#E63946] tabular-nums">{meal.calories}</span>
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">kcal</span>
                </div>
              </div>
            </SpecularGlassCard>
            );
          })
        )}
      </div>
    </div>
  );
};
