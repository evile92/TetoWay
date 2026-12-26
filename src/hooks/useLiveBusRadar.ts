import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BusLine, BusStop, DirectionMode, LiveBusSignal, LiveBusSignalType } from '../types/transit';
import {
  fetchLiveBusSignals,
  generateRadarSessionKey,
  publishLiveBusSignal,
} from '../utils/liveBusRadar';
import { haversineMeters } from '../utils/transitGeo';

const POLL_INTERVAL_MS = 25_000;
const CHECKIN_COOLDOWN_MS = 60_000;
const MAX_GPS_MATCH_METERS = 800;

export type CheckinResultStatus = 'sent' | 'cooldown' | 'unconfigured' | 'error';

export interface SubmitCheckinArgs {
  line: BusLine;
  direction: DirectionMode;
  signalType: Exclude<LiveBusSignalType, 'live_ride'>;
  fallbackStop?: BusStop;
}

export interface UseLiveBusRadarResult {
  signals: LiveBusSignal[];
  signalsByLine: Map<string, LiveBusSignal[]>;
  configured: boolean;
  refreshNow: () => void;
  submitCheckin: (args: SubmitCheckinArgs) => Promise<CheckinResultStatus>;
  getCooldownRemainingSec: (lineNumber: string) => number;
}

function tryQuickGpsFix(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 30_000 },
    );
  });
}

/** Poll community live bus signals while visible & online, and submit rate-limited stop check-ins. */
export function useLiveBusRadar({
  enabled,
  isOnline,
}: {
  enabled: boolean;
  isOnline: boolean;
}): UseLiveBusRadarResult {
  const [signals, setSignals] = useState<LiveBusSignal[]>([]);
  const [configured, setConfigured] = useState(true);
  const [cooldownUntilByLine, setCooldownUntilByLine] = useState<Record<string, number>>({});
  const abortRef = useRef<AbortController | null>(null);

  const performFetch = useCallback(async () => {
    if (!enabled || !isOnline) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const result = await fetchLiveBusSignals(undefined, controller.signal);
    if (controller.signal.aborted) return;
    setConfigured(result.configured);
    setSignals(result.signals);
  }, [enabled, isOnline]);

  useEffect(() => {
    if (!enabled || !isOnline) {
      return;
    }

    let cancelled = false;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      void fetchLiveBusSignals(undefined, controller.signal).then((result) => {
        if (cancelled || controller.signal.aborted) return;
        setConfigured(result.configured);
        setSignals(result.signals);
      });
    };

    poll();
    const intervalId = window.setInterval(poll, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        poll();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      abortRef.current?.abort();
    };
  }, [enabled, isOnline]);

  const activeSignals = useMemo(
    () => (enabled && isOnline ? signals : []),
    [enabled, isOnline, signals],
  );

  const signalsByLine = useMemo(() => {
    const map = new Map<string, LiveBusSignal[]>();
    for (const sig of activeSignals) {
      let list = map.get(sig.line_number);
      if (!list) {
        list = [];
        map.set(sig.line_number, list);
      }
      list.push(sig);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    }
    return map;
  }, [activeSignals]);

  const getCooldownRemainingSec = useCallback(
    (lineNumber: string) => {
      const until = cooldownUntilByLine[lineNumber] ?? 0;
      return Math.max(0, Math.ceil((until - Date.now()) / 1000));
    },
    [cooldownUntilByLine],
  );

  const submitCheckin = useCallback(
    async ({
      line,
      direction,
      signalType,
      fallbackStop,
    }: SubmitCheckinArgs): Promise<CheckinResultStatus> => {
      if (!enabled) return 'error';
      const now = Date.now();
      if ((cooldownUntilByLine[line.number] ?? 0) > now) {
        return 'cooldown';
      }

      const midpointStop =
        fallbackStop ??
        line.stops[Math.floor(line.stops.length / 2)] ??
        line.stops[0];
      if (!midpointStop) return 'error';

      let targetLat = midpointStop.lat;
      let targetLng = midpointStop.lng;
      let stopName: string | null = midpointStop.name_en || midpointStop.name_ar || null;

      const gps = await tryQuickGpsFix();
      if (gps) {
        let closestStop: BusStop | null = null;
        let closestDist = Infinity;
        for (const stop of line.stops) {
          const d = haversineMeters(gps.lng, gps.lat, stop.lng, stop.lat);
          if (d < closestDist) {
            closestDist = d;
            closestStop = stop;
          }
        }
        if (closestStop && closestDist <= MAX_GPS_MATCH_METERS) {
          targetLat = gps.lat;
          targetLng = gps.lng;
          stopName = closestStop.name_en || closestStop.name_ar || null;
        }
      }

      const status = await publishLiveBusSignal({
        session_key: generateRadarSessionKey('chk'),
        line_number: line.number,
        direction,
        signal_type: signalType,
        lat: targetLat,
        lng: targetLng,
        stop_name: stopName,
      });

      if (status === 'sent') {
        setCooldownUntilByLine((prev) => ({
          ...prev,
          [line.number]: Date.now() + CHECKIN_COOLDOWN_MS,
        }));
        void performFetch();
      }
      return status;
    },
    [enabled, cooldownUntilByLine, performFetch],
  );

  return {
    signals: activeSignals,
    signalsByLine,
    configured,
    refreshNow: () => void performFetch(),
    submitCheckin,
    getCooldownRemainingSec,
  };
}
