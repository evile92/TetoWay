import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import * as turf from '@turf/turf';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CloudUpload,
  Crosshair,
  MapPinPlus,
  Maximize2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  addProtocol,
  type GeoJSONSource,
  Map as MapLibreMap,
  type MapMouseEvent,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getDir, resolveHubName, TRANSLATIONS } from '../../i18n';
import type { BusLine, BusStop, Lang, Theme } from '../../types/transit';
import { registerOfflinePmtilesProtocol } from '../../utils/offlineMapCache';
import { buildTetouanMapStyle } from '../../utils/offlineMapStyle';
import { getBboxForCoordinates, resnapStopsWithOsrm } from '../../utils/transitGeo';
import { LineBadge } from '../BidiText';
import { ADMIN_LABELS } from './adminTypes';

setWorkerUrl(maplibreWorkerUrl);
registerOfflinePmtilesProtocol(addProtocol);

const TETOUAN_CENTER: [number, number] = [-5.365, 35.573];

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

function ensureAdminRouteLayers(map: MapLibreMap, theme: Theme): void {
  const isLight = theme === 'light';

  if (!map.getSource('admin-route-source')) {
    map.addSource('admin-route-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('admin-route-casing')) {
    map.addLayer({
      id: 'admin-route-casing',
      type: 'line',
      source: 'admin-route-source',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': isLight ? '#FFFFFF' : '#05101C',
        'line-width': 8,
        'line-opacity': 0.9,
      },
    });
  }

  if (!map.getLayer('admin-route-core')) {
    map.addLayer({
      id: 'admin-route-core',
      type: 'line',
      source: 'admin-route-source',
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
}

function renumberStops(stops: BusStop[], lineId: string): BusStop[] {
  return stops.map((stop, idx) => ({
    ...stop,
    order: idx + 1,
    id: `${lineId}_S${idx + 1}`,
  }));
}

interface AdminRouteMapEditorProps {
  lang: Lang;
  theme: Theme;
  lines: BusLine[];
  initialLineId: string;
  dirty: boolean;
  publishing: boolean;
  onUpdateLine: (updated: BusLine) => void;
  onPublishLines: () => void;
  onClose: () => void;
}

/** Interactive MapLibre stop & geometry editor embedded inside /admin. */
export function AdminRouteMapEditor({
  lang,
  theme,
  lines,
  initialLineId,
  dirty,
  publishing,
  onUpdateLine,
  onPublishLines,
  onClose,
}: AdminRouteMapEditorProps) {
  const t = TRANSLATIONS[lang];
  const copy = ADMIN_LABELS[lang];
  const dir = getDir(lang);

  const [activeLineId, setActiveLineId] = useState(initialLineId);
  const activeLine = useMemo(
    () => lines.find((l) => l.id === activeLineId) ?? lines[0] ?? null,
    [lines, activeLineId],
  );

  const [addStopMode, setAddStopMode] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [resnapping, setResnapping] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [styleRevision, setStyleRevision] = useState(0);
  const [mapUnavailable, setMapUnavailable] = useState(() => !detectWebGLSupport());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const appliedThemeRef = useRef<Theme>(theme);
  const appliedLangRef = useRef<Lang>(lang);
  const lastFittedLineIdRef = useRef<string | null>(null);

  const themeRef = useRef(theme);
  const langRef = useRef(lang);
  const addStopModeRef = useRef(addStopMode);
  const activeLineRef = useRef(activeLine);
  const onUpdateLineRef = useRef(onUpdateLine);

  useEffect(() => {
    themeRef.current = theme;
    langRef.current = lang;
    addStopModeRef.current = addStopMode;
    activeLineRef.current = activeLine;
    onUpdateLineRef.current = onUpdateLine;
  }, [theme, lang, addStopMode, activeLine, onUpdateLine]);

  // Close or exit add-stop mode with Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (addStopModeRef.current) {
        setAddStopMode(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const fitLineBounds = useCallback((line: BusLine | null, animate = true) => {
    const map = mapRef.current;
    if (!map || !line) return;
    const coords: [number, number][] =
      line.geometry.coordinates.length >= 2
        ? line.geometry.coordinates
        : line.stops.map((s): [number, number] => [s.lng, s.lat]);
    const bounds = getBboxForCoordinates(coords);
    if (!bounds) return;
    map.fitBounds(bounds, {
      padding: { top: 48, bottom: 48, left: 48, right: 48 },
      maxZoom: 15.2,
      duration: animate ? 400 : 0,
    });
  }, []);

  // Initialize MapLibre instance
  useEffect(() => {
    if (mapUnavailable) return;
    const container = mapContainerRef.current;
    if (!container) return;

    appliedThemeRef.current = themeRef.current;
    appliedLangRef.current = langRef.current;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: buildTetouanMapStyle(themeRef.current, langRef.current, 'default', false),
        center: TETOUAN_CENTER,
        zoom: 12.5,
        pitch: 0,
        attributionControl: { compact: true },
      });
    } catch {
      queueMicrotask(() => setMapUnavailable(true));
      return;
    }

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    const handleStyleLoad = () => {
      ensureAdminRouteLayers(map, themeRef.current);
      setStyleRevision((r) => r + 1);
      map.resize();
    };

    map.on('style.load', handleStyleLoad);

    map.on('click', (e: MapMouseEvent) => {
      const current = activeLineRef.current;
      if (!addStopModeRef.current || !current) return;

      const lng = Number(e.lngLat.lng.toFixed(6));
      const lat = Number(e.lngLat.lat.toFixed(6));
      const newNum = current.stops.length + 1;
      const newStop: BusStop = {
        id: `${current.id}_S${newNum}`,
        order: newNum,
        hub_key: null,
        name_en: `${TRANSLATIONS.en.explorer.unnamedStop} ${newNum}`,
        name_ar: `${TRANSLATIONS.ar.explorer.unnamedStop} ${newNum}`,
        lat,
        lng,
      };

      let inserted = [...current.stops, newStop];
      if (current.geometry.coordinates.length >= 2 && current.stops.length >= 2) {
        const lineFeat = turf.lineString(current.geometry.coordinates);
        const clickPt = turf.point([lng, lat]);
        const distToRoute = turf.pointToLineDistance(clickPt, lineFeat, { units: 'meters' });

        if (distToRoute <= 400) {
          const clickedLoc =
            turf.nearestPointOnLine(lineFeat, clickPt, { units: 'kilometers' }).properties
              ?.location ?? Infinity;

          let insertIndex = current.stops.length;
          for (let i = 0; i < current.stops.length; i++) {
            const s = current.stops[i];
            const sLoc =
              turf.nearestPointOnLine(lineFeat, turf.point([s.lng, s.lat]), {
                units: 'kilometers',
              }).properties?.location ?? 0;
            if (clickedLoc < sLoc) {
              insertIndex = i;
              break;
            }
          }
          const copy = [...current.stops];
          copy.splice(insertIndex, 0, newStop);
          inserted = copy;
        }
      }

      const renumbered = renumberStops(inserted, current.id);
      const insertedStop = renumbered.find((s) => s.lat === lat && s.lng === lng) ?? null;

      onUpdateLineRef.current({ ...current, stops: renumbered });
      setAddStopMode(false);
      setSelectedStopId(insertedStop ? insertedStop.id : null);
      setStatusMsg({ type: 'ok', text: ADMIN_LABELS[langRef.current].lines.stopInsertedMsg });
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(container);

    mapRef.current = map;

    return () => {
      resizeObserver?.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      lastFittedLineIdRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [mapUnavailable]);

  // Update map style if theme or lang changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (appliedThemeRef.current === theme && appliedLangRef.current === lang) {
      return;
    }
    appliedThemeRef.current = theme;
    appliedLangRef.current = lang;
    map.setStyle(buildTetouanMapStyle(theme, lang, 'default', false));
  }, [theme, lang]);

  // Update cursor when addStopMode is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = addStopMode ? 'crosshair' : '';
  }, [addStopMode]);

  // Update casing color when theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0 || !map.getLayer('admin-route-casing')) return;
    map.setPaintProperty(
      'admin-route-casing',
      'line-color',
      theme === 'light' ? '#FFFFFF' : '#05101C',
    );
  }, [styleRevision, theme]);

  // Update GeoJSON route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;
    const source = map.getSource('admin-route-source') as GeoJSONSource | undefined;
    if (!source) return;

    if (!activeLine) {
      source.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const coordinates =
      activeLine.geometry.coordinates.length >= 2
        ? activeLine.geometry.coordinates
        : activeLine.stops.map((s): [number, number] => [s.lng, s.lat]);

    source.setData({
      type: 'FeatureCollection',
      features:
        coordinates.length >= 2
          ? [
              {
                type: 'Feature',
                properties: { id: activeLine.id, color: activeLine.color },
                geometry: { type: 'LineString', coordinates },
              },
            ]
          : [],
    });
  }, [styleRevision, activeLine]);

  // Fit bounds on initial map load or when switching active line
  useEffect(() => {
    if (styleRevision === 0 || !activeLine) return;
    if (lastFittedLineIdRef.current === activeLine.id) return;
    const isInitial = lastFittedLineIdRef.current === null;
    lastFittedLineIdRef.current = activeLine.id;
    fitLineBounds(activeLine, !isInitial);
  }, [styleRevision, activeLine, fitLineBounds]);

  // Render draggable numbered amber stop markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    if (!activeLine) return;

    const ringClass = theme === 'light' ? 'border-white' : 'border-[#05101C]';

    activeLine.stops.forEach((stop, index) => {
      const isSelected = selectedStopId === stop.id;
      const el = document.createElement('div');
      el.setAttribute('dir', 'ltr');
      el.className = `w-6 h-6 rounded-full border-2 ${
        isSelected ? 'border-[#0155A6] dark:border-[#34D399] ring-2 ring-[#0155A6]/35' : ringClass
      } shadow-sm flex items-center justify-center text-[10px] font-bold tabular-nums cursor-grab active:cursor-grabbing text-[#041626]`;
      el.style.backgroundColor = isSelected ? '#FDE047' : '#F59E0B';
      el.textContent = String(index + 1);
      el.title = lang === 'ar' ? stop.name_ar || stop.name_en : stop.name_en || stop.name_ar;

      const marker = new Marker({ element: el, draggable: true })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        const current = activeLineRef.current;
        if (!current) return;
        const nextStops = current.stops.map((s, idx) =>
          idx === index
            ? {
                ...s,
                lng: Number(pos.lng.toFixed(6)),
                lat: Number(pos.lat.toFixed(6)),
              }
            : s,
        );
        onUpdateLineRef.current({ ...current, stops: nextStops });
        setSelectedStopId(stop.id);
      });

      el.addEventListener('click', (ev) => {
        if (addStopModeRef.current) return;
        ev.stopPropagation();
        setSelectedStopId(stop.id);
      });

      markersRef.current.push(marker);
    });
  }, [styleRevision, theme, lang, activeLine, selectedStopId]);

  function handleSelectLineChange(nextId: string) {
    setActiveLineId(nextId);
    setAddStopMode(false);
    setSelectedStopId(null);
    setStatusMsg(null);
  }

  function handleStopNameChange(index: number, field: 'name_en' | 'name_ar', value: string) {
    if (!activeLine) return;
    const nextStops = activeLine.stops.map((s, idx) =>
      idx === index ? { ...s, [field]: value } : s,
    );
    onUpdateLine({ ...activeLine, stops: nextStops });
  }

  function handleMoveStop(index: number, delta: -1 | 1) {
    if (!activeLine) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= activeLine.stops.length) return;
    const copyStops = [...activeLine.stops];
    const [item] = copyStops.splice(index, 1);
    copyStops.splice(targetIdx, 0, item);
    const renumbered = renumberStops(copyStops, activeLine.id);
    onUpdateLine({ ...activeLine, stops: renumbered });
    setSelectedStopId(renumbered[targetIdx]?.id ?? null);
  }

  function handleDeleteStop(index: number) {
    if (!activeLine) return;
    if (activeLine.stops.length <= 2) {
      setStatusMsg({ type: 'err', text: t.editor.minStopsWarning });
      return;
    }
    const filtered = activeLine.stops.filter((_, idx) => idx !== index);
    onUpdateLine({ ...activeLine, stops: renumberStops(filtered, activeLine.id) });
    setStatusMsg(null);
  }

  function handleFocusStop(stop: BusStop) {
    setSelectedStopId(stop.id);
    mapRef.current?.flyTo({
      center: [stop.lng, stop.lat],
      zoom: 16,
      duration: 400,
    });
  }

  async function handleResnapOsrm() {
    if (!activeLine) return;
    if (activeLine.stops.length < 2) {
      setStatusMsg({ type: 'err', text: t.editor.minStopsWarning });
      return;
    }
    setResnapping(true);
    setStatusMsg(null);
    try {
      const geometry = await resnapStopsWithOsrm(activeLine.stops);
      onUpdateLine({ ...activeLine, geometry });
      setStatusMsg({ type: 'ok', text: t.editor.resnapSuccess });
    } catch {
      setStatusMsg({ type: 'err', text: t.editor.resnapError });
    } finally {
      setResnapping(false);
    }
  }

  if (!activeLine) return null;

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full h-full max-w-7xl max-h-[94dvh] flex flex-col rounded-2xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] shadow-2xl overflow-hidden">
        {/* Top Editor Toolbar */}
        <header className="shrink-0 px-3 sm:px-4 py-2.5 border-b border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <LineBadge number={activeLine.number} color={activeLine.color} size="sm" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#041626] dark:text-[#EFF6FA] hidden sm:inline whitespace-nowrap">
                {copy.lines.mapEditorTitle}
              </span>
              <select
                value={activeLine.id}
                onChange={(e) => handleSelectLineChange(e.target.value)}
                aria-label={t.editor.selectLine}
                className="max-w-[230px] sm:max-w-[280px] px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] focus:outline-none focus:border-[#0155A6] dark:focus:border-[#34D399]"
              >
                {lines.map((line) => (
                  <option key={line.id} value={line.id}>
                    {line.number} — {resolveHubName(line.origin_key, lang)} →{' '}
                    {resolveHubName(line.destination_key, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAddStopMode((prev) => !prev)}
              aria-pressed={addStopMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                addStopMode
                  ? 'bg-[#0155A6] border-[#0155A6] text-white dark:bg-[#0284C7] dark:border-[#0284C7]'
                  : 'border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-[#041626] dark:text-[#EFF6FA] hover:border-[#0155A6] dark:hover:border-[#34D399]'
              }`}
            >
              <MapPinPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.editor.addStopToggle}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleResnapOsrm()}
              disabled={resnapping || activeLine.stops.length < 2}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] hover:border-[#0155A6] dark:hover:border-[#34D399] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${resnapping ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>{resnapping ? t.editor.resnapping : t.editor.resnapBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => fitLineBounds(activeLine, true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.map.fitRoute}</span>
            </button>

            {dirty && (
              <button
                type="button"
                onClick={onPublishLines}
                disabled={publishing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{publishing ? copy.publishing : copy.lines.publishBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={copy.lines.closeMapEditorBtn}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] text-xs font-semibold text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] cursor-pointer"
            >
              <X className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">{copy.lines.closeMapEditorBtn}</span>
            </button>
          </div>
        </header>

        {/* Split Workspace: Interactive Map + Stops Sidebar */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Map Pane */}
          <div className="relative w-full h-[46dvh] shrink-0 lg:h-full lg:flex-1 min-h-[260px] min-w-0 bg-[#F2F7FA] dark:bg-[#05101C]">
            {mapUnavailable ? (
              <div className="w-full h-full flex items-center justify-center p-6">
                <div className="max-w-xs rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-5 text-center space-y-2 shadow-sm">
                  <div className="mx-auto w-9 h-9 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/50 inline-flex items-center justify-center">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-700 dark:text-amber-300"
                      strokeWidth={1.75}
                    />
                  </div>
                  <h4 className="text-xs font-semibold">{t.map.webglUnsupportedTitle}</h4>
                  <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] leading-relaxed">
                    {t.map.webglUnsupportedDesc}
                  </p>
                </div>
              </div>
            ) : (
              <div ref={mapContainerRef} className="w-full h-full" />
            )}

            {addStopMode && (
              <div className="absolute top-3 start-3 z-10 flex items-center gap-2 bg-[#0155A6] dark:bg-[#0284C7] text-white rounded-lg px-3 py-1.5 shadow-md text-xs font-medium">
                <Crosshair className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{t.editor.addStopActiveHint}</span>
                <button
                  type="button"
                  onClick={() => setAddStopMode(false)}
                  className="ms-1 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[11px] font-semibold cursor-pointer"
                >
                  {copy.lines.cancelAddStopBtn}
                </button>
              </div>
            )}
          </div>

          {/* Stops Sequence Sidebar */}
          <aside className="w-full lg:w-[360px] xl:w-[390px] flex-1 lg:flex-initial lg:h-full min-h-0 border-t lg:border-t-0 lg:border-s border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] flex flex-col">
            <div className="shrink-0 px-3.5 py-2.5 border-b border-[#EEF4F8] dark:border-[#132B42] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#041626] dark:text-[#EFF6FA]">
                  {t.editor.stopsEditorTitle}
                </h3>
                <span
                  dir="ltr"
                  className="px-2 py-0.5 rounded-md bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-bold tabular-nums text-[#0155A6] dark:text-[#34D399]"
                >
                  {activeLine.stops.length}
                </span>
              </div>
              <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC]">{t.editor.dragHint}</p>

              {statusMsg && (
                <div
                  className={`mt-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium flex items-center justify-between gap-2 ${
                    statusMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{statusMsg.text}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setStatusMsg(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" strokeWidth={1.75} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {activeLine.stops.map((stop, idx) => {
                const isSelected = selectedStopId === stop.id;
                return (
                  <div
                    key={`${stop.id}-${idx}`}
                    className={`rounded-xl border p-2.5 space-y-2 text-xs transition-colors ${
                      isSelected
                        ? 'border-[#0155A6] dark:border-[#34D399] bg-[#F2F7FA] dark:bg-[#0B2034]'
                        : 'border-[#DCE6EE] dark:border-[#183550] bg-[#F8FBFD] dark:bg-[#061321]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleFocusStop(stop)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0155A6] dark:text-[#34D399] hover:underline cursor-pointer min-w-0"
                      >
                        <span
                          dir="ltr"
                          className="w-5 h-5 rounded-full bg-amber-400 text-[#041626] inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0"
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate">
                          {lang === 'ar' ? stop.name_ar || stop.name_en : stop.name_en || stop.name_ar}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, -1)}
                          disabled={idx === 0}
                          title={t.editor.moveUp}
                          aria-label={t.editor.moveUp}
                          className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, 1)}
                          disabled={idx === activeLine.stops.length - 1}
                          title={t.editor.moveDown}
                          aria-label={t.editor.moveDown}
                          className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStop(idx)}
                          title={t.editor.deleteStop}
                          aria-label={t.editor.deleteStop}
                          className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-rose-600 dark:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                      <input
                        type="text"
                        dir="ltr"
                        value={stop.name_en}
                        placeholder={t.editor.nameEnLabel}
                        aria-label={t.editor.nameEnLabel}
                        onChange={(e) => handleStopNameChange(idx, 'name_en', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]"
                      />
                      <input
                        type="text"
                        dir="rtl"
                        value={stop.name_ar}
                        placeholder={t.editor.nameArLabel}
                        aria-label={t.editor.nameArLabel}
                        onChange={(e) => handleStopNameChange(idx, 'name_ar', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-[#526D82] dark:text-[#85A3BC]">
                      <span>{t.editor.coordinatesLabel}</span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
