import { useMemo, useState } from 'react';
import { project } from '../data/projects';
import { ArrowDownRight, Play, Clock } from 'lucide-react';
import { BreakableTitle } from './breakable-title';

interface ReleaseTimelineProps {
  projects: project[];
  selectedYear: number | 'all';
  onSelectYear: (year: number | 'all') => void;
  onJumpToProject: (title: string) => void;
  onOpenProject: (proj: project) => void;
}

function formatMonthDay(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function parseMinutes(duration?: string, fallbackLen = 8): number {
  const match = duration?.match(/\d+/);
  return match ? Number(match[0]) : Math.max(4, Math.round(fallbackLen / 8));
}

export default function ReleaseTimeline({
  projects,
  selectedYear,
  onSelectYear,
  onJumpToProject,
  onOpenProject,
}: ReleaseTimelineProps) {
  const [ascending, setAscending] = useState(true);

  const groupedYears = useMemo(() => {
    const map = new Map<number, project[]>();
    for (const item of projects) {
      const list = map.get(item.year) || [];
      list.push(item);
      map.set(item.year, list);
    }

    const years = Array.from(map.keys()).sort((a, b) => (ascending ? a - b : b - a));
    return years.map((year) => {
      const items = [...(map.get(year) || [])].sort((a, b) => {
        const diff = new Date(a.dateAdded).getTime() - new Date(b.dateAdded).getTime();
        return ascending ? diff : -diff;
      });
      const totalMinutes = items.reduce(
        (acc, curr) => acc + parseMinutes(curr.duration, curr.description.length),
        0
      );
      return { year, items, totalMinutes };
    });
  }, [projects, ascending]);

  const spanYears = useMemo(() => {
    if (projects.length === 0) return '2025 — 2026';
    const years = projects.map((p) => p.year);
    const min = Math.min(...years);
    const max = Math.max(...years);
    return min === max ? String(max) : `${min} — ${max}`;
  }, [projects]);

  if (projects.length === 0) return null;

  return (
    <section
      aria-label="Career Release Timeline"
      className="py-12 md:py-16 border-b border-ink-faint"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-2.5">
            Career Trajectory · {spanYears}
          </span>
          <h2 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-ink text-balance">
            Release Timeline
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Timeline direction"
            className="inline-flex items-center border border-ink-faint bg-[#151518] p-0.5"
          >
            <button
              type="button"
              onClick={() => setAscending(true)}
              className={`min-h-[34px] px-3 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                ascending ? 'bg-ink text-bg' : 'text-ink-dim hover:text-ink'
              }`}
            >
              Chronological
            </button>
            <button
              type="button"
              onClick={() => setAscending(false)}
              className={`min-h-[34px] px-3 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                !ascending ? 'bg-ink text-bg' : 'text-ink-dim hover:text-ink'
              }`}
            >
              Latest First
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal / Stacked Architectural Year Tracks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12">
        {groupedYears.map((group) => {
          const isYearActive = selectedYear === group.year;
          return (
            <div key={group.year} className="flex flex-col">
              {/* Year Spine Header */}
              <div className="relative pt-5 pb-4 border-t border-ink-faint flex items-baseline justify-between gap-4">
                <span
                  aria-hidden="true"
                  className={`absolute -top-[5px] left-0 w-2.5 h-2.5 border transition-colors ${
                    isYearActive
                      ? 'bg-accent border-accent'
                      : 'bg-[#0c0c0e] border-ink'
                  }`}
                />

                <div className="flex items-baseline gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectYear(isYearActive ? 'all' : group.year)
                    }
                    className={`font-display text-3xl md:text-4xl tracking-tight tabular-nums transition-colors cursor-pointer ${
                      isYearActive
                        ? 'text-accent'
                        : 'text-ink hover:text-accent'
                    }`}
                    title={
                      isYearActive
                        ? `Showing ${group.year} works (click to show all)`
                        : `Filter archive by ${group.year}`
                    }
                  >
                    {group.year}
                  </button>
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                    {group.items.length} {group.items.length === 1 ? 'Release' : 'Releases'} · {group.totalMinutes} min
                  </span>
                </div>

                {isYearActive && (
                  <button
                    type="button"
                    onClick={() => onSelectYear('all')}
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-accent hover:text-ink cursor-pointer whitespace-nowrap"
                  >
                    Show All Years
                  </button>
                )}
              </div>

              {/* Chronological Entries for this Year */}
              <ol className="divide-y divide-ink-faint border-b border-ink-faint">
                {group.items.map((item) => {
                  const shortTitle = item.title.split('|')[0].trim();
                  const watchTime =
                    item.duration ||
                    `${parseMinutes(undefined, item.description.length)} min`;
                  const hasScript = Boolean(item.scriptpdfurl?.trim());
                  const hasStoryboard = Boolean(item.storyboardpdfurl?.trim());
                  const artifactLabel =
                    hasScript && hasStoryboard
                      ? 'Film · Script · Boards'
                      : hasScript
                        ? 'Film · Script'
                        : hasStoryboard
                          ? 'Film · Boards'
                          : 'YouTube Release';

                  return (
                    <li
                      key={`${item.youtubevideoid}-${item.title}`}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                    >
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        <span className="font-mono text-xs text-ink-dim tabular-nums w-14 sm:w-16 shrink-0 pt-0.5">
                          {formatMonthDay(item.dateAdded)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onJumpToProject(item.title)}
                            className="font-display text-base md:text-lg uppercase tracking-tight text-ink group-hover:text-accent transition-colors text-left cursor-pointer break-words [overflow-wrap:anywhere] max-w-full block"
                          >
                            <BreakableTitle text={shortTitle} />
                          </button>

                          <div className="flex flex-wrap items-center gap-2 mt-1 font-mono text-[0.65rem] text-ink-dim tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock size={10} aria-hidden="true" />
                              <span>{watchTime}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{artifactLabel}</span>
                            {item.credits && item.credits.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.credits.length} credits</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 sm:pl-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(item)}
                          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                          aria-label={`Watch ${shortTitle}`}
                        >
                          <Play size={10} aria-hidden="true" />
                          <span>Watch</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToProject(item.title)}
                          className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer whitespace-nowrap"
                          aria-label={`Locate ${shortTitle} in archive`}
                        >
                          <span>Inspect</span>
                          <ArrowDownRight size={11} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}
