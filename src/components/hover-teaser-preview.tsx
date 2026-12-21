import { useEffect, useState } from 'react';
import { VolumeX } from 'lucide-react';

/**
 * Coordinates hover previews across the whole page so only one muted YouTube
 * preview stream is mounted at any moment.
 */
const activePreviewListeners = new Set<(activeId: string | null) => void>();
let currentActivePreviewId: string | null = null;

function setGlobalActivePreview(id: string | null) {
  if (currentActivePreviewId === id) return;
  currentActivePreviewId = id;
  for (const listener of activePreviewListeners) {
    listener(id);
  }
}

export function clearAllHoverPreviews() {
  setGlobalActivePreview(null);
}

interface HoverTeaserPreviewProps {
  /** Unique ID per card/frame instance so only one preview plays at a time. */
  previewId: string;
  /** YouTube video ID to stream muted on hover. */
  youtubeVideoId: string;
  /** Accessible title for the embedded preview iframe. */
  title: string;
  /** Controlled hover/focus state from the parent card/frame. */
  active: boolean;
  /** Hover intent delay in milliseconds before loading the iframe. */
  delayMs?: number;
  /** Optional start offset in seconds to skip opening slates. */
  startSeconds?: number;
  /** Hide the subtle muted preview caption when rendered in tight frames. */
  hideLabel?: boolean;
  /** Placement of the subtle caption label. */
  labelPosition?: 'top-right' | 'bottom-right' | 'top-left';
}

export default function HoverTeaserPreview({
  previewId,
  youtubeVideoId,
  title,
  active,
  delayMs = 460,
  startSeconds = 8,
  hideLabel = false,
  labelPosition = 'top-right',
}: HoverTeaserPreviewProps) {
  const [canPreview, setCanPreview] = useState(false);
  const [shouldMount, setShouldMount] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setCanPreview(hoverQuery.matches && !motionQuery.matches);
    sync();
    hoverQuery.addEventListener('change', sync);
    motionQuery.addEventListener('change', sync);
    return () => {
      hoverQuery.removeEventListener('change', sync);
      motionQuery.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    const onGlobalChange = (nextActiveId: string | null) => {
      if (nextActiveId !== previewId) {
        setShouldMount(false);
        setIsLoaded(false);
      }
    };
    activePreviewListeners.add(onGlobalChange);
    return () => {
      activePreviewListeners.delete(onGlobalChange);
      if (currentActivePreviewId === previewId) {
        setGlobalActivePreview(null);
      }
    };
  }, [previewId]);

  useEffect(() => {
    if (!active || !canPreview || !youtubeVideoId) {
      setShouldMount(false);
      setIsLoaded(false);
      if (currentActivePreviewId === previewId) {
        setGlobalActivePreview(null);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      setGlobalActivePreview(previewId);
      setShouldMount(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [active, canPreview, youtubeVideoId, previewId, delayMs]);

  if (!shouldMount || !youtubeVideoId) return null;

  const safeId = encodeURIComponent(youtubeVideoId);
  const embedSrc = `https://www.youtube-nocookie.com/embed/${safeId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${safeId}&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3&disablekb=1&start=${Math.max(0, Math.floor(startSeconds))}`;

  const positionClasses =
    labelPosition === 'bottom-right'
      ? 'bottom-3 right-3'
      : labelPosition === 'top-left'
        ? 'top-3 left-3'
        : 'top-3 right-3';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-[5] overflow-hidden bg-black transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isLoaded ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <iframe
        src={embedSrc}
        title={`${title} muted hover teaser`}
        allow="autoplay; encrypted-media; picture-in-picture"
        tabIndex={-1}
        loading="eager"
        onLoad={() => setIsLoaded(true)}
        className="w-[116%] h-[116%] -ml-[8%] -mt-[8%] border-0 pointer-events-none object-cover"
      />
      {!hideLabel && (
        <span
          className={`absolute ${positionClasses} inline-flex items-center gap-1.5 px-2 py-0.5 bg-black/75 backdrop-blur-[3px] font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink/90`}
        >
          <VolumeX size={10} className="text-accent shrink-0" aria-hidden="true" />
          <span>Preview</span>
        </span>
      )}
    </div>
  );
}
