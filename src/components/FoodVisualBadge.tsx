import React, { useId } from 'react';
import { MealCategory } from '../types';

export type FoodArtworkKind = 'eggs' | 'grains' | 'drink' | 'protein' | 'plate';

interface FoodVisualBadgeProps {
  category?: MealCategory;
  foodName: string;
  size?: number;
  className?: string;
}

export function detectFoodArtworkKind(foodName: string, category?: MealCategory): FoodArtworkKind {
  const q = foodName.toLowerCase();

  if (/\b(egg|eggs|omelette|omelet|anda|bhurji|scramble|scrambled|poached|frittata)\b/.test(q)) {
    return 'eggs';
  }
  if (
    /\b(shake|milkshake|milk|smoothie|lassi|juice|chai|tea|coffee|latte|espresso|whey|drink|beverage|buttermilk|chaas|coconut water)\b/.test(
      q
    )
  ) {
    return 'drink';
  }
  if (
    /\b(chicken|paneer|tofu|fish|salmon|tuna|mutton|lamb|beef|pork|steak|tikka|kebab|kebabs|soya|soy|meat|prawn|shrimp|turkey)\b/.test(
      q
    )
  ) {
    return 'protein';
  }
  if (
    /\b(roti|rotis|chapati|paratha|naan|bread|toast|sandwich|rice|biryani|pulao|khichdi|oats|oatmeal|daliya|poha|upma|idli|dosa|pasta|noodle|noodles)\b/.test(
      q
    )
  ) {
    return 'grains';
  }

  if (category === 'Breakfast') return 'eggs';
  return 'plate';
}

