import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  Car,
  Clock,
  Footprints,
  GraduationCap,
  Home,
  IdCard,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  Radio,
  Repeat,
  RotateCcw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatMad, resolveHubName, resolveStopLabel, TRANSLATIONS } from '../i18n';
import type {
  BusLine,
  BusStop,
  GeoPoint,
  Lang,
  MapPickMode,
  NearMeResult,
  OsmStop,
  ReachMapResult,
  ReachMode,
  StopLandmarksMap,
  TaxiStand,
  TripItinerary,
  TripLeg,
} from '../types/transit';
import { buildShareUrl } from '../utils/deepLink';
import { getMoroccanContextWarnings } from '../utils/moroccoContext';
import {
  POPULAR_DESTINATIONS,
  readSavedPlaces,
  removeSavedPlace,
  SAVED_PLACES_EVENT,
  saveSavedPlace,
  type SavedPlaceSlot,
  type SavedPlacesMap,
} from '../utils/savedPlaces';
import { buildOfflineSearchPlaces, formatSelectedPointLabel } from '../utils/stopSearch';
import { formatDistanceKm } from '../utils/transitGeo';
import { getLineServiceStatus } from '../utils/transitSchedule';
import { resolveStopLandmark } from '../utils/stopLandmarks';
import { computeSunSideForGeometry } from '../utils/sunSide';
import { BUDGET_THRESHOLDS, TIME_THRESHOLDS } from '../utils/reachMap';
import { computeTaxiComparison, findNearestTaxiStand } from '../utils/taxiCompare';
import type { WalkGraph } from '../utils/walkGraph';
import type { TetouanWeather } from '../hooks/useTetouanWeather';
import { BidiText, LineBadge } from './BidiText';
import { ConductorCardModal } from './ConductorCardModal';
import { ContextNoticeStrip } from './ContextNoticeStrip';
import { ShareButton } from './ShareButton';
import { StopSearchInput } from './StopSearchInput';

interface TripPlannerProps {
  lang: Lang;
  lines: BusLine[];
  osmStops: OsmStop[];
  pickMode: MapPickMode;
  onSetPickMode: (mode: MapPickMode) => void;
  nearMeResult: NearMeResult | null;
  onSetNearMePoint: (pt: GeoPoint | null) => void;
  onFocusNearStop: (stop: BusStop) => void;
  originPoint: GeoPoint | null;
  destinationPoint: GeoPoint | null;
  onSetOriginPoint: (pt: GeoPoint | null) => void;
  onSetDestinationPoint: (pt: GeoPoint | null) => void;
  itineraries: TripItinerary[];
  selectedItineraryIndex: number;
  onSelectItineraryIndex: (idx: number) => void;
  onOpenLine: (line: BusLine) => void;
  onStartRideItinerary: (itinerary: TripItinerary) => void;
  onViewItineraryOnMap?: () => void;
  weather?: TetouanWeather | null;
  stopLandmarks?: StopLandmarksMap;
  taxiStands?: TaxiStand[];
  walkGraph?: WalkGraph | null;
  preferFlatWalk?: boolean;
  onTogglePreferFlatWalk?: () => void;
  onFocusPoint?: (point: GeoPoint) => void;
  reachMode?: ReachMode;
  reachThreshold?: number;
  reachResult?: ReachMapResult | null;
  onSetReachOrigin?: (pt: GeoPoint | null) => void;
  onChangeReachMode?: (mode: ReachMode) => void;
  onChangeReachThreshold?: (threshold: number) => void;
  onSelectReachDestination?: (pt: GeoPoint) => void;
}

