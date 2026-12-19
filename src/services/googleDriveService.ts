import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  shared?: boolean;
  trashed?: boolean;
  parents?: string[];
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export interface DriveActivityEntry {
  timestamp: string;
  actionType: string;
  targetTitle: string;
  targetName: string;
}

export type DriveFileCategory = 'all' | 'scripts' | 'pdfs' | 'folders' | 'media' | 'images';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_ACTIVITY_API = 'https://driveactivity.googleapis.com/v2/activity:query';

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export function setCachedDriveAccessToken(token: string | null): void {
  cachedDriveAccessToken = token;
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearCachedDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export function initDriveAuthListener(
  onStatusChange?: (hasToken: boolean, user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      onStatusChange?.(false, null);
      return;
    }

    if (cachedDriveAccessToken) {
      onStatusChange?.(true, user);
    } else if (!isSigningIn) {
      cachedDriveAccessToken = null;
      onStatusChange?.(false, user);
    }
  });
}

export async function connectGoogleDriveWithPopup(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not returned. Please grant Drive permissions.');
    }
    cachedDriveAccessToken = credential.accessToken;
    return {
      user: result.user,
      accessToken: cachedDriveAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

async function driveFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!cachedDriveAccessToken) {
    throw new DriveAuthExpiredError('Google Drive is not connected yet.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${cachedDriveAccessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    cachedDriveAccessToken = null;
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let message = `Google Drive request failed (${response.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function listDriveFiles(options: {
  folderId?: string;
  searchQuery?: string;
  category?: DriveFileCategory;
  pageSize?: number;
} = {}): Promise<DriveFile[]> {
  const { folderId, searchQuery = '', category = 'all', pageSize = 40 } = options;

  const clauses: string[] = ['trashed = false'];

  if (folderId && !searchQuery.trim()) {
    clauses.push(`'${folderId.replace(/'/g, "\\'")}' in parents`);
  }

  const trimmedSearch = searchQuery.trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  }

  if (category === 'folders') {
    clauses.push("mimeType = 'application/vnd.google-apps.folder'");
  } else if (category === 'scripts') {
    clauses.push(
      "(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/pdf' or mimeType = 'text/plain')"
    );
  } else if (category === 'pdfs') {
    clauses.push("mimeType = 'application/pdf'");
  } else if (category === 'media') {
    clauses.push(
      "(mimeType contains 'video/' or mimeType contains 'image/')"
    );
  } else if (category === 'images') {
    clauses.push(
      "(mimeType contains 'image/' or mimeType = 'application/vnd.google-apps.folder')"
    );
  }

  const params = new URLSearchParams({
    pageSize: String(pageSize),
    q: clauses.join(' and '),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink,shared,trashed,parents,owners(displayName,emailAddress))',
  });

  const data = await driveFetch<{ files?: DriveFile[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`
  );
  return data.files || [];
}

export async function createDriveFolder(
  name: string,
  parentFolderId?: string
): Promise<DriveFile> {
  const metadata: Record<string, unknown> = {
    name: name.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentFolderId && parentFolderId !== 'root') {
    metadata.parents = [parentFolderId];
  }

  return driveFetch<DriveFile>(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink,shared,parents`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
}

export async function uploadDriveFile(
  file: File,
  parentFolderId?: string
): Promise<DriveFile> {
  if (!cachedDriveAccessToken) {
    throw new DriveAuthExpiredError('Google Drive is not connected yet.');
  }

  const metadata: Record<string, unknown> = {
    name: file.name,
  };
  if (parentFolderId && parentFolderId !== 'root') {
    metadata.parents = [parentFolderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', file);

  const response = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,shared,parents`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cachedDriveAccessToken}`,
      },
      body: form,
    }
  );

  if (response.status === 401) {
    cachedDriveAccessToken = null;
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(errText || `Failed to upload file (${response.status}).`);
  }

  return (await response.json()) as DriveFile;
}

export async function renameDriveFile(
  fileId: string,
  newName: string
): Promise<DriveFile> {
  return driveFetch<DriveFile>(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,webViewLink,shared`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
}

export async function trashDriveFile(fileId: string): Promise<DriveFile> {
  return driveFetch<DriveFile>(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export async function deleteDriveFilePermanently(fileId: string): Promise<void> {
  await driveFetch<void>(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

export async function enableDrivePublicViewerLink(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
  });
}

export async function exportGoogleDocPlainText(fileId: string): Promise<string> {
  if (!cachedDriveAccessToken) {
    throw new DriveAuthExpiredError('Google Drive is not connected yet.');
  }

  const response = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`,
    {
      headers: {
        Authorization: `Bearer ${cachedDriveAccessToken}`,
      },
    }
  );

  if (response.status === 401) {
    cachedDriveAccessToken = null;
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    throw new Error(`Could not export document preview (${response.status}).`);
  }

  return response.text();
}

export async function queryRecentDriveActivity(pageSize = 12): Promise<DriveActivityEntry[]> {
  const payload = await driveFetch<{
    activities?: Array<{
      timestamp?: string;
      timeRange?: { endTime?: string };
      primaryActionDetail?: Record<string, unknown>;
      targets?: Array<{
        driveItem?: {
          name?: string;
          title?: string;
        };
      }>;
    }>;
  }>(DRIVE_ACTIVITY_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageSize }),
  });

  const activities = payload.activities || [];
  return activities.map((act) => {
    const detailKeys = Object.keys(act.primaryActionDetail || {});
    const actionKey = detailKeys[0] || 'edit';
    const actionLabelMap: Record<string, string> = {
      create: 'Created',
      edit: 'Edited',
      move: 'Moved',
      rename: 'Renamed',
      delete: 'Deleted',
      restore: 'Restored',
      permissionChange: 'Sharing Updated',
      comment: 'Commented',
    };
    const targetItem = act.targets?.[0]?.driveItem;
    return {
      timestamp: act.timestamp || act.timeRange?.endTime || '',
      actionType: actionLabelMap[actionKey] || actionKey,
      targetTitle: targetItem?.title || 'Untitled Drive Item',
      targetName: targetItem?.name || '',
    };
  });
}

export function buildDrivePreviewUrl(file: DriveFile): string {
  if (file.mimeType === 'application/vnd.google-apps.document') {
    return `https://docs.google.com/document/d/${file.id}/edit?usp=sharing`;
  }
  return `https://drive.google.com/file/d/${file.id}/view?usp=sharing`;
}

export function buildDriveImageUrl(file: DriveFile): string {
  return `https://drive.google.com/thumbnail?id=${file.id}&sz=w1920`;
}

export function formatDriveMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('video/')) return 'Video';
  if (mimeType.startsWith('image/')) return 'Image';
  if (mimeType.startsWith('text/')) return 'Text';
  return 'File';
}

export function formatFileSize(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
