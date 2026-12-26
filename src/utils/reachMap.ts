import * as turf from '@turf/turf';
import type {
  BusLine,
  BusStop,
  GeoPoint,
  ReachableStopEntry,
  ReachMapResult,
  ReachMode,
} from '../types/transit';
import { getBboxForCoordinates, haversineMeters } from './transitGeo';
import { routeWalkOrFallback, type WalkGraph } from './walkGraph';

export const TIME_THRESHOLDS = [15, 25, 40] as const;
export const BUDGET_THRESHOLDS = [4, 5, 6, 10] as const;

const MAX_ACCESS_WALK_METERS = 1200;
const URBAN_METERS_PER_MIN = 330;
const REGIONAL_METERS_PER_MIN = 600;
const HUB_DEDUP_METERS = 450;
const ZONE_DEDUP_METERS = 260;

function estimateRideSegmentMinutes(
  meters: number,
  stopsDelta: number,
  category: BusLine['category'],
): number {
  const speed = category === 'regional' ? REGIONAL_METERS_PER_MIN : URBAN_METERS_PER_MIN;
  const dwell = category === 'regional' ? 0.25 : 0.4;
  return Math.max(1, Math.round(meters / speed + stopsDelta * dwell));
}

function getCumulativeStopDistances(line: BusLine): number[] {
  const cum = new Array<number>(line.stops.length);
  cum[0] = 0;
  for (let i = 1; i < line.stops.length; i++) {
    const a = line.stops[i - 1];
    const b = line.stops[i];
    cum[i] = cum[i - 1] + haversineMeters(a.lng, a.lat, b.lng, b.lat) * 1.2;
  }
  return cum;
}

function isBetterEntry(
  candidate: ReachableStopEntry,
  existing: ReachableStopEntry | undefined,
  mode: ReachMode,
): boolean {
  if (!existing) return true;
  if (mode === 'budget') {
    if (candidate.minFareMad !== existing.minFareMad) {
      return candidate.minFareMad < existing.minFareMad;
    }
    return candidate.minMinutes < existing.minMinutes;
  }
  if (candidate.minMinutes !== existing.minMinutes) {
    return candidate.minMinutes < existing.minMinutes;
  }
  return candidate.minFareMad < existing.minFareMad;
}

/**
 * Compute offline Isochrone (time) or Budget (MAD) reachable stops, hubs, and GeoJSON zones
 * from `originPoint` using `lines` and optional offline pedestrian `walkGraph`.
 */
