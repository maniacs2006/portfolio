import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Clock,
  Calendar,
  FileText,
  Layers,
  Play,
  ExternalLink,
  Share2,
  Check,
  Copy,
  BookOpen,
  Film,
  Aperture,
  Maximize2,
  Minimize2,
  Scissors,
  Users,
  Headphones,
  QrCode,
  Printer,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { projects as baselineProjects, project } from './data/projects';
import { extractdriveid } from './utils/helpers';
import { buildFilmMeta, getProjectSlug, slugifyTitle } from './utils/seo';
import { isPersonCredit, slugifyPersonName } from './utils/crew';
import { useWatchlist } from './context/watchlist-context';
import { BreakableTitle } from './components/breakable-title';
import FestivalLaurels from './components/festival-laurels';
import ProjectStats from './components/project-stats';
import AmbientVisualizer from './components/ambient-visualizer';
import CommentaryTrackBar from './components/commentary-track-bar';
import QrCodeModal from './components/qr-code-modal';
import FilmPressKitModal from './components/film-press-kit-modal';
import {
  recordFilmMetricEvent,
  type FilmMetricsRecord,
} from './utils/film-metrics';
import { isEditableTarget, isInteractiveElement } from './utils/keyboard';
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
} from './utils/film-viewer';

type DetailViewerTab = 'script' | 'storyboard' | 'video' | 'details';

interface YouTubeFeedResponse {
  ok?: boolean;
  videos?: Array<{
    videoId: string;
    title: string;
    year: number;
    dateAdded: string;
    description: string;
  }>;
}

