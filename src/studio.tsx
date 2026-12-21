import { useState, useEffect, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  ADMIN_EMAIL,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { projects as baselineProjects, project, projectCredit } from './data/projects';
import {
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Mail,
  Download,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Film,
  MessageSquare,
  Users,
  X,
  ExternalLink,
  Check,
  ArrowUp,
  ArrowDown,
  HardDrive,
  ClipboardList,
  Camera,
  Award,
  Clapperboard,
  Lock,
} from 'lucide-react';
import StudioAnalyticsCard from './components/studio-analytics-card';
import { fetchAllFilmMetrics, type FilmMetricsRecord } from './utils/film-metrics';
import GoogleSignInButton from './components/google-signin-button';
import StudioDriveVault from './components/studio-drive-vault';
import StudioFormsHub from './components/studio-forms-hub';
import StudioBtsManager from './components/studio-bts-manager';
import StudioFestivalsManager from './components/studio-festivals-manager';
import StudioSlateManager from './components/studio-slate-manager';
import StudioScreenersManager from './components/studio-screeners-manager';
import { SLATE_STAGES } from './components/upcoming-slate';
import DriveFilePickerModal from './components/drive-file-picker-modal';
import { BreakableTitle } from './components/breakable-title';
import {
  clearCachedDriveAccessToken,
  connectGoogleDriveWithPopup,
  getCachedDriveAccessToken,
  initDriveAuthListener,
} from './services/googleDriveService';

interface ContactRecord {
  id: string;
  name: string;
  email: string;
  category?: string;
  message: string;
  isRead: boolean;
  createdAt?: Timestamp | null;
}

interface SubscriberRecord {
  id: string;
  email: string;
  source: string;
  createdAt?: Timestamp | null;
}

interface FilmDraft {
  id?: string;
  isNew: boolean;
  title: string;
  year: number;
  dateAdded: string;
  duration: string;
  aspectRatio: string;
  filmFormat: string;
  youtubeInput: string;
  description: string;
  directorNote: string;
  scriptpdfurl: string;
  storyboardpdfurl: string;
  commentaryAudioUrl: string;
  substackurl: string;
  selectionsText: string;
  credits: projectCredit[];
  featured: boolean;
  published: boolean;
  isDirectorsCut: boolean;
  source: 'manual' | 'youtube-sync';
  createdAt?: Timestamp;
}

function extractYouTubeId(input: string): string {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{6,20}$/.test(trimmed)) return trimmed;
  const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{6,20})/);
  if (watchMatch) return watchMatch[1];
  const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{6,20})/);
  if (shortMatch) return shortMatch[1];
  const embedMatch = trimmed.match(/\/embed\/([a-zA-Z0-9_-]{6,20})/);
  if (embedMatch) return embedMatch[1];
  const shortsMatch = trimmed.match(/\/shorts\/([a-zA-Z0-9_-]{6,20})/);
  if (shortsMatch) return shortsMatch[1];
  return trimmed;
}

function makeSafeDocId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || `film-${Date.now()}`
  );
}

function clampYear(value: number): number {
  const intYear = Math.trunc(Number(value));
  if (!Number.isFinite(intYear)) return new Date().getFullYear();
  return Math.min(2100, Math.max(1990, intYear));
}

function normalizeDateAdded(value: string): string {
  const trimmed = value.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return new Date().toISOString().slice(0, 10);
}

function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

type StudioTab =
  | 'films'
  | 'slate'
  | 'screeners'
  | 'festivals'
  | 'bts'
  | 'drive'
  | 'forms'
  | 'messages'
  | 'subscribers';
type MessageFilter = 'all' | 'unread';

