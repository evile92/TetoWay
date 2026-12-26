import { Banknote, Landmark, MapPin } from 'lucide-react';
import { formatMad, isArabicScript, TRANSLATIONS } from '../i18n';
import type { BusLine, BusStop, Lang } from '../types/transit';
import type { ResolvedStopLandmark } from '../utils/stopLandmarks';
import { BidiText, LineBadge } from './BidiText';
import { ModalShell } from './ModalShell';

interface ConductorCardModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  line: BusLine;
  targetStop: BusStop;
  landmark?: ResolvedStopLandmark | null;
  totalFareMad?: number;
}

/** High-contrast bilingual card designed to show directly to the bus conductor or driver. */
export function ConductorCardModal({
  open,
  onClose,
  lang,
  line,
  targetStop,
  landmark,
  totalFareMad,
}: ConductorCardModalProps) {
  const c = TRANSLATIONS[lang].conductorCard;
  const currency = TRANSLATIONS[lang].explorer.currency;
  const fare = totalFareMad ?? line.price_mad;
  const arName = targetStop.name_ar.trim();
  const enName = targetStop.name_en.trim();
  const hasDistinctBoth = Boolean(arName && enName && arName.toLowerCase() !== enName.toLowerCase());

  return (
    <ModalShell
      open={open}
      lang={lang}
      titleId="conductor-card-title"
      title={c.modalTitle}
      subtitle={c.modalSubtitle}
      testId="conductor-card-modal"
      icon={
        <div className="w-8 h-8 rounded-lg bg-[#0155A6] dark:bg-[#01A069] text-white inline-flex items-center justify-center shrink-0">
          <MapPin className="w-4 h-4" strokeWidth={1.75} />
        </div>
      }
      onClose={onClose}
    >
      <div className="space-y-3">
        {/* Main high-contrast message card */}
        <div className="rounded-xl border-2 border-[#0155A6]/30 dark:border-[#34D399]/40 bg-[#F4F8FB] dark:bg-[#0D2236] p-4 space-y-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <LineBadge number={line.number} color={line.color} size="lg" />
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#526D82] dark:text-[#85A3BC]">
              {c.tellConductorPrompt}
            </p>

            {/* Primary Arabic stop name for local conductors */}
            {arName ? (
              <div
                dir="rtl"
                className="text-2xl font-bold text-[#041626] dark:text-[#EFF6FA] leading-snug"
              >
                {arName}
              </div>
            ) : null}

            {/* French / English secondary name when distinct or when Arabic missing */}
            {enName && (!arName || hasDistinctBoth) ? (
              <div
                dir={isArabicScript(enName) ? 'rtl' : 'ltr'}
                className={
                  arName
                    ? 'text-base font-semibold text-[#4A657A] dark:text-[#9AB5CA] leading-snug'
                    : 'text-2xl font-bold text-[#041626] dark:text-[#EFF6FA] leading-snug'
                }
              >
                {enName}
              </div>
            ) : null}
          </div>

          {landmark ? (
            <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#081828] border border-[#DCE6EE] dark:border-[#183550] text-xs font-medium text-[#041626] dark:text-[#EFF6FA] max-w-full">
              <Landmark
                className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#34D399] shrink-0"
                strokeWidth={1.75}
              />
              <span className="text-[#526D82] dark:text-[#85A3BC] shrink-0">{c.nearPrefix}</span>
              <BidiText label={landmark.label} className="truncate font-semibold" />
            </div>
          ) : null}
        </div>

        {/* Exact Fare Row */}
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#0B1D2E] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Banknote
              className="w-5 h-5 text-[#01A069] dark:text-[#34D399] shrink-0"
              strokeWidth={1.75}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA]">
                {c.exactFareLabel}
              </div>
              <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC]">
                {c.prepareChangeHint}
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-baseline gap-1 tabular-nums text-[#018A5B] dark:text-[#34D399]">
            <span dir="ltr" className="text-2xl font-bold leading-none">
              {formatMad(fare)}
            </span>
            <span className="text-xs font-semibold">{currency}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 px-4 rounded-lg bg-[#041626] dark:bg-[#01A069] text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
        >
          {TRANSLATIONS[lang].pwa.close}
        </button>
      </div>
    </ModalShell>
  );
}
