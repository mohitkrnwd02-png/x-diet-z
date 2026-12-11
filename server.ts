import express from 'express';
import http from 'http';
import { fileURLToPath } from 'url';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
          name: { type: Type.STRING, description: 'Ingredient name (e.g., Whole Wheat Chapati, Desi Ghee, Boiled Egg)' },
          quantity: { type: Type.NUMBER, description: 'Count or amount in the chosen unit (e.g., 2 for 2 rotis, 1 for 1 tsp, or 150 for 150g)' },
          unit: { type: Type.STRING, description: 'Human unit (e.g., "piece", "chapati", "tsp", "tbsp", "bowl", "ml", "g")' },
          weightGrams: { type: Type.NUMBER, description: 'Total weight of this ingredient in grams' },
          protein: { type: Type.NUMBER, description: 'Protein in grams (1 decimal place)' },
          carbs: { type: Type.NUMBER, description: 'Carbohydrates in grams (1 decimal place)' },
          fats: { type: Type.NUMBER, description: 'Fats in grams (1 decimal place)' },
        },
        required: ['name', 'quantity', 'unit', 'weightGrams', 'protein', 'carbs', 'fats'],
      },
    },
    healthTips: { type: Type.STRING, description: 'Clinical sports nutrition tip specific to this meal composition' },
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
      description: 'Concise itemized assumptions with gram/ml weights, e.g. ["2 whole eggs (100g)", "1 tsp cooking oil (5g)", "3 brown bread slices (90g)"]',
    },
  },
  required: ['weightGrams', 'proteinGrams', 'carbsGrams', 'fatsGrams', 'breakdownSummary'],
};

function round1(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10) / 10;
}

function atwaterCalories(protein: number, carbs: number, fats: number): number {
  return Math.max(0, Math.round(protein * 4 + carbs * 4 + fats * 9));
}

