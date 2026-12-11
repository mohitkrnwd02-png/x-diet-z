import React, { useState, useEffect, useRef } from 'react';
import { LocalUserAccount, UserProfile } from '../types';
import { calculateAtwaterCalories } from '../utils/nutrition';
import {
  DEFAULT_PROFILE_ID,
  DietPagluBackup,
  applyDietPagluBackup,
  createDietPagluBackupPayload,
  getLastBackupTimestamp,
  parseAndValidateBackup,
} from '../utils/storage';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import { ApiKeyStatusPill } from '../components/ApiKeyStatusPill';
import {
  RotateCcw,
  Check,
  Calculator,
  Download,
  Upload,
  AlertCircle,
  Database,
  Users,
  UserPlus,
  Trash2,
  KeyRound,
} from 'lucide-react';

interface ProfileScreenProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  accounts: LocalUserAccount[];
  activeProfileId: string;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (name: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onResetOnboarding: () => void;
  onOpenEditTargets: () => void;
  onDataRestored: () => void;
  onOpenApiKeyModal: (reason?: string) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  setProfile,
  accounts,
  activeProfileId,
  onSwitchProfile,
  onCreateProfile,
  onDeleteProfile,
  onResetOnboarding,
  onOpenEditTargets,
  onDataRestored,
  onOpenApiKeyModal,
}) => {
  const [formData, setFormData] = useState<UserProfile>(profile);
  const [saved, setSaved] = useState(false);

  // Multi-user profile creation/deletion state
  const [showAddProfile, setShowAddProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Data Backup & Restore state
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastBackupTimestamp(activeProfileId));
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    backup: DietPagluBackup;
    entryCount: number;
    fileName: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFormData(profile);
  }, [profile]);

  useEffect(() => {
    setLastBackupAt(getLastBackupTimestamp(activeProfileId));
    setPendingRestore(null);
    setConfirmDeleteId(null);
  }, [activeProfileId]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const showBackupNotice = (message: string) => {
    setBackupNotice(message);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setBackupNotice(null);
    }, 4000);
  };

  const formatTimestamp = (iso: string) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleExportBackup = () => {
    setBackupError(null);
    const { payload, filename, exportedAt } = createDietPagluBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setLastBackupAt(exportedAt);
    showBackupNotice(`Backup exported as ${filename}`);
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupError(null);
    setBackupNotice(null);

    try {
      const text = await file.text();
      const validation = parseAndValidateBackup(text);
      if (!validation.valid) {
        setPendingRestore(null);
        setBackupError('error' in validation ? validation.error : 'Invalid backup file.');
        return;
      }
      setPendingRestore({
        backup: validation.backup,
        entryCount: validation.entryCount,
        fileName: file.name,
      });
    } catch {
      setPendingRestore(null);
      setBackupError('Unable to read the selected backup file.');
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    applyDietPagluBackup(pendingRestore.backup);
    setLastBackupAt(getLastBackupTimestamp());
    setPendingRestore(null);
    setBackupError(null);
    onDataRestored();
    showBackupNotice('Backup restored! Targets, mealsByDate history, and profiles are now updated.');
  };

  const handleCreateProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    onCreateProfile(trimmed);
    setNewProfileName('');
    setShowAddProfile(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const reconciledCalories = calculateAtwaterCalories(
      formData.proteinTarget,
      formData.carbTarget,
      formData.fatTarget
    );
    setProfile({
      ...formData,
      calorieTarget: reconciledCalories > 0 ? reconciledCalories : formData.calorieTarget,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const handleMacroFieldChange = (field: 'proteinTarget' | 'carbTarget' | 'fatTarget', val: number) => {
    const clean = Math.max(0, Math.round(Number(val) || 0));
    const next = { ...formData, [field]: clean };
    next.calorieTarget = calculateAtwaterCalories(next.proteinTarget, next.carbTarget, next.fatTarget);
    setFormData(next);
  };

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
              Your Profile &amp; Goals
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <ApiKeyStatusPill onClick={() => onOpenApiKeyModal()} />
            <button
              type="button"
              onClick={onOpenEditTargets}
              className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Calculator className="w-4 h-4 text-[#D41514]" />
              <span className="hidden sm:inline">Auto-Calculate Targets</span>
              <span className="sm:hidden">Targets</span>
            </button>
          </div>
        </div>
      </SpecularGlassCard>

      {saved && (
        <SpecularGlassCard variant="subcard" className="p-4 rounded-2xl ring-1 ring-[#D41514]/70">
          <div className="flex items-center gap-3 text-[#CDCBCA] text-sm">
            <Check className="w-5 h-5 text-[#D41514] shrink-0" />
            <span>Profile and nutrition targets successfully updated!</span>
          </div>
        </SpecularGlassCard>
      )}

      {/* User Card */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="flex items-center gap-4">
          <div className="glass-btn-crimson cascade-t3 w-16 h-16 rounded-2xl font-bold text-2xl flex items-center justify-center shrink-0">
            {profile.name.charAt(0)}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#CDCBCA] truncate">{profile.name}</h2>
            <p className="text-xs text-[#8E8D8C] mt-0.5 tabular-nums">
              Goal: <span className="text-[#E63946] font-semibold capitalize">{profile.goal}</span> ·{' '}
              {profile.dietaryPreference} · {profile.streak} day streak
            </p>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Edit Profile Form */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-[#CDCBCA] text-base">Edit Targets & Metrics</h3>
            <button
              type="button"
              onClick={onOpenEditTargets}
              className="glass-btn-silver text-xs font-semibold px-3 py-1.5 rounded-xl"
            >
              Open Calculator
            </button>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Full Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="glass-well w-full rounded-xl px-4 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Daily Calorie Target (Atwater)</label>
              <input
                type="number"
                readOnly
                value={formData.calorieTarget}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm font-bold text-[#E63946] tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Protein Target (g)</label>
              <input
                type="number"
                min={0}
                value={formData.proteinTarget}
                onChange={(e) => handleMacroFieldChange('proteinTarget', Number(e.target.value))}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Carbs Target (g)</label>
              <input
                type="number"
                min={0}
                value={formData.carbTarget}
                onChange={(e) => handleMacroFieldChange('carbTarget', Number(e.target.value))}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Fats Target (g)</label>
              <input
                type="number"
                min={0}
                value={formData.fatTarget}
                onChange={(e) => handleMacroFieldChange('fatTarget', Number(e.target.value))}
                className="glass-well w-full rounded-xl px-4 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Age</label>
              <input
                type="number"
                value={formData.age}
                onChange={(e) => setFormData({ ...formData, age: Number(e.target.value) })}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Weight (kg)</label>
              <input
                type="number"
                step="0.5"
                value={formData.weight}
                onChange={(e) => setFormData({ ...formData, weight: Number(e.target.value) })}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#8E8D8C] mb-1 block">Height (cm)</label>
              <input
                type="number"
                value={formData.height}
                onChange={(e) => setFormData({ ...formData, height: Number(e.target.value) })}
                className="glass-well w-full rounded-xl px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <button type="submit" className="glass-btn-crimson w-full py-3.5 font-semibold rounded-xl text-sm">
            Save Changes
          </button>
        </form>
      </SpecularGlassCard>

      {/* Active User Profile Card (Multi-User Shared Device Support) */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-[#CDCBCA] text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-[#D41514]" />
                <span>Active User Profile</span>
              </h3>
              <p className="text-xs text-[#8E8D8C] mt-0.5">
                Isolated local storage per user on shared devices
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddProfile((prev) => !prev)}
              className="glass-btn-silver px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#D41514]" />
              <span>{showAddProfile ? 'Close' : 'Add Profile'}</span>
            </button>
          </div>

          {showAddProfile && (
            <form onSubmit={handleCreateProfileSubmit} className="glass-subcard rounded-2xl p-3.5 space-y-2.5">
              <label className="relative z-10 text-xs font-semibold text-[#CDCBCA] block">
                New Local Profile Name
              </label>
              <div className="relative z-10 flex gap-2">
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="e.g. User 2"
                  maxLength={32}
                  className="glass-well flex-1 min-w-0 rounded-xl px-3.5 py-2 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={!newProfileName.trim()}
                  className="glass-btn-crimson px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-40 shrink-0"
                >
                  Create &amp; Switch
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {accounts.map((acc) => {
              const isActive = acc.id === activeProfileId;
              const isConfirmingDelete = confirmDeleteId === acc.id;
              return (
                <div
                  key={acc.id}
                  className={`glass-subcard cascade-card rounded-2xl p-3.5 transition-all ${
                    isActive ? 'ring-1 ring-[#D41514] shadow-[0_0_20px_rgba(212,21,20,0.25)]' : ''
                  }`}
                >
                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isActive) onSwitchProfile(acc.id);
                      }}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <div
                        className={`w-9 h-9 rounded-xl font-bold text-sm flex items-center justify-center shrink-0 ${
                          isActive ? 'glass-btn-crimson' : 'glass-well text-[#CDCBCA]'
                        }`}
                      >
                        {acc.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#CDCBCA] truncate">{acc.name}</span>
                          {isActive && <Check className="w-3.5 h-3.5 text-[#D41514] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-[#8E8D8C] truncate">
                          {isActive ? 'Currently active' : 'Tap to switch profile'} · ID: {acc.id}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSwitchProfile(acc.id)}
                          className="glass-btn-silver px-3 py-1.5 rounded-xl text-xs font-semibold"
                        >
                          Switch
                        </button>
                      )}
                      {acc.id !== DEFAULT_PROFILE_ID &&
                        (isConfirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProfile(acc.id);
                                setConfirmDeleteId(null);
                              }}
                              className="glass-btn-crimson px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="glass-btn-silver px-2 py-1.5 rounded-lg text-[11px] font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(acc.id)}
                            className="p-2 rounded-lg text-[#8E8D8C] hover:text-[#E63946] hover:bg-white/5 transition-colors"
                            aria-label={`Delete profile ${acc.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </SpecularGlassCard>

      {/* Data & Backup Card */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#CDCBCA] text-base flex items-center gap-2">
                <Database className="w-4 h-4 text-[#D41514]" />
                <span>Data &amp; Backup</span>
              </h3>
              <p className="text-xs text-[#8E8D8C] mt-1 tabular-nums">
                {lastBackupAt ? `Last backup: ${formatTimestamp(lastBackupAt)}` : 'Not backed up yet'}
              </p>
            </div>
          </div>

          {backupNotice && (
            <div className="glass-subcard rounded-2xl p-3.5 ring-1 ring-[#D41514]/65">
              <div className="relative z-10 flex items-center gap-2.5 text-xs text-[#CDCBCA]">
                <Check className="w-4 h-4 text-[#D41514] shrink-0" />
                <span>{backupNotice}</span>
              </div>
            </div>
          )}

          {backupError && (
            <div className="rounded-2xl p-3.5 bg-[#D41514]/15 border border-[#D41514]/55 flex items-center gap-2.5 text-xs text-[#E63946]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{backupError}</span>
            </div>
          )}

          {pendingRestore && (
            <div className="glass-subcard rounded-2xl p-4 ring-1 ring-[#D41514]/70 space-y-3">
              <div className="relative z-10 space-y-1">
                <h4 className="text-xs font-semibold text-[#CDCBCA]">Confirm Backup Restore</h4>
                <p className="text-xs text-[#8E8D8C] tabular-nums leading-relaxed">
                  File: <span className="text-[#CDCBCA] font-medium">{pendingRestore.fileName}</span> · Exported on{' '}
                  <span className="text-[#CDCBCA] font-medium">{formatTimestamp(pendingRestore.backup.exportedAt)}</span>{' '}
                  ({pendingRestore.entryCount} stored {pendingRestore.entryCount === 1 ? 'entry' : 'entries'}). This
                  will overwrite your current local data.
                </p>
              </div>
              <div className="relative z-10 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="glass-btn-silver flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  className="glass-btn-crimson flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold"
                >
                  Confirm Restore
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFileSelected}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExportBackup}
              className="glass-btn-crimson py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Export Backup (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#D41514]" />
              <span>Restore Backup (.json)</span>
            </button>
          </div>
        </div>
      </SpecularGlassCard>

      {/* Restart Onboarding & API Key Settings */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-3">
          <h3 className="font-bold text-[#CDCBCA] text-base">App Settings</h3>
          <button
            type="button"
            onClick={() => onOpenApiKeyModal()}
            className="glass-btn-silver w-full py-3 rounded-xl text-[#CDCBCA] font-semibold text-xs flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4 text-[#D41514]" />
            <span>Manage Gemini API Key</span>
          </button>
          <button
            type="button"
            onClick={onResetOnboarding}
            className="glass-btn-silver w-full py-3 rounded-xl text-[#E63946] font-semibold text-xs flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Onboarding Wizard</span>
          </button>
        </div>
      </SpecularGlassCard>

      <div className="text-center text-[#8E8D8C] text-xs pt-4">
        <span className="font-semibold text-[#CDCBCA]">Diet</span>{' '}
        <span className="font-semibold text-[#D41514]">Paglu</span> · Track Every Bite · Clinical Nutrition & Macro Tracker
      </div>
    </div>
  );
};
