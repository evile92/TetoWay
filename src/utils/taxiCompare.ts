import type { GeoPoint, GrandTaxiCorridor, TaxiStand, TripItinerary } from '../types/transit';
import { haversineMeters } from './transitGeo';
import { routeWalkOrFallback, type WalkGraph } from './walkGraph';

const TETOUAN_CENTER: GeoPoint = { lat: 35.573, lng: -5.365 };
const URBAN_RADIUS_METERS = 7000;
const PETIT_MAX_TRIP_METERS = 9500;
const GRAND_MIN_TRIP_METERS = 4500;
const WALK_SPEED_METERS_PER_MIN = 75;

export interface NearestTaxiStandResult {
  stand: TaxiStand;
  distanceMeters: number;
  walkingMinutes: number;
}

export interface OffHoursTaxiStandResult extends NearestTaxiStandResult {
  isDestinationMatched: boolean;
  fareMinMad?: number;
  fareMaxMad?: number;
  noteEn?: string;
  noteAr?: string;
}

export interface PetitTaxiEstimate {
  minMad: number;
  maxMad: number;
  perPerson3Mad: number;
  estimatedMinutes: number;
  isNightTariff: boolean;
}

export interface GrandTaxiEstimate {
  fareMinMad: number;
  fareMaxMad: number;
  estimatedMinutes: number;
  stand: TaxiStand;
  walkToStandMeters: number;
  walkToStandMinutes: number;
  corridorNameEn?: string;
  corridorNameAr?: string;
  noteEn?: string;
  noteAr?: string;
}

export interface TaxiComparisonResult {
  isNightTariff: boolean;
  petitTaxi: PetitTaxiEstimate | null;
  grandTaxi: GrandTaxiEstimate | null;
}

/** True during Morocco's night taxi surcharge window (20:00–06:00 `Africa/Casablanca`). */
export function isMoroccoNightTariff(now: Date = new Date()): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Casablanca',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hour = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '', 10) % 24;
    if (Number.isFinite(hour)) {
      return hour >= 20 || hour < 6;
    }
  } catch {
    // Fallback to device clock
  }
  const h = now.getHours();
  return h >= 20 || h < 6;
}

function matchesStandType(stand: TaxiStand, preferredType?: 'grand' | 'petit'): boolean {
  if (!preferredType) return true;
  if (stand.type === 'both') return true;
  return stand.type === preferredType;
}

/** Locate the closest taxi stand matching an optional type filter within `maxMeters`. */
export function findNearestTaxiStand(
  point: GeoPoint,
  stands: TaxiStand[],
  walkGraph?: WalkGraph | null,
  preferredType?: 'grand' | 'petit',
  maxMeters = 1800,
): NearestTaxiStandResult | null {
  if (stands.length === 0) return null;

  const candidates = stands
    .filter((s) => matchesStandType(s, preferredType))
    .map((stand) => ({
      stand,
      straightMeters: haversineMeters(point.lng, point.lat, stand.lng, stand.lat),
    }))
    .filter((item) => item.straightMeters <= maxMeters)
    .sort((a, b) => a.straightMeters - b.straightMeters)
    .slice(0, 5);

  if (candidates.length === 0) return null;

  let best: NearestTaxiStandResult | null = null;
  for (const c of candidates) {
    const walk = routeWalkOrFallback(
      point,
      { lng: c.stand.lng, lat: c.stand.lat },
      walkGraph,
      maxMeters + 800,
    );
    const walkingMinutes = Math.max(1, Math.round(walk.distanceMeters / WALK_SPEED_METERS_PER_MIN));
    if (!best || walk.distanceMeters < best.distanceMeters) {
      best = {
        stand: c.stand,
        distanceMeters: walk.distanceMeters,
        walkingMinutes,
      };
    }
  }

  return best;
}

