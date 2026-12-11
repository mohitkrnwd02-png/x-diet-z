import React, { useState, useEffect, useRef } from 'react';
import { MealCategory, MealItem, SavedMealPreset } from '../types';
import { estimateQuickMeal, isInvalidApiKeyError, isMissingApiKeyError } from '../services/api';
import { hasSavedUserGeminiApiKey } from '../utils/apiKey';
import { buildIngredientItem, calculateAtwaterCalories, round1 } from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import { X, Plus, Bookmark, Sparkles, Loader2, AlertCircle } from 'lucide-react';

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddMeal: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset?: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  targetDate?: string;
  onOpenApiKeyModal?: (reason?: string) => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  onAddMeal,
  onSavePreset,
  targetDate,
  onOpenApiKeyModal,
}) => {
  const [foodName, setFoodName] = useState('');
  const [protein, setProtein] = useState<number>(0);
  const [carbs, setCarbs] = useState<number>(0);
  const [fats, setFats] = useState<number>(0);
  const [weightGrams, setWeightGrams] = useState<number>(0);
  const [breakdownSummary, setBreakdownSummary] = useState<string[]>([]);
  const [category, setCategory] = useState<MealCategory>('Lunch');
  const [saveAsPreset, setSaveAsPreset] = useState(false);

  const [isEstimating, setIsEstimating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isKeyError, setIsKeyError] = useState(false);
  const lastEstimatedQueryRef = useRef<string>('');
  const requestCounterRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Reset all fields to 0 whenever the modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setFoodName('');
      setProtein(0);
      setCarbs(0);
      setFats(0);
      setWeightGrams(0);
      setBreakdownSummary([]);
      setCategory('Lunch');
      setSaveAsPreset(false);
      setIsEstimating(false);
      setAiError(null);
      setIsKeyError(false);
      lastEstimatedQueryRef.current = '';
    }
  }, [isOpen]);

  const runAiEstimate = async (query: string, openModalIfMissing = false) => {
    const trimmed = query.trim();
    if (!trimmed) return;

    if (!hasSavedUserGeminiApiKey()) {
      const msg = 'No Gemini API key saved. Add your Gemini API key to auto-fill macros.';
      setIsKeyError(true);
      setAiError(msg);
      if (openModalIfMissing) {
        onOpenApiKeyModal?.(msg);
      }
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestCounterRef.current;

    setIsEstimating(true);
    setAiError(null);
    setIsKeyError(false);

    try {
      const estimate = await estimateQuickMeal(trimmed, controller.signal);
      if (reqId !== requestCounterRef.current) return;

      lastEstimatedQueryRef.current = trimmed;
      setWeightGrams(round1(estimate.weightGrams));
      setProtein(round1(estimate.proteinGrams));
      setCarbs(round1(estimate.carbsGrams));
      setFats(round1(estimate.fatsGrams));
      setBreakdownSummary(estimate.breakdownSummary || []);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (reqId !== requestCounterRef.current) return;
      const keyIssue = isMissingApiKeyError(err) || isInvalidApiKeyError(err);
      setIsKeyError(keyIssue);
      setAiError(err?.message || 'Could not auto-fill macros.');
      if (isMissingApiKeyError(err) && openModalIfMissing) {
        onOpenApiKeyModal?.(err?.message);
      }
    } finally {
      if (reqId === requestCounterRef.current) {
        setIsEstimating(false);
      }
    }
  };

  // Auto-trigger Gemini AI 1.2s after user stops typing a food description (only if key is saved)
  useEffect(() => {
    if (!isOpen) return;
    if (!hasSavedUserGeminiApiKey()) return;
    const trimmed = foodName.trim();
    if (trimmed.length < 3) return;
    if (trimmed === lastEstimatedQueryRef.current) return;

    const timer = setTimeout(() => {
      runAiEstimate(trimmed, false);
    }, 1200);

    return () => clearTimeout(timer);
  }, [foodName, isOpen]);

  if (!isOpen) return null;

  const atwaterCalories = calculateAtwaterCalories(protein, carbs, fats);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim()) return;

    const cleanP = round1(protein);
    const cleanC = round1(carbs);
    const cleanF = round1(fats);
    const cleanWeight = round1(weightGrams);
    const exactCalories = calculateAtwaterCalories(cleanP, cleanC, cleanF);

    const ingredientList =
      breakdownSummary.length > 0 ? breakdownSummary : [`${foodName.trim()} (${cleanWeight}g)`];

    const ingredientItem = buildIngredientItem({
      name: foodName.trim(),
      quantity: 1,
      unit: 'serving',
      weightGrams: cleanWeight,
      protein: cleanP,
      carbs: cleanC,
      fats: cleanF,
    });

    onAddMeal({
      date: targetDate || getTodayDateKey(),
      category,
      foodName: foodName.trim(),
      weightGrams: cleanWeight,
      calories: exactCalories,
      protein: cleanP,
      carbs: cleanC,
      fats: cleanF,
      ingredients: ingredientList,
      ingredientItems: [ingredientItem],
      healthTips:
        breakdownSummary.length > 0
          ? `Assumed breakdown: ${breakdownSummary.join(', ')}.`
          : 'Custom meal logged with Atwater math.',
    });

    if (saveAsPreset && onSavePreset) {
      onSavePreset({
        name: foodName.trim(),
        category,
        weightGrams: cleanWeight,
        calories: exactCalories,
        protein: cleanP,
        carbs: cleanC,
        fats: cleanF,
        ingredients: ingredientList,
        ingredientItems: [ingredientItem],
        healthTips:
          breakdownSummary.length > 0
            ? `Assumed breakdown: ${breakdownSummary.join(', ')}.`
            : 'Custom regular meal preset.',
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="glass-modal w-full max-w-lg rounded-t-[32px] sm:rounded-[32px] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="relative z-10 px-6 py-4 border-b border-[rgba(205,203,202,0.14)] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
            <Plus className="w-5 h-5 text-[#D41514]" />
            <span>Quick Add Custom Meal</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="glass-btn-silver min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="relative z-10 p-6 space-y-4 overflow-y-auto">
          {/* Food Name + Prominent Auto-Fill Macros with AI Button */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#8E8D8C] block">Food Name / Description</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                placeholder="e.g. 2-Egg Omelette + 3 Brown Bread"
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                className="glass-well flex-1 min-w-0 rounded-xl px-4 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => runAiEstimate(foodName, true)}
                disabled={!foodName.trim() || isEstimating}
                className="glass-btn-silver px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5 shrink-0"
              >
                {isEstimating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D41514]" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#D41514]" />
                )}
                <span>{isEstimating ? 'Calculating...' : 'Auto-Fill Macros with AI'}</span>
              </button>
            </div>
            <p className="text-[11px] text-[#8E8D8C]">
              Auto-calculates 1.2s after you pause typing using IFCT/USDA standards.
            </p>
          </div>

          {aiError && (
            <div className="p-3 bg-[#D41514]/15 border border-[#D41514]/45 rounded-xl flex items-center justify-between gap-2.5 text-[#E63946] text-xs">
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

          {/* Breakdown Summary */}
          {breakdownSummary.length > 0 && (
            <div className="glass-subcard cascade-card rounded-2xl p-3.5 space-y-2">
              <span className="relative z-10 text-[11px] font-semibold text-[#E63946] block">
                AI Portion Assumptions (verify & tweak below)
              </span>
              <div className="relative z-10 flex flex-wrap gap-1.5">
                {breakdownSummary.map((item, idx) => (
                  <span
                    key={idx}
                    className="glass-well text-xs px-2.5 py-1 rounded-lg text-[#CDCBCA] tabular-nums"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Meal Category</label>
            <div className="grid grid-cols-4 gap-2">
              {(['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as MealCategory[]).map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    category === cat
                      ? 'glass-btn-crimson'
                      : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Atwater Calories (kcal)</label>
              <input
                type="number"
                readOnly
                value={atwaterCalories}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm font-bold text-[#E63946] tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Weight (g)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={weightGrams}
                onChange={(e) => setWeightGrams(Number(e.target.value))}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Protein (g)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={protein}
                onChange={(e) => setProtein(Number(e.target.value))}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Carbs (g)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={carbs}
                onChange={(e) => setCarbs(Number(e.target.value))}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Fats (g)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={fats}
                onChange={(e) => setFats(Number(e.target.value))}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <p className="text-xs text-[#8E8D8C] tabular-nums">
            Atwater formula: {protein}×4 + {carbs}×4 + {fats}×9 ={' '}
            <span className="text-[#CDCBCA] font-semibold">{atwaterCalories} kcal</span>
          </p>

          {onSavePreset && (
            <label className="glass-subcard cascade-card flex items-center gap-3 p-3 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={saveAsPreset}
                onChange={(e) => setSaveAsPreset(e.target.checked)}
                className="relative z-10 w-4 h-4 accent-[#D41514] rounded"
              />
              <Bookmark className="relative z-10 w-4 h-4 text-[#D41514] shrink-0" />
              <span className="relative z-10 text-xs font-medium text-[#CDCBCA]">
                Save to My Regular Meals for 1-tap logging
              </span>
            </label>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={!foodName.trim() || isEstimating}
              className="glass-btn-crimson w-full py-3.5 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              Add to Meal Diary
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
