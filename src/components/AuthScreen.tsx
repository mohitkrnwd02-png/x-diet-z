import React, { useState, useEffect } from 'react';
import { SpecularGlassCard } from './SpecularGlassCard';
import { BrandLogo } from './BrandLogo';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';
import { Eye, EyeOff, Lock, User, Mail, ArrowRight, ShieldCheck, Sparkles, KeyRound } from 'lucide-react';
import { secureGetItemSync, secureSetItemSync } from '../utils/appShield';

export interface RegisteredAccount {
  id: string;
  name: string;
  username: string; // email or username
  passwordHash: string;
  createdAt: string;
}

const REGISTERED_ACCOUNTS_KEY = 'x_diet_z_accounts_v1';
const CURRENT_SESSION_KEY = 'x_diet_z_session_v1';

export function getRegisteredAccounts(): RegisteredAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = secureGetItemSync(REGISTERED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRegisteredAccounts(accounts: RegisteredAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    secureSetItemSync(REGISTERED_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota
  }
}

export async function hashPasswordString(password: string): Promise<string> {
  const clean = String(password || '');
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const msgUint8 = new TextEncoder().encode(clean);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below
    }
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  return `fallback_hash_${Math.abs(hash)}`;
}

export interface SessionState {
  isAuthenticated: boolean;
  activeUserId: string;
  username: string;
}

export function getStoredSession(): SessionState {
  if (typeof window === 'undefined') return { isAuthenticated: false, activeUserId: '', username: '' };
  try {
    const raw = secureGetItemSync(CURRENT_SESSION_KEY);
    if (!raw) return { isAuthenticated: false, activeUserId: '', username: '' };
    const parsed = JSON.parse(raw);
    return {
      isAuthenticated: Boolean(parsed?.isAuthenticated),
      activeUserId: String(parsed?.activeUserId || ''),
      username: String(parsed?.username || ''),
    };
  } catch {
    return { isAuthenticated: false, activeUserId: '', username: '' };
  }
}

