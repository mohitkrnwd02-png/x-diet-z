import { useEffect } from 'react';

const ACTIVE_CARD_CLASS = 'hydraulic-t1-active';
const ACTIVE_T2_CLASS = 'hydraulic-t2-active';
const ACTIVE_T3_CLASS = 'hydraulic-t3-active';

const ACTIVE_PILL_CLASS = 'hydraulic-pill-t1-active';
const ACTIVE_PILL_T2_CLASS = 'hydraulic-pill-t2-active';
const ACTIVE_PILL_T3_CLASS = 'hydraulic-pill-t3-active';

const ALL_ACTIVE_CLASSES = [
  ACTIVE_CARD_CLASS,
  ACTIVE_T2_CLASS,
  ACTIVE_T3_CLASS,
  ACTIVE_PILL_CLASS,
  ACTIVE_PILL_T2_CLASS,
  ACTIVE_PILL_T3_CLASS,
];

const cleanupTimers = new WeakMap<HTMLElement, number>();
const animatedChildrenMap = new WeakMap<HTMLElement, Element[]>();

function isActionableButton(el: HTMLElement): boolean {
  if (el.tagName !== 'BUTTON') return false;
  if (el.dataset.cascadePassthrough === 'true') return false;
  if (el.classList.contains('cascade-card') && !el.classList.contains('cascade-pill')) return false;
  return true;
}

function getOwningHost(node: Element): HTMLElement | null {
  let curr: HTMLElement | null = node instanceof HTMLElement ? node : node.parentElement;
  while (curr) {
    if (curr.tagName === 'NAV') return null;
    if (curr.dataset.cascadeDisabled === 'true') return null;
    if (curr.classList.contains('cascade-pill')) return curr;
    if (isActionableButton(curr)) return curr;
    if (curr.classList.contains('cascade-card')) return curr;
    curr = curr.parentElement;
  }
  return null;
}

function resolveHydraulicHost(target: HTMLElement): { host: HTMLElement; mode: 'card' | 'pill' } | null {
  // Strict Navigation Lock: never animate or intercept anything inside the bottom navigation bar
  if (target.closest('nav')) {
    return null;
  }

  // Do not jump text/number/date inputs or selects while user focuses to type
  if (target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, select, option')) {
    return null;
  }

  const host = getOwningHost(target);
  if (!host) return null;

  if (host.hasAttribute('disabled') || host.getAttribute('aria-disabled') === 'true') {
    return null;
  }

  const isPill =
    host.classList.contains('cascade-pill') ||
    (host.tagName === 'BUTTON' && !host.classList.contains('cascade-card'));

  return {
    host,
    mode: isPill ? 'pill' : 'card',
  };
}

function collectOwnedTierElements(host: HTMLElement, mode: 'card' | 'pill') {
  const tier2: Element[] = [];
  const tier3: Element[] = [];

  if (mode === 'pill') {
    const candidates = host.querySelectorAll('.cascade-t2, .cascade-t3, svg, span');
    candidates.forEach((node) => {
      const owner = getOwningHost(node);
      if (owner !== host) return;

      if (node.classList.contains('cascade-t3') || node.tagName.toLowerCase() === 'svg') {
        tier3.push(node);
      } else if (
        node.classList.contains('cascade-t2') ||
        (node.tagName === 'SPAN' && !node.classList.contains('tabular-nums'))
      ) {
        tier2.push(node);
      } else if (node.tagName === 'SPAN' && node.classList.contains('tabular-nums')) {
        tier3.push(node);
      }
    });
    return { tier2, tier3 };
  }

  const candidates = host.querySelectorAll(
    '.cascade-t2, .cascade-t3, h1, h2, h3, h4, h5, p, .glass-tube, svg, [data-cascade="metric"], [data-cascade="badge"]'
  );

  candidates.forEach((node) => {
    // Skip full-size chart canvases (e.g. calorie ring or sparkline SVG) from popping like foreground icons
    if (node instanceof SVGSVGElement && node.viewBox?.baseVal && node.viewBox.baseVal.width >= 100) {
      return;
    }

    const owner = getOwningHost(node);
    const effectiveOwner =
      owner && owner !== host && owner.dataset.cascadePassthrough === 'true' ? host : owner;
    if (effectiveOwner !== host) return;

    // Avoid double-animating an SVG whose parent badge wrapper already carries .cascade-t3
    if (node.tagName.toLowerCase() === 'svg' && node.parentElement?.closest('.cascade-t3')) {
      return;
    }

    const datasetCascade = node instanceof HTMLElement ? node.dataset.cascade : undefined;

    if (
      node.classList.contains('cascade-t3') ||
      node.tagName.toLowerCase() === 'svg' ||
      datasetCascade === 'metric' ||
      datasetCascade === 'badge'
    ) {
      tier3.push(node);
    } else {
      tier2.push(node);
    }
  });

  return { tier2, tier3 };
}

