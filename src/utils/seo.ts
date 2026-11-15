import type { project } from '../data/projects';

export function slugifyTitle(title: string): string {
  const shortTitle = title.split('|')[0].trim();
  return (
    shortTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'film'
  );
}

export function getProjectSlug(item: Pick<project, 'id' | 'title' | 'youtubevideoid'>): string {
  if (item.id && item.id.trim().length > 0) {
    return item.id.trim();
  }
  return slugifyTitle(item.title) || item.youtubevideoid;
}

export interface FilmSeoMeta {
  shortTitle: string;
  pageTitle: string;
  description: string;
  imageUrl: string;
  fallbackImageUrl: string;
  canonicalUrl: string;
  jsonLd: Record<string, unknown>;
}

function clampMetaDescription(raw: string, maxLen = 158): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 90 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function buildFilmMeta(
  item: project,
  originUrl = '',
  pathname = ''
): FilmSeoMeta {
  const shortTitle = item.title.split('|')[0].trim();
  const pageTitle = `${shortTitle} (${item.year}) – Hussain Ahmad`;

  const lead = item.description.trim();
  const durationSuffix = item.duration ? ` (${item.duration})` : '';
  const summarySource = lead
    ? `${shortTitle}${durationSuffix}: ${lead} Directed by Hussain Ahmad.`
    : `Watch ${shortTitle} (${item.year}), an independent short film written and directed by Hussain Ahmad.`;

  const description = clampMetaDescription(summarySource, 160);
  const imageUrl = `https://img.youtube.com/vi/${item.youtubevideoid}/maxresdefault.jpg`;
  const fallbackImageUrl = `https://img.youtube.com/vi/${item.youtubevideoid}/hqdefault.jpg`;
  const slug = getProjectSlug(item);
  const resolvedPath = pathname || `/films/${slug}`;
  const canonicalUrl = originUrl ? `${originUrl.replace(/\/$/, '')}${resolvedPath}` : resolvedPath;

  const directors = (item.credits || [])
    .filter((c) => /director/i.test(c.role))
    .map((c) => ({ '@type': 'Person', name: c.name }));

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Movie',
    name: shortTitle,
    alternateName: item.title,
    description,
    dateCreated: item.dateAdded,
    image: imageUrl,
    url: canonicalUrl,
    director: directors.length > 0 ? directors : [{ '@type': 'Person', name: 'Hussain Ahmad' }],
  };

  return {
    shortTitle,
    pageTitle,
    description,
    imageUrl,
    fallbackImageUrl,
    canonicalUrl,
    jsonLd,
  };
}
