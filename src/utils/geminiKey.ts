import { useCallback, useEffect, useState } from 'react';

export const GEMINI_API_KEY_STORAGE_KEY = 'x_diet_z_gemini_api_key';
export const GEMINI_KEY_CHANGED_EVENT = 'x-diet-z-gemini-key-changed';

export function getStoredGeminiApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

function notifyGeminiKeyChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(GEMINI_KEY_CHANGED_EVENT));
  } catch {
    // Ignore event dispatch issues in restricted environments
  }
}

export function saveStoredGeminiApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (typeof window !== 'undefined') {
    try {
      if (trimmed) {
        window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Unable to persist Gemini API key in localStorage', err);
    }
  }
  notifyGeminiKeyChanged();
  return trimmed;
}

export function clearStoredGeminiApiKey(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } catch (err) {
      console.error('Unable to clear Gemini API key from localStorage', err);
    }
  }
  notifyGeminiKeyChanged();
}

export function maskGeminiApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

export function useGeminiApiKeyStatus(): {
  apiKey: string;
  hasKey: boolean;
  refresh: () => void;
} {
  const [apiKey, setApiKey] = useState<string>(() => getStoredGeminiApiKey());

  const refresh = useCallback(() => {
    setApiKey(getStoredGeminiApiKey());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === GEMINI_API_KEY_STORAGE_KEY) {
        refresh();
      }
    };
    const handleCustom = () => {
      refresh();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(GEMINI_KEY_CHANGED_EVENT, handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(GEMINI_KEY_CHANGED_EVENT, handleCustom);
    };
  }, [refresh]);

  return {
    apiKey,
    hasKey: apiKey.length > 0,
    refresh,
  };
}
