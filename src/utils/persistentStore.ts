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
import { secureGetItemSync, secureSetItemSync } from './appShield';

export const X_DIET_Z_DB_NAME = 'x_diet_z_db';
export const X_DIET_Z_DB_VERSION = 1;
export const X_DIET_Z_STORE_NAME = 'user_data';
export const X_DIET_Z_META_KEY = 'x_diet_z_meta_v1';
export const GEMINI_API_KEY_STORAGE_KEY = 'x_diet_z_gemini_api_key';

// Legacy v1/v2 keys & DB preserved solely for seamless 1-time migration & old backup imports
const LEGACY_IDB_NAME = 'diet_paglu_durable_db';
const LEGACY_IDB_STORE = 'kv_store';
const LEGACY_PROFILE_KEY = 'cal_ai_user_profile';
const LEGACY_MEALS_KEY = 'cal_ai_meal_logs';
const LEGACY_PRESETS_KEY = 'cal_ai_meal_presets';
const LEGACY_WEIGHT_LOGS_KEY = 'cal_ai_weight_logs';
const LEGACY_ONBOARDING_KEY = 'cal_ai_onboarding_complete';
const LEGACY_LAST_BACKUP_KEY = 'diet_paglu_last_backup';
const LEGACY_WATER_LOGS_KEY = 'diet_paglu_water_logs';
const LEGACY_HYDRATION_REMINDERS_KEY = 'diet_paglu_hydration_reminders';
const LEGACY_RECIPES_KEY = 'diet_paglu_recipes';
const LEGACY_PROFILES_REGISTRY_KEY = 'diet_paglu_profiles_registry';
const LEGACY_ACTIVE_PROFILE_ID_KEY = 'diet_paglu_active_profile_id';

export const defaultProfile: UserProfile = {
  name: '',
  age: 0,
  gender: 'male',
  height: 0,
  weight: 0,
  targetWeight: 0,
  goal: 'lose',
  dietaryPreference: '',
  activityLevel: 'moderate',
  calorieTarget: 0,
  proteinTarget: 0,
  carbTarget: 0,
  fatTarget: 0,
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

export interface DailyTargetsSnapshot {
  calorieTarget: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  waterTarget: number;
}

export interface UserMetaRecord {
  userProfile: UserProfile;
  dailyTargets: DailyTargetsSnapshot;
  onboardingCompleted: boolean;
  lastBackupAt?: string | null;
}

export interface XDietZMetaV1 {
  version: 1;
  activeUserId: string;
  accounts: LocalUserAccount[];
  users: Record<string, UserMetaRecord>;
}

export interface HydratedUserDataset {
  userId: string;
  profile: UserProfile;
  mealsByDate: MealsByDate;
  presets: SavedMealPreset[];
  recipes: SavedRecipe[];
  weightLogs: WeightEntry[];
  waterLogs: Record<string, number>;
  hydrationReminders: HydrationReminderSettings;
  onboardingCompleted: boolean;
  lastBackupAt: string | null;
}

export interface XDietZBackupV3 {
  app: 'x Diet z';
  version: 3;
  exportedAt: string;
  activeUserId: string;
  meta: XDietZMetaV1;
  userData: Record<string, {
    mealsByDate: MealsByDate;
    presets: SavedMealPreset[];
    recipes: SavedRecipe[];
    weightLogs: WeightEntry[];
    waterLogs: Record<string, number>;
    hydrationReminders: HydrationReminderSettings;
  }>;
}

export interface LegacyDietPagluBackup {
  app: 'x Diet z' | 'Diet Paglu';
  version: number;
  exportedAt: string;
  activeProfileId?: string;
  data: Record<string, unknown>;
}

export type AnyValidBackup =
  | { kind: 'v3'; backup: XDietZBackupV3; entryCount: number }
  | { kind: 'legacy'; backup: LegacyDietPagluBackup; entryCount: number };

// ---------- Helpers ----------

export function generateUserUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function hasValidUserProfileMetrics(profile: Partial<UserProfile> | null | undefined): boolean {
  if (!profile || typeof profile !== 'object') return false;
  return (
    typeof profile.name === 'string' &&
    profile.name.trim().length > 0 &&
    Number(profile.age) > 0 &&
    Number(profile.height) > 0 &&
    Number(profile.weight) > 0 &&
    Number(profile.calorieTarget) > 0
  );
}

export function extractTargets(profile: UserProfile): DailyTargetsSnapshot {
  return {
    calorieTarget: Number(profile.calorieTarget) || 0,
    proteinTarget: Number(profile.proteinTarget) || 0,
    carbTarget: Number(profile.carbTarget) || 0,
    fatTarget: Number(profile.fatTarget) || 0,
    waterTarget: Number(profile.waterTarget) || 3000,
  };
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function groupMealsByDate(meals: MealItem[]): MealsByDate {
  const grouped: MealsByDate = {};
  const fallbackDate = getTodayDateKey();
  for (const meal of meals) {
    if (!meal || typeof meal !== 'object') continue;
    const dateKey =
      typeof meal.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(meal.date)
        ? meal.date
        : fallbackDate;
    const isCompleted = meal.isCompleted === true;
    const normalizedMeal: MealItem = {
      ...meal,
      date: dateKey,
      isCompleted,
      isLocked: isCompleted,
    };
    if (!grouped[dateKey]) {
      grouped[dateKey] = [];
    }
    grouped[dateKey].push(normalizedMeal);
  }
  return grouped;
}

export function normalizeMealsByDate(raw: MealsByDate | undefined | null): MealsByDate {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const normalized: MealsByDate = {};
  for (const [dateKey, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    normalized[dateKey] = list
      .filter((m): m is MealItem => Boolean(m && typeof m === 'object'))
      .map((m) => {
        const isCompleted = m.isCompleted === true;
        return {
          ...m,
          date: typeof m.date === 'string' && m.date ? m.date : dateKey,
          isCompleted,
          isLocked: isCompleted,
        };
      });
  }
  return normalized;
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

// ---------- IndexedDB Core (`x_diet_z_db`, store: `user_data`) ----------

function openMainDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(X_DIET_Z_DB_NAME, X_DIET_Z_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(X_DIET_Z_STORE_NAME)) {
          db.createObjectStore(X_DIET_Z_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openMainDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readonly');
      const req = tx.objectStore(X_DIET_Z_STORE_NAME).get(key);
      let result: T | undefined;
      req.onsuccess = () => {
        result = req.result as T | undefined;
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = () => {
        db.close();
        resolve(undefined);
      };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openMainDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readwrite');
      tx.objectStore(X_DIET_Z_STORE_NAME).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbDeleteKey(key: string): Promise<void> {
  const db = await openMainDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readwrite');
      tx.objectStore(X_DIET_Z_STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbGetAllEntries(): Promise<Record<string, unknown>> {
  const db = await openMainDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readonly');
      const store = tx.objectStore(X_DIET_Z_STORE_NAME);
      const out: Record<string, unknown> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string') {
            out[cursor.key] = cursor.value;
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(out);
      };
      tx.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}

async function idbDeleteKeysWithPrefix(prefix: string): Promise<void> {
  const db = await openMainDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readwrite');
      const store = tx.objectStore(X_DIET_Z_STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openMainDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(X_DIET_Z_STORE_NAME, 'readwrite');
      tx.objectStore(X_DIET_Z_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function readLegacyIndexedDbKvStore(): Promise<Record<string, string>> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return {};
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(LEGACY_IDB_NAME);
      request.onerror = () => resolve({});
      request.onblocked = () => resolve({});
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LEGACY_IDB_STORE)) {
          db.close();
          resolve({});
          return;
        }
        try {
          const tx = db.transaction(LEGACY_IDB_STORE, 'readonly');
          const store = tx.objectStore(LEGACY_IDB_STORE);
          const out: Record<string, string> = {};
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (cursor) {
              if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
                out[cursor.key] = cursor.value;
              }
              cursor.continue();
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
          tx.onerror = () => {
            db.close();
            resolve({});
          };
        } catch {
          db.close();
          resolve({});
        }
      };
    } catch {
      resolve({});
    }
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

// ---------- Gemini API Key Redundant Storage (localStorage + IndexedDB) ----------

function unwrapStoredApiKey(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        trimmed = parsed.trim();
      }
    } catch {
      // Keep trimmed string
    }
  }
  return trimmed;
}

export function getGeminiApiKeySync(): string {
  if (typeof window === 'undefined') return '';
  try {
    return unwrapStoredApiKey(window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY));
  } catch {
    return '';
  }
}

export async function saveGeminiApiKey(rawKey: string): Promise<string> {
  const trimmed = unwrapStoredApiKey(rawKey);
  if (typeof window !== 'undefined') {
    try {
      if (trimmed) {
        window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Error saving Gemini API key to localStorage', err);
    }
  }
  if (trimmed) {
    await idbPut(GEMINI_API_KEY_STORAGE_KEY, trimmed);
  } else {
    await idbDeleteKey(GEMINI_API_KEY_STORAGE_KEY);
  }
  return trimmed;
}

export async function getGeminiApiKey(): Promise<string> {
  const syncKey = getGeminiApiKeySync();
  if (syncKey) {
    void idbPut(GEMINI_API_KEY_STORAGE_KEY, syncKey);
    return syncKey;
  }
  try {
    const idbKey = unwrapStoredApiKey(await idbGet<string>(GEMINI_API_KEY_STORAGE_KEY));
    if (idbKey) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, idbKey);
        } catch {
          // Ignore quota errors
        }
      }
      return idbKey;
    }
  } catch {
    // Ignore IDB read failure
  }
  return '';
}