function clearHydraulicCushion(host: HTMLElement) {
  const existingTimer = cleanupTimers.get(host);
  if (existingTimer) {
    window.clearTimeout(existingTimer);
    cleanupTimers.delete(host);
  }

  host.classList.remove(...ALL_ACTIVE_CLASSES);
  const prevChildren = animatedChildrenMap.get(host);
  if (prevChildren) {
    prevChildren.forEach((child) => child.classList.remove(...ALL_ACTIVE_CLASSES));
    animatedChildrenMap.delete(host);
  }
}

export function triggerDepthCascade(target: HTMLElement | null) {
  if (!target) return;
  const resolved = resolveHydraulicHost(target);
  if (!resolved) return;

  const { host, mode } = resolved;

  // Respect prefers-reduced-motion: skip vertical hydraulic translations cleanly
  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  // Subtle micro-haptic pulse on supported touch devices
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(10);
    } catch {
      // Ignore vibration blocks
    }
  }

  clearHydraulicCushion(host);

  const { tier2, tier3 } = collectOwnedTierElements(host, mode);
  const allChildren = [...tier2, ...tier3];

  // Force synchronous reflow so rapid consecutive taps re-trigger smoothly every time
  void host.offsetWidth;

  if (mode === 'pill') {
    host.classList.add(ACTIVE_PILL_CLASS);
    tier2.forEach((el) => el.classList.add(ACTIVE_PILL_T2_CLASS));
    tier3.forEach((el) => el.classList.add(ACTIVE_PILL_T3_CLASS));
  } else {
    host.classList.add(ACTIVE_CARD_CLASS);
    tier2.forEach((el) => el.classList.add(ACTIVE_T2_CLASS));
    tier3.forEach((el) => el.classList.add(ACTIVE_T3_CLASS));
  }

  animatedChildrenMap.set(host, allChildren);

  const durationMs = mode === 'pill' ? 600 : 680;
  const timer = window.setTimeout(() => {
    clearHydraulicCushion(host);
  }, durationMs);
  cleanupTimers.set(host, timer);
}

/**
 * Attaches global pointerdown + keyboard click listeners for the Hydraulic Glass Cushion
 * 3-tier waterfall animation across content screens and modals while strictly ignoring <nav>.
 */
export function useGlobalDepthCascade() {
  useEffect(() => {
    let lastPointerStamp = 0;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('nav')) return;
      lastPointerStamp = performance.now();
      triggerDepthCascade(target);
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('nav')) return;
      // Avoid double-trigger right after pointerdown; allow keyboard (Enter/Space) & synthetic clicks
      if (e.detail === 0 || performance.now() - lastPointerStamp > 450) {
        triggerDepthCascade(target);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
    document.addEventListener('click', handleClick, { passive: true, capture: true });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      document.removeEventListener('click', handleClick, { capture: true });
    };
  }, []);
}
