import {
  UserProfile,
  MealItem,
  MealsByDate,
  SavedMealPreset,
  WeightEntry,
  HydrationReminderSettings,
  SavedRecipe,
  LocalUserAccount,
} from '../types';
import { getTodayDateKey } from './date';
import {
  idbGetAllItems,
  idbPutItem,
  idbRemoveItem,
  idbReplaceAllDietPagluItems,
} from './indexedDbMirror';

// Legacy v1 keys (preserved for seamless migration & backward-compatible backup restore)
const LEGACY_PROFILE_KEY = 'cal_ai_user_profile';
const LEGACY_MEALS_KEY = 'cal_ai_meal_logs';
const LEGACY_PRESETS_KEY = 'cal_ai_meal_presets';
const LEGACY_WEIGHT_LOGS_KEY = 'cal_ai_weight_logs';
const LEGACY_ONBOARDING_KEY = 'cal_ai_onboarding_complete';
const LEGACY_LAST_BACKUP_KEY = 'diet_paglu_last_backup';
const LEGACY_WATER_LOGS_KEY = 'diet_paglu_water_logs';
const LEGACY_HYDRATION_REMINDERS_KEY = 'diet_paglu_hydration_reminders';
const LEGACY_RECIPES_KEY = 'diet_paglu_recipes';

// Multi-user local account registry keys
export const DEFAULT_PROFILE_ID = 'default';
const PROFILES_REGISTRY_KEY = 'diet_paglu_profiles_registry';
const ACTIVE_PROFILE_ID_KEY = 'diet_paglu_active_profile_id';

export const defaultProfile: UserProfile = {
  name: 'Alex Johnson',
  age: 28,
  gender: 'male',
  height: 178,
  weight: 75,
  targetWeight: 70,
  goal: 'lose',
  dietaryPreference: 'Balanced',
  activityLevel: 'moderate',
  calorieTarget: 2100,
  proteinTarget: 140,
  carbTarget: 210,
  fatTarget: 70,
  waterTarget: 3000,
  waterConsumed: 0,
  streak: 0,
};

export const defaultHydrationReminders: HydrationReminderSettings = {
  enabled: false,
  intervalMinutes: 60,
  startHour: 8,
  endHour: 22,
  browserNotifications: false,
  soundCue: false,
  lastTriggeredAt: null,
  snoozedUntil: null,
};

export interface DietPagluBackup {
  app: 'x Diet z' | 'Diet Paglu';
  version: number;
  exportedAt: string;
  activeProfileId?: string;
  data: Record<string, unknown>;
}

function sanitizeProfileId(rawId: string): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || DEFAULT_PROFILE_ID;
}

function getScopedKeys(profileId: string) {
  const safeId = sanitizeProfileId(profileId);
  const prefix = `diet_paglu_${safeId}_`;
  return {
    profile: `${prefix}profile`,
    mealsByDate: `${prefix}meals_by_date`,
    presets: `${prefix}presets`,
    recipes: `${prefix}recipes`,
    weightLogs: `${prefix}weight_logs`,
    waterLogs: `${prefix}water_logs`,
    hydrationReminders: `${prefix}hydration_reminders`,
    onboardingComplete: `${prefix}onboarding_complete`,
    lastBackup: `${prefix}last_backup`,
  };
}

function setItemDurable(key: string, serialized: string): void {
  try {
    localStorage.setItem(key, serialized);
  } catch (e) {
    console.error(`Error writing localStorage key "${key}"`, e);
  }
  void idbPutItem(key, serialized);
}

function removeItemDurable(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    console.error(`Error removing localStorage key "${key}"`, e);
  }
  void idbRemoveItem(key);
}

export function groupMealsByDate(meals: MealItem[]): MealsByDate {
  const grouped: MealsByDate = {};
  const fallbackDate = getTodayDateKey();
  for (const meal of meals) {
    if (!meal || typeof meal !== 'object') continue;
    const dateKey = typeof meal.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(meal.date)
      ? meal.date
      : fallbackDate;
    const normalizedMeal: MealItem = { ...meal, date: dateKey };
    if (!grouped[dateKey]) {
      grouped[dateKey] = [];
    }
    grouped[dateKey].push(normalizedMeal);
  }
  return grouped;
}

export function flattenMealsByDate(mealsByDate: MealsByDate): MealItem[] {
  const all: MealItem[] = [];
  for (const dateKey of Object.keys(mealsByDate)) {
    const dayList = mealsByDate[dateKey];
    if (Array.isArray(dayList)) {
      all.push(...dayList);
    }
  }
  return all.sort((a, b) => {
    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.timestamp || '').localeCompare(a.timestamp || '');
  });
}

