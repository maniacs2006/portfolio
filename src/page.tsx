import { Helmet } from 'react-helmet-async';
import { projects as baselineProjects, project } from './data/projects';
import Projectcard, { getProjectAnchorId } from './components/projectcard';
import ProjectLightbox from './components/project-lightbox';
import ReleaseTimeline from './components/release-timeline';
import LaurelsMarquee from './components/laurels-marquee';
import { BreakableTitle } from './components/breakable-title';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { ArrowUpDown, RotateCcw, Play, ArrowDown, Scissors, FileText, Film } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { hasOpenModal, isEditableTarget, isInteractiveElement } from './utils/keyboard';
import { extractdriveid } from './utils/helpers';
import { normalizeFormatBucket } from './utils/film-viewer';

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
  const [modalProject, setModalProject] = useState<project | null>(null);
  const [activeArchiveIndex, setActiveArchiveIndex] = useState<number | null>(null);
  const [heroThumbError, setHeroThumbError] = useState(false);
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);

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

  const featuredTitle = featuredProject.title.split('|')[0].trim();

  return (
    <>
      <Helmet>
        <title>Hussain Ahmad | Selected Works</title>
        <meta
          name="description"
          content="Portfolio of Hussain Ahmad featuring selected filmmaking and multimedia projects."
        />
      </Helmet>

      {/* Featured Director Showreel Split Hero */}
      <section className="py-10 md:py-14 border-b border-ink-faint">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 min-w-0 flex flex-col justify-between gap-6">
            <div className="min-w-0">
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4">
                Featured Film · {featuredProject.year}
              </span>
              <h1 className="font-display text-[clamp(1.65rem,4.2vw,3.75rem)] leading-[0.94] tracking-[-0.04em] uppercase text-ink mb-5 break-words [overflow-wrap:anywhere] max-w-full">
                <BreakableTitle text={featuredTitle} />
              </h1>
              <p className="text-[1.05rem] text-ink-dim leading-relaxed max-w-[54ch] mb-4">
                {featuredProject.description}
              </p>
              {featuredProject.directorNote && (
                <p className="text-sm text-ink/75 leading-relaxed max-w-[54ch]">
                  {featuredProject.directorNote}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalProject(featuredProject)}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono bg-ink text-bg border border-ink px-6 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play size={14} aria-hidden="true" />
                <span>Play Featured Cut</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToElement('works-archive')}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono text-ink border border-ink-faint px-5 py-3 text-xs uppercase tracking-[0.12em] hover:border-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Browse Archive</span>
                <ArrowDown size={14} aria-hidden="true" />
              </button>
              <Link
                to="/about"
                className="inline-flex items-center min-h-[44px] font-mono text-ink-dim hover:text-ink px-3 py-3 text-xs uppercase tracking-[0.12em] transition-colors whitespace-nowrap shrink-0"
              >
                About Director
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 flex">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setModalProject(featuredProject)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setModalProject(featuredProject);
                }
              }}
              aria-label={`Play ${featuredTitle} in viewer`}
              className="w-full min-h-[260px] lg:h-full bg-[#151518] border border-ink-faint relative overflow-hidden cursor-pointer group flex flex-col justify-end"
            >
              {!heroThumbError ? (
                <img
                  src={`https://img.youtube.com/vi/${featuredProject.youtubevideoid}/maxresdefault.jpg`}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (target.src.includes('maxresdefault.jpg')) {
                      target.src = `https://img.youtube.com/vi/${featuredProject.youtubevideoid}/hqdefault.jpg`;
                    } else {
                      setHeroThumbError(true);
                    }
                  }}
                  alt={`${featuredTitle} featured still`}
                  className="absolute inset-0 w-full h-full object-cover opacity-75 transition-transform duration-500 ease-out group-hover:scale-[1.03] group-hover:opacity-90"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-[#1d1d22] to-[#111114]" />
              )}

              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-[68px] h-[68px] border border-ink/70 rounded-full flex items-center justify-center bg-black/45 backdrop-blur-[4px] transition-transform duration-300 group-hover:scale-110 group-hover:border-accent">
                  <Play size={22} className="text-ink ml-0.5" fill="currentColor" />
                </div>
              </div>

              <div className="relative z-10 p-5 flex items-center justify-between gap-4 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-ink/90">
                <span>{featuredTitle} · Featured Reel</span>
                <span className="tabular-nums text-ink-dim">
                  {featuredProject.duration || '11 min'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Summary Metrics Row Below Hero Split */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-10 mt-10 border-t border-ink-faint">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
              Archive Works
            </span>
            <span className="font-display text-lg md:text-xl text-ink tabular-nums">
              {String(allProjects.length).padStart(2, '0')} Short Films
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
              Cumulative Runtime
            </span>
            <span className="font-display text-lg md:text-xl text-ink tabular-nums">
              {totalRuntimeMinutes} Minutes
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
              Production Artifacts
            </span>
            <span className="font-display text-lg md:text-xl text-ink">
              Scripts · Boards · Cuts
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
              Active Slate
            </span>
            <span className="font-display text-lg md:text-xl text-ink tabular-nums">
              2025 — {new Date().getFullYear()}
            </span>
          </div>
        </div>
      </section>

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
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              aria-pressed={selectedYear === 'all'}
              className={`min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                selectedYear === 'all'
                  ? 'bg-ink text-bg border-ink'
                  : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
              }`}
            >
              All Years
            </button>
            {availableYears.map((year) => (
              <button
                key={year}
                type="button"
                onClick={() => setSelectedYear(year)}
                aria-pressed={selectedYear === year}
                className={`min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border tabular-nums transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedYear === year
                    ? 'bg-ink text-bg border-ink'
                    : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
                }`}
              >
                {year}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <span className="font-mono text-xs text-ink-dim tabular-nums whitespace-nowrap mr-1">
              {filteredAndSortedProjects.length} of {allProjects.length} Works
            </span>

            <label
              htmlFor="project-sort"
              className="inline-flex items-center gap-2 bg-[#151518] border border-ink-faint px-3 min-h-[40px] focus-within:border-ink transition-colors"
            >
              <ArrowUpDown size={14} className="text-ink-dim shrink-0" aria-hidden="true" />
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap">
                Sort
              </span>
              <select
                id="project-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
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

            {isFilteredOrCustomSorted && (
              <button
                type="button"
                onClick={resetControls}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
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
            onClick={() => setOnlyDirectorsCut((prev) => !prev)}
            aria-pressed={onlyDirectorsCut}
            className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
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
            onClick={() => setOnlyWithScript((prev) => !prev)}
            aria-pressed={onlyWithScript}
            className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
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
              className={`inline-flex items-center gap-2 bg-[#151518] border px-3 min-h-[38px] transition-colors focus-within:border-ink ${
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
                onChange={(e) => setSelectedFormat(e.target.value)}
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
        </div>
      </section>

      {/* Quick-Jump Film Index Bar */}
      {filteredAndSortedProjects.length > 0 && (
        <nav
          aria-label="Quick-jump film index"
          className="py-3.5 border-b border-ink-faint flex items-center justify-between gap-4"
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
          filteredAndSortedProjects.map((proj, idx) => (
            <Projectcard
              key={`${proj.id || proj.youtubevideoid || proj.title}-${selectedYear}-${selectedFormat}-${onlyDirectorsCut}-${onlyWithScript}-${sortBy}`}
              data={proj}
              index={idx}
              isActive={activeArchiveIndex === idx}
              allProjects={allProjects}
            />
          ))
        ) : (
          <div className="py-24 border-b border-ink-faint flex flex-col items-start gap-4">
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

      {/* Cinematic Official Festival Laurels & Awards Marquee */}
      <LaurelsMarquee
        projects={allProjects}
        onSelectFilm={(proj) => setModalProject(proj)}
      />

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
