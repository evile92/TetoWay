import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  addProtocol,
  setWorkerUrl,
} from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent, MapMouseEvent } from 'maplibre-gl';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getDir, resolveStopLabel, TRANSLATIONS } from '../i18n';
import type {
  AppMode,
  BusLine,
  BusStop,
  DirectionMode,
  FocusedTaxiStand,
  GeoPoint,
  Lang,
  LiveBusSignal,
  MapFocusTarget,
  MapPickMode,
  MapStylePreset,
  NearMeResult,
  OsmStop,
  RideGpsPosition,
  RideLegPlan,
  RideProgress,
  TaxiStand,
  Theme,
  TripItinerary,
} from '../types/transit';
import { getSignalAgeMinutes } from '../utils/liveBusRadar';
import { registerOfflinePmtilesProtocol } from '../utils/offlineMapCache';
import { buildTetouanMapStyle } from '../utils/offlineMapStyle';
import {
  getContrastTextColor,
  getLinesServingPoint,
  haversineMeters,
} from '../utils/transitGeo';

setWorkerUrl(maplibreWorkerUrl);
registerOfflinePmtilesProtocol(addProtocol);

const TETOUAN_CENTER: [number, number] = [-5.365, 35.573];
const INITIAL_ZOOM = 12.5;
const LINE_CLICK_DELAY_MS = 300;
const LINE_CLICK_SUPPRESS_MS = 400;

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

interface TransitMapProps {
  lang: Lang;
  theme: Theme;
  mapStyle: MapStylePreset;
  buildings3d: boolean;
  mode: AppMode;
  lines: BusLine[];
  osmStops: OsmStop[];
  showOsmStops: boolean;
  selectedLine: BusLine | null;
  direction: DirectionMode;
  pickMode: MapPickMode;
  nearMeResult: NearMeResult | null;
  originPoint: GeoPoint | null;
  destinationPoint: GeoPoint | null;
  activeItinerary: TripItinerary | null;
  rideLeg?: RideLegPlan | null;
  rideProgress?: RideProgress | null;
  rideGpsPosition?: RideGpsPosition | null;
  rideFollowGps?: boolean;
  liveSignals?: LiveBusSignal[];
  taxiStands?: TaxiStand[];
  showGrandTaxiStands?: boolean;
  focusedTaxiStand?: FocusedTaxiStand | null;
  focusTarget: MapFocusTarget | null;
  onSelectLine: (line: BusLine) => void;
  onSetOriginFromStop: (point: GeoPoint) => void;
  onSetDestinationFromStop: (point: GeoPoint) => void;
  onMapPick: (point: GeoPoint) => void;
  onDisableRideFollow?: () => void;
}

interface StopPopupOptions {
  lang: Lang;
  titleText: string;
  titleDir: 'ltr' | 'rtl';
  subtitleText: string;
  nearbyLines: BusLine[];
  sectionTitle: string;
  emptyText: string;
  onPickLine: (line: BusLine) => void;
  originActionLabel?: string;
  destActionLabel?: string;
  onUseAsOrigin?: () => void;
  onUseAsDestination?: () => void;
}

function createPopupPointActionButton(
  badgeText: 'A' | 'B',
  badgeColorClass: string,
  labelText: string,
  testId: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.testid = testId;
  btn.className =
    'inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-[#B6CBD9] dark:hover:border-[#254E74] text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] transition-colors cursor-pointer whitespace-nowrap';

  const badge = document.createElement('span');
  badge.setAttribute('dir', 'ltr');
  badge.className = `w-3.5 h-3.5 rounded-full ${badgeColorClass} text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0`;
  badge.textContent = badgeText;

  const text = document.createElement('span');
  text.textContent = labelText;

  btn.appendChild(badge);
  btn.appendChild(text);
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return btn;
}

function createTaxiCarSvg(size: number): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const pRoof = document.createElementNS(svgNS, 'path');
  pRoof.setAttribute('d', 'M9 4h6l1 3H8l1-3Z');
  svg.appendChild(pRoof);

  const pBody = document.createElementNS(svgNS, 'path');
  pBody.setAttribute(
    'd',
    'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H7c-.6 0-1.1.4-1.4.9L4.1 10.7C3.4 11.3 3 12.1 3 13v3c0 .6.4 1 1 1h2',
  );
  svg.appendChild(pBody);

  const cLeft = document.createElementNS(svgNS, 'circle');
  cLeft.setAttribute('cx', '7.5');
  cLeft.setAttribute('cy', '17');
  cLeft.setAttribute('r', '2');
  svg.appendChild(cLeft);

  const pAxle = document.createElementNS(svgNS, 'path');
  pAxle.setAttribute('d', 'M9.5 17h5');
  svg.appendChild(pAxle);

  const cRight = document.createElementNS(svgNS, 'circle');
  cRight.setAttribute('cx', '16.5');
  cRight.setAttribute('cy', '17');
  cRight.setAttribute('r', '2');
  svg.appendChild(cRight);

  return svg;
}

function buildStopPopupElement({
  lang,
  titleText,
  titleDir,
  subtitleText,
  nearbyLines,
  sectionTitle,
  emptyText,
  onPickLine,
  originActionLabel,
  destActionLabel,
  onUseAsOrigin,
  onUseAsDestination,
}: StopPopupOptions): HTMLElement {
  const rootDir = lang === 'ar' ? 'rtl' : 'ltr';
  const container = document.createElement('div');
  container.setAttribute('dir', rootDir);
  container.className = 'min-w-[215px] max-w-[270px] space-y-2';

  const header = document.createElement('div');
  header.className = 'space-y-0.5';

  const sub = document.createElement('div');
  sub.className =
    'text-[10px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC] tabular-nums';
  sub.textContent = subtitleText;
  header.appendChild(sub);

  const title = document.createElement('div');
  title.className = 'text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] leading-snug';
  const bdi = document.createElement('bdi');
  bdi.setAttribute('dir', titleDir);
  bdi.textContent = titleText;
  title.appendChild(bdi);
  header.appendChild(title);

  container.appendChild(header);

  const linesBox = document.createElement('div');
  linesBox.className = 'pt-2 border-t border-[#DCE6EE] dark:border-[#183550] space-y-1.5';

  const label = document.createElement('div');
  label.className = 'text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC]';
  label.textContent = sectionTitle;
  linesBox.appendChild(label);

  if (nearbyLines.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'text-[11px] text-[#7C97AE] dark:text-[#6B8BA5]';
    empty.textContent = emptyText;
    linesBox.appendChild(empty);
  } else {
    const badges = document.createElement('div');
    badges.className = 'flex flex-wrap gap-1';

    for (const line of nearbyLines) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('dir', 'ltr');
      btn.className =
        'h-5 min-w-[1.9rem] px-1.5 rounded text-[11px] font-bold tabular-nums cursor-pointer transition-opacity hover:opacity-85';
      btn.style.backgroundColor = line.color;
      btn.style.color = getContrastTextColor(line.color);
      btn.textContent = String(line.number);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onPickLine(line);
      });
      badges.appendChild(btn);
    }
    linesBox.appendChild(badges);
  }

  container.appendChild(linesBox);

  if (onUseAsOrigin || onUseAsDestination) {
    const actionsRow = document.createElement('div');
    actionsRow.className =
      'pt-2 border-t border-[#DCE6EE] dark:border-[#183550] grid grid-cols-2 gap-1.5';

    if (onUseAsOrigin && originActionLabel) {
      actionsRow.appendChild(
        createPopupPointActionButton(
          'A',
          'bg-[#01A069]',
          originActionLabel,
          'popup-set-origin',
          onUseAsOrigin,
        ),
      );
    }
    if (onUseAsDestination && destActionLabel) {
      actionsRow.appendChild(
        createPopupPointActionButton(
          'B',
          'bg-rose-600',
          destActionLabel,
          'popup-set-dest',
          onUseAsDestination,
        ),
      );
    }

    container.appendChild(actionsRow);
  }

  return container;
}

