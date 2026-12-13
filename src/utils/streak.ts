import { MealsByDate } from '../types';
import { isValidDateKey, shiftDateKey } from './date';

export interface LoggingStreakStats {
  streak: number;
  loggedToday: boolean;
  longestStreak: number;
  totalActiveDays: number;
}

const MAX_STREAK_WALK_DAYS = 3650;

export function hasCompletedMealOnDate(mealsByDate: MealsByDate, dateKey: string): boolean {
  const dayMeals = mealsByDate[dateKey];
  if (!Array.isArray(dayMeals) || dayMeals.length === 0) return false;
  return dayMeals.some((meal) => meal.isCompleted === true);
}

/**
 * Computes consecutive logging days ending today (or carried over from yesterday
 * if today does not yet have a completed meal), plus longest streak and total active days.
 */
export function calculateLoggingStreak(
  mealsByDate: MealsByDate,
  todayKey: string
): LoggingStreakStats {
  const loggedDateSet = new Set<string>();

  for (const [dateKey, list] of Object.entries(mealsByDate)) {
    if (!isValidDateKey(dateKey) || dateKey > todayKey) continue;
    if (Array.isArray(list) && list.some((meal) => meal.isCompleted === true)) {
      loggedDateSet.add(dateKey);
    }
  }

  const loggedToday = loggedDateSet.has(todayKey);
  let streak = 0;
  let cursor = loggedToday ? todayKey : shiftDateKey(todayKey, -1);

  for (let i = 0; i < MAX_STREAK_WALK_DAYS; i++) {
    if (!loggedDateSet.has(cursor)) break;
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  const sortedDates = Array.from(loggedDateSet).sort((a, b) => a.localeCompare(b));
  let longestStreak = 0;
  let running = 0;
  let prevDate: string | null = null;

  for (const dateKey of sortedDates) {
    if (prevDate && shiftDateKey(prevDate, 1) === dateKey) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevDate = dateKey;
  }

  return {
    streak,
    loggedToday,
    longestStreak,
    totalActiveDays: sortedDates.length,
  };
}
