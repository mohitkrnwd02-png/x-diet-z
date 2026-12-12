import {
  FoodAnalysisResult,
  IngredientItem,
  UserProfile,
  MealItem,
  QuickEstimateResult,
} from '../types';

import { getStoredGeminiApiKey } from '../utils/geminiKey';

export class GeminiKeyMissingError extends Error {
  constructor(message = 'No Gemini API key is configured. Please add your personal Gemini API key.') {
    super(message);
    this.name = 'GeminiKeyMissingError';
  }
}

export function isGeminiKeyMissingError(err: unknown): boolean {
  return err instanceof GeminiKeyMissingError;
}

async function postGeminiApi<T>(
  endpoint: string,
  payload: unknown,
  fallbackMessage: string,
  signal?: AbortSignal
): Promise<T> {
  const customKey = getStoredGeminiApiKey();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(customKey ? { 'x-gemini-api-key': customKey } : {}),
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      throw new GeminiKeyMissingError(
        'Server AI endpoint unavailable on this device. Please check your network connection.'
      );
    }
    throw new Error(fallbackMessage);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const serverMsg =
      data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : '';
    const serverCode =
      data && typeof data === 'object' && typeof (data as { code?: unknown }).code === 'string'
        ? (data as { code: string }).code
        : '';

    if (
      serverCode === 'MISSING_GEMINI_KEY' ||
      response.status === 404 ||
      data === null ||
      /not configured|GEMINI_API_KEY|API_KEY_INVALID/i.test(serverMsg)
    ) {
      throw new GeminiKeyMissingError(
        serverMsg || 'No Gemini API key configured on the server. Please configure GEMINI_API_KEY in environment variables.'
      );
    }

    throw new Error(serverMsg || fallbackMessage);
  }

  return data as T;
}

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  if (!foodDescription || !foodDescription.trim()) {
    throw new Error('Please enter a food name or meal description.');
  }

  return postGeminiApi<QuickEstimateResult>(
    '/api/gemini/quick-estimate',
    { foodDescription: foodDescription.trim() },
    'Failed to estimate macros with AI.',
    signal
  );
}

export async function lookupIngredientNutrition(
  itemQuery: string,
  signal?: AbortSignal
): Promise<IngredientItem[]> {
  if (!itemQuery || !itemQuery.trim()) {
    throw new Error('Please enter an ingredient or food item to add.');
  }

  const result = await postGeminiApi<{ items: IngredientItem[] }>(
    '/api/gemini/lookup-ingredient',
    { itemQuery: itemQuery.trim() },
    'Failed to look up ingredient nutrition.',
    signal
  );
  return Array.isArray(result?.items) ? result.items : [];
}

export async function analyzeFoodImage(
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  if (!imageBase64 && !promptText?.trim()) {
    throw new Error('Please provide either an image or a food description.');
  }

  return postGeminiApi<FoodAnalysisResult>(
    '/api/gemini/analyze-food',
    {
      imageBase64: imageBase64 || undefined,
      promptText: promptText?.trim() || undefined,
    },
    'Failed to analyze food with Gemini AI.'
  );
}

export async function refineFoodAnalysis(
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  if (!refinementNote || !refinementNote.trim()) {
    throw new Error('Please enter a refinement note or ingredient to add.');
  }

  return postGeminiApi<FoodAnalysisResult>(
    '/api/gemini/refine-food',
    {
      currentAnalysis,
      refinementNote: refinementNote.trim(),
      imageBase64: imageBase64 || undefined,
    },
    'Failed to refine meal breakdown.'
  );
}

export async function fetchNutritionInsights(
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[] }> {
  const result = await postGeminiApi<{ tips: string[] }>(
    '/api/gemini/insights',
    { userProfile, loggedMeals },
    'Unable to load nutrition insights right now.',
    signal
  );

  return {
    tips: Array.isArray(result?.tips) ? result.tips.map((t) => String(t)) : [],
  };
}

export async function verifyGeminiApiKey(
  apiKey?: string,
  signal?: AbortSignal
): Promise<void> {
  await postGeminiApi<{ ok: boolean }>(
    '/api/gemini/verify-key',
    { apiKey: apiKey?.trim() || undefined },
    'Unable to verify Gemini API key.',
    signal
  );
}

