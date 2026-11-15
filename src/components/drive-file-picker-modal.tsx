import { useCallback, useEffect, useState } from 'react';
import { FileText, Folder, Search, X } from 'lucide-react';
import {
  buildDrivePreviewUrl,
  DriveAuthExpiredError,
  DriveFile,
  formatDriveMimeLabel,
  listDriveFiles,
} from '../services/googleDriveService';
import GoogleSignInButton from './google-signin-button';

interface DriveFilePickerModalProps {
  isOpen: boolean;
  targetLabel: string;
  driveConnected: boolean;
  connectingDrive: boolean;
  onConnectDrive: () => Promise<void>;
  onDriveSessionExpired: () => void;
  onSelectUrl: (url: string) => void;
  onClose: () => void;
}

export default function DriveFilePickerModal({
  isOpen,
  targetLabel,
  driveConnected,
  connectingDrive,
  onConnectDrive,
  onDriveSessionExpired,
  onSelectUrl,
  onClose,
}: DriveFilePickerModalProps) {
  const [search, setSearch] = useState('');
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [folderId, setFolderId] = useState<string>('root');

  const loadFiles = useCallback(async () => {
    if (!isOpen || !driveConnected) return;
    setLoading(true);
    setError('');
    try {
      const list = await listDriveFiles({
        folderId: search.trim() ? undefined : folderId,
        searchQuery: search,
        category: 'all',
        pageSize: 30,
      });
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveSessionExpired();
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load Drive files.');
      }
    } finally {
      setLoading(false);
    }
  }, [isOpen, driveConnected, folderId, search, onDriveSessionExpired]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Select ${targetLabel} from Google Drive`}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0c0c0e]/90 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#151518] border border-ink-faint w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-ink-faint flex items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-accent block">
              Google Drive Picker
            </span>
            <h3 className="font-display text-lg uppercase text-ink">
              Select {targetLabel}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-dim hover:text-ink p-1.5 cursor-pointer"
            aria-label="Close picker"
          >
            <X size={16} />
          </button>
        </div>

        {!driveConnected ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-ink-dim leading-relaxed">
              Sign in with Google to browse your Google Drive scripts, storyboards, and PDFs directly from this film editor.
            </p>
            <GoogleSignInButton
              onClick={() => void onConnectDrive()}
              disabled={connectingDrive}
              label={connectingDrive ? 'Connecting Google Drive...' : 'Sign in with Google'}
            />
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-ink-faint flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  size={13}
                  className="text-ink-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Drive by filename..."
                  className="w-full bg-[#0c0c0e] border border-ink-faint pl-8 pr-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                />
              </div>
              {folderId !== 'root' && (
                <button
                  type="button"
                  onClick={() => setFolderId('root')}
                  className="min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer whitespace-nowrap"
                >
                  Root Folder
                </button>
              )}
            </div>

            {error && (
              <p className="px-4 py-2 font-mono text-xs text-accent border-b border-ink-faint">
                {error}
              </p>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-ink-faint/70">
              {loading ? (
                <div className="p-6 font-mono text-xs text-ink-dim">
                  Loading Google Drive files...
                </div>
              ) : files.length === 0 ? (
                <div className="p-6 font-mono text-xs text-ink-dim">
                  No matching files found in Google Drive.
                </div>
              ) : (
                files.map((file) => {
                  const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                  return (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => {
                        if (isFolder) {
                          setFolderId(file.id);
                          setSearch('');
                          return;
                        }
                        onSelectUrl(buildDrivePreviewUrl(file));
                        onClose();
                      }}
                      className="w-full px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#1c1c21] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isFolder ? (
                          <Folder size={15} className="text-accent shrink-0" aria-hidden="true" />
                        ) : (
                          <FileText size={15} className="text-ink-dim shrink-0" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <span className="block text-sm text-ink truncate">{file.name}</span>
                          <span className="block font-mono text-[0.62rem] text-ink-dim">
                            {formatDriveMimeLabel(file.mimeType)}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-ink-dim shrink-0">
                        {isFolder ? 'Open' : 'Select'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