function ensureDirectionArrowImage(map: MapLibreMap): void {
  if (map.hasImage('route-direction-arrow')) return;
  const size = 28;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(9, 6);
  ctx.lineTo(19, 14);
  ctx.lineTo(9, 22);
  ctx.strokeStyle = 'rgba(4, 22, 38, 0.55)';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(9, 6);
  ctx.lineTo(19, 14);
  ctx.lineTo(9, 22);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage('route-direction-arrow', imgData, { pixelRatio: 2 });
}

function ensureSourcesAndLayers(
  map: MapLibreMap,
  theme: Theme,
  mapStyle: MapStylePreset,
): void {
  const isLight = theme === 'light';
  const isDarkBackdrop = theme === 'dark' || mapStyle === 'satellite';

  if (!map.getSource('network-lines-source')) {
    map.addSource('network-lines-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('network-lines-layer')) {
    map.addLayer({
      id: 'network-lines-layer',
      type: 'line',
      source: 'network-lines-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 2.25,
        'line-opacity': mapStyle === 'satellite' ? 0.55 : isLight ? 0.45 : 0.35,
      },
    });
  }

  if (!map.getLayer('network-lines-hit')) {
    map.addLayer({
      id: 'network-lines-hit',
      type: 'line',
      source: 'network-lines-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#000000',
        'line-width': 16,
        'line-opacity': 0,
      },
    });
  }

  if (!map.getSource('active-routes-source')) {
    map.addSource('active-routes-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('active-routes-casing')) {
    map.addLayer({
      id: 'active-routes-casing',
      type: 'line',
      source: 'active-routes-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 8,
        'line-opacity': 0.25,
      },
    });
  }

  if (!map.getLayer('active-routes-core')) {
    map.addLayer({
      id: 'active-routes-core',
      type: 'line',
      source: 'active-routes-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 4,
        'line-opacity': 1,
      },
    });
  }

  ensureDirectionArrowImage(map);

  if (!map.getLayer('active-routes-arrows')) {
    map.addLayer({
      id: 'active-routes-arrows',
      type: 'symbol',
      source: 'active-routes-source',
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 75,
        'icon-image': 'route-direction-arrow',
        'icon-size': 0.85,
        'icon-rotation-alignment': 'map',
        'icon-keep-upright': false,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: {
        'icon-opacity': 0.95,
      },
    });
  }

  if (!map.getSource('walking-paths-source')) {
    map.addSource('walking-paths-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('walking-paths-layer')) {
    map.addLayer({
      id: 'walking-paths-layer',
      type: 'line',
      source: 'walking-paths-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': isDarkBackdrop ? '#22D3EE' : '#0155A6',
        'line-width': 3,
        'line-dasharray': [2, 2],
        'line-opacity': 0.95,
      },
    });
  }

  if (!map.getSource('osm-stops-source')) {
    map.addSource('osm-stops-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('osm-stops-layer')) {
    map.addLayer({
      id: 'osm-stops-layer',
      type: 'circle',
      source: 'osm-stops-source',
      layout: {
        visibility: 'none',
      },
      paint: {
        'circle-radius': 4.5,
        'circle-color': isDarkBackdrop ? '#22D3EE' : '#0155A6',
        'circle-stroke-width': 1.5,
        'circle-stroke-color': isDarkBackdrop ? '#05101C' : '#FFFFFF',
        'circle-opacity': 0.9,
      },
    });
  }
}

