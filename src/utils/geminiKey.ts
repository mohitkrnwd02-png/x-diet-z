import { useCallback, useEffect, useState } from 'react';

export const GEMINI_API_KEY_STORAGE_KEY = 'x_diet_z_gemini_api_key';
export const LEGACY_GEMINI_API_KEY_STORAGE_KEY = 'user_gemini_api_key';
export const DEVICE_GEMINI_KEY_STORAGE_KEY = 'x_diet_z_device_gemini_key';
export const DEVICE_SALT_STORAGE_KEY = 'x_diet_z_device_salt_v1';
export const GEMINI_KEY_CHANGED_EVENT = 'x-diet-z-gemini-key-changed';

function getOrInitDeviceSalt(): string {
  if (typeof window === 'undefined') return 'x_diet_z_security_salt_2026_v2';
  try {
    let salt = window.localStorage.getItem(DEVICE_SALT_STORAGE_KEY)?.trim();
    if (!salt) {
      const arr = new Uint8Array(16);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
      }
      salt = Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
      window.localStorage.setItem(DEVICE_SALT_STORAGE_KEY, salt);
    }
    return salt;
  } catch {
    return 'x_diet_z_security_salt_2026_v2';
  }
}

let cachedDecryptedGeminiKey = '';

function encodeBytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function encryptGeminiApiKeyPayload(plainKey: string): Promise<string> {
  const trimmed = plainKey.trim();
  if (!trimmed) return '';
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return trimmed;
  }
  try {
    const salt = getOrInitDeviceSalt();
    const enc = new TextEncoder();
    const iv = new Uint8Array(12);
    window.crypto.getRandomValues(iv);

    const baseMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode('x_diet_z_local_vault_key_v1'),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: enc.encode(salt),
        iterations: 100000,
        hash: 'SHA-256',
      },
      baseMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const cipherBuf = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      enc.encode(trimmed)
    );

    return JSON.stringify({
      v: 1,
      alg: 'AES-GCM',
      iv: encodeBytesToB64(iv),
      data: encodeBytesToB64(new Uint8Array(cipherBuf)),
      salt,
    });
  } catch {
    return trimmed;
  }
}

function getRawStoredGeminiValue(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() ||
      window.localStorage.getItem(DEVICE_GEMINI_KEY_STORAGE_KEY)?.trim() ||
      window.localStorage.getItem(LEGACY_GEMINI_API_KEY_STORAGE_KEY)?.trim() ||
      ''
    );
  } catch {
    return '';
  }
}

export function getStoredGeminiApiKey(): string {
  if (typeof window === 'undefined') return '';
  if (cachedDecryptedGeminiKey) return cachedDecryptedGeminiKey;
  const raw = getRawStoredGeminiValue();
  if (!raw) return '';
  if (raw.startsWith('{') || raw.startsWith('enc:')) {
    return cachedDecryptedGeminiKey;
  }
  return raw;
}

async function tryDecryptAesGcmPayload(rawValue: string): Promise<string> {
  const trimmed = rawValue.trim();
  if (!trimmed) return '';

  if (!trimmed.startsWith('{') && !trimmed.startsWith('enc:')) {
    return trimmed;
  }

  try {
    const parsed = trimmed.startsWith('{')
      ? (JSON.parse(trimmed) as { iv?: string; data?: string; ciphertext?: string; salt?: string; key?: string })
      : null;

    if (!parsed) {
      return '';
    }

    if (typeof parsed.key === 'string' && parsed.key.trim()) {
      return parsed.key.trim();
    }

    const ivB64 = parsed.iv;
    const cipherB64 = parsed.data || parsed.ciphertext;
    if (
      typeof ivB64 === 'string' &&
      typeof cipherB64 === 'string' &&
      typeof window !== 'undefined' &&
      window.crypto?.subtle
    ) {
      const decodeB64 = (b64: string) =>
        Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const enc = new TextEncoder();
      const baseMaterial = await window.crypto.subtle.importKey(
        'raw',
        enc.encode('x_diet_z_local_vault_key_v1'),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
      );
      const aesKey = await window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: enc.encode(parsed.salt || getOrInitDeviceSalt()),
          iterations: 100000,
          hash: 'SHA-256',
        },
        baseMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      const decryptedBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decodeB64(ivB64) },
        aesKey,
        decodeB64(cipherB64)
      );
      return new TextDecoder().decode(decryptedBuf).trim();
    }
  } catch {
    // Fall back to raw value below if not encrypted JSON
  }

  return trimmed.startsWith('{') ? '' : trimmed;
}

/**
 * Awaits the active user's or device's decrypted Gemini API key with dual redundancy
 * across localStorage and IndexedDB fallback.
 */