// ---------- Synchronous Meta Boot State (`x_diet_z_meta_v1`) ----------

function idKey(userId: string, field: string): string {
  return `${userId}:${field}`;
}

export function writeMetaToLocalStorage(meta: XDietZMetaV1): void {
  if (typeof window === 'undefined') return;
  try {
    secureSetItemSync(X_DIET_Z_META_KEY, JSON.stringify(meta));
  } catch (err) {
    console.error('Error writing x_diet_z_meta_v1', err);
  }
}

function readLegacyMetaSnapshot(): XDietZMetaV1 | null {
  if (typeof window === 'undefined') return null;
  try {
    const legacyReg = safeParseJson<LocalUserAccount[]>(
      window.localStorage.getItem(LEGACY_PROFILES_REGISTRY_KEY)
    );
    const legacyActiveId = window.localStorage.getItem(LEGACY_ACTIVE_PROFILE_ID_KEY);
    const hasCalAiLegacy = Boolean(
      window.localStorage.getItem(LEGACY_PROFILE_KEY) ||
        window.localStorage.getItem(LEGACY_MEALS_KEY) ||
        window.localStorage.getItem(LEGACY_ONBOARDING_KEY)
    );

    if (!legacyReg && !legacyActiveId && !hasCalAiLegacy) {
      return null;
    }

    const accounts: LocalUserAccount[] =
      Array.isArray(legacyReg) && legacyReg.length > 0
        ? legacyReg.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string')
        : [
            {
              id: 'default',
              name: 'Default User',
              createdAt: new Date().toISOString(),
            },
          ];

    const users: Record<string, UserMetaRecord> = {};
    for (const acc of accounts) {
      const scopedProfileKey = `diet_paglu_${acc.id}_profile`;
      const scopedOnboardingKey = `diet_paglu_${acc.id}_onboarding_complete`;
      const scopedBackupKey = `diet_paglu_${acc.id}_last_backup`;

      const rawProf =
        safeParseJson<Partial<UserProfile>>(window.localStorage.getItem(scopedProfileKey)) ||
        (acc.id === 'default'
          ? safeParseJson<Partial<UserProfile>>(window.localStorage.getItem(LEGACY_PROFILE_KEY))
          : null);

      const mergedProfile: UserProfile = {
        ...defaultProfile,
        ...(rawProf || {}),
      };

      const rawOnboard =
        window.localStorage.getItem(scopedOnboardingKey) ??
        (acc.id === 'default' ? window.localStorage.getItem(LEGACY_ONBOARDING_KEY) : null);
      const onboardingCompleted =
        rawOnboard === 'true' && hasValidUserProfileMetrics(mergedProfile);

      const lastBackupAt =
        window.localStorage.getItem(scopedBackupKey) ??
        (acc.id === 'default' ? window.localStorage.getItem(LEGACY_LAST_BACKUP_KEY) : null);

      users[acc.id] = {
        userProfile: mergedProfile,
        dailyTargets: extractTargets(mergedProfile),
        onboardingCompleted,
        lastBackupAt,
      };
    }

    const activeUserId =
      legacyActiveId && accounts.some((a) => a.id === legacyActiveId)
        ? legacyActiveId
        : accounts[0].id;

    return {
      version: 1,
      activeUserId,
      accounts,
      users,
    };
  } catch {
    return null;
  }
}

