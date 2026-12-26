import type { NormalizedSiteConfig, SiteConfig } from '../types/transit';

export const DEFAULT_SITE_CONFIG: NormalizedSiteConfig = {
  announcement: {
    enabled: false,
    type: 'info',
    text_en: '',
    text_ar: '',
  },
  maintenance: {
    enabled: false,
    message_en: 'TetoWay is currently undergoing scheduled maintenance. Please check back shortly.',
    message_ar: 'منصة تيتوواي تخضع حالياً لصيانة مجدولة، سنعود للعمل خلال لحظات.',
  },
  contact: {
    email: 'abdelwahab.kahoch@gmail.com',
    github_url: 'https://github.com/evile92',
    updated_label_en: 'Updated Dec 2026',
    updated_label_ar: 'آخر مراجعة: ديسمبر 2026',
  },
  features: {
    offline_map_enabled: true,
    report_issue_enabled: true,
    ride_mode_enabled: true,
    trip_planner_enabled: true,
    live_radar_enabled: true,
  },
};

/** Merge partial or legacy site-config JSON into a complete, crash-safe SiteConfig object. */
export function normalizeSiteConfig(
  raw: Partial<SiteConfig> | null | undefined,
): NormalizedSiteConfig {
  const announcement = raw?.announcement;
  const maintenance = raw?.maintenance;
  const contact = raw?.contact;
  const features = raw?.features;

  return {
    announcement: {
      enabled: Boolean(announcement?.enabled),
      type:
        announcement?.type === 'warning' ||
        announcement?.type === 'success' ||
        announcement?.type === 'info'
          ? announcement.type
          : DEFAULT_SITE_CONFIG.announcement.type,
      text_en:
        typeof announcement?.text_en === 'string'
          ? announcement.text_en
          : DEFAULT_SITE_CONFIG.announcement.text_en,
      text_ar:
        typeof announcement?.text_ar === 'string'
          ? announcement.text_ar
          : DEFAULT_SITE_CONFIG.announcement.text_ar,
    },
    maintenance: {
      enabled: Boolean(maintenance?.enabled),
      message_en:
        typeof maintenance?.message_en === 'string' && maintenance.message_en.trim()
          ? maintenance.message_en
          : DEFAULT_SITE_CONFIG.maintenance.message_en,
      message_ar:
        typeof maintenance?.message_ar === 'string' && maintenance.message_ar.trim()
          ? maintenance.message_ar
          : DEFAULT_SITE_CONFIG.maintenance.message_ar,
    },
    contact: {
      email:
        typeof contact?.email === 'string' && contact.email.trim()
          ? contact.email.trim()
          : DEFAULT_SITE_CONFIG.contact.email,
      github_url:
        typeof contact?.github_url === 'string' && contact.github_url.trim()
          ? contact.github_url.trim()
          : DEFAULT_SITE_CONFIG.contact.github_url,
      updated_label_en:
        typeof contact?.updated_label_en === 'string' && contact.updated_label_en.trim()
          ? contact.updated_label_en
          : DEFAULT_SITE_CONFIG.contact.updated_label_en,
      updated_label_ar:
        typeof contact?.updated_label_ar === 'string' && contact.updated_label_ar.trim()
          ? contact.updated_label_ar
          : DEFAULT_SITE_CONFIG.contact.updated_label_ar,
    },
    features: {
      offline_map_enabled:
        typeof features?.offline_map_enabled === 'boolean'
          ? features.offline_map_enabled
          : DEFAULT_SITE_CONFIG.features.offline_map_enabled,
      report_issue_enabled:
        typeof features?.report_issue_enabled === 'boolean'
          ? features.report_issue_enabled
          : DEFAULT_SITE_CONFIG.features.report_issue_enabled,
      ride_mode_enabled:
        typeof features?.ride_mode_enabled === 'boolean'
          ? features.ride_mode_enabled
          : DEFAULT_SITE_CONFIG.features.ride_mode_enabled,
      trip_planner_enabled:
        typeof features?.trip_planner_enabled === 'boolean'
          ? features.trip_planner_enabled
          : DEFAULT_SITE_CONFIG.features.trip_planner_enabled,
      live_radar_enabled:
        typeof features?.live_radar_enabled === 'boolean'
          ? features.live_radar_enabled
          : DEFAULT_SITE_CONFIG.features.live_radar_enabled,
    },
  };
}
