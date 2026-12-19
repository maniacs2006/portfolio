import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Pause, Play } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { project } from '../data/projects';
import {
  LaurelWreathSvg,
  parseLaurelEntry,
  type LaurelCategory,
} from './festival-laurels';

interface LaurelsMarqueeProps {
  projects: project[];
  onSelectFilm?: (proj: project) => void;
}

interface MarqueeLaurelItem {
  id: string;
  venue: string;
  distinction: string;
  year: number;
  category: LaurelCategory;
  filmTitle: string;
  project?: project;
  locationLabel?: string;
}

interface CloudFestivalPin {
  id: string;
  festivalName: string;
  locationLabel: string;
  filmTitle: string;
  category: 'award' | 'selection' | 'screening';
  awardNote: string;
  year: number;
}

export default function LaurelsMarquee({
  projects,
  onSelectFilm,
}: LaurelsMarqueeProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [cloudPins, setCloudPins] = useState<CloudFestivalPin[]>([]);

  useEffect(() => {
    const q = query(
      collection(db, 'festivalScreenings'),
      where('category', 'in', ['award', 'selection', 'screening']),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: CloudFestivalPin[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            festivalName: String(data.festivalName || ''),
            locationLabel: String(data.locationLabel || ''),
            filmTitle: String(data.filmTitle || ''),
            category:
              data.category === 'award' || data.category === 'screening'
                ? data.category
                : 'selection',
            awardNote: typeof data.awardNote === 'string' ? data.awardNote : '',
            year: Number(data.year) || new Date().getFullYear(),
          };
        });
        next.sort((a, b) => b.year - a.year || a.festivalName.localeCompare(b.festivalName));
        setCloudPins(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'festivalScreenings');
      }
    );
    return () => unsub();
  }, []);

  const items = useMemo<MarqueeLaurelItem[]>(() => {
    const list: MarqueeLaurelItem[] = [];
    const projectsByShortTitle: Record<string, project> = {};

    for (const proj of projects) {
      const shortTitle = proj.title.split('|')[0].trim();
      projectsByShortTitle[shortTitle.toLowerCase()] = proj;

      for (const [idx, raw] of (proj.selections || []).entries()) {
        if (typeof raw !== 'string' || !raw.trim()) continue;
        const parsed = parseLaurelEntry(raw, proj.year);
        list.push({
          id: `${shortTitle}-${idx}-${parsed.raw}`,
          venue: parsed.venue,
          distinction: parsed.distinction,
          year: parsed.year,
          category: parsed.category,
          filmTitle: shortTitle,
          project: proj,
        });
      }
    }

    // Merge real festival awards/screenings synced from Firestore
    for (const pin of cloudPins) {
      const matched = projectsByShortTitle[pin.filmTitle.trim().toLowerCase()];
      list.push({
        id: `cloud-${pin.id}`,
        venue: pin.festivalName,
        distinction:
          pin.awardNote?.trim() ||
          (pin.category === 'award'
            ? 'Award Winner'
            : pin.category === 'screening'
              ? 'Screened'
              : 'Official Selection'),
        year: pin.year,
        category: pin.category,
        filmTitle: pin.filmTitle,
        project: matched,
        locationLabel: pin.locationLabel,
      });
    }

    return list;
  }, [projects, cloudPins]);

  const awardCount = useMemo(
    () => items.filter((item) => item.category === 'award').length,
    [items]
  );

  if (items.length === 0) return null;

  const renderRibbonGroup = (isClone: boolean) => (
    <div
      className={`flex items-stretch shrink-0 divide-x divide-ink-faint/80 ${
        isClone ? 'laurels-marquee-clone' : ''
      }`}
      aria-hidden={isClone || undefined}
    >
      {items.map((item) => {
        const isAward = item.category === 'award';
        const content = (
          <>
            <LaurelWreathSvg
              year={item.year}
              category={item.category}
              indexLabel={item.venue}
              className="w-[82px] h-[58px] transition-transform duration-300 group-hover:scale-105"
            />
            <div className="min-w-0 flex-1">
              <span
                className={`block font-mono text-[0.58rem] uppercase tracking-[0.14em] truncate ${
                  isAward ? 'text-accent font-bold' : 'text-ink-dim'
                }`}
              >
                {item.distinction}
              </span>
              <span className="block font-display text-sm md:text-[0.95rem] uppercase tracking-tight text-ink leading-tight mt-1 truncate group-hover:text-accent transition-colors">
                {item.venue}
              </span>
              <span className="block font-mono text-[0.6rem] uppercase tracking-[0.1em] text-ink-dim mt-1 truncate tabular-nums">
                {item.filmTitle} · {item.year}
              </span>
            </div>
          </>
        );

        if (item.project && onSelectFilm) {
          return (
            <button
              key={`${isClone ? 'clone' : 'orig'}-${item.id}`}
              type="button"
              tabIndex={isClone ? -1 : undefined}
              onClick={() => onSelectFilm(item.project!)}
              title={`Watch ${item.filmTitle} (${item.venue})`}
              className="group flex items-center gap-4 px-7 py-5 min-w-[270px] max-w-[340px] text-left bg-transparent hover:bg-[#16161b] transition-colors duration-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
            >
              {content}
            </button>
          );
        }

        return (
          <div
            key={`${isClone ? 'clone' : 'orig'}-${item.id}`}
            className="group flex items-center gap-4 px-7 py-5 min-w-[270px] max-w-[340px] shrink-0"
          >
            {content}
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label="Official festival laurels and awards marquee"
      className="pt-16 pb-4 snap-start print:hidden"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-ink-faint">
        <div>
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.18em] text-accent block mb-2">
            Official Circuit &amp; Recognition
          </span>
          <h3 className="font-display text-[clamp(1.35rem,2.6vw,2.1rem)] leading-[0.98] tracking-[-0.03em] uppercase text-ink">
            Festival Laurels &amp; Selections
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.13em] text-ink-dim tabular-nums">
            {String(items.length).padStart(2, '0')}{' '}
            {items.length === 1 ? 'Citation' : 'Citations'}
            {awardCount > 0 ? ` · ${awardCount} Awarded` : ''}
          </span>

          <button
            type="button"
            onClick={() => setIsPaused((prev) => !prev)}
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Resume laurel marquee' : 'Pause laurel marquee'}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 font-mono text-[0.6rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
          >
            {isPaused ? (
              <>
                <Play size={10} aria-hidden="true" />
                <span>Play</span>
              </>
            ) : (
              <>
                <Pause size={10} aria-hidden="true" />
                <span>Pause</span>
              </>
            )}
          </button>

          <Link
            to="/about#festival-map"
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 font-mono text-[0.6rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent/60 transition-colors whitespace-nowrap"
          >
            <span>Festival Map</span>
            <ArrowUpRight size={11} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Seamless Scrolling Ribbon */}
      <div className="laurels-marquee-viewport relative overflow-hidden border-b border-ink-faint bg-[#101014]">
        {/* Edge Fade Masks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 md:w-20 bg-gradient-to-r from-[#0c0c0e] to-transparent z-10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 md:w-20 bg-gradient-to-l from-[#0c0c0e] to-transparent z-10"
        />

        <div
          className={`laurels-marquee-track divide-x divide-ink-faint/80 ${
            isPaused ? 'laurels-marquee-paused' : ''
          }`}
        >
          {renderRibbonGroup(false)}
          {renderRibbonGroup(true)}
        </div>
      </div>

      <p className="font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim/75 mt-3">
        Hover or focus to pause · Select any laurel to watch the film
      </p>
    </section>
  );
}