function normalizeFoodResponse(raw: any) {
  const rawItems: any[] = Array.isArray(raw?.ingredientItems) ? raw.ingredientItems : [];
  const ingredientItems = rawItems.map((item, idx) => {
    const weightGrams = Math.max(0, round1(item.weightGrams));
    const quantity = Math.max(0, round1(item.quantity ?? 1));
    const unit = String(item.unit || 'g').trim() || 'g';
    const protein = round1(item.protein);
    const carbs = round1(item.carbs);
    const fats = round1(item.fats);
    const calories = atwaterCalories(protein, carbs, fats);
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
  const calories = atwaterCalories(rawProtein, rawCarbs, rawFats);

  return {
    foodName: String(raw?.foodName || 'Analyzed Meal').trim(),
    weightGrams,
    protein,
    carbs,
    fats,
    calories,
    ingredients: ingredientItems.map((i) => `${i.name} (${i.weightGrams}g)`),
    ingredientItems,
    healthTips: String(raw?.healthTips || 'Balance this meal with fiber-rich vegetables and adequate hydration.'),
  };
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

class RequestValidationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new RequestValidationError(
      500,
      'GEMINI_API_KEY is not configured on the server.'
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

function extractSafeImageInlineData(
  imageBase64: unknown,
  requestedMimeType?: unknown
): { data: string; mimeType: string } {
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    throw new RequestValidationError(400, 'Invalid image payload.');
  }

  let mimeType =
    typeof requestedMimeType === 'string' && requestedMimeType.trim()
      ? requestedMimeType.trim().toLowerCase()
      : 'image/jpeg';
  let data = imageBase64.trim();

  const dataUrlMatch = /^data:([^;]+);base64,(.*)$/s.exec(data);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].trim().toLowerCase();
    data = dataUrlMatch[2].trim();
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new RequestValidationError(400, 'Unsupported image format.');
  }

  if (!data || data.length > 10_000_000) {
    throw new RequestValidationError(400, 'Image payload is empty or exceeds size limit.');
  }

  return { data, mimeType };
}

function handleGeminiRouteError(
  res: express.Response,
  error: unknown,
  fallbackMessage: string
) {
  if (error instanceof RequestValidationError) {
    return res.status(error.status).json({ error: error.message });
  }

  const record = error as { status?: number; code?: number | string; message?: string };
  const rawStatus = Number(record?.status || record?.code);
  const rawMessage = typeof record?.message === 'string' ? record.message : '';

  if (rawStatus === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return res
      .status(429)
      .json({ error: 'Gemini API rate limit reached. Please try again shortly.' });
  }

  if (
    rawStatus === 400 ||
    rawStatus === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage)
  ) {
    return res.status(rawStatus === 403 ? 403 : 400).json({
      error:
        'Gemini API request was rejected. Please verify the server GEMINI_API_KEY configuration in Settings > Secrets.',
    });
  }

  if (rawStatus === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return res.status(404).json({ error: 'Configured Gemini model was not found.' });
  }

  console.error(fallbackMessage, error);
  return res.status(500).json({ error: rawMessage || fallbackMessage });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '10mb' }));

  // API route for fast Quick Add macro estimation using IFCT/USDA & Indian portions
  app.post('/api/quick-estimate', async (req, res) => {
    try {
      const { foodDescription } = req.body ?? {};
      if (typeof foodDescription !== 'string' || !foodDescription.trim()) {
        throw new RequestValidationError(400, 'Please enter a food name or meal description.');
      }
      const trimmedDescription = foodDescription.trim().slice(0, 2000);
      const ai = getServerGeminiClient();

      const prompt = `Estimate total weight and exact macros for this meal: "${trimmedDescription}".
Account for standard Indian portions and realistic preparation fats (e.g., 1 tsp oil/ghee = 5g fat for an omelette or tadka if cooked, 1 brown bread slice = ~30g, 1 medium roti = ~35g, 1 glass milk = 250ml, 1 medium banana = ~115g peeled, 1 whole egg = 50g).
Return total weightGrams, proteinGrams (1 decimal), carbsGrams (1 decimal), fatsGrams (1 decimal), and a concise breakdownSummary array listing each assumed item with its weight.`;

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

      const text = aiResponse.text;
      if (!text) {
        throw new Error('No nutrition estimate returned from AI.');
      }

      const parsed = JSON.parse(text);
      const weightGrams = round1(parsed.weightGrams);
      const proteinGrams = round1(parsed.proteinGrams);
      const carbsGrams = round1(parsed.carbsGrams);
      const fatsGrams = round1(parsed.fatsGrams);
      const calories = atwaterCalories(proteinGrams, carbsGrams, fatsGrams);
      const breakdownSummary: string[] = Array.isArray(parsed.breakdownSummary)
        ? parsed.breakdownSummary.map((s: any) => String(s).trim()).filter(Boolean)
        : [];

      res.json({
        weightGrams,
        proteinGrams,
        carbsGrams,
        fatsGrams,
        calories,
        breakdownSummary,
      });
    } catch (error: unknown) {
      handleGeminiRouteError(res, error, 'Failed to estimate meal macros.');
    }
  });

  // API route for food analysis using Gemini with IFCT/USDA anchoring & deterministic temp 0.1
  app.post('/api/analyze-food', async (req, res) => {
    try {
      const { imageBase64, mimeType, promptText } = req.body ?? {};
      const cleanPrompt = typeof promptText === 'string' ? promptText.trim().slice(0, 4000) : '';

      if (!imageBase64 && !cleanPrompt) {
        throw new RequestValidationError(400, 'Please provide either an image or a food description.');
      }

      const ai = getServerGeminiClient();
      const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];

      if (imageBase64) {
        parts.push({
          inlineData: extractSafeImageInlineData(imageBase64, mimeType),
        });
      }

      const userPrompt = cleanPrompt
        ? `Analyze this meal description using IFCT/USDA per-100g nutrition standards: "${cleanPrompt}". Break down every composite item into individual ingredients (separating bread/roti, ghee/butter/oil, eggs, milk, sugar, rice, curries) with realistic gram weights and 1-decimal macros.`
        : `Analyze this food image using IFCT/USDA per-100g nutrition standards. Identify the meal and decompose every visible and implied preparation ingredient (e.g., roti/rice, cooking oil/ghee/butter, protein, sides, beverages) with realistic gram weights and 1-decimal macros.`;

      parts.push({ text: userPrompt });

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

      const parsedData = JSON.parse(text);
      res.json(normalizeFoodResponse(parsedData));
    } catch (error: unknown) {
      handleGeminiRouteError(res, error, 'Failed to analyze food.');
    }
  });

  // API route for refining an analyzed meal with a user note or missing ingredient
  app.post('/api/refine-food', async (req, res) => {
    try {
      const { currentAnalysis, refinementNote, imageBase64, mimeType } = req.body ?? {};

      if (typeof refinementNote !== 'string' || !refinementNote.trim()) {
        throw new RequestValidationError(400, 'Please enter a refinement note or ingredient to add.');
      }
      const cleanNote = refinementNote.trim().slice(0, 2000);
      const ai = getServerGeminiClient();

      const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];
      if (imageBase64) {
        parts.push({
          inlineData: extractSafeImageInlineData(imageBase64, mimeType),
        });
      }

      const currentSummary = {
        foodName: typeof currentAnalysis?.foodName === 'string' ? currentAnalysis.foodName.slice(0, 200) : '',
        ingredientItems: Array.isArray(currentAnalysis?.ingredientItems)
          ? currentAnalysis.ingredientItems.slice(0, 50).map((i: any) => ({
              name: String(i?.name ?? '').slice(0, 120),
              quantity: round1(i?.quantity),
              unit: String(i?.unit ?? 'g').slice(0, 30),
              weightGrams: round1(i?.weightGrams),
              protein: round1(i?.protein),
              carbs: round1(i?.carbs),
              fats: round1(i?.fats),
            }))
          : [],
      };

      parts.push({
        text: `Current meal breakdown: ${JSON.stringify(currentSummary)}
User refinement note: "${cleanNote}"

Update the meal breakdown accurately using IFCT/USDA per-100g standards to incorporate the user's note (e.g., add missing ingredients like ghee/oil/milk/eggs, modify quantities/weights, or swap an ingredient). Keep all unaffected existing ingredients accurate. Update foodName and healthTips if appropriate.`,
      });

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

      const parsedData = JSON.parse(text);
      res.json(normalizeFoodResponse(parsedData));
    } catch (error: unknown) {
      handleGeminiRouteError(res, error, 'Failed to refine meal breakdown.');
    }
  });

  // AI Insights route
  app.post('/api/nutrition-insights', async (req, res) => {
    try {
      const { userProfile, loggedMeals } = req.body ?? {};
      const ai = getServerGeminiClient();

      const safeProfile = {
        goal: typeof userProfile?.goal === 'string' ? userProfile.goal.slice(0, 40) : 'maintain',
        calorieTarget: Math.max(0, Math.round(Number(userProfile?.calorieTarget) || 2000)),
        proteinTarget: Math.max(0, Math.round(Number(userProfile?.proteinTarget) || 120)),
      };

      const safeMeals = Array.isArray(loggedMeals)
        ? loggedMeals.slice(0, 40).map((m: any) => ({
            category: String(m?.category ?? '').slice(0, 30),
            foodName: String(m?.foodName ?? '').slice(0, 120),
            weightGrams: round1(m?.weightGrams),
            calories: Math.max(0, Math.round(Number(m?.calories) || 0)),
            protein: round1(m?.protein),
            carbs: round1(m?.carbs),
            fats: round1(m?.fats),
          }))
        : [];

      const prompt = `Based on the user profile (Goal: ${safeProfile.goal}, Daily Calorie Target: ${safeProfile.calorieTarget} kcal, Protein Target: ${safeProfile.proteinTarget}g) and today's logged meals (${JSON.stringify(safeMeals)}), provide 3 concise, clinically grounded, actionable nutritional tips and feedback referencing their macro balance. Return as JSON array of strings.`;

      const responseSchema: Schema = {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '3 actionable nutrition tips',
      };

      const aiResponse = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: CLINICAL_NUTRITIONIST_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: responseSchema,
          temperature: 0.2,
          seed: 42,
        },
      });

      const text = aiResponse.text;
      if (!text) {
        throw new Error('No nutrition insights returned from AI.');
      }

      const parsed = JSON.parse(text);
      const tips = Array.isArray(parsed) ? parsed.map((t) => String(t).trim()).filter(Boolean) : [];
      if (tips.length === 0) {
        throw new Error('Empty nutrition insights returned from AI.');
      }

      res.json({ tips });
    } catch (error: unknown) {
      handleGeminiRouteError(res, error, 'Failed to generate nutrition insights.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    // HMR is disabled in AI Studio previews; serve a WebSocket-free /@vite/client shim
    // so Vite CSS/module helpers work without failing on Cloud Run WebSocket connections.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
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

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
