import {
  FoodAnalysisResult,
  IngredientItem,
  UserProfile,
  MealItem,
  QuickEstimateResult,
} from '../types';
import { calculateAtwaterCalories, round1 } from '../utils/nutrition';

export type GeminiClientErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMIT'
  | 'NOT_FOUND'
  | 'NETWORK'
  | 'UPSTREAM'
  | 'BAD_REQUEST';

export class GeminiApiClientError extends Error {
  code: GeminiClientErrorCode;
  status?: number;

  constructor(message: string, code: GeminiClientErrorCode, status?: number) {
    super(message);
    this.name = 'GeminiApiClientError';
    this.code = code;
    this.status = status;
  }
}

function normalizeFoodResponse(raw: Record<string, unknown>): FoodAnalysisResult {
  const rawItems = Array.isArray(raw?.ingredientItems) ? raw.ingredientItems : [];
  const ingredientItems: IngredientItem[] = rawItems.map((itemRaw, idx) => {
    const item = (itemRaw && typeof itemRaw === 'object' ? itemRaw : {}) as Record<string, unknown>;
    const weightGrams = Math.max(0, round1(Number(item.weightGrams) || 0));
    const quantity = Math.max(0, round1(item.quantity !== undefined ? Number(item.quantity) : 1));
    const unit = String(item.unit || 'g').trim() || 'g';
    const protein = round1(Number(item.protein) || 0);
    const carbs = round1(Number(item.carbs) || 0);
    const fats = round1(Number(item.fats) || 0);
    const calories = calculateAtwaterCalories(protein, carbs, fats);
    const safeWeight = weightGrams > 0 ? weightGrams : 1;
    const safeQuantity = quantity > 0 ? quantity : 1;

    return {
      id: `ing_${Date.now()}_${idx}`,
      name: String(item.name || `Ingredient ${idx + 1}`).trim(),
      quantity,
      unit,
      weightGrams,
      protein,
      carbs,
      fats,
      calories,
      proteinPerGram: protein / safeWeight,
      carbsPerGram: carbs / safeWeight,
      fatsPerGram: fats / safeWeight,
      gramsPerUnit: weightGrams / safeQuantity,
    };
  });

  const rawWeight = ingredientItems.reduce((s, i) => s + i.weightGrams, 0);
  const rawProtein = ingredientItems.reduce((s, i) => s + i.protein, 0);
  const rawCarbs = ingredientItems.reduce((s, i) => s + i.carbs, 0);
  const rawFats = ingredientItems.reduce((s, i) => s + i.fats, 0);

  const weightGrams = round1(rawWeight);
  const protein = round1(rawProtein);
  const carbs = round1(rawCarbs);
  const fats = round1(rawFats);
  const calories = calculateAtwaterCalories(rawProtein, rawCarbs, rawFats);

  return {
    foodName: String(raw?.foodName || 'Analyzed Meal').trim(),
    weightGrams,
    protein,
    carbs,
    fats,
    calories,
    ingredients: ingredientItems.map((i) => `${i.name} (${i.weightGrams}g)`),
    ingredientItems,
    healthTips: String(
      raw?.healthTips || 'Balance this meal with fiber-rich vegetables and adequate hydration.'
    ),
  };
}

function mapErrorCode(rawCode: unknown, status: number): GeminiClientErrorCode {
  if (
    rawCode === 'MISSING_API_KEY' ||
    rawCode === 'INVALID_API_KEY' ||
    rawCode === 'RATE_LIMIT' ||
    rawCode === 'NOT_FOUND' ||
    rawCode === 'BAD_REQUEST'
  ) {
    return rawCode;
  }
  if (status === 429) return 'RATE_LIMIT';
  if (status === 404) return 'NOT_FOUND';
  if (status === 400) return 'BAD_REQUEST';
  return 'UPSTREAM';
}

async function postGeminiApi<T>(
  path: string,
  body: Record<string, unknown>,
  fallbackMessage: string,
  signal?: AbortSignal
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const detail = err instanceof Error && err.message ? err.message : 'Unable to reach AI server';
    throw new GeminiApiClientError(`Network error: ${detail}`, 'NETWORK');
  }

  const rawText = await response.text().catch(() => '');
  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok || !parsed) {
    const errorMessage =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      rawText.trim() ||
      response.statusText ||
      fallbackMessage;
    const code = mapErrorCode(parsed?.code, response.status);
    throw new GeminiApiClientError(errorMessage, code, response.status);
  }

  return parsed as T;
}

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  const trimmed = foodDescription?.trim();
  if (!trimmed) {
    throw new Error('Please enter a food name or meal description.');
  }

  const parsed = await postGeminiApi<Record<string, unknown>>(
    '/api/gemini/quick-estimate',
    { foodDescription: trimmed },
    'Failed to estimate macros.',
    signal
  );

  const weightGrams = round1(Number(parsed.weightGrams) || 0);
  const proteinGrams = round1(Number(parsed.proteinGrams) || 0);
  const carbsGrams = round1(Number(parsed.carbsGrams) || 0);
  const fatsGrams = round1(Number(parsed.fatsGrams) || 0);
  const calories = calculateAtwaterCalories(proteinGrams, carbsGrams, fatsGrams);
  const breakdownSummary: string[] = Array.isArray(parsed.breakdownSummary)
    ? parsed.breakdownSummary.map((s) => String(s).trim()).filter(Boolean)
    : [];

  return {
    weightGrams,
    proteinGrams,
    carbsGrams,
    fatsGrams,
    calories,
    breakdownSummary,
  };
}

