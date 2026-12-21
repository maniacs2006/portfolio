import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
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
  ArrowUpRight,
  Award,
  CheckCircle2,
  Edit3,
  Globe,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import FestivalWorldMap from './festival-world-map';

type ScreeningCategory = 'award' | 'selection' | 'screening';

interface FestivalRecord {
  id: string;
  placeId: string;
  festivalName: string;
  locationLabel: string;
  filmTitle: string;
  category: ScreeningCategory;
  awardNote: string;
  year: number;
}

interface FestivalDraft {
  id?: string;
  isNew: boolean;
  placeId: string;
  festivalName: string;
  locationLabel: string;
  filmTitle: string;
  category: ScreeningCategory;
  awardNote: string;
  year: number;
}

interface PlacePredictionItem {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  prediction: google.maps.places.PlacePrediction;
}

interface StudioFestivalsManagerProps {
  filmTitles: string[];
  openNewNonce?: number;
}

const CATEGORY_META: Record<
  ScreeningCategory,
  { label: string; badgeClass: string }
> = {
  award: { label: 'Award Winner', badgeClass: 'text-amber-400 border-amber-500/40 bg-amber-500/10' },
  selection: { label: 'Official Selection', badgeClass: 'text-accent border-accent/40 bg-accent/10' },
  screening: { label: 'Screening', badgeClass: 'text-ink border-ink-faint bg-[#1e1e23]' },
};

function isQuotaError(err: unknown): boolean {
  const msg = String(err || '').toLowerCase();
  return (
    msg.includes('resource_exhausted') ||
    msg.includes('over_query_limit') ||
    msg.includes('quota') ||
    msg.includes('429')
  );
}

