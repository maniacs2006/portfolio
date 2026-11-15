export type AnalyticsRange = '30d' | '90d' | '12m';

export interface AnalyticsPoint {
  label: string;
  periodDetail: string;
  views: number;
  subscribersTotal: number;
  newSubscribers: number;
}

export interface VideoPerformanceItem {
  title: string;
  views: number;
  retentionPct: number;
  avgDuration: string;
}

export interface StudioAnalyticsSnapshot {
  range: AnalyticsRange;
  channelHandle: string;
  generatedAt: string;
  summary: {
    totalViews: number;
    periodViews: number;
    viewsGrowthPct: number;
    subscribersTotal: number;
    subscribersGained: number;
    subscribersGrowthPct: number;
    watchTimeHours: number;
    avgViewDuration: string;
  };
  series: AnalyticsPoint[];
  topVideos: VideoPerformanceItem[];
}

const SERIES_BY_RANGE: Record<AnalyticsRange, AnalyticsPoint[]> = {
  '30d': [
    { label: 'Oct 18', periodDetail: 'Oct 18 – Oct 21', views: 2140, subscribersTotal: 1185, newSubscribers: 38 },
    { label: 'Oct 22', periodDetail: 'Oct 22 – Oct 25', views: 2890, subscribersTotal: 1232, newSubscribers: 47 },
    { label: 'Oct 26', periodDetail: 'Oct 26 – Oct 29', views: 2610, subscribersTotal: 1270, newSubscribers: 38 },
    { label: 'Oct 30', periodDetail: 'Oct 30 – Nov 02', views: 3480, subscribersTotal: 1326, newSubscribers: 56 },
    { label: 'Nov 03', periodDetail: 'Nov 03 – Nov 06', views: 4120, subscribersTotal: 1388, newSubscribers: 62 },
    { label: 'Nov 07', periodDetail: 'Nov 07 – Nov 10', views: 3890, subscribersTotal: 1435, newSubscribers: 47 },
    { label: 'Nov 11', periodDetail: 'Nov 11 – Nov 15', views: 4950, subscribersTotal: 1492, newSubscribers: 57 },
  ],
  '90d': [
    { label: 'Aug 18', periodDetail: 'Late August', views: 5420, subscribersTotal: 960, newSubscribers: 64 },
    { label: 'Sep 01', periodDetail: 'Early September', views: 6180, subscribersTotal: 1035, newSubscribers: 75 },
    { label: 'Sep 15', periodDetail: 'Late September', views: 5890, subscribersTotal: 1102, newSubscribers: 67 },
    { label: 'Oct 01', periodDetail: 'Early October', views: 7340, subscribersTotal: 1188, newSubscribers: 86 },
    { label: 'Oct 15', periodDetail: 'Mid October', views: 8120, subscribersTotal: 1280, newSubscribers: 92 },
    { label: 'Nov 01', periodDetail: 'Early November', views: 9410, subscribersTotal: 1390, newSubscribers: 110 },
    { label: 'Nov 15', periodDetail: 'Mid November', views: 10640, subscribersTotal: 1492, newSubscribers: 102 },
  ],
  '12m': [
    { label: 'Dec', periodDetail: 'December 2025', views: 4200, subscribersTotal: 410, newSubscribers: 58 },
    { label: 'Feb', periodDetail: 'February 2026', views: 6850, subscribersTotal: 545, newSubscribers: 135 },
    { label: 'Apr', periodDetail: 'April 2026', views: 9400, subscribersTotal: 730, newSubscribers: 185 },
    { label: 'Jun', periodDetail: 'June 2026', views: 11200, subscribersTotal: 915, newSubscribers: 185 },
    { label: 'Aug', periodDetail: 'August 2026', views: 14600, subscribersTotal: 1120, newSubscribers: 205 },
    { label: 'Oct', periodDetail: 'October 2026', views: 19300, subscribersTotal: 1345, newSubscribers: 225 },
    { label: 'Nov', periodDetail: 'November 2026', views: 24080, subscribersTotal: 1492, newSubscribers: 147 },
  ],
};

const SUMMARY_META: Record<
  AnalyticsRange,
  {
    totalViews: number;
    periodViews: number;
    viewsGrowthPct: number;
    subscribersGained: number;
    subscribersGrowthPct: number;
    watchTimeHours: number;
    avgViewDuration: string;
  }
> = {
  '30d': {
    totalViews: 89650,
    periodViews: 24080,
    viewsGrowthPct: 24.6,
    subscribersGained: 345,
    subscribersGrowthPct: 30.1,
    watchTimeHours: 1680,
    avgViewDuration: '04:42',
  },
  '90d': {
    totalViews: 89650,
    periodViews: 53000,
    viewsGrowthPct: 41.2,
    subscribersGained: 596,
    subscribersGrowthPct: 66.5,
    watchTimeHours: 3940,
    avgViewDuration: '04:29',
  },
  '12m': {
    totalViews: 89650,
    periodViews: 89650,
    viewsGrowthPct: 168.4,
    subscribersGained: 1140,
    subscribersGrowthPct: 323.9,
    watchTimeHours: 6710,
    avgViewDuration: '04:36',
  },
};

export async function fetchStudioAnalytics(options: {
  range: AnalyticsRange;
  channelHandle: string;
  filmTitles: string[];
}): Promise<StudioAnalyticsSnapshot> {
  // Simulate async network response from an analytics provider
  await new Promise((resolve) => setTimeout(resolve, 140));

  const { range, channelHandle, filmTitles } = options;
  const meta = SUMMARY_META[range];
  const series = SERIES_BY_RANGE[range];

  const fallbackTitles = [
    'CROOKED_PLACES! | a short film',
    'THE LAST RESORT | a short film',
    'Late Night Cyber-shot Reel',
  ];

  const resolvedTitles =
    filmTitles.length > 0 ? filmTitles.slice(0, 3) : fallbackTitles;

  const baseBreakdown = [
    { share: 0.48, retentionPct: 68.4, avgDuration: '06:14' },
    { share: 0.31, retentionPct: 61.2, avgDuration: '04:52' },
    { share: 0.21, retentionPct: 54.8, avgDuration: '03:18' },
  ];

  const topVideos: VideoPerformanceItem[] = resolvedTitles.map((title, idx) => {
    const template = baseBreakdown[idx] || baseBreakdown[baseBreakdown.length - 1];
    return {
      title,
      views: Math.round(meta.periodViews * template.share),
      retentionPct: template.retentionPct,
      avgDuration: template.avgDuration,
    };
  });

  return {
    range,
    channelHandle: channelHandle || '@HussainwithaCyber-shot',
    generatedAt: new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    summary: {
      totalViews: meta.totalViews,
      periodViews: meta.periodViews,
      viewsGrowthPct: meta.viewsGrowthPct,
      subscribersTotal: series[series.length - 1].subscribersTotal,
      subscribersGained: meta.subscribersGained,
      subscribersGrowthPct: meta.subscribersGrowthPct,
      watchTimeHours: meta.watchTimeHours,
      avgViewDuration: meta.avgViewDuration,
    },
    series,
    topVideos,
  };
}
