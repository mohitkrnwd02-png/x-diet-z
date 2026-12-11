import React, { useState, useEffect, useRef, useMemo } from 'react';
import { IngredientItem, MealCategory, MealItem, SavedMealPreset } from '../types';
import { isGeminiKeyMissingError, lookupIngredientNutrition } from '../services/api';
import { useGeminiApiKeyStatus } from '../utils/geminiKey';
import {
  buildIngredientItem,
  calculateAtwaterCalories,
  scaleIngredientByQuantity,
  scaleIngredientByWeight,
  summarizeIngredients,
} from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import { compressThumbnailDataUrl, readImageFileAsDataUrl } from '../utils/image';
import {
  X,
  Plus,
  Minus,
  Trash2,
  Bookmark,
  Check,
  Loader2,
  AlertCircle,
  Utensils,
  Sparkles,
  SlidersHorizontal,
  Camera,
  KeyRound,
} from 'lucide-react';

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddMeal: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset?: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  onOpenApiKeyModal?: () => void;
  targetDate?: string;
  mode?: 'meal' | 'preset';
  initialEntryMode?: 'ai' | 'manual';
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  onAddMeal,
  onSavePreset,
  onOpenApiKeyModal,
  targetDate,
  mode = 'meal',
  initialEntryMode = 'ai',
}) => {
  const { hasKey: hasCustomApiKey } = useGeminiApiKeyStatus();
  const [mealName, setMealName] = useState('');
  const [mealNameEdited, setMealNameEdited] = useState(false);
  const [mealCategory, setMealCategory] = useState<MealCategory>('Lunch');
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});

  const [entryMode, setEntryMode] = useState<'ai' | 'manual'>(initialEntryMode);
  const [itemQuery, setItemQuery] = useState('');
  const [itemWeightInput, setItemWeightInput] = useState('');

  const [manualName, setManualName] = useState('');
  const [manualWeight, setManualWeight] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFats, setManualFats] = useState('');

  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiFallbackAvailable, setAiFallbackAvailable] = useState(false);
  const [missingKeyPrompt, setMissingKeyPrompt] = useState(false);
  const [presetSaved, setPresetSaved] = useState(false);
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Lock outer page scrolling while modal is open (matching AI Meal Scanner)
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setEntryMode(initialEntryMode);
      return;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setMealName('');
    setMealNameEdited(false);
    setMealCategory('Lunch');
    setIngredients([]);
    setWeightDrafts({});
    setEntryMode('ai');
    setItemQuery('');
    setItemWeightInput('');
    setManualName('');
    setManualWeight('');
    setManualProtein('');
    setManualCarbs('');
    setManualFats('');
    setIsAdding(false);
    setError(null);
    setAiFallbackAvailable(false);
    setMissingKeyPrompt(false);
    setPresetSaved(false);
    setThumbnailDataUrl(null);
  }, [isOpen, initialEntryMode]);

  useEffect(() => {
    if (hasCustomApiKey && missingKeyPrompt) {
      setMissingKeyPrompt(false);
      setAiFallbackAvailable(false);
      setError(null);
    }
  }, [hasCustomApiKey, missingKeyPrompt]);

  const totals = useMemo(() => summarizeIngredients(ingredients), [ingredients]);

  const parsedManualWeight = Number(manualWeight);
  const parsedManualProtein = manualProtein.trim() === '' ? 0 : Number(manualProtein);
  const parsedManualCarbs = manualCarbs.trim() === '' ? 0 : Number(manualCarbs);
  const parsedManualFats = manualFats.trim() === '' ? 0 : Number(manualFats);

  const manualPreviewCalories = calculateAtwaterCalories(
    Number.isFinite(parsedManualProtein) && parsedManualProtein >= 0 ? parsedManualProtein : 0,
    Number.isFinite(parsedManualCarbs) && parsedManualCarbs >= 0 ? parsedManualCarbs : 0,
    Number.isFinite(parsedManualFats) && parsedManualFats >= 0 ? parsedManualFats : 0
  );

  const isManualValid =
    manualName.trim().length > 0 &&
    manualWeight.trim() !== '' &&
    Number.isFinite(parsedManualWeight) &&
    parsedManualWeight > 0 &&
    Number.isFinite(parsedManualProtein) &&
    parsedManualProtein >= 0 &&
    Number.isFinite(parsedManualCarbs) &&
    parsedManualCarbs >= 0 &&
    Number.isFinite(parsedManualFats) &&
    parsedManualFats >= 0;

  const syncDefaultMealName = (nextItems: IngredientItem[], forceUpdate = false) => {
    if (mealNameEdited && !forceUpdate) return;
    if (nextItems.length === 0) {
      setMealName('');
      return;
    }
    setMealName(nextItems.map((i) => i.name).join(', '));
  };

  const handleSelectEntryMode = (nextMode: 'ai' | 'manual') => {
    if (nextMode === entryMode) return;
    setError(null);
    setAiFallbackAvailable(false);
    setMissingKeyPrompt(false);
    if (nextMode === 'manual') {
      if (!manualName.trim() && itemQuery.trim()) {
        setManualName(itemQuery.trim());
      }
      if (!manualWeight.trim() && itemWeightInput.trim()) {
        setManualWeight(itemWeightInput.trim());
      }
    }
    setEntryMode(nextMode);
  };

  const handleSwitchToManualFromFallback = () => {
    if (itemQuery.trim()) {
      setManualName(itemQuery.trim());
    }
    if (itemWeightInput.trim()) {
      setManualWeight(itemWeightInput.trim());
    }
    setError(null);
    setAiFallbackAvailable(false);
    setMissingKeyPrompt(false);
    setEntryMode('manual');
  };

  const handleAddIngredient = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = itemQuery.trim();
    if (!trimmed || isAdding) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError('Offline or AI unavailable — enter macros manually');
      setAiFallbackAvailable(true);
      setMissingKeyPrompt(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const parsedCustomWeight = parseFloat(itemWeightInput);
    const hasCustomWeight =
      itemWeightInput.trim() !== '' && Number.isFinite(parsedCustomWeight) && parsedCustomWeight > 0;

    setIsAdding(true);
    setError(null);
    setAiFallbackAvailable(false);
    setMissingKeyPrompt(false);

    try {
      const fetchedItems = await lookupIngredientNutrition(trimmed, controller.signal);
      if (fetchedItems.length === 0) {
        setError('Offline or AI unavailable — enter macros manually');
        setAiFallbackAvailable(true);
        return;
      }

      let itemsToAppend = fetchedItems;
      if (hasCustomWeight) {
        if (fetchedItems.length === 1) {
          itemsToAppend = [scaleIngredientByWeight(fetchedItems[0], parsedCustomWeight)];
        } else {
          const totalDefaultWeight = fetchedItems.reduce((sum, item) => sum + item.weightGrams, 0);
          itemsToAppend = fetchedItems.map((item) => {
            const targetItemWeight =
              totalDefaultWeight > 0
                ? (item.weightGrams / totalDefaultWeight) * parsedCustomWeight
                : parsedCustomWeight / fetchedItems.length;
            return scaleIngredientByWeight(item, targetItemWeight);
          });
        }
      }

      setIngredients((prev) => {
        const updated = [...prev, ...itemsToAppend];
        syncDefaultMealName(updated);
        return updated;
      });
      setItemQuery('');
      setItemWeightInput('');
      setPresetSaved(false);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isGeminiKeyMissingError(err)) {
        setError(
          err instanceof Error
            ? err.message
            : 'No Gemini API key configured. Add your personal Gemini key or switch to Manual Macros.'
        );
        setMissingKeyPrompt(true);
        setAiFallbackAvailable(true);
      } else {
        setError('Offline or AI unavailable — enter macros manually');
        setMissingKeyPrompt(false);
        setAiFallbackAvailable(true);
      }
    } finally {
      setIsAdding(false);
    }
  };

  const handleAddManualIngredient = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isManualValid) {
      setError('Enter an item name, positive weight (g), and valid non-negative macros.');
      setAiFallbackAvailable(false);
      return;
    }

    const proteinPer100g = (parsedManualProtein / parsedManualWeight) * 100;
    const carbsPer100g = (parsedManualCarbs / parsedManualWeight) * 100;
    const fatsPer100g = (parsedManualFats / parsedManualWeight) * 100;

    const newItem = buildIngredientItem({
      name: manualName.trim(),
      quantity: 1,
      unit: 'serving',
      weightGrams: parsedManualWeight,
      protein: (proteinPer100g * parsedManualWeight) / 100,
      carbs: (carbsPer100g * parsedManualWeight) / 100,
      fats: (fatsPer100g * parsedManualWeight) / 100,
    });

    setIngredients((prev) => {
      const updated = [...prev, newItem];
      syncDefaultMealName(updated);
      return updated;
    });

    setManualName('');
    setManualWeight('');
    setManualProtein('');
    setManualCarbs('');
    setManualFats('');
    setError(null);
    setAiFallbackAvailable(false);
    setPresetSaved(false);
  };

  const handleQuantityChange = (id: string, nextQuantity: number) => {
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setIngredients((prev) =>
      prev.map((item) => (item.id === id ? scaleIngredientByQuantity(item, nextQuantity) : item))
    );
    setPresetSaved(false);
  };

  const handleWeightInputChange = (id: string, rawValue: string) => {
    setWeightDrafts((prev) => ({ ...prev, [id]: rawValue }));
    const parsed = parseFloat(rawValue);
    if (rawValue.trim() === '') {
      setIngredients((prev) =>
        prev.map((item) => (item.id === id ? scaleIngredientByWeight(item, 0) : item))
      );
      setPresetSaved(false);
      return;
    }
    if (!Number.isNaN(parsed) && parsed >= 0) {
      setIngredients((prev) =>
        prev.map((item) => (item.id === id ? scaleIngredientByWeight(item, parsed) : item))
      );
      setPresetSaved(false);
    }
  };

  const handleWeightInputBlur = (id: string) => {
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleRemoveIngredient = (id: string) => {
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setIngredients((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      syncDefaultMealName(updated);
      return updated;
    });
    setPresetSaved(false);
  };

  const handleClear = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setMealName('');
    setMealNameEdited(false);
    setIngredients([]);
    setWeightDrafts({});
    setItemQuery('');
    setItemWeightInput('');
    setManualName('');
    setManualWeight('');
    setManualProtein('');
    setManualCarbs('');
    setManualFats('');
    setIsAdding(false);
    setError(null);
    setAiFallbackAvailable(false);
    setPresetSaved(false);
    setThumbnailDataUrl(null);
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawDataUrl = await readImageFileAsDataUrl(file);
      const compressed = await compressThumbnailDataUrl(rawDataUrl, 220, 0.65);
      setThumbnailDataUrl(compressed);
      setPresetSaved(false);
    } catch {
      setError('Could not load the selected photo. Please try another image.');
    }
  };

  const resolvedMealName =
    mealName.trim() ||
    ingredients.map((i) => i.name).join(', ') ||
    (mode === 'preset' ? 'Custom Preset' : 'Custom Meal');

  const buildPresetPayload = (): Omit<SavedMealPreset, 'id' | 'createdAt'> => ({
    name: resolvedMealName,
    category: mealCategory,
    weightGrams: totals.weightGrams,
    calories: totals.calories,
    protein: totals.protein,
    carbs: totals.carbs,
    fats: totals.fats,
    ingredients: ingredients.map((i) => `${i.name} (${i.weightGrams}g)`),
    ingredientItems: ingredients,
    healthTips: `Custom meal plan (${ingredients.length} ${
      ingredients.length === 1 ? 'item' : 'items'
    }) anchored to IFCT/USDA per-100g nutrition standards.`,
    thumbnailDataUrl: thumbnailDataUrl || undefined,
  });

  const buildMealPayload = (): Omit<MealItem, 'id' | 'timestamp'> => ({
    date: targetDate || getTodayDateKey(),
    category: mealCategory,
    foodName: resolvedMealName,
    weightGrams: totals.weightGrams,
    calories: totals.calories,
    protein: totals.protein,
    carbs: totals.carbs,
    fats: totals.fats,
    ingredients: ingredients.map((i) => `${i.name} (${i.weightGrams}g)`),
    ingredientItems: ingredients,
    healthTips: `Custom meal built with ${ingredients.length} ${
      ingredients.length === 1 ? 'ingredient' : 'ingredients'
    }.`,
    thumbnailDataUrl: thumbnailDataUrl || undefined,
    imageUrl: thumbnailDataUrl || undefined,
    isCompleted: false,
  });

  const handleSavePreset = () => {
    if (ingredients.length === 0 || !onSavePreset || presetSaved) return;
    onSavePreset(buildPresetPayload());
    setPresetSaved(true);
    if (mode === 'preset') {
      onClose();
    }
  };

  const handleSavePresetAndLog = () => {
    if (ingredients.length === 0) return;
    if (onSavePreset && !presetSaved) {
      onSavePreset(buildPresetPayload());
    }
    onAddMeal(buildMealPayload());
    onClose();
  };

  const handleLogMeal = () => {
    if (ingredients.length === 0) return;
    onAddMeal(buildMealPayload());
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-modal-title"
    >
      <div
        className="glass-modal w-full h-[100dvh] sm:h-auto sm:max-h-[88vh] sm:max-w-lg rounded-none sm:rounded-[32px] flex flex-col overflow-hidden"
        style={{
          background: 'rgba(18, 18, 22, 0.55)',
          backdropFilter: 'blur(28px) saturate(210%)',
          WebkitBackdropFilter: 'blur(28px) saturate(210%)',
        }}
      >
        {/* 1. Fixed Header */}
        <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-b border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pb-3.5 pt-[max(1rem,env(safe-area-inset-top))] sm:py-4 flex items-center justify-between">
          <div id="quick-add-modal-title" className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
            {mode === 'preset' ? (
              <Bookmark className="w-5 h-5 text-[#D41514]" />
            ) : (
              <Utensils className="w-5 h-5 text-[#D41514]" />
            )}
            <span>{mode === 'preset' ? 'Create Preset' : 'Quick Add Custom Meal'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="glass-btn-silver min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2. Single Scrollable Content Area */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="p-5 sm:p-6 space-y-5">
            {/* Meal/Preset Name & Category Pills */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">
                  {mode === 'preset' ? 'Preset Name' : 'Meal Name'}
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {thumbnailDataUrl && (
                    <div className="relative w-14 h-14 shrink-0 rounded-xl overflow-hidden border border-[#CDCBCA]/25 bg-[#080808]">
                      <img
                        src={thumbnailDataUrl}
                        alt="Meal thumbnail"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setThumbnailDataUrl(null);
                          setPresetSaved(false);
                        }}
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/80 text-[#CDCBCA] hover:text-[#E63946] flex items-center justify-center"
                        aria-label="Remove meal photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex-1 min-w-[160px] space-y-2">
                    <input
                      type="text"
                      value={mealName}
                      onChange={(e) => {
                        setMealName(e.target.value);
                        setMealNameEdited(true);
                        setPresetSaved(false);
                      }}
                      placeholder={
                        mode === 'preset'
                          ? 'e.g., Morning Egg & Roti Combo'
                          : 'e.g., High-Protein Breakfast Plate'
                      }
                      className="glass-well w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                    />
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="glass-btn-silver px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#D41514]" />
                    <span>{thumbnailDataUrl ? 'Change Photo' : 'Add Meal Photo'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Meal Category</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as MealCategory[]).map((cat) => (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => {
                        setMealCategory(cat);
                        setPresetSaved(false);
                      }}
                      className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${
                        mealCategory === cat
                          ? 'glass-btn-crimson'
                          : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Atwater Summary Card */}
            <div className="glass-subcard cascade-card p-4 rounded-2xl space-y-3">
              <div className="relative z-10 grid grid-cols-4 gap-2 text-center">
                <div>
                  <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Calories</span>
                  <p className="cascade-t3 text-xl font-bold text-[#D41514] tabular-nums">
                    {totals.calories}
                  </p>
                  <span className="cascade-t2 text-[11px] text-[#8E8D8C]">kcal</span>
                </div>
                <div>
                  <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Protein</span>
                  <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                    {totals.protein.toFixed(1)}g
                  </p>
                </div>
                <div>
                  <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Carbs</span>
                  <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                    {totals.carbs.toFixed(1)}g
                  </p>
                </div>
                <div>
                  <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Fats</span>
                  <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                    {totals.fats.toFixed(1)}g
                  </p>
                </div>
              </div>

              <div className="relative z-10 pt-2.5 border-t border-[rgba(205,203,202,0.12)] flex items-center justify-between text-xs text-[#8E8D8C]">
                <span className="tabular-nums">Total Weight: {totals.weightGrams}g</span>
                <span className="tabular-nums">Atwater Exact: Px4 + Cx4 + Fx9</span>
              </div>
            </div>

            {/* Segmented Mode Toggle ("AI Lookup" vs "Manual Macros") */}
            <div className="space-y-3">
              <div
                role="tablist"
                aria-label="Ingredient entry mode"
                className="bg-[#080808]/75 border border-[#CDCBCA]/15 rounded-full p-1 grid grid-cols-2 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={entryMode === 'ai'}
                  onClick={() => handleSelectEntryMode('ai')}
                  className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    entryMode === 'ai'
                      ? 'glass-btn-crimson text-white'
                      : 'text-[#CDCBCA]/70 hover:text-[#CDCBCA]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Lookup</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={entryMode === 'manual'}
                  onClick={() => handleSelectEntryMode('manual')}
                  className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    entryMode === 'manual'
                      ? 'glass-btn-crimson text-white'
                      : 'text-[#CDCBCA]/70 hover:text-[#CDCBCA]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Manual Macros</span>
                </button>
              </div>

              {entryMode === 'ai' ? (
                /* Multi-Item "+ Add Ingredient" AI Input Bar with Optional Weight (g) */
                <form onSubmit={handleAddIngredient} className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={itemQuery}
                      onChange={(e) => {
                        setItemQuery(e.target.value);
                        if (error) {
                          setError(null);
                          setAiFallbackAvailable(false);
                          setMissingKeyPrompt(false);
                        }
                      }}
                      placeholder="e.g., 2 boiled egg, 3 roti"
                      className="glass-well flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      step="1"
                      value={itemWeightInput}
                      onChange={(e) => setItemWeightInput(e.target.value)}
                      placeholder="Weight (g)"
                      aria-label="Optional weight in grams"
                      className="glass-well w-[88px] sm:w-28 rounded-xl px-2.5 sm:px-3 py-2.5 text-xs sm:text-sm tabular-nums shrink-0"
                    />
                    <button
                      type="submit"
                      disabled={!itemQuery.trim() || isAdding}
                      className="glass-btn-crimson px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-45 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                    >
                      {isAdding ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>{isAdding ? 'Adding...' : 'Add'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                /* Offline Manual Ingredient Form (Zero API Calls) */
                <form
                  onSubmit={handleAddManualIngredient}
                  className="glass-subcard rounded-2xl p-3.5 space-y-3"
                >
                  <div className="flex gap-2">
                    <div className="flex-1 min-w-0">
                      <label className="text-[11px] font-medium text-[#8E8D8C] mb-1 block">
                        Item Name
                      </label>
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => {
                          setManualName(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="e.g., Egg Omelette"
                        className="glass-well w-full rounded-xl px-3 py-2 text-xs sm:text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45"
                      />
                    </div>
                    <div className="w-24 sm:w-28 shrink-0">
                      <label className="text-[11px] font-medium text-[#8E8D8C] mb-1 block">
                        Weight (g)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={1}
                        step="any"
                        value={manualWeight}
                        onChange={(e) => {
                          setManualWeight(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="g"
                        className="glass-well w-full rounded-xl px-3 py-2 text-xs sm:text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-medium text-[#8E8D8C] mb-1 block">
                        Protein (g)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.1"
                        value={manualProtein}
                        onChange={(e) => {
                          setManualProtein(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="g"
                        className="glass-well w-full rounded-xl px-3 py-2 text-xs sm:text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-[#8E8D8C] mb-1 block">
                        Carbs (g)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.1"
                        value={manualCarbs}
                        onChange={(e) => {
                          setManualCarbs(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="g"
                        className="glass-well w-full rounded-xl px-3 py-2 text-xs sm:text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-[#8E8D8C] mb-1 block">
                        Fats (g)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.1"
                        value={manualFats}
                        onChange={(e) => {
                          setManualFats(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="g"
                        className="glass-well w-full rounded-xl px-3 py-2 text-xs sm:text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="glass-well px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#CDCBCA] tabular-nums">
                      Atwater:{' '}
                      <span className="text-[#D41514] font-bold">{manualPreviewCalories} kcal</span>
                    </span>
                    <button
                      type="submit"
                      disabled={!isManualValid}
                      className="glass-btn-crimson px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-45 flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Error / Missing-Key / Smart Offline Fallback Card */}
            {error && (
              <div className="glass-subcard p-3.5 border border-[#D41514]/45 bg-[#D41514]/12 rounded-2xl space-y-3">
                <div className="relative z-10 flex items-start gap-2.5 text-[#CDCBCA] text-xs">
                  <AlertCircle className="w-4 h-4 text-[#D41514] shrink-0 mt-0.5" />
                  <span className="leading-relaxed font-medium">{error}</span>
                </div>
                {entryMode === 'ai' && (missingKeyPrompt || aiFallbackAvailable) && (
                  <div
                    className={`relative z-10 grid gap-2 ${
                      missingKeyPrompt && onOpenApiKeyModal ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {missingKeyPrompt && onOpenApiKeyModal && (
                      <button
                        type="button"
                        onClick={onOpenApiKeyModal}
                        className="glass-btn-crimson py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Add Gemini API Key</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSwitchToManualFromFallback}
                      className={`${
                        missingKeyPrompt && onOpenApiKeyModal ? 'glass-btn-silver' : 'glass-btn-crimson'
                      } py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#D41514]" />
                      <span>Use Manual Macros</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Ingredients & Portions List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#CDCBCA]">Ingredients &amp; Portions</h4>
                <span className="text-xs text-[#8E8D8C]">Edit qty or grams</span>
              </div>

              {ingredients.length === 0 ? (
                <div className="glass-subcard rounded-2xl p-5 text-xs text-[#8E8D8C] text-center leading-relaxed">
                  Add items one by one above to build your custom meal or meal plan with live portion scaling.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {ingredients.map((item) => {
                    const step =
                      item.unit.toLowerCase() === 'g' || item.unit.toLowerCase() === 'ml' ? 10 : 0.5;
                    const weightDisplay =
                      weightDrafts[item.id] !== undefined
                        ? weightDrafts[item.id]
                        : String(item.weightGrams);

                    return (
                      <div
                        key={item.id}
                        className="glass-subcard cascade-card rounded-2xl p-3"
                      >
                        {/* Top row: Item Name + Live Macro Subtitle + Trash icon */}
                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h5 className="text-sm font-bold text-[#CDCBCA] truncate">{item.name}</h5>
                            <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5">
                              {item.calories} kcal · P {item.protein.toFixed(1)}g · C{' '}
                              {item.carbs.toFixed(1)}g · F {item.fats.toFixed(1)}g
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveIngredient(item.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/[0.05] transition-colors shrink-0"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Bottom 2-column control row */}
                        <div className="relative z-10 grid grid-cols-2 gap-2.5 mt-2.5">
                          {/* Left recessed box: - {qty} {unit} + */}
                          <div className="bg-[#080808]/70 border border-[#CDCBCA]/15 rounded-xl px-2.5 sm:px-3 py-2 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuantityChange(
                                  item.id,
                                  Math.max(0, Number((item.quantity - step).toFixed(1)))
                                )
                              }
                              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.05] shrink-0"
                              aria-label={`Decrease ${item.name} quantity`}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <div className="flex items-center justify-center gap-1 min-w-0 px-1 text-xs">
                              <span className="font-semibold text-[#CDCBCA] tabular-nums">
                                {item.quantity}
                              </span>
                              <span className="text-[#8E8D8C] truncate">{item.unit}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuantityChange(
                                  item.id,
                                  Number((item.quantity + step).toFixed(1))
                                )
                              }
                              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.05] shrink-0"
                              aria-label={`Increase ${item.name} quantity`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Right recessed box: Weight [input] g */}
                          <div className="bg-[#080808]/70 border border-[#CDCBCA]/15 focus-within:border-[#D41514] rounded-xl px-3 py-2 flex items-center justify-between transition-colors">
                            <span className="text-xs font-medium text-[#8E8D8C] shrink-0">Weight</span>
                            <div className="flex items-center justify-end gap-1 min-w-0">
                              <input
                                type="number"
                                inputMode="decimal"
                                min={1}
                                step="1"
                                value={weightDisplay}
                                onChange={(e) => handleWeightInputChange(item.id, e.target.value)}
                                onBlur={() => handleWeightInputBlur(item.id)}
                                aria-label={`${item.name} weight in grams`}
                                className="text-[#D41514] font-bold text-right w-16 bg-transparent focus:outline-none tabular-nums text-sm"
                              />
                              <span className="text-xs font-semibold text-[#8E8D8C] shrink-0">g</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Pinned Footer (matching AI Meal Scanner) */}
        <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-t border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 space-y-2.5">
          {mode === 'preset' ? (
            <>
              <button
                type="button"
                onClick={handleSavePresetAndLog}
                disabled={ingredients.length === 0 || isAdding}
                className="glass-btn-silver w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                <Check className="w-3.5 h-3.5 text-[#D41514]" />
                <span>Save Preset &amp; Log to Meal Diary</span>
              </button>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={
                    ingredients.length === 0 &&
                    !mealName.trim() &&
                    !itemQuery.trim() &&
                    !itemWeightInput.trim() &&
                    !manualName.trim() &&
                    !manualWeight.trim() &&
                    !manualProtein.trim() &&
                    !manualCarbs.trim() &&
                    !manualFats.trim()
                  }
                  className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold shrink-0 disabled:opacity-45"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleSavePreset}
                  disabled={ingredients.length === 0 || isAdding || !onSavePreset}
                  className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Bookmark className="w-4 h-4" />
                  <span>Save Preset</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {onSavePreset && (
                <button
                  type="button"
                  onClick={handleSavePreset}
                  disabled={ingredients.length === 0 || presetSaved}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45 ${
                    presetSaved ? 'glass-btn-crimson' : 'glass-btn-silver'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>
                    {presetSaved
                      ? 'Saved to My Regular Meals'
                      : 'Save to My Regular Meals (1-Tap Preset)'}
                  </span>
                </button>
              )}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={
                    ingredients.length === 0 &&
                    !mealName.trim() &&
                    !itemQuery.trim() &&
                    !itemWeightInput.trim() &&
                    !manualName.trim() &&
                    !manualWeight.trim() &&
                    !manualProtein.trim() &&
                    !manualCarbs.trim() &&
                    !manualFats.trim()
                  }
                  className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold shrink-0 disabled:opacity-45"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleLogMeal}
                  disabled={ingredients.length === 0 || isAdding}
                  className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Check className="w-5 h-5" />
                  <span>Log to Meal Diary</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
