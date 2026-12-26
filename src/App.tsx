import {
  ArrowLeftRight,
  Bell,
  BellOff,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  MapPin,
  Megaphone,
  Moon,
  Radio,
  RotateCcw,
  Route,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BidiText, LineBadge } from './components/BidiText';
import { ContactFooter } from './components/ContactFooter';
import { InstallModal } from './components/InstallModal';
import { LineExplorer } from './components/LineExplorer';
import { MapStyleControl } from './components/MapStyleControl';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileMoreView } from './components/MobileMoreView';
import { OfflineMapButton } from './components/OfflineMapButton';
import { OfflineMapModal } from './components/OfflineMapModal';
import { ReportIssueModal } from './components/ReportIssueModal';
import { RideModePanel } from './components/RideModePanel';
import { TopBar } from './components/TopBar';
import { TransitMap } from './components/TransitMap';
import { TripPlanner } from './components/TripPlanner';
import { useLiveBusRadar } from './hooks/useLiveBusRadar';
import { useOfflineMap } from './hooks/useOfflineMap';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useRideMode } from './hooks/useRideMode';
import { useTetouanWeather } from './hooks/useTetouanWeather';
import { formatMad, getDir, resolveHubName, resolveStopLabel, TRANSLATIONS } from './i18n';
import type {
  AppMode,
  BusLine,
  BusStop,
  DirectionMode,
  GeoPoint,
  Lang,
  LiveBusSignal,
  MapFocusTarget,
  MapPickMode,
  MapStylePreset,
  MobileTab,
  NormalizedSiteConfig,
  OsmStop,
  ReachMode,
  SiteConfig,
  StopLandmarksMap,
  TaxiStand,
  Theme,
  TripItinerary,
} from './types/transit';
import { trackEvent } from './utils/analytics';
import { buildDeepLinkSearch, findLineByParam, parseDeepLink } from './utils/deepLink';
import { computeReachMap, getReachFocusBounds } from './utils/reachMap';
import { formatRideDistance, formatStopsRemainingLabel } from './utils/rideTracker';
import { DEFAULT_SITE_CONFIG, normalizeSiteConfig } from './utils/siteConfig';
import {
  findNearestServedStop,
  getBboxForCoordinates,
  getNearMeFocusBounds,
  planTripItineraries,
} from './utils/transitGeo';
import { getLineServiceStatus } from './utils/transitSchedule';
import { loadWalkGraph, type WalkGraph } from './utils/walkGraph';

const TETOUAN_CENTER: [number, number] = [-5.365, 35.573];
const THEME_STORAGE_KEY = 'tetoway-theme';
const LANG_STORAGE_KEY = 'tetoway-lang';
const FAVORITES_STORAGE_KEY = 'tetoway-favorites';
const MAP_STYLE_STORAGE_KEY = 'tetoway-map-style';
const MAP_3D_STORAGE_KEY = 'tetoway-map-3d';
const PREFER_FLAT_WALK_STORAGE_KEY = 'tetoway-prefer-flat-walk';

