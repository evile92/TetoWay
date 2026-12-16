interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface AnalyticsEventRow {
  created_at: string;
  event_type: 'pageview' | 'line_view' | 'trip_plan' | 'near_me' | 'ride_start';
  visitor_hash: string;
  lang: 'ar' | 'en' | null;
  device: 'mobile' | 'desktop' | null;
  line_number: string | null;
}

type StatsRange = '7d' | '30d' | 'all';

const GITHUB_OWNER = 'evile92';
const GITHUB_REPO = 'TetoWay';

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const val = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(val)) return val[0] ?? '';
  return typeof val === 'string' ? val : '';
}

function readRange(query: VercelReq['query']): StatsRange {
  const raw = query?.range;
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === '30d' || val === 'all') return val;
  return '7d';
}

function parseContentRangeTotal(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const slashIdx = headerValue.indexOf('/');
  if (slashIdx === -1) return null;
  const totalPart = headerValue.slice(slashIdx + 1).trim();
  const parsed = Number.parseInt(totalPart, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

async function verifyGithubToken(
  token: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'TetoWay-Admin-Stats',
      },
      cache: 'no-store',
    });

    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    if (!res.ok) {
      return { ok: false, status: 502, error: 'github_verify_failed' };
    }

    const data = (await res.json()) as {
      permissions?: { push?: boolean; admin?: boolean; maintain?: boolean };
    };
    const canWrite = Boolean(
      data.permissions?.push || data.permissions?.admin || data.permissions?.maintain,
    );

    if (!canWrite) {
      return { ok: false, status: 403, error: 'no_write_access' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 502, error: 'github_network_error' };
  }
}

function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftUtcDays(base: Date, deltaDays: number): Date {
  const copy = new Date(base.getTime());
  copy.setUTCDate(copy.getUTCDate() + deltaDays);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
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

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const authHeader = readHeader(req.headers, 'authorization');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const authCheck = await verifyGithubToken(token);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const supabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    res.status(200).json({ configured: false });
    return;
  }

  const range = readRange(req.query);
  const now = new Date();
  const todayStr = toUtcDateString(now);
  const sevenDaysStart = shiftUtcDays(now, -6);
  const thirtyDaysStart = shiftUtcDays(now, -29);
  const seriesDays = range === '7d' ? 7 : 30;
  const rangeStart = range === '7d' ? sevenDaysStart : range === '30d' ? thirtyDaysStart : null;

  // Always fetch at least 7 days so today & last7d KPIs stay accurate
  const querySince = rangeStart ? rangeStart.toISOString() : null;
  const params = new URLSearchParams({
    select: 'created_at,event_type,visitor_hash,lang,device,line_number',
    order: 'created_at.desc',
    limit: '10000',
  });
  if (querySince) {
    params.append('created_at', `gte.${querySince}`);
  }

  const supabaseHeaders = buildSupabaseHeaders(serviceRoleKey);

  try {
    const [eventsRes, allTimeCountRes] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/analytics_events?${params.toString()}`, {
        headers: supabaseHeaders,
        cache: 'no-store',
      }),
      fetch(
        `${supabaseUrl}/rest/v1/analytics_events?select=id&event_type=eq.pageview&limit=1`,
        {
          headers: {
            ...supabaseHeaders,
            Prefer: 'count=exact',
          },
          cache: 'no-store',
        },
      ),
    ]);

    if (!eventsRes.ok) {
      res.status(502).json({ error: 'supabase_query_failed' });
      return;
    }

    const rows = (await eventsRes.json()) as AnalyticsEventRow[];
    const allTimePageviews =
      parseContentRangeTotal(allTimeCountRes.headers.get('content-range')) ?? null;

    const todayHashes = new Set<string>();
    const last7dHashes = new Set<string>();
    const totalHashes = new Set<string>();

    let todayViews = 0;
    let last7dViews = 0;
    let totalViews = 0;

    const deviceMap = { mobile: new Set<string>(), desktop: new Set<string>() };
    const langMap = { ar: new Set<string>(), en: new Set<string>() };
    const featureUsage = { tripPlans: 0, nearMe: 0, rideStarts: 0 };
    const lineViewsMap = new Map<string, number>();

    const dailyBuckets = new Map<string, { visitors: Set<string>; views: number }>();
    for (let i = seriesDays - 1; i >= 0; i -= 1) {
      const dateStr = toUtcDateString(shiftUtcDays(now, -i));
      dailyBuckets.set(dateStr, { visitors: new Set<string>(), views: 0 });
    }

    const sevenDaysIso = sevenDaysStart.toISOString();

    for (const row of rows) {
      const dateKey = row.created_at.slice(0, 10);
      totalHashes.add(row.visitor_hash);

      if (dateKey === todayStr) {
        todayHashes.add(row.visitor_hash);
      }
      if (row.created_at >= sevenDaysIso) {
        last7dHashes.add(row.visitor_hash);
      }

      if (row.device === 'mobile') {
        deviceMap.mobile.add(row.visitor_hash);
      } else if (row.device === 'desktop') {
        deviceMap.desktop.add(row.visitor_hash);
      }

      if (row.lang === 'ar') {
        langMap.ar.add(row.visitor_hash);
      } else if (row.lang === 'en') {
        langMap.en.add(row.visitor_hash);
      }

      const bucket = dailyBuckets.get(dateKey);
      if (bucket) {
        bucket.visitors.add(row.visitor_hash);
      }

      if (row.event_type === 'pageview') {
        totalViews += 1;
        if (dateKey === todayStr) todayViews += 1;
        if (row.created_at >= sevenDaysIso) last7dViews += 1;
        if (bucket) bucket.views += 1;
      } else if (row.event_type === 'line_view' && row.line_number) {
        lineViewsMap.set(row.line_number, (lineViewsMap.get(row.line_number) ?? 0) + 1);
      } else if (row.event_type === 'trip_plan') {
        featureUsage.tripPlans += 1;
      } else if (row.event_type === 'near_me') {
        featureUsage.nearMe += 1;
      } else if (row.event_type === 'ride_start') {
        featureUsage.rideStarts += 1;
      }
    }

    const dailySeries = Array.from(dailyBuckets.entries()).map(([date, data]) => ({
      date,
      visitors: data.visitors.size,
      views: data.views,
    }));

    const topLines = Array.from(lineViewsMap.entries())
      .map(([line_number, views]) => ({ line_number, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

    const recentEvents = rows.slice(0, 20).map((row) => ({
      created_at: row.created_at,
      event_type: row.event_type,
      lang: row.lang,
      device: row.device,
      line_number: row.line_number,
    }));

    res.status(200).json({
      configured: true,
      range,
      stats: {
        todayVisitors: todayHashes.size,
        todayViews,
        last7dVisitors: last7dHashes.size,
        last7dViews,
        totalVisitors: totalHashes.size,
        totalViews,
        allTimeViews: allTimePageviews ?? totalViews,
        dailySeries,
        topLines,
        devices: {
          mobile: deviceMap.mobile.size,
          desktop: deviceMap.desktop.size,
        },
        languages: {
          ar: langMap.ar.size,
          en: langMap.en.size,
        },
        featureUsage,
        recentEvents,
      },
    });
  } catch {
    res.status(502).json({ error: 'network_error' });
  }
}
