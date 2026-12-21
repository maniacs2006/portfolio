import type { project, projectCredit } from '../data/projects';
import { getProjectSlug } from './seo';

export type CrewDepartment =
  | 'Direction'
  | 'Writing'
  | 'Camera & Light'
  | 'Edit & Post'
  | 'Sound & Music'
  | 'Cast'
  | 'Production'
  | 'Other';

export interface CrewFilmAppearance {
  slug: string;
  title: string;
  shortTitle: string;
  year: number;
  duration: string;
  youtubeVideoId: string;
  roles: string[];
  departments: CrewDepartment[];
  isDirectorsCut: boolean;
}

export interface CrewMemberEntry {
  slug: string;
  name: string;
  roles: string[];
  departments: CrewDepartment[];
  films: CrewFilmAppearance[];
  filmCount: number;
  creditCount: number;
  latestYear: number;
  earliestYear: number;
}

const NON_PERSON_ROLE_PATTERNS = [
  /^format$/i,
  /^aspect(\s+ratio)?$/i,
  /^production\s+context$/i,
  /^resolution$/i,
  /^runtime$/i,
  /^duration$/i,
  /^camera\s+spec/i,
  /^lens(es)?$/i,
  /^gear$/i,
  /^equipment$/i,
  /^venue$/i,
];

export function isPersonCredit(credit?: projectCredit | null): boolean {
  if (!credit || typeof credit.role !== 'string' || typeof credit.name !== 'string') {
    return false;
  }
  const role = credit.role.trim();
  const name = credit.name.trim();
  if (!role || !name) return false;
  return !NON_PERSON_ROLE_PATTERNS.some((pattern) => pattern.test(role));
}

export function slugifyPersonName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function classifyRoleDepartments(role: string): CrewDepartment[] {
  const lower = role.toLowerCase();
  const matched = new Set<CrewDepartment>();

  if (/\b(direct|director|directed|ad\b|assistant director)\b/.test(lower)) {
    matched.add('Direction');
  }
  if (/\b(writ|screenplay|script|story|author|dialogue)\b/.test(lower)) {
    matched.add('Writing');
  }
  if (/\b(cinematograph|dp\b|dop\b|camera|gaffer|light|color|colour|focus|grip|still)\b/.test(lower)) {
    matched.add('Camera & Light');
  }
  if (/\b(edit|cut|vfx|visual effect|post|grade|title|motion|animat)\b/.test(lower)) {
    matched.add('Edit & Post');
  }
  if (/\b(sound|audio|music|score|compos|foley|mix|boom|sfx)\b/.test(lower)) {
    matched.add('Sound & Music');
  }
  if (/\b(cast|actor|actress|starring|performer|lead|voice|talent|featuring)\b/.test(lower)) {
    matched.add('Cast');
  }
  if (/\b(produc|exec|line\s+produc|art\s+direct|costume|makeup|wardrobe|set|casting|location)\b/.test(lower)) {
    matched.add('Production');
  }

  if (matched.size === 0) {
    matched.add('Other');
  }
  return Array.from(matched);
}

export function buildCrewDirectory(allProjects: project[]): CrewMemberEntry[] {
  const byPerson = new Map<
    string,
    {
      slug: string;
      name: string;
      rolesSet: Set<string>;
      departmentsSet: Set<CrewDepartment>;
      filmsBySlug: Map<string, CrewFilmAppearance>;
      creditCount: number;
    }
  >();

  for (const item of allProjects) {
    if (item.published === false) continue;
    const credits = Array.isArray(item.credits) ? item.credits : [];
    const filmSlug = getProjectSlug(item);
    const shortTitle = item.title.split('|')[0].trim();

    for (const credit of credits) {
      if (!isPersonCredit(credit)) continue;
      const cleanName = credit.name.trim();
      const cleanRole = credit.role.trim();
      const personSlug = slugifyPersonName(cleanName);
      if (!personSlug) continue;

      const depts = classifyRoleDepartments(cleanRole);

      let entry = byPerson.get(personSlug);
      if (!entry) {
        entry = {
          slug: personSlug,
          name: cleanName,
          rolesSet: new Set<string>(),
          departmentsSet: new Set<CrewDepartment>(),
          filmsBySlug: new Map<string, CrewFilmAppearance>(),
          creditCount: 0,
        };
        byPerson.set(personSlug, entry);
      }

      entry.rolesSet.add(cleanRole);
      for (const d of depts) entry.departmentsSet.add(d);
      entry.creditCount += 1;

      let filmEntry = entry.filmsBySlug.get(filmSlug);
      if (!filmEntry) {
        filmEntry = {
          slug: filmSlug,
          title: item.title,
          shortTitle,
          year: item.year,
          duration: item.duration || 'Short Film',
          youtubeVideoId: item.youtubevideoid,
          roles: [],
          departments: [],
          isDirectorsCut: Boolean(item.isDirectorsCut),
        };
        entry.filmsBySlug.set(filmSlug, filmEntry);
      }

      if (!filmEntry.roles.includes(cleanRole)) {
        filmEntry.roles.push(cleanRole);
      }
      for (const d of depts) {
        if (!filmEntry.departments.includes(d)) {
          filmEntry.departments.push(d);
        }
      }
    }
  }

  return Array.from(byPerson.values())
    .map((entry) => {
      const films = Array.from(entry.filmsBySlug.values()).sort(
        (a, b) => b.year - a.year || a.shortTitle.localeCompare(b.shortTitle)
      );
      const years = films.map((f) => f.year);
      return {
        slug: entry.slug,
        name: entry.name,
        roles: Array.from(entry.rolesSet).sort((a, b) => a.localeCompare(b)),
        departments: Array.from(entry.departmentsSet),
        films,
        filmCount: films.length,
        creditCount: entry.creditCount,
        latestYear: years.length > 0 ? Math.max(...years) : new Date().getFullYear(),
        earliestYear: years.length > 0 ? Math.min(...years) : new Date().getFullYear(),
      };
    })
    .sort((a, b) => b.filmCount - a.filmCount || a.name.localeCompare(b.name));
}

export async function copyFilmShareLink(item: project): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const shareUrl = `${window.location.origin}/films/${getProjectSlug(item)}`;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = shareUrl;
    textarea.setAttribute('readonly', '');
    textarea.className = 'sr-only';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
