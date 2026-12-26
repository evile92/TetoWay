import { isArabicScript, type ResolvedLabel } from '../i18n';
import type { LandmarkCategory, Lang, StopLandmarksMap } from '../types/transit';

export interface ResolvedStopLandmark {
  label: ResolvedLabel;
  category: LandmarkCategory;
  distanceMeters: number;
}

/** Resolve the closest visual landmark cue for a stop ID with safe BiDi direction metadata. */
export function resolveStopLandmark(
  landmarks: StopLandmarksMap | undefined,
  stopId: string,
  lang: Lang,
): ResolvedStopLandmark | null {
  if (!landmarks) return null;
  const entry = landmarks[stopId];
  if (!entry) return null;

  const raw =
    lang === 'ar'
      ? entry.ar.trim() || entry.en.trim()
      : entry.en.trim() || entry.ar.trim();
  if (!raw) return null;

  return {
    label: {
      text: raw,
      dir: isArabicScript(raw) ? 'rtl' : 'ltr',
    },
    category: entry.cat,
    distanceMeters: entry.dist,
  };
}
