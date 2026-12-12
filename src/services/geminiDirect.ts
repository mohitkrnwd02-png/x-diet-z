import {
  FoodAnalysisResult,
  IngredientItem,
  MealItem,
  QuickEstimateResult,
  UserProfile,
} from '../types';
import { calculateAtwaterCalories, round1 } from '../utils/nutrition';

const DIRECT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${DIRECT_GEMINI_MODEL}:generateContent`;

export class GeminiDirectAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiDirectAuthError';
  }
}

const CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION = `You are a board-certified Clinical Sports Nutritionist and Dietary Analyst.
Your nutritional estimates MUST be anchored strictly to:
1. ICMR-NIN Indian Food Composition Tables (IFCT 2017) & Indian Nutrient Databank (INDB) per-100g reference values for Indian dishes, flours, lentils, dairy, sweets, and home-cooked meals.
2. USDA FoodData Central per-100g reference values for international, packaged, meat, egg, fruit, and bakery items.

CRITICAL RULES FOR RAW VS COOKED WEIGHTS, HOUSEHOLD UNITS & PRECISION:
- Maintain clear separate entries/states for Raw vs Cooked items using verified yield factors:
  * Whole Wheat Atta (Dry/Raw, ~341 kcal, 12.1g P, 69.4g C, 1.7g F per 100g) vs. Cooked Whole Wheat Chapati/Roti without oil (~245 kcal, 8.5g P, 49g C, 1.2g F per 100g cooked; 1 medium roti = ~38g cooked from ~28g dry atta).
  * Raw Rice (~356 kcal per 100g) vs. Boiled/Cooked White Rice (~130 kcal, 2.7g P, 28.2g C, 0.3g F per 100g cooked; ~2.7x water yield).
  * Dry Soya Chunks (~345 kcal, 52g P, 33g C, 0.5g F per 100g dry) vs. Boiled & Squeezed Soya Chunks (~120 kcal, 17.5g P per 100g cooked).
  * Raw Chicken Breast (~120 kcal, 22.5g P per 100g) vs. Cooked/Grilled Chicken Breast (~165 kcal, 31g P per 100g cooked).
  * Raw Moong/Toor Dal (~345 kcal, 23g P per 100g dry) vs. Cooked Tadka Dal (~115 kcal, 6.0g P per 100g cooked).
- Standard Indian household measure conversions (verified per-100g edible portion):
  * 1 Large Whole Egg (edible) = 50g (~72 kcal, 6.3g P, 0.4g C, 5.0g F) [Source: USDA / INDB]
  * 1 Egg White = 33g (~17 kcal, 3.6g P, 0.2g C, 0.1g F) [Source: USDA]
  * 1 Medium Banana (peeled) = 105g (~110 kcal, 1.1g P, 27g C, 0.3g F) [Source: ICMR-NIN IFCT 2017]
  * 1 Tablespoon Cooking Oil / Ghee = 13.5g (~120 kcal, 0g P, 0g C, 14g F) [Source: INDB]
  * 1 Medium Aloo Paratha (cooked with oil/ghee, ~115g) = ~255 kcal, 5.5g P, 33g C, 10.5g F [Source: ICMR-NIN IFCT 2017]
  * 100g Paneer (cow/buffalo milk) = ~275 kcal, 18.3g P, 3.4g C, 20.8g F [Source: ICMR-NIN IFCT 2017]
  * 1 katori (dal / sabzi / curd / cooked rice / gravy) = 150g
  * 1 medium bowl = 200g
  * 1 glass (milk / lassi / buttermilk / juice) = 250ml (~250g)
  * 1 cup (tea / coffee / milk) = 200ml (~200g)
  * 1 tsp (ghee / butter / oil / sugar / honey) = 5g