export function getOrInitMetaSnapshot(): XDietZMetaV1 {
  if (typeof window !== 'undefined') {
    const existing = safeParseJson<XDietZMetaV1>(secureGetItemSync(X_DIET_Z_META_KEY));
    if (
      existing &&
      typeof existing === 'object' &&
      Array.isArray(existing.accounts) &&
      existing.accounts.length > 0 &&
      existing.users &&
      typeof existing.users === 'object'
    ) {
      const validActiveId =
        existing.activeUserId && existing.users[existing.activeUserId]
          ? existing.activeUserId
          : existing.accounts[0].id;
      if (validActiveId !== existing.activeUserId) {
        const patched = { ...existing, activeUserId: validActiveId };
        writeMetaToLocalStorage(patched);
        return patched;
      }
      return existing;
    }

    const migrated = readLegacyMetaSnapshot();
    if (migrated) {
      writeMetaToLocalStorage(migrated);
      return migrated;
    }
  }

  // Brand new setup: generate UUID for activeUserId without pre-filling body metrics
  const initialUserId = generateUserUuid();
  const initialMeta: XDietZMetaV1 = {
    version: 1,
    activeUserId: initialUserId,
    accounts: [
      {
        id: initialUserId,
        name: 'Primary User',
        createdAt: new Date().toISOString(),
      },
    ],
    users: {
      [initialUserId]: {
        userProfile: { ...defaultProfile },
        dailyTargets: extractTargets(defaultProfile),
        onboardingCompleted: false,
        lastBackupAt: null,
      },
    },
  };
  writeMetaToLocalStorage(initialMeta);
  return initialMeta;
}

export function getBootStateForActiveUser(): {
  meta: XDietZMetaV1;
  activeUserId: string;
  accounts: LocalUserAccount[];
  profile: UserProfile;
  onboardingComplete: boolean;
  lastBackupAt: string | null;
} {
  const meta = getOrInitMetaSnapshot();
  const activeUserId = meta.activeUserId;
  const userRec = meta.users[activeUserId] || {
    userProfile: { ...defaultProfile },
    dailyTargets: extractTargets(defaultProfile),
    onboardingCompleted: false,
    lastBackupAt: null,
  };
  const profile: UserProfile = {
    ...defaultProfile,
    ...(userRec.userProfile || {}),
    ...(userRec.dailyTargets || {}),
  };
  const onboardingComplete =
    userRec.onboardingCompleted === true && hasValidUserProfileMetrics(profile);

  return {
    meta,
    activeUserId,
    accounts: meta.accounts,
    profile,
    onboardingComplete,
    lastBackupAt: userRec.lastBackupAt ?? null,
  };
}

export function getLocalStorageMirrorForUser(userId: string): {
  profile: UserProfile | null;
  mealsByDate: MealsByDate;
  presets: SavedMealPreset[];
  recipes: SavedRecipe[];
  weightLogs: WeightEntry[];
  waterLogs: Record<string, number>;
  hydrationReminders: HydrationReminderSettings;
} {
  if (typeof window === 'undefined') {
    return {
      profile: null,
      mealsByDate: {},
      presets: [],
      recipes: [],
      weightLogs: [],
      waterLogs: {},
      hydrationReminders: { ...defaultHydrationReminders },
    };
  }
  try {
    const raw = window.localStorage.getItem(`x_diet_z_data_${userId}`);
    if (!raw) return {
      profile: null,
      mealsByDate: {},
      presets: [],
      recipes: [],
      weightLogs: [],
      waterLogs: {},
      hydrationReminders: { ...defaultHydrationReminders },
    };
    const parsed = JSON.parse(raw);
    return {
      profile: parsed.profile || null,
      mealsByDate: normalizeMealsByDate(parsed.mealsByDate),
      presets: Array.isArray(parsed.presets) ? parsed.presets : [],
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
      weightLogs: Array.isArray(parsed.weightLogs) ? parsed.weightLogs : [],
      waterLogs: parsed.waterLogs && typeof parsed.waterLogs === 'object' ? parsed.waterLogs : {},
      hydrationReminders: parsed.hydrationReminders
        ? { ...defaultHydrationReminders, ...parsed.hydrationReminders }
        : { ...defaultHydrationReminders },
    };
  } catch {
    return {
      profile: null,
      mealsByDate: {},
      presets: [],
      recipes: [],
      weightLogs: [],
      waterLogs: {},
      hydrationReminders: { ...defaultHydrationReminders },
    };
  }
}

