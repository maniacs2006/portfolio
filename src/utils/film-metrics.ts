import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { auth, db, OperationType } from '../lib/firebase';
import type { project } from '../data/projects';

export type FilmMetricEvent = 'view' | 'pressKitOpen' | 'pressKitDownload';

export interface FilmMetricsRecord {
  filmId: string;
  title: string;
  views: number;
  pressKitOpens: number;
  pressKitDownloads: number;
  updatedAt?: Timestamp | null;
}

const VIEW_DEDUPE_PREFIX = 'portfolio:metric-view:';

function logMetricError(error: unknown, operationType: OperationType, path: string): void {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
}

export function getFilmMetricId(film: Pick<project, 'youtubevideoid' | 'title'>): string {
  const raw = (film.youtubevideoid || film.title || 'film').trim();
  const sanitized = raw
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return sanitized || 'film-entry';
}

function getSafeShortTitle(rawTitle: string): string {
  const short = (rawTitle || 'Untitled Film').split('|')[0].trim();
  return (short || 'Untitled Film').slice(0, 200);
}

function hasRecordedViewInSession(metricId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(`${VIEW_DEDUPE_PREFIX}${metricId}`) === '1';
  } catch {
    return false;
  }
}

function markViewInSession(metricId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${VIEW_DEDUPE_PREFIX}${metricId}`, '1');
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function eventToField(
  event: FilmMetricEvent
): 'views' | 'pressKitOpens' | 'pressKitDownloads' {
  if (event === 'pressKitOpen') return 'pressKitOpens';
  if (event === 'pressKitDownload') return 'pressKitDownloads';
  return 'views';
}

export async function fetchFilmMetrics(metricId: string): Promise<FilmMetricsRecord | null> {
  if (!metricId || !/^[a-zA-Z0-9_-]{1,128}$/.test(metricId)) return null;
  const path = `filmMetrics/${metricId}`;
  try {
    const snap = await getDoc(doc(db, 'filmMetrics', metricId));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<FilmMetricsRecord>;
    return {
      filmId: typeof data.filmId === 'string' ? data.filmId : metricId,
      title: typeof data.title === 'string' ? data.title : metricId,
      views: typeof data.views === 'number' && Number.isFinite(data.views) ? data.views : 0,
      pressKitOpens:
        typeof data.pressKitOpens === 'number' && Number.isFinite(data.pressKitOpens)
          ? data.pressKitOpens
          : 0,
      pressKitDownloads:
        typeof data.pressKitDownloads === 'number' && Number.isFinite(data.pressKitDownloads)
          ? data.pressKitDownloads
          : 0,
      updatedAt: data.updatedAt ?? null,
    };
  } catch (err) {
    logMetricError(err, OperationType.GET, path);
    return null;
  }
}

export async function recordFilmMetricEvent(
  film: Pick<project, 'youtubevideoid' | 'title'>,
  event: FilmMetricEvent
): Promise<FilmMetricsRecord | null> {
  const metricId = getFilmMetricId(film);
  const safeTitle = getSafeShortTitle(film.title);
  const path = `filmMetrics/${metricId}`;

  if (event === 'view' && hasRecordedViewInSession(metricId)) {
    return fetchFilmMetrics(metricId);
  }

  const field = eventToField(event);
  const ref = doc(db, 'filmMetrics', metricId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const initial: FilmMetricsRecord = {
          filmId: metricId,
          title: safeTitle,
          views: event === 'view' ? 1 : 0,
          pressKitOpens: event === 'pressKitOpen' ? 1 : 0,
          pressKitDownloads: event === 'pressKitDownload' ? 1 : 0,
        };
        tx.set(ref, {
          ...initial,
          updatedAt: serverTimestamp(),
        });
        return initial;
      }

      const existing = snap.data() as Partial<FilmMetricsRecord>;
      const prevViews =
        typeof existing.views === 'number' && Number.isFinite(existing.views) ? existing.views : 0;
      const prevOpens =
        typeof existing.pressKitOpens === 'number' && Number.isFinite(existing.pressKitOpens)
          ? existing.pressKitOpens
          : 0;
      const prevDownloads =
        typeof existing.pressKitDownloads === 'number' &&
        Number.isFinite(existing.pressKitDownloads)
          ? existing.pressKitDownloads
          : 0;

      tx.update(ref, {
        [field]: increment(1),
        updatedAt: serverTimestamp(),
      });

      return {
        filmId: typeof existing.filmId === 'string' ? existing.filmId : metricId,
        title: typeof existing.title === 'string' ? existing.title : safeTitle,
        views: prevViews + (event === 'view' ? 1 : 0),
        pressKitOpens: prevOpens + (event === 'pressKitOpen' ? 1 : 0),
        pressKitDownloads: prevDownloads + (event === 'pressKitDownload' ? 1 : 0),
      };
    });

    if (event === 'view') {
      markViewInSession(metricId);
    }
    return result;
  } catch (err) {
    logMetricError(err, OperationType.WRITE, path);
    return null;
  }
}

export async function fetchAllFilmMetrics(): Promise<FilmMetricsRecord[]> {
  try {
    const q = query(collection(db, 'filmMetrics'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Partial<FilmMetricsRecord>;
      return {
        filmId: typeof data.filmId === 'string' ? data.filmId : d.id,
        title: typeof data.title === 'string' ? data.title : d.id,
        views: typeof data.views === 'number' && Number.isFinite(data.views) ? data.views : 0,
        pressKitOpens:
          typeof data.pressKitOpens === 'number' && Number.isFinite(data.pressKitOpens)
            ? data.pressKitOpens
            : 0,
        pressKitDownloads:
          typeof data.pressKitDownloads === 'number' && Number.isFinite(data.pressKitDownloads)
            ? data.pressKitDownloads
            : 0,
        updatedAt: data.updatedAt ?? null,
      };
    });
  } catch (err) {
    logMetricError(err, OperationType.LIST, 'filmMetrics');
    return [];
  }
}