function matchCorridorForItinerary(
  stand: TaxiStand,
  itinerary: TripItinerary,
): GrandTaxiCorridor | null {
  if (!stand.corridors || stand.corridors.length === 0) return null;

  const lastLeg = itinerary.legs[itinerary.legs.length - 1];
  if (!lastLeg) return null;

  const candidateKeys = new Set<string>();
  if (lastLeg.alightStop.hub_key) {
    candidateKeys.add(lastLeg.alightStop.hub_key);
  }

  // Pick only the line terminal closest to the actual trip destination so outbound/inbound don't cross-match
  const stops = lastLeg.line.stops;
  if (stops.length >= 2) {
    const first = stops[0];
    const last = stops[stops.length - 1];
    const distFirst = haversineMeters(
      itinerary.destinationPoint.lng,
      itinerary.destinationPoint.lat,
      first.lng,
      first.lat,
    );
    const distLast = haversineMeters(
      itinerary.destinationPoint.lng,
      itinerary.destinationPoint.lat,
      last.lng,
      last.lat,
    );
    candidateKeys.add(distLast <= distFirst ? lastLeg.line.destination_key : lastLeg.line.origin_key);
  } else {
    candidateKeys.add(lastLeg.line.destination_key);
  }

  for (const corridor of stand.corridors) {
    if (candidateKeys.has(corridor.hubKey)) {
      return corridor;
    }
  }

  const destNameEn = lastLeg.alightStop.name_en.toLowerCase();
  const destNameAr = lastLeg.alightStop.name_ar.toLowerCase();
  for (const corridor of stand.corridors) {
    const cEn = corridor.name_en.toLowerCase();
    const cAr = corridor.name_ar.toLowerCase();
    if (
      (cEn.length >= 4 && destNameEn.includes(cEn)) ||
      (cAr.length >= 3 && destNameAr.includes(cAr))
    ) {
      return corridor;
    }
  }

  return null;
}

function findMatchingGrandTaxiStand(
  itinerary: TripItinerary,
  stands: TaxiStand[],
  walkGraph?: WalkGraph | null,
  maxStraightMeters = 3500,
): { stand: TaxiStand; corridor: GrandTaxiCorridor; distanceMeters: number; walkingMinutes: number } | null {
  const matches: { stand: TaxiStand; corridor: GrandTaxiCorridor; straightMeters: number }[] = [];

  for (const stand of stands) {
    if (!matchesStandType(stand, 'grand')) continue;
    const corridor = matchCorridorForItinerary(stand, itinerary);
    if (!corridor) continue;
    const straightMeters = haversineMeters(
      itinerary.originPoint.lng,
      itinerary.originPoint.lat,
      stand.lng,
      stand.lat,
    );
    if (straightMeters <= maxStraightMeters) {
      matches.push({ stand, corridor, straightMeters });
    }
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => a.straightMeters - b.straightMeters);

  let best: {
    stand: TaxiStand;
    corridor: GrandTaxiCorridor;
    distanceMeters: number;
    walkingMinutes: number;
  } | null = null;

  for (const candidate of matches.slice(0, 3)) {
    const walk = routeWalkOrFallback(
      itinerary.originPoint,
      { lng: candidate.stand.lng, lat: candidate.stand.lat },
      walkGraph,
      maxStraightMeters + 1000,
    );
    const walkingMinutes = Math.max(1, Math.round(walk.distanceMeters / WALK_SPEED_METERS_PER_MIN));
    if (!best || walk.distanceMeters < best.distanceMeters) {
      best = {
        stand: candidate.stand,
        corridor: candidate.corridor,
        distanceMeters: walk.distanceMeters,
        walkingMinutes,
      };
    }
  }

  return best;
}

/**
 * Pick an off-hours taxi alternative relevant to a specific trip itinerary:
 * - Regional/longer trips match the exact Grand Taxi corridor terminal for the destination.
 * - Urban or unmatched trips fall back only to Petit Taxi stands (never a wrong-city terminal).
 */
export function findOffHoursTaxiForItinerary(
  itinerary: TripItinerary,
  stands: TaxiStand[],
  walkGraph?: WalkGraph | null,
): OffHoursTaxiStandResult | null {
  if (stands.length === 0) return null;

  const hasRegionalLeg = itinerary.legs.some((leg) => leg.line.category === 'regional');
  if (hasRegionalLeg || itinerary.totalDistanceMeters > GRAND_MIN_TRIP_METERS) {
    const matched = findMatchingGrandTaxiStand(itinerary, stands, walkGraph, 3500);
    if (matched) {
      return {
        stand: matched.stand,
        distanceMeters: matched.distanceMeters,
        walkingMinutes: matched.walkingMinutes,
        isDestinationMatched: true,
        fareMinMad: matched.corridor.fareMinMad,
        fareMaxMad: matched.corridor.fareMaxMad,
        noteEn: matched.stand.note_en,
        noteAr: matched.stand.note_ar,
      };
    }
  }

  const nearestPetit = findNearestTaxiStand(
    itinerary.originPoint,
    stands,
    walkGraph,
    'petit',
    1800,
  );
  if (nearestPetit) {
    return {
      ...nearestPetit,
      isDestinationMatched: false,
    };
  }

  return null;
}

