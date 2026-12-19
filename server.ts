import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import contactHandler from './api/contact.ts';
import newsletterHandler from './api/newsletter.ts';
import youtubeFeedHandler from './api/youtube-feed.ts';
import youtubeStatsHandler from './api/youtube-stats.ts';
import youtubeFrameHandler from './api/youtube-frame.ts';
import type { VercelRequest, VercelResponse } from './api/contact.ts';
import { projects as baselineProjects, project } from './src/data/projects.ts';
import { buildFilmMeta, getProjectSlug, slugifyTitle } from './src/utils/seo.ts';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveProjectBySlug(slug: string): Promise<project | null> {
  const target = slug.toLowerCase();
  const baselineMatch = baselineProjects.find(
    (item) =>
      getProjectSlug(item).toLowerCase() === target ||
      slugifyTitle(item.title) === target ||
      item.youtubevideoid.toLowerCase() === target
  );
  if (baselineMatch) return baselineMatch;

  // Attempt lookup of published film stored in Firestore via public REST API
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/projects/${encodeURIComponent(slug)}`;
    const response = await fetch(firestoreUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (response.ok) {
      const doc = (await response.json()) as {
        fields?: Record<
          string,
          { stringValue?: string; integerValue?: string; booleanValue?: boolean }
        >;
      };
      const fields = doc.fields;
      if (fields && fields.published?.booleanValue !== false && fields.title?.stringValue) {
        return {
          id: slug,
          title: fields.title.stringValue,
          year: Number(fields.year?.integerValue || new Date().getFullYear()),
          dateAdded: fields.dateAdded?.stringValue || new Date().toISOString().slice(0, 10),
          duration: fields.duration?.stringValue || 'Short Film',
          description: fields.description?.stringValue || '',
          directorNote: fields.directorNote?.stringValue || '',
          youtubevideoid: fields.youtubevideoid?.stringValue || 'nxSxkid7w6E',
          scriptpdfurl: fields.scriptpdfurl?.stringValue || '',
          storyboardpdfurl: fields.storyboardpdfurl?.stringValue || '',
          substackurl: fields.substackurl?.stringValue || '',
          published: true,
        };
      }
    }
  } catch {
    // Ignore transient network errors during crawler meta lookup
  }

  return null;
}

function injectFilmMetaTags(html: string, film: project, originUrl: string, pathname: string): string {
  const meta = buildFilmMeta(film, originUrl, pathname);
  const safeTitle = escapeHtml(meta.pageTitle);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeUrl = escapeHtml(meta.canonicalUrl);
  const safeJsonLd = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');

  let updated = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:type" content="video.movie" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${safeImage}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${safeImage}" />`
    );

  const extraHeadTags = [
    `<meta property="og:url" content="${safeUrl}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
    `<script type="application/ld+json">${safeJsonLd}</script>`,
  ].join('\n    ');

  updated = updated.replace('</head>', `    ${extraHeadTags}\n  </head>`);
  return updated;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '100kb' }));

  app.all('/api/contact', async (req, res) => {
    await contactHandler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  });

  app.all('/api/newsletter', async (req, res) => {
    await newsletterHandler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  });

  app.all('/api/youtube-feed', async (req, res) => {
    await youtubeFeedHandler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  });

  app.all('/api/youtube-stats', async (req, res) => {
    await youtubeStatsHandler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  });

  app.all('/api/youtube-frame', async (req, res) => {
    await youtubeFrameHandler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/films/:slug', async (req, res, next) => {
      try {
        const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const film = await resolveProjectBySlug(req.params.slug);
        const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${port}`;
        const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
        const originUrl = process.env.APP_URL || `${proto}://${host}`;
        const preparedHtml = film
          ? injectFilmMetaTags(rawHtml, film, originUrl, req.originalUrl)
          : rawHtml;
        const transformed = await vite.transformIndexHtml(req.originalUrl, preparedHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));

    app.get('/films/:slug', async (req, res) => {
      const rawHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf-8');
      const film = await resolveProjectBySlug(req.params.slug);
      const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${port}`;
      const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
      const originUrl = process.env.APP_URL || `${proto}://${host}`;
      const preparedHtml = film
        ? injectFilmMetaTags(rawHtml, film, originUrl, req.originalUrl)
        : rawHtml;
      res.status(200).set({ 'Content-Type': 'text/html' }).end(preparedHtml);
    });

    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
