import { createHash } from 'node:crypto';

interface VercelReq {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface RawSignalRow {
  session_key: string;
  line_number: string;
  direction: 'outbound' | 'inbound';
  signal_type: 'live_ride' | 'passed' | 'crowded' | 'delayed';
  lat: number;
  lng: number;
  stop_name: string | null;
  updated_at: string;
}

const ACTIVE_WINDOW_MS = 12 * 60 * 1000;
const CLEANUP_WINDOW_MS = 60 * 60 * 1000;

// Tetouan & regional corridor safety bounding box
const MIN_LAT = 35.2;
const MAX_LAT = 35.92;
const MIN_LNG = -5.68;
const MAX_LNG = -4.98;

const SESSION_KEY_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const ALLOWED_DIRECTIONS = new Set(['outbound', 'inbound']);
const ALLOWED_SIGNAL_TYPES = new Set(['live_ride', 'passed', 'crowded', 'delayed']);
const BOT_UA_RE =
  /bot|crawler|spider|crawling|headless|lighthouse|pingdom|uptime|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot/i;

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const val = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(val)) return val[0] ?? '';
  return typeof val === 'string' ? val : '';
}

function readQueryParam(query: VercelReq['query'], key: string): string | null {
  const raw = query?.[key];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

function parseJsonBody(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function normalizeSupabaseUrl(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
}

function buildSupabaseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: key };
  // Legacy JWT service_role keys start with "eyJ"; new "sb_secret_..." keys must NOT be sent as Bearer tokens.
  if (key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function hashSessionKey(sessionKey: string): string {
  return createHash('sha256').update(sessionKey).digest('hex').slice(0, 12);
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MIN_LAT &&
    lat <= MAX_LAT &&
    lng >= MIN_LNG &&
    lng <= MAX_LNG
  );
}

async function deleteBySessionKey(
  supabaseUrl: string,
  serviceRoleKey: string,
  sessionKey: string,
): Promise<boolean> {
  const delRes = await fetch(
    `${supabaseUrl}/rest/v1/bus_live_signals?session_key=eq.${encodeURIComponent(sessionKey)}`,
    {
      method: 'DELETE',
      headers: {
        ...buildSupabaseHeaders(serviceRoleKey),
        Prefer: 'return=minimal',
      },
    },
  );
  return delRes.ok;
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  const supabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (req.method === 'GET') {
    if (!supabaseUrl || !serviceRoleKey) {
      res.status(200).json({ ok: true, configured: false, signals: [] });
      return;
    }

    const cutoffIso = new Date(Date.now() - ACTIVE_WINDOW_MS).toISOString();
    const lineFilter = readQueryParam(req.query, 'line');
    let queryUrl = `${supabaseUrl}/rest/v1/bus_live_signals?select=session_key,line_number,direction,signal_type,lat,lng,stop_name,updated_at&updated_at=gte.${encodeURIComponent(cutoffIso)}&order=updated_at.desc&limit=80`;
    if (lineFilter && lineFilter.length <= 16) {
      queryUrl += `&line_number=eq.${encodeURIComponent(lineFilter)}`;
    }

    try {
      const fetchRes = await fetch(queryUrl, {
        headers: buildSupabaseHeaders(serviceRoleKey),
      });
      if (!fetchRes.ok) {
        res.status(502).json({ ok: false, error: 'supabase_fetch_failed', signals: [] });
        return;
      }

      const rows = (await fetchRes.json()) as RawSignalRow[];
      const signals = Array.isArray(rows)
        ? rows.map((row) => ({
            id: hashSessionKey(row.session_key),
            line_number: row.line_number,
            direction: row.direction,
            signal_type: row.signal_type,
            lat: row.lat,
            lng: row.lng,
            stop_name: row.stop_name ?? null,
            updated_at: row.updated_at,
          }))
        : [];

      res.status(200).json({ ok: true, configured: true, signals });
    } catch {
      res.status(502).json({ ok: false, error: 'network_error', signals: [] });
    }
    return;
  }

  const ua = readHeader(req.headers, 'user-agent');
  if (ua && BOT_UA_RE.test(ua)) {
    res.status(200).json({ ok: true, skipped: 'bot' });
    return;
  }

  if (req.method === 'DELETE') {
    if (!supabaseUrl || !serviceRoleKey) {
      res.status(200).json({ ok: false, configured: false });
      return;
    }

    const body = parseJsonBody(req.body);
    const sessionKey =
      sanitizeText(body?.session_key, 64) ?? readQueryParam(req.query, 'session_key');
    if (!sessionKey || !SESSION_KEY_RE.test(sessionKey)) {
      res.status(400).json({ ok: false, error: 'invalid_session_key' });
      return;
    }

    try {
      const ok = await deleteBySessionKey(supabaseUrl, serviceRoleKey, sessionKey);
      if (!ok) {
        res.status(502).json({ ok: false, error: 'supabase_delete_failed' });
        return;
      }
      res.status(200).json({ ok: true });
    } catch {
      res.status(502).json({ ok: false, error: 'network_error' });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }

  if (!supabaseUrl || !serviceRoleKey) {
    res.status(200).json({ ok: false, configured: false });
    return;
  }

  const body = parseJsonBody(req.body);
  if (!body) {
    res.status(400).json({ ok: false, error: 'invalid_body' });
    return;
  }

  const sessionKey = sanitizeText(body.session_key, 64);
  if (!sessionKey || !SESSION_KEY_RE.test(sessionKey)) {
    res.status(400).json({ ok: false, error: 'invalid_session_key' });
    return;
  }

  // Keepalive stop shortcut (reliable on tab close / pagehide)
  if (body.action === 'stop') {
    try {
      await deleteBySessionKey(supabaseUrl, serviceRoleKey, sessionKey);
      res.status(200).json({ ok: true });
    } catch {
      res.status(502).json({ ok: false, error: 'network_error' });
    }
    return;
  }

  const lineNumber = sanitizeText(body.line_number, 16);
  const direction = sanitizeText(body.direction, 16);
  const signalType = sanitizeText(body.signal_type, 24);
  const stopName = sanitizeText(body.stop_name, 80);

  if (!lineNumber) {
    res.status(400).json({ ok: false, error: 'invalid_line_number' });
    return;
  }
  if (!direction || !ALLOWED_DIRECTIONS.has(direction)) {
    res.status(400).json({ ok: false, error: 'invalid_direction' });
    return;
  }
  if (!signalType || !ALLOWED_SIGNAL_TYPES.has(signalType)) {
    res.status(400).json({ ok: false, error: 'invalid_signal_type' });
    return;
  }
  if (!isValidCoord(body.lat, body.lng)) {
    res.status(400).json({ ok: false, error: 'invalid_coordinates' });
    return;
  }

  try {
    const upsertRes = await fetch(
      `${supabaseUrl}/rest/v1/bus_live_signals?on_conflict=session_key`,
      {
        method: 'POST',
        headers: {
          ...buildSupabaseHeaders(serviceRoleKey),
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          session_key: sessionKey,
          line_number: lineNumber,
          direction,
          signal_type: signalType,
          lat: body.lat,
          lng: body.lng,
          stop_name: stopName,
          updated_at: new Date().toISOString(),
        }),
      },
    );

    if (!upsertRes.ok) {
      res.status(502).json({ ok: false, error: 'supabase_upsert_failed' });
      return;
    }

    // Opportunistically prune rows older than 60 minutes (25% of writes)
    if (Math.random() < 0.25) {
      const cleanupIso = new Date(Date.now() - CLEANUP_WINDOW_MS).toISOString();
      void fetch(
        `${supabaseUrl}/rest/v1/bus_live_signals?updated_at=lt.${encodeURIComponent(cleanupIso)}`,
        {
          method: 'DELETE',
          headers: {
            ...buildSupabaseHeaders(serviceRoleKey),
            Prefer: 'return=minimal',
          },
        },
      ).catch(() => {});
    }

    res.status(200).json({ ok: true });
  } catch {
    res.status(502).json({ ok: false, error: 'network_error' });
  }
}
