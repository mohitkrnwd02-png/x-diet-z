import { FoodAnalysisResult, UserProfile, MealItem, QuickEstimateResult } from '../types';

export async function estimateQuickMeal(
  foodDescription: string,
  signal?: AbortSignal
): Promise<QuickEstimateResult> {
  const response = await fetch('/api/quick-estimate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal,
    body: JSON.stringify({ foodDescription }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to estimate macros with AI.');
  }

  return response.json();
}

export async function analyzeFoodImage(imageBase64?: string, promptText?: string): Promise<FoodAnalysisResult> {
  const response = await fetch('/api/analyze-food', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      imageBase64,
      promptText,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to analyze food with Gemini AI.');
  }

  return response.json();
}

export async function refineFoodAnalysis(
  currentAnalysis: FoodAnalysisResult,
  refinementNote: string,
  imageBase64?: string
): Promise<FoodAnalysisResult> {
  const response = await fetch('/api/refine-food', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      currentAnalysis,
      refinementNote,
      imageBase64,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to refine meal breakdown.');
  }

  return response.json();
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

  const payload = JSON.stringify({
    userProfile: {
      goal: userProfile.goal,
      dietaryPreference: userProfile.dietaryPreference,
      calorieTarget: userProfile.calorieTarget,
      proteinTarget: userProfile.proteinTarget,
      carbTarget: userProfile.carbTarget,
      fatTarget: userProfile.fatTarget,
    },
    loggedMeals: compactMeals,
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('/api/nutrition-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal,
        body: payload,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      if (Array.isArray(data?.tips) && data.tips.length > 0) {
        return data;
      }
      throw new Error('Empty tips response');
    } catch (err: any) {
      if (signal?.aborted || err?.name === 'AbortError') {
        return { tips: [] };
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        if (signal?.aborted) return { tips: [] };
        continue;
      }
    }
  }

  return {
    tips: [
      `Aim for ${userProfile.proteinTarget}g of protein across your meals today to stay aligned with your ${userProfile.goal} target.`,
      `Keep daily intake balanced around ${userProfile.calorieTarget} kcal (${userProfile.carbTarget}g carbs, ${userProfile.fatTarget}g fats).`,
      'Stay hydrated and pair your main meals with fiber-rich vegetables for steady energy.',
    ],
  };
}

