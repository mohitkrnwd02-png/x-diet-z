var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_http = __toESM(require("http"), 1);
var import_url = require("url");
var import_path = __toESM(require("path"), 1);
var import_vite = require("vite");
var import_dotenv = __toESM(require("dotenv"), 1);

// server/gemini.ts
var import_genai = require("@google/genai");
var GEMINI_MODEL = "gemini-3.5-flash-lite";
var GeminiServerError = class extends Error {
  constructor(status, message) {
    super(message);
    this.name = "GeminiServerError";
    this.status = status;
  }
};
var cachedClient = null;
var cachedApiKey = "";
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (!apiKey) {
    throw new GeminiServerError(
      500,
      "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets."
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new import_genai.GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedClient;
}
function round1(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10) / 10;
}
function calculateAtwaterCalories(protein, carbs, fats) {
  const p = Number(protein) || 0;
  const c = Number(carbs) || 0;
  const f = Number(fats) || 0;
  return Math.max(0, Math.round(p * 4 + c * 4 + f * 9));
}
function isRetryableError(err) {
  const record = err;
  const status = Number(record?.status || record?.code);
  if (status >= 500 && status < 600) return true;
  const msg = String(record?.message || err || "");
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|network|temporarily unavailable|internal error/i.test(msg);
}
async function withRetry(fn, retries = 1) {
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
function mapUpstreamGeminiError(err, fallbackMessage) {
  if (err instanceof GeminiServerError) {
    throw err;
  }
  const record = err;
  const status = Number(record?.status || record?.code);
  const msg = String(record?.message || (err instanceof Error ? err.message : "") || "");
  if (status === 400 || status === 403 || /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED/i.test(msg)) {
    if (/api[_\s-]?key|permission[_\s-]?denied|expired|invalid/i.test(msg)) {
      throw new GeminiServerError(
        status === 400 ? 400 : 403,
        "The server Gemini API key was rejected or expired. Please check GEMINI_API_KEY in Settings > Secrets."
      );
    }
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    throw new GeminiServerError(
      429,
      "Gemini API rate limit or quota exceeded. Please try again shortly or check quota in Settings > Secrets."
    );
  }
  if (status === 404 || /NOT_FOUND/i.test(msg)) {
    throw new GeminiServerError(404, msg || "Requested Gemini model was not found.");
  }
  const safeStatus = Number.isFinite(status) && status >= 400 && status < 600 ? status : 502;
  throw new GeminiServerError(safeStatus, msg || fallbackMessage);
}
var CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION = `You are a board-certified Clinical Sports Nutritionist and Dietary Analyst.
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
var FOOD_ANALYSIS_SCHEMA = {
  type: import_genai.Type.OBJECT,
  properties: {
    foodName: { type: import_genai.Type.STRING, description: "Concise descriptive name of the full meal or dish" },
    ingredientItems: {
      type: import_genai.Type.ARRAY,
      description: "Decomposed list of individual ingredients with exact per-item gram weights and macros",
      items: {
        type: import_genai.Type.OBJECT,
        properties: {
          name: {
            type: import_genai.Type.STRING,
            description: "Ingredient name (e.g., Whole Wheat Chapati, Desi Ghee, Boiled Egg)"
          },
          quantity: {
            type: import_genai.Type.NUMBER,
            description: "Count or amount in the chosen unit (e.g., 2 for 2 rotis, 1 for 1 tsp, or 150 for 150g)"
          },
          unit: {
            type: import_genai.Type.STRING,
            description: 'Human unit (e.g., "piece", "chapati", "tsp", "tbsp", "bowl", "ml", "g")'
          },
          weightGrams: { type: import_genai.Type.NUMBER, description: "Total weight of this ingredient in grams" },
          protein: { type: import_genai.Type.NUMBER, description: "Protein in grams (1 decimal place)" },
          carbs: { type: import_genai.Type.NUMBER, description: "Carbohydrates in grams (1 decimal place)" },
          fats: { type: import_genai.Type.NUMBER, description: "Fats in grams (1 decimal place)" }
        },
        required: ["name", "quantity", "unit", "weightGrams", "protein", "carbs", "fats"]
      }
    },
    healthTips: {
      type: import_genai.Type.STRING,
      description: "Clinical sports nutrition tip specific to this meal composition"
    }
  },
  required: ["foodName", "ingredientItems", "healthTips"]
};
var QUICK_ESTIMATE_SCHEMA = {
  type: import_genai.Type.OBJECT,
  properties: {
    weightGrams: { type: import_genai.Type.NUMBER, description: "Total combined weight in grams across all components" },
    proteinGrams: { type: import_genai.Type.NUMBER, description: "Total protein in grams (1 decimal place)" },
    carbsGrams: { type: import_genai.Type.NUMBER, description: "Total carbohydrates in grams (1 decimal place)" },
    fatsGrams: { type: import_genai.Type.NUMBER, description: "Total fats in grams (1 decimal place)" },
    breakdownSummary: {
      type: import_genai.Type.ARRAY,
      items: { type: import_genai.Type.STRING },
      description: 'Concise itemized assumptions with gram/ml weights, e.g. ["2 whole eggs (100g)", "1 tsp cooking oil (5g)", "3 brown bread slices (90g)"]'
    }
  },
  required: ["weightGrams", "proteinGrams", "carbsGrams", "fatsGrams", "breakdownSummary"]
};
var INGREDIENT_LOOKUP_SCHEMA = {
  type: import_genai.Type.OBJECT,
  properties: {
    items: {
      type: import_genai.Type.ARRAY,
      description: "Parsed ingredient items with per-100g ICMR-NIN IFCT 2017 or USDA FoodData Central macros and standard unit weights",
      items: {
        type: import_genai.Type.OBJECT,
        properties: {
          name: {
            type: import_genai.Type.STRING,
            description: "Clean ingredient name (e.g., Egg Omelette, Whole Wheat Chapati, Desi Ghee)"
          },
          defaultUnit: {
            type: import_genai.Type.STRING,
            description: 'Human portion unit (e.g., "omelette", "roti", "tsp", "tbsp", "katori", "slice", "glass", "g")'
          },
          unitWeightGrams: {
            type: import_genai.Type.NUMBER,
            description: "Standard weight in grams for 1 defaultUnit (e.g., 100 for 1 omelette, 35 for 1 roti, 5 for 1 tsp ghee)"
          },
          quantity: {
            type: import_genai.Type.NUMBER,
            description: "Numeric quantity requested by the user in defaultUnit (e.g., 1, 3, 2)"
          },
          weightGrams: {
            type: import_genai.Type.NUMBER,
            description: "Total weight in grams (quantity * unitWeightGrams)"
          },
          proteinPer100g: {
            type: import_genai.Type.NUMBER,
            description: "Protein in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central"
          },
          carbsPer100g: {
            type: import_genai.Type.NUMBER,
            description: "Carbohydrates in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central"
          },
          fatsPer100g: {
            type: import_genai.Type.NUMBER,
            description: "Fats in grams per 100g based on ICMR-NIN IFCT 2017 or USDA FoodData Central"
          }
        },
        required: [
          "name",
          "defaultUnit",
          "unitWeightGrams",
          "quantity",
          "weightGrams",
          "proteinPer100g",
          "carbsPer100g",
          "fatsPer100g"
        ]
      }
    }
  },
  required: ["items"]
};
function extractImageInlineData(imageBase64) {
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.*)$/s.exec(imageBase64);
  if (match) {
    return {
      mimeType: match[1] || "image/jpeg",
      data: match[2]
    };
  }
  return {
    mimeType: "image/jpeg",
    data: imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "")
  };
}
function normalizeFoodResponse(raw) {
  const rawItems = Array.isArray(raw?.ingredientItems) ? raw.ingredientItems : [];
  const ingredientItems = rawItems.map((itemRaw, idx) => {
    const item = itemRaw && typeof itemRaw === "object" ? itemRaw : {};
    const weightGrams2 = Math.max(0, round1(Number(item.weightGrams) || 0));
    const quantity = Math.max(0, round1(item.quantity !== void 0 ? Number(item.quantity) : 1));
    const unit = String(item.unit || "g").trim() || "g";
    const protein2 = round1(Number(item.protein) || 0);
    const carbs2 = round1(Number(item.carbs) || 0);
    const fats2 = round1(Number(item.fats) || 0);
    const calories2 = calculateAtwaterCalories(protein2, carbs2, fats2);
    const safeWeight = weightGrams2 > 0 ? weightGrams2 : 1;
    const safeQuantity = quantity > 0 ? quantity : 1;
    return {
      id: `ing_${Date.now()}_${idx}`,
      name: String(item.name || `Ingredient ${idx + 1}`).trim(),
      quantity,
      unit,
      weightGrams: weightGrams2,
      protein: protein2,
      carbs: carbs2,
      fats: fats2,
      calories: calories2,
      proteinPerGram: protein2 / safeWeight,
      carbsPerGram: carbs2 / safeWeight,
      fatsPerGram: fats2 / safeWeight,
      gramsPerUnit: weightGrams2 / safeQuantity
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
    foodName: String(raw?.foodName || "Analyzed Meal").trim(),
    weightGrams,
    protein,
    carbs,
    fats,
    calories,
    ingredients: ingredientItems.map((i) => `${i.name} (${i.weightGrams}g)`),
    ingredientItems,
    healthTips: String(
      raw?.healthTips || "Balance this meal with fiber-rich vegetables and adequate hydration."
    )
  };
}
async function estimateQuickMealServer(foodDescription) {
  const trimmed = foodDescription.trim();
  if (!trimmed) {
    throw new GeminiServerError(400, "Please enter a food name or meal description.");
  }
  const ai = getGeminiClient();
  const prompt = `Estimate total weight and exact macros for this meal: "${trimmed}".
Account for standard Indian portions and realistic preparation fats (e.g., 1 tsp oil/ghee = 5g fat for an omelette or tadka if cooked, 1 brown bread slice = ~30g, 1 medium roti = ~35g, 1 glass milk = 250ml, 1 medium banana = ~115g peeled, 1 whole egg = 50g).
Return total weightGrams, proteinGrams (1 decimal), carbsGrams (1 decimal), fatsGrams (1 decimal), and a concise breakdownSummary array listing each assumed item with its weight.`;
  try {
    const aiResponse = await withRetry(
      () => ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: QUICK_ESTIMATE_SCHEMA,
          temperature: 0.1,
          seed: 42
        }
      })
    );
    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, "No nutrition estimate returned from AI.");
    }
    const parsed = JSON.parse(text);
    const weightGrams = round1(Number(parsed.weightGrams) || 0);
    const proteinGrams = round1(Number(parsed.proteinGrams) || 0);
    const carbsGrams = round1(Number(parsed.carbsGrams) || 0);
    const fatsGrams = round1(Number(parsed.fatsGrams) || 0);
    const calories = calculateAtwaterCalories(proteinGrams, carbsGrams, fatsGrams);
    const breakdownSummary = Array.isArray(parsed.breakdownSummary) ? parsed.breakdownSummary.map((s) => String(s).trim()).filter(Boolean) : [];
    return {
      weightGrams,
      proteinGrams,
      carbsGrams,
      fatsGrams,
      calories,
      breakdownSummary
    };
  } catch (err) {
    mapUpstreamGeminiError(err, "Failed to estimate macros with AI.");
  }
}
async function analyzeFoodImageServer(imageBase64, promptText) {
  const cleanPrompt = typeof promptText === "string" ? promptText.trim() : "";
  if (!imageBase64 && !cleanPrompt) {
    throw new GeminiServerError(400, "Please provide either an image or a food description.");
  }
  const ai = getGeminiClient();
  const parts = [];
  if (imageBase64) {
    parts.push({ inlineData: extractImageInlineData(imageBase64) });
  }
  const userPrompt = cleanPrompt ? `Analyze this meal description using IFCT/USDA per-100g nutrition standards: "${cleanPrompt}". Break down every composite item into individual ingredients (separating bread/roti, ghee/butter/oil, eggs, milk, sugar, rice, curries) with realistic gram weights and 1-decimal macros.` : `Analyze this food image using IFCT/USDA per-100g nutrition standards. Identify the meal and decompose every visible and implied preparation ingredient (e.g., roti/rice, cooking oil/ghee/butter, protein, sides, beverages) with realistic gram weights and 1-decimal macros.`;
  parts.push({ text: userPrompt });
  try {
    const aiResponse = await withRetry(
      () => ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: FOOD_ANALYSIS_SCHEMA,
          temperature: 0.1,
          seed: 42
        }
      })
    );
    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, "No response generated from Gemini AI.");
    }
    const parsedData = JSON.parse(text);
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapUpstreamGeminiError(err, "Failed to analyze food with Gemini AI.");
  }
}
async function refineFoodAnalysisServer(currentAnalysis, refinementNote, imageBase64) {
  const cleanNote = refinementNote.trim();
  if (!cleanNote) {
    throw new GeminiServerError(400, "Please enter a refinement note or ingredient to add.");
  }
  const ai = getGeminiClient();
  const parts = [];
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
      fats: i.fats
    }))
  };
  parts.push({
    text: `Current meal breakdown: ${JSON.stringify(currentSummary)}
User refinement note: "${cleanNote}"

Update the meal breakdown accurately using IFCT/USDA per-100g standards to incorporate the user's note (e.g., add missing ingredients like ghee/oil/milk/eggs, modify quantities/weights, or swap an ingredient). Keep all unaffected existing ingredients accurate. Update foodName and healthTips if appropriate.`
  });
  try {
    const aiResponse = await withRetry(
      () => ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: FOOD_ANALYSIS_SCHEMA,
          temperature: 0.1,
          seed: 42
        }
      })
    );
    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, "No response generated while refining meal.");
    }
    const parsedData = JSON.parse(text);
    return normalizeFoodResponse(parsedData);
  } catch (err) {
    mapUpstreamGeminiError(err, "Failed to refine meal breakdown.");
  }
}
async function fetchNutritionInsightsServer(userProfile, loggedMeals) {
  const ai = getGeminiClient();
  const compactMeals = loggedMeals.slice(0, 60).map((m) => ({
    category: m.category,
    foodName: m.foodName,
    weightGrams: m.weightGrams,
    calories: m.calories,
    protein: m.protein,
    carbs: m.carbs,
    fats: m.fats
  }));
  const goal = String(userProfile?.goal || "maintain");
  const calorieTarget = Number(userProfile?.calorieTarget) || 2e3;
  const proteinTarget = Number(userProfile?.proteinTarget) || 120;
  const prompt = `Based on the user profile (Goal: ${goal}, Daily Calorie Target: ${calorieTarget} kcal, Protein Target: ${proteinTarget}g) and today's logged meals (${JSON.stringify(compactMeals)}), provide 3 concise, clinically grounded, actionable nutritional tips and feedback referencing their macro balance. Return as JSON array of strings.`;
  const responseSchema = {
    type: import_genai.Type.ARRAY,
    items: { type: import_genai.Type.STRING },
    description: "3 actionable nutrition tips"
  };
  try {
    const aiResponse = await withRetry(
      () => ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema,
          temperature: 0.2,
          seed: 42
        }
      })
    );
    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, "No nutrition insights returned from Gemini AI.");
    }
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new GeminiServerError(502, "Unexpected response format from Gemini AI.");
    }
    return { tips: parsed.map((t) => String(t)) };
  } catch (err) {
    mapUpstreamGeminiError(err, "Failed to generate nutrition insights with Gemini AI.");
  }
}
var INGREDIENT_LOOKUP_MODEL = "gemini-3.5-flash-lite";
async function lookupIngredientNutritionServer(itemQuery) {
  const cleanQuery = itemQuery.trim();
  if (!cleanQuery) {
    throw new GeminiServerError(400, "Please enter an ingredient or food item to add.");
  }
  const ai = getGeminiClient();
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
    const aiResponse = await withRetry(
      () => ai.models.generateContent({
        model: INGREDIENT_LOOKUP_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: INGREDIENT_LOOKUP_SCHEMA,
          temperature: 0.1,
          seed: 42
        }
      })
    );
    const text = aiResponse.text;
    if (!text) {
      throw new GeminiServerError(502, "No nutrition data returned from Gemini AI.");
    }
    const parsed = JSON.parse(text);
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    if (rawItems.length === 0) {
      throw new GeminiServerError(502, "Could not recognize that ingredient. Try describing the portion clearly.");
    }
    return rawItems.map((raw, idx) => {
      const proteinPer100g = Math.max(0, Number(raw.proteinPer100g) || 0);
      const carbsPer100g = Math.max(0, Number(raw.carbsPer100g) || 0);
      const fatsPer100g = Math.max(0, Number(raw.fatsPer100g) || 0);
      const defaultUnit = String(raw.defaultUnit || "serving").trim() || "serving";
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
        gramsPerUnit: unitWeightGrams
      };
    });
  } catch (err) {
    mapUpstreamGeminiError(err, "Failed to look up ingredient nutrition.");
  }
}

