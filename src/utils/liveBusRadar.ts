import type { DirectionMode, LiveBusSignal, LiveBusSignalType } from '../types/transit';

const LIVE_BUS_ENDPOINT = '/api/live-bus';

export interface LiveBusFetchResult {
  configured: boolean;
  signals: LiveBusSignal[];
}

export interface PublishLiveBusPayload {
  session_key: string;
  line_number: string;
  direction: DirectionMode;
  signal_type: LiveBusSignalType;
  lat: number;
  lng: number;
  stop_name?: string | null;
}

/** Generate a random anonymous session key compatible with server validation (`/^[a-zA-Z0-9_-]{8,64}$/`). */
export function generateRadarSessionKey(prefix = 'rid'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  return `${prefix}_${randomPart}`.slice(0, 48);
}

/** Fetch active community bus signals (returns empty cleanly on offline or local Vite dev without `/api`). */
export async function fetchLiveBusSignals(
  lineNumber?: string,
  signal?: AbortSignal,
): Promise<LiveBusFetchResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { configured: false, signals: [] };
  }

  try {
    const url = lineNumber
      ? `${LIVE_BUS_ENDPOINT}?line=${encodeURIComponent(lineNumber)}`
      : LIVE_BUS_ENDPOINT;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!res.ok) {
      return { configured: false, signals: [] };
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { configured: false, signals: [] };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      configured?: boolean;
      signals?: LiveBusSignal[];
    };
    if (!data.ok || !Array.isArray(data.signals)) {
      return { configured: Boolean(data.configured), signals: [] };
    }
    return {
      configured: data.configured !== false,
      signals: data.signals,
    };
  } catch {
    return { configured: false, signals: [] };
  }
}

/** Publish or update an anonymous live bus location / stop check-in signal. */
export async function publishLiveBusSignal(
  payload: PublishLiveBusPayload,
): Promise<'sent' | 'unconfigured' | 'error'> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'error';
  }
  try {
    const res = await fetch(LIVE_BUS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return 'error';
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return 'unconfigured';
    const data = (await res.json()) as { ok?: boolean; configured?: boolean };
    if (data.configured === false) return 'unconfigured';
    return data.ok ? 'sent' : 'error';
  } catch {
    return 'error';
  }
}

/** Immediately remove a rider's anonymous live bus signal (safe during pagehide / tab close). */
export function clearLiveBusSignal(sessionKey: string): void {
  if (!sessionKey) return;
  try {
    void fetch(LIVE_BUS_ENDPOINT, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop', session_key: sessionKey }),
    }).catch(() => {});
  } catch {
    // Ignore unload network errors
  }
}

/** Compute whole minutes elapsed since a signal's `updated_at` ISO timestamp. */
export function getSignalAgeMinutes(updatedAtIso: string, nowMs: number = Date.now()): number {
  const ts = Date.parse(updatedAtIso);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 60_000));
}
