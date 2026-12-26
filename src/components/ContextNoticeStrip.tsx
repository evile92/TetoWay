import { Clock, CloudRain, GraduationCap, Moon, Sun } from 'lucide-react';
import { TRANSLATIONS } from '../i18n';
import type { Lang } from '../types/transit';
import type { ContextWarning, ContextWarningId } from '../utils/moroccoContext';

interface ContextNoticeStripProps {
  lang: Lang;
  warnings: ContextWarning[];
  compact?: boolean;
}

const WARNING_ICONS: Record<ContextWarningId, typeof Clock> = {
  friday_prayer: Clock,
  ramadan_iftar: Moon,
  rain_delay: CloudRain,
  student_peak: GraduationCap,
  summer_coastal: Sun,
};

export function ContextNoticeStrip({
  lang,
  warnings,
  compact = false,
}: ContextNoticeStripProps) {
  if (warnings.length === 0) return null;

  const ctx = TRANSLATIONS[lang].context;

  return (
    <div
      data-testid="morocco-context-notices"
      className={compact ? 'space-y-1' : 'space-y-1.5'}
    >
      {warnings.map((warning) => {
        const Icon = WARNING_ICONS[warning.id];
        const copy = ctx[warning.id];
        const isWarn = warning.severity === 'warning';

        return (
          <div
            key={warning.id}
            data-testid={`context-warning-${warning.id}`}
            className={`flex items-start gap-2 rounded-md border ${
              compact ? 'px-2.5 py-1.5 text-[10px]' : 'px-2.5 py-2 text-[11px]'
            } ${
              isWarn
                ? 'bg-amber-50/90 border-amber-200/90 text-amber-900 dark:bg-amber-950/45 dark:border-amber-800/70 dark:text-amber-200'
                : 'bg-sky-50/85 border-sky-200/80 text-sky-900 dark:bg-sky-950/40 dark:border-sky-800/70 dark:text-sky-200'
            }`}
          >
            <Icon
              className={`${compact ? 'w-3 h-3 mt-0.5' : 'w-3.5 h-3.5 mt-0.5'} shrink-0 ${
                isWarn
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-sky-600 dark:text-sky-400'
              }`}
              strokeWidth={1.75}
            />
            <div className="min-w-0 leading-snug">
              <span className="font-semibold">{copy.title}</span>
              {copy.desc ? (
                <>
                  <span className="mx-1 opacity-60">·</span>
                  <span className="opacity-90">{copy.desc}</span>
                </>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
