import { useState, useEffect, useRef } from 'react';

interface AmbientVisualizerProps {
  youtubeVideoId: string;
  playbackRatio?: number;
  isPlaying?: boolean;
  enabled?: boolean;
  variant?: 'backdrop' | 'frame';
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface AmbientPalette {
  dominant: RgbColor;
  left: RgbColor;
  right: RgbColor;
}

const SCENE_FRAMES = ['maxresdefault', '1', '2', '3'] as const;
type SceneFrameKey = (typeof SCENE_FRAMES)[number];

const DEFAULT_PALETTE: AmbientPalette = {
  dominant: { r: 196, g: 68, b: 28 },
  left: { r: 138, g: 48, b: 24 },
  right: { r: 62, g: 82, b: 120 },
};

function frameKeyForProgress(ratio: number): SceneFrameKey {
  if (!Number.isFinite(ratio) || ratio <= 0.16) return 'maxresdefault';
  if (ratio < 0.45) return '1';
  if (ratio < 0.74) return '2';
  return '3';
}

function boostVibrance(color: RgbColor): RgbColor {
  const avg = (color.r + color.g + color.b) / 3;
  const boost = 1.38;
  return {
    r: Math.min(255, Math.max(18, Math.round(avg + (color.r - avg) * boost))),
    g: Math.min(255, Math.max(18, Math.round(avg + (color.g - avg) * boost))),
    b: Math.min(255, Math.max(18, Math.round(avg + (color.b - avg) * boost))),
  };
}

function sampleDominantPalette(img: HTMLImageElement): AmbientPalette {
  const sampleW = 28;
  const sampleH = 16;
  const offscreen = document.createElement('canvas');
  offscreen.width = sampleW;
  offscreen.height = sampleH;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_PALETTE;

  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  let domR = 0;
  let domG = 0;
  let domB = 0;
  let domWeight = 0;

  let leftR = 0;
  let leftG = 0;
  let leftB = 0;
  let leftWeight = 0;

  let rightR = 0;
  let rightG = 0;
  let rightB = 0;
  let rightWeight = 0;

  // Ignore top/bottom cinema letterbox rows and count weighted chromatic pixels
  for (let y = 2; y < sampleH - 2; y += 1) {
    for (let x = 0; x < sampleW; x += 1) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (lum < 14 || lum > 246) continue;

      const saturation = max - min;
      const weight = 1 + (saturation / 255) * 4.5;

      domR += r * weight;
      domG += g * weight;
      domB += b * weight;
      domWeight += weight;

      if (x < sampleW / 2) {
        leftR += r * weight;
        leftG += g * weight;
        leftB += b * weight;
        leftWeight += weight;
      } else {
        rightR += r * weight;
        rightG += g * weight;
        rightB += b * weight;
        rightWeight += weight;
      }
    }
  }

  if (domWeight <= 0) return DEFAULT_PALETTE;

  const dominant = boostVibrance({
    r: domR / domWeight,
    g: domG / domWeight,
    b: domB / domWeight,
  });

  const left =
    leftWeight > 0
      ? boostVibrance({ r: leftR / leftWeight, g: leftG / leftWeight, b: leftB / leftWeight })
      : dominant;

  const right =
    rightWeight > 0
      ? boostVibrance({ r: rightR / rightWeight, g: rightG / rightWeight, b: rightB / rightWeight })
      : dominant;

  return { dominant, left, right };
}

function lerpColor(current: RgbColor, target: RgbColor, factor: number): RgbColor {
  return {
    r: current.r + (target.r - current.r) * factor,
    g: current.g + (target.g - current.g) * factor,
    b: current.b + (target.b - current.b) * factor,
  };
}

function rgbaString(color: RgbColor, alpha: number): string {
  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
}

