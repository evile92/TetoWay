import { CloudUpload, Megaphone, RotateCcw, SlidersHorizontal, Wrench } from 'lucide-react';
import type { AnnouncementType, Lang, NormalizedSiteConfig } from '../../types/transit';
import { DEFAULT_SITE_CONFIG } from '../../utils/siteConfig';
import { ADMIN_LABELS } from './adminTypes';

interface AdminSiteSettingsTabProps {
  lang: Lang;
  mode: 'announcements' | 'settings';
  siteConfig: NormalizedSiteConfig;
  dirty: boolean;
  publishing: boolean;
  onChangeConfig: (next: NormalizedSiteConfig) => void;
  onPublishConfig: () => void;
}

export function AdminSiteSettingsTab({
  lang,
  mode,
  siteConfig,
  dirty,
  publishing,
  onChangeConfig,
  onPublishConfig,
}: AdminSiteSettingsTabProps) {
  const annCopy = ADMIN_LABELS[lang].announcements;
  const setCopy = ADMIN_LABELS[lang].settings;

  if (mode === 'announcements') {
    const bannerPreviewText =
      lang === 'ar'
        ? siteConfig.announcement.text_ar || siteConfig.announcement.text_en
        : siteConfig.announcement.text_en || siteConfig.announcement.text_ar;

    return (
      <div className="space-y-5 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
              {annCopy.title}
            </h2>
            <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">
              {annCopy.subtitle}
            </p>
          </div>

          {dirty && (
            <button
              type="button"
              onClick={onPublishConfig}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{annCopy.publishBtn}</span>
            </button>
          )}
        </div>

        {/* Public Announcement Banner */}
        <section className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Megaphone className="w-4 h-4 text-[#0155A6] dark:text-[#34D399]" strokeWidth={1.75} />
            <h3>{annCopy.bannerCardTitle}</h3>
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs font-semibold">{annCopy.bannerEnabled}</span>
            <input
              type="checkbox"
              checked={siteConfig.announcement.enabled}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  announcement: {
                    ...siteConfig.announcement,
                    enabled: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 accent-[#0155A6] dark:accent-[#01A069]"
            />
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#4A657A] dark:text-[#85A3BC]">
              {annCopy.bannerType}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['info', 'success', 'warning'] as AnnouncementType[]).map((typeOption) => (
                <button
                  key={typeOption}
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      ...siteConfig,
                      announcement: {
                        ...siteConfig.announcement,
                        type: typeOption,
                      },
                    })
                  }
                  className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    siteConfig.announcement.type === typeOption
                      ? 'border-[#0155A6] dark:border-[#34D399] bg-[#EEF5F9] dark:bg-[#0D2236] text-[#0155A6] dark:text-[#34D399]'
                      : 'border-[#DCE6EE] dark:border-[#183550] text-[#4A657A] dark:text-[#85A3BC]'
                  }`}
                >
                  {typeOption === 'info'
                    ? annCopy.typeInfo
                    : typeOption === 'success'
                      ? annCopy.typeSuccess
                      : annCopy.typeWarning}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                {annCopy.bannerAr}
              </span>
              <textarea
                dir="rtl"
                rows={3}
                value={siteConfig.announcement.text_ar}
                onChange={(e) =>
                  onChangeConfig({
                    ...siteConfig,
                    announcement: {
                      ...siteConfig.announcement,
                      text_ar: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] resize-none"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                {annCopy.bannerEn}
              </span>
              <textarea
                dir="ltr"
                rows={3}
                value={siteConfig.announcement.text_en}
                onChange={(e) =>
                  onChangeConfig({
                    ...siteConfig,
                    announcement: {
                      ...siteConfig.announcement,
                      text_en: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] resize-none"
              />
            </label>
          </div>

          {bannerPreviewText.trim() && (
            <div className="space-y-1.5 pt-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#526D82] dark:text-[#85A3BC]">
                {annCopy.previewTitle}
              </span>
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium flex items-center gap-2 ${
                  siteConfig.announcement.type === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-200'
                    : siteConfig.announcement.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800/70 dark:text-emerald-200'
                      : 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/60 dark:border-sky-800/70 dark:text-sky-200'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{bannerPreviewText}</span>
              </div>
            </div>
          )}
        </section>

        {/* Maintenance Mode */}
        <section className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
            <h3>{annCopy.maintenanceCardTitle}</h3>
          </div>

          <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
            {annCopy.maintenanceWarning}
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs font-semibold">{annCopy.maintenanceEnabled}</span>
            <input
              type="checkbox"
              checked={siteConfig.maintenance.enabled}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  maintenance: {
                    ...siteConfig.maintenance,
                    enabled: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 accent-amber-600"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                {annCopy.maintenanceAr}
              </span>
              <textarea
                dir="rtl"
                rows={3}
                value={siteConfig.maintenance.message_ar}
                onChange={(e) =>
                  onChangeConfig({
                    ...siteConfig,
                    maintenance: {
                      ...siteConfig.maintenance,
                      message_ar: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] resize-none"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
                {annCopy.maintenanceEn}
              </span>
              <textarea
                dir="ltr"
                rows={3}
                value={siteConfig.maintenance.message_en}
                onChange={(e) =>
                  onChangeConfig({
                    ...siteConfig,
                    maintenance: {
                      ...siteConfig.maintenance,
                      message_en: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] resize-none"
              />
            </label>
          </div>
        </section>
      </div>
    );
  }

  const featureRows: Array<{
    key: keyof NormalizedSiteConfig['features'];
    label: string;
    desc: string;
  }> = [
    {
      key: 'offline_map_enabled',
      label: setCopy.featOfflineMap,
      desc: setCopy.featOfflineMapDesc,
    },
    {
      key: 'report_issue_enabled',
      label: setCopy.featReportIssue,
      desc: setCopy.featReportIssueDesc,
    },
    {
      key: 'ride_mode_enabled',
      label: setCopy.featRideMode,
      desc: setCopy.featRideModeDesc,
    },
    {
      key: 'trip_planner_enabled',
      label: setCopy.featTripPlanner,
      desc: setCopy.featTripPlannerDesc,
    },
    {
      key: 'live_radar_enabled',
      label: setCopy.featLiveRadar,
      desc: setCopy.featLiveRadarDesc,
    },
  ];

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
            {setCopy.title}
          </h2>
          <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">{setCopy.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                ...siteConfig,
                contact: { ...DEFAULT_SITE_CONFIG.contact },
                features: { ...DEFAULT_SITE_CONFIG.features },
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{setCopy.resetDefaultsBtn}</span>
          </button>

          {dirty && (
            <button
              type="button"
              onClick={onPublishConfig}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{setCopy.publishBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Contact & Footer Labels */}
      <section className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <SlidersHorizontal
            className="w-4 h-4 text-[#0155A6] dark:text-[#34D399]"
            strokeWidth={1.75}
          />
          <h3>{setCopy.contactCardTitle}</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
              {setCopy.emailLabel}
            </span>
            <input
              type="email"
              dir="ltr"
              value={siteConfig.contact.email}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  contact: { ...siteConfig.contact, email: e.target.value },
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
              {setCopy.githubLabel}
            </span>
            <input
              type="url"
              dir="ltr"
              value={siteConfig.contact.github_url}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  contact: { ...siteConfig.contact, github_url: e.target.value },
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
              {setCopy.updatedArLabel}
            </span>
            <input
              type="text"
              dir="rtl"
              value={siteConfig.contact.updated_label_ar}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  contact: { ...siteConfig.contact, updated_label_ar: e.target.value },
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-[#4A657A] dark:text-[#85A3BC]">
              {setCopy.updatedEnLabel}
            </span>
            <input
              type="text"
              dir="ltr"
              value={siteConfig.contact.updated_label_en}
              onChange={(e) =>
                onChangeConfig({
                  ...siteConfig,
                  contact: { ...siteConfig.contact, updated_label_en: e.target.value },
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
            />
          </label>
        </div>
      </section>

      {/* Feature Flags */}
      <section className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] divide-y divide-[#EEF4F8] dark:divide-[#132B42] overflow-hidden">
        <div className="px-4 py-3 text-sm font-bold">{setCopy.featuresCardTitle}</div>
        {featureRows.map((row) => {
          const enabled = siteConfig.features[row.key];
          return (
            <div
              key={row.key}
              className="px-4 py-3 flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold">{row.label}</div>
                <div className="text-[11px] text-[#526D82] dark:text-[#85A3BC] mt-0.5">
                  {row.desc}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                dir="ltr"
                aria-checked={enabled}
                onClick={() =>
                  onChangeConfig({
                    ...siteConfig,
                    features: {
                      ...siteConfig.features,
                      [row.key]: !enabled,
                    },
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  enabled
                    ? 'bg-[#01A069] border-[#01A069]'
                    : 'bg-[#DCE6EE] dark:bg-[#183550] border-[#CBD8E4] dark:border-[#254E74]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform duration-150 ${
                    enabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </section>
    </div>
  );
}
