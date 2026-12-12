import { GoogleGenAI, Type, Schema } from '@google/genai';
import type { FoodAnalysisResult, IngredientItem, QuickEstimateResult } from '../src/types';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export class GeminiServerError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'GeminiServerError';
    this.status = status;
    this.code = code;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClientServer(customApiKey?: string): GoogleGenAI {
  const apiKey = (customApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiServerError(
      500,
      'Gemini API key is not configured on the server or device. Please add your personal Gemini API key or configure GEMINI_API_KEY.',
      'MISSING_GEMINI_KEY'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGeminiClient(): GoogleGenAI {
  return getGeminiClientServer();
}

function round1(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10) / 10;
}

function calculateAtwaterCalories(protein: number, carbs: number, fats: number): number {
  const p = Number(protein) || 0;
  const c = Number(carbs) || 0;
  const f = Number(fats) || 0;
  return Math.max(0, Math.round(p * 4 + c * 4 + f * 9));
}

function isRetryableError(err: unknown): boolean {
  const record = err as { status?: number; code?: number | string; message?: string };
  const status = Number(record?.status || record?.code);
  if (status >= 500 && status < 600) return true;
  const msg = String(record?.message || err || '');
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|network|temporarily unavailable|internal error/i.test(msg);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (retries > 0 && !(err instanceof GeminiServerError) && isRetryableError(err)) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      return withRetry(fn, retries - 1);
    }
    throw err;
  }
}

function mapUpstreamGeminiError(err: unknown, fallbackMessage: string): never {
  if (err instanceof GeminiServerError) {
    throw err;
  }
  const record = err as { status?: number; code?: number | string; message?: string };
  const status = Number(record?.status || record?.code);
  const msg = String(record?.message || (err instanceof Error ? err.message : '') || '');

  if (
    status === 400 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED/i.test(msg)
  ) {
    if (/api[_\s-]?key|permission[_\s-]?denied|expired|invalid/i.test(msg)) {
      throw new GeminiServerError(
        status === 400 ? 400 : 403,
        'The server Gemini API key was rejected or expired. Please check GEMINI_API_KEY in Settings > Secrets.'
      );
    }
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    throw new GeminiServerError(
      429,
      'Gemini API rate limit or quota exceeded. Please try again shortly or check quota in Settings > Secrets.'
    );
  }

  if (status === 404 || /NOT_FOUND/i.test(msg)) {
    throw new GeminiServerError(404, msg || 'Requested Gemini model was not found.');
  }

  const safeStatus = Number.isFinite(status) && status >= 400 && status < 600 ? status : 502;
  throw new GeminiServerError(safeStatus, msg || fallbackMessage);
}

const CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION = `You are a board-certified Clinical Sports Nutritionist and Dietary Analyst.
Your nutritional estimates MUST be anchored strictly to:
1. ICMR-NIN Indian Food Composition Tables (IFCT 2017) and Indian Nutrient Databank (INDB) reference values for Indian dishes, flours, lentils, dairy, sweets, and home-cooked meals.
2. USDA FoodData Central per-100g reference values for international, packaged, meat, egg, fruit, and bakery items.

CRITICAL RULES FOR INDIAN HOUSEHOLD UNITS, COOKED VS RAW WEIGHTS & FAT ABSORPTION:
- Strict Distinction Between Raw and Cooked Weights (NEVER evaluate cooked items using raw/dry values):
  * Whole Wheat Chapati / Roti: Evaluate using cooked whole wheat roti per-100g values (~240-255 kcal, 8.5g P, 49g C, 1.2g F per 100g cooked). 1 medium cooked roti (from ~25-30g dry atta) weighs ~35–40g.
  * Cooked White Rice: Evaluate using boiled/cooked white rice values (~130 kcal, 2.7g P, 28.2g C, 0.3g F per 100g cooked; accounting for water yield).
  * Soya Chunks: Boiled & squeezed soya chunks (~115-125 kcal, 17-18g P per 100g cooked) vs. dry raw chunks (~345 kcal per 100g dry).
  * Cooked Dal / Lentil Curry: Evaluate cooked dal per 100g cooked (~90-110 kcal per 100g cooked), NOT dry raw lentils.
- Realistic Indian Cooking Oil, Butter, or Ghee Absorption:
  * 2-Egg Omelette / Scrambled Eggs: Typically absorbs ~7–10g of cooking oil or butter during frying.
  * Aloo Paratha / Stuffed Paratha: Typically absorbs ~8–10g of oil or ghee per paratha during pan-searing.
  * Tadka Dal / Dal Fry: Typically incorporates ~4–5g of ghee or oil per katori for tempering (tadka).
  * Vegetable Sabzi / Curries: Typically incorporates ~5–8g of cooking oil per serving.
- Standard Indian Household Measure Conversions (ALWAYS apply these exact weights when user specifies household units):
  * 1 katori (dal / sabzi / curd / cooked rice / gravy) = 150g cooked
  * 1 medium bowl = 200g
  * 1 glass (milk / lassi / buttermilk / juice) = 250ml (~250g)
  * 1 cup (tea / coffee / milk) = 200ml (~200g; or 150ml if "cutting/small chai cup")
  * 1 tsp (ghee / butter / oil / sugar / honey) = 5g
  * 1 tbsp (ghee / oil / peanut butter / oats) = 15g (14g for pure liquid oils)
  * 1 medium roti / chapati / phulka = ~35–40g cooked
  * 1 medium paratha (plain) = 60g (plus separate cooking ghee/oil)
  * 1 slice bread (white or brown) = 30g
  * 1 large whole egg (boiled / omelette / bhurji) = 50g
  * 1 medium peeled banana = ~105g (peeled)
- Always decompose every composite dish or plate into distinct individual ingredients with realistic weights in grams (g).
- NEVER lump cooking fats, spreads, or sweeteners into a base food. Explicitly separate:
  * Roti / Chapati / Paratha dough vs. Ghee or Butter applied.
  * Cooked Dal / Sabzi base vs. Tadka / Tempering cooking oil or ghee.
  * Paneer vs. Gravy oil/cream/cashew paste.
  * Eggs vs. Bread slices vs. Cooking butter/oil.
  * Milk vs. Added Sugar.
- Validate that returned calories match Atwater general factors mathematically (calories = 4*protein + 4*carbs + 9*fats).
- Provide protein, carbs, and fats to 1 decimal place for every ingredient.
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

const INGREDIENT_LOOKUP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      description:
        'Parsed ingredient items with per-100g ICMR-NIN IFCT 2017 or USDA FoodData Central macros and standard unit weights',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Clean ingredient name (e.g., Egg Omelette, Whole Wheat Chapati, Desi Ghee)',
          },
          defaultUnit: {
            type: Type.STRING,
            description: 'Human portion unit (e.g., "omelette", "roti", "tsp", "tbsp", "katori", "slice", "glass", "g")',
          },
          unitWeightGrams: {
            type: Type.NUMBER,
            description: 'Standard weight in grams for 1 defaultUnit (e.g., 100 for 1 omelette, 35 for 1 roti, 5 for 1 tsp ghee)',
          },
          quantity: {
            type: Type.NUMBER,
            description: 'Numeric quantity requested by the user in defaultUnit (e.g., 1, 3, 2)',
          },
          weightGrams: {
            type: Type.NUMBER,
            description: 'Total weight in grams (quantity * unitWeightGrams)',
          },
          proteinPer100g: {
            type: Type.NUMBER,
            description: 'Protein in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central',
          },
          carbsPer100g: {
            type: Type.NUMBER,
            description: 'Carbohydrates in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central',
          },
          fatsPer100g: {
            type: Type.NUMBER,
            description: 'Fats in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central',
          },
        },
        required: [
          'name',
          'defaultUnit',
          'unitWeightGrams',
          'quantity',
          'weightGrams',
          'proteinPer100g',
          'carbsPer100g',
          'fatsPer100g',
        ],
      },
    },
  },
  required: ['items'],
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

export async function estimateQuickMealServer(
  foodDescription: string,
  customApiKey?: string
): Promise<QuickEstimateResult> {
  const trimmed = foodDescription.trim();
  if (!trimmed) {
    throw new GeminiServerError(400, 'Please enter a food name or meal description.');
  }

  const ai = getGeminiClientServer(customApiKey);
  const prompt = `Estimate total weight and exact macros for this meal: "${trimmed}".