export const FoodVisualBadge: React.FC<FoodVisualBadgeProps> = ({
  category,
  foodName,
  size = 56,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const kind = detectFoodArtworkKind(foodName, category);

  const silverId = `silver-${uid}`;
  const darkMetalId = `dark-${uid}`;
  const crimsonGlowId = `glow-${uid}`;

  return (
    <div
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`relative shrink-0 rounded-xl overflow-hidden border border-[#CDCBCA]/25 bg-[#080808] flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)] ${className}`}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
        <defs>
          <linearGradient id={silverId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="48%" stopColor="#CDCBCA" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#706F6E" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id={darkMetalId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E1E22" />
            <stop offset="100%" stopColor="#080808" />
          </linearGradient>
          <radialGradient id={crimsonGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#D41514" stopOpacity="0.32" />
            <stop offset="70%" stopColor="#D41514" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#080808" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient HUD backdrop */}
        <rect width="64" height="64" fill="#080808" />
        <circle cx="32" cy="34" r="28" fill={`url(#${crimsonGlowId})`} />

        {/* Subtle HUD corner ticks */}
        <path
          d="M7 13 V7 H13 M57 13 V7 H51 M7 51 V57 H13 M57 51 V57 H51"
          stroke="#CDCBCA"
          strokeOpacity="0.24"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {kind === 'eggs' && (
          <g>
            {/* Dark metallic skillet */}
            <circle
              cx="30"
              cy="34"
              r="18"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            <path
              d="M46 43 L56 50"
              stroke={`url(#${silverId})`}
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Egg white */}
            <path
              d="M19 33 C19 25 26 22 33 23 C39 24 43 29 41 36 C39 42 32 45 25 43 C20 41 19 37 19 33 Z"
              fill={`url(#${silverId})`}
              fillOpacity="0.92"
            />
            {/* Crimson-accented yolk */}
            <circle cx="30.5" cy="33" r="6.2" fill="#D41514" />
            <circle cx="30.5" cy="33" r="4.3" fill="#E63946" />
            <circle cx="28.8" cy="31.2" r="1.4" fill="#FFFFFF" fillOpacity="0.7" />
          </g>
        )}

        {kind === 'grains' && (
          <g>
            {/* Obsidian bowl / platter */}
            <ellipse
              cx="32"
              cy="43"
              rx="20"
              ry="7"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.5"
              strokeWidth="1.3"
            />
            {/* Stacked roti / grain layers */}
            <ellipse
              cx="32"
              cy="38"
              rx="15.5"
              ry="6"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.75"
              strokeWidth="1.3"
            />
            <ellipse
              cx="32"
              cy="32"
              rx="14"
              ry="5.5"
              fill={`url(#${silverId})`}
              fillOpacity="0.9"
            />
            <ellipse
              cx="32"
              cy="27.5"
              rx="11.5"
              ry="4.5"
              fill="#141418"
              stroke={`url(#${silverId})`}
              strokeWidth="1.3"
            />
            {/* Crimson char / garnish arc */}
            <path
              d="M24 27.5 Q32 24.5 40 27.5"
              stroke="#D41514"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="32" cy="21" r="1.6" fill="#D41514" />
          </g>
        )}

        {kind === 'drink' && (
          <g>
            {/* Shaker lid & straw */}
            <path
              d="M36 10 L33 21"
              stroke="#D41514"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <rect
              x="21"
              y="18"
              width="22"
              height="4.5"
              rx="2"
              fill={`url(#${silverId})`}
            />
            {/* Tumbler body */}
            <path
              d="M22.5 22.5 H41.5 L38.5 51 C38.3 52.7 36.9 54 35.2 54 H28.8 C27.1 54 25.7 52.7 25.5 51 L22.5 22.5 Z"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.75"
              strokeWidth="1.4"
            />
            {/* Liquid fill & crimson level line */}
            <path
              d="M24.4 33.5 H39.6 L37.8 49.5 C37.7 50.8 36.6 51.8 35.3 51.8 H28.7 C27.4 51.8 26.3 50.8 26.2 49.5 L24.4 33.5 Z"
              fill="#D41514"
              fillOpacity="0.28"
            />
            <line
              x1="24.5"
              y1="33.5"
              x2="39.5"
              y2="33.5"
              stroke="#D41514"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Metallic gauge ticks */}
            <line x1="27" y1="39" x2="31" y2="39" stroke="#CDCBCA" strokeOpacity="0.6" strokeWidth="1.2" />
            <line x1="27.5" y1="44" x2="32.5" y2="44" stroke="#CDCBCA" strokeOpacity="0.6" strokeWidth="1.2" />
          </g>
        )}

        {kind === 'protein' && (
          <g>
            {/* Dark slate platter */}
            <rect
              x="12"
              y="17"
              width="40"
              height="30"
              rx="9"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.55"
              strokeWidth="1.4"
            />
            {/* Seared protein fillet / cubes */}
            <path
              d="M19 36 C18 28 24 22 33 22 C41 22 46 27 45 35 C44 40 38 42 30 41 C24 40 20 39 19 36 Z"
              fill={`url(#${silverId})`}
              fillOpacity="0.92"
            />
            {/* Grill sear lines in obsidian & crimson */}
            <path
              d="M24 28 L29 36 M31 26 L36 36 M38 27 L42 34"
              stroke="#080808"
              strokeOpacity="0.65"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <circle cx="42" cy="23" r="2.6" fill="#D41514" />
            <path d="M18 43 H44" stroke="#D41514" strokeOpacity="0.7" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        )}

        {kind === 'plate' && (
          <g>
            {/* Metallic outer plate */}
            <circle
              cx="32"
              cy="32"
              r="20"
              fill={`url(#${darkMetalId})`}
              stroke={`url(#${silverId})`}
              strokeOpacity="0.7"
              strokeWidth="1.5"
            />
            {/* Inner macro plate segments */}
            <circle
              cx="32"
              cy="32"
              r="14"
              fill="#0E0E11"
              stroke="#CDCBCA"
              strokeOpacity="0.22"
              strokeWidth="1"
            />
            {/* Segmented macro dividers */}
            <line x1="32" y1="18" x2="32" y2="32" stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.2" />
            <line x1="32" y1="32" x2="44" y2="39" stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.2" />
            <line x1="32" y1="32" x2="20" y2="39" stroke="#CDCBCA" strokeOpacity="0.35" strokeWidth="1.2" />
            {/* Crimson protein sector arc */}
            <path
              d="M32 18 A14 14 0 0 1 44.1 39"
              stroke="#D41514"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Center crimson beacon */}
            <circle cx="32" cy="32" r="3" fill="#D41514" />
          </g>
        )}
      </svg>
    </div>
  );
};
