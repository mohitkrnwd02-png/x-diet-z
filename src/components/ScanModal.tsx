import React, { useState, useRef, useEffect } from 'react';
import { FoodAnalysisResult, IngredientItem, MealCategory, MealItem, SavedMealPreset } from '../types';
import { analyzeFoodImage, GeminiApiClientError, refineFoodAnalysis } from '../services/api';
import { getGeminiApiKey, getGeminiApiKeySync, saveGeminiApiKey } from '../utils/persistentStore';
import {
  buildIngredientItem,
  scaleIngredientByQuantity,
  scaleIngredientByWeight,
  summarizeIngredients,
} from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import {
  compressThumbnailDataUrl,
  downscaleVideoFrameToJpeg,
  processImageFileForGemini,
} from '../utils/image';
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
  SlidersHorizontal,
  Cpu,
  KeyRound,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';

const NEURAL_RADAR_STEPS = [
  { label: 'Initializing Neural Radar...', progress: 28 },
  { label: 'Detecting food items & ingredients...', progress: 56 },
  { label: 'Mapping macro & caloric density...', progress: 82 },
  { label: 'Finalizing nutritional breakdown...', progress: 96 },
] as const;

const RADAR_BLIPS = [
  { tag: 'SCANNING', top: '20%', left: '22%', delay: '0s' },
  { tag: 'PROTEIN', top: '26%', left: '72%', delay: '0.6s' },
  { tag: 'CARBS', top: '72%', left: '70%', delay: '1.2s' },
  { tag: 'KCAL', top: '70%', left: '24%', delay: '1.8s' },
] as const;

interface ScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveMeal: (meal: Omit<MealItem, 'id' | 'timestamp'>) => void;
  onSavePreset?: (preset: Omit<SavedMealPreset, 'id' | 'createdAt'>) => void;
  onUseManualMacros?: () => void;
  initialTextQuery?: string | null;
  targetDate?: string;
}

