import { Helmet } from 'react-helmet-async';
import { projects as baselineProjects, project } from './data/projects';
import Projectcard, { getProjectAnchorId } from './components/projectcard';
import ProjectLightbox from './components/project-lightbox';
import ReleaseTimeline from './components/release-timeline';
import LaurelsMarquee from './components/laurels-marquee';
import UpcomingSlate from './components/upcoming-slate';
import FeaturedHeroShowcase from './components/featured-hero-showcase';
import HoverTeaserPreview from './components/hover-teaser-preview';
import TeaserPreviewModal from './components/teaser-preview-modal';
import { BreakableTitle } from './components/breakable-title';
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  ArrowUpDown,
  RotateCcw,
  Play,
  ArrowUpRight,
  Scissors,
  FileText,
  Film,
  LayoutGrid,
  LayoutList,
  Layers,
  Headphones,
  Link2,
  Check,
  Bookmark,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { hasOpenModal, isEditableTarget, isInteractiveElement } from './utils/keyboard';
import { extractdriveid } from './utils/helpers';
import { normalizeFormatBucket } from './utils/film-viewer';
import { getProjectSlug } from './utils/seo';
import { copyFilmShareLink } from './utils/crew';
import {
  playArchiveClick,
  readUiSoundEnabled,
  subscribeUiSoundChange,
  writeUiSoundEnabled,
} from './utils/sound';
import { useWatchlist } from './context/watchlist-context';

type SortOption =
  | 'year-desc'
  | 'year-asc'
  | 'title-asc'
  | 'title-desc'
  | 'date-desc'
  | 'date-asc';

interface YouTubeFeedResponse {
  ok?: boolean;
  videos?: Array<{
    videoId: string;
    title: string;
    year: number;
    dateAdded: string;
    description: string;
    url: string;
  }>;
}

