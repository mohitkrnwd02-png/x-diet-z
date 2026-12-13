import React from 'react';
import { Download, X } from 'lucide-react';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';
import { Capacitor } from '@capacitor/core';

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    };
    const isCapacitorNative = Boolean(
      (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform()) ||
        win.Capacitor?.isNativePlatform?.()
    );
    const hostname = window.location.hostname || '';
    const isNotVercel = hostname !== 'xdietz.vercel.app' && !hostname.endsWith('.vercel.app');
    return isCapacitorNative && isNotVercel;
  } catch {
    return false;
  }
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export interface GitHubRelease {
  tag_name: string;
  name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || 'v1.0.8';
const DISMISSED_TAG_KEY = 'x_diet_z_dismissed_update_tag';
const GITHUB_LATEST_API = 'https://api.github.com/repos/mohitkrnwd02-png/x-diet-z/releases/latest';
const GITHUB_RELEASES_API = 'https://api.github.com/repos/mohitkrnwd02-png/x-diet-z/releases';
const GITHUB_LATEST_RELEASE_URL = 'https://github.com/mohitkrnwd02-png/x-diet-z/releases/latest';

function parseSemverParts(tag: string): number[] {
  return tag
    .trim()
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10) || 0);
}

function isNewerVersion(latestTag: string, currentTag: string): boolean {
  const latest = parseSemverParts(latestTag);
  const current = parseSemverParts(currentTag);
  const maxLen = Math.max(latest.length, current.length);
  for (let i = 0; i < maxLen; i++) {
    const l = latest[i] ?? 0;
    const c = current[i] ?? 0;
    if (l > c) return true;
    if (l < c) return false;
  }
  return false;
}

export async function checkForUpdates(
  manual = false
): Promise<{ hasUpdate: boolean; release?: GitHubRelease; message?: string }> {
  if (!isNativeAndroidApp()) {
    return { hasUpdate: false };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { hasUpdate: false, message: 'No internet connection. You are offline.' };
  }

  try {
    const res = await fetch(GITHUB_LATEST_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    let data: GitHubRelease | null = null;
    if (res.ok) {
      data = (await res.json()) as GitHubRelease;
    } else if (res.status === 404) {
      const fallbackRes = await fetch(GITHUB_RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (fallbackRes.ok) {
        const list = (await fallbackRes.json()) as GitHubRelease[];
        if (Array.isArray(list) && list.length > 0) {
          data = list[0];
        }
      }
    }

    if (!data || !data.tag_name) {
      return { hasUpdate: false, message: 'No published releases found yet.' };
    }

    const latestTag = data.tag_name;
    const isNewer = isNewerVersion(latestTag, CURRENT_VERSION);

    let dismissed: string | null = null;
    try {
      dismissed = sessionStorage.getItem(DISMISSED_TAG_KEY);
    } catch {
      dismissed = null;
    }

    if (isNewer && (manual || !dismissed || dismissed !== latestTag)) {
      return { hasUpdate: true, release: data };
    }

    if (isNewer) {
      return { hasUpdate: false };
    }

    return {
      hasUpdate: false,
      message: `You are already running the latest version (${CURRENT_VERSION}).`,
    };
  } catch {
    return { hasUpdate: false, message: 'Update check failed (rate-limited or network error).' };
  }
}

interface UpdateModalProps {
  release: GitHubRelease;
  onDismiss: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ release, onDismiss }) => {
  if (!isNativeAndroidApp()) {
    return null;
  }

  const handleDownload = () => {
    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    const apkAsset = Array.isArray(release.assets)
      ? release.assets.find(
          (asset) =>
            typeof asset?.browser_download_url === 'string' &&
            (asset.name?.toLowerCase().endsWith('.apk') ||
              asset.browser_download_url.toLowerCase().endsWith('.apk'))
        )
      : undefined;
    const targetUrl = apkAsset?.browser_download_url || GITHUB_LATEST_RELEASE_URL;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const handleLater = () => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    try {
      sessionStorage.setItem(DISMISSED_TAG_KEY, release.tag_name);
    } catch {
      // Ignore storage failures
    }
    onDismiss();
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
    >
      <div className="max-w-sm w-full rounded-[24px] p-6 space-y-5 bg-[#0E0E0E] border border-[#CDCBCA]/15 shadow-[0_24px_60px_rgba(0,0,0,0.95)] text-[#CDCBCA]">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#D41514]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D41514]" />
              <span>{CURRENT_VERSION} → {release.tag_name}</span>
            </div>
            <h2 id="update-modal-title" className="text-lg font-extrabold text-[#CDCBCA] tracking-tight">
              Update Your App
            </h2>
            <p className="text-xs text-[#CDCBCA]/80 leading-relaxed">
              A new version ({release.tag_name}) is available on GitHub.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLater}
            className="w-8 h-8 rounded-full bg-white/[0.05] border border-[#CDCBCA]/15 flex items-center justify-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors shrink-0"
            aria-label="Close update modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={handleLater}
            className="flex-1 py-3 px-4 rounded-xl font-semibold text-xs text-[#CDCBCA] bg-white/[0.06] hover:bg-white/[0.10] border border-[#CDCBCA]/20 transition-colors"
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 py-3 px-4 rounded-xl font-semibold text-xs text-white bg-[#D41514] hover:bg-[#b81110] shadow-[0_0_20px_rgba(212,21,20,0.45)] transition-colors flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};

