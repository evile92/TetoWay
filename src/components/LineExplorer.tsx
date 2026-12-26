import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Clock,
  Flag,
  Map as MapIcon,
  MapPin,
  Radio,
  Search,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMad,
  type ResolvedLabel,
  resolveHubName,
  resolveStopLabel,
  TRANSLATIONS,
} from '../i18n';
import type {
  BusLine,
  BusStop,
  DirectionMode,
  Lang,
  LineCategoryFilter,
  StopLandmarksMap,
} from '../types/transit';
import { buildShareUrl } from '../utils/deepLink';
import { getSignalAgeMinutes } from '../utils/liveBusRadar';
import { getMoroccanContextWarnings } from '../utils/moroccoContext';
import { resolveStopLandmark } from '../utils/stopLandmarks';
import { computeSunSideForGeometry } from '../utils/sunSide';
import type {
  CheckinResultStatus,
  SubmitCheckinArgs,
} from '../hooks/useLiveBusRadar';
import type { LiveBusSignal, LiveBusSignalType } from '../types/transit';
import { normalizeSearchText } from '../utils/stopSearch';
import { formatDistanceKm, getLineRouteStats } from '../utils/transitGeo';
import { getLineServiceStatus } from '../utils/transitSchedule';
import type { TetouanWeather } from '../hooks/useTetouanWeather';
import { BidiText, LineBadge } from './BidiText';
import { ContextNoticeStrip } from './ContextNoticeStrip';
import { ShareButton } from './ShareButton';

interface LineExplorerProps {
  lang: Lang;
  lines: BusLine[];
  selectedLine: BusLine | null;
  direction: DirectionMode;
  favoriteIds: string[];
  onToggleFavorite: (lineId: string) => void;
  onSelectLine: (line: BusLine | null) => void;
  onViewLineOnMap?: (line: BusLine) => void;
  onChangeDirection: (dir: DirectionMode) => void;
  onFocusStop: (stop: BusStop) => void;
  onReportLine: (line: BusLine) => void;
  onStartRideLine: (line: BusLine, direction: DirectionMode) => void;
  autoFocusSearch?: boolean;
  onAutoFocusHandled?: () => void;
  showPageHeader?: boolean;
  layoutVariant?: 'desktop' | 'mobile';
  weather?: TetouanWeather | null;
  stopLandmarks?: StopLandmarksMap;
  radarEnabled?: boolean;
  liveSignalsByLine?: Map<string, LiveBusSignal[]>;
  onSubmitCheckin?: (args: SubmitCheckinArgs) => Promise<CheckinResultStatus>;
  onFocusLiveSignal?: (signal: LiveBusSignal) => void;
}

interface LineListCardProps {
  line: BusLine;
  lang: Lang;
  now: Date;
  isFavorite: boolean;
  layoutVariant: 'desktop' | 'mobile';
  liveCount?: number;
  onSelectLine: (line: BusLine) => void;
  onViewLineOnMap?: (line: BusLine) => void;
  onToggleFavorite: (lineId: string) => void;
}

function getViaStopsPreview(line: BusLine, lang: Lang): ResolvedLabel[] {
  const middle = line.stops.slice(1, -1);
  if (middle.length === 0) return [];

  const chosen: ResolvedLabel[] = [];
  const seen = new Set<string>([
    resolveHubName(line.origin_key, lang),
    resolveHubName(line.destination_key, lang),
  ]);

  const tryAdd = (stop: BusStop) => {
    const resolved = resolveStopLabel(stop, lang);
    if (!resolved.text || seen.has(resolved.text)) return;
    seen.add(resolved.text);
    chosen.push(resolved);
  };

  for (const stop of middle) {
    if (stop.hub_key && chosen.length < 3) {
      tryAdd(stop);
    }
  }

  if (chosen.length < 2) {
    const step = Math.max(1, Math.floor(middle.length / 4));
    for (let i = 0; i < middle.length && chosen.length < 3; i += step) {
      tryAdd(middle[i]);
    }
  }

  return chosen;
}

