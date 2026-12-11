import { GoogleGenAI, Type, Schema } from '@google/genai';
import {
  FoodAnalysisResult,
  UserProfile,
  MealItem,
  QuickEstimateResult,
  IngredientItem,
} from '../types';
import { calculateAtwaterCalories, round1 } from '../utils/nutrition';
import { USER_GEMINI_API_KEY_STORAGE_KEY } from '../utils/apiKey';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export class GeminiApiKeyError extends Error {
  code: 'MISSING_API_KEY' | 'INVALID_API_KEY';

  constructor(code: 'MISSING_API_KEY' | 'INVALID_API_KEY', message: string) {
    super(message);
    this.name = 'GeminiApiKeyError';
    this.code = code;
  }
}

export function isMissingApiKeyError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof GeminiApiKeyError && err.code === 'MISSING_API_KEY') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg === 'MISSING_API_KEY' || msg.includes('MISSING_API_KEY');
}

export function isInvalidApiKeyError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof GeminiApiKeyError && err.code === 'INVALID_API_KEY') return true;
  const record = err as { status?: number; code?: number | string; message?: string };
  const status = Number(record?.status || record?.code);
  const msg = String(record?.message || err);
  if (status === 400 || status === 403) {
    if (/api[_\s-]?key|permission[_\s-]?denied|unauthorized|forbidden|expired|invalid/i.test(msg)) {
      return true;
    }
  }
  return /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED|invalid api key/i.test(msg);
}

/**
 * Reads the API key ONLY from localStorage ('user_gemini_api_key').
 * Never falls back to any build-time or server-side key.
 */
function readUserApiKeyOrThrow(): string {
  let apiKey = '';
  try {
    apiKey = localStorage.getItem(USER_GEMINI_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    apiKey = '';
  }
  if (!apiKey) {
    throw new GeminiApiKeyError(
      'MISSING_API_KEY',
      'No Gemini API key saved. Please add your Gemini API key first.'
    );
  }
  return apiKey;
}

function mapGeminiError(err: unknown, fallbackMessage: string): never {
  if (err instanceof GeminiApiKeyError) {
    throw err;
  }
  if (isInvalidApiKeyError(err)) {
    throw new GeminiApiKeyError(
      'INVALID_API_KEY',
      'Your Gemini API key was rejected or expired (400/403). Please update or replace your key.'
    );
  }
  const msg = err instanceof Error ? err.message : '';
  throw new Error(msg || fallbackMessage);
}

const CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION = `You are a board-certified Clinical Sports Nutritionist and Dietary Analyst.
Your nutritional estimates MUST be anchored strictly to:
1. ICMR-NIN Indian Food Composition Tables (IFCT 2017) per-100g reference values for Indian dishes, flours, lentils, dairy, sweets, and home-cooked meals.
2. USDA FoodData Central per-100g reference values for international, packaged, meat, egg, fruit, and bakery items.

CRITICAL RULES FOR INDIAN HOUSEHOLD UNITS, COMPOSITE MEALS & REPEATABILITY:
- Standard Indian household measure conversions (ALWAYS apply these exact weights when user specifies household units):
  * 1 katori (dal / sabzi / curd / cooked rice / gravy) = 150g
  * 1 medium bowl = 200g
  * 1 glass (milk / lassi / buttermilk / juice) = 250ml (~250g)
  * 1 cup (tea / coffee / milk) = 200ml (~200g; or 150ml if "cutting/small chai cup")
  * 1 tsp (ghee / butter / oil / sugar / honey) = 5g
  * 1 tbsp (ghee / oil / peanut butter / oats) = 15g (14g for pure liquid oils)
  * 1 medium roti / chapati / phulka = 35g
  * 1 medium paratha (plain) = 60g (plus separate cooking ghee/oil)
  * 1 slice bread (white or brown) = 30g
  * 1 large whole egg (boiled / omelette / bhurji) = 50g
  * 1 medium peeled banana = 115g
- Always decompose every composite dish or plate into distinct individual ingredients with realistic weights in grams (g).
- NEVER lump cooking fats, spreads, or sweeteners into a base food. Explicitly separate:
  * Roti / Chapati / Paratha dough (35g per medium chapati: 3.1g P, 20.5g C, 0.8g F) vs. Ghee or Butter applied (1 tsp = 5g: 0g P, 0g C, 5.0g F).
  * Cooked Dal / Sabzi / Curry base (1 katori = 150g) vs. Tadka / Tempering cooking oil or ghee (typically 5g-10g per serving).
  * Paneer (100g = 18.3g P, 1.2g C, 20.8g F) vs. Gravy oil/cream/cashew paste.
  * Eggs (1 large whole egg 50g = 6.3g P, 0.6g C, 5.3g F) vs. Bread slices (30g = 2.7g P, 13.5g C, 1.0g F) vs. Cooking butter/oil.
  * Milk (100ml toned/cow = 3.2g P, 4.8g C, 3.5g F; 100ml full-cream = 3.8g P, 5.0g C, 6.0g F) vs. Added Sugar (1 tsp = 5g = 0g P, 5.0g C, 0g F).
  * Cooked White Rice (100g = 2.7g P, 28.2g C, 0.3g F); Cooked Chicken Breast (100g = 31.0g P, 0g C, 3.6g F).
- Provide protein, carbs, and fats to 1 decimal place for every ingredient.
- Provide practical, unit-aware quantities matching the user's household units (e.g., quantity: 2, unit: "roti", weightGrams: 70; quantity: 1, unit: "tsp", weightGrams: 5; quantity: 1, unit: "glass", weightGrams: 250; quantity: 1, unit: "katori", weightGrams: 150).
- Be conservative, realistic, and consistent across identical inputs.`;

const FOOD_ANALYSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    foodName: { type: Type.STRING, description: 'Concise descriptive name of the full meal or dish' },
    ingredientItems: {
      type: Type.ARRAY,
      description: 'Decomposed list of individual ingredients with exact per-item gram weights and macros',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Ingredient name (e.g., Whole Wheat Chapati, Desi Ghee, Boiled Egg)',
          },
          quantity: {
            type: Type.NUMBER,
            description: 'Count or amount in the chosen unit (e.g., 2 for 2 rotis, 1 for 1 tsp, or 150 for 150g)',
          },
          unit: {
            type: Type.STRING,
            description: 'Human unit (e.g., "piece", "chapati", "tsp", "tbsp", "bowl", "ml", "g")',
          },
          weightGrams: { type: Type.NUMBER, description: 'Total weight of this ingredient in grams' },
          protein: { type: Type.NUMBER, description: 'Protein in grams (1 decimal place)' },
          carbs: { type: Type.NUMBER, description: 'Carbohydrates in grams (1 decimal place)' },
          fats: { type: Type.NUMBER, description: 'Fats in grams (1 decimal place)' },
        },
        required: ['name', 'quantity', 'unit', 'weightGrams', 'protein', 'carbs', 'fats'],
      },
    },
    healthTips: {
      type: Type.STRING,
      description: 'Clinical sports nutrition tip specific to this meal composition',
    },
  },
  required: ['foodName', 'ingredientItems', 'healthTips'],
};