export function saveLocalStorageMirrorForUser(
  userId: string,
  data: {
    profile: UserProfile;
    mealsByDate: MealsByDate;
    presets: SavedMealPreset[];
    recipes: SavedRecipe[];
    weightLogs: WeightEntry[];
    waterLogs: Record<string, number>;
    hydrationReminders: HydrationReminderSettings;
  }
): void {
  if (typeof window === 'undefined') return;
  try {
    let payloadStr = JSON.stringify(data);
    if (payloadStr.length > 1.5 * 1024 * 1024) {
      const slimMeals: MealsByDate = {};
      for (const [date, list] of Object.entries(data.mealsByDate)) {
        slimMeals[date] = list.map((m) => {
          const { thumbnailDataUrl, ...rest } = m;
          return rest;
        });
      }
      const slimPresets = data.presets.map((p) => {
        const { thumbnailDataUrl, ...rest } = p;
        return rest;
      });
      payloadStr = JSON.stringify({ ...data, mealsByDate: slimMeals, presets: slimPresets });
    }
    window.localStorage.setItem(`x_diet_z_data_${userId}`, payloadStr);
  } catch {
    // Ignore QuotaExceededError
  }
}

export function recoverLegacyOrGuestDataIfNeeded(targetUserId: string): void {
  if (typeof window === 'undefined') return;
  const currentMirror = getLocalStorageMirrorForUser(targetUserId);
  const hasData =
    Object.keys(currentMirror.mealsByDate).length > 0 ||
    currentMirror.presets.length > 0 ||
    (currentMirror.profile && hasValidUserProfileMetrics(currentMirror.profile));

  if (hasData) return;

  const guestMirror = getLocalStorageMirrorForUser('guest_local');
  if (Object.keys(guestMirror.mealsByDate).length > 0 || guestMirror.presets.length > 0) {
    saveLocalStorageMirrorForUser(targetUserId, {
      ...guestMirror,
      profile: guestMirror.profile || defaultProfile,
    });
    return;
  }

  const defaultMirror = getLocalStorageMirrorForUser('default');
  if (Object.keys(defaultMirror.mealsByDate).length > 0 || defaultMirror.presets.length > 0) {
    saveLocalStorageMirrorForUser(targetUserId, {
      ...defaultMirror,
      profile: defaultMirror.profile || defaultProfile,
    });
  }
}

// ---------- Legacy LocalStorage & IDB -> `x_diet_z_db` 1-time migration ----------

function parseScopedMapFromRecord(
  source: Record<string, string>,
  userId: string
): {
  mealsByDate?: MealsByDate;
  presets?: SavedMealPreset[];
  recipes?: SavedRecipe[];
  weightLogs?: WeightEntry[];
  waterLogs?: Record<string, number>;
  hydrationReminders?: HydrationReminderSettings;
  profile?: UserProfile;
  lastBackup?: string;
} {
  const prefix = `diet_paglu_${userId}_`;
  const readJson = <T>(scopedSuffix: string, legacyKey?: string): T | undefined => {
    const raw =
      source[`${prefix}${scopedSuffix}`] ??
      (userId === 'default' && legacyKey ? source[legacyKey] : undefined);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  };

  let mealsByDate = readJson<MealsByDate>('meals_by_date');
  if (!mealsByDate && userId === 'default') {
    const legacyMeals = readJson<MealItem[]>('__unused__', LEGACY_MEALS_KEY);
    if (Array.isArray(legacyMeals)) {
      mealsByDate = groupMealsByDate(legacyMeals);
    }
  }

  return {
    mealsByDate: mealsByDate && typeof mealsByDate === 'object' ? mealsByDate : undefined,
    presets: readJson<SavedMealPreset[]>('presets', LEGACY_PRESETS_KEY),
    recipes: readJson<SavedRecipe[]>('recipes', LEGACY_RECIPES_KEY),
    weightLogs: readJson<WeightEntry[]>('weight_logs', LEGACY_WEIGHT_LOGS_KEY),
    waterLogs: readJson<Record<string, number>>('water_logs', LEGACY_WATER_LOGS_KEY),
    hydrationReminders: readJson<HydrationReminderSettings>(
      'hydration_reminders',
      LEGACY_HYDRATION_REMINDERS_KEY
    ),
    profile: readJson<UserProfile>('profile', LEGACY_PROFILE_KEY),
    lastBackup:
      source[`${prefix}last_backup`] ??
      (userId === 'default' ? source[LEGACY_LAST_BACKUP_KEY] : undefined),
  };
}

let legacyIdbMigrated = false;

async function migrateLegacyStorageToXDietZDbIfNeeded(meta: XDietZMetaV1): Promise<boolean> {
  if (legacyIdbMigrated) return false;
  legacyIdbMigrated = true;

  try {
    const existingEntries = await idbGetAllEntries();
    if (Object.keys(existingEntries).length > 0) {
      return false;
    }

    const mergedLegacySource: Record<string, string> = {};
    const legacyIdbData = await readLegacyIndexedDbKvStore();
    for (const [k, v] of Object.entries(legacyIdbData)) {
      if (typeof v === 'string') mergedLegacySource[k] = v;
    }
    if (typeof window !== 'undefined') {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key || (!key.startsWith('diet_paglu_') && !key.startsWith('cal_ai_'))) continue;
        const val = window.localStorage.getItem(key);
        if (val !== null) mergedLegacySource[key] = val;
      }
    }

    if (Object.keys(mergedLegacySource).length === 0) {
      return false;
    }

    let wroteAny = false;
    for (const acc of meta.accounts) {
      const parsed = parseScopedMapFromRecord(mergedLegacySource, acc.id);
      if (parsed.mealsByDate) {
        await idbPut(idKey(acc.id, 'mealsByDate'), parsed.mealsByDate);
        wroteAny = true;
      }
      if (Array.isArray(parsed.presets)) {
        await idbPut(idKey(acc.id, 'presets'), parsed.presets);
        wroteAny = true;
      }
      if (Array.isArray(parsed.recipes)) {
        await idbPut(idKey(acc.id, 'recipes'), parsed.recipes);
        wroteAny = true;
      }
      if (Array.isArray(parsed.weightLogs)) {
        await idbPut(idKey(acc.id, 'weightLogs'), parsed.weightLogs);
        wroteAny = true;
      }
      if (parsed.waterLogs) {
        await idbPut(idKey(acc.id, 'waterLogs'), parsed.waterLogs);
        wroteAny = true;
      }
      if (parsed.hydrationReminders) {
        await idbPut(idKey(acc.id, 'hydrationReminders'), parsed.hydrationReminders);
        wroteAny = true;
      }
      if (parsed.profile) {
        await idbPut(idKey(acc.id, 'profile'), parsed.profile);
      }
      if (parsed.lastBackup) {
        await idbPut(idKey(acc.id, 'lastBackup'), parsed.lastBackup);
      }
    }

    // Prune heavy legacy meals/presets/recipes from localStorage so 5MB quota is never hit
    if (typeof window !== 'undefined' && wroteAny) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (key.startsWith('diet_paglu_') || key.startsWith('cal_ai_'))) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    }

    return wroteAny;
  } catch (err) {
    console.error('Error migrating legacy data to x_diet_z_db', err);
    return false;
  }
}

