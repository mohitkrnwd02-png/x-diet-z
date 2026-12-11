import React, { useMemo, useState } from 'react';
import {
  MealCategory,
  MealItem,
  RecipeIngredientItem,
  SavedMealPreset,
  SavedRecipe,
} from '../types';
import { analyzeFoodImage, isInvalidApiKeyError, isMissingApiKeyError } from '../services/api';
import { hasSavedUserGeminiApiKey } from '../utils/apiKey';
import {
  buildIngredientItem,
  calculateAtwaterCalories,
  round1,
  scaleIngredientByQuantity,
  scaleIngredientByWeight,
  summarizeIngredients,
} from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import {
  ArrowLeft,
  Bookmark,
  ChefHat,
  Check,
  Loader2,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  Layers,
  AlertCircle,
} from 'lucide-react';

interface RecipeBuilderScreenProps {
  presets: SavedMealPreset[];
  meals: MealItem[];
  recipes: SavedRecipe[];
  targetDate?: string;
  onSaveRecipe: (recipe: SavedRecipe) => void;
  onDeleteRecipe: (id: string) => void;
  onLogMeal: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  onBack: () => void;
  onOpenApiKeyModal?: (reason?: string) => void;
}

type SourceTab = 'presets' | 'scanned' | 'custom';

function createUniqueId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export const RecipeBuilderScreen: React.FC<RecipeBuilderScreenProps> = ({
  presets,
  meals,
  recipes,
  targetDate,
  onSaveRecipe,
  onDeleteRecipe,
  onLogMeal,
  onSavePreset,
  onBack,
  onOpenApiKeyModal,
}) => {
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [recipeName, setRecipeName] = useState('');
  const [category, setCategory] = useState<MealCategory>('Lunch');
  const [servings, setServings] = useState<number>(4);
  const [ingredients, setIngredients] = useState<RecipeIngredientItem[]>([]);
  const [logMultiplier, setLogMultiplier] = useState<number>(1);

  const [sourceTab, setSourceTab] = useState<SourceTab>('presets');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick AI & Manual custom ingredient state
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isKeyError, setIsKeyError] = useState(false);

  const [manualName, setManualName] = useState('');
  const [manualWeight, setManualWeight] = useState<string>('100');
  const [manualProtein, setManualProtein] = useState<string>('0');
  const [manualCarbs, setManualCarbs] = useState<string>('0');
  const [manualFats, setManualFats] = useState<string>('0');

  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Deduplicate recent meals for cleaner selection, keeping newest scanned breakdowns first
  const uniqueLoggedMeals = useMemo(() => {
    const seen = new Set<string>();
    const list: MealItem[] = [];
    for (const meal of meals) {
      const key = `${meal.foodName.toLowerCase()}__${meal.calories}__${meal.weightGrams}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(meal);
      if (list.length >= 30) break;
    }
    return list;
  }, [meals]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [presets, searchQuery]);

  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return uniqueLoggedMeals;
    return uniqueLoggedMeals.filter(
      (m) => m.foodName.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
    );
  }, [uniqueLoggedMeals, searchQuery]);

  // Batch totals and automatic per-serving macro division
  const safeServings = Math.max(1, Math.min(50, Number(servings) || 1));
  const batchTotals = useMemo(() => summarizeIngredients(ingredients), [ingredients]);

  const perServingProtein = round1(batchTotals.protein / safeServings);
  const perServingCarbs = round1(batchTotals.carbs / safeServings);
  const perServingFats = round1(batchTotals.fats / safeServings);
  const perServingWeight = round1(batchTotals.weightGrams / safeServings);
  const perServingCalories = calculateAtwaterCalories(
    perServingProtein,
    perServingCarbs,
    perServingFats
  );

  const macroCalorieTotal = Math.max(
    1,
    perServingProtein * 4 + perServingCarbs * 4 + perServingFats * 9
  );
  const proteinSharePct = Math.round(((perServingProtein * 4) / macroCalorieTotal) * 100);
  const carbsSharePct = Math.round(((perServingCarbs * 4) / macroCalorieTotal) * 100);
  const fatsSharePct = Math.max(0, 100 - proteinSharePct - carbsSharePct);

  const appendItems = (newItems: RecipeIngredientItem[]) => {
    if (newItems.length === 0) return;
    setIngredients((prev) => [...prev, ...newItems]);
  };

  const handleAddPresetAsUnit = (preset: SavedMealPreset) => {
    const item = buildIngredientItem({
      id: createUniqueId('ing'),
      name: preset.name,
      quantity: 1,
      unit: 'serving',
      weightGrams: preset.weightGrams > 0 ? preset.weightGrams : 100,
      protein: preset.protein,
      carbs: preset.carbs,
      fats: preset.fats,
    });
    appendItems([{ ...item, source: 'preset' }]);
  };

  const handleUnpackPresetIngredients = (preset: SavedMealPreset) => {
    if (!preset.ingredientItems || preset.ingredientItems.length === 0) {
      handleAddPresetAsUnit(preset);
      return;
    }
    const unpacked = preset.ingredientItems.map((sub) => ({
      ...buildIngredientItem({
        id: createUniqueId('ing'),
        name: sub.name,
        quantity: sub.quantity,
        unit: sub.unit,
        weightGrams: sub.weightGrams,
        protein: sub.protein,
        carbs: sub.carbs,
        fats: sub.fats,
      }),
      source: 'preset' as const,
    }));
    appendItems(unpacked);
  };

  const handleAddMealAsUnit = (meal: MealItem) => {
    const item = buildIngredientItem({
      id: createUniqueId('ing'),
      name: meal.foodName,
      quantity: 1,
      unit: 'serving',
      weightGrams: meal.weightGrams > 0 ? meal.weightGrams : 100,
      protein: meal.protein,
      carbs: meal.carbs,
      fats: meal.fats,
    });
    appendItems([{ ...item, source: 'scanned' }]);
  };

  const handleUnpackMealIngredients = (meal: MealItem) => {
    if (!meal.ingredientItems || meal.ingredientItems.length === 0) {
      handleAddMealAsUnit(meal);
      return;
    }
    const unpacked = meal.ingredientItems.map((sub) => ({
      ...buildIngredientItem({
        id: createUniqueId('ing'),
        name: sub.name,
        quantity: sub.quantity,
        unit: sub.unit,
        weightGrams: sub.weightGrams,
        protein: sub.protein,
        carbs: sub.carbs,
        fats: sub.fats,
      }),
      source: 'scanned' as const,
    }));
    appendItems(unpacked);
  };

  const handleAiAddIngredients = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiQuery.trim();
    if (!trimmed || aiLoading) return;

    if (!hasSavedUserGeminiApiKey()) {
      const msg = 'No Gemini API key saved. Add your Gemini API key to parse ingredients with AI.';
      setIsKeyError(true);
      setAiError(msg);
      onOpenApiKeyModal?.(msg);
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setIsKeyError(false);
    try {
      const result = await analyzeFoodImage(undefined, trimmed);
      const parsed: RecipeIngredientItem[] = (result.ingredientItems || []).map((sub) => ({
        ...buildIngredientItem({
          id: createUniqueId('ing'),
          name: sub.name,
          quantity: sub.quantity,
          unit: sub.unit,
          weightGrams: sub.weightGrams,
          protein: sub.protein,
          carbs: sub.carbs,
          fats: sub.fats,
        }),
        source: 'custom',
      }));
      if (parsed.length === 0) {
        appendItems([
          {
            ...buildIngredientItem({
              id: createUniqueId('ing'),
              name: result.foodName || trimmed,
              quantity: 1,
              unit: 'serving',
              weightGrams: result.weightGrams || 100,
              protein: result.protein,
              carbs: result.carbs,
              fats: result.fats,
            }),
            source: 'custom',
          },
        ]);
      } else {
        appendItems(parsed);
      }
      if (!recipeName.trim() && result.foodName) {
        setRecipeName(result.foodName);
      }
      setAiQuery('');
    } catch (err: unknown) {
      const keyIssue = isMissingApiKeyError(err) || isInvalidApiKeyError(err);
      setIsKeyError(keyIssue);
      const msg = err instanceof Error ? err.message : 'Failed to parse ingredients with AI.';
      setAiError(msg);
      if (isMissingApiKeyError(err)) {
        onOpenApiKeyModal?.(msg);
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const name = manualName.trim();
    if (!name) return;
    const weight = Math.max(1, Number(manualWeight) || 100);
    const p = Math.max(0, Number(manualProtein) || 0);
    const c = Math.max(0, Number(manualCarbs) || 0);
    const f = Math.max(0, Number(manualFats) || 0);

    const item = buildIngredientItem({
      id: createUniqueId('ing'),
      name,
      quantity: 1,
      unit: 'portion',
      weightGrams: weight,
      protein: p,
      carbs: c,
      fats: f,
    });
    appendItems([{ ...item, source: 'custom' }]);
    setManualName('');
    setManualWeight('100');
    setManualProtein('0');
    setManualCarbs('0');
    setManualFats('0');
  };

  const handleUpdateIngredientQuantity = (id: string, nextQty: number) => {
    setIngredients((prev) =>
      prev.map((item) =>
        item.id === id ? { ...scaleIngredientByQuantity(item, nextQty), source: item.source } : item
      )
    );
  };

  const handleUpdateIngredientWeight = (id: string, nextWeight: number) => {
    setIngredients((prev) =>
      prev.map((item) =>
        item.id === id ? { ...scaleIngredientByWeight(item, nextWeight), source: item.source } : item
      )
    );
  };

  const handleRemoveIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((item) => item.id !== id));
  };

  const buildScaledPortionPayload = (multiplier: number) => {
    const scaleFactor = multiplier / safeServings;
    const protein = round1(batchTotals.protein * scaleFactor);
    const carbs = round1(batchTotals.carbs * scaleFactor);
    const fats = round1(batchTotals.fats * scaleFactor);
    const weightGrams = round1(batchTotals.weightGrams * scaleFactor);
    const calories = calculateAtwaterCalories(protein, carbs, fats);

    const scaledIngredients = ingredients.map((ing) =>
      buildIngredientItem({
        name: ing.name,
        quantity: round1(ing.quantity * scaleFactor),
        unit: ing.unit,
        weightGrams: round1(ing.weightGrams * scaleFactor),
        protein: round1(ing.protein * scaleFactor),
        carbs: round1(ing.carbs * scaleFactor),
        fats: round1(ing.fats * scaleFactor),
      })
    );

    return {
      protein,
      carbs,
      fats,
      weightGrams,
      calories,
      scaledIngredients,
    };
  };

  const handleSaveCurrentRecipe = () => {
    if (ingredients.length === 0) return;
    const nowIso = new Date().toISOString();
    const cleanName = recipeName.trim() || `Custom Dish (${ingredients.length} items)`;
    const existing = editingRecipeId ? recipes.find((r) => r.id === editingRecipeId) : null;

    const payload: SavedRecipe = {
      id: existing ? existing.id : createUniqueId('recipe'),
      name: cleanName,
      category,
      servings: safeServings,
      ingredients,
      totalWeightGrams: batchTotals.weightGrams,
      totalCalories: batchTotals.calories,
      totalProtein: batchTotals.protein,
      totalCarbs: batchTotals.carbs,
      totalFats: batchTotals.fats,
      perServingCalories,
      perServingProtein,
      perServingCarbs,
      perServingFats,
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    };

    onSaveRecipe(payload);
    setEditingRecipeId(payload.id);
    if (!recipeName.trim()) setRecipeName(cleanName);
    showNotice(`Saved "${cleanName}" (${safeServings} servings · ${perServingCalories} kcal/serving)`);
  };

  const handleLogServingsToDiary = () => {
    if (ingredients.length === 0) return;
    const cleanName = recipeName.trim() || `Custom Dish (${ingredients.length} items)`;
    const scaled = buildScaledPortionPayload(logMultiplier);
    const servingSuffix =
      logMultiplier === 1 ? `1/${safeServings} serving` : `${logMultiplier} servings of ${safeServings}`;

    onLogMeal({
      date: targetDate || getTodayDateKey(),
      category,
      foodName: `${cleanName} (${servingSuffix})`,
      weightGrams: scaled.weightGrams,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fats: scaled.fats,
      ingredients: scaled.scaledIngredients.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: scaled.scaledIngredients,
      healthTips: `Multi-ingredient dish (${safeServings} servings batch). Divided proportionally with exact Atwater math.`,
    });

    showNotice(`Logged ${logMultiplier} serving${logMultiplier === 1 ? '' : 's'} (${scaled.calories} kcal) to Today's Meals`);
  };

  const handleSaveOneServingAsPreset = () => {
    if (ingredients.length === 0) return;
    const cleanName = recipeName.trim() || `Custom Dish (${ingredients.length} items)`;
    const scaled = buildScaledPortionPayload(1);

    onSavePreset({
      name: `${cleanName} (1 serving)`,
      category,
      weightGrams: scaled.weightGrams,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fats: scaled.fats,
      ingredients: scaled.scaledIngredients.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: scaled.scaledIngredients,
      healthTips: `1/${safeServings} serving of ${cleanName}.`,
    });

    showNotice(`Saved 1 serving of "${cleanName}" to My Regular Meals`);
  };

  const handleLoadRecipe = (recipe: SavedRecipe) => {
    setEditingRecipeId(recipe.id);
    setRecipeName(recipe.name);
    setCategory(recipe.category);
    setServings(recipe.servings);
    setIngredients(
      recipe.ingredients.map((ing) => ({
        ...buildIngredientItem({
          id: ing.id || createUniqueId('ing'),
          name: ing.name,
          quantity: ing.quantity,
          unit: ing.unit,
          weightGrams: ing.weightGrams,
          protein: ing.protein,
          carbs: ing.carbs,
          fats: ing.fats,
        }),
        source: ing.source || 'custom',
      }))
    );
    showNotice(`Loaded "${recipe.name}" for editing`);
  };

  const handleResetBuilder = () => {
    setEditingRecipeId(null);
    setRecipeName('');
    setCategory('Lunch');
    setServings(4);
    setIngredients([]);
    setLogMultiplier(1);
    setAiError(null);
  };

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="glass-btn-silver min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl shrink-0"
              aria-label="Back to dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 text-xs leading-tight">
                <span className="font-extrabold tracking-tight">
                  <span className="text-[#CDCBCA]">Diet</span>{' '}
                  <span className="text-[#D41514]">Paglu</span>
                </span>
                <span className="text-[11px] text-[#8E8D8C] truncate">· Track Every Bite</span>
              </div>
              <h1 className="text-base sm:text-xl font-bold text-[#CDCBCA] leading-tight mt-0.5 truncate">
                Multi-Ingredient Recipe Builder
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenApiKeyModal && <ApiKeyStatusPill onClick={() => onOpenApiKeyModal()} />}
            {(ingredients.length > 0 || recipeName.trim() || editingRecipeId) && (
              <button
                type="button"
                onClick={handleResetBuilder}
                className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold shrink-0"
              >
                New Dish
              </button>
            )}
          </div>
        </div>
      </SpecularGlassCard>

      {notice && (
        <SpecularGlassCard variant="subcard" className="rounded-2xl p-3.5 ring-1 ring-[#D41514]/70">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#CDCBCA]">
            <Check className="w-4 h-4 text-[#D41514] shrink-0" />
            <span>{notice}</span>
          </div>
        </SpecularGlassCard>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Dish Setup, Servings Division, Saved Recipes */}
        <div className="lg:col-span-5 space-y-6">
          {/* Dish Metadata & Servings Card */}
          <SpecularGlassCard className="rounded-3xl p-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="glass-well cascade-t3 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                  <ChefHat className="w-5 h-5 text-[#D41514]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA]">Dish &amp; Serving Setup</h2>
                  <p className="text-xs text-[#8E8D8C]">Combine items &amp; divide total macros evenly</p>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Recipe / Dish Name</label>
                <input
                  type="text"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="e.g. High-Protein Paneer Curry Batch"
                  className="glass-well w-full rounded-xl px-3.5 py-2.5 text-sm font-medium"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Default Meal Category</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as MealCategory[]).map((cat) => (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`py-2 rounded-xl text-xs font-semibold transition-all ${
                        category === cat ? 'glass-btn-crimson' : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Total Servings Stepper + Presets */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#8E8D8C]">Total Servings in Dish</span>
                  <span className="text-[#CDCBCA] font-semibold tabular-nums">
                    {perServingWeight}g / serving
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="glass-well flex items-center justify-between rounded-xl px-2 py-1 flex-1">
                    <button
                      type="button"
                      onClick={() => setServings(Math.max(1, safeServings - 1))}
                      disabled={safeServings <= 1}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] disabled:opacity-35"
                      aria-label="Decrease servings"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={servings}
                        onChange={(e) => setServings(Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))))}
                        className="w-12 bg-transparent text-center text-sm font-bold text-[#CDCBCA] tabular-nums focus:outline-none"
                        aria-label="Number of servings"
                      />
                      <span className="text-xs text-[#8E8D8C]">servings</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setServings(Math.min(50, safeServings + 1))}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA]"
                      aria-label="Increase servings"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {[2, 4, 6, 8].map((presetSrv) => (
                      <button
                        type="button"
                        key={presetSrv}
                        onClick={() => setServings(presetSrv)}
                        className={`px-2.5 py-2.5 rounded-xl text-xs font-semibold tabular-nums ${
                          safeServings === presetSrv
                            ? 'glass-btn-crimson'
                            : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                        }`}
                      >
                        {presetSrv}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </SpecularGlassCard>

          {/* Automatic Per-Serving Macro Division Hero Card */}
          <SpecularGlassCard className="rounded-3xl p-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA]">Per-Serving Nutrition</h2>
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    Auto-divided by {safeServings} {safeServings === 1 ? 'serving' : 'servings'} · Atwater exact
                  </p>
                </div>
                <span className="cascade-t3 text-xs font-bold text-[#E63946] tabular-nums">
                  {perServingWeight}g
                </span>
              </div>

              {/* Per 1 Serving Macro Tiles */}
              <div className="grid grid-cols-4 gap-2">
                <SpecularGlassCard
                  variant="subcard"
                  interactiveSpecular={false}
                  className="rounded-xl p-2.5 text-center ring-1 ring-[#D41514]/55 cursor-pointer"
                >
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">Calories</span>
                  <span className="cascade-t3 text-lg font-extrabold text-[#E63946] tabular-nums block mt-0.5">
                    {perServingCalories}
                  </span>
                  <span className="cascade-t2 text-[10px] text-[#8E8D8C]">kcal</span>
                </SpecularGlassCard>

                <SpecularGlassCard
                  variant="subcard"
                  interactiveSpecular={false}
                  className="rounded-xl p-2.5 text-center cursor-pointer"
                >
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">Protein</span>
                  <span className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {perServingProtein.toFixed(1)}
                  </span>
                  <span className="cascade-t2 text-[10px] text-[#8E8D8C]">grams</span>
                </SpecularGlassCard>

                <SpecularGlassCard
                  variant="subcard"
                  interactiveSpecular={false}
                  className="rounded-xl p-2.5 text-center cursor-pointer"
                >
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">Carbs</span>
                  <span className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {perServingCarbs.toFixed(1)}
                  </span>
                  <span className="cascade-t2 text-[10px] text-[#8E8D8C]">grams</span>
                </SpecularGlassCard>

                <SpecularGlassCard
                  variant="subcard"
                  interactiveSpecular={false}
                  className="rounded-xl p-2.5 text-center cursor-pointer"
                >
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">Fats</span>
                  <span className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums block mt-0.5">
                    {perServingFats.toFixed(1)}
                  </span>
                  <span className="cascade-t2 text-[10px] text-[#8E8D8C]">grams</span>
                </SpecularGlassCard>
              </div>

              {/* Protein / Macro Split Tube */}
              {ingredients.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#8E8D8C] tabular-nums">
                    <span>Energy Split (Per Serving)</span>
                    <span>
                      P {proteinSharePct}% · C {carbsSharePct}% · F {fatsSharePct}%
                    </span>
                  </div>
                  <div className="glass-tube w-full h-2.5 rounded-full overflow-hidden p-[1px] flex gap-0.5">
                    <div
                      className="liquid-fill-crimson h-full rounded-l-full transition-all duration-500"
                      style={{ width: `${proteinSharePct}%` }}
                    />
                    <div
                      className="liquid-fill-silver h-full transition-all duration-500"
                      style={{ width: `${carbsSharePct}%` }}
                    />
                    <div
                      className="bg-[#8E8D8C]/65 h-full rounded-r-full transition-all duration-500"
                      style={{ width: `${fatsSharePct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Full Batch Totals Strip */}
              <div className="glass-well rounded-xl px-3.5 py-2.5 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-[#8E8D8C]">Full Batch ({safeServings} servings)</span>
                  <span className="text-[#CDCBCA] font-bold">{batchTotals.calories} kcal</span>
                </div>
                <p className="text-[11px] text-[#8E8D8C]">
                  {batchTotals.weightGrams}g total · P {batchTotals.protein.toFixed(1)}g · C{' '}
                  {batchTotals.carbs.toFixed(1)}g · F {batchTotals.fats.toFixed(1)}g
                </p>
              </div>

              {/* Serving Multiplier for Quick Logging */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8E8D8C]">Portion to Log</span>
                  <span className="text-[#CDCBCA] font-semibold tabular-nums">
                    {buildScaledPortionPayload(logMultiplier).calories} kcal
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0.5, 1, 1.5, 2].map((mult) => (
                    <button
                      type="button"
                      key={mult}
                      onClick={() => setLogMultiplier(mult)}
                      className={`py-2 rounded-xl text-xs font-semibold tabular-nums ${
                        logMultiplier === mult
                          ? 'glass-btn-crimson'
                          : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                      }`}
                    >
                      {mult}× srv
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleLogServingsToDiary}
                  disabled={ingredients.length === 0}
                  className="glass-btn-crimson w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  <Utensils className="w-4 h-4" />
                  <span>
                    Log {logMultiplier} Serving{logMultiplier === 1 ? '' : 's'} to Meal Diary
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSaveCurrentRecipe}
                    disabled={ingredients.length === 0}
                    className="glass-btn-silver py-2.5 px-3 rounded-xl text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#D41514]" />
                    <span>{editingRecipeId ? 'Update Recipe' : 'Save Recipe'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveOneServingAsPreset}
                    disabled={ingredients.length === 0}
                    className="glass-btn-silver py-2.5 px-3 rounded-xl text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#D41514]" />
                    <span>Save 1-Tap Preset</span>
                  </button>
                </div>
              </div>
            </div>
          </SpecularGlassCard>

          {/* Saved Multi-Serving Recipes Library */}
          <SpecularGlassCard className="rounded-3xl p-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA]">Saved Recipes</h2>
                  <p className="text-xs text-[#8E8D8C]">Reload or adjust your batch dishes</p>
                </div>
                <span className="text-xs font-semibold text-[#8E8D8C] tabular-nums">{recipes.length}</span>
              </div>

              {recipes.length === 0 ? (
                <p className="text-xs text-[#8E8D8C] py-2">
                  No saved multi-serving recipes yet. Build a dish and tap Save Recipe to keep it here.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {recipes.map((recipe) => {
                    const isEditing = editingRecipeId === recipe.id;
                    return (
                      <SpecularGlassCard
                        key={recipe.id}
                        variant="subcard"
                        interactiveSpecular={false}
                        className={`rounded-2xl p-3 ${isEditing ? 'ring-1 ring-[#D41514]/75' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-xs font-semibold text-[#CDCBCA] truncate">{recipe.name}</h3>
                            <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                              {recipe.servings} servings · {recipe.perServingCalories} kcal/srv · P{' '}
                              {recipe.perServingProtein.toFixed(1)}g
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleLoadRecipe(recipe)}
                              className="glass-btn-silver px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                            >
                              {isEditing ? 'Active' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRecipe(recipe.id);
                                if (editingRecipeId === recipe.id) setEditingRecipeId(null);
                              }}
                              className="p-2 rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/5 transition-colors"
                              aria-label={`Delete recipe ${recipe.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </SpecularGlassCard>
                    );
                  })}
                </div>
              )}
            </div>
          </SpecularGlassCard>
        </div>

        {/* Right Column: Source Picker + Live Dish Ingredients List */}
        <div className="lg:col-span-7 space-y-6">
          {/* Source Picker Card (Saved Presets, Scanned Items, AI/Custom) */}
          <SpecularGlassCard className="rounded-3xl p-5">
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#CDCBCA]">Add Items to Dish</h2>
                <p className="text-xs text-[#8E8D8C]">
                  Combine saved presets, scanned meals, or custom ingredients
                </p>
              </div>

              {/* Source Segmented Tabs */}
              <div className="glass-well grid grid-cols-3 gap-1.5 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setSourceTab('presets')}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all tabular-nums ${
                    sourceTab === 'presets'
                      ? 'glass-btn-crimson'
                      : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                  }`}
                >
                  Presets ({presets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('scanned')}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all tabular-nums ${
                    sourceTab === 'scanned'
                      ? 'glass-btn-crimson'
                      : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                  }`}
                >
                  Scanned / Logs ({uniqueLoggedMeals.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('custom')}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
                    sourceTab === 'custom'
                      ? 'glass-btn-crimson'
                      : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                  }`}
                >
                  AI / Custom
                </button>
              </div>

              {sourceTab !== 'custom' && (
                <div className="relative">
                  <Search className="w-4 h-4 text-[#8E8D8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      sourceTab === 'presets'
                        ? 'Search saved presets...'
                        : 'Search scanned & logged items...'
                    }
                    className="glass-well w-full rounded-xl pl-10 pr-3.5 py-2.5 text-xs sm:text-sm"
                  />
                </div>
              )}

              {/* Tab 1: Saved Presets */}
              {sourceTab === 'presets' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredPresets.length === 0 ? (
                    <p className="text-xs text-[#8E8D8C] py-4 text-center">
                      {presets.length === 0
                        ? 'No saved presets yet. Try Scanned / Logs or AI / Custom to add ingredients.'
                        : 'No presets match your search.'}
                    </p>
                  ) : (
                    filteredPresets.map((preset) => {
                      const hasSubItems = preset.ingredientItems && preset.ingredientItems.length > 1;
                      return (
                        <SpecularGlassCard
                          key={preset.id}
                          variant="subcard"
                          interactiveSpecular={false}
                          className="rounded-xl p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h3 className="text-xs sm:text-sm font-semibold text-[#CDCBCA] truncate">
                                {preset.name}
                              </h3>
                              <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                                {preset.weightGrams}g · {preset.calories} kcal · P {preset.protein.toFixed(1)}g · C{' '}
                                {preset.carbs.toFixed(1)}g · F {preset.fats.toFixed(1)}g
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {hasSubItems && (
                                <button
                                  type="button"
                                  onClick={() => handleUnpackPresetIngredients(preset)}
                                  className="glass-btn-silver px-2.5 py-2 rounded-lg text-[11px] font-semibold"
                                  title="Import individual ingredients from this preset"
                                >
                                  Unpack ({preset.ingredientItems?.length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAddPresetAsUnit(preset)}
                                className="glass-btn-crimson px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add</span>
                              </button>
                            </div>
                          </div>
                        </SpecularGlassCard>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tab 2: Scanned & Logged Items */}
              {sourceTab === 'scanned' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredMeals.length === 0 ? (
                    <p className="text-xs text-[#8E8D8C] py-4 text-center">
                      {uniqueLoggedMeals.length === 0
                        ? 'No scanned or logged meals found yet.'
                        : 'No scanned or logged meals match your search.'}
                    </p>
                  ) : (
                    filteredMeals.map((meal) => {
                      const hasSubItems = meal.ingredientItems && meal.ingredientItems.length > 1;
                      return (
                        <SpecularGlassCard
                          key={meal.id}
                          variant="subcard"
                          interactiveSpecular={false}
                          className="rounded-xl p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h3 className="text-xs sm:text-sm font-semibold text-[#CDCBCA] truncate">
                                {meal.foodName}
                              </h3>
                              <p className="text-[11px] text-[#8E8D8C] tabular-nums mt-0.5">
                                {meal.weightGrams}g · {meal.calories} kcal · P {Number(meal.protein).toFixed(1)}g · C{' '}
                                {Number(meal.carbs).toFixed(1)}g · F {Number(meal.fats).toFixed(1)}g
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {hasSubItems && (
                                <button
                                  type="button"
                                  onClick={() => handleUnpackMealIngredients(meal)}
                                  className="glass-btn-silver px-2.5 py-2 rounded-lg text-[11px] font-semibold"
                                  title="Import individual scanned ingredients"
                                >
                                  Unpack ({meal.ingredientItems?.length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAddMealAsUnit(meal)}
                                className="glass-btn-crimson px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add</span>
                              </button>
                            </div>
                          </div>
                        </SpecularGlassCard>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tab 3: AI Parse & Manual Custom Add */}
              {sourceTab === 'custom' && (
                <div className="space-y-4">
                  <form onSubmit={handleAiAddIngredients} className="space-y-2">
                    <label className="text-xs font-semibold text-[#CDCBCA] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#D41514]" />
                      <span>Describe Ingredients with AI</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={aiQuery}
                        onChange={(e) => setAiQuery(e.target.value)}
                        placeholder="e.g. 200g paneer, 2 tbsp olive oil, 100g onion"
                        className="glass-well flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm"
                      />
                      <button
                        type="submit"
                        disabled={!aiQuery.trim() || aiLoading}
                        className="glass-btn-crimson px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 shrink-0"
                      >
                        {aiLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{aiLoading ? 'Parsing...' : 'Add AI'}</span>
                      </button>
                    </div>
                  </form>

                  {aiError && (
                    <div className="p-3 bg-[#D41514]/15 border border-[#D41514]/45 rounded-xl flex items-center justify-between gap-2 text-[#E63946] text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{aiError}</span>
                      </div>
                      {isKeyError && onOpenApiKeyModal && (
                        <button
                          type="button"
                          onClick={() => onOpenApiKeyModal(aiError)}
                          className="glass-btn-crimson px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0"
                        >
                          Update Key
                        </button>
                      )}
                    </div>
                  )}

                  <form
                    onSubmit={handleManualAdd}
                    className="pt-3 border-t border-[rgba(205,203,202,0.14)] space-y-3"
                  >
                    <span className="text-xs font-semibold text-[#8E8D8C] block">Or Add Custom Ingredient</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Ingredient name"
                        className="glass-well rounded-xl px-3 py-2 text-xs"
                      />
                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          step="1"
                          value={manualWeight}
                          onChange={(e) => setManualWeight(e.target.value)}
                          className="glass-well w-full rounded-xl pl-3 pr-8 py-2 text-xs tabular-nums"
                          aria-label="Custom weight in grams"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-[#8E8D8C]">g</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Protein (g)</label>
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={manualProtein}
                          onChange={(e) => setManualProtein(e.target.value)}
                          className="glass-well w-full rounded-xl px-2.5 py-2 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Carbs (g)</label>
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={manualCarbs}
                          onChange={(e) => setManualCarbs(e.target.value)}
                          className="glass-well w-full rounded-xl px-2.5 py-2 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#8E8D8C] mb-1 block">Fats (g)</label>
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={manualFats}
                          onChange={(e) => setManualFats(e.target.value)}
                          className="glass-well w-full rounded-xl px-2.5 py-2 text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          disabled={!manualName.trim()}
                          className="glass-btn-silver w-full py-2 rounded-xl text-xs font-semibold disabled:opacity-40"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </SpecularGlassCard>

          {/* Combined Dish Ingredients List */}
          <SpecularGlassCard className="rounded-3xl p-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#CDCBCA]">
                    Combined Dish Ingredients ({ingredients.length})
                  </h2>
                  <p className="text-xs text-[#8E8D8C] tabular-nums">
                    Adjust quantities or grams — per-serving macros update automatically
                  </p>
                </div>
                <span className="cascade-t3 text-xs font-bold text-[#E63946] tabular-nums shrink-0">
                  {batchTotals.calories} kcal
                </span>
              </div>

              {ingredients.length === 0 ? (
                <div className="glass-well rounded-2xl p-6 text-center space-y-2">
                  <p className="text-xs sm:text-sm text-[#CDCBCA] font-medium">Your recipe dish is empty</p>
                  <p className="text-xs text-[#8E8D8C]">
                    Tap + Add on any Saved Preset, Scanned Item, or AI/Custom ingredient above to build your
                    multi-serving dish.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {ingredients.map((item) => (
                    <SpecularGlassCard
                      key={item.id}
                      variant="subcard"
                      interactiveSpecular={false}
                      className="rounded-2xl p-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="text-xs sm:text-sm font-semibold text-[#CDCBCA] truncate">
                                {item.name}
                              </h3>
                              <span className="text-[10px] font-medium text-[#8E8D8C] shrink-0">
                                · {item.source === 'preset' ? 'Preset' : item.source === 'scanned' ? 'Scanned' : 'Custom'}
                              </span>
                            </div>
                            <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5">
                              <span className="cascade-t3 text-[#E63946] font-semibold">{item.calories} kcal</span> · P{' '}
                              {item.protein.toFixed(1)}g · C {item.carbs.toFixed(1)}g · F {item.fats.toFixed(1)}g
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveIngredient(item.id)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/5 transition-colors"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="glass-well flex items-center justify-between rounded-xl px-2 py-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateIngredientQuantity(
                                  item.id,
                                  Math.max(
                                    0,
                                    Number(
                                      (item.quantity - (item.unit === 'g' || item.unit === 'ml' ? 10 : 0.5)).toFixed(1)
                                    )
                                  )
                                )
                              }
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA]"
                              aria-label={`Decrease ${item.name} quantity`}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <div className="flex items-center gap-1 min-w-0">
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                value={item.quantity}
                                onChange={(e) => handleUpdateIngredientQuantity(item.id, Number(e.target.value))}
                                className="w-12 bg-transparent text-center text-xs font-semibold text-[#CDCBCA] tabular-nums focus:outline-none"
                                aria-label={`${item.name} quantity`}
                              />
                              <span className="text-[11px] text-[#8E8D8C] truncate max-w-[52px]">{item.unit}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateIngredientQuantity(
                                  item.id,
                                  Number(
                                    (item.quantity + (item.unit === 'g' || item.unit === 'ml' ? 10 : 0.5)).toFixed(1)
                                  )
                                )
                              }
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA]"
                              aria-label={`Increase ${item.name} quantity`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="glass-well flex items-center justify-between rounded-xl px-3 py-1">
                            <span className="text-xs text-[#8E8D8C]">Weight</span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="1"
                                min={0}
                                value={item.weightGrams}
                                onChange={(e) => handleUpdateIngredientWeight(item.id, Number(e.target.value))}
                                className="w-14 bg-transparent text-right text-xs font-semibold text-[#E63946] tabular-nums focus:outline-none"
                                aria-label={`${item.name} weight in grams`}
                              />
                              <span className="text-xs text-[#8E8D8C]">g</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </SpecularGlassCard>
                  ))}
                </div>
              )}
            </div>
          </SpecularGlassCard>
        </div>
      </div>
    </div>
  );
};
