import type { VercelRequest, VercelResponse } from './contact.ts';

export interface YouTubeVideoStatsPayload {
  ok: true;
  videoId: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  durationSeconds: number | null;
  publishedAt: string | null;
  engagementRatePct: number | null;
  source: 'youtube-data-api-v3' | 'youtube-public-metadata';
  fetchedAt: string;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{6,20}$/;
const CACHE_TTL_MS = 3 * 60 * 1000;
const statsCache = new Map<string, { expiresAt: number; payload: YouTubeVideoStatsPayload }>();

function sendJson(res: VercelResponse, statusCode: number, payload: unknown) {
  if ('status' in res && typeof res.status === 'function' && 'json' in res && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getQueryParam(req: VercelRequest, key: string): string {
  const reqUrl = req.url || '';
  const queryPart = reqUrl.includes('?') ? reqUrl.slice(reqUrl.indexOf('?') + 1) : '';
  const params = new URLSearchParams(queryPart);
  const direct = params.get(key);
  if (direct) return direct.trim();
  const fromQueryObj = req.query?.[key];
  if (typeof fromQueryObj === 'string') return fromQueryObj.trim();
  if (Array.isArray(fromQueryObj) && fromQueryObj[0]) return fromQueryObj[0].trim();
  return '';
}

function parseIsoDurationSeconds(iso?: string): number | null {
  if (!iso) return null;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : null;
}

function computeEngagementRate(
  views: number | null,
  likes: number | null,
  comments: number | null
): number | null {
  if (!views || views <= 0) return null;
  if (likes === null && comments === null) return null;
  const interactions = (likes || 0) + (comments || 0);
  const pct = (interactions / views) * 100;
  return Number.isFinite(pct) ? Number(pct.toFixed(1)) : null;
}

async function fetchViaYouTubeDataApi(
  videoId: string,
  apiKey: string
): Promise<YouTubeVideoStatsPayload | null> {
  const url = `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,snippet&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const json = (await res.json()) as {
    items?: Array<{
      statistics?: {
        viewCount?: string;
        likeCount?: string;
        commentCount?: string;
      };
      contentDetails?: {
        duration?: string;
      };
      snippet?: {
        publishedAt?: string;
      };
    }>;
  };

  const item = json.items?.[0];
  if (!item) return null;

  const viewCount =
    item.statistics?.viewCount !== undefined ? Number(item.statistics.viewCount) : null;
  const likeCount =
    item.statistics?.likeCount !== undefined ? Number(item.statistics.likeCount) : null;
  const commentCount =
    item.statistics?.commentCount !== undefined ? Number(item.statistics.commentCount) : null;
  const durationSeconds = parseIsoDurationSeconds(item.contentDetails?.duration);

  return {
    ok: true,
    videoId,
    viewCount: viewCount !== null && Number.isFinite(viewCount) ? viewCount : null,
    likeCount: likeCount !== null && Number.isFinite(likeCount) ? likeCount : null,
    commentCount: commentCount !== null && Number.isFinite(commentCount) ? commentCount : null,
    durationSeconds,
    publishedAt: item.snippet?.publishedAt || null,
    engagementRatePct: computeEngagementRate(viewCount, likeCount, commentCount),
    source: 'youtube-data-api-v3',
    fetchedAt: new Date().toISOString(),
  };
}

function parseFormattedMetricCount(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  const direct = Number(cleaned);
  if (Number.isFinite(direct)) return Math.round(direct);
  const match = cleaned.match(/^([\d.]+)\s*([KMB])$/i);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;
  const mult =
    match[2].toUpperCase() === 'B'
      ? 1_000_000_000
      : match[2].toUpperCase() === 'M'
        ? 1_000_000
        : 1_000;
  return Math.round(base * mult);
}

async function fetchViaPublicYouTubeMetadata(
  videoId: string
): Promise<YouTubeVideoStatsPayload | null> {
  const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PortfolioStatsReader/1.0)',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!res.ok) return null;
  const html = await res.text();

  const viewMatch =
    html.match(/"viewCount":"(\d+)"/) ||
    html.match(/<meta\s+itemprop="interactionCount"\s+content="(\d+)"/i);
  const lengthMatch = html.match(/"lengthSeconds":"(\d+)"/);
  const publishMatch = html.match(/"publishDate":"([^"]+)"/);

  const likeLabelMatch =
    html.match(/"label":"([\d,]+)\s+likes?"/i) ||
    html.match(/"likeCount":(\d+)/) ||
    html.match(/like this video along with ([\d,]+) other/i);

  const commentCountMatch =
    html.match(/"commentCount":\{"simpleText":"([\d,.KMB]+)"\}/i) ||
    html.match(/"headerText":\{"runs":\[\{"text":"Comments"\},\{"text":"([\d,.KMB]+)"\}/i);

  const viewCount = viewMatch ? Number(viewMatch[1]) : null;
  const durationSeconds = lengthMatch ? Number(lengthMatch[1]) : null;
  const likeCount = likeLabelMatch ? parseFormattedMetricCount(likeLabelMatch[1]) : null;
  const commentCount = commentCountMatch
    ? parseFormattedMetricCount(commentCountMatch[1])
    : null;

  if (viewCount === null && durationSeconds === null && likeCount === null) {
    return null;
  }

  return {
    ok: true,
    videoId,
    viewCount: viewCount !== null && Number.isFinite(viewCount) ? viewCount : null,
    likeCount,
    commentCount,
    durationSeconds:
      durationSeconds !== null && Number.isFinite(durationSeconds) ? durationSeconds : null,
    publishedAt: publishMatch ? publishMatch[1] : null,
    engagementRatePct: computeEngagementRate(viewCount, likeCount, commentCount),
    source: 'youtube-public-metadata',
    fetchedAt: new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, null);
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }

  const videoId = getQueryParam(req, 'videoId');
  const forceRefresh = getQueryParam(req, 'refresh') === '1';

  if (!VIDEO_ID_REGEX.test(videoId)) {
    sendJson(res, 400, { error: 'Valid YouTube videoId parameter is required.' });
    return;
  }

  const cached = statsCache.get(videoId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    sendJson(res, 200, cached.payload);
    return;
  }

  try {
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    let payload: YouTubeVideoStatsPayload | null = null;

    if (apiKey) {
      payload = await fetchViaYouTubeDataApi(videoId, apiKey);
    }

    if (!payload) {
      payload = await fetchViaPublicYouTubeMetadata(videoId);
    }

    if (!payload) {
      sendJson(res, 404, { error: 'YouTube statistics are currently unavailable for this video.' });
      return;
    }

    statsCache.set(videoId, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    sendJson(res, 200, payload);
  } catch (error) {
    console.error('YouTube stats error:', error);
    sendJson(res, 500, { error: 'Failed to retrieve YouTube engagement data.' });
  }
}