// ---------- Async Hydration from IndexedDB (`x_diet_z_db`) ----------

export async function hydrateUserDataset(userId: string): Promise<HydratedUserDataset> {
  recoverLegacyOrGuestDataIfNeeded(userId);
  const meta = getOrInitMetaSnapshot();
  await migrateLegacyStorageToXDietZDbIfNeeded(meta);

  const mirror = getLocalStorageMirrorForUser(userId);
  const metaRec = meta.users[userId];
  const baseProfile: UserProfile = {
    ...defaultProfile,
    ...(metaRec?.userProfile || {}),
    ...(metaRec?.dailyTargets || {}),
    ...(mirror.profile || {}),
  };

  const [
    idbProfile,
    idbMeals,
    idbPresets,
    idbRecipes,
    idbWeights,
    idbWater,
    idbReminders,
    lastBackupAt,
  ] = await Promise.all([
    idbGet<UserProfile>(idKey(userId, 'profile')),
    idbGet<MealsByDate>(idKey(userId, 'mealsByDate')),
    idbGet<SavedMealPreset[]>(idKey(userId, 'presets')),
    idbGet<SavedRecipe[]>(idKey(userId, 'recipes')),
    idbGet<WeightEntry[]>(idKey(userId, 'weightLogs')),
    idbGet<Record<string, number>>(idKey(userId, 'waterLogs')),
    idbGet<HydrationReminderSettings>(idKey(userId, 'hydrationReminders')),
    idbGet<string | null>(idKey(userId, 'lastBackup')),
  ]);

  const resolvedProfile: UserProfile = hasValidUserProfileMetrics(baseProfile)
    ? baseProfile
    : {
        ...defaultProfile,
        ...(idbProfile || mirror.profile || {}),
      };

  const resolvedMeals =
    idbMeals && Object.keys(idbMeals).length > 0
      ? normalizeMealsByDate(idbMeals)
      : mirror.mealsByDate;

  const resolvedPresets =
    Array.isArray(idbPresets) && idbPresets.length > 0
      ? idbPresets
      : mirror.presets;

  const resolvedRecipes =
    Array.isArray(idbRecipes) && idbRecipes.length > 0
      ? idbRecipes
      : mirror.recipes;

  const resolvedWeights =
    Array.isArray(idbWeights) && idbWeights.length > 0
      ? idbWeights
      : mirror.weightLogs;

  const resolvedWater =
    idbWater && Object.keys(idbWater).length > 0
      ? idbWater
      : mirror.waterLogs;

  const resolvedReminders =
    idbReminders && typeof idbReminders === 'object'
      ? { ...defaultHydrationReminders, ...idbReminders }
      : mirror.hydrationReminders;

  const resolvedOnboarding =
    (metaRec?.onboardingCompleted === true || hasValidUserProfileMetrics(idbProfile) || hasValidUserProfileMetrics(mirror.profile)) &&
    hasValidUserProfileMetrics(resolvedProfile);

  saveLocalStorageMirrorForUser(userId, {
    profile: resolvedProfile,
    mealsByDate: resolvedMeals,
    presets: resolvedPresets,
    recipes: resolvedRecipes,
    weightLogs: resolvedWeights,
    waterLogs: resolvedWater,
    hydrationReminders: resolvedReminders,
  });

  return {
    userId,
    profile: resolvedProfile,
    mealsByDate: resolvedMeals,
    presets: resolvedPresets,
    recipes: resolvedRecipes,
    weightLogs: resolvedWeights,
    waterLogs: resolvedWater,
    hydrationReminders: resolvedReminders,
    onboardingCompleted: resolvedOnboarding,
    lastBackupAt: lastBackupAt ?? metaRec?.lastBackupAt ?? null,
  };
}

// ---------- Post-Hydration Persistence Writers ----------

export function saveUserProfileMetaAndIdb(
  userId: string,
  profile: UserProfile,
  onboardingCompleted?: boolean
): void {
  const meta = getOrInitMetaSnapshot();
  const prevRec = meta.users[userId];
  const nextOnboarding =
    onboardingCompleted !== undefined
      ? onboardingCompleted
      : prevRec?.onboardingCompleted ?? hasValidUserProfileMetrics(profile);

  const nextMeta: XDietZMetaV1 = {
    ...meta,
    users: {
      ...meta.users,
      [userId]: {
        userProfile: profile,
        dailyTargets: extractTargets(profile),
        onboardingCompleted: nextOnboarding,
        lastBackupAt: prevRec?.lastBackupAt ?? null,
      },
    },
  };
  writeMetaToLocalStorage(nextMeta);
  void idbPut(idKey(userId, 'profile'), profile);
}

