import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

const WATCHLIST_STORAGE_KEY = 'portfolio:watchlist-slugs';
const WATCHLIST_META_KEY = 'portfolio:watchlist-meta';

interface WatchlistMeta {
  reelTitle: string;
  reelNote: string;
  notes: Record<string, string>;
}

const DEFAULT_META: WatchlistMeta = {
  reelTitle: '',
  reelNote: '',
  notes: {},
};

function readStoredSlugs(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        const trimmed = item.trim().toLowerCase();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          clean.push(trimmed);
        }
      }
    }
    return clean;
  } catch {
    return [];
  }
}

function readStoredMeta(): WatchlistMeta {
  if (typeof window === 'undefined') return DEFAULT_META;
  try {
    const raw = window.localStorage.getItem(WATCHLIST_META_KEY);
    if (!raw) return DEFAULT_META;
    const parsed = JSON.parse(raw) as Partial<WatchlistMeta> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_META;
    const notes: Record<string, string> = {};
    if (parsed.notes && typeof parsed.notes === 'object') {
      for (const [k, v] of Object.entries(parsed.notes)) {
        if (typeof v === 'string' && v.trim()) {
          notes[k.trim().toLowerCase()] = v.slice(0, 200);
        }
      }
    }
    return {
      reelTitle: typeof parsed.reelTitle === 'string' ? parsed.reelTitle.slice(0, 80) : '',
      reelNote: typeof parsed.reelNote === 'string' ? parsed.reelNote.slice(0, 280) : '',
      notes,
    };
  } catch {
    return DEFAULT_META;
  }
}

interface WatchlistContextValue {
  slugs: string[];
  count: number;
  reelTitle: string;
  reelNote: string;
  notes: Record<string, string>;
  has: (slug: string) => boolean;
  toggle: (slug: string) => void;
  add: (slug: string) => void;
  remove: (slug: string) => void;
  move: (slug: string, direction: -1 | 1) => void;
  reorder: (fromIndex: number, toIndex: number) => void;
  setReelTitle: (title: string) => void;
  setReelNote: (note: string) => void;
  setFilmNote: (slug: string, note: string) => void;
  replaceAll: (nextSlugs: string[], nextMeta?: Partial<WatchlistMeta>) => void;
  clear: () => void;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [slugs, setSlugs] = useState<string[]>(() => readStoredSlugs());
  const [meta, setMeta] = useState<WatchlistMeta>(() => readStoredMeta());

  useEffect(() => {
    try {
      window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(slugs));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }, [slugs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WATCHLIST_META_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }, [meta]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === WATCHLIST_STORAGE_KEY) {
        setSlugs(readStoredSlugs());
      } else if (e.key === WATCHLIST_META_KEY) {
        setMeta(readStoredMeta());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const has = useCallback(
    (slug: string) => slugs.includes(slug.trim().toLowerCase()),
    [slugs]
  );

  const toggle = useCallback((slug: string) => {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return;
    setSlugs((prev) =>
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized]
    );
  }, []);

  const add = useCallback((slug: string) => {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return;
    setSlugs((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
  }, []);

  const remove = useCallback((slug: string) => {
    const normalized = slug.trim().toLowerCase();
    setSlugs((prev) => prev.filter((item) => item !== normalized));
    setMeta((prev) => {
      if (!(normalized in prev.notes)) return prev;
      const nextNotes = { ...prev.notes };
      delete nextNotes[normalized];
      return { ...prev, notes: nextNotes };
    });
  }, []);

  const move = useCallback((slug: string, direction: -1 | 1) => {
    const normalized = slug.trim().toLowerCase();
    setSlugs((prev) => {
      const idx = prev.indexOf(normalized);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }, []);

  const reorder = useCallback((fromIndex: number, toIndex: number) => {
    setSlugs((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const setReelTitle = useCallback((title: string) => {
    setMeta((prev) => ({ ...prev, reelTitle: title.slice(0, 80) }));
  }, []);

  const setReelNote = useCallback((note: string) => {
    setMeta((prev) => ({ ...prev, reelNote: note.slice(0, 280) }));
  }, []);

  const setFilmNote = useCallback((slug: string, note: string) => {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return;
    setMeta((prev) => {
      const nextNotes = { ...prev.notes };
      const trimmed = note.slice(0, 200);
      if (trimmed.trim()) {
        nextNotes[normalized] = trimmed;
      } else {
        delete nextNotes[normalized];
      }
      return { ...prev, notes: nextNotes };
    });
  }, []);

  const replaceAll = useCallback((nextSlugs: string[], nextMeta?: Partial<WatchlistMeta>) => {
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const item of nextSlugs) {
      const normalized = item.trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        clean.push(normalized);
      }
    }
    setSlugs(clean);
    if (nextMeta) {
      const cleanNotes: Record<string, string> = {};
      if (nextMeta.notes) {
        for (const [k, v] of Object.entries(nextMeta.notes)) {
          if (typeof v === 'string' && v.trim()) {
            cleanNotes[k.trim().toLowerCase()] = v.slice(0, 200);
          }
        }
      }
      setMeta({
        reelTitle: typeof nextMeta.reelTitle === 'string' ? nextMeta.reelTitle.slice(0, 80) : '',
        reelNote: typeof nextMeta.reelNote === 'string' ? nextMeta.reelNote.slice(0, 280) : '',
        notes: cleanNotes,
      });
    }
  }, []);

  const clear = useCallback(() => {
    setSlugs([]);
    setMeta(DEFAULT_META);
  }, []);

  const value = useMemo<WatchlistContextValue>(
    () => ({
      slugs,
      count: slugs.length,
      reelTitle: meta.reelTitle,
      reelNote: meta.reelNote,
      notes: meta.notes,
      has,
      toggle,
      add,
      remove,
      move,
      reorder,
      setReelTitle,
      setReelNote,
      setFilmNote,
      replaceAll,
      clear,
    }),
    [
      slugs,
      meta,
      has,
      toggle,
      add,
      remove,
      move,
      reorder,
      setReelTitle,
      setReelNote,
      setFilmNote,
      replaceAll,
      clear,
    ]
  );

  return (
    <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return ctx;
}
