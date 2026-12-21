import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowUpRight,
  Film,
  RotateCcw,
  Scissors,
  Search,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { projects as baselineProjects, project } from './data/projects';
import { BreakableTitle } from './components/breakable-title';
import {
  buildCrewDirectory,
  type CrewDepartment,
  slugifyPersonName,
} from './utils/crew';

type CrewSortOption = 'films-desc' | 'name-asc' | 'recent-desc';

const DEPARTMENT_ORDER: CrewDepartment[] = [
  'Direction',
  'Writing',
  'Camera & Light',
  'Edit & Post',
  'Sound & Music',
  'Cast',
  'Production',
  'Other',
];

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

export default function CrewDirectory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPerson = (searchParams.get('person') || '').trim().toLowerCase();
  const initialDept = (searchParams.get('dept') || 'all').trim();

  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState<'all' | CrewDepartment>(() =>
    DEPARTMENT_ORDER.includes(initialDept as CrewDepartment)
      ? (initialDept as CrewDepartment)
      : 'all'
  );
  const [sortBy, setSortBy] = useState<CrewSortOption>('films-desc');
  const [highlightedSlug, setHighlightedSlug] = useState<string>(initialPerson);
  const personRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    const paramPerson = (searchParams.get('person') || '').trim().toLowerCase();
    const paramDept = (searchParams.get('dept') || '').trim();
    if (paramPerson) {
      setHighlightedSlug(paramPerson);
    }
    if (paramDept && DEPARTMENT_ORDER.includes(paramDept as CrewDepartment)) {
      setSelectedDept(paramDept as CrewDepartment);
    }
  }, [searchParams]);

  useEffect(() => {
    const q = query(collection(db, 'projects'), where('published', '==', true));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const loaded: project[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<project, 'id'>),
        }));
        setDbProjects(loaded);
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
    const baseList = dbProjects && dbProjects.length > 0 ? dbProjects : baselineProjects;
    const knownVideoIds = new Set(baseList.map((p) => p.youtubevideoid));
    const newSynced = youtubeVideos.filter((v) => !knownVideoIds.has(v.youtubevideoid));
    return [...baseList, ...newSynced];
  }, [dbProjects, youtubeVideos]);

  const directory = useMemo(() => buildCrewDirectory(allProjects), [allProjects]);

  const activePersonSlug = useMemo(() => {
    if (!highlightedSlug) return '';
    const match = directory.find(
      (entry) =>
        entry.slug === highlightedSlug ||
        slugifyPersonName(entry.name) === highlightedSlug
    );
    return match ? match.slug : '';
  }, [directory, highlightedSlug]);

  useEffect(() => {
    if (!activePersonSlug) return;
    const node = personRefs.current[activePersonSlug];
    if (!node) return;
    const timer = window.setTimeout(() => {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activePersonSlug, directory.length]);

  const departmentCounts = useMemo(() => {
    const counts = new Map<CrewDepartment, number>();
    for (const dept of DEPARTMENT_ORDER) {
      counts.set(dept, 0);
    }
    for (const entry of directory) {
      for (const dept of entry.departments) {
        counts.set(dept, (counts.get(dept) || 0) + 1);
      }
    }
    return DEPARTMENT_ORDER.filter((dept) => (counts.get(dept) || 0) > 0).map((dept) => ({
      dept,
      count: counts.get(dept) || 0,
    }));
  }, [directory]);

  const visibleCrew = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = directory.filter((entry) => {
      if (selectedDept !== 'all' && !entry.departments.includes(selectedDept)) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.roles.some((r) => r.toLowerCase().includes(q)) ||
        entry.films.some((f) => f.shortTitle.toLowerCase().includes(q))
      );
    });

    filtered.sort((a, b) => {
      if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
      if (sortBy === 'recent-desc') {
        return b.latestYear - a.latestYear || b.filmCount - a.filmCount || a.name.localeCompare(b.name);
      }
      return b.filmCount - a.filmCount || b.creditCount - a.creditCount || a.name.localeCompare(b.name);
    });

    return filtered;
  }, [directory, searchTerm, selectedDept, sortBy]);

  const totalCredits = useMemo(
    () => directory.reduce((sum, entry) => sum + entry.creditCount, 0),
    [directory]
  );

  const isFiltered =
    searchTerm.trim().length > 0 || selectedDept !== 'all' || Boolean(highlightedSlug);

  const handleSelectDept = (dept: 'all' | CrewDepartment) => {
    setSelectedDept(dept);
    const next = new URLSearchParams(searchParams);
    if (dept === 'all') {
      next.delete('dept');
    } else {
      next.set('dept', dept);
    }
    setSearchParams(next, { replace: true });
  };

  const handleClearHighlight = () => {
    setHighlightedSlug('');
    const next = new URLSearchParams(searchParams);
    next.delete('person');
    setSearchParams(next, { replace: true });
  };

  const handleResetAll = () => {
    setSearchTerm('');
    setSelectedDept('all');
    setHighlightedSlug('');
    setSortBy('films-desc');
    setSearchParams({}, { replace: true });
  };

  const handleFocusPerson = (slug: string) => {
    setHighlightedSlug(slug);
    const next = new URLSearchParams(searchParams);
    next.set('person', slug);
    setSearchParams(next, { replace: true });
  };

  const canonicalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/crew` : '/crew';

  return (
    <>
      <Helmet>
        <title>Cast &amp; Crew Directory – Hussain Ahmad Portfolio</title>
        <meta
          name="description"
          content="Browse collaborators, cast, crew roles, and complete cross-film credits across short films directed by Hussain Ahmad."
        />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Cast & Crew Directory – Hussain Ahmad Portfolio" />
        <meta
          property="og:description"
          content="Browse collaborators, cast, crew roles, and complete cross-film credits across short films directed by Hussain Ahmad."
        />
        <meta property="og:url" content={canonicalUrl} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Cast & Crew Directory – Hussain Ahmad Portfolio" />
        <meta
          name="twitter:description"
          content="Browse collaborators, cast, crew roles, and complete cross-film credits across short films directed by Hussain Ahmad."
        />
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Cast & Crew Directory – Hussain Ahmad',
            url: canonicalUrl,
            numberOfItems: directory.length,
          })}
        </script>
      </Helmet>

      {/* Header */}
      <section className="py-10 md:py-14 border-b border-ink-faint space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink transition-colors"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          <span>Back to Selected Works</span>
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3">
              Production Index
            </span>
            <h1 className="font-display text-[clamp(1.8rem,4.2vw,3.5rem)] leading-[0.95] tracking-[-0.04em] uppercase text-ink mb-4">
              <BreakableTitle text="Cast & Crew Directory" />
            </h1>
            <p className="text-base text-ink-dim leading-relaxed max-w-[56ch]">
              A live index of every collaborator, craft role, and credited film across the archive. Select any name or credit on a film page to trace their work across productions.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 pt-4 lg:pt-0 border-t lg:border-t-0 border-ink-faint shrink-0">
            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                Collaborators
              </span>
              <span className="font-display text-xl text-ink tabular-nums">
                {String(directory.length).padStart(2, '0')}
              </span>
            </div>
            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                Total Credits
              </span>
              <span className="font-display text-xl text-ink tabular-nums">
                {String(totalCredits).padStart(2, '0')}
              </span>
            </div>
            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                Films Indexed
              </span>
              <span className="font-display text-xl text-ink tabular-nums">
                {String(allProjects.length).padStart(2, '0')}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Department Filter Bar */}
      <section
        aria-label="Cast and crew directory filters"
        className="py-5 border-b border-ink-faint space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              size={14}
              className="text-ink-dim absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, role, or film title..."
              aria-label="Search cast and crew directory"
              className="w-full min-h-[42px] bg-[#151518] border border-ink-faint pl-10 pr-9 py-2 font-mono text-xs text-ink placeholder:text-ink-dim/60 focus:outline-none focus:border-accent"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-dim hover:text-ink p-1 cursor-pointer"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs text-ink-dim tabular-nums whitespace-nowrap">
              {visibleCrew.length} of {directory.length} People
            </span>

            <label
              htmlFor="crew-sort"
              className="inline-flex items-center gap-2 bg-[#151518] border border-ink-faint px-3 min-h-[42px] focus-within:border-ink transition-colors"
            >
              <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim whitespace-nowrap">
                Sort
              </span>
              <select
                id="crew-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CrewSortOption)}
                className="bg-transparent text-ink font-mono text-xs py-2 pr-1 focus:outline-none cursor-pointer"
              >
                <option value="films-desc" className="bg-[#151518] text-ink">
                  Most Films
                </option>
                <option value="recent-desc" className="bg-[#151518] text-ink">
                  Most Recent
                </option>
                <option value="name-asc" className="bg-[#151518] text-ink">
                  Name (A–Z)
                </option>
              </select>
            </label>

            {isFiltered && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-ink-faint/60">
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim mr-2 whitespace-nowrap">
            Department
          </span>
          <button
            type="button"
            onClick={() => handleSelectDept('all')}
            aria-pressed={selectedDept === 'all'}
            className={`min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              selectedDept === 'all'
                ? 'bg-ink text-bg border-ink'
                : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
            }`}
          >
            All ({directory.length})
          </button>
          {departmentCounts.map(({ dept, count }) => (
            <button
              key={dept}
              type="button"
              onClick={() => handleSelectDept(dept)}
              aria-pressed={selectedDept === dept}
              className={`min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                selectedDept === dept
                  ? 'bg-accent/15 text-accent border-accent'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
              }`}
            >
              {dept} ({count})
            </button>
          ))}
        </div>

        {activePersonSlug && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#151518] border border-accent/50 font-mono text-xs">
            <span className="text-ink">
              Highlighting collaborator:{' '}
              <span className="text-accent uppercase">
                {directory.find((d) => d.slug === activePersonSlug)?.name}
              </span>
            </span>
            <button
              type="button"
              onClick={handleClearHighlight}
              className="text-ink-dim hover:text-ink inline-flex items-center gap-1 cursor-pointer uppercase text-[0.62rem] tracking-[0.1em]"
            >
              <X size={12} aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </section>

      {/* Directory Grid */}
      <section className="py-10 border-b border-ink-faint">
        {visibleCrew.length === 0 ? (
          <div className="py-20 text-center space-y-4 border border-ink-faint bg-[#121215]">
            <Users size={26} className="text-ink-dim mx-auto" aria-hidden="true" />
            <p className="font-mono text-xs text-ink-dim">
              No collaborators match the current filter.
            </p>
            <button
              type="button"
              onClick={handleResetAll}
              className="min-h-[38px] px-5 py-2 font-mono text-xs uppercase tracking-[0.12em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div
            key={`${selectedDept}-${sortBy}-${searchTerm}`}
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {visibleCrew.map((member, idx) => {
              const isHighlighted = member.slug === activePersonSlug;
              const staggerClass = `crew-stagger-${Math.min(idx, 8)}`;
              return (
                <article
                  key={member.slug}
                  ref={(node) => {
                    personRefs.current[member.slug] = node;
                  }}
                  id={`crew-${member.slug}`}
                  className={`crew-card-enter ${staggerClass} bg-[#151518] border p-6 flex flex-col gap-5 transition-[border-color,box-shadow,background-color] duration-300 ease-out ${
                    isHighlighted
                      ? 'border-accent shadow-[0_0_24px_rgba(255,62,0,0.12)]'
                      : 'border-ink-faint hover:border-ink/40 hover:bg-[#17171b]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-faint/80 pb-4">
                    <div className="min-w-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => handleFocusPerson(member.slug)}
                        className="text-left group cursor-pointer"
                      >
                        <h2 className="font-display text-xl md:text-2xl uppercase tracking-tight text-ink group-hover:text-accent transition-colors break-words">
                          {member.name}
                        </h2>
                      </button>
                      <p className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim">
                        {member.roles.join(' · ')}
                      </p>
                    </div>

                    <div className="text-right font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums shrink-0">
                      <span className="text-accent block">
                        {member.filmCount} {member.filmCount === 1 ? 'Film' : 'Films'}
                      </span>
                      <span className="block mt-0.5">
                        {member.earliestYear === member.latestYear
                          ? member.latestYear
                          : `${member.earliestYear}–${member.latestYear}`}
                      </span>
                    </div>
                  </div>

                  {/* Filmography Appearances */}
                  <div className="space-y-2.5">
                    <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim inline-flex items-center gap-1.5">
                      <Film size={11} className="text-accent" aria-hidden="true" />
                      <span>Credited Filmography</span>
                    </span>

                    <ul className="divide-y divide-ink-faint/70 border border-ink-faint/80 bg-[#101013]">
                      {member.films.map((film) => (
                        <li key={`${member.slug}-${film.slug}`}>
                          <Link
                            to={`/films/${film.slug}`}
                            className="group flex items-center gap-3.5 p-3 hover:bg-[#19191f] transition-colors"
                          >
                            <div className="w-20 aspect-video bg-[#0c0c0e] border border-ink-faint overflow-hidden shrink-0">
                              <img
                                src={`https://img.youtube.com/vi/${film.youtubeVideoId}/hqdefault.jpg`}
                                alt={`${film.shortTitle} thumbnail`}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-[1.04] transition-[opacity,transform] duration-300"
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 font-mono text-[0.58rem] uppercase tracking-[0.11em] text-ink-dim tabular-nums">
                                <span className="text-accent">{film.year}</span>
                                <span>·</span>
                                <span>{film.duration}</span>
                                {film.isDirectorsCut && (
                                  <>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1 text-accent">
                                      <Scissors size={9} aria-hidden="true" />
                                      <span>Cut</span>
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="font-display text-sm uppercase tracking-tight text-ink group-hover:text-accent transition-colors truncate mt-0.5">
                                {film.shortTitle}
                              </p>
                              <p className="font-mono text-[0.6rem] text-ink-dim truncate">
                                {film.roles.join(' / ')}
                              </p>
                            </div>

                            <ArrowUpRight
                              size={14}
                              className="text-ink-dim group-hover:text-accent transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
