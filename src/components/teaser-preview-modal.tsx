import { useEffect, useRef } from 'react';
import { Clapperboard, Maximize2, X } from 'lucide-react';
import type { project } from '../data/projects';
import { BreakableTitle } from './breakable-title';

interface TeaserPreviewModalProps {
  item: project;
  onClose: () => void;
  onOpenFullCut: () => void;
}

export default function TeaserPreviewModal({
  item,
  onClose,
  onOpenFullCut,
}: TeaserPreviewModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const shortTitle = item.title.split('|')[0].trim();

  useEffect(() => {
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    item.youtubevideoid
  )}?autoplay=1&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${shortTitle} teaser trailer preview`}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-black/82 backdrop-blur-[6px]"
      onClick={onClose}
    >
      <div
        className="teaser-modal-panel relative w-full max-w-3xl bg-[#101013] border border-ink-faint shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Crisp top accent hairline */}
        <div
          className="h-[2px] w-full bg-gradient-to-r from-accent via-accent/60 to-transparent"
          aria-hidden="true"
        />

        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-ink-faint flex items-center justify-between gap-4 bg-[#141418]">
          <div className="min-w-0 flex items-center gap-2.5">
            <Clapperboard size={14} className="text-accent shrink-0" aria-hidden="true" />
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent whitespace-nowrap shrink-0">
              Teaser Preview · {item.year}
            </span>
            <span className="hidden sm:inline text-ink-faint">·</span>
            <h2 className="hidden sm:block font-display text-sm uppercase tracking-tight text-ink truncate">
              <BreakableTitle text={shortTitle} />
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close teaser preview"
            className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer shrink-0"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        {/* 16:9 Inline Trailer Player */}
        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={embedUrl}
            title={`${shortTitle} teaser trailer`}
            className="absolute inset-0 w-full h-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>

        {/* Footer Metadata & Full Cut Handoff */}
        <div className="px-5 py-4 border-t border-ink-faint bg-[#141418] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
              <span className="text-ink">{shortTitle}</span>
              <span>·</span>
              <span>{item.duration || 'Short Film'}</span>
              {item.aspectRatio && (
                <>
                  <span>·</span>
                  <span>{item.aspectRatio}</span>
                </>
              )}
              <span>·</span>
              <span>Muted Autoplay</span>
            </div>
            <p className="text-xs text-ink-dim line-clamp-1 max-w-lg">
              {item.description}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenFullCut}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <Maximize2 size={12} aria-hidden="true" />
              <span>Open Full Cut</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3.5 py-2 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