const QUICK_ESTIMATE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    weightGrams: { type: Type.NUMBER, description: 'Total combined weight in grams across all components' },
    proteinGrams: { type: Type.NUMBER, description: 'Total protein in grams (1 decimal place)' },
    carbsGrams: { type: Type.NUMBER, description: 'Total carbohydrates in grams (1 decimal place)' },
    fatsGrams: { type: Type.NUMBER, description: 'Total fats in grams (1 decimal place)' },
    breakdownSummary: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Concise itemized assumptions with gram/ml weights, e.g. ["2 whole eggs (100g)", "1 tsp cooking oil (5g)", "3 brown bread slices (90g)"]',
    },
  },
  required: ['weightGrams', 'proteinGrams', 'carbsGrams', 'fatsGrams', 'breakdownSummary'],
};

function extractImageInlineData(imageBase64: string): { data: string; mimeType: string } {
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.*)$/s.exec(imageBase64);
  if (match) {
    return {
      mimeType: match[1] || 'image/jpeg',
      data: match[2],
    };
  }
  return {
    mimeType: 'image/jpeg',
    data: imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
  };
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

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  if (!foodDescription || !foodDescription.trim()) {
    throw new Error('Please enter a food name or meal description.');
  }

  const apiKey = readUserApiKeyOrThrow();
  const ai = new GoogleGenAI({ apiKey });

  const prompt = `Estimate total weight and exact macros for this meal: "${foodDescription.trim()}".
Account for standard Indian portions and realistic preparation fats (e.g., 1 tsp oil/ghee = 5g fat for an omelette or tadka if cooked, 1 brown bread slice = ~30g, 1 medium roti = ~35g, 1 glass milk = 250ml, 1 medium banana = ~115g peeled, 1 whole egg = 50g).
Return total weightGrams, proteinGrams (1 decimal), carbsGrams (1 decimal), fatsGrams (1 decimal), and a concise breakdownSummary array listing each assumed item with its weight.`;

  try {
    const aiResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: QUICK_ESTIMATE_SCHEMA,
        temperature: 0.1,
        seed: 42,
      },
    });

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const text = aiResponse.text;
    if (!text) {
      throw new Error('No nutrition estimate returned from AI.');
    }

    const parsed = JSON.parse(text) as Record<string, unknown>;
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
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw err;
    }
    mapGeminiError(err, 'Failed to estimate macros with AI.');
  }
}

