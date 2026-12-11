import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UserProfile, MealItem } from '../types';
import { fetchNutritionInsights } from '../services/api';
import { API_KEY_CHANGED_EVENT } from '../utils/apiKey';
import { getTodayDateKey } from '../utils/date';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import { Sparkles, RefreshCw, CheckCircle, AlertCircle, KeyRound } from 'lucide-react';

interface InsightsScreenProps {
  profile: UserProfile;
  meals: MealItem[];
  onOpenApiKeyModal?: (reason?: string) => void;
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  profile,
  meals,
  onOpenApiKeyModal,
}) => {
  const [tips, setTips] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<'MISSING_API_KEY' | 'INVALID_API_KEY' | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadInsights = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setKeyError(null);
    try {
      const todayStr = getTodayDateKey();
      const todayMeals = meals.filter((m) => m.date === todayStr);
      const result = await fetchNutritionInsights(profile, todayMeals, controller.signal);
      if (!controller.signal.aborted) {
        if (result.tips.length > 0) {
          setTips(result.tips);
        }
        setKeyError(result.keyError ?? null);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setError(err?.message || 'Unable to load nutrition insights right now.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [meals, profile]);

  useEffect(() => {
    loadInsights();
    const handleKeyChanged = () => {
      loadInsights();
    };
    window.addEventListener(API_KEY_CHANGED_EVENT, handleKeyChanged);
    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, handleKeyChanged);
      abortRef.current?.abort();
    };
  }, [loadInsights]);

  return (
    <div className="pb-6 pt-3 px-4 sm:px-6 max-w-md md:max-w-2xl mx-auto space-y-6">
      {/* Sticky Hyper-Liquid Glass Header */}
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5 text-xs leading-tight">
              <span className="font-extrabold tracking-tight">
                <span className="text-[#CDCBCA]">Diet</span>{' '}
                <span className="text-[#D41514]">Paglu</span>
              </span>
              <span className="text-[11px] text-[#8E8D8C]">· Track Every Bite</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#CDCBCA] leading-tight mt-0.5 truncate">
              Smart Insights &amp; Tips
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ApiKeyStatusPill onClick={() => onOpenApiKeyModal?.()} />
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

      {keyError && (
        <SpecularGlassCard variant="subcard" className="rounded-2xl p-4 ring-1 ring-[#D41514]/65">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <KeyRound className="w-4 h-4 text-[#D41514] shrink-0 mt-0.5" />
              <div className="text-xs text-[#CDCBCA] leading-relaxed">
                {keyError === 'MISSING_API_KEY'
                  ? 'Showing baseline targets. Add your Gemini API key for personalized AI meal insights.'
                  : 'Your Gemini API key was rejected (400/403). Update your key to restore personalized AI tips.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenApiKeyModal?.()}
              className="glass-btn-crimson px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0"
            >
              {keyError === 'MISSING_API_KEY' ? 'Add Key' : 'Update Key'}
            </button>
          </div>
        </SpecularGlassCard>
      )}

      {error && (
        <div className="p-4 bg-[#D41514]/15 border border-[#D41514]/45 rounded-2xl flex items-center justify-between gap-3 text-[#E63946] text-xs">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
          <button
            type="button"
            onClick={loadInsights}
            className="glass-btn-silver px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0"
          >
            Retry
          </button>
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
          Diet Paglu continuously monitors your logged meals and macro balance to help you achieve sustainable results.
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