let legacyMigrationChecked = false;

/**
 * Migrates any existing single-user legacy keys (`cal_ai_*` or unscoped `diet_paglu_*`)
 * into the `default` profile's scoped `diet_paglu_default_*` keys without data loss.
 */
export function migrateLegacyDataToDefaultProfileIfNeeded(force = false): void {
  if (legacyMigrationChecked && !force) return;
  legacyMigrationChecked = true;

  try {
    const defaultKeys = getScopedKeys(DEFAULT_PROFILE_ID);

    // Ensure registry exists
    const existingRegistryRaw = localStorage.getItem(PROFILES_REGISTRY_KEY);
    if (!existingRegistryRaw) {
      const initialAccount: LocalUserAccount = {
        id: DEFAULT_PROFILE_ID,
        name: 'Default User',
        createdAt: new Date().toISOString(),
      };
      setItemDurable(PROFILES_REGISTRY_KEY, JSON.stringify([initialAccount]));
    }

    // Ensure active profile ID exists
    if (!localStorage.getItem(ACTIVE_PROFILE_ID_KEY)) {
      setItemDurable(ACTIVE_PROFILE_ID_KEY, DEFAULT_PROFILE_ID);
    }

    // Migrate Profile
    if (!localStorage.getItem(defaultKeys.profile)) {
      const legacyProfile = localStorage.getItem(LEGACY_PROFILE_KEY);
      if (legacyProfile) {
        setItemDurable(defaultKeys.profile, legacyProfile);
      }
    }

    // Migrate Meals -> MealsByDate
    if (!localStorage.getItem(defaultKeys.mealsByDate)) {
      const legacyMealsRaw = localStorage.getItem(LEGACY_MEALS_KEY);
      if (legacyMealsRaw) {
        try {
          const parsed = JSON.parse(legacyMealsRaw);
          if (Array.isArray(parsed)) {
            const grouped = groupMealsByDate(parsed as MealItem[]);
            setItemDurable(defaultKeys.mealsByDate, JSON.stringify(grouped));
          }
        } catch {
          // Ignore malformed legacy meals
        }
      }
    }

    // Migrate direct 1:1 keys
    const directPairs: Array<[string, string]> = [
      [LEGACY_PRESETS_KEY, defaultKeys.presets],
      [LEGACY_WEIGHT_LOGS_KEY, defaultKeys.weightLogs],
      [LEGACY_ONBOARDING_KEY, defaultKeys.onboardingComplete],
      [LEGACY_WATER_LOGS_KEY, defaultKeys.waterLogs],
      [LEGACY_HYDRATION_REMINDERS_KEY, defaultKeys.hydrationReminders],
      [LEGACY_RECIPES_KEY, defaultKeys.recipes],
      [LEGACY_LAST_BACKUP_KEY, defaultKeys.lastBackup],
    ];

    for (const [legacyKey, scopedKey] of directPairs) {
      if (!localStorage.getItem(scopedKey)) {
        const legacyVal = localStorage.getItem(legacyKey);
        if (legacyVal !== null) {
          setItemDurable(scopedKey, legacyVal);
        }
      }
    }
  } catch (e) {
    console.error('Error migrating legacy storage data', e);
  }
}

export function getLocalUserAccounts(): LocalUserAccount[] {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const raw = localStorage.getItem(PROFILES_REGISTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (item): item is LocalUserAccount =>
            Boolean(item && typeof item.id === 'string' && typeof item.name === 'string')
        );
      }
    }
  } catch (e) {
    console.error('Error reading local user accounts', e);
  }
  const fallback: LocalUserAccount[] = [
    { id: DEFAULT_PROFILE_ID, name: 'Default User', createdAt: new Date().toISOString() },
  ];
  setItemDurable(PROFILES_REGISTRY_KEY, JSON.stringify(fallback));
  return fallback;
}

export function getActiveProfileId(): string {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const stored = localStorage.getItem(ACTIVE_PROFILE_ID_KEY);
    const accounts = getLocalUserAccounts();
    if (stored && accounts.some((acc) => acc.id === stored)) {
      return stored;
    }
  } catch (e) {
    console.error('Error reading active profile id', e);
  }
  return DEFAULT_PROFILE_ID;
}

export function setActiveProfileId(profileId: string): void {
  const safeId = sanitizeProfileId(profileId);
  setItemDurable(ACTIVE_PROFILE_ID_KEY, safeId);
}

