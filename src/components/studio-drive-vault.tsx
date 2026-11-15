import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Link2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { project } from '../data/projects';
import {
  buildDrivePreviewUrl,
  createDriveFolder,
  deleteDriveFilePermanently,
  DriveActivityEntry,
  DriveAuthExpiredError,
  DriveFile,
  DriveFileCategory,
  enableDrivePublicViewerLink,
  exportGoogleDocPlainText,
  formatDriveMimeLabel,
  formatFileSize,
  listDriveFiles,
  queryRecentDriveActivity,
  renameDriveFile,
  trashDriveFile,
  uploadDriveFile,
} from '../services/googleDriveService';
import GoogleSignInButton from './google-signin-button';

interface StudioDriveVaultProps {
  films: Array<project & { id: string }>;
  driveConnected: boolean;
  connectingDrive: boolean;
  driveAuthError: string;
  onConnectDrive: () => Promise<void>;
  onDriveSessionExpired: () => void;
  onAttachFileToFilm: (
    filmId: string,
    field: 'scriptpdfurl' | 'storyboardpdfurl',
    url: string,
    fileName: string
  ) => Promise<void>;
}

type ConfirmAction =
  | { type: 'rename'; file: DriveFile; nextName: string }
  | { type: 'share'; file: DriveFile }
  | { type: 'trash'; file: DriveFile }
  | { type: 'delete'; file: DriveFile };

interface BreadcrumbItem {
  id: string;
  name: string;
}

function formatIsoDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function StudioDriveVault({
  films,
  driveConnected,
  connectingDrive,
  driveAuthError,
  onConnectDrive,
  onDriveSessionExpired,
  onAttachFileToFilm,
}: StudioDriveVaultProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [driveStatus, setDriveStatus] = useState('');

  const [category, setCategory] = useState<DriveFileCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([
    { id: 'root', name: 'My Drive' },
  ]);

  const [selectedFile, setSelectedFile] = useState<DriveFile | null>(null);
  const [docPreviewText, setDocPreviewText] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [targetFilmId, setTargetFilmId] = useState<string>('');
  const [attachingField, setAttachingField] = useState<'scriptpdfurl' | 'storyboardpdfurl' | null>(
    null
  );

  const [renameDraft, setRenameDraft] = useState('');
  const [showRenameInput, setShowRenameInput] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  const [showActivity, setShowActivity] = useState(false);
  const [activityItems, setActivityItems] = useState<DriveActivityEntry[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  useEffect(() => {
    if (!targetFilmId && films.length > 0) {
      setTargetFilmId(films[0].id);
    }
  }, [films, targetFilmId]);

  const fetchFiles = useCallback(async () => {
    if (!driveConnected) return;
    setLoadingFiles(true);
    setDriveError('');
    try {
      const list = await listDriveFiles({
        folderId: currentFolder.id,
        searchQuery,
        category,
      });
      setFiles(list);
      setSelectedFile((prev) =>
        prev ? list.find((item) => item.id === prev.id) || null : null
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Unable to load Google Drive files.');
      }
    } finally {
      setLoadingFiles(false);
    }
  }, [driveConnected, currentFolder.id, searchQuery, category, onDriveSessionExpired]);

  useEffect(() => {
    void fetchFiles();
  }, [fetchFiles]);

  useEffect(() => {
    if (!confirmAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !executingAction) {
        e.preventDefault();
        e.stopPropagation();
        setConfirmAction(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmAction, executingAction]);

  const handleSelectFile = (file: DriveFile) => {
    if (file.mimeType === 'application/vnd.google-apps.folder') {
      setBreadcrumbs((prev) => [...prev, { id: file.id, name: file.name }]);
      setSelectedFile(null);
      setDocPreviewText(null);
      setShowRenameInput(false);
      return;
    }
    setSelectedFile(file);
    setDocPreviewText(null);
    setRenameDraft(file.name);
    setShowRenameInput(false);
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setCreatingFolder(true);
    setDriveError('');
    setDriveStatus('');
    try {
      const created = await createDriveFolder(clean, currentFolder.id);
      setNewFolderName('');
      setShowNewFolderForm(false);
      setDriveStatus(`Created folder "${created.name}" in Google Drive.`);
      await fetchFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to create folder.');
      }
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setDriveError('');
    setDriveStatus('');
    try {
      const uploaded = await uploadDriveFile(file, currentFolder.id);
      setDriveStatus(`Uploaded "${uploaded.name}" to Google Drive.`);
      await fetchFiles();
      setSelectedFile(uploaded);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to upload file.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePreviewGoogleDoc = async (file: DriveFile) => {
    setLoadingPreview(true);
    setDriveError('');
    try {
      const text = await exportGoogleDocPlainText(file.id);
      setDocPreviewText(text.slice(0, 4000) || '(Document is empty)');
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Unable to preview document text.');
      }
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleLoadActivity = async () => {
    const nextOpen = !showActivity;
    setShowActivity(nextOpen);
    if (!nextOpen) return;

    setLoadingActivity(true);
    setDriveError('');
    try {
      const entries = await queryRecentDriveActivity(10);
      setActivityItems(entries);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Unable to load Drive activity.');
      }
    } finally {
      setLoadingActivity(false);
    }
  };

  const handleExecuteConfirmedAction = async () => {
    if (!confirmAction) return;
    setExecutingAction(true);
    setDriveError('');
    setDriveStatus('');
    try {
      if (confirmAction.type === 'rename') {
        const updated = await renameDriveFile(confirmAction.file.id, confirmAction.nextName);
        setSelectedFile(updated);
        setShowRenameInput(false);
        setDriveStatus(`Renamed file to "${updated.name}".`);
      } else if (confirmAction.type === 'share') {
        await enableDrivePublicViewerLink(confirmAction.file.id);
        setDriveStatus(
          `Enabled "Anyone with link can view" on "${confirmAction.file.name}".`
        );
      } else if (confirmAction.type === 'trash') {
        await trashDriveFile(confirmAction.file.id);
        setSelectedFile(null);
        setDocPreviewText(null);
        setDriveStatus(`Moved "${confirmAction.file.name}" to Google Drive Trash.`);
      } else if (confirmAction.type === 'delete') {
        await deleteDriveFilePermanently(confirmAction.file.id);
        setSelectedFile(null);
        setDocPreviewText(null);
        setDriveStatus(`Permanently deleted "${confirmAction.file.name}" from Google Drive.`);
      }
      setConfirmAction(null);
      await fetchFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setConfirmAction(null);
        onDriveSessionExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Google Drive operation failed.');
      }
    } finally {
      setExecutingAction(false);
    }
  };

  const handleAttach = async (field: 'scriptpdfurl' | 'storyboardpdfurl') => {
    if (!selectedFile || !targetFilmId) return;
    setAttachingField(field);
    setDriveError('');
    setDriveStatus('');
    try {
      const url = buildDrivePreviewUrl(selectedFile);
      await onAttachFileToFilm(targetFilmId, field, url, selectedFile.name);
      setDriveStatus(
        `Attached "${selectedFile.name}" as ${field === 'scriptpdfurl' ? 'Script' : 'Storyboard'}.`
      );
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Failed to update film link.');
    } finally {
      setAttachingField(null);
    }
  };

  if (!driveConnected) {
    return (
      <div className="bg-[#151518] border border-ink-faint p-8 max-w-2xl space-y-5">
        <div>
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent block mb-2">
            Google Drive Integration
          </span>
          <h2 className="font-display text-2xl uppercase tracking-tight text-ink mb-2">
            Connect Production Vault
          </h2>
          <p className="text-sm text-ink-dim leading-relaxed">
            Authorize access to your Google Drive to browse shooting scripts and storyboards, upload new PDFs, attach files directly to portfolio films, and inspect recent Drive activity. Access tokens remain strictly in memory for your active session.
          </p>
        </div>

        <GoogleSignInButton
          onClick={() => void onConnectDrive()}
          disabled={connectingDrive}
          label={connectingDrive ? 'Connecting Google Drive...' : 'Sign in with Google'}
        />

        {driveAuthError && (
          <p className="font-mono text-xs text-accent" role="alert">
            {driveAuthError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Drive Toolbar */}
      <div className="bg-[#151518] border border-ink-faint p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search
              size={14}
              className="text-ink-dim absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Drive scripts, PDFs, folders..."
              aria-label="Search Google Drive files"
              className="w-full bg-[#0c0c0e] border border-ink-faint pl-9 pr-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Upload size={13} aria-hidden="true" />
              <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNewFolderForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderPlus size={13} aria-hidden="true" />
              <span>New Folder</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLoadActivity()}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                showActivity
                  ? 'border-accent text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <Activity size={13} aria-hidden="true" />
              <span>Activity</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchFiles()}
              disabled={loadingFiles}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              aria-label="Refresh Drive files"
            >
              <RefreshCw size={13} className={loadingFiles ? 'animate-spin' : ''} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Category Tabs & Folder Breadcrumbs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-ink-faint/70">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Drive file categories">
            {(
              [
                { id: 'all', label: 'All Files' },
                { id: 'scripts', label: 'Scripts & Docs' },
                { id: 'pdfs', label: 'PDFs' },
                { id: 'folders', label: 'Folders' },
                { id: 'media', label: 'Media' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={category === tab.id}
                onClick={() => setCategory(tab.id)}
                className={`min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                  category === tab.id
                    ? 'bg-ink text-bg border-ink'
                    : 'border-ink-faint text-ink-dim hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <nav aria-label="Google Drive folder path" className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            {breadcrumbs.map((crumb, idx) => (
              <span key={`${crumb.id}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-ink-dim">/</span>}
                <button
                  type="button"
                  onClick={() => {
                    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                    setSelectedFile(null);
                    setDocPreviewText(null);
                  }}
                  className={`hover:text-ink transition-colors cursor-pointer ${
                    idx === breadcrumbs.length - 1 ? 'text-ink' : 'text-ink-dim'
                  }`}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </nav>
        </div>

        {/* Inline New Folder Form */}
        {showNewFolderForm && (
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="pt-3 border-t border-ink-faint flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              required
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name (e.g. Crooked Places — Storyboards)"
              className="flex-1 min-w-[220px] bg-[#0c0c0e] border border-ink-faint px-3.5 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={creatingFolder}
              className="min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {creatingFolder ? 'Creating...' : 'Create Folder'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewFolderForm(false)}
              className="min-h-[38px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* Feedback Banners */}
      {driveError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-4 bg-[#151518] border border-accent/60 font-mono text-xs text-accent"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{driveError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDriveError('')}
            className="p-1 text-ink-dim hover:text-ink cursor-pointer"
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {driveStatus && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 p-4 bg-[#151518] border border-ink/30 font-mono text-xs text-ink"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0 text-accent" />
            <span>{driveStatus}</span>
          </div>
          <button
            type="button"
            onClick={() => setDriveStatus('')}
            className="p-1 text-ink-dim hover:text-ink cursor-pointer"
            aria-label="Dismiss status"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Optional Recent Drive Activity Drawer */}
      {showActivity && (
        <div className="bg-[#151518] border border-ink-faint p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-ink-faint">
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-accent">
              Recent Google Drive Activity
            </span>
            <span className="font-mono text-[0.65rem] text-ink-dim tabular-nums">
              {activityItems.length} events
            </span>
          </div>
          {loadingActivity ? (
            <p className="font-mono text-xs text-ink-dim py-2">Loading Drive activity...</p>
          ) : activityItems.length === 0 ? (
            <p className="font-mono text-xs text-ink-dim py-2">No recent Drive activity found.</p>
          ) : (
            <div className="divide-y divide-ink-faint/70">
              {activityItems.map((entry, idx) => (
                <div
                  key={`${entry.targetName}-${idx}`}
                  className="py-2 flex flex-wrap items-center justify-between gap-2 font-mono text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-accent uppercase text-[0.65rem] tracking-[0.1em] shrink-0">
                      {entry.actionType}
                    </span>
                    <span className="text-ink-dim">·</span>
                    <span className="text-ink truncate">{entry.targetTitle}</span>
                  </div>
                  <span className="text-ink-dim tabular-nums text-[0.65rem]">
                    {formatIsoDate(entry.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split: File List + File Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#151518] border border-ink-faint overflow-hidden">
          <div className="px-4 py-3 border-b border-ink-faint flex items-center justify-between font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            <span>{searchQuery ? 'Search Results' : currentFolder.name}</span>
            <span className="tabular-nums">{files.length} items</span>
          </div>

          {loadingFiles ? (
            <div className="p-8 font-mono text-xs text-ink-dim">
              Loading Google Drive files...
            </div>
          ) : files.length === 0 ? (
            <div className="p-8 font-mono text-xs text-ink-dim">
              No files match this view in your Google Drive.
            </div>
          ) : (
            <div className="divide-y divide-ink-faint/80 max-h-[540px] overflow-y-auto">
              {files.map((file) => {
                const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                const isSelected = selectedFile?.id === file.id;

                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => handleSelectFile(file)}
                    className={`w-full px-4 py-3.5 text-left flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#1d1d22]' : 'hover:bg-[#19191e]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isFolder ? (
                        <Folder size={16} className="text-accent shrink-0" aria-hidden="true" />
                      ) : (
                        <FileText
                          size={16}
                          className={isSelected ? 'text-accent shrink-0' : 'text-ink-dim shrink-0'}
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="block text-sm text-ink font-medium truncate">
                          {file.name}
                        </span>
                        <span className="block font-mono text-[0.65rem] text-ink-dim tabular-nums mt-0.5">
                          {formatDriveMimeLabel(file.mimeType)}
                          {!isFolder && ` · ${formatFileSize(file.size)}`}
                          {file.modifiedTime && ` · ${formatIsoDate(file.modifiedTime)}`}
                        </span>
                      </div>
                    </div>

                    <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim shrink-0">
                      {isFolder ? 'Open' : file.shared ? 'Shared' : 'Private'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* File Inspector Panel */}
        <div className="lg:col-span-5 bg-[#151518] border border-ink-faint p-5 space-y-5">
          {!selectedFile ? (
            <div className="py-12 text-left space-y-2">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                File Inspector
              </span>
              <p className="text-sm text-ink-dim leading-relaxed">
                Select any script, PDF, storyboard, or media file from Google Drive to inspect metadata, attach it to a film in your portfolio, share viewing access, rename, or remove it.
              </p>
            </div>
          ) : (
            <>
              <div className="pb-4 border-b border-ink-faint space-y-2">
                <div className="flex items-center justify-between gap-2 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim tabular-nums">
                  <span className="text-accent">{formatDriveMimeLabel(selectedFile.mimeType)}</span>
                  <span>
                    {formatFileSize(selectedFile.size)} · {formatIsoDate(selectedFile.modifiedTime)}
                  </span>
                </div>
                <h3 className="font-display text-lg uppercase text-ink break-words">
                  {selectedFile.name}
                </h3>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {selectedFile.webViewLink && (
                    <a
                      href={selectedFile.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim hover:text-ink transition-colors"
                    >
                      <span>Open in Drive</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim">
                    {selectedFile.shared ? 'Link Sharing Active' : 'Private Access'}
                  </span>
                </div>
              </div>

              {/* Attach to Portfolio Film */}
              <div className="space-y-2.5 pb-4 border-b border-ink-faint">
                <label
                  htmlFor="drive-attach-film"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block"
                >
                  Attach to Portfolio Film
                </label>
                {films.length === 0 ? (
                  <p className="font-mono text-xs text-ink-dim">
                    Add or import films in the Films tab first to attach Drive scripts/storyboards.
                  </p>
                ) : (
                  <>
                    <select
                      id="drive-attach-film"
                      value={targetFilmId}
                      onChange={(e) => setTargetFilmId(e.target.value)}
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                    >
                      {films.map((f) => (
                        <option key={f.id} value={f.id} className="bg-[#151518] text-ink">
                          {f.title} ({f.year})
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={attachingField !== null}
                        onClick={() => void handleAttach('scriptpdfurl')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Link2 size={12} aria-hidden="true" />
                        <span>
                          {attachingField === 'scriptpdfurl' ? 'Saving...' : 'Set as Script'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={attachingField !== null}
                        onClick={() => void handleAttach('storyboardpdfurl')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Link2 size={12} aria-hidden="true" />
                        <span>
                          {attachingField === 'storyboardpdfurl'
                            ? 'Saving...'
                            : 'Set as Storyboard'}
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Google Doc Manuscript Text Preview */}
              {selectedFile.mimeType === 'application/vnd.google-apps.document' && (
                <div className="space-y-2 pb-4 border-b border-ink-faint">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
                      Script Text Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => void handlePreviewGoogleDoc(selectedFile)}
                      disabled={loadingPreview}
                      className="font-mono text-[0.65rem] uppercase tracking-[0.1em] text-accent hover:text-ink cursor-pointer"
                    >
                      {loadingPreview ? 'Reading...' : docPreviewText ? 'Reload Text' : 'Load Text'}
                    </button>
                  </div>
                  {docPreviewText !== null && (
                    <pre className="bg-[#0c0c0e] border border-ink-faint p-3 font-mono text-[0.7rem] text-ink/85 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                      {docPreviewText}
                    </pre>
                  )}
                </div>
              )}

              {/* Mutating / Destructive Actions (All require explicit confirmation) */}
              <div className="space-y-3">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block">
                  File Operations
                </span>

                {showRenameInput && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="flex-1 bg-[#0c0c0e] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                    />
                    <button
                      type="button"
                      disabled={!renameDraft.trim() || renameDraft.trim() === selectedFile.name}
                      onClick={() =>
                        setConfirmAction({
                          type: 'rename',
                          file: selectedFile,
                          nextName: renameDraft.trim(),
                        })
                      }
                      className="min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      Review Rename
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(selectedFile.name);
                      setShowRenameInput((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Pencil size={12} aria-hidden="true" />
                    <span>Rename</span>
                  </button>

                  {!selectedFile.shared && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({ type: 'share', file: selectedFile })
                      }
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Globe size={12} aria-hidden="true" />
                      <span>Enable View Link</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmAction({ type: 'trash', file: selectedFile })}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>Move to Trash</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmAction({ type: 'delete', file: selectedFile })}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-accent/40 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>Delete Permanently</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Mutating / Destructive Drive Actions */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e]/90 backdrop-blur-sm p-4"
        >
          <div className="bg-[#151518] border border-ink-faint w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block mb-1">
                  Confirm Google Drive Action
                </span>
                <h3 id="drive-confirm-title" className="font-display text-lg uppercase text-ink">
                  {confirmAction.type === 'rename' && 'Rename Drive File?'}
                  {confirmAction.type === 'share' && 'Enable Public View Link?'}
                  {confirmAction.type === 'trash' && 'Move File to Trash?'}
                  {confirmAction.type === 'delete' && 'Permanently Delete File?'}
                </h3>
              </div>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setConfirmAction(null)}
                className="text-ink-dim hover:text-ink p-1 cursor-pointer"
                aria-label="Cancel action"
              >
                <X size={16} />
              </button>
            </div>

            <div className="text-sm text-ink-dim leading-relaxed space-y-2">
              {confirmAction.type === 'rename' && (
                <p>
                  Rename <span className="text-ink">&ldquo;{confirmAction.file.name}&rdquo;</span> to{' '}
                  <span className="text-ink">&ldquo;{confirmAction.nextName}&rdquo;</span> in your Google Drive?
                </p>
              )}
              {confirmAction.type === 'share' && (
                <p>
                  Grant read-only link sharing (<span className="text-ink">Anyone with the link can view</span>) on{' '}
                  <span className="text-ink">&ldquo;{confirmAction.file.name}&rdquo;</span> so visitors can preview it in the film viewer?
                </p>
              )}
              {confirmAction.type === 'trash' && (
                <p>
                  Move <span className="text-ink">&ldquo;{confirmAction.file.name}&rdquo;</span> to Google Drive Trash? Any portfolio links pointing to this file will stop loading previews until restored.
                </p>
              )}
              {confirmAction.type === 'delete' && (
                <p className="text-ink">
                  Permanently delete &ldquo;{confirmAction.file.name}&rdquo; from Google Drive? This bypasses Trash and cannot be undone.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-ink-faint">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setConfirmAction(null)}
                className="min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void handleExecuteConfirmedAction()}
                className={`min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  confirmAction.type === 'delete' || confirmAction.type === 'trash'
                    ? 'bg-accent text-ink hover:opacity-90'
                    : 'bg-ink text-bg hover:bg-accent hover:text-ink'
                }`}
              >
                {executingAction ? 'Applying...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
