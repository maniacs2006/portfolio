import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  X,
  FileText,
  Layers,
  Play,
  ExternalLink,
  Users,
  Clock,
  Calendar,
  ArrowUpRight,
  Share2,
  Check,
  Copy,
  BookOpen,
  Film,
  Aperture,
  Maximize2,
  Minimize2,
  Scissors,
  Headphones,
} from 'lucide-react';
import { project } from '../data/projects';
import { extractdriveid } from '../utils/helpers';
import { buildFilmMeta, getProjectSlug } from '../utils/seo';
import FestivalLaurels from './festival-laurels';
import { BreakableTitle } from './breakable-title';
import ProjectStats from './project-stats';
import AmbientVisualizer from './ambient-visualizer';
import CommentaryTrackBar from './commentary-track-bar';
import { isEditableTarget, isInteractiveElement } from '../utils/keyboard';
import {
  AUTOPLAY_STORAGE_KEY,
  AMBIENT_STORAGE_KEY,
  THEATER_STORAGE_KEY,
  COMMENTARY_STORAGE_KEY,
  readStoredBoolean,
  writeStoredBoolean,
  filterValidCredits,
  computeDescriptionReadTime,
  getWatchTimeLabel,
  formatDisplayDate,
  extractTechnicalSpecs,
  computeRelatedFilms,
} from '../utils/film-viewer';

export type LightboxTab = 'script' | 'storyboard' | 'video' | 'details';

interface ProjectLightboxProps {
  item: project;
  initialTab: LightboxTab;
  onClose: () => void;
  allProjects?: project[];
  onSelectProject?: (nextProject: project) => void;
  initialCommentaryOpen?: boolean;
}