export function createLocalUserAccount(name: string): LocalUserAccount {
  const trimmedName = name.trim() || 'User 2';
  const accounts = getLocalUserAccounts();

  let baseSlug = sanitizeProfileId(trimmedName);
  if (baseSlug === DEFAULT_PROFILE_ID) {
    baseSlug = 'user_2';
  }
  let candidateId = baseSlug;
  let counter = 2;
  while (accounts.some((a) => a.id === candidateId)) {
    candidateId = `${baseSlug}_${counter}`;
    counter += 1;
  }

  const newAccount: LocalUserAccount = {
    id: candidateId,
    name: trimmedName,
    createdAt: new Date().toISOString(),
  };

  const nextAccounts = [...accounts, newAccount];
  setItemDurable(PROFILES_REGISTRY_KEY, JSON.stringify(nextAccounts));

  // Initialize clean scoped storage for the new user profile
  const keys = getScopedKeys(candidateId);
  const initialUserProfile: UserProfile = {
    ...defaultProfile,
    name: trimmedName,
    waterConsumed: 0,
    streak: 0,
  };
  setItemDurable(keys.profile, JSON.stringify(initialUserProfile));
  setItemDurable(keys.mealsByDate, JSON.stringify({}));
  setItemDurable(keys.presets, JSON.stringify([]));
  setItemDurable(keys.recipes, JSON.stringify([]));
  setItemDurable(keys.weightLogs, JSON.stringify([]));
  setItemDurable(keys.waterLogs, JSON.stringify({}));
  setItemDurable(keys.hydrationReminders, JSON.stringify(defaultHydrationReminders));
  setItemDurable(keys.onboardingComplete, 'true');

  return newAccount;
}

export function deleteLocalUserAccount(profileId: string): boolean {
  const safeId = sanitizeProfileId(profileId);
  if (safeId === DEFAULT_PROFILE_ID) return false;

  const accounts = getLocalUserAccounts();
  if (!accounts.some((a) => a.id === safeId)) return false;

  const nextAccounts = accounts.filter((a) => a.id !== safeId);
  setItemDurable(PROFILES_REGISTRY_KEY, JSON.stringify(nextAccounts));

  const keys = getScopedKeys(safeId);
  Object.values(keys).forEach((key) => removeItemDurable(key));

  if (getActiveProfileId() === safeId) {
    setActiveProfileId(DEFAULT_PROFILE_ID);
  }
  return true;
}

// ---------- Profile-scoped synchronous getters & durable setters ----------

export function getStoredProfile(profileId = getActiveProfileId()): UserProfile {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).profile);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...defaultProfile, ...parsed };
      }
    }
  } catch (e) {
    console.error('Error reading profile', e);
  }
  return defaultProfile;
}

export function saveStoredProfile(profile: UserProfile, profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).profile, JSON.stringify(profile));
}

export function getStoredMealsByDate(profileId = getActiveProfileId()): MealsByDate {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).mealsByDate);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const cleaned: MealsByDate = {};
        for (const [dateKey, list] of Object.entries(parsed as Record<string, unknown>)) {
          if (Array.isArray(list)) {
            cleaned[dateKey] = list as MealItem[];
          }
        }
        return cleaned;
      }
      if (Array.isArray(parsed)) {
        return groupMealsByDate(parsed as MealItem[]);
      }
    }
  } catch (e) {
    console.error('Error reading mealsByDate', e);
  }
  return {};
}

export function saveStoredMealsByDate(mealsByDate: MealsByDate, profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).mealsByDate, JSON.stringify(mealsByDate));
}

export function getStoredMeals(profileId = getActiveProfileId()): MealItem[] {
  return flattenMealsByDate(getStoredMealsByDate(profileId));
}

export function saveStoredMeals(meals: MealItem[], profileId = getActiveProfileId()): void {
  saveStoredMealsByDate(groupMealsByDate(meals), profileId);
}

export function getStoredPresets(profileId = getActiveProfileId()): SavedMealPreset[] {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).presets);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed as SavedMealPreset[];
    }
  } catch (e) {
    console.error('Error reading presets', e);
  }
  return [];
}

export function saveStoredPresets(presets: SavedMealPreset[], profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).presets, JSON.stringify(presets));
}

export function getStoredWeightLogs(profileId = getActiveProfileId()): WeightEntry[] {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).weightLogs);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed as WeightEntry[];
    }
  } catch (e) {
    console.error('Error reading weight logs', e);
  }
  return [];
}

