import { Box, Bus, Car, Check, Map as MapIcon, Wifi, WifiOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getDir, TRANSLATIONS } from '../i18n';
import type { Lang, MapStylePreset, Theme } from '../types/transit';

interface MapStyleControlProps {
  lang: Lang;
  theme: Theme;
  mapStyle: MapStylePreset;
  buildings3d: boolean;
  isOnline: boolean;
  onChangeMapStyle: (style: MapStylePreset) => void;
  onToggleBuildings3d: () => void;
  showBusStops: boolean;
  onToggleBusStops: () => void;
  showGrandTaxiStands: boolean;
  onToggleGrandTaxiStands: () => void;
}

interface PresetSwatchColors {
  canvas: string;
  water: string;
  road: string;
  highway: string;
}

function getPresetSwatch(preset: MapStylePreset, theme: Theme): PresetSwatchColors {
  if (preset === 'satellite') {
    return {
      canvas: '#1F3A2E',
      water: '#163D5C',
      road: '#8CA39A',
      highway: '#D4B46A',
    };
  }
  if (preset === 'grayscale') {
    return theme === 'dark'
      ? {
          canvas: '#16191F',
          water: '#0B0D11',
          road: '#2E3540',
          highway: '#4B5563',
        }
      : {
          canvas: '#D6D6D6',
          water: '#A3A3A3',
          road: '#FFFFFF',
          highway: '#B8B8B8',
        };
  }
  if (preset === 'contrast') {
    return theme === 'dark'
      ? {
          canvas: '#0A0A0A',
          water: '#0C2442',
          road: '#475569',
          highway: '#F59E0B',
        }
      : {
          canvas: '#FFFFFF',
          water: '#93C5FD',
          road: '#475569',
          highway: '#F59E0B',
        };
  }
  return theme === 'dark'
    ? {
        canvas: '#081828',
        water: '#0B233C',
        road: '#183857',
        highway: '#38BDF8',
      }
    : {
        canvas: '#F4F7FA',
        water: '#BDE2F7',
        road: '#FFFFFF',
        highway: '#FCD34D',
      };
}

