export interface ScreenerRecord {
  id: string;
  token: string;
  title: string;
  recipient: string;
  filmRef: string;
  videoUrl: string;
  runtime: string;
  notes: string;
  watermarkText: string;
  expiresAt: string;
  active: boolean;
  accessKey: string;
}

export interface ScreenerMeta {
  title: string;
  recipient: string;
  expiresAt: string;
  active: boolean;
}

export interface ScreenerPayload {
  token: string;
  title: string;
  recipient: string;
  filmRef: string;
  videoUrl: string;
  runtime: string;
  notes: string;
  watermarkText: string;
  expiresAt: string;
}

const TOKEN_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateScreenerToken(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < length; i++) {
    raw += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return `scr-${raw}`;
}

export function generateScreenerPasscode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[bytes[i] % chars.length];
    part2 += chars[bytes[i + 4] % chars.length];
  }
  return `${part1}-${part2}`;
}

export function normalizePasscode(input: string): string {
  return input.trim().toUpperCase();
}

export async function deriveScreenerAccessKey(
  token: string,
  passcode: string
): Promise<string> {
  const normalized = `${token.trim()}:${normalizePasscode(passcode)}`;
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 48);
  return `${token.trim()}_${hex}`.slice(0, 128);
}

export function isScreenerExpired(expiresAt: string): boolean {
  if (!expiresAt || !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return false;
  const today = new Date().toISOString().slice(0, 10);
  return expiresAt < today;
}

export type ResolvedScreenerEmbed =
  | { kind: 'iframe'; src: string; label: string }
  | { kind: 'video'; src: string; label: string };

export function resolveScreenerEmbed(rawUrl: string): ResolvedScreenerEmbed | null {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\/.+/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    // YouTube
    if (
      host.includes('youtube.com') ||
      host.includes('youtu.be') ||
      host.includes('youtube-nocookie.com')
    ) {
      let videoId = '';
      if (host.includes('youtu.be')) {
        videoId = parsed.pathname.replace('/', '').split('/')[0];
      } else if (parsed.pathname.includes('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
      } else if (parsed.pathname.includes('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return {
          kind: 'iframe',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1&playsinline=1`,
          label: 'YouTube Private Stream',
        };
      }
    }

    // Vimeo
    if (host.includes('vimeo.com')) {
      const match = parsed.pathname.match(/\/(\d{6,14})(?:\/([a-zA-Z0-9]+))?/);
      if (match) {
        const id = match[1];
        const hash = match[2] || parsed.searchParams.get('h') || '';
        const hParam = hash && /^[a-zA-Z0-9]+$/.test(hash) ? `&h=${encodeURIComponent(hash)}` : '';
        return {
          kind: 'iframe',
          src: `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0${hParam}`,
          label: 'Vimeo Screener',
        };
      }
    }

    // Google Drive
    if (host.includes('drive.google.com')) {
      const fileMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id') || '';
      if (/^[a-zA-Z0-9_-]{10,}$/.test(id)) {
        return {
          kind: 'iframe',
          src: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`,
          label: 'Google Drive Screener',
        };
      }
    }

    // Direct video files
    if (/\.(mp4|webm|m4v|mov)(?:$|\?)/i.test(trimmed)) {
      return {
        kind: 'video',
        src: trimmed,
        label: 'Direct Master File',
      };
    }

    return {
      kind: 'iframe',
      src: trimmed,
      label: 'External Screener Stream',
    };
  } catch {
    return null;
  }
}

export function buildScreenerShareUrl(token: string): string {
  if (typeof window === 'undefined') return `/screener/${token}`;
  return `${window.location.origin}/screener/${token}`;
}
