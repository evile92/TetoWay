import {
  Activity,
  BarChart3,
  Bus,
  Check,
  Compass,
  Copy,
  Database,
  ExternalLink,
  GitCommitHorizontal,
  Globe,
  Monitor,
  Navigation,
  Radio,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { resolveHubName } from '../../i18n';
import type { BusLine, Lang } from '../../types/transit';
import { copyTextToClipboard } from '../../utils/deepLink';
import type { GithubCommitItem } from '../../utils/githubAdmin';
import { LineBadge } from '../BidiText';
import {
  ADMIN_LABELS,
  type AnalyticsStatsResponse,
  type StatsRange,
  SUPABASE_SETUP_SQL,
} from './adminTypes';

interface AdminOverviewTabProps {
  lang: Lang;
  lines: BusLine[];
  range: StatsRange;
  onChangeRange: (range: StatsRange) => void;
  statsResponse: AnalyticsStatsResponse | null;
  statsLoading: boolean;
  statsError: string | null;
  commits: GithubCommitItem[];
  onRefresh: () => void;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

function formatDateTime(iso: string, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      numberingSystem: 'latn',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function AdminOverviewTab({
  lang,
  lines,
  range,
  onChangeRange,
  statsResponse,
  statsLoading,
  statsError,
  commits,
  onRefresh,
}: AdminOverviewTabProps) {
  const copy = ADMIN_LABELS[lang].overview;
  const [sqlCopied, setSqlCopied] = useState(false);

  const totalStopsCount = lines.reduce((sum, line) => sum + line.stops.length, 0);
  const stats = statsResponse?.configured ? statsResponse.stats : undefined;
  const isUnconfigured = statsResponse !== null && !statsResponse.configured;

  const maxChartVal = stats
    ? Math.max(
        1,
        ...stats.dailySeries.map((pt) => Math.max(pt.views, pt.visitors)),
      )
    : 1;

  const totalDeviceUsers = stats
    ? Math.max(1, stats.devices.mobile + stats.devices.desktop)
    : 1;
  const totalLangUsers = stats
    ? Math.max(1, stats.languages.ar + stats.languages.en)
    : 1;
  const topLineMax = stats && stats.topLines[0] ? Math.max(1, stats.topLines[0].views) : 1;

  async function handleCopySql() {
    const ok = await copyTextToClipboard(SUPABASE_SETUP_SQL);
    if (ok) {
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
            {copy.title}
          </h2>
          <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-0.5">
            {(['7d', '30d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeRange(r)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  range === r
                    ? 'bg-[#0155A6] text-white dark:bg-[#01A069]'
                    : 'text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
                }`}
              >
                {r === '7d' ? copy.range7d : r === '30d' ? copy.range30d : copy.rangeAll}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={statsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${statsLoading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>{copy.refresh}</span>
          </button>
        </div>
      </div>

      {/* Supabase Setup Guide (shown gracefully if env vars not added yet) */}
      {isUnconfigured && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {copy.setupTitle}
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                {copy.setupSubtitle}
              </p>
            </div>
          </div>

          <ol className="space-y-2 text-xs text-amber-950 dark:text-amber-200 list-decimal ps-5">
            <li>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{copy.setupStep1}</span>
                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#081828] border border-amber-300 dark:border-amber-700 text-[11px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                >
                  {sqlCopied ? (
                    <Check className="w-3 h-3 text-emerald-600" strokeWidth={2} />
                  ) : (
                    <Copy className="w-3 h-3" strokeWidth={1.75} />
                  )}
                  <span>{sqlCopied ? copy.copiedSql : copy.copySql}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="mt-2 p-2.5 rounded-lg bg-white/90 dark:bg-[#05101C] border border-amber-200 dark:border-amber-900/60 text-[10px] font-mono text-[#041626] dark:text-[#EFF6FA] overflow-x-auto max-h-40"
              >
                {SUPABASE_SETUP_SQL}
              </pre>
            </li>
            <li>
              <p>{copy.setupStep2}</p>
              <div
                dir="ltr"
                className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px]"
              >
                <span className="px-2 py-0.5 rounded bg-white dark:bg-[#081828] border border-amber-300 dark:border-amber-800">
                  SUPABASE_URL
                </span>
                <span className="px-2 py-0.5 rounded bg-white dark:bg-[#081828] border border-amber-300 dark:border-amber-800">
                  SUPABASE_SERVICE_ROLE_KEY
                </span>
              </div>
            </li>
            <li>{copy.setupStep3}</li>
          </ol>
        </div>
      )}

      {statsError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
          <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{statsError}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4A657A] dark:text-[#85A3BC]">
            <span>{copy.todayVisitors}</span>
            <Users className="w-4 h-4 text-[#0155A6] dark:text-[#34D399]" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#041626] dark:text-[#EFF6FA]">
            <span dir="ltr">{stats ? stats.todayVisitors.toLocaleString('en-US') : '—'}</span>
          </div>
          <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
            {stats ? (
              <span className="inline-flex items-center gap-1">
                <span dir="ltr">{stats.todayViews.toLocaleString('en-US')}</span>
                <span>{copy.todayViewsSuffix}</span>
              </span>
            ) : (
              copy.privacyNote
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4A657A] dark:text-[#85A3BC]">
            <span>{copy.weekVisitors}</span>
            <Activity className="w-4 h-4 text-[#01A069] dark:text-[#38BDF8]" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#041626] dark:text-[#EFF6FA]">
            <span dir="ltr">{stats ? stats.last7dVisitors.toLocaleString('en-US') : '—'}</span>
          </div>
          <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
            {stats ? (
              <span className="inline-flex items-center gap-1">
                <span dir="ltr">{stats.last7dViews.toLocaleString('en-US')}</span>
                <span>{copy.todayViewsSuffix}</span>
              </span>
            ) : (
              '—'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4A657A] dark:text-[#85A3BC]">
            <span>{copy.rangeViews}</span>
            <BarChart3 className="w-4 h-4 text-[#0155A6] dark:text-[#38BDF8]" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#041626] dark:text-[#EFF6FA]">
            <span dir="ltr">{stats ? stats.totalViews.toLocaleString('en-US') : '—'}</span>
          </div>
          <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
            {stats ? (
              <span className="inline-flex items-center gap-1">
                <span>{copy.allTimeSuffix}</span>
                <span dir="ltr">{stats.allTimeViews.toLocaleString('en-US')}</span>
              </span>
            ) : (
              '—'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4A657A] dark:text-[#85A3BC]">
            <span>{copy.networkSummary}</span>
            <Bus className="w-4 h-4 text-[#01A069] dark:text-[#34D399]" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#041626] dark:text-[#EFF6FA]">
            <span dir="ltr">{lines.length}</span>
          </div>
          <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <span dir="ltr">{totalStopsCount.toLocaleString('en-US')}</span>
              <span>{copy.stopsSuffix}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Daily Visitors & Pageviews Chart + Feature Engagement */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]">
                {copy.dailyChartTitle}
              </h3>
              <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC]">
                {copy.dailyChartSubtitle}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#4A657A] dark:text-[#85A3BC]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0155A6] dark:bg-[#34D399]" />
                <span>{copy.visitorsLegend}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#BAE0F5] dark:bg-[#1E4B6E]" />
                <span>{copy.viewsLegend}</span>
              </span>
            </div>
          </div>

          {!stats || stats.dailySeries.every((d) => d.views === 0 && d.visitors === 0) ? (
            <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-[#DCE6EE] dark:border-[#183550] text-xs text-[#526D82] dark:text-[#85A3BC]">
              {copy.noTrafficYet}
            </div>
          ) : (
            <div className="space-y-2">
              <div dir="ltr" className="h-44 flex items-end gap-1 pt-4">
                {stats.dailySeries.map((point) => {
                  const viewPct = Math.round((point.views / maxChartVal) * 100);
                  const visitorPct = Math.round((point.visitors / maxChartVal) * 100);
                  return (
                    <div
                      key={point.date}
                      title={`${point.date}: ${point.visitors} visitors / ${point.views} views`}
                      className="flex-1 min-w-0 h-full flex flex-col justify-end items-center group"
                    >
                      <div className="w-full max-w-[26px] h-full flex items-end gap-0.5 justify-center">
                        <div
                          style={{ height: `${Math.max(point.visitors > 0 ? 4 : 0, visitorPct)}%` }}
                          className="w-1/2 rounded-t-xs bg-[#0155A6] dark:bg-[#34D399] transition-all"
                        />
                        <div
                          style={{ height: `${Math.max(point.views > 0 ? 4 : 0, viewPct)}%` }}
                          className="w-1/2 rounded-t-xs bg-[#BAE0F5] dark:bg-[#1E4B6E] transition-all"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                dir="ltr"
                className="flex items-center justify-between text-[10px] font-medium text-[#526D82] dark:text-[#85A3BC] tabular-nums border-t border-[#EEF4F8] dark:border-[#132B42] pt-1.5"
              >
                <span>{formatShortDate(stats.dailySeries[0]?.date ?? '')}</span>
                {stats.dailySeries.length > 4 && (
                  <span>
                    {formatShortDate(
                      stats.dailySeries[Math.floor(stats.dailySeries.length / 2)]?.date ?? '',
                    )}
                  </span>
                )}
                <span>
                  {formatShortDate(
                    stats.dailySeries[stats.dailySeries.length - 1]?.date ?? '',
                  )}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Audience & Feature Usage */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]">
              {copy.audienceTitle}
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[#4A657A] dark:text-[#85A3BC]">
                    <Smartphone className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{copy.mobileLabel}</span>
                  </span>
                  <span className="font-semibold" dir="ltr">
                    {stats ? stats.devices.mobile : 0} ({Math.round(((stats?.devices.mobile ?? 0) / totalDeviceUsers) * 100)}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#EEF4F8] dark:bg-[#10253B] overflow-hidden">
                  <div
                    style={{
                      width: `${Math.round(((stats?.devices.mobile ?? 0) / totalDeviceUsers) * 100)}%`,
                    }}
                    className="h-full bg-[#0155A6] dark:bg-[#34D399]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[#4A657A] dark:text-[#85A3BC]">
                    <Monitor className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{copy.desktopLabel}</span>
                  </span>
                  <span className="font-semibold" dir="ltr">
                    {stats ? stats.devices.desktop : 0} ({Math.round(((stats?.devices.desktop ?? 0) / totalDeviceUsers) * 100)}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#EEF4F8] dark:bg-[#10253B] overflow-hidden">
                  <div
                    style={{
                      width: `${Math.round(((stats?.devices.desktop ?? 0) / totalDeviceUsers) * 100)}%`,
                    }}
                    className="h-full bg-[#01A069] dark:bg-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="pt-1 border-t border-[#EEF4F8] dark:border-[#132B42] flex items-center justify-between text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 text-[#4A657A] dark:text-[#85A3BC]">
                  <Globe className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {copy.arabicLabel}: <strong dir="ltr">{Math.round(((stats?.languages.ar ?? 0) / totalLangUsers) * 100)}%</strong>
                  </span>
                </span>
                <span className="text-[#4A657A] dark:text-[#85A3BC]">
                  {copy.englishLabel}: <strong dir="ltr">{Math.round(((stats?.languages.en ?? 0) / totalLangUsers) * 100)}%</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]">
              {copy.featureUsageTitle}
            </h3>
            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between py-1">
                <span className="inline-flex items-center gap-2 text-[#4A657A] dark:text-[#85A3BC]">
                  <Compass className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#38BDF8]" strokeWidth={1.75} />
                  <span>{copy.tripPlansLabel}</span>
                </span>
                <span className="font-bold" dir="ltr">
                  {stats?.featureUsage.tripPlans ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-t border-[#EEF4F8] dark:border-[#132B42]">
                <span className="inline-flex items-center gap-2 text-[#4A657A] dark:text-[#85A3BC]">
                  <Navigation className="w-3.5 h-3.5 text-[#01A069] dark:text-[#34D399]" strokeWidth={1.75} />
                  <span>{copy.nearMeLabel}</span>
                </span>
                <span className="font-bold" dir="ltr">
                  {stats?.featureUsage.nearMe ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-t border-[#EEF4F8] dark:border-[#132B42]">
                <span className="inline-flex items-center gap-2 text-[#4A657A] dark:text-[#85A3BC]">
                  <Radio className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
                  <span>{copy.rideStartsLabel}</span>
                </span>
                <span className="font-bold" dir="ltr">
                  {stats?.featureUsage.rideStarts ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Lines + Recent Commits & Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Viewed Lines */}
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]">
            {copy.topLinesTitle}
          </h3>
          {!stats || stats.topLines.length === 0 ? (
            <p className="text-xs text-[#526D82] dark:text-[#85A3BC] py-4 text-center">
              {copy.topLinesEmpty}
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.topLines.map((item) => {
                const matched = lines.find((l) => l.number === item.line_number);
                const pct = Math.round((item.views / topLineMax) * 100);
                return (
                  <div key={item.line_number} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <LineBadge
                          number={item.line_number}
                          color={matched?.color ?? '#0155A6'}
                          size="sm"
                        />
                        <span className="font-medium truncate">
                          {matched
                            ? `${resolveHubName(matched.origin_key, lang)} ${lang === 'ar' ? '←' : '→'} ${resolveHubName(matched.destination_key, lang)}`
                            : `#${item.line_number}`}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold tabular-nums text-[#4A657A] dark:text-[#85A3BC] shrink-0">
                        <span dir="ltr">{item.views}</span> {copy.viewsUnit}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EEF4F8] dark:bg-[#10253B] overflow-hidden">
                      <div
                        style={{
                          width: `${pct}%`,
                          backgroundColor: matched?.color ?? '#0155A6',
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent GitHub Commits & Live Events */}
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]">
              {copy.recentCommitsTitle}
            </h3>
            {commits.length === 0 ? (
              <p className="text-xs text-[#526D82] dark:text-[#85A3BC]">{copy.noCommits}</p>
            ) : (
              <ul className="divide-y divide-[#EEF4F8] dark:divide-[#132B42]">
                {commits.map((c) => {
                  const firstLine = c.commit.message.split('\n')[0] ?? c.commit.message;
                  const dateStr = c.commit.author?.date;
                  return (
                    <li
                      key={c.sha}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <GitCommitHorizontal
                          className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#34D399] shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate font-medium" dir="ltr">
                          {firstLine}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {dateStr && (
                          <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
                            {formatDateTime(dateStr, lang)}
                          </span>
                        )}
                        <a
                          href={c.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#4A657A] hover:text-[#0155A6] dark:text-[#85A3BC] dark:hover:text-[#38BDF8]"
                          aria-label="Commit on GitHub"
                        >
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {stats && stats.recentEvents.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#EEF4F8] dark:border-[#132B42]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
                {copy.recentEventsTitle}
              </h4>
              <div className="max-h-40 overflow-y-auto divide-y divide-[#EEF4F8] dark:divide-[#132B42]">
                {stats.recentEvents.slice(0, 8).map((ev, idx) => (
                  <div
                    key={`${ev.created_at}-${idx}`}
                    className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        dir="ltr"
                        className="px-1.5 py-0.5 rounded bg-[#EEF5F9] dark:bg-[#0D2236] font-mono text-[10px] font-semibold text-[#0155A6] dark:text-[#38BDF8]"
                      >
                        {ev.event_type}
                        {ev.line_number ? ` #${ev.line_number}` : ''}
                      </span>
                      <span className="text-[#526D82] dark:text-[#85A3BC] uppercase">
                        {ev.lang ?? '—'} · {ev.device ?? '—'}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#526D82] dark:text-[#85A3BC] tabular-nums shrink-0">
                      {formatDateTime(ev.created_at, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
