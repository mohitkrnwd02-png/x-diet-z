import {
  FoodAnalysisResult,
  IngredientItem,
  UserProfile,
  MealItem,
  QuickEstimateResult,
} from '../types';

import { getDecryptedGeminiApiKey, getStoredGeminiApiKey } from '../utils/geminiKey';

export class GeminiKeyMissingError extends Error {
  constructor(message = 'No Gemini API key is configured. Please add your personal Gemini API key.') {
    super(message);
    this.name = 'GeminiKeyMissingError';
  }
}

export function isGeminiKeyMissingError(err: unknown): boolean {
  return err instanceof GeminiKeyMissingError;
}

const MODEL_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-3.5-flash-lite',
];

async function callGeminiDirectRest<T>(
  promptText: string,
  imageBase64?: string,
  signal?: AbortSignal
): Promise<T> {
  const apiKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiKeyMissingError('No Gemini API key is configured. Please configure your API key in settings or environment variables.');
  }

  const cleanKey = apiKey.trim();
  let lastError: Error | null = null;

  for (const model of MODEL_CANDIDATES) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    const parts: Array<unknown> = [];
    if (imageBase64 && imageBase64.trim()) {
      const pureBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: pureBase64,
        },
      });
    }
    parts.push({ text: promptText });

    const payload = {
      contents: [
        {
          parts,
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    };

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data) {
        const errMessage =
          data && typeof data === 'object' && (data as { error?: { message?: string } }).error?.message
            ? (data as { error: { message: string } }).error.message
            : `Gemini HTTP ${response.status}`;
        
        // If 404 or 400 model not found, try next model candidate
        if (response.status === 404 || response.status === 400 || /model|not found|supported/i.test(errMessage)) {
          lastError = new Error(errMessage);
          continue;
        }

        if (response.status === 401 || response.status === 403 || /api key|invalid|unauthorized/i.test(errMessage)) {
          throw new GeminiKeyMissingError(`Invalid Gemini API key (${errMessage}). Please check your API key.`);
        }

        throw new Error(errMessage);
      }

      const candidateText =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ||
        data?.candidates?.[0]?.output ||
        null;

      if (!candidateText || typeof candidateText !== 'string') {
        lastError = new Error('Empty response received from Gemini AI model.');
        continue;
      }

      // Parse JSON response safely
      let cleanedJson = candidateText.trim();
      if (cleanedJson.startsWith('```json')) {
        cleanedJson = cleanedJson.replace(/^```json/, '').replace(/```$/, '').trim();
      } else if (cleanedJson.startsWith('```')) {
        cleanedJson = cleanedJson.replace(/^```/, '').replace(/```$/, '').trim();
      }

      const parsed = JSON.parse(cleanedJson) as T;
      return parsed;
    } catch (err) {
      if (err instanceof GeminiKeyMissingError || (err instanceof Error && err.name === 'AbortError')) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error('Failed to connect to Gemini AI via direct client REST API.');
}

async function postGeminiApi<T>(
  endpoint: string,
  payload: unknown,
  fallbackMessage: string,
  signal?: AbortSignal
): Promise<T> {
  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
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

  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (customKey) {
    const prompt = `Estimate exact nutritional values for this meal or food item: "${foodDescription.trim()}". Return JSON matching format: {"weightGrams": number, "proteinGrams": number, "carbsGrams": number, "fatsGrams": number, "calories": number, "breakdownSummary": ["string"]}`;
    return callGeminiDirectRest<QuickEstimateResult>(prompt, undefined, signal);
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

  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (customKey) {
    const prompt = `Look up Indian and global nutritional composition values (ICMR-NIN IFCT 2017 / INDB / USDA standards) for ingredient: "${itemQuery.trim()}". Return JSON format: {"items": [{"id": "string", "name": "string", "quantity": number, "unit": "string", "weightGrams": number, "protein": number, "carbs": number, "fats": number, "calories": number, "proteinPerGram": number, "carbsPerGram": number, "fatsPerGram": number, "gramsPerUnit": number, "source": "ICMR-NIN IFCT 2017"}]}`;
    const res = await callGeminiDirectRest<{ items: IngredientItem[] }>(prompt, undefined, signal);
    return Array.isArray(res?.items) ? res.items : [];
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

  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (customKey) {
    const prompt = `Analyze this meal image or food description (${promptText || 'Food photo'}). Identify the food name, portion weight in grams, total calories, protein (g), carbs (g), fats (g), ingredient list with quantities, and health/diet tips. Return strict JSON matching format: {"foodName": "string", "weightGrams": number, "calories": number, "protein": number, "carbs": number, "fats": number, "ingredients": ["string"], "ingredientItems": [{"id": "string", "name": "string", "quantity": number, "unit": "string", "weightGrams": number, "protein": number, "carbs": number, "fats": number, "calories": number, "proteinPerGram": number, "carbsPerGram": number, "fatsPerGram": number, "gramsPerUnit": number, "source": "ICMR-NIN IFCT 2017"}], "healthTips": "string"}`;
    return callGeminiDirectRest<FoodAnalysisResult>(prompt, imageBase64);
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

  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (customKey) {
    const prompt = `Refine this meal analysis based on note: "${refinementNote.trim()}". Current analysis: ${JSON.stringify(currentAnalysis)}. Return updated strict JSON FoodAnalysisResult matching format: {"foodName": "string", "weightGrams": number, "calories": number, "protein": number, "carbs": number, "fats": number, "ingredients": ["string"], "ingredientItems": [...], "healthTips": "string"}`;
    return callGeminiDirectRest<FoodAnalysisResult>(prompt, imageBase64);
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
  const customKey = (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (customKey) {
    const prompt = `Provide 3-4 concise, actionable nutrition insights and tips based on user profile (${JSON.stringify(userProfile)}) and logged meals (${JSON.stringify(loggedMeals)}). Return JSON format: {"tips": ["string"]}`;
    const res = await callGeminiDirectRest<{ tips: string[] }>(prompt, undefined, signal);
    return {
      tips: Array.isArray(res?.tips) ? res.tips.map((t) => String(t)) : [],
    };
  }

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
  const keyToTest = apiKey?.trim() || (await getDecryptedGeminiApiKey()) || getStoredGeminiApiKey();
  if (!keyToTest) {
    throw new GeminiKeyMissingError('Please enter a Gemini API key to verify.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(keyToTest)}`;
  const payload = {
    contents: [
      {
        parts: [{ text: 'Verify API key connection. Reply with JSON {"ok": true}' }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const errMessage =
      data && typeof data === 'object' && (data as { error?: { message?: string } }).error?.message
        ? (data as { error: { message: string } }).error.message
        : `Gemini HTTP ${response.status}`;
    throw new Error(errMessage || 'Unable to verify Gemini API key.');
  }
}