function LineListCard({
  line,
  lang,
  now,
  isFavorite,
  layoutVariant,
  liveCount = 0,
  onSelectLine,
  onViewLineOnMap,
  onToggleFavorite,
}: LineListCardProps) {
  const t = TRANSLATIONS[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const status = getLineServiceStatus(line.first_departure, line.last_departure, now);
  const viaStops = useMemo(() => getViaStopsPreview(line, lang), [line, lang]);
  const categoryLabel =
    line.category === 'urban' ? t.explorer.tabs.urban : t.explorer.tabs.regional;
  const isDesktopCard = layoutVariant === 'desktop';

  return (
    <article className="relative rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-3 shadow-2xs hover:border-[#0155A6]/40 dark:hover:border-[#34D399]/40 transition-colors">
      <button
        type="button"
        onClick={() => onSelectLine(line)}
        data-testid={`line-card-${line.id}`}
        className="w-full text-start space-y-2 cursor-pointer touch-manipulation"
      >
        {/* Row 1: Badge + Two-Line Route Title + Fare */}
        <div className={`flex items-start justify-between gap-2.5 ${isDesktopCard ? 'pe-8' : ''}`}>
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <LineBadge number={line.number} color={line.color} size="md" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] leading-snug">
                <BidiText label={{ text: resolveHubName(line.origin_key, lang), dir }} />
              </div>
              <div className="text-[11px] font-medium text-[#4A657A] dark:text-[#85A3BC] mt-0.5 flex items-center gap-1 leading-snug">
                <span className="shrink-0">{lang === 'ar' ? '←' : '→'}</span>
                <BidiText label={{ text: resolveHubName(line.destination_key, lang), dir }} />
              </div>
            </div>
          </div>

          <div className="shrink-0 pt-0.5 text-xs font-bold text-[#041626] dark:text-[#EFF6FA] tabular-nums flex items-center gap-1 whitespace-nowrap">
            <span dir="ltr">{formatMad(line.price_mad)}</span>
            <span className="text-[11px] font-medium text-[#526D82] dark:text-[#85A3BC]">
              {t.explorer.currency}
            </span>
          </div>
        </div>

        {/* Row 2: Real-Time Schedule Status Pill + Category & Stops Badge */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {status ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold tabular-nums ${
                status.isEndingSoon
                  ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-300'
                  : status.isActive
                    ? 'bg-emerald-50 border-emerald-200 text-[#018A5B] dark:bg-emerald-950/60 dark:border-emerald-800/70 dark:text-[#34D399]'
                    : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#526D82] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#85A3BC]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  status.isEndingSoon
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : status.isActive
                      ? 'bg-[#01A069] dark:bg-[#34D399]'
                      : 'bg-[#94A3B8] dark:bg-[#64748B]'
                }`}
              />
              {status.isEndingSoon ? (
                status.minutesUntilEnd === 0 ? (
                  <span>{t.explorer.lastBusNow}</span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <span>{t.explorer.lastBusIn}</span>
                    <span dir="ltr">{status.minutesUntilEnd}</span>
                    <span>{t.explorer.minutesUnit}</span>
                  </span>
                )
              ) : status.isActive ? (
                <span className="inline-flex items-center gap-1">
                  <span>{t.explorer.serviceActive}</span>
                  <span>·</span>
                  <span>{t.explorer.frequencyPrefix}</span>
                  <span dir="ltr">{line.frequency_mins}</span>
                  <span>{t.explorer.minutesUnit}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <span>{t.explorer.serviceEnded}</span>
                  <span>·</span>
                  <span>{t.explorer.serviceStarts}</span>
                  <span dir="ltr">{status.firstDeparture}</span>
                </span>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC] tabular-nums">
              <span>{t.explorer.frequencyPrefix}</span>
              <span dir="ltr">{line.frequency_mins}</span>
              <span>{t.explorer.minutesUnit}</span>
            </span>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {liveCount > 0 && (
              <span
                data-testid={`line-live-badge-${line.id}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#018A5B] dark:bg-emerald-950/65 dark:border-emerald-700/70 dark:text-[#34D399] text-[10px] font-semibold tabular-nums whitespace-nowrap"
              >
                <span className="relative flex h-1.5 w-1.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#01A069] dark:bg-[#34D399] opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#01A069] dark:bg-[#34D399]" />
                </span>
                <span>{t.radar.liveBadge}</span>
                {liveCount > 1 && <span dir="ltr">{liveCount}</span>}
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[10px] font-medium text-[#4A657A] dark:text-[#85A3BC] tabular-nums shrink-0 whitespace-nowrap">
              <span>{categoryLabel}</span>
              <span>·</span>
              <span dir="ltr">{line.stops.length}</span>
              <span>{t.explorer.stopsCount}</span>
            </span>
          </div>
        </div>

        {/* Row 3: Intermediate Stops Preview */}
        {viaStops.length > 0 && (
          <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
            <span className="font-medium text-[#4A657A] dark:text-[#9BB7CA] me-1">
              {t.explorer.viaPrefix}
            </span>
            {viaStops.map((label, idx) => (
              <Fragment key={`${line.id}-via-${idx}`}>
                {idx > 0 && <span className="mx-1 text-[#85A3BC] dark:text-[#4A657A]">·</span>}
                <BidiText label={label} />
              </Fragment>
            ))}
          </div>
        )}
      </button>

      {/* Row 4: Action Bar (Mobile) / Compact Header Star (Desktop) */}
      {isDesktopCard ? (
        <button
          type="button"
          onClick={() => onToggleFavorite(line.id)}
          aria-pressed={isFavorite}
          aria-label={isFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria}
          title={isFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria}
          data-testid={`favorite-toggle-${line.id}`}
          className={`absolute top-2.5 end-2.5 p-1 rounded-md border transition-colors cursor-pointer ${
            isFavorite
              ? 'bg-amber-50 border-amber-200 text-amber-500 dark:bg-amber-950/50 dark:border-amber-800/70 dark:text-amber-400'
              : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#85A3BC] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#4A657A] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
          }`}
        >
          <Star
            className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`}
            strokeWidth={1.75}
          />
        </button>
      ) : (
        <div className="pt-2 mt-2 border-t border-[#EEF4F8] dark:border-[#132B42] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => (onViewLineOnMap ? onViewLineOnMap(line) : onSelectLine(line))}
              data-testid={`line-map-view-${line.id}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-[#0155A6]/50 dark:hover:border-[#34D399]/50 text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] transition-colors cursor-pointer touch-manipulation"
            >
              <MapIcon className="w-3 h-3 text-[#0155A6] dark:text-[#38BDF8] shrink-0" strokeWidth={1.75} />
              <span>{t.explorer.mapViewBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectLine(line)}
              data-testid={`line-timetable-${line.id}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-[#0155A6]/50 dark:hover:border-[#34D399]/50 text-[11px] font-medium text-[#041626] dark:text-[#EFF6FA] transition-colors cursor-pointer touch-manipulation"
            >
              <Clock className="w-3 h-3 text-[#01A069] dark:text-[#34D399] shrink-0" strokeWidth={1.75} />
              <span>{t.explorer.timetableBtn}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleFavorite(line.id)}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria}
            title={isFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria}
            data-testid={`favorite-toggle-${line.id}`}
            className={`shrink-0 p-1.5 rounded-md border transition-colors cursor-pointer touch-manipulation ${
              isFavorite
                ? 'bg-amber-50 border-amber-200 text-amber-500 dark:bg-amber-950/50 dark:border-amber-800/70 dark:text-amber-400'
                : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#85A3BC] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#4A657A] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      )}
    </article>
  );
}

export function LineExplorer({
  lang,
  lines,
  selectedLine,
  direction,
  favoriteIds,
  onToggleFavorite,
  onSelectLine,
  onViewLineOnMap,
  onChangeDirection,
  onFocusStop,
  onReportLine,
  onStartRideLine,
  autoFocusSearch = false,
  onAutoFocusHandled,
  showPageHeader = false,
  layoutVariant = 'mobile',
  weather = null,
  stopLandmarks,
  radarEnabled = false,
  liveSignalsByLine,
  onSubmitCheckin,
  onFocusLiveSignal,
}: LineExplorerProps) {
  const t = TRANSLATIONS[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [category, setCategory] = useState<LineCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [checkinBusy, setCheckinBusy] = useState<Exclude<LiveBusSignalType, 'live_ride'> | null>(
    null,
  );
  const [checkinFeedback, setCheckinFeedback] = useState<{
    lineId: string;
    status: CheckinResultStatus;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const checkinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (checkinTimerRef.current !== null) {
        window.clearTimeout(checkinTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedLine && autoFocusSearch) {
      searchInputRef.current?.focus();
      onAutoFocusHandled?.();
    }
  }, [selectedLine, autoFocusSearch, onAutoFocusHandled]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const counts = useMemo(() => {
    let urban = 0;
    let regional = 0;
    let favorites = 0;
    for (const l of lines) {
      if (l.category === 'urban') urban++;
      else regional++;
      if (favoriteSet.has(l.id)) favorites++;
    }
    return { all: lines.length, urban, regional, favorites };
  }, [lines, favoriteSet]);

  const filteredLines = useMemo(() => {
    const q = normalizeSearchText(query);
    return lines.filter((line) => {
      if (category === 'favorites') {
        if (!favoriteSet.has(line.id)) return false;
      } else if (category !== 'all' && line.category !== category) {
        return false;
      }
      if (!q) return true;

      if (
        normalizeSearchText(line.number).includes(q) ||
        normalizeSearchText(line.id).includes(q)
      ) {
        return true;
      }

      const originEn = normalizeSearchText(resolveHubName(line.origin_key, 'en'));
      const originAr = normalizeSearchText(resolveHubName(line.origin_key, 'ar'));
      const destEn = normalizeSearchText(resolveHubName(line.destination_key, 'en'));
      const destAr = normalizeSearchText(resolveHubName(line.destination_key, 'ar'));
      if (
        originEn.includes(q) ||
        originAr.includes(q) ||
        destEn.includes(q) ||
        destAr.includes(q)
      ) {
        return true;
      }

      return line.stops.some((stop) => {
        const sEn = normalizeSearchText(stop.name_en);
        const sAr = normalizeSearchText(stop.name_ar);
        const hEn = stop.hub_key ? normalizeSearchText(resolveHubName(stop.hub_key, 'en')) : '';
        const hAr = stop.hub_key ? normalizeSearchText(resolveHubName(stop.hub_key, 'ar')) : '';
        return sEn.includes(q) || sAr.includes(q) || hEn.includes(q) || hAr.includes(q);
      });
    });
  }, [lines, category, query, favoriteSet]);

  const { favoriteLines, regularLines } = useMemo(() => {
    const favs: BusLine[] = [];
    const regular: BusLine[] = [];
    for (const line of filteredLines) {
      if (favoriteSet.has(line.id)) {
        favs.push(line);
      } else {
        regular.push(line);
      }
    }
    return { favoriteLines: favs, regularLines: regular };
  }, [filteredLines, favoriteSet]);

  if (selectedLine) {
    const isSelectedFavorite = favoriteSet.has(selectedLine.id);
    const selectedLiveSignals = liveSignalsByLine?.get(selectedLine.number) ?? [];
    const freshestSignal = selectedLiveSignals[0] ?? null;
    const freshestAge = freshestSignal
      ? getSignalAgeMinutes(freshestSignal.updated_at, now.getTime())
      : 0;
    const freshestTypeLabel = freshestSignal
      ? freshestSignal.signal_type === 'live_ride'
        ? t.radar.typeLiveRider
        : freshestSignal.signal_type === 'passed'
          ? t.radar.typePassed
          : freshestSignal.signal_type === 'crowded'
            ? t.radar.typeCrowded
            : t.radar.typeDelayed
      : '';

    const activeCheckinFeedback =
      checkinFeedback && checkinFeedback.lineId === selectedLine.id
        ? checkinFeedback.status
        : null;

    const handleCheckin = async (signalType: Exclude<LiveBusSignalType, 'live_ride'>) => {
      if (!onSubmitCheckin || checkinBusy) return;
      const targetLineId = selectedLine.id;
      setCheckinBusy(signalType);
      const res = await onSubmitCheckin({
        line: selectedLine,
        direction,
        signalType,
      });
      setCheckinBusy(null);
      setCheckinFeedback({ lineId: targetLineId, status: res });
      if (checkinTimerRef.current !== null) {
        window.clearTimeout(checkinTimerRef.current);
      }
      checkinTimerRef.current = window.setTimeout(() => {
        setCheckinFeedback(null);
      }, 4000);
    };

    const serviceStatus = getLineServiceStatus(
      selectedLine.first_departure,
      selectedLine.last_departure,
      now,
    );
    const contextWarnings = getMoroccanContextWarnings({
      lineNumbers: [selectedLine.number],
      weather,
      now,
    });
    const sunSide = computeSunSideForGeometry(selectedLine.geometry.coordinates, {
      reverse: direction === 'inbound',
      weather,
      now,
    });
    const routeStats = getLineRouteStats(selectedLine);
    const orderedStops =
      direction === 'outbound' ? selectedLine.stops : [...selectedLine.stops].reverse();
    const startHubKey =
      direction === 'outbound' ? selectedLine.origin_key : selectedLine.destination_key;
    const endHubKey =
      direction === 'outbound' ? selectedLine.destination_key : selectedLine.origin_key;

    return (
      <div dir={dir} className="flex flex-col h-full bg-white dark:bg-[#081828]">
        {/* Detail Header */}
        <div className="p-3.5 border-b border-[#DCE6EE] dark:border-[#183550] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectLine(null)}
              data-testid="back-to-lines"
              className="inline-flex items-center gap-1.5 py-1.5 px-2 -ms-2 rounded-md text-xs font-medium text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] active:bg-[#EEF5F9] dark:active:bg-[#0D2236] transition-colors cursor-pointer touch-manipulation shrink-0 whitespace-nowrap"
            >
              {lang === 'ar' ? (
                <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              ) : (
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              )}
              <span>{t.explorer.backToAll}</span>
            </button>

            <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
              <ShareButton
                lang={lang}
                label={t.explorer.shareLine}
                testId="share-line-btn"
                iconOnlyOnMobile
                getSharePayload={() => ({
                  url: buildShareUrl({
                    lang,
                    mode: 'explorer',
                    selectedLine,
                    direction,
                    originPoint: null,
                    destinationPoint: null,
                    nearMePoint: null,
                    selectedItineraryIndex: 0,
                  }),
                  title: `${t.share.lineShareTitle} ${selectedLine.number}`,
                  text: `${t.share.lineShareText} ${selectedLine.number}: ${resolveHubName(startHubKey, lang)} - ${resolveHubName(endHubKey, lang)}`,
                })}
              />

              <button
                type="button"
                onClick={() => onReportLine(selectedLine)}
                data-testid="report-line-btn"
                title={t.explorer.reportError}
                aria-label={t.explorer.reportError}
                className="inline-flex items-center gap-1 p-1.5 md:px-2 md:py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] hover:border-amber-300 dark:hover:border-amber-700/60 text-[11px] font-medium text-[#4A657A] dark:text-[#85A3BC] hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Flag className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span className="hidden md:inline">{t.explorer.reportError}</span>
              </button>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <LineBadge number={selectedLine.number} color={selectedLine.color} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[#041626] dark:text-[#EFF6FA] leading-snug">
                <BidiText label={{ text: resolveHubName(startHubKey, lang), dir }} />
              </div>
              <div className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5 flex items-center gap-1">
                <span>{lang === 'ar' ? '←' : '→'}</span>
                <BidiText label={{ text: resolveHubName(endHubKey, lang), dir }} />
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                {serviceStatus && (
                  <span
                    data-testid="line-service-status"
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold tabular-nums ${
                      serviceStatus.isEndingSoon
                        ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-300'
                        : serviceStatus.isActive
                          ? 'bg-emerald-50 border-emerald-200 text-[#018A5B] dark:bg-emerald-950/60 dark:border-emerald-800/70 dark:text-[#34D399]'
                          : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#526D82] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#85A3BC]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        serviceStatus.isEndingSoon
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : serviceStatus.isActive
                            ? 'bg-[#01A069] dark:bg-[#34D399]'
                            : 'bg-[#94A3B8] dark:bg-[#64748B]'
                      }`}
                    />
                    {serviceStatus.isEndingSoon ? (
                      serviceStatus.minutesUntilEnd === 0 ? (
                        <span>{t.explorer.lastBusNow}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <span>{t.explorer.lastBusIn}</span>
                          <span dir="ltr">{serviceStatus.minutesUntilEnd}</span>
                          <span>{t.explorer.minutesUnit}</span>
                        </span>
                      )
                    ) : serviceStatus.isActive ? (
                      <span className="inline-flex items-center gap-1">
                        <span>{t.explorer.serviceActive}</span>
                        <span>·</span>
                        <span>{t.explorer.frequencyPrefix}</span>
                        <span dir="ltr">{selectedLine.frequency_mins}</span>
                        <span>{t.explorer.minutesUnit}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span>{t.explorer.serviceEnded}</span>
                        <span>·</span>
                        <span>{t.explorer.serviceStarts}</span>
                        <span dir="ltr">{serviceStatus.firstDeparture}</span>
                      </span>
                    )}
                  </span>
                )}

                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[#0155A6] dark:text-[#38BDF8] whitespace-nowrap">
                  {selectedLine.category === 'urban'
                    ? t.explorer.tabs.urban
                    : t.explorer.tabs.regional}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleFavorite(selectedLine.id)}
              aria-pressed={isSelectedFavorite}
              aria-label={
                isSelectedFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria
              }
              title={
                isSelectedFavorite ? t.explorer.removeFavoriteAria : t.explorer.addFavoriteAria
              }
              data-testid="toggle-favorite-line"
              className={`shrink-0 p-1.5 rounded-lg border transition-colors cursor-pointer ${
                isSelectedFavorite
                  ? 'bg-amber-50 border-amber-200 text-amber-500 dark:bg-amber-950/50 dark:border-amber-800/70 dark:text-amber-400'
                  : 'bg-[#F4F8FB] border-[#DCE6EE] text-[#85A3BC] hover:text-[#041626] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#6B8BA5] dark:hover:text-[#EFF6FA]'
              }`}
            >
              <Star
                className={`w-4 h-4 ${isSelectedFavorite ? 'fill-current' : ''}`}
                strokeWidth={1.75}
              />
            </button>
          </div>

          {/* Direction Switcher (Outbound / Inbound) */}
          <div className="flex items-center bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => onChangeDirection('outbound')}
              data-testid="direction-outbound"
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                direction === 'outbound'
                  ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                  : 'text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
              }`}
            >
              {t.explorer.outbound}
            </button>
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#85A3BC] dark:text-[#4A657A] mx-1 shrink-0" strokeWidth={1.75} />
            <button
              type="button"
              onClick={() => onChangeDirection('inbound')}
              data-testid="direction-inbound"
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                direction === 'inbound'
                  ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                  : 'text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
              }`}
            >
              {t.explorer.inbound}
            </button>
          </div>

          {/* Unified Hairline Metric Strip */}
          <div className="border border-[#DCE6EE] dark:border-[#183550] rounded-lg bg-[#F4F8FB] dark:bg-[#0D2236]/80 overflow-hidden">
            <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[#DCE6EE] dark:divide-[#183550]">
              <div className="px-2.5 py-2">
                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.explorer.hoursLabel}
                </div>
                <div
                  dir="ltr"
                  className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums mt-0.5 whitespace-nowrap"
                >
                  {`${selectedLine.first_departure} - ${selectedLine.last_departure}`}
                </div>
              </div>

              <div className="px-2.5 py-2">
                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.explorer.frequencyPrefix}
                </div>
                <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums mt-0.5 flex items-center gap-1 whitespace-nowrap">
                  <span dir="ltr">{selectedLine.frequency_mins}</span>
                  <span>{t.explorer.minutesUnit}</span>
                </div>
              </div>

              <div className="px-2.5 py-2">
                <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.explorer.fareLabel}
                </div>
                <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums mt-0.5 flex items-center gap-1 whitespace-nowrap">
                  <span dir="ltr">{formatMad(selectedLine.price_mad)}</span>
                  <span>{t.explorer.currency}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x rtl:divide-x-reverse divide-[#DCE6EE] dark:divide-[#183550] border-t border-[#DCE6EE] dark:border-[#183550]">
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.explorer.routeDistanceLabel}
                </span>
                <span
                  data-testid="line-distance-km"
                  className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] tabular-nums inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <span dir="ltr">{formatDistanceKm(routeStats.distanceMeters)}</span>
                  <span className="text-[10px] font-normal text-[#526D82] dark:text-[#85A3BC]">
                    {t.explorer.kmUnit}
                  </span>
                </span>
              </div>

              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate">
                  {t.explorer.routeDurationLabel}
                </span>
                <span
                  data-testid="line-duration-mins"
                  className="text-xs font-semibold text-[#0155A6] dark:text-[#34D399] tabular-nums inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <span dir="ltr">~{routeStats.estimatedMinutes}</span>
                  <span className="text-[10px] font-normal text-[#526D82] dark:text-[#85A3BC]">
                    {t.explorer.minutesUnit}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <p className="text-[10px] leading-tight text-[#526D82] dark:text-[#85A3BC]">
            {t.explorer.estimatedDisclaimer}
          </p>

          <ContextNoticeStrip lang={lang} warnings={contextWarnings} compact />

          {sunSide && (
            <div
              data-testid="line-sun-side-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/85 dark:bg-emerald-950/45 text-[11px] font-semibold text-[#016E48] dark:text-[#34D399]"
            >
              <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" strokeWidth={1.75} />
              <span>
                {sunSide.recommendedSide === 'left'
                  ? t.sunSide.sitLeft
                  : t.sunSide.sitRight}
              </span>
            </div>
          )}

          {freshestSignal && (
            <div
              data-testid="line-live-radar-banner"
              className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/85 dark:bg-emerald-950/45 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#016E48] dark:text-[#34D399]">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#01A069] dark:bg-[#34D399] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#01A069] dark:bg-[#34D399]" />
                  </span>
                  <span className="truncate">{freshestTypeLabel}</span>
                  <span className="opacity-60">·</span>
                  <span className="tabular-nums shrink-0 inline-flex items-center gap-0.5">
                    {freshestAge === 0 ? (
                      <span>{t.radar.justNow}</span>
                    ) : (
                      <>
                        <span dir="ltr">{freshestAge}</span>
                        <span>{t.radar.minsAgoSuffix}</span>
                      </>
                    )}
                  </span>
                </div>
                {freshestSignal.stop_name && (
                  <div className="text-[10px] text-[#4A657A] dark:text-[#9AB5CA] truncate">
                    {freshestSignal.stop_name}
                  </div>
                )}
              </div>
              {onFocusLiveSignal && (
                <button
                  type="button"
                  onClick={() => onFocusLiveSignal(freshestSignal)}
                  data-testid="focus-live-signal-btn"
                  className="shrink-0 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#0D2236] text-[10px] font-semibold text-[#016E48] dark:text-[#34D399] cursor-pointer"
                >
                  {t.radar.viewOnMap}
                </button>
              )}
            </div>
          )}

          {radarEnabled && onSubmitCheckin && (
            <div
              data-testid="line-radar-checkin-bar"
              className="rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]/80 px-2.5 py-2 space-y-1.5"
            >
              <div className="text-[10px] font-semibold text-[#4A657A] dark:text-[#9AB5CA]">
                {t.radar.checkinTitle}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { type: 'passed', label: t.radar.btnPassed },
                    { type: 'crowded', label: t.radar.btnCrowded },
                    { type: 'delayed', label: t.radar.btnDelayed },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.type}
                    type="button"
                    disabled={checkinBusy !== null}
                    onClick={() => void handleCheckin(btn.type)}
                    data-testid={`radar-checkin-${btn.type}`}
                    className="py-1.5 px-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] hover:border-[#01A069] dark:hover:border-[#34D399] text-[10px] font-semibold text-[#041626] dark:text-[#EFF6FA] disabled:opacity-60 transition-colors cursor-pointer truncate"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
              {activeCheckinFeedback && (
                <div
                  data-testid="radar-checkin-feedback"
                  className={`text-[10px] font-medium ${
                    activeCheckinFeedback === 'sent'
                      ? 'text-[#018A5B] dark:text-[#34D399]'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {activeCheckinFeedback === 'sent'
                    ? t.radar.feedbackSent
                    : activeCheckinFeedback === 'cooldown'
                      ? t.radar.feedbackCooldown
                      : activeCheckinFeedback === 'unconfigured'
                        ? t.radar.feedbackUnconfigured
                        : t.radar.feedbackError}
                </div>
              )}
            </div>
          )}

          {(onViewLineOnMap || orderedStops.length >= 2) && (
            <div
              className={
                onViewLineOnMap && orderedStops.length >= 2
                  ? 'grid grid-cols-2 gap-2'
                  : 'flex'
              }
            >
              {onViewLineOnMap && (
                <button
                  type="button"
                  onClick={() => onViewLineOnMap(selectedLine)}
                  data-testid="detail-map-view-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold transition-colors cursor-pointer touch-manipulation whitespace-nowrap"
                >
                  <MapIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{t.explorer.viewOnMapBtn}</span>
                </button>
              )}
              {orderedStops.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onStartRideLine(selectedLine, direction)}
                  data-testid="start-ride-line-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#EEF5F9] dark:bg-[#0D2236] hover:bg-[#E1EEF6] dark:hover:bg-[#132E47] text-[#0155A6] dark:text-[#38BDF8] text-xs font-semibold transition-colors cursor-pointer touch-manipulation whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{t.ride.onThisBusBtn}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Vertical Stop Timeline */}
        <div
          key={`stop-timeline-${selectedLine.id}-${direction}`}
          className="flex-1 min-h-0 overflow-y-auto transit-scroll p-3.5"
        >
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA]">
              {t.explorer.stopTimelineTitle}
            </h3>
            <span className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums flex items-center gap-1">
              <span dir="ltr">{orderedStops.length}</span>
              <span>{t.explorer.stopsCount}</span>
            </span>
          </div>

          <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] mb-3">{t.explorer.zoomHint}</p>

          <div className="relative ps-5 space-y-0.5">
            <div
              className="absolute top-3 bottom-3 start-[9px] w-0.5 rounded-full opacity-45"
              style={{ backgroundColor: selectedLine.color }}
            />

            {orderedStops.map((stop, idx) => {
              const isTerminal = idx === 0 || idx === orderedStops.length - 1;
              const label = resolveStopLabel(stop, lang);
              const landmark = resolveStopLandmark(stopLandmarks, stop.id, lang);
              const seqNumber = idx + 1;

              return (
                <button
                  key={`${stop.id}-${direction}`}
                  type="button"
                  onClick={() => onFocusStop(stop)}
                  className="group relative w-full flex items-center justify-between gap-2 text-start py-2 px-2 rounded-md hover:bg-[#F2F7FA] dark:hover:bg-[#0D2236] active:bg-[#E6EFF5] dark:active:bg-[#132E47] transition-colors cursor-pointer touch-manipulation"
                >
                  <span
                    className={`absolute -start-[17px] rounded-full border-2 transition-transform group-hover:scale-125 ${
                      isTerminal ? 'w-3.5 h-3.5 -start-[18px]' : 'w-2.5 h-2.5 -start-[16px]'
                    }`}
                    style={{
                      backgroundColor: isTerminal ? selectedLine.color : 'var(--popup-bg)',
                      borderColor: selectedLine.color,
                    }}
                  />

                  <div className="min-w-0 flex-1 flex items-start gap-2">
                    <span
                      dir="ltr"
                      className="text-[11px] font-mono tabular-nums text-[#7C97AE] dark:text-[#6B8BA5] w-5 shrink-0 pt-0.5"
                    >
                      {seqNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <BidiText
                        label={label}
                        className={`block text-xs truncate ${
                          isTerminal
                            ? 'font-semibold text-[#041626] dark:text-[#EFF6FA]'
                            : 'font-normal text-[#2D475D] dark:text-[#C8DBE8]'
                        }`}
                      />
                      {landmark && (
                        <div className="text-[10px] text-[#526D82] dark:text-[#85A3BC] truncate mt-0.5">
                          <span className="me-1">{t.explorer.nearLandmarkPrefix}</span>
                          <BidiText label={landmark.label} />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {stop.hub_key && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#38BDF8]">
                        {t.explorer.hubStopBadge}
                      </span>
                    )}
                    <MapPin
                      className="w-3.5 h-3.5 text-[#526D82] dark:text-[#85A3BC] opacity-0 group-hover:opacity-100 transition-opacity"
                      strokeWidth={1.75}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir={dir} className="flex flex-col h-full bg-[#F4F8FB] dark:bg-[#05101C]">
      {/* Search & Filter Header */}
      <div className="shrink-0 bg-white dark:bg-[#081828] p-3.5 border-b border-[#DCE6EE] dark:border-[#183550] space-y-2.5">
        {showPageHeader && (
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA] truncate">
              {t.explorer.pageTitle}
            </h1>
            <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-[#EEF5F9] dark:bg-[#0D2236] border-[#DCE6EE] dark:border-[#183550] text-[#0155A6] dark:text-[#34D399] tabular-nums inline-flex items-center gap-1">
              <span dir="ltr">{lines.length}</span>
              <span>{t.app.linesCountUnit}</span>
            </span>
          </div>
        )}

        <div className="relative">
          <Search
            className="w-4 h-4 text-[#7C97AE] dark:text-[#6B8BA5] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.explorer.searchPlaceholder}
            data-testid="line-search-input"
            className="w-full bg-[#F4F8FB] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] focus:border-[#0155A6] dark:focus:border-[#34D399] focus:outline-none rounded-lg ps-9 pe-8 py-2 text-xs text-[#041626] dark:text-[#EFF6FA] placeholder-[#7C97AE] dark:placeholder-[#6B8BA5] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t.explorer.clearSearch}
              className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[#526D82] hover:text-[#041626] dark:hover:text-[#EFF6FA] p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              { key: 'all', label: t.explorer.tabs.all, count: counts.all },
              { key: 'urban', label: t.explorer.tabs.urban, count: counts.urban },
              { key: 'regional', label: t.explorer.tabs.regional, count: counts.regional },
              { key: 'favorites', label: t.explorer.tabs.favorites, count: counts.favorites },
            ] as const
          ).map((tab) => {
            const active = category === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                data-testid={`tab-${tab.key}`}
                className={`shrink-0 inline-flex items-center gap-1 py-1 px-2 rounded-full border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0155A6] border-[#0155A6] text-white dark:bg-[#01A069] dark:border-[#01A069]'
                    : 'bg-[#F4F8FB] dark:bg-[#0D2236] border-[#DCE6EE] dark:border-[#183550] text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
                }`}
              >
                {tab.key === 'favorites' && (
                  <Star
                    className={`w-3 h-3 shrink-0 ${
                      active ? 'fill-current' : 'text-amber-500 dark:text-amber-400'
                    }`}
                    strokeWidth={1.75}
                  />
                )}
                <span>{tab.label}</span>
                <span
                  dir="ltr"
                  className={`tabular-nums text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                    active
                      ? 'bg-white/20 text-white font-semibold'
                      : 'bg-white dark:bg-[#081828] text-[#526D82] dark:text-[#85A3BC]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-Data Line Cards List */}
      <div
        key="all-lines-list"
        className="flex-1 min-h-0 overflow-y-auto transit-scroll p-3 space-y-2.5"
      >
        {filteredLines.length === 0 ? (
          <div className="text-center py-10 px-4 space-y-2">
            <p className="text-xs text-[#526D82] dark:text-[#85A3BC]">
              {category === 'favorites' && !query ? t.explorer.noFavorites : t.explorer.noResults}
            </p>
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-medium text-[#0155A6] dark:text-[#34D399] hover:underline cursor-pointer"
              >
                {t.explorer.clearSearch}
              </button>
            )}
          </div>
        ) : category === 'favorites' ? (
          filteredLines.map((line) => (
            <LineListCard
              key={line.id}
              line={line}
              lang={lang}
              now={now}
              isFavorite
              layoutVariant={layoutVariant}
              liveCount={liveSignalsByLine?.get(line.number)?.length ?? 0}
              onSelectLine={onSelectLine}
              onViewLineOnMap={onViewLineOnMap}
              onToggleFavorite={onToggleFavorite}
            />
          ))
        ) : (
          <>
            {favoriteLines.length > 0 && (
              <>
                <div
                  data-testid="favorites-section-header"
                  className="px-1 pt-0.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Star className="w-3 h-3 fill-current shrink-0" strokeWidth={1.75} />
                    <span>{t.explorer.favoritesSection}</span>
                  </span>
                  <span dir="ltr" className="tabular-nums">
                    {favoriteLines.length}
                  </span>
                </div>
                {favoriteLines.map((line) => (
                  <LineListCard
                    key={line.id}
                    line={line}
                    lang={lang}
                    now={now}
                    isFavorite
                    layoutVariant={layoutVariant}
                    liveCount={liveSignalsByLine?.get(line.number)?.length ?? 0}
                    onSelectLine={onSelectLine}
                    onViewLineOnMap={onViewLineOnMap}
                    onToggleFavorite={onToggleFavorite}
                  />
                ))}
                {regularLines.length > 0 && (
                  <div className="px-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
                    {t.explorer.allLinesSection}
                  </div>
                )}
              </>
            )}

            {regularLines.map((line) => (
              <LineListCard
                key={line.id}
                line={line}
                lang={lang}
                now={now}
                isFavorite={false}
                layoutVariant={layoutVariant}
                liveCount={liveSignalsByLine?.get(line.number)?.length ?? 0}
                onSelectLine={onSelectLine}
                onViewLineOnMap={onViewLineOnMap}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
