import { Helmet } from 'react-helmet-async';
import { projects } from './data/projects';
import Projectcard from './components/projectcard';
import ProjectLightbox from './components/project-lightbox';
import { useState, useMemo } from 'react';
import { ArrowUpDown, RotateCcw, Play, ArrowDown } from 'lucide-react';
import { Link } from 'react-router-dom';

type SortOption =
  | 'year-desc'
  | 'year-asc'
  | 'title-asc'
  | 'title-desc'
  | 'date-desc'
  | 'date-asc';

export default function Page() {
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('year-desc');
  const [showreelOpen, setShowreelOpen] = useState(false);
  const [heroThumbError, setHeroThumbError] = useState(false);

  const featuredProject = useMemo(
    () => projects.find((p) => p.featured) || projects[0],
    []
  );

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(projects.map((p) => p.year)));
    return years.sort((a, b) => b - a);
  }, []);

  const totalRuntimeMinutes = useMemo(() => {
    return projects.reduce((sum, proj) => {
      const match = proj.duration?.match(/\d+/);
      return sum + (match ? Number(match[0]) : 8);
    }, 0);
  }, []);

  const filteredAndSortedProjects = useMemo(() => {
    const filtered =
      selectedYear === 'all'
        ? [...projects]
        : projects.filter((proj) => proj.year === selectedYear);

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
  }, [selectedYear, sortBy]);

  const isFilteredOrCustomSorted = selectedYear !== 'all' || sortBy !== 'year-desc';

  const resetControls = () => {
    setSelectedYear('all');
    setSortBy('year-desc');
  };

  const scrollToWorks = () => {
    const el = document.getElementById('works-archive');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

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
          <div className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div>
              <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4">
                Featured Film · {featuredProject.year}
              </span>
              <h1 className="font-display text-[clamp(2.25rem,4.5vw,4rem)] leading-[0.9] tracking-[-0.04em] uppercase text-ink mb-5 text-balance">
                {featuredTitle}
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
                onClick={() => setShowreelOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] font-mono bg-ink text-bg border border-ink px-6 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play size={14} aria-hidden="true" />
                <span>Play Featured Cut</span>
              </button>
              <button
                type="button"
                onClick={scrollToWorks}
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

          <div className="lg:col-span-6 flex">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setShowreelOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowreelOpen(true);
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
              0{projects.length} Short Films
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

      {/* Filter & Sort Toolbar */}
      <section
        id="works-archive"
        aria-label="Project filtering and sorting controls"
        className="py-5 border-b border-ink-faint flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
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
            {filteredAndSortedProjects.length} of {projects.length} Works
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
      </section>

      <div className="flex flex-col">
        {filteredAndSortedProjects.length > 0 ? (
          filteredAndSortedProjects.map((proj) => (
            <Projectcard key={proj.title} data={proj} />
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

      {showreelOpen && (
        <ProjectLightbox
          item={featuredProject}
          initialTab="video"
          onClose={() => setShowreelOpen(false)}
        />
      )}
    </>
  );
}