export default function Studio() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [activeTab, setActiveTab] = useState<StudioTab>('films');
  const [messageFilter, setMessageFilter] = useState<MessageFilter>('all');
  const [festivalNewNonce, setFestivalNewNonce] = useState(0);
  const [btsNewNonce, setBtsNewNonce] = useState(0);
  const [slateNewNonce, setSlateNewNonce] = useState(0);
  const [screenerNewNonce, setScreenerNewNonce] = useState(0);

  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getCachedDriveAccessToken())
  );
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState('');
  const [drivePickerTarget, setDrivePickerTarget] = useState<
    'scriptpdfurl' | 'storyboardpdfurl' | null
  >(null);

  const [films, setFilms] = useState<Array<project & { id: string; createdAt?: Timestamp }>>([]);
  const [messages, setMessages] = useState<ContactRecord[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [festivalPinsCount, setFestivalPinsCount] = useState(0);
  const [festivalAwardsCount, setFestivalAwardsCount] = useState(0);
  const [btsPhotosCount, setBtsPhotosCount] = useState(0);
  const [slateCount, setSlateCount] = useState(0);
  const [screenersCount, setScreenersCount] = useState(0);
  const [filmMetrics, setFilmMetrics] = useState<FilmMetricsRecord[]>([]);

  const [channelHandle, setChannelHandle] = useState('@HussainwithaCyber-shot');
  const [syncing, setSyncing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [savingFilm, setSavingFilm] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [statusNote, setStatusNote] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [modalError, setModalError] = useState('');
  const [editingFilm, setEditingFilm] = useState<FilmDraft | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    const unsubDrive = initDriveAuthListener((hasToken) => {
      setDriveConnected(hasToken);
    });
    return () => {
      unsub();
      unsubDrive();
    };
  }, []);

  const isAuthorizedAdmin = Boolean(
    user && user.email === ADMIN_EMAIL && user.emailVerified
  );

  useEffect(() => {
    if (!isAuthorizedAdmin) return;

    const unsubFilms = onSnapshot(
      collection(db, 'projects'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as project & { createdAt?: Timestamp }),
        }));
        list.sort((a, b) => b.year - a.year || b.dateAdded.localeCompare(a.dateAdded));
        setFilms(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    const unsubMessages = onSnapshot(
      query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc')),
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ContactRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contactMessages')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'newsletterSubscribers'), orderBy('createdAt', 'desc')),
      (snap) => {
        setSubscribers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SubscriberRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'newsletterSubscribers')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'studioSettings', 'youtube'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { youtubeChannelHandle?: string };
          if (data.youtubeChannelHandle) {
            setChannelHandle(data.youtubeChannelHandle);
          }
        }
      },
      () => undefined
    );

    const unsubFestivals = onSnapshot(
      query(
        collection(db, 'festivalScreenings'),
        where('category', 'in', ['award', 'selection', 'screening']),
        limit(100)
      ),
      (snap) => {
        setFestivalPinsCount(snap.size);
        setFestivalAwardsCount(
          snap.docs.filter((d) => d.data().category === 'award').length
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'festivalScreenings')
    );

    const unsubBts = onSnapshot(
      query(collection(db, 'btsPhotos'), where('year', '>=', 1990), limit(60)),
      (snap) => {
        setBtsPhotosCount(snap.size);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'btsPhotos')
    );

    const unsubSlate = onSnapshot(
      query(
        collection(db, 'upcomingSlate'),
        where(
          'stage',
          'in',
          SLATE_STAGES.map((s) => s.value)
        ),
        limit(30)
      ),
      (snap) => {
        setSlateCount(snap.size);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'upcomingSlate')
    );

    const unsubScreeners = onSnapshot(
      query(collection(db, 'screeners'), limit(60)),
      (snap) => {
        setScreenersCount(snap.size);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'screeners')
    );

    let cancelledMetrics = false;
    void fetchAllFilmMetrics().then((items) => {
      if (!cancelledMetrics) {
        setFilmMetrics(items);
      }
    });

    return () => {
      cancelledMetrics = true;
      unsubFilms();
      unsubMessages();
      unsubSubs();
      unsubSettings();
      unsubFestivals();
      unsubBts();
      unsubSlate();
      unsubScreeners();
    };
  }, [isAuthorizedAdmin]);

  useEffect(() => {
    if (!editingFilm && !confirmDeleteId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingFilm) {
          e.preventDefault();
          e.stopPropagation();
          setEditingFilm(null);
          setModalError('');
        } else if (confirmDeleteId) {
          e.preventDefault();
          setConfirmDeleteId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingFilm, confirmDeleteId]);

  const handleSignIn = async () => {
    setAuthError('');
    setDriveAuthError('');
    try {
      await connectGoogleDriveWithPopup();
      setDriveConnected(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
    }
  };

  const handleConnectDrive = async () => {
    setConnectingDrive(true);
    setDriveAuthError('');
    try {
      await connectGoogleDriveWithPopup();
      setDriveConnected(true);
    } catch (err) {
      setDriveAuthError(
        err instanceof Error ? err.message : 'Unable to connect Google Drive.'
      );
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleAttachDriveFileToFilm = async (
    filmId: string,
    field: 'scriptpdfurl' | 'storyboardpdfurl',
    url: string,
    fileName: string
  ) => {
    try {
      await updateDoc(doc(db, 'projects', filmId), {
        [field]: url.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      setStatusNote({
        type: 'success',
        text: `Linked "${fileName}" as ${field === 'scriptpdfurl' ? 'Script' : 'Storyboard'} in Firestore.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projects/${filmId}`);
    }
  };

  const handleSeedBaseline = async () => {
    setSeeding(true);
    setStatusNote(null);
    try {
      const existingIds = new Set(films.map((f) => f.youtubevideoid));
      let addedCount = 0;

      for (const item of baselineProjects) {
        if (existingIds.has(item.youtubevideoid)) continue;
        const docId = makeSafeDocId(item.id || item.title);
        try {
          await setDoc(doc(db, 'projects', docId), {
            title: item.title.slice(0, 200),
            year: clampYear(item.year),
            dateAdded: normalizeDateAdded(item.dateAdded),
            duration: (item.duration || '10 min').slice(0, 40),
            aspectRatio: (item.aspectRatio || '16:9').slice(0, 40),
            filmFormat: (item.filmFormat || 'Digital').slice(0, 80),
            featured: Boolean(item.featured),
            published: true,
            isDirectorsCut: Boolean(item.isDirectorsCut),
            description: item.description.slice(0, 2000),
            directorNote: (item.directorNote || '').slice(0, 2000),
            credits: (item.credits || []).slice(0, 10).map((c) => ({
              role: c.role.slice(0, 80),
              name: c.name.slice(0, 120),
            })),
            selections: (item.selections || []).slice(0, 10).map((s) => s.slice(0, 120)),
            scriptpdfurl: (item.scriptpdfurl || '').slice(0, 500),
            storyboardpdfurl: (item.storyboardpdfurl || '').slice(0, 500),
            commentaryAudioUrl: (item.commentaryAudioUrl || '').slice(0, 500),
            substackurl: (item.substackurl || '').slice(0, 500),
            youtubevideoid: item.youtubevideoid,
            source: 'manual',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          addedCount += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `projects/${docId}`);
        }
      }

      setStatusNote({
        type: 'success',
        text:
          addedCount > 0
            ? `Imported ${addedCount} baseline film(s) into Firestore.`
            : 'All baseline films are already synced in Firestore.',
      });
    } catch {
      setStatusNote({ type: 'error', text: 'Failed to import baseline films.' });
    } finally {
      setSeeding(false);
    }
  };

  const handleSyncYouTube = async () => {
    setSyncing(true);
    setStatusNote(null);
    try {
      const cleanHandle = channelHandle.trim().slice(0, 120);
      const res = await fetch(
        `/api/youtube-feed?handle=${encodeURIComponent(cleanHandle)}&refresh=1`
      );
      const data = (await res.json()) as {
        ok?: boolean;
        channelId?: string;
        error?: string;
        videos?: Array<{
          videoId: string;
          title: string;
          year: number;
          dateAdded: string;
          description: string;
        }>;
      };

      if (!res.ok || !data.ok || !data.videos) {
        setStatusNote({
          type: 'error',
          text: data.error || 'Could not fetch YouTube channel feed.',
        });
        return;
      }

      try {
        await setDoc(doc(db, 'studioSettings', 'youtube'), {
          youtubeChannelHandle: cleanHandle,
          youtubeChannelId: (data.channelId || '').slice(0, 64),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'studioSettings/youtube');
      }

      const existingVideoIds = new Set(films.map((f) => f.youtubevideoid));
      let imported = 0;

      for (const video of data.videos) {
        if (existingVideoIds.has(video.videoId)) continue;
        if (!/^[a-zA-Z0-9_-]{6,20}$/.test(video.videoId)) continue;
        const docId = makeSafeDocId(`yt-${video.videoId}`);
        try {
          await setDoc(doc(db, 'projects', docId), {
            title: (video.title || 'Untitled Short Film').slice(0, 200),
            year: clampYear(video.year),
            dateAdded: normalizeDateAdded(video.dateAdded),
            duration: 'Short Film',
            aspectRatio: '16:9',
            filmFormat: 'Digital',
            featured: false,
            published: true,
            isDirectorsCut: false,
            description: (video.description || 'Published on YouTube.').slice(0, 2000),
            directorNote: '',
            credits: [{ role: 'Director', name: 'Hussain Ahmad' }],
            selections: [],
            scriptpdfurl: '',
            storyboardpdfurl: '',
            commentaryAudioUrl: '',
            substackurl: 'https://substack.com/@hussainwithacybershot',
            youtubevideoid: video.videoId,
            source: 'youtube-sync',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          imported += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `projects/${docId}`);
        }
      }

      setStatusNote({
        type: 'success',
        text:
          imported > 0
            ? `Synced ${imported} new video(s) from YouTube to Firestore.`
            : 'Channel is up to date. No new videos to import.',
      });
    } catch {
      setStatusNote({ type: 'error', text: 'Failed to sync YouTube channel.' });
    } finally {
      setSyncing(false);
    }
  };

  const openNewFilmModal = () => {
    setModalError('');
    setEditingFilm({
      isNew: true,
      title: '',
      year: new Date().getFullYear(),
      dateAdded: new Date().toISOString().slice(0, 10),
      duration: '08 min',
      aspectRatio: '16:9',
      filmFormat: 'Digital 4K',
      youtubeInput: '',
      description: '',
      directorNote: '',
      scriptpdfurl: '',
      storyboardpdfurl: '',
      commentaryAudioUrl: '',
      substackurl: 'https://substack.com/@hussainwithacybershot',
      selectionsText: '',
      credits: [{ role: 'Writer & Director', name: 'Hussain Ahmad' }],
      featured: false,
      published: true,
      isDirectorsCut: false,
      source: 'manual',
    });
  };

  const openEditFilmModal = (film: project & { id: string; createdAt?: Timestamp }) => {
    setModalError('');
    setEditingFilm({
      id: film.id,
      isNew: false,
      title: film.title,
      year: film.year,
      dateAdded: normalizeDateAdded(film.dateAdded),
      duration: film.duration || '',
      aspectRatio: film.aspectRatio || '',
      filmFormat: film.filmFormat || '',
      youtubeInput: film.youtubevideoid,
      description: film.description,
      directorNote: film.directorNote || '',
      scriptpdfurl: film.scriptpdfurl || '',
      storyboardpdfurl: film.storyboardpdfurl || '',
      commentaryAudioUrl: film.commentaryAudioUrl || '',
      substackurl: film.substackurl || '',
      selectionsText: (film.selections || []).join(', '),
      credits:
        film.credits && film.credits.length > 0
          ? film.credits.map((c) => ({ role: c.role, name: c.name }))
          : [{ role: 'Writer & Director', name: 'Hussain Ahmad' }],
      featured: Boolean(film.featured),
      published: film.published !== false,
      isDirectorsCut: Boolean(film.isDirectorsCut),
      source: film.source || 'manual',
      createdAt: film.createdAt,
    });
  };

  const handleSaveFilm = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFilm) return;
    setModalError('');
    setStatusNote(null);

    const trimmedTitle = editingFilm.title.trim();
    if (!trimmedTitle || trimmedTitle.length > 200) {
      setModalError('Title is required and must be 200 characters or fewer.');
      return;
    }

    const parsedYear = Number(editingFilm.year);
    if (!Number.isInteger(parsedYear) || parsedYear < 1990 || parsedYear > 2100) {
      setModalError('Release year must be a whole number between 1990 and 2100.');
      return;
    }

    const cleanDate = editingFilm.dateAdded.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setModalError('Date added must use YYYY-MM-DD format.');
      return;
    }

    const cleanDuration = (editingFilm.duration.trim() || 'Short Film').slice(0, 40);
    const cleanAspectRatio = editingFilm.aspectRatio.trim().slice(0, 40);
    const cleanFilmFormat = editingFilm.filmFormat.trim().slice(0, 80);

    const youtubeVideoId = extractYouTubeId(editingFilm.youtubeInput);
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(youtubeVideoId)) {
      setModalError('Enter a valid YouTube video URL or 6–20 character video ID.');
      return;
    }

    const trimmedDescription = editingFilm.description.trim();
    if (trimmedDescription.length > 2000) {
      setModalError('Synopsis must be 2000 characters or fewer.');
      return;
    }

    const trimmedDirectorNote = editingFilm.directorNote.trim();
    if (trimmedDirectorNote.length > 2000) {
      setModalError("Director's note must be 2000 characters or fewer.");
      return;
    }

    const scriptUrl = editingFilm.scriptpdfurl.trim();
    const storyboardUrl = editingFilm.storyboardpdfurl.trim();
    const commentaryUrl = editingFilm.commentaryAudioUrl.trim();
    const substackUrl = editingFilm.substackurl.trim();

    if (
      scriptUrl.length > 500 ||
      storyboardUrl.length > 500 ||
      commentaryUrl.length > 500 ||
      substackUrl.length > 500
    ) {
      setModalError('Each link URL must be 500 characters or fewer.');
      return;
    }

    const hasIncompleteCredit = editingFilm.credits.some((c) => {
      const hasRole = c.role.trim().length > 0;
      const hasName = c.name.trim().length > 0;
      return hasRole !== hasName;
    });
    if (hasIncompleteCredit) {
      setModalError('Complete both Role and Name for every film credit row, or remove unfinished rows.');
      return;
    }

    const cleanedCredits = editingFilm.credits
      .map((c) => ({
        role: c.role.trim().slice(0, 80),
        name: c.name.trim().slice(0, 120),
      }))
      .filter((c) => c.role.length > 0 && c.name.length > 0)
      .slice(0, 10);

    const cleanedSelections = editingFilm.selectionsText
      .split(',')
      .map((item) => item.trim().slice(0, 120))
      .filter((item) => item.length > 0)
      .slice(0, 10);

    const payload = {
      title: trimmedTitle,
      year: parsedYear,
      dateAdded: cleanDate,
      duration: cleanDuration,
      aspectRatio: cleanAspectRatio,
      filmFormat: cleanFilmFormat,
      featured: editingFilm.featured,
      published: editingFilm.published,
      isDirectorsCut: editingFilm.isDirectorsCut,
      description: trimmedDescription,
      directorNote: trimmedDirectorNote,
      credits: cleanedCredits,
      selections: cleanedSelections,
      scriptpdfurl: scriptUrl,
      storyboardpdfurl: storyboardUrl,
      commentaryAudioUrl: commentaryUrl,
      substackurl: substackUrl,
      youtubevideoid: youtubeVideoId,
      source: editingFilm.source,
    };

    setSavingFilm(true);
    try {
      if (editingFilm.isNew) {
        const docId = makeSafeDocId(`${payload.title}-${youtubeVideoId}`);
        try {
          await setDoc(doc(db, 'projects', docId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `projects/${docId}`);
        }
        setStatusNote({ type: 'success', text: `Added "${payload.title}" to Firestore.` });
      } else if (editingFilm.id) {
        try {
          await updateDoc(doc(db, 'projects', editingFilm.id), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `projects/${editingFilm.id}`);
        }
        setStatusNote({ type: 'success', text: `Updated "${payload.title}".` });
      }
      setEditingFilm(null);
      setModalError('');
    } catch {
      setModalError('Could not save film changes to Firestore. Check your connection or permissions.');
    } finally {
      setSavingFilm(false);
    }
  };

  const handleDeleteFilm = async (filmId: string, title: string) => {
    try {
      await deleteDoc(doc(db, 'projects', filmId));
      setConfirmDeleteId(null);
      setStatusNote({ type: 'success', text: `Removed "${title}".` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${filmId}`);
    }
  };

  const handleToggleMessageRead = async (msg: ContactRecord) => {
    try {
      await updateDoc(doc(db, 'contactMessages', msg.id), {
        isRead: !msg.isRead,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contactMessages/${msg.id}`);
    }
  };

  const handleMarkAllMessagesRead = async () => {
    const unread = messages.filter((m) => !m.isRead);
    if (unread.length === 0) return;
    setMarkingAllRead(true);
    try {
      for (const msg of unread) {
        try {
          await updateDoc(doc(db, 'contactMessages', msg.id), { isRead: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `contactMessages/${msg.id}`);
        }
      }
      setStatusNote({
        type: 'success',
        text: `Marked ${unread.length} contact message(s) as read.`,
      });
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await deleteDoc(doc(db, 'contactMessages', msgId));
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `contactMessages/${msgId}`);
    }
  };

  const handleDeleteSubscriber = async (subId: string) => {
    try {
      await deleteDoc(doc(db, 'newsletterSubscribers', subId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `newsletterSubscribers/${subId}`);
    }
  };

  const uniqueSubscribers = Array.from(
    new Map(subscribers.map((s) => [s.email.toLowerCase(), s])).values()
  );

  const exportSubscribersCsv = () => {
    const rows = ['email,source,subscribed_at'];
    for (const sub of uniqueSubscribers) {
      rows.push(`"${sub.email}","${sub.source}","${formatTimestamp(sub.createdAt)}"`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dispatch-subscribers.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const unreadCount = messages.filter((m) => !m.isRead).length;
  const visibleMessages =
    messageFilter === 'unread' ? messages.filter((m) => !m.isRead) : messages;

  return (
    <>
      <Helmet>
        <title>Hussain Ahmad | Studio Dashboard</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="py-12 md:py-16 max-w-6xl min-h-[calc(100vh-120px)]">
        <header className="pb-8 border-b border-ink-faint flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3">
              Authenticated Workspace
            </span>
            <h1 className="font-display text-[clamp(2rem,4vw,3.25rem)] leading-[0.95] tracking-[-0.04em] uppercase">
              Studio Dashboard
            </h1>
          </div>

          {user && (
            <div className="flex items-center gap-4">
              <span className="font-mono text-xs text-ink-dim truncate max-w-[240px]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => {
                  clearCachedDriveAccessToken();
                  setDriveConnected(false);
                  void signOut(auth);
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut size={13} aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </header>

        {!authReady ? (
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim py-12">
            Checking authentication session...
          </p>
        ) : !user ? (
          <div className="max-w-lg bg-[#151518] border border-ink-faint p-8 flex flex-col gap-6">
            <div>
              <h2 className="font-display text-xl uppercase mb-2">Dashboard Sign-In</h2>
              <p className="text-sm text-ink-dim leading-relaxed">
                Sign in with your verified Google account to manage portfolio films in Firestore, browse and upload scripts or storyboards in Google Drive, auto-import YouTube releases, and review contact messages.
              </p>
            </div>
            <div className="self-start">
              <GoogleSignInButton onClick={() => void handleSignIn()} />
            </div>
            {authError && (
              <p className="font-mono text-xs text-accent">{authError}</p>
            )}
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="max-w-lg bg-[#151518] border border-accent/50 p-8 flex flex-col gap-4">
            <h2 className="font-display text-xl uppercase text-accent">Access Restricted</h2>
            <p className="text-sm text-ink-dim leading-relaxed">
              Signed in as <span className="text-ink">{user.email}</span>. Studio Dashboard controls are restricted to the portfolio owner account ({ADMIN_EMAIL}).
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            <StudioAnalyticsCard
              channelHandle={channelHandle}
              films={films}
              messagesCount={messages.length}
              unreadMessagesCount={unreadCount}
              dispatchSubscribersCount={uniqueSubscribers.length}
              festivalPinsCount={festivalPinsCount}
              festivalAwardsCount={festivalAwardsCount}
              btsPhotosCount={btsPhotosCount}
              slateCount={slateCount}
              filmMetrics={filmMetrics}
              onRefreshMetrics={async () => {
                const refreshed = await fetchAllFilmMetrics();
                setFilmMetrics(refreshed);
              }}
            />

            {/* Quick-Action Jump Bar */}
            <nav
              aria-label="Studio quick actions"
              className="bg-[#121215] border border-ink-faint px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-ink-dim mr-2 whitespace-nowrap">
                  Quick Actions
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('films');
                    openNewFilmModal();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus size={12} aria-hidden="true" />
                  <span>Add Film</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('festivals');
                    setFestivalNewNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Award size={12} aria-hidden="true" />
                  <span>Festival Pin</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('bts');
                    setBtsNewNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera size={12} aria-hidden="true" />
                  <span>BTS Still</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('slate');
                    setSlateNewNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Clapperboard size={12} aria-hidden="true" />
                  <span>Slate Item</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('screeners');
                    setScreenerNewNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-accent/60 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Lock size={12} aria-hidden="true" />
                  <span>New Screener</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('drive')}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HardDrive size={12} aria-hidden="true" />
                  <span>Drive Vault</span>
                </button>
              </div>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors whitespace-nowrap"
              >
                <span>Live Site</span>
                <ExternalLink size={11} aria-hidden="true" />
              </Link>
            </nav>

            {/* Dashboard Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink-faint pb-4">
              <div className="flex flex-wrap items-center gap-2" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'films'}
                  onClick={() => setActiveTab('films')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'films'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Film size={14} aria-hidden="true" />
                  <span className="tabular-nums">Films ({films.length})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'screeners'}
                  onClick={() => setActiveTab('screeners')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'screeners'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Lock size={14} aria-hidden="true" />
                  <span className="tabular-nums">Screeners ({screenersCount})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'slate'}
                  onClick={() => setActiveTab('slate')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'slate'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Clapperboard size={14} aria-hidden="true" />
                  <span className="tabular-nums">Slate ({slateCount})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'festivals'}
                  onClick={() => setActiveTab('festivals')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'festivals'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Award size={14} aria-hidden="true" />
                  <span className="tabular-nums">Festivals ({festivalPinsCount})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'bts'}
                  onClick={() => setActiveTab('bts')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'bts'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Camera size={14} aria-hidden="true" />
                  <span className="tabular-nums">BTS Stills ({btsPhotosCount})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'drive'}
                  onClick={() => setActiveTab('drive')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'drive'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <HardDrive size={14} aria-hidden="true" />
                  <span>Google Drive</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'forms'}
                  onClick={() => setActiveTab('forms')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'forms'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <ClipboardList size={14} aria-hidden="true" />
                  <span>Google Forms</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'messages'}
                  onClick={() => setActiveTab('messages')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'messages'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  <span className="tabular-nums">
                    Contact Messages ({unreadCount} unread / {messages.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'subscribers'}
                  onClick={() => setActiveTab('subscribers')}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'subscribers'
                      ? 'bg-ink text-bg border-ink'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  <Users size={14} aria-hidden="true" />
                  <span className="tabular-nums">Subscribers ({uniqueSubscribers.length})</span>
                </button>
              </div>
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
                    <AlertCircle size={15} className="shrink-0" />
                  ) : (
                    <CheckCircle2 size={15} className="shrink-0" />
                  )}
                  <span>{statusNote.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusNote(null)}
                  className="text-ink-dim hover:text-ink p-1 cursor-pointer"
                  aria-label="Dismiss status message"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Tab 1: Film Entries & YouTube Sync */}
            {activeTab === 'films' && (
              <div className="space-y-8">
                <div className="bg-[#151518] border border-ink-faint p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="flex-1 max-w-md">
                    <label
                      htmlFor="yt-channel-handle"
                      className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2"
                    >
                      YouTube Channel Handle or ID
                    </label>
                    <input
                      id="yt-channel-handle"
                      type="text"
                      value={channelHandle}
                      onChange={(e) => setChannelHandle(e.target.value)}
                      placeholder="@HussainwithaCyber-shot"
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-4 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={openNewFilmModal}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus size={14} />
                      <span>Add Film</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncYouTube}
                      disabled={syncing}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
                      <span>{syncing ? 'Syncing...' : 'Sync YouTube Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSeedBaseline}
                      disabled={seeding}
                      className="min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {seeding ? 'Importing...' : 'Import Baseline Films'}
                    </button>
                  </div>
                </div>

                {films.length === 0 ? (
                  <div className="border border-ink-faint bg-[#151518] p-8 text-sm text-ink-dim font-mono">
                    No film entries stored in Firestore yet. Click &ldquo;Add Film&rdquo; to create an entry manually, or use &ldquo;Import Baseline Films&rdquo; / &ldquo;Sync YouTube Now&rdquo;.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {films.map((film) => {
                      const isConfirming = confirmDeleteId === `film:${film.id}`;
                      return (
                        <div
                          key={film.id}
                          className="bg-[#151518] border border-ink-faint p-5 flex flex-col md:flex-row md:items-center justify-between gap-5"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <img
                              src={`https://img.youtube.com/vi/${film.youtubevideoid}/mqdefault.jpg`}
                              alt={film.title}
                              className="hidden sm:block w-28 aspect-video object-cover border border-ink-faint shrink-0 bg-[#0c0c0e]"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim mb-1.5 tabular-nums">
                                <span className="text-accent">{film.year}</span>
                                <span>·</span>
                                <span>{film.duration || 'Short Film'}</span>
                                {film.aspectRatio && (
                                  <>
                                    <span>·</span>
                                    <span>{film.aspectRatio}</span>
                                  </>
                                )}
                                {film.filmFormat && (
                                  <>
                                    <span>·</span>
                                    <span>{film.filmFormat}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span>{film.published !== false ? 'Published' : 'Hidden'}</span>
                                {film.featured && (
                                  <>
                                    <span>·</span>
                                    <span className="text-ink">Featured</span>
                                  </>
                                )}
                                {film.isDirectorsCut && (
                                  <>
                                    <span>·</span>
                                    <span className="text-accent">Director&apos;s Cut</span>
                                  </>
                                )}
                                <span>·</span>
                                <span>
                                  {film.scriptpdfurl ? 'Script' : 'No Script'} /{' '}
                                  {film.storyboardpdfurl ? 'Storyboard' : 'No Storyboard'}
                                </span>
                                <span>·</span>
                                <span>{film.credits?.length || 0} credits</span>
                              </div>
                              <h3 className="font-display text-lg uppercase text-ink break-words [overflow-wrap:anywhere]">
                                <BreakableTitle text={film.title} />
                              </h3>
                              <p className="text-xs text-ink-dim line-clamp-2 max-w-2xl mt-1">
                                {film.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-4 mt-2 font-mono text-[0.65rem] text-ink-dim">
                                <a
                                  href={`https://www.youtube.com/watch?v=${film.youtubevideoid}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 hover:text-ink transition-colors"
                                >
                                  <span>YouTube ({film.youtubevideoid})</span>
                                  <ExternalLink size={10} />
                                </a>
                                {film.substackurl && (
                                  <a
                                    href={film.substackurl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 hover:text-ink transition-colors"
                                  >
                                    <span>Substack</span>
                                    <ExternalLink size={10} />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditFilmModal(film)}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 size={12} />
                              <span>Edit</span>
                            </button>
                            {isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteFilm(film.id, film.title)}
                                  className="min-h-[38px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] bg-accent text-ink cursor-pointer whitespace-nowrap"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[38px] px-2.5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`film:${film.id}`)}
                                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                                aria-label={`Delete ${film.title}`}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab: Private Festival Screeners */}
            {activeTab === 'screeners' && (
              <StudioScreenersManager
                openNewNonce={screenerNewNonce}
                filmTitles={Array.from(
                  new Set([
                    ...films.map((f) => f.title.split('|')[0].trim()),
                    ...baselineProjects.map((p) => p.title.split('|')[0].trim()),
                  ])
                )}
              />
            )}

            {/* Tab: Upcoming Slate & Works in Progress */}
            {activeTab === 'slate' && (
              <StudioSlateManager openNewNonce={slateNewNonce} />
            )}

            {/* Tab: Festival Screenings & Award Pins */}
            {activeTab === 'festivals' && (
              <StudioFestivalsManager
                openNewNonce={festivalNewNonce}
                filmTitles={Array.from(
                  new Set([
                    ...films.map((f) => f.title.split('|')[0].trim()),
                    ...baselineProjects.map((p) => p.title.split('|')[0].trim()),
                  ])
                )}
              />
            )}

            {/* Tab: Behind-the-Scenes Stills Gallery */}
            {activeTab === 'bts' && (
              <StudioBtsManager
                openNewNonce={btsNewNonce}
                filmTitles={Array.from(
                  new Set([
                    ...films.map((f) => f.title.split('|')[0].trim()),
                    ...baselineProjects.map((p) => p.title.split('|')[0].trim()),
                  ])
                )}
                driveConnected={driveConnected}
                connectingDrive={connectingDrive}
                onConnectDrive={handleConnectDrive}
                onDriveSessionExpired={() => {
                  setDriveConnected(false);
                  setDriveAuthError('Your Google Drive session expired. Please sign in again.');
                }}
              />
            )}

            {/* Tab 2: Google Drive Production Vault */}
            {activeTab === 'drive' && (
              <StudioDriveVault
                films={films}
                driveConnected={driveConnected}
                connectingDrive={connectingDrive}
                driveAuthError={driveAuthError}
                onConnectDrive={handleConnectDrive}
                onDriveSessionExpired={() => {
                  setDriveConnected(false);
                  setDriveAuthError('Your Google Drive session expired. Please sign in again.');
                }}
                onAttachFileToFilm={handleAttachDriveFileToFilm}
              />
            )}

            {/* Tab 3: Google Forms Hub */}
            {activeTab === 'forms' && (
              <StudioFormsHub
                driveConnected={driveConnected}
                connectingDrive={connectingDrive}
                driveAuthError={driveAuthError}
                onConnectWorkspace={handleConnectDrive}
                onSessionExpired={() => {
                  setDriveConnected(false);
                  setDriveAuthError('Your Google session expired. Please sign in again.');
                }}
              />
            )}

            {/* Tab 3: Contact Form Messages */}
            {activeTab === 'messages' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMessageFilter('all')}
                      className={`min-h-[36px] px-3.5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                        messageFilter === 'all'
                          ? 'bg-ink text-bg border-ink'
                          : 'border-ink-faint text-ink-dim hover:text-ink'
                      }`}
                    >
                      All ({messages.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMessageFilter('unread')}
                      className={`min-h-[36px] px-3.5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                        messageFilter === 'unread'
                          ? 'bg-ink text-bg border-ink'
                          : 'border-ink-faint text-ink-dim hover:text-ink'
                      }`}
                    >
                      Unread ({unreadCount})
                    </button>
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllMessagesRead}
                      disabled={markingAllRead}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Check size={12} />
                      <span>{markingAllRead ? 'Updating...' : 'Mark All Read'}</span>
                    </button>
                  )}
                </div>

                {visibleMessages.length === 0 ? (
                  <div className="border border-ink-faint bg-[#151518] p-8 font-mono text-xs text-ink-dim">
                    {messageFilter === 'unread'
                      ? 'No unread contact messages.'
                      : 'No contact form submissions received yet.'}
                  </div>
                ) : (
                  visibleMessages.map((msg) => {
                    const isConfirming = confirmDeleteId === `msg:${msg.id}`;
                    return (
                      <div
                        key={msg.id}
                        className={`border p-6 transition-colors ${
                          msg.isRead
                            ? 'bg-[#121215] border-ink-faint'
                            : 'bg-[#151518] border-ink/40'
                        }`}
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4 pb-3 border-b border-ink-faint">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                              <span className="text-ink font-bold">{msg.name}</span>
                              <span className="text-ink-dim">·</span>
                              <span className="text-ink-dim">{msg.email}</span>
                              <span className="text-ink-dim">·</span>
                              <span className="text-ink-dim tabular-nums">
                                {formatTimestamp(msg.createdAt)}
                              </span>
                              {msg.category && (
                                <>
                                  <span className="text-ink-dim">·</span>
                                  <span className="text-ink/85 uppercase tracking-[0.12em]">
                                    {msg.category}
                                  </span>
                                </>
                              )}
                              {!msg.isRead && (
                                <>
                                  <span className="text-ink-dim">·</span>
                                  <span className="text-accent uppercase tracking-[0.12em]">
                                    Unread
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={`mailto:${msg.email}?subject=${encodeURIComponent(
                                msg.category
                                  ? `Re: ${msg.category} — Portfolio Inquiry`
                                  : 'Re: Portfolio Inquiry'
                              )}`}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                            >
                              <Mail size={12} />
                              <span>Reply</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleToggleMessageRead(msg)}
                              className="min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {msg.isRead ? 'Mark Unread' : 'Mark Read'}
                            </button>
                            {isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMessage(msg.id)}
                                  className="min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-accent text-ink cursor-pointer whitespace-nowrap"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[36px] px-2.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`msg:${msg.id}`)}
                                className="min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                                aria-label="Delete message"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-ink/90 leading-relaxed whitespace-pre-wrap">
                          {msg.message}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab 3: Dispatch Subscribers */}
            {activeTab === 'subscribers' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <p className="font-mono text-xs text-ink-dim tabular-nums">
                    {uniqueSubscribers.length} unique subscriber(s)
                  </p>
                  {uniqueSubscribers.length > 0 && (
                    <button
                      type="button"
                      onClick={exportSubscribersCsv}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download size={13} />
                      <span>Export CSV</span>
                    </button>
                  )}
                </div>

                {uniqueSubscribers.length === 0 ? (
                  <div className="border border-ink-faint bg-[#151518] p-8 font-mono text-xs text-ink-dim">
                    No Dispatch newsletter subscribers yet.
                  </div>
                ) : (
                  <div className="border border-ink-faint divide-y divide-ink-faint bg-[#151518]">
                    {uniqueSubscribers.map((sub) => (
                      <div
                        key={sub.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 font-mono text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-3 min-w-0">
                          <span className="text-ink truncate">{sub.email}</span>
                          <span className="text-ink-dim">·</span>
                          <span className="text-ink-dim tabular-nums">
                            {formatTimestamp(sub.createdAt)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubscriber(sub.id)}
                          className="text-ink-dim hover:text-accent p-1.5 transition-colors cursor-pointer"
                          aria-label={`Remove ${sub.email}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Film Modal */}
      {editingFilm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e]/90 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="film-modal-title"
        >
          <div className="bg-[#151518] border border-ink-faint w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 md:p-8">
            <div className="flex items-center justify-between gap-4 pb-4 mb-6 border-b border-ink-faint">
              <h2 id="film-modal-title" className="font-display text-xl uppercase">
                {editingFilm.isNew ? 'Add Film Entry' : 'Edit Film Entry'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingFilm(null);
                  setModalError('');
                }}
                className="text-ink-dim hover:text-ink p-1.5 cursor-pointer"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mb-5 flex items-center gap-2.5 p-3.5 bg-[#0c0c0e] border border-accent/60 font-mono text-xs text-accent"
              >
                <AlertCircle size={14} className="shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveFilm} className="space-y-5">
              <div>
                <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                  Film Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={editingFilm.title}
                  onChange={(e) => setEditingFilm({ ...editingFilm, title: e.target.value })}
                  placeholder="FILM TITLE | a short film"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Release Year
                  </label>
                  <input
                    type="number"
                    required
                    min={1990}
                    max={2100}
                    value={editingFilm.year}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, year: Number(e.target.value) })
                    }
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Date Added
                  </label>
                  <input
                    type="date"
                    required
                    value={editingFilm.dateAdded}
                    onChange={(e) => setEditingFilm({ ...editingFilm, dateAdded: e.target.value })}
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Duration
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editingFilm.duration}
                    onChange={(e) => setEditingFilm({ ...editingFilm, duration: e.target.value })}
                    placeholder="11 min"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Aspect Ratio (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editingFilm.aspectRatio}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, aspectRatio: e.target.value })
                    }
                    placeholder="2.39:1 or 16:9"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Film Format (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={editingFilm.filmFormat}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, filmFormat: e.target.value })
                    }
                    placeholder="Digital 4K · Narrative Short"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-ink-faint space-y-4">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                  Film Links
                </span>

                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    YouTube Video URL or ID
                  </label>
                  <input
                    type="text"
                    required
                    value={editingFilm.youtubeInput}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, youtubeInput: e.target.value })
                    }
                    placeholder="https://youtube.com/watch?v=... or nxSxkid7w6E"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim">
                        Script URL (Optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => setDrivePickerTarget('scriptpdfurl')}
                        className="font-mono text-[0.6rem] uppercase tracking-[0.1em] text-accent hover:text-ink cursor-pointer whitespace-nowrap"
                      >
                        Pick from Drive
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={500}
                      value={editingFilm.scriptpdfurl}
                      onChange={(e) =>
                        setEditingFilm({ ...editingFilm, scriptpdfurl: e.target.value })
                      }
                      placeholder="Google Drive / Docs link"
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim">
                        Storyboard URL (Optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => setDrivePickerTarget('storyboardpdfurl')}
                        className="font-mono text-[0.6rem] uppercase tracking-[0.1em] text-accent hover:text-ink cursor-pointer whitespace-nowrap"
                      >
                        Pick from Drive
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={500}
                      value={editingFilm.storyboardpdfurl}
                      onChange={(e) =>
                        setEditingFilm({ ...editingFilm, storyboardpdfurl: e.target.value })
                      }
                      placeholder="Google Drive link"
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Audio Commentary URL (Optional · Director&apos;s Cut)
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={editingFilm.commentaryAudioUrl}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, commentaryAudioUrl: e.target.value })
                    }
                    placeholder="Direct MP3/M4A/WAV or Google Drive audio link"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Substack / Companion Link (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={editingFilm.substackurl}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, substackurl: e.target.value })
                    }
                    placeholder="https://substack.com/@hussainwithacybershot"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-ink-faint space-y-4">
                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Synopsis
                  </label>
                  <textarea
                    rows={3}
                    required
                    maxLength={2000}
                    value={editingFilm.description}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, description: e.target.value })
                    }
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Director&apos;s Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={editingFilm.directorNote}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, directorNote: e.target.value })
                    }
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div>
                  <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                    Festival Selections (Comma-Separated, Optional)
                  </label>
                  <input
                    type="text"
                    value={editingFilm.selectionsText}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, selectionsText: e.target.value })
                    }
                    placeholder="Director's Cut Release · 2026, Independent Short Archive"
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                      Film Credits ({editingFilm.credits.length} / 10)
                    </label>
                    {editingFilm.credits.length < 10 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingFilm({
                            ...editingFilm,
                            credits: [...editingFilm.credits, { role: '', name: '' }],
                          })
                        }
                        className="font-mono text-[0.65rem] uppercase tracking-[0.1em] text-accent hover:text-ink cursor-pointer"
                      >
                        + Custom Credit
                      </button>
                    )}
                  </div>

                  {editingFilm.credits.length < 10 && (
                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                      <span className="font-mono text-[0.6rem] uppercase tracking-[0.1em] text-ink-dim mr-1">
                        Quick Add:
                      </span>
                      {(['Cast', 'Crew', 'Producer', 'Writer & Director', 'Cinematography', 'Editor'] as const).map(
                        (presetRole) => (
                          <button
                            key={presetRole}
                            type="button"
                            onClick={() =>
                              setEditingFilm({
                                ...editingFilm,
                                credits: [...editingFilm.credits, { role: presetRole, name: '' }],
                              })
                            }
                            className="min-h-[30px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.08em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                          >
                            + {presetRole}
                          </button>
                        )
                      )}
                    </div>
                  )}

                  <datalist id="studio-credit-roles">
                    <option value="Cast" />
                    <option value="Lead Cast" />
                    <option value="Crew" />
                    <option value="Producer" />
                    <option value="Executive Producer" />
                    <option value="Writer & Director" />
                    <option value="Cinematography" />
                    <option value="Editor" />
                    <option value="Sound Design" />
                    <option value="Colorist" />
                    <option value="Original Score" />
                  </datalist>

                  {editingFilm.credits.length === 0 ? (
                    <p className="font-mono text-xs text-ink-dim py-3 px-3.5 border border-ink-faint bg-[#0c0c0e]">
                      No credits added yet. Use the quick-add buttons above or click &ldquo;+ Custom Credit&rdquo;.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {editingFilm.credits.map((credit, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                          <input
                            type="text"
                            list="studio-credit-roles"
                            maxLength={80}
                            value={credit.role}
                            onChange={(e) => {
                              const next = [...editingFilm.credits];
                              next[idx] = { ...next[idx], role: e.target.value };
                              setEditingFilm({ ...editingFilm, credits: next });
                            }}
                            placeholder="Role (e.g. Cast, Crew, Producer)"
                            className="bg-[#0c0c0e] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                          />
                          <input
                            type="text"
                            maxLength={120}
                            value={credit.name}
                            onChange={(e) => {
                              const next = [...editingFilm.credits];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setEditingFilm({ ...editingFilm, credits: next });
                            }}
                            placeholder="Person or Credit Name"
                            className="bg-[#0c0c0e] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                          />
                          <div className="flex items-center gap-1 justify-end">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                if (idx === 0) return;
                                const next = [...editingFilm.credits];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                setEditingFilm({ ...editingFilm, credits: next });
                              }}
                              className="min-w-[32px] min-h-[34px] inline-flex items-center justify-center border border-ink-faint text-ink-dim hover:text-ink hover:border-ink disabled:opacity-30 cursor-pointer"
                              aria-label="Move credit up"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === editingFilm.credits.length - 1}
                              onClick={() => {
                                if (idx === editingFilm.credits.length - 1) return;
                                const next = [...editingFilm.credits];
                                [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                setEditingFilm({ ...editingFilm, credits: next });
                              }}
                              className="min-w-[32px] min-h-[34px] inline-flex items-center justify-center border border-ink-faint text-ink-dim hover:text-ink hover:border-ink disabled:opacity-30 cursor-pointer"
                              aria-label="Move credit down"
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = editingFilm.credits.filter((_, i) => i !== idx);
                                setEditingFilm({ ...editingFilm, credits: next });
                              }}
                              className="min-w-[32px] min-h-[34px] inline-flex items-center justify-center border border-ink-faint text-ink-dim hover:text-accent hover:border-accent cursor-pointer"
                              aria-label="Remove credit"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2">
                <label className="inline-flex items-center gap-2 font-mono text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingFilm.published}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, published: e.target.checked })
                    }
                  />
                  <span>Published on Portfolio</span>
                </label>
                <label className="inline-flex items-center gap-2 font-mono text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingFilm.featured}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, featured: e.target.checked })
                    }
                  />
                  <span>Spotlight in Hero</span>
                </label>
                <label className="inline-flex items-center gap-2 font-mono text-xs text-accent cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingFilm.isDirectorsCut}
                    onChange={(e) =>
                      setEditingFilm({ ...editingFilm, isDirectorsCut: e.target.checked })
                    }
                  />
                  <span>Director&apos;s Cut Edition</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-ink-faint">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFilm(null);
                    setModalError('');
                  }}
                  className="min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFilm}
                  className="min-h-[40px] px-5 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingFilm ? 'Saving...' : 'Save Film'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DriveFilePickerModal
        isOpen={drivePickerTarget !== null}
        targetLabel={drivePickerTarget === 'storyboardpdfurl' ? 'Storyboard File' : 'Script File'}
        driveConnected={driveConnected}
        connectingDrive={connectingDrive}
        onConnectDrive={handleConnectDrive}
        onDriveSessionExpired={() => {
          setDriveConnected(false);
          setDriveAuthError('Your Google Drive session expired. Please sign in again.');
        }}
        onSelectUrl={(url) => {
          if (!editingFilm || !drivePickerTarget) return;
          setEditingFilm({
            ...editingFilm,
            [drivePickerTarget]: url,
          });
        }}
        onClose={() => setDrivePickerTarget(null)}
      />
    </>
  );
}
