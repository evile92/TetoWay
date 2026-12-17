import {
  ArrowDown,
  ArrowUp,
  CloudUpload,
  Download,
  Map as MapIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EXPORT_FILENAME, formatMad, resolveHubName, TRANSLATIONS } from '../../i18n';
import type { BusLine, BusStop, Lang, LineCategory, Theme } from '../../types/transit';
import { normalizeSearchText } from '../../utils/stopSearch';
import { resnapStopsWithOsrm } from '../../utils/transitGeo';
import { LineBadge } from '../BidiText';
import { AdminRouteMapEditor } from './AdminRouteMapEditor';
import { ADMIN_LABELS } from './adminTypes';

interface AdminLinesTabProps {
  lang: Lang;
  theme: Theme;
  lines: BusLine[];
  dirty: boolean;
  publishing: boolean;
  onUpdateLine: (line: BusLine) => void;
  onAddLine: (line: BusLine) => void;
  onDeleteLine: (lineId: string) => void;
  onPublishLines: () => void;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function createEmptyLine(existing: BusLine[]): BusLine {
  let maxId = 0;
  for (const l of existing) {
    const match = /\d+/.exec(l.id);
    if (match) {
      const n = Number.parseInt(match[0], 10);
      if (Number.isFinite(n) && n > maxId) maxId = n;
    }
  }
  const nextId = `L${maxId + 1}`;
  return {
    id: nextId,
    number: String(maxId + 1),
    category: 'urban',
    color: '#0155A6',
    price_mad: 3.5,
    first_departure: '06:30',
    last_departure: '21:30',
    frequency_mins: 20,
    origin_key: 'av_rif',
    destination_key: 'boujarrah',
    stops: [
      {
        id: `${nextId}_S1`,
        order: 1,
        hub_key: 'av_rif',
        name_en: 'Origin Stop',
        name_ar: 'محطة الانطلاق',
        lat: 35.573,
        lng: -5.365,
      },
      {
        id: `${nextId}_S2`,
        order: 2,
        hub_key: 'boujarrah',
        name_en: 'Destination Stop',
        name_ar: 'محطة الوصول',
        lat: 35.568,
        lng: -5.358,
      },
    ],
    geometry: {
      type: 'LineString',
      coordinates: [
        [-5.365, 35.573],
        [-5.358, 35.568],
      ],
    },
  };
}

export function AdminLinesTab({
  lang,
  theme,
  lines,
  dirty,
  publishing,
  onUpdateLine,
  onAddLine,
  onDeleteLine,
  onPublishLines,
}: AdminLinesTabProps) {
  const copy = ADMIN_LABELS[lang].lines;
  const t = TRANSLATIONS[lang];
  const hubKeys = useMemo(() => Object.keys(t.hubs), [t.hubs]);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LineCategory>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [mapEditorLineId, setMapEditorLineId] = useState<string | null>(null);

  const [editingLine, setEditingLine] = useState<BusLine | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [snapping, setSnapping] = useState(false);

  const filteredLines = useMemo(() => {
    const q = normalizeSearchText(query);
    return lines.filter((line) => {
      if (categoryFilter !== 'all' && line.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const originEn = normalizeSearchText(resolveHubName(line.origin_key, 'en'));
      const originAr = normalizeSearchText(resolveHubName(line.origin_key, 'ar'));
      const destEn = normalizeSearchText(resolveHubName(line.destination_key, 'en'));
      const destAr = normalizeSearchText(resolveHubName(line.destination_key, 'ar'));
      return (
        normalizeSearchText(line.number).includes(q) ||
        originEn.includes(q) ||
        originAr.includes(q) ||
        destEn.includes(q) ||
        destAr.includes(q)
      );
    });
  }, [lines, query, categoryFilter]);

  function openEditModal(line: BusLine) {
    setIsCreating(false);
    setModalError(null);
    setEditingLine({
      ...line,
      stops: line.stops.map((s) => ({ ...s })),
      geometry: {
        type: 'LineString',
        coordinates: line.geometry.coordinates.map(([lng, lat]) => [lng, lat]),
      },
    });
  }

  function openCreateModal() {
    setIsCreating(true);
    setModalError(null);
    setEditingLine(createEmptyLine(lines));
  }

  function handleExportJson() {
    const blob = new Blob([`${JSON.stringify(lines, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = EXPORT_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
  }

  function updateStopField(index: number, patch: Partial<BusStop>) {
    if (!editingLine) return;
    const nextStops = editingLine.stops.map((stop, idx) =>
      idx === index ? { ...stop, ...patch } : stop,
    );
    setEditingLine({ ...editingLine, stops: nextStops });
  }

  function moveStop(index: number, delta: -1 | 1) {
    if (!editingLine) return;
    const target = index + delta;
    if (target < 0 || target >= editingLine.stops.length) return;
    const copyStops = [...editingLine.stops];
    const [item] = copyStops.splice(index, 1);
    copyStops.splice(target, 0, item);
    const renumbered = copyStops.map((s, idx) => ({
      ...s,
      order: idx + 1,
      id: `${editingLine.id}_S${idx + 1}`,
    }));
    setEditingLine({ ...editingLine, stops: renumbered });
  }

  function removeStop(index: number) {
    if (!editingLine) return;
    const renumbered = editingLine.stops
      .filter((_, idx) => idx !== index)
      .map((s, idx) => ({
        ...s,
        order: idx + 1,
        id: `${editingLine.id}_S${idx + 1}`,
      }));
    setEditingLine({ ...editingLine, stops: renumbered });
  }

  function addStop() {
    if (!editingLine) return;
    const last = editingLine.stops[editingLine.stops.length - 1];
    const nextOrder = editingLine.stops.length + 1;
    const newStop: BusStop = {
      id: `${editingLine.id}_S${nextOrder}`,
      order: nextOrder,
      hub_key: null,
      name_en: `Stop ${nextOrder}`,
      name_ar: `محطة ${nextOrder}`,
      lat: last ? Number((last.lat + 0.0015).toFixed(5)) : 35.573,
      lng: last ? Number((last.lng + 0.0015).toFixed(5)) : -5.365,
    };
    setEditingLine({ ...editingLine, stops: [...editingLine.stops, newStop] });
  }

  async function handleSnapGeometry() {
    if (!editingLine || editingLine.stops.length < 2) return;
    setSnapping(true);
    setModalError(null);
    try {
      const snapped = await resnapStopsWithOsrm(editingLine.stops);
      setEditingLine({ ...editingLine, geometry: snapped });
    } catch {
      // Fallback to straight line through stops if OSRM is unreachable
      setEditingLine({
        ...editingLine,
        geometry: {
          type: 'LineString',
          coordinates: editingLine.stops.map((s) => [s.lng, s.lat]),
        },
      });
    } finally {
      setSnapping(false);
    }
  }

  function handleSaveModal() {
    if (!editingLine) return;
    const cleanNum = editingLine.number.trim();
    if (!cleanNum) {
      setModalError(copy.numberRequiredErr);
      return;
    }

    const sanitizedStops = editingLine.stops.map((s, idx) => ({
      ...s,
      order: idx + 1,
      id: `${editingLine.id}_S${idx + 1}`,
      lat: Number.isFinite(s.lat) ? s.lat : 35.573,
      lng: Number.isFinite(s.lng) ? s.lng : -5.365,
    }));

    const nextGeometry =
      isCreating || editingLine.geometry.coordinates.length < 2
        ? {
            type: 'LineString' as const,
            coordinates: sanitizedStops.map((s): [number, number] => [s.lng, s.lat]),
          }
        : editingLine.geometry;

    const finalLine: BusLine = {
      ...editingLine,
      number: cleanNum,
      color: HEX_COLOR_RE.test(editingLine.color) ? editingLine.color : '#0155A6',
      price_mad: Number.isFinite(editingLine.price_mad) ? editingLine.price_mad : 3.5,
      frequency_mins: Number.isFinite(editingLine.frequency_mins)
        ? Math.max(1, Math.round(editingLine.frequency_mins))
        : 20,
      stops: sanitizedStops,
      geometry: nextGeometry,
    };

    if (isCreating) {
      onAddLine(finalLine);
    } else {
      onUpdateLine(finalLine);
    }
    setEditingLine(null);
  }

  return (
    <div className="space-y-4">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
            {copy.title}
          </h2>
          <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{copy.addLineBtn}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{copy.exportJsonBtn}</span>
          </button>

          {dirty && (
            <button
              type="button"
              onClick={onPublishLines}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{copy.publishBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search
            className="w-3.5 h-3.5 text-[#526D82] dark:text-[#85A3BC] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full ps-8 pe-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs text-[#041626] dark:text-[#EFF6FA] focus:outline-none focus:border-[#0155A6] dark:focus:border-[#34D399]"
          />
        </div>

        <div className="inline-flex items-center rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-0.5">
          {(['all', 'urban', 'regional'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#041626] text-white dark:bg-[#01A069]'
                  : 'text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
              }`}
            >
              {cat === 'all'
                ? copy.filterAll
                : cat === 'urban'
                  ? copy.filterUrban
                  : copy.filterRegional}
            </button>
          ))}
        </div>
      </div>

      {/* Lines Table */}
      <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] overflow-hidden">
        {filteredLines.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#526D82] dark:text-[#85A3BC]">
            {copy.emptySearch}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#DCE6EE] dark:border-[#183550] bg-[#F8FBFD] dark:bg-[#061321] text-[11px] font-semibold text-[#526D82] dark:text-[#85A3BC]">
                  <th className="py-2.5 px-3 text-start">{copy.colNumber}</th>
                  <th className="py-2.5 px-3 text-start">{copy.colRoute}</th>
                  <th className="py-2.5 px-3 text-start hidden md:table-cell">{copy.colCategory}</th>
                  <th className="py-2.5 px-3 text-start">{copy.colFare}</th>
                  <th className="py-2.5 px-3 text-start hidden sm:table-cell">{copy.colHours}</th>
                  <th className="py-2.5 px-3 text-start hidden lg:table-cell">{copy.colFreq}</th>
                  <th className="py-2.5 px-3 text-start hidden sm:table-cell">{copy.colStops}</th>
                  <th className="py-2.5 px-3 text-end">{copy.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4F8] dark:divide-[#132B42]">
                {filteredLines.map((line) => {
                  const isConfirming = confirmDeleteId === line.id;
                  return (
                    <tr
                      key={line.id}
                      className="hover:bg-[#F8FBFD] dark:hover:bg-[#0B1E30] transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <LineBadge number={line.number} color={line.color} size="sm" />
                      </td>
                      <td className="py-2.5 px-3 font-medium max-w-[240px]">
                        <div className="truncate">
                          {resolveHubName(line.origin_key, lang)}{' '}
                          <span className="text-[#85A3BC]">{lang === 'ar' ? '←' : '→'}</span>{' '}
                          {resolveHubName(line.destination_key, lang)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 hidden md:table-cell">
                        <span className="px-2 py-0.5 rounded bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[10px] font-semibold">
                          {line.category === 'urban' ? copy.filterUrban : copy.filterRegional}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold">
                        <span dir="ltr">{formatMad(line.price_mad)}</span>{' '}
                        <span className="text-[10px] font-normal text-[#526D82] dark:text-[#85A3BC]">
                          {t.explorer.currency}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums hidden sm:table-cell" dir="ltr">
                        {line.first_departure} - {line.last_departure}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums hidden lg:table-cell">
                        <span dir="ltr">{line.frequency_mins}</span> {t.explorer.minutesUnit}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums hidden sm:table-cell" dir="ltr">
                        {line.stops.length}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteLine(line.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {copy.confirmDeletePrefix} {line.number}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded border border-[#DCE6EE] dark:border-[#183550] text-[11px] cursor-pointer"
                              >
                                {copy.cancelBtn}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(line)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-[#0155A6] dark:hover:border-[#34D399] text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" strokeWidth={1.75} />
                                <span>{copy.editBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setMapEditorLineId(line.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-medium text-[#0155A6] dark:text-[#38BDF8] hover:bg-[#EEF5F9] dark:hover:bg-[#0D2236] cursor-pointer"
                              >
                                <MapIcon className="w-3 h-3" strokeWidth={1.75} />
                                <span className="hidden sm:inline">{copy.mapEditBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(line.id)}
                                aria-label={copy.deleteBtn}
                                className="p-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit / Create Line Modal */}
      {editingLine && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] shadow-xl overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-[#DCE6EE] dark:border-[#183550] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <LineBadge number={editingLine.number || '?'} color={editingLine.color} size="sm" />
                <h3 className="text-sm font-bold">
                  {isCreating ? copy.modalNewTitle : copy.modalEditTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingLine(null)}
                className="p-1 rounded-md text-[#526D82] hover:text-[#041626] dark:text-[#85A3BC] dark:hover:text-[#EFF6FA] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {modalError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldNumber}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingLine.number}
                    onChange={(e) =>
                      setEditingLine({ ...editingLine, number: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldCategory}
                  </span>
                  <select
                    value={editingLine.category}
                    onChange={(e) =>
                      setEditingLine({
                        ...editingLine,
                        category: e.target.value as LineCategory,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                  >
                    <option value="urban">{copy.filterUrban}</option>
                    <option value="regional">{copy.filterRegional}</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldColor}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={HEX_COLOR_RE.test(editingLine.color) ? editingLine.color : '#0155A6'}
                      onChange={(e) =>
                        setEditingLine({ ...editingLine, color: e.target.value })
                      }
                      className="h-9 w-11 rounded border border-[#DCE6EE] dark:border-[#183550] bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={editingLine.color}
                      onChange={(e) =>
                        setEditingLine({ ...editingLine, color: e.target.value })
                      }
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] font-mono"
                    />
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldFare}
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    dir="ltr"
                    value={editingLine.price_mad}
                    onChange={(e) =>
                      setEditingLine({
                        ...editingLine,
                        price_mad: Number.parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldFrequency}
                  </span>
                  <input
                    type="number"
                    min="1"
                    dir="ltr"
                    value={editingLine.frequency_mins}
                    onChange={(e) =>
                      setEditingLine({
                        ...editingLine,
                        frequency_mins: Number.parseInt(e.target.value, 10) || 15,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] tabular-nums"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                      {copy.fieldFirstDep}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={editingLine.first_departure}
                      onChange={(e) =>
                        setEditingLine({ ...editingLine, first_departure: e.target.value })
                      }
                      className="w-full px-2 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                      {copy.fieldLastDep}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={editingLine.last_departure}
                      onChange={(e) =>
                        setEditingLine({ ...editingLine, last_departure: e.target.value })
                      }
                      className="w-full px-2 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] tabular-nums"
                    />
                  </label>
                </div>

                <label className="space-y-1 sm:col-span-3 md:col-span-1">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldOrigin}
                  </span>
                  <select
                    value={editingLine.origin_key}
                    onChange={(e) =>
                      setEditingLine({ ...editingLine, origin_key: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                  >
                    {hubKeys.map((key) => (
                      <option key={key} value={key}>
                        {resolveHubName(key, lang)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 sm:col-span-3 md:col-span-2">
                  <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                    {copy.fieldDestination}
                  </span>
                  <select
                    value={editingLine.destination_key}
                    onChange={(e) =>
                      setEditingLine({ ...editingLine, destination_key: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                  >
                    {hubKeys.map((key) => (
                      <option key={key} value={key}>
                        {resolveHubName(key, lang)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Stops Editor */}
              <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#183550] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-[#041626] dark:text-[#EFF6FA]">
                    {copy.stopsSectionTitle} ({editingLine.stops.length})
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSnapGeometry()}
                      disabled={snapping || editingLine.stops.length < 2}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${snapping ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span>{t.editor.resnapBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={addStop}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold text-[#0155A6] dark:text-[#34D399] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" strokeWidth={2} />
                      <span>{copy.addStopBtn}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                  {editingLine.stops.map((stop, idx) => (
                    <div
                      key={`${stop.id}-${idx}`}
                      className="rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F8FBFD] dark:bg-[#061321] p-2.5 space-y-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold tabular-nums text-[#0155A6] dark:text-[#34D399]">
                          #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveStop(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStop(idx, 1)}
                            disabled={idx === editingLine.stops.length - 1}
                            className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStop(idx)}
                            className="p-1 rounded border border-[#DCE6EE] dark:border-[#183550] text-rose-600 dark:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={stop.name_en}
                          placeholder={copy.stopNameEn}
                          onChange={(e) => updateStopField(idx, { name_en: e.target.value })}
                          className="px-2 py-1.5 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]"
                        />
                        <input
                          type="text"
                          dir="rtl"
                          value={stop.name_ar}
                          placeholder={copy.stopNameAr}
                          onChange={(e) => updateStopField(idx, { name_ar: e.target.value })}
                          className="px-2 py-1.5 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]"
                        />
                        <select
                          value={stop.hub_key ?? ''}
                          onChange={(e) =>
                            updateStopField(idx, { hub_key: e.target.value || null })
                          }
                          className="px-2 py-1.5 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]"
                        >
                          <option value="">{copy.noHubOption}</option>
                          {hubKeys.map((key) => (
                            <option key={key} value={key}>
                              {resolveHubName(key, lang)}
                            </option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            step="0.0001"
                            dir="ltr"
                            value={stop.lat}
                            title={copy.stopLat}
                            onChange={(e) =>
                              updateStopField(idx, {
                                lat: Number.parseFloat(e.target.value) || 0,
                              })
                            }
                            className="px-2 py-1.5 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] tabular-nums"
                          />
                          <input
                            type="number"
                            step="0.0001"
                            dir="ltr"
                            value={stop.lng}
                            title={copy.stopLng}
                            onChange={(e) =>
                              updateStopField(idx, {
                                lng: Number.parseFloat(e.target.value) || 0,
                              })
                            }
                            className="px-2 py-1.5 rounded border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="shrink-0 px-4 py-3 border-t border-[#DCE6EE] dark:border-[#183550] bg-[#F8FBFD] dark:bg-[#061321] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLine(null)}
                className="px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] text-xs font-semibold cursor-pointer"
              >
                {copy.cancelBtn}
              </button>
              <button
                type="button"
                onClick={handleSaveModal}
                className="px-4 py-1.5 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold cursor-pointer"
              >
                {copy.saveModalBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Interactive Map Route Editor */}
      {mapEditorLineId && (
        <AdminRouteMapEditor
          lang={lang}
          theme={theme}
          lines={lines}
          initialLineId={mapEditorLineId}
          dirty={dirty}
          publishing={publishing}
          onUpdateLine={onUpdateLine}
          onPublishLines={onPublishLines}
          onClose={() => setMapEditorLineId(null)}
        />
      )}
    </div>
  );
}
