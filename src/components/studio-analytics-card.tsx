import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, TrendingUp, AlertCircle } from 'lucide-react';
import {
  fetchStudioAnalytics,
  AnalyticsRange,
  StudioAnalyticsSnapshot,
} from '../services/mockAnalyticsService';

type MetricMode = 'views' | 'subscribers';

interface StudioAnalyticsCardProps {
  channelHandle: string;
  filmTitles: string[];
  filmCount: number;
  dispatchSubscribersCount: number;
}

function formatCompactNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export default function StudioAnalyticsCard({
  channelHandle,
  filmTitles,
  filmCount,
  dispatchSubscribersCount,
}: StudioAnalyticsCardProps) {
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [metricMode, setMetricMode] = useState<MetricMode>('views');
  const [snapshot, setSnapshot] = useState<StudioAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const topThreeTitlesKey = filmTitles.slice(0, 3).join('\u0000');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const titles = topThreeTitlesKey ? topThreeTitlesKey.split('\u0000') : [];
      const data = await fetchStudioAnalytics({
        range,
        channelHandle,
        filmTitles: titles,
      });
      setSnapshot(data);
      setHoveredIndex(data.series.length - 1);
    } catch {
      setError('Unable to load channel analytics metrics.');
    } finally {
      setLoading(false);
    }
  }, [range, channelHandle, topThreeTitlesKey]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const series = snapshot?.series ?? [];
  const activeIndex =
    hoveredIndex !== null && hoveredIndex < series.length
      ? hoveredIndex
      : Math.max(0, series.length - 1);
  const activePoint = series[activeIndex];

  // SVG chart coordinate math
  const chartWidth = 760;
  const chartHeight = 200;
  const padLeft = 10;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 16;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;

  const metricValues = series.map((pt) =>
    metricMode === 'views' ? pt.views : pt.subscribersTotal
  );
  const rawMin = metricValues.length > 0 ? Math.min(...metricValues) : 0;
  const rawMax = metricValues.length > 0 ? Math.max(...metricValues) : 100;
  const minVal = metricMode === 'views' ? 0 : Math.max(0, Math.floor(rawMin * 0.9));
  const maxVal = Math.max(minVal + 1, Math.ceil(rawMax * 1.08));

  const coords = series.map((pt, idx) => {
    const val = metricMode === 'views' ? pt.views : pt.subscribersTotal;
    const x =
      series.length <= 1
        ? padLeft + plotWidth / 2
        : padLeft + (idx / (series.length - 1)) * plotWidth;
    const ratio = (val - minVal) / (maxVal - minVal);
    const y = padTop + plotHeight - ratio * plotHeight;
    return { x, y, val, pt };
  });

  const linePath =
    coords.length > 0
      ? coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
      : '';

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : '';

  const rangeLabel =
    range === '30d' ? 'Last 30 Days' : range === '90d' ? 'Last 90 Days' : 'Last 12 Months';

  return (
    <section
      aria-label="Channel Performance Analytics"
      className="bg-[#151518] border border-ink-faint"
    >
      {/* Card Header & Interactive Controls */}
      <div className="px-6 py-5 border-b border-ink-faint flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim mb-1.5">
            <span className="text-accent">Channel Analytics</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[260px]">{channelHandle || '@HussainwithaCyber-shot'}</span>
            <span aria-hidden="true">·</span>
            <span>Mock Analytics Service</span>
          </div>
          <h2 className="font-display text-xl md:text-2xl uppercase tracking-[-0.02em] text-ink">
            Audience &amp; Reach Overview
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Analytics timeframe"
            className="inline-flex items-center border border-ink-faint bg-[#0c0c0e] p-0.5"
          >
            {(['30d', '90d', '12m'] as AnalyticsRange[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRange(option)}
                className={`min-h-[34px] px-3 font-mono text-[0.65rem] uppercase tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink ${
                  range === option
                    ? 'bg-ink text-bg'
                    : 'text-ink-dim hover:text-ink'
                }`}
              >
                {option.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink"
            aria-label="Refresh analytics"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-6 flex items-center justify-between gap-4 font-mono text-xs text-accent">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="min-h-[36px] px-3.5 py-1.5 border border-accent/60 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      ) : loading && !snapshot ? (
        <div className="p-6 space-y-6 animate-pulse">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="space-y-2">
                <div className="h-3 w-24 bg-[#0c0c0e]" />
                <div className="h-8 w-28 bg-[#0c0c0e]" />
                <div className="h-3 w-20 bg-[#0c0c0e]" />
              </div>
            ))}
          </div>
          <div className="h-[200px] w-full bg-[#0c0c0e]" />
        </div>
      ) : snapshot ? (
        <>
          {/* 4-Column Hairline-Separated KPI Strip (Zero Nested Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-ink-faint divide-y sm:divide-y-0 sm:divide-x divide-ink-faint">
            <div className="p-6">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
                Total Video Views
              </span>
              <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
                {formatCompactNumber(snapshot.summary.totalViews)}
              </div>
              <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums flex items-center gap-1.5">
                <TrendingUp size={12} className="text-accent shrink-0" aria-hidden="true" />
                <span className="text-accent">+{snapshot.summary.viewsGrowthPct}%</span>
                <span>({formatCompactNumber(snapshot.summary.periodViews)} in {range.toUpperCase()})</span>
              </div>
            </div>

            <div className="p-6">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
                YouTube Subscribers
              </span>
              <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
                {formatCompactNumber(snapshot.summary.subscribersTotal)}
              </div>
              <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums flex items-center gap-1.5">
                <span className="text-accent">+{formatCompactNumber(snapshot.summary.subscribersGained)}</span>
                <span>(+{snapshot.summary.subscribersGrowthPct}% over {rangeLabel.toLowerCase()})</span>
              </div>
            </div>

            <div className="p-6">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
                Watch Time ({range.toUpperCase()})
              </span>
              <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
                {formatCompactNumber(snapshot.summary.watchTimeHours)} hrs
              </div>
              <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
                Avg view duration: {snapshot.summary.avgViewDuration}
              </div>
            </div>

            <div className="p-6">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2">
                Studio Catalog &amp; List
              </span>
              <div className="font-display text-3xl text-ink tabular-nums tracking-tight">
                {filmCount} {filmCount === 1 ? 'Film' : 'Films'}
              </div>
              <div className="mt-2 font-mono text-[0.65rem] text-ink-dim tabular-nums">
                {dispatchSubscribersCount} Dispatch newsletter subscriber{dispatchSubscribersCount === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          {/* Interactive Growth Over Time Chart */}
          <div className="p-6 border-b border-ink-faint">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Chart metric selector"
                  className="inline-flex items-center border border-ink-faint bg-[#0c0c0e] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setMetricMode('views')}
                    className={`min-h-[34px] px-3.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink ${
                      metricMode === 'views'
                        ? 'bg-accent text-ink'
                        : 'text-ink-dim hover:text-ink'
                    }`}
                  >
                    Video Views
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode('subscribers')}
                    className={`min-h-[34px] px-3.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink ${
                      metricMode === 'subscribers'
                        ? 'bg-ink text-bg'
                        : 'text-ink-dim hover:text-ink'
                    }`}
                  >
                    Subscriber Growth
                  </button>
                </div>

                {activePoint && (
                  <div className="font-mono text-xs text-ink-dim tabular-nums flex flex-wrap items-center gap-2">
                    <span className="text-ink">{activePoint.periodDetail}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCompactNumber(activePoint.views)} views</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatCompactNumber(activePoint.subscribersTotal)} subs (+
                      {activePoint.newSubscribers})
                    </span>
                  </div>
                )}
              </div>

              <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums whitespace-nowrap">
                Updated {snapshot.generatedAt}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <div className="min-w-[460px]">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-[200px] overflow-visible"
                  role="img"
                  aria-label={
                    metricMode === 'views'
                      ? 'YouTube video views growth over time chart'
                      : 'YouTube subscriber count growth over time chart'
                  }
                >
                  <defs>
                    <linearGradient id="studioMetricGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={metricMode === 'views' ? '#ff3e00' : '#f0f0f2'}
                        stopOpacity="0.28"
                      />
                      <stop
                        offset="100%"
                        stopColor={metricMode === 'views' ? '#ff3e00' : '#f0f0f2'}
                        stopOpacity="0.01"
                      />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Reference Gridlines */}
                  {[0.25, 0.5, 0.75, 1].map((step) => {
                    const y = padTop + plotHeight - step * plotHeight;
                    return (
                      <line
                        key={step}
                        x1={padLeft}
                        x2={chartWidth - padRight}
                        y1={y}
                        y2={y}
                        stroke="rgba(240, 240, 242, 0.08)"
                        strokeDasharray="3 4"
                      />
                    );
                  })}

                  {/* Active Vertical Guide */}
                  {coords[activeIndex] && (
                    <line
                      x1={coords[activeIndex].x}
                      x2={coords[activeIndex].x}
                      y1={padTop}
                      y2={padTop + plotHeight}
                      stroke="rgba(240, 240, 242, 0.2)"
                      strokeWidth="1"
                    />
                  )}

                  {/* Area Fill */}
                  {areaPath && (
                    <path d={areaPath} fill="url(#studioMetricGradient)" />
                  )}

                  {/* Trend Line */}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke={metricMode === 'views' ? '#ff3e00' : '#f0f0f2'}
                      strokeWidth="2.25"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Interactive Data Nodes */}
                  {coords.map((c, idx) => {
                    const isActive = idx === activeIndex;
                    const strokeColor = metricMode === 'views' ? '#ff3e00' : '#f0f0f2';
                    return (
                      <g key={c.pt.label}>
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={isActive ? 5.5 : 3.5}
                          fill={isActive ? strokeColor : '#151518'}
                          stroke={strokeColor}
                          strokeWidth="2"
                        />
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={20}
                          fill="transparent"
                          className="cursor-pointer"
                          tabIndex={0}
                          aria-label={`${c.pt.periodDetail}: ${formatCompactNumber(c.pt.views)} views, ${formatCompactNumber(c.pt.subscribersTotal)} subscribers`}
                          onMouseEnter={() => setHoveredIndex(idx)}
                          onFocus={() => setHoveredIndex(idx)}
                          onClick={() => setHoveredIndex(idx)}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* X-Axis Labels */}
                <div className="flex items-center justify-between pt-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                  {series.map((pt, idx) => (
                    <button
                      key={pt.label}
                      type="button"
                      onClick={() => setHoveredIndex(idx)}
                      className={`px-1 py-0.5 transition-colors cursor-pointer ${
                        idx === activeIndex ? 'text-ink' : 'text-ink-dim hover:text-ink'
                      }`}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Top Performing Videos Breakdown Strip */}
          <div className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim shrink-0">
              Top Titles ({range.toUpperCase()})
            </span>
            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
              {snapshot.topVideos.map((video) => (
                <div key={video.title} className="min-w-0">
                  <div className="font-mono text-xs text-ink truncate" title={video.title}>
                    {video.title}
                  </div>
                  <div className="font-mono text-[0.65rem] text-ink-dim tabular-nums mt-0.5">
                    {formatCompactNumber(video.views)} views · {video.retentionPct}% avg retention
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
