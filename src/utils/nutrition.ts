import { IngredientItem, MealItem, UserProfile } from '../types';

/**
 * Round to 1 decimal place to store exact float macros without drift.
 */
export function round1(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10) / 10;
}

/**
 * Strict Atwater formula: calories = Math.round(protein * 4 + carbs * 4 + fats * 9)
 */
export function calculateAtwaterCalories(protein: number, carbs: number, fats: number): number {
  const p = Number(protein) || 0;
  const c = Number(carbs) || 0;
  const f = Number(fats) || 0;
  return Math.max(0, Math.round(p * 4 + c * 4 + f * 9));
}

/**
 * Normalize an ingredient returned from AI or edited by user, computing
 * per-gram densities and enforcing exact Atwater calories.
 */
export function buildIngredientItem(raw: {
  id?: string;
  name: string;
  quantity?: number;
  unit?: string;
  weightGrams: number;
  protein: number;
  carbs: number;
  fats: number;
}): IngredientItem {
  const weightGrams = Math.max(0, round1(raw.weightGrams || 0));
  const quantity = Math.max(0, round1(raw.quantity ?? 1));
  const unit = (raw.unit || 'g').trim() || 'g';

  const protein = round1(raw.protein);
  const carbs = round1(raw.carbs);
  const fats = round1(raw.fats);
  const calories = calculateAtwaterCalories(protein, carbs, fats);

  const safeWeight = weightGrams > 0 ? weightGrams : 1;
  const safeQuantity = quantity > 0 ? quantity : 1;

  return {
    id: raw.id || Math.random().toString(36).substring(2, 10),
    name: raw.name,
    quantity,
    unit,
    weightGrams,
    protein,
    carbs,
    fats,
    calories,
    proteinPerGram: (Number(raw.protein) || 0) / safeWeight,
    carbsPerGram: (Number(raw.carbs) || 0) / safeWeight,
    fatsPerGram: (Number(raw.fats) || 0) / safeWeight,
    gramsPerUnit: weightGrams / safeQuantity,
  };
}

/**
 * Scale an ingredient by a new weight in grams.
 */
export function scaleIngredientByWeight(item: IngredientItem, newWeightGrams: number): IngredientItem {
  const clampedWeight = Math.max(0, round1(newWeightGrams));
  const protein = round1(item.proteinPerGram * clampedWeight);
  const carbs = round1(item.carbsPerGram * clampedWeight);
  const fats = round1(item.fatsPerGram * clampedWeight);
  const calories = calculateAtwaterCalories(protein, carbs, fats);
  const quantity = item.gramsPerUnit > 0 ? round1(clampedWeight / item.gramsPerUnit) : item.quantity;

  return {
    ...item,
    weightGrams: clampedWeight,
    quantity,
    protein,
    carbs,
    fats,
    calories,
  };
}

/**
 * Scale an ingredient by a new quantity (e.g., 1 -> 2 rotis).
 */
export function scaleIngredientByQuantity(item: IngredientItem, newQuantity: number): IngredientItem {
  const clampedQty = Math.max(0, round1(newQuantity));
  const newWeight = round1(item.gramsPerUnit * clampedQty);
  const protein = round1(item.proteinPerGram * newWeight);
  const carbs = round1(item.carbsPerGram * newWeight);
  const fats = round1(item.fatsPerGram * newWeight);
  const calories = calculateAtwaterCalories(protein, carbs, fats);

  return {
    ...item,
    quantity: clampedQty,
    weightGrams: newWeight,
    protein,
    carbs,
    fats,
    calories,
  };
}

/**
 * Sum exact float macros across ingredients and enforce Atwater calories.
 */
export function summarizeIngredients(items: IngredientItem[]) {
  const rawWeight = items.reduce((sum, i) => sum + (Number(i.weightGrams) || 0), 0);
  const rawProtein = items.reduce((sum, i) => sum + (Number(i.protein) || 0), 0);
  const rawCarbs = items.reduce((sum, i) => sum + (Number(i.carbs) || 0), 0);
  const rawFats = items.reduce((sum, i) => sum + (Number(i.fats) || 0), 0);

  const weightGrams = round1(rawWeight);
  const protein = round1(rawProtein);
  const carbs = round1(rawCarbs);
  const fats = round1(rawFats);
  const calories = calculateAtwaterCalories(protein, carbs, fats);

  return {
    weightGrams,
    protein,
    carbs,
    fats,
    calories,
  };
}

/**
 * Sum exact float macros across logged meals for a day and enforce Atwater calories.
 */