export function setUserOnboardingStatus(userId: string, completed: boolean, profile?: UserProfile): void {
  const meta = getOrInitMetaSnapshot();
  const prevRec = meta.users[userId];
  const nextProfile = profile ?? prevRec?.userProfile ?? { ...defaultProfile };
  let nextAccounts = meta.accounts;

  // Sync account label with user's entered name after onboarding
  if (completed && nextProfile.name?.trim()) {
    nextAccounts = meta.accounts.map((acc) =>
      acc.id === userId ? { ...acc, name: nextProfile.name.trim() } : acc
    );
  }

  const nextMeta: XDietZMetaV1 = {
    ...meta,
    accounts: nextAccounts,
    users: {
      ...meta.users,
      [userId]: {
        userProfile: nextProfile,
        dailyTargets: extractTargets(nextProfile),
        onboardingCompleted: completed,
        lastBackupAt: prevRec?.lastBackupAt ?? null,
      },
    },
  };
  writeMetaToLocalStorage(nextMeta);
  void idbPut(idKey(userId, 'profile'), nextProfile);
}

export async function saveUserMealsByDate(userId: string, mealsByDate: MealsByDate): Promise<void> {
  await idbPut(idKey(userId, 'mealsByDate'), mealsByDate);
}

export async function saveUserPresets(userId: string, presets: SavedMealPreset[]): Promise<void> {
  await idbPut(idKey(userId, 'presets'), presets);
}

export async function saveUserRecipes(userId: string, recipes: SavedRecipe[]): Promise<void> {
  await idbPut(idKey(userId, 'recipes'), recipes);
}

export async function saveUserWeightLogs(userId: string, entries: WeightEntry[]): Promise<void> {
  await idbPut(idKey(userId, 'weightLogs'), entries);
}

export async function saveUserWaterLogs(userId: string, logs: Record<string, number>): Promise<void> {
  await idbPut(idKey(userId, 'waterLogs'), logs);
}

export async function saveUserHydrationReminders(
  userId: string,
  settings: HydrationReminderSettings
): Promise<void> {
  await idbPut(idKey(userId, 'hydrationReminders'), settings);
}

export function getLastBackupTimestampForUser(userId: string): string | null {
  const meta = getOrInitMetaSnapshot();
  return meta.users[userId]?.lastBackupAt ?? null;
}

function saveLastBackupTimestampForUser(userId: string, isoTimestamp: string): void {
  const meta = getOrInitMetaSnapshot();
  const prevRec = meta.users[userId];
  if (!prevRec) return;
  writeMetaToLocalStorage({
    ...meta,
    users: {
      ...meta.users,
      [userId]: {
        ...prevRec,
        lastBackupAt: isoTimestamp,
      },
    },
  });
  void idbPut(idKey(userId, 'lastBackup'), isoTimestamp);
}

// ---------- Per-User Account Isolation Management ----------

export function switchActiveUserIdInMeta(userId: string): LocalUserAccount[] {
  const meta = getOrInitMetaSnapshot();
  if (!meta.accounts.some((acc) => acc.id === userId)) {
    return meta.accounts;
  }
  writeMetaToLocalStorage({
    ...meta,
    activeUserId: userId,
  });
  return meta.accounts;
}

export async function createIsolatedUserProfile(name: string): Promise<{
  account: LocalUserAccount;
  accounts: LocalUserAccount[];
}> {
  const trimmedName = name.trim() || 'New User';
  const meta = getOrInitMetaSnapshot();
  const newUserId = generateUserUuid();

  const newAccount: LocalUserAccount = {
    id: newUserId,
    name: trimmedName,
    createdAt: new Date().toISOString(),
  };

  const initialUserProfile: UserProfile = {
    ...defaultProfile,
    name: trimmedName,
    age: 25,
    gender: 'male',
    height: 170,
    weight: 70,
    targetWeight: 68,
    calorieTarget: 2000,
    proteinTarget: 135,
    carbTarget: 205,
    fatTarget: 68,
    waterTarget: 3000,
    waterConsumed: 0,
    streak: 0,
  };

  const nextAccounts = [...meta.accounts, newAccount];
  const nextMeta: XDietZMetaV1 = {
    ...meta,
    activeUserId: newUserId,
    accounts: nextAccounts,
    users: {
      ...meta.users,
      [newUserId]: {
        userProfile: initialUserProfile,
        dailyTargets: extractTargets(initialUserProfile),
        onboardingCompleted: true,
        lastBackupAt: null,
      },
    },
  };
  writeMetaToLocalStorage(nextMeta);

  await Promise.all([
    idbPut(idKey(newUserId, 'profile'), initialUserProfile),
    idbPut(idKey(newUserId, 'mealsByDate'), {}),
    idbPut(idKey(newUserId, 'presets'), []),
    idbPut(idKey(newUserId, 'recipes'), []),
    idbPut(idKey(newUserId, 'weightLogs'), []),
    idbPut(idKey(newUserId, 'waterLogs'), {}),
    idbPut(idKey(newUserId, 'hydrationReminders'), defaultHydrationReminders),
  ]);

  return { account: newAccount, accounts: nextAccounts };
}

