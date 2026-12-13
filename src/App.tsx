import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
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
  defaultHydrationReminders,
  getBootStateForActiveUser,
  getOrInitMetaSnapshot,
  hydrateUserDataset,
  requestPersistentStorage,
  saveUserProfileMetaAndIdb,
  setUserOnboardingStatus,
  saveUserMealsByDate,
  saveUserPresets,
  saveUserRecipes,
  saveUserWeightLogs,
  saveUserWaterLogs,
  saveUserHydrationReminders,
  switchActiveUserIdInMeta,
  createIsolatedUserProfileWithProfile,
  deleteIsolatedUserProfile,
  resetAllLocalAppData,
  flattenMealsByDate,
  getLocalStorageMirrorForUser,
  saveLocalStorageMirrorForUser,
  recoverLegacyOrGuestDataIfNeeded,
  hasValidUserProfileMetrics,
  extractTargets,
  defaultProfile,
} from './utils/persistentStore';
import { getTodayDateKey, getTodayLocalKey } from './utils/date';
import { applyCalorieAdjustment, calculateAtwaterCalories, round1 } from './utils/nutrition';
import { calculateLoggingStreak } from './utils/streak';
import { HomeScreen } from './screens/HomeScreen';
import { Navbar } from './components/Navbar';
import { HydrationPromptBanner } from './components/HydrationPromptBanner';
import { useGlobalDepthCascade } from './utils/depthCascade';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