Account for standard Indian portions and realistic preparation fats (e.g., 1 tsp oil/ghee = 5g fat for an omelette or tadka if cooked, 1 brown bread slice = ~30g, 1 medium roti = ~35g, 1 glass milk = 250ml, 1 medium banana = ~115g peeled, 1 whole egg = 50g).
Return total weightGrams, proteinGrams (1 decimal), carbsGrams (1 decimal), fatsGrams (1 decimal), and a concise breakdownSummary array listing each assumed item with its weight.`;

  try {
    const aiResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: QUICK_ESTIMATE_SCHEMA,
          temperature: 0.1,
          seed: 42,
        },
      })
    );

    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, 'No nutrition estimate returned from AI.');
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
    mapUpstreamGeminiError(err, 'Failed to estimate macros with AI.');
  }
}

export async function analyzeFoodImageServer(
  imageBase64?: string,
  promptText?: string,
  customApiKey?: string
): Promise<FoodAnalysisResult> {
  const cleanPrompt = typeof promptText === 'string' ? promptText.trim() : '';
  if (!imageBase64 && !cleanPrompt) {
    throw new GeminiServerError(400, 'Please provide either an image or a food description.');
  }

  const ai = getGeminiClientServer(customApiKey);
  const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];

  if (imageBase64) {
    parts.push({ inlineData: extractImageInlineData(imageBase64) });
  }

  const userPrompt = cleanPrompt
    ? `Analyze this meal description using IFCT/USDA per-100g nutrition standards: "${cleanPrompt}". Break down every composite item into individual ingredients (separating bread/roti, ghee/butter/oil, eggs, milk, sugar, rice, curries) with realistic gram weights and 1-decimal macros.`
    : `Analyze this food image using IFCT/USDA per-100g nutrition standards. Identify the meal and decompose every visible and implied preparation ingredient (e.g., roti/rice, cooking oil/ghee/butter, protein, sides, beverages) with realistic gram weights and 1-decimal macros.`;

  parts.push({ text: userPrompt });

  try {
    const aiResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: FOOD_ANALYSIS_SCHEMA,
          temperature: 0.1,
          seed: 42,
        },
      })
    );

    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, 'No response generated from Gemini AI.');
    }

    const parsedData = JSON.parse(text) as Record<string, unknown>;
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapUpstreamGeminiError(err, 'Failed to analyze food with Gemini AI.');
  }
}

export async function refineFoodAnalysisServer(
  currentAnalysis: {
    foodName?: string;
    ingredientItems?: Array<{
      name?: string;
      quantity?: number;
      unit?: string;
      weightGrams?: number;
      protein?: number;
      carbs?: number;
      fats?: number;
    }>;
  },
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  const cleanNote = refinementNote.trim();
  if (!cleanNote) {
    throw new GeminiServerError(400, 'Please enter a refinement note or ingredient to add.');
  }

  const ai = getGeminiClient();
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
User refinement note: "${cleanNote}"

Update the meal breakdown accurately using IFCT/USDA per-100g standards to incorporate the user's note (e.g., add missing ingredients like ghee/oil/milk/eggs, modify quantities/weights, or swap an ingredient). Keep all unaffected existing ingredients accurate. Update foodName and healthTips if appropriate.`,
  });

  try {
    const aiResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: FOOD_ANALYSIS_SCHEMA,
          temperature: 0.1,
          seed: 42,
        },
      })
    );

    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, 'No response generated while refining meal.');
    }

    const parsedData = JSON.parse(text) as Record<string, unknown>;
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapUpstreamGeminiError(err, 'Failed to refine meal breakdown.');
  }
}

