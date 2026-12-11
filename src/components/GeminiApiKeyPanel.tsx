import React, { useEffect, useState } from 'react';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  maskGeminiApiKey,
  saveStoredGeminiApiKey,
  useGeminiApiKeyStatus,
} from '../utils/geminiKey';
import { verifyGeminiApiKeyDirect } from '../services/geminiDirect';
import {
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ShieldCheck,
} from 'lucide-react';

interface GeminiApiKeyPanelProps {
  variant?: 'card' | 'modal';
  onVerifiedSuccess?: () => void;
}

export const GeminiApiKeyPanel: React.FC<GeminiApiKeyPanelProps> = ({
  variant = 'card',
  onVerifiedSuccess,
}) => {
  const { apiKey, hasKey } = useGeminiApiKeyStatus();
  const [inputValue, setInputValue] = useState<string>(() => getStoredGeminiApiKey());
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedKeySnapshot, setVerifiedKeySnapshot] = useState<string | null>(null);

  useEffect(() => {
    setInputValue(apiKey);
    if (!apiKey) {
      setVerifiedKeySnapshot(null);
    }
  }, [apiKey]);

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    setStatusMessage(null);
    setErrorMessage(null);

    if (!trimmed) {
      setErrorMessage('Paste your Gemini API key (AIza...) before testing.');
      return;
    }

    saveStoredGeminiApiKey(trimmed);
    setTesting(true);
    try {
      await verifyGeminiApiKeyDirect(trimmed);
      setVerifiedKeySnapshot(trimmed);
      setStatusMessage('Key verified & active');
      onVerifiedSuccess?.();
    } catch (err: unknown) {
      setVerifiedKeySnapshot(null);
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to verify that Gemini API key against gemini-3.5-flash-lite.'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleClear = () => {
    clearStoredGeminiApiKey();
    setInputValue('');
    setVerifiedKeySnapshot(null);
    setErrorMessage(null);
    setStatusMessage('Custom key cleared. Using server endpoint if available.');
  };

  const isVerifiedCurrent = Boolean(apiKey && verifiedKeySnapshot === apiKey);

  return (
    <form onSubmit={handleSaveAndTest} className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#CDCBCA] text-base flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#D41514]" />
            <span>Gemini AI API Key</span>
          </h3>
          <p className="text-xs text-[#8E8D8C] mt-0.5 leading-relaxed">
            {variant === 'modal'
              ? 'Save your personal Gemini key on this device for standalone Android APK and web AI scans.'
              : 'Bring your own key for standalone Android APK & direct gemini-3.5-flash-lite access.'}
          </p>
        </div>

        <span className="glass-well px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 shrink-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full ${
              hasKey
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                : 'bg-[#D41514] shadow-[0_0_8px_rgba(212,21,20,0.85)]'
            }`}
          />
          <span className="text-[#CDCBCA]">
            {isVerifiedCurrent ? 'Verified' : hasKey ? 'Active' : 'Not Set'}
          </span>
        </span>
      </div>

      {hasKey && (
        <div className="glass-well rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#8E8D8C]">Saved Key</span>
          <span className="font-mono text-[#CDCBCA] tabular-nums">{maskGeminiApiKey(apiKey)}</span>
        </div>
      )}

      <div>
        <label htmlFor={`gemini-api-key-${variant}`} className="text-xs font-medium text-[#8E8D8C] mb-1.5 block">
          Personal Gemini API Key
        </label>
        <div className="relative">
          <input
            id={`gemini-api-key-${variant}`}
            type={showKey ? 'text' : 'password'}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              if (errorMessage) setErrorMessage(null);
              if (statusMessage) setStatusMessage(null);
            }}
            placeholder="Paste your Gemini API key (AIza...)"
            autoComplete="off"
            spellCheck={false}
            className="glass-well w-full rounded-xl pl-3.5 pr-11 py-2.5 text-xs sm:text-sm font-mono text-[#CDCBCA] placeholder:text-[#8E8D8C]/50"
          />
          <button
            type="button"
            onClick={() => setShowKey((prev) => !prev)}
            aria-label={showKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.06] transition-colors"
          >
            {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="glass-subcard rounded-2xl p-3 border border-emerald-400/35 bg-emerald-500/10 flex items-center gap-2.5 text-xs text-[#CDCBCA]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-semibold">{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-2xl p-3 bg-[#D41514]/15 border border-[#D41514]/55 flex items-start gap-2.5 text-xs text-[#E63946]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed font-medium">{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleClear}
          disabled={!hasKey && !inputValue.trim()}
          className="glass-btn-silver py-2.5 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5 text-[#8E8D8C]" />
          <span>Clear</span>
        </button>

        <button
          type="submit"
          disabled={testing || !inputValue.trim()}
          className="glass-btn-crimson flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45"
        >
          {testing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Testing gemini-3.5-flash-lite...</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" />
              <span>Save &amp; Test Key</span>
            </>
          )}
        </button>
      </div>

      <p className="text-[11px] text-[#8E8D8C] leading-relaxed">
        Stored locally on this device under <span className="font-mono text-[#CDCBCA]/80">x_diet_z_gemini_api_key</span>.
        When blank, x Diet z automatically uses the built-in server connection if available.
      </p>
    </form>
  );
};
