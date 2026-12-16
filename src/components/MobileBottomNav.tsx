import { Bus, Map, Menu, Route } from 'lucide-react';
import { getDir, TRANSLATIONS } from '../i18n';
import type { Lang, MobileTab } from '../types/transit';

interface MobileBottomNavProps {
  lang: Lang;
  activeTab: MobileTab;
  showPlanner?: boolean;
  onSelectTab: (tab: MobileTab) => void;
}

/** Fixed 4-tab bottom navigation bar for mobile viewports (< 768px). */
export function MobileBottomNav({
  lang,
  activeTab,
  showPlanner = true,
  onSelectTab,
}: MobileBottomNavProps) {
  const t = TRANSLATIONS[lang];
  const dir = getDir(lang);

  const tabs: { id: MobileTab; label: string; Icon: typeof Map }[] = [
    { id: 'map', label: t.nav.map, Icon: Map },
    { id: 'lines', label: t.nav.explorer, Icon: Bus },
    ...(showPlanner ? [{ id: 'planner' as const, label: t.nav.planner, Icon: Route }] : []),
    { id: 'more', label: t.nav.more, Icon: Menu },
  ];

  return (
    <nav
      dir={dir}
      aria-label={t.app.brand}
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#081828]/95 backdrop-blur-sm border-t border-[#DCE6EE] dark:border-[#183550] pb-[env(safe-area-inset-bottom)]"
    >
      <div className={`grid ${showPlanner ? 'grid-cols-4' : 'grid-cols-3'} h-16`}>
        {tabs.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              data-testid={`mobile-nav-${id}`}
              className={`relative flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer touch-manipulation ${
                isActive
                  ? 'text-[#0155A6] dark:text-[#34D399] font-semibold'
                  : 'text-[#526D82] dark:text-[#85A3BC] font-medium hover:text-[#041626] dark:hover:text-[#EFF6FA]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-0.5 rounded-b-full bg-[#0155A6] dark:bg-[#34D399]"
                />
              )}
              <Icon className="w-5 h-5 shrink-0" strokeWidth={isActive ? 2 : 1.75} />
              <span className="text-[11px] leading-none whitespace-nowrap truncate max-w-full">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
