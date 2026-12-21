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
  Layers,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  AlertCircle,
  LocateFixed,
  Edit3,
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

interface PositionedFestivalPin {
  pin: StoredFestivalPin;
  position: google.maps.LatLngLiteral;
}

interface PinCluster {
  id: string;
  pins: PositionedFestivalPin[];
  position: google.maps.LatLngLiteral;
  highestCategory: ScreeningCategory;
  categoryCounts: Record<ScreeningCategory, number>;
  isCoLocated: boolean;
}

interface PlacePredictionItem {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  prediction: google.maps.places.PlacePrediction;
}

interface FestivalWorldMapProps {
  projects?: project[];
  embedded?: boolean;
  externalProvider?: boolean;
  mapDomId?: string;
  focusedPinId?: string | null;
  onRequestEditPin?: (pinId: string) => void;
  onAddVenueClick?: () => void;
}

const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const WORLD_CENTER: google.maps.LatLngLiteral = { lat: 24, lng: 12 };
const WORLD_ZOOM = 2;
const CLUSTER_RADIUS_PX = 56;
const COLOCATED_RADIUS_PX = 6;
const MAX_CLUSTER_ZOOM = 12;

const CATEGORY_TIER: Record<ScreeningCategory, number> = {
  award: 3,
  selection: 2,
  screening: 1,
};

const CATEGORY_META: Record<
  ScreeningCategory,
  {
    label: string;
    markerClass: string;
    clusterBorderClass: string;
    pulseClass: string;
    dotClass: string;
    textClass: string;
  }
> = {
  award: {
    label: 'Award Winner',
    markerClass: 'bg-amber-500 border-amber-100',
    clusterBorderClass: 'border-amber-400',
    pulseClass: 'festival-pin-pulse-award',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-400',
  },
  selection: {
    label: 'Official Selection',
    markerClass: 'bg-accent border-[#ffe4dc]',
    clusterBorderClass: 'border-accent',
    pulseClass: 'festival-pin-pulse-selection',
    dotClass: 'bg-accent',
    textClass: 'text-accent',
  },
  screening: {
    label: 'Screening',
    markerClass: 'bg-ink border-[#0c0c0e]',
    clusterBorderClass: 'border-ink',
    pulseClass: 'festival-pin-pulse-screening',
    dotClass: 'bg-ink',
    textClass: 'text-ink',
  },
};

function latLngToWorldPx(pos: google.maps.LatLngLiteral, zoom: number): { x: number; y: number; scale: number } {
  const scale = 256 * Math.pow(2, zoom);
  const sinLat = Math.sin((pos.lat * Math.PI) / 180);
  const clamped = Math.min(0.9999, Math.max(-0.9999, sinLat));
  const x = ((pos.lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI)) * scale;
  return { x, y, scale };
}