export function computeReachMap(
  originPoint: GeoPoint,
  lines: BusLine[],
  mode: ReachMode,
  threshold: number,
  walkGraph?: WalkGraph | null,
): ReachMapResult {
  const bestByStopId = new Map<string, ReachableStopEntry>();
  const bestByHubKey = new Map<string, ReachableStopEntry>();
  const stopCumCache = new Map<string, number[]>();

  const getCum = (line: BusLine) => {
    let arr = stopCumCache.get(line.id);
    if (!arr) {
      arr = getCumulativeStopDistances(line);
      stopCumCache.set(line.id, arr);
    }
    return arr;
  };

  const record = (entry: ReachableStopEntry) => {
    const prevStop = bestByStopId.get(entry.stop.id);
    if (isBetterEntry(entry, prevStop, mode)) {
      bestByStopId.set(entry.stop.id, entry);
    }
    if (entry.stop.hub_key) {
      const prevHub = bestByHubKey.get(entry.stop.hub_key);
      if (isBetterEntry(entry, prevHub, mode)) {
        bestByHubKey.set(entry.stop.hub_key, entry);
      }
    }
  };

  // Pass 0: Find closest boarding stop per line within walking radius
  const boardings: { line: BusLine; stopIdx: number; walkMins: number }[] = [];
  for (const line of lines) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < line.stops.length; i++) {
      const s = line.stops[i];
      const d = haversineMeters(originPoint.lng, originPoint.lat, s.lng, s.lat);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1 && bestDist <= MAX_ACCESS_WALK_METERS) {
      const stop = line.stops[bestIdx];
      const walk = routeWalkOrFallback(originPoint, { lng: stop.lng, lat: stop.lat }, walkGraph, {
        maxRouteMeters: MAX_ACCESS_WALK_METERS + 500,
      });
      if (walk.distanceMeters <= MAX_ACCESS_WALK_METERS + 300) {
        boardings.push({
          line,
          stopIdx: bestIdx,
          walkMins: walk.durationMinutes,
        });
      }
    }
  }

  // Pass 1: Direct (0-transfer) reach along each boarded line
  for (const { line, stopIdx, walkMins } of boardings) {
    const cum = getCum(line);
    const waitMins = Math.min(10, Math.max(3, Math.round(line.frequency_mins / 2)));
    for (let i = 0; i < line.stops.length; i++) {
      const stop = line.stops[i];
      const rideMeters = Math.abs(cum[i] - cum[stopIdx]);
      const stopsDelta = Math.abs(i - stopIdx);
      const rideMins =
        stopsDelta === 0
          ? 0
          : estimateRideSegmentMinutes(rideMeters, stopsDelta, line.category);
      const totalMins = walkMins + (stopsDelta === 0 ? 0 : waitMins + rideMins);
      record({
        stop,
        minMinutes: totalMins,
        minFareMad: line.price_mad,
        viaLine: line,
        isTransfer: false,
      });
    }
  }

  // Pass 2: 1-transfer expansion through reached hub stops
  const hubSeeds = Array.from(bestByHubKey.entries());
  const maxSeedMinutes = mode === 'time' ? threshold - 6 : 65;
  const maxSeedFare = mode === 'budget' ? threshold : 30;

  for (const [hubKey, seed] of hubSeeds) {
    if (seed.minMinutes > maxSeedMinutes || seed.minFareMad >= maxSeedFare) continue;

    for (const line2 of lines) {
      if (line2.id === seed.viaLine.id) continue;
      const transferIdx = line2.stops.findIndex((s) => s.hub_key === hubKey);
      if (transferIdx === -1) continue;

      const cum2 = getCum(line2);
      const transferWait = Math.min(10, Math.max(4, Math.round(line2.frequency_mins / 2)));
      const newFare = seed.minFareMad + line2.price_mad;
      if (mode === 'budget' && newFare > threshold) continue;

      for (let i = 0; i < line2.stops.length; i++) {
        if (i === transferIdx) continue;
        const stop = line2.stops[i];
        const rideMeters = Math.abs(cum2[i] - cum2[transferIdx]);
        const stopsDelta = Math.abs(i - transferIdx);
        const rideMins = estimateRideSegmentMinutes(rideMeters, stopsDelta, line2.category);
        const totalMins = seed.minMinutes + transferWait + rideMins;
        if (mode === 'time' && totalMins > threshold) continue;

        record({
          stop,
          minMinutes: totalMins,
          minFareMad: newFare,
          viaLine: seed.viaLine,
          isTransfer: true,
          transferLine: line2,
        });
      }
    }
  }

  // Filter reachable stops by chosen mode & threshold
  const reachableStops = Array.from(bestByStopId.values()).filter((entry) =>
    mode === 'time' ? entry.minMinutes <= threshold : entry.minFareMad <= threshold,
  );

  // Count unique primary/transfer lines reached
  const lineIdSet = new Set<string>();
  for (const entry of reachableStops) {
    lineIdSet.add(entry.viaLine.id);
    if (entry.transferLine) lineIdSet.add(entry.transferLine.id);
  }

  // Build deduplicated reachable hubs list (prefer hub_key stops, closest in time)
  const sortedForHubs = [...reachableStops].sort((a, b) => {
    const hubA = a.stop.hub_key ? 0 : 1;
    const hubB = b.stop.hub_key ? 0 : 1;
    if (hubA !== hubB) return hubA - hubB;
    if (a.minMinutes !== b.minMinutes) return a.minMinutes - b.minMinutes;
    return a.minFareMad - b.minFareMad;
  });

  const reachableHubs: ReachableStopEntry[] = [];
  const usedHubKeys = new Set<string>();
  const pickedHubStops: BusStop[] = [];

  for (const entry of sortedForHubs) {
    if (haversineMeters(originPoint.lng, originPoint.lat, entry.stop.lng, entry.stop.lat) < 250) {
      continue;
    }
    if (entry.stop.hub_key) {
      if (usedHubKeys.has(entry.stop.hub_key)) continue;
      usedHubKeys.add(entry.stop.hub_key);
    }
    const tooClose = pickedHubStops.some(
      (prev) => haversineMeters(prev.lng, prev.lat, entry.stop.lng, entry.stop.lat) < HUB_DEDUP_METERS,
    );
    if (tooClose) continue;
    pickedHubStops.push(entry.stop);
    reachableHubs.push(entry);
    if (reachableHubs.length >= 18) break;
  }

  reachableHubs.sort((a, b) => a.minMinutes - b.minMinutes);

  // Build GeoJSON soft reach zone circles
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  features.push(
    turf.circle([originPoint.lng, originPoint.lat], 0.42, {
      steps: 20,
      units: 'kilometers',
      properties: { tier: 'origin' },
    }),
  );

  const halfTimeCutoff = Math.round(threshold * 0.6);
  const zonedPoints: { lng: number; lat: number }[] = [];
  for (const entry of reachableStops) {
    const tooClose = zonedPoints.some(
      (p) => haversineMeters(p.lng, p.lat, entry.stop.lng, entry.stop.lat) < ZONE_DEDUP_METERS,
    );
    if (tooClose) continue;
    zonedPoints.push({ lng: entry.stop.lng, lat: entry.stop.lat });

    const isNear =
      mode === 'time' ? entry.minMinutes <= halfTimeCutoff : entry.minFareMad <= 4;
    features.push(
      turf.circle([entry.stop.lng, entry.stop.lat], isNear ? 0.36 : 0.3, {
        steps: 16,
        units: 'kilometers',
        properties: { tier: isNear ? 'near' : 'far' },
      }),
    );
  }

  return {
    originPoint,
    mode,
    threshold,
    reachableStops,
    reachableHubs,
    reachableLineCount: lineIdSet.size,
    zoneGeoJson: {
      type: 'FeatureCollection',
      features,
    },
  };
}

/** Compute map bounds framing the origin point and all reachable hubs. */
export function getReachFocusBounds(
  result: ReachMapResult,
): [[number, number], [number, number]] | null {
  const coords: [number, number][] = [[result.originPoint.lng, result.originPoint.lat]];
  for (const entry of result.reachableHubs) {
    coords.push([entry.stop.lng, entry.stop.lat]);
  }
  return getBboxForCoordinates(coords);
}