export function MapStyleControl({
  lang,
  theme,
  mapStyle,
  buildings3d,
  isOnline,
  onChangeMapStyle,
  onToggleBuildings3d,
  showBusStops,
  onToggleBusStops,
  showGrandTaxiStands,
  onToggleGrandTaxiStands,
}: MapStyleControlProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const t = TRANSLATIONS[lang];
  const dir = getDir(lang);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const presets: { id: MapStylePreset; label: string }[] = [
    { id: 'default', label: t.map.styleDefault },
    { id: 'grayscale', label: t.map.styleGrayscale },
    { id: 'contrast', label: t.map.styleContrast },
    { id: 'satellite', label: t.map.styleSatellite },
  ];

  const isSatellite = mapStyle === 'satellite';
  const hasCustomSetting = mapStyle !== 'default' || buildings3d;

  return (
    <div
      className="absolute right-[10px] top-[calc(6.75rem+env(safe-area-inset-top)+98px)] md:top-[calc(3.75rem+env(safe-area-inset-top)+98px)] z-20 flex flex-col items-center gap-1.5"
    >
      <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        data-testid="map-style-toggle"
        aria-label={t.map.styleButtonAria}
        title={t.map.styleButtonAria}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`relative w-[30px] h-[30px] rounded-lg border flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
          open
            ? 'bg-[#EEF5F9] dark:bg-[#0D2236] border-[#0155A6] dark:border-[#34D399] text-[#0155A6] dark:text-[#34D399]'
            : 'bg-white dark:bg-[#081828] border-[#DCE6EE] dark:border-[#183550] text-[#041626] dark:text-[#EFF6FA] hover:bg-[#EEF5F9] dark:hover:bg-[#10283E]'
        }`}
      >
        <MapIcon className="w-4 h-4" strokeWidth={1.75} />
        {hasCustomSetting && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#01A069] dark:bg-[#34D399]"
          />
        )}
      </button>

      {open && (
        <div
          dir={dir}
          role="dialog"
          aria-label={t.map.stylePanelTitle}
          data-testid="map-style-panel"
          className="absolute right-full mr-2 top-0 w-[232px] rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] shadow-md p-2.5 space-y-2.5 text-[#041626] dark:text-[#EFF6FA]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-tight">
              {t.map.stylePanelTitle}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.pwa.close}
              className="p-1 rounded text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] hover:bg-[#F2F7FA] dark:hover:bg-[#0D2236] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((preset) => {
              const isSelected = mapStyle === preset.id;
              const isDisabled = preset.id === 'satellite' && !isOnline;
              const swatch = getPresetSwatch(preset.id, theme);

              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`map-style-option-${preset.id}`}
                  onClick={() => {
                    if (isDisabled) return;
                    onChangeMapStyle(preset.id);
                  }}
                  className={`relative flex flex-col items-stretch gap-1.5 p-1.5 rounded-md border text-start transition-colors ${
                    isDisabled
                      ? 'opacity-55 cursor-not-allowed border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]'
                      : isSelected
                        ? 'cursor-pointer border-[#0155A6] dark:border-[#34D399] bg-[#F2F8FC] dark:bg-[#0D2236] ring-1 ring-[#0155A6]/20 dark:ring-[#34D399]/20'
                        : 'cursor-pointer border-[#DCE6EE] dark:border-[#183550] hover:border-[#B6CBD9] dark:hover:border-[#254E74] bg-white dark:bg-[#081828]'
                  }`}
                >
                  <div
                    className="relative h-9 w-full rounded overflow-hidden border border-black/10 dark:border-white/10"
                    style={{ backgroundColor: swatch.canvas }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-3"
                      style={{ backgroundColor: swatch.water }}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-3 -inset-x-1 h-1 rotate-12"
                      style={{ backgroundColor: swatch.road }}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 left-4 bottom-1 w-1.5 -rotate-12"
                      style={{ backgroundColor: swatch.highway }}
                    />
                    {isSelected && (
                      <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-[#0155A6] dark:bg-[#01A069] text-white flex items-center justify-center shadow-xs">
                        <Check className="w-2.5 h-2.5" strokeWidth={2.25} />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[11px] font-medium leading-tight truncate">
                      {preset.label}
                    </div>
                    {preset.id === 'satellite' && (
                      <div className="inline-flex items-center gap-1 text-[9px] text-[#526D82] dark:text-[#85A3BC] leading-none">
                        {isOnline ? (
                          <>
                            <Wifi className="w-2.5 h-2.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.map.styleSatelliteOnlineHint}</span>
                          </>
                        ) : (
                          <>
                            <WifiOff className="w-2.5 h-2.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.map.styleSatelliteOffline}</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#183550] flex items-center justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <Box
                className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#526D82] dark:text-[#85A3BC]"
                strokeWidth={1.75}
              />
              <div className="min-w-0">
                <div className="text-[11px] font-medium leading-tight">
                  {t.map.buildings3dLabel}
                </div>
                {isSatellite && (
                  <div className="text-[9px] text-[#526D82] dark:text-[#85A3BC] leading-tight mt-0.5">
                    {t.map.buildings3dUnavailable}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              role="switch"
              dir="ltr"
              aria-checked={buildings3d && !isSatellite}
              aria-label={t.map.buildings3dLabel}
              disabled={isSatellite}
              data-testid="map-3d-buildings-toggle"
              onClick={onToggleBuildings3d}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                isSatellite
                  ? 'opacity-45 cursor-not-allowed bg-[#E2EBF2] dark:bg-[#0D2236] border-[#DCE6EE] dark:border-[#183550]'
                  : buildings3d
                    ? 'cursor-pointer bg-[#01A069] border-[#01A069]'
                    : 'cursor-pointer bg-[#DCE6EE] dark:bg-[#183550] border-[#CBD8E4] dark:border-[#254E74]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                  buildings3d && !isSatellite ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      )}
      </div>

      {/* Compact Bus Stops Layer Toggle */}
      <button
        type="button"
        onClick={onToggleBusStops}
        data-testid="map-toggle-bus-stops"
        aria-pressed={showBusStops}
        aria-label={showBusStops ? t.nav.hideOsm : t.nav.showOsm}
        title={showBusStops ? t.nav.hideOsm : t.nav.showOsm}
        className={`w-[30px] h-[30px] rounded-lg border flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
          showBusStops
            ? 'bg-[#0155A6] dark:bg-[#01A069] border-[#0155A6] dark:border-[#01A069] text-white'
            : 'bg-white dark:bg-[#081828] border-[#DCE6EE] dark:border-[#183550] text-[#041626] dark:text-[#EFF6FA] hover:bg-[#EEF5F9] dark:hover:bg-[#10283E]'
        }`}
      >
        <Bus className="w-4 h-4" strokeWidth={1.75} />
      </button>

      {/* Compact Blue Grand Taxi Stands Layer Toggle */}
      <button
        type="button"
        onClick={onToggleGrandTaxiStands}
        data-testid="map-toggle-grand-taxi-stands"
        aria-pressed={showGrandTaxiStands}
        aria-label={showGrandTaxiStands ? t.map.hideGrandTaxis : t.map.showGrandTaxis}
        title={showGrandTaxiStands ? t.map.hideGrandTaxis : t.map.showGrandTaxis}
        className={`w-[30px] h-[30px] rounded-lg border flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
          showGrandTaxiStands
            ? 'bg-[#0284C7] border-[#0284C7] text-white'
            : 'bg-white dark:bg-[#081828] border-[#DCE6EE] dark:border-[#183550] text-[#041626] dark:text-[#EFF6FA] hover:bg-[#EEF5F9] dark:hover:bg-[#10283E]'
        }`}
      >
        <Car className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}