function buildPinClusters(
  items: PositionedFestivalPin[],
  zoom: number,
  enabled: boolean
): PinCluster[] {
  if (items.length === 0) return [];
  const safeZoom = Number.isFinite(zoom) ? zoom : WORLD_ZOOM;
  const radiusPx = !enabled || safeZoom > MAX_CLUSTER_ZOOM ? COLOCATED_RADIUS_PX : CLUSTER_RADIUS_PX;

  const sorted = [...items].sort((a, b) => {
    const tierDiff = CATEGORY_TIER[b.pin.category] - CATEGORY_TIER[a.pin.category];
    if (tierDiff !== 0) return tierDiff;
    return b.pin.year - a.pin.year || a.pin.festivalName.localeCompare(b.pin.festivalName);
  });

  const groups: Array<{
    members: PositionedFestivalPin[];
    centerPx: { x: number; y: number; scale: number };
    refLng: number;
    sumLat: number;
    sumLngOffset: number;
  }> = [];

  for (const item of sorted) {
    const px = latLngToWorldPx(item.position, safeZoom);
    let matched: (typeof groups)[number] | null = null;
    let bestDist = Infinity;

    for (const group of groups) {
      const rawDx = Math.abs(px.x - group.centerPx.x);
      const dx = Math.min(rawDx, px.scale - rawDx);
      const dy = px.y - group.centerPx.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= radiusPx && dist < bestDist) {
        bestDist = dist;
        matched = group;
      }
    }

    if (matched) {
      matched.members.push(item);
      let lngDelta = item.position.lng - matched.refLng;
      if (lngDelta > 180) lngDelta -= 360;
      if (lngDelta < -180) lngDelta += 360;
      matched.sumLat += item.position.lat;
      matched.sumLngOffset += lngDelta;
      const avgLat = matched.sumLat / matched.members.length;
      const avgLngRaw = matched.refLng + matched.sumLngOffset / matched.members.length;
      const avgLng = ((((avgLngRaw + 180) % 360) + 360) % 360) - 180;
      matched.centerPx = latLngToWorldPx({ lat: avgLat, lng: avgLng }, safeZoom);
    } else {
      groups.push({
        members: [item],
        centerPx: px,
        refLng: item.position.lng,
        sumLat: item.position.lat,
        sumLngOffset: 0,
      });
    }
  }

  return groups.map((group) => {
    const count = group.members.length;
    const avgLat = group.sumLat / count;
    const avgLngRaw = group.refLng + group.sumLngOffset / count;
    const avgLng = ((((avgLngRaw + 180) % 360) + 360) % 360) - 180;

    let maxLatSpan = 0;
    let maxLngSpan = 0;
    const categoryCounts: Record<ScreeningCategory, number> = {
      award: 0,
      selection: 0,
      screening: 0,
    };
    let highestCategory: ScreeningCategory = 'screening';

    for (const member of group.members) {
      categoryCounts[member.pin.category] += 1;
      if (CATEGORY_TIER[member.pin.category] > CATEGORY_TIER[highestCategory]) {
        highestCategory = member.pin.category;
      }
      maxLatSpan = Math.max(maxLatSpan, Math.abs(member.position.lat - avgLat));
      let lngDiff = Math.abs(member.position.lng - avgLng);
      if (lngDiff > 180) lngDiff = 360 - lngDiff;
      maxLngSpan = Math.max(maxLngSpan, lngDiff);
    }

    const memberIds = group.members.map((m) => m.pin.id).sort().join('|');
    return {
      id: count === 1 ? group.members[0].pin.id : `cluster-${memberIds}`,
      pins: group.members,
      position: count === 1 ? group.members[0].position : { lat: avgLat, lng: avgLng },
      highestCategory,
      categoryCounts,
      isCoLocated: maxLatSpan < 0.02 && maxLngSpan < 0.02,
    };
  });
}

function getPulseDelayClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 97;
  }
  return `festival-pulse-delay-${hash % 4}`;
}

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
  onEdit,
}: {
  pin: StoredFestivalPin;
  position: google.maps.LatLngLiteral;
  isSelected: boolean;
  isAdmin: boolean;
  onSelect: (id: string) => void;
  onCloseInfo: () => void;
  onRemove: (id: string) => void;
  onEdit?: (id: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const meta = CATEGORY_META[pin.category];
  const delayClass = getPulseDelayClass(pin.id);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${pin.festivalName} — ${pin.filmTitle}`}
        zIndex={isSelected ? 30 : pin.category === 'award' ? 14 : 9}
        onClick={() => onSelect(pin.id)}
      >
        <div className="relative flex items-center justify-center w-7 h-7">
          <span
            aria-hidden="true"
            className={`festival-pin-pulse ${meta.pulseClass} ${
              isSelected ? 'festival-pin-pulse-selected' : delayClass
            }`}
          />
          {isSelected && (
            <span
              aria-hidden="true"
              className={`festival-pin-pulse festival-pin-pulse-selected festival-pin-pulse-ring-b ${meta.pulseClass}`}
            />
          )}
          <button
            type="button"
            aria-label={`${pin.festivalName}, ${pin.locationLabel} (${meta.label})`}
            className={`relative z-10 flex items-center justify-center w-7 h-7 border-2 rotate-45 shadow-lg transition-transform duration-150 cursor-pointer ${
              meta.markerClass
            } ${isSelected ? 'scale-125' : 'hover:scale-115'}`}
          >
            <span className="-rotate-45 flex items-center justify-center text-[#0c0c0e]">
              {pin.category === 'award' ? (
                <Award size={12} strokeWidth={2.4} aria-hidden="true" />
              ) : (
                <span className="w-1.5 h-1.5 bg-[#0c0c0e]" />
              )}
            </span>
          </button>
        </div>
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
              <div className="mt-2.5 flex items-center gap-3">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(pin.id)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-700 hover:text-[#d93600] transition-colors cursor-pointer"
                  >
                    <Edit3 size={10} aria-hidden="true" />
                    <span>Edit Pin</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(pin.id)}
                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 hover:text-red-600 transition-colors cursor-pointer"
                >
                  <Trash2 size={10} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function ClusterMarkerItem({
  cluster,
  isOpen,
  selectedPinId,
  isAdmin,
  onClusterClick,
  onSelectMemberPin,
  onClearMemberPin,
  onCloseInfo,
  onRemove,
  onEdit,
}: {
  cluster: PinCluster;
  isOpen: boolean;
  selectedPinId: string | null;
  isAdmin: boolean;
  onClusterClick: (cluster: PinCluster) => void;
  onSelectMemberPin: (pinId: string) => void;
  onClearMemberPin: () => void;
  onCloseInfo: () => void;
  onRemove: (id: string) => void;
  onEdit?: (id: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const meta = CATEGORY_META[cluster.highestCategory];
  const count = cluster.pins.length;
  const delayClass = getPulseDelayClass(cluster.id);
  const selectedMember = selectedPinId
    ? cluster.pins.find((m) => m.pin.id === selectedPinId)?.pin || null
    : null;
  const showInfo = isOpen || Boolean(selectedMember);

  const summaryParts: string[] = [];
  if (cluster.categoryCounts.award > 0) {
    summaryParts.push(`${cluster.categoryCounts.award} award`);
  }
  if (cluster.categoryCounts.selection > 0) {
    summaryParts.push(`${cluster.categoryCounts.selection} selection`);
  }
  if (cluster.categoryCounts.screening > 0) {
    summaryParts.push(`${cluster.categoryCounts.screening} screening`);
  }

  const sizeClass = count >= 5 ? 'w-10 h-10' : 'w-9 h-9';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={cluster.position}
        title={`${count} festival screenings (${summaryParts.join(', ')})`}
        zIndex={showInfo ? 28 : 16 + Math.min(count, 8)}
        onClick={() => onClusterClick(cluster)}
      >
        <div className={`relative flex items-center justify-center ${sizeClass}`}>
          <span
            aria-hidden="true"
            className={`festival-cluster-pulse ${meta.pulseClass} ${delayClass}`}
          />
          <button
            type="button"
            aria-label={`Cluster of ${count} festival screenings: ${summaryParts.join(', ')}`}
            className={`relative z-10 flex items-center justify-center ${sizeClass} bg-[#121215]/95 border-2 ${meta.clusterBorderClass} rotate-45 shadow-xl transition-transform duration-150 hover:scale-110 cursor-pointer ${
              showInfo ? 'scale-115' : ''
            }`}
          >
            <span className="-rotate-45 flex flex-col items-center justify-center leading-none">
              <span className={`font-mono text-xs font-bold tabular-nums ${meta.textClass}`}>
                {count}
              </span>
            </span>
          </button>
        </div>
      </AdvancedMarker>

      {showInfo && marker && (
        <InfoWindow anchor={marker} maxWidth={290} onCloseClick={onCloseInfo}>
          {selectedMember ? (
            <div className="p-1 text-neutral-900 font-sans">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] font-semibold text-[#d93600]">
                  {CATEGORY_META[selectedMember.category].label} · {selectedMember.year}
                </span>
                <button
                  type="button"
                  onClick={onClearMemberPin}
                  className="font-mono text-[9px] uppercase tracking-[0.08em] text-neutral-500 hover:text-neutral-900 underline cursor-pointer"
                >
                  All ({count})
                </button>
              </div>
              <h4 className="font-bold text-sm leading-snug text-neutral-950">
                {selectedMember.festivalName}
              </h4>
              <p className="text-[11px] text-neutral-600 mt-0.5 leading-snug">
                {selectedMember.locationLabel}
              </p>
              <div className="mt-2 pt-2 border-t border-neutral-200 space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-neutral-800">
                  Film: <span className="font-semibold">{selectedMember.filmTitle}</span>
                </p>
                {selectedMember.awardNote && (
                  <p className="text-[11px] text-neutral-700 leading-snug">
                    {selectedMember.awardNote}
                  </p>
                )}
              </div>
              {isAdmin && (
                <div className="mt-2.5 flex items-center gap-3">
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(selectedMember.id)}
                      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-700 hover:text-[#d93600] transition-colors cursor-pointer"
                    >
                      <Edit3 size={10} aria-hidden="true" />
                      <span>Edit Pin</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(selectedMember.id)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <Trash2 size={10} aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="p-1 text-neutral-900 font-sans">
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-neutral-200">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] font-semibold text-neutral-950">
                  {count} Screenings Clustered
                </span>
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-neutral-500">
                  {summaryParts.join(' · ')}
                </span>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-neutral-200">
                {cluster.pins.map(({ pin }) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => onSelectMemberPin(pin.id)}
                    className="w-full text-left py-1.5 px-1 hover:bg-neutral-100 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#d93600] font-semibold">
                        {CATEGORY_META[pin.category].label}
                      </span>
                      <span className="font-mono text-[9px] text-neutral-500 tabular-nums">
                        {pin.year}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-neutral-950 leading-snug">
                      {pin.festivalName}
                    </p>
                    <p className="text-[10px] text-neutral-600 truncate">
                      {pin.filmTitle} · {pin.locationLabel}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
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
  embedded = false,
  mapDomId = 'festival-world-map',
  focusedPinId = null,
  onRequestEditPin,
  onAddVenueClick,
}: {
  projects: project[];
  pins: StoredFestivalPin[];
  isAdmin: boolean;
  pinsLoading: boolean;
  embedded?: boolean;
  mapDomId?: string;
  focusedPinId?: string | null;
  onRequestEditPin?: (pinId: string) => void;
  onAddVenueClick?: () => void;
}) {
  const apiStatus = useApiLoadingStatus();
  const map = useMap(mapDomId);
  const placesLib = useMapsLibrary('places');

  const [positionsByPlaceId, setPositionsByPlaceId] = useState<
    Record<string, google.maps.LatLngLiteral>
  >({});
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [openClusterId, setOpenClusterId] = useState<string | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(WORLD_ZOOM);
  const [clusteringEnabled, setClusteringEnabled] = useState<boolean>(true);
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

  const positionedPins = useMemo<PositionedFestivalPin[]>(() => {
    const list: PositionedFestivalPin[] = [];
    for (const pin of filteredPins) {
      const coords = positionsByPlaceId[pin.placeId];
      if (coords) {
        list.push({ pin, position: coords });
      }
    }
    return list;
  }, [filteredPins, positionsByPlaceId]);

  const mapClusters = useMemo(
    () => buildPinClusters(positionedPins, currentZoom, clusteringEnabled),
    [positionedPins, currentZoom, clusteringEnabled]
  );

  const activeClusterCount = useMemo(
    () => mapClusters.filter((cluster) => cluster.pins.length > 1).length,
    [mapClusters]
  );

  useEffect(() => {
    if (!focusedPinId) return;
    const match = pins.find((p) => p.id === focusedPinId);
    if (!match) return;
    setFilterCategory('all');
    setOpenClusterId(null);
    setSelectedPinId(match.id);
    const coords = positionsByPlaceId[match.placeId];
    if (map && coords) {
      map.panTo(coords);
      map.setZoom(Math.max(map.getZoom() || WORLD_ZOOM, 8));
    }
  }, [focusedPinId, pins, positionsByPlaceId, map]);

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
    setOpenClusterId(null);
    setSelectedPinId(pin.id);
    const coords = positionsByPlaceId[pin.placeId];
    if (map && coords) {
      map.panTo(coords);
      map.setZoom(Math.max(map.getZoom() || WORLD_ZOOM, 8));
    }
  };

  const handleClusterClick = useCallback(
    (cluster: PinCluster) => {
      setSelectedPinId(null);
      if (cluster.isCoLocated || currentZoom >= MAX_CLUSTER_ZOOM) {
        setOpenClusterId(cluster.id);
        if (map) {
          map.panTo(cluster.position);
        }
        return;
      }

      setOpenClusterId(null);
      if (map && typeof google !== 'undefined') {
        const bounds = new google.maps.LatLngBounds();
        for (const member of cluster.pins) {
          bounds.extend(member.position);
        }
        const prevZoom = map.getZoom() ?? currentZoom;
        map.fitBounds(bounds, 72);
        window.setTimeout(() => {
          const nextZoom = map.getZoom();
          if (typeof nextZoom === 'number' && nextZoom <= prevZoom) {
            map.setZoom(Math.min(MAX_CLUSTER_ZOOM + 1, prevZoom + 2));
          }
        }, 120);
      } else {
        setOpenClusterId(cluster.id);
      }
    },
    [currentZoom, map]
  );

  const handleResetWorldView = () => {
    setSelectedPinId(null);
    setOpenClusterId(null);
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

  const mapHeightClass = embedded
    ? 'h-[360px] sm:h-[400px] lg:h-[430px]'
    : 'h-[420px] sm:h-[460px] lg:h-[520px]';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border border-ink-faint bg-[#121215]">
      {/* Map Viewport Column (explicit height so map never collapses) */}
      <div
        className={`lg:col-span-8 relative border-b lg:border-b-0 lg:border-r border-ink-faint bg-[#0c0c0e] ${mapHeightClass}`}
      >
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
            id={mapDomId}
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
            onZoomChanged={(ev) => {
              const nextZoom = ev.map.getZoom();
              if (typeof nextZoom === 'number') {
                setCurrentZoom(nextZoom);
              }
            }}
            onIdle={(ev) => {
              const nextZoom = ev.map.getZoom();
              if (typeof nextZoom === 'number') {
                setCurrentZoom(nextZoom);
              }
            }}
            style={{ width: '100%', height: '100%' }}
          >
            {mapClusters.map((cluster) =>
              cluster.pins.length === 1 ? (
                <FestivalMarkerItem
                  key={cluster.pins[0].pin.id}
                  pin={cluster.pins[0].pin}
                  position={cluster.position}
                  isSelected={selectedPinId === cluster.pins[0].pin.id}
                  isAdmin={isAdmin}
                  onSelect={(id) => {
                    setOpenClusterId(null);
                    setSelectedPinId(id);
                  }}
                  onCloseInfo={() => setSelectedPinId(null)}
                  onRemove={(id) => void handleRemovePin(id)}
                  onEdit={onRequestEditPin}
                />
              ) : (
                <ClusterMarkerItem
                  key={cluster.id}
                  cluster={cluster}
                  isOpen={openClusterId === cluster.id}
                  selectedPinId={selectedPinId}
                  isAdmin={isAdmin}
                  onClusterClick={handleClusterClick}
                  onSelectMemberPin={(pinId) => {
                    setOpenClusterId(cluster.id);
                    setSelectedPinId(pinId);
                  }}
                  onClearMemberPin={() => {
                    setSelectedPinId(null);
                    setOpenClusterId(cluster.id);
                  }}
                  onCloseInfo={() => {
                    setSelectedPinId(null);
                    setOpenClusterId(null);
                  }}
                  onRemove={(id) => void handleRemovePin(id)}
                  onEdit={onRequestEditPin}
                />
              )
            )}
          </GoogleMap>
        )}

        {/* Map Top-Right Utility Controls */}
        {!mapsFailed && (
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            {filteredPins.length >= 2 && (
              <button
                type="button"
                aria-pressed={clusteringEnabled}
                onClick={() => {
                  setOpenClusterId(null);
                  setClusteringEnabled((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 border transition-colors font-mono text-[0.6rem] uppercase tracking-[0.12em] backdrop-blur-xs cursor-pointer ${
                  clusteringEnabled
                    ? 'bg-[#0c0c0e]/92 border-accent/70 text-accent hover:bg-accent hover:text-ink'
                    : 'bg-[#0c0c0e]/90 border-ink-faint text-ink-dim hover:border-ink hover:text-ink'
                }`}
              >
                <Layers size={11} aria-hidden="true" />
                <span>{clusteringEnabled ? 'Clustering On' : 'Spread Pins'}</span>
              </button>
            )}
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
            {clusteringEnabled && activeClusterCount > 0 && (
              <span className="inline-flex items-center gap-1.5 pl-2 border-l border-ink-faint text-ink/85 tabular-nums">
                <Layers size={10} className="text-accent" aria-hidden="true" />
                <span>
                  {activeClusterCount} {activeClusterCount === 1 ? 'Cluster' : 'Clusters'}
                </span>
              </span>
            )}
          </div>

          {isAdmin && pins.length === 0 && !addFormOpen && (
            <button
              type="button"
              onClick={() => {
                if (embedded && onAddVenueClick) {
                  onAddVenueClick();
                } else {
                  setAddFormOpen(true);
                }
              }}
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

export default function FestivalWorldMap({
  projects = [],
  embedded = false,
  externalProvider = false,
  mapDomId = 'festival-world-map',
  focusedPinId = null,
  onRequestEditPin,
  onAddVenueClick,
}: FestivalWorldMapProps) {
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

  const mapContent = apiKey ? (
    externalProvider ? (
      <FestivalMapInner
        projects={projects}
        pins={pins}
        isAdmin={isAdmin}
        pinsLoading={pinsLoading}
        embedded={embedded}
        mapDomId={mapDomId}
        focusedPinId={focusedPinId}
        onRequestEditPin={onRequestEditPin}
        onAddVenueClick={onAddVenueClick}
      />
    ) : (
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
          embedded={embedded}
          mapDomId={mapDomId}
          focusedPinId={focusedPinId}
          onRequestEditPin={onRequestEditPin}
          onAddVenueClick={onAddVenueClick}
        />
      </APIProvider>
    )
  ) : (
    <div className="border border-ink-faint bg-[#121215] p-6 font-mono text-xs text-ink-dim">
      Google Maps API key is not configured. Verified selections and releases are listed above.
    </div>
  );

  if (embedded) {
    return mapContent;
  }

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
      <div className="print:hidden">{mapContent}</div>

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