export function TransitMap({
  lang,
  theme,
  mapStyle,
  buildings3d,
  mode,
  lines,
  osmStops,
  showOsmStops,
  selectedLine,
  direction,
  pickMode,
  nearMeResult,
  originPoint,
  destinationPoint,
  activeItinerary,
  rideLeg = null,
  rideProgress = null,
  rideGpsPosition = null,
  rideFollowGps = false,
  liveSignals = [],
  taxiStands = [],
  showGrandTaxiStands = false,
  focusedTaxiStand = null,
  focusTarget,
  onSelectLine,
  onSetOriginFromStop,
  onSetDestinationFromStop,
  onMapPick,
  onDisableRideFollow,
}: TransitMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const radarMarkersRef = useRef<Marker[]>([]);
  const grandTaxiLayerMarkersRef = useRef<Marker[]>([]);
  const taxiMarkerRef = useRef<Marker | null>(null);
  const focusedTaxiPopupRef = useRef<Popup | null>(null);
  const lastOpenedTaxiSeqRef = useRef<number>(0);
  const liveGpsMarkerRef = useRef<Marker | null>(null);
  const liveGpsImgRef = useRef<HTMLImageElement | null>(null);
  const prevLiveLngRef = useRef<number | null>(null);
  const busFacingRightRef = useRef<boolean>(false);
  const stopMarkersByIdRef = useRef<globalThis.Map<string, Marker>>(new globalThis.Map());
  const stopPopupOpenersRef = useRef<globalThis.Map<string, (toggle?: boolean) => void>>(
    new globalThis.Map(),
  );
  const popupRef = useRef<Popup | null>(null);
  const appliedThemeRef = useRef<Theme>(theme);
  const appliedLangRef = useRef<Lang>(lang);
  const appliedMapStyleRef = useRef<MapStylePreset>(mapStyle);
  const appliedBuildings3dRef = useRef<boolean>(buildings3d);
  const lastAppliedFocusSeqRef = useRef<number>(0);
  const [styleRevision, setStyleRevision] = useState(0);
  const [mapUnavailable, setMapUnavailable] = useState(() => !detectWebGLSupport());

  const isNetworkFocused =
    Boolean(rideLeg) ||
    Boolean(selectedLine && mode !== 'planner') ||
    Boolean(activeItinerary && mode === 'planner');

  const langRef = useRef(lang);
  const themeRef = useRef(theme);
  const mapStyleRef = useRef(mapStyle);
  const buildings3dRef = useRef(buildings3d);
  const linesRef = useRef(lines);
  const pickModeRef = useRef(pickMode);
  const rideActiveRef = useRef(Boolean(rideLeg));
  const rideFollowGpsRef = useRef(rideFollowGps);
  const networkFocusedRef = useRef(isNetworkFocused);
  const pendingLineClickTimerRef = useRef<number | null>(null);
  const suppressLineClickRef = useRef<() => void>(() => {});
  const onSelectLineRef = useRef(onSelectLine);
  const onSetOriginFromStopRef = useRef(onSetOriginFromStop);
  const onSetDestinationFromStopRef = useRef(onSetDestinationFromStop);
  const onMapPickRef = useRef(onMapPick);
  const onDisableRideFollowRef = useRef(onDisableRideFollow);

  useEffect(() => {
    langRef.current = lang;
    themeRef.current = theme;
    mapStyleRef.current = mapStyle;
    buildings3dRef.current = buildings3d;
    linesRef.current = lines;
    pickModeRef.current = pickMode;
    rideActiveRef.current = Boolean(rideLeg);
    rideFollowGpsRef.current = rideFollowGps;
    networkFocusedRef.current = isNetworkFocused;
    onSelectLineRef.current = onSelectLine;
    onSetOriginFromStopRef.current = onSetOriginFromStop;
    onSetDestinationFromStopRef.current = onSetDestinationFromStop;
    onMapPickRef.current = onMapPick;
    onDisableRideFollowRef.current = onDisableRideFollow;
  }, [
    lang,
    theme,
    mapStyle,
    buildings3d,
    lines,
    pickMode,
    rideLeg,
    rideFollowGps,
    isNetworkFocused,
    onSelectLine,
    onSetOriginFromStop,
    onSetDestinationFromStop,
    onMapPick,
    onDisableRideFollow,
  ]);

  // Initialize MapLibre instance once
  useEffect(() => {
    if (mapUnavailable) return;
    const container = mapContainerRef.current;
    if (!container) return;

    appliedThemeRef.current = themeRef.current;
    appliedLangRef.current = langRef.current;
    appliedMapStyleRef.current = mapStyleRef.current;
    appliedBuildings3dRef.current = buildings3dRef.current;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: buildTetouanMapStyle(
          themeRef.current,
          langRef.current,
          mapStyleRef.current,
          buildings3dRef.current,
        ),
        center: TETOUAN_CENTER,
        zoom: INITIAL_ZOOM,
        pitch: buildings3dRef.current && mapStyleRef.current !== 'satellite' ? 50 : 0,
        attributionControl: { compact: true },
      });
    } catch {
      queueMicrotask(() => setMapUnavailable(true));
      return;
    }

    map.addControl(
      new NavigationControl({ showCompass: true, visualizePitch: true }),
      'top-right',
    );

    const handleStyleLoad = () => {
      ensureSourcesAndLayers(map, themeRef.current, mapStyleRef.current);
      setStyleRevision((r) => r + 1);
    };

    map.on('style.load', handleStyleLoad);

    let suppressLineClickUntil = 0;
    const clearPendingLineClick = () => {
      if (pendingLineClickTimerRef.current !== null) {
        window.clearTimeout(pendingLineClickTimerRef.current);
        pendingLineClickTimerRef.current = null;
      }
    };
    const cancelAndSuppressLineClick = () => {
      clearPendingLineClick();
      suppressLineClickUntil = performance.now() + LINE_CLICK_SUPPRESS_MS;
    };
    suppressLineClickRef.current = cancelAndSuppressLineClick;

    map.on('click', 'network-lines-hit', (e: MapLayerMouseEvent) => {
      if (
        pickModeRef.current !== 'none' ||
        rideActiveRef.current ||
        networkFocusedRef.current
      ) {
        clearPendingLineClick();
        return;
      }
      if (performance.now() < suppressLineClickUntil || e.originalEvent.detail >= 2) {
        clearPendingLineClick();
        return;
      }
      const feature = e.features?.[0];
      const lineId = feature?.properties?.id;
      if (typeof lineId !== 'string') return;

      clearPendingLineClick();
      pendingLineClickTimerRef.current = window.setTimeout(() => {
        pendingLineClickTimerRef.current = null;
        if (
          pickModeRef.current !== 'none' ||
          rideActiveRef.current ||
          networkFocusedRef.current ||
          performance.now() < suppressLineClickUntil
        ) {
          return;
        }
        const found = linesRef.current.find((l) => l.id === lineId);
        if (found) {
          onSelectLineRef.current(found);
        }
      }, LINE_CLICK_DELAY_MS);
    });

    map.on('mouseenter', 'network-lines-hit', () => {
      if (
        pickModeRef.current === 'none' &&
        !rideActiveRef.current &&
        !networkFocusedRef.current
      ) {
        map.getCanvas().style.cursor = 'pointer';
      }
    });

    map.on('mouseleave', 'network-lines-hit', () => {
      map.getCanvas().style.cursor = pickModeRef.current !== 'none' ? 'crosshair' : '';
    });

    map.on('click', 'osm-stops-layer', (e: MapLayerMouseEvent) => {
      clearPendingLineClick();
      if (pickModeRef.current !== 'none') return;
      const feature = e.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const [lng, lat] = feature.geometry.coordinates as [number, number];
      const currentLang = langRef.current;
      const t = TRANSLATIONS[currentLang];
      const nameEn = String(feature.properties?.name_en ?? t.explorer.unnamedStop);
      const nameAr = String(feature.properties?.name_ar ?? '');

      const label = resolveStopLabel(
        { hub_key: null, name_en: nameEn, name_ar: nameAr },
        currentLang,
      );
      const nearby = getLinesServingPoint(lat, lng, linesRef.current, { maxMeters: 180 });

      const dom = buildStopPopupElement({
        lang: currentLang,
        titleText: label.text,
        titleDir: label.dir,
        subtitleText: t.map.osmSourceTitle,
        nearbyLines: nearby,
        sectionTitle: t.map.servedByTitle,
        emptyText: t.map.noNearbyLines,
        originActionLabel: t.map.useAsOrigin,
        destActionLabel: t.map.useAsDestination,
        onPickLine: (picked) => {
          popupRef.current?.remove();
          onSelectLineRef.current(picked);
        },
        onUseAsOrigin: () => {
          popupRef.current?.remove();
          onSetOriginFromStopRef.current({ lat, lng });
        },
        onUseAsDestination: () => {
          popupRef.current?.remove();
          onSetDestinationFromStopRef.current({ lat, lng });
        },
      });

      popupRef.current?.remove();
      popupRef.current = new Popup({ offset: 12, maxWidth: '285px' })
        .setLngLat([lng, lat])
        .setDOMContent(dom)
        .addTo(map);
    });

    map.on('mouseenter', 'osm-stops-layer', () => {
      if (pickModeRef.current === 'none') {
        map.getCanvas().style.cursor = 'pointer';
      }
    });

    map.on('mouseleave', 'osm-stops-layer', () => {
      map.getCanvas().style.cursor = pickModeRef.current !== 'none' ? 'crosshair' : '';
    });

    map.on('click', (e: MapMouseEvent) => {
      if (pickModeRef.current === 'none') return;
      onMapPickRef.current({
        lng: Number(e.lngLat.lng.toFixed(6)),
        lat: Number(e.lngLat.lat.toFixed(6)),
      });
    });

    map.on('dblclick', cancelAndSuppressLineClick);
    map.on('zoomstart', cancelAndSuppressLineClick);
    map.on('rotatestart', cancelAndSuppressLineClick);
    map.on('pitchstart', cancelAndSuppressLineClick);
    map.on('touchstart', (e) => {
      if (e.originalEvent.touches.length > 1) {
        cancelAndSuppressLineClick();
      }
    });

    map.on('dragstart', () => {
      cancelAndSuppressLineClick();
      if (rideFollowGpsRef.current) {
        onDisableRideFollowRef.current?.();
      }
    });

    mapRef.current = map;
    const stopMarkersMap = stopMarkersByIdRef.current;
    const stopPopupOpenersMap = stopPopupOpenersRef.current;

    return () => {
      suppressLineClickRef.current = () => {};
      clearPendingLineClick();
      popupRef.current?.remove();
      liveGpsMarkerRef.current?.remove();
      liveGpsMarkerRef.current = null;
      liveGpsImgRef.current = null;
      prevLiveLngRef.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      stopMarkersMap.clear();
      stopPopupOpenersMap.clear();
      lastAppliedFocusSeqRef.current = 0;
      map.remove();
      mapRef.current = null;
    };
  }, [mapUnavailable]);

  // Switch Protomaps style preset, 3D buildings, theme, and map label language
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (
      appliedThemeRef.current === theme &&
      appliedLangRef.current === lang &&
      appliedMapStyleRef.current === mapStyle &&
      appliedBuildings3dRef.current === buildings3d
    ) {
      return;
    }
    appliedThemeRef.current = theme;
    appliedLangRef.current = lang;
    appliedMapStyleRef.current = mapStyle;
    appliedBuildings3dRef.current = buildings3d;
    map.setStyle(buildTetouanMapStyle(theme, lang, mapStyle, buildings3d));
  }, [theme, lang, mapStyle, buildings3d]);

  // Smoothly tilt map when toggling 3D buildings
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (buildings3d && mapStyle !== 'satellite') {
      if (map.getPitch() < 25) {
        map.easeTo({ pitch: 50, duration: 400 });
      }
    } else if (map.getPitch() > 0) {
      map.easeTo({ pitch: 0, duration: 350 });
    }
  }, [buildings3d, mapStyle]);

  // Update cursor when pickMode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickMode !== 'none' ? 'crosshair' : '';
  }, [pickMode]);

  // Upload all-network GeoJSON only when lines data changes or map style reloads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;
    const source = map.getSource('network-lines-source') as GeoJSONSource | undefined;
    if (!source) return;

    source.setData({
      type: 'FeatureCollection',
      features: lines.map((line) => ({
        type: 'Feature',
        properties: { id: line.id, color: line.color },
        geometry: line.geometry,
      })),
    });
  }, [styleRevision, lines]);

  // Adjust dimming, stroke width & hit-layer interactivity without re-uploading 35 GeoJSON geometries
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0 || !map.getLayer('network-lines-layer')) return;

    const baseOpacity =
      mapStyle === 'satellite' ? 0.55 : theme === 'light' ? 0.45 : 0.35;
    map.setPaintProperty(
      'network-lines-layer',
      'line-opacity',
      isNetworkFocused ? 0.14 : baseOpacity,
    );
    map.setPaintProperty('network-lines-layer', 'line-width', isNetworkFocused ? 1.5 : 2.25);

    if (map.getLayer('network-lines-hit')) {
      map.setLayoutProperty(
        'network-lines-hit',
        'visibility',
        isNetworkFocused ? 'none' : 'visible',
      );
    }

    if (isNetworkFocused) {
      if (pendingLineClickTimerRef.current !== null) {
        window.clearTimeout(pendingLineClickTimerRef.current);
        pendingLineClickTimerRef.current = null;
      }
      map.getCanvas().style.cursor = pickModeRef.current !== 'none' ? 'crosshair' : '';
    }
  }, [styleRevision, theme, mapStyle, isNetworkFocused]);

  // Update active route(s)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;
    const source = map.getSource('active-routes-source') as GeoJSONSource | undefined;
    if (!source) return;

    if (rideLeg) {
      source.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { id: rideLeg.line.id, color: rideLeg.line.color },
            geometry: rideLeg.segmentGeometry,
          },
        ],
      });
    } else if (mode === 'planner' && activeItinerary) {
      source.setData({
        type: 'FeatureCollection',
        features: activeItinerary.legs.map((leg) => ({
          type: 'Feature',
          properties: { id: leg.line.id, color: leg.line.color },
          geometry: leg.segmentGeometry,
        })),
      });
    } else if (mode !== 'planner' && selectedLine) {
      const orientedGeometry =
        direction === 'inbound'
          ? {
              type: 'LineString' as const,
              coordinates: [...selectedLine.geometry.coordinates].reverse(),
            }
          : selectedLine.geometry;
      source.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { id: selectedLine.id, color: selectedLine.color },
            geometry: orientedGeometry,
          },
        ],
      });
    } else {
      source.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [styleRevision, mode, rideLeg, selectedLine, activeItinerary, direction]);

  // Update dashed walking paths (Near Me + Trip Planner)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;
    const source = map.getSource('walking-paths-source') as GeoJSONSource | undefined;
    if (!source) return;

    const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];

    if (!rideLeg && mode === 'planner') {
      if (nearMeResult) {
        features.push({
          type: 'Feature',
          properties: {},
          geometry: nearMeResult.walkingGeometry,
        });
      }
      if (activeItinerary) {
        features.push(
          {
            type: 'Feature',
            properties: {},
            geometry: activeItinerary.walkToBoardGeometry,
          },
          {
            type: 'Feature',
            properties: {},
            geometry: activeItinerary.walkFromAlightGeometry,
          },
        );
        if (activeItinerary.transferWalkGeometry) {
          features.push({
            type: 'Feature',
            properties: {},
            geometry: activeItinerary.transferWalkGeometry,
          });
        }
      }
    }

    source.setData({
      type: 'FeatureCollection',
      features,
    });
  }, [styleRevision, mode, rideLeg, nearMeResult, activeItinerary]);

  // Upload OSM stops GeoJSON only when dataset changes or style reloads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;
    const source = map.getSource('osm-stops-source') as GeoJSONSource | undefined;
    if (!source) return;

    source.setData({
      type: 'FeatureCollection',
      features: osmStops.map((stop) => ({
        type: 'Feature',
        properties: {
          id: stop.id,
          name_en: stop.name_en,
          name_ar: stop.name_ar,
        },
        geometry: {
          type: 'Point',
          coordinates: [stop.lng, stop.lat],
        },
      })),
    });
  }, [styleRevision, osmStops]);

  // Toggle OSM stops visibility cleanly without re-serializing GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0 || !map.getLayer('osm-stops-layer')) return;
    map.setLayoutProperty(
      'osm-stops-layer',
      'visibility',
      showOsmStops ? 'visible' : 'none',
    );
  }, [styleRevision, showOsmStops]);

  const rideCurrentStopIndex = rideProgress?.currentStopIndex ?? 0;

  // Render interactive HTML markers for Stops, Trip Points, or Ride Mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;

    popupRef.current?.remove();
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    stopMarkersByIdRef.current.clear();
    stopPopupOpenersRef.current.clear();

    const t = TRANSLATIONS[lang];
    const ringBorderClass =
      theme === 'light' ? 'border-white' : 'border-[#05101C]';

    const mountStopMarkerWithPopup = (
      el: HTMLElement,
      stop: BusStop,
      subtitle: string,
      getNearbyLines: () => BusLine[],
      sectionTitle: string,
    ) => {
      const marker = new Marker({ element: el })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map);

      let cachedPopup: Popup | null = null;
      const openPopup = (toggle = true) => {
        if (!cachedPopup) {
          const label = resolveStopLabel(stop, lang);
          const popupDom = buildStopPopupElement({
            lang,
            titleText: label.text,
            titleDir: label.dir,
            subtitleText: subtitle,
            nearbyLines: getNearbyLines(),
            sectionTitle,
            emptyText: t.map.noNearbyLines,
            originActionLabel: t.map.useAsOrigin,
            destActionLabel: t.map.useAsDestination,
            onPickLine: (picked) => {
              popupRef.current?.remove();
              onSelectLineRef.current(picked);
            },
            onUseAsOrigin: () => {
              popupRef.current?.remove();
              onSetOriginFromStopRef.current({ lat: stop.lat, lng: stop.lng });
            },
            onUseAsDestination: () => {
              popupRef.current?.remove();
              onSetDestinationFromStopRef.current({ lat: stop.lat, lng: stop.lng });
            },
          });
          cachedPopup = new Popup({ offset: 12, maxWidth: '285px' }).setDOMContent(popupDom);
        }

        if (popupRef.current === cachedPopup && cachedPopup.isOpen()) {
          if (toggle) {
            cachedPopup.remove();
          }
          return;
        }

        if (popupRef.current && popupRef.current !== cachedPopup) {
          popupRef.current.remove();
        }
        popupRef.current = cachedPopup;
        cachedPopup.setLngLat([stop.lng, stop.lat]).addTo(map);
      };

      el.addEventListener('click', (ev) => {
        if (pickModeRef.current !== 'none') return;
        ev.stopPropagation();
        openPopup(true);
      });

      markersRef.current.push(marker);
      stopMarkersByIdRef.current.set(stop.id, marker);
      stopPopupOpenersRef.current.set(stop.id, openPopup);
    };

    if (rideLeg) {
      rideLeg.stops.forEach((stop, idx) => {
        const seq = idx + 1;
        const isTarget = idx === rideLeg.targetStopIndex;
        const isPassed = idx < rideCurrentStopIndex;
        const isCurrent = idx === rideCurrentStopIndex;

        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('dir', 'ltr');

        if (isTarget) {
          el.className = `w-7 h-7 rounded-full border-2 ${ringBorderClass} shadow-md flex items-center justify-center text-[10px] font-bold text-white tabular-nums cursor-pointer`;
          el.style.backgroundColor = rideLeg.isTransferLeg ? '#F59E0B' : '#01A069';
          el.textContent = String(seq);
        } else if (isCurrent) {
          el.className = `w-6 h-6 rounded-full border-2 ${ringBorderClass} shadow-sm flex items-center justify-center text-[10px] font-bold tabular-nums cursor-pointer`;
          el.style.backgroundColor = rideLeg.line.color;
          el.style.color = getContrastTextColor(rideLeg.line.color);
          el.textContent = String(seq);
        } else {
          el.className = `w-4 h-4 rounded-full border-2 shadow-xs flex items-center justify-center text-[9px] font-bold tabular-nums cursor-pointer ${
            theme === 'light'
              ? 'bg-white text-[#041626]'
              : 'bg-[#081828] text-[#EFF6FA]'
          } ${isPassed ? 'opacity-45' : ''}`;
          el.style.borderColor = rideLeg.line.color;
          el.textContent = String(seq);
        }

        mountStopMarkerWithPopup(
          el,
          stop,
          `${t.map.stopPopupSequence} ${seq}`,
          () =>
            getLinesServingPoint(stop.lat, stop.lng, lines, {
              excludeLineId: rideLeg.line.id,
              hubKey: stop.hub_key,
              maxMeters: 120,
            }),
          t.map.nearbyLinesTitle,
        );
      });
      return;
    }

    if (mode === 'explorer' && selectedLine) {
      const orderedStops: BusStop[] =
        direction === 'outbound' ? selectedLine.stops : [...selectedLine.stops].reverse();

      orderedStops.forEach((stop, idx) => {
        const seq = idx + 1;
        const isTerminal = idx === 0 || idx === orderedStops.length - 1;
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('dir', 'ltr');
        // Never put CSS scale/transition-transform on the outer MapLibre marker element:
        // MapLibre positions the outer element with inline `transform: translate(...)`,
        // so scaling the outer element multiplies its map coordinates and shifts the pin.
        el.className =
          'group flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus:outline-none';

        const dot = document.createElement('span');
        dot.className = `rounded-full border-2 shadow-sm flex items-center justify-center font-bold tabular-nums transition-transform duration-150 group-hover:scale-125 ${
          isTerminal
            ? `w-6 h-6 text-[10px] ${ringBorderClass}`
            : theme === 'light'
              ? 'w-4 h-4 text-[9px] bg-white text-[#041626]'
              : 'w-4 h-4 text-[9px] bg-[#081828] text-[#EFF6FA]'
        }`;
        if (isTerminal) {
          dot.style.backgroundColor = selectedLine.color;
          dot.style.color = getContrastTextColor(selectedLine.color);
        } else {
          dot.style.borderColor = selectedLine.color;
        }
        dot.textContent = String(seq);
        el.appendChild(dot);

        mountStopMarkerWithPopup(
          el,
          stop,
          `${t.map.stopPopupSequence} ${seq}`,
          () =>
            getLinesServingPoint(stop.lat, stop.lng, lines, {
              excludeLineId: selectedLine.id,
              hubKey: stop.hub_key,
              maxMeters: 120,
            }),
          t.map.nearbyLinesTitle,
        );
      });
      return;
    }

    if (mode === 'planner') {
      if (nearMeResult) {
        const userEl = document.createElement('div');
        userEl.className =
          'w-4 h-4 rounded-full bg-sky-500 border-2 border-white shadow-[0_0_0_5px_rgba(14,165,233,0.28)]';
        markersRef.current.push(
          new Marker({ element: userEl })
            .setLngLat([nearMeResult.userPoint.lng, nearMeResult.userPoint.lat])
            .addTo(map),
        );

        const stopEl = document.createElement('button');
        stopEl.type = 'button';
        stopEl.className = `w-6 h-6 rounded-full bg-[#01A069] border-2 ${ringBorderClass} shadow-sm flex items-center justify-center text-[10px] font-bold text-white cursor-pointer`;
        stopEl.textContent = 'S';
        mountStopMarkerWithPopup(
          stopEl,
          nearMeResult.nearestStop,
          `${nearMeResult.distanceMeters} ${t.planner.metersUnit}`,
          () => nearMeResult.servingLines,
          t.planner.linesServingStop,
        );

        nearMeResult.alternativeStops.forEach((alt) => {
          const altEl = document.createElement('button');
          altEl.type = 'button';
          altEl.className = `w-5 h-5 rounded-full bg-[#0155A6] dark:bg-[#0284C7] border-2 ${ringBorderClass} shadow-sm flex items-center justify-center text-[10px] font-bold text-white cursor-pointer`;
          altEl.textContent = '+';
          mountStopMarkerWithPopup(
            altEl,
            alt.stop,
            `${alt.distanceMeters} ${t.planner.metersUnit}`,
            () => alt.servingLines,
            t.planner.linesServingStop,
          );
        });
      }

      if (originPoint) {
        const aEl = document.createElement('div');
        aEl.setAttribute('dir', 'ltr');
        aEl.className = `w-7 h-7 rounded-full bg-[#01A069] border-2 ${ringBorderClass} shadow-sm flex items-center justify-center text-xs font-bold text-white`;
        aEl.textContent = 'A';
        markersRef.current.push(
          new Marker({ element: aEl })
            .setLngLat([originPoint.lng, originPoint.lat])
            .addTo(map),
        );
      }

      if (destinationPoint) {
        const bEl = document.createElement('div');
        bEl.setAttribute('dir', 'ltr');
        bEl.className = `w-7 h-7 rounded-full bg-rose-600 border-2 ${ringBorderClass} shadow-sm flex items-center justify-center text-xs font-bold text-white`;
        bEl.textContent = 'B';
        markersRef.current.push(
          new Marker({ element: bEl })
            .setLngLat([destinationPoint.lng, destinationPoint.lat])
            .addTo(map),
        );
      }

      if (activeItinerary) {
        activeItinerary.legs.forEach((leg, idx) => {
          const boardEl = document.createElement('div');
          boardEl.className = `w-4 h-4 rounded-full border-2 ${ringBorderClass} shadow-sm`;
          boardEl.style.backgroundColor = leg.line.color;
          markersRef.current.push(
            new Marker({ element: boardEl })
              .setLngLat([leg.boardStop.lng, leg.boardStop.lat])
              .addTo(map),
          );

          const alightEl = document.createElement('div');
          alightEl.className =
            idx === 0 && activeItinerary.type === 'transfer'
              ? `w-5 h-5 rounded-full bg-amber-500 border-2 ${ringBorderClass} shadow-sm`
              : `w-4 h-4 rounded-full border-2 ${ringBorderClass} shadow-sm`;
          if (!(idx === 0 && activeItinerary.type === 'transfer')) {
            alightEl.style.backgroundColor = leg.line.color;
          }
          markersRef.current.push(
            new Marker({ element: alightEl })
              .setLngLat([leg.alightStop.lng, leg.alightStop.lat])
              .addTo(map),
          );
        });
      }
    }
  }, [
    styleRevision,
    theme,
    lang,
    mode,
    lines,
    selectedLine,
    direction,
    nearMeResult,
    originPoint,
    destinationPoint,
    activeItinerary,
    rideLeg,
    rideCurrentStopIndex,
  ]);

  // Dedicated live Tetouan bus marker during Ride Mode (updated in-place without re-creating stop markers)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;

    if (!rideLeg || !rideGpsPosition) {
      liveGpsMarkerRef.current?.remove();
      liveGpsMarkerRef.current = null;
      liveGpsImgRef.current = null;
      prevLiveLngRef.current = null;
      busFacingRightRef.current = false;
      return;
    }

    // Determine horizontal bus facing (source artwork faces West/left; mirror via scaleX(-1) for East/right)
    if (rideGpsPosition.heading !== null && Number.isFinite(rideGpsPosition.heading)) {
      const normalizedHeading = ((rideGpsPosition.heading % 360) + 360) % 360;
      if (normalizedHeading >= 15 && normalizedHeading <= 165) {
        busFacingRightRef.current = true;
      } else if (normalizedHeading >= 195 && normalizedHeading <= 345) {
        busFacingRightRef.current = false;
      }
    } else if (prevLiveLngRef.current !== null) {
      const deltaLng = rideGpsPosition.lng - prevLiveLngRef.current;
      if (deltaLng > 0.00004) {
        busFacingRightRef.current = true;
      } else if (deltaLng < -0.00004) {
        busFacingRightRef.current = false;
      }
    } else if (rideLeg.stops.length >= 2) {
      const targetStop =
        rideLeg.stops[rideLeg.targetStopIndex] ?? rideLeg.stops[rideLeg.stops.length - 1];
      busFacingRightRef.current = targetStop.lng > rideGpsPosition.lng;
    }
    prevLiveLngRef.current = rideGpsPosition.lng;

    if (!liveGpsMarkerRef.current) {
      const wrapper = document.createElement('div');
      wrapper.dataset.testid = 'ride-live-gps-dot';
      wrapper.style.zIndex = '20';
      wrapper.className =
        'relative flex items-center justify-center w-14 h-8 pointer-events-none select-none';

      const halo = document.createElement('span');
      halo.className =
        'absolute bottom-0.5 w-8 h-2.5 rounded-full bg-[#01A069]/35 dark:bg-[#34D399]/40 animate-ping';

      const shadow = document.createElement('span');
      shadow.className =
        'absolute bottom-0.5 w-10 h-1.5 rounded-full bg-[#041626]/25 dark:bg-black/55 blur-[1.5px]';

      const busImg = document.createElement('img');
      busImg.src = '/tetouan-bus-marker.png';
      busImg.alt = '';
      busImg.setAttribute('aria-hidden', 'true');
      busImg.draggable = false;
      busImg.className =
        'relative w-[48px] h-auto object-contain transition-transform duration-300 drop-shadow-[0_2px_4px_rgba(4,22,38,0.35)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]';
      busImg.style.transform = busFacingRightRef.current ? 'scaleX(-1)' : 'scaleX(1)';

      wrapper.appendChild(halo);
      wrapper.appendChild(shadow);
      wrapper.appendChild(busImg);
      liveGpsImgRef.current = busImg;

      liveGpsMarkerRef.current = new Marker({ element: wrapper, anchor: 'center' })
        .setLngLat([rideGpsPosition.lng, rideGpsPosition.lat])
        .addTo(map);
    } else {
      liveGpsMarkerRef.current.setLngLat([rideGpsPosition.lng, rideGpsPosition.lat]);
      if (liveGpsImgRef.current) {
        liveGpsImgRef.current.style.transform = busFacingRightRef.current
          ? 'scaleX(-1)'
          : 'scaleX(1)';
      }
    }

    if (rideFollowGps) {
      map.easeTo({
        center: [rideGpsPosition.lng, rideGpsPosition.lat],
        zoom: Math.max(map.getZoom(), 15),
        duration: 450,
      });
    }
  }, [styleRevision, rideLeg, rideGpsPosition, rideFollowGps]);

  // Dedicated community live bus radar markers layer (isolated so polling never resets stop markers)
  useEffect(() => {
    const map = mapRef.current;
    radarMarkersRef.current.forEach((m) => m.remove());
    radarMarkersRef.current = [];
    if (!map || styleRevision === 0 || liveSignals.length === 0) return;

    const activeNumbers = rideLeg
      ? new Set([rideLeg.line.number])
      : mode === 'explorer' && selectedLine
        ? new Set([selectedLine.number])
        : mode === 'planner' && activeItinerary
          ? new Set(activeItinerary.legs.map((leg) => leg.line.number))
          : null;

    const visibleSignals = liveSignals.filter((sig) => {
      if (activeNumbers && !activeNumbers.has(sig.line_number)) return false;
      if (
        rideLeg &&
        rideGpsPosition &&
        haversineMeters(sig.lng, sig.lat, rideGpsPosition.lng, rideGpsPosition.lat) < 60
      ) {
        return false;
      }
      return true;
    });

    const t = TRANSLATIONS[lang];
    const dir = getDir(lang);
    const nowMs = Date.now();
    const radarPopups = new Set<Popup>();

    for (const sig of visibleSignals) {
      const matchedLine = lines.find((l) => l.number === sig.line_number);
      const color = matchedLine?.color ?? '#01A069';
      const fg = getContrastTextColor(color);
      const ageMins = getSignalAgeMinutes(sig.updated_at, nowMs);

      const wrapper = document.createElement('button');
      wrapper.type = 'button';
      wrapper.dataset.testid = `radar-bus-marker-${sig.line_number}`;
      wrapper.className =
        'group relative flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus:outline-none';
      wrapper.style.zIndex = '15';

      // Inner container owns hover scale so MapLibre's inline transform stays untouched
      const inner = document.createElement('span');
      inner.className =
        'relative flex flex-col items-center justify-center select-none transition-transform duration-150 group-hover:scale-110';

      const pill = document.createElement('span');
      pill.setAttribute('dir', 'ltr');
      pill.className =
        '-mb-0.5 z-10 inline-flex items-center justify-center gap-1 min-w-[22px] h-[16px] px-1.5 rounded-full border border-white dark:border-[#081828] shadow-xs text-[9px] font-bold tabular-nums leading-none';
      pill.style.backgroundColor = color;
      pill.style.color = fg;

      if (sig.signal_type !== 'live_ride') {
        const statusDot = document.createElement('span');
        statusDot.className = 'w-1.5 h-1.5 rounded-full shrink-0 border border-white/70';
        statusDot.style.backgroundColor =
          sig.signal_type === 'passed'
            ? '#10B981'
            : sig.signal_type === 'crowded'
              ? '#F59E0B'
              : '#F43F5E';
        pill.appendChild(statusDot);
      }

      const lineText = document.createElement('span');
      lineText.textContent = sig.line_number;
      pill.appendChild(lineText);

      const busStack = document.createElement('span');
      busStack.className = 'relative flex items-center justify-center w-10 h-6';

      if (sig.signal_type === 'live_ride') {
        const halo = document.createElement('span');
        halo.className =
          'absolute bottom-0 w-7 h-2 rounded-full opacity-55 animate-ping';
        halo.style.backgroundColor = color;
        busStack.appendChild(halo);
      }

      const shadow = document.createElement('span');
      shadow.className =
        'absolute bottom-0 w-8 h-1.5 rounded-full bg-[#041626]/25 dark:bg-black/55 blur-[1px]';
      busStack.appendChild(shadow);

      const busImg = document.createElement('img');
      busImg.src = '/tetouan-bus-marker.png';
      busImg.alt = '';
      busImg.setAttribute('aria-hidden', 'true');
      busImg.draggable = false;
      busImg.className =
        'relative w-[36px] h-auto object-contain drop-shadow-[0_1px_3px_rgba(4,22,38,0.35)] dark:drop-shadow-[0_2px_5px_rgba(0,0,0,0.7)]';
      busStack.appendChild(busImg);

      inner.appendChild(pill);
      inner.appendChild(busStack);
      wrapper.appendChild(inner);

      const popupEl = document.createElement('div');
      popupEl.setAttribute('dir', dir);
      popupEl.className = 'min-w-[148px] max-w-[215px] space-y-1';

      // Physical right padding keeps header clear of MapLibre's top-right close button in both LTR & RTL
      const header = document.createElement('div');
      header.className = 'flex items-center gap-1.5 pr-5';

      const badge = document.createElement('span');
      badge.setAttribute('dir', 'ltr');
      badge.className =
        'inline-flex items-center justify-center shrink-0 min-w-[20px] h-[18px] px-1.5 rounded text-[10px] font-bold tabular-nums leading-none';
      badge.style.backgroundColor = color;
      badge.style.color = fg;
      badge.textContent = sig.line_number;

      const statusDot = document.createElement('span');
      statusDot.className = 'w-1.5 h-1.5 rounded-full shrink-0';
      statusDot.style.backgroundColor =
        sig.signal_type === 'crowded'
          ? '#F59E0B'
          : sig.signal_type === 'delayed'
            ? '#F43F5E'
            : '#01A069';

      const typeLabel =
        sig.signal_type === 'live_ride'
          ? t.radar.typeLiveRider
          : sig.signal_type === 'passed'
            ? t.radar.typePassed
            : sig.signal_type === 'crowded'
              ? t.radar.typeCrowded
              : t.radar.typeDelayed;
      const typeText = document.createElement('span');
      typeText.className = 'text-[11px] font-semibold text-[#041626] dark:text-[#EFF6FA] truncate';
      typeText.textContent = typeLabel;

      header.appendChild(badge);
      header.appendChild(statusDot);
      header.appendChild(typeText);
      popupEl.appendChild(header);

      if (sig.stop_name) {
        const stopRow = document.createElement('div');
        stopRow.className = 'text-[10px] text-[#4A657A] dark:text-[#9AB5CA] truncate';
        stopRow.textContent = sig.stop_name;
        popupEl.appendChild(stopRow);
      }

      const footer = document.createElement('div');
      footer.className =
        'pt-1 border-t border-[#E6EFF5] dark:border-[#152D44] flex items-center justify-between gap-2';

      const dirLabel =
        sig.direction === 'outbound' ? t.explorer.outbound : t.explorer.inbound;
      const ageLabel =
        ageMins === 0 ? t.radar.justNow : `${ageMins} ${t.radar.minsAgoSuffix}`;
      const metaLeft = document.createElement('span');
      metaLeft.className = 'text-[9.5px] text-[#526D82] dark:text-[#85A3BC] tabular-nums truncate';
      metaLeft.textContent = `${dirLabel} · ${ageLabel}`;

      const metaRight = document.createElement('span');
      metaRight.className =
        'shrink-0 text-[9px] font-semibold text-[#018A5B] dark:text-[#34D399] whitespace-nowrap';
      metaRight.textContent = t.radar.communityBadge;

      footer.appendChild(metaLeft);
      footer.appendChild(metaRight);
      popupEl.appendChild(footer);

      const popup = new Popup({
        offset: 22,
        closeButton: true,
        className: 'tetoway-radar-popup',
      }).setDOMContent(popupEl);
      radarPopups.add(popup);
      const marker = new Marker({ element: wrapper, anchor: 'center' })
        .setLngLat([sig.lng, sig.lat])
        .addTo(map);
      wrapper.addEventListener('click', (ev) => {
        if (pickModeRef.current !== 'none') return;
        ev.stopPropagation();
        suppressLineClickRef.current();
        if (popupRef.current === popup && popup.isOpen()) {
          popup.remove();
          popupRef.current = null;
          return;
        }
        if (popupRef.current && popupRef.current !== popup) {
          popupRef.current.remove();
        }
        popupRef.current = popup;
        popup.setLngLat([sig.lng, sig.lat]).addTo(map);
      });
      radarMarkersRef.current.push(marker);
    }

    return () => {
      if (popupRef.current && radarPopups.has(popupRef.current)) {
        popupRef.current.remove();
        popupRef.current = null;
      }
      radarMarkersRef.current.forEach((m) => m.remove());
      radarMarkersRef.current = [];
    };
  }, [
    styleRevision,
    liveSignals,
    lines,
    mode,
    selectedLine,
    activeItinerary,
    rideLeg,
    rideGpsPosition,
    lang,
  ]);

  // Render focused Taxi Stand pin with auto-opened compact popup
  useEffect(() => {
    const map = mapRef.current;
    const prevMarker = taxiMarkerRef.current;
    const prevPopup = focusedTaxiPopupRef.current;
    const wasOpen = Boolean(prevPopup && popupRef.current === prevPopup && prevPopup.isOpen());
    if (prevMarker) {
      prevMarker.remove();
      taxiMarkerRef.current = null;
    }
    if (prevPopup && popupRef.current === prevPopup) {
      prevPopup.remove();
      popupRef.current = null;
    }
    focusedTaxiPopupRef.current = null;

    if (!map || styleRevision === 0 || !focusedTaxiStand) return;

    const t = TRANSLATIONS[lang];
    const dir = getDir(lang);
    const { stand, distanceMeters, walkingMinutes } = focusedTaxiStand;
    const isPetit = stand.type === 'petit';
    const accent = isPetit ? '#D97706' : '#0284C7';
    const standName = lang === 'ar' ? stand.name_ar : stand.name_en;
    const noteText =
      lang === 'ar' ? stand.note_ar || stand.note_en : stand.note_en || stand.note_ar;

    const wrapper = document.createElement('button');
    wrapper.type = 'button';
    wrapper.dataset.testid = 'taxi-stand-pin';
    wrapper.setAttribute('aria-label', standName);
    wrapper.className =
      'group relative flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus:outline-none';
    wrapper.style.zIndex = '18';

    // Inner span owns hover scale so MapLibre's inline transform stays untouched
    const inner = document.createElement('span');
    inner.className =
      'relative flex flex-col items-center select-none transition-transform duration-150 group-hover:scale-110';

    const halo = document.createElement('span');
    halo.className = 'absolute top-0 w-10 h-10 rounded-full opacity-45 animate-ping';
    halo.style.backgroundColor = accent;
    inner.appendChild(halo);

    const badgeCircle = document.createElement('span');
    badgeCircle.className =
      'relative w-[38px] h-[38px] rounded-full border-2 border-white dark:border-[#081828] shadow-md flex items-center justify-center text-white';
    badgeCircle.style.backgroundColor = accent;

    badgeCircle.appendChild(createTaxiCarSvg(19));
    inner.appendChild(badgeCircle);

    const tip = document.createElement('span');
    tip.className =
      'w-0 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-l-transparent border-r-transparent -mt-0.5';
    tip.style.borderTopColor = accent;
    inner.appendChild(tip);

    wrapper.appendChild(inner);

    const popupEl = document.createElement('div');
    popupEl.setAttribute('dir', dir);
    popupEl.dataset.testid = 'taxi-stand-popup';
    popupEl.className = 'min-w-[205px] max-w-[265px] space-y-1.5';

    // Physical right padding clears MapLibre's top-right close button in both LTR & RTL
    const header = document.createElement('div');
    header.className = 'space-y-1 pr-6';

    const typePill = document.createElement('span');
    typePill.className =
      'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white leading-tight';
    typePill.style.backgroundColor = accent;
    typePill.textContent = isPetit ? t.taxi.petitStandBadge : t.taxi.grandStandBadge;
    header.appendChild(typePill);

    const titleEl = document.createElement('p');
    titleEl.className = 'text-[12px] font-bold leading-snug text-[#041626] dark:text-[#EFF6FA]';
    titleEl.textContent = standName;
    header.appendChild(titleEl);
    popupEl.appendChild(header);

    const hasWalk = distanceMeters != null && walkingMinutes != null;
    if (hasWalk) {
      const metaRow = document.createElement('div');
      metaRow.className =
        'pt-1.5 border-t border-[#E6EFF5] dark:border-[#152D44] flex flex-wrap items-center gap-2 text-[10.5px]';

      const walkSpan = document.createElement('span');
      walkSpan.className =
        'inline-flex items-center gap-1.5 font-medium text-[#4A657A] dark:text-[#9AB5CA] tabular-nums';

      const distPart = document.createElement('span');
      const distBdi = document.createElement('bdi');
      distBdi.setAttribute('dir', 'ltr');
      distBdi.textContent = String(distanceMeters);
      distPart.appendChild(distBdi);
      distPart.appendChild(document.createTextNode(` ${t.taxi.shortMetersUnit}`));

      const sep = document.createElement('span');
      sep.textContent = '·';

      const minPart = document.createElement('span');
      const minBdi = document.createElement('bdi');
      minBdi.setAttribute('dir', 'ltr');
      minBdi.textContent = String(walkingMinutes);
      minPart.appendChild(minBdi);
      minPart.appendChild(
        document.createTextNode(` ${t.taxi.shortMinutesUnit} ${t.taxi.walkAwaySuffix}`),
      );

      walkSpan.appendChild(distPart);
      walkSpan.appendChild(sep);
      walkSpan.appendChild(minPart);
      metaRow.appendChild(walkSpan);

      popupEl.appendChild(metaRow);
    }

    if (stand.corridors && stand.corridors.length > 0) {
      const chipsWrap = document.createElement('div');
      chipsWrap.className =
        'pt-1.5 border-t border-[#E6EFF5] dark:border-[#152D44] flex flex-wrap gap-1';

      for (const c of stand.corridors) {
        const chip = document.createElement('span');
        chip.className =
          'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200';
        chip.textContent = lang === 'ar' ? c.name_ar : c.name_en;
        chipsWrap.appendChild(chip);
      }

      popupEl.appendChild(chipsWrap);
    }

    if (noteText) {
      const noteEl = document.createElement('div');
      noteEl.className = isPetit
        ? 'rounded-md border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/45 px-2 py-1 text-[10px] leading-snug text-amber-900 dark:text-amber-200'
        : 'rounded-md border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/45 px-2 py-1 text-[10px] leading-snug text-sky-950 dark:text-sky-100';
      noteEl.textContent = noteText;
      popupEl.appendChild(noteEl);
    }

    const popup = new Popup({
      offset: [0, -44],
      closeButton: true,
      className: 'tetoway-radar-popup',
      maxWidth: '285px',
    }).setDOMContent(popupEl);

    const marker = new Marker({ element: wrapper, anchor: 'bottom' })
      .setLngLat([stand.lng, stand.lat])
      .addTo(map);
    taxiMarkerRef.current = marker;
    focusedTaxiPopupRef.current = popup;

    const openPopup = (toggle = true) => {
      if (popupRef.current === popup && popup.isOpen()) {
        if (toggle) {
          popup.remove();
          popupRef.current = null;
        }
        return;
      }
      if (popupRef.current && popupRef.current !== popup) {
        popupRef.current.remove();
      }
      popupRef.current = popup;
      popup.setLngLat([stand.lng, stand.lat]).addTo(map);
    };

    wrapper.addEventListener('click', (ev) => {
      if (pickModeRef.current !== 'none') return;
      ev.stopPropagation();
      suppressLineClickRef.current();
      openPopup(true);
    });

    if (focusedTaxiStand.seq !== lastOpenedTaxiSeqRef.current || wasOpen) {
      lastOpenedTaxiSeqRef.current = focusedTaxiStand.seq;
      openPopup(false);
    }

    return () => {
      marker.remove();
      if (popupRef.current === popup) {
        popup.remove();
        popupRef.current = null;
      }
      if (taxiMarkerRef.current === marker) {
        taxiMarkerRef.current = null;
      }
      if (focusedTaxiPopupRef.current === popup) {
        focusedTaxiPopupRef.current = null;
      }
    };
  }, [styleRevision, focusedTaxiStand, lang]);

  // Render toggleable Blue Grand Taxi Stands layer (fixed terminals only; yellow Petit Taxis have no stands)
  useEffect(() => {
    const map = mapRef.current;
    grandTaxiLayerMarkersRef.current.forEach((m) => m.remove());
    grandTaxiLayerMarkersRef.current = [];

    if (!map || styleRevision === 0 || !showGrandTaxiStands || taxiStands.length === 0) return;

    const t = TRANSLATIONS[lang];
    const dir = getDir(lang);
    const accent = '#0284C7';
    const focusedId = focusedTaxiStand?.stand.id ?? null;
    const layerPopups = new Set<Popup>();

    for (const stand of taxiStands) {
      if (stand.type !== 'grand' && stand.type !== 'both') continue;
      if (focusedId && stand.id === focusedId) continue;

      const standName = lang === 'ar' ? stand.name_ar : stand.name_en;
      const noteText =
        lang === 'ar' ? stand.note_ar || stand.note_en : stand.note_en || stand.note_ar;

      const wrapper = document.createElement('button');
      wrapper.type = 'button';
      wrapper.dataset.testid = `grand-taxi-stand-${stand.id}`;
      wrapper.setAttribute('aria-label', standName);
      wrapper.className =
        'group relative flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus:outline-none';
      wrapper.style.zIndex = '16';

      // Inner span owns hover scale so MapLibre's inline transform stays untouched
      const inner = document.createElement('span');
      inner.className =
        'relative flex flex-col items-center select-none transition-transform duration-150 group-hover:scale-110';

      const badgeCircle = document.createElement('span');
      badgeCircle.className =
        'relative w-[32px] h-[32px] rounded-full border-2 border-white dark:border-[#081828] shadow-md flex items-center justify-center text-white';
      badgeCircle.style.backgroundColor = accent;
      badgeCircle.appendChild(createTaxiCarSvg(16));
      inner.appendChild(badgeCircle);

      const tip = document.createElement('span');
      tip.className =
        'w-0 h-0 border-l-[5px] border-r-[5px] border-t-[7px] border-l-transparent border-r-transparent -mt-0.5';
      tip.style.borderTopColor = accent;
      inner.appendChild(tip);

      wrapper.appendChild(inner);

      const popupEl = document.createElement('div');
      popupEl.setAttribute('dir', dir);
      popupEl.className = 'min-w-[205px] max-w-[270px] space-y-1.5';

      // Physical right padding clears MapLibre's top-right close button in both LTR & RTL
      const header = document.createElement('div');
      header.className = 'space-y-1 pr-6';

      const typePill = document.createElement('span');
      typePill.className =
        'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white leading-tight';
      typePill.style.backgroundColor = accent;
      typePill.textContent = t.taxi.grandStandBadge;
      header.appendChild(typePill);

      const titleEl = document.createElement('p');
      titleEl.className = 'text-[12px] font-bold leading-snug text-[#041626] dark:text-[#EFF6FA]';
      titleEl.textContent = standName;
      header.appendChild(titleEl);
      popupEl.appendChild(header);

      if (stand.corridors && stand.corridors.length > 0) {
        const chipsWrap = document.createElement('div');
        chipsWrap.className =
          'pt-1.5 border-t border-[#E6EFF5] dark:border-[#152D44] flex flex-wrap gap-1';

        for (const c of stand.corridors) {
          const chip = document.createElement('span');
          chip.className =
            'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200';
          chip.textContent = lang === 'ar' ? c.name_ar : c.name_en;
          chipsWrap.appendChild(chip);
        }

        popupEl.appendChild(chipsWrap);
      }

      if (noteText) {
        const noteEl = document.createElement('div');
        noteEl.className =
          'rounded-md border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/45 px-2 py-1 text-[10px] leading-snug text-sky-950 dark:text-sky-100';
        noteEl.textContent = noteText;
        popupEl.appendChild(noteEl);
      }

      const popup = new Popup({
        offset: [0, -38],
        closeButton: true,
        className: 'tetoway-radar-popup',
        maxWidth: '285px',
      }).setDOMContent(popupEl);
      layerPopups.add(popup);

      const marker = new Marker({ element: wrapper, anchor: 'bottom' })
        .setLngLat([stand.lng, stand.lat])
        .addTo(map);
      wrapper.addEventListener('click', (ev) => {
        if (pickModeRef.current !== 'none') return;
        ev.stopPropagation();
        suppressLineClickRef.current();
        if (popupRef.current === popup && popup.isOpen()) {
          popup.remove();
          popupRef.current = null;
          return;
        }
        if (popupRef.current && popupRef.current !== popup) {
          popupRef.current.remove();
        }
        popupRef.current = popup;
        popup.setLngLat([stand.lng, stand.lat]).addTo(map);
      });
      grandTaxiLayerMarkersRef.current.push(marker);
    }

    return () => {
      if (popupRef.current && layerPopups.has(popupRef.current)) {
        popupRef.current.remove();
        popupRef.current = null;
      }
      grandTaxiLayerMarkersRef.current.forEach((m) => m.remove());
      grandTaxiLayerMarkersRef.current = [];
    };
  }, [styleRevision, showGrandTaxiStands, taxiStands, focusedTaxiStand, lang]);

  // Handle imperative focus / flyTo / fitBounds requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0 || !focusTarget) return;
    if (focusTarget.seq === lastAppliedFocusSeqRef.current) return;
    lastAppliedFocusSeqRef.current = focusTarget.seq;

    if (focusTarget.bounds) {
      const isMobile = window.innerWidth < 768;
      map.fitBounds(focusTarget.bounds, {
        padding: {
          top: 84,
          bottom: isMobile ? 220 : 80,
          left: 56,
          right: 56,
        },
        maxZoom: 14.8,
        duration: 450,
      });
    } else if (focusTarget.center) {
      map.flyTo({
        center: focusTarget.center,
        zoom: focusTarget.zoom ?? 15.5,
        duration: 450,
      });
    }

    if (focusTarget.openStopId) {
      const openStopPopup = stopPopupOpenersRef.current.get(focusTarget.openStopId);
      if (openStopPopup) {
        openStopPopup(false);
      }
    }
  }, [styleRevision, focusTarget]);

  if (mapUnavailable) {
    const t = TRANSLATIONS[lang];
    const dir = getDir(lang);
    return (
      <div
        dir={dir}
        data-testid="transit-map-fallback"
        className="w-full h-[100dvh] flex items-center justify-center p-6 bg-[#EAF1F5] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA]"
      >
        <div className="max-w-xs rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-5 text-center space-y-2.5 shadow-sm">
          <div className="mx-auto w-9 h-9 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/50 inline-flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300" strokeWidth={1.75} />
          </div>
          <h2 className="text-xs font-semibold">{t.map.webglUnsupportedTitle}</h2>
          <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] leading-relaxed">
            {t.map.webglUnsupportedDesc}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mapContainerRef}
      data-testid="transit-map-canvas"
      className="relative z-0 w-full h-[100dvh] bg-[#F2F7FA] dark:bg-[#05101C]"
    />
  );
}
