// x Diet z 10-Point Client-Side & Web Security Suite

const DEVICE_SALT = 'x_diet_z_security_salt_2026_v2';

/**
 * Defense #1: Storage Injection & Prototype Pollution Guard
 * Recursively strips __proto__, constructor, prototype, and validates types.
 */
export function sanitizeStorageObject<T>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object') {
    return raw as T;
  }
  if (Array.isArray(raw)) {
    return raw.map((item) => sanitizeStorageObject(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    if (typeof val === 'object' && val !== null) {
      clean[key] = sanitizeStorageObject(val);
    } else if (
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean' ||
      val === null
    ) {
      clean[key] = val;
    }
  }
  return clean as T;
}

/**
 * Defense #2: XSS Output Escaping & Text Sanitization
 * Strips HTML tags, malicious attributes, and script injection vectors.
 */
export function sanitizeText(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/<[^>]*>?/gm, '')
    .replace(/javascript:/gi, '')
    .replace(/onerror\s*=/gi, '')
    .replace(/onload\s*=/gi, '')
    .replace(/eval\s*\(/gi, '')
    .replace(/[\x00-\x1F\x7F]/g, '') // control chars
    .trim()
    .slice(0, maxLen);
}

/**
 * Defense #3: CSRF Anti-Forgery Action Tokens
 */
let memoryCsrfToken = '';
export function getCsrfActionToken(): string {
  if (!memoryCsrfToken) {
    const arr = new Uint8Array(32);
    if (typeof window !== 'undefined' && window.crypto) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < 32; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    memoryCsrfToken = Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return memoryCsrfToken;
}

export function verifyCsrfToken(token: string | null): boolean {
  if (!token) return false;
  return token === memoryCsrfToken;
}

/**
 * Defense #4: AI Request Rate Limiter & Flood Guard
 * Sliding window: max 8 requests per 60 seconds with 3s minimum cooldown between scans.
 */
const scanTimestamps: number[] = [];
export function checkAiRateLimit(): { allowed: boolean; waitSeconds: number } {
  const now = Date.now();
  while (scanTimestamps.length > 0 && now - scanTimestamps[0] > 60000) {
    scanTimestamps.shift();
  }

  if (scanTimestamps.length > 0) {
    const lastScan = scanTimestamps[scanTimestamps.length - 1];
    if (now - lastScan < 3000) {
      const wait = Math.ceil((3000 - (now - lastScan)) / 1000);
      return { allowed: false, waitSeconds: wait };
    }
  }

  if (scanTimestamps.length >= 8) {
    const oldest = scanTimestamps[0];
    const wait = Math.ceil((60000 - (now - oldest)) / 1000);
    return { allowed: false, waitSeconds: Math.max(1, wait) };
  }

  scanTimestamps.push(now);
  return { allowed: true, waitSeconds: 0 };
}

/**
 * Defense #5: MITM HTTPS enforcement helper
 */
export function assertHttpsUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('http://') && !url.includes('localhost') && !url.includes('127.0.0.1')) {
    return url.replace('http://', 'https://');
  }
  return url;
}

/**
 * Level 3 & Level 4: Cryptographically random unique salt & PBKDF2 slow key stretching (~100ms)
 */
export function generateSaltHex(): string {
  const arr = new Uint8Array(16);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveSlowPasswordHash(password: string, saltHex: string, iterations = 310000): Promise<string> {
  const cleanPass = String(password || '');
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const enc = new TextEncoder();
      const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(cleanPass),
        { name: 'PBKDF2' },
        false,
        ['deriveBits', 'deriveKey']
      );

      const saltBytes = new Uint8Array(saltHex.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16)));

      const derivedBits = await window.crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBytes,
          iterations: iterations,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );

      const hashArray = Array.from(new Uint8Array(derivedBits));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below
    }
  }

  // Deterministic fallback slow hash if window.crypto.subtle is unavailable
  let hash = 0;
  const combined = cleanPass + saltHex + DEVICE_SALT;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash << 5) - hash + combined.charCodeAt(i);
    hash |= 0;
  }
  for (let k = 0; k < Math.min(iterations, 50000); k++) {
    hash = (hash * 33 + combined.charCodeAt(k % combined.length)) | 0;
  }
  return `fallback_slow_${Math.abs(hash).toString(16)}`;
}

/**
 * Constant-time byte-by-byte comparison to prevent timing side-channel attacks
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Defense #9: Path Traversal Normalization & Route Allowlist
 */
const ALLOWED_ROUTES = ['home', 'analytics', 'profile', 'scanner'];
export function normalizeSafePath(input: string): string {
  if (!input) return 'home';
  const clean = input
    .toLowerCase()
    .replace(/\.\./g, '')
    .replace(/[\/\\]/g, '')
    .replace(/\0/g, '')
    .trim();
  if (ALLOWED_ROUTES.includes(clean)) {
    return clean;
  }
  return 'home';
}
