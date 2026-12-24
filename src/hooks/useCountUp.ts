import { useEffect, useRef, useState } from 'react';

const DEFAULT_DURATION_MS = 400;

/**
 * Smoothly counts a displayed number from its previous value to `target`
 * over `durationMs` (ease-out cubic). Respects prefers-reduced-motion.
 */
export function useCountUp(target: number, durationMs = DEFAULT_DURATION_MS): number {
  const [displayValue, setDisplayValue] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || Math.abs(target - currentRef.current) < 0.01) {
      currentRef.current = target;
      setDisplayValue(target);
      return;
    }

    const startValue = currentRef.current;
    const delta = target - startValue;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress >= 1 ? target : startValue + delta * eased;
      currentRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [target, durationMs]);

  return displayValue;
}
