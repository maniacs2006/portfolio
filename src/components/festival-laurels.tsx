import { useMemo } from 'react';

export type LaurelCategory = 'award' | 'finalist' | 'screening' | 'selection';

export interface ParsedLaurel {
  raw: string;
  venue: string;
  distinction: string;
  year: number;
  category: LaurelCategory;
}

interface FestivalLaurelsProps {
  selections?: string[];
  year: number;
  projectTitle?: string;
}

interface LeafPoint {
  x: number;
  y: number;
  angle: number;
  scale: number;
}

// Parametric pairs along the left curved branch (mirrored cleanly for right branch)
const LEFT_BRANCH_NODES: LeafPoint[] = [
  { x: 47, y: 69, angle: -112, scale: 0.78 },
  { x: 37, y: 64, angle: -128, scale: 0.88 },
  { x: 28, y: 55, angle: -145, scale: 0.96 },
  { x: 22, y: 44, angle: -165, scale: 1.0 },
  { x: 21, y: 32, angle: -188, scale: 0.96 },
  { x: 26, y: 21, angle: -214, scale: 0.86 },
  { x: 35, y: 14, angle: -238, scale: 0.74 },
  { x: 45, y: 11, angle: -255, scale: 0.62 },
];

const LEAF_PATH = 'M 0 -5.2 C 2.3 -2.6 2.3 2.6 0 5.2 C -2.3 2.6 -2.3 -2.6 0 -5.2 Z';

export function LaurelWreathSvg({
  year,
  category,
  indexLabel,
  className = 'w-[78px] h-[54px]',
}: {
  year: number;
  category: LaurelCategory;
  indexLabel: string;
  className?: string;
}) {
  const isAward = category === 'award';
  const isFinalist = category === 'finalist';

  const branchStrokeClass = isAward
    ? 'text-accent'
    : isFinalist
      ? 'text-ink'
      : 'text-ink/85';

  const centerKicker = isAward
    ? 'AWARD'
    : isFinalist
      ? 'FINALIST'
      : category === 'screening'
        ? 'SCREENED'
        : 'SELECTED';

  const renderBranch = () => (
    <g>
      <path
        d="M 56 72 C 30 69 17 48 22 28 C 25 17 35 12 46 11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M 55 72 L 62 76"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.7"
      />
      {LEFT_BRANCH_NODES.map((node, i) => (
        <g
          key={i}
          transform={`translate(${node.x}, ${node.y}) scale(${node.scale})`}
        >
          <path
            d={LEAF_PATH}
            fill="currentColor"
            transform={`rotate(${node.angle + 22}) translate(0, -4.4)`}
            opacity="0.92"
          />
          <path
            d={LEAF_PATH}
            fill="currentColor"
            transform={`rotate(${node.angle - 28}) translate(0, -4.1)`}
            opacity="0.78"
          />
        </g>
      ))}
    </g>
  );

  return (
    <svg
      viewBox="0 0 120 84"
      className={`${className} shrink-0 ${branchStrokeClass}`}
      role="img"
      aria-label={`${centerKicker} festival laurel ${year} (${indexLabel})`}
    >
      {renderBranch()}
      <g transform="translate(120, 0) scale(-1, 1)">{renderBranch()}</g>

      {isAward && (
        <polygon
          points="60,6 61.6,10.2 66,10.4 62.5,13 63.7,17.3 60,14.8 56.3,17.3 57.5,13 54,10.4 58.4,10.2"
          fill="currentColor"
          opacity="0.95"
        />
      )}

      <text
        x="60"
        y="37"
        textAnchor="middle"
        fill="currentColor"
        fontSize="6.6"
        fontWeight="700"
        letterSpacing="1.3"
        style={{ fontFamily: 'var(--font-mono, monospace)' }}
        opacity="0.9"
      >
        {centerKicker}
      </text>
      <text
        x="60"
        y="50"
        textAnchor="middle"
        fill="#f0f0f2"
        fontSize="11.5"
        fontWeight="700"
        letterSpacing="1"
        style={{ fontFamily: 'var(--font-mono, monospace)', fontVariantNumeric: 'tabular-nums' }}
      >
        {year}
      </text>
    </svg>
  );
}