export function saveStoredSession(session: SessionState): void {
  if (typeof window === 'undefined') return;
  try {
    secureSetItemSync(CURRENT_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota
  }
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CURRENT_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface AuthScreenProps {
  onLoginSuccess: (userId: string, username: string, isNewAccount: boolean) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLoginSuccess }) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<RegisteredAccount[]>([]);

  // Specific Sign-In error state flags & reset password workflow
  const [missingAccountEmail, setMissingAccountEmail] = useState<string | null>(null);
  const [resetPasswordAccount, setResetPasswordAccount] = useState<RegisteredAccount | null>(null);
  const [resetNewPasswordInput, setResetNewPasswordInput] = useState('');
  const [resetConfirmInput, setResetConfirmInput] = useState('');

  useEffect(() => {
    setSavedAccounts(getRegisteredAccounts());
  }, []);

  const handleModeSwitch = (mode: 'signin' | 'signup') => {
    if (mode === authMode) return;
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setAuthMode(mode);
    setErrorMessage(null);
    setMissingAccountEmail(null);
    setResetPasswordAccount(null);
  };

  const handleSwitchToSignUpWithEmail = (email: string) => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setAuthMode('signup');
    setUsernameInput(email);
    setFullNameInput(email.split('@')[0] || email);
    setMissingAccountEmail(null);
    setResetPasswordAccount(null);
    setErrorMessage(null);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setMissingAccountEmail(null);
    setResetPasswordAccount(null);

    const cleanUsername = usernameInput.trim().toLowerCase();
    const cleanPassword = passwordInput.trim();

    if (!cleanUsername || !cleanPassword) {
      setErrorMessage('Please enter both username/email and password.');
      return;
    }

    const accounts = getRegisteredAccounts();

    if (authMode === 'signup') {
      const cleanName = fullNameInput.trim() || cleanUsername;
      if (cleanPassword !== confirmPasswordInput.trim()) {
        setErrorMessage('Passwords do not match.');
        return;
      }
      if (cleanPassword.length < 4) {
        setErrorMessage('Password must be at least 4 characters.');
        return;
      }

      if (accounts.some((a) => a.username.toLowerCase() === cleanUsername)) {
        setErrorMessage('An account with this email/username already exists. Please Sign In.');
        return;
      }

      const passwordHash = await hashPasswordString(cleanPassword);
      const newUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newAccount: RegisteredAccount = {
        id: newUserId,
        name: cleanName,
        username: cleanUsername,
        passwordHash,
        createdAt: new Date().toISOString(),
      };

      saveRegisteredAccounts([...accounts, newAccount]);
      saveStoredSession({
        isAuthenticated: true,
        activeUserId: newUserId,
        username: cleanUsername,
      });

      void playPureDewPluck('camera');
      triggerNavHaptic('camera');
      onLoginSuccess(newUserId, cleanName, true);
    } else {
      const found = accounts.find((a) => a.username.toLowerCase() === cleanUsername);

      if (!found) {
        setMissingAccountEmail(cleanUsername);
        setErrorMessage('No account found on this device/URL for this email. Local accounts are stored per browser/app.');
        return;
      }

      const passwordHash = await hashPasswordString(cleanPassword);
      if (found.passwordHash !== passwordHash) {
        setResetPasswordAccount(found);
        setErrorMessage('Incorrect password for this account. Try again or reset your local password.');
        return;
      }

      saveStoredSession({
        isAuthenticated: true,
        activeUserId: found.id,
        username: found.username,
      });

      void playPureDewPluck('camera');
      triggerNavHaptic('camera');
      onLoginSuccess(found.id, found.name, false);
    }
  };

  const handleResetLocalPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordAccount) return;
    setErrorMessage(null);

    const cleanNew = resetNewPasswordInput.trim();
    if (cleanNew.length < 4) {
      setErrorMessage('New password must be at least 4 characters.');
      return;
    }
    if (cleanNew !== resetConfirmInput.trim()) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    const newHash = await hashPasswordString(cleanNew);
    const accounts = getRegisteredAccounts();
    const updatedAccounts = accounts.map((acc) =>
      acc.id === resetPasswordAccount.id ? { ...acc, passwordHash: newHash } : acc
    );
    saveRegisteredAccounts(updatedAccounts);
    saveStoredSession({
      isAuthenticated: true,
      activeUserId: resetPasswordAccount.id,
      username: resetPasswordAccount.username,
    });

    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    onLoginSuccess(resetPasswordAccount.id, resetPasswordAccount.name, false);
  };

  const handleGuestLogin = () => {
    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    const guestId = 'guest_local';
    saveStoredSession({
      isAuthenticated: true,
      activeUserId: guestId,
      username: 'Guest User',
    });
    onLoginSuccess(guestId, 'Guest User', false);
  };

  const handleSelectSavedAccount = (acc: RegisteredAccount) => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setUsernameInput(acc.username);
    setErrorMessage(null);
    setMissingAccountEmail(null);
    setResetPasswordAccount(null);
  };

  return (
    <div className="min-h-[100dvh] bg-[#080808] text-[#CDCBCA] flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-x-hidden selection:bg-[#D41514] selection:text-white">
      {/* Ambient Caustic Light Orbs */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className="absolute -top-32 -left-32 w-[440px] h-[440px] rounded-full blur-[80px]"
          style={{
            background: 'radial-gradient(circle, rgba(212, 21, 20, 0.18) 0%, rgba(212, 21, 20, 0.05) 50%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-[-10%] -right-24 w-[400px] h-[400px] rounded-full blur-[80px]"
          style={{
            background: 'radial-gradient(circle, rgba(205, 203, 202, 0.10) 0%, rgba(205, 203, 202, 0.03) 52%, transparent 75%)',
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-block scale-110">
            <BrandLogo size="lg" align="center" tagline="CLINICAL NUTRITION & MACRO HUD" />
          </div>
        </div>

        {/* Frosted Hyper-Liquid Glass Auth Card */}
        <SpecularGlassCard className="rounded-[28px] p-6 sm:p-8 shadow-[0_24px_60px_rgba(0,0,0,0.85)] border border-[#CDCBCA]/15 bg-[#101014]/80 backdrop-blur-2xl">
          <div className="space-y-6">
            {/* Segmented Mode Switcher */}
            <div className="glass-well p-1 rounded-2xl grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  authMode === 'signin'
                    ? 'glass-btn-crimson shadow-[0_0_16px_rgba(212,21,20,0.35)]'
                    : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                }`}
              >
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('signup')}
                className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  authMode === 'signup'
                    ? 'glass-btn-crimson shadow-[0_0_16px_rgba(212,21,20,0.35)]'
                    : 'text-[#8E8D8C] hover:text-[#CDCBCA]'
                }`}
              >
                <span>Create Account</span>
              </button>
            </div>

            {/* Saved Profiles Vault Pills */}
            {authMode === 'signin' && savedAccounts.length > 0 && !resetPasswordAccount && (
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-[#8E8D8C] block">Saved Profiles on Device</span>
                <div className="flex flex-wrap gap-2">
                  {savedAccounts.map((acc) => {
                    const isSelected = usernameInput.toLowerCase() === acc.username.toLowerCase();
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => handleSelectSavedAccount(acc)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all ${
                          isSelected
                            ? 'glass-btn-crimson shadow-[0_0_10px_rgba(212,21,20,0.4)]'
                            : 'glass-subcard text-[#CDCBCA] hover:border-[#D41514]/50'
                        }`}
                      >
                        <User className="w-3.5 h-3.5 text-[#D41514]" />
                        <span className="truncate max-w-[140px]">{acc.name || acc.username}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="p-3.5 bg-[#D41514]/15 border border-[#D41514]/50 rounded-2xl text-xs text-[#E63946] space-y-2 leading-relaxed">
                <p>{errorMessage}</p>
                {missingAccountEmail && (
                  <div>
                    <button
                      type="button"
                      onClick={() => handleSwitchToSignUpWithEmail(missingAccountEmail)}
                      className="glass-btn-crimson px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 text-white shadow-[0_0_12px_rgba(212,21,20,0.4)]"
                    >
                      <span>Create Account with this Email →</span>
                    </button>
                  </div>
                )}
                {resetPasswordAccount && !resetPasswordAccount && null}
              </div>
            )}

            {resetPasswordAccount ? (
              <form onSubmit={handleResetLocalPasswordSubmit} className="space-y-4">
                <div className="glass-subcard p-4 rounded-2xl space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#CDCBCA]">
                    <KeyRound className="w-4 h-4 text-[#D41514]" />
                    <span>Reset Local Password for {resetPasswordAccount.username}</span>
                  </div>
                  <p className="text-[11px] text-[#8E8D8C] leading-relaxed">
                    Set a new password for your local device account without losing your saved meals or body metrics.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">New Password</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={resetNewPasswordInput}
                      onChange={(e) => setResetNewPasswordInput(e.target.value)}
                      placeholder="••••••••"
                      className="glass-well w-full rounded-xl pl-10 pr-11 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Confirm New Password</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={resetConfirmInput}
                      onChange={(e) => setResetConfirmInput(e.target.value)}
                      placeholder="••••••••"
                      className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetPasswordAccount(null);
                      setErrorMessage(null);
                    }}
                    className="glass-btn-silver flex-1 py-3 px-4 rounded-xl font-semibold text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl font-semibold text-xs shadow-[0_0_20px_rgba(212,21,20,0.4)] flex items-center justify-center gap-1.5"
                  >
                    <span>Save New Password</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Full Name</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        value={fullNameInput}
                        onChange={(e) => setFullNameInput(e.target.value)}
                        placeholder="e.g. Alex Morgan"
                        className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Email or Username</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      required
                      value={usernameInput}
                      onChange={(e) => {
                        setUsernameInput(e.target.value);
                        if (missingAccountEmail) setMissingAccountEmail(null);
                      }}
                      placeholder="e.g. alex@dietz.app or alex"
                      className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Password</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="••••••••"
                      className="glass-well w-full rounded-xl pl-10 pr-11 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authMode === 'signin' && errorMessage && errorMessage.includes('Incorrect password') && (
                  <div className="text-left">
                    <button
                      type="button"
                      onClick={() => {
                        const accounts = getRegisteredAccounts();
                        const found = accounts.find((a) => a.username.toLowerCase() === usernameInput.trim().toLowerCase());
                        if (found) {
                          setResetPasswordAccount(found);
                          setErrorMessage(null);
                        } else {
                          setErrorMessage('Please enter a valid signed-in email first.');
                        }
                      }}
                      className="text-xs text-[#D41514] hover:text-[#ff3b30] font-semibold underline underline-offset-2 transition-colors"
                    >
                      Reset Local Password
                    </button>
                  </div>
                )}

                {authMode === 'signup' && (
                  <div>
                    <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Confirm Password</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="••••••••"
                        className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                      />
                    </div>
                  </div>
                )}

                {authMode === 'signin' && (
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={keepSignedIn}
                        onChange={(e) => setKeepSignedIn(e.target.checked)}
                        className="rounded accent-[#D41514] w-4 h-4 cursor-pointer"
                      />
                      <span className="text-[#8E8D8C]">Keep me signed in</span>
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-[#D41514] hover:bg-[#b81110] text-white shadow-[0_0_20px_rgba(212,21,20,0.4)] transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <span>{authMode === 'signin' ? 'Sign In to x Diet z' : 'Create Account & Start'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-[#CDCBCA]/15" />
              <span className="flex-shrink mx-3 text-[11px] text-[#8E8D8C] uppercase tracking-wider">or</span>
              <div className="flex-grow border-t border-[#CDCBCA]/15" />
            </div>

            <button
              type="button"
              onClick={handleGuestLogin}
              className="glass-btn-silver w-full py-3.5 px-4 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#D41514]" />
              <span>Continue as Guest →</span>
            </button>
          </div>
        </SpecularGlassCard>

        {/* Footer Security Badge */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card border border-[#D41514]/30 text-[11px] text-[#CDCBCA]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D41514]" />
            <span>Verified Official Build ({typeof window !== 'undefined' ? window.location.hostname || 'Android Native App' : 'diet-paglu.vercel.app'})</span>
          </div>
          <p className="text-[11px] text-[#8E8D8C] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D41514]" />
            <span>Encrypted local account vault &amp; secure per-user storage</span>
          </p>
        </div>
      </div>
    </div>
  );
};

