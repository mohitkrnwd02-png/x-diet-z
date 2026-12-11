import React, { useEffect, useState } from 'react';
import {
  clearStoredUserGeminiApiKey,
  getMaskedApiKeySuffix,
  getStoredUserGeminiApiKey,
  saveStoredUserGeminiApiKey,
} from '../utils/apiKey';
import { KeyRound, X, Eye, EyeOff, ExternalLink, ShieldCheck, Check, Trash2 } from 'lucide-react';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeyUpdated?: () => void;
  reasonMessage?: string | null;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  isOpen,
  onClose,
  onKeyUpdated,
  reasonMessage,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const current = getStoredUserGeminiApiKey();
    setSavedKey(current);
    setKeyInput(current);
    setShowKey(false);
    setFeedback(null);
  }, [isOpen]);

  // Lock background page scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const hasSavedKey = savedKey.length > 0;
  const maskedSuffix = getMaskedApiKeySuffix(savedKey);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setFeedback('Please paste your Gemini API key before saving.');
      return;
    }
    saveStoredUserGeminiApiKey(trimmed);
    setSavedKey(trimmed);
    onKeyUpdated?.();
    onClose();
  };

  const handleRemove = () => {
    clearStoredUserGeminiApiKey();
    setSavedKey('');
    setKeyInput('');
    setFeedback('API key removed from this browser.');
    onKeyUpdated?.();
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
    >
      <div className="glass-modal w-full max-w-md rounded-[32px] flex flex-col overflow-hidden max-h-[90dvh]">
        {/* Fixed Frosted Header */}
        <div className="relative z-20 shrink-0 bg-[#080808]/95 backdrop-blur-xl border-b border-[rgba(205,203,202,0.16)] px-5 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-[#D41514] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="api-key-modal-title" className="text-base font-bold text-[#CDCBCA] truncate">
                  Your Gemini API Key
                </h2>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    hasSavedKey
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                      : 'bg-[#D41514] shadow-[0_0_8px_rgba(212,21,20,0.85)]'
                  }`}
                />
              </div>
              <p className="text-[11px] text-[#8E8D8C] leading-tight">
                {hasSavedKey
                  ? `API Key Saved (••••${maskedSuffix})`
                  : 'Required for AI food scanning & estimation'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="glass-btn-silver min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full shrink-0"
            aria-label="Close API Key settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSave} className="relative z-10 flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          {reasonMessage && (
            <div className="rounded-2xl p-3.5 bg-[#D41514]/15 border border-[#D41514]/55 text-xs text-[#E63946] leading-relaxed">
              {reasonMessage}
            </div>
          )}

          {/* Local Storage Privacy Notice */}
          <div className="glass-subcard rounded-2xl p-4 space-y-2.5">
            <div className="relative z-10 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#D41514] shrink-0 mt-0.5" />
              <p className="text-xs text-[#CDCBCA]/90 leading-relaxed">
                Your key is saved strictly in your browser&apos;s <span className="font-semibold">localStorage</span>{' '}
                and never leaves your device except to call Google Gemini directly.
              </p>
            </div>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E63946] hover:text-white transition-colors pt-0.5"
            >
              <span>Get free API key</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>

          {/* Masked API Key Input with Show/Hide Toggle */}
          <div className="space-y-1.5">
            <label htmlFor="modal-user-gemini-api-key" className="text-xs font-semibold text-[#8E8D8C] block">
              Paste your Gemini API key
            </label>
            <div className="glass-well rounded-xl flex items-center gap-1 pr-1.5">
              <input
                id="modal-user-gemini-api-key"
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="Paste your Gemini API key (AIzaSy...)"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-sm text-[#CDCBCA] placeholder:text-[#8E8D8C]/60 focus:outline-none font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#8E8D8C] hover:text-[#CDCBCA] hover:bg-white/[0.06] transition-colors shrink-0"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                title={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {feedback && (
            <p className="text-xs text-[#CDCBCA] glass-well rounded-xl px-3.5 py-2.5">{feedback}</p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleRemove}
              disabled={!hasSavedKey && !keyInput}
              className="glass-btn-silver py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5 shrink-0"
            >
              <Trash2 className="w-4 h-4 text-[#E63946]" />
              <span>Remove</span>
            </button>
            <button
              type="submit"
              disabled={!keyInput.trim()}
              className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Save Key</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
