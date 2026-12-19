import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  ColorScheme,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Award,
  Globe,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  AlertCircle,
  LocateFixed,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { project } from '../data/projects';

export type ScreeningCategory = 'award' | 'selection' | 'screening';

interface StoredFestivalPin {
  id: string;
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

interface FestivalWorldMapProps {
  projects: project[];
}

const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const WORLD_CENTER: google.maps.LatLngLiteral = { lat: 24, lng: 12 };
const WORLD_ZOOM = 2;

const CATEGORY_META: Record<
  ScreeningCategory,
  { label: string; markerBg: string; markerBorder: string; textClass: string }
> = {
  award: {
    label: 'Award Winner',
    markerBg: '#f59e0b',
    markerBorder: '#fef3c7',
    textClass: 'text-amber-400',
  },
  selection: {
    label: 'Official Selection',
    markerBg: '#ff3e00',
    markerBorder: '#ffe4dc',
    textClass: 'text-accent',
  },
  screening: {
    label: 'Screening',
    markerBg: '#f0f0f2',
    markerBorder: '#0c0c0e',
    textClass: 'text-ink',
  },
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

function FestivalMarkerItem({
  pin,
  position,
  isSelected,
  isAdmin,
  onSelect,
  onCloseInfo,
  onRemove,
}: {
  pin: StoredFestivalPin;
  position: google.maps.LatLngLiteral;
  isSelected: boolean;
  isAdmin: boolean;
  onSelect: (id: string) => void;
  onCloseInfo: () => void;
  onRemove: (id: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const meta = CATEGORY_META[pin.category];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${pin.festivalName} — ${pin.filmTitle}`}
        zIndex={isSelected ? 20 : pin.category === 'award' ? 12 : 8}
        onClick={() => onSelect(pin.id)}
      >
        <button
          type="button"
          aria-label={`${pin.festivalName}, ${pin.locationLabel} (${meta.label})`}
          className={`flex items-center justify-center w-7 h-7 border-2 rotate-45 shadow-lg transition-transform duration-150 cursor-pointer ${
            isSelected ? 'scale-125' : 'hover:scale-115'
          }`}
          style={{
            backgroundColor: meta.markerBg,
            borderColor: meta.markerBorder,
          }}
        >
          <span className="-rotate-45 flex items-center justify-center text-[#0c0c0e]">
            {pin.category === 'award' ? (
              <Award size={12} strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <span className="w-1.5 h-1.5 bg-[#0c0c0e]" />
            )}
          </span>
        </button>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={270}
          onCloseClick={onCloseInfo}
        >
          <div className="p-1 text-neutral-900 font-sans">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] font-semibold text-[#d93600]">
                {meta.label} · {pin.year}
              </span>
            </div>
            <h4 className="font-bold text-sm leading-snug text-neutral-950">
              {pin.festivalName}
            </h4>
            <p className="text-[11px] text-neutral-600 mt-0.5 leading-snug">
              {pin.locationLabel}
            </p>
            <div className="mt-2 pt-2 border-t border-neutral-200 space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-neutral-800">
                Film: <span className="font-semibold">{pin.filmTitle}</span>
              </p>
              {pin.awardNote && (
                <p className="text-[11px] text-neutral-700 leading-snug">
                  {pin.awardNote}
                </p>
              )}
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onRemove(pin.id)}
                className="mt-2.5 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 hover:text-red-600 transition-colors cursor-pointer"
              >
                <Trash2 size={10} aria-hidden="true" />
                <span>Remove Pin</span>
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function FestivalMapInner({
  projects,
  pins,
  isAdmin,
  pinsLoading,
}: {
  projects: project[];
  pins: StoredFestivalPin[];
  isAdmin: boolean;
  pinsLoading: boolean;
}) {
  const apiStatus = useApiLoadingStatus();
  const map = useMap('festival-world-map');
  const placesLib = useMapsLibrary('places');

  const [positionsByPlaceId, setPositionsByPlaceId] = useState<
    Record<string, google.maps.LatLngLiteral>
  >({});
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<'all' | ScreeningCategory>('all');
  const [sidebarTab, setSidebarTab] = useState<'pins' | 'archive'>(
    pins.length > 0 ? 'pins' : 'archive'
  );
  const hasAutoSwitchedRef = useRef(false);
  const [addFormOpen, setAddFormOpen] = useState(false);

  useEffect(() => {
    if (!hasAutoSwitchedRef.current && pins.length > 0) {
      hasAutoSwitchedRef.current = true;
      setSidebarTab('pins');
    }
  }, [pins.length]);

  useEffect(() => {
    if (!isAdmin && addFormOpen) {
      setAddFormOpen(false);
    }
  }, [isAdmin, addFormOpen]);

  // Add-venue form state
  const filmOptions = useMemo(
    () => projects.map((p) => p.title.split('|')[0].trim()),
    [projects]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [predictions, setPredictions] = useState<PlacePredictionItem[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<{
    placeId: string;
    name: string;
    address: string;
    location: google.maps.LatLngLiteral;
  } | null>(null);
  const [festivalName, setFestivalName] = useState('');
  const [filmTitle, setFilmTitle] = useState(filmOptions[0] || 'CROOKED_PLACES!');
  const [category, setCategory] = useState<ScreeningCategory>('selection');
  const [awardNote, setAwardNote] = useState('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string>('');
  const resolvedPlaceIdsRef = useRef<Record<string, boolean>>({});

  // Resolve coordinates for stored placeIds on load (ToS-compliant: only placeId is persisted)
  const placeIdsKey = useMemo(
    () =>
      pins
        .map((p) => p.placeId)
        .filter((pid) => !resolvedPlaceIdsRef.current[pid])
        .sort()
        .join('|'),
    [pins]
  );

  useEffect(() => {
    if (!placesLib || !placeIdsKey) return;
    let cancelled = false;
    const idsToFetch = placeIdsKey.split('|').filter(Boolean);

    const resolveBatch = async () => {
      for (const placeId of idsToFetch) {
        if (cancelled || resolvedPlaceIdsRef.current[placeId]) continue;
        resolvedPlaceIdsRef.current[placeId] = true;
        try {
          const place = new placesLib.Place({ id: placeId });
          await place.fetchFields({ fields: ['location'] });
          if (cancelled || !place.location) continue;
          const coords = {
            lat: place.location.lat(),
            lng: place.location.lng(),
          };
          setPositionsByPlaceId((prev) =>
            prev[placeId] ? prev : { ...prev, [placeId]: coords }
          );
        } catch (err) {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            break;
          }
        }
      }
    };

    void resolveBatch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, placeIdsKey]);

  // Debounced Places API (New) AutocompleteSuggestion lookup
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!addFormOpen || !placesLib || trimmed.length < 2) {
      setPredictions([]);
      setIsSearching(false);
      return;
    }
    if (selectedPlace && trimmed === selectedPlace.name) {
      return;
    }
    if (trimmed === lastFetchedQueryRef.current) {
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
  }, [searchQuery, addFormOpen, placesLib, selectedPlace]);

  const handleSelectPrediction = async (item: PlacePredictionItem) => {
    setSearchError(null);
    setPredictions([]);
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      // Reset session token after place details completes
      sessionTokenRef.current = null;
      if (!place.location || !place.id) {
        setSearchError('No coordinates available for that location.');
        return;
      }
      const coords = { lat: place.location.lat(), lng: place.location.lng() };
      const resolvedName = place.displayName || item.primaryText;
      const resolvedAddress = place.formattedAddress || item.secondaryText || resolvedName;

      resolvedPlaceIdsRef.current[place.id] = true;
      setPositionsByPlaceId((prev) => ({ ...prev, [place.id]: coords }));
      setSelectedPlace({
        placeId: place.id,
        name: resolvedName,
        address: resolvedAddress,
        location: coords,
      });
      setSearchQuery(resolvedName);
      if (!festivalName.trim()) {
        setFestivalName(resolvedName);
      }
      if (map) {
        map.panTo(coords);
        map.setZoom(Math.max(map.getZoom() || WORLD_ZOOM, 5));
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Could not load details for the selected venue.');
    }
  };

  const handleAddPin = async () => {
    if (!isAdmin) {
      setSearchError('Sign in with the portfolio admin account via Studio to add pins.');
      return;
    }
    if (!selectedPlace) {
      setSearchError('Select a venue or city from the search suggestions first.');
      return;
    }
    const cleanPlaceId = selectedPlace.placeId.trim().slice(0, 200);
    const cleanName = (festivalName.trim() || selectedPlace.name).slice(0, 160);
    const cleanLocation = (selectedPlace.address.trim() || cleanName).slice(0, 240);
    const cleanFilm = (filmTitle.trim() || filmOptions[0] || 'Short Film').slice(0, 160);
    const cleanNote = awardNote.trim().slice(0, 240);
    const intYear = Math.trunc(Number(year));
    const safeYear = Number.isFinite(intYear)
      ? Math.min(2100, Math.max(1990, intYear))
      : new Date().getFullYear();

    if (!cleanPlaceId || !cleanName || !cleanLocation || !cleanFilm) {
      setSearchError('Complete the venue and festival name before saving.');
      return;
    }

    const docId = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setIsSaving(true);
    setSearchError(null);
    try {
      await setDoc(doc(db, 'festivalScreenings', docId), {
        placeId: cleanPlaceId,
        festivalName: cleanName,
        locationLabel: cleanLocation,
        filmTitle: cleanFilm,
        category,
        awardNote: cleanNote,
        year: safeYear,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedPinId(docId);
      hasAutoSwitchedRef.current = true;
      setSidebarTab('pins');
      setAddFormOpen(false);
      setSearchQuery('');
      setFestivalName('');
      setAwardNote('');
      setSelectedPlace(null);
      lastFetchedQueryRef.current = '';

      if (map) {
        map.panTo(selectedPlace.location);
        map.setZoom(6);
      }
    } catch (err) {
      setSearchError('Could not save pin to the cloud database. Verify admin access and retry.');
      console.error('Failed to save festival screening pin:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePin = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'festivalScreenings', id));
        setSelectedPinId((prev) => (prev === id ? null : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `festivalScreenings/${id}`);
      }
    },
    [isAdmin]
  );

  const filteredPins = useMemo(() => {
    if (filterCategory === 'all') return pins;
    return pins.filter((p) => p.category === filterCategory);
  }, [pins, filterCategory]);

  const counts = useMemo(
    () => ({
      all: pins.length,
      award: pins.filter((p) => p.category === 'award').length,
      selection: pins.filter((p) => p.category === 'selection').length,
      screening: pins.filter((p) => p.category === 'screening').length,
    }),
    [pins]
  );

  const archiveEntries = useMemo(() => {
    const list: Array<{
      id: string;
      selection: string;
      filmTitle: string;
      year: number;
      isDirectorsCut: boolean;
    }> = [];
    for (const item of projects) {
      const shortTitle = item.title.split('|')[0].trim();
      for (const selection of item.selections || []) {
        list.push({
          id: `${shortTitle}-${selection}`,
          selection,
          filmTitle: shortTitle,
          year: item.year,
          isDirectorsCut: Boolean(item.isDirectorsCut),
        });
      }
    }
    return list;
  }, [projects]);

  const handleFocusPin = (pin: StoredFestivalPin) => {
    setSelectedPinId(pin.id);
    const coords = positionsByPlaceId[pin.placeId];
    if (map && coords) {
      map.panTo(coords);
      map.setZoom(Math.max(map.getZoom() || WORLD_ZOOM, 6));
    }
  };

  const handleResetWorldView = () => {
    setSelectedPinId(null);
    if (!map) return;
    if (filteredPins.length > 1 && typeof google !== 'undefined') {
      const bounds = new google.maps.LatLngBounds();
      let added = 0;
      for (const pin of filteredPins) {
        const coords = positionsByPlaceId[pin.placeId];
        if (coords) {
          bounds.extend(coords);
          added += 1;
        }
      }
      if (added >= 2) {
        map.fitBounds(bounds, 56);
        return;
      }
    }
    map.setCenter(WORLD_CENTER);
    map.setZoom(WORLD_ZOOM);
  };

  const mapsFailed =
    apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border border-ink-faint bg-[#121215]">
      {/* Map Viewport Column (CF2: explicit height so map never collapses) */}
      <div className="lg:col-span-8 relative border-b lg:border-b-0 lg:border-r border-ink-faint bg-[#0c0c0e] h-[420px] sm:h-[460px] lg:h-[520px]">
        {mapsFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
            <AlertCircle size={28} className="text-accent mb-3" aria-hidden="true" />
            <p className="font-display text-lg uppercase text-ink mb-2">
              Interactive Map Unavailable
            </p>
            <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed">
              Unable to load Google Maps right now. Browse all archive selections and pinned screening records in the adjacent ledger.
            </p>
          </div>
        ) : (
          <GoogleMap
            id="festival-world-map"
            mapId="DEMO_MAP_ID"
            colorScheme={ColorScheme.DARK}
            defaultCenter={WORLD_CENTER}
            defaultZoom={WORLD_ZOOM}
            minZoom={1}
            maxZoom={15}
            gestureHandling="cooperative"
            mapTypeControl={false}
            streetViewControl={false}
            fullscreenControl={false}
            internalUsageAttributionIds={[ATTRIBUTION_ID]}
            style={{ width: '100%', height: '100%' }}
          >
            {filteredPins.map((pin) => {
              const coords = positionsByPlaceId[pin.placeId];
              if (!coords) return null;
              return (
                <FestivalMarkerItem
                  key={pin.id}
                  pin={pin}
                  position={coords}
                  isSelected={selectedPinId === pin.id}
                  isAdmin={isAdmin}
                  onSelect={(id) => setSelectedPinId(id)}
                  onCloseInfo={() => setSelectedPinId(null)}
                  onRemove={(id) => void handleRemovePin(id)}
                />
              );
            })}
          </GoogleMap>
        )}

        {/* Map Top-Right Utility Controls */}
        {!mapsFailed && (
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetWorldView}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0c0c0e]/90 border border-ink-faint text-ink hover:border-accent hover:text-accent transition-colors font-mono text-[0.6rem] uppercase tracking-[0.12em] backdrop-blur-xs cursor-pointer"
            >
              <LocateFixed size={11} aria-hidden="true" />
              <span>{filteredPins.length > 1 ? 'Fit Pins' : 'World View'}</span>
            </button>
          </div>
        )}

        {/* Map Legend / Empty Prompt Strip */}
        <div className="pointer-events-none absolute left-3 bottom-3 right-14 z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto inline-flex flex-wrap items-center gap-3 px-3 py-1.5 bg-[#0c0c0e]/90 border border-ink-faint backdrop-blur-xs font-mono text-[0.58rem] uppercase tracking-[0.11em] text-ink-dim">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-amber-500 rotate-45 inline-block" aria-hidden="true" />
              <span>Award ({counts.award})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-accent rotate-45 inline-block" aria-hidden="true" />
              <span>Selection ({counts.selection})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-ink rotate-45 inline-block" aria-hidden="true" />
              <span>Screening ({counts.screening})</span>
            </span>
          </div>

          {isAdmin && pins.length === 0 && !addFormOpen && (
            <button
              type="button"
              onClick={() => setAddFormOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0c0c0e]/92 border border-accent/70 text-accent hover:bg-accent hover:text-ink transition-colors font-mono text-[0.6rem] uppercase tracking-[0.12em] backdrop-blur-xs cursor-pointer"
            >
              <Plus size={11} aria-hidden="true" />
              <span>Pin First Screening</span>
            </button>
          )}
        </div>
      </div>

      {/* Right Ledger & Venue Search Sidebar */}
      <aside className="lg:col-span-4 flex flex-col max-h-[520px] min-h-[360px]">
        {/* Header Bar */}
        <div className="px-4 py-3 border-b border-ink-faint flex items-center justify-between gap-2 bg-[#151518] shrink-0">
          <div className="inline-flex items-center gap-1 font-mono text-[0.62rem] uppercase tracking-[0.12em]">
            <button
              type="button"
              onClick={() => {
                setAddFormOpen(false);
                setSidebarTab('pins');
              }}
              className={`px-2.5 py-1.5 border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                !addFormOpen && sidebarTab === 'pins'
                  ? 'border-accent text-ink bg-[#1e1e23]'
                  : 'border-transparent text-ink-dim hover:text-ink'
              }`}
            >
              Pins ({pins.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setAddFormOpen(false);
                setSidebarTab('archive');
              }}
              className={`px-2.5 py-1.5 border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                !addFormOpen && sidebarTab === 'archive'
                  ? 'border-accent text-ink bg-[#1e1e23]'
                  : 'border-transparent text-ink-dim hover:text-ink'
              }`}
            >
              Archive ({archiveEntries.length})
            </button>
          </div>

          {isAdmin ? (
            <button
              type="button"
              onClick={() => setAddFormOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                addFormOpen
                  ? 'border-ink-faint text-ink-dim hover:text-ink'
                  : 'border-accent/70 text-accent hover:bg-accent hover:text-ink'
              }`}
            >
              {addFormOpen ? (
                <>
                  <X size={11} aria-hidden="true" />
                  <span>Cancel</span>
                </>
              ) : (
                <>
                  <Plus size={11} aria-hidden="true" />
                  <span>Add Venue</span>
                </>
              )}
            </button>
          ) : (
            <Link
              to="/studio-dashboard"
              className="font-mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-dim hover:text-accent transition-colors whitespace-nowrap shrink-0"
            >
              Manage
            </Link>
          )}
        </div>

        {/* Add Festival Venue Form (Places API New) */}
        {addFormOpen ? (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5 bg-[#121215]">
            <div>
              <label
                htmlFor="festival-place-search"
                className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5"
              >
                Search City or Festival Venue
              </label>
              <div className="relative">
                <Search
                  size={13}
                  className="text-ink-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="festival-place-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSelectedPlace(null);
                    setSearchError(null);
                  }}
                  placeholder="e.g. Toronto, London, Lahore..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-2 bg-[#0c0c0e] border border-ink-faint focus:border-accent focus:outline-none text-xs text-ink placeholder:text-ink-dim/60"
                />
              </div>

              {isSearching && (
                <p className="font-mono text-[0.6rem] text-ink-dim mt-1.5">
                  Searching Google Maps...
                </p>
              )}

              {predictions.length > 0 && (
                <ul className="mt-1 border border-ink-faint bg-[#0c0c0e] divide-y divide-ink-faint/70">
                  {predictions.map((pred) => (
                    <li key={pred.placeId}>
                      <button
                        type="button"
                        onClick={() => void handleSelectPrediction(pred)}
                        className="w-full text-left px-3 py-2 hover:bg-[#1a1a20] transition-colors cursor-pointer"
                      >
                        <p className="text-xs text-ink font-medium truncate">
                          {pred.primaryText}
                        </p>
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

              {selectedPlace && (
                <p className="mt-1.5 font-mono text-[0.6rem] text-accent flex items-center gap-1.5">
                  <MapPin size={10} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{selectedPlace.address}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="festival-name-input"
                className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5"
              >
                Festival / Event Label
              </label>
              <input
                id="festival-name-input"
                type="text"
                value={festivalName}
                onChange={(e) => setFestivalName(e.target.value)}
                placeholder="e.g. Regional Indie Shorts Showcase"
                className="w-full min-h-[38px] px-3 py-2 bg-[#0c0c0e] border border-ink-faint focus:border-accent focus:outline-none text-xs text-ink placeholder:text-ink-dim/60"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="festival-film-select"
                  className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5"
                >
                  Film
                </label>
                <select
                  id="festival-film-select"
                  value={filmTitle}
                  onChange={(e) => setFilmTitle(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-2 bg-[#0c0c0e] border border-ink-faint focus:border-accent focus:outline-none text-xs text-ink"
                >
                  {filmOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="festival-year-input"
                  className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5"
                >
                  Year
                </label>
                <input
                  id="festival-year-input"
                  type="number"
                  min={1990}
                  max={2100}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="w-full min-h-[38px] px-2.5 py-2 bg-[#0c0c0e] border border-ink-faint focus:border-accent focus:outline-none text-xs text-ink tabular-nums"
                />
              </div>
            </div>

            <div>
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5">
                Recognition Status
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['selection', 'award', 'screening'] as ScreeningCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[34px] px-2 py-1 font-mono text-[0.58rem] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                      category === cat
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
                htmlFor="festival-note-input"
                className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim block mb-1.5"
              >
                Award / Screening Note (Optional)
              </label>
              <input
                id="festival-note-input"
                type="text"
                value={awardNote}
                onChange={(e) => setAwardNote(e.target.value)}
                placeholder="e.g. Best Cinematography Finalist"
                className="w-full min-h-[38px] px-3 py-2 bg-[#0c0c0e] border border-ink-faint focus:border-accent focus:outline-none text-xs text-ink placeholder:text-ink-dim/60"
              />
            </div>

            {searchError && (
              <p className="font-mono text-[0.62rem] text-accent leading-relaxed">
                {searchError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleAddPin()}
              disabled={!selectedPlace || isSaving}
              className="w-full min-h-[40px] bg-ink text-bg border border-ink hover:bg-accent hover:border-accent hover:text-ink transition-colors font-mono text-[0.65rem] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isSaving ? 'Saving to Cloud...' : 'Drop Pin on Map'}
            </button>
            <p className="font-mono text-[0.55rem] text-ink-dim/80 leading-relaxed">
              Pinned venues store only their Google Maps Place ID in cloud storage and sync live with the homepage laurels marquee.
            </p>
          </div>
        ) : sidebarTab === 'pins' ? (
          <>
            {/* Category Filter Strip */}
            <div className="px-4 py-2 border-b border-ink-faint/80 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#131317]">
              {(['all', 'award', 'selection', 'screening'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterCategory(key)}
                  className={`px-2 py-1 font-mono text-[0.56rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    filterCategory === key
                      ? 'border-accent text-accent bg-accent/10'
                      : 'border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  {key} ({counts[key]})
                </button>
              ))}
            </div>

            {/* Pinned Markers List */}
            <div className="flex-1 overflow-y-auto divide-y divide-ink-faint/70">
              {pinsLoading ? (
                <div className="p-6 text-center">
                  <p className="font-mono text-[0.68rem] text-ink-dim">
                    Loading screening pins...
                  </p>
                </div>
              ) : filteredPins.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <Globe size={22} className="text-ink-dim mx-auto" aria-hidden="true" />
                  <p className="font-mono text-[0.68rem] text-ink-dim leading-relaxed">
                    {pins.length === 0
                      ? isAdmin
                        ? 'No festival screening venues are pinned on the map yet. Search a city or venue to drop your first marker.'
                        : 'No festival screening venues have been pinned yet.'
                      : 'No pinned venues match this filter.'}
                  </p>
                  {pins.length === 0 &&
                    (isAdmin ? (
                      <button
                        type="button"
                        onClick={() => setAddFormOpen(true)}
                        className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 border border-accent/70 text-accent hover:bg-accent hover:text-ink transition-colors font-mono text-[0.62rem] uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <Plus size={11} aria-hidden="true" />
                        <span>Add Screening Venue</span>
                      </button>
                    ) : (
                      <Link
                        to="/studio-dashboard"
                        className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-accent transition-colors"
                      >
                        <span>Sign in via Studio to manage pins</span>
                      </Link>
                    ))}
                </div>
              ) : (
                filteredPins.map((pin) => {
                  const meta = CATEGORY_META[pin.category];
                  const isActive = selectedPinId === pin.id;
                  return (
                    <div
                      key={pin.id}
                      onClick={() => handleFocusPin(pin)}
                      className={`px-4 py-3 transition-colors cursor-pointer group ${
                        isActive ? 'bg-[#1a1a20] border-l-2 border-l-accent' : 'hover:bg-[#17171c]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`font-mono text-[0.58rem] uppercase tracking-[0.12em] inline-flex items-center gap-1 ${meta.textClass}`}
                        >
                          {pin.category === 'award' ? (
                            <Award size={10} aria-hidden="true" />
                          ) : (
                            <MapPin size={10} aria-hidden="true" />
                          )}
                          <span>{meta.label}</span>
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[0.58rem] text-ink-dim tabular-nums">
                            {pin.year}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRemovePin(pin.id);
                              }}
                              aria-label={`Remove ${pin.festivalName}`}
                              className="text-ink-dim/60 hover:text-accent transition-colors opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                            >
                              <Trash2 size={11} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-sm font-medium text-ink mt-1 leading-snug">
                        {pin.festivalName}
                      </p>
                      <p className="font-mono text-[0.6rem] text-ink-dim mt-0.5 truncate">
                        {pin.filmTitle} · {pin.locationLabel}
                      </p>
                      {pin.awardNote && (
                        <p className="text-xs text-ink/80 mt-1 leading-snug">
                          {pin.awardNote}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          /* Verified Archive Selections from projects.ts */
          <div className="flex-1 overflow-y-auto divide-y divide-ink-faint/70">
            {archiveEntries.map((entry) => (
              <div key={entry.id} className="px-4 py-3.5 hover:bg-[#17171c] transition-colors">
                <div className="flex items-center justify-between gap-2 font-mono text-[0.58rem] uppercase tracking-[0.12em]">
                  <span className="inline-flex items-center gap-1.5 text-accent">
                    <Sparkles size={10} aria-hidden="true" />
                    <span>{entry.isDirectorsCut ? "Director's Cut Release" : 'Archive Selection'}</span>
                  </span>
                  <span className="text-ink-dim tabular-nums">{entry.year}</span>
                </div>
                <p className="text-sm font-medium text-ink mt-1 leading-snug">
                  {entry.selection}
                </p>
                <p className="font-mono text-[0.62rem] text-ink-dim mt-0.5">
                  {entry.filmTitle}
                </p>
              </div>
            ))}
            <div className="px-4 py-3 bg-[#101014]">
              <p className="font-mono text-[0.6rem] text-ink-dim leading-relaxed">
                {isAdmin ? (
                  <>
                    Have a new screening or festival award? Use <span className="text-ink">Add Venue</span> to locate it on Google Maps and save it to the cloud map and marquee.
                  </>
                ) : (
                  <>
                    Festival pins are synced live from cloud storage.{' '}
                    <Link to="/studio-dashboard" className="text-ink hover:text-accent transition-colors underline underline-offset-2">
                      Sign in via Studio
                    </Link>{' '}
                    to add or remove venues.
                  </>
                )}
              </p>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

export default function FestivalWorldMap({ projects }: FestivalWorldMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [pins, setPins] = useState<StoredFestivalPin[]>([]);
  const [pinsLoading, setPinsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setIsAdmin(Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified));
    });

    const q = query(
      collection(db, 'festivalScreenings'),
      where('category', 'in', ['award', 'selection', 'screening']),
      limit(100)
    );
    const unsubPins = onSnapshot(
      q,
      (snapshot) => {
        const next: StoredFestivalPin[] = snapshot.docs.map((docSnap) => {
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
        setPinsLoading(false);
      },
      (err) => {
        setPinsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'festivalScreenings');
      }
    );

    return () => {
      unsubAuth();
      unsubPins();
    };
  }, []);

  return (
    <section
      id="festival-map"
      aria-label="Film Festivals and Screenings World Map"
      className="py-14 border-b border-ink-faint print:py-6 print:border-neutral-300 print:break-inside-avoid"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 print:mb-4">
        <div>
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-3 print:text-neutral-600 print:mb-1">
            Global Footprint
          </span>
          <h3 className="font-display text-[clamp(1.6rem,3vw,2.5rem)] leading-[1] tracking-[-0.03em] uppercase text-balance print:text-2xl print:text-black">
            Festival Screenings &amp; World Map
          </h3>
        </div>
        <p className="font-mono text-xs text-ink-dim max-w-sm leading-relaxed print:text-neutral-600">
          Interactive Google Maps tracker for screening venues, official selections, and awards alongside verified archive releases.
        </p>
      </div>

      {/* Interactive Google Map (Hidden in Print) */}
      <div className="print:hidden">
        {apiKey ? (
          <APIProvider
            apiKey={apiKey}
            libraries={['places', 'marker']}
            language="en"
            region="US"
          >
            <FestivalMapInner
              projects={projects}
              pins={pins}
              isAdmin={isAdmin}
              pinsLoading={pinsLoading}
            />
          </APIProvider>
        ) : (
          <div className="border border-ink-faint bg-[#121215] p-6 font-mono text-xs text-ink-dim">
            Google Maps API key is not configured. Verified selections and releases are listed above.
          </div>
        )}
      </div>

      {/* Print-Friendly Screening Ledger */}
      <div className="hidden print:block">
        {pins.length === 0 ? (
          <p className="font-mono text-xs text-neutral-600">
            No venue-specific festival screenings pinned yet. See Selections, Releases &amp; Laurels above for current showcases.
          </p>
        ) : (
          <table className="w-full border-collapse text-xs text-black">
            <thead>
              <tr className="border-b border-black font-mono text-[10px] uppercase tracking-[0.1em]">
                <th className="py-1.5 text-left">Festival / Event</th>
                <th className="py-1.5 text-left">Location</th>
                <th className="py-1.5 text-left">Film</th>
                <th className="py-1.5 text-left">Status</th>
                <th className="py-1.5 text-right">Year</th>
              </tr>
            </thead>
            <tbody>
              {pins.map((pin) => (
                <tr key={pin.id} className="border-b border-neutral-300">
                  <td className="py-1.5 font-semibold">{pin.festivalName}</td>
                  <td className="py-1.5">{pin.locationLabel}</td>
                  <td className="py-1.5">{pin.filmTitle}</td>
                  <td className="py-1.5">{CATEGORY_META[pin.category].label}</td>
                  <td className="py-1.5 text-right font-mono">{pin.year}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