export async function lookupIngredientNutrition(
  itemQuery: string,
  signal?: AbortSignal
): Promise<IngredientItem[]> {
  const cleanQuery = itemQuery?.trim();
  if (!cleanQuery) {
    throw new Error('Please enter an ingredient or food item to add.');
  }

  const parsed = await postGeminiApi<{ items?: Array<Record<string, unknown>> }>(
    '/api/gemini/lookup-ingredient',
    { itemQuery: cleanQuery },
    'Failed to look up ingredient nutrition.',
    signal
  );

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  if (rawItems.length === 0) {
    throw new GeminiApiClientError(
      'Could not recognize that ingredient. Try describing the portion clearly.',
      'UPSTREAM',
      502
    );
  }

  return rawItems.map((raw, idx) => {
    const proteinPer100g = Math.max(0, Number(raw.proteinPer100g) || 0);
    const carbsPer100g = Math.max(0, Number(raw.carbsPer100g) || 0);
    const fatsPer100g = Math.max(0, Number(raw.fatsPer100g) || 0);

    const defaultUnit = String(raw.defaultUnit || 'serving').trim() || 'serving';
    const quantity = Math.max(0.1, round1(Number(raw.quantity) || 1));
    let unitWeightGrams = Math.max(0, round1(Number(raw.unitWeightGrams) || 0));
    let weightGrams = Math.max(0, round1(Number(raw.weightGrams) || 0));

    if (weightGrams <= 0 && unitWeightGrams > 0) {
      weightGrams = round1(quantity * unitWeightGrams);
    }
    if (unitWeightGrams <= 0 && weightGrams > 0) {
      unitWeightGrams = round1(weightGrams / quantity);
    }
    if (weightGrams <= 0) {
      unitWeightGrams = 100;
      weightGrams = round1(quantity * 100);
    }

    const proteinPerGram = proteinPer100g / 100;
    const carbsPerGram = carbsPer100g / 100;
    const fatsPerGram = fatsPer100g / 100;

    const protein = round1(proteinPerGram * weightGrams);
    const carbs = round1(carbsPerGram * weightGrams);
    const fats = round1(fatsPerGram * weightGrams);
    const calories = calculateAtwaterCalories(protein, carbs, fats);

    return {
      id: `ing_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      name: String(raw.name || cleanQuery).trim(),
      quantity,
      unit: defaultUnit,
      weightGrams,
      protein,
      carbs,
      fats,
      calories,
      proteinPerGram,
      carbsPerGram,
      fatsPerGram,
      gramsPerUnit: unitWeightGrams,
    };
  });
}

export async function analyzeFoodImage(
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  const cleanPrompt = typeof promptText === 'string' ? promptText.trim() : '';
  if (!imageBase64 && !cleanPrompt) {
    throw new Error('Please provide either an image or a food description.');
  }

  const parsedData = await postGeminiApi<Record<string, unknown>>(
    '/api/gemini/analyze-food',
    {
      imageBase64: imageBase64 || undefined,
      promptText: cleanPrompt || undefined,
    },
    'Failed to analyze food.'
  );

  return normalizeFoodResponse(parsedData);
}

export async function refineFoodAnalysis(
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  const cleanNote = refinementNote?.trim();
  if (!cleanNote) {
    throw new Error('Please enter a refinement note or ingredient to add.');
  }

  const parsedData = await postGeminiApi<Record<string, unknown>>(
    '/api/gemini/refine-food',
    {
      currentAnalysis,
      refinementNote: cleanNote,
      imageBase64: imageBase64 || undefined,
    },
    'Failed to refine meal breakdown.'
  );

  return normalizeFoodResponse(parsedData);
}

export async function fetchNutritionInsights(
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[] }> {
  const parsed = await postGeminiApi<{ tips?: unknown }>(
    '/api/gemini/insights',
    {
      userProfile: {
        goal: userProfile?.goal,
        dietaryPreference: userProfile?.dietaryPreference,
        calorieTarget: userProfile?.calorieTarget,
        proteinTarget: userProfile?.proteinTarget,
      },
      loggedMeals: loggedMeals.slice(0, 60).map((m) => ({
        category: m.category,
        foodName: m.foodName,
        weightGrams: m.weightGrams,
        calories: m.calories,
        protein: m.protein,
        carbs: m.carbs,
        fats: m.fats,
      })),
    },
    'Unable to load nutrition insights right now.',
    signal
  );

  if (!Array.isArray(parsed?.tips) || parsed.tips.length === 0) {
    throw new GeminiApiClientError('Unexpected response format from AI server.', 'UPSTREAM', 502);
  }

  return {
    tips: parsed.tips.map((t) => String(t)),
  };
}
