import type { VercelRequest, VercelResponse } from './contact';

const ALLOWED_FRAMES = new Set(['maxresdefault', 'hqdefault', '0', '1', '2', '3']);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawVideoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
  const rawFrame = typeof req.query.frame === 'string' ? req.query.frame.trim() : 'hqdefault';

  if (!/^[a-zA-Z0-9_-]{6,20}$/.test(rawVideoId)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID.' });
  }

  const frame = ALLOWED_FRAMES.has(rawFrame) ? rawFrame : 'hqdefault';
  const candidateFrames = frame === 'maxresdefault' ? ['maxresdefault', 'hqdefault'] : [frame, 'hqdefault'];

  for (const key of candidateFrames) {
    try {
      const upstream = await fetch(`https://img.youtube.com/vi/${rawVideoId}/${key}.jpg`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!upstream.ok) continue;

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.status(200).send(buffer);
    } catch {
      // Try next fallback frame resolution
    }
  }

  return res.status(404).json({ error: 'Video frame thumbnail unavailable.' });
}
