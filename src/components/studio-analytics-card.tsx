import { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, ExternalLink, AlertCircle, Scissors } from 'lucide-react';
import type { project } from '../data/projects';
import { getFilmMetricId, type FilmMetricsRecord } from '../utils/film-metrics';

type SortMetric = 'views' | 'likes' | 'comments' | 'engagement';

interface YouTubeStatsApiPayload {
  ok?: boolean;
  videoId?: string;
  viewCount?: number | null;
  likeCount?: number | null;
  commentCount?: number | null;
  durationSeconds?: number | null;
  publishedAt?: string | null;
  engagementRatePct?: number | null;
  source?: 'youtube-data-api-v3' | 'youtube-public-metadata';
  fetchedAt?: string;
}

interface FilmMetricRow {
  id: string;
  title: string;
  shortTitle: string;
  year: number;
  youtubevideoid: string;
  published: boolean;
  isDirectorsCut: boolean;
  hasScript: boolean;
  hasStoryboard: boolean;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  durationSeconds: number | null;
  engagementRatePct: number | null;
  source: 'youtube-data-api-v3' | 'youtube-public-metadata' | 'unavailable';
}

interface StudioAnalyticsCardProps {
  channelHandle: string;
  films: Array<project & { id: string }>;
  messagesCount: number;
  unreadMessagesCount: number;
  dispatchSubscribersCount: number;
  festivalPinsCount?: number;
  festivalAwardsCount?: number;
  btsPhotosCount?: number;
  slateCount?: number;
  filmMetrics?: FilmMetricsRecord[];
  onRefreshMetrics?: () => Promise<void> | void;
}

const MAX_FETCHED_VIDEOS = 12;

function formatNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US');
}

