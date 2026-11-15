import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowDownRight, ArrowUpRight, Film, Search, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { projects as baselineProjects, project } from '../data/projects';
import { getProjectSlug } from '../utils/seo';
import { getProjectAnchorId } from './projectcard';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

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

function getSearchMatchContext(item: project, term: string): string | null {
  if (!term) return null;
  const q = term.toLowerCase();

  if (item.credits) {
    const matchedCredit = item.credits.find(
      (c) => c.name.toLowerCase().includes(q) || c.role.toLowerCase().includes(q)
    );
    if (matchedCredit) {
      return `${matchedCredit.role}: ${matchedCredit.name}`;
    }
  }

  if (item.selections) {
    const matchedSelection = item.selections.find((s) => s.toLowerCase().includes(q));
    if (matchedSelection) {
      return matchedSelection;
    }
  }

  if (item.directorNote && item.directorNote.toLowerCase().includes(q)) {
    return item.directorNote;
  }

  return null;
}

export default function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [queryText, setQueryText] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const [hasLoadedSources, setHasLoadedSources] = useState(false);

  useEffect(() => {
    if (!isOpen || hasLoadedSources) return;
    setHasLoadedSources(true);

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
  }, [isOpen, hasLoadedSources]);

  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  const allProjects = useMemo(() => {
    const baseList = dbProjects && dbProjects.length > 0 ? dbProjects : baselineProjects;
    const knownVideoIds = new Set(baseList.map((p) => p.youtubevideoid));
    const newSynced = youtubeVideos.filter((v) => !knownVideoIds.has(v.youtubevideoid));
    return [...baseList, ...newSynced].sort(
      (a, b) => b.year - a.year || new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
    );
  }, [dbProjects, youtubeVideos]);

  const results = useMemo(() => {
    const term = queryText.trim().toLowerCase();
    if (!term) return allProjects;

    return allProjects.filter((item) => {
      const creditText = (item.credits || [])
        .map((c) => `${c.role} ${c.name}`)
        .join(' ')
        .toLowerCase();
      const selectionText = (item.selections || []).join(' ').toLowerCase();
      const haystack = [
        item.title,
        String(item.year),
        item.duration || '',
        item.description,
        item.directorNote || '',
        creditText,
        selectionText,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(term);
    });
  }, [allProjects, queryText]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [queryText]);

  useEffect(() => {
    if (highlightedIndex >= results.length && results.length > 0) {
      setHighlightedIndex(results.length - 1);
    }
  }, [results.length, highlightedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const node = resultRefs.current[highlightedIndex];
    if (node) {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

  const openFilmDetail = (item: project) => {
    const slug = getProjectSlug(item);
    onClose();
    navigate(`/films/${slug}`);
  };

  const locateInArchive = (item: project) => {
    const anchor = getProjectAnchorId(item.title);
    onClose();
    if (location.pathname === '/') {
      window.history.replaceState(null, '', `/#${anchor}`);
      const el = document.getElementById(anchor);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      window.dispatchEvent(new CustomEvent('portfolio:locate-archive', { detail: { anchor } }));
    } else {
      navigate(`/#${anchor}`);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (results.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % results.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + results.length) % results.length);
      } else if (e.key === 'Enter') {
        const selected = results[highlightedIndex];
        if (!selected) return;
        e.preventDefault();
        if (e.shiftKey) {
          locateInArchive(selected);
        } else {
          openFilmDetail(selected);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, results, highlightedIndex]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global archive search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0c0c0e]/90 backdrop-blur-sm px-4 pt-12 md:pt-20 pb-8"
    >
      <div className="w-full max-w-3xl bg-[#151518] border border-ink-faint shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-ink-faint bg-[#151518]">
          <Search size={16} className="text-accent shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search films, cast, crew, release year, or notes..."
            aria-label="Search films, cast, crew, or year"
            className="flex-1 bg-transparent text-sm md:text-base text-ink placeholder:text-ink-dim/60 focus:outline-none font-sans"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                inputRef.current?.focus();
              }}
              className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim hover:text-ink px-2 py-1 cursor-pointer whitespace-nowrap"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search (Escape)"
            title="Close (Esc)"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-ink-dim hover:text-ink border border-transparent hover:border-ink-faint transition-colors cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        {/* Results Count Bar */}
        <div className="px-4 py-2 border-b border-ink-faint/70 bg-[#121215] flex items-center justify-between gap-4 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
          <span>Archive Index</span>
          <span className="tabular-nums">
            {results.length} {results.length === 1 ? 'Work' : 'Works'}
          </span>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto divide-y divide-ink-faint/70">
          {results.length === 0 ? (
            <div className="p-8 md:p-10 text-left space-y-3">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink">
                No matching works found for &ldquo;{queryText.trim()}&rdquo;
              </p>
              <p className="text-sm text-ink-dim">
                Try searching by title, release year (e.g. 2026), role, or collaborator name.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQueryText('');
                  inputRef.current?.focus();
                }}
                className="min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors cursor-pointer"
              >
                Show All Works
              </button>
            </div>
          ) : (
            results.map((item, idx) => {
              const shortTitle = item.title.split('|')[0].trim();
              const isHighlighted = idx === highlightedIndex;
              const matchContext = getSearchMatchContext(item, queryText.trim());
              const watchTime = item.duration || 'Short Film';

              return (
                <div
                  key={`${item.id || item.youtubevideoid}-${idx}`}
                  ref={(el) => {
                    resultRefs.current[idx] = el;
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`px-4 py-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isHighlighted ? 'bg-[#1c1c21]' : 'bg-transparent hover:bg-[#19191d]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openFilmDetail(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim mb-1 tabular-nums">
                      <span className={isHighlighted ? 'text-accent' : 'text-ink-dim'}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.year}</span>
                      <span aria-hidden="true">·</span>
                      <span>{watchTime}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Film
                        size={14}
                        className={isHighlighted ? 'text-accent shrink-0' : 'text-ink-dim shrink-0'}
                        aria-hidden="true"
                      />
                      <span className="font-display text-base md:text-lg uppercase tracking-tight text-ink truncate">
                        {shortTitle}
                      </span>
                    </div>

                    <p className="text-xs md:text-sm text-ink-dim line-clamp-1 mt-1">
                      {matchContext || item.description}
                    </p>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => locateInArchive(item)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowDownRight size={12} aria-hidden="true" />
                      <span>Archive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openFilmDetail(item)}
                      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                        isHighlighted
                          ? 'bg-ink text-bg border-ink'
                          : 'border-ink-faint text-ink hover:border-ink'
                      }`}
                    >
                      <span>Open Film</span>
                      <ArrowUpRight size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Keyboard Legend Footer */}
        <div className="px-4 py-2.5 border-t border-ink-faint bg-[#121215] flex flex-wrap items-center justify-between gap-2 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>↑↓ Select</span>
            <span>Enter Open Film</span>
            <span>Shift+Enter Locate in Archive</span>
          </div>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
