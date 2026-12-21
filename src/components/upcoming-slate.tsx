import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clapperboard } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType } from '../lib/firebase';

export type SlateStage =
  | 'development'
  | 'pre-production'
  | 'production'
  | 'post-production'
  | 'festival-run';

export interface UpcomingSlateItem {
  id: string;
  title: string;
  logline: string;
  stage: SlateStage;
  targetWindow: string;
  format: string;
  order: number;
}

export const SLATE_STAGES: ReadonlyArray<{
  value: SlateStage;
  label: string;
  step: number;
}> = [
  { value: 'development', label: 'Development', step: 1 },
  { value: 'pre-production', label: 'Pre-Production', step: 2 },
  { value: 'production', label: 'Production', step: 3 },
  { value: 'post-production', label: 'Post-Production', step: 4 },
  { value: 'festival-run', label: 'Festival Run', step: 5 },
];

const STAGE_VALUES: SlateStage[] = SLATE_STAGES.map((s) => s.value);

function getStageMeta(stage: SlateStage) {
  return SLATE_STAGES.find((s) => s.value === stage) ?? SLATE_STAGES[0];
}

export default function UpcomingSlate() {
  const [items, setItems] = useState<UpcomingSlateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setIsAdmin(Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified));
    });

    const q = query(
      collection(db, 'upcomingSlate'),
      where('stage', 'in', STAGE_VALUES),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: UpcomingSlateItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const rawStage = String(data.stage || 'development');
          const stage: SlateStage = STAGE_VALUES.includes(rawStage as SlateStage)
            ? (rawStage as SlateStage)
            : 'development';
          return {
            id: docSnap.id,
            title: String(data.title || ''),
            logline: String(data.logline || ''),
            stage,
            targetWindow: String(data.targetWindow || 'TBD'),
            format: typeof data.format === 'string' ? data.format : '',
            order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
          };
        });
        next.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
        setItems(next);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'upcomingSlate');
      }
    );

    return () => {
      unsubAuth();
      unsub();
    };
  }, []);

  if (loading) return null;

  return (
    <section
      id="upcoming-slate"
      aria-label="Upcoming Slate and Works in Progress"
      className="py-14 md:py-16 border-b border-ink-faint snap-start"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-2.5">
            In Development &amp; Production
          </span>
          <h2 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-ink text-balance">
            Upcoming Slate
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {items.length > 0 && (
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim tabular-nums">
              {String(items.length).padStart(2, '0')} Active{' '}
              {items.length === 1 ? 'Project' : 'Projects'}
            </span>
          )}
          <Link
            to="/contact"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap"
          >
            <span>Collaborate</span>
            <ArrowUpRight size={12} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="border border-dashed border-ink-faint bg-[#121215] px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clapperboard size={18} className="text-ink-dim shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink">
                Next Slate In Preparation
              </p>
              <p className="text-xs sm:text-sm text-ink-dim mt-1 max-w-xl leading-relaxed">
                New narrative shorts and scripts are in early development. Reach out for production inquiries, co-productions, or reading copies.
              </p>
            </div>
          </div>
          {isAdmin && (
            <Link
              to="/studio-dashboard"
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 font-mono text-[0.62rem] uppercase tracking-[0.12em] border border-accent/70 text-accent hover:bg-accent hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              <span>Manage in Studio</span>
              <ArrowUpRight size={11} aria-hidden="true" />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item, idx) => {
            const meta = getStageMeta(item.stage);
            const pct = (meta.step / SLATE_STAGES.length) * 100;
            return (
              <article
                key={item.id}
                className="bg-[#151518] border border-ink-faint p-6 flex flex-col justify-between gap-6 transition-colors duration-200 hover:border-ink/40"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 font-mono text-[0.62rem] uppercase tracking-[0.14em]">
                    <span className="text-accent tabular-nums">
                      {String(idx + 1).padStart(2, '0')} · {meta.label}
                    </span>
                    <span className="text-ink-dim tabular-nums">{item.targetWindow}</span>
                  </div>

                  <div>
                    <h3 className="font-display text-lg md:text-xl uppercase tracking-tight text-ink leading-snug break-words [overflow-wrap:anywhere]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-ink-dim leading-relaxed mt-2.5">
                      {item.logline}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-ink-faint/80">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                      <span>Pipeline Progress</span>
                      <span className="text-ink">
                        Stage {meta.step}/{SLATE_STAGES.length}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${item.title} production stage`}
                      aria-valuemin={1}
                      aria-valuemax={SLATE_STAGES.length}
                      aria-valuenow={meta.step}
                      className="w-full h-[3px] bg-ink-faint/80 overflow-hidden"
                    >
                      <div
                        className="h-full bg-accent transition-[width] duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {item.format && (
                    <p className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-ink-dim truncate">
                      {item.format}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
