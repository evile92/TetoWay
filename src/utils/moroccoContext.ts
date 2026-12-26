import type { TetouanWeather } from '../hooks/useTetouanWeather';

export type ContextWarningId =
  | 'friday_prayer'
  | 'ramadan_iftar'
  | 'student_peak'
  | 'summer_coastal'
  | 'rain_delay';

export type ContextWarningSeverity = 'info' | 'warning';

export interface ContextWarning {
  id: ContextWarningId;
  severity: ContextWarningSeverity;
}

const TETOUAN_LAT = 35.573;
const TETOUAN_LNG = -5.365;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const UNIVERSITY_LINE_NUMBERS = new Set(['15', '32', '33', '36']);
export const COASTAL_LINE_NUMBERS = new Set(['19', '20', '21', '32', '33', '34', '35', '36']);

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

interface MoroccoLocalClock {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun..6=Sat
  minutesOfDay: number; // 0..1439
  utcOffsetMinutes: number;
}

function getMoroccoLocalClock(now: Date): MoroccoLocalClock {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Casablanca',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const year = Number.parseInt(pick('year'), 10);
    const month = Number.parseInt(pick('month'), 10);
    const day = Number.parseInt(pick('day'), 10);
    const hour = Number.parseInt(pick('hour'), 10) % 24;
    const minute = Number.parseInt(pick('minute'), 10);
    const weekday = WEEKDAY_MAP[pick('weekday')] ?? now.getDay();

    if (
      Number.isFinite(year) &&
      Number.isFinite(month) &&
      Number.isFinite(day) &&
      Number.isFinite(hour) &&
      Number.isFinite(minute)
    ) {
      const localAsUtcMs = Date.UTC(year, month - 1, day, hour, minute);
      const utcMs = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours(),
        now.getUTCMinutes(),
      );
      const utcOffsetMinutes = Math.round((localAsUtcMs - utcMs) / 60_000);
      return {
        year,
        month,
        day,
        weekday,
        minutesOfDay: hour * 60 + minute,
        utcOffsetMinutes,
      };
    }
  } catch {
    // Fallback to device local clock if Intl timeZone support is unavailable
  }

  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    weekday: now.getDay(),
    minutesOfDay: now.getHours() * 60 + now.getMinutes(),
    utcOffsetMinutes: -now.getTimezoneOffset(),
  };
}

/** Determine whether `now` falls in Ramadan in Morocco (`Africa/Casablanca`) via built-in Intl Islamic calendar. */
export function isRamadanInMorocco(now: Date): boolean {
  try {
    const monthStr = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      timeZone: 'Africa/Casablanca',
      month: 'numeric',
    }).format(now);
    return monthStr.trim() === '9';
  } catch {
    return false;
  }
}

/**
 * Pure offline solar sunset calculation (NOAA approximation) for Tetouan
 * adjusted to Morocco's active UTC offset (`Africa/Casablanca`).
 */
export function getTetouanSunsetMinutes(now: Date): number {
  const clock = getMoroccoLocalClock(now);
  const startOfYear = Date.UTC(clock.year, 0, 0);
  const currentDay = Date.UTC(clock.year, clock.month - 1, clock.day);
  const dayOfYear = Math.floor((currentDay - startOfYear) / 86_400_000);

  // Fractional year in radians (at noon)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  // Equation of time in minutes
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle in radians
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = TETOUAN_LAT * DEG_TO_RAD;
  const zenithRad = 90.833 * DEG_TO_RAD;
  const cosHa =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);
  const clampedCosHa = Math.max(-1, Math.min(1, cosHa));
  const hourAngleDeg = Math.acos(clampedCosHa) * RAD_TO_DEG;

  const sunsetUtcMinutes = 720 - 4 * (TETOUAN_LNG - hourAngleDeg) - eqTime;
  const localMinutes = sunsetUtcMinutes + clock.utcOffsetMinutes;
  return ((Math.round(localMinutes) % 1440) + 1440) % 1440;
}

/** True when Open-Meteo WMO code indicates drizzle, rain, showers, or thunderstorm. */
export function isRainWeatherCode(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  );
}

export interface MoroccanContextOptions {
  lineNumbers?: string[];
  weather?: TetouanWeather | null;
  now?: Date;
}

/**
 * Compute up to 2 highest-priority Moroccan local context warnings for Tetouan riders
 * completely offline (plus optional live weather rain signal).
 */
export function getMoroccanContextWarnings(opts: MoroccanContextOptions = {}): ContextWarning[] {
  const now = opts.now ?? new Date();
  const lineNumbers = opts.lineNumbers ?? [];
  const clock = getMoroccoLocalClock(now);
  const warnings: ContextWarning[] = [];

  // 1. Ramadan Iftar window
  if (isRamadanInMorocco(now)) {
    const sunset = getTetouanSunsetMinutes(now);
    if (clock.minutesOfDay >= sunset - 75 && clock.minutesOfDay <= sunset + 30) {
      warnings.push({ id: 'ramadan_iftar', severity: 'warning' });
    }
  }

  // 2. Friday prayer window (12:20 - 14:30)
  if (clock.weekday === 5 && clock.minutesOfDay >= 12 * 60 + 20 && clock.minutesOfDay <= 14 * 60 + 30) {
    warnings.push({ id: 'friday_prayer', severity: 'warning' });
  }

  // 3. Active rain delay
  if (opts.weather && isRainWeatherCode(opts.weather.weatherCode)) {
    warnings.push({ id: 'rain_delay', severity: 'info' });
  }

  // 4. University peak hours (Mon-Fri outside Jul/Aug)
  const touchesUniversity = lineNumbers.some((num) => UNIVERSITY_LINE_NUMBERS.has(num));
  const isWeekday = clock.weekday >= 1 && clock.weekday <= 5;
  const isAcademicMonth = clock.month !== 7 && clock.month !== 8;
  const inStudentPeak =
    (clock.minutesOfDay >= 465 && clock.minutesOfDay <= 540) ||
    (clock.minutesOfDay >= 705 && clock.minutesOfDay <= 780) ||
    (clock.minutesOfDay >= 1035 && clock.minutesOfDay <= 1125);
  if (isWeekday && isAcademicMonth && touchesUniversity && inStudentPeak) {
    warnings.push({ id: 'student_peak', severity: 'info' });
  }

  // 5. Summer coastal traffic (Jul-Aug, 10:00 - 21:00)
  const touchesCoastal = lineNumbers.some((num) => COASTAL_LINE_NUMBERS.has(num));
  const isSummer = clock.month === 7 || clock.month === 8;
  if (isSummer && touchesCoastal && clock.minutesOfDay >= 600 && clock.minutesOfDay <= 1260) {
    warnings.push({ id: 'summer_coastal', severity: 'info' });
  }

  return warnings.slice(0, 2);
}
