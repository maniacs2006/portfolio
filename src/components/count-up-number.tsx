import { useEffect, useRef, useState } from 'react';

interface CountUpNumberProps {
  value: number;
  start?: number;
  durationMs?: number;
  delayMs?: number;
  padStart?: number;
  active: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function CountUpNumber({
  value,
  start = 0,
  durationMs = 1050,
  delayMs = 0,
  padStart = 0,
  active,
}: CountUpNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(() =>
    prefersReducedMotion() ? value : start
  );
  const currentRef = useRef<number>(prefersReducedMotion() ? value : start);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (!active) return;

    if (prefersReducedMotion()) {
      currentRef.current = value;
      setDisplayValue(value);
      hasAnimatedRef.current = true;
      return;
    }

    const from = hasAnimatedRef.current ? currentRef.current : start;
    const to = value;

    if (from === to) {
      hasAnimatedRef.current = true;
      setDisplayValue(to);
      return;
    }

    let rafId = 0;
    let startTime = 0;
    const delay = hasAnimatedRef.current ? 0 : delayMs;
    const duration = hasAnimatedRef.current ? Math.min(600, durationMs) : durationMs;

    const tick = (now: number) => {
      if (!startTime) startTime = now;
      const elapsed = now - startTime - delay;

      if (elapsed < 0) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const progress = Math.min(1, elapsed / duration);
      // Smooth ease-out quart for a cinematic deceleration into the final figure
      const eased = 1 - Math.pow(1 - progress, 4);
      const next = Math.round(from + (to - from) * eased);

      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = to;
        hasAnimatedRef.current = true;
        setDisplayValue(to);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, value, start, durationMs, delayMs]);

  const formatted = padStart > 0 ? String(displayValue).padStart(padStart, '0') : String(displayValue);

  return <>{formatted}</>;
}
