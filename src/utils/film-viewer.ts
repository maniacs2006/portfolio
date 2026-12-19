import { project, projectCredit, projects as baselineProjects } from '../data/projects';

export const AUTOPLAY_STORAGE_KEY = 'portfolio:lightbox-autoplay';
export const AMBIENT_STORAGE_KEY = 'portfolio:lightbox-ambient';
export const THEATER_STORAGE_KEY = 'portfolio:lightbox-theater';
export const COMMENTARY_STORAGE_KEY = 'portfolio:lightbox-commentary';

const THEME_STOPWORDS = new Set([
  'about', 'after', 'again', 'along', 'among', 'around', 'before', 'being',
  'between', 'could', 'every', 'film', 'short', 'their', 'there', 'these',
  'thing', 'things', 'those', 'through', 'under', 'until', 'where', 'which',
  'while', 'within', 'without', 'would', 'young', 'story', 'finds', 'takes',
  'release', 'director', 'archive', 'independent',
]);

export function readStoredBoolean(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === 'false') return false;
    if (stored === 'true') return true;
  } catch {
    // Ignore storage access restrictions
  }
  return fallback;
}

export function writeStoredBoolean(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage write errors
  }
}

export function filterValidCredits(credits?: projectCredit[]): projectCredit[] {
  if (!Array.isArray(credits)) return [];
  return credits.filter(
    (credit) =>
      Boolean(
        credit &&
          typeof credit.role === 'string' &&
          typeof credit.name === 'string' &&
          (credit.role.trim().length > 0 || credit.name.trim().length > 0)
      )
  );
}

export function computeDescriptionReadTime(description?: string): string | null {
  const words = (description || '').trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return null;
  if (words < 100) return '< 1 min read';
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}

export function getWatchTimeLabel(item: project): string {
  return item.duration || `${Math.max(4, Math.round((item.description || '').length / 8))} min`;
}

export function formatDisplayDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface TechnicalSpecEntry {
  label: string;
  value: string;
  numeric?: boolean;
}

export function extractTechnicalSpecs(
  item: project,
  credits: projectCredit[],
  descriptionReadTime: string | null
): TechnicalSpecEntry[] {
  let aspectRatio = item.aspectRatio?.trim() || '';
  let filmFormat = item.filmFormat?.trim() || '';

  for (const credit of credits) {
    const roleLower = credit.role.toLowerCase();
    const val = credit.name.trim();
    if (!val) continue;

    if (roleLower.includes('aspect')) {
      if (!aspectRatio) aspectRatio = val;
    } else if (roleLower.includes('format')) {
      const ratioMatch = val.match(/\b(\d+(?:\.\d+)?:\d+(?:\.\d+)?)\b/);
      if (ratioMatch && !aspectRatio) {
        aspectRatio = ratioMatch[1];
      }
      const cleanedFormat = val
        .replace(/\b\d+(?:\.\d+)?:\d+(?:\.\d+)?\b/, '')
        .replace(/^\s*[·/|,-]+\s*|\s*[·/|,-]+\s*$/g, '')
        .trim();
      if (cleanedFormat && !filmFormat) {
        filmFormat = cleanedFormat;
      } else if (!filmFormat && !ratioMatch) {
        filmFormat = val;
      }
    }
  }

  const productionYear =
    Number.isFinite(item.year) && item.year > 0 ? String(item.year) : '';

  const entries: TechnicalSpecEntry[] = [];
  if (productionYear) {
    entries.push({ label: 'Production Year', value: productionYear, numeric: true });
  }
  if (filmFormat) {
    entries.push({ label: 'Film Format', value: filmFormat });
  }
  if (aspectRatio) {
    entries.push({ label: 'Aspect Ratio', value: aspectRatio, numeric: true });
  }
  if (descriptionReadTime) {
    entries.push({ label: 'Synopsis', value: descriptionReadTime, numeric: true });
  }
  return entries;
}

function extractThemeTokens(proj: project): Set<string> {
  const combined = [
    proj.title,
    proj.description,
    proj.directorNote || '',
    proj.filmFormat || '',
    ...(proj.selections || []),
  ]
    .join(' ')
    .toLowerCase();

  const words = combined.match(/[a-z]{4,}/g) || [];
  const tokens = new Set<string>();
  for (const word of words) {
    if (!THEME_STOPWORDS.has(word)) {
      tokens.add(word);
    }
  }
  return tokens;
}

export interface RelatedFilmEntry {
  project: project;
  score: number;
  yearGap: number;
  matchLabel: string;
}

export function computeRelatedFilms(
  currentItem: project,
  allProjects?: project[],
  limit = 3
): RelatedFilmEntry[] {
  const pool = allProjects && allProjects.length > 0 ? allProjects : baselineProjects;
  const currentTokens = extractThemeTokens(currentItem);
  const seenIds = new Set<string>();

  const candidates = pool
    .filter((candidate) => {
      if (
        candidate.youtubevideoid === currentItem.youtubevideoid &&
        candidate.title === currentItem.title
      ) {
        return false;
      }
      const dedupeKey = `${candidate.youtubevideoid}::${candidate.title.toLowerCase()}`;
      if (seenIds.has(dedupeKey)) return false;
      seenIds.add(dedupeKey);
      return candidate.published !== false;
    })
    .map((candidate) => {
      const isSameYear = candidate.year === currentItem.year;
      const yearGap = Math.abs(candidate.year - currentItem.year);
      const candidateTokens = extractThemeTokens(candidate);
      let sharedThemes = 0;
      for (const token of candidateTokens) {
        if (currentTokens.has(token)) {
          sharedThemes += 1;
        }
      }

      const score =
        (isSameYear ? 10 : yearGap === 1 ? 3 : 0) +
        sharedThemes * 4 +
        (candidate.filmFormat &&
        currentItem.filmFormat &&
        candidate.filmFormat.toLowerCase() === currentItem.filmFormat.toLowerCase()
          ? 2
          : 0);

      const matchLabel = isSameYear
        ? `Same Year · ${candidate.year}`
        : sharedThemes > 0
          ? `Similar Theme · ${candidate.year}`
          : `Archive · ${candidate.year}`;

      return {
        project: candidate,
        score,
        yearGap,
        matchLabel,
      };
    });

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.yearGap !== b.yearGap) return a.yearGap - b.yearGap;
    return b.project.year - a.project.year;
  });

  return candidates.slice(0, limit);
}

export function normalizeFormatBucket(item: project): string | null {
  const raw = (item.filmFormat || '').trim();
  if (!raw) return null;
  const primary = raw.split('·')[0].trim();
  return primary || raw;
}
