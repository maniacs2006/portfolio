import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Pause,
  Play,
  Scissors,
} from 'lucide-react';
import type { project } from '../data/projects';
import { BreakableTitle } from './breakable-title';
import HoverTeaserPreview from './hover-teaser-preview';
import CountUpNumber from './count-up-number';
import { getProjectSlug } from '../utils/seo';
import { useWatchlist } from '../context/watchlist-context';

interface FeaturedHeroShowcaseProps {
  allProjects: project[];
  featuredProject: project;
  totalRuntimeMinutes: number;
  metricsRowRef: React.RefObject<HTMLDivElement | null>;
  metricsInView: boolean;
  onPlayFilm: (proj: project) => void;
  onOpenTeaser: (proj: project) => void;
  onBrowseArchive: () => void;
  onActiveChange?: (proj: project) => void;
  suspendPreviews?: boolean;
}

const AUTO_ADVANCE_MS = 8500;

export default function FeaturedHeroShowcase({
  allProjects,
  featuredProject,
  totalRuntimeMinutes,
  metricsRowRef,
  metricsInView,
  onPlayFilm,
  onOpenTeaser,
  onBrowseArchive,
  onActiveChange,
  suspendPreviews = false,
}: FeaturedHeroShowcaseProps) {
  const watchlist = useWatchlist();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isFrameHovered, setIsFrameHovered] = useState(false);
  const [isSectionHovered, setIsSectionHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [thumbErrors, setThumbErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(media.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // Build curated spotlight reel (featured film first, then Director's Cuts / festival selections / newest)
  const showcaseFilms = useMemo(() => {
    const picked: project[] = [];
    const seen = new Set<string>();

    const pushUnique = (item?: project) => {
      if (!item || !item.youtubevideoid || seen.has(item.youtubevideoid)) return;
      seen.add(item.youtubevideoid);
      picked.push(item);
    };

    pushUnique(featuredProject);

    const priority = [...allProjects].sort((a, b) => {
      const scoreA =
        (a.featured ? 4 : 0) +
        (a.isDirectorsCut ? 2 : 0) +
        ((a.selections?.length || 0) > 0 ? 1 : 0);
      const scoreB =
        (b.featured ? 4 : 0) +
        (b.isDirectorsCut ? 2 : 0) +
        ((b.selections?.length || 0) > 0 ? 1 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.year - a.year || new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();
    });

    for (const item of priority) {
      if (picked.length >= 5) break;
      pushUnique(item);
    }

    return picked.length > 0 ? picked : [featuredProject];
  }, [allProjects, featuredProject]);

  const safeIndex = activeIndex < showcaseFilms.length ? activeIndex : 0;
  const activeFilm = showcaseFilms[safeIndex] || featuredProject;
  const activeTitle = activeFilm.title.split('|')[0].trim();
  const activeSlug = getProjectSlug(activeFilm);
  const isSaved = watchlist.has(activeSlug);
  const hasMultiple = showcaseFilms.length > 1;
  const shouldAutoAdvance =
    hasMultiple && !isPaused && !isSectionHovered && !reducedMotion && !suspendPreviews;

  useEffect(() => {
    onActiveChange?.(activeFilm);
  }, [activeFilm, onActiveChange]);

  const goToIndex = useCallback(
    (nextIndex: number) => {
      if (showcaseFilms.length === 0) return;
      const wrapped = (nextIndex + showcaseFilms.length) % showcaseFilms.length;
      setActiveIndex(wrapped);
      setIsFrameHovered(false);
    },
    [showcaseFilms.length]
  );

  useEffect(() => {
    if (!shouldAutoAdvance) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % showcaseFilms.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [shouldAutoAdvance, showcaseFilms.length]);

  const thumbFailed = Boolean(thumbErrors[activeFilm.youtubevideoid]);

  const handleThumbError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const target = e.currentTarget;
    if (target.src.includes('maxresdefault.jpg')) {
      target.src = `https://img.youtube.com/vi/${activeFilm.youtubevideoid}/hqdefault.jpg`;
    } else {
      setThumbErrors((prev) => ({ ...prev, [activeFilm.youtubevideoid]: true }));
    }
  };

  return (
    <section
      aria-label="Featured film showcase"
      onMouseEnter={() => setIsSectionHovered(true)}
      onMouseLeave={() => {
        setIsSectionHovered(false);
        setIsFrameHovered(false);
      }}
      className="py-10 md:py-14 border-b border-ink-faint space-y-8"
    >
      {/* Top Spotlight Header & Reel Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-ink-faint/70">
        <div className="flex flex-wrap items-center gap-2.5 font-mono text-[0.65rem] uppercase tracking-[0.16em] text-ink-dim tabular-nums">
          <span className="text-accent">
            {activeFilm.featured ? 'Featured Spotlight' : 'Showcase Reel'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {String(safeIndex + 1).padStart(2, '0')} /{' '}
            {String(showcaseFilms.length).padStart(2, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <span>{activeFilm.year}</span>
          {activeFilm.duration && (
            <>
              <span aria-hidden="true">·</span>
              <span>{activeFilm.duration}</span>
            </>
          )}
          {activeFilm.isDirectorsCut && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-accent">
                <Scissors size={10} aria-hidden="true" />
                <span>Director&apos;s Cut</span>
              </span>
            </>
          )}
        </div>

        {hasMultiple && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsPaused((prev) => !prev)}
              aria-pressed={isPaused}
              aria-label={isPaused ? 'Resume showcase rotation' : 'Pause showcase rotation'}
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
            >
              {isPaused ? (
                <Play size={12} aria-hidden="true" />
              ) : (
                <Pause size={12} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => goToIndex(safeIndex - 1)}
              aria-label="Previous featured film"
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goToIndex(safeIndex + 1)}
              aria-label="Next featured film"
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Main Split Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div
          key={`hero-copy-${activeFilm.youtubevideoid}`}
          className="lg:col-span-6 min-w-0 flex flex-col justify-between gap-6"
        >
          <div className="min-w-0">
            {activeFilm.selections && activeFilm.selections.length > 0 && (
              <p className="hero-fade-in hero-delay-1 font-mono text-[0.66rem] uppercase tracking-[0.14em] text-accent mb-3.5 truncate">
                {activeFilm.selections.slice(0, 2).join(' · ')}
              </p>
            )}
            <h1 className="hero-fade-in hero-delay-2 font-display text-[clamp(1.75rem,4.3vw,3.85rem)] leading-[0.94] tracking-[-0.04em] uppercase text-ink mb-5 break-words [overflow-wrap:anywhere] max-w-full [text-wrap:balance]">
              <BreakableTitle text={activeTitle} />
            </h1>
            <p className="hero-fade-in hero-delay-3 text-[1.03rem] text-ink-dim leading-relaxed max-w-[54ch] mb-4 line-clamp-4">
              {activeFilm.description}
            </p>
            {activeFilm.directorNote && (
              <p className="hero-fade-in hero-delay-3 text-sm text-ink/75 leading-relaxed max-w-[54ch] line-clamp-2">
                {activeFilm.directorNote}
              </p>
            )}
          </div>

          <div className="hero-fade-in hero-delay-4 flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onPlayFilm(activeFilm)}
              className="inline-flex items-center gap-2 min-h-[44px] font-mono bg-ink text-bg border border-ink px-6 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink transition-[colors,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play size={14} aria-hidden="true" />
              <span>Play Film</span>
            </button>
            <Link
              to={`/films/${activeSlug}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] font-mono text-ink border border-ink-faint px-4 py-3 text-xs uppercase tracking-[0.12em] hover:border-ink transition-colors whitespace-nowrap shrink-0"
            >
              <span>Full Page</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
            <button
              type="button"
              aria-pressed={isSaved}
              onClick={() => watchlist.toggle(activeSlug)}
              aria-label={
                isSaved ? `Remove ${activeTitle} from queue` : `Save ${activeTitle} to queue`
              }
              className={`inline-flex items-center gap-1.5 min-h-[44px] font-mono border px-4 py-3 text-xs uppercase tracking-[0.12em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSaved
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <Bookmark size={13} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={onBrowseArchive}
              className="inline-flex items-center gap-1.5 min-h-[44px] font-mono text-ink-dim hover:text-ink px-3 py-3 text-xs uppercase tracking-[0.12em] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Archive</span>
              <ArrowDown size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right Showcase Stage with Hover Video Teaser */}
        <div
          key={`hero-media-${activeFilm.youtubevideoid}`}
          className="lg:col-span-6 min-w-0 flex"
        >
          <div className="hero-media-frame hero-media-reveal w-full min-h-[260px] aspect-video lg:aspect-auto lg:h-full flex">
            <div
              role="button"
              tabIndex={0}
              onClick={() => onPlayFilm(activeFilm)}
              onMouseEnter={() => setIsFrameHovered(true)}
              onMouseLeave={() => setIsFrameHovered(false)}
              onFocus={() => setIsFrameHovered(true)}
              onBlur={() => setIsFrameHovered(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPlayFilm(activeFilm);
                }
              }}
              aria-label={`Play ${activeTitle} in viewer`}
              className="hero-media-card relative z-[1] w-full h-full bg-[#151518] focus-visible:outline-none overflow-hidden cursor-pointer group flex flex-col justify-end"
            >
              {!thumbFailed ? (
                <img
                  src={`https://img.youtube.com/vi/${activeFilm.youtubevideoid}/maxresdefault.jpg`}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  onError={handleThumbError}
                  alt={`${activeTitle} featured still`}
                  className="hero-media-img absolute inset-0 w-full h-full object-cover opacity-80"
                />
              ) : (
                <div className="hero-media-img absolute inset-0 bg-gradient-to-br from-[#1d1d22] to-[#111114]" />
              )}

              <HoverTeaserPreview
                previewId={`hero-showcase-${activeFilm.youtubevideoid}`}
                youtubeVideoId={activeFilm.youtubevideoid}
                title={activeTitle}
                active={isFrameHovered && !suspendPreviews}
                delayMs={420}
                labelPosition="top-right"
              />

              <div className="pointer-events-none absolute inset-0 z-[6] bg-gradient-to-t from-black/85 via-black/25 to-transparent transition-opacity duration-500 group-hover:opacity-90" />

              <div className="absolute inset-0 z-[7] flex items-center justify-center pointer-events-none">
                <div className="hero-play-ring w-[68px] h-[68px] border border-ink/70 rounded-full flex items-center justify-center bg-black/45 backdrop-blur-[4px]">
                  <Play size={22} className="text-ink ml-0.5" fill="currentColor" />
                </div>
              </div>

              <div className="hero-media-caption relative z-[8] p-4 sm:p-5 flex items-center justify-between gap-3 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink/90">
                <span className="truncate">{activeTitle}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsFrameHovered(false);
                      onOpenTeaser(activeFilm);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-label={`Open ${activeTitle} teaser trailer preview`}
                    className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 border border-ink/35 bg-black/60 backdrop-blur-[4px] font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink hover:border-accent hover:bg-accent hover:text-ink focus-visible:outline-none focus-visible:border-accent transition-colors duration-200 cursor-pointer whitespace-nowrap"
                  >
                    <Clapperboard size={11} aria-hidden="true" />
                    <span>Teaser</span>
                  </button>
                  <span className="tabular-nums text-ink-dim hidden sm:inline">
                    {activeFilm.duration || 'Short Film'}
                  </span>
                </div>
              </div>

              {/* Hairline auto-advance progress bar */}
              {hasMultiple && (
                <div
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] z-[9] bg-ink/15 overflow-hidden"
                >
                  <div
                    key={`${activeFilm.youtubevideoid}-${shouldAutoAdvance ? 'run' : 'pause'}`}
                    className={`h-full bg-accent origin-left ${
                      shouldAutoAdvance ? 'showcase-progress-run' : 'scale-x-0'
                    }`}
                    style={
                      shouldAutoAdvance
                        ? { animationDuration: `${AUTO_ADVANCE_MS}ms` }
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal Reel Selector Strip */}
      {hasMultiple && (
        <div
          role="tablist"
          aria-label="Select featured film"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
        >
          {showcaseFilms.map((film, idx) => {
            const label = film.title.split('|')[0].trim();
            const isSelected = idx === safeIndex;
            return (
              <button
                key={`spotlight-tab-${film.youtubevideoid}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => goToIndex(idx)}
                className={`showcase-tab group text-left p-2.5 border cursor-pointer min-w-0 flex flex-col gap-1.5 ${
                  isSelected
                    ? 'showcase-tab-active border-accent text-ink'
                    : 'bg-[#121215]/70 border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[0.58rem] uppercase tracking-[0.12em] tabular-nums">
                  <span className={isSelected ? 'text-accent' : 'text-ink-dim'}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-ink-dim">{film.year}</span>
                </div>
                <span className="font-display text-xs uppercase tracking-tight truncate block">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 4-Column Summary Metrics Row Below Hero Split */}
      <div
        ref={metricsRowRef}
        className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4 lg:gap-6 pt-8 mt-2 -mx-3 border-t border-ink-faint"
      >
        <div className="hero-metric-item hero-metric-delay-1 flex flex-col gap-1.5 px-3 py-3 border border-transparent">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            Archive Works
          </span>
          <span className="hero-metric-value font-display text-lg md:text-xl text-ink tabular-nums">
            <CountUpNumber
              value={allProjects.length}
              padStart={2}
              delayMs={260}
              durationMs={950}
              active={metricsInView}
            />{' '}
            Short Films
          </span>
        </div>
        <div className="hero-metric-item hero-metric-delay-2 flex flex-col gap-1.5 px-3 py-3 border border-transparent">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            Cumulative Runtime
          </span>
          <span className="hero-metric-value font-display text-lg md:text-xl text-ink tabular-nums">
            <CountUpNumber
              value={totalRuntimeMinutes}
              delayMs={360}
              durationMs={1250}
              active={metricsInView}
            />{' '}
            Minutes
          </span>
        </div>
        <div className="hero-metric-item hero-metric-delay-3 flex flex-col gap-1.5 px-3 py-3 border border-transparent">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            Production Artifacts
          </span>
          <span className="hero-metric-value font-display text-lg md:text-xl text-ink">
            Scripts · Boards · Cuts
          </span>
        </div>
        <div className="hero-metric-item hero-metric-delay-4 flex flex-col gap-1.5 px-3 py-3 border border-transparent">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            Active Slate
          </span>
          <span className="hero-metric-value font-display text-lg md:text-xl text-ink tabular-nums">
            2025 —{' '}
            <CountUpNumber
              value={new Date().getFullYear()}
              start={2025}
              delayMs={520}
              durationMs={850}
              active={metricsInView}
            />
          </span>
        </div>
      </div>
    </section>
  );
}
