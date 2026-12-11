import React from 'react';
import { KeyRound } from 'lucide-react';
import { useGeminiApiKeyStatus } from '../utils/geminiKey';

interface ApiKeyStatusPillProps {
  onClick: () => void;
  compact?: boolean;
}

export const ApiKeyStatusPill: React.FC<ApiKeyStatusPillProps> = ({ onClick, compact = false }) => {
  const { hasKey } = useGeminiApiKeyStatus();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        hasKey
          ? 'Personal Gemini API key active — tap to manage'
          : 'No personal Gemini API key set — tap to add'
      }
      title={hasKey ? 'Personal Gemini API key configured' : 'Add personal Gemini API key'}
      className="glass-btn-silver min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
          hasKey
            ? 'bg-emerald-400 ring-1 ring-[#CDCBCA]/45 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
            : 'bg-[#D41514] ring-1 ring-[#D41514]/50 shadow-[0_0_8px_rgba(212,21,20,0.85)]'
        }`}
      />
      <KeyRound className="w-3.5 h-3.5 text-[#CDCBCA] shrink-0" />
      {!compact && (
        <span className="text-[#CDCBCA]">
          {hasKey ? 'Key On' : 'API Key'}
        </span>
      )}
    </button>
  );
};
