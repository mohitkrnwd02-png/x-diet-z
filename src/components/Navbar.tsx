import React, { useEffect, useRef, useState } from 'react';
import { Home, Sparkles, BarChart2, User, Camera } from 'lucide-react';
import { playPureDewPluck, triggerNavHaptic } from '../utils/navFeedback';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onOpenScan: () => void;
}

type TabId = 'home' | 'insights' | 'analytics' | 'profile';

interface NavTab {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TABS: NavTab[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'insights', label: 'AI Coach', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', icon: BarChart2 },
  { id: 'profile', label: 'Profile', icon: User },
];

export const Navbar: React.FC<NavbarProps> = ({ currentTab, setCurrentTab, onOpenScan }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    home: null,
    insights: null,
    analytics: null,
    profile: null,
  });

  // DOM refs for 60-120fps spring physics without React re-render jank
  const mainGooRef = useRef<HTMLDivElement | null>(null);
  const trailGooRef = useRef<HTMLDivElement | null>(null);
  const lensOverlayRef = useRef<HTMLDivElement | null>(null);
  const iconWrapRefs = useRef<Record<TabId, HTMLDivElement | null>>({
    home: null,
    insights: null,
    analytics: null,
    profile: null,
  });

  // Physics state refs
  const posRef = useRef<number>(0);
  const velRef = useRef<number>(0);
  const targetRef = useRef<number>(0);
  const trailPosRef = useRef<number>(0);
  const trailVelRef = useRef<number>(0);
  const initializedRef = useRef<boolean>(false);
  const dropletWidthRef = useRef<number>(68);

  // Pointer scrubbing refs
  const isPointerDownRef = useRef<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const startXRef = useRef<number>(0);
  const pointerDownActionRef = useRef<string | null>(null);
  const hoveredTabRef = useRef<TabId | null>(null);
  const currentTabRef = useRef<string>(currentTab);
  const [isScrubbing, setIsScrubbing] = useState(false);

  currentTabRef.current = currentTab;

  const getTabCenter = (tabId: TabId): { center: number; width: number } | null => {
    const track = trackRef.current;
    const btn = tabRefs.current[tabId];
    if (!track || !btn) return null;
    const trackRect = track.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (trackRect.width === 0) return null;
    return {
      center: btnRect.left - trackRect.left + btnRect.width / 2,
      width: Math.max(58, Math.min(76, btnRect.width - 4)),
    };
  };

  const findNearestTab = (localX: number): TabId => {
    let closest: TabId = 'home';
    let bestDist = Infinity;
    for (const tab of TABS) {
      const info = getTabCenter(tab.id);
      if (!info) continue;
      const dist = Math.abs(localX - info.center);
      if (dist < bestDist) {
        bestDist = dist;
        closest = tab.id;
      }
    }
    return closest;
  };

  // Update target whenever active tab changes (unless actively scrubbing)
  useEffect(() => {
    if (isDraggingRef.current) return;
    const activeId = (TABS.some((t) => t.id === currentTab) ? currentTab : 'home') as TabId;
    const info = getTabCenter(activeId);
    if (!info) return;

    dropletWidthRef.current = info.width;
    targetRef.current = info.center;
    if (!initializedRef.current) {
      posRef.current = info.center;
      trailPosRef.current = info.center;
      initializedRef.current = true;
    }
  }, [currentTab]);

  // Keep droplet aligned on resize
  useEffect(() => {
    const syncLayout = () => {
      if (isDraggingRef.current) return;
      const activeId = (TABS.some((t) => t.id === currentTabRef.current)
        ? currentTabRef.current
        : 'home') as TabId;
      const info = getTabCenter(activeId);
      if (!info) return;
      dropletWidthRef.current = info.width;
      targetRef.current = info.center;
      if (!initializedRef.current) {
        posRef.current = info.center;
        trailPosRef.current = info.center;
        initializedRef.current = true;
      }
    };

    syncLayout();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncLayout) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    window.addEventListener('resize', syncLayout);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncLayout);
    };
  }, []);

  // Main spring physics loop (requestAnimationFrame)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!initializedRef.current) {
        const activeId = (TABS.some((t) => t.id === currentTabRef.current)
          ? currentTabRef.current
          : 'home') as TabId;
        const info = getTabCenter(activeId);
        if (info) {
          dropletWidthRef.current = info.width;
          posRef.current = info.center;
          trailPosRef.current = info.center;
          targetRef.current = info.center;
          initializedRef.current = true;
        }
      }

      if (initializedRef.current) {
        if (prefersReducedMotion) {
          posRef.current = targetRef.current;
          velRef.current = 0;
          trailPosRef.current = targetRef.current;
          trailVelRef.current = 0;
        } else {
          // Primary droplet underdamped elastic spring
          const stiffness = isDraggingRef.current ? 460 : 320;
          const damping = isDraggingRef.current ? 28 : 20;
          const force = (targetRef.current - posRef.current) * stiffness;
          const accel = force - velRef.current * damping;
          velRef.current += accel * dt;
          posRef.current += velRef.current * dt;

          // Secondary trailing liquid droplet with softer spring so it stretches & bridges
          const trailStiffness = 185;
          const trailDamping = 21;
          const trailForce = (posRef.current - trailPosRef.current) * trailStiffness;
          const trailAccel = trailForce - trailVelRef.current * trailDamping;
          trailVelRef.current += trailAccel * dt;
          trailPosRef.current += trailVelRef.current * dt;
        }

        const width = dropletWidthRef.current;
        const speed = Math.abs(velRef.current);
        const lagDist = Math.abs(posRef.current - trailPosRef.current);
        const stretch = Math.min(0.42, speed * 0.00052 + lagDist * 0.0045);
        const scaleX = 1 + stretch;
        const scaleY = 1 - stretch * 0.34;

        const mainLeft = posRef.current - width / 2;
        if (mainGooRef.current) {
          mainGooRef.current.style.width = `${width}px`;
          mainGooRef.current.style.transform = `translate3d(${mainLeft.toFixed(2)}px, -50%, 0) scale(${scaleX.toFixed(
            3
          )}, ${scaleY.toFixed(3)})`;
        }
        if (lensOverlayRef.current) {
          lensOverlayRef.current.style.width = `${width}px`;
          lensOverlayRef.current.style.transform = `translate3d(${mainLeft.toFixed(2)}px, -50%, 0) scale(${scaleX.toFixed(
            3
          )}, ${scaleY.toFixed(3)})`;
        }

        if (trailGooRef.current) {
          const trailActivity = Math.min(1, lagDist / 22);
          const trailSize = 30;
          const trailLeft = trailPosRef.current - trailSize / 2;
          const trailScaleX = (0.35 + 0.75 * trailActivity) * (1 + Math.min(0.55, lagDist * 0.012));
          const trailScaleY = 0.35 + 0.55 * trailActivity;
          trailGooRef.current.style.opacity = trailActivity > 0.03 ? '1' : '0';
          trailGooRef.current.style.transform = `translate3d(${trailLeft.toFixed(
            2
          )}px, -50%, 0) scale(${trailScaleX.toFixed(3)}, ${trailScaleY.toFixed(3)})`;
        }

        // Proximity & hover illumination for inactive Chrome Silver tabs near the crimson lens
        for (const tab of TABS) {
          const wrap = iconWrapRefs.current[tab.id];
          const info = getTabCenter(tab.id);
          if (!wrap || !info) continue;
          const isActive = currentTabRef.current === tab.id;
          if (isActive) {
            wrap.style.opacity = '1';
          } else {
            const dist = Math.abs(posRef.current - info.center);
            const proximity = Math.max(0, 1 - dist / 90);
            const hoverBoost = hoveredTabRef.current === tab.id ? 0.95 : 0.65;
            const opacity = Math.max(hoverBoost, 0.65 + proximity * 0.32);
            wrap.style.opacity = opacity.toFixed(2);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const getLocalX = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    const minInfo = getTabCenter('home');
    const maxInfo = getTabCenter('profile');
    const minX = minInfo ? minInfo.center : 34;
    const maxX = maxInfo ? maxInfo.center : rect.width - 34;
    return Math.max(minX, Math.min(maxX, clientX - rect.left));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const targetEl = e.target as HTMLElement;
    const actionBtn = targetEl.closest('[data-nav-action]') as HTMLElement | null;

    isPointerDownRef.current = true;
    isDraggingRef.current = false;
    startXRef.current = e.clientX;
    pointerDownActionRef.current = actionBtn?.dataset.navAction || null;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback if synthetic event lacks pointerId
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;

    const dx = Math.abs(e.clientX - startXRef.current);
    if (!isDraggingRef.current && dx > 6) {
      isDraggingRef.current = true;
      setIsScrubbing(true);
    }

    if (isDraggingRef.current) {
      const localX = getLocalX(e.clientX);
      targetRef.current = localX;
      const nearest = findNearestTab(localX);
      if (nearest !== currentTabRef.current) {
        setCurrentTab(nearest);
      }
    }
  };

  const finishPointerInteraction = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const wasDragging = isDraggingRef.current;
    isDraggingRef.current = false;
    setIsScrubbing(false);

    if (wasDragging) {
      const activeId = (TABS.some((t) => t.id === currentTabRef.current)
        ? currentTabRef.current
        : 'home') as TabId;
      const info = getTabCenter(activeId);
      if (info) {
        dropletWidthRef.current = info.width;
        targetRef.current = info.center;
      }
      return;
    }

    if (!cancelled) {
      const action = pointerDownActionRef.current;
      if (action === 'scan') {
        void playPureDewPluck('camera');
        triggerNavHaptic('camera');
        onOpenScan();
      } else if (action && TABS.some((t) => t.id === action)) {
        if (action !== currentTabRef.current) {
          void playPureDewPluck('tab');
          triggerNavHaptic('tab');
        }
        setCurrentTab(action);
      }
    }
    pointerDownActionRef.current = null;
  };

  const renderTabButton = (tab: NavTab) => {
    const Icon = tab.icon;
    const isActive = currentTab === tab.id;
    return (
      <button
        key={tab.id}
        ref={(el) => {
          tabRefs.current[tab.id] = el;
        }}
        type="button"
        data-nav-action={tab.id}
        onPointerEnter={() => {
          hoveredTabRef.current = tab.id;
        }}
        onPointerLeave={() => {
          if (hoveredTabRef.current === tab.id) hoveredTabRef.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCurrentTab(tab.id);
          }
        }}
        aria-current={isActive ? 'page' : undefined}
        className="relative z-20 flex flex-col items-center justify-center h-full min-h-[44px] focus:outline-none select-none cursor-pointer"
      >
        <div
          ref={(el) => {
            iconWrapRefs.current[tab.id] = el;
          }}
          className={`flex flex-col items-center justify-center transition-transform duration-200 ${
            isActive ? 'text-white scale-105' : 'text-[#CDCBCA] hover:opacity-95'
          }`}
          style={{ opacity: isActive ? 1 : 0.65 }}
        >
          <Icon className="w-[21px] h-[21px] mb-0.5" />
          <span className={`text-[10.5px] leading-none tracking-tight ${isActive ? 'font-semibold' : 'font-medium'}`}>
            {tab.label}
          </span>
        </div>
      </button>
    );
  };

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 w-[92%] max-w-[420px] rounded-[32px] z-50"
      style={{
        backgroundColor: 'rgba(14, 14, 16, 0.58)',
        backdropFilter: 'blur(28px) saturate(210%)',
        WebkitBackdropFilter: 'blur(28px) saturate(210%)',
        boxShadow:
          '0 18px 42px rgba(0, 0, 0, 0.72), inset 0 1.5px 1px rgba(255, 255, 255, 0.45), inset 0 -1px 2px rgba(205, 203, 202, 0.18)',
      }}
    >
      {/* Inline SVG Gooey Liquid Filter */}
      <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="hyper-liquid-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Prismatic Chrome-to-Crimson Rim Sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[32px] p-[1px]"
        style={{
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.35), rgba(205, 203, 202, 0.08) 45%, rgba(212, 21, 20, 0.22))',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />

      {/* Interactive Scrubbing Dock Track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerInteraction(e, false)}
        onPointerCancel={(e) => finishPointerInteraction(e, true)}
        className={`relative grid grid-cols-5 items-center h-[68px] px-2 rounded-[32px] touch-none select-none ${
          isScrubbing ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {/* Layer 1: SVG-Filtered Gooey Liquid Bridge & Primary Crimson Droplet */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] z-10"
          style={{ filter: 'url(#hyper-liquid-goo)' }}
        >
          {/* Secondary trailing liquid droplet */}
          <div
            ref={trailGooRef}
            className="absolute top-1/2 left-0 w-[30px] h-[34px] rounded-full bg-[#D41514] will-change-transform"
            style={{ opacity: 0, transform: 'translate3d(0, -50%, 0)' }}
          />
          {/* Primary viscous crimson droplet */}
          <div
            ref={mainGooRef}
            className="absolute top-1/2 left-0 h-[50px] rounded-[24px] bg-[#D41514] will-change-transform"
            style={{ width: '68px', transform: 'translate3d(0, -50%, 0)' }}
          />
        </div>

        {/* Layer 2: Glossy Top Meniscus Highlight & Soft Crimson Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] z-10"
        >
          <div
            ref={lensOverlayRef}
            className="absolute top-1/2 left-0 h-[50px] rounded-[24px] will-change-transform"
            style={{
              width: '68px',
              transform: 'translate3d(0, -50%, 0)',
              background:
                'linear-gradient(180deg, rgba(255, 255, 255, 0.36) 0%, rgba(255, 255, 255, 0.08) 42%, rgba(0, 0, 0, 0.14) 100%)',
              boxShadow:
                '0 6px 20px rgba(212, 21, 20, 0.45), inset 0 1.5px 1px rgba(255, 255, 255, 0.52), inset 0 -1px 2px rgba(120, 10, 10, 0.45)',
            }}
          />
        </div>

        {/* Left Tabs */}
        {renderTabButton(TABS[0])}
        {renderTabButton(TABS[1])}

        {/* Center Optical Chrome-Silver Scan Trigger */}
        <div className="relative z-20 flex items-center justify-center h-full">
          <button
            type="button"
            data-nav-action="scan"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenScan();
              }
            }}
            className="w-12 h-12 rounded-full flex items-center justify-center text-[#CDCBCA] hover:text-white transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D41514]"
            style={{
              background: 'linear-gradient(180deg, rgba(44, 44, 48, 0.92) 0%, rgba(16, 16, 18, 0.95) 100%)',
              border: '1px solid rgba(205, 203, 202, 0.32)',
              boxShadow:
                '0 6px 18px rgba(0, 0, 0, 0.55), inset 0 1.5px 1px rgba(255, 255, 255, 0.4), inset 0 -1px 2px rgba(212, 21, 20, 0.25)',
            }}
            title="Scan Food with AI"
            aria-label="Scan Food with AI"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>

        {/* Right Tabs */}
        {renderTabButton(TABS[2])}
        {renderTabButton(TABS[3])}
      </div>
    </nav>
  );
};