export default function AmbientVisualizer({
  youtubeVideoId,
  playbackRatio = 0,
  isPlaying = false,
  enabled = true,
  variant = 'backdrop',
}: AmbientVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentPaletteRef = useRef<AmbientPalette>(DEFAULT_PALETTE);
  const targetPaletteRef = useRef<AmbientPalette>(DEFAULT_PALETTE);
  const [driftStep, setDriftStep] = useState(0);

  useEffect(() => {
    setDriftStep(0);
    targetPaletteRef.current = DEFAULT_PALETTE;
  }, [youtubeVideoId]);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== 'undefined') {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
    }

    const intervalMs = isPlaying ? 5500 : 10000;
    const timer = window.setInterval(() => {
      setDriftStep((prev) => (prev + 1) % SCENE_FRAMES.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [enabled, isPlaying]);

  const activeFrameKey: SceneFrameKey =
    playbackRatio > 0.02 ? frameKeyForProgress(playbackRatio) : SCENE_FRAMES[driftStep];

  // Sample dominant frame colors cleanly via same-origin proxy
  useEffect(() => {
    if (!enabled || !youtubeVideoId) return;
    let cancelled = false;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        targetPaletteRef.current = sampleDominantPalette(img);
      } catch {
        targetPaletteRef.current = DEFAULT_PALETTE;
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        targetPaletteRef.current = DEFAULT_PALETTE;
      }
    };
    img.src = `/api/youtube-frame?videoId=${encodeURIComponent(youtubeVideoId)}&frame=${encodeURIComponent(activeFrameKey)}`;

    return () => {
      cancelled = true;
    };
  }, [enabled, youtubeVideoId, activeFrameKey]);

  // Smooth real-time canvas rendering loop interpolating toward dominant video frame colors
  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let startTime = performance.now();

    const drawFrame = (now: number) => {
      const width = canvas.width;
      const height = canvas.height;
      const t = (now - startTime) * 0.001;

      const lerpSpeed = reducedMotion ? 1 : 0.045;
      const cur = currentPaletteRef.current;
      const tgt = targetPaletteRef.current;
      const nextPalette: AmbientPalette = {
        dominant: lerpColor(cur.dominant, tgt.dominant, lerpSpeed),
        left: lerpColor(cur.left, tgt.left, lerpSpeed),
        right: lerpColor(cur.right, tgt.right, lerpSpeed),
      };
      currentPaletteRef.current = nextPalette;

      ctx.clearRect(0, 0, width, height);

      const driftX = reducedMotion ? 0 : Math.sin(t * 0.45) * width * 0.06;
      const driftY = reducedMotion ? 0 : Math.cos(t * 0.35) * height * 0.06;
      const intensity = isPlaying ? 1 : 0.68;

      // Primary dominant frame color bloom
      const centerGrad = ctx.createRadialGradient(
        width * 0.5 + driftX,
        height * 0.5 + driftY,
        width * 0.04,
        width * 0.5,
        height * 0.5,
        width * 0.68
      );
      centerGrad.addColorStop(0, rgbaString(nextPalette.dominant, 0.72 * intensity));
      centerGrad.addColorStop(0.55, rgbaString(nextPalette.dominant, 0.34 * intensity));
      centerGrad.addColorStop(1, 'rgba(12, 12, 14, 0)');
      ctx.fillStyle = centerGrad;
      ctx.fillRect(0, 0, width, height);

      // Left edge dominant frame glow
      const leftGrad = ctx.createRadialGradient(
        width * 0.14 - driftX * 0.6,
        height * 0.45 + driftY,
        width * 0.02,
        width * 0.16,
        height * 0.5,
        width * 0.52
      );
      leftGrad.addColorStop(0, rgbaString(nextPalette.left, 0.65 * intensity));
      leftGrad.addColorStop(0.6, rgbaString(nextPalette.left, 0.22 * intensity));
      leftGrad.addColorStop(1, 'rgba(12, 12, 14, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, width, height);

      // Right edge dominant frame glow
      const rightGrad = ctx.createRadialGradient(
        width * 0.86 + driftX * 0.6,
        height * 0.55 - driftY,
        width * 0.02,
        width * 0.84,
        height * 0.5,
        width * 0.52
      );
      rightGrad.addColorStop(0, rgbaString(nextPalette.right, 0.65 * intensity));
      rightGrad.addColorStop(0.6, rgbaString(nextPalette.right, 0.22 * intensity));
      rightGrad.addColorStop(1, 'rgba(12, 12, 14, 0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(0, 0, width, height);

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, isPlaying, youtubeVideoId]);

  if (!enabled || !youtubeVideoId) return null;

  if (variant === 'frame') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <canvas
          ref={canvasRef}
          width={240}
          height={136}
          className={`w-full h-full object-cover blur-[44px] sm:blur-[58px] saturate-[1.35] transition-opacity duration-700 ${
            isPlaying ? 'opacity-65' : 'opacity-42'
          }`}
        />
        <div className="absolute inset-0 bg-[#050507]/35" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        width={320}
        height={180}
        className={`w-full h-full object-cover blur-[88px] sm:blur-[110px] saturate-[1.35] transition-opacity duration-700 ${
          isPlaying ? 'opacity-55' : 'opacity-36'
        }`}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_25%,rgba(12,12,14,0.82)_82%,#0c0c0e_100%)]" />
    </div>
  );
}
