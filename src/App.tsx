import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  UserProfile,
  MealItem,
  MealsByDate,
  SavedMealPreset,
  SavedRecipe,
  WeightEntry,
  HydrationReminderSettings,
  LocalUserAccount,
} from './types';
import {
  getActiveProfileId,
  setActiveProfileId,
  getLocalUserAccounts,
  createLocalUserAccount,
  deleteLocalUserAccount,
  getStoredProfile,
  saveStoredProfile,
  getStoredMealsByDate,
  saveStoredMealsByDate,
  flattenMealsByDate,
  getStoredPresets,
  saveStoredPresets,
  getStoredRecipes,
  saveStoredRecipes,
  getStoredWeightLogs,
  saveStoredWeightLogs,
  getStoredWaterLogs,
  saveStoredWaterLogs,
  getStoredHydrationReminders,
  saveStoredHydrationReminders,
  getIsOnboardingComplete,
  setOnboardingComplete,
  hydrateMissingLocalStorageFromIndexedDB,
} from './utils/storage';
import { requestDurablePersistence } from './utils/indexedDbMirror';
import { getTodayDateKey } from './utils/date';
import { applyCalorieAdjustment, calculateAtwaterCalories, round1 } from './utils/nutrition';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { HomeScreen } from './screens/HomeScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { RecipeBuilderScreen } from './screens/RecipeBuilderScreen';
import { Navbar } from './components/Navbar';
import { ScanModal } from './components/ScanModal';
import { QuickAddModal } from './components/QuickAddModal';
import { EditTargetsModal } from './components/EditTargetsModal';
import { PastHistoryModal } from './components/PastHistoryModal';
import { HydrationPromptBanner } from './components/HydrationPromptBanner';
import { useGlobalDepthCascade } from './utils/depthCascade';