export function parseLaurelEntry(raw: string, fallbackYear: number): ParsedLaurel {
  const trimmed = raw.trim();
  const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
  const resolvedYear = yearMatch ? Number(yearMatch[1]) : fallbackYear;

  const lower = trimmed.toLowerCase();
  let category: LaurelCategory = 'selection';
  if (
    /\b(winner|award|awarded|best|prize|grand jury|jury|honorable mention|first place|laureate)\b/.test(
      lower
    )
  ) {
    category = 'award';
  } else if (/\b(finalist|semi-finalist|nominee|nominated|shortlist)\b/.test(lower)) {
    category = 'finalist';
  } else if (/\b(screened|screening|premiere|showcase|festival)\b/.test(lower)) {
    category = 'screening';
  }

  const segments = trimmed
    .split(/\s*[·—|:]\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !/^(19\d{2}|20\d{2})$/.test(s));

  let distinction =
    category === 'award'
      ? 'Awarded'
      : category === 'finalist'
        ? 'Finalist'
        : category === 'screening'
          ? 'Screened'
          : 'Official Selection';

  let venue = trimmed.replace(/\s*[·—|-]?\s*\b(19\d{2}|20\d{2})\b\s*$/, '').trim() || trimmed;

  if (segments.length >= 2) {
    const firstLower = segments[0].toLowerCase();
    const firstIsStatus =
      /\b(winner|award|best|finalist|nominee|official selection|screening|screened|premiere)\b/.test(
        firstLower
      );
    if (firstIsStatus) {
      distinction = segments[0];
      venue = segments.slice(1).join(' · ');
    } else {
      venue = segments[0];
      distinction = segments.slice(1).join(' · ');
    }
  }

  return {
    raw: trimmed,
    venue,
    distinction,
    year: resolvedYear,
    category,
  };
}

export default function FestivalLaurels({
  selections = [],
  year,
  projectTitle,
}: FestivalLaurelsProps) {
  const laurels = useMemo(
    () =>
      selections
        .filter((s) => typeof s === 'string' && s.trim().length > 0)
        .map((entry) => parseLaurelEntry(entry, year)),
    [selections, year]
  );

  const awardCount = laurels.filter((l) => l.category === 'award').length;

  return (
    <section
      aria-label={
        projectTitle
          ? `Festival laurels and screenings for ${projectTitle}`
          : 'Festival laurels and screenings'
      }
      className="border-b border-ink-faint bg-[#111114] px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.16em]">
          <span className="text-accent">Festival Laurels</span>
          <span className="text-ink-dim" aria-hidden="true">
            ·
          </span>
          <span className="text-ink-dim tabular-nums">
            {laurels.length}{' '}
            {laurels.length === 1 ? 'Screening & Citation' : 'Screenings & Citations'}
            {awardCount > 0 ? ` (${awardCount} Awarded)` : ''}
          </span>
        </div>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim tabular-nums">
          Archive Circuit · {year}
        </span>
      </div>

      {laurels.length === 0 ? (
        <div className="py-2 flex items-center gap-3 text-ink-dim font-mono text-xs">
          <LaurelWreathSvg year={year} category="selection" indexLabel="Archive Release" />
          <div className="min-w-0">
            <span className="block text-ink/90 uppercase tracking-[0.08em] text-[0.68rem]">
              Independent Archive Release
            </span>
            <span className="block text-[0.7rem] text-ink-dim mt-0.5">
              No festival screenings or awards added for this title yet.
            </span>
          </div>
        </div>
      ) : (
        <div
          className="flex items-stretch divide-x divide-ink-faint/80 overflow-x-auto pb-1"
          role="list"
          aria-label="Festival laurel gallery"
        >
          {laurels.map((laurel, idx) => (
            <div
              key={`${laurel.raw}-${idx}`}
              role="listitem"
              className="flex items-center gap-3 pr-4 pl-3.5 first:pl-0 last:pr-0 py-1.5 shrink-0 min-w-[205px] max-w-[265px] sm:min-w-[235px] sm:max-w-[320px] hover:bg-white/[0.02] transition-colors duration-200"
            >
              <LaurelWreathSvg
                year={laurel.year}
                category={laurel.category}
                indexLabel={laurel.venue}
              />
              <div className="min-w-0 flex-1">
                <span
                  className={`block font-mono text-[0.6rem] uppercase tracking-[0.14em] truncate ${
                    laurel.category === 'award' ? 'text-accent' : 'text-ink-dim'
                  }`}
                >
                  {laurel.distinction}
                </span>
                <span className="block font-sans text-xs md:text-[0.82rem] font-medium text-ink leading-snug line-clamp-2 mt-0.5">
                  {laurel.venue}
                </span>
                <span className="block font-mono text-[0.6rem] text-ink-dim tabular-nums mt-1">
                  Circuit {String(idx + 1).padStart(2, '0')} · {laurel.year}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
