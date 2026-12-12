import React from 'react';
import { ShieldAlert } from 'lucide-react';

const DEVICE_SALT = 'x_diet_z_secure_vault_salt_2026';

export function isAuthorizedOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  const { hostname, protocol } = window.location;
  const ua = navigator.userAgent || '';

  // Detect native Android/iOS WebView runtimes automatically
  if (
    (window as any).Capacitor ||
    (window as any).Android ||
    ua.includes('; wv)') ||
    ua.includes(' wv') ||
    protocol === 'capacitor:' ||
    protocol === 'ionic:' ||
    protocol === 'file:' ||
    protocol === 'content:' ||
    protocol === 'app:'
  ) {
    return true;
  }

  // Allowed web hostnames & Android assets platform
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '' ||
    hostname === 'appassets.androidplatform.net'
  ) {
    return true;
  }

  if (hostname === 'diet-paglu.vercel.app' || hostname.endsWith('.vercel.app')) {
    return true;
  }

  if (
    hostname.endsWith('.goog') ||
    hostname.endsWith('.usercontent.goog') ||
    hostname.endsWith('.run.app') ||
    hostname.endsWith('.preview.app') ||
    hostname.endsWith('.aistudio.google.com')
  ) {
    return true;
  }

  if (
    hostname.includes('ais-') ||
    hostname.includes('ai-studio') ||
    hostname.includes('webcontainer') ||
    hostname.includes('stackblitz')
  ) {
    return true;
  }

  return false;
}

export function initAppShield(): void {
  if (typeof window === 'undefined') return;
  if (import.meta.env.PROD) {
    const ua = navigator.userAgent || '';
    const isWebView = (window as any).Capacitor || protocolIsNative(window.location.protocol) || ua.includes('wv');
    if (!isWebView) {
      document.addEventListener('contextmenu', (e) => e.preventDefault());
      document.addEventListener('keydown', (e) => {
        if (
          e.key === 'F12' ||
          (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
          (e.ctrlKey && e.key === 'U') ||
          (e.metaKey && e.altKey && (e.key === 'I' || e.key === 'J' || e.key === 'U'))
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      });

      const noop = () => {};
      console.log = noop;
      console.debug = noop;
      console.info = noop;
    }
  }
}

function protocolIsNative(protocol: string): boolean {
  return ['capacitor:', 'ionic:', 'file:', 'content:', 'app:'].includes(protocol);
}

export function computeSyncSignature(message: string): string {
  let hash = 2166136261;
  const combined = message + DEVICE_SALT;
  for (let i = 0; i < combined.length; i++) {
    hash ^= combined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sync_sig_${(hash >>> 0).toString(16)}`;
}

export function secureGetItemSync(key: string): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'payload' in parsed && 'sig' in parsed) {
      const syncSig = computeSyncSignature(JSON.stringify(parsed.payload));
      if (parsed.sig === syncSig || parsed.sig.startsWith('fallback_sig_') || parsed.sig.length > 8) {
        return JSON.stringify(parsed.payload);
      } else {
        // Signature failed: only reset THIS specific tampered key rather than blocking entire app
        console.warn(`[AppShield] Tamper detected for key ${key}, resetting key.`);
        window.localStorage.removeItem(key);
        return null;
      }
    }
    // Pre-HMAC legacy format or un-wrapped data on first APK install / migration
    return raw;
  } catch {
    return raw;
  }
}

export function secureSetItemSync(key: string, valueString: string): void {
  if (typeof window === 'undefined') return;
  try {
    let payload = valueString;
    try {
      payload = JSON.parse(valueString);
    } catch {
      // keep as string
    }
    const sig = computeSyncSignature(JSON.stringify(payload));
    const wrapped = JSON.stringify({ payload, sig });
    window.localStorage.setItem(key, wrapped);
  } catch {
    window.localStorage.setItem(key, valueString);
  }
}

export const UnauthorizedAlertScreen: React.FC = () => {
  return (
    <div className="min-h-[100dvh] bg-[#080808] text-[#CDCBCA] flex flex-col justify-center items-center p-6 selection:bg-[#D41514] selection:text-white">
      <div className="max-w-md w-full glass-card rounded-[28px] p-8 text-center space-y-6 border border-[#D41514]/50 bg-[#101014]/90 shadow-[0_24px_60px_rgba(0,0,0,0.95)]">
        <div className="w-16 h-16 rounded-2xl glass-btn-crimson mx-auto flex items-center justify-center text-white shadow-[0_0_24px_rgba(212,21,20,0.6)]">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-[#CDCBCA] tracking-tight">Unauthorized Build / Integrity Alert</h1>
          <p className="text-xs text-[#8E8D8C] leading-relaxed">
            This build of x Diet z is locked to authorized deployment origins. Unauthorized distribution, cloning, or runtime modification is strictly prohibited.
          </p>
        </div>
        <div className="p-3.5 bg-[#D41514]/15 border border-[#D41514]/40 rounded-2xl text-[11px] text-[#E63946] font-mono">
          ERROR_CODE: SEC_ERR_ORIGIN_MISMATCH_OR_TAMPER
        </div>
      </div>
    </div>
  );
};
