import { useEffect, useState } from 'react';

export interface TetouanWeather {
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
  fetchedAt: number;
}

const CACHE_KEY = 'tetoway-weather-cache-v1';
const CACHE_TTL_MS = 20 * 60 * 1000;
const STALE_FALLBACK_MS = 2 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=35.573&longitude=-5.365&current=temperature_2m,weather_code,is_day&timezone=auto';

function isValidWeatherEntry(value: unknown): value is TetouanWeather {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.temperatureC === 'number' &&
    Number.isFinite(candidate.temperatureC) &&
    typeof candidate.weatherCode === 'number' &&
    Number.isFinite(candidate.weatherCode) &&
    typeof candidate.isDay === 'boolean' &&
    typeof candidate.fetchedAt === 'number' &&
    Number.isFinite(candidate.fetchedAt)
  );
}

function readCachedWeather(): TetouanWeather | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWeatherEntry(parsed)) return null;
    if (Date.now() - parsed.fetchedAt >= STALE_FALLBACK_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedWeather(entry: TetouanWeather): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: unknown;
    weather_code?: unknown;
    is_day?: unknown;
  };
}

/** Fetch and cache live weather conditions for Tetouan from Open-Meteo. */
export function useTetouanWeather(): TetouanWeather | null {
  const [weather, setWeather] = useState<TetouanWeather | null>(() => readCachedWeather());

  useEffect(() => {
    let active = true;
    let activeController: AbortController | null = null;
    let activeTimeoutId: number | null = null;

    const refresh = async (force = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const cached = readCachedWeather();
      if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return;
      }

      activeController?.abort();
      if (activeTimeoutId !== null) {
        window.clearTimeout(activeTimeoutId);
      }

      const controller = new AbortController();
      activeController = controller;
      activeTimeoutId = window.setTimeout(() => {
        controller.abort();
      }, FETCH_TIMEOUT_MS);

      try {
        const res = await fetch(OPEN_METEO_URL, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as OpenMeteoResponse;
        const temp = data?.current?.temperature_2m;
        const code = data?.current?.weather_code;
        if (
          typeof temp !== 'number' ||
          !Number.isFinite(temp) ||
          typeof code !== 'number' ||
          !Number.isFinite(code)
        ) {
          return;
        }

        const nextEntry: TetouanWeather = {
          temperatureC: Math.round(temp),
          weatherCode: code,
          isDay: data?.current?.is_day !== 0,
          fetchedAt: Date.now(),
        };

        saveCachedWeather(nextEntry);
        if (active) {
          setWeather(nextEntry);
        }
      } catch {
        // Silently ignore fetch or abort failures so offline UX stays clean
      } finally {
        if (activeTimeoutId !== null) {
          window.clearTimeout(activeTimeoutId);
          activeTimeoutId = null;
        }
      }
    };

    void refresh(false);
    const intervalId = window.setInterval(() => {
      void refresh(true);
    }, CACHE_TTL_MS);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (activeTimeoutId !== null) {
        window.clearTimeout(activeTimeoutId);
      }
      activeController?.abort();
    };
  }, []);

  return weather;
}
