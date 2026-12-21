import { DragEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  Check,
  GripVertical,
  Link2,
  ListVideo,
  MessageSquareText,
  Play,
  QrCode,
  Scissors,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { projects as baselineProjects, project } from './data/projects';
import { getProjectSlug, slugifyTitle } from './utils/seo';
import { useWatchlist } from './context/watchlist-context';
import { BreakableTitle } from './components/breakable-title';
import ProjectLightbox from './components/project-lightbox';
import QrCodeModal from './components/qr-code-modal';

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

function parseSharedSlugs(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const part of raw.split(',')) {
    const slug = part.trim().toLowerCase();
    if (slug && /^[a-z0-9_-]+$/.test(slug) && !seen.has(slug)) {
      seen.add(slug);
      clean.push(slug);
    }
  }
  return clean;
}

function parseSharedNotes(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const slug = k.trim().toLowerCase();
      if (slug && /^[a-z0-9_-]+$/.test(slug) && typeof v === 'string' && v.trim()) {
        clean[slug] = v.slice(0, 200);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export default function ScreeningQueuePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedParam = searchParams.get('films');
  const sharedSlugs = useMemo(() => parseSharedSlugs(sharedParam), [sharedParam]);
  const sharedTitle = useMemo(() => (searchParams.get('title') || '').slice(0, 80), [searchParams]);
  const sharedNote = useMemo(() => (searchParams.get('note') || '').slice(0, 280), [searchParams]);
  const sharedNotes = useMemo(() => parseSharedNotes(searchParams.get('notes')), [searchParams]);
  const isSharedView = sharedSlugs.length > 0;

  const watchlist = useWatchlist();
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const [activeProject, setActiveProject] = useState<project | null>(null);
  const [copiedReel, setCopiedReel] = useState(false);
  const [savedShared, setSavedShared] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [expandedNoteSlug, setExpandedNoteSlug] = useState<string | null>(null);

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

  const activeSlugs = isSharedView ? sharedSlugs : watchlist.slugs;
  const activeReelTitle = isSharedView ? sharedTitle : watchlist.reelTitle;
  const activeReelNote = isSharedView ? sharedNote : watchlist.reelNote;
  const activeFilmNotes = isSharedView ? sharedNotes : watchlist.notes;

  const queueFilms = useMemo(() => {
    const resolved: Array<{ slug: string; film: project }> = [];
    for (const target of activeSlugs) {
      const match = allProjects.find(
        (item) =>
          getProjectSlug(item).toLowerCase() === target ||
          slugifyTitle(item.title) === target ||
          item.youtubevideoid.toLowerCase() === target
      );
      if (match) {
        resolved.push({ slug: getProjectSlug(match).toLowerCase(), film: match });
      }
    }
    return resolved;
  }, [activeSlugs, allProjects]);

  const queueProjectsOnly = useMemo(() => queueFilms.map((entry) => entry.film), [queueFilms]);

  const totalMinutes = useMemo(() => {
    return queueProjectsOnly.reduce((sum, proj) => {
      const match = proj.duration?.match(/\d+/);
      return sum + (match ? Number(match[0]) : 8);
    }, 0);
  }, [queueProjectsOnly]);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/queue';
    const slugsForUrl = queueFilms.map((entry) => entry.slug);
    if (slugsForUrl.length === 0) return `${window.location.origin}/queue`;
    const params = new URLSearchParams();
    params.set('films', slugsForUrl.join(','));
    if (activeReelTitle.trim()) {
      params.set('title', activeReelTitle.trim());
    }
    if (activeReelNote.trim()) {
      params.set('note', activeReelNote.trim());
    }
    const filteredNotes: Record<string, string> = {};
    for (const entry of queueFilms) {
      const n = activeFilmNotes[entry.slug]?.trim();
      if (n) {
        filteredNotes[entry.slug] = n;
      }
    }
    if (Object.keys(filteredNotes).length > 0) {
      params.set('notes', JSON.stringify(filteredNotes));
    }
    return `${window.location.origin}/queue?${params.toString()}`;
  }, [queueFilms, activeReelTitle, activeReelNote, activeFilmNotes]);

  const handleCopyShareableLink = useCallback(async () => {
    if (queueFilms.length === 0) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedReel(true);
        window.setTimeout(() => setCopiedReel(false), 2200);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.className = 'sr-only';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        setCopiedReel(true);
        window.setTimeout(() => setCopiedReel(false), 2200);
      }
    } catch {
      // Ignore copy failure
    }
  }, [queueFilms.length, shareUrl]);

  const handleSaveSharedToMine = () => {
    watchlist.replaceAll(
      queueFilms.map((entry) => entry.slug),
      {
        reelTitle: sharedTitle,
        reelNote: sharedNote,
        notes: sharedNotes,
      }
    );
    setSavedShared(true);
    setSearchParams({}, { replace: true });
    window.setTimeout(() => setSavedShared(false), 2200);
  };

  const handleDragStart = (e: DragEvent<HTMLLIElement>, idx: number) => {
    if (isSharedView) return;
    setDragIndex(idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  };

  const handleDragOver = (e: DragEvent<HTMLLIElement>, idx: number) => {
    if (isSharedView || dragIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetIndex !== idx) {
      setDropTargetIndex(idx);
    }
  };

  const handleDrop = (e: DragEvent<HTMLLIElement>, idx: number) => {
    if (isSharedView) return;
    e.preventDefault();
    const rawFrom = e.dataTransfer.getData('text/plain');
    const fromIdx = dragIndex !== null ? dragIndex : Number.parseInt(rawFrom, 10);
    if (Number.isInteger(fromIdx) && fromIdx >= 0 && fromIdx !== idx) {
      watchlist.reorder(fromIdx, idx);
    }
    setDragIndex(null);
    setDropTargetIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDropTargetIndex(null);
  };

  const hasCustomNotes =
    Boolean(activeReelTitle.trim()) ||
    Boolean(activeReelNote.trim()) ||
    queueFilms.some((entry) => Boolean(activeFilmNotes[entry.slug]?.trim()));

  const headingText = activeReelTitle.trim()
    ? activeReelTitle.trim()
    : isSharedView
      ? 'Shared Screening Queue'
      : 'Screening Queue';

  const canonicalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/queue` : '/queue';

  return (
    <>
      <Helmet>
        <title>{headingText} – Hussain Ahmad Portfolio</title>
        <meta
          name="description"
          content="Save short films into a personal screening queue, drag to reorder your reel, attach custom notes, and share a link or QR code."
        />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={`${headingText} – Hussain Ahmad Portfolio`} />
        <meta
          property="og:description"
          content={
            activeReelNote.trim() ||
            "Curate and share a custom short film screening queue from Hussain Ahmad's portfolio."
          }
        />
        <meta property="og:url" content={canonicalUrl} />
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
              {isSharedView ? 'Shared Reel Link' : 'Personal Watchlist'}
            </span>
            <h1 className="font-display text-[clamp(1.8rem,4.2vw,3.5rem)] leading-[0.95] tracking-[-0.04em] uppercase text-ink mb-4 [text-wrap:balance]">
              <BreakableTitle text={headingText} />
            </h1>
            <p className="text-base text-ink-dim leading-relaxed max-w-[56ch]">
              {activeReelNote.trim()
                ? activeReelNote.trim()
                : isSharedView
                  ? 'A curated short film reel shared via direct link. Watch the sequence straight through or save a copy to your own browser.'
                  : 'Bookmark films anywhere across the portfolio, drag to arrange your screening order, attach notes, and share a single link or QR code.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-6 pt-4 lg:pt-0 border-t lg:border-t-0 border-ink-faint shrink-0">
            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                Queued Films
              </span>
              <span className="font-display text-xl text-ink tabular-nums">
                {String(queueFilms.length).padStart(2, '0')}
              </span>
            </div>
            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                Est. Runtime
              </span>
              <span className="font-display text-xl text-ink tabular-nums">
                {totalMinutes} min
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Shared View Notice */}
      {isSharedView && (
        <div className="mt-6 bg-[#151518] border border-accent/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="font-mono text-xs text-ink leading-relaxed">
            Viewing a shared queue ({queueFilms.length}{' '}
            {queueFilms.length === 1 ? 'film' : 'films'}). Save it to your own queue to edit notes or reorder.
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveSharedToMine}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-accent text-ink hover:bg-[#e03700] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bookmark size={12} aria-hidden="true" />
              <span>Save to My Queue</span>
            </button>
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              My Queue ({watchlist.count})
            </button>
          </div>
        </div>
      )}

      {savedShared && (
        <div className="mt-6 bg-[#151518] border border-ink/30 px-4 py-3 font-mono text-xs text-ink flex items-center gap-2">
          <Check size={14} className="text-accent shrink-0" aria-hidden="true" />
          <span>Saved shared reel and notes to your personal screening queue.</span>
        </div>
      )}

      {/* Action Bar */}
      {queueFilms.length > 0 && (
        <div className="py-5 border-b border-ink-faint flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveProject(queueFilms[0].film)}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 font-mono text-xs uppercase tracking-[0.12em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play size={13} aria-hidden="true" />
              <span>Play Queue</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShareableLink()}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                copiedReel
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              {copiedReel ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>Reel Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 size={13} aria-hidden="true" />
                  <span>{hasCustomNotes ? 'Copy Link + Notes' : 'Copy Shareable Reel Link'}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <QrCode size={13} aria-hidden="true" />
              <span>QR Code</span>
            </button>
          </div>

          {!isSharedView && (
            <button
              type="button"
              onClick={watchlist.clear}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>Clear Queue</span>
            </button>
          )}
        </div>
      )}

      {/* Editable Reel Title & Intro Note (Personal Mode) */}
      {!isSharedView && queueFilms.length > 0 && (
        <section
          aria-label="Queue title and curator note"
          className="py-5 border-b border-ink-faint grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="queue-reel-title"
              className="flex items-center justify-between font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim"
            >
              <span>Reel Title (Optional)</span>
              <span className="tabular-nums">{watchlist.reelTitle.length}/80</span>
            </label>
            <input
              id="queue-reel-title"
              type="text"
              maxLength={80}
              value={watchlist.reelTitle}
              onChange={(e) => watchlist.setReelTitle(e.target.value)}
              placeholder="e.g. Autumn Festival Programmer Reel"
              className="w-full bg-[#151518] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-dim/60 focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="queue-reel-note"
              className="flex items-center justify-between font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim"
            >
              <span>Intro Note — Shared in Link (Optional)</span>
              <span className="tabular-nums">{watchlist.reelNote.length}/280</span>
            </label>
            <input
              id="queue-reel-note"
              type="text"
              maxLength={280}
              value={watchlist.reelNote}
              onChange={(e) => watchlist.setReelNote(e.target.value)}
              placeholder="Add context for programmers, collaborators, or friends..."
              className="w-full bg-[#151518] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-dim/60 focus:outline-none focus:border-accent transition-colors"
            />
          </div>
        </section>
      )}

      {/* Queue List */}
      <section className="py-10 border-b border-ink-faint">
        {queueFilms.length === 0 ? (
          <div className="py-20 px-6 text-center space-y-5 border border-dashed border-ink-faint bg-[#121215]">
            <ListVideo size={28} className="text-ink-dim mx-auto" aria-hidden="true" />
            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-display text-lg uppercase text-ink">
                {isSharedView ? 'No matching films found' : 'Your screening queue is empty'}
              </h2>
              <p className="font-mono text-xs text-ink-dim leading-relaxed">
                Click the Save button on any film card or film page to build a custom screening reel you can drag to reorder, annotate, and share.
              </p>
            </div>
            <Link
              to="/"
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 font-mono text-xs uppercase tracking-[0.12em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors"
            >
              <span>Browse Selected Works</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {!isSharedView && queueFilms.length > 1 && (
              <p className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim">
                Drag handles to reorder · Changes update your shareable link automatically
              </p>
            )}
            <ol className="space-y-4">
              {queueFilms.map(({ slug, film }, idx) => {
                const shortTitle = film.title.split('|')[0].trim();
                const itemNote = activeFilmNotes[slug] || '';
                const isDragging = dragIndex === idx;
                const isDropTarget =
                  dropTargetIndex === idx && dragIndex !== null && dragIndex !== idx;
                const isNoteOpen = expandedNoteSlug === slug || Boolean(itemNote.trim());

                return (
                  <li
                    key={slug}
                    draggable={!isSharedView}
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDragLeave={() => {
                      if (dropTargetIndex === idx) setDropTargetIndex(null);
                    }}
                    onDrop={(e) => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    className={`archive-item-enter archive-stagger-${Math.min(idx, 8)} bg-[#151518] border transition-[colors,opacity,transform] duration-200 p-4 sm:p-5 flex flex-col gap-4 ${
                      isDragging
                        ? 'opacity-45 border-accent scale-[0.995]'
                        : isDropTarget
                          ? 'border-accent bg-[#1c1c22]'
                          : 'border-ink-faint hover:border-ink/40'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-5">
                      <div className="flex items-center gap-2 shrink-0">
                        {!isSharedView && (
                          <span
                            title="Drag to reorder"
                            aria-hidden="true"
                            className="hidden md:inline-flex items-center justify-center text-ink-dim/70 hover:text-ink cursor-grab active:cursor-grabbing p-1"
                          >
                            <GripVertical size={15} />
                          </span>
                        )}
                        <span className="font-mono text-xs text-accent tabular-nums hidden md:inline-block w-7">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveProject(film)}
                        aria-label={`Play ${shortTitle}`}
                        className="group relative w-full md:w-44 aspect-video bg-[#0c0c0e] border border-ink-faint overflow-hidden shrink-0 cursor-pointer block"
                      >
                        <img
                          src={`https://img.youtube.com/vi/${film.youtubevideoid}/hqdefault.jpg`}
                          alt={`${shortTitle} still`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="ken-burns-img w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="w-10 h-10 rounded-full border border-ink/80 bg-black/50 flex items-center justify-center group-hover:border-accent group-hover:scale-105 transition-transform">
                            <Play size={14} className="text-ink ml-0.5" fill="currentColor" />
                          </div>
                        </div>
                      </button>

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                          <span className="text-accent md:hidden">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-accent">{film.year}</span>
                          <span>·</span>
                          <span>{film.duration || 'Short Film'}</span>
                          {film.isDirectorsCut && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-accent">
                                <Scissors size={10} aria-hidden="true" />
                                <span>Director&apos;s Cut</span>
                              </span>
                            </>
                          )}
                        </div>

                        <h2 className="font-display text-lg md:text-xl uppercase tracking-tight text-ink leading-snug break-words">
                          <BreakableTitle text={shortTitle} />
                        </h2>

                        <p className="text-xs sm:text-sm text-ink-dim line-clamp-2 leading-relaxed">
                          {film.description}
                        </p>
                      </div>

                      <div className="flex flex-wrap md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveProject(film)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Play size={11} aria-hidden="true" />
                            <span>Watch</span>
                          </button>
                          <Link
                            to={`/films/${slug}`}
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap"
                          >
                            <span>Page</span>
                            <ArrowUpRight size={11} aria-hidden="true" />
                          </Link>
                        </div>

                        {!isSharedView && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedNoteSlug((prev) => (prev === slug ? null : slug))
                              }
                              aria-label={
                                itemNote.trim()
                                  ? `Edit note for ${shortTitle}`
                                  : `Add note for ${shortTitle}`
                              }
                              title="Film note"
                              className={`inline-flex items-center justify-center w-8 h-8 border transition-colors cursor-pointer ${
                                itemNote.trim() || expandedNoteSlug === slug
                                  ? 'border-accent text-accent bg-accent/10'
                                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
                              }`}
                            >
                              <MessageSquareText size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => watchlist.move(slug, -1)}
                              disabled={idx === 0}
                              aria-label={`Move ${shortTitle} up in queue`}
                              className="inline-flex items-center justify-center w-8 h-8 border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <ArrowUp size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => watchlist.move(slug, 1)}
                              disabled={idx === queueFilms.length - 1}
                              aria-label={`Move ${shortTitle} down in queue`}
                              className="inline-flex items-center justify-center w-8 h-8 border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <ArrowDown size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => watchlist.remove(slug)}
                              aria-label={`Remove ${shortTitle} from queue`}
                              className="inline-flex items-center justify-center w-8 h-8 border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Per-Film Note (Editable in Personal Mode, Read-Only in Shared View) */}
                    {isSharedView ? (
                      itemNote.trim() ? (
                        <div className="pt-3 border-t border-ink-faint/70 font-mono text-xs text-ink/85 leading-relaxed">
                          <span className="text-[0.6rem] uppercase tracking-[0.12em] text-accent mr-2">
                            Note ·
                          </span>
                          <span>{itemNote}</span>
                        </div>
                      ) : null
                    ) : (
                      isNoteOpen && (
                        <div className="pt-3 border-t border-ink-faint/70 flex flex-col sm:flex-row sm:items-center gap-2">
                          <label
                            htmlFor={`note-${slug}`}
                            className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-accent shrink-0"
                          >
                            Note
                          </label>
                          <input
                            id={`note-${slug}`}
                            type="text"
                            maxLength={200}
                            value={itemNote}
                            onChange={(e) => watchlist.setFilmNote(slug, e.target.value)}
                            placeholder="Why this film belongs in the reel (shared in link)..."
                            className="flex-1 bg-[#0c0c0e] border border-ink-faint px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-dim/60 focus:outline-none focus:border-accent transition-colors"
                          />
                          <span className="font-mono text-[0.58rem] text-ink-dim tabular-nums shrink-0">
                            {itemNote.length}/200
                          </span>
                        </div>
                      )
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>

      {activeProject && (
        <ProjectLightbox
          item={activeProject}
          initialTab="video"
          allProjects={queueProjectsOnly}
          onSelectProject={(nextProj) => setActiveProject(nextProj)}
          onClose={() => setActiveProject(null)}
        />
      )}

      <QrCodeModal
        isOpen={qrOpen}
        url={shareUrl}
        title={headingText}
        subtitle={`Scan to open this ${queueFilms.length}-film screening queue${hasCustomNotes ? ' with curator notes' : ''}.`}
        downloadName={activeReelTitle || 'screening-queue'}
        onClose={() => setQrOpen(false)}
      />
    </>
  );
}
