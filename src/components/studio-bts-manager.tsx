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
  Camera,
  CheckCircle2,
  Edit3,
  ExternalLink,
  HardDrive,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { BtsPhotoItem } from '../data/bts-gallery';
import type { DriveFile } from '../services/googleDriveService';
import DriveFilePickerModal from './drive-file-picker-modal';

interface StudioBtsManagerProps {
  filmTitles: string[];
  driveConnected: boolean;
  connectingDrive: boolean;
  onConnectDrive: () => Promise<void>;
  onDriveSessionExpired: () => void;
  openNewNonce?: number;
}

interface BtsDraft {
  id?: string;
  isNew: boolean;
  src: string;
  title: string;
  caption: string;
  phase: string;
  year: number;
  filmRef: string;
}

const PHASE_SUGGESTIONS = [
  'Pre-Production',
  'Principal Photography',
  'Cinematography',
  'Set & Blocking',
  'Sound Recording',
  'Post-Production',
];

function makeSafeFilename(title: string, year: number): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'bts-still';
  return `${slug}-${year}.jpg`.slice(0, 160);
}

function makeDocId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `bts-${slug || 'still'}-${Date.now().toString(36)}`.slice(0, 128);
}

function deriveTitleFromFilename(name: string): string {
  return name
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export default function StudioBtsManager({
  filmTitles,
  driveConnected,
  connectingDrive,
  onConnectDrive,
  onDriveSessionExpired,
  openNewNonce = 0,
}: StudioBtsManagerProps) {
  const [photos, setPhotos] = useState<BtsPhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<BtsDraft | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [driveNotice, setDriveNotice] = useState('');
  const [statusNote, setStatusNote] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [brokenPreview, setBrokenPreview] = useState(false);

  const defaultFilmRef = filmTitles[0] || 'General Production';

  useEffect(() => {
    const q = query(
      collection(db, 'btsPhotos'),
      where('year', '>=', 1990),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: BtsPhotoItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const title = String(data.title || '');
          const year = Number(data.year) || new Date().getFullYear();
          return {
            id: docSnap.id,
            src: String(data.src || ''),
            title,
            caption: typeof data.caption === 'string' ? data.caption : '',
            phase: String(data.phase || 'Principal Photography'),
            year,
            filmRef: String(data.filmRef || defaultFilmRef),
            downloadName:
              typeof data.downloadName === 'string' && data.downloadName.trim()
                ? data.downloadName
                : makeSafeFilename(title || 'bts-still', year),
          };
        });
        next.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
        setPhotos(next);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'btsPhotos');
      }
    );
    return () => unsub();
  }, [defaultFilmRef]);

  const openNewDraft = () => {
    setError('');
    setDriveNotice('');
    setBrokenPreview(false);
    setDraft({
      isNew: true,
      src: '',
      title: '',
      caption: '',
      phase: 'Principal Photography',
      year: new Date().getFullYear(),
      filmRef: defaultFilmRef,
    });
  };

  useEffect(() => {
    if (openNewNonce > 0) {
      setError('');
      setDriveNotice('');
      setBrokenPreview(false);
      setDraft({
        isNew: true,
        src: '',
        title: '',
        caption: '',
        phase: 'Principal Photography',
        year: new Date().getFullYear(),
        filmRef: defaultFilmRef,
      });
    }
  }, [openNewNonce, defaultFilmRef]);

  const openEditDraft = (photo: BtsPhotoItem) => {
    setError('');
    setDriveNotice('');
    setBrokenPreview(false);
    setDraft({
      id: photo.id,
      isNew: false,
      src: photo.src,
      title: photo.title,
      caption: photo.caption,
      phase: photo.phase,
      year: photo.year,
      filmRef: photo.filmRef,
    });
  };

  const handleDriveImagePicked = (file: DriveFile, resolvedUrl: string) => {
    setBrokenPreview(false);
    setError('');
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            src: resolvedUrl,
            title: prev.title.trim() ? prev.title : deriveTitleFromFilename(file.name),
          }
        : prev
    );
    setDriveNotice(
      file.shared
        ? `Linked "${file.name}" from Google Drive.`
        : `Linked "${file.name}" from Google Drive. If the preview fails to load, confirm sharing is set to "Anyone with the link can view" in Drive.`
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError('');
    setStatusNote(null);

    const src = draft.src.trim();
    const title = draft.title.trim();
    const caption = draft.caption.trim();
    const phase = draft.phase.trim();
    const filmRef = draft.filmRef.trim() || defaultFilmRef;
    const yearInt = Math.trunc(Number(draft.year));

    if (!/^https?:\/\/.+/.test(src) || src.length < 8 || src.length > 1000) {
      setError('Enter a valid direct image URL starting with https:// (up to 1000 characters).');
      return;
    }
    if (!title || title.length > 160) {
      setError('Title is required and must be 160 characters or fewer.');
      return;
    }
    if (caption.length > 600) {
      setError('Caption must be 600 characters or fewer.');
      return;
    }
    if (!phase || phase.length > 80) {
      setError('Production phase is required (up to 80 characters).');
      return;
    }
    if (!Number.isInteger(yearInt) || yearInt < 1990 || yearInt > 2100) {
      setError('Year must be a whole number between 1990 and 2100.');
      return;
    }
    if (!filmRef || filmRef.length > 160) {
      setError('Film reference must be 160 characters or fewer.');
      return;
    }

    const downloadName = makeSafeFilename(title, yearInt);
    const payload = {
      src,
      title,
      caption,
      phase,
      year: yearInt,
      filmRef,
      downloadName,
    };

    setSaving(true);
    try {
      if (draft.isNew) {
        const docId = makeDocId(title);
        try {
          await setDoc(doc(db, 'btsPhotos', docId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `btsPhotos/${docId}`);
        }
        setStatusNote({
          type: 'success',
          text: `Added "${title}" to the About page BTS gallery and press kit.`,
        });
      } else if (draft.id) {
        try {
          await updateDoc(doc(db, 'btsPhotos', draft.id), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `btsPhotos/${draft.id}`);
        }
        setStatusNote({
          type: 'success',
          text: `Updated "${title}".`,
        });
      }
      setDraft(null);
      setDriveNotice('');
    } catch {
      setError('Could not save still to Firestore. Check your connection or admin session.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (photo: BtsPhotoItem) => {
    try {
      await deleteDoc(doc(db, 'btsPhotos', photo.id));
      setConfirmDeleteId(null);
      setStatusNote({
        type: 'success',
        text: `Removed "${photo.title}" from the gallery.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `btsPhotos/${photo.id}`);
    }
  };

  const previewUrlValid = draft ? /^https?:\/\/.+/.test(draft.src.trim()) : false;

  return (
    <div className="space-y-6">
      <div className="bg-[#151518] border border-ink-faint p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg uppercase text-ink mb-1">
            Behind-the-Scenes Stills Gallery
          </h2>
          <p className="font-mono text-xs text-ink-dim leading-relaxed max-w-xl">
            Pick authentic production photos directly from Google Drive or paste a direct HTTPS image URL. Changes appear live in the About gallery and downloadable press kits.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewDraft}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus size={14} aria-hidden="true" />
          <span>Add BTS Still</span>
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

      {/* Inline Add / Edit Form */}
      {draft && (
        <form
          onSubmit={handleSave}
          className="bg-[#121215] border border-accent/50 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-ink-faint pb-4">
            <h3 className="font-display text-base uppercase text-ink">
              {draft.isNew ? 'Add Behind-the-Scenes Still' : 'Edit Behind-the-Scenes Still'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
                setDriveNotice('');
              }}
              className="text-ink-dim hover:text-ink p-1 cursor-pointer"
              aria-label="Close BTS still form"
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="bts-src-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim"
                  >
                    Image URL (Direct HTTPS or Google Drive)
                  </label>
                  <button
                    type="button"
                    onClick={() => setDrivePickerOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border border-accent/70 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <HardDrive size={11} aria-hidden="true" />
                    <span>Pick from Google Drive</span>
                  </button>
                </div>
                <input
                  id="bts-src-input"
                  type="url"
                  required
                  maxLength={1000}
                  value={draft.src}
                  onChange={(e) => {
                    setBrokenPreview(false);
                    setDriveNotice('');
                    setDraft({ ...draft, src: e.target.value });
                  }}
                  placeholder="https://example.com/set-still-01.jpg"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
                {driveNotice && (
                  <p className="font-mono text-[0.6rem] text-ink-dim mt-1.5 leading-relaxed">
                    {driveNotice}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="bts-title-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Still Title
                  </label>
                  <input
                    id="bts-title-input"
                    type="text"
                    required
                    maxLength={160}
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="e.g. Dusk Exterior Lighting Setup"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bts-year-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Year
                  </label>
                  <input
                    id="bts-year-input"
                    type="number"
                    required
                    min={1990}
                    max={2100}
                    value={draft.year}
                    onChange={(e) => setDraft({ ...draft, year: Number(e.target.value) })}
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink tabular-nums focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="bts-film-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Film Reference
                  </label>
                  <input
                    id="bts-film-input"
                    list="bts-film-options"
                    type="text"
                    required
                    maxLength={160}
                    value={draft.filmRef}
                    onChange={(e) => setDraft({ ...draft, filmRef: e.target.value })}
                    placeholder="CROOKED_PLACES!"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                  <datalist id="bts-film-options">
                    {filmTitles.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label
                    htmlFor="bts-phase-input"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Production Phase
                  </label>
                  <input
                    id="bts-phase-input"
                    list="bts-phase-options"
                    type="text"
                    required
                    maxLength={80}
                    value={draft.phase}
                    onChange={(e) => setDraft({ ...draft, phase: e.target.value })}
                    placeholder="Principal Photography"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                  <datalist id="bts-phase-options">
                    {PHASE_SUGGESTIONS.map((phase) => (
                      <option key={phase} value={phase} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label
                  htmlFor="bts-caption-input"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Caption (Optional)
                </label>
                <textarea
                  id="bts-caption-input"
                  rows={3}
                  maxLength={600}
                  value={draft.caption}
                  onChange={(e) => setDraft({ ...draft, caption: e.target.value })}
                  placeholder="Camera placement, lighting note, or crew credit..."
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent resize-y"
                />
              </div>
            </div>

            {/* Live 16:9 Thumbnail Preview */}
            <div className="lg:col-span-5 flex flex-col">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                Live 16:9 Preview
              </span>
              <div className="aspect-video w-full bg-[#0c0c0e] border border-ink-faint flex items-center justify-center overflow-hidden">
                {previewUrlValid && !brokenPreview ? (
                  <img
                    src={draft.src.trim()}
                    alt={draft.title || 'BTS still preview'}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenPreview(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4">
                    <Camera size={22} className="text-ink-dim mx-auto mb-2" aria-hidden="true" />
                    <p className="font-mono text-[0.62rem] text-ink-dim">
                      {brokenPreview
                        ? 'Unable to load image preview from this URL. For Drive images, confirm link sharing is enabled.'
                        : 'Pick from Google Drive or paste a direct HTTPS image URL to preview.'}
                    </p>
                  </div>
                )}
              </div>
              <p className="font-mono text-[0.6rem] text-ink-dim mt-2 leading-relaxed">
                Recommended: high-resolution landscape stills (16:9 or 3:2) from Google Drive or a stable direct URL.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-ink-faint">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
                setDriveNotice('');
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
              {saving ? 'Saving...' : draft.isNew ? 'Save Still to Gallery' : 'Update Still'}
            </button>
          </div>
        </form>
      )}

      {/* Stills List */}
      {loading ? (
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim py-6">
          Loading behind-the-scenes stills...
        </p>
      ) : photos.length === 0 ? (
        <div className="border border-ink-faint bg-[#151518] p-8 text-center space-y-3">
          <Camera size={24} className="text-ink-dim mx-auto" aria-hidden="true" />
          <p className="font-mono text-xs text-ink-dim max-w-md mx-auto leading-relaxed">
            No behind-the-scenes stills uploaded yet. Click &ldquo;Add BTS Still&rdquo; to pick photos from Google Drive or paste direct image URLs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {photos.map((photo) => {
            const isConfirming = confirmDeleteId === photo.id;
            return (
              <div
                key={photo.id}
                className="bg-[#151518] border border-ink-faint flex flex-col overflow-hidden"
              >
                <div className="aspect-video bg-[#0c0c0e] border-b border-ink-faint overflow-hidden">
                  <img
                    src={photo.src}
                    alt={photo.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim mb-1.5 tabular-nums">
                      <span className="text-accent">{photo.phase}</span>
                      <span>
                        {photo.filmRef} · {photo.year}
                      </span>
                    </div>
                    <h3 className="font-display text-base uppercase text-ink leading-snug">
                      {photo.title}
                    </h3>
                    {photo.caption && (
                      <p className="text-xs text-ink-dim mt-1.5 line-clamp-2 leading-relaxed">
                        {photo.caption}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-ink-faint/80">
                    <a
                      href={photo.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] text-ink-dim hover:text-ink transition-colors"
                    >
                      <span>Open Image</span>
                      <ExternalLink size={10} aria-hidden="true" />
                    </a>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditDraft(photo)}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
                      >
                        <Edit3 size={11} aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDelete(photo)}
                            className="min-h-[34px] px-3 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] bg-accent text-ink cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(photo.id)}
                          aria-label={`Delete ${photo.title}`}
                          className="inline-flex items-center justify-center min-h-[34px] px-2.5 py-1 border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DriveFilePickerModal
        isOpen={drivePickerOpen}
        targetLabel="BTS Still Image"
        mode="image"
        driveConnected={driveConnected}
        connectingDrive={connectingDrive}
        onConnectDrive={onConnectDrive}
        onDriveSessionExpired={onDriveSessionExpired}
        onSelectUrl={() => undefined}
        onSelectFile={handleDriveImagePicked}
        onClose={() => setDrivePickerOpen(false)}
      />
    </div>
  );
}
