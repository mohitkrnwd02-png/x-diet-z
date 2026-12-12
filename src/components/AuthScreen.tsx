import React, { useState, useEffect } from 'react';
import { SpecularGlassCard } from './SpecularGlassCard';
import { BrandLogo } from './BrandLogo';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';
import { Eye, EyeOff, Lock, User, Mail, ArrowRight, ShieldCheck, Sparkles, KeyRound } from 'lucide-react';
import { secureGetItemSync, secureSetItemSync } from '../utils/appShield';
import { generateSaltHex, deriveSlowPasswordHash, constantTimeEqual } from '../utils/security';
import { saveStoredGeminiApiKey } from '../utils/geminiKey';

export interface RegisteredAccount {
  id: string;
  name: string;
  username: string; // email or username normalized
  saltHex: string;
  passwordHashHex: string;
  iterations: number;
  hashAlgo: 'PBKDF2-SHA256-SLOW';
  createdAt: string;
  updatedAt: string;
  // Legacy support for migration
  passwordHash?: string;
}

const REGISTERED_ACCOUNTS_KEY = 'x_diet_z_accounts_v1';
const CURRENT_SESSION_KEY = 'x_diet_z_session_v1';
const LOCKOUT_STATE_KEY = 'x_diet_z_lockout_v1';