export async function analyzeFoodImage(
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  if (!imageBase64 && !promptText?.trim()) {
    throw new Error('Please provide either an image or a food description.');
  }

  const apiKey = readUserApiKeyOrThrow();
  const ai = new GoogleGenAI({ apiKey });

  const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];

  if (imageBase64) {
    parts.push({ inlineData: extractImageInlineData(imageBase64) });
  }

  const userPrompt = promptText
    ? `Analyze this meal description using IFCT/USDA per-100g nutrition standards: "${promptText.trim()}". Break down every composite item into individual ingredients (separating bread/roti, ghee/butter/oil, eggs, milk, sugar, rice, curries) with realistic gram weights and 1-decimal macros.`
    : `Analyze this food image using IFCT/USDA per-100g nutrition standards. Identify the meal and decompose every visible and implied preparation ingredient (e.g., roti/rice, cooking oil/ghee/butter, protein, sides, beverages) with realistic gram weights and 1-decimal macros.`;

  parts.push({ text: userPrompt });

  try {
    const aiResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: { parts },
      config: {
        systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: FOOD_ANALYSIS_SCHEMA,
        temperature: 0.1,
        seed: 42,
      },
    });

    const text = aiResponse.text;
    if (!text) {
      throw new Error('No response generated from Gemini AI.');
    }

    const parsedData = JSON.parse(text) as Record<string, unknown>;
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapGeminiError(err, 'Failed to analyze food with Gemini AI.');
  }
}

export async function refineFoodAnalysis(
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  if (!refinementNote || !refinementNote.trim()) {
    throw new Error('Please enter a refinement note or ingredient to add.');
  }

  const apiKey = readUserApiKeyOrThrow();
  const ai = new GoogleGenAI({ apiKey });

  const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];

  if (imageBase64) {
    parts.push({ inlineData: extractImageInlineData(imageBase64) });
  }

  const currentSummary = {
    foodName: currentAnalysis?.foodName,
    ingredientItems: (currentAnalysis?.ingredientItems || []).map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      weightGrams: i.weightGrams,
      protein: i.protein,
      carbs: i.carbs,
      fats: i.fats,
    })),
  };

  parts.push({
    text: `Current meal breakdown: ${JSON.stringify(currentSummary)}
User refinement note: "${refinementNote.trim()}"

Update the meal breakdown accurately using IFCT/USDA per-100g standards to incorporate the user's note (e.g., add missing ingredients like ghee/oil/milk/eggs, modify quantities/weights, or swap an ingredient). Keep all unaffected existing ingredients accurate. Update foodName and healthTips if appropriate.`,
  });

  try {
    const aiResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: { parts },
      config: {
        systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: FOOD_ANALYSIS_SCHEMA,
        temperature: 0.1,
        seed: 42,
      },
    });

    const text = aiResponse.text;
    if (!text) {
      throw new Error('No response generated while refining meal.');
    }

    const parsedData = JSON.parse(text) as Record<string, unknown>;
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapGeminiError(err, 'Failed to refine meal breakdown.');
  }
}

export async function fetchNutritionInsights(
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[]; keyError?: 'MISSING_API_KEY' | 'INVALID_API_KEY' }> {
  const baselineTips = [
    `Aim for ${userProfile.proteinTarget}g of protein across your meals today to stay aligned with your ${userProfile.goal} target.`,
    `Keep daily intake balanced around ${userProfile.calorieTarget} kcal (${userProfile.carbTarget}g carbs, ${userProfile.fatTarget}g fats).`,
    'Stay hydrated and pair your main meals with fiber-rich vegetables for steady energy.',
  ];

  let apiKey = '';
  try {
    apiKey = readUserApiKeyOrThrow();
  } catch (err) {
    if (isMissingApiKeyError(err)) {
      return { tips: baselineTips, keyError: 'MISSING_API_KEY' };
    }
    return { tips: baselineTips };
  }

  const ai = new GoogleGenAI({ apiKey });

  const compactMeals = loggedMeals.map((m) => ({
    category: m.category,
    foodName: m.foodName,
    weightGrams: m.weightGrams,
    calories: m.calories,
    protein: m.protein,
    carbs: m.carbs,
    fats: m.fats,
  }));

  const prompt = `Based on the user profile (Goal: ${userProfile.goal}, Daily Calorie Target: ${userProfile.calorieTarget} kcal, Protein Target: ${userProfile.proteinTarget}g) and today's logged meals (${JSON.stringify(compactMeals)}), provide 3 concise, clinically grounded, actionable nutritional tips and feedback referencing their macro balance. Return as JSON array of strings.`;

  const responseSchema: Schema = {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: '3 actionable nutrition tips',
  };

  try {
    const aiResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema,
        temperature: 0.2,
        seed: 42,
      },
    });

    if (signal?.aborted) {
      return { tips: [] };
    }

    const text = aiResponse.text;
    const parsed = JSON.parse(text || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return { tips: parsed.map((t) => String(t)) };
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return { tips: [] };
    }
    if (isInvalidApiKeyError(err)) {
      return { tips: baselineTips, keyError: 'INVALID_API_KEY' };
    }
  }

  return { tips: baselineTips };
}
