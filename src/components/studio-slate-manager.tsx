import { FormEvent, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { SLATE_STAGES, type SlateStage, type UpcomingSlateItem } from './upcoming-slate';

interface StudioSlateManagerProps {
  openNewNonce?: number;
}

interface SlateDraft {
  id?: string;
  isNew: boolean;
  title: string;
  logline: string;
  stage: SlateStage;
  targetWindow: string;
  format: string;
  order: number;
}

const STAGE_VALUES: SlateStage[] = SLATE_STAGES.map((s) => s.value);

function makeDocId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `slate-${slug || 'project'}-${Date.now().toString(36)}`.slice(0, 128);
}

export default function StudioSlateManager({ openNewNonce = 0 }: StudioSlateManagerProps) {
  const [items, setItems] = useState<UpcomingSlateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<SlateDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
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
    return () => unsub();
  }, []);

  useEffect(() => {
    if (openNewNonce > 0) {
      setError('');
      setDraft({
        isNew: true,
        title: '',
        logline: '',
        stage: 'development',
        targetWindow: 'Late 2026',
        format: 'Short Film · Digital',
        order: items.length,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewNonce]);

  const openNewDraft = () => {
    setError('');
    setDraft({
      isNew: true,
      title: '',
      logline: '',
      stage: 'development',
      targetWindow: 'Late 2026',
      format: 'Short Film · Digital',
      order: items.length,
    });
  };

  const openEditDraft = (item: UpcomingSlateItem) => {
    setError('');
    setDraft({
      id: item.id,
      isNew: false,
      title: item.title,
      logline: item.logline,
      stage: item.stage,
      targetWindow: item.targetWindow,
      format: item.format,
      order: item.order,
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError('');
    setStatusNote(null);

    const title = draft.title.trim();
    const logline = draft.logline.trim();
    const targetWindow = draft.targetWindow.trim() || 'TBD';
    const format = draft.format.trim();
    const rawOrder = Math.trunc(Number(draft.order));
    const order = Number.isFinite(rawOrder) ? Math.min(999, Math.max(0, rawOrder)) : 0;

    if (!title || title.length > 160) {
      setError('Working title is required (up to 160 characters).');
      return;
    }
    if (!logline || logline.length > 600) {
      setError('Logline or production update is required (up to 600 characters).');
      return;
    }
    if (targetWindow.length > 60) {
      setError('Target window must be 60 characters or fewer.');
      return;
    }
    if (format.length > 80) {
      setError('Format label must be 80 characters or fewer.');
      return;
    }

    const payload = {
      title,
      logline,
      stage: draft.stage,
      targetWindow,
      format,
      order,
    };

    setSaving(true);
    try {
      if (draft.isNew) {
        const docId = makeDocId(title);
        try {
          await setDoc(doc(db, 'upcomingSlate', docId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `upcomingSlate/${docId}`);
        }
        setStatusNote({
          type: 'success',
          text: `Added "${title}" to the homepage Upcoming Slate.`,
        });
      } else if (draft.id) {
        try {
          await updateDoc(doc(db, 'upcomingSlate', draft.id), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `upcomingSlate/${draft.id}`);
        }
        setStatusNote({
          type: 'success',
          text: `Updated "${title}".`,
        });
      }
      setDraft(null);
    } catch {
      setError('Could not save slate item to Firestore. Check admin permissions and retry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: UpcomingSlateItem) => {
    try {
      await deleteDoc(doc(db, 'upcomingSlate', item.id));
      setConfirmDeleteId(null);
      setStatusNote({
        type: 'success',
        text: `Removed "${item.title}" from the Upcoming Slate.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `upcomingSlate/${item.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#151518] border border-ink-faint p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg uppercase text-ink mb-1">
            Upcoming Slate &amp; Works in Progress
          </h2>
          <p className="font-mono text-xs text-ink-dim leading-relaxed max-w-xl">
            Share films currently in development, pre-production, shoot, or post. Entries appear live in the Upcoming Slate section on the homepage.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewDraft}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus size={14} aria-hidden="true" />
          <span>Add Slate Item</span>
        </button>
      </div>

      {statusNote && (
        <div
          role={statusNote.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 p-4 bg-[#151518] border font-mono text-xs ${
            statusNote.type === 'error'
              ? 'border-accent/60 text-accent'
              : 'border-ink/30 text-ink'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {statusNote.type === 'error' ? (
              <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
            )}
            <span>{statusNote.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNote(null)}
            className="text-ink-dim hover:text-ink p-1 cursor-pointer"
            aria-label="Dismiss status message"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {draft && (
        <form
          onSubmit={handleSave}
          className="bg-[#121215] border border-accent/50 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-ink-faint pb-4">
            <h3 className="font-display text-base uppercase text-ink">
              {draft.isNew ? 'Add Work-in-Progress Project' : 'Edit Slate Project'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
              }}
              className="text-ink-dim hover:text-ink p-1 cursor-pointer"
              aria-label="Close slate form"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 p-3.5 bg-[#0c0c0e] border border-accent/60 font-mono text-xs text-accent"
            >
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="slate-title-input"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Working Title
                </label>
                <input
                  id="slate-title-input"
                  type="text"
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="e.g. UNTITLED NOIR SHORT"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label
                  htmlFor="slate-logline-input"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Logline / Status Note
                </label>
                <textarea
                  id="slate-logline-input"
                  rows={4}
                  required
                  maxLength={600}
                  value={draft.logline}
                  onChange={(e) => setDraft({ ...draft, logline: e.target.value })}
                  placeholder="Brief premise or current production milestone..."
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent resize-y"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="slate-stage-select"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Production Stage
                </label>
                <select
                  id="slate-stage-select"
                  value={draft.stage}
                  onChange={(e) => setDraft({ ...draft, stage: e.target.value as SlateStage })}
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                >
                  {SLATE_STAGES.map((stage) => (
                    <option key={stage.value} value={stage.value}>
                      {stage.step}. {stage.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="slate-window-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Target Window
                  </label>
                  <input
                    id="slate-window-input"
                    type="text"
                    required
                    maxLength={60}
                    value={draft.targetWindow}
                    onChange={(e) => setDraft({ ...draft, targetWindow: e.target.value })}
                    placeholder="e.g. Summer 2026"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="slate-order-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Order
                  </label>
                  <input
                    id="slate-order-input"
                    type="number"
                    min={0}
                    max={999}
                    value={draft.order}
                    onChange={(e) => setDraft({ ...draft, order: Number(e.target.value) })}
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink tabular-nums focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="slate-format-input"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Format / Runtime Note (Optional)
                </label>
                <input
                  id="slate-format-input"
                  type="text"
                  maxLength={80}
                  value={draft.format}
                  onChange={(e) => setDraft({ ...draft, format: e.target.value })}
                  placeholder="e.g. Narrative Short · ~12 min · 2.39:1"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-ink-faint">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
              }}
              className="min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-5 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-accent text-ink border border-accent hover:bg-[#e03700] transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : draft.isNew ? 'Publish to Slate' : 'Update Slate Item'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim py-6">
          Loading upcoming slate...
        </p>
      ) : items.length === 0 ? (
        <div className="border border-ink-faint bg-[#151518] p-8 text-center space-y-3">
          <Clapperboard size={24} className="text-ink-dim mx-auto" aria-hidden="true" />
          <p className="font-mono text-xs text-ink-dim max-w-md mx-auto leading-relaxed">
            No works-in-progress entries added yet. Click &ldquo;Add Slate Item&rdquo; to preview what you are developing next on your homepage.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {items.map((item) => {
            const stageMeta =
              SLATE_STAGES.find((s) => s.value === item.stage) ?? SLATE_STAGES[0];
            const isConfirming = confirmDeleteId === item.id;
            return (
              <div
                key={item.id}
                className="bg-[#151518] border border-ink-faint p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em]">
                    <span className="text-accent">
                      Stage {stageMeta.step}/5 · {stageMeta.label}
                    </span>
                    <span className="text-ink-dim">·</span>
                    <span className="text-ink-dim tabular-nums">{item.targetWindow}</span>
                    <span className="text-ink-dim">·</span>
                    <span className="text-ink-dim tabular-nums">Order {item.order}</span>
                  </div>
                  <h3 className="font-display text-base md:text-lg uppercase text-ink leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-ink-dim leading-relaxed max-w-2xl">
                    {item.logline}
                  </p>
                  {item.format && (
                    <p className="font-mono text-[0.62rem] text-ink/75">{item.format}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditDraft(item)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    <Edit3 size={12} aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="min-h-[36px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] bg-accent text-ink cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[36px] px-2.5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center justify-center min-h-[36px] px-3 py-1.5 border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
