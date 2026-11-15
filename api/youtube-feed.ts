import type { VercelRequest, VercelResponse } from './contact.ts';

interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  published: string;
  year: number;
  dateAdded: string;
  description: string;
  url: string;
}

const DEFAULT_HANDLE = '@HussainwithaCyber-shot';
const CACHE_TTL_MS = 10 * 60 * 1000;

const channelIdCache = new Map<string, string>();
const feedCache = new Map<string, { expiresAt: number; payload: unknown }>();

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

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function extractTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? decodeXmlEntities(match[1].trim()) : '';
}

function normalizeHandleOrChannel(raw: string): { channelId?: string; handlePath?: string } {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { handlePath: DEFAULT_HANDLE };
  }
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(cleaned)) {
    return { channelId: cleaned };
  }
  const channelIdMatch = cleaned.match(/\/channel\/(UC[a-zA-Z0-9_-]{20,})/);
  if (channelIdMatch) {
    return { channelId: channelIdMatch[1] };
  }
  const handleMatch = cleaned.match(/(@[a-zA-Z0-9._-]+)/);
  if (handleMatch) {
    return { handlePath: handleMatch[1] };
  }
  if (!cleaned.startsWith('http')) {
    return { handlePath: cleaned.startsWith('@') ? cleaned : `@${cleaned}` };
  }
  return { handlePath: DEFAULT_HANDLE };
}

async function resolveChannelId(handlePath: string): Promise<string | null> {
  const cached = channelIdCache.get(handlePath.toLowerCase());
  if (cached) return cached;

  const response = await fetch(`https://www.youtube.com/${handlePath}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PortfolioFeedSync/1.0)',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!response.ok) return null;
  const html = await response.text();

  const patterns = [
    /"channelId":"(UC[a-zA-Z0-9_-]{20,})"/,
    /channel_id=(UC[a-zA-Z0-9_-]{20,})/,
    /\/channel\/(UC[a-zA-Z0-9_-]{20,})/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      channelIdCache.set(handlePath.toLowerCase(), match[1]);
      return match[1];
    }
  }
  return null;
}

function parseAtomFeed(xml: string): YouTubeFeedVideo[] {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const videos: YouTubeFeedVideo[] = [];

  for (const entry of entries) {
    const videoId = extractTag(entry, 'yt:videoId');
    const title = extractTag(entry, 'title');
    const published = extractTag(entry, 'published');
    const description = extractTag(entry, 'media:description');

    if (!videoId || !title) continue;

    const publishedDate = published ? new Date(published) : new Date();
    const validDate = Number.isNaN(publishedDate.getTime()) ? new Date() : publishedDate;
    const year = validDate.getUTCFullYear();
    const dateAdded = validDate.toISOString().slice(0, 10);

    videos.push({
      videoId,
      title,
      published: validDate.toISOString(),
      year,
      dateAdded,
      description: description ? description.slice(0, 360) : 'A short film from the YouTube archive.',
      url: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }

  return videos;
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

  const rawChannel = getQueryParam(req, 'channelId') || getQueryParam(req, 'handle') || DEFAULT_HANDLE;
  const forceRefresh = getQueryParam(req, 'refresh') === '1';

  const cacheKey = rawChannel.toLowerCase();
  const cached = feedCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    sendJson(res, 200, cached.payload);
    return;
  }

  try {
    const normalized = normalizeHandleOrChannel(rawChannel);
    let channelId = normalized.channelId || null;

    if (!channelId && normalized.handlePath) {
      channelId = await resolveChannelId(normalized.handlePath);
    }

    if (!channelId) {
      sendJson(res, 404, {
        error: 'Unable to resolve YouTube channel ID for automatic feed sync.',
      });
      return;
    }

    const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    const feedRes = await fetch(rssUrl, {
      headers: {
        Accept: 'application/atom+xml, application/xml, text/xml',
      },
    });

    if (!feedRes.ok) {
      sendJson(res, 502, {
        error: `YouTube feed returned status ${feedRes.status}.`,
      });
      return;
    }

    const xml = await feedRes.text();
    const videos = parseAtomFeed(xml);

    const payload = {
      ok: true,
      channelId,
      handle: normalized.handlePath || rawChannel,
      fetchedAt: new Date().toISOString(),
      videos,
    };

    feedCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    sendJson(res, 200, payload);
  } catch (error) {
    console.error('YouTube feed sync error:', error);
    sendJson(res, 500, { error: 'Failed to sync YouTube channel feed.' });
  }
}
