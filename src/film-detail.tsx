import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  ArrowLeft,
  Clock,
  Calendar,
  FileText,
  Layers,
  Play,
  ExternalLink,
  Share2,
  Check,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { projects as baselineProjects, project } from './data/projects';
import { extractdriveid } from './utils/helpers';
import { buildFilmMeta, getProjectSlug, slugifyTitle } from './utils/seo';

type DetailViewerTab = 'video' | 'script' | 'storyboard';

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
  const [dbProjects, setDbProjects] = useState<project[] | null>(null);
  const [youtubeVideos, setYoutubeVideos] = useState<project[]>([]);
  const [activeTab, setActiveTab] = useState<DetailViewerTab>('video');
  const [copied, setCopied] = useState(false);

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

  useEffect(() => {
    setActiveTab('video');
    setCopied(false);
  }, [slug]);

  const scriptId = film?.scriptpdfurl ? extractdriveid(film.scriptpdfurl) : null;
  const storyboardId = film?.storyboardpdfurl ? extractdriveid(film.storyboardpdfurl) : null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : `/films/${slug}`;

  const seoMeta = useMemo(() => {
    if (!film) return null;
    return buildFilmMeta(film, origin, pathname);
  }, [film, origin, pathname]);

  const handleCopyShareLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (!url || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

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

  const credits = Array.isArray(film.credits)
    ? film.credits.filter(
        (c) =>
          Boolean(
            c &&
              typeof c.role === 'string' &&
              typeof c.name === 'string' &&
              (c.role.trim().length > 0 || c.name.trim().length > 0)
          )
      )
    : [];
  const selections = Array.isArray(film.selections) ? film.selections : [];

  const formattedDateAdded = (() => {
    const parsed = new Date(`${film.dateAdded}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return film.dateAdded;
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  })();

  const watchTime = film.duration || `${Math.max(4, Math.round(film.description.length / 8))} min`;

  const viewerUrl = (() => {
    if (activeTab === 'script' && scriptId) {
      return `https://drive.google.com/file/d/${scriptId}/preview`;
    }
    if (activeTab === 'storyboard' && storyboardId) {
      return `https://drive.google.com/file/d/${storyboardId}/preview`;
    }
    return `https://www.youtube.com/embed/${film.youtubevideoid}`;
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

      <article className="py-10 md:py-16 max-w-5xl space-y-12">
        {/* Top Breadcrumb & Share Action */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-ink-faint">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink transition-colors whitespace-nowrap"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Selected Works</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className="inline-flex items-center gap-2 min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check size={13} className="text-accent" aria-hidden="true" /> : <Share2 size={13} aria-hidden="true" />}
            <span>{copied ? 'Share Link Copied' : 'Copy Share Link'}</span>
          </button>
        </div>

        {/* Film Header */}
        <header className="space-y-5">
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
          </div>

          <h1 className="font-display text-[clamp(2rem,4.5vw,3.75rem)] leading-[0.94] tracking-[-0.04em] uppercase text-ink text-balance">
            {film.title}
          </h1>

          <p className="text-base md:text-lg text-ink/85 leading-relaxed max-w-2xl">
            {film.description}
          </p>

          {film.directorNote && (
            <p className="text-sm text-ink-dim leading-relaxed max-w-2xl">
              <span className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-accent mr-2">
                Director&apos;s Note ·
              </span>
              {film.directorNote}
            </p>
          )}
        </header>

        {/* Interactive Player & Artifact Switcher */}
        <section aria-label="Film playback and production artifacts" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'video'}
                onClick={() => setActiveTab('video')}
                className={`inline-flex items-center gap-2 min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'video'
                    ? 'bg-ink text-bg border-ink'
                    : 'border-ink-faint text-ink-dim hover:text-ink'
                }`}
              >
                <Play size={12} aria-hidden="true" />
                <span>Final Cut</span>
              </button>
              {scriptId && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'script'}
                  onClick={() => setActiveTab('script')}
                  className={`inline-flex items-center gap-2 min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'script'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <FileText size={12} aria-hidden="true" />
                  <span>Script</span>
                </button>
              )}
              {storyboardId && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'storyboard'}
                  onClick={() => setActiveTab('storyboard')}
                  className={`inline-flex items-center gap-2 min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'storyboard'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Layers size={12} aria-hidden="true" />
                  <span>Storyboard</span>
                </button>
              )}
            </div>

            <a
              href={`https://www.youtube.com/watch?v=${film.youtubevideoid}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.1em] text-ink-dim hover:text-ink transition-colors whitespace-nowrap"
            >
              <span>Watch on YouTube</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>

          <div className="aspect-video w-full bg-[#151518] border border-ink-faint relative overflow-hidden">
            <iframe
              key={`${film.youtubevideoid}-${activeTab}`}
              src={viewerUrl}
              className="w-full h-full border-0 absolute inset-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title={`${seoMeta.shortTitle} ${activeTab}`}
            />
          </div>
        </section>

        {/* Cast & Crew Section */}
        <section className="space-y-5">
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
              {credits.map((credit, idx) => (
                <div
                  key={`${credit.role}-${credit.name}-${idx}`}
                  className="py-4 sm:pr-6 border-b border-ink-faint"
                >
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-1 tabular-nums">
                    {String(idx + 1).padStart(2, '0')} · {credit.role}
                  </span>
                  <span className="font-sans text-sm md:text-base text-ink font-medium break-words">
                    {credit.name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Selections & External Links */}
        {(selections.length > 0 || film.substackurl || film.scriptpdfurl || film.storyboardpdfurl) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-ink-faint">
            {selections.length > 0 && (
              <div>
                <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim mb-3">
                  Selections &amp; Highlights
                </h2>
                <ul className="space-y-2 font-mono text-xs text-ink/90">
                  {selections.map((sel) => (
                    <li key={sel} className="flex items-start gap-2">
                      <span className="text-accent" aria-hidden="true">·</span>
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
      </article>
    </>
  );
}
