import React, { useMemo, useRef, useState } from 'react';
import {
  UserProfile,
  MealItem,
  MealsByDate,
  MealCategory,
  SavedMealPreset,
  WeightEntry,
  HydrationReminderSettings,
} from '../types';
import { calculateAtwaterCalories, round1, summarizeMeals } from '../utils/nutrition';
import {
  formatDateLabel,
  formatFullDateLabel,
  isValidDateKey,
  shiftDateKey,
} from '../utils/date';
import { WeightLogCard } from '../components/WeightLogCard';
import { WaterTrackerCard } from '../components/WaterTrackerCard';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import {
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Utensils,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Camera,
  Bookmark,
  BookmarkCheck,
  Zap,
  ChefHat,
  CalendarDays,
  History,
  Pencil,
  Check,
  X,
} from 'lucide-react';

interface HomeScreenProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  mealsByDate: MealsByDate;
  presets: SavedMealPreset[];
  recipesCount?: number;
  weightLogs: WeightEntry[];
  waterLogs: Record<string, number>;
  hydrationReminders: HydrationReminderSettings;
  onDeleteMeal: (id: string, dateKey: string) => void;
  onUpdateMeal: (meal: MealItem) => void;
  onSaveMealForDate: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  onDeletePreset: (id: string) => void;
  onAddWeightLog: (date: string, weightKg: number) => void;
  onDeleteWeightLog: (id: string) => void;
  onUpdateWaterForDate: (date: string, nextMl: number) => void;
  onUpdateHydrationReminders: (next: HydrationReminderSettings) => void;
  onTestHydrationReminder: () => void;
  onApplyCalorieDelta: (delta: 150 | -150) => void;
  onOpenScan: () => void;
  onQuickTextLog: (query: string) => void;
  onQuickAdd: () => void;
  onOpenEditTargets: () => void;
  onOpenRecipeBuilder: () => void;
  onOpenHistory: () => void;
  onOpenApiKeyModal: (reason?: string) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  setProfile,
  selectedDate,
  todayKey,
  onSelectDate,
  mealsByDate,
  presets,
  recipesCount = 0,
  weightLogs,
  waterLogs,
  hydrationReminders,
  onDeleteMeal,
  onUpdateMeal,
  onSaveMealForDate,
  onSavePreset,
  onDeletePreset,
  onAddWeightLog,
  onDeleteWeightLog,
  onUpdateWaterForDate,
  onUpdateHydrationReminders,
  onTestHydrationReminder,
  onApplyCalorieDelta,
  onOpenScan,
  onQuickTextLog,
  onQuickAdd,
  onOpenEditTargets,
  onOpenRecipeBuilder,
  onOpenHistory,
  onOpenApiKeyModal,
}) => {
  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [editingMealId, setEditingMealId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    foodName: string;
    category: MealCategory;
    weightGrams: number;
    protein: number;
    carbs: number;
    fats: number;
  } | null>(null);
  const [quickTextInput, setQuickTextInput] = useState('');
  const [justLoggedPresetId, setJustLoggedPresetId] = useState<string | null>(null);
  const [savedMealIds, setSavedMealIds] = useState<Record<string, boolean>>({});
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  // Date-indexed lookup for active selectedDate
  const todayMeals = mealsByDate[selectedDate] || [];

  // Sum exact floats and compute exact Atwater calories with zero rounding drift
  const {
    calories: totalCalories,
    protein: totalProtein,
    carbs: totalCarbs,
    fats: totalFats,
  } = summarizeMeals(todayMeals);

  const calorieRemaining = Math.max(0, profile.calorieTarget - totalCalories);
  const caloriePercentage = Math.min(
    100,
    profile.calorieTarget > 0 ? Math.round((totalCalories / profile.calorieTarget) * 100) : 0
  );

  const selectedWaterConsumed = waterLogs[selectedDate] !== undefined ? waterLogs[selectedDate] : 0;

  const categories: MealCategory[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
  const canGoNextDay = selectedDate < todayKey;

  const recentHistoryDays = useMemo(() => {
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
    return Array.from(dateSet)
      .sort((a, b) => b.localeCompare(a))
      .map((dateKey) => {
        const list = mealsByDate[dateKey] || [];
        const summary = summarizeMeals(list);
        return {
          dateKey,
          mealCount: list.length,
          ...summary,
        };
      });
  }, [mealsByDate, waterLogs]);

  const changeDate = (days: number) => {
    const next = shiftDateKey(selectedDate, days);
    if (next > todayKey) return;
    setEditingMealId(null);
    setEditDraft(null);
    onSelectDate(next);
  };

  const handleDatePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!isValidDateKey(val)) return;
    const clamped = val > todayKey ? todayKey : val;
    setEditingMealId(null);
    setEditDraft(null);
    onSelectDate(clamped);
  };

  const startEditingMeal = (meal: MealItem) => {
    setExpandedMealId(meal.id);
    setEditingMealId(meal.id);
    setEditDraft({
      foodName: meal.foodName,
      category: meal.category,
      weightGrams: Number(meal.weightGrams) || 0,
      protein: Number(meal.protein) || 0,
      carbs: Number(meal.carbs) || 0,
      fats: Number(meal.fats) || 0,
    });
  };

  const handleSaveMealEdit = (originalMeal: MealItem) => {
    if (!editDraft || !editDraft.foodName.trim()) return;
    const cleanP = round1(editDraft.protein);
    const cleanC = round1(editDraft.carbs);
    const cleanF = round1(editDraft.fats);
    const cleanWeight = round1(editDraft.weightGrams);
    const exactCalories = calculateAtwaterCalories(cleanP, cleanC, cleanF);

    onUpdateMeal({
      ...originalMeal,
      foodName: editDraft.foodName.trim(),
      category: editDraft.category,
      weightGrams: cleanWeight,
      protein: cleanP,
      carbs: cleanC,
      fats: cleanF,
      calories: exactCalories,
    });
    setEditingMealId(null);
    setEditDraft(null);
  };

  const handleQuickTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTextInput.trim()) return;
    const query = quickTextInput.trim();
    setQuickTextInput('');
    onQuickTextLog(query);
  };

  const handleOneTapLogPreset = (preset: SavedMealPreset) => {
    onSaveMealForDate({
      date: selectedDate,
      category: preset.category,
      foodName: preset.name,
      weightGrams: preset.weightGrams,
      calories: preset.calories,
      protein: preset.protein,
      carbs: preset.carbs,
      fats: preset.fats,
      ingredients: preset.ingredients,
      ingredientItems: preset.ingredientItems,
      healthTips: preset.healthTips,
    });
    setJustLoggedPresetId(preset.id);
    setTimeout(() => setJustLoggedPresetId(null), 1500);
  };

  const handleSaveExistingMealAsPreset = (meal: MealItem) => {
    onSavePreset({
      name: meal.foodName,
      category: meal.category,
      weightGrams: meal.weightGrams,
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs,
      fats: meal.fats,
      ingredients: meal.ingredients,
      ingredientItems: meal.ingredientItems,
      healthTips: meal.healthTips,
    });
    setSavedMealIds((prev) => ({ ...prev, [meal.id]: true }));
  };

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Top Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-tight flex items-baseline gap-1.5">
              <span>
                <span className="text-[#CDCBCA]">Diet</span>{' '}
                <span className="text-[#D41514]">Paglu</span>
              </span>
            </h1>
            <p className="text-[11px] text-[#8E8D8C] leading-tight truncate mt-0.5">
              <span>Track Every Bite</span>
              <span aria-hidden="true"> · </span>
              <span className="text-[#CDCBCA]/90 font-medium">{profile.name}</span>
              <span aria-hidden="true"> · </span>
              <span className="text-[#E63946] font-semibold tabular-nums">{profile.streak}d streak</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <ApiKeyStatusPill onClick={() => onOpenApiKeyModal()} />
            <button
              type="button"
              onClick={onOpenHistory}
              className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <History className="w-3.5 h-3.5 text-[#D41514]" />
              <span>Past History</span>
              {recentHistoryDays.length > 0 && (
                <span className="text-[#8E8D8C] tabular-nums">({recentHistoryDays.length})</span>
              )}
            </button>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Compact Liquid Glass Date Switcher Bar */}
      <SpecularGlassCard interactiveCascade={false} className="rounded-2xl px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="glass-well flex items-center gap-1 rounded-2xl p-1 flex-1 min-w-[230px]">
            <button
              type="button"
              onClick={() => changeDate(-1)}
              className="glass-btn-silver min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl shrink-0"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Interactive Date Label + Native Date Picker Trigger */}
            <div
              onClick={() => dateInputRef.current?.showPicker?.()}
              className="relative flex-1 min-w-0 min-h-[38px] px-2.5 flex items-center justify-center gap-2 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <CalendarDays className="w-4 h-4 text-[#D41514] shrink-0" />
              <div className="min-w-0 text-center">
                <span className="text-xs sm:text-sm font-bold text-[#CDCBCA] tabular-nums block truncate leading-tight">
                  {formatDateLabel(selectedDate, todayKey)}
                </span>
                <span className="text-[10.5px] text-[#8E8D8C] tabular-nums block leading-tight">
                  {selectedDate}
                </span>
              </div>
              <input
                ref={dateInputRef}
                type="date"
                max={todayKey}
                value={selectedDate}
                onChange={handleDatePickerChange}
                aria-label="Select log date"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => changeDate(1)}
              disabled={!canGoNextDay}
              className="glass-btn-silver min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => {
                  setEditingMealId(null);
                  setEditDraft(null);
                  onSelectDate(todayKey);
                }}
                className="glass-btn-crimson px-3 py-2.5 rounded-xl text-xs font-semibold"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={onOpenHistory}
              className="glass-btn-silver px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5 text-[#D41514]" />
              <span>All Days</span>
            </button>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Responsive 2-column layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Daily Nutrition Targets Ring & Bars, Water Tracker & Weekly Weight Check-In */}
        <div className="lg:col-span-5 space-y-6">
          {/* Daily Nutrition Targets Card */}
          <SpecularGlassCard className="rounded-3xl p-6">
            <div className="flex items-center justify-between gap-2 mb-6">
              <div>
                <h2 className="text-sm font-semibold text-[#CDCBCA]">Daily Nutrition Targets</h2>
                <p className="text-xs text-[#8E8D8C] tabular-nums">Goal: {profile.calorieTarget} kcal</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={onOpenEditTargets}
                  className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Edit Targets</span>
                </button>
                <button
                  onClick={onOpenScan}
                  className="glass-btn-crimson px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Scan AI</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between mb-5">
              <div className="space-y-1">
                <span className="cascade-t3 text-3xl font-extrabold text-[#CDCBCA] tabular-nums">
                  {totalCalories}
                </span>
                <span className="cascade-t2 text-xs text-[#8E8D8C] block">Consumed kcal</span>
              </div>

              {/* Circular Calorie Ring in Laser Crimson Red */}
              <div className="relative w-28 h-28 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="rgba(205, 203, 202, 0.14)"
                    strokeWidth="8"
                    className="fill-none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="#D41514"
                    strokeWidth="8"
                    strokeDasharray={251.2}
                    strokeDashoffset={251.2 - (251.2 * caloriePercentage) / 100}
                    strokeLinecap="round"
                    className="fill-none transition-all duration-700 drop-shadow-[0_0_10px_rgba(212,21,20,0.6)]"
                  />
                </svg>
                <div className="absolute text-center">
                  <span className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums">
                    {calorieRemaining}
                  </span>
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">Left</span>
                </div>
              </div>

              <div className="space-y-1 text-right">
                <span className="cascade-t3 text-3xl font-extrabold text-[#CDCBCA] tabular-nums">
                  {profile.calorieTarget}
                </span>
                <span className="cascade-t2 text-xs text-[#8E8D8C] block">Target kcal</span>
              </div>
            </div>

            {/* Liquid Mercury Calorie Progress Tile */}
            <SpecularGlassCard
              variant="subcard"
              interactiveSpecular={false}
              className="mb-4 rounded-xl p-3 cursor-pointer select-none"
            >
              <div className="flex justify-between text-xs mb-1.5">
                <span className="cascade-t2 text-[#8E8D8C] font-medium">Calorie Progress</span>
                <span className="cascade-t3 text-[#CDCBCA] font-semibold tabular-nums">{caloriePercentage}%</span>
              </div>
              <div className="glass-tube w-full h-3 rounded-full overflow-hidden p-[1px]">
                <div
                  className="liquid-fill-crimson h-full rounded-full transition-all duration-500"
                  style={{ width: `${caloriePercentage}%` }}
                />
              </div>
            </SpecularGlassCard>

            {/* Liquid Mercury Interactive Macro Tiles */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 pt-4 border-t border-[rgba(205,203,202,0.14)]">
              <SpecularGlassCard
                variant="subcard"
                interactiveSpecular={false}
                className="rounded-xl p-2 sm:p-2.5 cursor-pointer select-none"
              >
                <div className="flex flex-col gap-1">
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C]">Protein</span>
                  <span className="cascade-t3 text-xs text-[#CDCBCA] font-semibold tabular-nums truncate">
                    {totalProtein.toFixed(1)}/{profile.proteinTarget}g
                  </span>
                </div>
                <div className="glass-tube w-full h-2 rounded-full overflow-hidden p-[1px] mt-1.5">
                  <div
                    className="liquid-fill-silver h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, profile.proteinTarget > 0 ? (totalProtein / profile.proteinTarget) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </SpecularGlassCard>

              <SpecularGlassCard
                variant="subcard"
                interactiveSpecular={false}
                className="rounded-xl p-2 sm:p-2.5 cursor-pointer select-none"
              >
                <div className="flex flex-col gap-1">
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C]">Carbs</span>
                  <span className="cascade-t3 text-xs text-[#CDCBCA] font-semibold tabular-nums truncate">
                    {totalCarbs.toFixed(1)}/{profile.carbTarget}g
                  </span>
                </div>
                <div className="glass-tube w-full h-2 rounded-full overflow-hidden p-[1px] mt-1.5">
                  <div
                    className="liquid-fill-silver h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, profile.carbTarget > 0 ? (totalCarbs / profile.carbTarget) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </SpecularGlassCard>

              <SpecularGlassCard
                variant="subcard"
                interactiveSpecular={false}
                className="rounded-xl p-2 sm:p-2.5 cursor-pointer select-none"
              >
                <div className="flex flex-col gap-1">
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C]">Fats</span>
                  <span className="cascade-t3 text-xs text-[#CDCBCA] font-semibold tabular-nums truncate">
                    {totalFats.toFixed(1)}/{profile.fatTarget}g
                  </span>
                </div>
                <div className="glass-tube w-full h-2 rounded-full overflow-hidden p-[1px] mt-1.5">
                  <div
                    className="liquid-fill-silver h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, profile.fatTarget > 0 ? (totalFats / profile.fatTarget) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </SpecularGlassCard>
            </div>
          </SpecularGlassCard>

          {/* Daily Water Intake & Hydration Tracker */}
          <WaterTrackerCard
            selectedDate={selectedDate}
            consumedMl={selectedWaterConsumed}
            targetMl={profile.waterTarget}
            reminderSettings={hydrationReminders}
            onUpdateWater={(nextMl) => onUpdateWaterForDate(selectedDate, nextMl)}
            onUpdateTarget={(nextTargetMl) => setProfile((prev) => ({ ...prev, waterTarget: nextTargetMl }))}
            onUpdateReminderSettings={onUpdateHydrationReminders}
            onTestReminder={onTestHydrationReminder}
          />

          {/* Weekly Weight Check-In & Adaptive Target Tuner */}
          <WeightLogCard
            profile={profile}
            weightLogs={weightLogs}
            onAddWeightLog={onAddWeightLog}
            onDeleteWeightLog={onDeleteWeightLog}
            onApplyCalorieDelta={onApplyCalorieDelta}
          />
        </div>

        {/* Right Column: Quick Text Log, My Regular Meals, Today's Meals */}
        <div className="lg:col-span-7 space-y-6">
          {/* Quick Text Log with Indian Household Units + Camera Scanner */}
          <SpecularGlassCard className="rounded-2xl p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA]">Quick Text Log</h2>
                  <p className="text-xs text-[#8E8D8C]">
                    1 katori = 150g · 1 tsp ghee = 5g · 1 roti = 35g · 1 glass = 250ml
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenScan}
                  className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <Camera className="w-4 h-4 text-[#D41514]" />
                  <span>Photo Scan</span>
                </button>
              </div>

              <form onSubmit={handleQuickTextSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={quickTextInput}
                  onChange={(e) => setQuickTextInput(e.target.value)}
                  placeholder="e.g. 2 boiled eggs, 1 glass toned milk, 2 rotis with 1 tsp ghee"
                  className="glass-well flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={!quickTextInput.trim()}
                  className="glass-btn-crimson px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 shrink-0 flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Log with AI</span>
                </button>
              </form>
            </div>
          </SpecularGlassCard>

          {/* My Regular Meals (1-Tap Saved Presets) */}
          <SpecularGlassCard className="rounded-2xl p-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA] flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-[#D41514]" />
                    <span>My Regular Meals</span>
                  </h2>
                  <p className="text-xs text-[#8E8D8C]">1-tap presets for daily staples</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onOpenRecipeBuilder}
                    className="glass-btn-silver text-xs font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1.5"
                  >
                    <ChefHat className="w-3.5 h-3.5 text-[#D41514]" />
                    <span>Recipe Builder{recipesCount > 0 ? ` (${recipesCount})` : ''}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onQuickAdd}
                    className="glass-btn-silver text-xs font-semibold px-3 py-1.5 rounded-xl"
                  >
                    + Create Preset
                  </button>
                </div>
              </div>

              {presets.length === 0 ? (
                <p className="text-xs text-[#8E8D8C] py-2">
                  No saved presets yet. Save any scanned or custom meal using the bookmark icon to log it in 1 tap.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {presets.map((preset) => {
                    const wasJustLogged = justLoggedPresetId === preset.id;
                    return (
                      <SpecularGlassCard
                        key={preset.id}
                        variant="subcard"
                        interactiveSpecular={false}
                        className="rounded-xl p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-xs font-semibold text-[#CDCBCA] truncate">{preset.name}</h3>
                            <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                              {preset.calories} kcal · P {preset.protein.toFixed(1)}g · C {preset.carbs.toFixed(1)}g · F{' '}
                              {preset.fats.toFixed(1)}g
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOneTapLogPreset(preset)}
                              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                                wasJustLogged ? 'glass-btn-silver text-white' : 'glass-btn-crimson'
                              }`}
                            >
                              {wasJustLogged ? 'Logged' : '+ Log'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePreset(preset.id)}
                              className="p-2 rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/5 transition-colors"
                              aria-label={`Remove preset ${preset.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </SpecularGlassCard>
                    );
                  })}
                </div>
              )}
            </div>
          </SpecularGlassCard>

          {/* Meals Logged Section */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#CDCBCA]">
                  {selectedDate === todayKey
                    ? "Today's Meals"
                    : `Meals · ${formatDateLabel(selectedDate, todayKey)}`}
                </h2>
                {selectedDate !== todayKey && (
                  <p className="text-xs text-[#8E8D8C] tabular-nums">{formatFullDateLabel(selectedDate, todayKey)}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenRecipeBuilder}
                  className="glass-btn-silver text-xs font-semibold flex items-center gap-1.5 py-1.5 px-3 rounded-xl"
                >
                  <ChefHat className="w-3.5 h-3.5 text-[#D41514]" /> Recipe Builder
                </button>
                <button
                  onClick={onQuickAdd}
                  className="glass-btn-silver text-xs font-semibold flex items-center gap-1 py-1.5 px-3 rounded-xl"
                >
                  <Plus className="w-3.5 h-3.5 text-[#E63946]" /> Custom Add
                </button>
              </div>
            </div>

            {categories.map((cat) => {
              const catMeals = todayMeals.filter((m) => m.category === cat);
              const { calories: catCalories } = summarizeMeals(catMeals);

              return (
                <SpecularGlassCard key={cat} className="rounded-2xl p-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Utensils className="w-4 h-4 text-[#D41514]" />
                        <h3 className="font-semibold text-[#CDCBCA] text-sm">{cat}</h3>
                      </div>
                      <span className="text-xs font-medium text-[#8E8D8C] tabular-nums">{catCalories} kcal</span>
                    </div>

                    {catMeals.length === 0 ? (
                      <div className="text-xs text-[#8E8D8C] py-2 flex items-center justify-between">
                        <span>No items logged yet</span>
                        <button
                          onClick={onOpenScan}
                          className="glass-btn-silver text-xs font-medium flex items-center gap-1 px-2.5 py-1 rounded-lg"
                        >
                          <Plus className="w-3 h-3 text-[#E63946]" /> Add {cat}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        {catMeals.map((meal) => {
                          const isExpanded = expandedMealId === meal.id;
                          const isEditing = editingMealId === meal.id && editDraft !== null;
                          const hasDetails =
                            (meal.ingredientItems && meal.ingredientItems.length > 0) || meal.healthTips;
                          const isSavedAsPreset =
                            savedMealIds[meal.id] ||
                            presets.some((p) => p.name === meal.foodName && p.calories === meal.calories);

                          return (
                            <SpecularGlassCard
                              key={meal.id}
                              variant="subcard"
                              interactiveSpecular={false}
                              className="rounded-xl p-3"
                            >
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2.5">
                                  {meal.imageUrl && (
                                    <img
                                      src={meal.imageUrl}
                                      alt={meal.foodName}
                                      className="w-12 h-12 rounded-lg object-cover shrink-0 border border-[rgba(205,203,202,0.2)]"
                                    />
                                  )}
                                  <button
                                    type="button"
                                    data-cascade-passthrough="true"
                                    onClick={() => setExpandedMealId(isExpanded ? null : meal.id)}
                                    className="flex-1 min-w-0 text-left"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <h4 className="font-semibold text-[#CDCBCA] text-xs sm:text-sm truncate">
                                        {meal.foodName}
                                      </h4>
                                      {hasDetails ? (
                                        isExpanded ? (
                                          <ChevronUp className="w-3.5 h-3.5 text-[#8E8D8C] shrink-0" />
                                        ) : (
                                          <ChevronDown className="w-3.5 h-3.5 text-[#8E8D8C] shrink-0" />
                                        )
                                      ) : null}
                                    </div>
                                    <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5">
                                      {meal.weightGrams}g · P {Number(meal.protein).toFixed(1)}g · C{' '}
                                      {Number(meal.carbs).toFixed(1)}g · F {Number(meal.fats).toFixed(1)}g
                                    </p>
                                  </button>
                                  <div className="text-right shrink-0 flex items-center gap-1">
                                    <div className="mr-1">
                                      <span className="cascade-t3 text-xs sm:text-sm font-bold text-[#E63946] tabular-nums">
                                        {meal.calories}
                                      </span>
                                      <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">kcal</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isEditing ? (setEditingMealId(null), setEditDraft(null)) : startEditingMeal(meal)
                                      }
                                      title="Edit entry"
                                      className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
                                        isEditing
                                          ? 'text-[#D41514] bg-[#D41514]/15 border border-[#D41514]/40'
                                          : 'text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/5'
                                      }`}
                                      aria-label={`Edit ${meal.foodName}`}
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveExistingMealAsPreset(meal)}
                                      title={isSavedAsPreset ? 'Saved in My Regular Meals' : 'Save to My Regular Meals'}
                                      className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors ${
                                        isSavedAsPreset
                                          ? 'text-[#D41514] bg-[#D41514]/15 border border-[#D41514]/40'
                                          : 'text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/5'
                                      }`}
                                      aria-label={`Save ${meal.foodName} as regular meal`}
                                    >
                                      {isSavedAsPreset ? (
                                        <BookmarkCheck className="w-4 h-4" />
                                      ) : (
                                        <Bookmark className="w-4 h-4" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteMeal(meal.id, meal.date)}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/5 transition-colors"
                                      aria-label={`Delete ${meal.foodName}`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>

                                {isEditing && editDraft && (
                                  <div className="pt-2.5 border-t border-[rgba(205,203,202,0.14)] space-y-2.5">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Food Name</label>
                                        <input
                                          type="text"
                                          value={editDraft.foodName}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, foodName: e.target.value })
                                          }
                                          className="glass-well w-full rounded-xl px-3 py-1.5 text-xs"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Category</label>
                                        <select
                                          value={editDraft.category}
                                          onChange={(e) =>
                                            setEditDraft({
                                              ...editDraft,
                                              category: e.target.value as MealCategory,
                                            })
                                          }
                                          className="glass-well w-full rounded-xl px-3 py-1.5 text-xs"
                                        >
                                          {categories.map((c) => (
                                            <option key={c} value={c}>
                                              {c}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-4 gap-2">
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Weight (g)</label>
                                        <input
                                          type="number"
                                          step="0.5"
                                          min={0}
                                          value={editDraft.weightGrams}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, weightGrams: Number(e.target.value) })
                                          }
                                          className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs tabular-nums"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Protein (g)</label>
                                        <input
                                          type="number"
                                          step="0.1"
                                          min={0}
                                          value={editDraft.protein}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, protein: Number(e.target.value) })
                                          }
                                          className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs tabular-nums"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Carbs (g)</label>
                                        <input
                                          type="number"
                                          step="0.1"
                                          min={0}
                                          value={editDraft.carbs}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, carbs: Number(e.target.value) })
                                          }
                                          className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs tabular-nums"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Fats (g)</label>
                                        <input
                                          type="number"
                                          step="0.1"
                                          min={0}
                                          value={editDraft.fats}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, fats: Number(e.target.value) })
                                          }
                                          className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs tabular-nums"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 pt-1">
                                      <span className="text-[11px] text-[#8E8D8C] tabular-nums">
                                        Atwater:{' '}
                                        <strong className="text-[#E63946]">
                                          {calculateAtwaterCalories(
                                            editDraft.protein,
                                            editDraft.carbs,
                                            editDraft.fats
                                          )}{' '}
                                          kcal
                                        </strong>
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingMealId(null);
                                            setEditDraft(null);
                                          }}
                                          className="glass-btn-silver px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1"
                                        >
                                          <X className="w-3.5 h-3.5" /> Cancel
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleSaveMealEdit(meal)}
                                          disabled={!editDraft.foodName.trim()}
                                          className="glass-btn-crimson px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                                        >
                                          <Check className="w-3.5 h-3.5" /> Save
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {isExpanded && !isEditing && hasDetails && (
                                  <div className="pt-2 border-t border-[rgba(205,203,202,0.12)] space-y-2 text-xs">
                                    {meal.ingredientItems && meal.ingredientItems.length > 0 && (
                                      <div className="space-y-1">
                                        {meal.ingredientItems.map((ing) => (
                                          <div
                                            key={ing.id}
                                            className="flex items-center justify-between text-[#8E8D8C] tabular-nums"
                                          >
                                            <span className="truncate pr-2">
                                              {ing.name} ({ing.weightGrams}g)
                                            </span>
                                            <span className="shrink-0 text-[#CDCBCA]">
                                              {ing.calories} kcal · P {ing.protein.toFixed(1)}g
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {meal.healthTips && (
                                      <p className="text-[#8E8D8C] leading-relaxed pt-1">{meal.healthTips}</p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </SpecularGlassCard>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </SpecularGlassCard>
              );
            })}
          </div>

          {/* Past History Summary Card */}
          <SpecularGlassCard className="rounded-2xl p-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#D41514]" />
                    <span>Past History</span>
                  </h2>
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    {recentHistoryDays.length === 0
                      ? 'Browse any previously logged day'
                      : `${recentHistoryDays.length} recorded ${recentHistoryDays.length === 1 ? 'day' : 'days'} saved locally`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="glass-btn-silver text-xs font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1.5"
                >
                  <span>Browse All Days</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#D41514]" />
                </button>
              </div>

              {recentHistoryDays.length > 0 && (
                <div className="space-y-2">
                  {recentHistoryDays.slice(0, 3).map((day) => {
                    const isActive = day.dateKey === selectedDate;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => onSelectDate(day.dateKey)}
                        className={`glass-subcard cascade-card w-full rounded-xl p-3 text-left transition-all ${
                          isActive ? 'ring-1 ring-[#D41514]' : ''
                        }`}
                      >
                        <div className="relative z-10 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#CDCBCA] truncate">
                                {formatFullDateLabel(day.dateKey, todayKey)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                              {day.mealCount} {day.mealCount === 1 ? 'meal' : 'meals'} · P {day.protein.toFixed(1)}g · C{' '}
                              {day.carbs.toFixed(1)}g · F {day.fats.toFixed(1)}g
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className="cascade-t3 text-sm font-bold text-[#E63946]">{day.calories}</span>
                            <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">kcal</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </SpecularGlassCard>
        </div>
      </div>
    </div>
  );
};