function readInitialTheme(): Theme {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readInitialLang(urlLang: Lang | null): Lang {
  if (urlLang) return urlLang;
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'ar' || stored === 'en') {
      return stored;
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
  return 'ar';
}

function readInitialFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function readInitialMapStyle(): MapStylePreset {
  try {
    const stored = window.localStorage.getItem(MAP_STYLE_STORAGE_KEY);
    if (
      stored === 'default' ||
      stored === 'grayscale' ||
      stored === 'contrast' ||
      stored === 'satellite'
    ) {
      return stored;
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
  return 'default';
}

function readInitialBuildings3d(): boolean {
  try {
    return window.localStorage.getItem(MAP_3D_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readInitialPreferFlatWalk(): boolean {
  try {
    return window.localStorage.getItem(PREFER_FLAT_WALK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function App() {
  const [initialDeepLink] = useState(() => parseDeepLink(window.location.search));
  const initialMode: AppMode = initialDeepLink.mode ?? 'explorer';

  const [lang, setLang] = useState<Lang>(() => readInitialLang(initialDeepLink.lang));
  const [theme, setTheme] = useState<Theme>(readInitialTheme);
  const [mapStyle, setMapStyle] = useState<MapStylePreset>(readInitialMapStyle);
  const [buildings3d, setBuildings3d] = useState<boolean>(readInitialBuildings3d);
  const [preferFlatWalk, setPreferFlatWalk] = useState<boolean>(readInitialPreferFlatWalk);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [favoriteIds, setFavoriteIds] = useState<string[]>(readInitialFavorites);
  const [mode, setMode] = useState<AppMode>(initialMode);
  const [lines, setLines] = useState<BusLine[]>([]);
  const [osmStops, setOsmStops] = useState<OsmStop[]>([]);
  const [stopLandmarks, setStopLandmarks] = useState<StopLandmarksMap>({});
  const [taxiStands, setTaxiStands] = useState<TaxiStand[]>([]);
  const [walkGraph, setWalkGraph] = useState<WalkGraph | null>(null);
  const [siteConfig, setSiteConfig] = useState<NormalizedSiteConfig>(DEFAULT_SITE_CONFIG);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [showOsmStops, setShowOsmStops] = useState(false);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [direction, setDirection] = useState<DirectionMode>(
    () => initialDeepLink.direction ?? 'outbound',
  );
  const [pickMode, setPickMode] = useState<MapPickMode>('none');

  const [nearMePoint, setNearMePoint] = useState<GeoPoint | null>(() => initialDeepLink.near);
  const [originPoint, setOriginPoint] = useState<GeoPoint | null>(() => initialDeepLink.from);
  const [destinationPoint, setDestinationPoint] = useState<GeoPoint | null>(
    () => initialDeepLink.to,
  );
  const [selectedItineraryIndex, setSelectedItineraryIndex] = useState<number>(
    () => initialDeepLink.itineraryIndex,
  );
  const [reachOriginPoint, setReachOriginPoint] = useState<GeoPoint | null>(null);
  const [reachMode, setReachMode] = useState<ReachMode>('time');
  const [reachThreshold, setReachThreshold] = useState<number>(25);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTargetLine, setReportTargetLine] = useState<BusLine | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileTab>(() =>
    initialMode === 'planner' ? 'planner' : 'map',
  );
  const [autoFocusLineSearch, setAutoFocusLineSearch] = useState(false);
  const [mobileRideExpanded, setMobileRideExpanded] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);
  const focusSeqRef = useRef(1);
  const deepLinkHydratedRef = useRef(false);
  const pwa = usePwaInstall();
  const offlineMap = useOfflineMap();
  const ride = useRideMode(lang, stopLandmarks, siteConfig.features.live_radar_enabled);
  const liveRadar = useLiveBusRadar({
    enabled: siteConfig.features.live_radar_enabled,
    isOnline,
  });
  const weather = useTetouanWeather();

  const canDismissWithBack =
    reportModalOpen ||
    offlineMap.modalOpen ||
    pwa.showGuideModal ||
    pickMode !== 'none' ||
    (!isDesktop && mobileRideExpanded) ||
    (mode === 'explorer' && selectedLineId !== null) ||
    (!isDesktop && mobileTab !== 'map');

  const hasBackTrapRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      Boolean((window.history.state as { tetowayBackTrap?: boolean } | null)?.tetowayBackTrap),
  );
  const ignoringOwnBackRef = useRef(false);
  const backDismissRef = useRef<() => void>(() => {});

  const t = TRANSLATIONS[lang];
  const dir = getDir(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [favoriteIds]);

  const handleChangeLang = useCallback((nextLang: Lang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, []);

  const handleToggleFavorite = useCallback((lineId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(lineId) ? prev.filter((id) => id !== lineId) : [...prev, lineId],
    );
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#05101C' : '#F2F7FA');
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_STYLE_STORAGE_KEY, mapStyle);
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [mapStyle]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_3D_STORAGE_KEY, String(buildings3d));
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [buildings3d]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFER_FLAT_WALK_STORAGE_KEY, String(preferFlatWalk));
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [preferFlatWalk]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    const frameId = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isDesktop, desktopSidebarOpen]);

  const effectiveMapStyle: MapStylePreset =
    !isOnline && mapStyle === 'satellite' ? 'default' : mapStyle;

  const fetchTransitDataset = useCallback(async () => {
    const [linesRes, osmRes, loadedWalkGraph, configRes, landmarksRes, taxiRes] =
      await Promise.all([
        fetch('/data/tetouan-lines.json'),
        fetch('/data/osm-stops.json'),
        loadWalkGraph(),
        fetch('/data/site-config.json').catch(() => null),
        fetch('/data/stop-landmarks.json').catch(() => null),
        fetch('/data/taxi-stands.json').catch(() => null),
      ]);

    if (!linesRes.ok) {
      throw new Error(`HTTP ${linesRes.status}`);
    }
    const linesJson = (await linesRes.json()) as BusLine[];
    const osmJson = osmRes.ok ? ((await osmRes.json()) as OsmStop[]) : [];
    const loadedConfig =
      configRes && configRes.ok
        ? normalizeSiteConfig(
            (await configRes.json().catch(() => null)) as Partial<SiteConfig> | null,
          )
        : DEFAULT_SITE_CONFIG;
    const loadedLandmarks =
      landmarksRes && landmarksRes.ok
        ? (((await landmarksRes.json().catch(() => null)) as StopLandmarksMap | null) ?? {})
        : {};
    const loadedTaxis =
      taxiRes && taxiRes.ok
        ? (((await taxiRes.json().catch(() => null)) as TaxiStand[] | null) ?? [])
        : [];
    return { linesJson, osmJson, loadedWalkGraph, loadedConfig, loadedLandmarks, loadedTaxis };
  }, []);

  const hydrateDeepLink = useCallback(
    (loadedLines: BusLine[], loadedWalkGraph: WalkGraph | null) => {
      if (deepLinkHydratedRef.current) return;
      deepLinkHydratedRef.current = true;

      if (initialDeepLink.lineParam && initialMode !== 'planner') {
        const matched = findLineByParam(loadedLines, initialDeepLink.lineParam);
        if (matched) {
          setSelectedLineId(matched.id);
          trackEvent({ event_type: 'line_view', lang, line_number: matched.number });
          const bounds = getBboxForCoordinates(matched.geometry.coordinates);
          if (bounds) {
            focusSeqRef.current += 1;
            setFocusTarget({ bounds, seq: focusSeqRef.current });
          }
        }
        return;
      }

      if (initialDeepLink.near && !initialDeepLink.from && !initialDeepLink.to) {
        const res = findNearestServedStop(initialDeepLink.near, loadedLines, loadedWalkGraph);
        if (res) {
          const bounds = getNearMeFocusBounds(res);
          if (bounds) {
            focusSeqRef.current += 1;
            setFocusTarget({ bounds, seq: focusSeqRef.current });
          }
        }
      }
    },
    [initialDeepLink, initialMode, lang],
  );

  const lastTrackedTripRef = useRef<string | null>(null);

  useEffect(() => {
    if (!loading && !loadError) {
      trackEvent({ event_type: 'pageview', lang });
    }
  }, [loading, loadError, lang]);

  useEffect(() => {
    if (!originPoint || !destinationPoint) return;
    const key = `${originPoint.lat.toFixed(4)},${originPoint.lng.toFixed(4)}->${destinationPoint.lat.toFixed(4)},${destinationPoint.lng.toFixed(4)}`;
    if (lastTrackedTripRef.current === key) return;
    lastTrackedTripRef.current = key;
    trackEvent({ event_type: 'trip_plan', lang });
  }, [originPoint, destinationPoint, lang]);

  const handleRetryLoad = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { linesJson, osmJson, loadedWalkGraph, loadedConfig, loadedLandmarks, loadedTaxis } =
        await fetchTransitDataset();
      setLines(linesJson);
      setOsmStops(osmJson);
      setStopLandmarks(loadedLandmarks);
      setTaxiStands(loadedTaxis);
      setWalkGraph(loadedWalkGraph);
      setSiteConfig(loadedConfig);
      hydrateDeepLink(linesJson, loadedWalkGraph);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [fetchTransitDataset, hydrateDeepLink]);

  useEffect(() => {
    let active = true;
    fetchTransitDataset()
      .then(
        ({ linesJson, osmJson, loadedWalkGraph, loadedConfig, loadedLandmarks, loadedTaxis }) => {
          if (!active) return;
          setLines(linesJson);
          setOsmStops(osmJson);
          setStopLandmarks(loadedLandmarks);
          setTaxiStands(loadedTaxis);
          setWalkGraph(loadedWalkGraph);
          setSiteConfig(loadedConfig);
          hydrateDeepLink(linesJson, loadedWalkGraph);
          setLoading(false);
        },
      )
      .catch(() => {
        if (!active) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchTransitDataset, hydrateDeepLink]);

  const selectedLine = useMemo(
    () => lines.find((l) => l.id === selectedLineId) ?? null,
    [lines, selectedLineId],
  );

  const nearMeResult = useMemo(
    () =>
      nearMePoint ? findNearestServedStop(nearMePoint, lines, walkGraph, preferFlatWalk) : null,
    [nearMePoint, lines, walkGraph, preferFlatWalk],
  );

  const itineraries = useMemo(() => {
    if (!originPoint || !destinationPoint) return [];
    return planTripItineraries(originPoint, destinationPoint, lines, walkGraph, preferFlatWalk);
  }, [originPoint, destinationPoint, lines, walkGraph, preferFlatWalk]);

  const activeItinerary = useMemo(() => {
    if (itineraries.length === 0) return null;
    return itineraries[selectedItineraryIndex] ?? itineraries[0];
  }, [itineraries, selectedItineraryIndex]);

  const reachResult = useMemo(() => {
    if (!reachOriginPoint || lines.length === 0) return null;
    return computeReachMap(reachOriginPoint, lines, reachMode, reachThreshold, walkGraph);
  }, [reachOriginPoint, lines, reachMode, reachThreshold, walkGraph]);

  const triggerFocus = useCallback((target: Omit<MapFocusTarget, 'seq'>) => {
    focusSeqRef.current += 1;
    setFocusTarget({ ...target, seq: focusSeqRef.current });
  }, []);

  const handleViewLineOnMap = useCallback(
    (line: BusLine) => {
      setSelectedLineId(line.id);
      setDirection('outbound');
      trackEvent({ event_type: 'line_view', lang, line_number: line.number });
      if (mode === 'planner') {
        setMode('explorer');
      }
      const bounds = getBboxForCoordinates(line.geometry.coordinates);
      if (bounds) {
        triggerFocus({ bounds });
      }
      if (!isDesktop) {
        setMobileTab('map');
      }
    },
    [mode, isDesktop, triggerFocus, lang],
  );

  const handleSelectLine = useCallback(
    (line: BusLine | null) => {
      if (!line) {
        setSelectedLineId(null);
        return;
      }
      setSelectedLineId(line.id);
      setDirection('outbound');
      trackEvent({ event_type: 'line_view', lang, line_number: line.number });
      if (mode === 'planner') {
        setMode('explorer');
      }
      const bounds = getBboxForCoordinates(line.geometry.coordinates);
      if (bounds) {
        triggerFocus({ bounds });
      }
      if (!isDesktop && mobileTab === 'planner') {
        setMobileTab('lines');
      }
    },
    [mode, isDesktop, mobileTab, triggerFocus, lang],
  );

  const handleChangeMode = useCallback(
    (nextMode: AppMode) => {
      if (nextMode === 'planner' && !siteConfig.features.trip_planner_enabled) return;
      setPickMode('none');
      setMode(nextMode);
    },
    [siteConfig.features.trip_planner_enabled],
  );

  const handleSelectMobileTab = useCallback(
    (tab: MobileTab) => {
      setPickMode('none');
      setMobileTab(tab);
      if (tab === 'lines') {
        if (mode !== 'explorer') setMode('explorer');
      } else if (tab === 'planner') {
        if (mode !== 'planner') setMode('planner');
      }
    },
    [mode],
  );

  const handleOpenReport = useCallback(
    (targetLine: BusLine | null = null) => {
      setReportTargetLine(targetLine ?? selectedLine);
      setReportModalOpen(true);
    },
    [selectedLine],
  );

  // Synchronize current map/route selection with browser URL without adding history entries
  useEffect(() => {
    if (loading) return;
    const nextSearch = buildDeepLinkSearch({
      lang,
      mode,
      selectedLine,
      direction,
      originPoint,
      destinationPoint,
      nearMePoint,
      selectedItineraryIndex,
    });
    const nextUrl = `${window.location.pathname}${nextSearch}`;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  }, [
    loading,
    lang,
    mode,
    selectedLine,
    direction,
    originPoint,
    destinationPoint,
    nearMePoint,
    selectedItineraryIndex,
  ]);

  useEffect(() => {
    backDismissRef.current = () => {
      if (reportModalOpen) {
        setReportModalOpen(false);
      } else if (offlineMap.modalOpen) {
        offlineMap.closeModal();
      } else if (pwa.showGuideModal) {
        pwa.closeGuideModal();
      } else if (pickMode !== 'none') {
        setPickMode('none');
      } else if (!isDesktop && mobileRideExpanded) {
        setMobileRideExpanded(false);
      } else if (mode === 'explorer' && selectedLineId !== null) {
        setSelectedLineId(null);
      } else if (!isDesktop && mobileTab !== 'map') {
        setMobileTab('map');
      }
    };
  }, [
    reportModalOpen,
    offlineMap,
    pwa,
    pickMode,
    mode,
    selectedLineId,
    isDesktop,
    mobileRideExpanded,
    mobileTab,
  ]);

  useEffect(() => {
    const handlePopState = () => {
      if (ignoringOwnBackRef.current) {
        ignoringOwnBackRef.current = false;
        return;
      }
      hasBackTrapRef.current = Boolean(
        (window.history.state as { tetowayBackTrap?: boolean } | null)?.tetowayBackTrap,
      );
      backDismissRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (canDismissWithBack) {
      if (!hasBackTrapRef.current) {
        window.history.pushState({ tetowayBackTrap: true }, '', window.location.href);
        hasBackTrapRef.current = true;
      }
    } else if (hasBackTrapRef.current) {
      hasBackTrapRef.current = false;
      if ((window.history.state as { tetowayBackTrap?: boolean } | null)?.tetowayBackTrap) {
        ignoringOwnBackRef.current = true;
        window.history.back();
      }
    }
  }, [
    canDismissWithBack,
    reportModalOpen,
    offlineMap.modalOpen,
    pwa.showGuideModal,
    pickMode,
    mode,
    selectedLineId,
    isDesktop,
    mobileRideExpanded,
    mobileTab,
  ]);

  // Update document title and meta description dynamically for shareable deep links & SEO
  useEffect(() => {
    let pageTitle = t.seo.defaultTitle;
    let pageDesc = t.seo.defaultDescription;

    if (mode === 'planner') {
      pageTitle = t.seo.plannerTitle;
    } else if (mode === 'explorer' && selectedLine) {
      const startKey =
        direction === 'outbound' ? selectedLine.origin_key : selectedLine.destination_key;
      const endKey =
        direction === 'outbound' ? selectedLine.destination_key : selectedLine.origin_key;
      const startName = resolveHubName(startKey, lang);
      const endName = resolveHubName(endKey, lang);
      const arrow = lang === 'ar' ? '←' : '→';

      pageTitle = `${t.seo.lineTitlePrefix} ${selectedLine.number}: ${startName} ${arrow} ${endName} | ${t.app.brand}`;
      pageDesc = `${t.seo.lineTitlePrefix} ${selectedLine.number}: ${startName} ${arrow} ${endName} · ${selectedLine.stops.length} ${t.explorer.stopsCount} · ${formatMad(selectedLine.price_mad)} ${t.explorer.currency} · ${selectedLine.first_departure} - ${selectedLine.last_departure}`;
    }

    document.title = pageTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) {
      descMeta.setAttribute('content', pageDesc);
    }
  }, [lang, mode, selectedLine, direction, t]);

  const handleSetPickMode = useCallback((nextPickMode: MapPickMode) => {
    setPickMode(nextPickMode);
  }, []);

  const handleFocusStop = useCallback(
    (stop: BusStop) => {
      triggerFocus({
        center: [stop.lng, stop.lat],
        zoom: 16,
        openStopId: stop.id,
      });
      if (!isDesktop) {
        setMobileTab('map');
      }
    },
    [isDesktop, triggerFocus],
  );

  const handleFocusPoint = useCallback(
    (point: GeoPoint) => {
      triggerFocus({
        center: [point.lng, point.lat],
        zoom: 16,
      });
      if (!isDesktop) {
        setMobileTab('map');
      }
    },
    [isDesktop, triggerFocus],
  );

  const handleFocusLiveSignal = useCallback(
    (signal: LiveBusSignal) => {
      triggerFocus({
        center: [signal.lng, signal.lat],
        zoom: 15.5,
      });
      if (!isDesktop) {
        setMobileTab('map');
      }
    },
    [isDesktop, triggerFocus],
  );

  const handleFitSelectedLine = useCallback(() => {
    if (!selectedLine) return;
    const bounds = getBboxForCoordinates(selectedLine.geometry.coordinates);
    if (bounds) triggerFocus({ bounds });
  }, [selectedLine, triggerFocus]);

  const handleResetMapView = useCallback(() => {
    setSelectedLineId(null);
    triggerFocus({ center: TETOUAN_CENTER, zoom: 12.5 });
  }, [triggerFocus]);

  const handleSetTripPointFromStop = useCallback(
    (role: 'origin' | 'destination', point: GeoPoint) => {
      if (role === 'origin') {
        setOriginPoint(point);
      } else {
        setDestinationPoint(point);
      }
      setSelectedItineraryIndex(0);
      setPickMode('none');
      setMode('planner');
      if (!isDesktop) {
        setMobileTab('planner');
      }
    },
    [isDesktop],
  );

  const handleMapPick = useCallback(
    (point: GeoPoint) => {
      if (pickMode === 'near_me') {
        setNearMePoint(point);
        setPickMode('none');
        trackEvent({ event_type: 'near_me', lang });
        if (!isDesktop) {
          setMobileTab('planner');
        }
        const res = findNearestServedStop(point, lines, walkGraph, preferFlatWalk);
        if (res) {
          const bounds = getNearMeFocusBounds(res);
          if (bounds) triggerFocus({ bounds });
        }
        return;
      }

      if (pickMode === 'trip_origin') {
        handleSetTripPointFromStop('origin', point);
        return;
      }

      if (pickMode === 'trip_destination') {
        handleSetTripPointFromStop('destination', point);
        return;
      }

      if (pickMode === 'reach_origin') {
        setReachOriginPoint(point);
        setPickMode('none');
        const res = computeReachMap(point, lines, reachMode, reachThreshold, walkGraph);
        const bounds = getReachFocusBounds(res);
        if (bounds) triggerFocus({ bounds });
        if (!isDesktop) {
          setMobileTab('planner');
        }
      }
    },
    [
      pickMode,
      isDesktop,
      lines,
      walkGraph,
      preferFlatWalk,
      reachMode,
      reachThreshold,
      handleSetTripPointFromStop,
      triggerFocus,
      lang,
    ],
  );

  const handleSelectReachDestination = useCallback(
    (point: GeoPoint) => {
      if (reachOriginPoint) {
        setOriginPoint(reachOriginPoint);
      }
      setDestinationPoint(point);
      setReachOriginPoint(null);
      setSelectedItineraryIndex(0);
      setPickMode('none');
      setMode('planner');
      if (!isDesktop) {
        setMobileTab('planner');
      }
    },
    [reachOriginPoint, isDesktop],
  );

  // Auto-fit bounds when a new itinerary is computed or selected
  useEffect(() => {
    if (ride.session || mode !== 'planner' || !activeItinerary) return;
    const coords: [number, number][] = [
      [activeItinerary.originPoint.lng, activeItinerary.originPoint.lat],
      [activeItinerary.destinationPoint.lng, activeItinerary.destinationPoint.lat],
      ...activeItinerary.walkToBoardGeometry.coordinates,
      ...activeItinerary.walkFromAlightGeometry.coordinates,
    ];
    for (const leg of activeItinerary.legs) {
      coords.push(...leg.segmentGeometry.coordinates);
    }
    const bounds = getBboxForCoordinates(coords);
    if (bounds) {
      triggerFocus({ bounds });
    }
  }, [ride.session, mode, activeItinerary, triggerFocus]);

  const handleStartRideItinerary = useCallback(
    (itinerary: TripItinerary) => {
      if (!siteConfig.features.ride_mode_enabled) return;
      setPickMode('none');
      ride.startFromItinerary(itinerary);
      const firstLeg = itinerary.legs[0];
      trackEvent({ event_type: 'ride_start', lang, line_number: firstLeg?.line.number });
      if (firstLeg) {
        const bounds = getBboxForCoordinates(firstLeg.segmentGeometry.coordinates);
        if (bounds) triggerFocus({ bounds });
      }
      if (!isDesktop) {
        setMobileTab('map');
        setMobileRideExpanded(false);
      }
    },
    [ride, isDesktop, triggerFocus, lang, siteConfig.features.ride_mode_enabled],
  );

  const handleStartRideLine = useCallback(
    (line: BusLine, dirMode: DirectionMode) => {
      if (!siteConfig.features.ride_mode_enabled) return;
      setPickMode('none');
      ride.startFromLine(line, dirMode);
      trackEvent({ event_type: 'ride_start', lang, line_number: line.number });
      const bounds = getBboxForCoordinates(line.geometry.coordinates);
      if (bounds) triggerFocus({ bounds });
      if (!isDesktop) {
        setMobileTab('map');
        setMobileRideExpanded(false);
      }
    },
    [ride, isDesktop, triggerFocus, lang, siteConfig.features.ride_mode_enabled],
  );

  const handleAdvanceRideLeg = useCallback(() => {
    const nextLeg = ride.session?.legs[ride.session.activeLegIndex + 1];
    ride.advanceToNextLeg();
    if (nextLeg) {
      const bounds = getBboxForCoordinates(nextLeg.segmentGeometry.coordinates);
      if (bounds) triggerFocus({ bounds });
    }
  }, [ride, triggerFocus]);

  const handleToggleRideFollow = useCallback(() => {
    if (ride.followGps) {
      ride.setFollowGps(false);
      return;
    }
    ride.setFollowGps(true);
    if (ride.gpsPosition) {
      triggerFocus({
        center: [ride.gpsPosition.lng, ride.gpsPosition.lat],
        zoom: 15.5,
      });
    } else if (ride.activeLeg) {
      const bounds = getBboxForCoordinates(ride.activeLeg.segmentGeometry.coordinates);
      if (bounds) triggerFocus({ bounds });
    }
  }, [ride, triggerFocus]);

  const handleFocusRideStop = useCallback(
    (stop: BusStop) => {
      ride.setFollowGps(false);
      handleFocusStop(stop);
    },
    [ride, handleFocusStop],
  );

  const isRideActive = Boolean(ride.session && ride.activeLeg && ride.progress);

  const panelContent =
    ride.session && ride.activeLeg && ride.progress ? (
      <RideModePanel
        lang={lang}
        session={ride.session}
        activeLeg={ride.activeLeg}
        progress={ride.progress}
        gpsPosition={ride.gpsPosition}
        gpsStatus={ride.gpsStatus}
        soundEnabled={ride.soundEnabled}
        followGps={ride.followGps}
        wakeLockActive={ride.wakeLockActive}
        onStopRide={ride.stopRide}
        onChangeTargetStop={ride.setTargetStopIndex}
        onAdvanceLeg={handleAdvanceRideLeg}
        onRetryGps={ride.retryGps}
        onManualSyncStop={ride.manualSyncStop}
        onFocusStop={handleFocusRideStop}
        onToggleSound={ride.toggleSound}
        onToggleFollowGps={handleToggleRideFollow}
        onTestAlert={ride.testAlert}
        stopLandmarks={stopLandmarks}
        radarEnabled={siteConfig.features.live_radar_enabled}
        shareRadar={ride.shareRadar}
        radarStatus={ride.radarStatus}
        onToggleShareRadar={ride.toggleShareRadar}
        weather={weather}
      />
    ) : mode === 'planner' && siteConfig.features.trip_planner_enabled ? (
      <TripPlanner
        lang={lang}
        lines={lines}
        osmStops={osmStops}
        pickMode={pickMode}
        onSetPickMode={handleSetPickMode}
        nearMeResult={nearMeResult}
        onSetNearMePoint={(pt) => {
          setNearMePoint(pt);
          if (pt) {
            trackEvent({ event_type: 'near_me', lang });
            const res = findNearestServedStop(pt, lines, walkGraph, preferFlatWalk);
            if (res) {
              const bounds = getNearMeFocusBounds(res);
              if (bounds) triggerFocus({ bounds });
            }
          }
        }}
        onFocusNearStop={handleFocusStop}
        originPoint={originPoint}
        destinationPoint={destinationPoint}
        onSetOriginPoint={(pt) => {
          setOriginPoint(pt);
          setSelectedItineraryIndex(0);
        }}
        onSetDestinationPoint={(pt) => {
          setDestinationPoint(pt);
          setSelectedItineraryIndex(0);
        }}
        itineraries={itineraries}
        selectedItineraryIndex={selectedItineraryIndex}
        onSelectItineraryIndex={(index) => {
          setSelectedItineraryIndex(index);
        }}
        onOpenLine={(line) => handleSelectLine(line)}
        onStartRideItinerary={handleStartRideItinerary}
        onViewItineraryOnMap={!isDesktop ? () => setMobileTab('map') : undefined}
        weather={weather}
        stopLandmarks={stopLandmarks}
        taxiStands={taxiStands}
        walkGraph={walkGraph}
        preferFlatWalk={preferFlatWalk}
        onTogglePreferFlatWalk={() => setPreferFlatWalk((prev) => !prev)}
        onFocusPoint={handleFocusPoint}
        reachMode={reachMode}
        reachThreshold={reachThreshold}
        reachResult={reachResult}
        onSetReachOrigin={(pt) => {
          setReachOriginPoint(pt);
          if (pt) {
            const res = computeReachMap(pt, lines, reachMode, reachThreshold, walkGraph);
            const bounds = getReachFocusBounds(res);
            if (bounds) triggerFocus({ bounds });
          }
        }}
        onChangeReachMode={setReachMode}
        onChangeReachThreshold={setReachThreshold}
        onSelectReachDestination={handleSelectReachDestination}
      />
    ) : (
      <LineExplorer
        lang={lang}
        lines={lines}
        selectedLine={selectedLine}
        direction={direction}
        favoriteIds={favoriteIds}
        onToggleFavorite={handleToggleFavorite}
        onSelectLine={handleSelectLine}
        onViewLineOnMap={!isDesktop ? handleViewLineOnMap : undefined}
        onChangeDirection={setDirection}
        onFocusStop={handleFocusStop}
        onReportLine={(line) => handleOpenReport(line)}
        onStartRideLine={handleStartRideLine}
        autoFocusSearch={!isDesktop && mobileTab === 'lines' && autoFocusLineSearch}
        onAutoFocusHandled={() => setAutoFocusLineSearch(false)}
        showPageHeader={!isDesktop && mobileTab === 'lines'}
        layoutVariant={isDesktop ? 'desktop' : 'mobile'}
        weather={weather}
        stopLandmarks={stopLandmarks}
        radarEnabled={siteConfig.features.live_radar_enabled}
        liveSignalsByLine={liveRadar.signalsByLine}
        onSubmitCheckin={liveRadar.submitCheckin}
        onFocusLiveSignal={handleFocusLiveSignal}
      />
    );

  const mobileRideTargetStop =
    ride.activeLeg
      ? (ride.activeLeg.stops[ride.activeLeg.targetStopIndex] ??
        ride.activeLeg.stops[ride.activeLeg.stops.length - 1] ??
        null)
      : null;

  const mobileRideTargetDist =
    ride.progress && ride.progress.distanceToTargetMeters !== null
      ? formatRideDistance(ride.progress.distanceToTargetMeters, lang)
      : null;

  const mobileRideHeader =
    ride.session && ride.activeLeg && ride.progress ? (
      <div className="flex items-center gap-2 min-w-0">
        <LineBadge
          number={ride.activeLeg.line.number}
          color={ride.activeLeg.line.color}
          size="sm"
        />
        <span className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate tabular-nums">
          {ride.progress.stage === 'arriving' ? (
            t.ride.stageArrivingTitle
          ) : ride.progress.stopsRemaining > 0 ? (
            <span className="inline-flex items-center gap-1">
              <span dir="ltr">{ride.progress.stopsRemaining}</span>
              <span>{formatStopsRemainingLabel(ride.progress.stopsRemaining, lang)}</span>
            </span>
          ) : (
            t.ride.stopsRemainingZero
          )}
        </span>
      </div>
    ) : undefined;

  const bannerText =
    lang === 'ar'
      ? siteConfig.announcement.text_ar || siteConfig.announcement.text_en
      : siteConfig.announcement.text_en || siteConfig.announcement.text_ar;

  const announcementBanner =
    siteConfig.announcement.enabled && !bannerDismissed && bannerText.trim() ? (
      <div
        data-testid="public-announcement-banner"
        className={`px-3.5 py-2 border-b text-[11px] flex items-start justify-between gap-2 shrink-0 ${
          siteConfig.announcement.type === 'warning'
            ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-200'
            : siteConfig.announcement.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800/70 dark:text-emerald-200'
              : 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/60 dark:border-sky-800/70 dark:text-sky-200'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          <Megaphone className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
          <p className="leading-snug font-medium">{bannerText}</p>
        </div>
        <button
          type="button"
          onClick={() => setBannerDismissed(true)}
          aria-label="Close"
          className="p-0.5 rounded opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    ) : null;

  const selectedLineStatus = selectedLine
    ? getLineServiceStatus(selectedLine.first_departure, selectedLine.last_departure)
    : null;

  const mobileBodyContent = loading ? (
    <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-2">
      <div className="w-5 h-5 border-2 border-[#0155A6] dark:border-[#34D399] border-t-transparent rounded-full animate-spin" />
      <p className="text-xs text-[#4A657A] dark:text-[#85A3BC]">{t.app.loading}</p>
    </div>
  ) : loadError ? (
    <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
      <p className="text-xs text-rose-600 dark:text-rose-400">{t.app.loadError}</p>
      <button
        type="button"
        onClick={() => void handleRetryLoad()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-medium text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
        <span>{t.app.retry}</span>
      </button>
    </div>
  ) : (
    <div className="flex flex-col h-full min-h-0">
      {announcementBanner}
      <div className="flex-1 min-h-0 overflow-hidden">{panelContent}</div>
    </div>
  );

  if (!loading && siteConfig.maintenance.enabled) {
    const maintenanceText =
      lang === 'ar'
        ? siteConfig.maintenance.message_ar || siteConfig.maintenance.message_en
        : siteConfig.maintenance.message_en || siteConfig.maintenance.message_ar;
    return (
      <div
        dir={dir}
        data-testid="maintenance-screen"
        className="fixed inset-0 flex flex-col items-center justify-center p-6 bg-[#F2F7FA] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA] overflow-y-auto"
      >
        <div className="w-full max-w-md rounded-2xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-6 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-600 dark:text-amber-300">
            <Wrench className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold tracking-tight">{t.app.brand}</h1>
            <p className="text-xs leading-relaxed text-[#4A657A] dark:text-[#85A3BC]">
              {maintenanceText}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleChangeLang(lang === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold cursor-pointer"
            >
              {lang === 'ar' ? 'English' : 'العربية'}
            </button>
            {siteConfig.contact.email && (
              <a
                href={`mailto:${siteConfig.contact.email}`}
                className="px-3 py-1.5 rounded-lg bg-[#0155A6] dark:bg-[#01A069] text-white text-xs font-semibold"
              >
                {siteConfig.contact.email}
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={dir}
      className="relative w-full h-[100dvh] flex bg-[#F2F7FA] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA] overflow-hidden"
    >
      {/* Desktop Fixed Sidebar (>= 768px) */}
      {isDesktop && desktopSidebarOpen && (
        <aside className="hidden md:flex md:w-[400px] lg:w-[432px] md:shrink-0 h-[100dvh] bg-white dark:bg-[#081828] border-e border-[#DCE6EE] dark:border-[#183550] flex-col z-20">
        {/* Sidebar Brand Header + Primary Tabs */}
        <div className="px-4 pt-3.5 border-b border-[#DCE6EE] dark:border-[#183550] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {lang === 'en' ? (
              <div className="min-w-0 space-y-0.5">
                <img
                  src={theme === 'dark' ? '/logo-tetoway-dark.png' : '/logo-tetoway.png'}
                  alt={t.app.brand}
                  className="h-9 w-auto object-contain"
                />
                <p className="text-[11px] text-[#4A657A] dark:text-[#85A3BC] truncate">
                  {t.app.subtitle}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/logo-pin.png"
                  alt={t.app.brand}
                  className="w-9 h-9 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <h1 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA] truncate">
                    {t.app.brand}
                  </h1>
                  <p className="text-[11px] text-[#4A657A] dark:text-[#85A3BC] truncate">
                    {t.app.subtitle}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {offlineMap.supported && siteConfig.features.offline_map_enabled && (
                <OfflineMapButton
                  lang={lang}
                  isCached={offlineMap.isCached}
                  onClick={offlineMap.openModal}
                />
              )}
              <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded border bg-[#EEF5F9] dark:bg-[#0D2236] border-[#DCE6EE] dark:border-[#183550] text-[#0155A6] dark:text-[#34D399] tabular-nums">
                {lines.length > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <span dir="ltr">{lines.length}</span>
                    <span>{t.app.linesCountUnit}</span>
                  </span>
                ) : (
                  t.app.networkBadge
                )}
              </span>
            </div>
          </div>

          {isRideActive ? (
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0155A6] dark:text-[#34D399]">
                <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{t.ride.title}</span>
              </div>
              <button
                type="button"
                onClick={ride.stopRide}
                className="text-[11px] font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 cursor-pointer"
              >
                {t.ride.endRide}
              </button>
            </div>
          ) : (
            <div
              className={`grid ${
                siteConfig.features.trip_planner_enabled ? 'grid-cols-2' : 'grid-cols-1'
              } -mx-4 px-4 border-t border-[#E6EFF5] dark:border-[#142B42]`}
            >
              <button
                type="button"
                onClick={() => handleChangeMode('explorer')}
                data-testid="nav-explorer"
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  mode === 'explorer'
                    ? 'border-[#0155A6] dark:border-[#34D399] text-[#041626] dark:text-[#EFF6FA]'
                    : 'border-transparent text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA]'
                }`}
              >
                <Compass
                  className={`w-3.5 h-3.5 ${
                    mode === 'explorer' ? 'text-[#0155A6] dark:text-[#34D399]' : ''
                  }`}
                  strokeWidth={1.75}
                />
                <span>{t.nav.explorer}</span>
              </button>

              {siteConfig.features.trip_planner_enabled && (
                <button
                  type="button"
                  onClick={() => handleChangeMode('planner')}
                  data-testid="nav-planner"
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    mode === 'planner'
                      ? 'border-[#01A069] dark:border-[#38BDF8] text-[#041626] dark:text-[#EFF6FA]'
                      : 'border-transparent text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA]'
                  }`}
                >
                  <Route
                    className={`w-3.5 h-3.5 ${
                      mode === 'planner' ? 'text-[#01A069] dark:text-[#38BDF8]' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{t.nav.planner}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Body */}
        {announcementBanner}
        <div className="flex-1 min-h-0 overflow-hidden">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-2">
              <div className="w-5 h-5 border-2 border-[#0155A6] dark:border-[#34D399] border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-[#4A657A] dark:text-[#85A3BC]">{t.app.loading}</p>
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
              <p className="text-xs text-rose-600 dark:text-rose-400">{t.app.loadError}</p>
              <button
                type="button"
                onClick={() => void handleRetryLoad()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-medium text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{t.app.retry}</span>
              </button>
            </div>
          ) : (
            panelContent
          )}
        </div>

        <ContactFooter
          lang={lang}
          contact={siteConfig.contact}
          showReport={siteConfig.features.report_issue_enabled}
          onOpenReport={() => handleOpenReport()}
        />
        </aside>
      )}

      {/* Main Map Area */}
      <main className="relative flex-1 min-w-0 h-[100dvh]">
        {isDesktop && (
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen((prev) => !prev)}
            data-testid="desktop-sidebar-toggle"
            aria-label={desktopSidebarOpen ? t.nav.collapseSidebar : t.nav.expandSidebar}
            title={desktopSidebarOpen ? t.nav.collapseSidebar : t.nav.expandSidebar}
            className="hidden md:flex items-center justify-center absolute top-1/2 -translate-y-1/2 start-0 z-20 h-12 w-5 rounded-e-lg border border-s-0 border-[#DCE6EE] dark:border-[#183550] bg-white/95 dark:bg-[#081828]/95 hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] shadow-sm transition-colors cursor-pointer"
          >
            {desktopSidebarOpen ? (
              lang === 'ar' ? (
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
              )
            ) : lang === 'ar' ? (
              <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        )}

        <TopBar
          lang={lang}
          onChangeLang={handleChangeLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          mode={mode}
          showOsmStops={showOsmStops}
          onToggleOsmStops={() => setShowOsmStops((prev) => !prev)}
          osmStopCount={osmStops.length}
          selectedLine={selectedLine}
          onFitSelectedLine={handleFitSelectedLine}
          onResetMapView={handleResetMapView}
          pickMode={pickMode}
          onCancelPickMode={() => setPickMode('none')}
          showInstallButton={!pwa.isStandalone}
          onInstallApp={pwa.handleInstallClick}
          rideActive={isRideActive}
          weather={weather}
        />

        <MapStyleControl
          lang={lang}
          theme={theme}
          mapStyle={effectiveMapStyle}
          buildings3d={buildings3d}
          isOnline={isOnline}
          onChangeMapStyle={setMapStyle}
          onToggleBuildings3d={() => setBuildings3d((prev) => !prev)}
        />

        <TransitMap
          lang={lang}
          theme={theme}
          mapStyle={effectiveMapStyle}
          buildings3d={buildings3d}
          mode={mode}
          lines={lines}
          osmStops={osmStops}
          showOsmStops={showOsmStops}
          selectedLine={selectedLine}
          direction={direction}
          pickMode={pickMode}
          nearMeResult={nearMeResult}
          originPoint={originPoint}
          destinationPoint={destinationPoint}
          activeItinerary={activeItinerary}
          rideLeg={ride.activeLeg}
          rideProgress={ride.progress}
          rideGpsPosition={ride.gpsPosition}
          rideFollowGps={ride.followGps}
          liveSignals={liveRadar.signals}
          reachResult={reachResult}
          focusTarget={focusTarget}
          onSelectLine={(line) => handleSelectLine(line)}
          onSetOriginFromStop={(pt) => handleSetTripPointFromStop('origin', pt)}
          onSetDestinationFromStop={(pt) => handleSetTripPointFromStop('destination', pt)}
          onMapPick={handleMapPick}
          onDisableRideFollow={() => ride.setFollowGps(false)}
          onSelectReachDestination={handleSelectReachDestination}
        />

        {/* Mobile Floating Search Bar on Map (< 768px) */}
        {!isDesktop &&
          mobileTab === 'map' &&
          !isRideActive &&
          pickMode === 'none' && (
            <div
              dir={dir}
              data-testid="mobile-map-search-bar"
              className="md:hidden absolute top-[calc(3.5rem+env(safe-area-inset-top))] inset-x-3 z-20"
            >
              <div className="bg-white/95 dark:bg-[#081828]/95 backdrop-blur-sm border border-[#DCE6EE] dark:border-[#183550] rounded-xl shadow-sm flex items-center overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLineId(null);
                    setMode('explorer');
                    setAutoFocusLineSearch(true);
                    setMobileTab('lines');
                  }}
                  data-testid="mobile-map-search-btn"
                  className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 text-start text-xs text-[#526D82] dark:text-[#85A3BC] hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
                >
                  <MapPin
                    className="w-4 h-4 text-[#0155A6] dark:text-[#34D399] shrink-0"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{t.explorer.mapSearchPlaceholder}</span>
                </button>
                {siteConfig.features.trip_planner_enabled && (
                  <>
                    <span className="w-px h-5 bg-[#DCE6EE] dark:bg-[#183550] shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setMode('planner');
                        setMobileTab('planner');
                      }}
                      data-testid="mobile-map-planner-btn"
                      className="shrink-0 flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0155A6] dark:text-[#34D399] hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Route className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{t.nav.planner}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

        {/* Mobile Floating Selected-Line Card on Map */}
        {!isDesktop &&
          mobileTab === 'map' &&
          mode !== 'planner' &&
          selectedLine &&
          !isRideActive &&
          pickMode === 'none' && (
            <div
              dir={dir}
              data-testid="mobile-map-line-card"
              className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] inset-x-3 z-30 rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white/95 dark:bg-[#081828]/95 backdrop-blur-sm shadow-lg p-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <LineBadge number={selectedLine.number} color={selectedLine.color} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] leading-snug">
                      <BidiText
                        label={{
                          text: resolveHubName(
                            direction === 'outbound'
                              ? selectedLine.origin_key
                              : selectedLine.destination_key,
                            lang,
                          ),
                          dir,
                        }}
                      />
                    </div>
                    <div className="text-[11px] font-medium text-[#4A657A] dark:text-[#85A3BC] mt-0.5 flex items-center gap-1 leading-snug">
                      <span className="shrink-0">{lang === 'ar' ? '←' : '→'}</span>
                      <BidiText
                        label={{
                          text: resolveHubName(
                            direction === 'outbound'
                              ? selectedLine.destination_key
                              : selectedLine.origin_key,
                            lang,
                          ),
                          dir,
                        }}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex-wrap">
                      {selectedLineStatus && (
                        <span className="inline-flex items-center gap-1">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              selectedLineStatus.isEndingSoon
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : selectedLineStatus.isActive
                                  ? 'bg-[#01A069] dark:bg-[#34D399]'
                                  : 'bg-[#94A3B8] dark:bg-[#64748B]'
                            }`}
                          />
                          <span>
                            {selectedLineStatus.isActive
                              ? t.explorer.serviceActive
                              : t.explorer.serviceEnded}
                          </span>
                        </span>
                      )}
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <span>{t.explorer.frequencyPrefix}</span>
                        <span dir="ltr">{selectedLine.frequency_mins}</span>
                        <span>{t.explorer.minutesUnit}</span>
                      </span>
                      <span>·</span>
                      <span className="font-semibold text-[#041626] dark:text-[#EFF6FA] inline-flex items-center gap-0.5">
                        <span dir="ltr">{formatMad(selectedLine.price_mad)}</span>
                        <span>{t.explorer.currency}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedLineId(null)}
                  aria-label={t.pwa.close}
                  data-testid="mobile-map-line-close"
                  className="p-1 rounded-md text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] hover:bg-[#F2F7FA] dark:hover:bg-[#0D2236] shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDirection((prev) => (prev === 'outbound' ? 'inbound' : 'outbound'))
                  }
                  data-testid="mobile-map-line-flip"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] cursor-pointer shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#526D82] dark:text-[#85A3BC]" strokeWidth={1.75} />
                  <span>
                    {direction === 'outbound' ? t.explorer.outbound : t.explorer.inbound}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('explorer');
                    setMobileTab('lines');
                  }}
                  data-testid="mobile-map-line-details"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA] cursor-pointer whitespace-nowrap"
                >
                  <Clock className="w-3.5 h-3.5 text-[#01A069] dark:text-[#34D399] shrink-0" strokeWidth={1.75} />
                  <span>{t.explorer.timetableBtn}</span>
                </button>

                {selectedLine.stops.length >= 2 && siteConfig.features.ride_mode_enabled && (
                  <button
                    type="button"
                    onClick={() => handleStartRideLine(selectedLine, direction)}
                    data-testid="mobile-map-line-ride"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{t.ride.startRideBtn}</span>
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Mobile Floating Active-Trip Card on Map */}
        {!isDesktop &&
          mobileTab === 'map' &&
          mode === 'planner' &&
          activeItinerary &&
          !isRideActive &&
          pickMode === 'none' && (
            <div
              dir={dir}
              data-testid="mobile-map-trip-card"
              className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] inset-x-3 z-30 rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white/95 dark:bg-[#081828]/95 backdrop-blur-sm shadow-lg p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  {activeItinerary.legs.map((leg, idx) => (
                    <LineBadge
                      key={`${leg.line.id}-${idx}`}
                      number={leg.line.number}
                      color={leg.line.color}
                      size="sm"
                    />
                  ))}
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[#0155A6] dark:text-[#38BDF8]">
                    {activeItinerary.type === 'direct'
                      ? t.planner.directRouteBadge
                      : t.planner.transferRouteBadge}
                  </span>
                </div>

                <div className="shrink-0 flex items-center gap-2 text-xs font-bold text-[#041626] dark:text-[#EFF6FA] tabular-nums">
                  <span className="text-[#0155A6] dark:text-[#34D399] inline-flex items-center gap-0.5">
                    <span dir="ltr">~{activeItinerary.totalMinutes}</span>
                    <span className="text-[10px] font-medium">{t.explorer.minutesUnit}</span>
                  </span>
                  <span className="text-[#DCE6EE] dark:text-[#183550]">|</span>
                  <span className="inline-flex items-center gap-0.5">
                    <span dir="ltr">{formatMad(activeItinerary.totalFareMad)}</span>
                    <span className="text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                      {t.explorer.currency}
                    </span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMobileTab('planner')}
                  data-testid="mobile-map-trip-details"
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
                >
                  <Route className="w-3.5 h-3.5 text-[#01A069] dark:text-[#38BDF8] shrink-0" strokeWidth={1.75} />
                  <span>{t.nav.planner}</span>
                </button>
                {siteConfig.features.ride_mode_enabled && (
                  <button
                    type="button"
                    onClick={() => handleStartRideItinerary(activeItinerary)}
                    data-testid="mobile-map-trip-ride"
                    className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{t.ride.startTripRideBtn}</span>
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Mobile Floating Reach Summary Card on Map */}
        {!isDesktop &&
          mobileTab === 'map' &&
          mode === 'planner' &&
          reachResult &&
          !activeItinerary &&
          !isRideActive &&
          pickMode === 'none' && (
            <div
              dir={dir}
              data-testid="mobile-map-reach-card"
              className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] inset-x-3 z-30 rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white/95 dark:bg-[#081828]/95 backdrop-blur-sm shadow-lg p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#041626] dark:text-[#EFF6FA] tabular-nums inline-flex items-center gap-1.5">
                  <span dir="ltr" className="text-[#01A069] dark:text-[#34D399]">
                    {reachResult.reachableHubs.length}
                  </span>
                  <span>{t.reach.areasUnit}</span>
                  <span>·</span>
                  <span dir="ltr">{reachResult.threshold}</span>
                  <span className="text-[11px] font-medium text-[#526D82] dark:text-[#85A3BC]">
                    {reachResult.mode === 'time' ? t.explorer.minutesUnit : t.explorer.currency}
                  </span>
                </div>
                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.reach.approxNote}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileTab('planner')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
                >
                  {t.reach.editBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setReachOriginPoint(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[11px] font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
                >
                  {t.reach.clearBtn}
                </button>
              </div>
            </div>
          )}

        {/* Mobile Ride Mode Overlay */}
        {!isDesktop && isRideActive && (
          mobileRideExpanded ? (
            <div
              dir={dir}
              data-testid="mobile-ride-expanded"
              className="md:hidden fixed top-0 inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 bg-white dark:bg-[#081828] flex flex-col pt-[env(safe-area-inset-top)]"
            >
              <div className="shrink-0 px-3.5 py-2.5 border-b border-[#DCE6EE] dark:border-[#183550] flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">{mobileRideHeader}</div>
                <button
                  type="button"
                  onClick={() => setMobileRideExpanded(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-xs font-medium text-[#041626] dark:text-[#EFF6FA] cursor-pointer shrink-0"
                >
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{t.sheet.collapse}</span>
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">{panelContent}</div>
            </div>
          ) : (
            <div
              dir={dir}
              data-testid="mobile-ride-bar"
              className={`md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] inset-x-3 z-30 rounded-xl border backdrop-blur-sm shadow-lg p-2.5 space-y-2 transition-colors ${
                ride.progress?.stage === 'arriving'
                  ? 'bg-emerald-50/95 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700'
                  : ride.progress?.stage === 'approaching'
                    ? 'bg-amber-50/95 dark:bg-amber-950/90 border-amber-300 dark:border-amber-700'
                    : ride.progress?.stage === 'passed'
                      ? 'bg-rose-50/95 dark:bg-rose-950/90 border-rose-300 dark:border-rose-700'
                      : 'bg-white/95 dark:bg-[#081828]/95 border-[#DCE6EE] dark:border-[#183550]'
              }`}
            >
              {/* Row 1: Line badge, stops + distance, alighting stop, Expand & End */}
              <div className="flex items-start justify-between gap-2">
                {ride.activeLeg && ride.progress && (
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <LineBadge
                      number={ride.activeLeg.line.number}
                      color={ride.activeLeg.line.color}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1 leading-tight">
                      <div
                        className={`text-xs font-bold flex items-center gap-1 flex-wrap tabular-nums ${
                          ride.progress.stage === 'arriving'
                            ? 'text-[#016E48] dark:text-[#34D399]'
                            : ride.progress.stage === 'approaching'
                              ? 'text-amber-800 dark:text-amber-300'
                              : ride.progress.stage === 'passed'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-[#041626] dark:text-[#EFF6FA]'
                        }`}
                      >
                        {ride.progress.stage === 'arriving' ? (
                          <span>{t.ride.stageArrivingTitle}</span>
                        ) : ride.progress.stage === 'passed' ? (
                          <span>{t.ride.stagePassedTitle}</span>
                        ) : ride.progress.stopsRemaining > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <span dir="ltr">{ride.progress.stopsRemaining}</span>
                            <span>
                              {formatStopsRemainingLabel(ride.progress.stopsRemaining, lang)}
                            </span>
                          </span>
                        ) : (
                          <span>{t.ride.stopsRemainingZero}</span>
                        )}
                        {mobileRideTargetDist && (
                          <>
                            <span className="opacity-50">·</span>
                            <span
                              dir="ltr"
                              data-testid="mobile-ride-distance"
                              className={
                                ride.progress.stage === 'riding'
                                  ? 'text-[#0155A6] dark:text-[#38BDF8]'
                                  : ''
                              }
                            >
                              {mobileRideTargetDist.value} {mobileRideTargetDist.unit}
                            </span>
                          </>
                        )}
                      </div>

                      {mobileRideTargetStop && (
                        <div className="mt-0.5 text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate flex items-center gap-1">
                          <span className="shrink-0">
                            {ride.activeLeg.isTransferLeg
                              ? t.ride.transferStopLabel
                              : t.ride.alightAtLabel}
                            :
                          </span>
                          <BidiText
                            label={resolveStopLabel(mobileRideTargetStop, lang)}
                            className="font-medium text-[#041626] dark:text-[#EFF6FA] truncate"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileRideExpanded(true)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
                  >
                    <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{t.sheet.expand}</span>
                  </button>
                  <button
                    type="button"
                    onClick={ride.stopRide}
                    className="px-2 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[11px] font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    {t.ride.endRide}
                  </button>
                </div>
              </div>

              {/* Row 2: 1-tap Radar Share & Audio Alert toggles */}
              <div
                className={`grid gap-1.5 pt-2 border-t border-[#DCE6EE]/80 dark:border-[#183550]/80 ${
                  siteConfig.features.live_radar_enabled ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {siteConfig.features.live_radar_enabled && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ride.shareRadar}
                    onClick={ride.toggleShareRadar}
                    data-testid="mobile-ride-share-radar"
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                      ride.radarStatus === 'sharing'
                        ? 'bg-emerald-50 border-emerald-300 text-[#01754E] dark:bg-emerald-950/55 dark:border-emerald-700/80 dark:text-[#34D399]'
                        : ride.shareRadar
                          ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/50 dark:border-amber-700/70 dark:text-amber-300'
                          : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#EFF6FA]'
                    }`}
                  >
                    {ride.radarStatus === 'sharing' ? (
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#01A069] dark:bg-[#34D399] opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#01A069] dark:bg-[#34D399]" />
                      </span>
                    ) : ride.shareRadar ? (
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    ) : (
                      <Radio className="w-3.5 h-3.5 shrink-0 text-[#526D82] dark:text-[#85A3BC]" strokeWidth={1.75} />
                    )}
                    <span className="truncate">
                      {!ride.shareRadar
                        ? t.radar.shareCompactBtn
                        : ride.radarStatus === 'sharing'
                          ? t.radar.sharingCompactActive
                          : t.radar.sharingCompactWaiting}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={ride.soundEnabled}
                  onClick={ride.toggleSound}
                  data-testid="mobile-ride-sound-toggle"
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                    ride.soundEnabled
                      ? 'bg-[#F4F8FB] border-[#DCE6EE] text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#EFF6FA]'
                      : 'bg-[#F4F8FB]/70 border-[#DCE6EE] text-[#7C97AE] dark:bg-[#0D2236]/50 dark:border-[#183550] dark:text-[#6B8BA5]'
                  }`}
                >
                  {ride.soundEnabled ? (
                    <Bell className="w-3.5 h-3.5 shrink-0 text-[#0155A6] dark:text-[#34D399]" strokeWidth={1.75} />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  )}
                  <span className="truncate">
                    {ride.soundEnabled ? t.ride.alertOnShort : t.ride.alertOffShort}
                  </span>
                </button>
              </div>
            </div>
          )
        )}

        {/* Mobile Full-Screen Tab Overlays (< 768px) */}
        {!isDesktop &&
          pickMode === 'none' &&
          !isRideActive &&
          mobileTab !== 'map' && (
            <div
              dir={dir}
              data-testid="mobile-page-overlay"
              className="md:hidden fixed top-0 inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 bg-[#F4F8FB] dark:bg-[#05101C] flex flex-col pt-[env(safe-area-inset-top)]"
            >
              {mobileTab === 'more' ? (
                <MobileMoreView
                  lang={lang}
                  onChangeLang={handleChangeLang}
                  theme={theme}
                  onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                  offlineSupported={
                    offlineMap.supported && siteConfig.features.offline_map_enabled
                  }
                  isOfflineCached={offlineMap.isCached}
                  onOpenOfflineModal={offlineMap.openModal}
                  showOsmStops={showOsmStops}
                  onToggleOsmStops={() => setShowOsmStops((prev) => !prev)}
                  osmStopCount={osmStops.length}
                  showInstallButton={!pwa.isStandalone}
                  onInstallApp={pwa.handleInstallClick}
                  showReportButton={siteConfig.features.report_issue_enabled}
                  contact={siteConfig.contact}
                  onOpenReport={() => handleOpenReport()}
                />
              ) : (
                <>
                  <header className="shrink-0 bg-white dark:bg-[#081828] border-b border-[#DCE6EE] dark:border-[#183550] px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src="/logo-pin.png"
                        alt={t.app.brand}
                        className="w-6 h-6 object-contain shrink-0"
                      />
                      <span className="text-sm font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA] truncate">
                        {t.app.brand}
                      </span>
                    </div>

                    <div className="inline-flex items-center divide-x rtl:divide-x-reverse divide-[#DCE6EE] dark:divide-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] rounded-lg overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                        aria-label={theme === 'dark' ? t.nav.lightTheme : t.nav.darkTheme}
                        className="p-1.5 text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
                      >
                        {theme === 'dark' ? (
                          <Sun className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                        ) : (
                          <Moon className="w-3.5 h-3.5 text-[#0155A6]" strokeWidth={1.75} />
                        )}
                      </button>
                      <button
                        type="button"
                        dir="ltr"
                        onClick={() => handleChangeLang('en')}
                        className={`px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          lang === 'en'
                            ? 'bg-[#041626] text-white dark:bg-[#01A069] dark:text-white'
                            : 'text-[#4A657A] dark:text-[#85A3BC]'
                        }`}
                      >
                        {TRANSLATIONS.en.nav.langBadge}
                      </button>
                      <button
                        type="button"
                        dir="rtl"
                        onClick={() => handleChangeLang('ar')}
                        className={`px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          lang === 'ar'
                            ? 'bg-[#041626] text-white dark:bg-[#01A069] dark:text-white'
                            : 'text-[#4A657A] dark:text-[#85A3BC]'
                        }`}
                      >
                        {TRANSLATIONS.ar.nav.langBadge}
                      </button>
                    </div>
                  </header>

                  <div className="flex-1 min-h-0 overflow-hidden">{mobileBodyContent}</div>
                </>
              )}
            </div>
          )}

        {/* Mobile Fixed Bottom Navigation (< 768px) */}
        {!isDesktop && pickMode === 'none' && (
          <MobileBottomNav
            lang={lang}
            activeTab={mobileTab}
            showPlanner={siteConfig.features.trip_planner_enabled}
            onSelectTab={handleSelectMobileTab}
          />
        )}
      </main>

      <InstallModal
        open={pwa.showGuideModal}
        lang={lang}
        isIos={pwa.isIos}
        canPromptInstall={pwa.canPromptInstall}
        onTriggerNativeInstall={() => void pwa.triggerNativeInstall()}
        onClose={pwa.closeGuideModal}
      />

      <OfflineMapModal
        open={offlineMap.modalOpen}
        lang={lang}
        isCached={offlineMap.isCached}
        isDownloading={offlineMap.isDownloading}
        progress={offlineMap.progress}
        error={offlineMap.error}
        onStartDownload={() => void offlineMap.startDownload()}
        onRemoveCache={() => void offlineMap.removeCache()}
        onClose={offlineMap.closeModal}
      />

      <ReportIssueModal
        open={reportModalOpen}
        lang={lang}
        line={reportTargetLine}
        reportEmail={siteConfig.contact.email}
        onClose={() => setReportModalOpen(false)}
      />
    </div>
  );
}

export default App;
