import { useState, useRef, useEffect, MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { extractdriveid } from '../utils/helpers';
import { getProjectSlug } from '../utils/seo';
import { copyFilmShareLink, isPersonCredit, slugifyPersonName } from '../utils/crew';
import { useWatchlist } from '../context/watchlist-context';
import { project } from '../data/projects';
import {
  Bookmark,
  Clock,
  FileText,
  Layers,
  Maximize2,
  Eye,
  ArrowUpRight,
  Scissors,
  Link2,
  Check,
} from 'lucide-react';
import ProjectLightbox, { LightboxTab } from './project-lightbox';
import { BreakableTitle } from './breakable-title';
import CommentaryWaveformPreview from './commentary-waveform-preview';
import HoverTeaserPreview from './hover-teaser-preview';

export function getProjectAnchorId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export default function Projectcard({
  data,
  index = 0,
  isActive = false,
  allProjects,
}: {
  data: project;
  index?: number;
  isActive?: boolean;
  allProjects?: project[];
}) {
  const [lightboxTab, setLightboxTab] = useState<LightboxTab | null>(null);
  const [openCommentaryOnLaunch, setOpenCommentaryOnLaunch] = useState(false);
  const [inlineLoaded, setInlineLoaded] = useState<{ script: boolean; storyboard: boolean }>({
    script: false,
    storyboard: false,
  });
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [thumbError, setThumbError] = useState(false);
  const [tilt, setTilt] = useState<{ rotateX: number; rotateY: number; active: boolean }>({
    rotateX: 0,
    rotateY: 0,
    active: false,
  });
  const [reducedMotion, setReducedMotion] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isVideoHovered, setIsVideoHovered] = useState(false);
  const [isWatchActionHovered, setIsWatchActionHovered] = useState(false);
  const watchlist = useWatchlist();
  const filmSlug = getProjectSlug(data);
  const isSaved = watchlist.has(filmSlug);

  const handleCopyLink = async () => {
    const ok = await copyFilmShareLink(data);
    if (!ok) return;
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  useEffect(() => {
    setThumbError(false);
    setInlineLoaded({ script: false, storyboard: false });
  }, [data.youtubevideoid, data.title]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(media.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const handleCardMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const normX = (e.clientX - rect.left) / rect.width - 0.5;
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rotateX: Number((-normY * 2.4).toFixed(2)),
      rotateY: Number((normX * 2.4).toFixed(2)),
      active: true,
    });
  };

  const handleCardMouseLeave = () => {
    setTilt({ rotateX: 0, rotateY: 0, active: false });
  };

  useEffect(() => {
    if (reducedMotion) {
      setIsVisible(true);
      return;
    }

    const node = sectionRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.unobserve(node);
        }
      },
      {
        root: null,
        rootMargin: '60px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(node);

    return () => {
      observer.unobserve(node);
    };
  }, [reducedMotion]);

  const scriptid = data.scriptpdfurl ? extractdriveid(data.scriptpdfurl) : null;
  const storyboardid = data.storyboardpdfurl ? extractdriveid(data.storyboardpdfurl) : null;
  const hasScript = Boolean(scriptid);
  const hasStoryboard = Boolean(storyboardid);
  const hasDirectorCommentary = Boolean(
    data.isDirectorsCut || (data.commentaryAudioUrl || '').trim()
  );
  const panelCount = 1 + (hasScript ? 1 : 0) + (hasStoryboard ? 1 : 0);

  const calcProgress = () => {
    const len = data.description.length;
    return Math.min(100, Math.max(15, Math.floor((len / 120) * 100)));
  };
  const progressPercent = calcProgress();
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  const formattedDateAdded = (() => {
    const parsed = new Date(`${data.dateAdded}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return data.dateAdded;
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const watchTime = data.duration || `${Math.max(4, Math.round(data.description.length / 8))} min`;
  const shortTitle = data.title.split('|')[0].trim();

  const gridClass =
    panelCount === 3
      ? 'grid grid-cols-1 lg:grid-cols-3 gap-6 h-auto lg:h-[430px]'
      : panelCount === 2
        ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 h-auto lg:h-[440px]'
        : 'grid grid-cols-1 gap-6';

  const videoPanelNumber = `0${panelCount}`;
  const storyboardPanelNumber = hasScript ? '02' : '01';

  const entranceDelayMs = reducedMotion ? 0 : Math.min(index, 5) * 60;
  const staggerClass = `film-stagger-${Math.min(index, 11)}`;
  const watchGlowActive = isWatchActionHovered || isVideoHovered;

  return (
    <>
      <section
        ref={sectionRef}
        id={getProjectAnchorId(data.title)}
        data-watch-glow={watchGlowActive ? 'true' : 'false'}
        className={`project-editorial-watch-section min-h-[75vh] snap-start flex flex-col justify-center py-14 md:py-16 border-b ${
          isActive ? 'border-accent/70' : 'border-ink-faint'
        } ${
          isVisible
            ? `film-editorial-enter ${staggerClass}`
            : 'opacity-0 translate-y-5 scale-[0.978]'
        }`}
      >
        <div
          onMouseMove={handleCardMouseMove}
          onMouseLeave={handleCardMouseLeave}
          style={
            reducedMotion
              ? undefined
              : {
                  transform: tilt.active
                    ? `perspective(1200px) rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) scale(1.012)`
                    : 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale(1)',
                  transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                }
          }
          className="w-full transition-transform duration-300 will-change-transform"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-8 gap-6">
            <div className="flex-1 min-w-0 pr-0 lg:pr-8">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <span className="font-mono text-[0.9rem] text-accent tabular-nums">
                  Release / {data.year}
                </span>
                <span className="font-mono text-xs text-ink-dim" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-xs text-ink-dim tabular-nums">
                  Added {formattedDateAdded}
                </span>
                <span className="font-mono text-xs text-ink-dim" aria-hidden="true">
                  ·
                </span>
                <span
                  className="font-mono text-xs text-ink-dim tabular-nums inline-flex items-center gap-1.5"
                  title="Estimated Watch Time"
                >
                  <Clock size={12} className="text-ink-dim shrink-0" aria-hidden="true" />
                  <span>Watch Time ~{watchTime}</span>
                </span>
                {data.source === 'youtube-sync' && (
                  <>
                    <span className="font-mono text-xs text-ink-dim" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-xs text-ink-dim">YouTube Release</span>
                  </>
                )}
                {data.isDirectorsCut && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-accent/15 border border-accent text-accent font-mono text-[0.65rem] uppercase tracking-[0.14em] whitespace-nowrap shrink-0"
                    title="Director's Cut Edition"
                  >
                    <Scissors size={11} className="shrink-0" aria-hidden="true" />
                    <span>Director&apos;s Cut</span>
                  </span>
                )}
                {isActive && (
                  <>
                    <span className="font-mono text-xs text-ink-dim" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent">
                      Selected · Enter to Watch
                    </span>
                  </>
                )}
                <div className="relative flex items-center justify-center" title="Project Scope Indicator">
                  <svg width="20" height="20" className="transform -rotate-90">
                    <circle
                      cx="10"
                      cy="10"
                      r={radius}
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="text-ink-faint"
                    />
                    <circle
                      cx="10"
                      cy="10"
                      r={radius}
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="text-accent transition-all duration-1000 ease-out"
                      strokeDasharray={circumference}
                      strokeDashoffset={isVisible ? strokeDashoffset : circumference}
                    />
                  </svg>
                  <span className="absolute text-[0.45rem] font-mono text-ink-dim opacity-70">
                    {progressPercent}
                  </span>
                </div>
              </div>

              <h2
                className="font-display text-[clamp(1.35rem,3.4vw,3.25rem)] leading-[0.95] tracking-[-0.04em] mb-4 group cursor-pointer break-words [overflow-wrap:anywhere] block w-full max-w-full relative"
                onClick={() => setLightboxTab('video')}
              >
                <span className="relative z-10 transition-colors duration-300 group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-accent group-hover:to-ink">
                  {data.title.split('|').map((part, partIndex) =>
                    partIndex === 0 ? (
                      <span key={partIndex} className="uppercase">
                        <BreakableTitle text={part} />
                      </span>
                    ) : (
                      <span key={partIndex} className="lowercase">
                        |<BreakableTitle text={part} />
                      </span>
                    )
                  )}
                </span>
              </h2>

              <p className="max-w-[580px] text-[1.05rem] text-ink-dim leading-relaxed">
                {data.description}
              </p>

              {data.directorNote && (
                <p className="max-w-[580px] text-sm text-ink/75 leading-relaxed mt-3">
                  <span className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink-dim mr-2">
                    Director&apos;s Note ·
                  </span>
                  {data.directorNote}
                </p>
              )}
            </div>

            <div className="pb-1 shrink-0 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onMouseEnter={() => setIsWatchActionHovered(true)}
                onMouseLeave={() => setIsWatchActionHovered(false)}
                onFocus={() => setIsWatchActionHovered(true)}
                onBlur={() => setIsWatchActionHovered(false)}
                onClick={() => {
                  setIsWatchActionHovered(false);
                  setLightboxTab('video');
                }}
                className="min-h-[42px] font-mono bg-ink text-bg border border-ink py-2.5 px-5 text-[0.7rem] uppercase tracking-[0.1em] hover:bg-accent hover:border-accent hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Watch Final Cut
              </button>
              <button
                type="button"
                onClick={() => setLightboxTab('details')}
                className="min-h-[42px] font-mono text-ink border border-ink-faint py-2.5 px-5 text-[0.7rem] uppercase tracking-[0.1em] hover:border-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                {data.credits && data.credits.length > 0
                  ? `Credits (${data.credits.length})`
                  : 'Film Details'}
              </button>
              <Link
                to={`/films/${getProjectSlug(data)}`}
                className="min-h-[42px] inline-flex items-center gap-1.5 font-mono text-ink-dim border border-ink-faint py-2.5 px-4 text-[0.7rem] uppercase tracking-[0.1em] hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
              >
                <span>Share Page</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                aria-label={`Copy share link for ${shortTitle}`}
                className={`min-h-[42px] inline-flex items-center gap-1.5 font-mono border py-2.5 px-4 text-[0.7rem] uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  copiedLink
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'text-ink-dim border-ink-faint hover:text-ink hover:border-ink'
                }`}
              >
                {copiedLink ? (
                  <>
                    <Check size={12} aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Link2 size={12} aria-hidden="true" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                aria-pressed={isSaved}
                onClick={() => watchlist.toggle(filmSlug)}
                aria-label={isSaved ? `Remove ${shortTitle} from queue` : `Save ${shortTitle} to queue`}
                className={`min-h-[42px] inline-flex items-center gap-1.5 font-mono border py-2.5 px-4 text-[0.7rem] uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSaved
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'text-ink-dim border-ink-faint hover:text-ink hover:border-ink'
                }`}
              >
                <Bookmark size={12} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>
              {data.substackurl && (
                <a
                  href={data.substackurl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center font-mono text-ink border border-ink-faint py-2.5 px-5 text-[0.7rem] uppercase tracking-[0.1em] hover:border-ink transition-colors whitespace-nowrap shrink-0"
                >
                  Project Substack
                </a>
              )}
            </div>
          </div>

          {/* Unboxed Production Credits & Festival Selections */}
          {((data.credits && data.credits.length > 0) ||
            (data.selections && data.selections.length > 0)) && (
            <div className="mb-8 py-4 border-y border-ink-faint/80 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-mono">
              {data.credits && data.credits.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-ink-dim">
                  {data.credits.slice(0, 4).map((credit, idx) => {
                    const canLinkPerson = isPersonCredit(credit);
                    return (
                      <span
                        key={`${credit.role}-${credit.name}-${idx}`}
                        className="inline-flex items-center gap-1.5"
                      >
                        <span className="text-ink-dim/70">{credit.role}:</span>
                        {canLinkPerson ? (
                          <Link
                            to={`/crew?person=${encodeURIComponent(slugifyPersonName(credit.name))}`}
                            className="text-ink/90 hover:text-accent underline-offset-2 hover:underline transition-colors"
                          >
                            {credit.name}
                          </Link>
                        ) : (
                          <span className="text-ink/90">{credit.name}</span>
                        )}
                        {(idx < Math.min(data.credits!.length, 4) - 1 ||
                          data.credits!.length > 4) && (
                          <span className="ml-2.5 text-ink-faint" aria-hidden="true">
                            /
                          </span>
                        )}
                      </span>
                    );
                  })}
                  {data.credits.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setLightboxTab('details')}
                      className="text-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                    >
                      +{data.credits.length - 4} more credits
                    </button>
                  )}
                </div>
              )}

              {data.selections && data.selections.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-accent/90 md:text-right">
                  {data.selections.map((sel, idx) => (
                    <span key={sel} className="inline-flex items-center gap-2">
                      <span>{sel}</span>
                      {idx < data.selections!.length - 1 && (
                        <span className="text-ink-dim" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Adaptive Media Grid (3-panel, 2-panel, or full-width widescreen video-only) */}
          <div
            style={
              reducedMotion
                ? undefined
                : { transitionDelay: `${entranceDelayMs + 110}ms` }
            }
            className={`${gridClass} origin-center transition-[opacity,transform] duration-[780ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isVisible
                ? 'opacity-100 translate-y-0 scale-100'
                : 'opacity-0 translate-y-5 scale-[0.972]'
            }`}
          >
            {hasScript && scriptid && (
              <div className="bg-[#151518] border border-ink-faint flex flex-col relative transition-[transform,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] hover:-translate-y-0.5 hover:border-ink/40 z-10 hover:z-20 h-[310px] lg:h-auto">
                <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                    01. Script Document
                  </span>
                  <button
                    type="button"
                    onClick={() => setLightboxTab('script')}
                    className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Maximize2 size={11} aria-hidden="true" />
                    <span>Expand</span>
                  </button>
                </div>

                <div className="flex-1 relative overflow-hidden">
                  {inlineLoaded.script ? (
                    <>
                      <div
                        className="absolute inset-0 z-20 cursor-pointer"
                        onClick={() => setLightboxTab('script')}
                        title="Open Script in Full Viewer"
                      />
                      <iframe
                        src={`https://drive.google.com/file/d/${scriptid}/preview`}
                        className="w-full h-full border-0 absolute inset-0 z-10"
                        allow="autoplay"
                        title={`${data.title} script`}
                        loading="lazy"
                      />
                    </>
                  ) : (
                    <div className="h-full flex flex-col justify-between p-6 bg-gradient-to-b from-[#18181c] to-[#121215]">
                      <div className="flex items-start justify-between gap-4">
                        <FileText size={22} className="text-accent shrink-0" aria-hidden="true" />
                        <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim tabular-nums">
                          PDF · {data.year}
                        </span>
                      </div>

                      <div className="my-auto py-4">
                        <p className="font-display text-lg uppercase tracking-tight text-ink mb-2">
                          {shortTitle}
                        </p>
                        <p className="font-mono text-xs text-ink-dim leading-relaxed">
                          Shooting screenplay & scene beats available in the document viewer.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-ink-faint">
                        <button
                          type="button"
                          onClick={() => setLightboxTab('script')}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Open Viewer
                        </button>
                        <button
                          type="button"
                          onClick={() => setInlineLoaded((prev) => ({ ...prev, script: true }))}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Eye size={12} aria-hidden="true" />
                          <span>Preview Inline</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasStoryboard && storyboardid && (
              <div className="bg-[#151518] border border-ink-faint flex flex-col relative transition-[transform,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] hover:-translate-y-0.5 hover:border-ink/40 z-10 hover:z-20 h-[310px] lg:h-auto">
                <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                    {storyboardPanelNumber}. Storyboard Frames
                  </span>
                  <button
                    type="button"
                    onClick={() => setLightboxTab('storyboard')}
                    className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Maximize2 size={11} aria-hidden="true" />
                    <span>Expand</span>
                  </button>
                </div>

                <div className="flex-1 relative overflow-hidden">
                  {inlineLoaded.storyboard ? (
                    <>
                      <div
                        className="absolute inset-0 z-20 cursor-pointer"
                        onClick={() => setLightboxTab('storyboard')}
                        title="Open Storyboard in Full Viewer"
                      />
                      <iframe
                        src={`https://drive.google.com/file/d/${storyboardid}/preview`}
                        className="w-full h-full border-0 absolute inset-0 z-10"
                        allow="autoplay"
                        title={`${data.title} storyboard`}
                        loading="lazy"
                      />
                    </>
                  ) : (
                    <div className="h-full flex flex-col justify-between p-6 bg-gradient-to-b from-[#18181c] to-[#121215]">
                      <div className="flex items-start justify-between gap-4">
                        <Layers size={22} className="text-accent shrink-0" aria-hidden="true" />
                        <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim tabular-nums">
                          Boards · {data.year}
                        </span>
                      </div>

                      <div className="my-auto py-4">
                        <p className="font-display text-lg uppercase tracking-tight text-ink mb-2">
                          Visual Breakdown
                        </p>
                        <p className="font-mono text-xs text-ink-dim leading-relaxed">
                          Frame compositions, camera blocking diagrams, and shot continuity boards.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-ink-faint">
                        <button
                          type="button"
                          onClick={() => setLightboxTab('storyboard')}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Open Viewer
                        </button>
                        <button
                          type="button"
                          onClick={() => setInlineLoaded((prev) => ({ ...prev, storyboard: true }))}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Eye size={12} aria-hidden="true" />
                          <span>Preview Inline</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Motion Sequence Panel (adapts cleanly to full widescreen when video-only) */}
            <div
              data-watch-glow={watchGlowActive ? 'true' : 'false'}
              className={`project-card-watch-glow bg-[#151518] border flex flex-col transition-[transform,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.015] hover:-translate-y-0.5 z-10 hover:z-20 ${
                data.isDirectorsCut
                  ? 'border-accent/55 hover:border-accent'
                  : 'border-ink-faint hover:border-ink/40'
              } ${
                panelCount === 1 ? 'aspect-video max-h-[540px] w-full' : 'h-[310px] lg:h-auto'
              }`}
            >
              <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                  {videoPanelNumber}. Motion Sequence
                </span>
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums whitespace-nowrap">
                  Est. {watchTime}
                </span>
              </div>
              <div
                className="flex-1 relative overflow-hidden cursor-pointer group"
                onMouseEnter={() => setIsVideoHovered(true)}
                onMouseLeave={() => setIsVideoHovered(false)}
                onClick={() => {
                  setIsVideoHovered(false);
                  setLightboxTab('video');
                }}
              >
                {!thumbError ? (
                  <img
                    src={`https://img.youtube.com/vi/${data.youtubevideoid}/maxresdefault.jpg`}
                    referrerPolicy="no-referrer"
                    decoding="async"
                    loading="lazy"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (target.src.includes('maxresdefault.jpg')) {
                        target.src = `https://img.youtube.com/vi/${data.youtubevideoid}/hqdefault.jpg`;
                      } else {
                        setThumbError(true);
                      }
                    }}
                    className={`ken-burns-img ${
                      index % 2 === 1 ? 'ken-burns-img-alt' : ''
                    } w-full h-full object-cover opacity-65 transition-opacity duration-500 ease-out group-hover:opacity-80`}
                    alt={`${data.title} video thumbnail`}
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1d1d22] to-[#111114] flex items-end p-4">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.15em] text-ink-dim">
                      {data.title}
                    </span>
                  </div>
                )}
                <HoverTeaserPreview
                  previewId={`editorial-${data.youtubevideoid}-${index}`}
                  youtubeVideoId={data.youtubevideoid}
                  title={shortTitle}
                  active={isVideoHovered && !lightboxTab}
                />
                <div className="pointer-events-none absolute inset-0 z-[6] bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                {data.isDirectorsCut && (
                  <div className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0c0c0e]/90 border border-accent text-accent font-mono text-[0.6rem] uppercase tracking-[0.14em] backdrop-blur-xs">
                    <Scissors size={10} className="shrink-0" aria-hidden="true" />
                    <span>Director&apos;s Cut</span>
                  </div>
                )}
                <div
                  className={`absolute inset-0 z-[7] flex items-center justify-center pointer-events-none ${
                    hasDirectorCommentary ? 'pb-16' : ''
                  }`}
                >
                  <div className="w-[64px] h-[64px] border border-ink-dim rounded-full flex items-center justify-center bg-black/35 backdrop-blur-[4px] transition-transform duration-300 group-hover:scale-110 group-hover:border-accent">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="var(--color-ink)">
                      <path d="M5 3l14 9-14 9V3z"></path>
                    </svg>
                  </div>
                </div>
                {hasDirectorCommentary && (
                  <CommentaryWaveformPreview
                    id={data.id || getProjectAnchorId(data.title)}
                    title={shortTitle}
                    commentaryAudioUrl={data.commentaryAudioUrl}
                    directorNote={data.directorNote}
                    description={data.description}
                    onOpenFullCommentary={() => {
                      setOpenCommentaryOnLaunch(true);
                      setLightboxTab('video');
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {lightboxTab && (
        <ProjectLightbox
          item={data}
          initialTab={lightboxTab}
          allProjects={allProjects}
          initialCommentaryOpen={openCommentaryOnLaunch}
          onClose={() => {
            setLightboxTab(null);
            setOpenCommentaryOnLaunch(false);
          }}
        />
      )}
    </>
  );
}