export function summarizeMeals(meals: MealItem[]) {
  const rawProtein = meals.reduce((sum, m) => sum + (Number(m.protein) || 0), 0);
  const rawCarbs = meals.reduce((sum, m) => sum + (Number(m.carbs) || 0), 0);
  const rawFats = meals.reduce((sum, m) => sum + (Number(m.fats) || 0), 0);

  const protein = round1(rawProtein);
  const carbs = round1(rawCarbs);
  const fats = round1(rawFats);
  const calories = calculateAtwaterCalories(rawProtein, rawCarbs, rawFats);

  return {
    protein,
    carbs,
    fats,
    calories,
  };
}

export interface TargetCalculationInput {
  age: number;
  gender: 'male' | 'female' | 'other';
  heightCm: number;
  weightKg: number;
  activityLevel: UserProfile['activityLevel'];
  goal: UserProfile['goal'];
  proteinPerKg?: number; // 1.8 - 2.0 g/kg
}

export interface TargetCalculationResult {
  bmr: number;
  tdee: number;
  calorieAdjustment: number;
  calorieTarget: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  proteinPerKgUsed: number;
}

export const ACTIVITY_FACTORS: Record<UserProfile['activityLevel'], { factor: number; label: string; description: string }> = {
  sedentary: { factor: 1.2, label: 'Sedentary', description: 'Desk job, little or no structured exercise' },
  light: { factor: 1.375, label: 'Lightly Active', description: 'Light workouts or walking 1-3 days/week' },
  moderate: { factor: 1.55, label: 'Moderately Active', description: 'Moderate training 3-5 days/week' },
  very_active: { factor: 1.725, label: 'Very Active', description: 'Intense training or physical job 6-7 days/week' },
};

/**
 * Compute BMR (Mifflin-St Jeor), TDEE, goal calorie target, and scientific macros:
 * - Protein: 1.8g - 2.0g per kg body weight (default 2.0 for fat loss, 1.9 for lean bulk, 1.8 for maintenance)
 * - Fats: 25% of target calories
 * - Carbs: remaining calories / 4
 * - Final target calories reconciled via Atwater formula
 */
export function calculateScientificTargets(input: TargetCalculationInput): TargetCalculationResult {
  const age = Math.max(10, Math.min(100, Number(input.age) || 25));
  const weight = Math.max(30, Number(input.weightKg) || 70);
  const height = Math.max(100, Number(input.heightCm) || 170);

  let genderOffset = -78;
  if (input.gender === 'male') genderOffset = 5;
  else if (input.gender === 'female') genderOffset = -161;

  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + genderOffset);
  const activityFactor = ACTIVITY_FACTORS[input.activityLevel]?.factor || 1.55;
  const tdee = Math.round(bmr * activityFactor);

  let calorieAdjustment = 0;
  let defaultProteinPerKg = 1.8;

  if (input.goal === 'lose') {
    calorieAdjustment = -500;
    defaultProteinPerKg = 2.0;
  } else if (input.goal === 'gain') {
    calorieAdjustment = 350;
    defaultProteinPerKg = 1.9;
  } else {
    calorieAdjustment = 0;
    defaultProteinPerKg = 1.8;
  }

  const proteinPerKgUsed = input.proteinPerKg ?? defaultProteinPerKg;
  const rawGoalCalories = Math.max(1200, tdee + calorieAdjustment);

  const proteinTarget = Math.round(weight * proteinPerKgUsed);
  const fatTarget = Math.round((rawGoalCalories * 0.25) / 9);
  const remainingCalories = Math.max(0, rawGoalCalories - (proteinTarget * 4 + fatTarget * 9));
  const carbTarget = Math.round(remainingCalories / 4);

  const calorieTarget = calculateAtwaterCalories(proteinTarget, carbTarget, fatTarget);

  return {
    bmr,
    tdee,
    calorieAdjustment,
    calorieTarget,
    proteinTarget,
    carbTarget,
    fatTarget,
    proteinPerKgUsed,
  };
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.max(0, (Number(cm) || 170) / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches % 12);
  if (inches === 12) {
    return { feet: feet + 1, inches: 0 };
  }
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  const totalInches = (Number(feet) || 0) * 12 + (Number(inches) || 0);
  return Math.round(totalInches * 2.54 * 10) / 10;
}