export async function createIsolatedUserProfileWithProfile(
  newProfile: UserProfile
): Promise<{
  account: LocalUserAccount;
  accounts: LocalUserAccount[];
}> {
  const trimmedName = newProfile.name.trim() || 'New User';
  const meta = getOrInitMetaSnapshot();
  const newUserId = generateUserUuid();

  const newAccount: LocalUserAccount = {
    id: newUserId,
    name: trimmedName,
    createdAt: new Date().toISOString(),
  };

  const normalizedProfile: UserProfile = {
    ...defaultProfile,
    ...newProfile,
    name: trimmedName,
  };

  const nextAccounts = [...meta.accounts, newAccount];
  const nextMeta: XDietZMetaV1 = {
    ...meta,
    activeUserId: newUserId,
    accounts: nextAccounts,
    users: {
      ...meta.users,
      [newUserId]: {
        userProfile: normalizedProfile,
        dailyTargets: extractTargets(normalizedProfile),
        onboardingCompleted: true,
        lastBackupAt: null,
      },
    },
  };
  writeMetaToLocalStorage(nextMeta);

  const initialWeights: WeightEntry[] =
    normalizedProfile.weight > 0
      ? [{ id: `wt_${Date.now()}`, date: getTodayDateKey(), weightKg: normalizedProfile.weight }]
      : [];

  saveLocalStorageMirrorForUser(newUserId, {
    profile: normalizedProfile,
    mealsByDate: {},
    presets: [],
    recipes: [],
    weightLogs: initialWeights,
    waterLogs: {},
    hydrationReminders: { ...defaultHydrationReminders },
  });

  await Promise.all([
    idbPut(idKey(newUserId, 'profile'), normalizedProfile),
    idbPut(idKey(newUserId, 'mealsByDate'), {}),
    idbPut(idKey(newUserId, 'presets'), []),
    idbPut(idKey(newUserId, 'recipes'), []),
    idbPut(idKey(newUserId, 'weightLogs'), initialWeights),
    idbPut(idKey(newUserId, 'waterLogs'), {}),
    idbPut(idKey(newUserId, 'hydrationReminders'), defaultHydrationReminders),
  ]);

  return { account: newAccount, accounts: nextAccounts };
}

export async function deleteIsolatedUserProfile(
  userIdToDelete: string
): Promise<{ deleted: boolean; nextActiveUserId: string; accounts: LocalUserAccount[] }> {
  const meta = getOrInitMetaSnapshot();
  if (meta.accounts.length <= 1 || !meta.accounts.some((a) => a.id === userIdToDelete)) {
    return {
      deleted: false,
      nextActiveUserId: meta.activeUserId,
      accounts: meta.accounts,
    };
  }

  const nextAccounts = meta.accounts.filter((a) => a.id !== userIdToDelete);
  const nextUsers = { ...meta.users };
  delete nextUsers[userIdToDelete];

  const nextActiveUserId =
    meta.activeUserId === userIdToDelete ? nextAccounts[0].id : meta.activeUserId;

  writeMetaToLocalStorage({
    ...meta,
    activeUserId: nextActiveUserId,
    accounts: nextAccounts,
    users: nextUsers,
  });

  await idbDeleteKeysWithPrefix(`${userIdToDelete}:`);

  return {
    deleted: true,
    nextActiveUserId,
    accounts: nextAccounts,
  };
}

// ---------- Full JSON Backup Export, Validation & Restore ----------

export async function createFullBackupPayload(): Promise<{
  payload: XDietZBackupV3;
  filename: string;
  exportedAt: string;
}> {
  const meta = getOrInitMetaSnapshot();
  await migrateLegacyStorageToXDietZDbIfNeeded(meta);

  const exportedAt = new Date().toISOString();
  saveLastBackupTimestampForUser(meta.activeUserId, exportedAt);
  const updatedMeta = getOrInitMetaSnapshot();

  const userData: XDietZBackupV3['userData'] = {};
  for (const acc of updatedMeta.accounts) {
    const dataset = await hydrateUserDataset(acc.id);
    userData[acc.id] = {
      mealsByDate: dataset.mealsByDate,
      presets: dataset.presets,
      recipes: dataset.recipes,
      weightLogs: dataset.weightLogs,
      waterLogs: dataset.waterLogs,
      hydrationReminders: dataset.hydrationReminders,
    };
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');

  return {
    payload: {
      app: 'x Diet z',
      version: 3,
      exportedAt,
      activeUserId: updatedMeta.activeUserId,
      meta: updatedMeta,
      userData,
    },
    filename: `x-diet-z-backup-${yyyy}-${mm}-${dd}.json`,
    exportedAt,
  };
}

function isLegacyKey(key: string): boolean {
  return key.startsWith('cal_ai_') || key.startsWith('diet_paglu_');
}

export function parseAndValidateBackupFile(
  rawText: string
): { valid: true; parsedBackup: AnyValidBackup; entryCount: number } | { valid: false; error: string } {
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

  // v3 hybrid backup format
  if (
    record.version === 3 &&
    record.meta &&
    typeof record.meta === 'object' &&
    record.userData &&
    typeof record.userData === 'object'
  ) {
    const meta = record.meta as XDietZMetaV1;
    const userData = record.userData as XDietZBackupV3['userData'];
    if (!Array.isArray(meta.accounts) || meta.accounts.length === 0 || !meta.users) {
      return { valid: false, error: 'Backup profile metadata is invalid or empty.' };
    }

    let itemCount = meta.accounts.length;
    for (const acc of meta.accounts) {
      const ud = userData[acc.id];
      if (!ud || typeof ud !== 'object') continue;
      if (ud.mealsByDate && typeof ud.mealsByDate === 'object') {
        itemCount += flattenMealsByDate(ud.mealsByDate).length;
      }
      if (Array.isArray(ud.presets)) {
        itemCount += ud.presets.length;
      }
    }

    const exportedAt =
      typeof record.exportedAt === 'string' && !Number.isNaN(Date.parse(record.exportedAt))
        ? record.exportedAt
        : new Date().toISOString();

    const backupV3: XDietZBackupV3 = {
      app: 'x Diet z',
      version: 3,
      exportedAt,
      activeUserId:
        typeof record.activeUserId === 'string' && meta.users[record.activeUserId]
          ? record.activeUserId
          : meta.accounts[0].id,
      meta,
      userData,
    };

    return {
      valid: true,
      entryCount: itemCount,
      parsedBackup: { kind: 'v3', backup: backupV3, entryCount: itemCount },
    };
  }

  // Legacy v1/v2 backup format fallback
  if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
    return { valid: false, error: 'Backup file is missing valid backup data.' };
  }

  const rawData = record.data as Record<string, unknown>;
  const validData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (isLegacyKey(key)) {
      validData[key] = value;
    }
  }

  const entryCount = Object.keys(validData).length;
  if (entryCount === 0) {
    return { valid: false, error: 'Backup file contains no recognizable x Diet z data entries.' };
  }

  const exportedAt =
    typeof record.exportedAt === 'string' && !Number.isNaN(Date.parse(record.exportedAt))
      ? record.exportedAt
      : new Date().toISOString();

  const legacyBackup: LegacyDietPagluBackup = {
    app: record.app === 'Diet Paglu' ? 'Diet Paglu' : 'x Diet z',
    version: typeof record.version === 'number' ? record.version : 1,
    exportedAt,
    activeProfileId: typeof record.activeProfileId === 'string' ? record.activeProfileId : undefined,
    data: validData,
  };

  return {
    valid: true,
    entryCount,
    parsedBackup: { kind: 'legacy', backup: legacyBackup, entryCount },
  };
}