function PlacesSearchField({
  initialLabel,
  onSelectPlace,
}: {
  initialLabel: string;
  onSelectPlace: (place: { placeId: string; name: string; address: string }) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [searchQuery, setSearchQuery] = useState(initialLabel);
  const [predictions, setPredictions] = useState<PlacePredictionItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string>(initialLabel);

  useEffect(() => {
    setSearchQuery(initialLabel);
    lastFetchedQueryRef.current = initialLabel;
    setPredictions([]);
  }, [initialLabel]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!placesLib || trimmed.length < 2 || trimmed === lastFetchedQueryRef.current) {
      setPredictions([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const response =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
          });
        if (cancelled) return;
        lastFetchedQueryRef.current = trimmed;
        const mapped: PlacePredictionItem[] = (response.suggestions || [])
          .filter((s) => Boolean(s.placePrediction))
          .slice(0, 5)
          .map((s) => {
            const pred = s.placePrediction!;
            return {
              placeId: pred.placeId,
              primaryText: pred.mainText?.text || pred.text?.text || '',
              secondaryText: pred.secondaryText?.text || '',
              prediction: pred,
            };
          });
        setPredictions(mapped);
      } catch (err) {
        if (cancelled) return;
        lastFetchedQueryRef.current = trimmed;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Google Maps search quota reached. Please try again later.');
        } else {
          setSearchError('Unable to fetch venue suggestions right now.');
        }
        setPredictions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, placesLib]);

  const handleChoose = async (item: PlacePredictionItem) => {
    setPredictions([]);
    setSearchError(null);
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress'],
      });
      sessionTokenRef.current = null;
      if (!place.id) {
        setSearchError('Selected venue did not return a valid Place ID.');
        return;
      }
      const name = place.displayName || item.primaryText;
      const address = place.formattedAddress || item.secondaryText || name;
      lastFetchedQueryRef.current = address;
      setSearchQuery(address);
      onSelectPlace({ placeId: place.id, name, address });
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Could not load details for the selected venue.');
    }
  };

  return (
    <div>
      <label
        htmlFor="studio-festival-place-search"
        className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
      >
        Search City or Venue (Google Maps)
      </label>
      <div className="relative">
        <Search
          size={13}
          className="text-ink-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id="studio-festival-place-search"
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchError(null);
          }}
          placeholder="e.g. Toronto, London, Lahore..."
          className="w-full bg-[#0c0c0e] border border-ink-faint pl-9 pr-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
        />
      </div>

      {isSearching && (
        <p className="font-mono text-[0.6rem] text-ink-dim mt-1.5">
          Searching Google Maps...
        </p>
      )}
      {searchError && (
        <p className="font-mono text-[0.62rem] text-accent mt-1.5">{searchError}</p>
      )}

      {predictions.length > 0 && (
        <ul className="mt-1 border border-ink-faint bg-[#0c0c0e] divide-y divide-ink-faint/70">
          {predictions.map((pred) => (
            <li key={pred.placeId}>
              <button
                type="button"
                onClick={() => void handleChoose(pred)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#1a1a20] transition-colors cursor-pointer"
              >
                <p className="text-xs text-ink font-medium truncate">{pred.primaryText}</p>
                {pred.secondaryText && (
                  <p className="font-mono text-[0.6rem] text-ink-dim truncate mt-0.5">
                    {pred.secondaryText}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function StudioFestivalsManager({
  filmTitles,
  openNewNonce = 0,
}: StudioFestivalsManagerProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [pins, setPins] = useState<FestivalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | ScreeningCategory>('all');
  const [draft, setDraft] = useState<FestivalDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [focusedPinId, setFocusedPinId] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  const defaultFilmTitle = filmTitles[0] || 'CROOKED_PLACES!';

  useEffect(() => {
    const q = query(
      collection(db, 'festivalScreenings'),
      where('category', 'in', ['award', 'selection', 'screening']),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: FestivalRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            placeId: String(data.placeId || ''),
            festivalName: String(data.festivalName || ''),
            locationLabel: String(data.locationLabel || ''),
            filmTitle: String(data.filmTitle || ''),
            category:
              data.category === 'award' || data.category === 'screening'
                ? data.category
                : 'selection',
            awardNote: typeof data.awardNote === 'string' ? data.awardNote : '',
            year: Number(data.year) || new Date().getFullYear(),
          };
        });
        next.sort((a, b) => b.year - a.year || a.festivalName.localeCompare(b.festivalName));
        setPins(next);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'festivalScreenings');
      }
    );
    return () => unsub();
  }, []);

  const openNewDraft = () => {
    setError('');
    setDraft({
      isNew: true,
      placeId: '',
      festivalName: '',
      locationLabel: '',
      filmTitle: defaultFilmTitle,
      category: 'selection',
      awardNote: '',
      year: new Date().getFullYear(),
    });
  };

  useEffect(() => {
    if (openNewNonce > 0) {
      setError('');
      setDraft({
        isNew: true,
        placeId: '',
        festivalName: '',
        locationLabel: '',
        filmTitle: defaultFilmTitle,
        category: 'selection',
        awardNote: '',
        year: new Date().getFullYear(),
      });
    }
  }, [openNewNonce, defaultFilmTitle]);

  const openEditDraft = (pin: FestivalRecord) => {
    setError('');
    setDraft({
      id: pin.id,
      isNew: false,
      placeId: pin.placeId,
      festivalName: pin.festivalName,
      locationLabel: pin.locationLabel,
      filmTitle: pin.filmTitle,
      category: pin.category,
      awardNote: pin.awardNote,
      year: pin.year,
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError('');
    setStatusNote(null);

    const placeId = draft.placeId.trim();
    const festivalName = draft.festivalName.trim();
    const locationLabel = draft.locationLabel.trim();
    const filmTitle = draft.filmTitle.trim() || defaultFilmTitle;
    const awardNote = draft.awardNote.trim();
    const yearInt = Math.trunc(Number(draft.year));

    if (!placeId || placeId.length > 200) {
      setError('Select a city or venue from Google Maps search (or enter a valid Place ID).');
      return;
    }
    if (!festivalName || festivalName.length > 160) {
      setError('Festival or event name is required (up to 160 characters).');
      return;
    }
    if (!locationLabel || locationLabel.length > 240) {
      setError('Location label is required (up to 240 characters).');
      return;
    }
    if (!filmTitle || filmTitle.length > 160) {
      setError('Associated film title is required (up to 160 characters).');
      return;
    }
    if (awardNote.length > 240) {
      setError('Award or screening note must be 240 characters or fewer.');
      return;
    }
    if (!Number.isInteger(yearInt) || yearInt < 1990 || yearInt > 2100) {
      setError('Year must be a whole number between 1990 and 2100.');
      return;
    }

    const payload = {
      placeId,
      festivalName,
      locationLabel,
      filmTitle,
      category: draft.category,
      awardNote,
      year: yearInt,
    };

    setSaving(true);
    try {
      if (draft.isNew) {
        const docId = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        try {
          await setDoc(doc(db, 'festivalScreenings', docId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `festivalScreenings/${docId}`);
        }
        setStatusNote({
          type: 'success',
          text: `Saved "${festivalName}" to the About world map and homepage laurels marquee.`,
        });
      } else if (draft.id) {
        try {
          await updateDoc(doc(db, 'festivalScreenings', draft.id), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `festivalScreenings/${draft.id}`);
        }
        setStatusNote({
          type: 'success',
          text: `Updated "${festivalName}".`,
        });
      }
      setDraft(null);
    } catch {
      setError('Could not save festival pin to Firestore. Verify admin access and retry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pin: FestivalRecord) => {
    try {
      await deleteDoc(doc(db, 'festivalScreenings', pin.id));
      setConfirmDeleteId(null);
      setStatusNote({
        type: 'success',
        text: `Removed "${pin.festivalName}".`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `festivalScreenings/${pin.id}`);
    }
  };

  const counts = {
    all: pins.length,
    award: pins.filter((p) => p.category === 'award').length,
    selection: pins.filter((p) => p.category === 'selection').length,
    screening: pins.filter((p) => p.category === 'screening').length,
  };

  const visiblePins = filter === 'all' ? pins : pins.filter((p) => p.category === filter);

  const handleFocusPinOnMap = (pinId: string) => {
    setFocusedPinId(pinId);
    mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleRequestEditFromMap = (pinId: string) => {
    const target = pins.find((p) => p.id === pinId);
    if (target) {
      openEditDraft(target);
      mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const formAndMapContent = (
    <>
      {/* Inline Add / Edit Form */}
      {draft && (
        <form
          onSubmit={handleSave}
          className="bg-[#121215] border border-accent/50 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-ink-faint pb-4">
            <h3 className="font-display text-base uppercase text-ink">
              {draft.isNew ? 'Add Festival Screening Pin' : 'Edit Festival Screening Pin'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError('');
              }}
              className="text-ink-dim hover:text-ink p-1 cursor-pointer"
              aria-label="Close festival form"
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
              {apiKey ? (
                <PlacesSearchField
                  initialLabel={draft.locationLabel}
                  onSelectPlace={({ placeId, name, address }) => {
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            placeId,
                            locationLabel: address,
                            festivalName: prev.festivalName.trim() ? prev.festivalName : name,
                          }
                        : prev
                    );
                  }}
                />
              ) : (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="studio-festival-location-manual"
                      className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                    >
                      City / Venue Address
                    </label>
                    <input
                      id="studio-festival-location-manual"
                      type="text"
                      required
                      maxLength={240}
                      value={draft.locationLabel}
                      onChange={(e) => setDraft({ ...draft, locationLabel: e.target.value })}
                      placeholder="e.g. Toronto, ON, Canada"
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="studio-festival-placeid-manual"
                      className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                    >
                      Google Maps Place ID
                    </label>
                    <input
                      id="studio-festival-placeid-manual"
                      type="text"
                      required
                      maxLength={200}
                      value={draft.placeId}
                      onChange={(e) => setDraft({ ...draft, placeId: e.target.value })}
                      placeholder="ChIJpTvG15DL1IkRd8S0KlBVNTI"
                      className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              )}

              {draft.placeId && (
                <div className="p-3 bg-[#0c0c0e] border border-ink-faint flex items-start gap-2 font-mono text-[0.62rem]">
                  <MapPin size={12} className="text-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-ink truncate">{draft.locationLabel || 'Location selected'}</p>
                    <p className="text-ink-dim truncate mt-0.5">Place ID: {draft.placeId}</p>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="studio-festival-name"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Festival / Event Label
                </label>
                <input
                  id="studio-festival-name"
                  type="text"
                  required
                  maxLength={160}
                  value={draft.festivalName}
                  onChange={(e) => setDraft({ ...draft, festivalName: e.target.value })}
                  placeholder="e.g. Regional Indie Shorts Showcase"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label
                    htmlFor="studio-festival-film"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Film
                  </label>
                  <input
                    id="studio-festival-film"
                    list="studio-festival-film-options"
                    type="text"
                    required
                    maxLength={160}
                    value={draft.filmTitle}
                    onChange={(e) => setDraft({ ...draft, filmTitle: e.target.value })}
                    className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-accent"
                  />
                  <datalist id="studio-festival-film-options">
                    {filmTitles.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label
                    htmlFor="studio-festival-year"
                    className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                  >
                    Year
                  </label>
                  <input
                    id="studio-festival-year"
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

              <div>
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                  Recognition Status
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['selection', 'award', 'screening'] as ScreeningCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDraft({ ...draft, category: cat })}
                      className={`min-h-[38px] px-2 py-1 font-mono text-[0.62rem] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                        draft.category === cat
                          ? 'border-accent bg-accent/15 text-ink'
                          : 'border-ink-faint text-ink-dim hover:text-ink'
                      }`}
                    >
                      {cat === 'award' ? 'Award' : cat === 'selection' ? 'Selection' : 'Screening'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="studio-festival-note"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5"
                >
                  Award Citation / Note (Optional)
                </label>
                <input
                  id="studio-festival-note"
                  type="text"
                  maxLength={240}
                  value={draft.awardNote}
                  onChange={(e) => setDraft({ ...draft, awardNote: e.target.value })}
                  placeholder="e.g. Best Cinematography Finalist"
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
              {saving ? 'Saving...' : draft.isNew ? 'Save Festival Pin' : 'Update Pin'}
            </button>
          </div>
        </form>
      )}

      {/* Live Interactive Studio World Map with Pulsing Markers & Clustering */}
      <div ref={mapContainerRef} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-ink-dim">
            Interactive Screening Map · Live Sync
          </span>
          <span className="font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-dim/80">
            Click a cluster to zoom or inspect screenings
          </span>
        </div>
        <FestivalWorldMap
          embedded
          externalProvider={Boolean(apiKey)}
          mapDomId="studio-festival-world-map"
          focusedPinId={focusedPinId}
          onRequestEditPin={handleRequestEditFromMap}
          onAddVenueClick={openNewDraft}
        />
      </div>
    </>
  );

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#151518] border border-ink-faint p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg uppercase text-ink mb-1">
            Festival Screenings &amp; Award Pins
          </h2>
          <p className="font-mono text-xs text-ink-dim leading-relaxed max-w-xl">
            Manage pinned venues, official selections, and awards. Every entry syncs live with the About world map and the homepage laurels marquee.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/about#festival-map"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap"
          >
            <span>View World Map</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={openNewDraft}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus size={14} aria-hidden="true" />
            <span>Add Festival Pin</span>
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

      {apiKey ? (
        <APIProvider
          apiKey={apiKey}
          libraries={['places', 'marker']}
          language="en"
          region="US"
        >
          {formAndMapContent}
        </APIProvider>
      ) : (
        formAndMapContent
      )}

      {/* Filter Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'award', 'selection', 'screening'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              filter === key
                ? 'bg-ink text-bg border-ink'
                : 'border-ink-faint text-ink-dim hover:text-ink'
            }`}
          >
            {key} ({counts[key]})
          </button>
        ))}
      </div>

      {/* Pins List */}
      {loading ? (
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim py-6">
          Loading festival screenings...
        </p>
      ) : visiblePins.length === 0 ? (
        <div className="border border-ink-faint bg-[#151518] p-8 text-center space-y-3">
          <Globe size={24} className="text-ink-dim mx-auto" aria-hidden="true" />
          <p className="font-mono text-xs text-ink-dim max-w-md mx-auto leading-relaxed">
            {pins.length === 0
              ? 'No festival screening pins added yet. Click "Add Festival Pin" to place a verified screening, selection, or award on the About map and homepage marquee.'
              : 'No festival pins match this category filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {visiblePins.map((pin) => {
            const meta = CATEGORY_META[pin.category];
            const isConfirming = confirmDeleteId === pin.id;
            return (
              <div
                key={pin.id}
                className="bg-[#151518] border border-ink-faint p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-[0.12em]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 border ${meta.badgeClass}`}
                    >
                      {pin.category === 'award' ? (
                        <Award size={10} aria-hidden="true" />
                      ) : (
                        <MapPin size={10} aria-hidden="true" />
                      )}
                      <span>{meta.label}</span>
                    </span>
                    <span className="text-ink-dim tabular-nums">{pin.year}</span>
                    <span className="text-ink-dim">·</span>
                    <span className="text-ink">{pin.filmTitle}</span>
                  </div>
                  <h3 className="font-display text-base md:text-lg uppercase text-ink leading-snug">
                    {pin.festivalName}
                  </h3>
                  <p className="font-mono text-[0.65rem] text-ink-dim truncate">
                    {pin.locationLabel}
                  </p>
                  {pin.awardNote && (
                    <p className="text-xs text-ink/85 leading-relaxed">{pin.awardNote}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleFocusPinOnMap(pin.id)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer"
                  >
                    <LocateFixed size={12} aria-hidden="true" />
                    <span>Locate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditDraft(pin)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    <Edit3 size={12} aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(pin)}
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
                      onClick={() => setConfirmDeleteId(pin.id)}
                      aria-label={`Delete ${pin.festivalName}`}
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
