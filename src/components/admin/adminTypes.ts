import type { Lang } from '../../types/transit';

export type AdminSection =
  | 'overview'
  | 'lines'
  | 'announcements'
  | 'settings'
  | 'landmarks'
  | 'reports';

export type StatsRange = '7d' | '30d' | 'all';

export interface DailySeriesPoint {
  date: string;
  visitors: number;
  views: number;
}

export interface TopLineStat {
  line_number: string;
  views: number;
}

export interface RecentAnalyticsEvent {
  created_at: string;
  event_type: 'pageview' | 'line_view' | 'trip_plan' | 'near_me' | 'ride_start';
  lang: 'ar' | 'en' | null;
  device: 'mobile' | 'desktop' | null;
  line_number: string | null;
}

export interface AnalyticsStats {
  todayVisitors: number;
  todayViews: number;
  last7dVisitors: number;
  last7dViews: number;
  totalVisitors: number;
  totalViews: number;
  allTimeViews: number;
  dailySeries: DailySeriesPoint[];
  topLines: TopLineStat[];
  devices: {
    mobile: number;
    desktop: number;
  };
  languages: {
    ar: number;
    en: number;
  };
  featureUsage: {
    tripPlans: number;
    nearMe: number;
    rideStarts: number;
  };
  recentEvents: RecentAnalyticsEvent[];
}

export interface AnalyticsStatsResponse {
  configured: boolean;
  range?: StatsRange;
  stats?: AnalyticsStats;
  error?: string;
}

export const SUPABASE_SETUP_SQL = `-- TetoWay Anonymous Analytics Schema for Supabase
-- Run this once in Supabase -> SQL Editor -> New Query

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  event_type TEXT NOT NULL CHECK (
    event_type IN ('pageview', 'line_view', 'trip_plan', 'near_me', 'ride_start')
  ),
  visitor_hash TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  lang TEXT CHECK (lang IN ('ar', 'en')),
  device TEXT CHECK (device IN ('mobile', 'desktop')),
  line_number TEXT,
  referrer TEXT
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at
  ON public.analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type_created_at
  ON public.analytics_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_line_number
  ON public.analytics_events (line_number)
  WHERE line_number IS NOT NULL;

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;`;

