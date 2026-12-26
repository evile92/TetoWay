import type { TetouanWeather } from '../hooks/useTetouanWeather';

const TETOUAN_LAT = 35.573;
const TETOUAN_LNG = -5.365;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_METERS = 6371008.8;

export interface SunPosition {
  azimuthDeg: number; // clockwise from North: 0=N, 90=E, 180=S, 270=W
  altitudeDeg: number;
}

export interface SunSideAdvice {
  recommendedSide: 'left' | 'right';
  sunAzimuthDeg: number;
  sunAltitudeDeg: number;
  confidence: number; // 0..1 average lateral sun exposure magnitude
}

/**
 * Pure offline NOAA solar position approximation for Tetouan (`35.573°N, -5.365°E`).
 * Uses UTC timestamps so it works identically regardless of device DST/timezone settings.
 */
export function getTetouanSunPosition(now: Date = new Date()): SunPosition {
  const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 0);
  const currentDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dayOfYear = Math.floor((currentDay - startOfYear) / 86_400_000);
  const utcMinutes =
    now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;

  const gamma =
    ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcMinutes / 60 - 12) / 24);

  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const trueSolarTime = ((utcMinutes + eqTime + 4 * TETOUAN_LNG) % 1440 + 1440) % 1440;
  const hourAngleDeg = trueSolarTime / 4 - 180;
  const haRad = hourAngleDeg * DEG_TO_RAD;
  const latRad = TETOUAN_LAT * DEG_TO_RAD;

  const sinAlt =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(haRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const altitudeDeg = altRad * RAD_TO_DEG;

  const cosAlt = Math.cos(altRad);
  const denom = Math.cos(latRad) * cosAlt;
  let azimuthDeg = 180;
  if (Math.abs(denom) > 1e-6) {
    const cosAz = (Math.sin(decl) - Math.sin(latRad) * sinAlt) / denom;
    const azDeg = Math.acos(Math.max(-1, Math.min(1, cosAz))) * RAD_TO_DEG;
    azimuthDeg = hourAngleDeg > 0 ? 360 - azDeg : azDeg;
  }

  return { azimuthDeg, altitudeDeg };
}

/** True when live weather reports night, overcast skies, fog, rain, or storms. */
export function isCloudyOrRainyWeather(weather?: TetouanWeather | null): boolean {
  if (!weather) return false;
  return weather.isDay === false || weather.weatherCode >= 3;
}

function segmentLengthAndBearing(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
): { lengthMeters: number; bearingDeg: number } {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;

  const sinPhi = Math.sin(dPhi * 0.5);
  const sinLambda = Math.sin(dLambda * 0.5);
  const a =
    sinPhi * sinPhi + Math.cos(phi1) * Math.cos(phi2) * sinLambda * sinLambda;
  const lengthMeters = 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const bearingDeg = ((Math.atan2(y, x) * RAD_TO_DEG) % 360 + 360) % 360;

  return { lengthMeters, bearingDeg };
}

/**
 * Determine which side of a bus has shade along a route geometry right now.
 * Returns `null` at night, under cloudy/rainy weather, near overhead noon, or when
 * the sun shines nearly straight ahead/behind the bus.
 */
export function computeSunSideForGeometry(
  coordinates: [number, number][],
  options: { reverse?: boolean; weather?: TetouanWeather | null; now?: Date } = {},
): SunSideAdvice | null {
  if (coordinates.length < 2) return null;
  if (isCloudyOrRainyWeather(options.weather)) return null;

  const { azimuthDeg, altitudeDeg } = getTetouanSunPosition(options.now ?? new Date());
  if (altitudeDeg < 8 || altitudeDeg > 78) return null;

  const ordered = options.reverse ? [...coordinates].reverse() : coordinates;
  let weightedLateral = 0;
  let totalLen = 0;

  for (let i = 0; i < ordered.length - 1; i++) {
    const [lng1, lat1] = ordered[i];
    const [lng2, lat2] = ordered[i + 1];
    const { lengthMeters, bearingDeg } = segmentLengthAndBearing(lng1, lat1, lng2, lat2);
    if (lengthMeters < 1) continue;
    weightedLateral += lengthMeters * Math.sin((azimuthDeg - bearingDeg) * DEG_TO_RAD);
    totalLen += lengthMeters;
  }

  if (totalLen < 200) return null;
  const avgLateral = weightedLateral / totalLen;
  const confidence = Math.abs(avgLateral);
  if (confidence < 0.3) return null;

  return {
    recommendedSide: avgLateral > 0 ? 'left' : 'right',
    sunAzimuthDeg: Math.round(azimuthDeg),
    sunAltitudeDeg: Math.round(altitudeDeg),
    confidence,
  };
}
