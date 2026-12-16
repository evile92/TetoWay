import type { Lang } from '../types/transit';
import { hasEditorAccessParam } from './deepLink';

export type AnalyticsEventType =
  | 'pageview'
  | 'line_view'
  | 'trip_plan'
  | 'near_me'
  | 'ride_start';

export interface AnalyticsTrackPayload {
  event_type: AnalyticsEventType;
  lang?: Lang;
  line_number?: string;
  path?: string;
}

const SESSION_PAGEVIEW_KEY = 'tetoway-tracked-pageview';
const SESSION_LINE_PREFIX = 'tetoway-tracked-line-';

function shouldSkipTracking(): boolean {
  if (typeof window === 'undefined') return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (window.location.pathname.startsWith('/admin')) return true;
  if (hasEditorAccessParam(window.location.search)) return true;
  return false;
}

function readExternalReferrer(): string | null {
  try {
    const raw = document.referrer;
    if (!raw) return null;
    const refUrl = new URL(raw);
    if (refUrl.origin === window.location.origin) return null;
    return refUrl.hostname.slice(0, 120);
  } catch {
    return null;
  }
}

function markSessionOnce(storageKey: string): boolean {
  try {
    if (window.sessionStorage.getItem(storageKey) === '1') {
      return false;
    }
    window.sessionStorage.setItem(storageKey, '1');
    return true;
  } catch {
    return true;
  }
}

/** Send lightweight anonymous usage telemetry to Vercel -> Supabase without blocking UI. */
export function trackEvent(payload: AnalyticsTrackPayload): void {
  if (shouldSkipTracking()) return;

  if (payload.event_type === 'pageview') {
    if (!markSessionOnce(SESSION_PAGEVIEW_KEY)) return;
  } else if (payload.event_type === 'line_view' && payload.line_number) {
    if (!markSessionOnce(`${SESSION_LINE_PREFIX}${payload.line_number}`)) return;
  }

  const body = JSON.stringify({
    event_type: payload.event_type,
    path: payload.path ?? window.location.pathname,
    lang: payload.lang ?? null,
    line_number: payload.line_number ?? null,
    referrer: payload.event_type === 'pageview' ? readExternalReferrer() : null,
  });

  try {
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Never surface analytics failures to users
    });
  } catch {
    // Ignore synchronous fetch restrictions
  }
}