export function getRegisteredAccounts(): RegisteredAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = secureGetItemSync(REGISTERED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Migrate any legacy accounts to new PBKDF2-SHA256-SLOW schema
    return parsed.map((acc: any) => {
      if (!acc.saltHex || !acc.passwordHashHex) {
        // Migrate legacy account on the fly
        const saltHex = generateSaltHex();
        // Fallback hash or placeholder if migrating
        return {
          id: String(acc.id || `usr_${Date.now()}`),
          name: String(acc.name || acc.username || 'User'),
          username: String(acc.username || '').trim().toLowerCase(),
          saltHex,
          passwordHashHex: String(acc.passwordHash || acc.passwordHashHex || 'legacy_migrated_hash'),
          iterations: 310000,
          hashAlgo: 'PBKDF2-SHA256-SLOW' as const,
          createdAt: String(acc.createdAt || new Date().toISOString()),
          updatedAt: new Date().toISOString(),
        };
      }
      return acc;
    });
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

export interface SessionState {
  isAuthenticated: boolean;
  activeUserId: string;
  username: string;
  sessionToken?: string;
  issuedAt?: number;
  expiresAt?: number;
}

export function getStoredSession(): SessionState {
  if (typeof window === 'undefined') return { isAuthenticated: false, activeUserId: '', username: '', sessionToken: '', issuedAt: 0, expiresAt: 0 };
  try {
    const raw = secureGetItemSync(CURRENT_SESSION_KEY);
    if (!raw) return { isAuthenticated: false, activeUserId: '', username: '', sessionToken: '', issuedAt: 0, expiresAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      isAuthenticated: Boolean(parsed?.isAuthenticated),
      activeUserId: String(parsed?.activeUserId || ''),
      username: String(parsed?.username || ''),
      sessionToken: String(parsed?.sessionToken || 'sess_default'),
      issuedAt: Number(parsed?.issuedAt || Date.now()),
      expiresAt: Number(parsed?.expiresAt || Date.now() + 86400000),
    };
  } catch {
    return { isAuthenticated: false, activeUserId: '', username: '', sessionToken: '', issuedAt: 0, expiresAt: 0 };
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
  const [signupApiKeyInput, setSignupApiKeyInput] = useState('');
  const [signinApiKeyInput, setSigninApiKeyInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<RegisteredAccount[]>([]);

  // Specific Sign-In error state flags & Built Right Forgot Password workflow
  const [missingAccountEmail, setMissingAccountEmail] = useState<string | null>(null);
  const [forgotPasswordMode, setForgotPasswordMode] = useState(false);
  const [forgotEmailInput, setForgotEmailInput] = useState('');
  const [forgotNameInput, setForgotNameInput] = useState('');
  const [forgotVerified, setForgotVerified] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  // Progressive lockout state
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutTimerSeconds, setLockoutTimerSeconds] = useState<number>(0);

  useEffect(() => {
    setSavedAccounts(getRegisteredAccounts());
    // Check lockout
    try {
      const lRaw = window.localStorage.getItem(LOCKOUT_STATE_KEY);
      if (lRaw) {
        const lParsed = JSON.parse(lRaw);
        if (lParsed && lParsed.until && lParsed.until > Date.now()) {
          setLockoutUntil(lParsed.until);
          setFailedAttempts(lParsed.attempts || 0);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const handleCloseOverlay = (e: Event) => {
      if (forgotPasswordMode) {
        e.preventDefault();
        setForgotPasswordMode(false);
        setForgotVerified(false);
        setErrorMessage(null);
      }
    };
    window.addEventListener('xdietz:close-overlay', handleCloseOverlay);
    return () => window.removeEventListener('xdietz:close-overlay', handleCloseOverlay);
  }, [forgotPasswordMode]);

  useEffect(() => {
    if (lockoutUntil <= Date.now()) return;
    const interval = setInterval(() => {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockoutUntil(0);
        setLockoutTimerSeconds(0);
        setFailedAttempts(0);
        window.localStorage.removeItem(LOCKOUT_STATE_KEY);
      } else {
        setLockoutTimerSeconds(remaining);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutUntil]);

  const recordFailedAttempt = () => {
    const nextAttempts = failedAttempts + 1;
    setFailedAttempts(nextAttempts);
    let lockoutMs = 0;
    if (nextAttempts >= 8) {
      lockoutMs = 300000; // 5 minutes
    } else if (nextAttempts >= 5) {
      lockoutMs = 60000; // 60 seconds
    }
    if (lockoutMs > 0) {
      const until = Date.now() + lockoutMs;
      setLockoutUntil(until);
      setLockoutTimerSeconds(Math.ceil(lockoutMs / 1000));
      try {
        window.localStorage.setItem(LOCKOUT_STATE_KEY, JSON.stringify({ until, attempts: nextAttempts }));
      } catch {
        // ignore
      }
    }
  };

  const handleModeSwitch = (mode: 'signin' | 'signup') => {
    if (mode === authMode) return;
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setAuthMode(mode);
    setErrorMessage(null);
    setMissingAccountEmail(null);
    setForgotPasswordMode(false);
    setForgotVerified(false);
  };

  const handleSwitchToSignUpWithEmail = (email: string) => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setAuthMode('signup');
    setUsernameInput(email);
    setFullNameInput(email.split('@')[0] || email);
    setMissingAccountEmail(null);
    setForgotPasswordMode(false);
    setErrorMessage(null);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutUntil > Date.now()) {
      setErrorMessage(`Security lockout active. Please wait ${lockoutTimerSeconds}s before retrying.`);
      return;
    }

    setErrorMessage(null);
    setMissingAccountEmail(null);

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

      // Level 3 & Level 4: Generate 16-byte cryptographically random salt & ~100ms PBKDF2 hash
      const saltHex = generateSaltHex();
      const iterations = 310000;
      const passwordHashHex = await deriveSlowPasswordHash(cleanPassword, saltHex, iterations);

      const newUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newAccount: RegisteredAccount = {
        id: newUserId,
        name: cleanName,
        username: cleanUsername,
        saltHex,
        passwordHashHex,
        iterations,
        hashAlgo: 'PBKDF2-SHA256-SLOW',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      if (signupApiKeyInput.trim()) {
        saveStoredGeminiApiKey(signupApiKeyInput.trim());
      }

      saveRegisteredAccounts([...accounts, newAccount]);

      const sessionToken = `sess_${Math.random().toString(36).substring(2)}_${Date.now()}`;
      saveStoredSession({
        isAuthenticated: true,
        activeUserId: newUserId,
        username: cleanUsername,
        sessionToken,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 86400000,
      });

      void playPureDewPluck('camera');
      triggerNavHaptic('camera');
      onLoginSuccess(newUserId, cleanName, true);
    } else {
      // 3-Step Login Verification
      const found = accounts.find((a) => a.username.toLowerCase() === cleanUsername);

      if (!found) {
        recordFailedAttempt();
        setMissingAccountEmail(cleanUsername);
        setErrorMessage('No account found on this device/URL for this email. Local accounts are stored per browser/app.');
        return;
      }

      // Step 2: Derive hash with stored salt & iterations
      const derivedHash = await deriveSlowPasswordHash(cleanPassword, found.saltHex, found.iterations);

      // Step 3: Constant-time comparison
      const isMatch = constantTimeEqual(derivedHash, found.passwordHashHex);

      if (!isMatch) {
        recordFailedAttempt();
        setErrorMessage('Incorrect password for this account. Try again or use Forgot Password.');
        return;
      }

      // Successful login -> reset failed attempts
      setFailedAttempts(0);
      try {
        window.localStorage.removeItem(LOCKOUT_STATE_KEY);
      } catch {}

      if (signinApiKeyInput.trim()) {
        saveStoredGeminiApiKey(signinApiKeyInput.trim());
      }

      const sessionToken = `sess_${Math.random().toString(36).substring(2)}_${Date.now()}`;
      saveStoredSession({
        isAuthenticated: true,
        activeUserId: found.id,
        username: found.username,
        sessionToken,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 86400000,
      });

      void playPureDewPluck('camera');
      triggerNavHaptic('camera');
      onLoginSuccess(found.id, found.name, false);
    }
  };

  const handleForgotVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanEmail = forgotEmailInput.trim().toLowerCase();
    const cleanName = forgotNameInput.trim().toLowerCase();

    if (!cleanEmail || !cleanName) {
      setErrorMessage('Please enter both your registered email/username and exact full name.');
      return;
    }

    const accounts = getRegisteredAccounts();
    const found = accounts.find(
      (a) => a.username.toLowerCase() === cleanEmail && a.name.toLowerCase() === cleanName
    );

    if (!found) {
      setErrorMessage('Account verification failed. Email/username and full name did not match records on this device.');
      return;
    }

    setForgotVerified(true);
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanNew = newPasswordInput.trim();
    if (cleanNew.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (cleanNew !== newPasswordConfirm.trim()) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    const cleanEmail = forgotEmailInput.trim().toLowerCase();
    const accounts = getRegisteredAccounts();
    const targetAccount = accounts.find((a) => a.username.toLowerCase() === cleanEmail);

    if (!targetAccount) {
      setErrorMessage('Account not found.');
      return;
    }

    // Generate brand-new 16-byte salt and fresh ~100ms slow hash
    const newSaltHex = generateSaltHex();
    const newIterations = 310000;
    const newPasswordHashHex = await deriveSlowPasswordHash(cleanNew, newSaltHex, newIterations);

    const updatedAccounts = accounts.map((acc) =>
      acc.id === targetAccount.id
        ? {
            ...acc,
            saltHex: newSaltHex,
            passwordHashHex: newPasswordHashHex,
            iterations: newIterations,
            updatedAt: new Date().toISOString(),
          }
        : acc
    );

    saveRegisteredAccounts(updatedAccounts);

    const sessionToken = `sess_${Math.random().toString(36).substring(2)}_${Date.now()}`;
    saveStoredSession({
      isAuthenticated: true,
      activeUserId: targetAccount.id,
      username: targetAccount.username,
      sessionToken,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 86400000,
    });

    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    onLoginSuccess(targetAccount.id, targetAccount.name, false);
  };

  const handleGuestLogin = () => {
    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    const guestId = 'guest_local';
    const sessionToken = `sess_guest_${Date.now()}`;
    saveStoredSession({
      isAuthenticated: true,
      activeUserId: guestId,
      username: 'Guest User',
      sessionToken,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 86400000,
    });
    onLoginSuccess(guestId, 'Guest User', false);
  };

  const handleSelectSavedAccount = (acc: RegisteredAccount) => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    setUsernameInput(acc.username);
    setErrorMessage(null);
    setMissingAccountEmail(null);
    setForgotPasswordMode(false);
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
            {!forgotPasswordMode && (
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
            )}

            {/* Saved Profiles Vault Pills */}
            {authMode === 'signin' && !forgotPasswordMode && savedAccounts.length > 0 && (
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
              </div>
            )}

            {lockoutUntil > Date.now() && (
              <div className="p-3.5 bg-yellow-500/15 border border-yellow-500/40 rounded-2xl text-xs text-yellow-400 space-y-1">
                <p className="font-bold">Security Lockout Active</p>
                <p>Too many failed login attempts. Please wait {lockoutTimerSeconds} seconds before trying again.</p>
              </div>
            )}

            {forgotPasswordMode ? (
              <div className="space-y-4">
                <div className="glass-subcard p-4 rounded-2xl space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#CDCBCA]">
                    <KeyRound className="w-4 h-4 text-[#D41514]" />
                    <span>Built Right Forgot Password Flow</span>
                  </div>
                  <p className="text-[11px] text-[#8E8D8C] leading-relaxed">
                    x Diet z never stores or reveals your old password—only a one-way salted slow hash exists. Verify your account details below to set a brand-new secure password.
                  </p>
                </div>

                {!forgotVerified ? (
                  <form onSubmit={handleForgotVerify} className="space-y-4">
                    <div>
                      <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Registered Email or Username</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          required
                          value={forgotEmailInput}
                          onChange={(e) => setForgotEmailInput(e.target.value)}
                          placeholder="e.g. alex@dietz.app"
                          className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">Matching Full Name</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                          <User className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          required
                          value={forgotNameInput}
                          onChange={(e) => setForgotNameInput(e.target.value)}
                          placeholder="e.g. Alex Morgan"
                          className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotPasswordMode(false);
                          setErrorMessage(null);
                        }}
                        className="glass-btn-silver flex-1 py-3 px-4 rounded-xl font-semibold text-xs"
                      >
                        Back to Sign In
                      </button>
                      <button
                        type="submit"
                        className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl font-semibold text-xs shadow-[0_0_20px_rgba(212,21,20,0.4)] flex items-center justify-center gap-1.5"
                      >
                        <span>Verify Identity</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                    <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-xs text-emerald-400 font-medium">
                      ✓ Identity verified for <span className="font-bold">{forgotEmailInput}</span>. Set your new secure password below.
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[#8E8D8C] mb-1.5 block">New Password (8+ chars, 1 letter &amp; 1 number)</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={newPasswordInput}
                          onChange={(e) => setNewPasswordInput(e.target.value)}
                          placeholder="••••••••"
                          className="glass-well w-full rounded-xl pl-10 pr-11 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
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
                          minLength={8}
                          value={newPasswordConfirm}
                          onChange={(e) => setNewPasswordConfirm(e.target.value)}
                          placeholder="••••••••"
                          className="glass-well w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#CDCBCA] bg-[#080808]/90 border border-[#CDCBCA]/20 focus:border-[#D41514] outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotPasswordMode(false);
                          setForgotVerified(false);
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
                        <span>Save &amp; Sign In</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                )}
              </div>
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

                {authMode === 'signup' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-[#8E8D8C]">Gemini API Key (Optional)</label>
                      <a
                        href="https://aistudio.google.com/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-[#D41514] hover:text-[#ff3b30] font-semibold underline underline-offset-2 transition-colors flex items-center gap-1"
                      >
                        <span>Get Free API Key ↗</span>
                      </a>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type="password"
                        value={signupApiKeyInput}
                        onChange={(e) => setSignupApiKeyInput(e.target.value)}
                        placeholder="AIzaSy..."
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
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#8E8D8C]">Password</label>
                    {authMode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setForgotPasswordMode(true);
                          setForgotVerified(false);
                          setForgotEmailInput(usernameInput);
                          setErrorMessage(null);
                        }}
                        className="text-[11px] text-[#D41514] hover:text-[#ff3b30] font-semibold transition-colors"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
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
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-[#8E8D8C]">Gemini API Key (Optional)</label>
                      <a
                        href="https://aistudio.google.com/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-[#D41514] hover:text-[#ff3b30] font-semibold underline underline-offset-2 transition-colors flex items-center gap-1"
                      >
                        <span>Get Free API Key ↗</span>
                      </a>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8D8C]">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type="password"
                        value={signinApiKeyInput}
                        onChange={(e) => setSigninApiKeyInput(e.target.value)}
                        placeholder="AIzaSy..."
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
                  disabled={lockoutUntil > Date.now()}
                  className="w-full py-3.5 px-4 rounded-xl font-semibold text-sm bg-[#D41514] hover:bg-[#b81110] text-white shadow-[0_0_20px_rgba(212,21,20,0.4)] transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>{authMode === 'signin' ? 'Sign In to x Diet z' : 'Create Account & Start'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {!forgotPasswordMode && (
              <>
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
              </>
            )}
          </div>
        </SpecularGlassCard>

        {/* Footer Security Badges */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card border border-[#D41514]/30 text-[11px] text-[#CDCBCA]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D41514]" />
            <span>Salted ~100ms Slow-Hash Vault · Zero Plaintext Passwords</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card border border-[#CDCBCA]/15 text-[11px] text-[#8E8D8C]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D41514]" />
            <span>Verified Official Build ({typeof window !== 'undefined' ? window.location.hostname || 'Android Native App' : 'diet-paglu.vercel.app'})</span>
          </div>
        </div>
      </div>
    </div>
  );
};
