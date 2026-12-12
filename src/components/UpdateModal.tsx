import React from 'react';
import { SpecularGlassCard } from './SpecularGlassCard';
import { Download, X, Sparkles } from 'lucide-react';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';

interface GitHubRelease {
  tag_name: string;
  name: string;
  body: string;
  html_url: string;
}

const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || 'v1.0.0';
const DISMISSED_TAG_KEY = 'x_diet_z_dismissed_update_tag';

export function checkForUpdates(manual = false): Promise<{ hasUpdate: boolean; release?: GitHubRelease; message?: string }> {
  return new Promise(async (resolve) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      resolve({ hasUpdate: false, message: 'No internet connection. You are offline.' });
      return;
    }

    try {
      let res = await fetch('https://api.github.com/repos/mohitkrnwd02-png/diet-paglu/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });

      let data: any = null;
      if (res.ok) {
        data = await res.json();
      } else if (res.status === 404) {
        // Fallback to general /releases if latest returns 404
        const fallbackRes = await fetch('https://api.github.com/repos/mohitkrnwd02-png/diet-paglu/releases', {
          headers: { Accept: 'application/vnd.github+json' },
          cache: 'no-store',
        });
        if (fallbackRes.ok) {
          const list = await fallbackRes.json();
          if (Array.isArray(list) && list.length > 0) {
            data = list[0];
          }
        }
      }

      if (!data || !data.tag_name) {
        resolve({ hasUpdate: false, message: 'No published releases found yet.' });
        return;
      }

      const latestTag = data.tag_name || 'v1.0.0';
      const isNewer = latestTag !== CURRENT_VERSION && latestTag > CURRENT_VERSION;

      const dismissed = sessionStorage.getItem(DISMISSED_TAG_KEY);
      if (isNewer && (!dismissed || dismissed !== latestTag)) {
        resolve({ hasUpdate: true, release: data });
      } else {
        resolve({ hasUpdate: false, message: `You are already running the latest version (${CURRENT_VERSION}).` });
      }
    } catch {
      resolve({ hasUpdate: false, message: 'Update check failed (rate-limited or network error).' });
    }
  });
}

interface UpdateModalProps {
  release: GitHubRelease;
  onDismiss: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ release, onDismiss }) => {
  const handleDownload = () => {
    void playPureDewPluck('camera');
    triggerNavHaptic('camera');
    const apkUrl = 'https://github.com/mohitkrnwd02-png/diet-paglu/releases/latest/download/x-diet-z.apk';
    window.open(apkUrl, '_system') || window.open(release.html_url, '_blank');
  };

  const handleLater = () => {
    void playPureDewPluck('tab');
    triggerNavHaptic('tab');
    sessionStorage.setItem(DISMISSED_TAG_KEY, release.tag_name);
    onDismiss();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <SpecularGlassCard className="max-w-md w-full rounded-[28px] p-6 sm:p-8 space-y-6 border border-[#D41514]/40 bg-[#101014]/95 shadow-[0_24px_60px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl glass-btn-crimson flex items-center justify-center text-white shadow-[0_0_16px_rgba(212,21,20,0.5)]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#CDCBCA] tracking-tight">System Update Available</h2>
              <p className="text-xs text-[#8E8D8C]">A new official version of x Diet z is ready</p>
            </div>
          </div>
          <button
            onClick={handleLater}
            className="w-8 h-8 rounded-full glass-subcard flex items-center justify-center text-[#8E8D8C] hover:text-[#CDCBCA] transition-colors"
            aria-label="Close update modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="glass-well p-4 rounded-2xl space-y-2 text-xs">
          <div className="flex justify-between items-center text-[#8E8D8C]">
            <span>Current Version:</span>
            <span className="font-mono text-[#CDCBCA] font-semibold">{CURRENT_VERSION}</span>
          </div>
          <div className="flex justify-between items-center text-[#CDCBCA]">
            <span>Latest Version:</span>
            <span className="font-mono text-[#D41514] font-bold">{release.tag_name}</span>
          </div>
          {release.body && (
            <div className="pt-2 border-t border-[#CDCBCA]/10">
              <span className="block font-semibold text-[#8E8D8C] mb-1">Release Notes:</span>
              <p className="text-[#CDCBCA] max-h-32 overflow-y-auto whitespace-pre-wrap leading-relaxed font-sans text-[11px]">
                {release.body}
              </p>
            </div>
          )}
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={handleLater}
            className="glass-btn-silver flex-1 py-3 px-4 rounded-xl font-semibold text-xs"
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="glass-btn-crimson flex-1 py-3 px-4 rounded-xl font-semibold text-xs text-white shadow-[0_0_20px_rgba(212,21,20,0.4)] flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Download &amp; Update</span>
          </button>
        </div>
      </SpecularGlassCard>
    </div>
  );
};