export default function FilmDetail() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const watchlist = useWatchlist();
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const [activeTab, setActiveTab] = useState<DetailViewerTab>('video');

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
    readStoredBoolean(COMMENTARY_STORAGE_KEY, false)
  );
  const [playbackRatio, setPlaybackRatio] = useState<number>(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [shareFeedback, setShareFeedback] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied'>('idle');
  const [qrOpen, setQrOpen] = useState(false);
  const [pressKitOpen, setPressKitOpen] = useState(false);
  const [filmMetrics, setFilmMetrics] = useState<FilmMetricsRecord | null>(null);
  const [webShareSupported, setWebShareSupported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );

  const mediaIframeRef = useRef<HTMLIFrameElement>(null);
  const descScrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const headerBgRef = useRef<HTMLDivElement>(null);
  const headerFgRef = useRef<HTMLDivElement>(null);
  const headerLineRef = useRef<HTMLDivElement>(null);
  const [headerThumbError, setHeaderThumbError] = useState(false);
  const [readingProgress, setReadingProgress] = useState<number>(100);

  useEffect(() => {
    const q = query(collection(db, 'projects'), where('published', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: project[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<project, 'id'>),
        }));
        setDbProjects(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'projects');
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/youtube-feed')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: YouTubeFeedResponse | null) => {
        if (cancelled || !payload?.ok || !Array.isArray(payload.videos)) return;
        const mapped: project[] = payload.videos.map((v) => ({
          id: `yt-${v.videoId}`,
          title: v.title,
          year: v.year,
          dateAdded: v.dateAdded,
          duration: 'Short Film',
          featured: false,
          published: true,
          description: v.description || 'Published on YouTube.',
          scriptpdfurl: '',
          storyboardpdfurl: '',
          substackurl: 'https://substack.com/@hussainwithacybershot',
          youtubevideoid: v.videoId,
          source: 'youtube-sync',
        }));
        setYoutubeVideos(mapped);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  const allProjects = useMemo(() => {
    const merged: project[] = [];
    const seenVideoIds = new Set<string>();

    for (const item of [...(dbProjects || []), ...baselineProjects, ...youtubeVideos]) {
      if (!seenVideoIds.has(item.youtubevideoid)) {
        seenVideoIds.add(item.youtubevideoid);
        merged.push(item);
      }
    }
    return merged;
  }, [dbProjects, youtubeVideos]);

  const film = useMemo(() => {
    const target = slug.toLowerCase();
    return (
      allProjects.find(
        (item) =>
          getProjectSlug(item).toLowerCase() === target ||
          slugifyTitle(item.title) === target ||
          item.youtubevideoid.toLowerCase() === target
      ) || null
    );
  }, [allProjects, slug]);

  const orderedArchive = useMemo(() => {
    return [...allProjects].sort(
      (a, b) =>
        b.year - a.year ||
        new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
    );
  }, [allProjects]);

  const { prevFilm, nextFilm, currentOrderIndex } = useMemo(() => {
    if (!film) {
      return { prevFilm: null, nextFilm: null, currentOrderIndex: -1 };
    }
    const idx = orderedArchive.findIndex(
      (item) => item.youtubevideoid === film.youtubevideoid && item.title === film.title
    );
    if (idx === -1) {
      return { prevFilm: null, nextFilm: null, currentOrderIndex: -1 };
    }
    return {
      prevFilm: idx > 0 ? orderedArchive[idx - 1] : null,
      nextFilm: idx < orderedArchive.length - 1 ? orderedArchive[idx + 1] : null,
      currentOrderIndex: idx,
    };
  }, [orderedArchive, film]);

  const credits = useMemo(() => filterValidCredits(film?.credits), [film?.credits]);
  const selections = Array.isArray(film?.selections) ? film.selections : [];

  const scriptId = film?.scriptpdfurl ? extractdriveid(film.scriptpdfurl) : null;
  const storyboardId = film?.storyboardpdfurl ? extractdriveid(film.storyboardpdfurl) : null;

  const availableTabs = useMemo(() => {
    const list: { id: DetailViewerTab; label: string; icon: typeof FileText }[] = [];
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

  useEffect(() => {
    setActiveTab('video');
    setShareFeedback('idle');
    setCopyFeedback('idle');
    setPlaybackRatio(0);
    setIsMuted(false);
    setHeaderThumbError(false);
    setPressKitOpen(false);
    setFilmMetrics(null);
    setIsVideoPlaying(autoPlayEnabled);
  }, [slug, autoPlayEnabled]);

  useEffect(() => {
    if (!film) return;
    let cancelled = false;
    void recordFilmMetricEvent(film, 'view').then((updated) => {
      if (!cancelled && updated) {
        setFilmMetrics(updated);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [film?.youtubevideoid, film?.title]);

  useEffect(() => {
    const headerEl = headerRef.current;
    if (!headerEl || theaterMode) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const scrollContainer = headerEl.closest('main');
    let rafId = 0;

    const resetTransforms = () => {
      if (headerBgRef.current) {
        headerBgRef.current.style.transform = '';
      }
      if (headerFgRef.current) {
        headerFgRef.current.style.transform = '';
        headerFgRef.current.style.opacity = '';
      }
      if (headerLineRef.current) {
        headerLineRef.current.style.transform = '';
      }
    };

    const applyParallax = () => {
      rafId = 0;
      if (motionQuery?.matches) {
        resetTransforms();
        return;
      }
      const scrollTop = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
      const clampedScroll = Math.max(0, Math.min(scrollTop, 420));
      const progress = clampedScroll / 420;

      if (headerBgRef.current) {
        const bgShiftY = clampedScroll * 0.24;
        const bgScale = 1.05 + progress * 0.05;
        headerBgRef.current.style.transform = `translate3d(0, ${bgShiftY.toFixed(1)}px, 0) scale(${bgScale.toFixed(3)})`;
      }
      if (headerFgRef.current) {
        const fgShiftY = clampedScroll * -0.05;
        const fgOpacity = Math.max(0.62, 1 - progress * 0.34);
        headerFgRef.current.style.transform = `translate3d(0, ${fgShiftY.toFixed(1)}px, 0)`;
        headerFgRef.current.style.opacity = fgOpacity.toFixed(3);
      }
      if (headerLineRef.current) {
        headerLineRef.current.style.transform = `scaleX(${progress.toFixed(3)})`;
      }
    };

    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(applyParallax);
    };

    applyParallax();

    const target: HTMLElement | Window = scrollContainer || window;
    target.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    motionQuery?.addEventListener('change', scheduleUpdate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      target.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      motionQuery?.removeEventListener('change', scheduleUpdate);
    };
  }, [slug, theaterMode, film?.youtubevideoid]);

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

  const sendYouTubeCommand = useCallback(
    (func: string) => {
      if (activeTab !== 'video' || !mediaIframeRef.current?.contentWindow) return;
      try {
        mediaIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func, args: [] }),
          'https://www.youtube.com'
        );
      } catch {
        // Ignore cross-origin frame command failures
      }
    },
    [activeTab]
  );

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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (document.querySelector('[data-shortcuts-dialog="true"]')) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const lower = e.key.toLowerCase();
      if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        cycleTab(1);
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        cycleTab(-1);
      } else if (e.key === 'ArrowRight' && nextFilm) {
        e.preventDefault();
        navigate(`/films/${getProjectSlug(nextFilm)}`);
      } else if (e.key === 'ArrowLeft' && prevFilm) {
        e.preventDefault();
        navigate(`/films/${getProjectSlug(prevFilm)}`);
      } else if (lower === 'a') {
        e.preventDefault();
        toggleAutoPlay();
      } else if (lower === 'l') {
        e.preventDefault();
        toggleAmbient();
      } else if (lower === 't') {
        e.preventDefault();
        toggleTheaterMode();
      } else if (lower === 'c' && film?.isDirectorsCut) {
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
    cycleTab,
    toggleAutoPlay,
    toggleAmbient,
    toggleTheaterMode,
    toggleCommentary,
    film?.isDirectorsCut,
    activeTab,
    isVideoPlaying,
    sendYouTubeCommand,
    navigate,
    prevFilm,
    nextFilm,
  ]);

  const updateReadingProgress = useCallback(() => {
    const descEl = descScrollRef.current;
    if (descEl && descEl.scrollHeight > descEl.clientHeight + 2) {
      const maxInner = descEl.scrollHeight - descEl.clientHeight;
      const pct = (descEl.scrollTop / maxInner) * 100;
      setReadingProgress(Math.min(100, Math.max(0, Math.round(pct))));
      return;
    }
    setReadingProgress(100);
  }, []);

  useEffect(() => {
    if (descScrollRef.current) descScrollRef.current.scrollTop = 0;
    const frame = window.requestAnimationFrame(() => updateReadingProgress());
    window.addEventListener('resize', updateReadingProgress);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateReadingProgress);
    };
  }, [film?.description, film?.title, activeTab, updateReadingProgress]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : `/films/${slug}`;

  const seoMeta = useMemo(() => {
    if (!film) return null;
    return buildFilmMeta(film, origin, pathname);
  }, [film, origin, pathname]);

  const shareUrl = useMemo(() => {
    if (seoMeta?.canonicalUrl) return seoMeta.canonicalUrl;
    if (typeof window !== 'undefined') return window.location.href;
    return `/films/${slug}`;
  }, [seoMeta?.canonicalUrl, slug]);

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
    if (!film) return;
    const shortTitle = film.title.split('|')[0].trim();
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
        if (err instanceof Error && err.name === 'AbortError') return;
        setWebShareSupported(false);
      }
    } else {
      setWebShareSupported(false);
    }

    const copied = await copyProjectUrlToClipboard();
    if (copied) {
      markFeedback('copied');
    }
  }, [film, shareUrl, copyProjectUrlToClipboard]);

  const relatedFilms = useMemo(
    () => (film ? computeRelatedFilms(film, allProjects, 3) : []),
    [film, allProjects]
  );

  const descriptionReadTime = useMemo(
    () => computeDescriptionReadTime(film?.description),
    [film?.description]
  );

  const technicalSpecs = useMemo(
    () => (film ? extractTechnicalSpecs(film, credits, descriptionReadTime) : []),
    [film, credits, descriptionReadTime]
  );

  if (!film || !seoMeta) {
    return (
      <>
        <Helmet>
          <title>Film Not Found | Hussain Ahmad</title>
          <meta
            name="description"
            content="The requested short film could not be found in Hussain Ahmad's portfolio archive."
          />
          <meta name="robots" content="noindex" />
        </Helmet>
        <div className="py-24 max-w-4xl space-y-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Selected Works</span>
          </Link>
          <h1 className="font-display text-3xl md:text-5xl uppercase tracking-tight text-ink">
            Film Not Found
          </h1>
          <p className="text-ink-dim max-w-lg leading-relaxed">
            This film link may have been moved or unpublished. Explore all available works in the main archive.
          </p>
        </div>
      </>
    );
  }

  const shortTitle = film.title.split('|')[0].trim();
  const formattedDateAdded = formatDisplayDate(film.dateAdded);
  const watchTime = getWatchTimeLabel(film);

  const activeMedia = (() => {
    if (activeTab === 'script' && scriptId) {
      return {
        url: `https://drive.google.com/file/d/${scriptId}/preview`,
        externalUrl: film.scriptpdfurl || '',
        frameTitle: `${shortTitle} Script`,
        allow: 'autoplay',
      };
    }
    if (activeTab === 'storyboard' && storyboardId) {
      return {
        url: `https://drive.google.com/file/d/${storyboardId}/preview`,
        externalUrl: film.storyboardpdfurl || '',
        frameTitle: `${shortTitle} Storyboard`,
        allow: 'autoplay',
      };
    }
    return {
      url: `https://www.youtube.com/embed/${film.youtubevideoid}?autoplay=${autoPlayEnabled ? 1 : 0}&rel=0&enablejsapi=1`,
      externalUrl: `https://www.youtube.com/watch?v=${film.youtubevideoid}`,
      frameTitle: `${shortTitle} Final Cut`,
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
    };
  })();

  return (
    <>
      <Helmet>
        <title>{seoMeta.pageTitle}</title>
        <meta name="description" content={seoMeta.description} />
        <link rel="canonical" href={seoMeta.canonicalUrl} />

        <meta property="og:type" content="video.movie" />
        <meta property="og:site_name" content="Hussain Ahmad | Filmmaker Portfolio" />
        <meta property="og:title" content={seoMeta.pageTitle} />
        <meta property="og:description" content={seoMeta.description} />
        <meta property="og:image" content={seoMeta.imageUrl} />
        <meta property="og:url" content={seoMeta.canonicalUrl} />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={seoMeta.pageTitle} />
        <meta name="twitter:description" content={seoMeta.description} />
        <meta name="twitter:image" content={seoMeta.imageUrl} />

        <script type="application/ld+json">{JSON.stringify(seoMeta.jsonLd)}</script>
      </Helmet>

      {/* Ambient Lighting Backdrop Canvas */}
      <AmbientVisualizer
        youtubeVideoId={film.youtubevideoid}
        playbackRatio={playbackRatio}
        isPlaying={isVideoPlaying}
        enabled={ambientEnabled}
        variant="backdrop"
      />

      <article
        className={`relative z-10 py-8 md:py-12 space-y-8 transition-[max-width] duration-300 ${
          theaterMode ? 'max-w-none' : 'max-w-6xl'
        }`}
      >
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-ink-faint">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink transition-colors whitespace-nowrap"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Selected Works</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={watchlist.has(getProjectSlug(film))}
              onClick={() => watchlist.toggle(getProjectSlug(film))}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                watchlist.has(getProjectSlug(film))
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <Bookmark
                size={12}
                fill={watchlist.has(getProjectSlug(film)) ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{watchlist.has(getProjectSlug(film)) ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={autoPlayEnabled}
              onClick={toggleAutoPlay}
              title={
                autoPlayEnabled
                  ? 'Automatic video playback enabled (A)'
                  : 'Automatic video playback disabled (A)'
              }
              className={`inline-flex items-center gap-2 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              aria-pressed={ambientEnabled}
              onClick={toggleAmbient}
              title="Toggle subtle blurred canvas ambient lighting (L)"
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ambientEnabled
                  ? 'border-accent/55 text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <Aperture size={12} className={ambientEnabled ? 'text-accent' : ''} aria-hidden="true" />
              <span>Ambient: {ambientEnabled ? 'On' : 'Off'}</span>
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
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                theaterMode
                  ? 'border-accent/60 text-accent bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              {theaterMode ? (
                <Minimize2 size={12} aria-hidden="true" />
              ) : (
                <Maximize2 size={12} aria-hidden="true" />
              )}
              <span>{theaterMode ? 'Exit Theater' : 'Theater'}</span>
            </button>

            {film.isDirectorsCut && (
              <button
                type="button"
                aria-pressed={commentaryEnabled}
                onClick={toggleCommentary}
                title={
                  commentaryEnabled
                    ? "Hide Director's Cut audio commentary track (C)"
                    : "Open Director's Cut audio commentary track (C)"
                }
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  commentaryEnabled
                    ? 'border-accent text-accent bg-accent/15'
                    : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                }`}
              >
                <Headphones size={12} aria-hidden="true" />
                <span>Commentary: {commentaryEnabled ? 'On' : 'Off'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Film Header with Subtle Parallax Scroll Depth */}
        <header
          ref={headerRef}
          className={`relative overflow-hidden border border-ink-faint bg-[#111114] ${
            theaterMode ? 'px-5 py-5 md:px-7 md:py-6' : 'px-6 py-8 md:px-10 md:py-12'
          }`}
        >
          {!theaterMode && (
            <>
              <div
                ref={headerBgRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 will-change-transform origin-center"
                style={{ transform: 'translate3d(0, 0px, 0) scale(1.05)' }}
              >
                {!headerThumbError ? (
                  <img
                    src={`https://img.youtube.com/vi/${film.youtubevideoid}/maxresdefault.jpg`}
                    alt=""
                    referrerPolicy="no-referrer"
                    decoding="async"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src.includes('maxresdefault.jpg')) {
                        target.src = `https://img.youtube.com/vi/${film.youtubevideoid}/hqdefault.jpg`;
                      } else {
                        setHeaderThumbError(true);
                      }
                    }}
                    className="w-full h-full object-cover opacity-32 blur-[1px]"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1d1d22] via-[#121216] to-[#0c0c0e]" />
                )}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0c0c0e]/95 via-[#0c0c0e]/78 to-[#0c0c0e]/52"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0c0c0e] via-transparent to-[#0c0c0e]/45"
              />
            </>
          )}

          <div
            ref={headerFgRef}
            className="relative z-10 space-y-4 will-change-transform"
          >
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-dim tabular-nums">
              <span className="text-accent uppercase tracking-[0.16em]">
                Release / {film.year}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} aria-hidden="true" />
                <span>Watch Time ~{watchTime}</span>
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
              {filmMetrics && filmMetrics.views > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {filmMetrics.views.toLocaleString('en-US')}{' '}
                    {filmMetrics.views === 1 ? 'view' : 'views'}
                  </span>
                </>
              )}
              {film.isDirectorsCut && (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-accent/15 border border-accent text-accent font-mono text-[0.65rem] uppercase tracking-[0.14em] whitespace-nowrap shrink-0"
                  title="Director's Cut Edition"
                >
                  <Scissors size={11} className="shrink-0" aria-hidden="true" />
                  <span>Director&apos;s Cut</span>
                </span>
              )}
            </div>

            <h1 className="font-display text-[clamp(1.5rem,4.2vw,3.5rem)] leading-[0.95] tracking-[-0.04em] uppercase text-ink break-words [overflow-wrap:anywhere] max-w-full [text-wrap:balance]">
              <BreakableTitle text={film.title} />
            </h1>
          </div>

          {!theaterMode && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-transparent z-20"
            >
              <div
                ref={headerLineRef}
                className="h-full bg-accent origin-left will-change-transform"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
          )}
        </header>

        {/* Full Cinema Viewer Card matching ProjectLightbox */}
        <section
          aria-label="Film playback and production artifacts"
          className={`bg-[#151518] border flex flex-col overflow-hidden shadow-2xl transition-colors duration-500 ${
            ambientEnabled ? 'border-ink/25' : 'border-ink-faint'
          }`}
        >
          {/* Viewer Top Tabs & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-ink-faint bg-[#151518]">
            <div
              className="flex items-center gap-1.5 overflow-x-auto max-w-full"
              role="tablist"
              aria-label="Project artifacts"
            >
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

            {activeMedia.externalUrl && (
              <a
                href={activeMedia.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Source</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
          </div>

          {!theaterMode && (
            <>
              <FestivalLaurels
                selections={selections}
                year={film.year}
                projectTitle={shortTitle}
              />

              {/* Technical Metadata Strip + Web Share & Copy URL */}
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

                  <button
                    type="button"
                    onClick={() => {
                      setPressKitOpen(true);
                      void recordFilmMetricEvent(film, 'pressKitOpen').then((updated) => {
                        if (updated) setFilmMetrics(updated);
                      });
                    }}
                    aria-label={`Open printable one-sheet press kit for ${shortTitle}`}
                    className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.1em] border border-accent/60 text-accent hover:bg-accent hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer size={11} aria-hidden="true" />
                    <span>Press Kit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    aria-label={`Show QR code for ${shortTitle}`}
                    className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <QrCode size={11} aria-hidden="true" />
                    <span>QR</span>
                  </button>
                </div>
              </div>

              {activeTab !== 'details' && (
                <ProjectStats youtubeVideoId={film.youtubevideoid} compact />
              )}
            </>
          )}

          {activeTab === 'details' ? (
            <div className="bg-[#0f0f12] p-5 md:p-10 space-y-10">
              <div className="border-b border-ink-faint pb-8 space-y-5">
                <div className="max-w-2xl space-y-3">
                  <div
                    ref={descScrollRef}
                    onScroll={updateReadingProgress}
                    className="max-h-56 overflow-y-auto pr-2"
                  >
                    <p className="text-base text-ink/85 leading-relaxed whitespace-pre-line">
                      {film.description}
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

                {film.directorNote && (
                  <div className="pt-2">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block mb-1.5">
                      Director&apos;s Note
                    </span>
                    <p className="text-sm text-ink-dim leading-relaxed max-w-2xl">
                      {film.directorNote}
                    </p>
                  </div>
                )}
              </div>

              <ProjectStats youtubeVideoId={film.youtubevideoid} />

              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                    Cast &amp; Crew
                  </h2>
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
                    {credits.map((credit, idx) => {
                      const canLinkPerson = isPersonCredit(credit);
                      return (
                        <div
                          key={`${credit.role}-${credit.name}-${idx}`}
                          className="py-4 sm:pr-6 border-b border-ink-faint"
                        >
                          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-1 tabular-nums">
                            {String(idx + 1).padStart(2, '0')} · {credit.role}
                          </span>
                          {canLinkPerson ? (
                            <Link
                              to={`/crew?person=${encodeURIComponent(slugifyPersonName(credit.name))}`}
                              className="group inline-flex items-center gap-1.5 font-sans text-sm md:text-base text-ink hover:text-accent transition-colors font-medium break-words"
                            >
                              <span>{credit.name}</span>
                              <ArrowUpRight
                                size={13}
                                className="text-ink-dim/70 group-hover:text-accent transition-colors shrink-0"
                                aria-hidden="true"
                              />
                            </Link>
                          ) : (
                            <span className="font-sans text-sm md:text-base text-ink font-medium break-words">
                              {credit.name}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div
              className={`aspect-video w-full bg-black relative overflow-hidden flex flex-col ${
                ambientEnabled ? 'sm:p-2.5' : ''
              }`}
            >
              <AmbientVisualizer
                youtubeVideoId={film.youtubevideoid}
                playbackRatio={playbackRatio}
                isPlaying={isVideoPlaying}
                enabled={ambientEnabled}
                variant="frame"
              />
              <div className="relative z-10 flex-1 w-full bg-black border border-ink/15 shadow-[0_0_48px_rgba(0,0,0,0.92)] overflow-hidden">
                <iframe
                  ref={mediaIframeRef}
                  key={`${film.youtubevideoid}-${activeTab}-${autoPlayEnabled ? 'auto' : 'manual'}`}
                  src={activeMedia.url}
                  onLoad={() => {
                    if (activeTab !== 'video' || !mediaIframeRef.current?.contentWindow) return;
                    try {
                      mediaIframeRef.current.contentWindow.postMessage(
                        JSON.stringify({ event: 'listening', id: film.youtubevideoid }),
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
          {film.isDirectorsCut && commentaryEnabled && (
            <CommentaryTrackBar
              title={shortTitle}
              commentaryAudioUrl={film.commentaryAudioUrl}
              directorNote={film.directorNote}
              description={film.description}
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

          {/* Related Films Strip inside Viewer */}
          {!theaterMode && relatedFilms.length > 0 && (
            <section
              aria-label="Related Films"
              className="px-4 py-3 border-t border-ink-faint bg-[#111114]"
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
                  const relatedSlug = getProjectSlug(related);
                  return (
                    <Link
                      key={`${related.youtubevideoid}-${related.title}`}
                      to={`/films/${relatedSlug}`}
                      className="group flex items-center gap-2.5 p-2 bg-[#151518] border border-ink-faint hover:border-ink transition-colors text-left min-w-0"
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
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Footer Bar with Key Hints */}
          <div className="px-4 py-2 border-t border-ink-faint bg-[#151518] flex flex-wrap items-center justify-between gap-2 text-[0.65rem] font-mono text-ink-dim">
            <span>
              Space / K Play · M Mute · A Autoplay · L Ambient · T Theater
              {film.isDirectorsCut ? ' · C Commentary' : ''} · ← / → Tabs
            </span>
            {activeTab !== 'details' && (
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className="text-ink hover:text-accent transition-colors cursor-pointer underline underline-offset-4 whitespace-nowrap tabular-nums"
              >
                View Cast &amp; Crew{credits.length > 0 ? ` (${credits.length})` : ''}
              </button>
            )}
          </div>
        </section>

        {/* Full Synopsis, Director's Note & Stats below the player when not in Details tab */}
        {!theaterMode && activeTab !== 'details' && (
          <section className="space-y-10 pt-2">
            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 pb-8 border-b border-ink-faint">
              <div className="space-y-3">
                <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                  Synopsis
                </h2>
                <div
                  ref={descScrollRef}
                  onScroll={updateReadingProgress}
                  className="max-h-56 overflow-y-auto pr-2"
                >
                  <p className="text-base text-ink/85 leading-relaxed whitespace-pre-line max-w-2xl">
                    {film.description}
                  </p>
                </div>
                <div className="space-y-1.5 pt-1 max-w-md">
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

              {film.directorNote && (
                <div className="space-y-2.5">
                  <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim">
                    Director&apos;s Note
                  </h2>
                  <p className="text-sm text-ink-dim leading-relaxed">{film.directorNote}</p>
                </div>
              )}
            </div>

            <ProjectStats youtubeVideoId={film.youtubevideoid} />

            {/* Cast & Crew Section */}
            <div className="space-y-5">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                  Cast &amp; Crew
                </h2>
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
                  {credits.map((credit, idx) => {
                    const canLinkPerson = isPersonCredit(credit);
                    return (
                      <div
                        key={`${credit.role}-${credit.name}-${idx}`}
                        className="py-4 sm:pr-6 border-b border-ink-faint"
                      >
                        <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-1 tabular-nums">
                          {String(idx + 1).padStart(2, '0')} · {credit.role}
                        </span>
                        {canLinkPerson ? (
                          <Link
                            to={`/crew?person=${encodeURIComponent(slugifyPersonName(credit.name))}`}
                            className="group inline-flex items-center gap-1.5 font-sans text-sm md:text-base text-ink hover:text-accent transition-colors font-medium break-words"
                          >
                            <span>{credit.name}</span>
                            <ArrowUpRight
                              size={13}
                              className="text-ink-dim/70 group-hover:text-accent transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        ) : (
                          <span className="font-sans text-sm md:text-base text-ink font-medium break-words">
                            {credit.name}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Selections & Companion Links */}
        {!theaterMode &&
          (selections.length > 0 ||
            film.substackurl ||
            film.scriptpdfurl ||
            film.storyboardpdfurl) && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-ink-faint">
              {selections.length > 0 && (
                <div>
                  <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim mb-3">
                    Selections &amp; Highlights
                  </h2>
                  <ul className="space-y-2 font-mono text-xs text-ink/90">
                    {selections.map((sel) => (
                      <li key={sel} className="flex items-start gap-2">
                        <span className="text-accent" aria-hidden="true">
                          ·
                        </span>
                        <span>{sel}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim mb-3">
                  Companion Links
                </h2>
                <div className="flex flex-wrap gap-2">
                  {film.substackurl && (
                    <a
                      href={film.substackurl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                    >
                      <span>Project Substack</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                  {film.scriptpdfurl && (
                    <a
                      href={film.scriptpdfurl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                    >
                      <span>Open Script</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                  {film.storyboardpdfurl && (
                    <a
                      href={film.storyboardpdfurl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                    >
                      <span>Open Storyboard</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </section>
          )}

        {/* Previous / Next Film Navigation Bar */}
        {(prevFilm || nextFilm) && (
          <nav
            aria-label="Previous and next films"
            className="pt-8 border-t border-ink-faint"
          >
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
              {prevFilm ? (
                <Link
                  to={`/films/${getProjectSlug(prevFilm)}`}
                  className="group bg-[#151518] border border-ink-faint hover:border-accent p-4 flex items-center gap-4 transition-colors min-w-0"
                >
                  <div className="w-20 aspect-video bg-[#0c0c0e] border border-ink-faint overflow-hidden shrink-0 hidden sm:block">
                    <img
                      src={`https://img.youtube.com/vi/${prevFilm.youtubevideoid}/hqdefault.jpg`}
                      alt={`${prevFilm.title.split('|')[0].trim()} still`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover opacity-75 group-hover:opacity-100 group-hover:scale-[1.04] transition-[opacity,transform] duration-300"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim group-hover:text-accent transition-colors">
                      <ArrowLeft size={11} aria-hidden="true" />
                      <span>Previous Film</span>
                      <span className="hidden sm:inline text-ink-dim/60">· ←</span>
                    </span>
                    <p className="font-display text-sm sm:text-base uppercase tracking-tight text-ink truncate mt-1">
                      {prevFilm.title.split('|')[0].trim()}
                    </p>
                    <span className="font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-dim tabular-nums block mt-0.5">
                      {prevFilm.year} · {prevFilm.duration || 'Short Film'}
                    </span>
                  </div>
                </Link>
              ) : (
                <div className="hidden md:block" aria-hidden="true" />
              )}

              <Link
                to="/"
                className="flex md:flex-col items-center justify-center gap-1.5 px-5 py-3 border border-ink-faint bg-[#121215] hover:border-ink text-ink-dim hover:text-ink transition-colors font-mono text-[0.6rem] uppercase tracking-[0.14em] whitespace-nowrap"
              >
                <span className="tabular-nums text-accent">
                  {currentOrderIndex >= 0
                    ? `${String(currentOrderIndex + 1).padStart(2, '0')} / ${String(orderedArchive.length).padStart(2, '0')}`
                    : 'Archive'}
                </span>
                <span>All Films</span>
                <span className="hidden md:inline text-[0.52rem] text-ink-dim/70 tracking-[0.1em]">
                  ← → Films · Shift+Arrows Tabs
                </span>
              </Link>

              {nextFilm ? (
                <Link
                  to={`/films/${getProjectSlug(nextFilm)}`}
                  className="group bg-[#151518] border border-ink-faint hover:border-accent p-4 flex items-center justify-end gap-4 text-right transition-colors min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center justify-end gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim group-hover:text-accent transition-colors">
                      <span className="hidden sm:inline text-ink-dim/60">→ ·</span>
                      <span>Next Film</span>
                      <ArrowRight size={11} aria-hidden="true" />
                    </span>
                    <p className="font-display text-sm sm:text-base uppercase tracking-tight text-ink truncate mt-1">
                      {nextFilm.title.split('|')[0].trim()}
                    </p>
                    <span className="font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-dim tabular-nums block mt-0.5">
                      {nextFilm.year} · {nextFilm.duration || 'Short Film'}
                    </span>
                  </div>
                  <div className="w-20 aspect-video bg-[#0c0c0e] border border-ink-faint overflow-hidden shrink-0 hidden sm:block">
                    <img
                      src={`https://img.youtube.com/vi/${nextFilm.youtubevideoid}/hqdefault.jpg`}
                      alt={`${nextFilm.title.split('|')[0].trim()} still`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover opacity-75 group-hover:opacity-100 group-hover:scale-[1.04] transition-[opacity,transform] duration-300"
                    />
                  </div>
                </Link>
              ) : (
                <div className="hidden md:block" aria-hidden="true" />
              )}
            </div>
          </nav>
        )}
      </article>

      <QrCodeModal
        isOpen={qrOpen}
        url={shareUrl}
        title={shortTitle}
        subtitle={`Scan to open ${shortTitle} (${film.year}) directly.`}
        downloadName={getProjectSlug(film)}
        onClose={() => setQrOpen(false)}
      />

      <FilmPressKitModal
        isOpen={pressKitOpen}
        film={film}
        credits={credits}
        shareUrl={shareUrl}
        watchTime={watchTime}
        formattedDateAdded={formattedDateAdded}
        metrics={filmMetrics}
        onClose={() => setPressKitOpen(false)}
        onDownloaded={() => {
          void recordFilmMetricEvent(film, 'pressKitDownload').then((updated) => {
            if (updated) setFilmMetrics(updated);
          });
        }}
      />
    </>
  );
}