export default function Page() {
  const location = useLocation();
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedFormat, setSelectedFormat] = useState<string>('all');
  const [onlyDirectorsCut, setOnlyDirectorsCut] = useState<boolean>(false);
  const [onlyWithScript, setOnlyWithScript] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOption>('year-desc');
  const [archiveView, setArchiveView] = useState<'editorial' | 'grid'>(() => {
    try {
      return window.localStorage.getItem('portfolio:archive-view') === 'grid'
        ? 'grid'
        : 'editorial';
    } catch {
      return 'editorial';
    }
  });
  const [modalProject, setModalProject] = useState<project | null>(null);
  const [teaserProject, setTeaserProject] = useState<project | null>(null);
  const [hoveredGridId, setHoveredGridId] = useState<string | null>(null);
  const [watchGlowGridId, setWatchGlowGridId] = useState<string | null>(null);
  const [activeArchiveIndex, setActiveArchiveIndex] = useState<number | null>(null);
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const metricsRowRef = useRef<HTMLDivElement>(null);
  const [metricsInView, setMetricsInView] = useState(false);
  const [copiedGridSlug, setCopiedGridSlug] = useState<string | null>(null);
  const yearGroupRef = useRef<HTMLDivElement>(null);
  const yearButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [yearThumb, setYearThumb] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    ready: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, ready: false });
  const viewGroupRef = useRef<HTMLDivElement>(null);
  const viewButtonRefs = useRef<Record<'editorial' | 'grid', HTMLButtonElement | null>>({
    editorial: null,
    grid: null,
  });
  const [viewThumb, setViewThumb] = useState<{
    x: number;
    width: number;
    height: number;
    ready: boolean;
  }>({ x: 0, width: 0, height: 0, ready: false });
  const [uiSoundEnabled, setUiSoundEnabled] = useState<boolean>(() => readUiSoundEnabled());
  const watchlist = useWatchlist();

  useEffect(() => {
    return subscribeUiSoundChange((enabled) => {
      setUiSoundEnabled(enabled);
    });
  }, []);

  const toggleUiSound = useCallback(() => {
    const next = !uiSoundEnabled;
    setUiSoundEnabled(next);
    writeUiSoundEnabled(next);
    if (next) {
      playArchiveClick('tab', true);
    }
  }, [uiSoundEnabled]);

  const handleCopyGridLink = useCallback(async (proj: project) => {
    const ok = await copyFilmShareLink(proj);
    if (!ok) return;
    const slug = getProjectSlug(proj);
    setCopiedGridSlug(slug);
    window.setTimeout(() => {
      setCopiedGridSlug((prev) => (prev === slug ? null : prev));
    }, 2000);
  }, []);

  useEffect(() => {
    const node = metricsRowRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setMetricsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMetricsInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('portfolio:archive-view', archiveView);
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }, [archiveView]);

  useEffect(() => {
    const q = query(collection(db, 'projects'), where('published', '==', true));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: project[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Omit<project, 'id'>;
          return {
            id: docSnap.id,
            ...data,
          };
        });
        setDbProjects(loaded);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'projects');
      }
    );

    return () => unsubscribe();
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
    const baseList = dbProjects && dbProjects.length > 0 ? dbProjects : baselineProjects;
    const knownVideoIds = new Set(baseList.map((p) => p.youtubevideoid));
    const newSynced = youtubeVideos.filter((v) => !knownVideoIds.has(v.youtubevideoid));
    return [...baseList, ...newSynced];
  }, [dbProjects, youtubeVideos]);

  const featuredProject = useMemo(
    () => allProjects.find((p) => p.featured) || allProjects[0] || baselineProjects[0],
    [allProjects]
  );

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(allProjects.map((p) => p.year)));
    return years.sort((a, b) => b - a);
  }, [allProjects]);

  const yearCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const proj of allProjects) {
      counts.set(proj.year, (counts.get(proj.year) || 0) + 1);
    }
    return counts;
  }, [allProjects]);

  const totalRuntimeMinutes = useMemo(() => {
    return allProjects.reduce((sum, proj) => {
      const match = proj.duration?.match(/\d+/);
      return sum + (match ? Number(match[0]) : 8);
    }, 0);
  }, [allProjects]);

  const availableFormats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const proj of allProjects) {
      const bucket = normalizeFormatBucket(proj);
      if (bucket) {
        counts.set(bucket, (counts.get(bucket) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [allProjects]);

  const directorsCutCount = useMemo(
    () => allProjects.filter((proj) => Boolean(proj.isDirectorsCut)).length,
    [allProjects]
  );

  const scriptCount = useMemo(
    () =>
      allProjects.filter((proj) => Boolean(proj.scriptpdfurl && extractdriveid(proj.scriptpdfurl)))
        .length,
    [allProjects]
  );

  const filteredAndSortedProjects = useMemo(() => {
    const filtered = allProjects.filter((proj) => {
      if (selectedYear !== 'all' && proj.year !== selectedYear) return false;
      if (onlyDirectorsCut && !proj.isDirectorsCut) return false;
      if (onlyWithScript && !(proj.scriptpdfurl && extractdriveid(proj.scriptpdfurl))) return false;
      if (selectedFormat !== 'all' && normalizeFormatBucket(proj) !== selectedFormat) return false;
      return true;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'year-asc':
          return a.year - b.year || a.title.localeCompare(b.title);
        case 'year-desc':
          return b.year - a.year || new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();
        case 'title-asc':
          return a.title.localeCompare(b.title);
        case 'title-desc':
          return b.title.localeCompare(a.title);
        case 'date-desc':
          return new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();
        case 'date-asc':
          return new Date(a.dateAdded).getTime() - new Date(b.dateAdded).getTime();
        default:
          return 0;
      }
    });

    return filtered;
  }, [allProjects, selectedYear, selectedFormat, onlyDirectorsCut, onlyWithScript, sortBy]);

  const hasAttributeFilters =
    selectedFormat !== 'all' || onlyDirectorsCut || onlyWithScript;
  const isFilteredOrCustomSorted =
    selectedYear !== 'all' || hasAttributeFilters || sortBy !== 'year-desc';

  const clearFiltersOnly = useCallback(() => {
    setSelectedYear('all');
    setSelectedFormat('all');
    setOnlyDirectorsCut(false);
    setOnlyWithScript(false);
  }, []);

  const resetControls = () => {
    playArchiveClick('tab', uiSoundEnabled);
    clearFiltersOnly();
    setSortBy('year-desc');
  };

  const scrollToElement = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const [pendingLocateAnchor, setPendingLocateAnchor] = useState<string | null>(null);

  useEffect(() => {
    setActiveArchiveIndex(null);
  }, [selectedYear, selectedFormat, onlyDirectorsCut, onlyWithScript, sortBy]);

  useEffect(() => {
    const targetAnchor = pendingLocateAnchor || location.hash.replace(/^#/, '');
    if (!targetAnchor) return;

    const matchingIdx = filteredAndSortedProjects.findIndex(
      (proj) => getProjectAnchorId(proj.title) === targetAnchor
    );
    if (matchingIdx !== -1) {
      setActiveArchiveIndex(matchingIdx);
      setPendingLocateAnchor(null);
      const timer = window.setTimeout(() => scrollToElement(targetAnchor), 60);
      return () => window.clearTimeout(timer);
    }

    const existsInAll = allProjects.some(
      (proj) => getProjectAnchorId(proj.title) === targetAnchor
    );
    if (existsInAll && (selectedYear !== 'all' || hasAttributeFilters)) {
      setPendingLocateAnchor(targetAnchor);
      clearFiltersOnly();
    }
  }, [
    pendingLocateAnchor,
    location.hash,
    filteredAndSortedProjects,
    allProjects,
    selectedYear,
    hasAttributeFilters,
    clearFiltersOnly,
    scrollToElement,
  ]);

  useEffect(() => {
    const handleLocate = (e: Event) => {
      const detail = (e as CustomEvent<{ anchor?: string }>).detail;
      const anchor = detail?.anchor;
      if (!anchor) return;
      const idx = filteredAndSortedProjects.findIndex(
        (proj) => getProjectAnchorId(proj.title) === anchor
      );
      if (idx !== -1) {
        setActiveArchiveIndex(idx);
        scrollToElement(anchor);
      } else {
        setPendingLocateAnchor(anchor);
        clearFiltersOnly();
      }
    };

    window.addEventListener('portfolio:locate-archive', handleLocate);
    return () => window.removeEventListener('portfolio:locate-archive', handleLocate);
  }, [filteredAndSortedProjects, clearFiltersOnly, scrollToElement]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (modalProject || hasOpenModal()) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === 'Escape') {
        if (activeArchiveIndex !== null) {
          setActiveArchiveIndex(null);
        }
        return;
      }

      if (filteredAndSortedProjects.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx =
          activeArchiveIndex === null
            ? 0
            : Math.min(filteredAndSortedProjects.length - 1, activeArchiveIndex + 1);
        setActiveArchiveIndex(nextIdx);
        scrollToElement(getProjectAnchorId(filteredAndSortedProjects[nextIdx].title));
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx =
          activeArchiveIndex === null
            ? filteredAndSortedProjects.length - 1
            : Math.max(0, activeArchiveIndex - 1);
        setActiveArchiveIndex(prevIdx);
        scrollToElement(getProjectAnchorId(filteredAndSortedProjects[prevIdx].title));
      } else if (e.key === 'Enter' && activeArchiveIndex !== null) {
        if (isInteractiveElement(e.target)) return;
        const chosen = filteredAndSortedProjects[activeArchiveIndex];
        if (chosen) {
          e.preventDefault();
          setModalProject(chosen);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredAndSortedProjects, activeArchiveIndex, modalProject, scrollToElement]);

  const measureYearThumb = useCallback(() => {
    const key = selectedYear === 'all' ? 'all' : String(selectedYear);
    const btn = yearButtonRefs.current[key];
    if (!btn) {
      setYearThumb((prev) => ({ ...prev, ready: false }));
      return;
    }
    setYearThumb({
      x: btn.offsetLeft,
      y: btn.offsetTop,
      width: btn.offsetWidth,
      height: btn.offsetHeight,
      ready: true,
    });
  }, [selectedYear]);

  const measureViewThumb = useCallback(() => {
    const btn = viewButtonRefs.current[archiveView];
    if (!btn) {
      setViewThumb((prev) => ({ ...prev, ready: false }));
      return;
    }
    setViewThumb({
      x: btn.offsetLeft,
      width: btn.offsetWidth,
      height: btn.offsetHeight,
      ready: true,
    });
  }, [archiveView]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(measureYearThumb);
    const container = yearGroupRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measureYearThumb);
      return () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('resize', measureYearThumb);
      };
    }
    const observer = new ResizeObserver(() => measureYearThumb());
    observer.observe(container);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [measureYearThumb, availableYears, allProjects.length]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(measureViewThumb);
    const container = viewGroupRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measureViewThumb);
      return () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('resize', measureViewThumb);
      };
    }
    const observer = new ResizeObserver(() => measureViewThumb());
    observer.observe(container);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [measureViewThumb]);

  const activeFilterLabels = useMemo(() => {
    const labels: string[] = [];
    if (selectedYear !== 'all') labels.push(String(selectedYear));
    if (onlyDirectorsCut) labels.push("Director's Cut");
    if (onlyWithScript) labels.push('Has Script');
    if (selectedFormat !== 'all') labels.push(selectedFormat);
    if (sortBy !== 'year-desc') {
      const sortNames: Record<SortOption, string> = {
        'year-desc': 'Newest First',
        'year-asc': 'Oldest First',
        'title-asc': 'Title A–Z',
        'title-desc': 'Title Z–A',
        'date-desc': 'Recently Added',
        'date-asc': 'Earliest Added',
      };
      labels.push(sortNames[sortBy]);
    }
    return labels;
  }, [selectedYear, onlyDirectorsCut, onlyWithScript, selectedFormat, sortBy]);

  const archiveTransitionKey = `${archiveView}-${selectedYear}-${selectedFormat}-${onlyDirectorsCut ? 'dc' : 'all'}-${onlyWithScript ? 'sc' : 'all'}-${sortBy}`;

  return (
    <>
      <Helmet>
        <title>Hussain Ahmad – Filmmaker Portfolio &amp; Selected Works</title>
        <meta
          name="description"
          content="Explore independent short films, screenplays, storyboards, and press kit materials directed by Hussain Ahmad. Book directing or festival inquiries."
        />
        <link
          rel="canonical"
          href={
            typeof window !== 'undefined'
              ? `${window.location.origin}/`
              : '/'
          }
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Hussain Ahmad – Filmmaker Portfolio & Selected Works" />
        <meta
          property="og:description"
          content="Explore independent short films, screenplays, storyboards, and press kit materials directed by Hussain Ahmad."
        />
        <meta
          property="og:url"
          content={typeof window !== 'undefined' ? `${window.location.origin}/` : '/'}
        />
        <meta
          property="og:image"
          content={`https://img.youtube.com/vi/${featuredProject.youtubevideoid}/maxresdefault.jpg`}
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Hussain Ahmad – Filmmaker Portfolio & Selected Works" />
        <meta
          name="twitter:description"
          content="Explore independent short films, screenplays, storyboards, and press kit materials directed by Hussain Ahmad."
        />
        <meta
          name="twitter:image"
          content={`https://img.youtube.com/vi/${featuredProject.youtubevideoid}/maxresdefault.jpg`}
        />
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: 'Selected Short Films by Hussain Ahmad',
            numberOfItems: allProjects.length,
            itemListElement: allProjects.slice(0, 12).map((proj, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: proj.title.split('|')[0].trim(),
              url:
                typeof window !== 'undefined'
                  ? `${window.location.origin}/films/${getProjectSlug(proj)}`
                  : `/films/${getProjectSlug(proj)}`,
            })),
          })}
        </script>
      </Helmet>

      {/* Interactive Featured Film Hero Showcase */}
      <FeaturedHeroShowcase
        allProjects={allProjects}
        featuredProject={featuredProject}
        totalRuntimeMinutes={totalRuntimeMinutes}
        metricsRowRef={metricsRowRef}
        metricsInView={metricsInView}
        onPlayFilm={(proj) => setModalProject(proj)}
        onOpenTeaser={(proj) => setTeaserProject(proj)}
        onBrowseArchive={() => scrollToElement('works-archive')}
        suspendPreviews={Boolean(modalProject || teaserProject)}
      />

      {/* Career Release Timeline */}
      <ReleaseTimeline
        projects={allProjects}
        selectedYear={selectedYear}
        onSelectYear={(year) => {
          setSelectedYear(year);
          scrollToElement('works-archive');
        }}
        onJumpToProject={(title) => {
          clearFiltersOnly();
          window.requestAnimationFrame(() => scrollToElement(getProjectAnchorId(title)));
        }}
        onOpenProject={(proj) => setModalProject(proj)}
      />

      {/* Filter & Sort Toolbar */}
      <section
        id="works-archive"
        aria-label="Project filtering and sorting controls"
        className="py-5 border-b border-ink-faint space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.15em] text-ink-dim mr-2 whitespace-nowrap">
              Filter Year
            </span>
            <div ref={yearGroupRef} className="relative flex flex-wrap items-center gap-2">
              <div
                aria-hidden="true"
                className="toolbar-morph-thumb pointer-events-none absolute top-0 left-0 bg-ink border border-ink z-0"
                style={{
                  transform: `translate3d(${yearThumb.x}px, ${yearThumb.y}px, 0)`,
                  width: `${yearThumb.width}px`,
                  height: `${yearThumb.height}px`,
                  opacity: yearThumb.ready ? 1 : 0,
                }}
              />
              <button
                ref={(el) => {
                  yearButtonRefs.current['all'] = el;
                }}
                type="button"
                onClick={() => {
                  if (selectedYear !== 'all') {
                    playArchiveClick('tab', uiSoundEnabled);
                  }
                  setSelectedYear('all');
                }}
                aria-pressed={selectedYear === 'all'}
                className={`toolbar-control-morph relative z-10 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedYear === 'all'
                    ? yearThumb.ready
                      ? 'text-bg border-transparent bg-transparent'
                      : 'text-bg border-ink bg-ink'
                    : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
                }`}
              >
                All Years ({allProjects.length})
              </button>
              {availableYears.map((year) => {
                const yearKey = String(year);
                const isSelected = selectedYear === year;
                const count = yearCounts.get(year) || 0;
                return (
                  <button
                    key={year}
                    ref={(el) => {
                      yearButtonRefs.current[yearKey] = el;
                    }}
                    type="button"
                    onClick={() => {
                      if (selectedYear !== year) {
                        playArchiveClick('tab', uiSoundEnabled);
                      }
                      setSelectedYear(year);
                    }}
                    aria-pressed={isSelected}
                    className={`toolbar-control-morph relative z-10 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? yearThumb.ready
                          ? 'text-bg border-transparent bg-transparent'
                          : 'text-bg border-ink bg-ink'
                        : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
                    }`}
                  >
                    {year} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <span
              aria-live="polite"
              aria-atomic="true"
              className="font-mono text-xs text-ink-dim tabular-nums whitespace-nowrap mr-1 inline-flex items-baseline gap-1"
            >
              <span
                key={`count-${filteredAndSortedProjects.length}-${allProjects.length}`}
                className={`toolbar-count-fade ${
                  filteredAndSortedProjects.length !== allProjects.length
                    ? 'text-accent font-medium'
                    : 'text-ink'
                }`}
              >
                {filteredAndSortedProjects.length}
              </span>
              <span>of {allProjects.length} Works</span>
            </span>

            <label
              htmlFor="project-sort"
              className="toolbar-control-morph inline-flex items-center gap-2 bg-[#151518] border border-ink-faint px-3 min-h-[40px] focus-within:border-ink"
            >
              <ArrowUpDown size={14} className="text-ink-dim shrink-0" aria-hidden="true" />
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap">
                Sort
              </span>
              <select
                id="project-sort"
                value={sortBy}
                onChange={(e) => {
                  playArchiveClick('tab', uiSoundEnabled);
                  setSortBy(e.target.value as SortOption);
                }}
                className="bg-transparent text-ink font-mono text-xs py-2 pr-2 focus:outline-none cursor-pointer"
              >
                <option value="year-desc" className="bg-[#151518] text-ink">Year (Newest First)</option>
                <option value="year-asc" className="bg-[#151518] text-ink">Year (Oldest First)</option>
                <option value="title-asc" className="bg-[#151518] text-ink">Title (A–Z)</option>
                <option value="title-desc" className="bg-[#151518] text-ink">Title (Z–A)</option>
                <option value="date-desc" className="bg-[#151518] text-ink">Date Added (Newest)</option>
                <option value="date-asc" className="bg-[#151518] text-ink">Date Added (Oldest)</option>
              </select>
            </label>

            <div
              ref={viewGroupRef}
              role="group"
              aria-label="Archive layout view"
              className="relative inline-flex items-center border border-ink-faint bg-[#151518]"
            >
              <div
                aria-hidden="true"
                className="toolbar-morph-thumb pointer-events-none absolute top-0 left-0 bg-ink z-0"
                style={{
                  transform: `translate3d(${viewThumb.x}px, 0px, 0)`,
                  width: `${viewThumb.width}px`,
                  height: `${viewThumb.height}px`,
                  opacity: viewThumb.ready ? 1 : 0,
                }}
              />
              <button
                ref={(el) => {
                  viewButtonRefs.current.editorial = el;
                }}
                type="button"
                onClick={() => {
                  if (archiveView !== 'editorial') {
                    playArchiveClick('view', uiSoundEnabled);
                  }
                  setArchiveView('editorial');
                }}
                aria-pressed={archiveView === 'editorial'}
                className={`toolbar-control-morph relative z-10 inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] cursor-pointer whitespace-nowrap ${
                  archiveView === 'editorial'
                    ? viewThumb.ready
                      ? 'text-bg'
                      : 'text-bg bg-ink'
                    : 'text-ink-dim hover:text-ink'
                }`}
              >
                <LayoutList size={13} aria-hidden="true" />
                <span>Editorial</span>
              </button>
              <button
                ref={(el) => {
                  viewButtonRefs.current.grid = el;
                }}
                type="button"
                onClick={() => {
                  if (archiveView !== 'grid') {
                    playArchiveClick('view', uiSoundEnabled);
                  }
                  setArchiveView('grid');
                }}
                aria-pressed={archiveView === 'grid'}
                className={`toolbar-control-morph relative z-10 inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border-l border-ink-faint cursor-pointer whitespace-nowrap ${
                  archiveView === 'grid'
                    ? viewThumb.ready
                      ? 'text-bg'
                      : 'text-bg bg-ink'
                    : 'text-ink-dim hover:text-ink'
                }`}
              >
                <LayoutGrid size={13} aria-hidden="true" />
                <span>Grid</span>
              </button>
            </div>

            {isFilteredOrCustomSorted && (
              <button
                type="button"
                onClick={resetControls}
                className="toolbar-reset-enter toolbar-control-morph inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Archive Edition, Artifact & Format Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-ink-faint/60">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.15em] text-ink-dim mr-2 whitespace-nowrap">
            Refine
          </span>

          <button
            type="button"
            onClick={() => {
              playArchiveClick('tab', uiSoundEnabled);
              setOnlyDirectorsCut((prev) => !prev);
            }}
            aria-pressed={onlyDirectorsCut}
            className={`toolbar-control-morph inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              onlyDirectorsCut
                ? 'bg-accent/15 text-accent border-accent'
                : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
            }`}
          >
            <Scissors size={12} aria-hidden="true" />
            <span>Director&apos;s Cut ({directorsCutCount})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArchiveClick('tab', uiSoundEnabled);
              setOnlyWithScript((prev) => !prev);
            }}
            aria-pressed={onlyWithScript}
            className={`toolbar-control-morph inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              onlyWithScript
                ? 'bg-ink text-bg border-ink'
                : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
            }`}
          >
            <FileText size={12} aria-hidden="true" />
            <span>Has Script ({scriptCount})</span>
          </button>

          {availableFormats.length > 0 && (
            <label
              htmlFor="format-filter"
              className={`toolbar-control-morph inline-flex items-center gap-2 bg-[#151518] border px-3 min-h-[38px] focus-within:border-ink ${
                selectedFormat !== 'all' ? 'border-accent/70' : 'border-ink-faint'
              }`}
            >
              <Film size={12} className="text-ink-dim shrink-0" aria-hidden="true" />
              <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap">
                Format
              </span>
              <select
                id="format-filter"
                value={selectedFormat}
                onChange={(e) => {
                  playArchiveClick('tab', uiSoundEnabled);
                  setSelectedFormat(e.target.value);
                }}
                className="bg-transparent text-ink font-mono text-[0.68rem] py-1.5 pr-2 focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-[#151518] text-ink">
                  All Formats
                </option>
                {availableFormats.map(([formatName, count]) => (
                  <option
                    key={formatName}
                    value={formatName}
                    className="bg-[#151518] text-ink"
                  >
                    {formatName} ({count})
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={toggleUiSound}
            aria-pressed={uiSoundEnabled}
            aria-label={
              uiSoundEnabled
                ? 'Mute archive click sound effects'
                : 'Enable archive click sound effects'
            }
            title={uiSoundEnabled ? 'UI Sound On' : 'UI Sound Off'}
            className={`toolbar-control-morph lg:ml-auto inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-[0.62rem] uppercase tracking-[0.12em] border whitespace-nowrap shrink-0 cursor-pointer ${
              uiSoundEnabled
                ? 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                : 'border-ink-faint/60 text-ink-dim/60 hover:text-ink hover:border-ink'
            }`}
          >
            {uiSoundEnabled ? (
              <Volume2 size={12} className="text-accent shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX size={12} className="shrink-0" aria-hidden="true" />
            )}
            <span>{uiSoundEnabled ? 'SFX On' : 'SFX Off'}</span>
          </button>
        </div>

        {/* Collapsible Active Filter Summary */}
        <div
          className="toolbar-summary-collapse"
          data-open={activeFilterLabels.length > 0 ? 'true' : 'false'}
          aria-hidden={activeFilterLabels.length === 0}
        >
          <div className="toolbar-summary-inner">
            <div className="pt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim border-t border-ink-faint/40">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-accent shrink-0">Active</span>
                <span aria-hidden="true">·</span>
                <span
                  key={activeFilterLabels.join('|')}
                  className="toolbar-count-fade text-ink/85 truncate"
                >
                  {activeFilterLabels.join(' · ')}
                </span>
              </div>
              <span
                key={`summary-count-${filteredAndSortedProjects.length}-${activeFilterLabels.join('|')}`}
                className="toolbar-count-fade tabular-nums text-ink-dim shrink-0"
              >
                {filteredAndSortedProjects.length}{' '}
                {filteredAndSortedProjects.length === 1 ? 'match' : 'matches'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Quick-Jump Film Index Bar */}
      {filteredAndSortedProjects.length > 0 && (
        <nav
          key={`index-${archiveTransitionKey}`}
          aria-label="Quick-jump film index"
          className="archive-bar-fade py-3.5 border-b border-ink-faint flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2 overflow-x-auto min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.15em] text-ink-dim mr-2 whitespace-nowrap shrink-0">
              Index
            </span>
            {filteredAndSortedProjects.map((proj, index) => {
              const label = proj.title.split('|')[0].trim();
              const isSelected = activeArchiveIndex === index;
              return (
                <button
                  key={`${proj.youtubevideoid}-${index}`}
                  type="button"
                  onClick={() => {
                    setActiveArchiveIndex(index);
                    scrollToElement(getProjectAnchorId(proj.title));
                  }}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`min-h-[36px] px-3 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.08em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isSelected
                      ? 'border-accent text-ink bg-[#151518]'
                      : 'text-ink-dim border-ink-faint/80 hover:text-ink hover:border-ink'
                  }`}
                >
                  {String(index + 1).padStart(2, '0')}. {label}
                </button>
              );
            })}
          </div>
          <span className="hidden xl:inline font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap shrink-0">
            ↑↓ Navigate · Enter Watch
          </span>
        </nav>
      )}

      <div className="flex flex-col">
        {filteredAndSortedProjects.length > 0 ? (
          archiveView === 'grid' ? (
            <div
              key={`grid-${archiveTransitionKey}`}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 py-10 border-b border-ink-faint"
            >
              {filteredAndSortedProjects.map((proj, idx) => {
                const shortTitle = proj.title.split('|')[0].trim();
                const hasScript = Boolean(proj.scriptpdfurl && extractdriveid(proj.scriptpdfurl));
                const hasStoryboard = Boolean(
                  proj.storyboardpdfurl && extractdriveid(proj.storyboardpdfurl)
                );
                const hasCommentary = Boolean(
                  proj.commentaryAudioUrl && proj.commentaryAudioUrl.trim().length > 0
                );
                const isActive = activeArchiveIndex === idx;
                const gridCardId = `grid-${proj.youtubevideoid}-${idx}`;
                const isWatchGlow = watchGlowGridId === gridCardId;
                const staggerClass = `film-stagger-${Math.min(idx, 11)}`;
                return (
                  <article
                    key={`${proj.id || proj.youtubevideoid || proj.title}-grid`}
                    id={getProjectAnchorId(proj.title)}
                    data-watch-glow={isWatchGlow ? 'true' : 'false'}
                    onClick={() => setActiveArchiveIndex(idx)}
                    className={`film-grid-card-enter ${staggerClass} project-card-watch-glow group bg-[#151518] border flex flex-col overflow-hidden scroll-mt-24 ${
                      isActive ? 'border-accent' : 'border-ink-faint hover:border-ink/45'
                    }`}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => {
                        setHoveredGridId(gridCardId);
                        setWatchGlowGridId(gridCardId);
                      }}
                      onMouseLeave={() => {
                        setHoveredGridId(null);
                        setWatchGlowGridId((prev) => (prev === gridCardId ? null : prev));
                      }}
                      onFocus={() => {
                        setHoveredGridId(gridCardId);
                        setWatchGlowGridId(gridCardId);
                      }}
                      onBlur={() => {
                        setHoveredGridId(null);
                        setWatchGlowGridId((prev) => (prev === gridCardId ? null : prev));
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setHoveredGridId(null);
                        setWatchGlowGridId(null);
                        setModalProject(proj);
                      }}
                      aria-label={`Play ${shortTitle}`}
                      className="relative aspect-video w-full bg-[#0c0c0e] border-b border-ink-faint overflow-hidden cursor-pointer block"
                    >
                      <div className={`film-grid-media-reveal ${staggerClass} w-full h-full`}>
                        <img
                          src={`https://img.youtube.com/vi/${proj.youtubevideoid}/maxresdefault.jpg`}
                          alt={`${shortTitle} still`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (target.src.includes('maxresdefault.jpg')) {
                              target.src = `https://img.youtube.com/vi/${proj.youtubevideoid}/hqdefault.jpg`;
                            }
                          }}
                          className={`ken-burns-img grid-dof-img ${
                            idx % 2 === 1 ? 'ken-burns-img-alt' : ''
                          } w-full h-full object-cover opacity-85 group-hover:opacity-95`}
                        />
                      </div>
                      <HoverTeaserPreview
                        previewId={`grid-${proj.youtubevideoid}-${idx}`}
                        youtubeVideoId={proj.youtubevideoid}
                        title={shortTitle}
                        active={
                          hoveredGridId === `grid-${proj.youtubevideoid}-${idx}` &&
                          !modalProject &&
                          !teaserProject
                        }
                      />
                      <div
                        aria-hidden="true"
                        className="grid-dof-bokeh pointer-events-none absolute inset-0 z-[6]"
                      />
                      <div className="pointer-events-none absolute inset-0 z-[6] bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                      <div className="absolute inset-0 z-[7] flex items-center justify-center pointer-events-none">
                        <div className="w-12 h-12 rounded-full border border-ink/80 bg-black/50 backdrop-blur-[3px] flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:border-accent">
                          <Play size={16} className="text-ink ml-0.5" fill="currentColor" />
                        </div>
                      </div>
                      <span className="absolute bottom-2.5 left-3 z-[8] font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink/90 tabular-nums">
                        {String(idx + 1).padStart(2, '0')} · {proj.duration || 'Short Film'}
                      </span>
                    </button>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                          <span className="text-accent">{proj.year}</span>
                          {proj.aspectRatio && (
                            <>
                              <span>·</span>
                              <span>{proj.aspectRatio}</span>
                            </>
                          )}
                          {proj.isDirectorsCut && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-accent">
                                <Scissors size={10} aria-hidden="true" />
                                <span>Director&apos;s Cut</span>
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="font-display text-lg uppercase tracking-tight text-ink leading-snug break-words [overflow-wrap:anywhere]">
                          <BreakableTitle text={shortTitle} />
                        </h3>

                        <p className="text-xs sm:text-sm text-ink-dim leading-relaxed line-clamp-3">
                          {proj.description}
                        </p>
                      </div>

                      <div className="space-y-3 pt-4 border-t border-ink-faint/80">
                        {(hasScript || hasStoryboard || hasCommentary) && (
                          <div className="flex flex-wrap items-center gap-3 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim">
                            {hasScript && (
                              <span className="inline-flex items-center gap-1">
                                <FileText size={10} className="text-accent" aria-hidden="true" />
                                <span>Script</span>
                              </span>
                            )}
                            {hasStoryboard && (
                              <span className="inline-flex items-center gap-1">
                                <Layers size={10} className="text-accent" aria-hidden="true" />
                                <span>Boards</span>
                              </span>
                            )}
                            {hasCommentary && (
                              <span className="inline-flex items-center gap-1">
                                <Headphones size={10} className="text-accent" aria-hidden="true" />
                                <span>Commentary</span>
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onMouseEnter={() => setWatchGlowGridId(gridCardId)}
                            onMouseLeave={() =>
                              setWatchGlowGridId((prev) => (prev === gridCardId ? null : prev))
                            }
                            onFocus={() => setWatchGlowGridId(gridCardId)}
                            onBlur={() =>
                              setWatchGlowGridId((prev) => (prev === gridCardId ? null : prev))
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setWatchGlowGridId(null);
                              setModalProject(proj);
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Play size={11} aria-hidden="true" />
                            <span>Watch</span>
                          </button>
                          <Link
                            to={`/films/${getProjectSlug(proj)}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap"
                          >
                            <span>Full Page</span>
                            <ArrowUpRight size={11} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyGridLink(proj);
                            }}
                            aria-label={`Copy share link for ${shortTitle}`}
                            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                              copiedGridSlug === getProjectSlug(proj)
                                ? 'border-accent bg-accent/15 text-accent'
                                : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                            }`}
                          >
                            {copiedGridSlug === getProjectSlug(proj) ? (
                              <>
                                <Check size={11} aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Link2 size={11} aria-hidden="true" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            aria-pressed={watchlist.has(getProjectSlug(proj))}
                            onClick={(e) => {
                              e.stopPropagation();
                              watchlist.toggle(getProjectSlug(proj));
                            }}
                            aria-label={
                              watchlist.has(getProjectSlug(proj))
                                ? `Remove ${shortTitle} from queue`
                                : `Save ${shortTitle} to queue`
                            }
                            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                              watchlist.has(getProjectSlug(proj))
                                ? 'border-accent bg-accent/15 text-accent'
                                : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                            }`}
                          >
                            <Bookmark
                              size={11}
                              fill={watchlist.has(getProjectSlug(proj)) ? 'currentColor' : 'none'}
                              aria-hidden="true"
                            />
                            <span>{watchlist.has(getProjectSlug(proj)) ? 'Saved' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div key={`editorial-${archiveTransitionKey}`} className="flex flex-col">
              {filteredAndSortedProjects.map((proj, idx) => (
                <Projectcard
                  key={`${proj.id || proj.youtubevideoid || proj.title}-${archiveTransitionKey}-${onlyDirectorsCut}-${onlyWithScript}-${sortBy}`}
                  data={proj}
                  index={idx}
                  isActive={activeArchiveIndex === idx}
                  allProjects={allProjects}
                />
              ))}
            </div>
          )
        ) : (
          <div
            key={`empty-${archiveTransitionKey}`}
            className="archive-item-enter py-24 border-b border-ink-faint flex flex-col items-start gap-4"
          >
            <p className="font-mono text-sm text-ink-dim">
              No works match the selected filter criteria.
            </p>
            <button
              type="button"
              onClick={resetControls}
              className="min-h-[40px] px-5 py-2 font-mono text-xs uppercase tracking-[0.12em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Upcoming Slate / Works in Progress */}
      <UpcomingSlate />

      {/* Cinematic Official Festival Laurels & Awards Marquee */}
      <LaurelsMarquee
        projects={allProjects}
        onSelectFilm={(proj) => setModalProject(proj)}
      />

      {teaserProject && (
        <TeaserPreviewModal
          item={teaserProject}
          onClose={() => setTeaserProject(null)}
          onOpenFullCut={() => {
            const target = teaserProject;
            setTeaserProject(null);
            setModalProject(target);
          }}
        />
      )}

      {modalProject && (
        <ProjectLightbox
          item={modalProject}
          initialTab="video"
          allProjects={allProjects}
          onSelectProject={(nextProj) => setModalProject(nextProj)}
          onClose={() => setModalProject(null)}
        />
      )}
    </>
  );
}