- Cross-check macro energy consistency (calories = 4*Protein + 4*Carbs + 9*Fats, accounting for dietary fibre).
- Tag each ingredient with its nutrition data source: "ICMR-NIN IFCT 2017", "INDB", or "USDA".
- Provide protein, carbs, and fats to 1 decimal place for every ingredient.`;

const FOOD_ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    foodName: { type: 'STRING', description: 'Concise descriptive name of the full meal or dish' },
    ingredientItems: {
      type: 'ARRAY',
      description: 'Decomposed list of individual ingredients with exact per-item gram weights, macros, and data source',
      items: {
        type: 'OBJECT',
        properties: {
          name: {
            type: 'STRING',
            description: 'Ingredient name (e.g., Whole Wheat Chapati, Desi Ghee, Boiled Egg)',
          },
          quantity: {
            type: 'NUMBER',
            description: 'Count or amount in the chosen unit',
          },
          unit: {
            type: 'STRING',
            description: 'Human unit (e.g., "piece", "chapati", "tsp", "tbsp", "bowl", "ml", "g")',
          },
          weightGrams: { type: 'NUMBER', description: 'Total weight of this ingredient in grams' },
          protein: { type: 'NUMBER', description: 'Protein in grams (1 decimal place)' },
          carbs: { type: 'NUMBER', description: 'Carbohydrates in grams (1 decimal place)' },
          fats: { type: 'NUMBER', description: 'Fats in grams (1 decimal place)' },
          source: {
            type: 'STRING',
            description: 'Source database: "ICMR-NIN IFCT 2017", "INDB", or "USDA"',
          },
        },
        required: ['name', 'quantity', 'unit', 'weightGrams', 'protein', 'carbs', 'fats', 'source'],
      },
    },
    healthTips: {
      type: 'STRING',
      description: 'Clinical sports nutrition tip specific to this meal composition',
    },
  },
  required: ['foodName', 'ingredientItems', 'healthTips'],
};

const QUICK_ESTIMATE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    weightGrams: { type: 'NUMBER', description: 'Total combined weight in grams across all components' },
    proteinGrams: { type: 'NUMBER', description: 'Total protein in grams (1 decimal place)' },
    carbsGrams: { type: 'NUMBER', description: 'Total carbohydrates in grams (1 decimal place)' },
    fatsGrams: { type: 'NUMBER', description: 'Total fats in grams (1 decimal place)' },
    breakdownSummary: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description:
        'Concise itemized assumptions with gram/ml weights, e.g. ["2 whole eggs (100g)", "1 tsp cooking oil (5g)", "3 brown bread slices (90g)"]',
    },
  },
  required: ['weightGrams', 'proteinGrams', 'carbsGrams', 'fatsGrams', 'breakdownSummary'],
};

const INGREDIENT_LOOKUP_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      description:
        'Parsed ingredient items with per-100g ICMR-NIN IFCT 2017 or USDA FoodData Central macros and standard unit weights',
      items: {
        type: 'OBJECT',
        properties: {
          name: {
            type: 'STRING',
            description: 'Clean ingredient name (e.g., Egg Omelette, Whole Wheat Chapati, Desi Ghee)',
          },
          defaultUnit: {
            type: 'STRING',
            description: 'Human portion unit (e.g., "omelette", "roti", "tsp", "tbsp", "katori", "slice", "glass", "g")',
          },
          unitWeightGrams: {
            type: 'NUMBER',
            description: 'Standard weight in grams for 1 defaultUnit (e.g., 100 for 1 omelette, 35 for 1 roti, 5 for 1 tsp ghee)',
          },
          quantity: {
            type: 'NUMBER',
            description: 'Numeric quantity requested by the user in defaultUnit (e.g., 1, 3, 2)',
          },
          weightGrams: {
            type: 'NUMBER',
            description: 'Total weight in grams (quantity * unitWeightGrams)',
          },
          proteinPer100g: {
            type: 'NUMBER',
            description: 'Protein in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central',
          },
          carbsPer100g: {
            type: 'NUMBER',
            description: 'Carbohydrates in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central',
          },
          fatsPer100g: {
            type: 'NUMBER',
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

const INSIGHTS_SCHEMA = {
  type: 'ARRAY',
  items: { type: 'STRING' },
  description: '3 actionable nutrition tips',
};

type GeminiPart = { inlineData: { data: string; mimeType: string } } | { text: string };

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

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return trimmed;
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

    const sourceVal = String(item.source || 'ICMR-NIN IFCT 2017').trim() as any;
    const source = ['ICMR-NIN IFCT 2017', 'INDB', 'USDA'].includes(sourceVal) ? sourceVal : 'ICMR-NIN IFCT 2017';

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
      source,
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

async function callGeminiDirect(
  apiKey: string,
  parts: GeminiPart[],
  options: {
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
    temperature?: number;
    seed?: number;
    maxOutputTokens?: number;
    signal?: AbortSignal;
  }
): Promise<string> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiDirectAuthError('Please paste a valid Gemini API key.');
  }

  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.1,
  };
  if (options.responseMimeType) {
    generationConfig.responseMimeType = options.responseMimeType;
  }
  if (options.responseSchema) {
    generationConfig.responseSchema = options.responseSchema;
  }
  if (options.seed !== undefined) {
    generationConfig.seed = options.seed;
  }
  if (options.maxOutputTokens !== undefined) {
    generationConfig.maxOutputTokens = options.maxOutputTokens;
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig,
  };

  if (options.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: options.systemInstruction }],
    };
  }

  const response = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': trimmedKey,
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: number; message?: string; status?: string };
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  } | null;

  if (!response.ok) {
    const upstreamMsg = payload?.error?.message || '';
    const upstreamStatus = payload?.error?.status || '';
    const combined = `${upstreamStatus} ${upstreamMsg}`;
    if (
      response.status === 400 ||
      response.status === 401 ||
      response.status === 403 ||
      /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED/i.test(combined)
    ) {
      if (/api[_\s-]?key|permission|invalid|expired|unregistered/i.test(combined) || response.status === 401 || response.status === 403) {
        throw new GeminiDirectAuthError(
          'Invalid or expired Gemini API key. Check your key or switch to Manual Macros.'
        );
      }
    }
    if (response.status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(combined)) {
      throw new Error('Gemini API quota or rate limit exceeded for your key. Try again shortly.');
    }
    throw new Error(upstreamMsg || `Gemini API request failed (${response.status}).`);
  }

  const responseParts = payload?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(responseParts)
    ? responseParts
        .map((p) => p?.text || '')
        .join('')
        .trim()
    : '';

  if (!text) {
    throw new Error('Empty response received from Gemini AI.');
  }

  return text;
}

export async function verifyGeminiApiKeyDirect(apiKey: string, signal?: AbortSignal): Promise<void> {
  await callGeminiDirect(
    apiKey,
    [{ text: 'Reply with OK.' }],
    {
      temperature: 0.1,
      maxOutputTokens: 16,
      signal,
    }
  );
}

export async function estimateQuickMealDirect(
  apiKey: string,
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  const trimmed = foodDescription.trim();
  const prompt = `Estimate total weight and exact macros for this meal: "${trimmed}".
