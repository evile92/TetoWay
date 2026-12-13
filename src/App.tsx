import * as turf from '@turf/turf';
import { Compass, Megaphone, PencilRuler, Radio, RotateCcw, Route, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LineBadge } from './components/BidiText';
import { ContactFooter } from './components/ContactFooter';
import { InstallModal } from './components/InstallModal';
import { LineExplorer } from './components/LineExplorer';
import { MapStyleControl } from './components/MapStyleControl';
import { MobileBottomSheet } from './components/MobileBottomSheet';
import { OfflineMapButton } from './components/OfflineMapButton';
import { OfflineMapModal } from './components/OfflineMapModal';
import { ReportIssueModal } from './components/ReportIssueModal';
import { RideModePanel } from './components/RideModePanel';
import { RouteEditor } from './components/RouteEditor';
import { TopBar } from './components/TopBar';
import { TransitMap } from './components/TransitMap';
import { TripPlanner } from './components/TripPlanner';
import { useOfflineMap } from './hooks/useOfflineMap';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useRideMode } from './hooks/useRideMode';
import { formatMad, getDir, resolveHubName, TRANSLATIONS } from './i18n';
import type {
  AppMode,
  BusLine,
  BusStop,
  DirectionMode,
  GeoPoint,
  Lang,
  MapFocusTarget,
  MapPickMode,
  MapStylePreset,
  OsmStop,
  SheetSnap,
  SiteConfig,
  Theme,
  TripItinerary,
} from './types/transit';
import { buildDeepLinkSearch, findLineByParam, parseDeepLink } from './utils/deepLink';
import { readStoredAdminToken } from './utils/githubAdmin';
import { formatStopsRemainingLabel } from './utils/rideTracker';
import {
  findNearestServedStop,
  getBboxForCoordinates,
  getNearMeFocusBounds,
  planTripItineraries,
} from './utils/transitGeo';
import { loadWalkGraph, type WalkGraph } from './utils/walkGraph';

const TETOUAN_CENTER: [number, number] = [-5.365, 35.573];
const THEME_STORAGE_KEY = 'tetoway-theme';
const LANG_STORAGE_KEY = 'tetoway-lang';
const FAVORITES_STORAGE_KEY = 'tetoway-favorites';
const MAP_STYLE_STORAGE_KEY = 'tetoway-map-style';
const MAP_3D_STORAGE_KEY = 'tetoway-map-3d';
const DEFAULT_SITE_CONFIG: SiteConfig = {
  announcement: {
    enabled: false,
    type: 'info',
    text_en: '',
    text_ar: '',
  },
};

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
  return 'en';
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

