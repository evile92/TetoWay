import {
  BarChart3,
  Bus,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  Flag,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Moon,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { getDir, TRANSLATIONS } from '../../i18n';
import landmarkAliasesRaw from '../../i18n/landmarkAliases.json';
import type {
  BusLine,
  LandmarkAliasEntry,
  Lang,
  NormalizedSiteConfig,
  SiteConfig,
  Theme,
} from '../../types/transit';
import {
  clearAdminToken,
  fetchGithubIssues,
  fetchGithubJsonFile,
  fetchRecentRepoCommits,
  type GithubCommitItem,
  type GithubIssueItem,
  publishAdminChangesToGithub,
  readStoredAdminToken,
  saveAdminToken,
  updateGithubIssueState,
  verifyGithubAdminToken,
} from '../../utils/githubAdmin';
import { DEFAULT_SITE_CONFIG, normalizeSiteConfig } from '../../utils/siteConfig';
import { AdminLandmarksTab } from './AdminLandmarksTab';
import { AdminLinesTab } from './AdminLinesTab';
import { AdminOverviewTab } from './AdminOverviewTab';
import { AdminReportsTab } from './AdminReportsTab';
import { AdminSiteSettingsTab } from './AdminSiteSettingsTab';
import {
  ADMIN_LABELS,
  type AdminSection,
  type AnalyticsStatsResponse,
  type StatsRange,
} from './adminTypes';

const THEME_STORAGE_KEY = 'tetoway-theme';
const LANG_STORAGE_KEY = 'tetoway-lang';

function readInitialAdminLang(): Lang {
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'en' || stored === 'ar') return stored;
  } catch {
    // Ignore storage errors
  }
  return 'ar';
}

