import React, { useState, useEffect, useRef } from 'react';
import { LocalUserAccount, UserProfile } from '../types';
import { calculateAtwaterCalories } from '../utils/nutrition';
import {
  AnyValidBackup,
  applyUniversalBackup,
  createFullBackupPayload,
  getLastBackupTimestampForUser,
  parseAndValidateBackupFile,
} from '../utils/persistentStore';
import { SpecularGlassCard } from '../components/SpecularGlassCard';
import {
  getNavSoundEnabled,
  setNavSoundEnabled,
  getNavHapticsEnabled,
  setNavHapticsEnabled,
  playPureDewPluck,
  triggerNavHaptic,
} from '../utils/navFeedback';
import { BrandLogo } from '../components/BrandLogo';
import { HeaderKeyActions } from '../components/ApiKeyStatusPill';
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
  LogOut,
  Sparkles,
} from 'lucide-react';
import { checkForUpdates, CURRENT_VERSION, GitHubRelease } from '../components/UpdateModal';

interface ProfileScreenProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  accounts: LocalUserAccount[];
  activeProfileId: string;
  totalMeals: number;
  totalPresets: number;
  onSwitchProfile: (profileId: string) => Promise<void> | void;
  onCreateProfile: (name: string) => Promise<void> | void;
  onDeleteProfile: (profileId: string) => Promise<void> | void;
  onResetOnboarding: () => void;
  onOpenEditTargets: () => void;
  onDataRestored: (restoredActiveId: string) => Promise<void> | void;
  onResetAllData: () => Promise<void> | void;
  onOpenApiKeyModal: () => void;
  onOpenUpdateModal?: (release: GitHubRelease) => void;
  onLogout: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  setProfile,
  accounts,
  activeProfileId,
  totalMeals,
  totalPresets,
  onSwitchProfile,
  onCreateProfile,
  onDeleteProfile,
  onResetOnboarding,
  onOpenEditTargets,
  onDataRestored,
  onResetAllData,
  onOpenApiKeyModal,
  onOpenUpdateModal,
  onLogout,
}) => {
  const [formData, setFormData] = useState<UserProfile>(profile);
  const [saved, setSaved] = useState(false);
  const [updateToastMessage, setUpdateToastMessage] = useState<string | null>(null);

  // Multi-user profile creation/deletion state
  const [showAddProfile, setShowAddProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Data Backup, Import & Reset state
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() =>
    getLastBackupTimestampForUser(activeProfileId)
  );
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    parsedBackup: AnyValidBackup;
    exportedAt: string;
    entryCount: number;
    fileName: string;
  } | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [isBusyBackupAction, setIsBusyBackupAction] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFormData(profile);
  }, [profile]);

  useEffect(() => {
    setLastBackupAt(getLastBackupTimestampForUser(activeProfileId));
    setPendingRestore(null);
    setConfirmDeleteId(null);
    setConfirmResetAll(false);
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

  const handleExportBackup = async () => {
    setBackupError(null);
    setIsBusyBackupAction(true);
    try {
      const { payload, filename, exportedAt } = await createFullBackupPayload();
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
    } catch {
      setBackupError('Failed to generate JSON backup.');
    } finally {
      setIsBusyBackupAction(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupError(null);
    setBackupNotice(null);

    try {
      const text = await file.text();
      const validation = parseAndValidateBackupFile(text);
      if (validation.valid === false) {
        setPendingRestore(null);
        setBackupError(validation.error);
        return;
      }
      setPendingRestore({
        parsedBackup: validation.parsedBackup,
        exportedAt: validation.parsedBackup.backup.exportedAt,
        entryCount: validation.entryCount,
        fileName: file.name,
      });
    } catch {
      setPendingRestore(null);
      setBackupError('Unable to read the selected backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setIsBusyBackupAction(true);
    try {
      const restoredActiveId = await applyUniversalBackup(pendingRestore.parsedBackup);
      setLastBackupAt(getLastBackupTimestampForUser(restoredActiveId));
      setPendingRestore(null);
      setBackupError(null);
      await onDataRestored(restoredActiveId);
      showBackupNotice('Backup restored successfully');
    } catch {
      setBackupError('Failed to restore backup file.');
    } finally {
      setIsBusyBackupAction(false);
    }
  };

  const handleConfirmResetAllData = async () => {
    setIsBusyBackupAction(true);
    try {
      setConfirmResetAll(false);
      await onResetAllData();
    } finally {
      setIsBusyBackupAction(false);
    }
  };

  const handleCreateProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    await onCreateProfile(trimmed);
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
      <SpecularGlassCard interactiveCascade={false} className="sticky top-3 z-30 rounded-2xl px-3 sm:px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="shrink-0">
            <BrandLogo size="sm" showTagline={false} />
          </div>
          <HeaderKeyActions onOpenApiKeyModal={onOpenApiKeyModal} />
        </div>
        <div className="flex items-center justify-between gap-2 mt-1.5">
          <h1 className="text-lg sm:text-xl font-bold text-[#CDCBCA] leading-tight truncate">
            Your Profile &amp; Goals
          </h1>
          <button
            type="button"
            onClick={onOpenEditTargets}
            className="glass-btn-silver px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
          >
            <Calculator className="w-3.5 h-3.5 text-[#D41514]" />
            <span className="hidden sm:inline">Auto-Calculate Targets</span>
            <span className="sm:hidden">Targets</span>
          </button>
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

      {/* Account & Session Card */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-4">
          <div>
            <h3 className="font-bold text-[#CDCBCA] text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-[#D41514]" />
              <span>Account &amp; Session</span>
            </h3>
            <p className="text-xs text-[#8E8D8C] mt-0.5">
              Signed in as <span className="text-[#CDCBCA] font-medium">{profile.name}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="glass-btn-silver w-full py-3 rounded-xl text-[#E63946] font-semibold text-xs flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Switch Account / Log Out</span>
          </button>
        </div>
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
                      {accounts.length > 1 &&
                        (isConfirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteProfile(acc.id);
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
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h3 className="font-bold text-[#CDCBCA] text-base flex items-center gap-2">
                <Database className="w-4 h-4 text-[#D41514]" />
                <span>Data &amp; Backup</span>
              </h3>
              <p className="text-xs text-[#8E8D8C] mt-1 tabular-nums">
                {lastBackupAt ? `Last backup: ${formatTimestamp(lastBackupAt)}` : 'Not backed up yet'}
              </p>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#080808]/75 border border-[#CDCBCA]/20 text-[11px] text-[#CDCBCA] font-medium tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] shrink-0" />
              <span>
                Device Storage Active · {totalMeals} {totalMeals === 1 ? 'Meal' : 'Meals'} · {totalPresets}{' '}
                {totalPresets === 1 ? 'Preset' : 'Presets'}
              </span>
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
                  <span className="text-[#CDCBCA] font-medium">{formatTimestamp(pendingRestore.exportedAt)}</span> (
                  {pendingRestore.entryCount} stored {pendingRestore.entryCount === 1 ? 'entry' : 'entries'}). This
                  will overwrite your current local data.
                </p>
              </div>
              <div className="relative z-10 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  disabled={isBusyBackupAction}
                  className="glass-btn-silver flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmRestore()}
                  disabled={isBusyBackupAction}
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
              onClick={() => void handleExportBackup()}
              disabled={isBusyBackupAction}
              className="glass-btn-crimson py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export Backup (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusyBackupAction}
              className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-[#D41514]" />
              <span>Import Backup</span>
            </button>
          </div>

          {confirmResetAll ? (
            <div className="glass-subcard rounded-2xl p-4 ring-1 ring-[#D41514]/80 space-y-3">
              <div className="relative z-10 space-y-1">
                <h4 className="text-xs font-semibold text-[#E63946] flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Reset All Local Data?</span>
                </h4>
                <p className="text-xs text-[#8E8D8C] leading-relaxed">
                  This permanently deletes all local profiles, meal logs, photo thumbnails, presets, and weight history
                  from this device and restarts onboarding from Step 1.
                </p>
              </div>
              <div className="relative z-10 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  disabled={isBusyBackupAction}
                  className="glass-btn-silver flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmResetAllData()}
                  disabled={isBusyBackupAction}
                  className="glass-btn-crimson flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold"
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              disabled={isBusyBackupAction}
              className="w-full py-2.5 px-4 rounded-xl border border-[#D41514]/40 bg-[#D41514]/10 hover:bg-[#D41514]/20 text-[#E63946] text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset All Data</span>
            </button>
          )}
        </div>
      </SpecularGlassCard>

      {/* App Settings */}
      <SpecularGlassCard className="rounded-3xl p-6">
        <div className="space-y-4">
          <h3 className="font-bold text-[#CDCBCA] text-base">App Settings</h3>

          <div className="space-y-3">
            <div className="glass-subcard rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-semibold text-[#CDCBCA]">Navigation Sound (Pure Dew Pluck)</h4>
                <p className="text-[11px] text-[#8E8D8C]">Subtle audio cue when switching tabs</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={getNavSoundEnabled()}
                onClick={() => {
                  const next = !getNavSoundEnabled();
                  setNavSoundEnabled(next);
                  setSaved(true);
                  setTimeout(() => setSaved(false), 2000);
                }}
                className={`w-12 h-6 rounded-full transition-colors relative p-0.5 ${
                  getNavSoundEnabled() ? 'bg-[#D41514]' : 'bg-[#101014] border border-[#CDCBCA]/30'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    getNavSoundEnabled() ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="glass-subcard rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-semibold text-[#CDCBCA]">Haptic Vibration</h4>
                <p className="text-[11px] text-[#8E8D8C]">Tactile vibration on dock tap</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={getNavHapticsEnabled()}
                onClick={() => {
                  const next = !getNavHapticsEnabled();
                  setNavHapticsEnabled(next);
                  setSaved(true);
                  setTimeout(() => setSaved(false), 2000);
                }}
                className={`w-12 h-6 rounded-full transition-colors relative p-0.5 ${
                  getNavHapticsEnabled() ? 'bg-[#D41514]' : 'bg-[#101014] border border-[#CDCBCA]/30'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    getNavHapticsEnabled() ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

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

      <SpecularGlassCard className="rounded-3xl p-6 text-center space-y-3">
        <div className="text-xs font-semibold text-[#8E8D8C]">
          Build <span className="font-mono text-[#CDCBCA]">{CURRENT_VERSION}</span>
        </div>
        <button
          type="button"
          onClick={async () => {
            void playPureDewPluck('tab');
            triggerNavHaptic('tab');
            const res = await checkForUpdates(true);
            if (res.hasUpdate && res.release) {
              onOpenUpdateModal?.(res.release);
            } else if (res.message) {
              setUpdateToastMessage(res.message);
              setTimeout(() => setUpdateToastMessage(null), 4000);
            }
          }}
          className="glass-btn-silver px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 text-[#CDCBCA] hover:border-[#D41514]/50"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#D41514]" />
          <span>Check for Updates</span>
        </button>
      </SpecularGlassCard>

      {updateToastMessage && (
        <div className="fixed bottom-6 right-6 z-50 glass-card bg-[#101014]/95 border border-[#D41514]/40 text-[#CDCBCA] px-4 py-3 rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.85)] flex items-center gap-3 animate-fadeIn text-xs">
          <Sparkles className="w-4 h-4 text-[#D41514] shrink-0" />
          <span>{updateToastMessage}</span>
        </div>
      )}

      <div className="pt-4 flex justify-center">
        <BrandLogo
          size="sm"
          align="center"
          tagline="PRECISION MACRO HUD · CLINICAL NUTRITION & MACRO TRACKER"
        />
      </div>
    </div>
  );
};