function formatDurationMinutes(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function StudioAnalyticsCard({
  channelHandle,
  films,
  messagesCount,
  unreadMessagesCount,
  dispatchSubscribersCount,
  festivalPinsCount = 0,
  festivalAwardsCount = 0,
  btsPhotosCount = 0,
  slateCount = 0,
  filmMetrics = [],
  onRefreshMetrics,
}: StudioAnalyticsCardProps) {
  const [sortMetric, setSortMetric] = useState<SortMetric>('views');
  const [statsByVideoId, setStatsByVideoId] = useState<Record<string, YouTubeStatsApiPayload | null>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [dataSources, setDataSources] = useState<string[]>([]);

  const uniqueVideoIdsKey = useMemo(() => {
    const ids = Array.from(
      new Set(
        films
          .map((f) => f.youtubevideoid?.trim())
          .filter((id): id is string => Boolean(id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)))
      )
    ).slice(0, MAX_FETCHED_VIDEOS);
    return ids.join(',');
  }, [films]);

  const loadLiveStats = useCallback(
    async (forceRefresh = false) => {
      const videoIds = uniqueVideoIdsKey ? uniqueVideoIdsKey.split(',').filter(Boolean) : [];
      if (videoIds.length === 0) {
        setStatsByVideoId({});
        setDataSources([]);
        setLastUpdated(
          new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        );
        return;
      }

      setLoading(true);
      setError('');

      try {
        const results = await Promise.allSettled(
          videoIds.map(async (videoId) => {
            const url = `/api/youtube-stats?videoId=${encodeURIComponent(videoId)}${forceRefresh ? '&refresh=1' : ''}`;
            const res = await fetch(url);
            if (!res.ok) {
              return { videoId, payload: null as YouTubeStatsApiPayload | null };
            }
            const payload = (await res.json()) as YouTubeStatsApiPayload;
            return {
              videoId,
              payload: payload?.ok ? payload : null,
            };
          })
        );

        const nextMap: Record<string, YouTubeStatsApiPayload | null> = {};
        const seenSources = new Set<string>();
        let successCount = 0;

        for (const result of results) {
          if (result.status === 'fulfilled') {
            nextMap[result.value.videoId] = result.value.payload;
            if (result.value.payload) {
              successCount += 1;
              if (result.value.payload.source) {
                seenSources.add(result.value.payload.source);
              }
            }
          }
        }

        setStatsByVideoId(nextMap);
        setDataSources(Array.from(seenSources));
        setLastUpdated(
          new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        );

        if (successCount === 0 && videoIds.length > 0) {
          setError('Live YouTube metrics could not be reached right now. Showing live Firestore catalog counts.');
        }
      } catch {
        setError('Unable to reach /api/youtube-stats. Showing live Firestore counts.');
      } finally {
        setLoading(false);
      }
    },
    [uniqueVideoIdsKey]
  );

  useEffect(() => {
    void loadLiveStats(false);
  }, [loadLiveStats]);

  const rows: FilmMetricRow[] = useMemo(() => {
    return films.map((film) => {
      const stats = statsByVideoId[film.youtubevideoid] ?? null;
      return {
        id: film.id,
        title: film.title,
        shortTitle: film.title.split('|')[0].trim(),
        year: film.year,
        youtubevideoid: film.youtubevideoid,
        published: film.published !== false,
        isDirectorsCut: Boolean(film.isDirectorsCut),
        hasScript: Boolean(film.scriptpdfurl?.trim()),
        hasStoryboard: Boolean(film.storyboardpdfurl?.trim()),
        viewCount: typeof stats?.viewCount === 'number' ? stats.viewCount : null,
        likeCount: typeof stats?.likeCount === 'number' ? stats.likeCount : null,
        commentCount: typeof stats?.commentCount === 'number' ? stats.commentCount : null,
        durationSeconds: typeof stats?.durationSeconds === 'number' ? stats.durationSeconds : null,
        engagementRatePct:
          typeof stats?.engagementRatePct === 'number' ? stats.engagementRatePct : null,
        source: stats?.source ?? 'unavailable',
      };
    });
  }, [films, statsByVideoId]);

  const sortedRows = useMemo(() => {
    const getVal = (row: FilmMetricRow): number => {
      if (sortMetric === 'views') return row.viewCount ?? -1;
      if (sortMetric === 'likes') return row.likeCount ?? -1;
      if (sortMetric === 'comments') return row.commentCount ?? -1;
      return row.engagementRatePct ?? -1;
    };
    return [...rows].sort((a, b) => getVal(b) - getVal(a) || b.year - a.year);
  }, [rows, sortMetric]);

  const aggregates = useMemo(() => {
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let viewsWithData = 0;
    let likesWithData = 0;
    let commentsWithData = 0;
    let publishedCount = 0;
    let directorsCutCount = 0;
    let scriptsCount = 0;
    let storyboardsCount = 0;
    let totalRuntimeSeconds = 0;

    for (const row of rows) {
      if (row.published) publishedCount += 1;
      if (row.isDirectorsCut) directorsCutCount += 1;
      if (row.hasScript) scriptsCount += 1;
      if (row.hasStoryboard) storyboardsCount += 1;
      if (row.viewCount !== null) {
        totalViews += row.viewCount;
        viewsWithData += 1;
      }
      if (row.likeCount !== null) {
        totalLikes += row.likeCount;
        likesWithData += 1;
      }
      if (row.commentCount !== null) {
        totalComments += row.commentCount;
        commentsWithData += 1;
      }
      if (row.durationSeconds !== null) {
        totalRuntimeSeconds += row.durationSeconds;
      }
    }

    const engagementRatePct =
      totalViews > 0 && (likesWithData > 0 || commentsWithData > 0)
        ? Number((((totalLikes + totalComments) / totalViews) * 100).toFixed(1))
        : null;

    return {
      totalViews,
      totalLikes,
      totalComments,
      viewsWithData,
      likesWithData,
      commentsWithData,
      engagementRatePct,
      publishedCount,
      directorsCutCount,
      scriptsCount,
      storyboardsCount,
      totalRuntimeSeconds,
    };
  }, [rows]);

  const metricsByFilmId = useMemo(() => {
    const map = new Map<string, FilmMetricsRecord>();
    for (const entry of filmMetrics) {
      map.set(entry.filmId, entry);
    }
    return map;
  }, [filmMetrics]);

  const trackedTotals = useMemo(() => {
    let pageViews = 0;
    let pressKitOpens = 0;
    let pressKitDownloads = 0;
    for (const entry of filmMetrics) {
      pageViews += entry.views;
      pressKitOpens += entry.pressKitOpens;
      pressKitDownloads += entry.pressKitDownloads;
    }
    return {
      pageViews,
      pressKitOpens,
      pressKitDownloads,
      filmsTracked: filmMetrics.length,
    };
  }, [filmMetrics]);

  const maxBarValue = useMemo(() => {
    let max = 0;
    for (const row of sortedRows) {
      const value =
        sortMetric === 'views'
          ? row.viewCount ?? 0
          : sortMetric === 'likes'
            ? row.likeCount ?? 0
            : sortMetric === 'comments'
              ? row.commentCount ?? 0
              : row.engagementRatePct ?? 0;
      if (value > max) max = value;
    }
    return max;
  }, [sortedRows, sortMetric]);

  const sourceLabel = useMemo(() => {
    if (dataSources.includes('youtube-data-api-v3')) {
      return 'YouTube Data API v3 · Live Firestore';
    }
    if (dataSources.includes('youtube-public-metadata')) {
      return 'YouTube Live Metadata · Live Firestore';
    }
    return 'Live Firestore';
  }, [dataSources]);

  const metricTabs: Array<{ id: SortMetric; label: string }> = [
    { id: 'views', label: 'Views' },
    { id: 'likes', label: 'Likes' },
    { id: 'comments', label: 'Comments' },
    { id: 'engagement', label: 'Engagement %' },
  ];

  return (
    <section
      aria-label="Live Studio & Channel Analytics"
      className="bg-[#151518] border border-ink-faint"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-ink-faint flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim mb-1.5">
            <span className="text-accent">Live Analytics</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[260px]">
              {channelHandle || '@HussainwithaCyber-shot'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel}</span>
          </div>
          <h2 className="font-display text-xl md:text-2xl uppercase tracking-[-0.02em] text-ink">
            Audience &amp; Studio Overview
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {lastUpdated && (
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums whitespace-nowrap">
              Updated {lastUpdated}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              void loadLiveStats(true);
              void onRefreshMetrics?.();
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink"
            aria-label="Refresh live YouTube and Firestore stats"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-6 py-3 border-b border-ink-faint bg-[#121215] flex items-center gap-2 font-mono text-[0.68rem] text-accent">
          <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 4-Column Live KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-ink-faint divide-y sm:divide-y-0 sm:divide-x divide-ink-faint">
        <div className="p-6">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
            Total YouTube Views
          </span>
          <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
            {loading && aggregates.viewsWithData === 0
              ? '—'
              : aggregates.viewsWithData > 0
                ? formatNumber(aggregates.totalViews)
                : '—'}
          </div>
          <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
            {aggregates.viewsWithData} of {Math.min(films.length, MAX_FETCHED_VIDEOS)} films reporting
          </div>
        </div>

        <div className="p-6">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
            Likes &amp; Engagement
          </span>
          <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
            {aggregates.likesWithData > 0 ? formatNumber(aggregates.totalLikes) : '—'}
          </div>
          <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
            {aggregates.commentsWithData > 0
              ? `${formatNumber(aggregates.totalComments)} comments`
              : 'No comments data'}
            {aggregates.engagementRatePct !== null
              ? ` · ${aggregates.engagementRatePct}% rate`
              : ''}
          </div>
        </div>

        <div className="p-6">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
            Archive Catalog
          </span>
          <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
            {films.length} {films.length === 1 ? 'Film' : 'Films'}
          </div>
          <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
            {aggregates.publishedCount} live · {aggregates.directorsCutCount} Director&apos;s Cut
            {aggregates.totalRuntimeSeconds > 0
              ? ` · ${Math.round(aggregates.totalRuntimeSeconds / 60)} min total`
              : ''}
          </div>
        </div>

        <div className="p-6">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
            Audience &amp; Inbox
          </span>
          <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
            {formatNumber(dispatchSubscribersCount)}
          </div>
          <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
            Dispatch subs · {messagesCount} inquiries
            {unreadMessagesCount > 0 ? (
              <span className="text-accent"> ({unreadMessagesCount} unread)</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3-Column Cloud Portfolio Assets Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-ink-faint divide-y sm:divide-y-0 sm:divide-x divide-ink-faint bg-[#121215]">
        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block">
              Festival Pins
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim tabular-nums">
              {festivalAwardsCount} {festivalAwardsCount === 1 ? 'award' : 'awards'} pinned
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {festivalPinsCount}
          </span>
        </div>

        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block">
              BTS Gallery Stills
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim">
              About &amp; press kit synced
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {btsPhotosCount}
          </span>
        </div>

        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block">
              Upcoming Slate
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim">
              Works in progress live
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {slateCount}
          </span>
        </div>
      </div>

      {/* 3-Column Live Tracked Portfolio Activity Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-ink-faint divide-y sm:divide-y-0 sm:divide-x divide-ink-faint bg-[#0f0f12]">
        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-accent block">
              Site Film Views
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim tabular-nums">
              {trackedTotals.filmsTracked}{' '}
              {trackedTotals.filmsTracked === 1 ? 'film' : 'films'} tracked live
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {formatNumber(trackedTotals.pageViews)}
          </span>
        </div>

        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block">
              Press Kit Views
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim">
              One-sheet EPK opens
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {formatNumber(trackedTotals.pressKitOpens)}
          </span>
        </div>

        <div className="px-6 py-4 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block">
              Press Kit Exports
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim">
              HTML one-sheet downloads
            </span>
          </div>
          <span className="font-display text-2xl text-ink tabular-nums tracking-tight">
            {formatNumber(trackedTotals.pressKitDownloads)}
          </span>
        </div>
      </div>

      {/* Interactive Per-Film Live Performance Bars */}
      <div className="p-6 border-b border-ink-faint">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
              Compare Films By
            </span>
            <div
              role="group"
              aria-label="Sort performance metric"
              className="inline-flex flex-wrap items-center border border-ink-faint bg-[#0c0c0e] p-0.5"
            >
              {metricTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortMetric(tab.id)}
                  className={`min-h-[32px] px-3 font-mono text-[0.63rem] uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink ${
                    sortMetric === tab.id
                      ? tab.id === 'views'
                        ? 'bg-accent text-ink'
                        : 'bg-ink text-bg'
                      : 'text-ink-dim hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
            {aggregates.scriptsCount} scripts · {aggregates.storyboardsCount} storyboards attached
          </span>
        </div>

        {films.length === 0 ? (
          <p className="font-mono text-xs text-ink-dim py-4">
            No films in Firestore yet. Import baseline films or sync YouTube below to view live metrics.
          </p>
        ) : (
          <div className="space-y-3">
            {sortedRows.map((row) => {
              const rawValue =
                sortMetric === 'views'
                  ? row.viewCount
                  : sortMetric === 'likes'
                    ? row.likeCount
                    : sortMetric === 'comments'
                      ? row.commentCount
                      : row.engagementRatePct;
              const widthPct =
                rawValue !== null && maxBarValue > 0
                  ? Math.max(4, Math.min(100, (rawValue / maxBarValue) * 100))
                  : 0;
              const valueLabel =
                rawValue === null
                  ? loading
                    ? '...'
                    : 'N/A'
                  : sortMetric === 'engagement'
                    ? `${rawValue}%`
                    : formatNumber(rawValue);

              return (
                <div
                  key={row.id}
                  className="grid grid-cols-1 md:grid-cols-[minmax(0,220px)_1fr_auto] items-center gap-2 md:gap-4"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono text-xs text-ink truncate" title={row.title}>
                      {row.shortTitle}
                    </span>
                    {row.isDirectorsCut && (
                      <Scissors
                        size={11}
                        className="text-accent shrink-0"
                        aria-label="Director's Cut"
                      />
                    )}
                  </div>

                  <div className="h-6 w-full bg-[#0c0c0e] border border-ink-faint/70 relative overflow-hidden">
                    {widthPct > 0 && (
                      <div
                        className={`h-full transition-all duration-300 ${
                          sortMetric === 'views' ? 'bg-accent/80' : 'bg-ink/75'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 font-mono text-xs tabular-nums min-w-[110px]">
                    <span className={rawValue === null ? 'text-ink-dim' : 'text-ink'}>
                      {valueLabel}
                    </span>
                    <a
                      href={`https://www.youtube.com/watch?v=${row.youtubevideoid}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-ink-dim hover:text-ink transition-colors"
                      aria-label={`Open ${row.shortTitle} on YouTube`}
                      title="Watch on YouTube"
                    >
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Single-Datum Per-Film Stats Table */}
      {sortedRows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[0.68rem]">
            <thead>
              <tr className="border-b border-ink-faint text-ink-dim uppercase tracking-[0.12em]">
                <th className="px-6 py-3 font-normal">Film</th>
                <th className="px-4 py-3 font-normal text-right">Year</th>
                <th className="px-4 py-3 font-normal text-right">Length</th>
                <th className="px-4 py-3 font-normal text-right">Views</th>
                <th className="px-4 py-3 font-normal text-right">Site</th>
                <th className="px-4 py-3 font-normal text-right">EPK</th>
                <th className="px-4 py-3 font-normal text-right">Likes</th>
                <th className="px-4 py-3 font-normal text-right">Comments</th>
                <th className="px-6 py-3 font-normal text-right">Engagement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-faint/60">
              {sortedRows.map((row) => {
                const tracked = metricsByFilmId.get(getFilmMetricId(row));
                return (
                <tr key={row.id} className="hover:bg-[#19191d] transition-colors">
                  <td className="px-6 py-3 text-ink max-w-[260px] truncate" title={row.title}>
                    {row.shortTitle}
                    {row.isDirectorsCut ? (
                      <span className="ml-2 text-accent uppercase tracking-[0.1em] text-[0.58rem]">
                        DC
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right text-ink-dim tabular-nums">{row.year}</td>
                  <td className="px-4 py-3 text-right text-ink-dim tabular-nums">
                    {formatDurationMinutes(row.durationSeconds)}
                  </td>
                  <td className="px-4 py-3 text-right text-ink tabular-nums">
                    {formatNumber(row.viewCount)}
                  </td>
                  <td className="px-4 py-3 text-right text-accent tabular-nums">
                    {tracked ? formatNumber(tracked.views) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-ink-dim tabular-nums">
                    {tracked
                      ? `${tracked.pressKitOpens}/${tracked.pressKitDownloads}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-ink-dim tabular-nums">
                    {formatNumber(row.likeCount)}
                  </td>
                  <td className="px-4 py-3 text-right text-ink-dim tabular-nums">
                    {formatNumber(row.commentCount)}
                  </td>
                  <td className="px-6 py-3 text-right text-ink-dim tabular-nums">
                    {row.engagementRatePct !== null ? `${row.engagementRatePct}%` : '—'}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