export function App() {
  const [initialDeepLink] = useState(() => parseDeepLink(window.location.search));
  const [editorEnabled, setEditorEnabled] = useState(
    () => initialDeepLink.editorAccess || Boolean(readStoredAdminToken()),
  );
  const [editorUrlActive, setEditorUrlActive] = useState(() => initialDeepLink.editorAccess);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [hasUnsavedLines, setHasUnsavedLines] = useState(false);
  const initialMode: AppMode =
    initialDeepLink.editorAccess &&
    !initialDeepLink.lineParam &&
    !initialDeepLink.from &&
    !initialDeepLink.to &&
    initialDeepLink.mode !== 'planner'
      ? 'editor'
      : (initialDeepLink.mode ?? 'explorer');

  const [lang, setLang] = useState<Lang>(() => readInitialLang(initialDeepLink.lang));
  const [theme, setTheme] = useState<Theme>(readInitialTheme);
  const [mapStyle, setMapStyle] = useState<MapStylePreset>(readInitialMapStyle);
  const [buildings3d, setBuildings3d] = useState<boolean>(readInitialBuildings3d);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [favoriteIds, setFavoriteIds] = useState<string[]>(readInitialFavorites);
  const [mode, setMode] = useState<AppMode>(initialMode);
  const [lines, setLines] = useState<BusLine[]>([]);
  const [osmStops, setOsmStops] = useState<OsmStop[]>([]);
  const [walkGraph, setWalkGraph] = useState<WalkGraph | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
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

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTargetLine, setReportTargetLine] = useState<BusLine | null>(null);

  const [mobileSnap, setMobileSnap] = useState<SheetSnap>('half');
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);
  const focusSeqRef = useRef(1);
  const deepLinkHydratedRef = useRef(false);
  const pwa = usePwaInstall();
  const offlineMap = useOfflineMap();
  const ride = useRideMode(lang);

  const canDismissWithBack =
    reportModalOpen ||
    offlineMap.modalOpen ||
    pwa.showGuideModal ||
    pickMode !== 'none' ||
    (mode === 'explorer' && selectedLineId !== null) ||
    (!isDesktop && mobileSnap !== 'collapsed');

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

  const effectiveMapStyle: MapStylePreset =
    !isOnline && mapStyle === 'satellite' ? 'default' : mapStyle;

  const fetchTransitDataset = useCallback(async () => {
    const [linesRes, osmRes, loadedWalkGraph, configRes] = await Promise.all([
      fetch('/data/tetouan-lines.json'),
      fetch('/data/osm-stops.json'),
      loadWalkGraph(),
      fetch('/data/site-config.json').catch(() => null),
    ]);

    if (!linesRes.ok) {
      throw new Error(`HTTP ${linesRes.status}`);
    }
    const linesJson = (await linesRes.json()) as BusLine[];
    const osmJson = osmRes.ok ? ((await osmRes.json()) as OsmStop[]) : [];
    const loadedConfig =
      configRes && configRes.ok
        ? ((await configRes.json().catch(() => DEFAULT_SITE_CONFIG)) as SiteConfig)
        : DEFAULT_SITE_CONFIG;
    return { linesJson, osmJson, loadedWalkGraph, loadedConfig };
  }, []);

  const hydrateDeepLink = useCallback(
    (loadedLines: BusLine[], loadedWalkGraph: WalkGraph | null) => {
      if (deepLinkHydratedRef.current) return;
      deepLinkHydratedRef.current = true;

      if (initialDeepLink.lineParam && initialMode !== 'planner') {
        const matched = findLineByParam(loadedLines, initialDeepLink.lineParam);
        if (matched) {
          setSelectedLineId(matched.id);
          const bounds = getBboxForCoordinates(matched.geometry.coordinates);
          if (bounds) {
            focusSeqRef.current += 1;
            setFocusTarget({ bounds, seq: focusSeqRef.current });
          }
        }
        return;
      }

      if (initialMode === 'editor' && loadedLines[0]) {
        setSelectedLineId(loadedLines[0].id);
        const bounds = getBboxForCoordinates(loadedLines[0].geometry.coordinates);
        if (bounds) {
          focusSeqRef.current += 1;
          setFocusTarget({ bounds, seq: focusSeqRef.current });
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
    [initialDeepLink, initialMode],
  );

  const handleRetryLoad = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { linesJson, osmJson, loadedWalkGraph, loadedConfig } = await fetchTransitDataset();
      setLines(linesJson);
      setOsmStops(osmJson);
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
      .then(({ linesJson, osmJson, loadedWalkGraph, loadedConfig }) => {
        if (!active) return;
        setLines(linesJson);
        setOsmStops(osmJson);
        setWalkGraph(loadedWalkGraph);
        setSiteConfig(loadedConfig);
        hydrateDeepLink(linesJson, loadedWalkGraph);
        setLoading(false);
      })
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

  const editorLine = useMemo(
    () => selectedLine ?? lines[0] ?? null,
    [selectedLine, lines],
  );

  const nearMeResult = useMemo(
    () => (nearMePoint ? findNearestServedStop(nearMePoint, lines, walkGraph) : null),
    [nearMePoint, lines, walkGraph],
  );

  const itineraries = useMemo(() => {
    if (!originPoint || !destinationPoint) return [];
    return planTripItineraries(originPoint, destinationPoint, lines, walkGraph);
  }, [originPoint, destinationPoint, lines, walkGraph]);

  const activeItinerary = useMemo(() => {
    if (itineraries.length === 0) return null;
    return itineraries[selectedItineraryIndex] ?? itineraries[0];
  }, [itineraries, selectedItineraryIndex]);

  const triggerFocus = useCallback((target: Omit<MapFocusTarget, 'seq'>) => {
    focusSeqRef.current += 1;
    setFocusTarget({ ...target, seq: focusSeqRef.current });
  }, []);

  const snapMobileToHalf = useCallback(() => {
    if (window.innerWidth < 768) {
      setMobileSnap('half');
    }
  }, []);

  const handleSelectLine = useCallback(
    (line: BusLine | null) => {
      if (!line) {
        setSelectedLineId(null);
        return;
      }
      setSelectedLineId(line.id);
      setDirection('outbound');
      if (mode === 'planner') {
        setMode('explorer');
      }
      const bounds = getBboxForCoordinates(line.geometry.coordinates);
      if (bounds) {
        triggerFocus({ bounds });
      }
      snapMobileToHalf();
    },
    [mode, snapMobileToHalf, triggerFocus],
  );

  const handleChangeMode = useCallback(
    (nextMode: AppMode) => {
      if (nextMode === 'editor' && !editorEnabled) return;
      setPickMode('none');
      setMode(nextMode);
      if (nextMode === 'editor' && !selectedLineId && lines[0]) {
        setSelectedLineId(lines[0].id);
        const bounds = getBboxForCoordinates(lines[0].geometry.coordinates);
        if (bounds) triggerFocus({ bounds });
      }
    },
    [editorEnabled, selectedLineId, lines, triggerFocus],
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
    const nextSearch = buildDeepLinkSearch(
      {
        lang,
        mode,
        selectedLine,
        direction,
        originPoint,
        destinationPoint,
        nearMePoint,
        selectedItineraryIndex,
        editorEnabled: editorUrlActive || mode === 'editor',
      },
      { includeEditor: true },
    );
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
    editorUrlActive,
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
      } else if (mode === 'explorer' && selectedLineId !== null) {
        setSelectedLineId(null);
      } else if (!isDesktop && mobileSnap !== 'collapsed') {
        setMobileSnap('collapsed');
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
    mobileSnap,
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
    mobileSnap,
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
    if (nextPickMode !== 'none') {
      setMobileSnap('collapsed');
    }
  }, []);

  const handleFocusStop = useCallback(
    (stop: BusStop) => {
      triggerFocus({
        center: [stop.lng, stop.lat],
        zoom: 16,
        openStopId: stop.id,
      });
      if (window.innerWidth < 768) {
        setMobileSnap('half');
      }
    },
    [triggerFocus],
  );

  const handleFitSelectedLine = useCallback(() => {
    const targetLine = mode === 'editor' ? editorLine : selectedLine;
    if (!targetLine) return;
    const bounds = getBboxForCoordinates(targetLine.geometry.coordinates);
    if (bounds) triggerFocus({ bounds });
  }, [mode, editorLine, selectedLine, triggerFocus]);

  const handleResetMapView = useCallback(() => {
    setSelectedLineId(null);
    triggerFocus({ center: TETOUAN_CENTER, zoom: 12.5 });
  }, [triggerFocus]);

  const handleUpdateLine = useCallback((updated: BusLine) => {
    setHasUnsavedLines(true);
    setLines((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  }, []);

  const handleAddLine = useCallback(
    (newLine: BusLine) => {
      setHasUnsavedLines(true);
      setLines((prev) => [...prev, newLine]);
      setSelectedLineId(newLine.id);
      const bounds = getBboxForCoordinates(newLine.geometry.coordinates);
      if (bounds) triggerFocus({ bounds });
    },
    [triggerFocus],
  );

  const handleDeleteLine = useCallback(
    (lineId: string) => {
      const remaining = lines.filter((l) => l.id !== lineId);
      const nextLine = remaining[0] ?? null;
      setHasUnsavedLines(true);
      setLines(remaining);
      setSelectedLineId(nextLine ? nextLine.id : null);
      if (nextLine) {
        const bounds = getBboxForCoordinates(nextLine.geometry.coordinates);
        if (bounds) triggerFocus({ bounds });
      }
    },
    [lines, triggerFocus],
  );

  const handleAdminUnlockChange = useCallback((unlocked: boolean) => {
    setAdminUnlocked(unlocked);
    if (unlocked) {
      setEditorEnabled(true);
    }
  }, []);

  const handleExitAdmin = useCallback(() => {
    setPickMode('none');
    setMode('explorer');
    setEditorEnabled(false);
    setEditorUrlActive(false);
  }, []);

  const handleEditorDragStop = useCallback(
    (stopIndex: number, lng: number, lat: number) => {
      if (!adminUnlocked || !editorLine) return;
      const nextStops = editorLine.stops.map((s, idx) =>
        idx === stopIndex ? { ...s, lng, lat } : s,
      );
      handleUpdateLine({ ...editorLine, stops: nextStops });
    },
    [adminUnlocked, editorLine, handleUpdateLine],
  );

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
      snapMobileToHalf();
    },
    [snapMobileToHalf],
  );

  const handleMapPick = useCallback(
    (point: GeoPoint) => {
      if (pickMode === 'near_me') {
        setNearMePoint(point);
        setPickMode('none');
        setMobileSnap('half');
        const res = findNearestServedStop(point, lines, walkGraph);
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

      if (pickMode === 'editor_add_stop' && adminUnlocked && editorLine) {
        const newNum = editorLine.stops.length + 1;
        const newStop: BusStop = {
          id: `${editorLine.id}_S${newNum}`,
          order: newNum,
          hub_key: null,
          name_en: `${TRANSLATIONS.en.explorer.unnamedStop} ${newNum}`,
          name_ar: `${TRANSLATIONS.ar.explorer.unnamedStop} ${newNum}`,
          lat: point.lat,
          lng: point.lng,
        };

        let inserted = [...editorLine.stops, newStop];
        if (editorLine.geometry.coordinates.length >= 2 && editorLine.stops.length >= 2) {
          const lineFeat = turf.lineString(editorLine.geometry.coordinates);
          const clickPt = turf.point([point.lng, point.lat]);
          const distToRoute = turf.pointToLineDistance(clickPt, lineFeat, { units: 'meters' });

          if (distToRoute <= 400) {
            const clickedLoc =
              turf.nearestPointOnLine(lineFeat, clickPt, { units: 'kilometers' }).properties
                ?.location ?? Infinity;

            let insertIndex = editorLine.stops.length;
            for (let i = 0; i < editorLine.stops.length; i++) {
              const s = editorLine.stops[i];
              const sLoc =
                turf.nearestPointOnLine(lineFeat, turf.point([s.lng, s.lat]), {
                  units: 'kilometers',
                }).properties?.location ?? 0;
              if (clickedLoc < sLoc) {
                insertIndex = i;
                break;
              }
            }
            const copy = [...editorLine.stops];
            copy.splice(insertIndex, 0, newStop);
            inserted = copy;
          }
        }

        const renumbered = inserted.map((s, idx) => ({
          ...s,
          order: idx + 1,
          id: `${editorLine.id}_S${idx + 1}`,
        }));

        handleUpdateLine({ ...editorLine, stops: renumbered });
        setPickMode('none');
        setMobileSnap('half');
      }
    },
    [
      pickMode,
      adminUnlocked,
      lines,
      walkGraph,
      editorLine,
      handleUpdateLine,
      handleSetTripPointFromStop,
      triggerFocus,
    ],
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
      setPickMode('none');
      ride.startFromItinerary(itinerary);
      const firstLeg = itinerary.legs[0];
      if (firstLeg) {
        const bounds = getBboxForCoordinates(firstLeg.segmentGeometry.coordinates);
        if (bounds) triggerFocus({ bounds });
      }
      snapMobileToHalf();
    },
    [ride, snapMobileToHalf, triggerFocus],
  );

  const handleStartRideLine = useCallback(
    (line: BusLine, dirMode: DirectionMode) => {
      setPickMode('none');
      ride.startFromLine(line, dirMode);
      const bounds = getBboxForCoordinates(line.geometry.coordinates);
      if (bounds) triggerFocus({ bounds });
      snapMobileToHalf();
    },
    [ride, snapMobileToHalf, triggerFocus],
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
      />
    ) : mode === 'editor' && editorLine ? (
      <RouteEditor
        lang={lang}
        lines={lines}
        selectedLine={editorLine}
        siteConfig={siteConfig}
        isUnlocked={adminUnlocked}
        onUnlockChange={handleAdminUnlockChange}
        hasUnsavedLines={hasUnsavedLines}
        onMarkLinesSaved={() => setHasUnsavedLines(false)}
        onSelectLine={(line) => {
          setSelectedLineId(line.id);
          const bounds = getBboxForCoordinates(line.geometry.coordinates);
          if (bounds) triggerFocus({ bounds });
        }}
        onUpdateLine={handleUpdateLine}
        onAddLine={handleAddLine}
        onDeleteLine={handleDeleteLine}
        onUpdateSiteConfig={setSiteConfig}
        pickMode={pickMode}
        onSetPickMode={handleSetPickMode}
        onFocusStop={handleFocusStop}
        onExitAdmin={handleExitAdmin}
      />
    ) : mode === 'planner' ? (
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
            const res = findNearestServedStop(pt, lines, walkGraph);
            if (res) {
              const bounds = getNearMeFocusBounds(res);
              if (bounds) triggerFocus({ bounds });
              snapMobileToHalf();
            }
          }
        }}
        onFocusNearStop={handleFocusStop}
        originPoint={originPoint}
        destinationPoint={destinationPoint}
        onSetOriginPoint={(pt) => {
          setOriginPoint(pt);
          setSelectedItineraryIndex(0);
          if (pt && destinationPoint) {
            snapMobileToHalf();
          }
        }}
        onSetDestinationPoint={(pt) => {
          setDestinationPoint(pt);
          setSelectedItineraryIndex(0);
          if (pt && originPoint) {
            snapMobileToHalf();
          }
        }}
        itineraries={itineraries}
        selectedItineraryIndex={selectedItineraryIndex}
        onSelectItineraryIndex={(index) => {
          setSelectedItineraryIndex(index);
          snapMobileToHalf();
        }}
        onOpenLine={(line) => handleSelectLine(line)}
        onStartRideItinerary={handleStartRideItinerary}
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
        onChangeDirection={setDirection}
        onFocusStop={handleFocusStop}
        onReportLine={(line) => handleOpenReport(line)}
        onStartRideLine={handleStartRideLine}
      />
    );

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
    siteConfig.announcement.enabled && !bannerDismissed && mode !== 'editor' && bannerText.trim() ? (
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

  return (
    <div
      dir={dir}
      className="relative w-full h-[100dvh] flex bg-[#F2F7FA] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA] overflow-hidden"
    >
      {/* Desktop Fixed Sidebar (>= 768px) */}
      {isDesktop && (
        <aside className="hidden md:flex md:w-[390px] lg:w-[410px] md:shrink-0 h-[100dvh] bg-white dark:bg-[#081828] border-e border-[#DCE6EE] dark:border-[#183550] flex-col z-20">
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
              {offlineMap.supported && (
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
          ) : mode === 'editor' ? (
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <PencilRuler className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{t.nav.editor}</span>
              </div>
              <button
                type="button"
                onClick={() => handleChangeMode('explorer')}
                className="text-[11px] font-medium text-[#4A657A] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] cursor-pointer"
              >
                {t.explorer.backToAll}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 -mx-4 px-4 border-t border-[#E6EFF5] dark:border-[#142B42]">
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

        <ContactFooter lang={lang} onOpenReport={() => handleOpenReport()} />
        </aside>
      )}

      {/* Main Map Area */}
      <main className="relative flex-1 min-w-0 h-[100dvh]">
        <TopBar
          lang={lang}
          onChangeLang={handleChangeLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          mode={mode}
          onChangeMode={handleChangeMode}
          showOsmStops={showOsmStops}
          onToggleOsmStops={() => setShowOsmStops((prev) => !prev)}
          osmStopCount={osmStops.length}
          selectedLine={mode === 'editor' ? editorLine : selectedLine}
          onFitSelectedLine={handleFitSelectedLine}
          onResetMapView={handleResetMapView}
          pickMode={pickMode}
          onCancelPickMode={() => setPickMode('none')}
          showEditorButton={editorEnabled}
          showInstallButton={!pwa.isStandalone}
          onInstallApp={pwa.handleInstallClick}
          rideActive={isRideActive}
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
          mode={mode === 'editor' && !adminUnlocked ? 'explorer' : mode}
          lines={lines}
          osmStops={osmStops}
          showOsmStops={showOsmStops}
          selectedLine={mode === 'editor' ? editorLine : selectedLine}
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
          focusTarget={focusTarget}
          onSelectLine={(line) => handleSelectLine(line)}
          onSetOriginFromStop={(pt) => handleSetTripPointFromStop('origin', pt)}
          onSetDestinationFromStop={(pt) => handleSetTripPointFromStop('destination', pt)}
          onMapPick={handleMapPick}
          onEditorDragStop={handleEditorDragStop}
          onDisableRideFollow={() => ride.setFollowGps(false)}
        />

        {/* Mobile Collapsible Bottom Sheet (< 768px) */}
        {!isDesktop && (
          <MobileBottomSheet
            lang={lang}
            mode={mode}
            onChangeMode={handleChangeMode}
            snap={mobileSnap}
            onChangeSnap={setMobileSnap}
            offlineSupported={offlineMap.supported}
            isOfflineCached={offlineMap.isCached}
            onOpenOfflineModal={offlineMap.openModal}
            onOpenReport={() => handleOpenReport()}
            rideHeader={mobileRideHeader}
          >
            {loading ? (
              <div className="flex items-center justify-center h-full p-6">
                <p className="text-xs text-[#4A657A] dark:text-[#85A3BC]">{t.app.loading}</p>
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center justify-center h-full p-6 gap-2">
                <p className="text-xs text-rose-600 dark:text-rose-400">{t.app.loadError}</p>
                <button
                  type="button"
                  onClick={() => void handleRetryLoad()}
                  className="px-3 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-medium text-[#041626] dark:text-[#EFF6FA]"
                >
                  {t.app.retry}
                </button>
              </div>
            ) : (
              <div className="flex flex-col h-full min-h-0">
                {announcementBanner}
                <div className="flex-1 min-h-0 overflow-hidden">{panelContent}</div>
              </div>
            )}
          </MobileBottomSheet>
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
        onClose={() => setReportModalOpen(false)}
      />
    </div>
  );
}

export default App;
