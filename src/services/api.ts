import {
  FoodAnalysisResult,
  IngredientItem,
  UserProfile,
  MealItem,
  QuickEstimateResult,
} from '../types';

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
    throw new Error('Network error reaching the server. Check your internet connection and try again.');
  }

  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | { error?: string }
    | null;

  if (!response.ok || !data) {
    const serverMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : '';
    throw new Error(serverMsg || fallbackMessage);
  }

  return data as T;
}

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  const trimmed = foodDescription?.trim();
  if (!trimmed) {
    throw new Error('Please enter a food name or meal description.');
  }

  return postGeminiApi<QuickEstimateResult>(
    '/api/gemini/quick-estimate',
    { foodDescription: trimmed },
    'Failed to estimate macros with AI.',
    signal
  );
}

export async function lookupIngredientNutrition(
  itemQuery: string,
  signal?: AbortSignal
): Promise<IngredientItem[]> {
  const cleanQuery = itemQuery?.trim();
  if (!cleanQuery) {
    throw new Error('Please enter an ingredient or food item to add.');
  }

  const data = await postGeminiApi<{ items?: IngredientItem[] }>(
    '/api/gemini/lookup-ingredient',
    { itemQuery: cleanQuery },
    'Failed to look up ingredient nutrition.',
    signal
  );

  return Array.isArray(data.items) ? data.items : [];
}

export async function analyzeFoodImage(
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  const cleanPrompt = typeof promptText === 'string' ? promptText.trim() : '';
  if (!imageBase64 && !cleanPrompt) {
    throw new Error('Please provide either an image or a food description.');
  }

  return postGeminiApi<FoodAnalysisResult>(
    '/api/gemini/analyze-food',
    {
      ...(imageBase64 ? { imageBase64 } : {}),
      ...(cleanPrompt ? { promptText: cleanPrompt } : {}),
    },
    'Failed to analyze food with Gemini AI.'
  );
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

  return postGeminiApi<FoodAnalysisResult>(
    '/api/gemini/refine-food',
    {
      currentAnalysis,
      refinementNote: cleanNote,
      ...(imageBase64 ? { imageBase64 } : {}),
    },
    'Failed to refine meal breakdown.'
  );
}

export async function fetchNutritionInsights(
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[] }> {
  return postGeminiApi<{ tips: string[] }>(
    '/api/gemini/insights',
    {
      userProfile,
      loggedMeals,
    },
    'Unable to load nutrition insights right now.',
    signal
  );
}
