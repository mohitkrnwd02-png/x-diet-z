export const USER_GEMINI_API_KEY_STORAGE_KEY = 'user_gemini_api_key';
export const API_KEY_CHANGED_EVENT = 'diet-paglu-user-api-key-changed';

export function getStoredUserGeminiApiKey(): string {
  try {
    const raw = localStorage.getItem(USER_GEMINI_API_KEY_STORAGE_KEY);
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function hasSavedUserGeminiApiKey(): boolean {
  return getStoredUserGeminiApiKey().length > 0;
}

export function getMaskedApiKeySuffix(key = getStoredUserGeminiApiKey()): string {
  const clean = key.trim();
  if (!clean) return '';
  return clean.slice(-4);
}

export function saveStoredUserGeminiApiKey(rawKey: string): void {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    clearStoredUserGeminiApiKey();
    return;
  }
  try {
    localStorage.setItem(USER_GEMINI_API_KEY_STORAGE_KEY, trimmed);
    window.dispatchEvent(new Event(API_KEY_CHANGED_EVENT));
  } catch (err) {
    console.error('Failed to save user Gemini API key to localStorage', err);
  }
}

export function clearStoredUserGeminiApiKey(): void {
  try {
    localStorage.removeItem(USER_GEMINI_API_KEY_STORAGE_KEY);
    window.dispatchEvent(new Event(API_KEY_CHANGED_EVENT));
  } catch (err) {
    console.error('Failed to remove user Gemini API key from localStorage', err);
  }
}
