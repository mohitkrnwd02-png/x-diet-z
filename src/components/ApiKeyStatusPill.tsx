import React from 'react';
import { KeyRound } from 'lucide-react';
import { useGeminiApiKeyStatus } from '../utils/geminiKey';

interface ApiKeyStatusPillProps {
  onClick: () => void;
  compact?: boolean;
  hideLabelOnMobile?: boolean;
}

export const ApiKeyStatusPill: React.FC<ApiKeyStatusPillProps> = ({
  onClick,
  compact = false,
  hideLabelOnMobile = false,
}) => {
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
      className="glass-btn-silver px-2.5 py-1.5 rounded-full text-[10px] sm:text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
          hasKey
            ? 'bg-emerald-400 ring-1 ring-[#CDCBCA]/45 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
            : 'bg-[#D41514] ring-1 ring-[#D41514]/50 shadow-[0_0_8px_rgba(212,21,20,0.9)] animate-pulse'
        }`}
      />
      <KeyRound className="w-3.5 h-3.5 text-[#CDCBCA] shrink-0" />
      {!compact && (
        <span className={hideLabelOnMobile ? 'hidden sm:inline text-[#CDCBCA]' : 'text-[#CDCBCA]'}>
          {hasKey ? 'Key On' : 'API Key'}
        </span>
      )}
    </button>
  );
};

interface HeaderKeyActionsProps {
  onOpenApiKeyModal: () => void;
}

export const HeaderKeyActions: React.FC<HeaderKeyActionsProps> = ({ onOpenApiKeyModal }) => {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <a
        href="https://aistudio.google.com/app/apikey"
        target="_blank"
        rel="noopener noreferrer"
        className="bg-[#D41514]/15 hover:bg-[#D41514]/25 border border-[#D41514]/45 text-[#CDCBCA] hover:text-white text-[10px] sm:text-xs font-medium px-2.5 py-1.5 rounded-full whitespace-nowrap transition shadow-[0_0_12px_rgba(212,21,20,0.18)] shrink-0"
      >
        Get Free API Key ↗
      </a>
      <ApiKeyStatusPill onClick={onOpenApiKeyModal} hideLabelOnMobile />
    </div>
  );
};
