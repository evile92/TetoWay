import { CheckCircle2, ExternalLink, Flag, RefreshCw, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Lang } from '../../types/transit';
import type { GithubIssueItem } from '../../utils/githubAdmin';
import { ADMIN_LABELS } from './adminTypes';

interface AdminReportsTabProps {
  lang: Lang;
  issues: GithubIssueItem[];
  filter: 'open' | 'closed' | 'all';
  loading: boolean;
  error: string | null;
  onChangeFilter: (next: 'open' | 'closed' | 'all') => void;
  onRefresh: () => void;
  onToggleIssueState: (issueNumber: number, nextState: 'open' | 'closed') => Promise<void>;
}

function formatIssueDate(iso: string, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      numberingSystem: 'latn',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function AdminReportsTab({
  lang,
  issues,
  filter,
  loading,
  error,
  onChangeFilter,
  onRefresh,
  onToggleIssueState,
}: AdminReportsTabProps) {
  const copy = ADMIN_LABELS[lang].reports;
  const [updatingNumber, setUpdatingNumber] = useState<number | null>(null);

  async function handleToggle(issue: GithubIssueItem) {
    setUpdatingNumber(issue.number);
    try {
      await onToggleIssueState(
        issue.number,
        issue.state === 'open' ? 'closed' : 'open',
      );
    } finally {
      setUpdatingNumber(null);
    }
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
            {copy.title}
          </h2>
          <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-0.5">
            {(['open', 'closed', 'all'] as const).map((stateOption) => (
              <button
                key={stateOption}
                type="button"
                onClick={() => onChangeFilter(stateOption)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  filter === stateOption
                    ? 'bg-[#0155A6] text-white dark:bg-[#01A069]'
                    : 'text-[#4A657A] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA]'
                }`}
              >
                {stateOption === 'open'
                  ? copy.filterOpen
                  : stateOption === 'closed'
                    ? copy.filterClosed
                    : copy.filterAll}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>{copy.refreshBtn}</span>
          </button>

          <a
            href="https://github.com/evile92/TetoWay/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold text-[#0155A6] dark:text-[#38BDF8]"
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{copy.openGithubBtn}</span>
          </a>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-2.5">
        {issues.length === 0 ? (
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-8 text-center text-xs text-[#526D82] dark:text-[#85A3BC]">
            {filter === 'open' ? copy.emptyOpen : copy.emptyAll}
          </div>
        ) : (
          issues.map((issue) => (
            <article
              key={issue.id}
              className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        issue.state === 'open'
                          ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {issue.state === 'open' ? (
                        <Flag className="w-3 h-3" strokeWidth={1.75} />
                      ) : (
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                      )}
                      <span>
                        {issue.state === 'open' ? copy.stateOpen : copy.stateClosed}
                      </span>
                    </span>

                    <span className="text-[11px] font-mono text-[#526D82] dark:text-[#85A3BC]" dir="ltr">
                      #{issue.number}
                    </span>

                    <span className="text-[11px] text-[#526D82] dark:text-[#85A3BC]">
                      {copy.byUser}{' '}
                      <strong dir="ltr">{issue.user?.login ?? 'user'}</strong> ·{' '}
                      <span className="tabular-nums">
                        {formatIssueDate(issue.created_at, lang)}
                      </span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-[#041626] dark:text-[#EFF6FA]" dir="auto">
                    {issue.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={updatingNumber === issue.number}
                    onClick={() => void handleToggle(issue)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                      issue.state === 'open'
                        ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-[#041626] dark:text-[#EFF6FA]'
                    }`}
                  >
                    {issue.state === 'open' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>
                      {issue.state === 'open' ? copy.closeIssueBtn : copy.reopenIssueBtn}
                    </span>
                  </button>

                  <a
                    href={issue.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] text-[11px] font-semibold text-[#0155A6] dark:text-[#38BDF8]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{copy.viewOnGithub}</span>
                  </a>
                </div>
              </div>

              {issue.body && (
                <pre
                  dir="auto"
                  className="p-3 rounded-lg bg-[#F8FBFD] dark:bg-[#061321] border border-[#EEF4F8] dark:border-[#132B42] text-[11px] text-[#4A657A] dark:text-[#85A3BC] whitespace-pre-wrap font-sans leading-relaxed"
                >
                  {issue.body}
                </pre>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
