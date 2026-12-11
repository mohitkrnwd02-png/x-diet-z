import React from 'react';

export const LaserScanPlateIllustration: React.FC = () => {
  return (
    <div className="relative w-32 h-32 mx-auto flex items-center justify-center" aria-hidden="true">
      {/* Ambient Crimson Halo */}
      <div
        className="absolute inset-2 rounded-full blur-xl opacity-70"
        style={{
          background: 'radial-gradient(circle, rgba(212, 21, 20, 0.28) 0%, transparent 72%)',
        }}
      />

      <svg viewBox="0 0 128 128" className="w-full h-full relative z-10" fill="none">
        <defs>
          <linearGradient id="plateSilver" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#CDCBCA" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#6D6C6B" stopOpacity="0.65" />
          </linearGradient>
          <radialGradient id="plateWell" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#19191E" />
            <stop offset="100%" stopColor="#080808" />
          </radialGradient>
        </defs>

        {/* HUD Reticle Brackets */}
        <g stroke="#CDCBCA" strokeOpacity="0.4" strokeWidth="1.8" strokeLinecap="round">
          <path d="M18 32 V18 H32" />
          <path d="M110 32 V18 H96" />
          <path d="M18 96 V110 H32" />
          <path d="M110 96 V110 H96" />
        </g>

        {/* Outer Dark-Glass Plate */}
        <circle
          cx="64"
          cy="64"
          r="42"
          fill="url(#plateWell)"
          stroke="url(#plateSilver)"
          strokeWidth="1.8"
        />

        {/* Inner Plate Rim & Macro Sector Crosshairs */}
        <circle
          cx="64"
          cy="64"
          r="30"
          fill="#0B0B0E"
          stroke="#CDCBCA"
          strokeOpacity="0.22"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <line x1="64" y1="28" x2="64" y2="100" stroke="#CDCBCA" strokeOpacity="0.14" strokeWidth="1" />
        <line x1="28" y1="64" x2="100" y2="64" stroke="#CDCBCA" strokeOpacity="0.14" strokeWidth="1" />

        {/* Subtle Fork & Knife Metallic Silhouettes */}
        <path
          d="M11 46 V60 M14 46 V60 M17 46 V60 M14 60 V82"
          stroke="#CDCBCA"
          strokeOpacity="0.38"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M114 46 C117 50 117 58 114 63 V82"
          stroke="#CDCBCA"
          strokeOpacity="0.38"
          strokeWidth="1.7"
          strokeLinecap="round"
        />

        {/* Center Beacon */}
        <circle cx="64" cy="64" r="3.5" fill="#D41514" />
      </svg>

      {/* Animated Laser Crimson Scan Beam */}
      <div
        className="hud-scan-beam absolute left-5 right-5 top-1/2 -translate-y-1/2 h-[2px] z-20 rounded-full pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(212, 21, 20, 0.9) 25%, #FF4D4D 50%, rgba(212, 21, 20, 0.9) 75%, transparent 100%)',
          boxShadow: '0 0 14px rgba(212, 21, 20, 0.95), 0 0 26px rgba(212, 21, 20, 0.55)',
        }}
      />
    </div>
  );
};
