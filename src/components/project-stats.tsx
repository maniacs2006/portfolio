import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Eye, MessageSquare, RefreshCw, ThumbsUp } from 'lucide-react';

interface YouTubeStatsResponse {
  ok?: boolean;
  videoId?: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  durationSeconds: number | null;
  publishedAt: string | null;
  engagementRatePct: number | null;
  source: 'youtube-data-api-v3' | 'youtube-public-metadata';
  fetchedAt?: string;
  error?: string;
}

interface ProjectStatsProps {
  youtubeVideoId: string;
  compact?: boolean;
}

function formatMetricNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US');
}

function formatDurationSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function ProjectStats({ youtubeVideoId, compact = false }: ProjectStatsProps) {
  const [stats, setStats] = useState<YouTubeStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStats = useCallback(
    async (refresh = false) => {
      if (!youtubeVideoId) return;
      setLoading(true);
      setError('');
      try {
        const res = await fetch(
          `/api/youtube-stats?videoId=${encodeURIComponent(youtubeVideoId)}${refresh ? '&refresh=1' : ''}`
        );
        const data = (await res.json()) as YouTubeStatsResponse;
        if (!res.ok || !data.ok) {
          setError(data.error || 'Real-time stats unavailable');
          setStats(null);
          return;
        }
        setStats(data);
      } catch {
        setError('Unable to reach YouTube stats');
        setStats(null);
      } finally {
        setLoading(false);
      }
    },
    [youtubeVideoId]
  );

  useEffect(() => {
    void fetchStats(false);
  }, [fetchStats]);

  if (compact) {
    return (
      <div
        aria-label="Project real-time YouTube statistics"
        className="px-4 py-2 border-b border-ink-faint bg-[#0d0d10] flex flex-wrap items-center justify-between gap-3 font-mono text-[0.64rem] uppercase tracking-[0.12em]"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-accent shrink-0">
            <BarChart3 size={12} aria-hidden="true" />
            <span>Project Stats</span>
          </span>

          {loading && !stats ? (
            <span className="text-ink-dim">Fetching YouTube metrics...</span>
          ) : error ? (
            <span className="text-ink-dim">{error}</span>
          ) : stats ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-ink tabular-nums">
                <Eye size={11} className="text-ink-dim shrink-0" aria-hidden="true" />
                <span>{formatMetricNumber(stats.viewCount)} Views</span>
              </span>
              {stats.likeCount !== null && (
                <span className="inline-flex items-center gap-1.5 text-ink tabular-nums">
                  <ThumbsUp size={11} className="text-ink-dim shrink-0" aria-hidden="true" />
                  <span>{formatMetricNumber(stats.likeCount)} Likes</span>
                </span>
              )}
              {stats.commentCount !== null && (
                <span className="inline-flex items-center gap-1.5 text-ink tabular-nums">
                  <MessageSquare size={11} className="text-ink-dim shrink-0" aria-hidden="true" />
                  <span>{formatMetricNumber(stats.commentCount)} Comments</span>
                </span>
              )}
              {stats.durationSeconds !== null && (
                <span className="inline-flex items-center gap-1.5 text-ink tabular-nums">
                  <Clock size={11} className="text-ink-dim shrink-0" aria-hidden="true" />
                  <span>{formatDurationSeconds(stats.durationSeconds)} Runtime</span>
                </span>
              )}
              {stats.engagementRatePct !== null && (
                <span className="text-ink-dim tabular-nums">
                  Engagement: <span className="text-ink">{stats.engagementRatePct}%</span>
                </span>
              )}
            </>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => void fetchStats(true)}
          disabled={loading}
          aria-label="Refresh YouTube statistics"
          className="inline-flex items-center gap-1 text-ink-dim hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <RefreshCw size={11} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span className="hidden sm:inline">{loading ? 'Syncing' : 'Refresh'}</span>
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Project Stats"
      className="bg-[#151518] border border-ink-faint"
    >
      <div className="px-4 py-3 border-b border-ink-faint flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] text-accent">
          <BarChart3 size={13} aria-hidden="true" />
          <span>Project Stats</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchStats(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-dim hover:text-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40"
        >
          <RefreshCw size={11} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{loading ? 'Refreshing...' : 'Refresh Stats'}</span>
        </button>
      </div>

      {loading && !stats ? (
        <div className="p-4 font-mono text-xs text-ink-dim">
          Loading real-time YouTube engagement metrics...
        </div>
      ) : error ? (
        <div className="p-4 font-mono text-xs text-ink-dim">{error}</div>
      ) : stats ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-ink-faint">
          <div className="p-4">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
              Total Views
            </span>
            <span className="font-display text-2xl text-ink tabular-nums">
              {formatMetricNumber(stats.viewCount)}
            </span>
          </div>
          <div className="p-4">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
              Likes
            </span>
            <span className="font-display text-2xl text-ink tabular-nums">
              {formatMetricNumber(stats.likeCount)}
            </span>
          </div>
          <div className="p-4">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
              Comments
            </span>
            <span className="font-display text-2xl text-ink tabular-nums">
              {formatMetricNumber(stats.commentCount)}
            </span>
          </div>
          <div className="p-4">
            <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
              Engagement / Runtime
            </span>
            <span className="font-display text-2xl text-ink tabular-nums">
              {stats.engagementRatePct !== null
                ? `${stats.engagementRatePct}%`
                : formatDurationSeconds(stats.durationSeconds)}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