export default function ProjectLightbox({
  item,
  initialTab,
  onClose,
  allProjects,
  onSelectProject,
  initialCommentaryOpen = false,
}: ProjectLightboxProps) {
  const [currentItem, setCurrentItem] = useState<project>(item);

  useEffect(() => {
    setCurrentItem(item);
  }, [item]);

  const scriptId = currentItem.scriptpdfurl ? extractdriveid(currentItem.scriptpdfurl) : null;
  const storyboardId = currentItem.storyboardpdfurl ? extractdriveid(currentItem.storyboardpdfurl) : null;
  const credits = useMemo(
    () => filterValidCredits(currentItem.credits),
    [currentItem.credits]
  );
  const selections = Array.isArray(currentItem.selections) ? currentItem.selections : [];

  const availableTabs = useMemo(() => {
    const list: { id: LightboxTab; label: string; icon: typeof FileText }[] = [];
    if (scriptId) {
      list.push({ id: 'script', label: 'Script', icon: FileText });
    }
    if (storyboardId) {
      list.push({ id: 'storyboard', label: 'Storyboard', icon: Layers });
    }
    list.push({ id: 'video', label: 'Final Cut', icon: Play });
    list.push({
      id: 'details',
      label: credits.length > 0 ? `Cast & Crew (${credits.length})` : 'Cast & Crew',
      icon: Users,
    });
    return list;
  }, [scriptId, storyboardId, credits.length]);

  const resolvedInitialTab = useMemo<LightboxTab>(() => {
    return availableTabs.some((t) => t.id === initialTab) ? initialTab : 'video';
  }, [availableTabs, initialTab]);

  const [activeTab, setActiveTab] = useState<LightboxTab>(resolvedInitialTab);
  const [autoPlayEnabled, setAutoPlayEnabled] = useState<boolean>(() =>
    readStoredBoolean(AUTOPLAY_STORAGE_KEY, true)
  );
  const [ambientEnabled, setAmbientEnabled] = useState<boolean>(() =>
    readStoredBoolean(AMBIENT_STORAGE_KEY, true)
  );
  const [theaterMode, setTheaterMode] = useState<boolean>(() =>
    readStoredBoolean(THEATER_STORAGE_KEY, false)
  );
  const [commentaryEnabled, setCommentaryEnabled] = useState<boolean>(() =>
    initialCommentaryOpen ? true : readStoredBoolean(COMMENTARY_STORAGE_KEY, false)
  );
  const [playbackRatio, setPlaybackRatio] = useState<number>(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied'>('idle');
  const [webShareSupported, setWebShareSupported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );
  const detailsScrollRef = useRef<HTMLDivElement>(null);
  const descScrollRef = useRef<HTMLDivElement>(null);
  const mediaIframeRef = useRef<HTMLIFrameElement>(null);
  const [readingProgress, setReadingProgress] = useState<number>(0);

  const updateReadingProgress = useCallback(() => {
    const descEl = descScrollRef.current;
    const detailsEl = detailsScrollRef.current;

    if (descEl && descEl.scrollHeight > descEl.clientHeight + 2) {
      const maxInner = descEl.scrollHeight - descEl.clientHeight;
      const pct = (descEl.scrollTop / maxInner) * 100;
      setReadingProgress(Math.min(100, Math.max(0, Math.round(pct))));
      return;
    }

    if (detailsEl && detailsEl.scrollHeight > detailsEl.clientHeight + 2) {
      const maxOuter = detailsEl.scrollHeight - detailsEl.clientHeight;
      const pct = (detailsEl.scrollTop / maxOuter) * 100;
      setReadingProgress(Math.min(100, Math.max(0, Math.round(pct))));
      return;
    }

    setReadingProgress(100);
  }, []);

  useEffect(() => {
    if (activeTab !== 'details') return;
    if (descScrollRef.current) descScrollRef.current.scrollTop = 0;
    if (detailsScrollRef.current) detailsScrollRef.current.scrollTop = 0;

    const frame = window.requestAnimationFrame(() => {
      updateReadingProgress();
    });
    window.addEventListener('resize', updateReadingProgress);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateReadingProgress);
    };
  }, [activeTab, currentItem.description, currentItem.title, updateReadingProgress]);

  const toggleAutoPlay = useCallback(() => {
    setAutoPlayEnabled((prev) => {
      const next = !prev;
      writeStoredBoolean(AUTOPLAY_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleAmbient = useCallback(() => {
    setAmbientEnabled((prev) => {
      const next = !prev;
      writeStoredBoolean(AMBIENT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleTheaterMode = useCallback(() => {
    setTheaterMode((prev) => {
      const next = !prev;
      writeStoredBoolean(THEATER_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleCommentary = useCallback(() => {
    setCommentaryEnabled((prev) => {
      const next = !prev;
      writeStoredBoolean(COMMENTARY_STORAGE_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    setActiveTab(resolvedInitialTab);
    setShareFeedback('idle');
    setCopyFeedback('idle');
    setPlaybackRatio(0);
    setIsMuted(false);
    setIsVideoPlaying(resolvedInitialTab === 'video' && autoPlayEnabled);
  }, [resolvedInitialTab, currentItem.title, currentItem.youtubevideoid, autoPlayEnabled]);

  useEffect(() => {
    if (activeTab !== 'video') {
      setIsVideoPlaying(false);
      return;
    }

    const handleYouTubeMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.youtube.com' &&
        event.origin !== 'https://www.youtube-nocookie.com'
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const parsed = JSON.parse(event.data) as {
          event?: string;
          info?: {
            playerState?: number;
            currentTime?: number;
            duration?: number;
          };
        };
        if (parsed.event === 'infoDelivery' && parsed.info) {
          if (typeof parsed.info.playerState === 'number') {
            setIsVideoPlaying(parsed.info.playerState === 1);
          }
          if (
            typeof parsed.info.currentTime === 'number' &&
            typeof parsed.info.duration === 'number' &&
            parsed.info.duration > 0
          ) {
            setPlaybackRatio(
              Math.min(1, Math.max(0, parsed.info.currentTime / parsed.info.duration))
            );
          }
        }
      } catch {
        // Ignore malformed cross-origin messages
      }
    };

    window.addEventListener('message', handleYouTubeMessage);
    return () => window.removeEventListener('message', handleYouTubeMessage);
  }, [activeTab]);

  const handleJumpToProject = useCallback(
    (nextProject: project) => {
      setShareFeedback('idle');
      setCopyFeedback('idle');
      if (onSelectProject) {
        onSelectProject(nextProject);
      } else {
        setCurrentItem(nextProject);
      }
    },
    [onSelectProject]
  );

  const relatedFilms = useMemo(
    () => computeRelatedFilms(currentItem, allProjects, 3),
    [allProjects, currentItem]
  );

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      if (availableTabs.length <= 1) return;
      setActiveTab((current) => {
        const idx = availableTabs.findIndex((t) => t.id === current);
        const safeIdx = idx === -1 ? 0 : idx;
        const next = (safeIdx + direction + availableTabs.length) % availableTabs.length;
        return availableTabs[next].id;
      });
    },
    [availableTabs]
  );

  const sendYouTubeCommand = useCallback((func: string) => {
    if (activeTab !== 'video' || !mediaIframeRef.current?.contentWindow) return;
    try {
      mediaIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        'https://www.youtube.com'
      );
    } catch {
      // Ignore cross-origin frame command failures
    }
  }, [activeTab]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (document.querySelector('[data-shortcuts-dialog="true"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const lower = e.key.toLowerCase();

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycleTab(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycleTab(-1);
      } else if (lower === 'a') {
        e.preventDefault();
        toggleAutoPlay();
      } else if (lower === 'l') {
        e.preventDefault();
        toggleAmbient();
      } else if (lower === 't') {
        e.preventDefault();
        toggleTheaterMode();
      } else if (lower === 'c' && currentItem.isDirectorsCut) {
        e.preventDefault();
        toggleCommentary();
      } else if (lower === 'm' && activeTab === 'video') {
        e.preventDefault();
        setIsMuted((prev) => {
          const next = !prev;
          sendYouTubeCommand(next ? 'mute' : 'unMute');
          return next;
        });
      } else if (
        activeTab === 'video' &&
        (lower === 'k' || (e.key === ' ' && !isInteractiveElement(e.target)))
      ) {
        e.preventDefault();
        const nextPlaying = !isVideoPlaying;
        sendYouTubeCommand(nextPlaying ? 'playVideo' : 'pauseVideo');
        setIsVideoPlaying(nextPlaying);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    onClose,
    cycleTab,
    toggleAutoPlay,
    toggleAmbient,
    toggleTheaterMode,
    toggleCommentary,
    currentItem.isDirectorsCut,
    activeTab,
    isVideoPlaying,
    sendYouTubeCommand,
  ]);

  const shortTitle = currentItem.title.split('|')[0].trim();
  const watchTime = getWatchTimeLabel(currentItem);
  const descriptionReadTime = useMemo(
    () => computeDescriptionReadTime(currentItem.description),
    [currentItem.description]
  );
  const technicalSpecs = useMemo(
    () => extractTechnicalSpecs(currentItem, credits, descriptionReadTime),
    [currentItem, credits, descriptionReadTime]
  );
  const formattedDateAdded = formatDisplayDate(currentItem.dateAdded);

  const activeMedia = (() => {
    if (activeTab === 'script' && scriptId) {
      return {
        url: `https://drive.google.com/file/d/${scriptId}/preview`,
        externalUrl: currentItem.scriptpdfurl || '',
        frameTitle: `${shortTitle} Script`,
        allow: 'autoplay',
      };
    }
    if (activeTab === 'storyboard' && storyboardId) {
      return {
        url: `https://drive.google.com/file/d/${storyboardId}/preview`,
        externalUrl: currentItem.storyboardpdfurl || '',
        frameTitle: `${shortTitle} Storyboard`,
        allow: 'autoplay',
      };
    }
    return {
      url: `https://www.youtube.com/embed/${currentItem.youtubevideoid}?autoplay=${autoPlayEnabled ? 1 : 0}&rel=0&enablejsapi=1`,
      externalUrl: `https://www.youtube.com/watch?v=${currentItem.youtubevideoid}`,
      frameTitle: `${shortTitle} Final Cut`,
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
    };
  })();

  const filmSlug = getProjectSlug(currentItem);
  const seoMeta = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildFilmMeta(currentItem, origin, `/films/${filmSlug}`);
  }, [currentItem, filmSlug]);

  const shareUrl = useMemo(() => {
    if (seoMeta.canonicalUrl) return seoMeta.canonicalUrl;
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/films/${filmSlug}`;
    }
    return `/films/${filmSlug}`;
  }, [seoMeta.canonicalUrl, filmSlug]);

  const copyProjectUrlToClipboard = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        return true;
      } catch {
        // Fall through to execCommand fallback
      }
    }
    if (typeof document !== 'undefined') {
      try {
        const tempInput = document.createElement('textarea');
        tempInput.value = shareUrl;
        tempInput.setAttribute('readonly', '');
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(tempInput);
        return copied;
      } catch {
        return false;
      }
    }
    return false;
  }, [shareUrl]);

  const handleCopyUrl = useCallback(async () => {
    const ok = await copyProjectUrlToClipboard();
    if (ok) {
      setCopyFeedback('copied');
      window.setTimeout(() => setCopyFeedback('idle'), 2000);
    }
  }, [copyProjectUrlToClipboard]);

  const handleShareProject = useCallback(async () => {
    const markFeedback = (state: 'shared' | 'copied') => {
      setShareFeedback(state);
      window.setTimeout(() => setShareFeedback('idle'), 2000);
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shortTitle,
          url: shareUrl,
        });
        markFeedback('shared');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        // Reveal dedicated Copy URL fallback if Web Share is blocked in this context
        setWebShareSupported(false);
      }
    } else {
      setWebShareSupported(false);
    }

    const copied = await copyProjectUrlToClipboard();
    if (copied) {
      markFeedback('copied');
    }
  }, [shareUrl, shortTitle, copyProjectUrlToClipboard]);

  return (
    <>
      <Helmet>
        <title>{seoMeta.pageTitle}</title>
        <meta name="description" content={seoMeta.description} />
        <meta property="og:title" content={seoMeta.pageTitle} />
        <meta property="og:description" content={seoMeta.description} />
        <meta property="og:image" content={seoMeta.imageUrl} />
        <meta property="og:url" content={seoMeta.canonicalUrl} />
        <meta name="twitter:title" content={seoMeta.pageTitle} />
        <meta name="twitter:description" content={seoMeta.description} />
        <meta name="twitter:image" content={seoMeta.imageUrl} />
      </Helmet>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${shortTitle} project detail modal`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className={`fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e]/92 backdrop-blur-sm overflow-hidden transition-[padding] duration-200 ${
          theaterMode ? 'p-1.5 md:p-3' : 'p-3 md:p-8'
        }`}
      >
      <AmbientVisualizer
        youtubeVideoId={currentItem.youtubevideoid}
        playbackRatio={playbackRatio}
        isPlaying={isVideoPlaying}
        enabled={ambientEnabled}
        variant="backdrop"
      />
      <div
        className={`relative z-10 bg-[#151518] border w-full h-full flex flex-col shadow-2xl overflow-hidden transition-[max-width,max-height,border-color] duration-300 ${
          theaterMode ? 'max-w-[96vw] max-h-[96vh]' : 'max-w-6xl max-h-[92vh]'
        } ${
          ambientEnabled ? 'border-ink/25' : 'border-ink-faint'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-ink-faint bg-[#151518]">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-ink break-words [overflow-wrap:anywhere]">
              <BreakableTitle text={shortTitle} />
            </h3>
            {currentItem.isDirectorsCut && (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 bg-accent/15 border border-accent text-accent font-mono text-[0.58rem] uppercase tracking-[0.12em] whitespace-nowrap shrink-0"
                title="Director's Cut Edition"
              >
                <Scissors size={10} className="shrink-0" aria-hidden="true" />
                <span>Director&apos;s Cut</span>
              </span>
            )}
            <span className="font-mono text-xs text-ink-dim hidden sm:inline tabular-nums shrink-0" aria-hidden="true">
              · {currentItem.year}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full order-3 lg:order-2 w-full lg:w-auto" role="tablist" aria-label="Project artifacts">
            {availableTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-ink text-bg border-ink'
                      : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
                  }`}
                >
                  <Icon size={12} aria-hidden="true" />
                  <span className="tabular-nums">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 order-2 lg:order-3">
            <button
              type="button"
              role="switch"
              aria-checked={autoPlayEnabled}
              onClick={toggleAutoPlay}
              title={
                autoPlayEnabled
                  ? 'Automatic video playback enabled when opening films'
                  : 'Automatic video playback disabled when opening films'
              }
              className={`inline-flex items-center gap-2 min-h-[36px] px-2.5 sm:px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoPlayEnabled
                  ? 'border-accent/60 text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block w-2 h-2 transition-colors ${
                  autoPlayEnabled ? 'bg-accent' : 'bg-ink-dim/40'
                }`}
              />
              <span>Autoplay: {autoPlayEnabled ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              aria-pressed={theaterMode}
              onClick={toggleTheaterMode}
              title={
                theaterMode
                  ? 'Show metadata, stats, laurels, and related films (T)'
                  : 'Collapse extra strips to maximize video space (T)'
              }
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 sm:px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                theaterMode
                  ? 'border-accent/60 text-accent bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              {theaterMode ? (
                <Minimize2 size={11} aria-hidden="true" />
              ) : (
                <Maximize2 size={11} aria-hidden="true" />
              )}
              <span>{theaterMode ? 'Exit Theater' : 'Theater'}</span>
            </button>
            {Boolean(currentItem.isDirectorsCut || currentItem.commentaryAudioUrl?.trim()) && (
              <button
                type="button"
                aria-pressed={commentaryEnabled}
                onClick={toggleCommentary}
                title={
                  commentaryEnabled
                    ? "Hide Director's Cut audio commentary track (C)"
                    : "Open Director's Cut audio commentary track (C)"
                }
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 sm:px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  commentaryEnabled
                    ? 'border-accent text-accent bg-accent/15'
                    : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                }`}
              >
                <Headphones size={11} aria-hidden="true" />
                <span>Commentary: {commentaryEnabled ? 'On' : 'Off'}</span>
              </button>
            )}
            <Link
              to={`/films/${filmSlug}`}
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
            >
              <span>Share Page</span>
              <ArrowUpRight size={11} aria-hidden="true" />
            </Link>
            {activeMedia.externalUrl && (
              <a
                href={activeMedia.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Source</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer (Escape)"
              title="Close (Esc)"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-ink-dim hover:text-ink border border-transparent hover:border-ink-faint transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {!theaterMode && (
          <>
            {/* Festival Laurels SVG Gallery at Top of Project Detail Modal */}
            <FestivalLaurels
              selections={selections}
              year={currentItem.year}
              projectTitle={shortTitle}
            />

            {/* Technical Metadata Strip (Aspect Ratio, Film Format, Production Year + Web Share) */}
            <div
              aria-label="Technical production metadata"
              className="px-4 py-2 border-b border-ink-faint bg-[#0f0f12] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 font-mono text-[0.64rem] uppercase tracking-[0.13em]"
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                {technicalSpecs.map((spec, idx) => (
                  <span key={spec.label} className="inline-flex items-center gap-2">
                    {idx > 0 && (
                      <span className="text-ink-dim/60 mr-2" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className="text-ink-dim">{spec.label}:</span>
                    <span className={`text-ink ${spec.numeric ? 'tabular-nums' : ''}`}>
                      {spec.value}
                    </span>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleShareProject()}
                  aria-label={`Share ${shortTitle}`}
                  className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shareFeedback !== 'idle'
                      ? 'border-accent/60 text-accent bg-[#1b1b20]'
                      : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                  }`}
                >
                  {shareFeedback !== 'idle' ? (
                    <Check size={11} aria-hidden="true" />
                  ) : (
                    <Share2 size={11} aria-hidden="true" />
                  )}
                  <span>
                    {shareFeedback === 'copied'
                      ? 'Link Copied'
                      : shareFeedback === 'shared'
                        ? 'Shared'
                        : 'Share'}
                  </span>
                </button>

                {!webShareSupported && (
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    aria-label={`Copy URL for ${shortTitle}`}
                    className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      copyFeedback === 'copied'
                        ? 'border-accent/60 text-accent bg-[#1b1b20]'
                        : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                    }`}
                  >
                    {copyFeedback === 'copied' ? (
                      <Check size={11} aria-hidden="true" />
                    ) : (
                      <Copy size={11} aria-hidden="true" />
                    )}
                    <span>{copyFeedback === 'copied' ? 'Copied' : 'Copy URL'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Real-Time YouTube Project Stats Bar */}
            {activeTab !== 'details' && (
              <ProjectStats youtubeVideoId={currentItem.youtubevideoid} compact />
            )}
          </>
        )}

        {activeTab === 'details' ? (
          <div
            ref={detailsScrollRef}
            onScroll={updateReadingProgress}
            className="flex-1 overflow-y-auto bg-[#0f0f12] p-5 md:p-10"
          >
            <div className="max-w-4xl mx-auto space-y-10">
              {/* Film Header & Synopsis */}
              <div className="border-b border-ink-faint pb-8 space-y-4">
                <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-dim tabular-nums">
                  <span className="text-accent uppercase tracking-[0.14em]">
                    Release / {currentItem.year}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} aria-hidden="true" />
                    <span>{watchTime}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={12} aria-hidden="true" />
                    <span>Added {formattedDateAdded}</span>
                  </span>
                  {descriptionReadTime && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen size={12} aria-hidden="true" />
                        <span>{descriptionReadTime}</span>
                      </span>
                    </>
                  )}
                </div>

                <h2 className="font-display text-[clamp(1.35rem,3.5vw,2.35rem)] leading-[0.98] uppercase tracking-[-0.03em] text-ink break-words [overflow-wrap:anywhere] max-w-full">
                  <BreakableTitle text={currentItem.title} />
                </h2>

                <div className="max-w-2xl space-y-3">
                  <div
                    ref={descScrollRef}
                    onScroll={updateReadingProgress}
                    className="max-h-48 sm:max-h-56 overflow-y-auto pr-2"
                  >
                    <p className="text-base text-ink/85 leading-relaxed whitespace-pre-line">
                      {currentItem.description}
                    </p>
                  </div>

                  {/* Description Reading Progress Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between font-mono text-[0.6rem] uppercase tracking-[0.13em] text-ink-dim tabular-nums">
                      <span>Reading Progress</span>
                      <span className={readingProgress >= 100 ? 'text-accent' : 'text-ink'}>
                        {readingProgress}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Description reading progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={readingProgress}
                      className="w-full h-[2px] bg-ink-faint/80 overflow-hidden"
                    >
                      <div
                        className="h-full bg-accent transition-[width] duration-150 ease-out"
                        style={{ width: `${readingProgress}%` }}
                      />
                    </div>
                  </div>
                </div>

                {currentItem.directorNote && (
                  <div className="pt-3">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block mb-1.5">
                      Director&apos;s Note
                    </span>
                    <p className="text-sm text-ink-dim leading-relaxed max-w-2xl">
                      {currentItem.directorNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Project Stats Module */}
              <ProjectStats youtubeVideoId={currentItem.youtubevideoid} />

              {/* Cast & Crew Credits */}
              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                    Cast &amp; Crew
                  </h3>
                  <span className="font-mono text-xs text-ink-dim tabular-nums">
                    {credits.length} {credits.length === 1 ? 'credit' : 'credits'}
                  </span>
                </div>

                {credits.length === 0 ? (
                  <p className="font-mono text-xs text-ink-dim py-6 border-y border-ink-faint">
                    No cast or crew credits listed for this project yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-ink-faint">
                    {credits.map((credit, idx) => (
                      <div
                        key={`${credit.role}-${credit.name}-${idx}`}
                        className="py-4 sm:pr-6 border-b border-ink-faint flex items-baseline justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                            {String(idx + 1).padStart(2, '0')} · {credit.role}
                          </span>
                          <span className="font-sans text-sm md:text-base text-ink font-medium break-words">
                            {credit.name}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Project Links */}
              {(currentItem.substackurl || currentItem.scriptpdfurl || currentItem.storyboardpdfurl) && (
                <div className="pt-2">
                  <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim mb-3">
                    Project Links
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('video')}
                      className="min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Watch Final Cut
                    </button>
                    {currentItem.substackurl && (
                      <a
                        href={currentItem.substackurl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                      >
                        <span>Substack</span>
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            className={`flex-1 min-h-[210px] sm:min-h-[260px] bg-black relative overflow-hidden flex flex-col ${
              ambientEnabled ? 'sm:p-2.5' : ''
            }`}
          >
            <AmbientVisualizer
              youtubeVideoId={currentItem.youtubevideoid}
              playbackRatio={playbackRatio}
              isPlaying={isVideoPlaying}
              enabled={ambientEnabled}
              variant="frame"
            />
            <div className="relative z-10 flex-1 w-full bg-black border border-ink/15 shadow-[0_0_48px_rgba(0,0,0,0.92)] overflow-hidden">
              <iframe
                ref={mediaIframeRef}
                key={`${currentItem.youtubevideoid}-${activeTab}-${autoPlayEnabled ? 'auto' : 'manual'}`}
                src={activeMedia.url}
                onLoad={() => {
                  if (activeTab !== 'video' || !mediaIframeRef.current?.contentWindow) return;
                  try {
                    mediaIframeRef.current.contentWindow.postMessage(
                      JSON.stringify({ event: 'listening', id: currentItem.youtubevideoid }),
                      'https://www.youtube.com'
                    );
                  } catch {
                    // Ignore cross-origin frame init errors
                  }
                }}
                className="w-full h-full border-0 absolute inset-0"
                allow={activeMedia.allow}
                allowFullScreen
                title={activeMedia.frameTitle}
              />
            </div>
          </div>
        )}

        {/* Optional Director's Cut Audio Commentary Track */}
        {Boolean(currentItem.isDirectorsCut || currentItem.commentaryAudioUrl?.trim()) && commentaryEnabled && (
          <CommentaryTrackBar
            title={shortTitle}
            commentaryAudioUrl={currentItem.commentaryAudioUrl}
            directorNote={currentItem.directorNote}
            description={currentItem.description}
            filmMuted={isMuted}
            isVideoPlaying={isVideoPlaying}
            playbackRatio={playbackRatio}
            onToggleFilmMute={() => {
              setIsMuted((prev) => {
                const next = !prev;
                sendYouTubeCommand(next ? 'mute' : 'unMute');
                return next;
              });
            }}
            onClose={toggleCommentary}
          />
        )}

        {/* Related Films Strip at Bottom of ProjectLightbox */}
        {!theaterMode && relatedFilms.length > 0 && (
          <section
            aria-label="Related Films"
            className="px-4 py-2.5 border-t border-ink-faint bg-[#111114] shrink-0"
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-accent">
                <Film size={11} aria-hidden="true" />
                <span>Related Films</span>
              </div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hidden sm:inline">
                Same Year &amp; Similar Themes
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {relatedFilms.map(({ project: related, matchLabel }) => {
                const relatedShortTitle = related.title.split('|')[0].trim();
                return (
                  <button
                    key={`${related.youtubevideoid}-${related.title}`}
                    type="button"
                    onClick={() => handleJumpToProject(related)}
                    className="group flex items-center gap-2.5 p-2 bg-[#151518] border border-ink-faint hover:border-ink transition-colors text-left cursor-pointer min-w-0"
                  >
                    <img
                      src={`https://img.youtube.com/vi/${related.youtubevideoid}/mqdefault.jpg`}
                      alt={relatedShortTitle}
                      className="w-16 aspect-video object-cover border border-ink-faint shrink-0 bg-[#0c0c0e] opacity-80 group-hover:opacity-100 transition-opacity"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block font-mono text-[0.58rem] uppercase tracking-[0.1em] text-accent truncate tabular-nums">
                        {matchLabel}
                      </span>
                      <span className="block font-display text-xs uppercase text-ink group-hover:text-accent transition-colors break-words [overflow-wrap:anywhere] line-clamp-1">
                        <BreakableTitle text={relatedShortTitle} />
                      </span>
                    </div>
                    <ArrowUpRight
                      size={12}
                      className="text-ink-dim group-hover:text-ink shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <div className="px-4 py-2 border-t border-ink-faint bg-[#151518] flex flex-wrap items-center justify-between gap-2 text-[0.65rem] font-mono text-ink-dim">
          <div className="flex items-center gap-3">
            <span>
              {availableTabs.length > 1
                ? 'Use Left / Right arrows to switch views & credits'
                : 'Viewing final film sequence'}
              {currentItem.isDirectorsCut ? ' · C Commentary' : ''}
            </span>
            {activeTab !== 'details' && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className="text-ink hover:text-accent transition-colors cursor-pointer underline underline-offset-4 whitespace-nowrap tabular-nums"
                >
                  View Cast &amp; Crew{credits.length > 0 ? ` (${credits.length})` : ''}
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-pressed={ambientEnabled}
              onClick={toggleAmbient}
              title="Toggle subtle blurred canvas ambient lighting behind the video player"
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 uppercase tracking-[0.1em] ${
                ambientEnabled
                  ? 'border-accent/55 text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink'
              }`}
            >
              <Aperture size={11} className={ambientEnabled ? 'text-accent' : ''} aria-hidden="true" />
              <span>Ambient Lighting: {ambientEnabled ? 'On' : 'Off'}</span>
            </button>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span>Press ESC to close</span>
          </div>
        </div>
      </div>
      </div>
    </>
  );
}
