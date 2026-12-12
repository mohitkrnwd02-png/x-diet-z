// Zero-Dependency Web Audio + Haptics Utility for x Diet z Navigation Dock

const SOUND_STORAGE_KEY = 'x_diet_z_nav_sound';
const HAPTIC_STORAGE_KEY = 'x_diet_z_nav_haptics';

export function getNavSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = window.localStorage.getItem(SOUND_STORAGE_KEY);
  return val !== 'false';
}

export function setNavSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function getNavHapticsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = window.localStorage.getItem(HAPTIC_STORAGE_KEY);
  return val !== 'false';
}

export function setNavHapticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HAPTIC_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export async function playPureDewPluck(type: 'tab' | 'camera'): Promise<void> {
  if (!getNavSoundEnabled()) return;

  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;

    if (type === 'tab') {
      // Standard Tab Switch: 980 Hz sine pluck + 1960 Hz harmonic shimmer
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(980, now);

      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.linearRampToValueAtTime(0.048, now + 0.005);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.05);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1960, now);

      gain2.gain.setValueAtTime(0.0001, now);
      gain2.gain.linearRampToValueAtTime(0.015, now + 0.004);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now);
      osc2.stop(now + 0.035);
    } else {
      // Center Camera Scan Button: Ascending two-note dew pluck (880 Hz -> 1174.66 Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);

      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.linearRampToValueAtTime(0.05, now + 0.004);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.048);

      const t2 = now + 0.042;
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1174.66, t2);

      gain2.gain.setValueAtTime(0.0001, t2);
      gain2.gain.linearRampToValueAtTime(0.055, t2 + 0.005);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.048);

      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(t2);
      osc2.stop(t2 + 0.055);
    }
  } catch {
    // Ignore audio failures in restricted browser frames
  }
}

export function triggerNavHaptic(type: 'tab' | 'camera'): void {
  if (!getNavHapticsEnabled()) return;
  if (typeof window === 'undefined' || !navigator.vibrate) return;
  try {
    if (type === 'tab') {
      navigator.vibrate(12);
    } else {
      navigator.vibrate([10, 20, 10]);
    }
  } catch {
    // Ignore vibrate restrictions
  }
}

export async function playLaserTetherChime(): Promise<void> {
  if (!getNavSoundEnabled()) return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const now = ctx.currentTime;
    [1046.5, 1318.5, 1760].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.07);
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.07 + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.28);
    });
  } catch {
    // Ignore audio restrictions
  }
}

