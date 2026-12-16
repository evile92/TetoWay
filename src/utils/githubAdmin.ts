import type { BusLine, LandmarkAliasEntry, SiteConfig } from '../types/transit';

const GITHUB_OWNER = 'evile92';
const GITHUB_REPO = 'TetoWay';
const GITHUB_BRANCH = 'main';
const ADMIN_TOKEN_STORAGE_KEY = 'tetoway-admin-pat';

export function readStoredAdminToken(): string {
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveAdminToken(token: string): void {
  try {
    const clean = token.trim();
    if (clean) {
      window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function clearAdminToken(): void {
  try {
    window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

function buildGithubHeaders(token: string, accept = 'application/vnd.github+json'): HeadersInit {
  return {
    Accept: accept,
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export interface GithubVerifyResult {
  ok: boolean;
  login?: string;
  error?: 'invalid_token' | 'no_write_access' | 'network_error';
}

export interface GithubIssueItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  html_url: string;
  created_at: string;
  updated_at: string;
  user: {
    login: string;
    avatar_url?: string;
  } | null;
  labels: Array<{
    name: string;
    color?: string;
  }>;
}

export interface GithubCommitItem {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name?: string;
      date?: string;
    } | null;
  };
}

/**
 * Verify that the provided GitHub Personal Access Token is valid AND has write/push
 * permission to `evile92/TetoWay`.
 */
export async function verifyGithubAdminToken(token: string): Promise<GithubVerifyResult> {
  const clean = token.trim();
  if (!clean) {
    return { ok: false, error: 'invalid_token' };
  }

  try {
    const repoRes = await fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`,
      {
        headers: buildGithubHeaders(clean),
        cache: 'no-store',
      },
    );

    if (repoRes.status === 401 || repoRes.status === 403) {
      return { ok: false, error: 'invalid_token' };
    }
    if (!repoRes.ok) {
      return { ok: false, error: 'network_error' };
    }

    const repoData = (await repoRes.json()) as {
      permissions?: { push?: boolean; admin?: boolean; maintain?: boolean };
    };

    const canWrite = Boolean(
      repoData.permissions?.push ||
        repoData.permissions?.admin ||
        repoData.permissions?.maintain,
    );

    if (!canWrite) {
      return { ok: false, error: 'no_write_access' };
    }

    return { ok: true, login: GITHUB_OWNER };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

/**
 * Fetch fresh JSON file directly from `main` branch (raw format works even for >1 MB files).
 */
export async function fetchGithubJsonFile<T>(token: string, filePath: string): Promise<T> {
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${filePath}?ref=${GITHUB_BRANCH}`;
  const res = await fetch(apiUrl, {
    headers: buildGithubHeaders(token, 'application/vnd.github.raw+json'),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`GitHub GET ${filePath} failed (${res.status})`);
  }

  return (await res.json()) as T;
}

async function putGithubRepoFile(
  token: string,
  filePath: string,
  contentText: string,
  commitMessage: string,
): Promise<void> {
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${filePath}`;

  // 1. Fetch current file SHA on `main`
  const getRes = await fetch(`${apiUrl}?ref=${GITHUB_BRANCH}`, {
    headers: buildGithubHeaders(token),
    cache: 'no-store',
  });

  let currentSha: string | undefined;
  if (getRes.ok) {
    const fileMeta = (await getRes.json()) as { sha?: string };
    currentSha = fileMeta.sha;
  } else if (getRes.status !== 404) {
    throw new Error(`GitHub GET ${filePath} failed (${getRes.status})`);
  }

  // 2. Commit updated UTF-8 file content directly to `main`
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...buildGithubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage,
      content: encodeUtf8ToBase64(contentText),
      branch: GITHUB_BRANCH,
      ...(currentSha ? { sha: currentSha } : {}),
    }),
  });

  if (!putRes.ok) {
    throw new Error(`GitHub PUT ${filePath} failed (${putRes.status})`);
  }
}

/**
 * Commit updated transit lines, site config, and/or landmark aliases directly to
 * `evile92/TetoWay` (`main` branch), triggering an automatic Vercel production deploy.
 */
export async function publishAdminChangesToGithub(options: {
  token: string;
  lines?: BusLine[];
  siteConfig?: SiteConfig;
  landmarks?: LandmarkAliasEntry[];
  commitNote?: string;
}): Promise<void> {
  const { token, lines, siteConfig, landmarks, commitNote } = options;
  const noteSuffix = commitNote?.trim() ? `: ${commitNote.trim()}` : '';

  if (lines) {
    const jsonText = `${JSON.stringify(lines, null, 2)}\n`;
    await putGithubRepoFile(
      token,
      'public/data/tetouan-lines.json',
      jsonText,
      `chore(admin): update transit lines data${noteSuffix}`,
    );
  }

  if (siteConfig) {
    const configText = `${JSON.stringify(siteConfig, null, 2)}\n`;
    await putGithubRepoFile(
      token,
      'public/data/site-config.json',
      configText,
      `chore(admin): update site configuration${noteSuffix}`,
    );
  }

  if (landmarks) {
    const landmarksText = `${JSON.stringify(landmarks, null, 2)}\n`;
    await putGithubRepoFile(
      token,
      'src/i18n/landmarkAliases.json',
      landmarksText,
      `chore(admin): update landmark aliases${noteSuffix}`,
    );
  }
}

/** Fetch GitHub repository issues (excluding pull requests) for the Reports tab. */
export async function fetchGithubIssues(
  token: string,
  state: 'open' | 'closed' | 'all' = 'open',
): Promise<GithubIssueItem[]> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/issues?state=${state}&per_page=30&sort=updated&direction=desc`;
  const res = await fetch(url, {
    headers: buildGithubHeaders(token),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`GitHub issues fetch failed (${res.status})`);
  }

  const items = (await res.json()) as Array<GithubIssueItem & { pull_request?: unknown }>;
  return items.filter((item) => !item.pull_request);
}

/** Close or reopen a GitHub issue directly from the Admin Reports tab. */
export async function updateGithubIssueState(
  token: string,
  issueNumber: number,
  state: 'open' | 'closed',
): Promise<GithubIssueItem> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${issueNumber}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      ...buildGithubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ state }),
  });

  if (!res.ok) {
    throw new Error(`GitHub issue update failed (${res.status})`);
  }

  return (await res.json()) as GithubIssueItem;
}

/** Fetch recent commits on `main` for the Overview audit activity feed. */
export async function fetchRecentRepoCommits(
  token: string,
  limit = 6,
): Promise<GithubCommitItem[]> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/commits?sha=${GITHUB_BRANCH}&per_page=${limit}`;
  const res = await fetch(url, {
    headers: buildGithubHeaders(token),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`GitHub commits fetch failed (${res.status})`);
  }

  return (await res.json()) as GithubCommitItem[];
}