function readInitialAdminTheme(): Theme {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function AdminDashboard() {
  const [lang, setLang] = useState<Lang>(readInitialAdminLang);
  const [theme, setTheme] = useState<Theme>(readInitialAdminTheme);
  const copy = ADMIN_LABELS[lang];
  const dir = getDir(lang);

  const [token, setToken] = useState<string>(() => readStoredAdminToken());
  const [tokenInput, setTokenInput] = useState<string>(() => readStoredAdminToken());
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [verifying, setVerifying] = useState<boolean>(() => Boolean(readStoredAdminToken()));
  const [authError, setAuthError] = useState<string | null>(null);

  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [lines, setLines] = useState<BusLine[]>([]);
  const [siteConfig, setSiteConfig] = useState<NormalizedSiteConfig>(DEFAULT_SITE_CONFIG);
  const [landmarks, setLandmarks] = useState<LandmarkAliasEntry[]>(
    () => landmarkAliasesRaw as LandmarkAliasEntry[],
  );

  const [dirtyLines, setDirtyLines] = useState(false);
  const [dirtySiteConfig, setDirtySiteConfig] = useState(false);
  const [dirtyLandmarks, setDirtyLandmarks] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [statsRange, setStatsRange] = useState<StatsRange>('7d');
  const [statsResponse, setStatsResponse] = useState<AnalyticsStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [commits, setCommits] = useState<GithubCommitItem[]>([]);
  const [issues, setIssues] = useState<GithubIssueItem[]>([]);
  const [issueFilter, setIssueFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesError, setIssuesError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title = copy.brandTitle;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang, dir, copy.brandTitle]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const mapVerifyError = useCallback(
    (err?: 'invalid_token' | 'no_write_access' | 'network_error') => {
      if (err === 'no_write_access') return copy.errNoWriteAccess;
      if (err === 'network_error') return copy.errNetwork;
      return copy.errInvalidToken;
    },
    [copy.errInvalidToken, copy.errNetwork, copy.errNoWriteAccess],
  );

  // Verify stored token on initial load
  useEffect(() => {
    if (!token || isUnlocked) return;
    let active = true;
    verifyGithubAdminToken(token).then((res) => {
      if (!active) return;
      setVerifying(false);
      if (res.ok) {
        setIsUnlocked(true);
        setAuthError(null);
      } else {
        setAuthError(mapVerifyError(res.error));
      }
    });
    return () => {
      active = false;
    };
  }, [token, isUnlocked, mapVerifyError]);

  const loadAnalytics = useCallback(
    async (activeToken: string, range: StatsRange) => {
      await Promise.resolve();
      setStatsLoading(true);
      setStatsError(null);
      try {
        const res = await fetch(`/api/admin-stats?range=${range}`, {
          headers: {
            Authorization: `Bearer ${activeToken}`,
          },
          cache: 'no-store',
        });
        if (!res.ok) {
          setStatsError(copy.overview.statsLoadError);
          return;
        }
        const data = (await res.json()) as AnalyticsStatsResponse;
        setStatsResponse(data);
      } catch {
        setStatsError(copy.overview.statsLoadError);
      } finally {
        setStatsLoading(false);
      }
    },
    [copy.overview.statsLoadError],
  );

  const loadIssues = useCallback(
    async (activeToken: string, state: 'open' | 'closed' | 'all') => {
      await Promise.resolve();
      setIssuesLoading(true);
      setIssuesError(null);
      try {
        const list = await fetchGithubIssues(activeToken, state);
        setIssues(list);
      } catch {
        setIssuesError(copy.reports.loadError);
      } finally {
        setIssuesLoading(false);
      }
    },
    [copy.reports.loadError],
  );

  const loadWorkspaceData = useCallback(
    async (activeToken: string) => {
      await Promise.resolve();
      setWorkspaceLoading(true);
      try {
        const [linesRes, configRes, landmarksRes, commitsRes] = await Promise.all([
          fetchGithubJsonFile<BusLine[]>(activeToken, 'public/data/tetouan-lines.json').catch(
            async () => {
              const fallback = await fetch('/data/tetouan-lines.json');
              return (await fallback.json()) as BusLine[];
            },
          ),
          fetchGithubJsonFile<Partial<SiteConfig>>(
            activeToken,
            'public/data/site-config.json',
          ).catch(async () => {
            const fallback = await fetch('/data/site-config.json');
            return (await fallback.json().catch(() => null)) as Partial<SiteConfig> | null;
          }),
          fetchGithubJsonFile<LandmarkAliasEntry[]>(
            activeToken,
            'src/i18n/landmarkAliases.json',
          ).catch(() => landmarkAliasesRaw as LandmarkAliasEntry[]),
          fetchRecentRepoCommits(activeToken, 6).catch(() => [] as GithubCommitItem[]),
        ]);

        setLines(linesRes);
        setSiteConfig(normalizeSiteConfig(configRes));
        setLandmarks(landmarksRes);
        setCommits(commitsRes);
        setDirtyLines(false);
        setDirtySiteConfig(false);
        setDirtyLandmarks(false);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isUnlocked || !token) return;
    const timerId = window.setTimeout(() => {
      void loadWorkspaceData(token);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [isUnlocked, token, loadWorkspaceData]);

  useEffect(() => {
    if (!isUnlocked || !token) return;
    const timerId = window.setTimeout(() => {
      void loadAnalytics(token, statsRange);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [isUnlocked, token, statsRange, loadAnalytics]);

  useEffect(() => {
    if (!isUnlocked || !token) return;
    const timerId = window.setTimeout(() => {
      void loadIssues(token, issueFilter);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [isUnlocked, token, issueFilter, loadIssues]);

  async function handleUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    const candidate = tokenInput.trim();
    if (!candidate) {
      setAuthError(copy.errInvalidToken);
      return;
    }
    setVerifying(true);
    setAuthError(null);
    const res = await verifyGithubAdminToken(candidate);
    setVerifying(false);
    if (res.ok) {
      saveAdminToken(candidate);
      setToken(candidate);
      setIsUnlocked(true);
    } else {
      setAuthError(mapVerifyError(res.error));
    }
  }

  function handleSignOut() {
    clearAdminToken();
    setToken('');
    setTokenInput('');
    setIsUnlocked(false);
    setStatusBanner(null);
  }

  async function handlePublish(targets: {
    lines?: boolean;
    siteConfig?: boolean;
    landmarks?: boolean;
  }) {
    if (!token) return;
    setPublishing(true);
    setStatusBanner(null);
    try {
      await publishAdminChangesToGithub({
        token,
        lines: targets.lines ? lines : undefined,
        siteConfig: targets.siteConfig ? siteConfig : undefined,
        landmarks: targets.landmarks ? landmarks : undefined,
        commitNote: 'updated via /admin',
      });

      if (targets.lines) setDirtyLines(false);
      if (targets.siteConfig) setDirtySiteConfig(false);
      if (targets.landmarks) setDirtyLandmarks(false);

      setStatusBanner({ type: 'ok', text: copy.publishSuccess });
      fetchRecentRepoCommits(token, 6)
        .then(setCommits)
        .catch(() => {});
    } catch {
      setStatusBanner({ type: 'err', text: copy.publishError });
    } finally {
      setPublishing(false);
    }
  }

  async function handleToggleIssueState(
    issueNumber: number,
    nextState: 'open' | 'closed',
  ) {
    if (!token) return;
    const updated = await updateGithubIssueState(token, issueNumber, nextState);
    setIssues((prev) => {
      const next = prev.map((item) => (item.number === issueNumber ? updated : item));
      if (issueFilter === 'open') return next.filter((item) => item.state === 'open');
      if (issueFilter === 'closed') return next.filter((item) => item.state === 'closed');
      return next;
    });
  }

  const hasAnyUnsaved = dirtyLines || dirtySiteConfig || dirtyLandmarks;
  const openIssuesCount =
    issueFilter === 'open'
      ? issues.length
      : issues.filter((i) => i.state === 'open').length;

  const navItems: Array<{
    id: AdminSection;
    label: string;
    Icon: typeof BarChart3;
    badge?: number | string;
    dirty?: boolean;
  }> = [
    { id: 'overview', label: copy.nav.overview, Icon: BarChart3 },
    {
      id: 'lines',
      label: copy.nav.lines,
      Icon: Bus,
      badge: lines.length || undefined,
      dirty: dirtyLines,
    },
    {
      id: 'announcements',
      label: copy.nav.announcements,
      Icon: Megaphone,
      dirty: dirtySiteConfig,
    },
    {
      id: 'settings',
      label: copy.nav.settings,
      Icon: SlidersHorizontal,
      dirty: dirtySiteConfig,
    },
    {
      id: 'landmarks',
      label: copy.nav.landmarks,
      Icon: MapPin,
      badge: landmarks.length || undefined,
      dirty: dirtyLandmarks,
    },
    {
      id: 'reports',
      label: copy.nav.reports,
      Icon: Flag,
      badge: openIssuesCount > 0 ? openIssuesCount : undefined,
    },
  ];

  // 1. Auth Gate Screen
  if (!isUnlocked) {
    return (
      <div
        dir={dir}
        className="fixed inset-0 overflow-y-auto select-text bg-[#F2F7FA] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA] flex flex-col"
      >
        <header className="px-4 sm:px-6 py-3 border-b border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/logo-pin.png" alt="TetoWay" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold">{copy.brandTitle}</span>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] text-xs font-semibold text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{copy.viewPublicSite}</span>
            </a>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="p-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#0155A6]" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
              className="px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold cursor-pointer"
            >
              {lang === 'ar' ? TRANSLATIONS.en.nav.langBadge : TRANSLATIONS.ar.nav.langBadge}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          {verifying ? (
            <div className="flex flex-col items-center gap-3 text-xs text-[#4A657A] dark:text-[#85A3BC]">
              <div className="w-6 h-6 border-2 border-[#0155A6] dark:border-[#34D399] border-t-transparent rounded-full animate-spin" />
              <span>{copy.verifying}</span>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleUnlockSubmit(e)}
              className="w-full max-w-md rounded-2xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-6 space-y-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EEF5F9] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] flex items-center justify-center text-[#0155A6] dark:text-[#34D399] shrink-0">
                  <Lock className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div>
                  <h1 className="text-base font-bold">{copy.authTitle}</h1>
                  <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5 leading-relaxed">
                    {copy.authSubtitle}
                  </p>
                </div>
              </div>

              {authError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{authError}</span>
                </div>
              )}

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                  {copy.tokenLabel}
                </span>
                <div className="relative">
                  <KeyRound
                    className="w-3.5 h-3.5 text-[#526D82] dark:text-[#85A3BC] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="password"
                    dir="ltr"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={copy.tokenPlaceholder}
                    className="w-full ps-9 pe-3 py-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-mono"
                    autoFocus
                  />
                </div>
              </label>

              <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] leading-relaxed">
                {copy.tokenHelp}
              </p>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {verifying ? copy.unlockingBtn : copy.unlockBtn}
                </button>
                <a
                  href="https://github.com/settings/personal-access-tokens/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#0155A6] dark:text-[#38BDF8] hover:underline py-1"
                >
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  <span>{copy.createTokenLink}</span>
                </a>
              </div>
            </form>
          )}
        </main>
      </div>
    );
  }

  // 2. Main Authenticated Admin Layout
  return (
    <div
      dir={dir}
      className="fixed inset-0 flex bg-[#F2F7FA] dark:bg-[#05101C] text-[#041626] dark:text-[#EFF6FA] select-text overflow-hidden"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 flex-col border-e border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828]">
        <div className="p-4 border-b border-[#DCE6EE] dark:border-[#183550] flex items-center gap-2.5">
          <img src="/logo-pin.png" alt="TetoWay" className="w-8 h-8 object-contain shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight truncate">{copy.brandTitle}</h1>
            <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
              {copy.brandSubtitle}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {navItems.map(({ id, label, Icon, badge, dirty }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#34D399]'
                    : 'text-[#4A657A] dark:text-[#85A3BC] hover:bg-[#F8FBFD] dark:hover:bg-[#0B1E30] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {dirty && <span className="w-2 h-2 rounded-full bg-amber-500" />}
                  {badge !== undefined && (
                    <span
                      dir="ltr"
                      className="px-1.5 py-0.5 rounded bg-white dark:bg-[#081828] border border-[#DCE6EE] dark:border-[#183550] text-[10px] tabular-nums"
                    >
                      {badge}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#DCE6EE] dark:border-[#183550] space-y-2">
          <a
            href="/"
            className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F8FBFD] dark:bg-[#061321] text-xs font-semibold flex items-center justify-center gap-1.5 hover:border-[#0155A6] dark:hover:border-[#34D399]"
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{copy.viewPublicSite}</span>
          </a>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{copy.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Top Action Bar */}
        <header className="shrink-0 px-4 sm:px-6 py-3 border-b border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] cursor-pointer"
              aria-label="Menu"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>

            <span className="lg:hidden text-sm font-bold truncate">{copy.brandTitle}</span>

            {hasAnyUnsaved && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>{copy.unsavedChanges}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasAnyUnsaved && (
              <button
                type="button"
                disabled={publishing}
                onClick={() =>
                  void handlePublish({
                    lines: dirtyLines,
                    siteConfig: dirtySiteConfig,
                    landmarks: dirtyLandmarks,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">
                  {publishing ? copy.publishing : copy.publishAllBtn}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="p-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#0155A6]" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
              className="px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-xs font-semibold cursor-pointer"
            >
              {lang === 'ar' ? TRANSLATIONS.en.nav.langBadge : TRANSLATIONS.ar.nav.langBadge}
            </button>
          </div>
        </header>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-3 space-y-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {navItems.map(({ id, label, Icon, dirty }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSection(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                    section === id
                      ? 'bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#34D399]'
                      : 'text-[#4A657A] dark:text-[#85A3BC] bg-[#F8FBFD] dark:bg-[#061321]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{label}</span>
                  {dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
                </button>
              ))}
            </div>
            <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#EEF4F8] dark:border-[#132B42]">
              <a
                href="/"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0155A6] dark:text-[#38BDF8]"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{copy.viewPublicSite}</span>
              </a>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{copy.signOut}</span>
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Workspace Body */}
        <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          {statusBanner && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
                statusBanner.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {statusBanner.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                )}
                <span>{statusBanner.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {workspaceLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[#4A657A] dark:text-[#85A3BC]">
              <div className="w-6 h-6 border-2 border-[#0155A6] dark:border-[#34D399] border-t-transparent rounded-full animate-spin" />
              <span>{copy.loadingWorkspace}</span>
            </div>
          ) : section === 'overview' ? (
            <AdminOverviewTab
              lang={lang}
              lines={lines}
              range={statsRange}
              onChangeRange={setStatsRange}
              statsResponse={statsResponse}
              statsLoading={statsLoading}
              statsError={statsError}
              commits={commits}
              onRefresh={() => {
                if (!token) return;
                void loadAnalytics(token, statsRange);
                fetchRecentRepoCommits(token, 6)
                  .then(setCommits)
                  .catch(() => {});
              }}
            />
          ) : section === 'lines' ? (
            <AdminLinesTab
              lang={lang}
              theme={theme}
              lines={lines}
              dirty={dirtyLines}
              publishing={publishing}
              onUpdateLine={(updated) => {
                setLines((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
                setDirtyLines(true);
              }}
              onAddLine={(newLine) => {
                setLines((prev) => [...prev, newLine]);
                setDirtyLines(true);
              }}
              onDeleteLine={(lineId) => {
                setLines((prev) => prev.filter((l) => l.id !== lineId));
                setDirtyLines(true);
              }}
              onPublishLines={() => void handlePublish({ lines: true })}
            />
          ) : section === 'announcements' || section === 'settings' ? (
            <AdminSiteSettingsTab
              lang={lang}
              mode={section}
              siteConfig={siteConfig}
              dirty={dirtySiteConfig}
              publishing={publishing}
              onChangeConfig={(next) => {
                setSiteConfig(next);
                setDirtySiteConfig(true);
              }}
              onPublishConfig={() => void handlePublish({ siteConfig: true })}
            />
          ) : section === 'landmarks' ? (
            <AdminLandmarksTab
              lang={lang}
              landmarks={landmarks}
              dirty={dirtyLandmarks}
              publishing={publishing}
              onChangeLandmarks={(next) => {
                setLandmarks(next);
                setDirtyLandmarks(true);
              }}
              onPublishLandmarks={() => void handlePublish({ landmarks: true })}
            />
          ) : (
            <AdminReportsTab
              lang={lang}
              issues={issues}
              filter={issueFilter}
              loading={issuesLoading}
              error={issuesError}
              onChangeFilter={setIssueFilter}
              onRefresh={() => {
                if (token) void loadIssues(token, issueFilter);
              }}
              onToggleIssueState={handleToggleIssueState}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default AdminDashboard;