export function saveStoredWeightLogs(entries: WeightEntry[], profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).weightLogs, JSON.stringify(entries));
}

export function getStoredHydrationReminders(profileId = getActiveProfileId()): HydrationReminderSettings {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const raw = localStorage.getItem(getScopedKeys(profileId).hydrationReminders);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          ...defaultHydrationReminders,
          ...parsed,
        };
      }
    }
  } catch (e) {
    console.error('Error reading hydration reminders', e);
  }
  return defaultHydrationReminders;
}

export function saveStoredHydrationReminders(
  settings: HydrationReminderSettings,
  profileId = getActiveProfileId()
): void {
  setItemDurable(getScopedKeys(profileId).hydrationReminders, JSON.stringify(settings));
}

export function getStoredWaterLogs(profileId = getActiveProfileId()): Record<string, number> {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).waterLogs);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, number>;
      }
    }
  } catch (e) {
    console.error('Error reading water logs', e);
  }
  return {};
}

export function saveStoredWaterLogs(logs: Record<string, number>, profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).waterLogs, JSON.stringify(logs));
}

export function getStoredRecipes(profileId = getActiveProfileId()): SavedRecipe[] {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    const data = localStorage.getItem(getScopedKeys(profileId).recipes);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed as SavedRecipe[];
    }
  } catch (e) {
    console.error('Error reading recipes', e);
  }
  return [];
}

export function saveStoredRecipes(recipes: SavedRecipe[], profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).recipes, JSON.stringify(recipes));
}

export function getIsOnboardingComplete(profileId = getActiveProfileId()): boolean {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    return localStorage.getItem(getScopedKeys(profileId).onboardingComplete) === 'true';
  } catch {
    return false;
  }
}

export function setOnboardingComplete(complete: boolean, profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).onboardingComplete, complete ? 'true' : 'false');
}

export function getLastBackupTimestamp(profileId = getActiveProfileId()): string | null {
  migrateLegacyDataToDefaultProfileIfNeeded();
  try {
    return localStorage.getItem(getScopedKeys(profileId).lastBackup);
  } catch {
    return null;
  }
}

export function saveLastBackupTimestamp(isoTimestamp: string, profileId = getActiveProfileId()): void {
  setItemDurable(getScopedKeys(profileId).lastBackup, isoTimestamp);
}

// ---------- IndexedDB Synchronization & Self-Healing ----------

function isDietPagluKey(key: string): boolean {
  return key.startsWith('cal_ai_') || key.startsWith('diet_paglu_');
}

export function collectDietPagluLocalStorageSnapshot(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !isDietPagluKey(key)) continue;
      const val = localStorage.getItem(key);
      if (val !== null) {
        snapshot[key] = val;
      }
    }
  } catch (e) {
    console.error('Error snapshotting localStorage', e);
  }
  return snapshot;
}

/**
 * Syncs all current Diet Paglu localStorage keys to IndexedDB, and if localStorage
 * lost any keys that exist in IndexedDB (e.g., after browser storage eviction),
 * recovers them back into localStorage and returns true.
 */
export async function hydrateMissingLocalStorageFromIndexedDB(): Promise<boolean> {
  try {
    const idbItems = await idbGetAllItems();
    let recovered = false;

    for (const [key, val] of Object.entries(idbItems)) {
      if (!isDietPagluKey(key) || typeof val !== 'string') continue;
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, val);
        recovered = true;
      }
    }

    if (recovered) {
      migrateLegacyDataToDefaultProfileIfNeeded(true);
    }

    // Mirror any localStorage entries back to IndexedDB
    const snapshot = collectDietPagluLocalStorageSnapshot();
    if (Object.keys(snapshot).length > 0) {
      await idbReplaceAllDietPagluItems(snapshot);
    }

    return recovered;
  } catch (e) {
    console.error('Error hydrating from IndexedDB', e);
    return false;
  }
}

// ---------- JSON Backup Export & Restore ----------

export function createDietPagluBackupPayload(): {
  payload: DietPagluBackup;
  filename: string;
  exportedAt: string;
} {
  migrateLegacyDataToDefaultProfileIfNeeded();
  const activeProfileId = getActiveProfileId();
  const exportedAt = new Date().toISOString();
  saveLastBackupTimestamp(exportedAt, activeProfileId);

  const data: Record<string, unknown> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !isDietPagluKey(key)) continue;
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      try {
        data[key] = JSON.parse(raw);
      } catch {
        data[key] = raw;
      }
    }
  } catch (e) {
    console.error('Error collecting localStorage backup data', e);
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');

  return {
    payload: {
      app: 'x Diet z',
      version: 2,
      exportedAt,
      activeProfileId,
      data,
    },
    filename: `x-diet-z-backup-${yyyy}-${mm}-${dd}.json`,
    exportedAt,
  };
}

