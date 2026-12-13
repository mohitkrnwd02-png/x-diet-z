import React, { useMemo, useState } from 'react';
import { UserProfile } from '../types';
import { calculateScientificTargets } from '../utils/nutrition';
import { encryptAndSaveGeminiApiKey, useGeminiApiKeyStatus } from '../utils/geminiKey';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { BrandLogo } from '../components/BrandLogo';
import {
  ArrowRight,
  ArrowLeft,
  User,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
} from 'lucide-react';

interface OnboardingScreenProps {
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile) => Promise<void> | void;
  onCancel?: () => void;
  isAddingProfile?: boolean;
}

type GenderSelection = '' | UserProfile['gender'];

const GOAL_OPTIONS: Array<{
  id: UserProfile['goal'];
  title: string;
  subtitle: string;
}> = [
  { id: 'lose', title: 'Fat Loss', subtitle: '-500 kcal · 2.0g/kg P' },
  { id: 'maintain', title: 'Maintenance', subtitle: 'TDEE · 1.8g/kg P' },
  { id: 'gain', title: 'Lean Bulk', subtitle: '+350 kcal · 1.9g/kg P' },
];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  initialProfile,
  onComplete,
  onCancel,
  isAddingProfile = false,
}) => {
  const { hasKey: hasExistingDeviceKey } = useGeminiApiKeyStatus();

  const [nameInput, setNameInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [genderInput, setGenderInput] = useState<GenderSelection>('');
  const [goal, setGoal] = useState<UserProfile['goal'] | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const liveTargetsPreview = useMemo(() => {
    const w = Number(weightInput);
    const h = Number(heightInput);
    const a = Number(ageInput);
    if (
      !goal ||
      !genderInput ||
      !Number.isFinite(w) ||
      w <= 0 ||
      !Number.isFinite(h) ||
      h <= 0 ||
      !Number.isFinite(a) ||
      a <= 0
    ) {
      return null;
    }
    return calculateScientificTargets({
      age: a,
      gender: genderInput,
      heightCm: h,
      weightKg: w,
      activityLevel: initialProfile.activityLevel || 'moderate',
      goal,
    });
  }, [weightInput, heightInput, ageInput, genderInput, goal, initialProfile.activityLevel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = nameInput.trim();
    const parsedWeight = Number(weightInput);
    const parsedHeight = Number(heightInput);
    const parsedAge = Number(ageInput);

    const invalidFields: string[] = [];
    if (!trimmedName) invalidFields.push('Name');
    if (!weightInput.trim() || !Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      invalidFields.push('Weight (kg)');
    }
    if (!heightInput.trim() || !Number.isFinite(parsedHeight) || parsedHeight <= 0) {
      invalidFields.push('Height (cm)');
    }
    if (!ageInput.trim() || !Number.isFinite(parsedAge) || parsedAge <= 0) {
      invalidFields.push('Age');
    }
    if (!genderInput) invalidFields.push('Gender');
    if (!goal) invalidFields.push('Fitness Goal');

    if (invalidFields.length > 0 || !goal) {
      setValidationError(`Please enter valid values for: ${invalidFields.join(', ')}.`);
      return;
    }

    const selectedGoal: UserProfile['goal'] = goal;
    setValidationError(null);
    setSubmitting(true);

    try {
      const trimmedApiKey = apiKeyInput.trim();
      if (trimmedApiKey) {
        await encryptAndSaveGeminiApiKey(trimmedApiKey);
      }

      const activityLevel = initialProfile.activityLevel || 'moderate';
      const calculated = calculateScientificTargets({
        age: parsedAge,
        gender: genderInput as UserProfile['gender'],
        heightCm: parsedHeight,
        weightKg: parsedWeight,
        activityLevel,
        goal: selectedGoal,
      });

      const computedTargetWeight =
        selectedGoal === 'lose'
          ? Math.max(35, Math.round((parsedWeight - 5) * 10) / 10)
          : selectedGoal === 'gain'
            ? Math.round((parsedWeight + 5) * 10) / 10
            : parsedWeight;

      const finalProfile: UserProfile = {
        ...initialProfile,
        name: trimmedName,
        age: parsedAge,
        gender: genderInput as UserProfile['gender'],
        height: parsedHeight,
        weight: parsedWeight,
        targetWeight:
          !isAddingProfile && initialProfile.targetWeight > 0
            ? initialProfile.targetWeight
            : computedTargetWeight,
        goal: selectedGoal,
        dietaryPreference: initialProfile.dietaryPreference || 'Balanced',
        activityLevel,
        calorieTarget: calculated.calorieTarget,
        proteinTarget: calculated.proteinTarget,
        carbTarget: calculated.carbTarget,
        fatTarget: calculated.fatTarget,
        waterTarget: initialProfile.waterTarget || 3000,
        waterConsumed: isAddingProfile ? 0 : initialProfile.waterConsumed || 0,
        streak: isAddingProfile ? 0 : initialProfile.streak || 0,
      };

      void playPureDewPluck('camera');
      triggerNavHaptic('camera');
      await onComplete(finalProfile);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#080808] text-[#CDCBCA] flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-x-hidden selection:bg-[#D41514] selection:text-white">
      {/* Ambient Caustic Light Orbs */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className="absolute -top-32 -left-32 w-[440px] h-[440px] rounded-full blur-[80px]"
          style={{
            background:
              'radial-gradient(circle, rgba(212, 21, 20, 0.18) 0%, rgba(212, 21, 20, 0.05) 50%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-[-10%] -right-24 w-[400px] h-[400px] rounded-full blur-[80px]"
          style={{
            background:
              'radial-gradient(circle, rgba(205, 203, 202, 0.10) 0%, rgba(205, 203, 202, 0.03) 52%, transparent 75%)',
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-md mx-auto">
        <SpecularGlassCard className="rounded-[28px] p-5 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85)] border border-[#CDCBCA]/15 bg-[#101014]/80 backdrop-blur-2xl">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {/* Stealth HUD Brand Header at Top of Setup Card */}
            <div className="relative flex items-center justify-center pt-1 pb-2 border-b border-[#CDCBCA]/10">
              {onCancel && (
                <button
                  type="button"
                  onClick={() => {
                    void playPureDewPluck('tab');
                    triggerNavHaptic('tab');
                    onCancel();
                  }}
                  className="glass-btn-silver absolute left-0 top-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full"
                  aria-label="Cancel new profile setup"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <BrandLogo
                size="lg"
                align="center"
                tagline={isAddingProfile ? 'NEW LOCAL PROFILE SETUP' : 'INSTANT LOCAL PROFILE SETUP'}
              />
            </div>

            {/* Name */}
            <div>
              <label htmlFor="onboarding-name" className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">
                Name
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="onboarding-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder=""
                  maxLength={40}
                  className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                />
              </div>
            </div>

            {/* Weight & Height */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="onboarding-weight" className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">
                  Current Weight (kg)
                </label>
                <input
                  id="onboarding-weight"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  value={weightInput}
                  onChange={(e) => {
                    setWeightInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder=""
                  className="glass-well w-full rounded-xl px-3.5 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="onboarding-height" className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">
                  Height (cm)
                </label>
                <input
                  id="onboarding-height"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  value={heightInput}
                  onChange={(e) => {
                    setHeightInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder=""
                  className="glass-well w-full rounded-xl px-3.5 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors tabular-nums"
                />
              </div>
            </div>

            {/* Age & Gender for BMR/TDEE */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="onboarding-age" className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">
                  Age (years)
                </label>
                <input
                  id="onboarding-age"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={ageInput}
                  onChange={(e) => {
                    setAgeInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder=""
                  className="glass-well w-full rounded-xl px-3.5 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="onboarding-gender" className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">
                  Gender
                </label>
                <select
                  id="onboarding-gender"
                  value={genderInput}
                  onChange={(e) => {
                    setGenderInput(e.target.value as GenderSelection);
                    if (validationError) setValidationError(null);
                  }}
                  className={`glass-well w-full rounded-xl px-3.5 py-3 text-sm bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors ${
                    genderInput === '' ? 'text-[#8E8D8C]/60' : 'text-[#CDCBCA]'
                  }`}
                >
                  <option value="" disabled className="bg-[#080808] text-[#8E8D8C]">
                    Select
                  </option>
                  <option value="male" className="bg-[#080808] text-[#CDCBCA]">
                    Male
                  </option>
                  <option value="female" className="bg-[#080808] text-[#CDCBCA]">
                    Female
                  </option>
                  <option value="other" className="bg-[#080808] text-[#CDCBCA]">
                    Other
                  </option>
                </select>
              </div>
            </div>

            {/* Fitness Goal */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#8E8D8C] block">Fitness Goal</span>
              <div className="grid grid-cols-3 gap-2">
                {GOAL_OPTIONS.map((item) => {
                  const selected = goal === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        void playPureDewPluck('tab');
                        triggerNavHaptic('tab');
                        setGoal(item.id);
                        if (validationError) setValidationError(null);
                      }}
                      className={`rounded-2xl p-2.5 text-left transition-all active:scale-[0.98] ${
                        selected
                          ? 'bg-gradient-to-br from-[#D41514]/25 via-[#161012]/90 to-[#080808]/95 border border-[#D41514] shadow-[0_0_18px_rgba(212,21,20,0.35)] text-white'
                          : 'glass-subcard text-[#CDCBCA] hover:border-[#CDCBCA]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-xs font-bold leading-tight">{item.title}</span>
                        {selected && (
                          <span className="w-4 h-4 rounded-full bg-[#D41514] flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-[#8E8D8C] block leading-tight tabular-nums">
                        {item.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>

              {liveTargetsPreview && (
                <div className="glass-well rounded-xl px-3 py-2 flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-[#8E8D8C]">Daily Targets</span>
                  <span className="font-semibold text-[#CDCBCA]">
                    <span className="text-[#E63946] font-bold">{liveTargetsPreview.calorieTarget} kcal</span> ·{' '}
                    {liveTargetsPreview.proteinTarget}g P · {liveTargetsPreview.carbTarget}g C ·{' '}
                    {liveTargetsPreview.fatTarget}g F
                  </span>
                </div>
              )}
            </div>

            {/* Optional Gemini API Key + Direct Link */}
            <div className="space-y-1.5 pt-1 border-t border-[#CDCBCA]/10">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label
                  htmlFor="onboarding-gemini-key"
                  className="text-xs font-semibold text-[#8E8D8C]"
                >
                  Google Gemini API Key (Optional — For AI Photo Scan)
                </label>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D41514]/15 border border-[#D41514]/45 text-[11px] font-semibold text-[#ff4d4d] hover:bg-[#D41514]/25 transition-colors shrink-0"
                >
                  <span>Get Free API Key ↗</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  id="onboarding-gemini-key"
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={hasExistingDeviceKey ? 'Device key active (paste to replace)...' : 'AIzaSy...'}
                  autoComplete="off"
                  spellCheck={false}
                  className="glass-well w-full rounded-xl pl-10 pr-11 py-3 text-sm font-mono text-[#CDCBCA] placeholder:text-[#8E8D8C]/45 bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((prev) => !prev)}
                  aria-label={showApiKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <p className="text-[11px] text-[#8E8D8C] leading-relaxed">
                Paste your free key now to unlock AI Meal Photo Scanning, or skip and add it anytime later.
              </p>
            </div>

            {validationError && (
              <div
                role="alert"
                className="p-3.5 bg-[#D41514]/15 border border-[#D41514]/50 rounded-2xl flex items-start gap-2.5 text-[#E63946] text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{validationError}</span>
              </div>
            )}

            {/* Primary Laser Crimson CTA */}
            <button
              type="submit"
              disabled={submitting}
              className="glass-btn-crimson w-full py-3.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(212,21,20,0.45)] disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Initializing Local Vault...</span>
                </>
              ) : (
                <span>Start Tracking →</span>
              )}
            </button>
          </form>
        </SpecularGlassCard>
      </div>
    </div>
  );
};