Account for standard Indian portions and realistic preparation fats (e.g., 1 tsp oil/ghee = 5g fat for an omelette or tadka if cooked, 1 brown bread slice = ~30g, 1 medium roti = ~35g, 1 glass milk = 250ml, 1 medium banana = ~115g peeled, 1 whole egg = 50g).
Return total weightGrams, proteinGrams (1 decimal), carbsGrams (1 decimal), fatsGrams (1 decimal), and a concise breakdownSummary array listing each assumed item with its weight.`;

  const text = await callGeminiDirect(apiKey, [{ text: prompt }], {
    systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
    responseMimeType: 'application/json',
    responseSchema: QUICK_ESTIMATE_SCHEMA,
    temperature: 0.1,
    seed: 42,
    signal,
  });

  const parsed = JSON.parse(stripJsonCodeFences(text)) as Record<string, unknown>;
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

export async function lookupIngredientNutritionDirect(
  apiKey: string,
  itemQuery: string,
  signal?: AbortSignal
): Promise<IngredientItem[]> {
  const cleanQuery = itemQuery.trim();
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

  const text = await callGeminiDirect(apiKey, [{ text: prompt }], {
    systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
    responseMimeType: 'application/json',
    responseSchema: INGREDIENT_LOOKUP_SCHEMA,
    temperature: 0.1,
    seed: 42,
    signal,
  });

  const parsed = JSON.parse(stripJsonCodeFences(text)) as { items?: Array<Record<string, unknown>> };
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  if (rawItems.length === 0) {
    throw new Error('Could not recognize that ingredient. Try describing the portion clearly.');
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

export async function analyzeFoodImageDirect(
  apiKey: string,
  imageBase64?: string,
  promptText?: string
): Promise<FoodAnalysisResult> {
  const cleanPrompt = typeof promptText === 'string' ? promptText.trim() : '';
  const parts: GeminiPart[] = [];
  if (imageBase64) {
    parts.push({ inlineData: extractImageInlineData(imageBase64) });
  }
  const userPrompt = cleanPrompt
    ? `Analyze this meal description using IFCT/USDA per-100g nutrition standards: "${cleanPrompt}". Break down every composite item into individual ingredients (separating bread/roti, ghee/butter/oil, eggs, milk, sugar, rice, curries) with realistic gram weights and 1-decimal macros.`
    : `Analyze this food image using IFCT/USDA per-100g nutrition standards. Identify the meal and decompose every visible and implied preparation ingredient (e.g., roti/rice, cooking oil/ghee/butter, protein, sides, beverages) with realistic gram weights and 1-decimal macros.`;
  parts.push({ text: userPrompt });

  const text = await callGeminiDirect(apiKey, parts, {
    systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
    responseMimeType: 'application/json',
    responseSchema: FOOD_ANALYSIS_SCHEMA,
    temperature: 0.1,
    seed: 42,
  });

  const parsedData = JSON.parse(stripJsonCodeFences(text)) as Record<string, unknown>;
  return normalizeFoodResponse(parsedData);
}

export async function refineFoodAnalysisDirect(
  apiKey: string,
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  const cleanNote = refinementNote.trim();
  const parts: GeminiPart[] = [];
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

  const text = await callGeminiDirect(apiKey, parts, {
    systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
    responseMimeType: 'application/json',
    responseSchema: FOOD_ANALYSIS_SCHEMA,
    temperature: 0.1,
    seed: 42,
  });

  const parsedData = JSON.parse(stripJsonCodeFences(text)) as Record<string, unknown>;
  return normalizeFoodResponse(parsedData);
}

export async function fetchNutritionInsightsDirect(
  apiKey: string,
  userProfile: UserProfile,
  loggedMeals: MealItem[],
  signal?: AbortSignal
): Promise<{ tips: string[] }> {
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

  const text = await callGeminiDirect(apiKey, [{ text: prompt }], {
    systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
    responseMimeType: 'application/json',
    responseSchema: INSIGHTS_SCHEMA,
    temperature: 0.2,
    seed: 42,
    signal,
  });

  const parsed = JSON.parse(stripJsonCodeFences(text));
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Unexpected response format from Gemini AI.');
  }
  return { tips: parsed.map((t) => String(t)) };
}