function parseMaybeJson(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

export function parseAndValidateBackup(
  rawText: string
): { valid: true; backup: DietPagluBackup; entryCount: number } | { valid: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'The selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, error: 'Invalid backup structure. Expected an x Diet z backup object.' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.app !== 'x Diet z' && record.app !== 'Diet Paglu') {
    return { valid: false, error: 'This JSON file is not a valid x Diet z backup.' };
  }

  if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
    return { valid: false, error: 'Backup file is missing a valid "data" object.' };
  }

  const rawData = record.data as Record<string, unknown>;
  const validData: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rawData)) {
    if (isDietPagluKey(key)) {
      validData[key] = value;
    }
  }

  const entryCount = Object.keys(validData).length;
  if (entryCount === 0) {
    return { valid: false, error: 'Backup file contains no recognizable x Diet z data entries.' };
  }

  // Validate legacy or scoped profile objects
  for (const [key, val] of Object.entries(validData)) {
    if (key === LEGACY_PROFILE_KEY || (key.startsWith('diet_paglu_') && key.endsWith('_profile'))) {
      const profileVal = parseMaybeJson(val);
      if (!profileVal || typeof profileVal !== 'object' || Array.isArray(profileVal)) {
        return { valid: false, error: 'Backup profile data is corrupted.' };
      }
    }

    if (
      key === LEGACY_MEALS_KEY ||
      key === LEGACY_PRESETS_KEY ||
      key === LEGACY_WEIGHT_LOGS_KEY ||
      key === LEGACY_RECIPES_KEY ||
      key === PROFILES_REGISTRY_KEY ||
      (key.startsWith('diet_paglu_') &&
        (key.endsWith('_presets') || key.endsWith('_recipes') || key.endsWith('_weight_logs')))
    ) {
      const arrVal = parseMaybeJson(val);
      if (!Array.isArray(arrVal)) {
        return { valid: false, error: 'Backup meal, recipe, profile, or log list data is corrupted.' };
      }
    }

    if (key.startsWith('diet_paglu_') && key.endsWith('_meals_by_date')) {
      const mapVal = parseMaybeJson(val);
      if (!mapVal || typeof mapVal !== 'object' || Array.isArray(mapVal)) {
        return { valid: false, error: 'Backup date-wise meal history (mealsByDate) is corrupted.' };
      }
      for (const dayMeals of Object.values(mapVal as Record<string, unknown>)) {
        if (!Array.isArray(dayMeals)) {
          return { valid: false, error: 'Backup date-wise meal entries are corrupted.' };
        }
      }
    }
  }

  const exportedAt =
    typeof record.exportedAt === 'string' && !Number.isNaN(Date.parse(record.exportedAt))
      ? record.exportedAt
      : new Date().toISOString();

  return {
    valid: true,
    entryCount,
    backup: {
      app: record.app === 'Diet Paglu' ? 'Diet Paglu' : 'x Diet z',
      version: typeof record.version === 'number' ? record.version : 1,
      exportedAt,
      activeProfileId:
        typeof record.activeProfileId === 'string' ? sanitizeProfileId(record.activeProfileId) : undefined,
      data: validData,
    },
  };
}

export function applyDietPagluBackup(backup: DietPagluBackup): void {
  const keysToClear: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isDietPagluKey(key)) {
      keysToClear.push(key);
    }
  }
  keysToClear.forEach((key) => localStorage.removeItem(key));

  for (const [key, value] of Object.entries(backup.data)) {
    if (!isDietPagluKey(key)) continue;
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, serialized);
  }

  if (backup.activeProfileId && !localStorage.getItem(ACTIVE_PROFILE_ID_KEY)) {
    localStorage.setItem(ACTIVE_PROFILE_ID_KEY, backup.activeProfileId);
  }

  // Ensure legacy v1 backups get cleanly migrated into diet_paglu_default_*
  migrateLegacyDataToDefaultProfileIfNeeded(true);

  // Mirror the full restored snapshot into IndexedDB
  void idbReplaceAllDietPagluItems(collectDietPagluLocalStorageSnapshot());
}
