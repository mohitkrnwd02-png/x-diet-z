import {
  FoodAnalysisResult,
  UserProfile,
  MealItem,
  QuickEstimateResult,
} from '../types';

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });

  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload && typeof payload.error === 'string' && payload.error.trim()) ||
      `Request failed (${response.status})`;
    throw new Error(message);
  }

  return payload as T;
}

function parseImagePayload(imageBase64?: string): { imageBase64?: string; mimeType?: string } {
  if (!imageBase64) return {};
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,/i.exec(imageBase64);
  return {
    imageBase64,
    mimeType: match?.[1]?.toLowerCase() || 'image/jpeg',
  };
}

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  if (!foodDescription || !foodDescription.trim()) {
    throw new Error('Please enter a food name or meal description.');
  }

  return postJson<QuickEstimateResult>(
    '/api/quick-estimate',
    { foodDescription: foodDescription.trim() },
    signal
  );
}

export async function analyzeFoodImage(
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  const trimmedPrompt = promptText?.trim();
  if (!imageBase64 && !trimmedPrompt) {
    throw new Error('Please provide either an image or a food description.');
  }

  const imagePayload = parseImagePayload(imageBase64);
  return postJson<FoodAnalysisResult>('/api/analyze-food', {
    ...imagePayload,
    promptText: trimmedPrompt,
  });
}

export async function refineFoodAnalysis(
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  if (!refinementNote || !refinementNote.trim()) {
    throw new Error('Please enter a refinement note or ingredient to add.');
  }

  const imagePayload = parseImagePayload(imageBase64);
  return postJson<FoodAnalysisResult>('/api/refine-food', {
    currentAnalysis,
    refinementNote: refinementNote.trim(),
    ...imagePayload,
  });
}

export async function fetchNutritionInsights(
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[] }> {
  const compactMeals = loggedMeals.map((m) => ({
    category: m.category,
    foodName: m.foodName,
    weightGrams: m.weightGrams,
    calories: m.calories,
    protein: m.protein,
    carbs: m.carbs,
    fats: m.fats,
  }));

  return postJson<{ tips: string[] }>(
    '/api/nutrition-insights',
    {
      userProfile: {
        goal: userProfile.goal,
        calorieTarget: userProfile.calorieTarget,
        proteinTarget: userProfile.proteinTarget,
        carbTarget: userProfile.carbTarget,
        fatTarget: userProfile.fatTarget,
        dietaryPreference: userProfile.dietaryPreference,
      },
      loggedMeals: compactMeals,
    },
    signal
  );
}
