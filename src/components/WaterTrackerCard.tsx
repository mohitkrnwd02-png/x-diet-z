import React, { useEffect, useState } from 'react';
import { HydrationReminderSettings } from '../types';
import { SpecularGlassCard } from './SpecularGlassCard';
import { Droplets, Plus, Minus, SlidersHorizontal, Check, Bell, BellOff, Volume2, Sparkles } from 'lucide-react';

interface WaterTrackerCardProps {
  selectedDate: string;
  consumedMl: number;
  targetMl: number;
  reminderSettings: HydrationReminderSettings;
  onUpdateWater: (nextMl: number) => void;
  onUpdateTarget: (nextTargetMl: number) => void;
  onUpdateReminderSettings: (next: HydrationReminderSettings) => void;
  onTestReminder: () => void;
}

const GLASS_SIZE_ML = 250;

function formatIntervalLabel(minutes: number): string {
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  if (minutes === 90) return '1.5h';
  return `${minutes}m`;
}

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

export const WaterTrackerCard: React.FC<WaterTrackerCardProps> = ({
  selectedDate,
  consumedMl,
  targetMl,
  reminderSettings,
  onUpdateWater,
  onUpdateTarget,
  onUpdateReminderSettings,
  onTestReminder,
}) => {
  const [editingGoal, setEditingGoal] = useState(false);
  const [editingReminders, setEditingReminders] = useState(false);
  const [goalInput, setGoalInput] = useState<string>(String(targetMl || 3000));
  const [customMinutesInput, setCustomMinutesInput] = useState<string>(String(reminderSettings.intervalMinutes || 60));
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setCustomMinutesInput(String(reminderSettings.intervalMinutes || 60));
  }, [reminderSettings.intervalMinutes]);

  useEffect(() => {
    if (!reminderSettings.enabled) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [reminderSettings.enabled]);

  const safeTarget = Math.max(250, targetMl || 3000);
  const safeConsumed = Math.max(0, consumedMl || 0);
  const targetGlasses = Math.max(1, Math.round(safeTarget / GLASS_SIZE_ML));
  const consumedGlasses = Number((safeConsumed / GLASS_SIZE_ML).toFixed(1));
  const filledWholeGlasses = Math.floor(safeConsumed / GLASS_SIZE_ML);
  const progressPct = Math.min(100, Math.round((safeConsumed / safeTarget) * 100));
  const goalReached = safeConsumed >= safeTarget;
  const remainingMl = Math.max(0, safeTarget - safeConsumed);

  // Cap clickable visual glass slots at 16 so layout stays compact even for high targets
  const visualGlassSlots = Math.min(16, targetGlasses);

  // Hydration pace & next-reminder countdown calculations
  const nowDate = new Date(nowMs);
  const currentHourFloat = nowDate.getHours() + nowDate.getMinutes() / 60;
  const windowHoursRemaining = Math.max(1, reminderSettings.endHour - currentHourFloat);
  const recommendedPaceMlPerHr = remainingMl > 0 ? Math.ceil(remainingMl / windowHoursRemaining / 50) * 50 : 0;

  let nextReminderText = '';
  if (reminderSettings.enabled && !goalReached) {
    const intervalMs = Math.max(15, reminderSettings.intervalMinutes) * 60_000;
    const baseDue = (reminderSettings.lastTriggeredAt || nowMs) + intervalMs;
    const dueAt = Math.max(baseDue, reminderSettings.snoozedUntil || 0);
    const diffMin = Math.max(0, Math.ceil((dueAt - nowMs) / 60_000));
    const currentHour = nowDate.getHours();
    const inWindow =
      reminderSettings.startHour <= reminderSettings.endHour
        ? currentHour >= reminderSettings.startHour && currentHour < reminderSettings.endHour
        : currentHour >= reminderSettings.startHour || currentHour < reminderSettings.endHour;

    if (!inWindow) {
      nextReminderText = `Paused outside ${formatHourLabel(reminderSettings.startHour)}–${formatHourLabel(
        reminderSettings.endHour
      )}`;
    } else if (diffMin <= 1) {
      nextReminderText = 'Next reminder due shortly';
    } else {
      nextReminderText = `Next reminder in ${diffMin}m`;
    }
  }

  const handleToggleGlass = (slotIndex: number) => {
    const clickedGlasses = slotIndex + 1;
    const clickedMl = clickedGlasses * GLASS_SIZE_ML;
    if (filledWholeGlasses === clickedGlasses && safeConsumed === clickedMl) {
      onUpdateWater(Math.max(0, clickedMl - GLASS_SIZE_ML));
    } else {
      onUpdateWater(clickedMl);
    }
  };

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(goalInput));
    if (Number.isFinite(parsed) && parsed >= 500 && parsed <= 10000) {
      onUpdateTarget(parsed);
      setEditingGoal(false);
    }
  };

  const handleToggleRemindersEnabled = () => {
    const nextEnabled = !reminderSettings.enabled;
    onUpdateReminderSettings({
      ...reminderSettings,
      enabled: nextEnabled,
      lastTriggeredAt: nextEnabled ? Date.now() : reminderSettings.lastTriggeredAt,
      snoozedUntil: null,
    });
    setNowMs(Date.now());
  };

  const handleSelectInterval = (minutes: number) => {
    const clean = Math.max(15, Math.min(360, Math.round(minutes)));
    onUpdateReminderSettings({
      ...reminderSettings,
      enabled: true,
      intervalMinutes: clean,
      lastTriggeredAt: Date.now(),
      snoozedUntil: null,
    });
    setNowMs(Date.now());
  };

  const handleCustomIntervalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customMinutesInput);
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 360) {
      handleSelectInterval(parsed);
    }
  };

  const handleToggleBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }

    if (reminderSettings.browserNotifications) {
      onUpdateReminderSettings({ ...reminderSettings, browserNotifications: false });
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {
        perm = Notification.permission;
      }
    }
    setNotifPermission(perm);

    if (perm === 'granted') {
      onUpdateReminderSettings({ ...reminderSettings, browserNotifications: true, enabled: true });
    }
  };

  return (
    <SpecularGlassCard className="rounded-2xl p-5">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="glass-well cascade-t3 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5 text-[#D41514]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-[#CDCBCA] text-sm">Daily Water Intake</h3>
              <p className="text-xs text-[#8E8D8C] tabular-nums truncate">
                {consumedGlasses} / {targetGlasses} glasses · {safeConsumed} / {safeTarget} ml
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingGoal(false);
                setEditingReminders((prev) => !prev);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                reminderSettings.enabled ? 'glass-btn-crimson' : 'glass-btn-silver'
              }`}
              aria-label="Configure hourly hydration reminders"
            >
              {reminderSettings.enabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              <span>{reminderSettings.enabled ? formatIntervalLabel(reminderSettings.intervalMinutes) : 'Remind'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingReminders(false);
                setGoalInput(String(safeTarget));
                setEditingGoal((prev) => !prev);
              }}
              className="glass-btn-silver px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              aria-label="Edit hydration target"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Goal</span>
            </button>
          </div>
        </div>

        {/* Inline Hourly Reminder Settings Drawer */}
        {editingReminders && (
          <div className="glass-subcard rounded-2xl p-3.5 space-y-3">
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-[#CDCBCA]">Hourly Hydration Reminders</h4>
                <p className="text-[11px] text-[#8E8D8C]">Visual prompts &amp; optional browser alerts</p>
              </div>
              <button
                type="button"
                onClick={handleToggleRemindersEnabled}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                  reminderSettings.enabled ? 'glass-btn-crimson' : 'glass-btn-silver'
                }`}
              >
                {reminderSettings.enabled ? 'Active' : 'Off'}
              </button>
            </div>

            {/* Interval Presets */}
            <div className="relative z-10 space-y-1.5">
              <span className="text-[11px] font-medium text-[#8E8D8C] block">Reminder Frequency</span>
              <div className="grid grid-cols-5 gap-1.5">
                {[30, 60, 90, 120, 180].map((mins) => {
                  const active = reminderSettings.intervalMinutes === mins && reminderSettings.enabled;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => handleSelectInterval(mins)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold tabular-nums ${
                        active ? 'glass-btn-crimson' : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                      }`}
                    >
                      {formatIntervalLabel(mins)}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleCustomIntervalSubmit} className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  min={15}
                  max={360}
                  step={5}
                  value={customMinutesInput}
                  onChange={(e) => setCustomMinutesInput(e.target.value)}
                  className="glass-well w-24 rounded-xl px-2.5 py-1.5 text-xs tabular-nums"
                  aria-label="Custom reminder interval in minutes"
                />
                <span className="text-[11px] text-[#8E8D8C] flex-1">minutes custom interval</span>
                <button type="submit" className="glass-btn-silver px-3 py-1.5 rounded-xl text-xs font-semibold">
                  Set
                </button>
              </form>
            </div>

            {/* Active Hours Window */}
            <div className="relative z-10 grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-[#8E8D8C] mb-1 block">Start Hour</label>
                <select
                  value={reminderSettings.startHour}
                  onChange={(e) =>
                    onUpdateReminderSettings({ ...reminderSettings, startHour: Number(e.target.value) })
                  }
                  className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  {Array.from({ length: 18 }, (_, i) => i + 5).map((hr) => (
                    <option key={hr} value={hr}>
                      {formatHourLabel(hr)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#8E8D8C] mb-1 block">End Hour</label>
                <select
                  value={reminderSettings.endHour}
                  onChange={(e) => onUpdateReminderSettings({ ...reminderSettings, endHour: Number(e.target.value) })}
                  className="glass-well w-full rounded-xl px-2.5 py-1.5 text-xs"
                >
                  {Array.from({ length: 16 }, (_, i) => i + 9).map((hr) => (
                    <option key={hr} value={hr > 23 ? 23 : hr}>
                      {formatHourLabel(hr > 23 ? 23 : hr)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Notification Channels + Test */}
            <div className="relative z-10 flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleToggleBrowserNotifications}
                disabled={notifPermission === 'unsupported' || notifPermission === 'denied'}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50 ${
                  reminderSettings.browserNotifications && notifPermission === 'granted'
                    ? 'glass-btn-crimson'
                    : 'glass-btn-silver'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>
                  {notifPermission === 'unsupported'
                    ? 'Alerts Unsupported'
                    : notifPermission === 'denied'
                    ? 'Alerts Blocked'
                    : reminderSettings.browserNotifications && notifPermission === 'granted'
                    ? 'Browser Alerts On'
                    : 'Enable Browser Alerts'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateReminderSettings({ ...reminderSettings, soundCue: !reminderSettings.soundCue })
                }
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 ${
                  reminderSettings.soundCue ? 'glass-btn-crimson' : 'glass-btn-silver'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{reminderSettings.soundCue ? 'Chime On' : 'Chime Off'}</span>
              </button>

              <button
                type="button"
                onClick={onTestReminder}
                className="glass-btn-silver ml-auto px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D41514]" />
                <span>Test Prompt</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Target Editor */}
        {editingGoal && (
          <form onSubmit={handleGoalSubmit} className="glass-subcard rounded-2xl p-3 space-y-2.5">
            <div className="relative z-10 flex items-center justify-between gap-2">
              <label htmlFor={`water-goal-${selectedDate}`} className="text-xs font-medium text-[#8E8D8C]">
                Daily Hydration Goal (ml)
              </label>
              <div className="flex items-center gap-1.5">
                {[2000, 2500, 3000, 3500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setGoalInput(String(preset));
                      onUpdateTarget(preset);
                      setEditingGoal(false);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums ${
                      safeTarget === preset ? 'glass-btn-crimson' : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA]'
                    }`}
                  >
                    {(preset / 1000).toFixed(1)}L
                  </button>
                ))}
              </div>
            </div>
            <div className="relative z-10 flex gap-2">
              <input
                id={`water-goal-${selectedDate}`}
                type="number"
                min={500}
                max={10000}
                step={250}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                className="glass-well flex-1 rounded-xl px-3 py-2 text-xs tabular-nums"
              />
              <button type="submit" className="glass-btn-crimson px-3.5 py-2 rounded-xl text-xs font-semibold">
                Save
              </button>
            </div>
          </form>
        )}

        {/* Liquid Mercury Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="cascade-t2 text-[#8E8D8C] font-medium">
              {goalReached
                ? 'Daily hydration goal reached'
                : `${remainingMl} ml left (${Math.ceil(remainingMl / GLASS_SIZE_ML)} glasses)`}
            </span>
            <span className={`cascade-t3 font-semibold ${goalReached ? 'text-[#E63946]' : 'text-[#CDCBCA]'}`}>
              {progressPct}%
            </span>
          </div>
          <div className="glass-tube w-full h-2.5 rounded-full overflow-hidden p-[1px]">
            <div
              className={`${
                goalReached ? 'liquid-fill-crimson' : 'liquid-fill-silver'
              } h-full rounded-full transition-all duration-500`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Visual Hydration Pace & Reminder Countdown Strip */}
        {!goalReached && (reminderSettings.enabled || recommendedPaceMlPerHr > 0) && (
          <div className="glass-well rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] tabular-nums">
            <span className="text-[#8E8D8C] truncate">
              {reminderSettings.enabled
                ? nextReminderText
                : `Suggested pace: ~${recommendedPaceMlPerHr} ml/hr by ${formatHourLabel(reminderSettings.endHour)}`}
            </span>
            {reminderSettings.enabled && recommendedPaceMlPerHr > 0 ? (
              <span className="text-[#CDCBCA] font-semibold shrink-0">~{recommendedPaceMlPerHr} ml/hr</span>
            ) : (
              <button
                type="button"
                onClick={() => setEditingReminders(true)}
                className="text-[#E63946] font-semibold shrink-0 hover:text-white transition-colors"
              >
                Enable Reminders
              </button>
            )}
          </div>
        )}

        {/* Interactive Tap-to-Log Water Glasses (1 glass = 250 ml) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[#8E8D8C]">
            <span>Tap a glass to log (250 ml each)</span>
            {goalReached && (
              <span className="cascade-t3 text-[#E63946] font-semibold flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Complete
              </span>
            )}
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-8 gap-2">
            {Array.from({ length: visualGlassSlots }, (_, idx) => {
              const isFilled = idx < filledWholeGlasses;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleToggleGlass(idx)}
                  aria-label={`Log ${idx + 1} ${idx === 0 ? 'glass' : 'glasses'} (${(idx + 1) * GLASS_SIZE_ML} ml)`}
                  aria-pressed={isFilled}
                  className={`h-10 rounded-xl flex flex-col items-center justify-center transition-all ${
                    isFilled
                      ? 'glass-btn-crimson shadow-[0_0_12px_rgba(212,21,20,0.38)]'
                      : 'glass-well text-[#8E8D8C] hover:text-[#CDCBCA] hover:border-[rgba(205,203,202,0.38)]'
                  }`}
                >
                  <Droplets className={`w-3.5 h-3.5 ${isFilled ? 'text-white fill-white/30' : 'text-[#8E8D8C]'}`} />
                  <span className="text-[10px] font-semibold leading-none mt-0.5 tabular-nums">{idx + 1}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onUpdateWater(Math.max(0, safeConsumed - GLASS_SIZE_ML))}
            disabled={safeConsumed <= 0}
            className="glass-btn-silver px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-40"
            aria-label="Remove 1 glass of water"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>1 Glass</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateWater(safeConsumed + GLASS_SIZE_ML)}
            className="glass-btn-crimson flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 tabular-nums"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>1 Glass (250ml)</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateWater(safeConsumed + 500)}
            className="glass-btn-silver px-3.5 py-2.5 rounded-xl text-xs font-semibold tabular-nums"
          >
            +500ml
          </button>
        </div>
      </div>
    </SpecularGlassCard>
  );
};
