import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UserProfile, MealItem } from '../types';
import { fetchNutritionInsights, isGeminiKeyMissingError } from '../services/api';
import { useGeminiApiKeyStatus } from '../utils/geminiKey';
import { getTodayDateKey } from '../utils/date';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { BrandLogo } from '../components/BrandLogo';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import { Sparkles, RefreshCw, CheckCircle, AlertCircle, KeyRound } from 'lucide-react';

interface InsightsScreenProps {
  profile: UserProfile;
  meals: MealItem[];
  onOpenApiKeyModal: () => void;
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  profile,
  meals,
  onOpenApiKeyModal,
}) => {
  const { apiKey } = useGeminiApiKeyStatus();
  const [tips, setTips] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingKey, setMissingKey] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const loadInsights = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setMissingKey(false);
    try {
      const todayStr = getTodayDateKey();
      const todayMeals = meals.filter((m) => m.date === todayStr);
      const result = await fetchNutritionInsights(profile, todayMeals, controller.signal);
      if (!controller.signal.aborted && result.tips.length > 0) {
        setTips(result.tips);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setMissingKey(isGeminiKeyMissingError(err));
      setError(err?.message || 'Unable to load nutrition insights right now.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [meals, profile, apiKey]);

  useEffect(() => {
    loadInsights();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadInsights]);

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-2xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-4 py-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 leading-tight">
              <BrandLogo size="sm" showTagline={false} />
              <ApiKeyStatusPill onClick={onOpenApiKeyModal} />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#CDCBCA] leading-tight mt-1 truncate">
              Smart Insights &amp; Tips
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadInsights}
              disabled={loading}
              className="glass-btn-silver px-3 py-2 rounded-xl flex items-center gap-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-[#D41514] ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </SpecularGlassCard>

      {error && (
        <div className="p-4 bg-[#D41514]/15 border border-[#D41514]/45 rounded-2xl space-y-3 text-xs">
          <div className="flex items-start gap-2.5 text-[#E63946]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
          <div className="flex items-center gap-2">
            {missingKey && (
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                className="glass-btn-crimson px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Add Gemini API Key</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadInsights}
              className="glass-btn-silver px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Hero AI card */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="glass-well cascade-t3 w-12 h-12 rounded-2xl border-[#D41514]/40 text-[#D41514] flex items-center justify-center shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-[#CDCBCA] text-base">Your Personal AI Advisor</h2>
            <p className="text-xs text-[#8E8D8C]">
              Tailored to your {profile.goal} goal · {profile.dietaryPreference}
            </p>
          </div>
        </div>
        <p className="glass-well text-xs text-[#CDCBCA] leading-relaxed p-4 rounded-2xl">
          x Diet z continuously monitors your logged meals and macro balance to help you achieve sustainable results.
        </p>
      </SpecularGlassCard>

      {/* Tips list */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-[#8E8D8C]">Today's Recommendations</h2>
        {loading && tips.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="glass-card animate-pulse h-24 rounded-2xl" />
            ))}
          </div>
        ) : (
          tips.map((tip, index) => (
            <SpecularGlassCard key={index} className="rounded-2xl p-4">
              <div className="flex items-start gap-4">
                <div className="glass-well cascade-t3 w-9 h-9 rounded-xl border-[#D41514]/40 text-[#D41514] flex items-center justify-center shrink-0 mt-0.5">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-semibold text-[#CDCBCA] text-sm">Recommendation #{index + 1}</h3>
                  <p className="text-xs text-[#8E8D8C] leading-relaxed">{tip}</p>
                </div>
              </div>
            </SpecularGlassCard>
          ))
        )}
      </div>

      {/* Goal Summary Card */}
      <SpecularGlassCard className="rounded-2xl p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8E8D8C] font-semibold">Active Plan</span>
            <span className="text-xs text-[#E63946] font-semibold capitalize">{profile.goal}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <SpecularGlassCard variant="subcard" interactiveSpecular={false} className="p-3 rounded-xl cursor-pointer">
              <span className="cascade-t2 text-xs text-[#8E8D8C]">Daily Calories</span>
              <p className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums">{profile.calorieTarget} kcal</p>
            </SpecularGlassCard>
            <SpecularGlassCard variant="subcard" interactiveSpecular={false} className="p-3 rounded-xl cursor-pointer">
              <span className="cascade-t2 text-xs text-[#8E8D8C]">Target Protein</span>
              <p className="cascade-t3 text-lg font-bold text-[#CDCBCA] tabular-nums">{profile.proteinTarget} g</p>
            </SpecularGlassCard>
          </div>
        </div>
      </SpecularGlassCard>
    </div>
  );
};