export async function getDecryptedGeminiApiKey(): Promise<string> {
  if (typeof window === 'undefined') return '';
  try {
    const primary = window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() || '';
    if (primary) {
      const decrypted = await tryDecryptAesGcmPayload(primary);
      if (decrypted) {
        cachedDecryptedGeminiKey = decrypted;
        return decrypted;
      }
    }

    const deviceKey = window.localStorage.getItem(DEVICE_GEMINI_KEY_STORAGE_KEY)?.trim() || '';
    if (deviceKey) {
      const decryptedDevice = await tryDecryptAesGcmPayload(deviceKey);
      if (decryptedDevice) {
        cachedDecryptedGeminiKey = decryptedDevice;
        return decryptedDevice;
      }
    }

    const legacy = window.localStorage.getItem(LEGACY_GEMINI_API_KEY_STORAGE_KEY)?.trim() || '';
    if (legacy) {
      const decryptedLegacy = await tryDecryptAesGcmPayload(legacy);
      if (decryptedLegacy) {
        cachedDecryptedGeminiKey = decryptedLegacy;
        return decryptedLegacy;
      }
    }

    // Check IndexedDB persistent store fallback if localStorage was cleared
    try {
      const dbReq = window.indexedDB.open('x_diet_z_db', 1);
      const idbKey = await new Promise<string>((resolve) => {
        dbReq.onerror = () => resolve('');
        dbReq.onsuccess = () => {
          try {
            const db = dbReq.result;
            if (!db.objectStoreNames.contains('user_data')) {
              resolve('');
              return;
            }
            const tx = db.transaction('user_data', 'readonly');
            const store = tx.objectStore('user_data');
            const req = store.get(DEVICE_GEMINI_KEY_STORAGE_KEY);
            req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result.trim() : '');
            req.onerror = () => resolve('');
          } catch {
            resolve('');
          }
        };
      });
      if (idbKey) {
        const decryptedIdb = await tryDecryptAesGcmPayload(idbKey);
        if (decryptedIdb) {
          cachedDecryptedGeminiKey = decryptedIdb;
          return decryptedIdb;
        }
      }
    } catch {
      // Ignore IDB read issues
    }

    return '';
  } catch {
    return getStoredGeminiApiKey();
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

async function writeEncryptedPayloadToIdb(payload: string): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  await new Promise<void>((resolve) => {
    try {
      const dbReq = window.indexedDB.open('x_diet_z_db', 1);
      dbReq.onupgradeneeded = () => {
        const db = dbReq.result;
        if (!db.objectStoreNames.contains('user_data')) {
          db.createObjectStore('user_data');
        }
      };
      dbReq.onerror = () => resolve();
      dbReq.onsuccess = () => {
        try {
          const db = dbReq.result;
          if (!db.objectStoreNames.contains('user_data')) {
            db.close();
            resolve();
            return;
          }
          const tx = db.transaction('user_data', 'readwrite');
          tx.objectStore('user_data').put(payload, DEVICE_GEMINI_KEY_STORAGE_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
    } catch {
      resolve();
    }
  });
}

export async function encryptAndSaveGeminiApiKey(rawKey: string): Promise<string> {
  const trimmed = rawKey.trim();
  if (typeof window !== 'undefined') {
    try {
      if (trimmed) {
        cachedDecryptedGeminiKey = trimmed;
        const encryptedPayload = await encryptGeminiApiKeyPayload(trimmed);
        window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, encryptedPayload);
        window.localStorage.setItem(DEVICE_GEMINI_KEY_STORAGE_KEY, encryptedPayload);
        await writeEncryptedPayloadToIdb(encryptedPayload);
      } else {
        cachedDecryptedGeminiKey = '';
        window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
        window.localStorage.removeItem(DEVICE_GEMINI_KEY_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Unable to encrypt and persist Gemini API key in vault', err);
    }
  }
  notifyGeminiKeyChanged();
  return trimmed;
}

export function saveStoredGeminiApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (typeof window !== 'undefined') {
    try {
      if (trimmed) {
        cachedDecryptedGeminiKey = trimmed;
        window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
        window.localStorage.setItem(DEVICE_GEMINI_KEY_STORAGE_KEY, trimmed);
        void encryptAndSaveGeminiApiKey(trimmed);
      } else {
        cachedDecryptedGeminiKey = '';
        window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
        window.localStorage.removeItem(DEVICE_GEMINI_KEY_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Unable to persist Gemini API key in storage', err);
    }
  }
  notifyGeminiKeyChanged();
  return trimmed;
}

export function clearStoredGeminiApiKey(): void {
  // Requirement: Never erase device-level key on account switch unless explicitly cleared by user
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
  const [rawPresent, setRawPresent] = useState<boolean>(() => Boolean(getRawStoredGeminiValue()));

  const refresh = useCallback(() => {
    setRawPresent(Boolean(getRawStoredGeminiValue()));
    const syncVal = getStoredGeminiApiKey();
    if (syncVal) {
      setApiKey(syncVal);
    }
    void getDecryptedGeminiApiKey().then((decrypted) => {
      setApiKey(decrypted);
      setRawPresent(Boolean(decrypted || getRawStoredGeminiValue()));
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    refresh();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === GEMINI_API_KEY_STORAGE_KEY || e.key === DEVICE_GEMINI_KEY_STORAGE_KEY) {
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
    hasKey: Boolean(apiKey.length > 0 || rawPresent),
    refresh,
  };
}
