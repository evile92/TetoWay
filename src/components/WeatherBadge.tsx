import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';
import type { TetouanWeather } from '../hooks/useTetouanWeather';
import type { Lang } from '../types/transit';

interface WeatherBadgeProps {
  weather: TetouanWeather;
  lang: Lang;
}

function renderWeatherIcon(weatherCode: number, isDay: boolean, className: string) {
  if (weatherCode === 0) {
    return isDay ? (
      <Sun className={className} strokeWidth={1.75} />
    ) : (
      <Moon className={className} strokeWidth={1.75} />
    );
  }
  if (weatherCode === 1 || weatherCode === 2) {
    return isDay ? (
      <CloudSun className={className} strokeWidth={1.75} />
    ) : (
      <CloudMoon className={className} strokeWidth={1.75} />
    );
  }
  if (weatherCode === 3) {
    return <Cloud className={className} strokeWidth={1.75} />;
  }
  if (weatherCode === 45 || weatherCode === 48) {
    return <CloudFog className={className} strokeWidth={1.75} />;
  }
  if (
    weatherCode === 51 ||
    weatherCode === 53 ||
    weatherCode === 55 ||
    weatherCode === 56 ||
    weatherCode === 57
  ) {
    return <CloudDrizzle className={className} strokeWidth={1.75} />;
  }
  if (
    weatherCode === 61 ||
    weatherCode === 63 ||
    weatherCode === 65 ||
    weatherCode === 66 ||
    weatherCode === 67 ||
    weatherCode === 80 ||
    weatherCode === 81 ||
    weatherCode === 82
  ) {
    return <CloudRain className={className} strokeWidth={1.75} />;
  }
  if (
    weatherCode === 71 ||
    weatherCode === 73 ||
    weatherCode === 75 ||
    weatherCode === 77 ||
    weatherCode === 85 ||
    weatherCode === 86
  ) {
    return <CloudSnow className={className} strokeWidth={1.75} />;
  }
  if (weatherCode === 95 || weatherCode === 96 || weatherCode === 99) {
    return <CloudLightning className={className} strokeWidth={1.75} />;
  }
  return <Cloud className={className} strokeWidth={1.75} />;
}

function getWeatherIconColorClass(weatherCode: number, isDay: boolean): string {
  if (weatherCode === 0 || weatherCode === 1 || weatherCode === 2) {
    return isDay ? 'text-amber-500 dark:text-amber-400' : 'text-[#0155A6] dark:text-[#38BDF8]';
  }
  if (weatherCode === 95 || weatherCode === 96 || weatherCode === 99) {
    return 'text-amber-600 dark:text-amber-400';
  }
  if (
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 82)
  ) {
    return 'text-[#0155A6] dark:text-[#38BDF8]';
  }
  return 'text-[#526D82] dark:text-[#85A3BC]';
}

/** Compact live weather pill showing condition icon and °C temperature for Tetouan. */
export function WeatherBadge({ weather, lang }: WeatherBadgeProps) {
  const iconColorClass = getWeatherIconColorClass(weather.weatherCode, weather.isDay);
  const label =
    lang === 'ar'
      ? `الطقس في تطوان: ${weather.temperatureC}°C`
      : `Tetouan weather: ${weather.temperatureC}°C`;

  return (
    <div
      data-testid="weather-badge"
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-[#041626] dark:text-[#EFF6FA] select-none whitespace-nowrap"
    >
      {renderWeatherIcon(
        weather.weatherCode,
        weather.isDay,
        `w-3.5 h-3.5 shrink-0 ${iconColorClass}`,
      )}
      <span dir="ltr" className="tabular-nums">
        {weather.temperatureC}°C
      </span>
    </div>
  );
}
