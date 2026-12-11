import React from 'react';
import { UserProfile } from '../types';

interface OnboardingHeroBannerProps {
  step: number;
  goal?: UserProfile['goal'];
  activityLevel?: UserProfile['activityLevel'];
}

export const OnboardingHeroBanner: React.FC<OnboardingHeroBannerProps> = ({
  step,
  goal = 'maintain',
  activityLevel = 'moderate',
}) => {
  const labels: Record<number, { code: string; caption: string }> = {
    1: { code: 'HUD // SCAN', caption: 'IFCT + USDA ATWATER ENGINE' },
    2: { code: 'TARGET // DELTA', caption: `VECTOR: ${goal.toUpperCase()}` },
    3: { code: 'MATRIX // DIET', caption: 'MACRO NUTRIENT LATTICE' },
    4: { code: 'OUTPUT // KINETIC', caption: `LOAD: ${activityLevel.replace('_', ' ').toUpperCase()}` },
  };

  const meta = labels[step] || labels[1];

  return (
    <div
      className="glass-card relative w-full h-[150px] rounded-3xl overflow-hidden border border-[rgba(205,203,202,0.22)] mb-4"
      aria-hidden="true"
    >
      <svg viewBox="0 0 380 150" className="w-full h-full relative z-[2]" fill="none">
        <defs>
          <radialGradient id="heroCrimson" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#D41514" stopOpacity="0.34" />
            <stop offset="60%" stopColor="#D41514" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#080808" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="heroSilver" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#CDCBCA" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#6B6A69" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Precision HUD Grid Lines */}
        <g stroke="#CDCBCA" strokeOpacity="0.08" strokeWidth="1">
          <line x1="0" y1="30" x2="380" y2="30" />
          <line x1="0" y1="75" x2="380" y2="75" />
          <line x1="0" y1="120" x2="380" y2="120" />
          <line x1="76" y1="0" x2="76" y2="150" />
          <line x1="190" y1="0" x2="190" y2="150" />
          <line x1="304" y1="0" x2="304" y2="150" />
        </g>

        <circle cx="190" cy="75" r="78" fill="url(#heroCrimson)" />

        {/* Corner Reticle Brackets */}
        <g stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.5" strokeLinecap="round">
          <path d="M16 28 V14 H30" />
          <path d="M364 28 V14 H350" />
          <path d="M16 122 V136 H30" />
          <path d="M364 122 V136 H350" />
        </g>

        {step === 1 && (
          <g>
            {/* Glowing Macro Ring + Plate Reticle */}
            <circle cx="190" cy="75" r="46" stroke="#CDCBCA" strokeOpacity="0.22" strokeWidth="2" />
            <circle
              cx="190"
              cy="75"
              r="46"
              stroke="#D41514"
              strokeWidth="4.5"
              strokeDasharray="195 289"
              strokeLinecap="round"
              transform="rotate(-90 190 75)"
            />
            <circle cx="190" cy="75" r="32" fill="#0B0B0D" stroke="url(#heroSilver)" strokeWidth="1.5" />
            <path d="M160 75 H220" stroke="#D41514" strokeWidth="2" strokeLinecap="round" />
            <circle cx="190" cy="75" r="4.5" fill="#D41514" />
            {/* Side Telemetry Bars */}
            <rect x="44" y="58" width="54" height="4" rx="2" fill="#CDCBCA" fillOpacity="0.22" />
            <rect x="44" y="58" width="38" height="4" rx="2" fill="#D41514" />
            <rect x="44" y="70" width="54" height="4" rx="2" fill="#CDCBCA" fillOpacity="0.22" />
            <rect x="44" y="70" width="46" height="4" rx="2" fill="url(#heroSilver)" />
            <rect x="282" y="58" width="54" height="4" rx="2" fill="#CDCBCA" fillOpacity="0.22" />
            <rect x="282" y="58" width="42" height="4" rx="2" fill="url(#heroSilver)" />
            <rect x="282" y="70" width="54" height="4" rx="2" fill="#CDCBCA" fillOpacity="0.22" />
            <rect x="282" y="70" width="30" height="4" rx="2" fill="#D41514" />
          </g>
        )}

        {step === 2 && (
          <g>
            {/* Energy Delta Concentric Target Arcs */}
            <circle cx="190" cy="75" r="48" stroke="#CDCBCA" strokeOpacity="0.2" strokeWidth="1.5" />
            <circle
              cx="190"
              cy="75"
              r="37"
              stroke="#D41514"
              strokeWidth="4"
              strokeDasharray={goal === 'lose' ? '140 232' : goal === 'gain' ? '205 232' : '175 232'}
              strokeLinecap="round"
              transform="rotate(-110 190 75)"
            />
            <circle cx="190" cy="75" r="22" stroke="url(#heroSilver)" strokeWidth="1.5" strokeDasharray="4 4" />
            <circle cx="190" cy="75" r="5" fill="#D41514" />
            {/* Trajectory Vector Curve */}
            <path
              d={
                goal === 'lose'
                  ? 'M52 52 C110 56 135 88 190 88 C245 88 280 96 328 102'
                  : goal === 'gain'
                  ? 'M52 102 C110 96 135 74 190 68 C245 62 280 52 328 46'
                  : 'M52 75 C115 72 145 78 190 75 C235 72 265 78 328 75'
              }
              stroke="url(#heroSilver)"
              strokeOpacity="0.7"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}

        {step === 3 && (
          <g>
            {/* Hexagonal Nutrient Lattice */}
            <polygon
              points="190,26 232,50 232,98 190,122 148,98 148,50"
              fill="#0A0A0C"
              stroke="url(#heroSilver)"
              strokeWidth="1.8"
            />
            <polygon
              points="190,42 218,58 218,90 190,106 162,90 162,58"
              fill="none"
              stroke="#D41514"
              strokeOpacity="0.75"
              strokeWidth="2"
            />
            <line x1="110" y1="74" x2="148" y2="74" stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.5" />
            <line x1="232" y1="74" x2="270" y2="74" stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.5" />
            <circle cx="110" cy="74" r="4" fill="url(#heroSilver)" />
            <circle cx="270" cy="74" r="4" fill="url(#heroSilver)" />
            <circle cx="190" cy="74" r="6" fill="#D41514" />
          </g>
        )}

        {step === 4 && (
          <g>
            {/* Kinetic Telemetry Pulse Waveform & Output Bars */}
            <path
              d="M42 90 H112 L134 52 L156 104 L182 40 L206 98 L228 62 L248 90 H338"
              stroke="#D41514"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <g fill="url(#heroSilver)" fillOpacity="0.75">
              <rect x="64" y="108" width="12" height="12" rx="3" />
              <rect x="84" y="102" width="12" height="18" rx="3" />
              <rect x="104" y="96" width="12" height="24" rx="3" />
              <rect x="264" y="96" width="12" height="24" rx="3" />
              <rect x="284" y="102" width="12" height="18" rx="3" />
              <rect x="304" y="108" width="12" height="12" rx="3" />
            </g>
            <circle cx="182" cy="40" r="4.5" fill="#FFFFFF" stroke="#D41514" strokeWidth="2" />
          </g>
        )}
      </svg>

      {/* Top HUD Readout Bar */}
      <div className="absolute inset-x-4 bottom-2.5 z-[3] flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-[#CDCBCA]/60">
        <span>{meta.code}</span>
        <span className="text-[#E63946] font-semibold">{meta.caption}</span>
      </div>
    </div>
  );
};
