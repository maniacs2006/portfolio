import { useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  X,
} from 'lucide-react';
import type { BtsPhotoItem } from '../data/bts-gallery';

interface BtsGalleryProps {
  photos: BtsPhotoItem[];
}

export default function BtsGallery({ photos }: BtsGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const activePhoto = selectedIndex !== null ? photos[selectedIndex] ?? null : null;

  useEffect(() => {
    if (selectedIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev === null ? 0 : (prev + 1) % photos.length
        );
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev === null ? 0 : (prev - 1 + photos.length) % photos.length
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [selectedIndex, photos.length]);

  return (
    <section
      id="bts-gallery"
      aria-label="Behind-the-Scenes Photo Gallery"
      className={`py-14 border-b border-ink-faint print:py-6 print:border-neutral-300 print:break-inside-avoid ${
        photos.length === 0 ? 'print:hidden' : ''
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 print:mb-4">
        <div>
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3 print:text-neutral-600 print:mb-1">
            Stills &amp; Production Archive
          </span>
          <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance print:text-2xl print:text-black">
            Behind-the-Scenes Gallery
          </h3>
        </div>
        <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed print:text-neutral-600">
          {photos.length > 0
            ? 'High-resolution production stills available for press features, festival programs, and editorial use.'
            : 'Authentic on-set production stills are being curated and will be uploaded here.'}
        </p>
      </div>

      {photos.length === 0 ? (
        <div className="border border-dashed border-ink-faint bg-[#121215] px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-start gap-3">
            <Camera size={18} className="text-ink-dim shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink">
                Stills Archive Pending
              </p>
              <p className="text-xs sm:text-sm text-ink-dim mt-1 max-w-xl leading-relaxed">
                No behind-the-scenes photos are currently published. Real on-set stills will appear here and in the downloadable press kit once added.
              </p>
            </div>
          </div>
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim/75 whitespace-nowrap shrink-0">
            00 Stills
          </span>
        </div>
      ) : (
      /* 2-Column Cinematic Widescreen Grid */
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 print:grid-cols-2 print:gap-3">
        {photos.map((photo, idx) => (
          <figure
            key={photo.id}
            className="bg-[#151518] border border-ink-faint flex flex-col overflow-hidden group print:bg-white print:border-neutral-300 print:break-inside-avoid"
          >
            <button
              type="button"
              onClick={() => setSelectedIndex(idx)}
              className="relative aspect-video w-full overflow-hidden bg-[#0c0c0e] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent print:cursor-default"
              aria-label={`Inspect ${photo.title} in full resolution`}
            >
              <img
                src={photo.src}
                alt={`${photo.title} — ${photo.filmRef}`}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03] print:transform-none"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-80 group-hover:opacity-100 transition-opacity print:hidden" />
              <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0c0c0e]/85 border border-ink/25 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity print:hidden">
                <Maximize2 size={10} aria-hidden="true" />
                <span>View HD</span>
              </div>
              <div className="absolute bottom-3 left-3 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink/90 tabular-nums print:hidden">
                {String(idx + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')} · {photo.filmRef}
              </div>
            </button>

            <figcaption className="p-4 md:p-5 flex-1 flex flex-col justify-between gap-3 border-t border-ink-faint print:p-2.5 print:border-neutral-300">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 font-mono text-[0.62rem] uppercase tracking-[0.13em] text-ink-dim print:text-neutral-600">
                  <span className="inline-flex items-center gap-1.5 text-accent print:text-black">
                    <Camera size={11} aria-hidden="true" />
                    <span>{photo.phase}</span>
                  </span>
                  <span className="tabular-nums">{photo.year}</span>
                </div>
                <h4 className="font-display text-base md:text-lg uppercase tracking-tight text-ink print:text-black print:text-xs">
                  {photo.title}
                </h4>
                <p className="text-xs md:text-sm text-ink-dim leading-relaxed print:text-neutral-700 print:text-[0.65rem]">
                  {photo.caption}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-ink-faint/60 print:hidden">
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim truncate">
                  {photo.filmRef}
                </span>
                <a
                  href={photo.src}
                  download={photo.downloadName}
                  className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-accent transition-colors whitespace-nowrap shrink-0"
                >
                  <Download size={11} aria-hidden="true" />
                  <span>Save Still</span>
                </a>
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
      )}

      {/* High-Resolution Lightbox Modal */}
      {activePhoto && selectedIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activePhoto.title} full resolution viewer`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedIndex(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0c0c0e]/95 backdrop-blur-sm p-3 md:p-8 print:hidden"
        >
          <div className="w-full max-w-6xl bg-[#151518] border border-ink-faint shadow-2xl flex flex-col max-h-[94vh] overflow-hidden">
            {/* Lightbox Header */}
            <div className="px-4 py-3 border-b border-ink-faint bg-[#121215] flex items-center justify-between gap-3">
              <div className="min-w-0 flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em]">
                <span className="text-accent tabular-nums">
                  {String(selectedIndex + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
                </span>
                <span className="text-ink-dim" aria-hidden="true">·</span>
                <span className="text-ink truncate">{activePhoto.title}</span>
                <span className="text-ink-dim hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-ink-dim hidden sm:inline">{activePhoto.filmRef}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activePhoto.src}
                  download={activePhoto.downloadName}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap"
                >
                  <Download size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Download Still</span>
                </a>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(null)}
                  aria-label="Close photo viewer (Escape)"
                  className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-transparent text-ink-dim hover:text-ink hover:border-ink-faint transition-colors cursor-pointer"
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Full Resolution Image Stage */}
            <div className="flex-1 min-h-0 bg-black relative flex items-center justify-center overflow-hidden">
              <img
                src={activePhoto.src}
                alt={`${activePhoto.title} — ${activePhoto.filmRef}`}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto max-w-full object-contain"
              />

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIndex((selectedIndex - 1 + photos.length) % photos.length)
                    }
                    aria-label="Previous still"
                    className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-10 h-10 bg-[#0c0c0e]/85 border border-ink-faint text-ink hover:border-accent hover:text-accent transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex((selectedIndex + 1) % photos.length)}
                    aria-label="Next still"
                    className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-10 h-10 bg-[#0c0c0e]/85 border border-ink-faint text-ink hover:border-accent hover:text-accent transition-colors cursor-pointer"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {/* Caption Footer */}
            <div className="px-5 py-3.5 border-t border-ink-faint bg-[#121215] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-ink/90 leading-relaxed max-w-3xl">
                {activePhoto.caption}
              </p>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap shrink-0">
                ← / → Navigate · Esc Close
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
