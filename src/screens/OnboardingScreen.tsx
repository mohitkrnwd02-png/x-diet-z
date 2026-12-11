import React, { useState } from 'react';
import { UserProfile } from '../types';
import { calculateScientificTargets } from '../utils/nutrition';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { BrandLogo } from '../components/BrandLogo';
import { OnboardingHeroBanner } from '../components/OnboardingHeroBanner';
import { ArrowRight, ArrowLeft, Check, Target, Activity, Heart, AlertCircle } from 'lucide-react';

interface OnboardingScreenProps {
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile) => void;
}

type GenderSelection = '' | UserProfile['gender'];

const DIETARY_OPTIONS = [
  { id: 'Balanced', label: 'Balanced' },
  { id: 'High Protein', label: 'High Protein' },
  { id: 'Keto', label: 'Keto' },
  { id: 'Vegetarian', label: 'Vegetarian' },
  { id: 'Vegan', label: 'Vegan' },
  { id: 'Low Carb', label: 'Low Carb' },
  { id: 'Mediterranean', label: 'Mediterranean' },
  { id: 'Paleo', label: 'Paleo' },
] as const;

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ initialProfile, onComplete }) => {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<UserProfile>(() => ({
    ...initialProfile,
  }));

  const [nameInput, setNameInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [genderInput, setGenderInput] = useState<GenderSelection>('');
  const [heightInput, setHeightInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [targetWeightInput, setTargetWeightInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const totalSteps = 5;

  const isStep5Valid =
    nameInput.trim().length > 0 &&
    genderInput !== '' &&
    ageInput.trim() !== '' &&
    Number.isFinite(Number(ageInput)) &&
    Number(ageInput) > 0 &&
    heightInput.trim() !== '' &&
    Number.isFinite(Number(heightInput)) &&
    Number(heightInput) > 0 &&
    weightInput.trim() !== '' &&
    Number.isFinite(Number(weightInput)) &&
    Number(weightInput) > 0 &&
    targetWeightInput.trim() !== '' &&
    Number.isFinite(Number(targetWeightInput)) &&
    Number(targetWeightInput) > 0;

  const handleNext = () => {
    if (step < totalSteps) {
      setValidationError(null);
      setStep(step + 1);
      return;
    }

    const trimmedName = nameInput.trim();
    const parsedAge = Number(ageInput);
    const parsedHeight = Number(heightInput);
    const parsedWeight = Number(weightInput);
    const parsedTargetWeight = Number(targetWeightInput);

    const invalidFields: string[] = [];
    if (!trimmedName) invalidFields.push('Name');
    if (!ageInput.trim() || !Number.isFinite(parsedAge) || parsedAge <= 0) invalidFields.push('Age');
    if (!genderInput) invalidFields.push('Gender');
    if (!heightInput.trim() || !Number.isFinite(parsedHeight) || parsedHeight <= 0) invalidFields.push('Height');
    if (!weightInput.trim() || !Number.isFinite(parsedWeight) || parsedWeight <= 0) invalidFields.push('Weight');
    if (!targetWeightInput.trim() || !Number.isFinite(parsedTargetWeight) || parsedTargetWeight <= 0) {
      invalidFields.push('Target Weight');
    }

    if (invalidFields.length > 0) {
      setValidationError(`Please enter valid positive values for: ${invalidFields.join(', ')}.`);
      return;
    }

    setValidationError(null);

    const calculated = calculateScientificTargets({
      age: parsedAge,
      gender: genderInput as UserProfile['gender'],
      heightCm: parsedHeight,
      weightKg: parsedWeight,
      activityLevel: profile.activityLevel,
      goal: profile.goal,
    });

    const finalProfile: UserProfile = {
      ...profile,
      name: trimmedName,
      age: parsedAge,
      gender: genderInput as UserProfile['gender'],
      height: parsedHeight,
      weight: parsedWeight,
      targetWeight: parsedTargetWeight,
      calorieTarget: calculated.calorieTarget,
      proteinTarget: calculated.proteinTarget,
      carbTarget: calculated.carbTarget,
      fatTarget: calculated.fatTarget,
    };

    onComplete(finalProfile);
  };

  const handlePrev = () => {
    setValidationError(null);
    if (step > 1) setStep(step - 1);
  };

  return (
    <div className="min-h-screen bg-[#080808] text-[#CDCBCA] flex flex-col justify-between p-6 max-w-md mx-auto relative overflow-hidden">
      {/* Ambient Caustic Light Orbs */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className="absolute -top-24 -left-24 w-[380px] h-[380px] rounded-full blur-[72px]"
          style={{
            background: 'radial-gradient(circle, rgba(212, 21, 20, 0.16) 0%, rgba(212, 21, 20, 0.05) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute top-[42%] -right-24 w-[340px] h-[340px] rounded-full blur-[76px]"
          style={{
            background: 'radial-gradient(circle, rgba(205, 203, 202, 0.09) 0%, rgba(205, 203, 202, 0.03) 50%, transparent 74%)',
          }}
        />
      </div>

      {/* Header / Progress */}
      <div className="z-10 pt-2">
        <SpecularGlassCard interactiveCascade={false} className="rounded-2xl px-4 py-3 mb-5">
          <div className="flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={handlePrev}
                className="glass-btn-silver min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full"
                aria-label="Previous step"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-[38px]" />
            )}
            <BrandLogo size="md" align="center" />
            <span className="text-xs text-[#8E8D8C] font-medium tabular-nums">
              {step} of {totalSteps}
            </span>
          </div>
        </SpecularGlassCard>

        {/* Liquid Mercury Progress Bar */}
        <div className="glass-tube w-full h-2.5 rounded-full overflow-hidden mb-6 p-[1px]">
          <div
            className="liquid-fill-crimson h-full transition-all duration-300 rounded-full"
            style={{ width: `${(step / totalSteps) * 100}%` }}
          />
        </div>
      </div>

      {/* Step Content */}
      <div className="z-10 flex-1 flex flex-col justify-center pb-10">
        {step === 1 && (
          <div className="space-y-5 text-center">
            <OnboardingHeroBanner step={1} />
            <h1 className="text-3xl font-bold tracking-tight text-[#CDCBCA] text-balance">
              Track Every Bite With Precision
            </h1>
            <p className="text-[#8E8D8C] text-sm max-w-xs mx-auto leading-relaxed">
              Snap a photo of your meal. x Diet z breaks down composite Indian and international dishes using clinical IFCT and USDA nutrition data.
            </p>
            <div className="pt-4 grid grid-cols-3 gap-3 text-left">
              <SpecularGlassCard variant="subcard" className="p-3 rounded-2xl">
                <Target className="w-5 h-5 text-[#D41514] mb-1" />
                <h3 className="text-xs font-semibold text-[#CDCBCA]">Instant Scan</h3>
                <p className="text-[11px] text-[#8E8D8C]">Ingredient breakdown</p>
              </SpecularGlassCard>
              <SpecularGlassCard variant="subcard" className="p-3 rounded-2xl">
                <Activity className="w-5 h-5 text-[#D41514] mb-1" />
                <h3 className="text-xs font-semibold text-[#CDCBCA]">Atwater Math</h3>
                <p className="text-[11px] text-[#8E8D8C]">Zero rounding drift</p>
              </SpecularGlassCard>
              <SpecularGlassCard variant="subcard" className="p-3 rounded-2xl">
                <Heart className="w-5 h-5 text-[#D41514] mb-1" />
                <h3 className="text-xs font-semibold text-[#CDCBCA]">Mifflin-St Jeor</h3>
                <p className="text-[11px] text-[#8E8D8C]">Scientific targets</p>
              </SpecularGlassCard>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <OnboardingHeroBanner step={2} goal={profile.goal} />
            <div>
              <h2 className="text-2xl font-bold text-[#CDCBCA] mb-2">What is your main goal?</h2>
              <p className="text-[#8E8D8C] text-sm">We&apos;ll customize your daily calorie and nutrition targets.</p>
            </div>
            <div className="space-y-3">
              {[
                { id: 'lose', title: 'Fat Loss', desc: '500 kcal deficit with 2.0g/kg protein to preserve lean mass' },
                { id: 'maintain', title: 'Maintenance', desc: 'Maintain current physique at TDEE with 1.8g/kg protein' },
                { id: 'gain', title: 'Weight Gain / Lean Bulk', desc: '350 kcal surplus with 1.9g/kg protein for lean growth' },
              ].map((item) => {
                const selected = profile.goal === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProfile({ ...profile, goal: item.id as UserProfile['goal'] })}
                    className={`cascade-card w-full p-4 rounded-2xl text-left transition-all ${
                      selected
                        ? 'glass-card ring-1 ring-[#D41514] shadow-[0_0_24px_rgba(212,21,20,0.32)] text-white'
                        : 'glass-subcard text-[#CDCBCA] hover:brightness-110'
                    }`}
                  >
                    <div className="relative z-[3] flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-sm mb-0.5">{item.title}</h3>
                        <p className="text-xs text-[#8E8D8C]">{item.desc}</p>
                      </div>
                      <div
                        className={`cascade-t3 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'border-[#D41514] bg-[#D41514] text-white shadow-[0_0_12px_rgba(212,21,20,0.5)]'
                            : 'border-[rgba(205,203,202,0.28)]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <OnboardingHeroBanner step={3} />
            <div>
              <h2 className="text-2xl font-bold text-[#CDCBCA] mb-2">Dietary Preference</h2>
              <p className="text-[#8E8D8C] text-sm">Select any specific diet you follow for better AI recommendations.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {DIETARY_OPTIONS.map((option) => {
                const isSelected = profile.dietaryPreference === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setProfile({ ...profile, dietaryPreference: option.id })}
                    className={`rounded-2xl p-4 h-24 text-left transition-all duration-200 active:scale-[0.97] ${
                      isSelected
                        ? 'bg-gradient-to-br from-[#D41514]/22 via-[#161012]/90 to-[#080808]/95 border-2 border-[#D41514] shadow-[0_0_24px_rgba(212,21,20,0.38)] scale-[1.01]'
                        : 'bg-[#101014]/70 border border-[#CDCBCA]/15 hover:border-[#CDCBCA]/30'
                    }`}
                  >
                    <div className="h-full flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] uppercase tracking-wider ${
                            isSelected
                              ? 'text-[#FF4D4D] font-bold'
                              : 'text-[#CDCBCA]/55 font-semibold'
                          }`}
                        >
                          {isSelected ? 'DIET · ACTIVE' : 'DIET'}
                        </span>
                        {isSelected ? (
                          <span className="w-5 h-5 rounded-full bg-[#D41514] flex items-center justify-center shadow-[0_0_10px_#D41514] shrink-0">
                            <Check className="w-3 h-3 text-white stroke-[3]" />
                          </span>
                        ) : (
                          <span className="w-5 h-5 rounded-full border border-[#CDCBCA]/25 shrink-0" />
                        )}
                      </div>
                      <span
                        className={`text-base leading-tight ${
                          isSelected ? 'text-white font-bold' : 'text-[#CDCBCA] font-semibold'
                        }`}
                      >
                        {option.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <OnboardingHeroBanner step={4} activityLevel={profile.activityLevel} />
            <div>
              <h2 className="text-2xl font-bold text-[#CDCBCA] mb-2">Activity Level</h2>
              <p className="text-[#8E8D8C] text-sm">How active are you on a normal week?</p>
            </div>
            <div className="space-y-3">
              {[
                { id: 'sedentary', title: 'Sedentary (×1.2)', desc: 'Little or no exercise, desk job' },
                { id: 'light', title: 'Lightly Active (×1.375)', desc: 'Light exercise / sports 1-3 days/week' },
                { id: 'moderate', title: 'Moderately Active (×1.55)', desc: 'Moderate exercise / sports 3-5 days/week' },
                { id: 'very_active', title: 'Very Active (×1.725)', desc: 'Hard exercise / physical job 6-7 days/week' },
              ].map((item) => {
                const selected = profile.activityLevel === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProfile({ ...profile, activityLevel: item.id as UserProfile['activityLevel'] })}
                    className={`cascade-card w-full p-4 rounded-2xl text-left transition-all ${
                      selected
                        ? 'glass-card ring-1 ring-[#D41514] shadow-[0_0_24px_rgba(212,21,20,0.32)] text-white'
                        : 'glass-subcard text-[#CDCBCA] hover:brightness-110'
                    }`}
                  >
                    <div className="relative z-[3] flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-sm mb-0.5">{item.title}</h3>
                        <p className="text-xs text-[#8E8D8C]">{item.desc}</p>
                      </div>
                      <div
                        className={`cascade-t3 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'border-[#D41514] bg-[#D41514] text-white shadow-[0_0_12px_rgba(212,21,20,0.5)]'
                            : 'border-[rgba(205,203,202,0.28)]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-[#CDCBCA] mb-1">Your Body Metrics</h2>
              <p className="text-[#8E8D8C] text-sm">Used with the Mifflin-St Jeor equation for exact daily targets.</p>
            </div>

            <SpecularGlassCard className="rounded-3xl p-5">
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Your Name</label>
                  <input
                    type="text"
                    value={nameInput}
                    placeholder="Enter name"
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    className="glass-well w-full rounded-xl px-4 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/40"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Age (years)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={ageInput}
                      placeholder="Years"
                      onChange={(e) => {
                        setAgeInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="glass-well w-full rounded-xl px-4 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/40 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Gender</label>
                    <select
                      value={genderInput}
                      onChange={(e) => {
                        setGenderInput(e.target.value as GenderSelection);
                        if (validationError) setValidationError(null);
                      }}
                      className={`glass-well w-full rounded-xl px-4 py-3 text-sm ${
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

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Height (cm)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="0.5"
                      value={heightInput}
                      placeholder="cm"
                      onChange={(e) => {
                        setHeightInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="glass-well w-full rounded-xl px-3 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/40 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Weight (kg)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="0.5"
                      value={weightInput}
                      placeholder="kg"
                      onChange={(e) => {
                        setWeightInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="glass-well w-full rounded-xl px-3 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/40 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Target (kg)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="0.5"
                      value={targetWeightInput}
                      placeholder="kg"
                      onChange={(e) => {
                        setTargetWeightInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="glass-well w-full rounded-xl px-3 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/40 tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </SpecularGlassCard>

            {validationError ? (
              <div
                role="alert"
                className="p-3.5 bg-[#D41514]/15 border border-[#D41514]/50 rounded-2xl flex items-start gap-2.5 text-[#E63946] text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{validationError}</span>
              </div>
            ) : !isStep5Valid ? (
              <p className="text-xs text-[#8E8D8C] text-center">
                Enter your name, gender, and body metrics to calculate your daily targets.
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Footer Button */}
      <div className="z-10 pt-2">
        {step === 3 ? (
          <button
            type="button"
            onClick={handleNext}
            disabled={!profile.dietaryPreference}
            className={`w-full py-4 px-5 rounded-2xl flex items-center justify-center gap-2 transition-all duration-200 ${
              profile.dietaryPreference
                ? 'bg-[#D41514] hover:bg-[#e11c1b] text-white font-semibold shadow-[0_0_24px_rgba(212,21,20,0.45)] active:scale-[0.98]'
                : 'bg-[#101014]/80 border border-[#CDCBCA]/15 text-[#CDCBCA]/40 font-medium cursor-not-allowed'
            }`}
          >
            <span>
              {profile.dietaryPreference
                ? `Continue with ${profile.dietaryPreference} →`
                : 'Select a Dietary Preference'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            disabled={step === totalSteps && !isStep5Valid}
            className="glass-btn-crimson w-full py-4 font-semibold rounded-2xl flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>{step === totalSteps ? 'Start Tracking' : 'Continue'}</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};


