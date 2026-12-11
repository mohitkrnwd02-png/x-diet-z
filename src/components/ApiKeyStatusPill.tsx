import React, { useEffect, useState } from 'react';
import { API_KEY_CHANGED_EVENT, hasSavedUserGeminiApiKey } from '../utils/apiKey';

interface ApiKeyStatusPillProps {
  onClick: () => void;
  className?: string;
}

export const ApiKeyStatusPill: React.FC<ApiKeyStatusPillProps> = ({ onClick, className = '' }) => {
  const [hasKey, setHasKey] = useState<boolean>(() => hasSavedUserGeminiApiKey());

  useEffect(() => {
    const sync = () => setHasKey(hasSavedUserGeminiApiKey());
    sync();
    window.addEventListener(API_KEY_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`glass-btn-silver px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap ${className}`}
      aria-label={hasKey ? 'Manage saved Gemini API Key' : 'Add Gemini API Key'}
      title={hasKey ? 'Gemini API Key saved locally' : 'No Gemini API Key saved — click to configure'}
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${
          hasKey
            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
            : 'bg-[#D41514] shadow-[0_0_8px_rgba(212,21,20,0.85)]'
        }`}
        aria-hidden="true"
      />
      <span aria-hidden="true">🔑</span>
      <span>API Key</span>
    </button>
  );
};