export async function applyUniversalBackup(validBackup: AnyValidBackup): Promise<string> {
  await idbClearAll();

  if (validBackup.kind === 'v3') {
    const { backup } = validBackup;
    writeMetaToLocalStorage(backup.meta);
    for (const acc of backup.meta.accounts) {
      const userRec = backup.meta.users[acc.id];
      const ud = backup.userData[acc.id];
      if (userRec?.userProfile) {
        await idbPut(idKey(acc.id, 'profile'), userRec.userProfile);
      }
      if (ud) {
        await Promise.all([
          idbPut(idKey(acc.id, 'mealsByDate'), normalizeMealsByDate(ud.mealsByDate)),
          idbPut(idKey(acc.id, 'presets'), Array.isArray(ud.presets) ? ud.presets : []),
          idbPut(idKey(acc.id, 'recipes'), Array.isArray(ud.recipes) ? ud.recipes : []),
          idbPut(idKey(acc.id, 'weightLogs'), Array.isArray(ud.weightLogs) ? ud.weightLogs : []),
          idbPut(idKey(acc.id, 'waterLogs'), ud.waterLogs || {}),
          idbPut(
            idKey(acc.id, 'hydrationReminders'),
            ud.hydrationReminders || defaultHydrationReminders
          ),
        ]);
      }
    }
    return backup.meta.activeUserId;
  }

  // Restore legacy v1/v2 backup into clean x_diet_z_meta_v1 + x_diet_z_db
  const { backup } = validBackup;
  const serializedMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(backup.data)) {
    serializedMap[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }

  const registry = safeParseJson<LocalUserAccount[]>(
    serializedMap[LEGACY_PROFILES_REGISTRY_KEY] ?? null
  );
  const accounts: LocalUserAccount[] =
    Array.isArray(registry) && registry.length > 0
      ? registry
      : [{ id: 'default', name: 'Default User', createdAt: new Date().toISOString() }];

  const users: Record<string, UserMetaRecord> = {};
  for (const acc of accounts) {
    const parsed = parseScopedMapFromRecord(serializedMap, acc.id);
    const mergedProfile: UserProfile = {
      ...defaultProfile,
      ...(parsed.profile || {}),
    };
    const onboardingKey = serializedMap[`diet_paglu_${acc.id}_onboarding_complete`] ??
      (acc.id === 'default' ? serializedMap[LEGACY_ONBOARDING_KEY] : undefined);
    const onboardingCompleted =
      onboardingKey === 'true' && hasValidUserProfileMetrics(mergedProfile);

    users[acc.id] = {
      userProfile: mergedProfile,
      dailyTargets: extractTargets(mergedProfile),
      onboardingCompleted,
      lastBackupAt: parsed.lastBackup ?? null,
    };

    await Promise.all([
      idbPut(idKey(acc.id, 'profile'), mergedProfile),
      idbPut(idKey(acc.id, 'mealsByDate'), parsed.mealsByDate || {}),
      idbPut(idKey(acc.id, 'presets'), parsed.presets || []),
      idbPut(idKey(acc.id, 'recipes'), parsed.recipes || []),
      idbPut(idKey(acc.id, 'weightLogs'), parsed.weightLogs || []),
      idbPut(idKey(acc.id, 'waterLogs'), parsed.waterLogs || {}),
      idbPut(
        idKey(acc.id, 'hydrationReminders'),
        parsed.hydrationReminders || defaultHydrationReminders
      ),
    ]);
  }

  const candidateActive =
    serializedMap[LEGACY_ACTIVE_PROFILE_ID_KEY] || backup.activeProfileId || accounts[0].id;
  const activeUserId = users[candidateActive] ? candidateActive : accounts[0].id;

  writeMetaToLocalStorage({
    version: 1,
    activeUserId,
    accounts,
    users,
  });

  return activeUserId;
}

// ---------- Reset All Local Data (2-Step Confirmed Wipe) ----------

export async function resetAllLocalAppData(): Promise<string> {
  await idbClearAll();

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(X_DIET_Z_META_KEY);
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      window.localStorage.removeItem('x_diet_z_accounts_v1');
      window.localStorage.removeItem('x_diet_z_session_v1');
      window.localStorage.removeItem('x_diet_z_lockout_v1');
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (isLegacyKey(key) || key.startsWith('x_diet_z_data_'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch (err) {
      console.error('Error clearing localStorage during reset', err);
    }

    // Also clear legacy IDB database if present
    try {
      window.indexedDB?.deleteDatabase?.(LEGACY_IDB_NAME);
    } catch {
      // Ignore deleteDatabase restriction
    }
  }

  legacyIdbMigrated = true;
  const freshMeta = getOrInitMetaSnapshot();
  return freshMeta.activeUserId;
}
