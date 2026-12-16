import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Download,
  Flag,
  Globe,
  Layers,
  Moon,
  PencilRuler,
  Sun,
} from 'lucide-react';
import { getDir, TRANSLATIONS } from '../i18n';
import type { ContactConfig, Lang, Theme } from '../types/transit';
import { ContactFooter } from './ContactFooter';

interface MobileMoreViewProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  theme: Theme;
  onToggleTheme: () => void;
  offlineSupported: boolean;
  isOfflineCached: boolean;
  onOpenOfflineModal: () => void;
  showOsmStops: boolean;
  onToggleOsmStops: () => void;
  osmStopCount: number;
  showInstallButton: boolean;
  onInstallApp: () => void;
  showEditorButton: boolean;
  editorActive: boolean;
  onOpenEditor: () => void;
  showReportButton?: boolean;
  contact?: ContactConfig;
  onOpenReport: () => void;
}

/** Mobile More & Settings screen housing preferences, offline tools, and feedback actions. */
export function MobileMoreView({
  lang,
  onChangeLang,
  theme,
  onToggleTheme,
  offlineSupported,
  isOfflineCached,
  onOpenOfflineModal,
  showOsmStops,
  onToggleOsmStops,
  osmStopCount,
  showInstallButton,
  onInstallApp,
  showEditorButton,
  editorActive,
  onOpenEditor,
  showReportButton = true,
  contact,
  onOpenReport,
}: MobileMoreViewProps) {
  const t = TRANSLATIONS[lang];
  const dir = getDir(lang);
  const ChevronEnd = lang === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <div dir={dir} data-testid="mobile-more-view" className="flex flex-col h-full bg-[#F4F8FB] dark:bg-[#05101C]">
      {/* Page Header */}
      <div className="shrink-0 bg-white dark:bg-[#081828] border-b border-[#DCE6EE] dark:border-[#183550] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo-pin.png"
            alt={t.app.brand}
            className="w-8 h-8 object-contain shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA] truncate">
              {t.more.title}
            </h1>
            <p className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
              {t.app.brand} · {t.app.subtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Scrollable Settings Sections */}
      <div className="flex-1 min-h-0 overflow-y-auto transit-scroll p-3.5 space-y-4">
        {/* Language */}
        <section className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
            {t.more.language}
          </h2>
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <span className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                {t.more.language}
              </span>
            </div>

            <div
              className="inline-flex items-center rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F2F7FA] dark:bg-[#0D2236] p-0.5 shrink-0"
              role="group"
            >
              <button
                type="button"
                dir="ltr"
                onClick={() => onChangeLang('en')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-2xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                {TRANSLATIONS.en.nav.langBadge}
              </button>
              <button
                type="button"
                dir="rtl"
                onClick={() => onChangeLang('ar')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'ar'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-2xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                {TRANSLATIONS.ar.nav.langBadge}
              </button>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
            {t.more.appearance}
          </h2>
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] overflow-hidden">
            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="more-toggle-theme"
              className="w-full p-3 flex items-center justify-between gap-3 text-start hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#EEF5F9] dark:bg-[#0D2236] flex items-center justify-center shrink-0">
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                  ) : (
                    <Moon className="w-4 h-4 text-[#0155A6]" strokeWidth={1.75} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA]">
                    {t.more.appearance}
                  </div>
                  <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC]">
                    {theme === 'dark' ? t.nav.darkTheme : t.nav.lightTheme}
                  </div>
                </div>
              </div>

              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] text-[#041626] dark:text-[#EFF6FA] shrink-0">
                {theme === 'dark' ? t.nav.lightTheme : t.nav.darkTheme}
              </span>
            </button>
          </div>
        </section>

        {/* Map & Offline */}
        <section className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
            {t.more.mapLayers}
          </h2>
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] divide-y divide-[#EEF4F8] dark:divide-[#132B42] overflow-hidden">
            {offlineSupported && (
              <button
                type="button"
                onClick={onOpenOfflineModal}
                data-testid="more-offline-map-btn"
                className="w-full p-3 flex items-center justify-between gap-3 text-start hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isOfflineCached
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#01A069] dark:text-[#34D399]'
                        : 'bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#38BDF8]'
                    }`}
                  >
                    {isOfflineCached ? (
                      <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <CloudDownload className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                      {t.offlineMap.modalTitle}
                    </div>
                    <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
                      {isOfflineCached
                        ? t.offlineMap.statusReadyTitle
                        : t.offlineMap.statusNotReadyTitle}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                      isOfflineCached
                        ? 'bg-emerald-50 border-emerald-200 text-[#01A069] dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-[#34D399]'
                        : 'bg-[#EEF5F9] border-[#DCE6EE] text-[#0155A6] dark:bg-[#0D2236] dark:border-[#183550] dark:text-[#38BDF8]'
                    }`}
                  >
                    {isOfflineCached ? t.offlineMap.readyBadge : t.offlineMap.buttonLabel}
                  </span>
                  <ChevronEnd className="w-4 h-4 text-[#85A3BC]" strokeWidth={1.75} />
                </div>
              </button>
            )}

            <div className="p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                    {t.nav.showOsm}
                  </div>
                  <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] tabular-nums">
                    <span dir="ltr">{osmStopCount}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                dir="ltr"
                aria-checked={showOsmStops}
                aria-label={showOsmStops ? t.nav.hideOsm : t.nav.showOsm}
                data-testid="more-toggle-osm"
                onClick={onToggleOsmStops}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  showOsmStops
                    ? 'bg-[#01A069] border-[#01A069]'
                    : 'bg-[#DCE6EE] dark:bg-[#183550] border-[#CBD8E4] dark:border-[#254E74]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform duration-150 ${
                    showOsmStops ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {showInstallButton && (
              <button
                type="button"
                onClick={onInstallApp}
                data-testid="more-install-btn"
                className="w-full p-3 flex items-center justify-between gap-3 text-start hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#34D399] flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                      {t.pwa.installButton}
                    </div>
                    <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
                      {t.pwa.modalTitle}
                    </div>
                  </div>
                </div>
                <ChevronEnd className="w-4 h-4 text-[#85A3BC] shrink-0" strokeWidth={1.75} />
              </button>
            )}

            {showEditorButton && (
              <button
                type="button"
                onClick={onOpenEditor}
                data-testid="more-editor-btn"
                className="w-full p-3 flex items-center justify-between gap-3 text-start hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <PencilRuler className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                      {t.nav.editor}
                    </div>
                    <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
                      {editorActive ? t.editor.bannerTitle : t.editor.bannerSubtitle}
                    </div>
                  </div>
                </div>
                <ChevronEnd className="w-4 h-4 text-[#85A3BC] shrink-0" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </section>

        {/* Feedback & Info */}
        {showReportButton && (
          <section className="space-y-1.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
              {t.more.support}
            </h2>
            <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] overflow-hidden">
              <button
                type="button"
                onClick={onOpenReport}
                data-testid="more-report-btn"
                className="w-full p-3 flex items-center justify-between gap-3 text-start hover:bg-[#F4F8FB] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Flag className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] truncate">
                      {t.report.modalTitle}
                    </div>
                    <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] truncate">
                      {t.report.modalSubtitle}
                    </div>
                  </div>
                </div>
                <ChevronEnd className="w-4 h-4 text-[#85A3BC] shrink-0" strokeWidth={1.75} />
              </button>
            </div>
          </section>
        )}
      </div>

      <ContactFooter
        lang={lang}
        contact={contact}
        showReport={showReportButton}
        onOpenReport={onOpenReport}
      />
    </div>
  );
}
