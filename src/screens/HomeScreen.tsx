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
import { summarizeMeals } from '../utils/nutrition';
import { calculateLoggingStreak, LoggingStreakStats } from '../utils/streak';
import {
  formatDateLabel,
  formatFullDateLabel,
  isValidDateKey,
  shiftDateKey,
} from '../utils/date';
import { playPureDewPluck, triggerNavHaptic, playLaserTetherChime } from '../utils/navFeedback';
import { WeightLogCard } from '../components/WeightLogCard';
import { WaterTrackerCard } from '../components/WaterTrackerCard';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { BrandLogo } from '../components/BrandLogo';
import { FoodVisualBadge } from '../components/FoodVisualBadge';
import { LaserScanPlateIllustration } from '../components/LaserScanPlateIllustration';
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
  X,
  Check,
  Circle,
  Lock,
  Flame,
} from 'lucide-react';

interface HomeScreenProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  mealsByDate: MealsByDate;
  streakStats?: LoggingStreakStats;
  presets: SavedMealPreset[];
  recipesCount?: number;
  weightLogs: WeightEntry[];
  waterLogs: Record<string, number>;
  hydrationReminders: HydrationReminderSettings;
  onDeleteMeal: (id: string, dateKey: string) => void;
  onMarkMealComplete: (id: string, dateKey: string) => void;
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
  onCreatePreset?: () => void;
  onOpenEditTargets: () => void;
  onOpenRecipeBuilder: () => void;
  onOpenHistory: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  setProfile,
  selectedDate,
  todayKey,
  onSelectDate,
  mealsByDate,
  streakStats,
  presets,
  recipesCount = 0,
  weightLogs,
  waterLogs,
  hydrationReminders,
  onDeleteMeal,
  onMarkMealComplete,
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
  onCreatePreset,
  onOpenEditTargets,
  onOpenRecipeBuilder,
  onOpenHistory,
}) => {
  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [showStreakDetails, setShowStreakDetails] = useState(false);
  const [justLoggedPresetId, setJustLoggedPresetId] = useState<string | null>(null);
  const [savedMealIds, setSavedMealIds] = useState<Record<string, boolean>>({});
  const [lightboxItem, setLightboxItem] = useState<{
    src: string;
    title: string;
    subtitle: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
  } | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const [copyToastMessage, setCopyToastMessage] = useState<string | null>(null);

  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [tetherAnimation, setTetherAnimation] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [isProgressBarPulsing, setIsProgressBarPulsing] = useState(false);
  const [shakingMealId, setShakingMealId] = useState<string | null>(null);
  const [lockedNoticeVisible, setLockedNoticeVisible] = useState(false);
  const shakeTimerRef = useRef<number | null>(null);
  const lockedNoticeTimerRef = useRef<number | null>(null);
  const tetherTimerRef = useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      if (lockedNoticeTimerRef.current !== null) window.clearTimeout(lockedNoticeTimerRef.current);
      if (tetherTimerRef.current !== null) window.clearTimeout(tetherTimerRef.current);
    };
  }, []);

  const triggerLockedMealFeedback = (mealId: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(35);
      } catch {
        // Ignore haptic restriction errors
      }
    }

    setShakingMealId(mealId);
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      setShakingMealId((curr) => (curr === mealId ? null : curr));
      shakeTimerRef.current = null;
    }, 450);

    setLockedNoticeVisible(true);
    if (lockedNoticeTimerRef.current !== null) {
      window.clearTimeout(lockedNoticeTimerRef.current);
    }
    lockedNoticeTimerRef.current = window.setTimeout(() => {
      setLockedNoticeVisible(false);
      lockedNoticeTimerRef.current = null;
    }, 2000);
  };

  const handleStartLaserTetherAnimation = (meal: MealItem, e: React.MouseEvent<HTMLButtonElement>) => {
    if (meal.isCompleted === true) {
      if (meal.isLocked === true) {
        triggerLockedMealFeedback(meal.id);
      }
      return;
    }

    const btnRect = e.currentTarget.getBoundingClientRect();
    const startX = btnRect.left + btnRect.width / 2;
    const startY = btnRect.top + btnRect.height / 2;

    let endX = window.innerWidth / 2;
    let endY = 160;

    if (progressBarRef.current) {
      const barRect = progressBarRef.current.getBoundingClientRect();
      endX = barRect.left + barRect.width / 2;
      endY = barRect.top + barRect.height / 2;
    }

    // Immediately mark completed + start 5-second grace period
    onMarkMealComplete(meal.id, meal.date);

    void playLaserTetherChime();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([12, 18, 25]);
      } catch {}
    }

    setTetherAnimation({
      startX,
      startY,
      endX,
      endY,
    });
    setIsProgressBarPulsing(true);

    if (tetherTimerRef.current !== null) {
      window.clearTimeout(tetherTimerRef.current);
    }
    tetherTimerRef.current = window.setTimeout(() => {
      setTetherAnimation(null);
      setIsProgressBarPulsing(false);
      tetherTimerRef.current = null;
    }, 550);
  };


  React.useEffect(() => {
    const handleCloseOverlay = (e: Event) => {
      if (lightboxItem) {
        e.preventDefault();
        setLightboxItem(null);
      }
    };
    window.addEventListener('xdietz:close-overlay', handleCloseOverlay);
    return () => window.removeEventListener('xdietz:close-overlay', handleCloseOverlay);
  }, [lightboxItem]);

  const { sourceMeals, sourceLabel } = useMemo(() => {
    const yesterdayKey = shiftDateKey(todayKey, -1);
    const yesterdayMeals = mealsByDate[yesterdayKey] || [];
    if (yesterdayMeals.length > 0) {
      return { sourceMeals: yesterdayMeals, sourceLabel: 'yesterday' };
    }
    for (let i = 2; i <= 7; i++) {
      const pastKey = shiftDateKey(todayKey, -i);
      const pastMeals = mealsByDate[pastKey] || [];
      if (pastMeals.length > 0) {
        return { sourceMeals: pastMeals, sourceLabel: formatDateLabel(pastKey, todayKey) };
      }
    }
    return { sourceMeals: [], sourceLabel: 'yesterday' };
  }, [mealsByDate, todayKey]);

  const handleCopyYesterdayPlan = () => {
    if (sourceMeals.length === 0) return;
    void playPureDewPluck('tab');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore
      }
    }

    for (const meal of sourceMeals) {
      onSaveMealForDate({
        date: selectedDate,
        category: meal.category,
        foodName: meal.foodName,
        weightGrams: meal.weightGrams,
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fats: meal.fats,
        ingredients: meal.ingredients ? [...meal.ingredients] : undefined,
        ingredientItems: meal.ingredientItems ? meal.ingredientItems.map(item => ({ ...item })) : undefined,
        healthTips: meal.healthTips,
        thumbnailDataUrl: meal.thumbnailDataUrl,
        imageUrl: meal.imageUrl,
        isCompleted: false,
      });
    }

    setCopyToastMessage(`Copied ${sourceMeals.length} meals from ${sourceLabel} as Planned`);
    setTimeout(() => setCopyToastMessage(null), 3500);
  };

  // Date-indexed lookup for active selectedDate
  const todayMeals = mealsByDate[selectedDate] || [];
  const completedTodayMeals = useMemo(
    () => todayMeals.filter((m) => m.isCompleted === true),
    [todayMeals]
  );
  const plannedTodayMeals = useMemo(
    () => todayMeals.filter((m) => m.isCompleted !== true),
    [todayMeals]
  );

  // Sum ONLY completed meals (isCompleted === true) toward Dashboard consumed totals
  const {
    calories: totalCalories,
    protein: totalProtein,
    carbs: totalCarbs,
    fats: totalFats,
  } = summarizeMeals(completedTodayMeals);

  const { calories: plannedKcal } = summarizeMeals(plannedTodayMeals);
  const completedCount = completedTodayMeals.length;
  const totalCount = todayMeals.length;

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
        const completedList = list.filter((m) => m.isCompleted === true);
        const summary = summarizeMeals(completedList);
        return {
          dateKey,
          mealCount: list.length,
          completedCount: completedList.length,
          ...summary,
        };
      });
  }, [mealsByDate, waterLogs]);

  const changeDate = (days: number) => {
    const next = shiftDateKey(selectedDate, days);
    if (next > todayKey) return;
    onSelectDate(next);
  };

  const handleDatePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!isValidDateKey(val)) return;
    const clamped = val > todayKey ? todayKey : val;
    onSelectDate(clamped);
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
      thumbnailDataUrl: preset.thumbnailDataUrl,
      imageUrl: preset.thumbnailDataUrl,
      isCompleted: false,
    });
    setJustLoggedPresetId(preset.id);
    setTimeout(() => setJustLoggedPresetId(null), 1500);
  };

  const handleSaveExistingMealAsPreset = (meal: MealItem) => {
    const thumb = meal.thumbnailDataUrl || meal.imageUrl;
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
      thumbnailDataUrl: thumb,
    });
    setSavedMealIds((prev) => ({ ...prev, [meal.id]: true }));
  };

  const resolvedStreak = useMemo(
    () => streakStats ?? calculateLoggingStreak(mealsByDate, todayKey),
    [streakStats, mealsByDate, todayKey]
  );

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Top Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-3 sm:px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="leading-tight shrink-0">
            <BrandLogo size="md" showTagline={false} />
          </h1>

          {/* Daily Streak Counter Badge */}
          <button
            type="button"
            onClick={() => {
              void playPureDewPluck('tab');
              triggerNavHaptic('tab');
              setShowStreakDetails((prev) => !prev);
            }}
            aria-expanded={showStreakDetails}
            aria-label={`Daily logging streak: ${resolvedStreak.streak} ${
              resolvedStreak.streak === 1 ? 'day' : 'days'
            }. ${
              resolvedStreak.loggedToday
                ? 'Today logged.'
                : resolvedStreak.streak > 0
                ? 'Mark a meal complete today to keep your streak.'
                : 'Complete a meal today to start your streak.'
            }`}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all shrink-0 ${
              resolvedStreak.loggedToday && resolvedStreak.streak > 0
                ? 'border-[#D41514]/70 bg-[#D41514]/14 shadow-[0_0_16px_rgba(212,21,20,0.28)]'
                : resolvedStreak.streak > 0
                ? 'border-[#CDCBCA]/32 bg-white/[0.04] hover:border-[#CDCBCA]/50'
                : 'border-[#CDCBCA]/18 bg-[#080808]/60 hover:border-[#CDCBCA]/35'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                resolvedStreak.loggedToday && resolvedStreak.streak > 0
                  ? 'bg-[#D41514]/25 text-[#D41514]'
                  : resolvedStreak.streak > 0
                  ? 'bg-[#E63946]/15 text-[#E63946]'
                  : 'bg-white/[0.04] text-[#8E8D8C]'
              }`}
            >
              <Flame
                className={`w-3.5 h-3.5 ${
                  resolvedStreak.loggedToday && resolvedStreak.streak > 0 ? 'fill-[#D41514]/35' : ''
                }`}
              />
            </div>
            <div className="text-left leading-none">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-xs font-extrabold tabular-nums ${
                    resolvedStreak.streak > 0 ? 'text-[#FFFFFF]' : 'text-[#CDCBCA]/75'
                  }`}
                >
                  {resolvedStreak.streak}
                </span>
                <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#CDCBCA]/75">
                  {resolvedStreak.streak === 1 ? 'DAY' : 'DAYS'}
                </span>
                {resolvedStreak.streak > 0 && (
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      resolvedStreak.loggedToday
                        ? 'bg-[#D41514] shadow-[0_0_8px_#D41514]'
                        : 'bg-[#E63946] animate-pulse'
                    }`}
                  />
                )}
              </div>
              <span className="block text-[9px] font-mono uppercase tracking-[0.1em] text-[#8E8D8C] mt-0.5">
                {resolvedStreak.loggedToday
                  ? 'STREAK ACTIVE'
                  : resolvedStreak.streak > 0
                  ? 'LOG TODAY'
                  : 'NO STREAK'}
              </span>
            </div>
          </button>
        </div>
        <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#CDCBCA]/55 leading-tight truncate mt-1.5">
          <span>PRECISION MACRO HUD</span>
          <span aria-hidden="true"> · </span>
          <span className="text-[#CDCBCA]/90 font-sans normal-case tracking-normal text-[11px] font-medium">
            {profile.name}
          </span>
        </p>

        {showStreakDetails && (
          <div className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="glass-well rounded-xl px-2.5 py-2 text-center">
                <span className="block text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#8E8D8C]">
                  Current
                </span>
                <span className="block text-sm font-extrabold text-[#FFFFFF] tabular-nums mt-0.5">
                  {resolvedStreak.streak}d
                </span>
              </div>
              <div className="glass-well rounded-xl px-2.5 py-2 text-center">
                <span className="block text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#8E8D8C]">
                  Best Run
                </span>
                <span className="block text-sm font-extrabold text-[#CDCBCA] tabular-nums mt-0.5">
                  {resolvedStreak.longestStreak}d
                </span>
              </div>
              <div className="glass-well rounded-xl px-2.5 py-2 text-center">
                <span className="block text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#8E8D8C]">
                  Days Logged
                </span>
                <span className="block text-sm font-extrabold text-[#CDCBCA] tabular-nums mt-0.5">
                  {resolvedStreak.totalActiveDays}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#CDCBCA]/75 leading-snug">
              {resolvedStreak.loggedToday
                ? 'Today is logged — your consecutive daily streak is active.'
                : resolvedStreak.streak > 0
                ? 'Mark a meal complete today to extend your consecutive logging streak.'
                : 'Mark your first meal complete today to start a daily logging streak.'}
            </p>
          </div>
        )}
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
                onClick={() => onSelectDate(todayKey)}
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
              {recentHistoryDays.length > 0 && (
                <span className="text-[#8E8D8C] tabular-nums">({recentHistoryDays.length})</span>
              )}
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
            <div ref={progressBarRef}>
              <SpecularGlassCard
                variant="subcard"
                interactiveSpecular={false}
                className={`mb-4 rounded-xl p-3 cursor-pointer select-none ${isProgressBarPulsing ? 'laser-absorption-active' : ''}`}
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
            </div>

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

        {/* Right Column: My Regular Meals, Today's Meals */}
        <div className="lg:col-span-7 space-y-6">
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
                    onClick={onCreatePreset || onQuickAdd}
                    className="glass-btn-silver text-xs font-semibold px-3 py-1.5 rounded-xl"
                  >
                    + Create Preset
                  </button>
                </div>
              </div>

              {presets.length === 0 ? (
                <p className="text-xs text-[#8E8D8C] py-2">
                  No saved presets yet. Save any meal using the bookmark icon to log it here in 1 tap.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {presets.map((preset) => {
                    const wasJustLogged = justLoggedPresetId === preset.id;
                    const presetPhoto = preset.thumbnailDataUrl;
                    return (
                      <SpecularGlassCard
                        key={preset.id}
                        variant="subcard"
                        interactiveSpecular={false}
                        className="rounded-xl p-3"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          {presetPhoto ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxItem({
                                  src: presetPhoto,
                                  title: preset.name,
                                  subtitle: `${preset.category} · ${preset.weightGrams}g Preset`,
                                  calories: preset.calories,
                                  protein: preset.protein,
                                  carbs: preset.carbs,
                                  fats: preset.fats,
                                })
                              }
                              className="w-14 h-14 rounded-xl overflow-hidden border border-[#CDCBCA]/25 bg-[#080808] shrink-0 cursor-pointer hover:border-[#D41514]/70 transition-colors"
                              aria-label={`Preview ${preset.name} photo`}
                            >
                              <img
                                src={presetPhoto}
                                alt={preset.name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <FoodVisualBadge
                              category={preset.category}
                              foodName={preset.name}
                              size={56}
                            />
                          )}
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
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#CDCBCA]">
                  {selectedDate === todayKey
                    ? "Today's Meals"
                    : `Meals · ${formatDateLabel(selectedDate, todayKey)}`}
                </h2>
                {selectedDate !== todayKey && (
                  <p className="text-xs text-[#8E8D8C] tabular-nums">{formatFullDateLabel(selectedDate, todayKey)}</p>
                )}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#080808]/75 border border-[#CDCBCA]/20 text-[11px] font-medium text-[#CDCBCA] tabular-nums mt-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      totalCount > 0 && completedCount === totalCount
                        ? 'bg-[#D41514] shadow-[0_0_8px_#D41514]'
                        : 'bg-[#CDCBCA]/55'
                    }`}
                  />
                  <span>
                    {completedCount}/{totalCount} Completed · {plannedKcal} kcal Planned
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedDate === todayKey && todayMeals.length > 0 && sourceMeals.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyYesterdayPlan}
                    className="glass-btn-silver text-xs font-semibold flex items-center gap-1.5 py-1.5 px-3 rounded-xl"
                  >
                    <span>↻ Copy Yesterday ({sourceMeals.length})</span>
                  </button>
                )}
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

            {selectedDate === todayKey && todayMeals.length === 0 && sourceMeals.length > 0 && (
              <SpecularGlassCard className="rounded-2xl p-4 bg-[#101014]/80 border border-[#D41514]/35 space-y-3 mb-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#CDCBCA] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#D41514]" />
                      <span>Start Today Fast</span>
                    </h3>
                    <p className="text-xs text-[#8E8D8C] mt-0.5 tabular-nums">
                      {sourceMeals.length} meals · {summarizeMeals(sourceMeals).calories} kcal from {sourceLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyYesterdayPlan}
                    className="glass-btn-crimson px-4 py-2 rounded-full text-xs font-semibold text-white shadow-[0_0_16px_rgba(212,21,20,0.35)] shrink-0 flex items-center gap-1.5"
                  >
                    <span>↻ Copy Yesterday&apos;s Plan</span>
                  </button>
                </div>
              </SpecularGlassCard>
            )}

            {copyToastMessage && (
              <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-4 py-2.5 rounded-full text-xs font-medium tracking-tight text-[#CDCBCA] whitespace-nowrap shadow-[0_12px_32px_rgba(0,0,0,0.65)] bg-[#0e0e11]/90 backdrop-blur-2xl border border-[#CDCBCA]/30">
                {copyToastMessage}
              </div>
            )}

            {lockedNoticeVisible && (
              <div
                role="status"
                aria-live="polite"
                className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[80] pointer-events-none px-4 py-2.5 rounded-full text-xs font-medium tracking-tight text-[#CDCBCA] whitespace-nowrap shadow-[0_12px_32px_rgba(0,0,0,0.72)] bg-[#0e0e11]/92 backdrop-blur-2xl border border-[#CDCBCA]/25 inline-flex items-center gap-2"
              >
                <Lock className="w-3.5 h-3.5 text-[#D41514] shrink-0" />
                <span>Locked — Completed meals cannot be unmarked</span>
              </div>
            )}

            {todayMeals.length === 0 && (
              <SpecularGlassCard className="rounded-2xl p-5 text-center">
                <div className="space-y-3">
                  <LaserScanPlateIllustration />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#CDCBCA]">
                      Scan or Add Your First Meal
                    </h3>
                    <p className="text-xs text-[#8E8D8C] max-w-xs mx-auto leading-relaxed">
                      Capture a photo with AI Meal Scanner or build a custom multi-ingredient meal with exact gram weights.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onOpenScan}
                      className="glass-btn-crimson px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Photo Scan</span>
                    </button>
                    <button
                      type="button"
                      onClick={onQuickAdd}
                      className="glass-btn-silver px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#E63946]" />
                      <span>Custom Add</span>
                    </button>
                  </div>
                </div>
              </SpecularGlassCard>
            )}

            {categories.map((cat) => {
              const catMeals = todayMeals.filter((m) => m.category === cat);
              const catCompletedMeals = catMeals.filter((m) => m.isCompleted === true);
              const catPlannedMeals = catMeals.filter((m) => m.isCompleted !== true);
              const { calories: catCalories } = summarizeMeals(catCompletedMeals);
              const { calories: catPlannedCalories } = summarizeMeals(catPlannedMeals);

              return (
                <SpecularGlassCard key={cat} className="rounded-2xl p-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Utensils className="w-4 h-4 text-[#D41514]" />
                        <h3 className="font-semibold text-[#CDCBCA] text-sm">{cat}</h3>
                      </div>
                      <span className="text-xs font-medium text-[#8E8D8C] tabular-nums">
                        {catCalories} kcal
                        {catPlannedCalories > 0 ? ` · ${catPlannedCalories} planned` : ''}
                      </span>
                    </div>

                    {catMeals.length === 0 ? (
                      <div className="text-xs text-[#8E8D8C] py-2 flex items-center justify-between">
                        <span>No items logged yet</span>
                        <button
                          type="button"
                          onClick={onOpenScan}
                          className="text-[#E63946] font-medium flex items-center gap-1 hover:underline"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add {cat}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5 pt-1">
                        {catMeals.map((meal) => {
                          const isCompleted = meal.isCompleted === true;
                          const isLocked = isCompleted && meal.isLocked === true;
                          const isShaking = shakingMealId === meal.id;
                          const isExpanded = expandedMealId === meal.id;
                          const hasDetails =
                            (meal.ingredientItems && meal.ingredientItems.length > 0) || meal.healthTips;
                          const isSavedAsPreset =
                            savedMealIds[meal.id] ||
                            presets.some((p) => p.name === meal.foodName && p.calories === meal.calories);
                          const mealPhoto = meal.thumbnailDataUrl || meal.imageUrl;

                          return (
                            <SpecularGlassCard
                              key={meal.id}
                              variant="subcard"
                              interactiveSpecular={false}
                              className={
                                isCompleted
                                  ? 'rounded-xl p-3 border border-[#D41514]/45 shadow-[0_0_16px_rgba(212,21,20,0.18)]'
                                  : 'rounded-xl p-3'
                              }
                            >
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2.5">
                                  {mealPhoto ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxItem({
                                          src: mealPhoto,
                                          title: meal.foodName,
                                          subtitle: `${meal.category} · ${meal.weightGrams}g`,
                                          calories: meal.calories,
                                          protein: Number(meal.protein),
                                          carbs: Number(meal.carbs),
                                          fats: Number(meal.fats),
                                        })
                                      }
                                      className="w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[#CDCBCA]/25 bg-[#080808] cursor-pointer hover:border-[#D41514]/70 transition-colors"
                                      aria-label={`Preview ${meal.foodName} photo`}
                                    >
                                      <img
                                        src={mealPhoto}
                                        alt={meal.foodName}
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  ) : (
                                    <FoodVisualBadge
                                      category={meal.category}
                                      foodName={meal.foodName}
                                      size={56}
                                    />
                                  )}
                                  <button
                                    type="button"
                                    data-cascade-passthrough="true"
                                    onClick={() => setExpandedMealId(isExpanded ? null : meal.id)}
                                    className="flex-1 min-w-0 text-left"
                                  >
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <h4 className="font-semibold text-[#CDCBCA] text-xs sm:text-sm truncate max-w-full">
                                        {meal.foodName}
                                      </h4>
                                      {!isCompleted && (
                                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#CDCBCA]/10 text-[#CDCBCA]/65 font-semibold shrink-0">
                                          PLANNED
                                        </span>
                                      )}
                                      {hasDetails ? (
                                        isExpanded ? (
                                          <ChevronUp className="w-3.5 h-3.5 text-[#8E8D8C] shrink-0" />
                                        ) : (
                                          <ChevronDown className="w-3.5 h-3.5 text-[#8E8D8C] shrink-0" />
                                        )
                                      ) : null}
                                    </div>
                                    <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5">
                                      P {Number(meal.protein).toFixed(1)}g · C {Number(meal.carbs).toFixed(1)}g · F{' '}
                                      {Number(meal.fats).toFixed(1)}g
                                    </p>
                                  </button>
                                  <div className="text-right shrink-0 flex items-center gap-1">
                                    <div className="mr-0.5">
                                      <span
                                        className={`cascade-t3 text-xs sm:text-sm font-bold tabular-nums ${
                                          isCompleted ? 'text-[#E63946]' : 'text-[#CDCBCA]/70'
                                        }`}
                                      >
                                        {meal.calories}
                                      </span>
                                      <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">kcal</span>
                                    </div>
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

                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[rgba(205,203,202,0.09)]">
                                  <span className="text-[11px] text-[#8E8D8C] tabular-nums">
                                    {meal.weightGrams}g portion
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => handleStartLaserTetherAnimation(meal, e)}
                                    aria-pressed={isCompleted}
                                    aria-label={
                                      isLocked
                                        ? `${meal.foodName} completed and locked`
                                        : isCompleted
                                        ? `${meal.foodName} completed`
                                        : `Mark ${meal.foodName} complete`
                                    }
                                    className={
                                      isCompleted
                                        ? `bg-[#D41514] hover:bg-[#e11c1b] text-white font-semibold shadow-[0_0_14px_rgba(212,21,20,0.4)] text-xs px-3 py-1.5 rounded-full transition inline-flex items-center gap-1.5 active:scale-[0.97] ${isShaking ? 'meal-lock-shake' : ''}`
                                        : 'bg-[#080808]/80 border border-[#CDCBCA]/30 hover:border-[#D41514] text-[#CDCBCA] text-xs font-medium px-3 py-1.5 rounded-full transition inline-flex items-center gap-1.5 active:scale-[0.97]'
                                    }
                                  >
                                    {isLocked ? (
                                      <>
                                        <Lock className="w-3 h-3 stroke-[2.5]" />
                                        <span>Completed</span>
                                      </>
                                    ) : isCompleted ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                                        <span>Completed</span>
                                      </>
                                    ) : (
                                      <>
                                        <Circle className="w-3.5 h-3.5 text-[#CDCBCA]/75" />
                                        <span>Mark Complete</span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {isExpanded && hasDetails && (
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

      {/* Meal / Preset Photo Lightbox Preview */}
      {lightboxItem && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxItem(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`${lightboxItem.title} photo preview`}
          className="fixed inset-0 z-[65] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="glass-modal w-full max-w-sm rounded-[28px] overflow-hidden border border-[#CDCBCA]/25">
            <div className="relative bg-[#080808] aspect-square w-full overflow-hidden">
              <img
                src={lightboxItem.src}
                alt={lightboxItem.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="glass-btn-silver absolute top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center"
                aria-label="Close photo preview"
              >
                <X className="w-4 h-4" />
              </button>
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#080808] via-[#080808]/60 to-transparent"
              />
            </div>
            <div className="p-4 space-y-2.5 bg-[#080808]/95">
              <div>
                <p className="text-[11px] text-[#8E8D8C] tabular-nums">{lightboxItem.subtitle}</p>
                <h3 className="text-sm font-bold text-[#CDCBCA] mt-0.5">{lightboxItem.title}</h3>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                <div className="glass-well rounded-xl py-2 px-1">
                  <span className="text-[10px] text-[#8E8D8C] block">Calories</span>
                  <span className="text-xs font-bold text-[#D41514]">{lightboxItem.calories}</span>
                </div>
                <div className="glass-well rounded-xl py-2 px-1">
                  <span className="text-[10px] text-[#8E8D8C] block">Protein</span>
                  <span className="text-xs font-semibold text-[#CDCBCA]">{lightboxItem.protein.toFixed(1)}g</span>
                </div>
                <div className="glass-well rounded-xl py-2 px-1">
                  <span className="text-[10px] text-[#8E8D8C] block">Carbs</span>
                  <span className="text-xs font-semibold text-[#CDCBCA]">{lightboxItem.carbs.toFixed(1)}g</span>
                </div>
                <div className="glass-well rounded-xl py-2 px-1">
                  <span className="text-[10px] text-[#8E8D8C] block">Fats</span>
                  <span className="text-xs font-semibold text-[#CDCBCA]">{lightboxItem.fats.toFixed(1)}g</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Laser Tether Completion Animation Overlay */}
      {tetherAnimation && (
        <div className="fixed inset-0 z-[100] pointer-events-none overflow-hidden">
          <svg className="w-full h-full">
            <defs>
              <linearGradient id="laserGrad" x1="0%" y1="100%" x2="0%" y2="0%">
                <stop offset="0%" stopColor="#D41514" />
                <stop offset="100%" stopColor="#CDCBCA" />
              </linearGradient>
              <filter id="crimsonGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Base Laser Conduit Path */}
            <path
              d={`M ${tetherAnimation.startX} ${tetherAnimation.startY} Q ${(tetherAnimation.startX + tetherAnimation.endX) / 2 - 30} ${(tetherAnimation.startY + tetherAnimation.endY) / 2}, ${tetherAnimation.endX} ${tetherAnimation.endY}`}
              fill="none"
              stroke="#D41514"
              strokeWidth="2.25"
              filter="url(#crimsonGlow)"
              className="laser-tether-path"
            />
            {/* Core Energy Pulse Head */}
            <path
              d={`M ${tetherAnimation.startX} ${tetherAnimation.startY} Q ${(tetherAnimation.startX + tetherAnimation.endX) / 2 - 30} ${(tetherAnimation.startY + tetherAnimation.endY) / 2}, ${tetherAnimation.endX} ${tetherAnimation.endY}`}
              fill="none"
              stroke="url(#laserGrad)"
              strokeWidth="3.5"
              strokeLinecap="round"
              className="laser-pulse-head"
            />
            {/* Pinpoint Impact Flare */}
            <circle
              cx={tetherAnimation.endX}
              cy={tetherAnimation.endY}
              r="8"
              fill="#CDCBCA"
              className="impact-flare"
            />
          </svg>
        </div>
      )}
    </div>
  );
};