// server.ts
var import_meta = {};
import_dotenv.default.config();
var __dirname = import_path.default.dirname((0, import_url.fileURLToPath)(import_meta.url));
function handleApiError(res, err, fallbackMessage) {
  if (err instanceof GeminiServerError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}
async function startServer() {
  const app = (0, import_express.default)();
  const httpServer = import_http.default.createServer(app);
  app.use(import_express.default.json({ limit: "10mb" }));
  app.post("/api/gemini/quick-estimate", async (req, res) => {
    try {
      const foodDescription = req.body?.foodDescription;
      if (typeof foodDescription !== "string" || !foodDescription.trim()) {
        res.status(400).json({ error: "Please enter a food name or meal description." });
        return;
      }
      if (foodDescription.length > 1e3) {
        res.status(400).json({ error: "Food description is too long (max 1000 characters)." });
        return;
      }
      const result = await estimateQuickMealServer(foodDescription);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, "Failed to estimate macros with AI.");
    }
  });
  app.post("/api/gemini/analyze-food", async (req, res) => {
    try {
      const imageBase64 = req.body?.imageBase64;
      const promptText = req.body?.promptText;
      if (imageBase64 !== void 0 && typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Invalid image payload." });
        return;
      }
      if (promptText !== void 0 && typeof promptText !== "string") {
        res.status(400).json({ error: "Invalid prompt text payload." });
        return;
      }
      if (typeof promptText === "string" && promptText.length > 2e3) {
        res.status(400).json({ error: "Food description is too long (max 2000 characters)." });
        return;
      }
      if (!imageBase64 && (!promptText || !promptText.trim())) {
        res.status(400).json({ error: "Please provide either an image or a food description." });
        return;
      }
      const result = await analyzeFoodImageServer(imageBase64, promptText);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, "Failed to analyze food with Gemini AI.");
    }
  });
  app.post("/api/gemini/refine-food", async (req, res) => {
    try {
      const currentAnalysis = req.body?.currentAnalysis;
      const refinementNote = req.body?.refinementNote;
      const imageBase64 = req.body?.imageBase64;
      if (!currentAnalysis || typeof currentAnalysis !== "object") {
        res.status(400).json({ error: "Invalid currentAnalysis payload." });
        return;
      }
      if (typeof refinementNote !== "string" || !refinementNote.trim()) {
        res.status(400).json({ error: "Please enter a refinement note or ingredient to add." });
        return;
      }
      if (refinementNote.length > 1e3) {
        res.status(400).json({ error: "Refinement note is too long (max 1000 characters)." });
        return;
      }
      if (imageBase64 !== void 0 && typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Invalid image payload." });
        return;
      }
      const result = await refineFoodAnalysisServer(currentAnalysis, refinementNote, imageBase64);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, "Failed to refine meal breakdown.");
    }
  });
  app.post("/api/gemini/insights", async (req, res) => {
    try {
      const userProfile = req.body?.userProfile;
      const loggedMeals = req.body?.loggedMeals;
      if (!userProfile || typeof userProfile !== "object") {
        res.status(400).json({ error: "Invalid userProfile payload." });
        return;
      }
      if (!Array.isArray(loggedMeals)) {
        res.status(400).json({ error: "Invalid loggedMeals payload." });
        return;
      }
      const result = await fetchNutritionInsightsServer(userProfile, loggedMeals);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, "Failed to generate nutrition insights.");
    }
  });
  app.post("/api/gemini/lookup-ingredient", async (req, res) => {
    try {
      const itemQuery = req.body?.itemQuery;
      if (typeof itemQuery !== "string" || !itemQuery.trim()) {
        res.status(400).json({ error: "Please enter an ingredient or food item to add." });
        return;
      }
      if (itemQuery.length > 500) {
        res.status(400).json({ error: "Item description is too long (max 500 characters)." });
        return;
      }
      const items = await lookupIngredientNutritionServer(itemQuery);
      res.json({ items });
    } catch (err) {
      handleApiError(res, err, "Failed to look up ingredient nutrition.");
    }
  });
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });
  if (process.env.NODE_ENV !== "production") {
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    const vite = await (0, import_vite.createServer)({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.resolve(__dirname, "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (_, res) => {
      res.sendFile(import_path.default.resolve(distPath, "index.html"));
    });
  }
  const port = Number(process.env.PORT || 3e3);
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}
startServer();