/**
 * Compute approximate offline Petit Taxi (urban blue taxi) and/or Grand Taxi estimates
 * alongside a planned bus itinerary for realistic Moroccan comparison.
 */
export function computeTaxiComparison(
  itinerary: TripItinerary,
  stands: TaxiStand[],
  walkGraph?: WalkGraph | null,
  now: Date = new Date(),
): TaxiComparisonResult {
  const isNightTariff = isMoroccoNightTariff(now);
  const directMeters = haversineMeters(
    itinerary.originPoint.lng,
    itinerary.originPoint.lat,
    itinerary.destinationPoint.lng,
    itinerary.destinationPoint.lat,
  );
  const roadKm = Math.max(itinerary.totalDistanceMeters * 0.9, directMeters * 1.28) / 1000;

  const origFromCenter = haversineMeters(
    itinerary.originPoint.lng,
    itinerary.originPoint.lat,
    TETOUAN_CENTER.lng,
    TETOUAN_CENTER.lat,
  );
  const destFromCenter = haversineMeters(
    itinerary.destinationPoint.lng,
    itinerary.destinationPoint.lat,
    TETOUAN_CENTER.lng,
    TETOUAN_CENTER.lat,
  );

  let petitTaxi: PetitTaxiEstimate | null = null;
  if (
    origFromCenter <= URBAN_RADIUS_METERS &&
    destFromCenter <= URBAN_RADIUS_METERS &&
    itinerary.totalDistanceMeters <= PETIT_MAX_TRIP_METERS
  ) {
    const dayBase = Math.max(7, 3 + 2.5 * roadKm);
    const baseFare = isNightTariff ? Math.max(10.5, dayBase * 1.5) : dayBase;
    const minFloor = isNightTariff ? 10.5 : 7;
    const minMad = Math.max(minFloor, Math.round(baseFare * 0.85));
    const maxMad = Math.max(Math.ceil(minMad), Math.round(baseFare * 1.15));
    petitTaxi = {
      minMad,
      maxMad,
      perPerson3Mad: Math.ceil((minMad + maxMad) / 2 / 3),
      estimatedMinutes: Math.max(4, Math.round((roadKm * 1000) / 420)),
      isNightTariff,
    };
  }

  let grandTaxi: GrandTaxiEstimate | null = null;
  const hasRegionalLeg = itinerary.legs.some((leg) => leg.line.category === 'regional');
  if (hasRegionalLeg || itinerary.totalDistanceMeters > GRAND_MIN_TRIP_METERS) {
    // Prefer the fixed terminal that actually serves the trip's destination corridor
    const matched = findMatchingGrandTaxiStand(itinerary, stands, walkGraph, 3500);
    if (matched) {
      grandTaxi = {
        fareMinMad: matched.corridor.fareMinMad,
        fareMaxMad: matched.corridor.fareMaxMad,
        estimatedMinutes: matched.corridor.minutes + matched.walkingMinutes,
        stand: matched.stand,
        walkToStandMeters: matched.distanceMeters,
        walkToStandMinutes: matched.walkingMinutes,
        corridorNameEn: matched.corridor.name_en,
        corridorNameAr: matched.corridor.name_ar,
        noteEn: matched.stand.note_en,
        noteAr: matched.stand.note_ar,
      };
    } else {
      const uncorridoredGrandStands = stands.filter(
        (s) => !s.corridors || s.corridors.length === 0,
      );
      const nearestGrand = findNearestTaxiStand(
        itinerary.originPoint,
        uncorridoredGrandStands,
        walkGraph,
        'grand',
        2500,
      );
      if (nearestGrand) {
        const minMad = Math.max(7, Math.round(roadKm * 0.65));
        grandTaxi = {
          fareMinMad: minMad,
          fareMaxMad: minMad + 3,
          estimatedMinutes:
            Math.max(8, Math.round((roadKm * 1000) / 680)) + nearestGrand.walkingMinutes,
          stand: nearestGrand.stand,
          walkToStandMeters: nearestGrand.distanceMeters,
          walkToStandMinutes: nearestGrand.walkingMinutes,
          noteEn: nearestGrand.stand.note_en,
          noteAr: nearestGrand.stand.note_ar,
        };
      }
    }
  }

  return {
    isNightTariff,
    petitTaxi,
    grandTaxi,
  };
}
