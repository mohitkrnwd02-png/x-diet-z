export interface UserProfile {
  name: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  height: number; // in cm
  weight: number; // in kg
  targetWeight: number; // in kg
  goal: 'lose' | 'maintain' | 'gain';
  dietaryPreference: string;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'very_active';
  calorieTarget: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  waterTarget: number; // in ml
  waterConsumed: number;
  streak: number;
}

export type MealCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';

export interface IngredientItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  weightGrams: number;
  protein: number;
  carbs: number;
  fats: number;
  calories: number;
  // Base per-gram densities to prevent rounding drift when scaling portions
  proteinPerGram: number;
  carbsPerGram: number;
  fatsPerGram: number;
  gramsPerUnit: number;
  source?: 'ICMR-NIN IFCT 2017' | 'INDB' | 'USDA' | 'preset' | 'scanned' | 'custom';
}

export interface MealItem {
  id: string;
  date: string; // YYYY-MM-DD
  category: MealCategory;
  foodName: string;
  weightGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: string[];
  ingredientItems?: IngredientItem[];
  healthTips: string;
  imageUrl?: string;
  thumbnailDataUrl?: string;
  timestamp: string;
  isCompleted: boolean;
  isLocked?: boolean;
}

export interface FoodAnalysisResult {
  foodName: string;
  weightGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: string[];
  ingredientItems: IngredientItem[];
  healthTips: string;
}

export interface SavedMealPreset {
  id: string;
  name: string;
  category: MealCategory;
  weightGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: string[];
  ingredientItems?: IngredientItem[];
  healthTips: string;
  thumbnailDataUrl?: string;
  createdAt: string;
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
}

export interface QuickEstimateResult {
  weightGrams: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  calories: number;
  breakdownSummary: string[];
}

export interface HydrationReminderSettings {
  enabled: boolean;
  intervalMinutes: number;
  startHour: number; // 0-23
  endHour: number; // 0-23
  browserNotifications: boolean;
  soundCue: boolean;
  lastTriggeredAt: number | null;
  snoozedUntil: number | null;
}

export interface RecipeIngredientItem extends IngredientItem {
  source?: 'preset' | 'scanned' | 'custom';
}

export interface SavedRecipe {
  id: string;
  name: string;
  category: MealCategory;
  servings: number;
  ingredients: RecipeIngredientItem[];
  totalWeightGrams: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFats: number;
  perServingCalories: number;
  perServingProtein: number;
  perServingCarbs: number;
  perServingFats: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalUserAccount {
  id: string;
  name: string;
  createdAt: string;
}

export type MealsByDate = Record<string, MealItem[]>;

