import React, { useState, useEffect } from 'react';
import { UserProfile } from '../types';
import {
  ACTIVITY_FACTORS,
  calculateAtwaterCalories,
  calculateScientificTargets,
  cmToFeetInches,
  feetInchesToCm,
} from '../utils/nutrition';
import { X, Calculator, Check, ChevronDown, ChevronUp } from 'lucide-react';

interface EditTargetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  onSaveProfile: (updated: UserProfile) => void;
}

export const EditTargetsModal: React.FC<EditTargetsModalProps> = ({
  isOpen,
  onClose,
  profile,
  onSaveProfile,
}) => {
  const [calorieTarget, setCalorieTarget] = useState(profile.calorieTarget);
  const [proteinTarget, setProteinTarget] = useState(profile.proteinTarget);
  const [carbTarget, setCarbTarget] = useState(profile.carbTarget);
  const [fatTarget, setFatTarget] = useState(profile.fatTarget);

  // Auto-Calculate section state
  const [showCalculator, setShowCalculator] = useState(true);
  const [age, setAge] = useState(profile.age);
  const [gender, setGender] = useState<UserProfile['gender']>(profile.gender);
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>('cm');
  const [heightCm, setHeightCm] = useState(profile.height);
  const initialFtIn = cmToFeetInches(profile.height);
  const [heightFeet, setHeightFeet] = useState(initialFtIn.feet);
  const [heightInches, setHeightInches] = useState(initialFtIn.inches);
  const [weightKg, setWeightKg] = useState(profile.weight);
  const [activityLevel, setActivityLevel] = useState<UserProfile['activityLevel']>(profile.activityLevel);
  const [goal, setGoal] = useState<UserProfile['goal']>(profile.goal);
  const [proteinPerKg, setProteinPerKg] = useState<number>(
    profile.goal === 'lose' ? 2.0 : profile.goal === 'gain' ? 1.9 : 1.8
  );

  useEffect(() => {
    if (isOpen) {
      setCalorieTarget(profile.calorieTarget);
      setProteinTarget(profile.proteinTarget);
      setCarbTarget(profile.carbTarget);
      setFatTarget(profile.fatTarget);
      setAge(profile.age);
      setGender(profile.gender);
      setHeightCm(profile.height);
      const ftIn = cmToFeetInches(profile.height);
      setHeightFeet(ftIn.feet);
      setHeightInches(ftIn.inches);
      setWeightKg(profile.weight);
      setActivityLevel(profile.activityLevel);
      setGoal(profile.goal);
      setProteinPerKg(profile.goal === 'lose' ? 2.0 : profile.goal === 'gain' ? 1.9 : 1.8);
    }
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const effectiveHeightCm = heightUnit === 'cm' ? heightCm : feetInchesToCm(heightFeet, heightInches);

  const calcPreview = calculateScientificTargets({
    age,
    gender,
    heightCm: effectiveHeightCm,
    weightKg,
    activityLevel,
    goal,
    proteinPerKg,
  });

  const handleHeightUnitChange = (nextUnit: 'cm' | 'ft') => {
    if (nextUnit === heightUnit) return;
    if (nextUnit === 'ft') {
      const { feet, inches } = cmToFeetInches(heightCm);
      setHeightFeet(feet);
      setHeightInches(inches);
    } else {
      setHeightCm(Math.round(feetInchesToCm(heightFeet, heightInches)));
    }
    setHeightUnit(nextUnit);
  };

  const handleGoalChange = (nextGoal: UserProfile['goal']) => {
    setGoal(nextGoal);
    setProteinPerKg(nextGoal === 'lose' ? 2.0 : nextGoal === 'gain' ? 1.9 : 1.8);
  };

  const handleApplyCalculated = () => {
    setCalorieTarget(calcPreview.calorieTarget);
    setProteinTarget(calcPreview.proteinTarget);
    setCarbTarget(calcPreview.carbTarget);
    setFatTarget(calcPreview.fatTarget);
  };

  const handleMacroEdit = (field: 'p' | 'c' | 'f', value: number) => {
    const clean = Math.max(0, Math.round(Number(value) || 0));
    const nextP = field === 'p' ? clean : proteinTarget;
    const nextC = field === 'c' ? clean : carbTarget;
    const nextF = field === 'f' ? clean : fatTarget;
    if (field === 'p') setProteinTarget(clean);
    if (field === 'c') setCarbTarget(clean);
    if (field === 'f') setFatTarget(clean);
    setCalorieTarget(calculateAtwaterCalories(nextP, nextC, nextF));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const reconciledCalories = calculateAtwaterCalories(proteinTarget, carbTarget, fatTarget);
    onSaveProfile({
      ...profile,
      age,
      gender,
      height: Math.round(effectiveHeightCm),
      weight: weightKg,
      activityLevel,
      goal,
      calorieTarget: reconciledCalories > 0 ? reconciledCalories : calorieTarget,
      proteinTarget,
      carbTarget,
      fatTarget,
    });
    onClose();
  };

  const atwaterFromMacros = calculateAtwaterCalories(proteinTarget, carbTarget, fatTarget);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="glass-modal w-full max-w-xl rounded-t-[32px] sm:rounded-[32px] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="relative z-10 px-6 py-4 border-b border-[rgba(205,203,202,0.14)] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
            <Calculator className="w-5 h-5 text-[#D41514]" />
            <span>Edit Daily Targets</span>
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

        <form onSubmit={handleSave} className="relative z-10 p-6 space-y-5 overflow-y-auto flex-1">
          {/* Auto-Calculate My Targets Section */}
          <div className="glass-subcard cascade-card rounded-2xl overflow-hidden">
            <button
              type="button"
              data-cascade-passthrough="true"
              onClick={() => setShowCalculator(!showCalculator)}
              className="relative z-10 w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-white/[0.03] transition-colors"
            >
              <div>
                <h3 className="text-sm font-semibold text-[#CDCBCA]">Auto-Calculate My Targets</h3>
                <p className="text-xs text-[#8E8D8C]">Mifflin-St Jeor BMR, TDEE & sports macro split</p>
              </div>
              {showCalculator ? (
                <ChevronUp className="w-5 h-5 text-[#8E8D8C] shrink-0" />
              ) : (
                <ChevronDown className="w-5 h-5 text-[#8E8D8C] shrink-0" />
              )}
            </button>

            {showCalculator && (
              <div className="relative z-10 px-4 pb-4 pt-3 border-t border-[rgba(205,203,202,0.12)] space-y-4">
                {/* Goal Selector */}
                <div>
                  <label className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">Goal</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'lose', label: 'Fat Loss', sub: '-500 kcal' },
                      { id: 'maintain', label: 'Maintenance', sub: 'TDEE' },
                      { id: 'gain', label: 'Lean Bulk', sub: '+350 kcal' },
                    ].map((g) => (
                      <button
                        type="button"
                        key={g.id}
                        onClick={() => handleGoalChange(g.id as UserProfile['goal'])}
                        className={`py-2.5 px-2 rounded-xl text-center transition-all ${
                          goal === g.id ? 'glass-btn-crimson' : 'glass-well text-[#CDCBCA]'
                        }`}
                      >
                        <span className="text-xs font-semibold block">{g.label}</span>
                        <span className={`text-[11px] tabular-nums ${goal === g.id ? 'text-white/85' : 'text-[#8E8D8C]'}`}>
                          {g.sub}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Age, Gender, Weight */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Age</label>
                    <input
                      type="number"
                      min={12}
                      max={100}
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value))}
                      className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Gender</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as UserProfile['gender'])}
                      className="glass-well w-full rounded-xl px-2.5 py-2.5 text-sm"
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={30}
                      max={250}
                      value={weightKg}
                      onChange={(e) => setWeightKg(Number(e.target.value))}
                      className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
                    />
                  </div>
                </div>

                {/* Height (cm or ft/in) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#8E8D8C]">Height</label>
                    <div className="glass-well flex items-center gap-1 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => handleHeightUnitChange('cm')}
                        className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                          heightUnit === 'cm' ? 'glass-btn-crimson' : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                        }`}
                      >
                        cm
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHeightUnitChange('ft')}
                        className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                          heightUnit === 'ft' ? 'glass-btn-crimson' : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                        }`}
                      >
                        ft / in
                      </button>
                    </div>
                  </div>
                  {heightUnit === 'cm' ? (
                    <input
                      type="number"
                      min={100}
                      max={240}
                      value={heightCm}
                      onChange={(e) => setHeightCm(Number(e.target.value))}
                      className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="relative">
                        <input
                          type="number"
                          min={3}
                          max={8}
                          value={heightFeet}
                          onChange={(e) => setHeightFeet(Number(e.target.value))}
                          className="glass-well w-full rounded-xl px-3 py-2.5 pr-9 text-sm tabular-nums"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8E8D8C]">ft</span>
                      </div>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={11}
                          value={heightInches}
                          onChange={(e) => setHeightInches(Number(e.target.value))}
                          className="glass-well w-full rounded-xl px-3 py-2.5 pr-9 text-sm tabular-nums"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8E8D8C]">in</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Activity Level & Protein Factor */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Activity Level</label>
                    <select
                      value={activityLevel}
                      onChange={(e) => setActivityLevel(e.target.value as UserProfile['activityLevel'])}
                      className="glass-well w-full rounded-xl px-3 py-2.5 text-sm"
                    >
                      {Object.entries(ACTIVITY_FACTORS).map(([key, info]) => (
                        <option key={key} value={key}>
                          {info.label} (×{info.factor})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Protein Target Rate</label>
                    <select
                      value={proteinPerKg}
                      onChange={(e) => setProteinPerKg(Number(e.target.value))}
                      className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
                    >
                      <option value={1.8}>1.8 g / kg body weight</option>
                      <option value={1.9}>1.9 g / kg body weight</option>
                      <option value={2.0}>2.0 g / kg body weight</option>
                    </select>
                  </div>
                </div>

                {/* Scientific Readout Summary */}
                <div className="glass-well rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#8E8D8C] tabular-nums">
                    <span>Mifflin-St Jeor BMR: <strong className="text-[#CDCBCA]">{calcPreview.bmr} kcal</strong></span>
                    <span>·</span>
                    <span>TDEE: <strong className="text-[#CDCBCA]">{calcPreview.tdee} kcal</strong></span>
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[#8E8D8C]">
                      Recommended: <strong className="text-[#E63946]">{calcPreview.calorieTarget} kcal</strong>
                    </span>
                    <span className="text-[#CDCBCA]">
                      P {calcPreview.proteinTarget}g · C {calcPreview.carbTarget}g · F {calcPreview.fatTarget}g
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyCalculated}
                    className="glass-btn-silver w-full py-2.5 rounded-xl text-xs font-semibold"
                  >
                    Apply Calculated Targets Below
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Target Inputs (Atwater-synced) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#CDCBCA]">Daily Nutrition Targets</h3>
              <span className="text-xs text-[#8E8D8C] tabular-nums">
                Atwater Total: <span className="text-[#CDCBCA] font-semibold">{atwaterFromMacros} kcal</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Calories (kcal)</label>
                <input
                  type="number"
                  value={calorieTarget}
                  readOnly
                  className="glass-well w-full rounded-xl px-3 py-2.5 text-[#E63946] font-bold text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Protein (g)</label>
                <input
                  type="number"
                  min={0}
                  value={proteinTarget}
                  onChange={(e) => handleMacroEdit('p', Number(e.target.value))}
                  className="glass-well w-full rounded-xl px-3 py-2.5 font-semibold text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Carbs (g)</label>
                <input
                  type="number"
                  min={0}
                  value={carbTarget}
                  onChange={(e) => handleMacroEdit('c', Number(e.target.value))}
                  className="glass-well w-full rounded-xl px-3 py-2.5 font-semibold text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#8E8D8C] mb-1 block">Fats (g)</label>
                <input
                  type="number"
                  min={0}
                  value={fatTarget}
                  onChange={(e) => handleMacroEdit('f', Number(e.target.value))}
                  className="glass-well w-full rounded-xl px-3 py-2.5 font-semibold text-sm tabular-nums"
                />
              </div>
            </div>
            <p className="text-xs text-[#8E8D8C]">
              Calories auto-sync via the Atwater formula (Protein×4 + Carbs×4 + Fats×9) for exact macro consistency.
            </p>
          </div>

          <button
            type="submit"
            className="glass-btn-crimson w-full py-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Save Daily Targets</span>
          </button>
        </form>
      </div>
    </div>
  );
};
