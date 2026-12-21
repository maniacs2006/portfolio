import { FormEvent, useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import QrCodeModal from './qr-code-modal';
import {
  buildScreenerShareUrl,
  deriveScreenerAccessKey,
  generateScreenerPasscode,
  generateScreenerToken,
  isScreenerExpired,
  resolveScreenerEmbed,
  type ScreenerRecord,
} from '../utils/screener';

interface StudioScreenersManagerProps {
  filmTitles: string[];
  openNewNonce?: number;
}

interface ScreenerDraft {
  id?: string;
  isNew: boolean;
  token: string;
  previousAccessKey?: string;
  title: string;
  recipient: string;
  filmRef: string;
  videoUrl: string;
  runtime: string;
  notes: string;
  watermarkText: string;
  expiresAt: string;
  active: boolean;
  passcode: string;
}

interface IssuedInvite {
  token: string;
  title: string;
  recipient: string;
  passcode: string;
  expiresAt: string;
}

export default function StudioScreenersManager({
  filmTitles,
  openNewNonce = 0,
}: StudioScreenersManagerProps) {
  const [screeners, setScreeners] = useState<ScreenerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<ScreenerDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [issuedInvite, setIssuedInvite] = useState<IssuedInvite | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<{ url: string; title: string } | null>(null);

  const defaultFilmRef = filmTitles[0] || '';

  useEffect(() => {
    const q = query(collection(db, 'screeners'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ScreenerRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            token: String(data.token || ''),
            title: String(data.title || ''),
            recipient: typeof data.recipient === 'string' ? data.recipient : '',
            filmRef: typeof data.filmRef === 'string' ? data.filmRef : '',
            videoUrl: String(data.videoUrl || ''),
            runtime: typeof data.runtime === 'string' ? data.runtime : '',
            notes: typeof data.notes === 'string' ? data.notes : '',
            watermarkText: typeof data.watermarkText === 'string' ? data.watermarkText : '',
            expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : '',
            active: data.active !== false,
            accessKey: String(data.accessKey || ''),
          };
        });
        list.sort((a, b) => Number(b.active) - Number(a.active) || a.title.localeCompare(b.title));
        setScreeners(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'screeners');
      }
    );
    return () => unsub();
  }, []);

  const openNewDraft = () => {
    setError('');
    const defaultExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    setDraft({
      isNew: true,
      token: generateScreenerToken(),
      title: '',
      recipient: '',
      filmRef: defaultFilmRef,
      videoUrl: '',
      runtime: '',
      notes: '',
      watermarkText: 'CONFIDENTIAL SCREENER · DO NOT DISTRIBUTE',
      expiresAt: defaultExpiry,
      active: true,
      passcode: generateScreenerPasscode(),
    });
  };

  useEffect(() => {
    if (openNewNonce > 0) {
      setError('');
      const defaultExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      setDraft({
        isNew: true,
        token: generateScreenerToken(),
        title: '',
        recipient: '',
        filmRef: defaultFilmRef,
        videoUrl: '',
        runtime: '',
        notes: '',
        watermarkText: 'CONFIDENTIAL SCREENER · DO NOT DISTRIBUTE',
        expiresAt: defaultExpiry,
        active: true,
        passcode: generateScreenerPasscode(),
      });
    }
  }, [openNewNonce, defaultFilmRef]);

  const openEditDraft = (item: ScreenerRecord) => {
    setError('');
    setDraft({
      id: item.id,
      isNew: false,
      token: item.token,
      previousAccessKey: item.accessKey,
      title: item.title,
      recipient: item.recipient,
      filmRef: item.filmRef,
      videoUrl: item.videoUrl,
      runtime: item.runtime,
      notes: item.notes,
      watermarkText: item.watermarkText,
      expiresAt: item.expiresAt,
      active: item.active,
      passcode: '',
    });
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setStatusNote({
        type: 'error',
        text: 'Clipboard access blocked. Select and copy the invite text manually.',
      });
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError('');
    setStatusNote(null);

    const token = draft.token.trim();
    const title = draft.title.trim();
    const recipient = draft.recipient.trim();
    const filmRef = draft.filmRef.trim();
    const videoUrl = draft.videoUrl.trim();
    const runtime = draft.runtime.trim();
    const notes = draft.notes.trim();
    const watermarkText = draft.watermarkText.trim();
    const expiresAt = draft.expiresAt.trim();
    const passcode = draft.passcode.trim();

    if (!title || title.length > 160) {
      setError('Screener title is required (up to 160 characters).');
      return;
    }
    if (!/^https?:\/\/.+/.test(videoUrl) || videoUrl.length > 1000) {
      setError('Enter a valid https:// YouTube, Vimeo, Google Drive, or MP4 video URL.');
      return;
    }
    if (!resolveScreenerEmbed(videoUrl)) {
      setError('Unable to parse this video URL for playback.');
      return;
    }
    if (expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
      setError('Expiration date must use YYYY-MM-DD format (or leave blank).');
      return;
    }
    if (draft.isNew && passcode.length < 4) {
      setError('Enter or generate a passcode (at least 4 characters).');
      return;
    }
    if (!draft.isNew && passcode.length > 0 && passcode.length < 4) {
      setError('New passcode must be at least 4 characters (or leave blank to keep current).');
      return;
    }

    setSaving(true);
    try {
      const rotatingPasscode = draft.isNew || passcode.length >= 4;
      const nextAccessKey = rotatingPasscode
        ? await deriveScreenerAccessKey(token, passcode)
        : draft.previousAccessKey || '';

      if (!nextAccessKey || nextAccessKey.length < 20) {
        setError('Could not derive a secure access key. Enter a passcode to regenerate.');
        setSaving(false);
        return;
      }

      const screenerId = draft.isNew ? token : draft.id || token;
      const batch = writeBatch(db);

      const screenerData = {
        token,
        title,
        recipient,
        filmRef,
        videoUrl,
        runtime,
        notes,
        watermarkText,
        expiresAt,
        active: draft.active,
        accessKey: nextAccessKey,
        updatedAt: serverTimestamp(),
      };

      if (draft.isNew) {
        batch.set(doc(db, 'screeners', screenerId), {
          ...screenerData,
          createdAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'screeners', screenerId), {
          title,
          recipient,
          filmRef,
          videoUrl,
          runtime,
          notes,
          watermarkText,
          expiresAt,
          active: draft.active,
          accessKey: nextAccessKey,
          updatedAt: serverTimestamp(),
        });
      }

      // Sync non-sensitive public lock-screen metadata
      batch.set(doc(db, 'screenerMeta', token), {
        title,
        recipient,
        expiresAt,
        active: draft.active,
        updatedAt: serverTimestamp(),
      });

      // Remove old payload doc if passcode rotated or link paused
      if (
        !draft.isNew &&
        draft.previousAccessKey &&
        (rotatingPasscode || !draft.active) &&
        draft.previousAccessKey !== nextAccessKey
      ) {
        batch.delete(doc(db, 'screenerPayloads', draft.previousAccessKey));
      }

      if (draft.active) {
        batch.set(doc(db, 'screenerPayloads', nextAccessKey), {
          token,
          title,
          recipient,
          filmRef,
          videoUrl,
          runtime,
          notes,
          watermarkText,
          expiresAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(doc(db, 'screenerPayloads', nextAccessKey));
      }

      await batch.commit();

      if (rotatingPasscode) {
        setIssuedInvite({
          token,
          title,
          recipient,
          passcode: passcode.toUpperCase(),
          expiresAt,
        });
      }

      setStatusNote({
        type: 'success',
        text: draft.isNew
          ? `Created private screener "${title}". Copy the invite card below while the passcode is visible.`
          : rotatingPasscode
            ? `Updated "${title}" and rotated its passcode. The previous passcode has been invalidated.`
            : `Updated "${title}".`,
      });
      setDraft(null);
    } catch (err) {
      handleFirestoreError(err, draft.isNew ? OperationType.CREATE : OperationType.UPDATE, 'screeners');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: ScreenerRecord) => {
    setBusyId(item.id);
    setStatusNote(null);
    const nextActive = !item.active;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'screeners', item.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'screenerMeta', item.token), {
        title: item.title,
        recipient: item.recipient,
        expiresAt: item.expiresAt,
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      if (nextActive) {
        batch.set(doc(db, 'screenerPayloads', item.accessKey), {
          token: item.token,
          title: item.title,
          recipient: item.recipient,
          filmRef: item.filmRef,
          videoUrl: item.videoUrl,
          runtime: item.runtime,
          notes: item.notes,
          watermarkText: item.watermarkText,
          expiresAt: item.expiresAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(doc(db, 'screenerPayloads', item.accessKey));
      }
      await batch.commit();
      setStatusNote({
        type: 'success',
        text: nextActive
          ? `Reactivated screener "${item.title}".`
          : `Paused screener "${item.title}" and revoked playback access.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `screeners/${item.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: ScreenerRecord) => {
    setBusyId(item.id);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'screeners', item.id));
      batch.delete(doc(db, 'screenerMeta', item.token));
      if (item.accessKey) {
        batch.delete(doc(db, 'screenerPayloads', item.accessKey));
      }
      await batch.commit();
      setConfirmDeleteId(null);
      if (issuedInvite?.token === item.token) {
        setIssuedInvite(null);
      }
      setStatusNote({
        type: 'success',
        text: `Deleted screener "${item.title}" and invalidated its link.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `screeners/${item.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const inviteMessage = issuedInvite
    ? [
        `Private Screener — ${issuedInvite.title}`,
        issuedInvite.recipient ? `Prepared for: ${issuedInvite.recipient}` : '',
        `Link: ${buildScreenerShareUrl(issuedInvite.token)}`,
        `Passcode: ${issuedInvite.passcode}`,
        issuedInvite.expiresAt ? `Expires: ${issuedInvite.expiresAt}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#151518] border border-ink-faint p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg uppercase text-ink mb-1">
            Private Festival Screeners
          </h2>
          <p className="font-mono text-xs text-ink-dim leading-relaxed max-w-2xl">
            Generate private, passcode-protected screening room links for festivals, programmers, and press. Only a SHA-256 hash of each passcode is stored—pausing or deleting a link immediately revokes playback access.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewDraft}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus size={14} aria-hidden="true" />
          <span>New Screener Link</span>
        </button>
      </div>

      {/* One-Time Invite Card shown right after creating or rotating passcode */}
      {issuedInvite && (
        <div className="bg-[#101014] border border-accent p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={17} className="text-accent shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm uppercase text-ink">
                  Screener Invite Ready — Save Passcode Now
                </h3>
                <p className="font-mono text-[0.65rem] text-ink-dim mt-0.5 leading-relaxed">
                  For security, passcodes are never saved in plaintext. Copy this invite before dismissing or leaving the page.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIssuedInvite(null)}
              aria-label="Dismiss screener invite card"
              className="text-ink-dim hover:text-ink p-1 cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
            <div className="md:col-span-2 bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 min-w-0">
              <span className="text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim block mb-1">
                Private Screening URL
              </span>
              <span className="text-ink break-all">{buildScreenerShareUrl(issuedInvite.token)}</span>
            </div>
            <div className="bg-[#0c0c0e] border border-accent/60 px-3.5 py-2.5">
              <span className="text-[0.58rem] uppercase tracking-[0.12em] text-accent block mb-1">
                Passcode
              </span>
              <span className="text-ink tracking-[0.16em] font-bold">{issuedInvite.passcode}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy(inviteMessage, 'invite-full')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-accent text-ink hover:bg-[#e03700] transition-colors cursor-pointer"
            >
              {copiedId === 'invite-full' ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Copy size={13} aria-hidden="true" />
              )}
              <span>{copiedId === 'invite-full' ? 'Invite Copied' : 'Copy Full Invite'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void handleCopy(buildScreenerShareUrl(issuedInvite.token), 'invite-url')
              }
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
            >
              {copiedId === 'invite-url' ? <Check size={12} /> : <Copy size={12} />}
              <span>{copiedId === 'invite-url' ? 'Link Copied' : 'Copy Link Only'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setQrTarget({
                  url: buildScreenerShareUrl(issuedInvite.token),
                  title: issuedInvite.title,
                })
              }
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
            >
              <QrCode size={12} aria-hidden="true" />
              <span>QR Code</span>
            </button>
          </div>
        </div>
      )}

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

      {/* Add / Edit Form */}
      {draft && (
        <form
          onSubmit={handleSave}
          className="bg-[#121215] border border-accent/50 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-ink-faint pb-4">
            <h3 className="font-display text-base uppercase text-ink">
              {draft.isNew ? 'Create Private Screener Link' : 'Edit Screener Link'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
              }}
              className="text-ink-dim hover:text-ink p-1 cursor-pointer"
              aria-label="Close screener form"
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
                  htmlFor="screener-title"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Screener Title
                </label>
                <input
                  id="screener-title"
                  type="text"
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="e.g. CROOKED_PLACES! — Festival Cut"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="screener-recipient"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Festival / Recipient
                  </label>
                  <input
                    id="screener-recipient"
                    type="text"
                    maxLength={160}
                    value={draft.recipient}
                    onChange={(e) => setDraft({ ...draft, recipient: e.target.value })}
                    placeholder="e.g. Programming Jury"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="screener-film"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Associated Film
                  </label>
                  <input
                    id="screener-film"
                    list="screener-film-options"
                    type="text"
                    maxLength={160}
                    value={draft.filmRef}
                    onChange={(e) => setDraft({ ...draft, filmRef: e.target.value })}
                    placeholder="Optional film title"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                  <datalist id="screener-film-options">
                    {filmTitles.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label
                  htmlFor="screener-video-url"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Private Video URL (Unlisted YouTube, Vimeo, Drive, or MP4)
                </label>
                <input
                  id="screener-video-url"
                  type="url"
                  required
                  maxLength={1000}
                  value={draft.videoUrl}
                  onChange={(e) => setDraft({ ...draft, videoUrl: e.target.value })}
                  placeholder="https://vimeo.com/... or https://youtu.be/..."
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="screener-runtime"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Runtime (Optional)
                  </label>
                  <input
                    id="screener-runtime"
                    type="text"
                    maxLength={40}
                    value={draft.runtime}
                    onChange={(e) => setDraft({ ...draft, runtime: e.target.value })}
                    placeholder="e.g. 11:24"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink tabular-nums focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="screener-expiry"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Expiry Date (Optional)
                  </label>
                  <input
                    id="screener-expiry"
                    type="date"
                    value={draft.expiresAt}
                    onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })}
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink tabular-nums focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="screener-passcode"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim"
                  >
                    {draft.isNew
                      ? 'Passcode (Required)'
                      : 'Rotate Passcode (Optional — leave blank to keep)'}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, passcode: generateScreenerPasscode() })
                    }
                    className="inline-flex items-center gap-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] text-accent hover:text-ink cursor-pointer"
                  >
                    <RefreshCw size={10} aria-hidden="true" />
                    <span>Generate</span>
                  </button>
                </div>
                <div className="relative">
                  <KeyRound
                    size={13}
                    className="text-ink-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="screener-passcode"
                    type="text"
                    required={draft.isNew}
                    maxLength={40}
                    value={draft.passcode}
                    onChange={(e) => setDraft({ ...draft, passcode: e.target.value })}
                    placeholder={draft.isNew ? 'XXXX-XXXX' : 'Leave blank to keep existing passcode'}
                    className="w-full bg-[#0c0c0e] border border-ink-faint pl-9 pr-3.5 py-2.5 font-mono text-xs text-ink tracking-[0.12em] uppercase focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="screener-watermark"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Player Watermark Overlay (Optional)
                </label>
                <input
                  id="screener-watermark"
                  type="text"
                  maxLength={120}
                  value={draft.watermarkText}
                  onChange={(e) => setDraft({ ...draft, watermarkText: e.target.value })}
                  placeholder="CONFIDENTIAL SCREENER · DO NOT DISTRIBUTE"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label
                  htmlFor="screener-notes"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Director / Submission Note (Optional)
                </label>
                <textarea
                  id="screener-notes"
                  rows={3}
                  maxLength={1200}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Logline, color-grade status, or screening instructions shown after unlock..."
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent resize-y"
                />
              </div>

              <label className="inline-flex items-center gap-2 font-mono text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                />
                <span>Link Active (allow playback with valid passcode)</span>
              </label>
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
              {saving
                ? 'Saving...'
                : draft.isNew
                  ? 'Generate Screener Link'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Screener Links List */}
      {loading ? (
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim py-6">
          Loading private screeners...
        </p>
      ) : screeners.length === 0 ? (
        <div className="border border-ink-faint bg-[#151518] p-8 text-center space-y-3">
          <Lock size={24} className="text-ink-dim mx-auto" aria-hidden="true" />
          <p className="font-mono text-xs text-ink-dim max-w-md mx-auto leading-relaxed">
            No private festival screeners created yet. Click &ldquo;New Screener Link&rdquo; to generate a passcode-protected viewing room for your next cut.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {screeners.map((item) => {
            const expired = isScreenerExpired(item.expiresAt);
            const shareUrl = buildScreenerShareUrl(item.token);
            const isConfirming = confirmDeleteId === item.id;
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="bg-[#151518] border border-ink-faint p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 border ${
                        !item.active
                          ? 'text-ink-dim border-ink-faint bg-[#0c0c0e]'
                          : expired
                            ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
                            : 'text-accent border-accent/40 bg-accent/10'
                      }`}
                    >
                      <Lock size={10} aria-hidden="true" />
                      <span>
                        {!item.active ? 'Paused' : expired ? 'Expired' : 'Active'}
                      </span>
                    </span>
                    {item.recipient && <span className="text-ink">{item.recipient}</span>}
                    {item.expiresAt && (
                      <>
                        <span className="text-ink-dim">·</span>
                        <span className="text-ink-dim tabular-nums">
                          Exp {item.expiresAt}
                        </span>
                      </>
                    )}
                    {item.runtime && (
                      <>
                        <span className="text-ink-dim">·</span>
                        <span className="text-ink-dim tabular-nums">{item.runtime}</span>
                      </>
                    )}
                  </div>

                  <h3 className="font-display text-base md:text-lg uppercase text-ink leading-snug">
                    {item.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-3 font-mono text-[0.64rem] text-ink-dim">
                    <span className="truncate max-w-md">{shareUrl}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(shareUrl, item.id)}
                      className="inline-flex items-center gap-1 text-ink hover:text-accent transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedId === item.id ? <Check size={11} /> : <Copy size={11} />}
                      <span>{copiedId === item.id ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrTarget({
                          url: shareUrl,
                          title: item.title,
                        })
                      }
                      className="inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <QrCode size={11} aria-hidden="true" />
                      <span>QR</span>
                    </button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-ink transition-colors whitespace-nowrap"
                    >
                      <span>Open</span>
                      <ExternalLink size={10} aria-hidden="true" />
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(item)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {item.active ? (
                      <>
                        <Pause size={11} aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play size={11} aria-hidden="true" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditDraft(item)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    <Edit3 size={11} aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item)}
                        className="min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] bg-accent text-ink cursor-pointer disabled:opacity-50"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[36px] px-2.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label={`Delete screener ${item.title}`}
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

      <QrCodeModal
        isOpen={Boolean(qrTarget)}
        url={qrTarget?.url || ''}
        title={qrTarget?.title || 'Private Screener'}
        subtitle="Passcode required on arrival — passcode is not embedded in this QR code."
        downloadName={qrTarget?.title ? `screener-${qrTarget.title}` : 'screener-qr'}
        onClose={() => setQrTarget(null)}
      />
    </div>
  );
}
