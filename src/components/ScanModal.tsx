import React, { useState, useRef, useEffect } from 'react';
import { FoodAnalysisResult, IngredientItem, MealCategory, MealItem, SavedMealPreset } from '../types';
import { analyzeFoodImage, isInvalidApiKeyError, isMissingApiKeyError, refineFoodAnalysis } from '../services/api';
import {
  API_KEY_CHANGED_EVENT,
  clearStoredUserGeminiApiKey,
  getMaskedApiKeySuffix,
  getStoredUserGeminiApiKey,
  saveStoredUserGeminiApiKey,
} from '../utils/apiKey';
import {
  buildIngredientItem,
  scaleIngredientByQuantity,
  scaleIngredientByWeight,
  summarizeIngredients,
} from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import {
  X,
  Camera,
  Upload,
  Sparkles,
  Check,
  AlertCircle,
  Trash2,
  Plus,
  Minus,
  Loader2,
  Wand2,
  Bookmark,
  KeyRound,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';

interface ScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveMeal: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset?: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  initialTextQuery?: string | null;
  targetDate?: string;
  onOpenApiKeyModal?: (reason?: string) => void;
}

export const ScanModal: React.FC<ScanModalProps> = ({
  isOpen,
  onClose,
  onSaveMeal,
  onSavePreset,
  initialTextQuery,
  targetDate,
  onOpenApiKeyModal,
}) => {
  const [mode, setMode] = useState<'options' | 'camera' | 'upload' | 'text' | 'result'>('options');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [textPrompt, setTextPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [refinementNote, setRefinementNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isKeyError, setIsKeyError] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<FoodAnalysisResult | null>(null);
  const [mealCategory, setMealCategory] = useState<MealCategory>('Lunch');
  const [presetSaved, setPresetSaved] = useState(false);

  const [savedApiKey, setSavedApiKey] = useState<string>(() => getStoredUserGeminiApiKey());
  const [isEditingKey, setIsEditingKey] = useState(false);
  const [inlineKeyInput, setInlineKeyInput] = useState('');
  const [showInlineKey, setShowInlineKey] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Lock outer page scrolling while the AI Meal Scanner modal is open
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
    const syncKey = () => {
      const latest = getStoredUserGeminiApiKey();
      setSavedApiKey(latest);
      if (latest) {
        setIsKeyError(false);
      }
    };
    syncKey();
    window.addEventListener(API_KEY_CHANGED_EVENT, syncKey);
    window.addEventListener('storage', syncKey);
    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, syncKey);
      window.removeEventListener('storage', syncKey);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setMode('options');
      setSelectedImage(null);
      setTextPrompt('');
      setRefinementNote('');
      setAnalysisResult(null);
      setError(null);
      setIsKeyError(false);
      setPresetSaved(false);
      setIsEditingKey(false);
      setInlineKeyInput('');
      setShowInlineKey(false);
      stopCamera();
      return;
    }

    const latestKey = getStoredUserGeminiApiKey();
    setSavedApiKey(latestKey);
    setIsEditingKey(false);
    setInlineKeyInput('');
    setShowInlineKey(false);
    setIsKeyError(false);

    if (initialTextQuery && initialTextQuery.trim()) {
      const trimmed = initialTextQuery.trim();
      setTextPrompt(trimmed);
      setPresetSaved(false);
      if (latestKey) {
        runTextAnalysis(trimmed);
      } else {
        setMode('text');
        setError(null);
      }
    }
  }, [isOpen, initialTextQuery]);

  const normalizeResultState = (raw: FoodAnalysisResult): FoodAnalysisResult => {
    const normalizedItems = (raw.ingredientItems || []).map((item) => buildIngredientItem(item));
    const totals = summarizeIngredients(normalizedItems);
    return {
      ...raw,
      ...totals,
      ingredients: normalizedItems.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: normalizedItems,
    };
  };

  const streamRef = useRef<MediaStream | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const attachStreamToVideo = (el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => {});
    }
  };

  const startCamera = async () => {
    if (!getStoredUserGeminiApiKey()) {
      setError('Save your Gemini API key above before scanning food.');
      setIsKeyError(true);
      return;
    }
    setError(null);
    setIsKeyError(false);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API unavailable');
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      streamRef.current = stream;
      setMode('camera');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch {
      setMode('options');
      if (cameraFallbackInputRef.current) {
        cameraFallbackInputRef.current.click();
      } else {
        setError('Live camera preview is unavailable here. Please upload a photo or describe your meal.');
      }
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setSelectedImage(dataUrl);
      stopCamera();
      processImage(dataUrl);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!getStoredUserGeminiApiKey()) {
      setError('Save your Gemini API key above before analyzing food photos.');
      setIsKeyError(true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setSelectedImage(result);
      processImage(result);
    };
    reader.readAsDataURL(file);
  };

  const processImage = async (base64Img: string) => {
    if (!getStoredUserGeminiApiKey()) {
      setError('No Gemini API key saved. Save your API key above first.');
      setIsKeyError(true);
      setMode('options');
      return;
    }
    setLoading(true);
    setError(null);
    setIsKeyError(false);
    try {
      const result = await analyzeFoodImage(base64Img);
      setAnalysisResult(normalizeResultState(result));
      setMode('result');
    } catch (err: any) {
      const keyIssue = isMissingApiKeyError(err) || isInvalidApiKeyError(err);
      setIsKeyError(keyIssue);
      setError(err?.message || 'Failed to analyze food.');
      setMode('options');
    } finally {
      setLoading(false);
    }
  };

  const runTextAnalysis = async (query: string) => {
    if (!query.trim()) return;
    if (!getStoredUserGeminiApiKey()) {
      setError('No Gemini API key saved. Save your API key above first.');
      setIsKeyError(true);
      setMode('text');
      return;
    }
    setLoading(true);
    setError(null);
    setIsKeyError(false);
    try {
      const result = await analyzeFoodImage(undefined, query);
      setAnalysisResult(normalizeResultState(result));
      setMode('result');
    } catch (err: any) {
      const keyIssue = isMissingApiKeyError(err) || isInvalidApiKeyError(err);
      setIsKeyError(keyIssue);
      setError(err?.message || 'Failed to analyze food text.');
      setMode('text');
    } finally {
      setLoading(false);
    }
  };

  const processText = async () => {
    await runTextAnalysis(textPrompt);
  };

  const handleSaveInlineKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inlineKeyInput.trim();
    if (!trimmed) {
      setError('Please paste a valid Gemini API key.');
      setIsKeyError(true);
      return;
    }
    saveStoredUserGeminiApiKey(trimmed);
    setSavedApiKey(trimmed);
    setInlineKeyInput('');
    setIsEditingKey(false);
    setShowInlineKey(false);
    setError(null);
    setIsKeyError(false);
  };

  const handleRemoveInlineKey = () => {
    clearStoredUserGeminiApiKey();
    setSavedApiKey('');
    setInlineKeyInput('');
    setIsEditingKey(false);
    setShowInlineKey(false);
    setError(null);
    setIsKeyError(false);
  };

  const updateIngredientList = (nextItems: IngredientItem[]) => {
    if (!analysisResult) return;
    const totals = summarizeIngredients(nextItems);
    setAnalysisResult({
      ...analysisResult,
      ...totals,
      ingredients: nextItems.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: nextItems,
    });
  };

  const handleIngredientWeightChange = (id: string, newWeight: number) => {
    if (!analysisResult) return;
    const nextItems = analysisResult.ingredientItems.map((item) =>
      item.id === id ? scaleIngredientByWeight(item, newWeight) : item
    );
    updateIngredientList(nextItems);
  };

  const handleIngredientQuantityChange = (id: string, newQuantity: number) => {
    if (!analysisResult) return;
    const nextItems = analysisResult.ingredientItems.map((item) =>
      item.id === id ? scaleIngredientByQuantity(item, newQuantity) : item
    );
    updateIngredientList(nextItems);
  };

  const handleRemoveIngredient = (id: string) => {
    if (!analysisResult) return;
    const nextItems = analysisResult.ingredientItems.filter((item) => item.id !== id);
    updateIngredientList(nextItems);
  };

  const handleRefineMeal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!analysisResult || !refinementNote.trim() || refining) return;
    if (!getStoredUserGeminiApiKey()) {
      setIsKeyError(true);
      setError('No Gemini API key saved. Add your API key to refine with AI.');
      onOpenApiKeyModal?.('Add your Gemini API key to refine ingredients with AI.');
      return;
    }

    setRefining(true);
    setError(null);
    setIsKeyError(false);
    try {
      const refined = await refineFoodAnalysis(
        analysisResult,
        refinementNote.trim(),
        selectedImage || undefined
      );
      setAnalysisResult(normalizeResultState(refined));
      setRefinementNote('');
    } catch (err: any) {
      const keyIssue = isMissingApiKeyError(err) || isInvalidApiKeyError(err);
      setIsKeyError(keyIssue);
      setError(err?.message || 'Could not refine meal with your note.');
    } finally {
      setRefining(false);
    }
  };

  const handleSave = () => {
    if (!analysisResult) return;
    const totals = summarizeIngredients(analysisResult.ingredientItems);
    onSaveMeal({
      date: targetDate || getTodayDateKey(),
      category: mealCategory,
      foodName: analysisResult.foodName,
      weightGrams: totals.weightGrams,
      calories: totals.calories,
      protein: totals.protein,
      carbs: totals.carbs,
      fats: totals.fats,
      ingredients: analysisResult.ingredientItems.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: analysisResult.ingredientItems,
      healthTips: analysisResult.healthTips,
      imageUrl: selectedImage || undefined,
    });
    onClose();
  };

  const handleSavePreset = () => {
    if (!analysisResult || !onSavePreset || presetSaved) return;
    const totals = summarizeIngredients(analysisResult.ingredientItems);
    onSavePreset({
      name: analysisResult.foodName,
      category: mealCategory,
      weightGrams: totals.weightGrams,
      calories: totals.calories,
      protein: totals.protein,
      carbs: totals.carbs,
      fats: totals.fats,
      ingredients: analysisResult.ingredientItems.map((i) => `${i.name} (${i.weightGrams}g)`),
      ingredientItems: analysisResult.ingredientItems,
      healthTips: analysisResult.healthTips,
    });
    setPresetSaved(true);
  };

  if (!isOpen) return null;

  const hasSavedKey = savedApiKey.length > 0;
  const maskedSuffix = getMaskedApiKeySuffix(savedApiKey);
  const showInlineKeyCard = !loading && (mode === 'options' || mode === 'text');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
    >
      <div className="glass-modal w-full h-[100dvh] sm:h-auto sm:max-h-[88vh] sm:max-w-lg rounded-none sm:rounded-[32px] flex flex-col overflow-hidden">
        {/* 1. Fixed Header (opaque/frosted #080808 so scrolled items never bleed or clip) */}
        <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-b border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pb-3.5 pt-[max(1rem,env(safe-area-inset-top))] sm:py-4 flex items-center justify-between">
          <div id="scan-modal-title" className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
            <Sparkles className="w-5 h-5 text-[#D41514]" />
            <span>AI Meal Scanner</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="glass-btn-silver min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden native camera capture fallback for environments where getUserMedia is restricted */}
        <input
          ref={cameraFallbackInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* 2. Single Scrollable Content Area */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* Loading State */}
          {loading && (
            <div className="min-h-full p-8 sm:p-12 flex flex-col items-center justify-center space-y-4">
              <div className="relative">
                <div className="w-20 h-20 rounded-full border-4 border-[rgba(205,203,202,0.16)] border-t-[#D41514] animate-spin flex items-center justify-center shadow-[0_0_24px_rgba(212,21,20,0.3)]">
                  <Sparkles className="w-8 h-8 text-[#D41514]" />
                </div>
              </div>
              <div className="text-center">
                <h3 className="font-bold text-[#CDCBCA] text-lg">Analyzing Ingredients & Macros</h3>
                <p className="text-[#8E8D8C] text-sm mt-1">
                  Anchoring portions against ICMR-NIN IFCT & USDA databases.
                </p>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && !loading && (
            <div className="mx-5 sm:mx-6 mt-5 p-4 bg-[#D41514]/15 border border-[#D41514]/45 rounded-2xl flex items-center justify-between gap-3 text-[#E63946] text-sm">
              <div className="flex items-start gap-3 min-w-0">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span className="text-xs sm:text-sm leading-relaxed">{error}</span>
              </div>
              {isKeyError && (
                <button
                  type="button"
                  onClick={() => {
                    if (mode === 'result') {
                      onOpenApiKeyModal?.(error);
                    } else {
                      setIsEditingKey(true);
                      setInlineKeyInput(savedApiKey);
                    }
                  }}
                  className="glass-btn-crimson px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0"
                >
                  Update Key
                </button>
              )}
            </div>
          )}

          {/* Your Gemini API Key Box (Directly above food photo/text inputs) */}
          {showInlineKeyCard && (
            <div className="px-5 sm:px-6 pt-5">
              <div className="glass-subcard rounded-2xl p-4 space-y-3 border border-[rgba(205,203,202,0.18)]">
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <KeyRound className="w-4 h-4 text-[#D41514] shrink-0" />
                    <span className="text-xs sm:text-sm font-semibold text-[#CDCBCA] truncate">
                      Your Gemini API Key
                    </span>
                  </div>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#E63946] hover:text-white transition-colors shrink-0"
                  >
                    <span>Get free API key</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>

                {hasSavedKey && !isEditingKey ? (
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                    <div className="glass-well px-3 py-1.5 rounded-xl flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0" />
                      <span className="text-xs font-semibold text-[#CDCBCA] tabular-nums">
                        API Key Saved (••••{maskedSuffix})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingKey(true);
                          setInlineKeyInput(savedApiKey);
                          setShowInlineKey(false);
                        }}
                        className="glass-btn-silver px-3 py-1.5 rounded-xl text-xs font-semibold"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveInlineKey}
                        className="glass-btn-silver px-3 py-1.5 rounded-xl text-xs font-semibold text-[#E63946]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveInlineKey} className="relative z-10 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="glass-well flex-1 min-w-0 rounded-xl flex items-center gap-1 pr-1">
                        <input
                          type={showInlineKey ? 'text' : 'password'}
                          value={inlineKeyInput}
                          onChange={(e) => setInlineKeyInput(e.target.value)}
                          placeholder="Paste your Gemini API key (AIzaSy...)"
                          autoComplete="off"
                          spellCheck={false}
                          className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-xs text-[#CDCBCA] placeholder:text-[#8E8D8C]/65 focus:outline-none font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowInlineKey((prev) => !prev)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.06] transition-colors shrink-0"
                          aria-label={showInlineKey ? 'Hide API key' : 'Show API key'}
                          title={showInlineKey ? 'Hide API key' : 'Show API key'}
                        >
                          {showInlineKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={!inlineKeyInput.trim()}
                        className="glass-btn-crimson px-3.5 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 shrink-0"
                      >
                        Save Key
                      </button>
                      {hasSavedKey && isEditingKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingKey(false);
                            setInlineKeyInput('');
                            setShowInlineKey(false);
                          }}
                          className="glass-btn-silver px-3 py-2.5 rounded-xl text-xs font-semibold shrink-0"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[#8E8D8C] leading-snug">
                      Stored locally in this browser&apos;s localStorage only.
                    </p>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* Mode 1: Options */}
          {!loading && mode === 'options' && (
            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-[#8E8D8C] text-sm text-center pb-1">
                {hasSavedKey
                  ? 'How would you like to log your meal?'
                  : 'Save your Gemini API key above to unlock AI meal scanning'}
              </p>

              <button
                type="button"
                onClick={startCamera}
                disabled={!hasSavedKey}
                className={`glass-subcard cascade-card w-full p-4 rounded-2xl flex items-center gap-4 text-left group ${
                  !hasSavedKey ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <div className="relative z-10 w-12 h-12 rounded-xl glass-btn-crimson cascade-t3 flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
                <div className="relative z-10">
                  <h3 className="font-semibold text-[#CDCBCA] text-base">Take a Photo</h3>
                  <p className="text-xs text-[#8E8D8C]">
                    {hasSavedKey ? 'Capture your dish live with your camera' : 'Save API key above first'}
                  </p>
                </div>
              </button>

              <label
                className={`glass-subcard cascade-card w-full p-4 rounded-2xl flex items-center gap-4 text-left group ${
                  hasSavedKey ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="relative z-10 w-12 h-12 rounded-xl glass-btn-silver cascade-t3 flex items-center justify-center text-[#D41514] shrink-0">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="relative z-10 flex-1">
                  <h3 className="font-semibold text-[#CDCBCA] text-base">Upload from Gallery</h3>
                  <p className="text-xs text-[#8E8D8C]">
                    {hasSavedKey ? 'Choose a food photo from your device' : 'Save API key above first'}
                  </p>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!hasSavedKey}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setMode('text')}
                className="glass-subcard cascade-card w-full p-4 rounded-2xl flex items-center gap-4 text-left group"
              >
                <div className="relative z-10 w-12 h-12 rounded-xl glass-btn-silver cascade-t3 flex items-center justify-center text-[#D41514] shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="relative z-10">
                  <h3 className="font-semibold text-[#CDCBCA] text-base">Describe with Text</h3>
                  <p className="text-xs text-[#8E8D8C]">Type what you ate (e.g. 2 rotis with 1 tsp ghee & dal)</p>
                </div>
              </button>
            </div>
          )}

          {/* Mode 2: Camera View */}
          {!loading && mode === 'camera' && (
            <div className="h-full min-h-[320px] bg-[#080808] flex items-center justify-center">
              <video ref={attachStreamToVideo} autoPlay playsInline muted className="w-full h-full object-cover max-h-[55vh]" />
            </div>
          )}

          {/* Mode 3: Text Prompt */}
          {!loading && mode === 'text' && (
            <div className="p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-[#CDCBCA] font-semibold">Quick Text Log (Indian & Global Units)</h3>
                <p className="text-xs text-[#8E8D8C] mt-1">
                  Standard measures: 1 katori = 150g · 1 tsp ghee = 5g · 1 medium roti = 35g · 1 glass = 250ml
                </p>
              </div>
              <textarea
                rows={5}
                value={textPrompt}
                onChange={(e) => setTextPrompt(e.target.value)}
                placeholder="e.g. 2 boiled eggs, 1 glass toned milk, 2 rotis with 1 tsp ghee"
                className="glass-well w-full rounded-2xl p-4 text-sm resize-none"
              />
            </div>
          )}

          {/* Mode 4: Result Review & Pre-Log Portion Editor */}
          {!loading && mode === 'result' && analysisResult && (
            <div className="p-5 sm:p-6 space-y-5">
              {selectedImage && (
                <div className="relative h-40 rounded-2xl overflow-hidden border border-[rgba(205,203,202,0.18)]">
                  <img src={selectedImage} alt="Analyzed food" className="w-full h-full object-cover" />
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Meal Name</label>
                  <input
                    type="text"
                    value={analysisResult.foodName}
                    onChange={(e) => setAnalysisResult({ ...analysisResult, foodName: e.target.value })}
                    className="glass-well w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Meal Category</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as MealCategory[]).map((cat) => (
                      <button
                        type="button"
                        key={cat}
                        onClick={() => setMealCategory(cat)}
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

              {/* Live Atwater Nutrition Breakdown Grid */}
              <div className="glass-subcard cascade-card p-4 rounded-2xl space-y-2 cursor-pointer">
                <div className="relative z-10 grid grid-cols-4 gap-2 text-center">
                  <div>
                    <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Calories</span>
                    <p className="cascade-t3 text-xl font-bold text-[#E63946] tabular-nums">
                      {analysisResult.calories}
                    </p>
                    <span className="cascade-t2 text-[11px] text-[#8E8D8C]">kcal</span>
                  </div>
                  <div>
                    <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Protein</span>
                    <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                      {analysisResult.protein.toFixed(1)}g
                    </p>
                  </div>
                  <div>
                    <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Carbs</span>
                    <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                      {analysisResult.carbs.toFixed(1)}g
                    </p>
                  </div>
                  <div>
                    <span className="cascade-t2 text-xs text-[#8E8D8C] font-medium">Fats</span>
                    <p className="cascade-t3 text-xl font-bold text-[#CDCBCA] tabular-nums">
                      {analysisResult.fats.toFixed(1)}g
                    </p>
                  </div>
                </div>
                <div className="relative z-10 pt-2 border-t border-[rgba(205,203,202,0.12)] flex items-center justify-between text-xs text-[#8E8D8C] tabular-nums">
                  <span className="cascade-t2">Total Weight: {analysisResult.weightGrams}g</span>
                  <span className="cascade-t2">Atwater Exact: P×4 + C×4 + F×9</span>
                </div>
              </div>

              {/* Pre-Log Portion Editor */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#CDCBCA]">Detected Ingredients & Portions</h4>
                  <span className="text-xs text-[#8E8D8C]">Edit qty or grams</span>
                </div>

                {analysisResult.ingredientItems.length === 0 ? (
                  <div className="glass-subcard rounded-xl p-4 text-xs text-[#8E8D8C] text-center">
                    All ingredients removed. Use the refine box below to add items.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {analysisResult.ingredientItems.map((item) => (
                      <div key={item.id} className="glass-subcard cascade-card rounded-2xl p-3 space-y-2.5">
                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h5 className="text-sm font-semibold text-[#CDCBCA] truncate">{item.name}</h5>
                            <p className="text-xs text-[#8E8D8C] tabular-nums mt-0.5">
                              {item.calories} kcal · P {item.protein.toFixed(1)}g · C {item.carbs.toFixed(1)}g · F{' '}
                              {item.fats.toFixed(1)}g
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveIngredient(item.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/[0.05] transition-colors"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Quantity & Weight Controls */}
                        <div className="relative z-10 grid grid-cols-2 gap-2.5">
                          {/* Quantity stepper */}
                          <div className="glass-well flex items-center justify-between rounded-xl px-2 py-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleIngredientQuantityChange(
                                  item.id,
                                  Math.max(
                                    0,
                                    Number((item.quantity - (item.unit === 'g' || item.unit === 'ml' ? 10 : 0.5)).toFixed(1))
                                  )
                                )
                              }
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.05]"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <div className="flex items-center gap-1 min-w-0">
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                value={item.quantity}
                                onChange={(e) => handleIngredientQuantityChange(item.id, Number(e.target.value))}
                                className="w-12 bg-transparent text-center text-xs font-semibold text-[#CDCBCA] tabular-nums focus:outline-none"
                              />
                              <span className="text-[11px] text-[#8E8D8C] truncate max-w-[52px]">{item.unit}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleIngredientQuantityChange(
                                  item.id,
                                  Number((item.quantity + (item.unit === 'g' || item.unit === 'ml' ? 10 : 0.5)).toFixed(1))
                                )
                              }
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.05]"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Direct Grams Input */}
                          <div className="glass-well flex items-center justify-between rounded-xl px-3 py-1">
                            <span className="text-xs text-[#8E8D8C]">Weight</span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="1"
                                min={0}
                                value={item.weightGrams}
                                onChange={(e) => handleIngredientWeightChange(item.id, Number(e.target.value))}
                                className="w-14 bg-transparent text-right text-xs font-semibold text-[#E63946] tabular-nums focus:outline-none"
                              />
                              <span className="text-xs text-[#8E8D8C]">g</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Refine with Note / Add Missing Ingredient */}
              <form onSubmit={handleRefineMeal} className="glass-subcard rounded-2xl p-3.5 space-y-2.5">
                <label className="relative z-10 text-xs font-semibold text-[#CDCBCA] flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-[#D41514]" />
                  <span>Refine with Note / Add Missing Ingredient</span>
                </label>
                <div className="relative z-10 flex gap-2">
                  <input
                    type="text"
                    value={refinementNote}
                    onChange={(e) => setRefinementNote(e.target.value)}
                    placeholder="e.g., added 1 tsp ghee, 250ml full-cream milk, or 2 boiled eggs"
                    className="glass-well flex-1 min-w-0 rounded-xl px-3 py-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!refinementNote.trim() || refining}
                    className="glass-btn-silver px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                  >
                    {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D41514]" /> : null}
                    <span>{refining ? 'Refining...' : 'Refine'}</span>
                  </button>
                </div>
              </form>

              {/* AI Nutrition Tip */}
              <div>
                <h4 className="text-xs font-semibold text-[#8E8D8C] mb-1.5 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#D41514]" /> Clinical Nutrition Tip
                </h4>
                <p className="glass-subcard text-xs text-[#CDCBCA] p-3.5 rounded-xl leading-relaxed">
                  <span className="relative z-10">{analysisResult.healthTips}</span>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 3. Pinned Footer (always visible & clickable at bottom) */}
        {!loading && mode === 'camera' && (
          <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-t border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('options');
              }}
              className="glass-btn-silver px-4 py-2.5 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={capturePhoto}
              className="w-14 h-14 rounded-full bg-[#080808]/80 border-4 border-[#D41514] flex items-center justify-center shadow-[0_0_24px_rgba(212,21,20,0.45)] hover:scale-105 transition-transform"
              aria-label="Capture photo"
            >
              <div className="w-10 h-10 rounded-full liquid-fill-crimson" />
            </button>
            <div className="w-[70px]" />
          </div>
        )}

        {!loading && mode === 'text' && (
          <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-t border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 flex gap-3">
            <button
              type="button"
              onClick={() => setMode('options')}
              className="glass-btn-silver px-5 py-3 rounded-xl text-sm font-semibold shrink-0"
            >
              Back
            </button>
            <button
              type="button"
              onClick={processText}
              disabled={!hasSavedKey || !textPrompt.trim()}
              className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {hasSavedKey ? 'Analyze Food' : 'Save API Key Above First'}
            </button>
          </div>
        )}

        {!loading && mode === 'result' && analysisResult && (
          <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-t border-[rgba(205,203,202,0.16)] px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 space-y-2.5">
            {onSavePreset && (
              <button
                type="button"
                onClick={handleSavePreset}
                disabled={analysisResult.ingredientItems.length === 0 || presetSaved}
                className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  presetSaved ? 'glass-btn-crimson' : 'glass-btn-silver'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{presetSaved ? 'Saved to My Regular Meals' : 'Save to My Regular Meals (1-Tap Preset)'}</span>
              </button>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setMode('options')}
                className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold shrink-0"
              >
                Scan Again
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={analysisResult.ingredientItems.length === 0}
                className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Check className="w-5 h-5" />
                <span>Log to Meal Diary</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
