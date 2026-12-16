import { createHash } from 'node:crypto';

interface VercelReq {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const ALLOWED_EVENTS = new Set([
  'pageview',
  'line_view',
  'trip_plan',
  'near_me',
  'ride_start',
]);

const BOT_UA_RE =
  /bot|crawler|spider|crawling|headless|lighthouse|pingdom|uptime|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot/i;

const MOBILE_UA_RE = /android|iphone|ipad|ipod|mobile|opera mini|iemobile|wpdesktop/i;

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const val = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(val)) return val[0] ?? '';
  return typeof val === 'string' ? val : '';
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

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }

  const ua = readHeader(req.headers, 'user-agent');
  if (ua && BOT_UA_RE.test(ua)) {
    res.status(200).json({ ok: true, skipped: 'bot' });
    return;
  }

  const body = parseJsonBody(req.body);
  if (!body) {
    res.status(400).json({ ok: false, error: 'invalid_body' });
    return;
  }

  const eventType = sanitizeText(body.event_type, 32);
  if (!eventType || !ALLOWED_EVENTS.has(eventType)) {
    res.status(400).json({ ok: false, error: 'invalid_event_type' });
    return;
  }

  const path = sanitizeText(body.path, 256) ?? '/';
  if (path.startsWith('/admin')) {
    res.status(200).json({ ok: true, skipped: 'admin_path' });
    return;
  }

  const supabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    res.status(200).json({ ok: false, configured: false });
    return;
  }

  const rawLang = sanitizeText(body.lang, 8);
  const lang = rawLang === 'ar' || rawLang === 'en' ? rawLang : null;
  const lineNumber = sanitizeText(body.line_number, 24);
  const referrer = sanitizeText(body.referrer, 256);
  const device = MOBILE_UA_RE.test(ua) ? 'mobile' : 'desktop';

  const forwardedFor = readHeader(req.headers, 'x-forwarded-for');
  const ip =
    forwardedFor.split(',')[0]?.trim() ||
    readHeader(req.headers, 'x-real-ip') ||
    'unknown';
  const utcDay = new Date().toISOString().slice(0, 10);
  const visitorHash = createHash('sha256')
    .update(`${ip}|${ua}|${utcDay}`)
    .digest('hex')
    .slice(0, 32);

  try {
    const insertRes = await fetch(`${supabaseUrl}/rest/v1/analytics_events`, {
      method: 'POST',
      headers: {
        ...buildSupabaseHeaders(serviceRoleKey),
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        event_type: eventType,
        visitor_hash: visitorHash,
        path,
        lang,
        device,
        line_number: lineNumber,
        referrer,
      }),
    });

    if (!insertRes.ok) {
      res.status(502).json({ ok: false, error: 'supabase_insert_failed' });
      return;
    }

    res.status(200).json({ ok: true });
  } catch {
    res.status(502).json({ ok: false, error: 'network_error' });
  }
}