export default function App() {
  useGlobalDepthCascade();

  // Lazy synchronous initializers read from localStorage BEFORE first render (zero reset guarantee)
  const [accounts, setAccounts] = useState<LocalUserAccount[]>(() => getLocalUserAccounts());
  const [activeProfileId, setActiveProfileIdState] = useState<string>(() => getActiveProfileId());
  const [onboardingComplete, setOnboardingDone] = useState<boolean>(() => getIsOnboardingComplete());
  const [profile, setProfile] = useState<UserProfile>(() => getStoredProfile());
  const [mealsByDate, setMealsByDate] = useState<MealsByDate>(() => getStoredMealsByDate());
  const [presets, setPresets] = useState<SavedMealPreset[]>(() => getStoredPresets());
  const [recipes, setRecipes] = useState<SavedRecipe[]>(() => getStoredRecipes());
  const [weightLogs, setWeightLogs] = useState<WeightEntry[]>(() => getStoredWeightLogs());
  const [waterLogs, setWaterLogs] = useState<Record<string, number>>(() => getStoredWaterLogs());
  const [hydrationReminders, setHydrationReminders] = useState<HydrationReminderSettings>(() =>
    getStoredHydrationReminders()
  );

  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateKey());
  const [hydrationPromptVisible, setHydrationPromptVisible] = useState(false);
  const [currentTab, setCurrentTab] = useState<string>('home');

  const [isScanOpen, setIsScanOpen] = useState(false);
  const [quickTextQuery, setQuickTextQuery] = useState<string | null>(null);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isEditTargetsOpen, setIsEditTargetsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const reloadAllStateForProfile = useCallback((targetProfileId: string) => {
    setAccounts(getLocalUserAccounts());
    setActiveProfileIdState(targetProfileId);
    setOnboardingDone(getIsOnboardingComplete(targetProfileId));
    setProfile(getStoredProfile(targetProfileId));
    setMealsByDate(getStoredMealsByDate(targetProfileId));
    setPresets(getStoredPresets(targetProfileId));
    setRecipes(getStoredRecipes(targetProfileId));
    setWeightLogs(getStoredWeightLogs(targetProfileId));
    setWaterLogs(getStoredWaterLogs(targetProfileId));
    setHydrationReminders(getStoredHydrationReminders(targetProfileId));
    const freshToday = getTodayDateKey();
    setTodayKey(freshToday);
    setSelectedDate(freshToday);
  }, []);

  // Request durable browser storage & reconcile IndexedDB mirror on boot
  useEffect(() => {
    void requestDurablePersistence();
    void hydrateMissingLocalStorageFromIndexedDB().then((recovered) => {
      if (recovered) {
        const currentId = getActiveProfileId();
        reloadAllStateForProfile(currentId);
      }
    });
  }, [reloadAllStateForProfile]);

  // Detect midnight / new calendar day rollover cleanly without overwriting past logs or targets
  useEffect(() => {
    const syncTodayRollover = () => {
      const latest = getTodayDateKey();
      setTodayKey((prevToday) => {
        if (prevToday !== latest) {
          setSelectedDate((prevSel) => (prevSel === prevToday ? latest : prevSel));
          return latest;
        }
        return prevToday;
      });
    };

    const interval = window.setInterval(syncTodayRollover, 30000);
    document.addEventListener('visibilitychange', syncTodayRollover);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', syncTodayRollover);
    };
  }, []);

  // Sync state to profile-scoped localStorage + IndexedDB mirror
  useEffect(() => {
    saveStoredProfile(profile, activeProfileId);
  }, [profile, activeProfileId]);

  useEffect(() => {
    saveStoredMealsByDate(mealsByDate, activeProfileId);
  }, [mealsByDate, activeProfileId]);

  useEffect(() => {
    saveStoredPresets(presets, activeProfileId);
  }, [presets, activeProfileId]);

  useEffect(() => {
    saveStoredRecipes(recipes, activeProfileId);
  }, [recipes, activeProfileId]);

  useEffect(() => {
    saveStoredWeightLogs(weightLogs, activeProfileId);
  }, [weightLogs, activeProfileId]);

  useEffect(() => {
    saveStoredWaterLogs(waterLogs, activeProfileId);
  }, [waterLogs, activeProfileId]);

  useEffect(() => {
    saveStoredHydrationReminders(hydrationReminders, activeProfileId);
  }, [hydrationReminders, activeProfileId]);

  const allMeals = useMemo(() => flattenMealsByDate(mealsByDate), [mealsByDate]);
  const todayWaterConsumed = waterLogs[todayKey] !== undefined ? waterLogs[todayKey] : 0;

  const playHydrationChime = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.35);
      });
    } catch {
      // Ignore audio restriction errors
    }
  }, []);

  const triggerHydrationPrompt = useCallback(() => {
    const safeTarget = Math.max(250, profile.waterTarget || 3000);
    const remaining = Math.max(0, safeTarget - todayWaterConsumed);
    setHydrationPromptVisible(true);
    setHydrationReminders((prev) => ({
      ...prev,
      lastTriggeredAt: Date.now(),
      snoozedUntil: null,
    }));

    if (hydrationReminders.soundCue) {
      playHydrationChime();
    }

    if (
      hydrationReminders.browserNotifications &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        const notif = new Notification('Diet Paglu — Time to Hydrate', {
          body:
            remaining > 0
              ? `${remaining} ml left today (${Math.ceil(remaining / 250)} glasses). Tap to log 250ml.`
              : `Hydration target complete (${todayWaterConsumed} ml).`,
        });
        notif.onclick = () => {
          window.focus();
          notif.close();
        };
      } catch {
        // Ignore browser notification errors in restricted frames
      }
    }
  }, [
    hydrationReminders.browserNotifications,
    hydrationReminders.soundCue,
    playHydrationChime,
    profile.waterTarget,
    todayWaterConsumed,
  ]);

  const triggerRef = useRef(triggerHydrationPrompt);
  triggerRef.current = triggerHydrationPrompt;

  // Hourly hydration scheduler
  useEffect(() => {
    if (!onboardingComplete || !hydrationReminders.enabled) return;

    const checkReminderDue = () => {
      const safeTarget = Math.max(250, profile.waterTarget || 3000);
      if (todayWaterConsumed >= safeTarget) return;

      const now = Date.now();
      if (hydrationReminders.snoozedUntil && now < hydrationReminders.snoozedUntil) {
        return;
      }

      const hour = new Date(now).getHours();
      const { startHour, endHour } = hydrationReminders;
      const inWindow =
        startHour <= endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
      if (!inWindow) return;

      const intervalMs = Math.max(15, hydrationReminders.intervalMinutes || 60) * 60_000;
      const last = hydrationReminders.lastTriggeredAt ?? 0;
      if (now - last >= intervalMs) {
        triggerRef.current();
      }
    };

    checkReminderDue();
    const timer = window.setInterval(checkReminderDue, 15000);
    return () => window.clearInterval(timer);
  }, [onboardingComplete, hydrationReminders, profile.waterTarget, todayWaterConsumed]);

  const handleCompleteOnboarding = (newProfile: UserProfile) => {
    setProfile(newProfile);
    setOnboardingComplete(true, activeProfileId);
    setOnboardingDone(true);

    // Seed initial weight check-in if none exist yet
    if (weightLogs.length === 0 && newProfile.weight > 0) {
      setWeightLogs([{ id: `wt_${Date.now()}`, date: todayKey, weightKg: newProfile.weight }]);
    }
  };

  const handleResetOnboarding = () => {
    setOnboardingComplete(false, activeProfileId);
    setOnboardingDone(false);
  };

  const handleDataRestored = () => {
    const restoredActiveId = getActiveProfileId();
    reloadAllStateForProfile(restoredActiveId);
  };

  const handleSwitchProfile = (nextProfileId: string) => {
    setActiveProfileId(nextProfileId);
    reloadAllStateForProfile(nextProfileId);
  };

  const handleCreateProfile = (name: string) => {
    const created = createLocalUserAccount(name);
    setActiveProfileId(created.id);
    reloadAllStateForProfile(created.id);
  };

  const handleDeleteProfile = (profileIdToDelete: string) => {
    if (deleteLocalUserAccount(profileIdToDelete)) {
      const nextActive = getActiveProfileId();
      reloadAllStateForProfile(nextActive);
    }
  };

  const handleUpdateWaterForDate = (date: string, nextMl: number) => {
    const cleanMl = Math.max(0, Math.round(nextMl));
    const prevMl = waterLogs[date] ?? 0;
    setWaterLogs((prev) => ({ ...prev, [date]: cleanMl }));
    if (date === todayKey) {
      setProfile((prev) => ({ ...prev, waterConsumed: cleanMl }));
      if (cleanMl > prevMl) {
        setHydrationPromptVisible(false);
        setHydrationReminders((prev) => ({
          ...prev,
          lastTriggeredAt: Date.now(),
          snoozedUntil: null,
        }));
      }
    }
  };

  const handleSaveMeal = (mealData: Omit<MealItem, 'id' | 'timestamp'>) => {
    const dateKey = mealData.date || selectedDate || todayKey;
    const protein = round1(mealData.protein);
    const carbs = round1(mealData.carbs);
    const fats = round1(mealData.fats);
    const weightGrams = round1(mealData.weightGrams);
    const calories = calculateAtwaterCalories(protein, carbs, fats);

    const newMeal: MealItem = {
      ...mealData,
      date: dateKey,
      weightGrams,
      protein,
      carbs,
      fats,
      calories,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
    };

    setMealsByDate((prev) => ({
      ...prev,
      [dateKey]: [newMeal, ...(prev[dateKey] || [])],
    }));
  };

  const handleUpdateMeal = (updatedMeal: MealItem) => {
    const dateKey = updatedMeal.date || selectedDate || todayKey;
    const protein = round1(updatedMeal.protein);
    const carbs = round1(updatedMeal.carbs);
    const fats = round1(updatedMeal.fats);
    const weightGrams = round1(updatedMeal.weightGrams);
    const calories = calculateAtwaterCalories(protein, carbs, fats);

    const normalized: MealItem = {
      ...updatedMeal,
      date: dateKey,
      weightGrams,
      protein,
      carbs,
      fats,
      calories,
    };

    setMealsByDate((prev) => {
      const dayList = prev[dateKey] || [];
      return {
        ...prev,
        [dateKey]: dayList.map((item) => (item.id === normalized.id ? normalized : item)),
      };
    });
  };

  const handleDeleteMeal = (id: string, dateKey: string) => {
    setMealsByDate((prev) => {
      const existing = prev[dateKey] || [];
      const filtered = existing.filter((m) => m.id !== id);
      if (filtered.length === 0) {
        const next = { ...prev };
        delete next[dateKey];
        return next;
      }
      return {
        ...prev,
        [dateKey]: filtered,
      };
    });
  };

  const handleSavePreset = (presetData: Omit<SavedMealPreset, 'id' | 'createdAt'>) => {
    const protein = round1(presetData.protein);
    const carbs = round1(presetData.carbs);
    const fats = round1(presetData.fats);
    const weightGrams = round1(presetData.weightGrams);
    const calories = calculateAtwaterCalories(protein, carbs, fats);

    setPresets((prev) => {
      const alreadyExists = prev.some(
        (p) => p.name.toLowerCase() === presetData.name.toLowerCase() && p.calories === calories
      );
      if (alreadyExists) return prev;
      const newPreset: SavedMealPreset = {
        ...presetData,
        weightGrams,
        protein,
        carbs,
        fats,
        calories,
        id: `preset_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      return [newPreset, ...prev];
    });
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveRecipe = (recipe: SavedRecipe) => {
    setRecipes((prev) => {
      const exists = prev.some((r) => r.id === recipe.id);
      if (exists) {
        return prev.map((r) => (r.id === recipe.id ? recipe : r));
      }
      return [recipe, ...prev];
    });
  };

  const handleDeleteRecipe = (id: string) => {
    setRecipes((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddWeightLog = (date: string, weightKg: number) => {
    setWeightLogs((prev) => {
      const filtered = prev.filter((entry) => entry.date !== date);
      const next = [...filtered, { id: `wt_${Date.now()}`, date, weightKg }];
      next.sort((a, b) => a.date.localeCompare(b.date));

      const latest = next[next.length - 1];
      if (latest) {
        setProfile((p) => ({ ...p, weight: latest.weightKg }));
      }
      return next;
    });
  };

  const handleDeleteWeightLog = (id: string) => {
    setWeightLogs((prev) => prev.filter((entry) => entry.id !== id));
  };

  const handleApplyCalorieDelta = (delta: 150 | -150) => {
    setProfile((prev) => {
      const adjusted = applyCalorieAdjustment(prev, delta);
      return { ...prev, ...adjusted };
    });
  };

  const handleOpenQuickTextScan = (query: string) => {
    setQuickTextQuery(query);
    setIsScanOpen(true);
  };

  const handleOpenStandardScan = () => {
    setQuickTextQuery(null);
    setIsScanOpen(true);
  };

  if (!onboardingComplete) {
    return <OnboardingScreen initialProfile={profile} onComplete={handleCompleteOnboarding} />;
  }

  return (
    <div className="min-h-screen bg-[#080808] text-[#CDCBCA] flex flex-col justify-between selection:bg-[#D41514] selection:text-white relative overflow-x-hidden">
      {/* Ambient Caustic Light Orbs refracted by Hyper-Liquid Glass surfaces */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className="absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full blur-[72px]"
          style={{
            background: 'radial-gradient(circle, rgba(212, 21, 20, 0.16) 0%, rgba(212, 21, 20, 0.05) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute top-[36%] -right-24 w-[390px] h-[390px] rounded-full blur-[76px]"
          style={{
            background: 'radial-gradient(circle, rgba(205, 203, 202, 0.09) 0%, rgba(205, 203, 202, 0.03) 50%, transparent 74%)',
          }}
        />
        <div
          className="absolute bottom-8 left-[10%] w-[320px] h-[320px] rounded-full blur-[80px]"
          style={{
            background: 'radial-gradient(circle, rgba(212, 21, 20, 0.09) 0%, rgba(205, 203, 202, 0.03) 52%, transparent 75%)',
          }}
        />
      </div>

      {/* Floating Hourly Hydration Visual Prompt */}
      <HydrationPromptBanner
        visible={hydrationPromptVisible}
        consumedMl={todayWaterConsumed}
        targetMl={profile.waterTarget}
        onLogWater={(amountMl) => handleUpdateWaterForDate(todayKey, todayWaterConsumed + amountMl)}
        onSnooze={(minutes) => {
          setHydrationPromptVisible(false);
          setHydrationReminders((prev) => ({
            ...prev,
            snoozedUntil: Date.now() + minutes * 60_000,
          }));
        }}
        onDismiss={() => setHydrationPromptVisible(false)}
      />

      {/* Main Content View */}
      <main className="flex-1 pb-28 relative z-10">
        {currentTab === 'home' && (
          <HomeScreen
            profile={profile}
            setProfile={setProfile}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onSelectDate={setSelectedDate}
            mealsByDate={mealsByDate}
            presets={presets}
            recipesCount={recipes.length}
            weightLogs={weightLogs}
            waterLogs={waterLogs}
            hydrationReminders={hydrationReminders}
            onDeleteMeal={handleDeleteMeal}
            onUpdateMeal={handleUpdateMeal}
            onSaveMealForDate={handleSaveMeal}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
            onAddWeightLog={handleAddWeightLog}
            onDeleteWeightLog={handleDeleteWeightLog}
            onUpdateWaterForDate={handleUpdateWaterForDate}
            onUpdateHydrationReminders={setHydrationReminders}
            onTestHydrationReminder={() => triggerHydrationPrompt()}
            onApplyCalorieDelta={handleApplyCalorieDelta}
            onOpenScan={handleOpenStandardScan}
            onQuickTextLog={handleOpenQuickTextScan}
            onQuickAdd={() => setIsQuickAddOpen(true)}
            onOpenEditTargets={() => setIsEditTargetsOpen(true)}
            onOpenRecipeBuilder={() => setCurrentTab('recipes')}
            onOpenHistory={() => setIsHistoryOpen(true)}
          />
        )}
        {currentTab === 'insights' && <InsightsScreen profile={profile} meals={allMeals} />}
        {currentTab === 'analytics' && <AnalyticsScreen profile={profile} meals={allMeals} />}
        {currentTab === 'profile' && (
          <ProfileScreen
            profile={profile}
            setProfile={setProfile}
            accounts={accounts}
            activeProfileId={activeProfileId}
            onSwitchProfile={handleSwitchProfile}
            onCreateProfile={handleCreateProfile}
            onDeleteProfile={handleDeleteProfile}
            onResetOnboarding={handleResetOnboarding}
            onOpenEditTargets={() => setIsEditTargetsOpen(true)}
            onDataRestored={handleDataRestored}
          />
        )}
        {currentTab === 'recipes' && (
          <RecipeBuilderScreen
            presets={presets}
            meals={allMeals}
            recipes={recipes}
            targetDate={selectedDate}
            onSaveRecipe={handleSaveRecipe}
            onDeleteRecipe={handleDeleteRecipe}
            onLogMeal={handleSaveMeal}
            onSavePreset={handleSavePreset}
            onBack={() => setCurrentTab('home')}
          />
        )}
      </main>

      {/* Bottom Navigation (strictly untouched) */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onOpenScan={handleOpenStandardScan}
      />

      {/* Modals */}
      <ScanModal
        isOpen={isScanOpen}
        onClose={() => {
          setIsScanOpen(false);
          setQuickTextQuery(null);
        }}
        onSaveMeal={handleSaveMeal}
        onSavePreset={handleSavePreset}
        initialTextQuery={quickTextQuery}
        targetDate={selectedDate}
      />

      <QuickAddModal
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onAddMeal={handleSaveMeal}
        onSavePreset={handleSavePreset}
        targetDate={selectedDate}
      />

      <EditTargetsModal
        isOpen={isEditTargetsOpen}
        onClose={() => setIsEditTargetsOpen(false)}
        profile={profile}
        onSaveProfile={(updated) => setProfile(updated)}
      />

      <PastHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        mealsByDate={mealsByDate}
        waterLogs={waterLogs}
        calorieTarget={profile.calorieTarget}
        selectedDate={selectedDate}
        onSelectDate={(dateKey) => {
          setSelectedDate(dateKey);
          setCurrentTab('home');
        }}
      />
    </div>
  );
}