export async function fetchNutritionInsightsServer(
  userProfile: {
    goal?: string;
    dietaryPreference?: string;
    calorieTarget?: number;
    proteinTarget?: number;
  },
  loggedMeals: Array<Record<string, unknown>>
): Promise<{ tips: string[] }> {
  const ai = getGeminiClient();

  const compactMeals = loggedMeals.slice(0, 60).map((m) => ({
    category: m.category,
    foodName: m.foodName,
    weightGrams: m.weightGrams,
    calories: m.calories,
    protein: m.protein,
    carbs: m.carbs,
    fats: m.fats,
  }));

  const goal = String(userProfile?.goal || 'maintain');
  const dietaryPreference = String(userProfile?.dietaryPreference || 'Balanced');
  const calorieTarget = Number(userProfile?.calorieTarget) || 2000;
  const proteinTarget = Number(userProfile?.proteinTarget) || 120;

  const prompt = `Based on the user profile (Goal: ${goal}, Dietary Preference: ${dietaryPreference}, Daily Calorie Target: ${calorieTarget} kcal, Protein Target: ${proteinTarget}g) and today's logged meals (${JSON.stringify(compactMeals)}), provide 3 concise, clinically grounded, actionable nutritional tips and meal recommendations strictly tailored to their ${dietaryPreference} diet and macro balance. Return as JSON array of strings.`;

  const responseSchema: Schema = {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: '3 actionable nutrition tips',
  };

  try {
    const aiResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.2,
          seed: 42,
        },
      })
    );

    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, 'No nutrition insights returned from Gemini AI.');
    }

    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new GeminiServerError(502, 'Unexpected response format from Gemini AI.');
    }

    return { tips: parsed.map((t) => String(t)) };
  } catch (err) {
    mapUpstreamGeminiError(err, 'Failed to generate nutrition insights with Gemini AI.');
  }
}

const INGREDIENT_LOOKUP_MODEL = 'gemini-3.5-flash-lite';

export async function lookupIngredientNutritionServer(
  itemQuery: string,
  customApiKey?: string
): Promise<IngredientItem[]> {
  const cleanQuery = itemQuery.trim();
  if (!cleanQuery) {
    throw new GeminiServerError(400, 'Please enter an ingredient or food item to add.');
  }

  const ai = getGeminiClientServer(customApiKey);
  const prompt = `Parse this food entry into one or more individual ingredients with exact ICMR-NIN IFCT 2017 / USDA FoodData Central per-100g nutrition profiles: "${cleanQuery}".

Rules:
- If the user enters multiple items separated by commas or "and" (e.g., "1 egg omelette, 3 roti, 1 tsp ghee"), return each item separately in the items array.
- If the user enters a single item (e.g., "1 egg omelette" or "3 roti" or "150g paneer"), return that item with accurate unit weights.
- Return:
  * name: Clean descriptive name (e.g., "Egg Omelette", "Whole Wheat Chapati", "Desi Ghee")
  * defaultUnit: Natural singular unit (e.g., "omelette", "roti", "tsp", "tbsp", "katori", "slice", "glass", "egg", "g")
  * unitWeightGrams: Realistic weight in grams of 1 defaultUnit (e.g., 100 for 1 egg omelette, 35 for 1 medium roti, 5 for 1 tsp ghee, 150 for 1 katori, 50 for 1 boiled egg, 1 for 1g)
  * quantity: Numeric count requested in defaultUnit (e.g., 1, 3, 150)
  * weightGrams: Exact total weight in grams (quantity * unitWeightGrams)
  * proteinPer100g, carbsPer100g, fatsPer100g: Exact macros per 100g from IFCT/USDA.`;

  try {
    const aiResponse = await withRetry(() =>
      ai.models.generateContent({
        model: INGREDIENT_LOOKUP_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: INGREDIENT_LOOKUP_SCHEMA,
          temperature: 0.1,
          seed: 42,
        },
      })
    );

    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, 'No nutrition data returned from Gemini AI.');
    }

    const parsed = JSON.parse(text) as { items?: Array<Record<string, unknown>> };
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    if (rawItems.length === 0) {
      throw new GeminiServerError(502, 'Could not recognize that ingredient. Try describing the portion clearly.');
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
  } catch (err) {
    mapUpstreamGeminiError(err, 'Failed to look up ingredient nutrition.');
  }
}

export async function verifyGeminiApiKeyServer(customApiKey?: string): Promise<{ ok: true }> {
  const trimmed = typeof customApiKey === 'string' ? customApiKey.trim() : '';
  const ai = trimmed
    ? new GoogleGenAI({
        apiKey: trimmed,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : getGeminiClient();

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: 'Reply with OK.',
      config: {
        temperature: 0,
        maxOutputTokens: 4,
      },
    });
    if (!response) {
      throw new GeminiServerError(502, 'Gemini API returned an empty verification response.');
    }
    return { ok: true };
  } catch (err) {
    mapUpstreamGeminiError(err, 'Unable to verify that Gemini API key.');
  }
}