export const ScanModal: React.FC<ScanModalProps> = ({
  isOpen,
  onClose,
  onSaveMeal,
  onSavePreset,
  onUseManualMacros,
  initialTextQuery,
  targetDate,
}) => {
  const [mode, setMode] = useState<'options' | 'camera' | 'upload' | 'text' | 'result'>('options');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [textPrompt, setTextPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [refinementNote, setRefinementNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<FoodAnalysisResult | null>(null);
  const [mealCategory, setMealCategory] = useState<MealCategory>('Lunch');
  const [presetSaved, setPresetSaved] = useState(false);
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [radarStep, setRadarStep] = useState(0);
  const [showRadar, setShowRadar] = useState(false);
  const [radarFadingOut, setRadarFadingOut] = useState(false);
  const radarFadeTimerRef = useRef<number | null>(null);

  const [hasApiKey, setHasApiKey] = useState<boolean>(() => Boolean(getGeminiApiKeySync()));
  const [checkingKey, setCheckingKey] = useState<boolean>(false);
  const [showKeyPrompt, setShowKeyPrompt] = useState<boolean>(false);
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [keyPromptError, setKeyPromptError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<boolean>(false);
  const [isKeyError, setIsKeyError] = useState<boolean>(false);
  const pendingTextQueryRef = useRef<string | null>(null);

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
    if (!isOpen) {
      setMode('options');
      setSelectedImage(null);
      setThumbnailUrl(null);
      setTextPrompt('');
      setRefinementNote('');
      setAnalysisResult(null);
      setError(null);
      setPresetSaved(false);
      setWeightDrafts({});
      setShowRadar(false);
      setRadarFadingOut(false);
      setRadarStep(0);
      setShowKeyPrompt(false);
      setApiKeyInput('');
      setShowApiKey(false);
      setKeyPromptError(null);
      setIsKeyError(false);
      pendingTextQueryRef.current = null;
      if (radarFadeTimerRef.current !== null) {
        window.clearTimeout(radarFadeTimerRef.current);
        radarFadeTimerRef.current = null;
      }
      stopCamera();
      return;
    }

    let cancelled = false;
    const syncKey = getGeminiApiKeySync();
    if (syncKey) {
      setHasApiKey(true);
      setShowKeyPrompt(false);
      setCheckingKey(false);
      if (initialTextQuery && initialTextQuery.trim()) {
        const trimmed = initialTextQuery.trim();
        setTextPrompt(trimmed);
        setPresetSaved(false);
        void runTextAnalysis(trimmed);
      }
      return () => {
        cancelled = true;
      };
    }

    setCheckingKey(true);
    void getGeminiApiKey()
      .then((resolvedKey) => {
        if (cancelled) return;
        const found = Boolean(resolvedKey);
        setHasApiKey(found);
        setShowKeyPrompt(!found);
        setCheckingKey(false);
        if (initialTextQuery && initialTextQuery.trim()) {
          const trimmed = initialTextQuery.trim();
          setTextPrompt(trimmed);
          setPresetSaved(false);
          if (found) {
            void runTextAnalysis(trimmed);
          } else {
            pendingTextQueryRef.current = trimmed;
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setHasApiKey(false);
        setShowKeyPrompt(true);
        setCheckingKey(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialTextQuery]);

  // Cycle Neural Radar status headlines every 1.5s while analyzing
  useEffect(() => {
    if (!loading) return;
    setRadarStep(0);
    setRadarFadingOut(false);
    setShowRadar(true);

    const stepInterval = window.setInterval(() => {
      setRadarStep((prev) => (prev < NEURAL_RADAR_STEPS.length - 1 ? prev + 1 : prev));
    }, 1500);

    return () => window.clearInterval(stepInterval);
  }, [loading]);

  // Smooth fade-out transition when analysis completes
  useEffect(() => {
    if (radarFadeTimerRef.current !== null) {
      window.clearTimeout(radarFadeTimerRef.current);
      radarFadeTimerRef.current = null;
    }

    if (loading || !showRadar) return;

    if (mode === 'result' && analysisResult) {
      setRadarStep(NEURAL_RADAR_STEPS.length - 1);
      setRadarFadingOut(true);
      radarFadeTimerRef.current = window.setTimeout(() => {
        setShowRadar(false);
        setRadarFadingOut(false);
        radarFadeTimerRef.current = null;
      }, 300);
    } else {
      setShowRadar(false);
      setRadarFadingOut(false);
    }
  }, [loading, mode, analysisResult, showRadar]);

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
    setError(null);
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

  const capturePhoto = async () => {
    if (!videoRef.current) return;
    try {
      const video = videoRef.current;
      const cleanDataUrl = downscaleVideoFrameToJpeg(video, 1280, 0.82);
      setSelectedImage(cleanDataUrl);
      setThumbnailUrl(null);
      void compressThumbnailDataUrl(cleanDataUrl, 220, 0.65).then(setThumbnailUrl);
      stopCamera();
      const processed = await processImageFileForGemini(cleanDataUrl);
      await processImage(processed.base64);
    } catch (err: any) {
      stopCamera();
      setMode('options');
      setError(err?.message || 'Could not capture camera frame. Please try uploading a photo instead.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLoading(true);
    setError(null);

    try {
      const processed = await processImageFileForGemini(file);
      setSelectedImage(processed.dataUrl);
      setThumbnailUrl(null);
      void compressThumbnailDataUrl(processed.dataUrl, 220, 0.65).then(setThumbnailUrl);
      await processImage(processed.base64);
    } catch (err: any) {
      setLoading(false);
      setMode('options');
      setError(
        err?.message || 'Could not process the selected photo. Please try a JPEG, PNG, or WebP image.'
      );
    }
  };

  const handleSaveScannerApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingKey) return;
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyPromptError('Please paste a valid Google Gemini API key.');
      return;
    }

    setSavingKey(true);
    setKeyPromptError(null);
    try {
      const savedKey = await saveGeminiApiKey(trimmed);
      if (!savedKey) {
        setKeyPromptError('Please paste a valid Google Gemini API key.');
        return;
      }
      setHasApiKey(true);
      setShowKeyPrompt(false);
      setApiKeyInput('');
      setError(null);
      setIsKeyError(false);

      const pendingText = pendingTextQueryRef.current;
      pendingTextQueryRef.current = null;
      if (pendingText) {
        await runTextAnalysis(pendingText);
      }
    } finally {
      setSavingKey(false);
    }
  };

  const processImage = async (base64Img: string) => {
    setLoading(true);
    setError(null);
    setIsKeyError(false);
    try {
      const result = await analyzeFoodImage(base64Img);
      setAnalysisResult(normalizeResultState(result));
      setMode('result');
    } catch (err: any) {
      if (err instanceof GeminiApiClientError && err.code === 'MISSING_API_KEY') {
        setHasApiKey(false);
        setShowKeyPrompt(true);
        setError(null);
      } else {
        setIsKeyError(err instanceof GeminiApiClientError && err.code === 'INVALID_API_KEY');
        setError(err?.message || 'Failed to analyze food photo.');
      }
      setMode('options');
    } finally {
      setLoading(false);
    }
  };

  const runTextAnalysis = async (query: string) => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setIsKeyError(false);
    try {
      const result = await analyzeFoodImage(undefined, query);
      setAnalysisResult(normalizeResultState(result));
      setMode('result');
    } catch (err: any) {
      if (err instanceof GeminiApiClientError && err.code === 'MISSING_API_KEY') {
        pendingTextQueryRef.current = query.trim();
        setHasApiKey(false);
        setShowKeyPrompt(true);
        setError(null);
        setMode('options');
      } else {
        setIsKeyError(err instanceof GeminiApiClientError && err.code === 'INVALID_API_KEY');
        setError(err?.message || 'Failed to analyze food text.');
        setMode('text');
      }
    } finally {
      setLoading(false);
    }
  };

  const processText = async () => {
    await runTextAnalysis(textPrompt);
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

  const handleIngredientQuantityChange = (id: string, newQuantity: number) => {
    if (!analysisResult) return;
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    const nextItems = analysisResult.ingredientItems.map((item) =>
      item.id === id ? scaleIngredientByQuantity(item, newQuantity) : item
    );
    updateIngredientList(nextItems);
  };

  const handleIngredientWeightInputChange = (id: string, rawValue: string) => {
    if (!analysisResult) return;
    setWeightDrafts((prev) => ({ ...prev, [id]: rawValue }));
    const trimmed = rawValue.trim();
    if (trimmed === '') {
      const nextItems = analysisResult.ingredientItems.map((item) =>
        item.id === id ? scaleIngredientByWeight(item, 0) : item
      );
      updateIngredientList(nextItems);
      return;
    }
    const parsed = parseFloat(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const nextItems = analysisResult.ingredientItems.map((item) =>
        item.id === id ? scaleIngredientByWeight(item, parsed) : item
      );
      updateIngredientList(nextItems);
    }
  };

  const handleIngredientWeightInputBlur = (id: string) => {
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleRemoveIngredient = (id: string) => {
    if (!analysisResult) return;
    setWeightDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    const nextItems = analysisResult.ingredientItems.filter((item) => item.id !== id);
    updateIngredientList(nextItems);
  };

  const handleRefineMeal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!analysisResult || !refinementNote.trim() || refining) return;

    setRefining(true);
    setError(null);
    setIsKeyError(false);
    try {
      const refined = await refineFoodAnalysis(
        analysisResult,
        refinementNote.trim(),
        selectedImage || undefined
      );
      setWeightDrafts({});
      setAnalysisResult(normalizeResultState(refined));
      setRefinementNote('');
    } catch (err: any) {
      setIsKeyError(
        err instanceof GeminiApiClientError &&
          (err.code === 'INVALID_API_KEY' || err.code === 'MISSING_API_KEY')
      );
      setError(err?.message || 'Could not refine meal with your note.');
    } finally {
      setRefining(false);
    }
  };

  const handleSave = async () => {
    if (!analysisResult) return;
    const totals = summarizeIngredients(analysisResult.ingredientItems);
    const thumb =
      thumbnailUrl ||
      (selectedImage ? await compressThumbnailDataUrl(selectedImage, 220, 0.65) : undefined);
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
      thumbnailDataUrl: thumb || undefined,
      imageUrl: thumb || undefined,
      isCompleted: false,
    });
    onClose();
  };

  const handleSavePreset = async () => {
    if (!analysisResult || !onSavePreset || presetSaved) return;
    const totals = summarizeIngredients(analysisResult.ingredientItems);
    const thumb =
      thumbnailUrl ||
      (selectedImage ? await compressThumbnailDataUrl(selectedImage, 220, 0.65) : undefined);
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
      thumbnailDataUrl: thumb || undefined,
    });
    setPresetSaved(true);
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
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
          {/* Neural Radar AI Scanning Hub (shown while analyzing & cross-fading out on completion) */}
          {(loading || showRadar) && (
            <div
              className={`${
                radarFadingOut
                  ? 'absolute inset-0 z-30 bg-[#080808]/95 backdrop-blur-xl opacity-0 scale-[0.98] pointer-events-none'
                  : 'min-h-full opacity-100 scale-100'
              } p-5 sm:p-7 flex flex-col items-center justify-center transition-all duration-300 ease-out`}
            >
              <div className="glass-subcard w-full rounded-[28px] border border-[#CDCBCA]/18 bg-[#080808]/90 px-5 py-7 sm:p-8 flex flex-col items-center justify-center space-y-6 relative overflow-hidden">
                {/* Ambient Crimson Core Glow */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 42%, rgba(212, 21, 20, 0.16) 0%, rgba(212, 21, 20, 0.04) 45%, transparent 72%)',
                  }}
                />

                {/* Neural Radar Visual Hub */}
                <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center shrink-0">
                  {/* Outer Counter-Rotating Dashed Ring */}
                  <div
                    aria-hidden="true"
                    className="neural-radar-ring-reverse absolute inset-0 rounded-full border border-dashed border-[#CDCBCA]/30"
                  />

                  {/* Concentric Radar Rings + Cardinal Tick Marks */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-2.5 rounded-full border border-[#CDCBCA]/22"
                  >
                    <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-[1.5px] h-2.5 bg-[#CDCBCA]/60" />
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-[1.5px] h-2.5 bg-[#CDCBCA]/60" />
                    <span className="absolute top-1/2 -left-1 -translate-y-1/2 w-2.5 h-[1.5px] bg-[#CDCBCA]/60" />
                    <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2.5 h-[1.5px] bg-[#CDCBCA]/60" />
                  </div>
                  <div
                    aria-hidden="true"
                    className="absolute inset-9 rounded-full border border-[#CDCBCA]/16"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-16 rounded-full border border-[#D41514]/35"
                  />

                  {/* Precision Crosshairs */}
                  <div aria-hidden="true" className="absolute inset-x-4 top-1/2 h-px bg-[#CDCBCA]/10" />
                  <div aria-hidden="true" className="absolute inset-y-4 left-1/2 w-px bg-[#CDCBCA]/10" />

                  {/* 360° Crimson Radar Sweep + Bright Leading Edge */}
                  <div
                    aria-hidden="true"
                    className="neural-radar-sweep absolute inset-2.5 rounded-full overflow-hidden pointer-events-none"
                  >
                    <div
                      className="w-full h-full rounded-full"
                      style={{
                        background:
                          'conic-gradient(from 0deg, rgba(212, 21, 20, 0.42) 0deg, rgba(212, 21, 20, 0.14) 50deg, rgba(212, 21, 20, 0.0) 105deg, transparent 360deg)',
                      }}
                    />
                    {/* Bright Leading Edge Beam */}
                    <div
                      className="absolute left-1/2 top-0 w-[2px] h-1/2 -translate-x-1/2 origin-bottom"
                      style={{
                        background:
                          'linear-gradient(to top, rgba(212, 21, 20, 0.35) 0%, #D41514 60%, #ffffff 100%)',
                        boxShadow: '0 0 14px rgba(212, 21, 20, 0.95)',
                      }}
                    />
                  </div>

                  {/* Target Lock Blips & Micro-Tags */}
                  {RADAR_BLIPS.map((blip) => (
                    <div
                      key={blip.tag}
                      style={{ top: blip.top, left: blip.left, animationDelay: blip.delay }}
                      className="neural-blip-tag absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 pointer-events-none"
                    >
                      <span className="relative flex h-2.5 w-2.5">
                        <span
                          style={{ animationDelay: blip.delay }}
                          className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D41514] opacity-80"
                        />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D41514] shadow-[0_0_8px_#D41514]" />
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#080808]/90 border border-[#D41514]/45 text-[9px] font-mono font-bold tracking-widest text-[#CDCBCA] shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                        {blip.tag}
                      </span>
                    </div>
                  ))}

                  {/* Center Target Core */}
                  <div className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border border-[#CDCBCA]/40 bg-[#080808] shadow-[0_0_28px_rgba(212,21,20,0.42)] flex items-center justify-center">
                    {selectedImage ? (
                      <>
                        <img
                          src={selectedImage}
                          alt="Meal under neural radar scan"
                          className="w-full h-full object-cover"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              'radial-gradient(circle, rgba(8,8,8,0.12) 35%, rgba(8,8,8,0.82) 100%)',
                          }}
                        />
                      </>
                    ) : (
                      <div className="relative flex items-center justify-center w-full h-full">
                        <div className="absolute inset-2 rounded-full bg-[#D41514]/20 animate-pulse" />
                        <Cpu className="relative w-8 h-8 sm:w-9 sm:h-9 text-[#D41514] drop-shadow-[0_0_12px_rgba(212,21,20,0.9)]" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Dynamic Step-by-Step Status Text & Crimson Progress Bar */}
                <div className="relative z-10 w-full max-w-[280px] flex flex-col items-center text-center space-y-3">
                  <div className="min-h-[44px] flex flex-col items-center justify-center">
                    <h3
                      key={radarStep}
                      className="font-bold text-[#CDCBCA] text-sm sm:text-base tracking-tight transition-opacity duration-300"
                    >
                      {NEURAL_RADAR_STEPS[radarStep].label}
                    </h3>
                    <p className="text-[11px] text-[#8E8D8C] mt-1 font-mono tracking-wider uppercase">
                      IFCT 2017 &amp; USDA Neural Lock
                    </p>
                  </div>

                  {/* Glowing Crimson Progress Bar */}
                  <div className="w-full h-1.5 rounded-full glass-tube overflow-hidden p-[1px]">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${NEURAL_RADAR_STEPS[radarStep].progress}%`,
                        background: 'linear-gradient(90deg, #9B0C0B 0%, #D41514 60%, #FF4D4B 100%)',
                        boxShadow: '0 0 12px rgba(212, 21, 20, 0.85)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Error Liquid Glass Prompt */}
          {error && !loading && !showKeyPrompt && (
            <div className="mx-5 sm:mx-6 mt-5 glass-subcard p-4 bg-[#D41514]/12 border border-[#D41514]/45 rounded-2xl space-y-3">
              <div className="relative z-10 flex items-start gap-2.5 text-[#CDCBCA] text-xs sm:text-sm">
                <AlertCircle className="w-5 h-5 text-[#D41514] shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{error}</span>
              </div>
              <div className="relative z-10 flex flex-col sm:flex-row gap-2">
                {isKeyError && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowKeyPrompt(true);
                      setError(null);
                    }}
                    className="glass-btn-crimson flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Update API Key</span>
                  </button>
                )}
                {onUseManualMacros && (
                  <button
                    type="button"
                    onClick={onUseManualMacros}
                    className="glass-btn-silver flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#D41514]" />
                    <span>Use Manual Macros</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Skipped/Missing Gemini API Key Liquid Glass Prompt */}
          {!loading && !checkingKey && showKeyPrompt && (
            <div className="p-5 sm:p-6">
              <form
                onSubmit={(e) => void handleSaveScannerApiKey(e)}
                className="glass-subcard rounded-[24px] p-5 border border-[#CDCBCA]/20 bg-[#0c0c10]/88 space-y-4"
              >
                <div className="relative z-10 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl glass-btn-crimson flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-[#CDCBCA]">
                      Add Gemini API Key to Unlock AI Scanner
                    </h3>
                    <p className="text-xs text-[#8E8D8C] leading-relaxed">
                      Paste your free Google Gemini API key below. It is saved only on this device for direct AI photo and meal scanning.
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-2">
                  <label
                    htmlFor="scanner-gemini-key"
                    className="text-xs font-semibold text-[#8E8D8C]"
                  >
                    Google Gemini API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#CDCBCA] hover:text-white bg-[#101014]/80 hover:bg-[#D41514]/15 border border-[#D41514] shadow-[0_0_12px_rgba(212,21,20,0.22)] transition-all shrink-0"
                  >
                    <span>Get Free API Key</span>
                    <ExternalLink className="w-3 h-3 text-[#D41514]" />
                  </a>
                </div>

                <div className="relative z-10">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <input
                    id="scanner-gemini-key"
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => {
                      setApiKeyInput(e.target.value);
                      if (keyPromptError) setKeyPromptError(null);
                    }}
                    placeholder="Paste your free Gemini API key..."
                    autoComplete="off"
                    spellCheck={false}
                    className="glass-well w-full rounded-xl pl-10 pr-11 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/60 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    aria-label={showApiKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {keyPromptError && (
                  <div
                    role="alert"
                    className="relative z-10 p-3 bg-[#D41514]/15 border border-[#D41514]/50 rounded-xl flex items-center gap-2 text-xs text-[#E63946]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{keyPromptError}</span>
                  </div>
                )}

                <div className="relative z-10 space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingKey}
                    className="glass-btn-crimson w-full py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {savingKey ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>Save &amp; Unlock AI Scanner</span>
                  </button>

                  {hasApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowKeyPrompt(false);
                        setKeyPromptError(null);
                      }}
                      className="glass-btn-silver w-full py-2.5 px-4 rounded-xl text-xs font-semibold"
                    >
                      Back to Scanner
                    </button>
                  )}

                  {!hasApiKey && onUseManualMacros && (
                    <button
                      type="button"
                      onClick={onUseManualMacros}
                      className="glass-btn-silver w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#D41514]" />
                      <span>Use Manual Macros Instead</span>
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* Mode 1: Options */}
          {!loading && !checkingKey && !showKeyPrompt && mode === 'options' && (
            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-[#8E8D8C] text-sm text-center pb-1">
                How would you like to log your meal?
              </p>

              <button
                type="button"
                onClick={startCamera}
                className="glass-subcard cascade-card w-full p-4 rounded-2xl flex items-center gap-4 text-left group"
              >
                <div className="relative z-10 w-12 h-12 rounded-xl glass-btn-crimson cascade-t3 flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
                <div className="relative z-10">
                  <h3 className="font-semibold text-[#CDCBCA] text-base">Take a Photo</h3>
                  <p className="text-xs text-[#8E8D8C]">Capture your dish live with your camera</p>
                </div>
              </button>

              <label className="glass-subcard cascade-card w-full p-4 rounded-2xl flex items-center gap-4 text-left group cursor-pointer">
                <div className="relative z-10 w-12 h-12 rounded-xl glass-btn-silver cascade-t3 flex items-center justify-center text-[#D41514] shrink-0">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="relative z-10 flex-1">
                  <h3 className="font-semibold text-[#CDCBCA] text-base">Upload from Gallery</h3>
                  <p className="text-xs text-[#8E8D8C]">Choose a food photo from your device</p>
                </div>
                <input
                  type="file"
                  accept="image/*"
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
          {!loading && !checkingKey && !showKeyPrompt && mode === 'camera' && (
            <div className="h-full min-h-[320px] bg-[#080808] flex items-center justify-center">
              <video ref={attachStreamToVideo} autoPlay playsInline muted className="w-full h-full object-cover max-h-[55vh]" />
            </div>
          )}

          {/* Mode 3: Text Prompt */}
          {!loading && !checkingKey && !showKeyPrompt && mode === 'text' && (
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
          {!loading && !checkingKey && !showKeyPrompt && mode === 'result' && analysisResult && (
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
              <div className="glass-subcard cascade-card p-4 rounded-2xl space-y-3">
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

                <div className="relative z-10 pt-2.5 border-t border-[rgba(205,203,202,0.12)] flex items-center justify-between text-xs text-[#8E8D8C]">
                  <span className="tabular-nums">Total Weight: {analysisResult.weightGrams}g</span>
                  <span className="tabular-nums">Atwater Exact: P×4 + C×4 + F×9</span>
                </div>
              </div>

              {/* Detected Ingredients List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#CDCBCA]">Detected Ingredients</h4>
                  <span className="text-xs text-[#8E8D8C]">Edit qty or grams</span>
                </div>

                {analysisResult.ingredientItems.length === 0 ? (
                  <div className="glass-subcard rounded-xl p-4 text-xs text-[#8E8D8C] text-center">
                    All ingredients removed. Use the refine box below to add items.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {analysisResult.ingredientItems.map((item) => {
                      const step =
                        item.unit.toLowerCase() === 'g' || item.unit.toLowerCase() === 'ml'
                          ? 10
                          : 0.5;
                      const weightDisplay =
                        weightDrafts[item.id] !== undefined
                          ? weightDrafts[item.id]
                          : String(item.weightGrams);

                      return (
                        <div key={item.id} className="glass-subcard cascade-card rounded-2xl p-3">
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

                          <div className="relative z-10 grid grid-cols-2 gap-2.5 mt-2.5">
                            <div className="bg-[#080808]/70 border border-[#CDCBCA]/15 rounded-xl px-2.5 sm:px-3 py-2 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() =>
                                  handleIngredientQuantityChange(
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
                                <span className="font-semibold text-[#CDCBCA] tabular-nums">{item.quantity}</span>
                                <span className="text-[#8E8D8C] truncate">{item.unit}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleIngredientQuantityChange(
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

                            <div className="bg-[#080808]/70 border border-[#CDCBCA]/15 focus-within:border-[#D41514] rounded-xl px-3 py-2 flex items-center justify-between transition-colors">
                              <span className="text-xs font-medium text-[#8E8D8C] shrink-0">Weight</span>
                              <div className="flex items-center justify-end gap-1 min-w-0">
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={1}
                                  step="1"
                                  value={weightDisplay}
                                  onChange={(e) => handleIngredientWeightInputChange(item.id, e.target.value)}
                                  onBlur={() => handleIngredientWeightInputBlur(item.id)}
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
        {!loading && !checkingKey && !showKeyPrompt && mode === 'camera' && (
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

        {!loading && !checkingKey && !showKeyPrompt && mode === 'text' && (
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
              disabled={!textPrompt.trim()}
              className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              Analyze Food
            </button>
          </div>
        )}

        {!loading && !checkingKey && !showKeyPrompt && mode === 'result' && analysisResult && (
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
                <span>Log to {mealCategory}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
