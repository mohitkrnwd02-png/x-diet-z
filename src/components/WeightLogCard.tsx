import React, { useState } from 'react';
import { UserProfile, WeightEntry } from '../types';
import { analyzeWeightTrend, applyCalorieAdjustment } from '../utils/nutrition';
import { getTodayDateKey } from '../utils/date';
import { SpecularGlassCard } from './SpecularGlassCard';
import { Scale, TrendingUp, TrendingDown, Check, Trash2, Sparkles } from 'lucide-react';

interface WeightLogCardProps {
  profile: UserProfile;
  weightLogs: WeightEntry[];
  onAddWeightLog: (date: string, weightKg: number) => void;
  onDeleteWeightLog: (id: string) => void;
  onApplyCalorieDelta: (delta: 150 | -150) => void;
}

export const WeightLogCard: React.FC<WeightLogCardProps> = ({
  profile,
  weightLogs,
  onAddWeightLog,
  onDeleteWeightLog,
  onApplyCalorieDelta,
}) => {
  const todayStr = getTodayDateKey();
  const [weightInput, setWeightInput] = useState<string>(String(profile.weight));
  const [dateInput, setDateInput] = useState<string>(todayStr);
  const [tunedNotice, setTunedNotice] = useState<string | null>(null);

  const sortedLogs = [...weightLogs].sort((a, b) => a.date.localeCompare(b.date));
  const recentLogs = [...sortedLogs].reverse().slice(0, 5);
  const trend = analyzeWeightTrend(sortedLogs, profile.goal);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 300) return;
    onAddWeightLog(dateInput || todayStr, Math.round(parsed * 10) / 10);
  };

  const handleApplyAdjustment = (delta: 150 | -150) => {
    const preview = applyCalorieAdjustment(profile, delta);
    onApplyCalorieDelta(delta);
    setTunedNotice(
      `Updated target to ${preview.calorieTarget} kcal (C ${preview.carbTarget}g · F ${preview.fatTarget}g)`
    );
    setTimeout(() => setTunedNotice(null), 3500);
  };

  // Compute SVG sparkline points for recent up to 8 logs
  const chartLogs = sortedLogs.slice(-8);
  const minW = chartLogs.length > 0 ? Math.min(...chartLogs.map((l) => l.weightKg)) - 0.5 : 0;
  const maxW = chartLogs.length > 0 ? Math.max(...chartLogs.map((l) => l.weightKg)) + 0.5 : 1;
  const spanW = Math.max(0.5, maxW - minW);

  const sparkPoints =
    chartLogs.length >= 2
      ? chartLogs
          .map((l, idx) => {
            const x = (idx / (chartLogs.length - 1)) * 220 + 10;
            const y = 44 - ((l.weightKg - minW) / spanW) * 34;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <SpecularGlassCard className="rounded-3xl p-4 sm:p-5">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl glass-well cascade-t3 text-[#D41514] flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-[#CDCBCA] text-sm">Weekly Weight Check-In</h3>
              <p className="text-xs text-[#8E8D8C] tabular-nums">
                Current: {trend.latestWeightKg ?? profile.weight} kg · Target: {profile.targetWeight} kg
              </p>
            </div>
          </div>

          {trend.hasEnoughData && (
            <div className="text-right tabular-nums">
              <span
                className={`cascade-t3 text-xs font-semibold flex items-center justify-end gap-1 ${
                  trend.status === 'on_track' ? 'text-[#CDCBCA]' : 'text-[#E63946]'
                }`}
              >
                {trend.weeklyRateKg >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-[#D41514]" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-[#D41514]" />
                )}
                {trend.weeklyRateKg >= 0 ? '+' : ''}
                {trend.weeklyRateKg.toFixed(2)} kg/wk
              </span>
              <span className="cascade-t2 text-[11px] text-[#8E8D8C] block">{trend.daysSpan}d window</span>
            </div>
          )}
        </div>

        {/* Log Weight Form */}
        <form onSubmit={handleSubmit} className="grid grid-cols-12 gap-2">
          <input
            type="date"
            value={dateInput}
            max={todayStr}
            onChange={(e) => setDateInput(e.target.value)}
            className="glass-well col-span-5 rounded-xl px-2.5 py-2 text-xs tabular-nums"
            aria-label="Weight check-in date"
          />
          <div className="col-span-4 relative">
            <input
              type="number"
              step="0.1"
              min={25}
              max={300}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              className="glass-well w-full rounded-xl pl-3 pr-7 py-2 text-xs font-semibold tabular-nums"
              aria-label="Body weight in kilograms"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#8E8D8C]">kg</span>
          </div>
          <button
            type="submit"
            className="glass-btn-crimson col-span-3 py-2 px-2 rounded-xl text-xs font-semibold"
          >
            Log
          </button>
        </form>

        {/* Mini Trend Sparkline */}
        {chartLogs.length >= 2 && (
          <div className="glass-subcard rounded-2xl px-3 py-2.5">
            <svg viewBox="0 0 240 52" className="w-full h-12 overflow-visible relative z-10">
              <polyline
                fill="none"
                stroke="#D41514"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="drop-shadow-[0_0_6px_rgba(212,21,20,0.55)]"
                points={sparkPoints}
              />
              {chartLogs.map((l, idx) => {
                const x = (idx / (chartLogs.length - 1)) * 220 + 10;
                const y = 44 - ((l.weightKg - minW) / spanW) * 34;
                return <circle key={l.id} cx={x} cy={y} r="3" fill="#CDCBCA" stroke="#D41514" strokeWidth="1.5" />;
              })}
            </svg>
          </div>
        )}

        {/* Adaptive Target Tuner Recommendation */}
        <div className="glass-subcard rounded-2xl p-3.5 space-y-2.5">
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#CDCBCA] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D41514] shrink-0" />
                <span>{trend.headline}</span>
              </p>
              <p className="text-xs text-[#8E8D8C] mt-1 leading-relaxed">{trend.detail}</p>
            </div>
          </div>

          {trend.suggestedAdjustmentKcal !== 0 && (
            <button
              type="button"
              onClick={() => handleApplyAdjustment(trend.suggestedAdjustmentKcal as 150 | -150)}
              className="glass-btn-crimson relative z-10 w-full py-2.5 px-3 rounded-xl text-xs font-semibold tabular-nums"
            >
              Apply {trend.suggestedAdjustmentKcal > 0 ? '+150 kcal' : '-150 kcal'} Adaptive Adjustment
            </button>
          )}

          {tunedNotice && (
            <p className="relative z-10 text-xs text-[#CDCBCA] flex items-center gap-1.5 tabular-nums">
              <Check className="w-3.5 h-3.5 text-[#D41514] shrink-0" />
              <span>{tunedNotice}</span>
            </p>
          )}
        </div>

        {/* Recent Check-Ins */}
        {recentLogs.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <span className="text-xs font-medium text-[#8E8D8C] block">Recent Check-Ins</span>
            {recentLogs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between text-xs glass-well rounded-xl px-3 py-1.5 tabular-nums"
              >
                <span className="text-[#8E8D8C]">{entry.date}</span>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#CDCBCA]">{entry.weightKg.toFixed(1)} kg</span>
                  <button
                    type="button"
                    onClick={() => onDeleteWeightLog(entry.id)}
                    className="p-1 text-[#8E8D8C] hover:text-[#E63946] transition-colors"
                    aria-label={`Delete weight entry ${entry.date}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SpecularGlassCard>
  );
};