function TerrainBadges({
  gainMeters = 0,
  lossMeters = 0,
  hasStairs = false,
  stairsLabel,
}: {
  gainMeters?: number;
  lossMeters?: number;
  hasStairs?: boolean;
  stairsLabel: string;
}) {
  const showGain = gainMeters >= 8;
  const showLoss = lossMeters >= 8;
  if (!showGain && !showLoss && !hasStairs) return null;

  return (
    <span className="inline-flex items-center gap-1 flex-wrap text-[10px] font-medium tabular-nums">
      {showGain && (
        <span
          dir="ltr"
          className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 leading-none"
        >
          ↗ +{gainMeters}m
        </span>
      )}
      {showLoss && (
        <span
          dir="ltr"
          className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[#018A5B] dark:text-[#34D399] leading-none"
        >
          ↘ -{lossMeters}m
        </span>
      )}
      {hasStairs && (
        <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 leading-none">
          {stairsLabel}
        </span>
      )}
    </span>
  );
}

export function TripPlanner({
  lang,
  lines,
  osmStops,
  pickMode,
  onSetPickMode,
  nearMeResult,
  onSetNearMePoint,
  onFocusNearStop,
  originPoint,
  destinationPoint,
  onSetOriginPoint,
  onSetDestinationPoint,
  itineraries,
  selectedItineraryIndex,
  onSelectItineraryIndex,
  onOpenLine,
  onStartRideItinerary,
  onViewItineraryOnMap,
  weather = null,
  stopLandmarks,
  taxiStands = [],
  walkGraph = null,
  preferFlatWalk = false,
  onTogglePreferFlatWalk,
  onFocusPoint,
  reachMode = 'time',
  reachThreshold = 25,
  reachResult = null,
  onSetReachOrigin,
  onChangeReachMode,
  onChangeReachThreshold,
  onSelectReachDestination,
}: TripPlannerProps) {
  const t = TRANSLATIONS[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [locating, setLocating] = useState(false);
  const [originLocating, setOriginLocating] = useState(false);
  const [reachLocating, setReachLocating] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [conductorLeg, setConductorLeg] = useState<TripLeg | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [savedPlaces, setSavedPlaces] = useState<SavedPlacesMap>(readSavedPlaces);
  const [editingSlot, setEditingSlot] = useState<SavedPlaceSlot | null>(null);
  const [commuteSlotLocating, setCommuteSlotLocating] = useState<SavedPlaceSlot | null>(null);
  const [savingSlotGps, setSavingSlotGps] = useState(false);

  useEffect(() => {
    const handleSync = () => setSavedPlaces(readSavedPlaces());
    window.addEventListener(SAVED_PLACES_EVENT, handleSync);
    return () => window.removeEventListener(SAVED_PLACES_EVENT, handleSync);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const savedSlotConfigs: Array<{
    slot: SavedPlaceSlot;
    label: string;
    Icon: typeof Home;
  }> = [
    { slot: 'home', label: t.planner.slotHome, Icon: Home },
    { slot: 'university', label: t.planner.slotUniversity, Icon: GraduationCap },
    { slot: 'work', label: t.planner.slotWork, Icon: Briefcase },
  ];
  const activeEditConfig = editingSlot
    ? savedSlotConfigs.find((c) => c.slot === editingSlot) ?? null
    : null;

  const searchablePlaces = useMemo(
    () => buildOfflineSearchPlaces(lines, osmStops, lang),
    [lines, osmStops, lang],
  );

  const nearMeAllOffHours = useMemo(() => {
    if (!nearMeResult || nearMeResult.servingLines.length === 0) return false;
    return nearMeResult.servingLines.every((line) => {
      const status = getLineServiceStatus(line.first_departure, line.last_departure, now);
      return status !== null && !status.isActive;
    });
  }, [nearMeResult, now]);

  const nearMeTaxiFallback = useMemo(() => {
    if (!nearMeResult || !nearMeAllOffHours || taxiStands.length === 0) return null;
    return findNearestTaxiStand(nearMeResult.userPoint, taxiStands, walkGraph);
  }, [nearMeResult, nearMeAllOffHours, taxiStands, walkGraph]);

  const tripOriginTaxiFallback = useMemo(() => {
    if (!originPoint || taxiStands.length === 0) return null;
    return findNearestTaxiStand(originPoint, taxiStands, walkGraph);
  }, [originPoint, taxiStands, walkGraph]);

  function handleGeolocate() {
    setGeoError(false);
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onSetPickMode('none');
        onSetNearMePoint({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        });
      },
      () => {
        setLocating(false);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  function handleGeolocateOrigin() {
    setGeoError(false);
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }

    setOriginLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginLocating(false);
        onSetPickMode('none');
        onSetOriginPoint({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        });
      },
      () => {
        setOriginLocating(false);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  function handleGeolocateReach() {
    if (!onSetReachOrigin) return;
    setGeoError(false);
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }
    setReachLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setReachLocating(false);
        onSetPickMode('none');
        onSetReachOrigin({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        });
      },
      () => {
        setReachLocating(false);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  function handleSwapPoints() {
    const prevA = originPoint;
    const prevB = destinationPoint;
    onSetOriginPoint(prevB);
    onSetDestinationPoint(prevA);
  }

  function handleQuickCommute(slot: SavedPlaceSlot) {
    const saved = savedPlaces[slot];
    if (!saved) {
      setEditingSlot(slot);
      return;
    }
    setGeoError(false);
    setEditingSlot(null);
    onSetPickMode('none');
    onSetDestinationPoint(saved.point);

    if (originPoint) return;
    if (nearMeResult?.userPoint) {
      onSetOriginPoint(nearMeResult.userPoint);
      return;
    }
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }

    setCommuteSlotLocating(slot);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCommuteSlotLocating(null);
        onSetOriginPoint({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        });
      },
      () => {
        setCommuteSlotLocating(null);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  function handleSaveCurrentGpsToSlot(slot: SavedPlaceSlot) {
    setGeoError(false);
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }
    setSavingSlotGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSavingSlotGps(false);
        const pt: GeoPoint = {
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        };
        const matched = formatSelectedPointLabel(searchablePlaces, pt);
        const isRawCoords = /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(matched);
        const label = !matched || isRawCoords ? t.planner.savedPlaceGpsLabel : matched;
        setSavedPlaces(saveSavedPlace(slot, label, pt));
        setEditingSlot(null);
      },
      () => {
        setSavingSlotGps(false);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }

  return (
    <div
      dir={dir}
      className="flex flex-col h-full overflow-y-auto transit-scroll divide-y divide-[#DCE6EE] dark:divide-[#183550] bg-white dark:bg-[#081828]"
    >
      {/* Section 1: Nearest Bus Stop */}
      <section className="p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[#041626] dark:text-[#EFF6FA]">
            <LocateFixed className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#38BDF8]" strokeWidth={1.75} />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider">
              {t.planner.nearMeTitle}
            </h2>
          </div>

          {nearMeResult && (
            <button
              type="button"
              onClick={() => onSetNearMePoint(null)}
              className="text-[11px] font-medium text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] cursor-pointer"
            >
              {t.planner.clearTrip}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleGeolocate}
            disabled={locating}
            data-testid="near-me-gps"
            className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-medium bg-[#0155A6] hover:bg-[#01468A] text-white dark:bg-[#01A069] dark:hover:bg-[#018A5B] dark:text-white disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">
              {locating ? t.planner.locating : t.planner.nearMeBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSetPickMode(pickMode === 'near_me' ? 'none' : 'near_me')}
            data-testid="near-me-pick-map"
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              pickMode === 'near_me'
                ? 'bg-[#0098C8] border-[#0098C8] text-white'
                : 'bg-[#F4F8FB] border-[#DCE6EE] hover:border-[#B6CBD9] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:hover:border-[#254E74] dark:text-[#EFF6FA]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{t.planner.pickOnMapBtn}</span>
          </button>
        </div>

        {walkGraph?.hasElevationData && onTogglePreferFlatWalk && (
          <button
            type="button"
            onClick={onTogglePreferFlatWalk}
            aria-pressed={preferFlatWalk}
            data-testid="prefer-flat-walk-toggle"
            className={`w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
              preferFlatWalk
                ? 'bg-[#E6F4FA] border-[#0155A6]/50 text-[#0155A6] dark:bg-emerald-950/45 dark:border-[#34D399]/60 dark:text-[#34D399]'
                : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#4A657A] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Footprints className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.planner.preferFlatWalkLabel}</span>
            </span>
            <span
              className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                preferFlatWalk
                  ? 'bg-[#0155A6] dark:bg-[#01A069] justify-end'
                  : 'bg-[#CBDCE8] dark:bg-[#1E3D5C] justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        )}

        {geoError && (
          <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-md px-2.5 py-2">
            {t.planner.geolocationDenied}
          </p>
        )}

        {nearMeResult && (
          <div className="bg-[#F4F8FB] dark:bg-[#0D2236]/80 border border-[#DCE6EE] dark:border-[#183550] rounded-md p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
                  {t.planner.nearestStopFound}
                </div>
                <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] mt-0.5">
                  <BidiText label={resolveStopLabel(nearMeResult.nearestStop, lang)} />
                </div>
              </div>

              <div className="shrink-0 text-end">
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#0155A6] dark:text-[#38BDF8] tabular-nums">
                  <Footprints className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span dir="ltr">{nearMeResult.distanceMeters}</span>
                  <span>{t.planner.metersUnit}</span>
                </div>
                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex items-center justify-end gap-1">
                  <span dir="ltr">{nearMeResult.walkingMinutes}</span>
                  <span>{t.planner.walkMinutesUnit}</span>
                </div>
                <div className="mt-1 flex justify-end">
                  <TerrainBadges
                    gainMeters={nearMeResult.elevationGainMeters}
                    lossMeters={nearMeResult.elevationLossMeters}
                    hasStairs={nearMeResult.hasStairs}
                    stairsLabel={t.planner.stairsBadge}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#183550]">
              <div className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC] mb-1.5">
                {t.planner.linesServingStop}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {nearMeResult.servingLines.map((line) => (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => onOpenLine(line)}
                    className="cursor-pointer hover:opacity-85 transition-opacity"
                  >
                    <LineBadge number={line.number} color={line.color} size="sm" />
                  </button>
                ))}
              </div>
            </div>

            {nearMeResult.alternativeStops.length > 0 && (
              <div
                data-testid="near-me-alternatives"
                className="pt-2 border-t border-[#DCE6EE] dark:border-[#183550] space-y-2"
              >
                <div className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                  {t.planner.moreNearbyStopsTitle}
                </div>
                <div className="space-y-1.5">
                  {nearMeResult.alternativeStops.map((alt) => (
                    <div
                      key={alt.stop.id}
                      className="rounded border border-[#DCE6EE] dark:border-[#183550] bg-white/80 dark:bg-[#081828]/80 px-2.5 py-2 space-y-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => onFocusNearStop(alt.stop)}
                        className="w-full flex items-center justify-between gap-2 text-start hover:opacity-80 cursor-pointer"
                      >
                        <span className="text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] truncate">
                          <BidiText label={resolveStopLabel(alt.stop, lang)} />
                        </span>
                        <span className="shrink-0 text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex items-center gap-1">
                          <span dir="ltr">{alt.distanceMeters}</span>
                          <span>{t.planner.metersUnit}</span>
                        </span>
                      </button>

                      <div className="flex flex-wrap gap-1">
                        {alt.servingLines.map((line) => (
                          <button
                            key={line.id}
                            type="button"
                            onClick={() => onOpenLine(line)}
                            className="cursor-pointer hover:opacity-85 transition-opacity"
                          >
                            <LineBadge number={line.number} color={line.color} size="sm" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {nearMeTaxiFallback && (
              <div
                data-testid="near-me-taxi-fallback"
                className="pt-2 border-t border-[#DCE6EE] dark:border-[#183550]"
              >
                <div className="rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-900 dark:text-amber-200">
                      <Car className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      <span>{t.taxi.offHoursTitle}</span>
                    </div>
                    <div className="text-[11px] text-[#041626] dark:text-[#EFF6FA] truncate">
                      <span className="text-[#526D82] dark:text-[#85A3BC] me-1">
                        {t.taxi.offHoursNearestTaxi}:
                      </span>
                      <span className="font-medium">
                        {lang === 'ar'
                          ? nearMeTaxiFallback.stand.name_ar
                          : nearMeTaxiFallback.stand.name_en}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums inline-flex items-center gap-1">
                      <span dir="ltr">{nearMeTaxiFallback.distanceMeters}</span>
                      <span>{t.planner.metersUnit}</span>
                      <span>·</span>
                      <span dir="ltr">{nearMeTaxiFallback.walkingMinutes}</span>
                      <span>{t.explorer.minutesUnit}</span>
                      <span>{t.taxi.walkAwaySuffix}</span>
                    </div>
                  </div>
                  {onFocusPoint && (
                    <button
                      type="button"
                      onClick={() =>
                        onFocusPoint({
                          lat: nearMeTaxiFallback.stand.lat,
                          lng: nearMeTaxiFallback.stand.lng,
                        })
                      }
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#0D2236] text-[10px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      <span>{t.taxi.locateStandBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Origin to Destination Route Planner */}
      <section className="p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[#041626] dark:text-[#EFF6FA]">
            <Repeat className="w-3.5 h-3.5 text-[#01A069] dark:text-[#34D399]" strokeWidth={1.75} />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider">
              {t.planner.tripFinderTitle}
            </h2>
          </div>

          {(originPoint || destinationPoint) && (
            <div className="flex items-center gap-1">
              {originPoint && destinationPoint && (
                <ShareButton
                  lang={lang}
                  label={t.planner.shareTrip}
                  testId="share-trip-btn"
                  getSharePayload={() => ({
                    url: buildShareUrl({
                      lang,
                      mode: 'planner',
                      selectedLine: null,
                      direction: 'outbound',
                      originPoint,
                      destinationPoint,
                      nearMePoint: nearMeResult?.userPoint ?? null,
                      selectedItineraryIndex,
                    }),
                    title: t.share.tripShareTitle,
                    text: t.share.tripShareText,
                  })}
                />
              )}
              <button
                type="button"
                onClick={handleSwapPoints}
                title={t.planner.swapPoints}
                className="p-1.5 rounded-md text-[#526D82] hover:text-[#041626] hover:bg-[#F2F7FA] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetOriginPoint(null);
                  onSetDestinationPoint(null);
                }}
                title={t.planner.clearTrip}
                className="p-1.5 rounded-md text-[#526D82] hover:text-[#041626] hover:bg-[#F2F7FA] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>

        {/* Saved Personal Places (Home / University / Work) */}
        <div data-testid="saved-places-bar" className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
            {t.planner.savedPlacesTitle}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {savedSlotConfigs.map(({ slot, label, Icon }) => {
              const saved = savedPlaces[slot];
              const isEditing = editingSlot === slot;
              const isLocatingThis = commuteSlotLocating === slot;
              return (
                <div
                  key={slot}
                  className={`flex items-stretch rounded-md border transition-colors min-w-0 ${
                    isEditing
                      ? 'border-[#0155A6] dark:border-[#34D399] bg-[#EEF5F9] dark:bg-[#0D2236]'
                      : saved
                        ? 'border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]/90 hover:border-[#B6CBD9] dark:hover:border-[#254E74]'
                        : 'border-dashed border-[#CBDCE8] dark:border-[#1E3D5C] bg-white dark:bg-[#081828] hover:border-[#9EB7CA] dark:hover:border-[#2B5680]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleQuickCommute(slot)}
                    disabled={isLocatingThis}
                    data-testid={`saved-place-${slot}`}
                    title={saved ? saved.label : t.planner.savedPlaceAddHint}
                    className="flex-1 min-w-0 px-2 py-1.5 text-start flex flex-col gap-0.5 cursor-pointer disabled:opacity-60"
                  >
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA]">
                      <Icon
                        className={`w-3 h-3 shrink-0 ${
                          saved
                            ? 'text-[#01A069] dark:text-[#34D399]'
                            : 'text-[#526D82] dark:text-[#85A3BC]'
                        }`}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                      {isLocatingThis
                        ? t.planner.locating
                        : saved
                          ? saved.label
                          : t.planner.savedPlaceAddHint}
                    </span>
                  </button>

                  {saved && (
                    <button
                      type="button"
                      onClick={() => setEditingSlot(isEditing ? null : slot)}
                      aria-label={`${t.planner.savedPlaceEditAria} (${label})`}
                      title={t.planner.savedPlaceEditAria}
                      data-testid={`saved-place-edit-${slot}`}
                      className="px-1.5 border-s border-[#E6EFF5] dark:border-[#142B42] text-[#7C97AE] hover:text-[#041626] dark:text-[#6B8BA5] dark:hover:text-[#EFF6FA] inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Pencil className="w-2.5 h-2.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {editingSlot && activeEditConfig && (
            <div
              data-testid="saved-place-editor"
              className="rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA]">
                  <activeEditConfig.Icon
                    className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#34D399]"
                    strokeWidth={1.75}
                  />
                  <span>{activeEditConfig.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingSlot(null)}
                  aria-label={t.planner.savedPlaceCancel}
                  className="p-0.5 rounded text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <StopSearchInput
                lang={lang}
                value={savedPlaces[editingSlot]?.point ?? null}
                places={searchablePlaces}
                placeholder={t.planner.savedPlaceSearchPlaceholder}
                testId={`saved-place-search-${editingSlot}`}
                onSelectPoint={(pt) => {
                  if (!pt) return;
                  const lbl = formatSelectedPointLabel(searchablePlaces, pt) || activeEditConfig.label;
                  setSavedPlaces(saveSavedPlace(editingSlot, lbl, pt));
                  setEditingSlot(null);
                }}
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveCurrentGpsToSlot(editingSlot)}
                  disabled={savingSlotGps}
                  data-testid="saved-place-use-gps"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] hover:border-[#0155A6] dark:hover:border-[#34D399] text-[11px] font-medium text-[#0155A6] dark:text-[#34D399] disabled:opacity-60 cursor-pointer"
                >
                  <Navigation className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span>{savingSlotGps ? t.planner.locating : t.planner.savedPlaceUseGps}</span>
                </button>

                {savedPlaces[editingSlot] && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedPlaces(removeSavedPlace(editingSlot));
                      setEditingSlot(null);
                    }}
                    data-testid="saved-place-remove"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                    <span>{t.planner.savedPlaceRemove}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Origin (A) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#4A657A] dark:text-[#85A3BC]">
            <span className="flex items-center gap-1.5 font-medium">
              <span
                dir="ltr"
                className="w-4 h-4 rounded-full bg-[#01A069] text-white text-[9px] font-bold inline-flex items-center justify-center"
              >
                A
              </span>
              <span>{t.planner.originLabel}</span>
            </span>
            {originPoint && (
              <span dir="ltr" className="text-[10px] font-mono tabular-nums text-[#7C97AE] dark:text-[#6B8BA5]">
                {`${originPoint.lat.toFixed(4)}, ${originPoint.lng.toFixed(4)}`}
              </span>
            )}
          </div>

          <div className="flex gap-1.5">
            <StopSearchInput
              lang={lang}
              value={originPoint}
              places={searchablePlaces}
              placeholder={t.planner.searchOriginPlaceholder}
              testId="trip-origin-input"
              onSelectPoint={(pt) => onSetOriginPoint(pt)}
            />

            <button
              type="button"
              onClick={handleGeolocateOrigin}
              disabled={originLocating}
              data-testid="trip-origin-gps"
              title={t.planner.useMyLocationOrigin}
              aria-label={t.planner.useMyLocationOrigin}
              className="shrink-0 px-2.5 py-2 rounded-md text-xs font-medium border bg-[#F4F8FB] border-[#DCE6EE] hover:border-[#B6CBD9] text-[#0155A6] dark:bg-[#0D2236] dark:border-[#183550] dark:hover:border-[#254E74] dark:text-[#38BDF8] disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center"
            >
              <Navigation
                className={`w-3.5 h-3.5 ${originLocating ? 'animate-pulse' : ''}`}
                strokeWidth={1.75}
              />
            </button>

            <button
              type="button"
              onClick={() =>
                onSetPickMode(pickMode === 'trip_origin' ? 'none' : 'trip_origin')
              }
              data-testid="trip-pick-a"
              title={t.planner.pickPointA}
              className={`shrink-0 px-2.5 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                pickMode === 'trip_origin'
                  ? 'bg-[#01A069] border-[#01A069] text-white'
                  : 'bg-[#F4F8FB] border-[#DCE6EE] hover:border-[#B6CBD9] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:hover:border-[#254E74] dark:text-[#EFF6FA]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span dir="ltr">A</span>
            </button>
          </div>
        </div>

        {/* Destination (B) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#4A657A] dark:text-[#85A3BC]">
            <span className="flex items-center gap-1.5 font-medium">
              <span
                dir="ltr"
                className="w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold inline-flex items-center justify-center"
              >
                B
              </span>
              <span>{t.planner.destinationLabel}</span>
            </span>
            {destinationPoint && (
              <span dir="ltr" className="text-[10px] font-mono tabular-nums text-[#7C97AE] dark:text-[#6B8BA5]">
                {`${destinationPoint.lat.toFixed(4)}, ${destinationPoint.lng.toFixed(4)}`}
              </span>
            )}
          </div>

          <div className="flex gap-1.5">
            <StopSearchInput
              lang={lang}
              value={destinationPoint}
              places={searchablePlaces}
              placeholder={t.planner.searchDestPlaceholder}
              testId="trip-dest-input"
              onSelectPoint={(pt) => onSetDestinationPoint(pt)}
            />

            <button
              type="button"
              onClick={() =>
                onSetPickMode(pickMode === 'trip_destination' ? 'none' : 'trip_destination')
              }
              data-testid="trip-pick-b"
              title={t.planner.pickPointB}
              className={`shrink-0 px-2.5 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                pickMode === 'trip_destination'
                  ? 'bg-rose-600 border-rose-600 text-white'
                  : 'bg-[#F4F8FB] border-[#DCE6EE] hover:border-[#B6CBD9] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:hover:border-[#254E74] dark:text-[#EFF6FA]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span dir="ltr">B</span>
            </button>
          </div>

          {!destinationPoint && (
            <div data-testid="popular-destinations" className="pt-1 space-y-1.5">
              <div className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                {t.planner.popularDestinationsTitle}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_DESTINATIONS.map((dest) => (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => {
                      onSetPickMode('none');
                      onSetDestinationPoint(dest.point);
                    }}
                    data-testid={`popular-dest-${dest.id}`}
                    className="px-2 py-1 rounded-full border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-[#0155A6] dark:hover:border-[#34D399] hover:text-[#0155A6] dark:hover:text-[#34D399] text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? dest.name_ar : dest.name_en}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Empty / Prompt State */}
        {(!originPoint || !destinationPoint) && (
          <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] leading-relaxed pt-1">
            {t.planner.promptSelectPoints}
          </p>
        )}

        {originPoint && destinationPoint && itineraries.length === 0 && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-md p-2.5 text-xs text-amber-800 dark:text-amber-300">
            {t.planner.noRouteFound}
          </div>
        )}

        {/* Itineraries List */}
        {itineraries.length > 0 && (
          <div className="space-y-2 pt-1">
            {itineraries.map((itinerary, idx) => {
              const active = idx === selectedItineraryIndex;
              const legStatuses = itinerary.legs.map((leg) => ({
                line: leg.line,
                status: getLineServiceStatus(
                  leg.line.first_departure,
                  leg.line.last_departure,
                  now,
                ),
              }));
              const endedLeg = legStatuses.find((entry) => entry.status && !entry.status.isActive);
              const endingSoonLeg = !endedLeg
                ? legStatuses.find((entry) => entry.status && entry.status.isEndingSoon)
                : undefined;
              const contextWarnings = active
                ? getMoroccanContextWarnings({
                    lineNumbers: itinerary.legs.map((l) => l.line.number),
                    weather,
                    now,
                  })
                : [];
              const taxiComparison =
                active && taxiStands.length > 0
                  ? computeTaxiComparison(itinerary, taxiStands, walkGraph, now)
                  : null;

              return (
                <div
                  key={`${itinerary.type}-${itinerary.legs.map((l) => l.line.id).join('-')}-${idx}`}
                  onClick={() => onSelectItineraryIndex(idx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectItineraryIndex(idx);
                    }
                  }}
                  data-testid={`itinerary-option-${idx}`}
                  className={`rounded-md border transition-colors cursor-pointer overflow-hidden ${
                    active
                      ? 'bg-white dark:bg-[#0B1D2E] border-[#0155A6] dark:border-[#34D399]'
                      : 'bg-[#F4F8FB] dark:bg-[#0D2236]/50 border-[#DCE6EE] dark:border-[#183550] hover:border-[#B6CBD9] dark:hover:border-[#254E74]'
                  }`}
                >
                  {/* Itinerary Summary Header */}
                  <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-b border-[#DCE6EE] dark:border-[#183550]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          itinerary.type === 'direct'
                            ? 'bg-emerald-50 text-[#018A5B] border-emerald-200 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-800/70'
                            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70'
                        }`}
                      >
                        {itinerary.type === 'direct'
                          ? t.planner.directRouteBadge
                          : t.planner.transferRouteBadge}
                      </span>
                      {itinerary.legs.map((leg, lIdx) => (
                        <span
                          key={`${leg.line.id}-${lIdx}`}
                          className="inline-flex items-center gap-1"
                        >
                          {lIdx > 0 && <span className="text-[#85A3BC] text-xs">+</span>}
                          <LineBadge number={leg.line.number} color={leg.line.color} size="sm" />
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        data-testid={`itinerary-distance-${idx}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#F4F8FB] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC] tabular-nums"
                      >
                        <span dir="ltr">{formatDistanceKm(itinerary.totalDistanceMeters)}</span>
                        <span>{t.explorer.kmUnit}</span>
                      </span>

                      <span
                        title={t.planner.estimatedTimeLabel}
                        data-testid={`itinerary-duration-${idx}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold text-[#0155A6] dark:text-[#34D399] tabular-nums"
                      >
                        <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span dir="ltr">~{itinerary.totalMinutes}</span>
                        <span>{t.explorer.minutesUnit}</span>
                      </span>

                      <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums flex items-center gap-1">
                        <span dir="ltr">{formatMad(itinerary.totalFareMad)}</span>
                        <span className="text-[11px] text-[#526D82] dark:text-[#85A3BC] font-normal">
                          {t.explorer.currency}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Service Hours Status Warning */}
                  {(endedLeg?.status || endingSoonLeg?.status) && (
                    <div
                      data-testid={`itinerary-service-alert-${idx}`}
                      className={`px-3 py-1.5 border-b text-[10px] font-medium flex items-center justify-between gap-2 ${
                        endedLeg
                          ? 'bg-rose-50/80 border-rose-200/80 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-300'
                          : 'bg-amber-50/80 border-amber-200/80 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        {endedLeg?.status ? (
                          <span className="inline-flex items-center gap-1 flex-wrap">
                            <span dir="ltr" className="font-bold">
                              {endedLeg.line.number}
                            </span>
                            <span>·</span>
                            <span>{t.explorer.serviceEnded}</span>
                            <span>·</span>
                            <span>{t.explorer.serviceStarts}</span>
                            <span dir="ltr" className="tabular-nums font-semibold">
                              {endedLeg.status.firstDeparture}
                            </span>
                          </span>
                        ) : endingSoonLeg?.status ? (
                          <span className="inline-flex items-center gap-1 flex-wrap">
                            <span dir="ltr" className="font-bold">
                              {endingSoonLeg.line.number}
                            </span>
                            <span>·</span>
                            {endingSoonLeg.status.minutesUntilEnd === 0 ? (
                              <span>{t.explorer.lastBusNow}</span>
                            ) : (
                              <>
                                <span>{t.explorer.lastBusIn}</span>
                                <span dir="ltr" className="tabular-nums font-semibold">
                                  {endingSoonLeg.status.minutesUntilEnd}
                                </span>
                                <span>{t.explorer.minutesUnit}</span>
                              </>
                            )}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  )}

                  {active && contextWarnings.length > 0 && (
                    <div className="px-2.5 py-2 border-b border-[#E6EFF5] dark:border-[#152D44]">
                      <ContextNoticeStrip lang={lang} warnings={contextWarnings} compact />
                    </div>
                  )}

                  {endedLeg && tripOriginTaxiFallback && (
                    <div
                      data-testid={`itinerary-taxi-fallback-${idx}`}
                      className="px-3 py-2 border-b border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/35 flex items-center justify-between gap-2 text-[10px]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="inline-flex items-center gap-1 font-semibold text-amber-900 dark:text-amber-200">
                          <Car className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                          <span>{t.taxi.offHoursNearestTaxi}:</span>
                          <span className="truncate">
                            {lang === 'ar'
                              ? tripOriginTaxiFallback.stand.name_ar
                              : tripOriginTaxiFallback.stand.name_en}
                          </span>
                        </div>
                        <div className="text-[#526D82] dark:text-[#85A3BC] tabular-nums inline-flex items-center gap-1">
                          <span dir="ltr">{tripOriginTaxiFallback.distanceMeters}</span>
                          <span>{t.planner.metersUnit}</span>
                          <span>·</span>
                          <span dir="ltr">{tripOriginTaxiFallback.walkingMinutes}</span>
                          <span>{t.explorer.minutesUnit}</span>
                        </div>
                      </div>
                      {onFocusPoint && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocusPoint({
                              lat: tripOriginTaxiFallback.stand.lat,
                              lng: tripOriginTaxiFallback.stand.lng,
                            });
                          }}
                          className="shrink-0 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#0D2236] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                        >
                          {t.taxi.locateStandBtn}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Step-by-step legs */}
                  <div className="divide-y divide-[#E6EFF5] dark:divide-[#152D44] text-[11px]">
                    <div className="px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[#526D82] dark:text-[#85A3BC]">
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <Footprints className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>{t.planner.walkingDistance}</span>
                        <TerrainBadges
                          gainMeters={itinerary.walkToBoardGainMeters}
                          lossMeters={itinerary.walkToBoardLossMeters}
                          hasStairs={itinerary.walkToBoardHasStairs}
                          stairsLabel={t.planner.stairsBadge}
                        />
                      </span>
                      <span className="tabular-nums flex items-center gap-1">
                        <span dir="ltr">{itinerary.walkToBoardMeters}</span>
                        <span>{t.planner.metersUnit}</span>
                        <span>·</span>
                        <span dir="ltr">{itinerary.walkToBoardMinutes}</span>
                        <span>{t.explorer.minutesUnit}</span>
                      </span>
                    </div>

                    {itinerary.legs.map((leg, legIdx) => {
                      const alightLandmark = resolveStopLandmark(
                        stopLandmarks,
                        leg.alightStop.id,
                        lang,
                      );
                      const legSunSide =
                        active && leg.rideDistanceMeters >= 1200
                          ? computeSunSideForGeometry(leg.segmentGeometry.coordinates, {
                              weather,
                              now,
                            })
                          : null;
                      return (
                      <div key={`${leg.line.id}-${legIdx}`} className="px-3 py-2 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenLine(leg.line);
                            }}
                            className="inline-flex items-center gap-1.5 hover:opacity-80 cursor-pointer flex-wrap"
                          >
                            <LineBadge number={leg.line.number} color={leg.line.color} size="sm" />
                            <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex items-center gap-1">
                              <span dir="ltr">{leg.stopCount}</span>
                              <span>{t.explorer.stopsCount}</span>
                              <span>·</span>
                              <span dir="ltr">{formatDistanceKm(leg.rideDistanceMeters)}</span>
                              <span>{t.explorer.kmUnit}</span>
                              <span>·</span>
                              <span dir="ltr">~{leg.rideMinutes}</span>
                              <span>{t.explorer.minutesUnit}</span>
                            </span>
                            {legSunSide && (
                              <span
                                data-testid={`leg-sun-side-${idx}-${legIdx}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/45 text-[9.5px] font-semibold text-[#016E48] dark:text-[#34D399]"
                              >
                                <Sun className="w-2.5 h-2.5 text-amber-500 shrink-0" strokeWidth={1.75} />
                                <span>
                                  {legSunSide.recommendedSide === 'left'
                                    ? t.sunSide.shortLeft
                                    : t.sunSide.shortRight}
                                </span>
                              </span>
                            )}
                          </button>

                          <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex items-center gap-1">
                            <span dir="ltr">{formatMad(leg.line.price_mad)}</span>
                            <span>{t.explorer.currency}</span>
                          </span>
                        </div>

                        <div className="text-[#041626] dark:text-[#EFF6FA] flex items-center gap-1 truncate">
                          <span className="text-[#526D82] dark:text-[#85A3BC] shrink-0">
                            {t.planner.boardAt}:
                          </span>
                          <BidiText
                            label={resolveStopLabel(leg.boardStop, lang)}
                            className="truncate font-medium"
                          />
                        </div>

                        <div className="text-[#041626] dark:text-[#EFF6FA] flex items-center justify-between gap-1.5">
                          <div className="min-w-0 flex items-center gap-1 truncate">
                            <span className="text-[#526D82] dark:text-[#85A3BC] shrink-0">
                              {t.planner.alightAt}:
                            </span>
                            <BidiText
                              label={resolveStopLabel(leg.alightStop, lang)}
                              className="truncate font-medium"
                            />
                          </div>
                          {active && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConductorLeg(leg);
                              }}
                              title={t.ride.conductorCardBtn}
                              aria-label={t.ride.conductorCardBtn}
                              data-testid={`leg-conductor-card-${idx}-${legIdx}`}
                              className="shrink-0 p-1 rounded border border-[#DCE6EE] dark:border-[#183550] bg-[#EEF5F9] dark:bg-[#0D2236] hover:border-[#0155A6]/50 dark:hover:border-[#34D399]/50 text-[#0155A6] dark:text-[#34D399] cursor-pointer"
                            >
                              <IdCard className="w-3 h-3" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                        {alightLandmark && (
                          <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                            <span className="me-1">{t.explorer.nearLandmarkPrefix}</span>
                            <BidiText label={alightLandmark.label} />
                          </div>
                        )}

                        {itinerary.type === 'transfer' && legIdx === 0 && (
                          <div className="pt-1 text-amber-700 dark:text-amber-300 flex items-center flex-wrap gap-1 font-medium">
                            <Repeat className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                            <span>{t.planner.transferAt}:</span>
                            <BidiText
                              label={
                                itinerary.transferHubKey
                                  ? { text: resolveHubName(itinerary.transferHubKey, lang), dir }
                                  : resolveStopLabel(leg.alightStop, lang)
                              }
                              className="font-semibold"
                            />
                            {itinerary.transferWalkMeters && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC] tabular-nums shrink-0">
                                <span>·</span>
                                <Footprints className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                <span dir="ltr">{itinerary.transferWalkMeters}</span>
                                <span>{t.planner.metersUnit}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })}

                    <div className="px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[#526D82] dark:text-[#85A3BC]">
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <Footprints className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>{t.planner.walkingDistance}</span>
                        <TerrainBadges
                          gainMeters={itinerary.walkFromAlightGainMeters}
                          lossMeters={itinerary.walkFromAlightLossMeters}
                          hasStairs={itinerary.walkFromAlightHasStairs}
                          stairsLabel={t.planner.stairsBadge}
                        />
                      </span>
                      <span className="tabular-nums flex items-center gap-1">
                        <span dir="ltr">{itinerary.walkFromAlightMeters}</span>
                        <span>{t.planner.metersUnit}</span>
                        <span>·</span>
                        <span dir="ltr">{itinerary.walkFromAlightMinutes}</span>
                        <span>{t.explorer.minutesUnit}</span>
                      </span>
                    </div>

                    {active &&
                      taxiComparison &&
                      (taxiComparison.petitTaxi || taxiComparison.grandTaxi) && (
                        <div
                          data-testid={`itinerary-taxi-compare-${idx}`}
                          className="px-3 py-2.5 bg-[#F8FBFD] dark:bg-[#091C2E] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="inline-flex items-center gap-1 font-semibold text-[#041626] dark:text-[#EFF6FA]">
                              <Car
                                className="w-3 h-3 text-[#0155A6] dark:text-[#38BDF8] shrink-0"
                                strokeWidth={1.75}
                              />
                              <span>{t.taxi.compareTitle}</span>
                            </span>
                            <span className="text-[#526D82] dark:text-[#85A3BC]">
                              {t.taxi.approxDisclaimer}
                            </span>
                          </div>

                          {taxiComparison.petitTaxi && (
                            <div className="rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] px-2.5 py-1.5 flex items-center justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA]">
                                    {t.taxi.petitTitle}
                                  </span>
                                  <span
                                    className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border ${
                                      taxiComparison.petitTaxi.isNightTariff
                                        ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-300'
                                        : 'bg-[#EEF5F9] border-[#DCE6EE] text-[#4A657A] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#85A3BC]'
                                    }`}
                                  >
                                    {taxiComparison.petitTaxi.isNightTariff
                                      ? t.taxi.nightTariffBadge
                                      : t.taxi.dayTariffBadge}
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums inline-flex items-center gap-1 flex-wrap">
                                  <span dir="ltr">~{taxiComparison.petitTaxi.estimatedMinutes}</span>
                                  <span>{t.explorer.minutesUnit}</span>
                                  <span>·</span>
                                  <span dir="ltr">~{taxiComparison.petitTaxi.perPerson3Mad}</span>
                                  <span>{t.explorer.currency}</span>
                                  <span>{t.taxi.perPerson3}</span>
                                </div>
                              </div>
                              <div className="shrink-0 text-end text-[11px] font-bold text-[#041626] dark:text-[#EFF6FA] tabular-nums whitespace-nowrap">
                                <span dir="ltr">
                                  {taxiComparison.petitTaxi.minMad}–
                                  {taxiComparison.petitTaxi.maxMad}
                                </span>{' '}
                                <span className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                                  {t.explorer.currency}
                                </span>
                              </div>
                            </div>
                          )}

                          {taxiComparison.grandTaxi && (
                            <div className="rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] px-2.5 py-1.5 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA] flex items-center gap-1.5 flex-wrap">
                                    <span>{t.taxi.grandTitle}</span>
                                    <span className="text-[10px] font-normal text-[#526D82] dark:text-[#85A3BC] tabular-nums inline-flex items-center gap-0.5">
                                      <span dir="ltr">
                                        ~{taxiComparison.grandTaxi.estimatedMinutes}
                                      </span>
                                      <span>{t.explorer.minutesUnit}</span>
                                    </span>
                                  </div>
                                </div>
                                <div className="shrink-0 text-end text-[11px] font-bold text-[#041626] dark:text-[#EFF6FA] tabular-nums whitespace-nowrap">
                                  <span dir="ltr">
                                    {taxiComparison.grandTaxi.fareMinMad}–
                                    {taxiComparison.grandTaxi.fareMaxMad}
                                  </span>{' '}
                                  <span className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                                    {t.explorer.currency}
                                  </span>
                                  <span className="ms-1 text-[9px] font-normal text-[#526D82] dark:text-[#85A3BC]">
                                    ({t.taxi.perSeat})
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 text-[10px] text-[#526D82] dark:text-[#85A3BC]">
                                <span className="truncate">
                                  {t.taxi.nearestStandPrefix}:{' '}
                                  {lang === 'ar'
                                    ? taxiComparison.grandTaxi.stand.name_ar
                                    : taxiComparison.grandTaxi.stand.name_en}{' '}
                                  (
                                  <span dir="ltr" className="tabular-nums">
                                    {taxiComparison.grandTaxi.walkToStandMeters}m
                                  </span>
                                  )
                                </span>
                                {onFocusPoint && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onFocusPoint({
                                        lat: taxiComparison.grandTaxi!.stand.lat,
                                        lng: taxiComparison.grandTaxi!.stand.lng,
                                      });
                                    }}
                                    className="shrink-0 inline-flex items-center gap-0.5 font-semibold text-[#0155A6] dark:text-[#38BDF8] hover:underline cursor-pointer"
                                  >
                                    <MapPin className="w-2.5 h-2.5 shrink-0" strokeWidth={1.75} />
                                    <span>{t.taxi.locateStandBtn}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                    {active && (
                      <div className="p-2.5 bg-[#F4F8FB] dark:bg-[#0D2236]/80 space-y-2">
                        {onViewItineraryOnMap ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewItineraryOnMap();
                              }}
                              data-testid={`view-itinerary-map-${idx}`}
                              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] hover:border-[#0155A6]/50 dark:hover:border-[#34D399]/50 text-[#041626] dark:text-[#EFF6FA] text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <MapIcon className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#38BDF8] shrink-0" strokeWidth={1.75} />
                              <span>{t.planner.viewOnMap}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onStartRideItinerary(itinerary);
                              }}
                              data-testid={`start-ride-itinerary-${idx}`}
                              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              <span>{t.ride.startTripRideBtn}</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartRideItinerary(itinerary);
                            }}
                            data-testid={`start-ride-itinerary-${idx}`}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.ride.startTripRideBtn}</span>
                          </button>
                        )}
                        {itinerary.legs[0] && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConductorLeg(itinerary.legs[0]);
                            }}
                            data-testid={`conductor-card-itinerary-${idx}`}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] hover:border-[#0155A6]/50 dark:hover:border-[#34D399]/50 text-[#0155A6] dark:text-[#34D399] text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <IdCard className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.ride.conductorCardBtn}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Offline Isochrone & Budget Reach Explorer */}
      {onSetReachOrigin && onChangeReachMode && onChangeReachThreshold && (
        <section className="p-3.5 space-y-2.5" data-testid="reach-explorer-section">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[#041626] dark:text-[#EFF6FA]">
                <MapIcon className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#34D399]" strokeWidth={1.75} />
                <h2 className="text-[11px] font-semibold uppercase tracking-wider">
                  {t.reach.title}
                </h2>
              </div>
              <p className="text-[10px] text-[#526D82] dark:text-[#85A3BC] mt-0.5">
                {t.reach.subtitle}
              </p>
            </div>
            {reachResult && (
              <button
                type="button"
                onClick={() => onSetReachOrigin(null)}
                data-testid="reach-clear-btn"
                className="text-[11px] font-medium text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] cursor-pointer shrink-0"
              >
                {t.reach.clearBtn}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleGeolocateReach}
              disabled={reachLocating}
              data-testid="reach-gps-btn"
              className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-medium bg-[#0155A6] hover:bg-[#01468A] text-white dark:bg-[#01A069] dark:hover:bg-[#018A5B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{reachLocating ? t.planner.locating : t.reach.locateBtn}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onSetPickMode(pickMode === 'reach_origin' ? 'none' : 'reach_origin')
              }
              data-testid="reach-pick-btn"
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                pickMode === 'reach_origin'
                  ? 'bg-[#0098C8] border-[#0098C8] text-white'
                  : 'bg-[#F4F8FB] border-[#DCE6EE] hover:border-[#B6CBD9] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:hover:border-[#254E74] dark:text-[#EFF6FA]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.reach.pickOnMapBtn}</span>
            </button>
          </div>

          {/* Mode Toggle & Threshold Pills */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550]">
              <button
                type="button"
                onClick={() => {
                  onChangeReachMode('time');
                  if (!(TIME_THRESHOLDS as readonly number[]).includes(reachThreshold)) {
                    onChangeReachThreshold(25);
                  }
                }}
                data-testid="reach-mode-time"
                className={`py-1 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  reachMode === 'time'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                {t.reach.modeTime}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeReachMode('budget');
                  if (!(BUDGET_THRESHOLDS as readonly number[]).includes(reachThreshold)) {
                    onChangeReachThreshold(5);
                  }
                }}
                data-testid="reach-mode-budget"
                className={`py-1 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  reachMode === 'budget'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                {t.reach.modeBudget}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(reachMode === 'time' ? TIME_THRESHOLDS : BUDGET_THRESHOLDS).map((val) => {
                const active = reachThreshold === val;
                return (
                  <button
                    key={`${reachMode}-${val}`}
                    type="button"
                    onClick={() => onChangeReachThreshold(val)}
                    data-testid={`reach-threshold-${val}`}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0155A6] border-[#0155A6] text-white dark:bg-[#01A069] dark:border-[#01A069]'
                        : 'bg-[#F4F8FB] dark:bg-[#0D2236] border-[#DCE6EE] dark:border-[#183550] text-[#4A657A] dark:text-[#85A3BC]'
                    }`}
                  >
                    <span dir="ltr">{val}</span>{' '}
                    <span>{reachMode === 'time' ? t.explorer.minutesUnit : t.explorer.currency}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {reachResult && (
            <div
              data-testid="reach-results-card"
              className="rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]/80 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums inline-flex items-center gap-1.5">
                  <span dir="ltr" className="text-[#01A069] dark:text-[#34D399]">
                    {reachResult.reachableHubs.length}
                  </span>
                  <span>{t.reach.areasUnit}</span>
                  <span>·</span>
                  <span dir="ltr">{reachResult.reachableLineCount}</span>
                  <span>{t.reach.linesUnit}</span>
                </span>
                {onViewItineraryOnMap && (
                  <button
                    type="button"
                    onClick={onViewItineraryOnMap}
                    className="text-[10px] font-semibold text-[#0155A6] dark:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    {t.reach.viewMapBtn}
                  </button>
                )}
              </div>

              <p className="text-[10px] text-[#526D82] dark:text-[#85A3BC]">
                {t.reach.approxNote}
              </p>

              {reachResult.reachableHubs.length === 0 ? (
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  {t.reach.emptyState}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {reachResult.reachableHubs.map((entry) => {
                    const label = resolveStopLabel(entry.stop, lang);
                    return (
                      <button
                        key={entry.stop.id}
                        type="button"
                        onClick={() =>
                          onSelectReachDestination?.({
                            lat: entry.stop.lat,
                            lng: entry.stop.lng,
                          })
                        }
                        data-testid={`reach-hub-chip-${entry.stop.id}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] hover:border-[#0155A6] dark:hover:border-[#34D399] text-[10px] transition-colors cursor-pointer max-w-full"
                      >
                        <BidiText
                          label={label}
                          className="font-semibold text-[#041626] dark:text-[#EFF6FA] truncate max-w-[125px]"
                        />
                        <span className="text-[#526D82] dark:text-[#85A3BC] tabular-nums shrink-0" dir="ltr">
                          ~{entry.minMinutes}m · {entry.minFareMad}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {conductorLeg && (
        <ConductorCardModal
          open={Boolean(conductorLeg)}
          onClose={() => setConductorLeg(null)}
          lang={lang}
          line={conductorLeg.line}
          targetStop={conductorLeg.alightStop}
          landmark={resolveStopLandmark(stopLandmarks, conductorLeg.alightStop.id, lang)}
        />
      )}
    </div>
  );
}