const OnboardingScreen = lazy(() =>
  import('./screens/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen }))
);
const AnalyticsScreen = lazy(() =>
  import('./screens/AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen }))
);
const ProfileScreen = lazy(() =>
  import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);
const RecipeBuilderScreen = lazy(() =>
  import('./screens/RecipeBuilderScreen').then((m) => ({ default: m.RecipeBuilderScreen }))
);
const ScanModal = lazy(() =>
  import('./components/ScanModal').then((m) => ({ default: m.ScanModal }))
);
const QuickAddModal = lazy(() =>
  import('./components/QuickAddModal').then((m) => ({ default: m.QuickAddModal }))
);
const EditTargetsModal = lazy(() =>
  import('./components/EditTargetsModal').then((m) => ({ default: m.EditTargetsModal }))
);
const PastHistoryModal = lazy(() =>
  import('./components/PastHistoryModal').then((m) => ({ default: m.PastHistoryModal }))
);
const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);

type OverlayId = 'scan' | 'quickAdd' | 'editTargets' | 'history';

export default function App() {
  useGlobalDepthCascade();

  const [latestRelease, setLatestRelease] = useState<any | null>(null);

  // Check latest GitHub release 1 second after app mount (strictly in native Android APK)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.onLine) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void import('./components/UpdateModal')
        .then(({ checkForUpdates, isNativeAndroidApp }) => {
          if (!isNativeAndroidApp()) return null;
          return checkForUpdates(false);
        })
        .then((res) => {
          if (res && !cancelled && res.hasUpdate && res.release) {
            setLatestRelease(res.release);
          }
        })
        .catch(() => {});
    }, 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const isStorageReadyRef = useRef<boolean>(true);
  const hydratedUserIdRef = useRef<string | null>(null);
  const hydrationSeqRef = useRef<number>(0);

  const [initialBoot] = useState(() => {
    const meta = getOrInitMetaSnapshot();
    const activeId = meta.activeUserId;
    switchActiveUserIdInMeta(activeId);
    recoverLegacyOrGuestDataIfNeeded(activeId);

    const mirror = getLocalStorageMirrorForUser(activeId);
    const userRec = meta.users[activeId] || {
      userProfile: { ...defaultProfile },
      dailyTargets: extractTargets(defaultProfile),
      onboardingCompleted: false,
      lastBackupAt: null,
    };

    const profile: UserProfile = {
      ...defaultProfile,
      ...(userRec.userProfile || {}),
      ...(userRec.dailyTargets || {}),
      ...(mirror.profile || {}),
    };

    const onboardingComplete =
      (userRec.onboardingCompleted === true || hasValidUserProfileMetrics(mirror.profile)) &&
      hasValidUserProfileMetrics(profile);

    return {
      meta,
      activeUserId: activeId,
      accounts: meta.accounts,
      profile,
      onboardingComplete,
      mealsByDate: mirror.mealsByDate,
      presets: mirror.presets,
      recipes: mirror.recipes,
      weightLogs: mirror.weightLogs,
      waterLogs: mirror.waterLogs,
      hydrationReminders: mirror.hydrationReminders,
    };
  });

  const [accounts, setAccounts] = useState<LocalUserAccount[]>(() => initialBoot.accounts);
  const [activeProfileId, setActiveProfileIdState] = useState<string>(() => initialBoot.activeUserId);
  const [onboardingComplete, setOnboardingDone] = useState<boolean>(() => initialBoot.onboardingComplete);
  const [profile, setProfile] = useState<UserProfile>(() => initialBoot.profile);
  const [mealsByDate, setMealsByDate] = useState<MealsByDate>(() => initialBoot.mealsByDate);
  const [presets, setPresets] = useState<SavedMealPreset[]>(() => initialBoot.presets);
  const [recipes, setRecipes] = useState<SavedRecipe[]>(() => initialBoot.recipes);
  const [weightLogs, setWeightLogs] = useState<WeightEntry[]>(() => initialBoot.weightLogs);
  const [waterLogs, setWaterLogs] = useState<Record<string, number>>(() => initialBoot.waterLogs);
  const [hydrationReminders, setHydrationReminders] = useState<HydrationReminderSettings>(
    () => initialBoot.hydrationReminders
  );

  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateKey());
  const [hydrationPromptVisible, setHydrationPromptVisible] = useState(false);
  const [currentTab, setCurrentTab] = useState<string>('home');

  const [isScanOpen, setIsScanOpen] = useState(false);
  const [quickTextQuery, setQuickTextQuery] = useState<string | null>(null);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<'meal' | 'preset'>('meal');
  const [quickAddInitialEntryMode, setQuickAddInitialEntryMode] = useState<'ai' | 'manual'>('ai');
  const [isEditTargetsOpen, setIsEditTargetsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isAddingNewProfile, setIsAddingNewProfile] = useState(false);
  const [undoToast, setUndoToast] = useState<{
    id: string;
    dateKey: string;
    foodName: string;
    key: number;
  } | null>(null);
  const activeLockTimersRef = useRef<Map<string, number>>(new Map());

  // History API & Capacitor hardware back synchronization refs (modals take priority over tabs)
  const currentTabRef = useRef<string>(currentTab);
  currentTabRef.current = currentTab;
  const onboardingCompleteRef = useRef<boolean>(onboardingComplete);
  onboardingCompleteRef.current = onboardingComplete;
  const isAddingNewProfileRef = useRef<boolean>(isAddingNewProfile);
  isAddingNewProfileRef.current = isAddingNewProfile;
  const isScanOpenRef = useRef<boolean>(isScanOpen);
  isScanOpenRef.current = isScanOpen;
  const isQuickAddOpenRef = useRef<boolean>(isQuickAddOpen);
  isQuickAddOpenRef.current = isQuickAddOpen;
  const isEditTargetsOpenRef = useRef<boolean>(isEditTargetsOpen);
  isEditTargetsOpenRef.current = isEditTargetsOpen;
  const isHistoryOpenRef = useRef<boolean>(isHistoryOpen);
  isHistoryOpenRef.current = isHistoryOpen;
  const latestReleaseRef = useRef<any | null>(latestRelease);
  latestReleaseRef.current = latestRelease;
  const hydrationPromptVisibleRef = useRef<boolean>(hydrationPromptVisible);
  hydrationPromptVisibleRef.current = hydrationPromptVisible;

  const overlayStackRef = useRef<OverlayId[]>([]);
  const tabEntryPushedRef = useRef<boolean>(false);
  const pendingBackStepsRef = useRef<number>(0);
  const pendingBackFlushScheduledRef = useRef<boolean>(false);
  const ignoreNextPopCountRef = useRef<number>(0);
  const isProgrammaticBackRef = useRef<boolean>(false);
  const exitArmedUntilRef = useRef<number>(0);
  const exitToastTimerRef = useRef<number | null>(null);
  const [exitToastVisible, setExitToastVisible] = useState(false);

  const clearExitToast = useCallback(() => {
    exitArmedUntilRef.current = 0;
    setExitToastVisible(false);
    if (exitToastTimerRef.current !== null) {
      window.clearTimeout(exitToastTimerRef.current);
      exitToastTimerRef.current = null;
    }
  }, []);

  const armExitToast = useCallback(() => {
    exitArmedUntilRef.current = Date.now() + 2000;
    setExitToastVisible(true);
    if (exitToastTimerRef.current !== null) {
      window.clearTimeout(exitToastTimerRef.current);
    }
    exitToastTimerRef.current = window.setTimeout(() => {
      exitArmedUntilRef.current = 0;
      setExitToastVisible(false);
      exitToastTimerRef.current = null;
    }, 2000);
  }, []);

  const scheduleHistoryPop = useCallback((steps = 1) => {
    if (steps <= 0 || typeof window === 'undefined') return;
    pendingBackStepsRef.current += steps;
    if (!pendingBackFlushScheduledRef.current) {
      pendingBackFlushScheduledRef.current = true;
      queueMicrotask(() => {
        pendingBackFlushScheduledRef.current = false;
        const totalSteps = pendingBackStepsRef.current;
        pendingBackStepsRef.current = 0;
        if (totalSteps > 0) {
          isProgrammaticBackRef.current = true;
          ignoreNextPopCountRef.current += 1;
          if (totalSteps === 1) {
            window.history.back();
          } else {
            window.history.go(-totalSteps);
          }
          window.setTimeout(() => {
            if (ignoreNextPopCountRef.current > 0) {
              ignoreNextPopCountRef.current = 0;
            }
            isProgrammaticBackRef.current = false;
          }, 150);
        }
      });
    }
  }, []);

  const closeOverlayStateOnly = useCallback((id: OverlayId) => {
    switch (id) {
      case 'scan':
        setIsScanOpen(false);
        setQuickTextQuery(null);
        break;
      case 'quickAdd':
        setIsQuickAddOpen(false);
        break;
      case 'editTargets':
        setIsEditTargetsOpen(false);
        break;
      case 'history':
        setIsHistoryOpen(false);
        break;
    }
  }, []);

  const pushOverlayHistory = useCallback(
    (id: OverlayId, modalId?: string) => {
      if (typeof window === 'undefined') return;
      clearExitToast();
      if (!overlayStackRef.current.includes(id)) {
        overlayStackRef.current.push(id);
        window.history.pushState(
          { modal: modalId ?? id, overlay: true, overlayId: id, tab: currentTabRef.current },
          ''
        );
      }
    },
    [clearExitToast]
  );

  const closeOverlayWithHistorySync = useCallback(
    (id: OverlayId) => {
      const idx = overlayStackRef.current.lastIndexOf(id);
      if (idx !== -1) {
        overlayStackRef.current.splice(idx, 1);
        scheduleHistoryPop(1);
      }
      closeOverlayStateOnly(id);
    },
    [closeOverlayStateOnly, scheduleHistoryPop]
  );

  const navigateToTab = useCallback(
    (nextTab: string) => {
      const prevTab = currentTabRef.current;
      if (nextTab === prevTab) return;
      clearExitToast();

      if (nextTab === 'home') {
        setCurrentTab('home');
        if (tabEntryPushedRef.current) {
          tabEntryPushedRef.current = false;
          scheduleHistoryPop(1);
        }
        return;
      }

      setCurrentTab(nextTab);
      if (typeof window !== 'undefined') {
        if (prevTab === 'home' && !tabEntryPushedRef.current) {
          tabEntryPushedRef.current = true;
          window.history.pushState({ tab: nextTab }, '');
        } else {
          tabEntryPushedRef.current = true;
          window.history.replaceState({ tab: nextTab }, '');
        }
      }
    },
    [clearExitToast, scheduleHistoryPop]
  );

  const tryCloseTopOverlay = useCallback(
    (syncHistoryPop: boolean): boolean => {
      // Top-priority system/nested modals first
      if (latestReleaseRef.current !== null) {
        setLatestRelease(null);
        return true;
      }

      if (typeof window !== 'undefined') {
        const closeEvent = new CustomEvent('xdietz:close-overlay', { cancelable: true });
        window.dispatchEvent(closeEvent);
        if (closeEvent.defaultPrevented) {
          return true;
        }
      }

      if (overlayStackRef.current.length > 0) {
        const topOverlay = overlayStackRef.current.pop()!;
        if (syncHistoryPop) {
          scheduleHistoryPop(1);
        }
        closeOverlayStateOnly(topOverlay);
        return true;
      }

      const fallbackOverlays: Array<[boolean, OverlayId]> = [
        [isScanOpenRef.current, 'scan'],
        [isQuickAddOpenRef.current, 'quickAdd'],
        [isEditTargetsOpenRef.current, 'editTargets'],
        [isHistoryOpenRef.current, 'history'],
      ];
      for (const [isOpenFlag, id] of fallbackOverlays) {
        if (isOpenFlag) {
          closeOverlayStateOnly(id);
          return true;
        }
      }

      if (hydrationPromptVisibleRef.current) {
        setHydrationPromptVisible(false);
        return true;
      }

      if (isAddingNewProfileRef.current) {
        setIsAddingNewProfile(false);
        return true;
      }

      return false;
    },
    [closeOverlayStateOnly, closeOverlayWithHistorySync, scheduleHistoryPop]
  );

  // Initialize base/guard history state and handle browser Back button (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const initialState = window.history.state as Record<string, unknown> | null;
    if (!initialState || (!initialState.base && !initialState.exitGuard)) {
      window.history.replaceState({ tab: 'home', base: true }, '');
      window.history.pushState({ tab: 'home', exitGuard: true }, '');
    } else if (initialState.base) {
      window.history.pushState({ tab: 'home', exitGuard: true }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      if (isProgrammaticBackRef.current || ignoreNextPopCountRef.current > 0) {
        if (ignoreNextPopCountRef.current > 0) {
          ignoreNextPopCountRef.current -= 1;
        }
        isProgrammaticBackRef.current = ignoreNextPopCountRef.current > 0;
        return;
      }

      // 1. Highest Priority: Close top-most active modal/overlay/alert without exiting app
      if (tryCloseTopOverlay(false)) {
        clearExitToast();
        return;
      }

      // 2. Second Priority: If onboarded on any non-home tab, navigate back to Home tab
      if (onboardingCompleteRef.current && currentTabRef.current !== 'home') {
        clearExitToast();
        tabEntryPushedRef.current = false;
        setCurrentTab('home');
        return;
      }

      // Handle browser Forward navigation cleanly if user moves forward onto a pushed tab
      const stateObj = event.state as { tab?: unknown; overlay?: unknown; modal?: unknown } | null;
      const targetTab = stateObj?.tab;
      if (typeof targetTab === 'string' && targetTab !== 'home' && !stateObj?.overlay && !stateObj?.modal) {
        tabEntryPushedRef.current = true;
        setCurrentTab(targetTab);
        return;
      }

      // 3. Double-Back-to-Exit Guard on Root Screen (Home, Onboarding, or Auth)
      const now = Date.now();
      if (exitArmedUntilRef.current > now) {
        clearExitToast();
        isProgrammaticBackRef.current = true;
        ignoreNextPopCountRef.current += 1;
        window.history.back();
        window.setTimeout(() => {
          ignoreNextPopCountRef.current = 0;
          isProgrammaticBackRef.current = false;
        }, 150);
        return;
      }

      armExitToast();
      window.history.pushState({ tab: 'home', exitGuard: true }, '');
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
        exitToastTimerRef.current = null;
      }
    };
  }, [armExitToast, clearExitToast, tryCloseTopOverlay]);

  // Native Android hardware back-button listener via @capacitor/app (safely guarded on web browsers)
  useEffect(() => {
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    try {
      if (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform()) {
        void CapacitorApp.addListener('backButton', () => {
          // 1. Close Open Overlays First
          if (tryCloseTopOverlay(true)) {
            clearExitToast();
            return;
          }

          // 2. Return to Home Tab Second
          if (onboardingCompleteRef.current && currentTabRef.current !== 'home') {
            clearExitToast();
            navigateToTab('home');
            return;
          }

          // 3. Double-Back to Exit on Root Screen (Home/Dashboard, Onboarding, or Auth)
          const now = Date.now();
          if (exitArmedUntilRef.current > now) {
            clearExitToast();
            try {
              void CapacitorApp.exitApp();
            } catch {
              // Ignore if native exitApp fails
            }
            return;
          }

          armExitToast();
        })
          .then((handle) => {
            if (cancelled) {
              void handle.remove().catch(() => {});
            } else {
              listenerHandle = handle;
            }
          })
          .catch(() => {
            // Safe no-op on non-native environments
          });
      }
    } catch {
      // Safe no-op when Capacitor runtime is absent (e.g. standard web browser)
    }

    return () => {
      cancelled = true;
      if (listenerHandle) {
        void listenerHandle.remove().catch(() => {});
      }
    };
  }, [armExitToast, clearExitToast, navigateToTab, tryCloseTopOverlay]);

  const openQuickAddModal = useCallback(() => {
    setQuickAddMode('meal');
    setQuickAddInitialEntryMode('ai');
    setIsQuickAddOpen(true);
    pushOverlayHistory('quickAdd', 'quickAdd');
  }, [pushOverlayHistory]);

  const openCreatePresetModal = useCallback(() => {
    setQuickAddMode('preset');
    setQuickAddInitialEntryMode('ai');
    setIsQuickAddOpen(true);
    pushOverlayHistory('quickAdd', 'createPreset');
  }, [pushOverlayHistory]);

  const openEditTargetsModal = useCallback(() => {
    setIsEditTargetsOpen(true);
    pushOverlayHistory('editTargets', 'editTargets');
  }, [pushOverlayHistory]);

  const openHistoryModal = useCallback(() => {
    setIsHistoryOpen(true);
    pushOverlayHistory('history', 'history');
  }, [pushOverlayHistory]);

  const handleSwitchScanToManualMacros = useCallback(() => {
    const idx = overlayStackRef.current.lastIndexOf('scan');
    if (idx !== -1) {
      overlayStackRef.current[idx] = 'quickAdd';
      if (typeof window !== 'undefined') {
        window.history.replaceState(
          { modal: 'quickAdd', overlay: true, overlayId: 'quickAdd', tab: currentTabRef.current },
          ''
        );
      }
    } else {
      pushOverlayHistory('quickAdd', 'quickAdd');
    }
    setIsScanOpen(false);
    setQuickTextQuery(null);
    setQuickAddMode('meal');
    setQuickAddInitialEntryMode('manual');
    setIsQuickAddOpen(true);
  }, [pushOverlayHistory]);

  const hydrateUserById = useCallback(async (targetUserId: string) => {
    const reqSeq = ++hydrationSeqRef.current;
    hydratedUserIdRef.current = null;

    const dataset = await hydrateUserDataset(targetUserId);
    if (reqSeq !== hydrationSeqRef.current) return;

    const latestMeta = getOrInitMetaSnapshot();
    setAccounts(latestMeta.accounts);
    setActiveProfileIdState(dataset.userId);
    setProfile(dataset.profile);
    setMealsByDate(dataset.mealsByDate);
    setPresets(dataset.presets);
    setRecipes(dataset.recipes);
    setWeightLogs(dataset.weightLogs);
    setWaterLogs(dataset.waterLogs);
    setHydrationReminders(dataset.hydrationReminders);
    setOnboardingDone(dataset.onboardingCompleted);

    hydratedUserIdRef.current = dataset.userId;
    isStorageReadyRef.current = true;
  }, []);

  // Hydrate active user dataset from IndexedDB (`x_diet_z_db`) and defer durable storage request
  useEffect(() => {
    void hydrateUserById(initialBoot.activeUserId);
    const storageTimer = window.setTimeout(() => {
      void requestPersistentStorage();
    }, 1500);
    return () => window.clearTimeout(storageTimer);
  }, [hydrateUserById, initialBoot.activeUserId]);

  // Detect midnight / new calendar day rollover cleanly across app load, visibility, focus & intervals
  useEffect(() => {
    const syncTodayRollover = () => {
      const latest = getTodayLocalKey();
      setTodayKey((prevToday) => {
        if (prevToday !== latest) {
          setSelectedDate((prevSel) => (prevSel === prevToday ? latest : prevSel));
          return latest;
        }
        return prevToday;
      });
    };

    const interval = window.setInterval(syncTodayRollover, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncTodayRollover();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncTodayRollover);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncTodayRollover);
    };
  }, []);

  // CRITICAL HYDRATION GUARD: Only write to IndexedDB & synchronous localStorage mirror when storage is ready
  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    saveUserProfileMetaAndIdb(activeProfileId, profile, onboardingComplete);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [profile, onboardingComplete, activeProfileId, mealsByDate, presets, recipes, weightLogs, waterLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserMealsByDate(activeProfileId, mealsByDate);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [mealsByDate, activeProfileId, profile, presets, recipes, weightLogs, waterLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserPresets(activeProfileId, presets);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [presets, activeProfileId, profile, mealsByDate, recipes, weightLogs, waterLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserRecipes(activeProfileId, recipes);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [recipes, activeProfileId, profile, mealsByDate, presets, weightLogs, waterLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserWeightLogs(activeProfileId, weightLogs);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [weightLogs, activeProfileId, profile, mealsByDate, presets, recipes, waterLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserWaterLogs(activeProfileId, waterLogs);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [waterLogs, activeProfileId, profile, mealsByDate, presets, recipes, weightLogs, hydrationReminders]);

  useEffect(() => {
    if (!isStorageReadyRef.current || !activeProfileId) return;
    void saveUserHydrationReminders(activeProfileId, hydrationReminders);
    saveLocalStorageMirrorForUser(activeProfileId, {
      profile,
      mealsByDate,
      presets,
      recipes,
      weightLogs,
      waterLogs,
      hydrationReminders,
    });
  }, [hydrationReminders, activeProfileId, profile, mealsByDate, presets, recipes, weightLogs, waterLogs]);

  const allMeals = useMemo(() => flattenMealsByDate(mealsByDate), [mealsByDate]);
  const todayWaterConsumed = waterLogs[todayKey] !== undefined ? waterLogs[todayKey] : 0;
  const streakStats = useMemo(
    () => calculateLoggingStreak(mealsByDate, todayKey),
    [mealsByDate, todayKey]
  );

  useEffect(() => {
    if (!isStorageReadyRef.current) return;
    setProfile((prev) =>
      prev.streak === streakStats.streak ? prev : { ...prev, streak: streakStats.streak }
    );
  }, [streakStats.streak]);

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
        const notif = new Notification('x Diet z — Time to Hydrate', {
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
    setUserOnboardingStatus(activeProfileId, true, newProfile);
    setAccounts(getOrInitMetaSnapshot().accounts);
    setOnboardingDone(true);

    // Seed initial weight check-in if none exist yet
    if (weightLogs.length === 0 && newProfile.weight > 0) {
      const seededWeights = [{ id: `wt_${Date.now()}`, date: todayKey, weightKg: newProfile.weight }];
      setWeightLogs(seededWeights);
      void saveUserWeightLogs(activeProfileId, seededWeights);
    }
  };

  const handleResetOnboarding = () => {
    navigateToTab('home');
    setUserOnboardingStatus(activeProfileId, false, profile);
    setOnboardingDone(false);
  };

  const clearAllMealLockTimers = useCallback(() => {
    activeLockTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    activeLockTimersRef.current.clear();
    setUndoToast(null);
  }, []);

  useEffect(() => {
    return () => {
      activeLockTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      activeLockTimersRef.current.clear();
    };
  }, []);

  const handleDataRestored = async (restoredActiveId: string) => {
    clearAllMealLockTimers();
    await hydrateUserById(restoredActiveId);
    const freshToday = getTodayDateKey();
    setTodayKey(freshToday);
    setSelectedDate(freshToday);
  };

  const handleSwitchProfile = async (nextProfileId: string) => {
    clearAllMealLockTimers();
    switchActiveUserIdInMeta(nextProfileId);
    await hydrateUserById(nextProfileId);
    const freshToday = getTodayDateKey();
    setTodayKey(freshToday);
    setSelectedDate(freshToday);
  };

  const handleCompleteAddNewProfile = async (newProfile: UserProfile) => {
    clearAllMealLockTimers();
    hydratedUserIdRef.current = null;
    const { account, accounts: nextAccounts } = await createIsolatedUserProfileWithProfile(newProfile);
    setAccounts(nextAccounts);
    await hydrateUserById(account.id);
    const freshToday = getTodayDateKey();
    setTodayKey(freshToday);
    setSelectedDate(freshToday);
    setIsAddingNewProfile(false);
    setCurrentTab('home');
  };

  const handleDeleteProfile = async (profileIdToDelete: string) => {
    clearAllMealLockTimers();
    hydratedUserIdRef.current = null;
    const result = await deleteIsolatedUserProfile(profileIdToDelete);
    if (result.deleted) {
      setAccounts(result.accounts);
      await hydrateUserById(result.nextActiveUserId);
    } else {
      hydratedUserIdRef.current = activeProfileId;
    }
  };

  const handleResetAllData = async () => {
    clearAllMealLockTimers();
    hydratedUserIdRef.current = null;
    overlayStackRef.current = [];
    tabEntryPushedRef.current = false;
    setIsScanOpen(false);
    setQuickTextQuery(null);
    setIsQuickAddOpen(false);
    setIsEditTargetsOpen(false);
    setIsHistoryOpen(false);
    setCurrentTab('home');

    const freshUserId = await resetAllLocalAppData();
    await hydrateUserById(freshUserId);
    const freshToday = getTodayDateKey();
    setTodayKey(freshToday);
    setSelectedDate(freshToday);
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
      isCompleted: mealData.isCompleted === true,
      isLocked: mealData.isCompleted === true,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
    };

    setMealsByDate((prev) => ({
      ...prev,
      [dateKey]: [newMeal, ...(prev[dateKey] || [])],
    }));
  };

  const handleMarkMealComplete = useCallback((id: string, dateKey: string) => {
    const targetList = mealsByDate[dateKey];
    const targetMeal = Array.isArray(targetList) ? targetList.find((m) => m.id === id) : undefined;
    if (!targetMeal || targetMeal.isCompleted === true) {
      return;
    }

    setMealsByDate((prev) => {
      const existing = prev[dateKey];
      if (!Array.isArray(existing)) return prev;
      return {
        ...prev,
        [dateKey]: existing.map((meal) =>
          meal.id === id && meal.isCompleted !== true
            ? { ...meal, isCompleted: true, isLocked: false }
            : meal
        ),
      };
    });

    const existingTimer = activeLockTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }

    const timerId = window.setTimeout(() => {
      activeLockTimersRef.current.delete(id);
      setMealsByDate((prev) => {
        const existing = prev[dateKey];
        if (!Array.isArray(existing)) return prev;
        return {
          ...prev,
          [dateKey]: existing.map((meal) =>
            meal.id === id && meal.isCompleted === true
              ? { ...meal, isLocked: true }
              : meal
          ),
        };
      });
      setUndoToast((curr) => (curr && curr.id === id ? null : curr));
    }, 5000);

    activeLockTimersRef.current.set(id, timerId);
    setUndoToast({
      id,
      dateKey,
      foodName: targetMeal.foodName,
      key: Date.now(),
    });
  }, [mealsByDate]);

  const handleUndoMealComplete = useCallback((id: string, dateKey: string) => {
    const existingTimer = activeLockTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      activeLockTimersRef.current.delete(id);
    }

    setMealsByDate((prev) => {
      const existing = prev[dateKey];
      if (!Array.isArray(existing)) return prev;
      return {
        ...prev,
        [dateKey]: existing.map((meal) =>
          meal.id === id && meal.isCompleted === true && meal.isLocked !== true
            ? { ...meal, isCompleted: false, isLocked: false }
            : meal
        ),
      };
    });

    setUndoToast((curr) => (curr && curr.id === id ? null : curr));
  }, []);

  const handleDeleteMeal = (id: string, dateKey: string) => {
    const existingTimer = activeLockTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      activeLockTimersRef.current.delete(id);
    }
    setUndoToast((curr) => (curr && curr.id === id ? null : curr));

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

  const handleDeleteMealPhotos = (mealIds: string[]) => {
    const idSet = new Set(mealIds);
    if (idSet.size === 0) return;
    setMealsByDate((prev) => {
      const next: MealsByDate = {};
      for (const [dateKey, list] of Object.entries(prev)) {
        next[dateKey] = list.map((meal) => {
          if (!idSet.has(meal.id)) return meal;
          const { thumbnailDataUrl: _thumb, imageUrl: _img, ...rest } = meal;
          return rest;
        });
      }
      return next;
    });
  };

  const handleDeleteMealsByIds = (mealIds: string[]) => {
    const idSet = new Set(mealIds);
    if (idSet.size === 0) return;
    idSet.forEach((mealId) => {
      const existingTimer = activeLockTimersRef.current.get(mealId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        activeLockTimersRef.current.delete(mealId);
      }
    });
    setUndoToast((curr) => (curr && idSet.has(curr.id) ? null : curr));
    setMealsByDate((prev) => {
      const next: MealsByDate = {};
      for (const [dateKey, list] of Object.entries(prev)) {
        const filtered = list.filter((meal) => !idSet.has(meal.id));
        if (filtered.length > 0) {
          next[dateKey] = filtered;
        }
      }
      return next;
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

  const handleOpenQuickTextScan = useCallback(
    (query: string) => {
      setQuickTextQuery(query);
      setIsScanOpen(true);
      pushOverlayHistory('scan');
    },
    [pushOverlayHistory]
  );

  const handleOpenStandardScan = useCallback(() => {
    setQuickTextQuery(null);
    setIsScanOpen(true);
    pushOverlayHistory('scan');
  }, [pushOverlayHistory]);

  const exitToastPill = exitToastVisible ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[80] pointer-events-none px-4 py-2.5 rounded-full text-xs font-medium tracking-tight text-[#CDCBCA] whitespace-nowrap shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
      style={{
        background: 'rgba(14, 14, 17, 0.82)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        border: '1px solid rgba(205, 203, 202, 0.25)',
      }}
    >
      Press back again to exit
    </div>
  ) : null;

  const updateModalNode = latestRelease ? (
    <Suspense fallback={null}>
      <UpdateModal release={latestRelease} onDismiss={() => setLatestRelease(null)} />
    </Suspense>
  ) : null;

  if (!onboardingComplete || isAddingNewProfile) {
    return (
      <>
        <Suspense fallback={<div className="min-h-screen bg-[#080808]" />}>
          <OnboardingScreen
            initialProfile={isAddingNewProfile ? defaultProfile : profile}
            isAddingProfile={isAddingNewProfile}
            onComplete={isAddingNewProfile ? handleCompleteAddNewProfile : handleCompleteOnboarding}
            onCancel={isAddingNewProfile ? () => setIsAddingNewProfile(false) : undefined}
          />
        </Suspense>
        {exitToastPill}
        {updateModalNode}
      </>
    );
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
            streakStats={streakStats}
            presets={presets}
            recipesCount={recipes.length}
            weightLogs={weightLogs}
            waterLogs={waterLogs}
            hydrationReminders={hydrationReminders}
            onDeleteMeal={handleDeleteMeal}
            onMarkMealComplete={handleMarkMealComplete}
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
            onQuickAdd={openQuickAddModal}
            onCreatePreset={openCreatePresetModal}
            onOpenEditTargets={openEditTargetsModal}
            onOpenRecipeBuilder={() => navigateToTab('recipes')}
            onOpenHistory={openHistoryModal}
          />
        )}
        {currentTab === 'analytics' && (
          <Suspense fallback={null}>
            <AnalyticsScreen
              profile={profile}
              meals={allMeals}
              onSelectDate={(dateKey) => {
                setSelectedDate(dateKey);
                navigateToTab('home');
              }}
              onDeleteMealPhotos={handleDeleteMealPhotos}
              onDeleteMeals={handleDeleteMealsByIds}
            />
          </Suspense>
        )}
        {currentTab === 'profile' && (
          <Suspense fallback={null}>
            <ProfileScreen
              profile={profile}
              setProfile={setProfile}
              accounts={accounts}
              activeProfileId={activeProfileId}
              totalMeals={allMeals.length}
              totalPresets={presets.length}
              onSwitchProfile={handleSwitchProfile}
              onStartAddProfile={() => setIsAddingNewProfile(true)}
              onDeleteProfile={handleDeleteProfile}
              onResetOnboarding={handleResetOnboarding}
              onOpenEditTargets={openEditTargetsModal}
              onDataRestored={handleDataRestored}
              onResetAllData={handleResetAllData}
              onOpenUpdateModal={(release) => setLatestRelease(release)}
            />
          </Suspense>
        )}
        {currentTab === 'recipes' && (
          <Suspense fallback={null}>
            <RecipeBuilderScreen
              presets={presets}
              meals={allMeals}
              recipes={recipes}
              targetDate={selectedDate}
              onSaveRecipe={handleSaveRecipe}
              onDeleteRecipe={handleDeleteRecipe}
              onLogMeal={handleSaveMeal}
              onSavePreset={handleSavePreset}
              onBack={() => navigateToTab('home')}
            />
          </Suspense>
        )}
      </main>

      {/* 5-Second Meal Completion Undo Toast above Bottom Navigation Dock */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-2rem)] max-w-sm rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.78)] border border-[#CDCBCA]/25 bg-[#0c0c10]/92 backdrop-blur-2xl"
        >
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-[#CDCBCA] truncate">
              <span className="font-semibold text-white">{undoToast.foodName}</span>{' '}
              <span className="text-[#CDCBCA]/80">marked complete</span>
            </p>
            <button
              type="button"
              onClick={() => handleUndoMealComplete(undoToast.id, undoToast.dateKey)}
              className="shrink-0 px-3 py-1 rounded-full text-xs font-bold tracking-tight bg-[#D41514] hover:bg-[#e11c1b] text-white shadow-[0_0_12px_rgba(212,21,20,0.45)] transition active:scale-[0.96]"
            >
              Undo
            </button>
          </div>
          <div className="h-[3px] w-full bg-white/10 overflow-hidden">
            <div
              key={undoToast.key}
              className="undo-toast-progress h-full w-full bg-[#D41514] shadow-[0_0_8px_rgba(212,21,20,0.8)]"
            />
          </div>
        </div>
      )}

      {/* Double-Back-to-Exit Toast Pill above Bottom Navigation Dock */}
      {exitToastPill}

      {/* Bottom Navigation (strictly untouched) */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={navigateToTab}
        onOpenScan={handleOpenStandardScan}
      />

      {/* Lazy-Loaded Modals (mounted only when active to keep cold-start JS minimal) */}
      {isScanOpen && (
        <Suspense fallback={null}>
          <ScanModal
            isOpen={isScanOpen}
            onClose={() => closeOverlayWithHistorySync('scan')}
            onSaveMeal={handleSaveMeal}
            onSavePreset={handleSavePreset}
            onUseManualMacros={handleSwitchScanToManualMacros}
            initialTextQuery={quickTextQuery}
            targetDate={selectedDate}
          />
        </Suspense>
      )}

      {isQuickAddOpen && (
        <Suspense fallback={null}>
          <QuickAddModal
            isOpen={isQuickAddOpen}
            onClose={() => closeOverlayWithHistorySync('quickAdd')}
            onAddMeal={handleSaveMeal}
            onSavePreset={handleSavePreset}
            targetDate={selectedDate}
            mode={quickAddMode}
            initialEntryMode={quickAddInitialEntryMode}
          />
        </Suspense>
      )}

      {isEditTargetsOpen && (
        <Suspense fallback={null}>
          <EditTargetsModal
            isOpen={isEditTargetsOpen}
            onClose={() => closeOverlayWithHistorySync('editTargets')}
            profile={profile}
            onSaveProfile={(updated) => setProfile(updated)}
          />
        </Suspense>
      )}

      {isHistoryOpen && (
        <Suspense fallback={null}>
          <PastHistoryModal
            isOpen={isHistoryOpen}
            onClose={() => closeOverlayWithHistorySync('history')}
            mealsByDate={mealsByDate}
            waterLogs={waterLogs}
            calorieTarget={profile.calorieTarget}
            selectedDate={selectedDate}
            onSelectDate={(dateKey) => {
              setSelectedDate(dateKey);
              navigateToTab('home');
            }}
            onDeleteMealPhotos={handleDeleteMealPhotos}
            onDeleteMeals={handleDeleteMealsByIds}
          />
        </Suspense>
      )}

      {updateModalNode}
    </div>
  );
}
