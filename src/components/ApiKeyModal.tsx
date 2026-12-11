import React, { useEffect } from 'react';
import { X, KeyRound } from 'lucide-react';
import { GeminiApiKeyPanel } from './GeminiApiKeyPanel';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose }) => {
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

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
    >
      <div className="glass-modal w-full max-w-md rounded-[28px] overflow-hidden flex flex-col">
        <div className="bg-[#080808]/95 backdrop-blur-xl border-b border-[rgba(205,203,202,0.16)] px-5 py-4 flex items-center justify-between">
          <div id="api-key-modal-title" className="flex items-center gap-2 text-[#CDCBCA] font-semibold">
            <KeyRound className="w-5 h-5 text-[#D41514]" />
            <span>BYOK Gemini Key Manager</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="glass-btn-silver min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full"
            aria-label="Close API key manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <GeminiApiKeyPanel variant="modal" />
        </div>
      </div>
    </div>
  );
};