interface AdminCopy {
  brandTitle: string;
  brandSubtitle: string;
  viewPublicSite: string;
  signOut: string;
  verifying: string;
  authTitle: string;
  authSubtitle: string;
  tokenLabel: string;
  tokenPlaceholder: string;
  tokenHelp: string;
  createTokenLink: string;
  unlockBtn: string;
  unlockingBtn: string;
  errInvalidToken: string;
  errNoWriteAccess: string;
  errNetwork: string;
  loadingWorkspace: string;
  unsavedChanges: string;
  publishAllBtn: string;
  publishing: string;
  publishSuccess: string;
  publishError: string;
  nav: Record<AdminSection, string>;
  overview: {
    title: string;
    subtitle: string;
    refresh: string;
    range7d: string;
    range30d: string;
    rangeAll: string;
    todayVisitors: string;
    todayViewsSuffix: string;
    weekVisitors: string;
    rangeViews: string;
    allTimeSuffix: string;
    networkSummary: string;
    stopsSuffix: string;
    dailyChartTitle: string;
    dailyChartSubtitle: string;
    visitorsLegend: string;
    viewsLegend: string;
    noTrafficYet: string;
    topLinesTitle: string;
    topLinesEmpty: string;
    viewsUnit: string;
    audienceTitle: string;
    mobileLabel: string;
    desktopLabel: string;
    arabicLabel: string;
    englishLabel: string;
    featureUsageTitle: string;
    tripPlansLabel: string;
    nearMeLabel: string;
    rideStartsLabel: string;
    recentCommitsTitle: string;
    recentEventsTitle: string;
    noCommits: string;
    noEvents: string;
    setupTitle: string;
    setupSubtitle: string;
    setupStep1: string;
    setupStep2: string;
    setupStep3: string;
    copySql: string;
    copiedSql: string;
    envVarsLabel: string;
    statsLoadError: string;
    privacyNote: string;
  };
  lines: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    filterAll: string;
    filterUrban: string;
    filterRegional: string;
    addLineBtn: string;
    exportJsonBtn: string;
    publishBtn: string;
    colNumber: string;
    colRoute: string;
    colCategory: string;
    colFare: string;
    colHours: string;
    colFreq: string;
    colStops: string;
    colActions: string;
    editBtn: string;
    mapEditBtn: string;
    deleteBtn: string;
    confirmDeletePrefix: string;
    cancelBtn: string;
    emptySearch: string;
    modalEditTitle: string;
    modalNewTitle: string;
    fieldNumber: string;
    fieldCategory: string;
    fieldColor: string;
    fieldFare: string;
    fieldFrequency: string;
    fieldFirstDep: string;
    fieldLastDep: string;
    fieldOrigin: string;
    fieldDestination: string;
    stopsSectionTitle: string;
    addStopBtn: string;
    stopNameEn: string;
    stopNameAr: string;
    stopHubKey: string;
    noHubOption: string;
    stopLat: string;
    stopLng: string;
    saveModalBtn: string;
    numberRequiredErr: string;
    mapEditorTitle: string;
    cancelAddStopBtn: string;
    closeMapEditorBtn: string;
    stopInsertedMsg: string;
  };
  announcements: {
    title: string;
    subtitle: string;
    bannerCardTitle: string;
    bannerEnabled: string;
    bannerType: string;
    typeInfo: string;
    typeSuccess: string;
    typeWarning: string;
    bannerAr: string;
    bannerEn: string;
    previewTitle: string;
    maintenanceCardTitle: string;
    maintenanceWarning: string;
    maintenanceEnabled: string;
    maintenanceAr: string;
    maintenanceEn: string;
    publishBtn: string;
  };
  settings: {
    title: string;
    subtitle: string;
    contactCardTitle: string;
    emailLabel: string;
    githubLabel: string;
    updatedEnLabel: string;
    updatedArLabel: string;
    featuresCardTitle: string;
    featOfflineMap: string;
    featOfflineMapDesc: string;
    featReportIssue: string;
    featReportIssueDesc: string;
    featRideMode: string;
    featRideModeDesc: string;
    featTripPlanner: string;
    featTripPlannerDesc: string;
    featLiveRadar: string;
    featLiveRadarDesc: string;
    resetDefaultsBtn: string;
    publishBtn: string;
  };
  landmarks: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    addBtn: string;
    patternLabel: string;
    enLabel: string;
    arLabel: string;
    deleteBtn: string;
    publishBtn: string;
    emptyState: string;
    patternPlaceholder: string;
    enPlaceholder: string;
    arPlaceholder: string;
  };
  reports: {
    title: string;
    subtitle: string;
    filterOpen: string;
    filterClosed: string;
    filterAll: string;
    refreshBtn: string;
    openGithubBtn: string;
    emptyOpen: string;
    emptyAll: string;
    stateOpen: string;
    stateClosed: string;
    closeIssueBtn: string;
    reopenIssueBtn: string;
    viewOnGithub: string;
    loadError: string;
    byUser: string;
  };
}