export interface WeightTrendAnalysis {
  hasEnoughData: boolean;
  latestWeightKg: number | null;
  earliestWeightKg: number | null;
  daysSpan: number;
  totalChangeKg: number;
  weeklyRateKg: number;
  status: 'on_track' | 'too_slow' | 'too_fast' | 'insufficient';
  headline: string;
  detail: string;
  suggestedAdjustmentKcal: 150 | -150 | 0;
}

/**
 * Analyze 14-day (or up to 21-day window) weight trend against user's goal
 * and recommend a +150 kcal or -150 kcal adaptive adjustment when needed.
 */
export function analyzeWeightTrend(
  entries: { date: string; weightKg: number }[],
  goal: UserProfile['goal']
): WeightTrendAnalysis {
  if (!entries || entries.length === 0) {
    return {
      hasEnoughData: false,
      latestWeightKg: null,
      earliestWeightKg: null,
      daysSpan: 0,
      totalChangeKg: 0,
      weeklyRateKg: 0,
      status: 'insufficient',
      headline: 'Log your weekly weight to track trends',
      detail: 'Add at least 2 weight check-ins (3+ days apart) to unlock adaptive calorie tuning.',
      suggestedAdjustmentKcal: 0,
    };
  }

  const sorted = [...entries]
    .filter((e) => Number.isFinite(e.weightKg) && e.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length < 2) {
    return {
      hasEnoughData: false,
      latestWeightKg: sorted[0]?.weightKg ?? null,
      earliestWeightKg: sorted[0]?.weightKg ?? null,
      daysSpan: 0,
      totalChangeKg: 0,
      weeklyRateKg: 0,
      status: 'insufficient',
      headline: 'Need one more check-in for trend',
      detail: 'Log another weight check-in at least 3 days apart to calculate your weekly rate.',
      suggestedAdjustmentKcal: 0,
    };
  }

  const latest = sorted[sorted.length - 1];
  const latestMs = new Date(latest.date).getTime();

  // Prefer entries within the 14-day window (fallback up to 28 days if sparse)
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
  const inWindow = sorted.filter((e) => latestMs - new Date(e.date).getTime() <= fourteenDaysMs);
  const baseline = inWindow.length >= 2 ? inWindow[0] : sorted[0];

  const daysSpan = Math.max(
    1,
    Math.round((latestMs - new Date(baseline.date).getTime()) / (24 * 60 * 60 * 1000))
  );

  if (daysSpan < 3) {
    return {
      hasEnoughData: false,
      latestWeightKg: latest.weightKg,
      earliestWeightKg: baseline.weightKg,
      daysSpan,
      totalChangeKg: round1(latest.weightKg - baseline.weightKg),
      weeklyRateKg: 0,
      status: 'insufficient',
      headline: 'Trend needs 3+ days between check-ins',
      detail: `Current span is ${daysSpan} day(s). Keep logging weekly for an accurate 14-day trend.`,
      suggestedAdjustmentKcal: 0,
    };
  }

  const totalChangeKg = Math.round((latest.weightKg - baseline.weightKg) * 100) / 100;
  const weeklyRateKg = Math.round(((totalChangeKg / daysSpan) * 7) * 100) / 100;

  if (goal === 'gain') {
    if (weeklyRateKg < 0.2) {
      return {
        hasEnoughData: true,
        latestWeightKg: latest.weightKg,
        earliestWeightKg: baseline.weightKg,
        daysSpan,
        totalChangeKg,
        weeklyRateKg,
        status: 'too_slow',
        headline: 'Lean Bulk pace is below target',
        detail: `Gaining ${weeklyRateKg >= 0 ? '+' : ''}${weeklyRateKg.toFixed(2)} kg/wk (target: +0.25 to +0.40 kg/wk). Increase intake to stay in a lean surplus.`,
        suggestedAdjustmentKcal: 150,
      };
    }
    if (weeklyRateKg > 0.45) {
      return {
        hasEnoughData: true,
        latestWeightKg: latest.weightKg,
        earliestWeightKg: baseline.weightKg,
        daysSpan,
        totalChangeKg,
        weeklyRateKg,
        status: 'too_fast',
        headline: 'Gaining faster than lean bulk target',
        detail: `Gaining +${weeklyRateKg.toFixed(2)} kg/wk (target: +0.25 to +0.40 kg/wk). Trim surplus slightly to minimize fat gain.`,
        suggestedAdjustmentKcal: -150,
      };
    }
    return {
      hasEnoughData: true,
      latestWeightKg: latest.weightKg,
      earliestWeightKg: baseline.weightKg,
      daysSpan,
      totalChangeKg,
      weeklyRateKg,
      status: 'on_track',
      headline: 'Lean Bulk pace is right on target',
      detail: `Gaining +${weeklyRateKg.toFixed(2)} kg/wk (target: +0.25 to +0.40 kg/wk). Keep targets steady.`,
      suggestedAdjustmentKcal: 0,
    };
  }

  if (goal === 'lose') {
    if (weeklyRateKg > -0.2) {
      return {
        hasEnoughData: true,
        latestWeightKg: latest.weightKg,
        earliestWeightKg: baseline.weightKg,
        daysSpan,
        totalChangeKg,
        weeklyRateKg,
        status: 'too_slow',
        headline: 'Fat Loss has stalled',
        detail: `Weekly change is ${weeklyRateKg >= 0 ? '+' : ''}${weeklyRateKg.toFixed(2)} kg/wk (target: -0.35 to -0.55 kg/wk). Reduce calories slightly.`,
        suggestedAdjustmentKcal: -150,
      };
    }
    if (weeklyRateKg < -0.75) {
      return {
        hasEnoughData: true,
        latestWeightKg: latest.weightKg,
        earliestWeightKg: baseline.weightKg,
        daysSpan,
        totalChangeKg,
        weeklyRateKg,
        status: 'too_fast',
        headline: 'Losing weight too rapidly',
        detail: `Losing ${weeklyRateKg.toFixed(2)} kg/wk. Add +150 kcal to protect lean muscle and training energy.`,
        suggestedAdjustmentKcal: 150,
      };
    }
    return {
      hasEnoughData: true,
      latestWeightKg: latest.weightKg,
      earliestWeightKg: baseline.weightKg,
      daysSpan,
      totalChangeKg,
      weeklyRateKg,
      status: 'on_track',
      headline: 'Fat Loss pace is on track',
      detail: `Changing ${weeklyRateKg.toFixed(2)} kg/wk (target: -0.35 to -0.55 kg/wk). Keep targets steady.`,
      suggestedAdjustmentKcal: 0,
    };
  }

  // Maintenance
  if (weeklyRateKg > 0.2) {
    return {
      hasEnoughData: true,
      latestWeightKg: latest.weightKg,
      earliestWeightKg: baseline.weightKg,
      daysSpan,
      totalChangeKg,
      weeklyRateKg,
      status: 'too_fast',
      headline: 'Drifting above maintenance',
      detail: `Gaining +${weeklyRateKg.toFixed(2)} kg/wk. Trim 150 kcal to stabilize weight.`,
      suggestedAdjustmentKcal: -150,
    };
  }
  if (weeklyRateKg < -0.2) {
    return {
      hasEnoughData: true,
      latestWeightKg: latest.weightKg,
      earliestWeightKg: baseline.weightKg,
      daysSpan,
      totalChangeKg,
      weeklyRateKg,
      status: 'too_slow',
      headline: 'Drifting below maintenance',
      detail: `Losing ${weeklyRateKg.toFixed(2)} kg/wk. Add 150 kcal to stabilize weight.`,
      suggestedAdjustmentKcal: 150,
    };
  }

  return {
    hasEnoughData: true,
    latestWeightKg: latest.weightKg,
    earliestWeightKg: baseline.weightKg,
    daysSpan,
    totalChangeKg,
    weeklyRateKg,
    status: 'on_track',
    headline: 'Weight stable at maintenance',
    detail: `14-day rate is ${weeklyRateKg >= 0 ? '+' : ''}${weeklyRateKg.toFixed(2)} kg/wk. Targets are dialed in.`,
    suggestedAdjustmentKcal: 0,
  };
}

/**
 * Apply +150 kcal or -150 kcal adjustment via Carbs & Fats while keeping Protein intact
 * and maintaining exact Atwater reconciliation (33g carbs * 4 + 2g fats * 9 = 150 kcal).
 */
export function applyCalorieAdjustment(
  profile: UserProfile,
  deltaKcal: 150 | -150
): Pick<UserProfile, 'calorieTarget' | 'proteinTarget' | 'carbTarget' | 'fatTarget'> {
  const sign = deltaKcal > 0 ? 1 : -1;
  const nextCarbs = Math.max(40, profile.carbTarget + sign * 33);
  const nextFats = Math.max(25, profile.fatTarget + sign * 2);
  const nextCalories = calculateAtwaterCalories(profile.proteinTarget, nextCarbs, nextFats);

  return {
    proteinTarget: profile.proteinTarget,
    carbTarget: nextCarbs,
    fatTarget: nextFats,
    calorieTarget: nextCalories,
  };
}