export const ADMIN_LABELS: Record<Lang, AdminCopy> = {
  ar: {
    brandTitle: 'لوحة تحكم تيتوواي',
    brandSubtitle: 'إدارة المنصة والإحصائيات',
    viewPublicSite: 'عرض المنصة',
    signOut: 'تسجيل الخروج',
    verifying: 'جارٍ التحقق من الصلاحيات...',
    authTitle: 'الدخول إلى لوحة الإدارة',
    authSubtitle: 'استخدم رمز GitHub PAT الذي يملك صلاحية التعديل على مستودع TetoWay.',
    tokenLabel: 'رمز الوصول الشخصي (GitHub Token)',
    tokenPlaceholder: 'github_pat_... أو ghp_...',
    tokenHelp: 'يُحفظ الرمز محلياً في متصفحك فقط، ويُستخدم لحفظ التعديلات في GitHub وقراءة إحصائيات الزوار.',
    createTokenLink: 'إنشاء رمز جديد من GitHub',
    unlockBtn: 'دخول للوحة التحكم',
    unlockingBtn: 'جارٍ التحقق...',
    errInvalidToken: 'الرمز غير صالح أو منتهي الصلاحية.',
    errNoWriteAccess: 'هذا الرمز لا يملك صلاحية الكتابة على مستودع TetoWay.',
    errNetwork: 'تعذر الاتصال بخادم GitHub. تحقق من الإنترنت وحاول مجدداً.',
    loadingWorkspace: 'جارٍ تحميل أحدث البيانات من GitHub...',
    unsavedChanges: 'تعديلات غير منشورة',
    publishAllBtn: 'نشر التعديلات على المنصة',
    publishing: 'جارٍ النشر...',
    publishSuccess: 'تم نشر التعديلات بنجاح! سيظهر التحديث على المنصة خلال نحو دقيقة.',
    publishError: 'فشل النشر إلى GitHub. تحقق من الصلاحية أو أعد المحاولة.',
    nav: {
      overview: 'الزوار والإحصائيات',
      lines: 'الخطوط والمحطات',
      announcements: 'الإعلانات والصيانة',
      settings: 'إعدادات المنصة',
      landmarks: 'المعالم والبحث',
      reports: 'بلاغات المستخدمين',
    },
    overview: {
      title: 'إحصائيات الزوار والاستخدام',
      subtitle: 'متابعة عدد الزوار اليومي، الخطوط الأكثر تصفحاً، ونشاط المنصة',
      refresh: 'تحديث',
      range7d: '7 أيام',
      range30d: '30 يوماً',
      rangeAll: 'الكل',
      todayVisitors: 'زوار اليوم (فريد)',
      todayViewsSuffix: 'زيارة صفحة',
      weekVisitors: 'زوار آخر 7 أيام',
      rangeViews: 'مشاهدات الفترة',
      allTimeSuffix: 'إجمالي منذ التأسيس:',
      networkSummary: 'الشبكة النشطة',
      stopsSuffix: 'محطة مسجلة',
      dailyChartTitle: 'الزوار والمشاهدات اليومية',
      dailyChartSubtitle: 'الأعمدة الداكنة للزوار الفريدين يومياً، والفاتحة لإجمالي الزيارات',
      visitorsLegend: 'زوار فريدون',
      viewsLegend: 'زيارات الصفحات',
      noTrafficYet: 'لا توجد زيارات مسجلة في هذه الفترة بعد.',
      topLinesTitle: 'أكثر الخطوط تصفحاً',
      topLinesEmpty: 'لم يتم تسجيل تصفح خطوط بعد.',
      viewsUnit: 'مشاهدة',
      audienceTitle: 'الأجهزة واللغات',
      mobileLabel: 'الهاتف',
      desktopLabel: 'الحاسوب',
      arabicLabel: 'العربية',
      englishLabel: 'الإنجليزية',
      featureUsageTitle: 'استخدام أدوات المنصة',
      tripPlansLabel: 'عمليات تخطيط رحلة',
      nearMeLabel: 'تحديد أقرب محطة',
      rideStartsLabel: 'تفعيل مرافقة الرحلة',
      recentCommitsTitle: 'آخر تحديثات المنصة (GitHub)',
      recentEventsTitle: 'أحدث الأنشطة المسجلة',
      noCommits: 'لا توجد تعديلات حديثة.',
      noEvents: 'لا توجد أحداث حديثة.',
      setupTitle: 'ربط إحصائيات Supabase لم يكتمل بعد',
      setupSubtitle: 'الأقسام الأخرى تعمل بالكامل الآن. لتفعيل عداد الزوار الحقيقي داخل هذه اللوحة اتبع هذه الخطوات الثلاث:',
      setupStep1: 'انسخ كود SQL أدناه وشغّله مرة واحدة في Supabase -> SQL Editor.',
      setupStep2: 'أضف المتغيرين في Vercel -> Project Settings -> Environment Variables ثم أعد النشر:',
      setupStep3: 'بعد إعادة النشر ستظهر أعداد الزوار والرسوم البيانية هنا تلقائياً.',
      copySql: 'نسخ كود SQL',
      copiedSql: 'تم نسخ الكود',
      envVarsLabel: 'المتغيرات المطلوبة في Vercel:',
      statsLoadError: 'تعذر تحميل الإحصائيات من الخادم.',
      privacyNote: 'العدّ مجهول الهوية يومياً ولا يخزّن عناوين IP أو ملفات تتبع.',
    },
    lines: {
      title: 'إدارة الخطوط والمحطات',
      subtitle: 'تعديل الأسعار، أوقات العمل، الألوان، المحطات، أو إضافة خطوط جديدة',
      searchPlaceholder: 'ابحث برقم الخط أو اسم المحطة...',
      filterAll: 'الكل',
      filterUrban: 'داخل المدينة',
      filterRegional: 'النواحي',
      addLineBtn: 'إضافة خط جديد',
      exportJsonBtn: 'تنزيل نسخة JSON',
      publishBtn: 'نشر تعديلات الخطوط',
      colNumber: 'الخط',
      colRoute: 'المسار',
      colCategory: 'الفئة',
      colFare: 'التعريفة',
      colHours: 'أوقات العمل',
      colFreq: 'التردد',
      colStops: 'المحطات',
      colActions: 'إجراءات',
      editBtn: 'تعديل',
      mapEditBtn: 'على الخريطة',
      deleteBtn: 'حذف',
      confirmDeletePrefix: 'حذف الخط',
      cancelBtn: 'إلغاء',
      emptySearch: 'لا توجد خطوط تطابق البحث الحالي.',
      modalEditTitle: 'تعديل بيانات الخط',
      modalNewTitle: 'إنشاء خط حافلة جديد',
      fieldNumber: 'رقم الخط (مثال: 38 أو B1)',
      fieldCategory: 'نوع الخط',
      fieldColor: 'اللون على الخريطة',
      fieldFare: 'التعريفة (درهم)',
      fieldFrequency: 'التردد (بالدقائق)',
      fieldFirstDep: 'أول انطلاق',
      fieldLastDep: 'آخر انطلاق',
      fieldOrigin: 'محطة الانطلاق الرئيسية',
      fieldDestination: 'محطة الوصول الرئيسية',
      stopsSectionTitle: 'قائمة محطات الخط',
      addStopBtn: 'إضافة محطة',
      stopNameEn: 'الاسم بالإنجليزية',
      stopNameAr: 'الاسم بالعربية',
      stopHubKey: 'ربط بقطب رئيسي',
      noHubOption: 'بدون قطب',
      stopLat: 'خط العرض (Lat)',
      stopLng: 'خط الطول (Lng)',
      saveModalBtn: 'حفظ التعديلات محلياً',
      numberRequiredErr: 'يرجى إدخال رقم الخط.',
      mapEditorTitle: 'محرر المسار على الخريطة',
      cancelAddStopBtn: 'إلغاء النقر',
      closeMapEditorBtn: 'إغلاق',
      stopInsertedMsg: 'تمت إضافة المحطة. اسحب الدبابيس أو أعد محاذاة المسار ثم انشر التعديلات.',
    },
    announcements: {
      title: 'الإعلانات ووضع الصيانة',
      subtitle: 'إظهار شريط تنبيه أعلى المنصة أو تفعيل صفحة الصيانة المؤقتة للزوار',
      bannerCardTitle: 'شريط الإعلان العام',
      bannerEnabled: 'تفعيل شريط الإعلان للزوار',
      bannerType: 'نوع التنبيه',
      typeInfo: 'معلومة (أزرق)',
      typeSuccess: 'تحديث إيجابي (أخضر)',
      typeWarning: 'تنبيه هام (أصفر)',
      bannerAr: 'نص الإعلان بالعربية',
      bannerEn: 'نص الإعلان بالإنجليزية',
      previewTitle: 'معاينة حية للشريط',
      maintenanceCardTitle: 'وضع الصيانة المؤقت',
      maintenanceWarning: 'عند التفعيل، سيرى الزوار شاشة الصيانة بدلاً من الخريطة، بينما تبقى لوحة /admin متاحة لك لإيقافه لاحقاً.',
      maintenanceEnabled: 'تفعيل وضع الصيانة للمنصة',
      maintenanceAr: 'رسالة الصيانة بالعربية',
      maintenanceEn: 'رسالة الصيانة بالإنجليزية',
      publishBtn: 'نشر الإعدادات',
    },
    settings: {
      title: 'إعدادات المنصة العامة',
      subtitle: 'تحديث بيانات التواصل والتذييل والتحكم في تفعيل أو إخفاء ميزات المنصة',
      contactCardTitle: 'معلومات التواصل والتذييل',
      emailLabel: 'البريد الإلكتروني للتواصل والبلاغات',
      githubLabel: 'رابط حساب GitHub',
      updatedEnLabel: 'عبارة آخر تحديث (بالإنجليزية)',
      updatedArLabel: 'عبارة آخر تحديث (بالعربية)',
      featuresCardTitle: 'تفعيل وإخفاء الميزات',
      featOfflineMap: 'خريطة بدون إنترنت (Offline Map)',
      featOfflineMapDesc: 'إظهار زر تحميل الخريطة للاستخدام بدون اتصال',
      featReportIssue: 'زر الإبلاغ عن الأخطاء',
      featReportIssueDesc: 'إظهار أزرار التبليغ في التذييل وتفاصيل الخطوط',
      featRideMode: 'وضع مرافقة الرحلة (Ride Mode)',
      featRideModeDesc: 'تنبيهات الوصول الصوتية وتتبع GPS أثناء الركوب',
      featTripPlanner: 'مخطط الرحلات الذكي',
      featTripPlannerDesc: 'إظهار تبويب البحث عن المسار بين نقطتين',
      featLiveRadar: 'رادار الحافلات المجتمعي',
      featLiveRadarDesc: 'إتاحة مشاركة موقع الحافلة وتبليغات الركاب الحية',
      resetDefaultsBtn: 'استعادة القيم الافتراضية',
      publishBtn: 'نشر الإعدادات',
    },
    landmarks: {
      title: 'إدارة المعالم ومرادفات البحث',
      subtitle: 'تحسين نتائج البحث عند كتابة أسماء المدارس، المستشفيات، والأحياء المعروفة',
      searchPlaceholder: 'ابحث في المعالم...',
      addBtn: 'إضافة معلم جديد',
      patternLabel: 'كلمة البحث المطابقة (لاتيني صغير)',
      enLabel: 'الاسم بالإنجليزية',
      arLabel: 'الاسم بالعربية',
      deleteBtn: 'حذف',
      publishBtn: 'نشر المعالم إلى GitHub',
      emptyState: 'لا توجد معالم مطابقة لبحثك.',
      patternPlaceholder: 'مثال: marjane أو hopital civil',
      enPlaceholder: 'Marjane Tetouan',
      arPlaceholder: 'مرجان تطوان',
    },
    reports: {
      title: 'بلاغات وملاحظات المستخدمين',
      subtitle: 'متابعة البلاغات المرسلة عبر GitHub Issues وإغلاقها بعد المعالجة',
      filterOpen: 'المفتوحة',
      filterClosed: 'المغلقة',
      filterAll: 'الكل',
      refreshBtn: 'تحديث',
      openGithubBtn: 'فتح على GitHub',
      emptyOpen: 'لا توجد بلاغات مفتوحة حالياً.',
      emptyAll: 'لا توجد بلاغات في هذه القائمة.',
      stateOpen: 'مفتوح',
      stateClosed: 'مغلق',
      closeIssueBtn: 'إغلاق البلاغ',
      reopenIssueBtn: 'إعادة فتح',
      viewOnGithub: 'التفاصيل',
      loadError: 'تعذر جلب البلاغات من GitHub.',
      byUser: 'بواسطة',
    },
  },
  en: {
    brandTitle: 'TetoWay Admin',
    brandSubtitle: 'Platform Control & Analytics',
    viewPublicSite: 'View Site',
    signOut: 'Sign out',
    verifying: 'Verifying repository access...',
    authTitle: 'Sign in to Admin Dashboard',
    authSubtitle: 'Enter a GitHub Personal Access Token with write access to evile92/TetoWay.',
    tokenLabel: 'GitHub Personal Access Token',
    tokenPlaceholder: 'github_pat_... or ghp_...',
    tokenHelp: 'Stored locally in your browser only. Used to publish updates to GitHub and authenticate analytics queries.',
    createTokenLink: 'Create fine-grained token on GitHub',
    unlockBtn: 'Unlock Dashboard',
    unlockingBtn: 'Verifying...',
    errInvalidToken: 'Token is invalid or expired.',
    errNoWriteAccess: 'This token does not have write permission on evile92/TetoWay.',
    errNetwork: 'Could not reach GitHub API. Check your connection and retry.',
    loadingWorkspace: 'Loading latest data from GitHub...',
    unsavedChanges: 'Unsaved changes',
    publishAllBtn: 'Publish Changes to GitHub',
    publishing: 'Publishing...',
    publishSuccess: 'Changes committed to GitHub. Vercel will deploy live in ~1 minute.',
    publishError: 'Failed to publish to GitHub. Check token permissions and retry.',
    nav: {
      overview: 'Analytics & Overview',
      lines: 'Lines & Stops',
      announcements: 'Banners & Maintenance',
      settings: 'Platform Settings',
      landmarks: 'Search Landmarks',
      reports: 'User Reports',
    },
    overview: {
      title: 'Visitor & Usage Analytics',
      subtitle: 'Daily unique visitors, pageviews, top bus lines, and platform activity',
      refresh: 'Refresh',
      range7d: '7 days',
      range30d: '30 days',
      rangeAll: 'All time',
      todayVisitors: "Today's Visitors",
      todayViewsSuffix: 'pageviews',
      weekVisitors: 'Last 7 Days Visitors',
      rangeViews: 'Period Pageviews',
      allTimeSuffix: 'All-time:',
      networkSummary: 'Active Network',
      stopsSuffix: 'stops mapped',
      dailyChartTitle: 'Daily Visitors & Pageviews',
      dailyChartSubtitle: 'Solid bars show unique daily visitors; soft bars show total pageviews',
      visitorsLegend: 'Unique visitors',
      viewsLegend: 'Pageviews',
      noTrafficYet: 'No visits recorded in this date range yet.',
      topLinesTitle: 'Most Viewed Lines',
      topLinesEmpty: 'No line views recorded yet.',
      viewsUnit: 'views',
      audienceTitle: 'Devices & Languages',
      mobileLabel: 'Mobile',
      desktopLabel: 'Desktop',
      arabicLabel: 'Arabic',
      englishLabel: 'English',
      featureUsageTitle: 'Feature Engagement',
      tripPlansLabel: 'Trip plans computed',
      nearMeLabel: 'Near Me lookups',
      rideStartsLabel: 'Ride Mode sessions',
      recentCommitsTitle: 'Recent Platform Commits',
      recentEventsTitle: 'Latest Tracked Activity',
      noCommits: 'No recent commits.',
      noEvents: 'No recent events.',
      setupTitle: 'Connect Supabase Analytics',
      setupSubtitle: 'Everything else in /admin works right now. To display live visitor counts here, complete these 3 quick steps:',
      setupStep1: 'Run the SQL schema once in Supabase -> SQL Editor -> New Query:',
      setupStep2: 'Add these two Environment Variables in Vercel -> Project Settings and redeploy:',
      setupStep3: 'Once redeployed, visitor counts and charts populate automatically.',
      copySql: 'Copy SQL Script',
      copiedSql: 'SQL Copied',
      envVarsLabel: 'Required Vercel Environment Variables:',
      statsLoadError: 'Could not load analytics from the server.',
      privacyNote: 'Daily-salted anonymous visitor hashing; no IP addresses or cookies stored.',
    },
    lines: {
      title: 'Bus Lines & Stops Manager',
      subtitle: 'Update fares, hours, colors, stops, or add and remove routes',
      searchPlaceholder: 'Search by line number or hub...',
      filterAll: 'All',
      filterUrban: 'Urban',
      filterRegional: 'Regional',
      addLineBtn: 'Add New Line',
      exportJsonBtn: 'Export JSON',
      publishBtn: 'Publish Lines to GitHub',
      colNumber: 'Line',
      colRoute: 'Route',
      colCategory: 'Category',
      colFare: 'Fare',
      colHours: 'Hours',
      colFreq: 'Freq',
      colStops: 'Stops',
      colActions: 'Actions',
      editBtn: 'Edit',
      mapEditBtn: 'Map Editor',
      deleteBtn: 'Delete',
      confirmDeletePrefix: 'Delete Line',
      cancelBtn: 'Cancel',
      emptySearch: 'No lines match your current filter.',
      modalEditTitle: 'Edit Bus Line',
      modalNewTitle: 'Create Bus Line',
      fieldNumber: 'Line Number (e.g. 38 or B1)',
      fieldCategory: 'Category',
      fieldColor: 'Route Color',
      fieldFare: 'Fare (MAD)',
      fieldFrequency: 'Frequency (mins)',
      fieldFirstDep: 'First Departure',
      fieldLastDep: 'Last Departure',
      fieldOrigin: 'Origin Hub',
      fieldDestination: 'Destination Hub',
      stopsSectionTitle: 'Line Stops',
      addStopBtn: 'Add Stop',
      stopNameEn: 'English Name',
      stopNameAr: 'Arabic Name',
      stopHubKey: 'Hub Link',
      noHubOption: 'None',
      stopLat: 'Latitude',
      stopLng: 'Longitude',
      saveModalBtn: 'Apply Changes',
      numberRequiredErr: 'Line number is required.',
      mapEditorTitle: 'Interactive Map Editor',
      cancelAddStopBtn: 'Cancel click',
      closeMapEditorBtn: 'Close',
      stopInsertedMsg: 'Stop added. Drag pins or re-snap streets, then publish changes.',
    },
    announcements: {
      title: 'Banners & Maintenance Mode',
      subtitle: 'Display a public announcement banner or temporarily pause public map access',
      bannerCardTitle: 'Public Announcement Banner',
      bannerEnabled: 'Show announcement banner to visitors',
      bannerType: 'Banner Style',
      typeInfo: 'Info (Blue)',
      typeSuccess: 'Positive (Green)',
      typeWarning: 'Alert (Amber)',
      bannerAr: 'Arabic Message',
      bannerEn: 'English Message',
      previewTitle: 'Live Banner Preview',
      maintenanceCardTitle: 'Maintenance Mode',
      maintenanceWarning: 'When enabled, visitors see a maintenance screen instead of the map. /admin remains accessible so you can turn it off.',
      maintenanceEnabled: 'Enable Maintenance Mode',
      maintenanceAr: 'Maintenance Message (Arabic)',
      maintenanceEn: 'Maintenance Message (English)',
      publishBtn: 'Publish Site Config',
    },
    settings: {
      title: 'Global Platform Settings',
      subtitle: 'Configure footer contact details, data revision label, and feature toggles',
      contactCardTitle: 'Contact & Attribution',
      emailLabel: 'Contact & Report Email',
      githubLabel: 'GitHub Profile URL',
      updatedEnLabel: 'Updated Badge (English)',
      updatedArLabel: 'Updated Badge (Arabic)',
      featuresCardTitle: 'Feature Visibility Toggles',
      featOfflineMap: 'Offline Map Download',
      featOfflineMapDesc: 'Show offline vector map download controls',
      featReportIssue: 'Issue Reporting',
      featReportIssueDesc: 'Show error reporting buttons in footer and line cards',
      featRideMode: 'Ride Mode (GPS Alerts)',
      featRideModeDesc: 'Enable live stop arrival tracking and audio alerts',
      featTripPlanner: 'Smart Trip Planner',
      featTripPlannerDesc: 'Show A-to-B itinerary routing tab',
      featLiveRadar: 'Community Live Bus Radar',
      featLiveRadarDesc: 'Allow anonymous rider location sharing and live stop check-ins',
      resetDefaultsBtn: 'Restore Defaults',
      publishBtn: 'Publish Site Config',
    },
    landmarks: {
      title: 'Search Landmarks & Aliases',
      subtitle: 'Manage search aliases so users find schools, hospitals, and neighborhoods easily',
      searchPlaceholder: 'Filter landmarks...',
      addBtn: 'Add Landmark',
      patternLabel: 'Match Pattern (lowercase)',
      enLabel: 'English Label',
      arLabel: 'Arabic Label',
      deleteBtn: 'Remove',
      publishBtn: 'Publish Landmarks to GitHub',
      emptyState: 'No landmark aliases match your search.',
      patternPlaceholder: 'e.g. marjane or hopital civil',
      enPlaceholder: 'Marjane Tetouan',
      arPlaceholder: 'مرجان تطوان',
    },
    reports: {
      title: 'User Data Reports',
      subtitle: 'Review submitted GitHub Issues and close resolved reports',
      filterOpen: 'Open',
      filterClosed: 'Closed',
      filterAll: 'All',
      refreshBtn: 'Refresh',
      openGithubBtn: 'GitHub Issues',
      emptyOpen: 'No open reports right now.',
      emptyAll: 'No reports in this view.',
      stateOpen: 'Open',
      stateClosed: 'Closed',
      closeIssueBtn: 'Close Issue',
      reopenIssueBtn: 'Reopen',
      viewOnGithub: 'Open',
      loadError: 'Could not load issues from GitHub.',
      byUser: 'by',
    },
  },
};
