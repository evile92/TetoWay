import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const LINES_PATH = path.join(ROOT, 'public', 'data', 'tetouan-lines.json');
const OSM_STOPS_PATH = path.join(ROOT, 'public', 'data', 'osm-stops.json');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'tetouan-walk.bin');

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const TERRARIUM_ZOOM = 12;
const TERRARIUM_BASE_URL = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium';
const EDGE_FLAG_STEPS = 1;

const WALKABLE_HIGHWAYS = new Set([
  'footway',
  'pedestrian',
  'steps',
  'path',
  'living_street',
  'residential',
  'unclassified',
  'tertiary',
  'tertiary_link',
  'secondary',
  'secondary_link',
  'primary',
  'primary_link',
  'trunk',
  'trunk_link',
  'service',
  'track',
  'road',
  'corridor',
]);

const EXCLUDED_SERVICES = new Set([
  'parking_aisle',
  'driveway',
  'emergency_access',
  'drive-through',
]);

const COVERAGE_RADIUS_METERS = 2400;
const SIMPLIFY_TOLERANCE_METERS = 4.5;
const EARTH_RADIUS_METERS = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;

function haversineMeters(lng1, lat1, lng2, lat2) {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const sinLat = Math.sin(dLat * 0.5);
  const sinLng = Math.sin(dLng * 0.5);
  const a =
    sinLat * sinLat +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointToSegmentMeters(px, py, ax, ay, bx, by, cosLat) {
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * cosLat;
  const x = (px - ax) * mPerDegLng;
  const y = (py - ay) * mPerDegLat;
  const dx = (bx - ax) * mPerDegLng;
  const dy = (by - ay) * mPerDegLat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    return Math.hypot(x, y);
  }
  const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lenSq));
  return Math.hypot(x - t * dx, y - t * dy);
}

// Pure zero-dependency PNG decoder for 8-bit non-interlaced RGB/RGBA Terrarium tiles
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  const pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== pngSig[i]) {
      throw new Error('Invalid PNG signature');
    }
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`,
    );
  }

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const out = Buffer.allocUnsafe(height * stride);

  let rawPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rawPos++];
    const rowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const cur = raw[rawPos++];
      const a = x >= channels ? out[rowStart + x - channels] : 0;
      const b = y > 0 ? out[prevRowStart + x] : 0;
      const c = y > 0 && x >= channels ? out[prevRowStart + x - channels] : 0;

      let val = cur;
      if (filter === 1) {
        val = (cur + a) & 0xff;
      } else if (filter === 2) {
        val = (cur + b) & 0xff;
      } else if (filter === 3) {
        val = (cur + ((a + b) >> 1)) & 0xff;
      } else if (filter === 4) {
        val = (cur + paethPredictor(a, b, c)) & 0xff;
      } else if (filter !== 0) {
        throw new Error(`Unknown PNG filter type: ${filter}`);
      }
      out[rowStart + x] = val;
    }
  }

  return { width, height, channels, data: out };
}

function latLngToTerrariumTilePx(lat, lng, z) {
  const n = 1 << z;
  const fx = ((lng + 180) / 360) * n;
  const rad = lat * DEG_TO_RAD;
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);
  const px = (fx - tx) * 256;
  const py = (fy - ty) * 256;
  return { tx, ty, px, py };
}

function sampleTileElevation(img, px, py) {
  const { width, height, channels, data } = img;
  const maxX = width - 1;
  const maxY = height - 1;
  const x = Math.max(0, Math.min(maxX, px));
  const y = Math.max(0, Math.min(maxY, py));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(maxX, x0 + 1);
  const y1 = Math.min(maxY, y0 + 1);
  const dx = x - x0;
  const dy = y - y0;

  const elevAt = (ix, iy) => {
    const idx = (iy * width + ix) * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    return r * 256 + g + b / 256 - 32768;
  };

  const e00 = elevAt(x0, y0);
  const e10 = elevAt(x1, y0);
  const e01 = elevAt(x0, y1);
  const e11 = elevAt(x1, y1);

  const top = e00 * (1 - dx) + e10 * dx;
  const bot = e01 * (1 - dx) + e11 * dx;
  return top * (1 - dy) + bot * dy;
}

async function fetchTerrariumTile(tx, ty) {
  const url = `${TERRARIUM_BASE_URL}/${TERRARIUM_ZOOM}/${tx}/${ty}.png`;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'TetoWay/1.0' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      return decodePng(buf);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }
  throw lastErr ?? new Error(`Failed tile ${tx}/${ty}`);
}

async function sampleNodeElevations(latE6, lngE6) {
  const N = latE6.length;
  const tileKeys = new Set();
  const nodeTileCoords = new Array(N);

  for (let i = 0; i < N; i++) {
    const info = latLngToTerrariumTilePx(latE6[i] * 1e-6, lngE6[i] * 1e-6, TERRARIUM_ZOOM);
    const key = `${info.tx}/${info.ty}`;
    tileKeys.add(key);
    nodeTileCoords[i] = { key, px: info.px, py: info.py };
  }

  const keysList = Array.from(tileKeys);
  console.log(`Fetching ${keysList.length} Terrarium z=${TERRARIUM_ZOOM} elevation tiles...`);
  const decodedTiles = new Map();

  const CONCURRENCY = 6;
  let nextIdx = 0;
  let doneCount = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, keysList.length) }, async () => {
    while (nextIdx < keysList.length) {
      const idx = nextIdx++;
      const key = keysList[idx];
      const [tx, ty] = key.split('/').map(Number);
      const img = await fetchTerrariumTile(tx, ty);
      decodedTiles.set(key, img);
      doneCount += 1;
      if (doneCount % 10 === 0 || doneCount === keysList.length) {
        console.log(`  Downloaded ${doneCount}/${keysList.length} elevation tiles.`);
      }
    }
  });
  await Promise.all(workers);

  const elevMeters = new Int16Array(N);
  let minElev = Infinity;
  let maxElev = -Infinity;

  for (let i = 0; i < N; i++) {
    const tc = nodeTileCoords[i];
    const img = decodedTiles.get(tc.key);
    const rawElev = img ? sampleTileElevation(img, tc.px, tc.py) : 0;
    const clamped = Math.max(-100, Math.min(5000, Math.round(rawElev)));
    elevMeters[i] = clamped;
    if (clamped < minElev) minElev = clamped;
    if (clamped > maxElev) maxElev = clamped;
  }

  console.log(`Elevation range across ${N.toLocaleString()} nodes: ${minElev}m to ${maxElev}m`);
  return elevMeters;
}

async function fetchStepsEdgeFlags(latE6, lngE6, offsets, targets) {
  const N = latE6.length;
  const E = targets.length;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (let i = 0; i < N; i++) {
    const lat = latE6[i] * 1e-6;
    const lng = lngE6[i] * 1e-6;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  const bb = `${(minLat - 0.002).toFixed(4)},${(minLng - 0.002).toFixed(4)},${(maxLat + 0.002).toFixed(4)},${(maxLng + 0.002).toFixed(4)}`;
  const query = `[out:json][timeout:60];(way["highway"="steps"](${bb}););(._;>;);out body;`;

  let elements = null;
  let lastErr = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`Querying OSM steps from ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'TetoWay/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(50_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data.elements)) {
        throw new Error('Malformed Overpass response');
      }
      elements = data.elements;
      console.log(`Received ${elements.length} OSM step elements.`);
      break;
    } catch (err) {
      lastErr = err;
      console.warn(`  Failed on ${endpoint}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  if (!elements) {
    throw lastErr ?? new Error('Unable to fetch OSM steps');
  }

  const nodes = new Map();
  const ways = [];
  for (const el of elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodes.set(el.id, { lat: el.lat, lng: el.lon });
    } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
      ways.push(el.nodes);
    }
  }

  // Build spatial hash of step segments (~55m cells)
  const cellDeg = 0.0005;
  const grid = new Map();
  const cellKey = (cx, cy) => `${cx},${cy}`;
  let segmentCount = 0;

  for (const wayNodes of ways) {
    for (let i = 0; i < wayNodes.length - 1; i++) {
      const a = nodes.get(wayNodes[i]);
      const b = nodes.get(wayNodes[i + 1]);
      if (!a || !b) continue;
      const seg = { ax: a.lng, ay: a.lat, bx: b.lng, by: b.lat };
      segmentCount += 1;

      const minCx = Math.floor(Math.min(a.lng, b.lng) / cellDeg) - 1;
      const maxCx = Math.floor(Math.max(a.lng, b.lng) / cellDeg) + 1;
      const minCy = Math.floor(Math.min(a.lat, b.lat) / cellDeg) - 1;
      const maxCy = Math.floor(Math.max(a.lat, b.lat) / cellDeg) + 1;

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const k = cellKey(cx, cy);
          let bucket = grid.get(k);
          if (!bucket) {
            bucket = [];
            grid.set(k, bucket);
          }
          bucket.push(seg);
        }
      }
    }
  }

  console.log(`Indexed ${ways.length} OSM step ways (${segmentCount} segments).`);

  const isPointNearStep = (lng, lat, maxMeters) => {
    const cx = Math.floor(lng / cellDeg);
    const cy = Math.floor(lat / cellDeg);
    const bucket = grid.get(cellKey(cx, cy));
    if (!bucket) return false;
    const cosLat = Math.cos(lat * DEG_TO_RAD);
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i];
      if (pointToSegmentMeters(lng, lat, s.ax, s.ay, s.bx, s.by, cosLat) <= maxMeters) {
        return true;
      }
    }
    return false;
  };

  const edgeFlags = new Uint8Array(E);
  let flaggedCount = 0;

  for (let u = 0; u < N; u++) {
    const uLat = latE6[u] * 1e-6;
    const uLng = lngE6[u] * 1e-6;
    const uNear = isPointNearStep(uLng, uLat, 10);
    const start = offsets[u];
    const end = offsets[u + 1];

    for (let e = start; e < end; e++) {
      const v = targets[e];
      const vLat = latE6[v] * 1e-6;
      const vLng = lngE6[v] * 1e-6;
      const midLat = (uLat + vLat) * 0.5;
      const midLng = (uLng + vLng) * 0.5;

      // Require midpoint close to a step segment AND at least one endpoint close to reduce false positives on parallel streets
      if (isPointNearStep(midLng, midLat, 10) && (uNear || isPointNearStep(vLng, vLat, 10))) {
        edgeFlags[e] = EDGE_FLAG_STEPS;
        flaggedCount += 1;
      }
    }
  }

  console.log(`Flagged ${flaggedCount.toLocaleString()} directed edges as stairs (EDGE_FLAG_STEPS).`);
  return edgeFlags;
}

function writeWalkGraphV2(latE6, lngE6, offsets, targets, weights, elevMeters, edgeFlags) {
  const N = latE6.length;
  const directedEdgeCount = targets.length;
  const headerBytes = 16;
  const latBytes = N * 4;
  const lngBytes = N * 4;
  const offsetsBytes = (N + 1) * 4;
  const targetsBytes = directedEdgeCount * 4;
  const weightsBytes = directedEdgeCount * 2;
  const elevBytes = N * 2;
  const flagsBytes = directedEdgeCount;
  const totalBytes =
    headerBytes + latBytes + lngBytes + offsetsBytes + targetsBytes + weightsBytes + elevBytes + flagsBytes;

  const outBuf = Buffer.allocUnsafe(totalBytes);
  outBuf.write('TTWK', 0, 4, 'ascii');
  outBuf.writeUInt32LE(2, 4);
  outBuf.writeUInt32LE(N, 8);
  outBuf.writeUInt32LE(directedEdgeCount, 12);

  let pos = headerBytes;
  Buffer.from(latE6.buffer, latE6.byteOffset, latE6.byteLength).copy(outBuf, pos);
  pos += latBytes;
  Buffer.from(lngE6.buffer, lngE6.byteOffset, lngE6.byteLength).copy(outBuf, pos);
  pos += lngBytes;
  Buffer.from(offsets.buffer, offsets.byteOffset, offsets.byteLength).copy(outBuf, pos);
  pos += offsetsBytes;
  Buffer.from(targets.buffer, targets.byteOffset, targets.byteLength).copy(outBuf, pos);
  pos += targetsBytes;
  Buffer.from(weights.buffer, weights.byteOffset, weights.byteLength).copy(outBuf, pos);
  pos += weightsBytes;
  Buffer.from(elevMeters.buffer, elevMeters.byteOffset, elevMeters.byteLength).copy(outBuf, pos);
  pos += elevBytes;
  Buffer.from(edgeFlags.buffer, edgeFlags.byteOffset, edgeFlags.byteLength).copy(outBuf, pos);

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, outBuf);

  const gzipped = zlib.gzipSync(outBuf, { level: 9 });
  console.log('\n=== TetoWay Offline Walk Graph Built (TTWK v2) ===');
  console.log(`Nodes:          ${N.toLocaleString()}`);
  console.log(
    `Directed edges: ${directedEdgeCount.toLocaleString()} (${(directedEdgeCount / 2).toLocaleString()} segments)`,
  );
  console.log(`Raw binary:     ${(outBuf.length / 1024).toFixed(1)} KB -> ${OUT_PATH}`);
  console.log(`Gzipped (wire): ${(gzipped.length / 1024).toFixed(1)} KB`);
}

async function runEnrichMode() {
  if (!fs.existsSync(OUT_PATH)) {
    throw new Error(`Missing existing walk graph at ${OUT_PATH}. Run without --enrich first.`);
  }
  console.log(`Reading existing walk graph from ${OUT_PATH}...`);
  const fileBuf = fs.readFileSync(OUT_PATH);
  const ab = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
  const view = new DataView(ab);
  const magic = fileBuf.toString('ascii', 0, 4);
  const version = view.getUint32(4, true);
  const N = view.getUint32(8, true);
  const E = view.getUint32(12, true);

  if (magic !== 'TTWK' || (version !== 1 && version !== 2)) {
    throw new Error(`Unsupported walk graph header: magic=${magic} version=${version}`);
  }

  let offset = 16;
  const latE6 = new Int32Array(ab, offset, N);
  offset += N * 4;
  const lngE6 = new Int32Array(ab, offset, N);
  offset += N * 4;
  const offsets = new Uint32Array(ab, offset, N + 1);
  offset += (N + 1) * 4;
  const targets = new Uint32Array(ab, offset, E);
  offset += E * 4;
  const weights = new Uint16Array(ab, offset, E);

  console.log(`Loaded TTWK v${version}: ${N.toLocaleString()} nodes, ${E.toLocaleString()} directed edges.`);

  const [elevMeters, edgeFlags] = await Promise.all([
    sampleNodeElevations(latE6, lngE6),
    fetchStepsEdgeFlags(latE6, lngE6, offsets, targets),
  ]);

  writeWalkGraphV2(latE6, lngE6, offsets, targets, weights, elevMeters, edgeFlags);
}

function douglasPeuckerIndices(chain, nodeCoords, toleranceMeters) {
  if (chain.length <= 2) return chain;

  const first = nodeCoords.get(chain[0]);
  const last = nodeCoords.get(chain[chain.length - 1]);
  const cosLat = Math.cos(((first.lat + last.lat) * 0.5) * DEG_TO_RAD);

  let maxDist = -1;
  let splitIdx = -1;
  for (let i = 1; i < chain.length - 1; i++) {
    const pt = nodeCoords.get(chain[i]);
    const dist = pointToSegmentMeters(
      pt.lng,
      pt.lat,
      first.lng,
      first.lat,
      last.lng,
      last.lat,
      cosLat,
    );
    if (dist > maxDist) {
      maxDist = dist;
      splitIdx = i;
    }
  }

  if (maxDist > toleranceMeters && splitIdx !== -1) {
    const left = douglasPeuckerIndices(chain.slice(0, splitIdx + 1), nodeCoords, toleranceMeters);
    const right = douglasPeuckerIndices(chain.slice(splitIdx), nodeCoords, toleranceMeters);
    return [...left.slice(0, -1), ...right];
  }

  return [chain[0], chain[chain.length - 1]];
}

function loadAllStops() {
  const lines = JSON.parse(fs.readFileSync(LINES_PATH, 'utf8'));
  const osmStops = fs.existsSync(OSM_STOPS_PATH)
    ? JSON.parse(fs.readFileSync(OSM_STOPS_PATH, 'utf8'))
    : [];

  const points = [];
  for (const line of lines) {
    for (const stop of line.stops) {
      points.push({ lat: stop.lat, lng: stop.lng });
    }
  }
  for (const s of osmStops) {
    points.push({ lat: s.lat, lng: s.lng });
  }
  return points;
}

function buildStopCoverageIndex(stops, radiusMeters) {
  const cellDeg = 0.025;
  const grid = new Map();
  const key = (cx, cy) => `${cx},${cy}`;

  for (const s of stops) {
    const cx = Math.floor(s.lng / cellDeg);
    const cy = Math.floor(s.lat / cellDeg);
    const k = key(cx, cy);
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(s);
  }

  return {
    isNearStop(lat, lng) {
      const cx = Math.floor(lng / cellDeg);
      const cy = Math.floor(lat / cellDeg);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(key(cx + dx, cy + dy));
          if (!bucket) continue;
          for (const s of bucket) {
            if (haversineMeters(lng, lat, s.lng, s.lat) <= radiusMeters) {
              return true;
            }
          }
        }
      }
      return false;
    },
  };
}

function isWayWalkable(tags) {
  if (!tags || !tags.highway) return false;
  if (!WALKABLE_HIGHWAYS.has(tags.highway)) return false;

  const foot = tags.foot;
  if (foot === 'no' || foot === 'private' || foot === 'prohibited') return false;

  const access = tags.access;
  if (
    (access === 'private' || access === 'no' || access === 'military') &&
    foot !== 'yes' &&
    foot !== 'permissive' &&
    foot !== 'designated'
  ) {
    return false;
  }

  if (tags.highway === 'service' && tags.service && EXCLUDED_SERVICES.has(tags.service)) {
    return false;
  }

  return true;
}

async function fetchOverpassTile(bbox, label) {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const highwayRegex = Array.from(WALKABLE_HIGHWAYS).join('|');
  const query = `[out:json][timeout:120];(way["highway"~"^(${highwayRegex})$"](${minLat},${minLng},${maxLat},${maxLng}););(._;>;);out body;`;

  let lastErr = null;
  for (let attempt = 0; attempt < OVERPASS_ENDPOINTS.length; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[attempt];
    try {
      console.log(`  [${label}] Querying ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'TetoWay/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data.elements)) {
        throw new Error('Malformed Overpass response');
      }
      console.log(`  [${label}] Received ${data.elements.length} OSM elements.`);
      return data.elements;
    } catch (err) {
      lastErr = err;
      console.warn(`  [${label}] Failed on ${endpoint}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastErr ?? new Error(`All Overpass endpoints failed for ${label}`);
}

function buildActiveTiles(stops) {
  const tileStep = 0.16;
  const margin = 0.025;
  const activeCells = new Set();

  for (const s of stops) {
    const tx = Math.floor(s.lng / tileStep);
    const ty = Math.floor(s.lat / tileStep);
    activeCells.add(`${tx},${ty}`);
  }

  const tiles = [];
  for (const cell of activeCells) {
    const [tx, ty] = cell.split(',').map(Number);
    const minLng = Number((tx * tileStep - margin).toFixed(4));
    const maxLng = Number(((tx + 1) * tileStep + margin).toFixed(4));
    const minLat = Number((ty * tileStep - margin).toFixed(4));
    const maxLat = Number(((ty + 1) * tileStep + margin).toFixed(4));
    tiles.push({ label: `tile_${tx}_${ty}`, bbox: [minLat, minLng, maxLat, maxLng] });
  }
  return tiles;
}

async function runFullBuild() {
  console.log('Loading TetoWay transit stops...');
  const stops = loadAllStops();
  console.log(`Loaded ${stops.length} transit + OSM stop reference points.`);

  const coverage = buildStopCoverageIndex(stops, COVERAGE_RADIUS_METERS);
  const tiles = buildActiveTiles(stops);
  console.log(`Querying ${tiles.length} Overpass tiles covering all transit corridors...`);

  const osmNodes = new Map();
  const osmWays = new Map();

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const elements = await fetchOverpassTile(tile.bbox, `${i + 1}/${tiles.length} ${tile.label}`);
    for (const el of elements) {
      if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
        osmNodes.set(el.id, { lat: el.lat, lng: el.lon });
      } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
        if (isWayWalkable(el.tags)) {
          osmWays.set(el.id, {
            nodes: el.nodes,
            isSteps: el.tags?.highway === 'steps',
          });
        }
      }
    }
    if (i < tiles.length - 1) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  console.log(`Raw OSM totals: ${osmNodes.size} nodes, ${osmWays.size} walkable ways.`);

  const keptWays = [];
  const nodeUsageCount = new Map();

  for (const way of osmWays.values()) {
    const validNodes = way.nodes.filter((id) => osmNodes.has(id));
    if (validNodes.length < 2) continue;

    let touchesCoverage = false;
    for (let i = 0; i < validNodes.length; i++) {
      const pt = osmNodes.get(validNodes[i]);
      if (coverage.isNearStop(pt.lat, pt.lng)) {
        touchesCoverage = true;
        break;
      }
    }
    if (!touchesCoverage) continue;

    keptWays.push({ nodes: validNodes, isSteps: way.isSteps });
    for (let i = 0; i < validNodes.length; i++) {
      const nid = validNodes[i];
      const inc = i === 0 || i === validNodes.length - 1 ? 1 : 2;
      nodeUsageCount.set(nid, (nodeUsageCount.get(nid) ?? 0) + inc);
    }
  }

  console.log(`Ways inside ${COVERAGE_RADIUS_METERS}m transit coverage: ${keptWays.length}`);

  const adj = new Map();
  const stepPairs = new Set();

  function addUndirectedEdge(u, v, isSteps) {
    if (u === v) return;
    let setU = adj.get(u);
    if (!setU) {
      setU = new Set();
      adj.set(u, setU);
    }
    setU.add(v);

    let setV = adj.get(v);
    if (!setV) {
      setV = new Set();
      adj.set(v, setV);
    }
    setV.add(u);

    if (isSteps) {
      stepPairs.add(`${u}|${v}`);
      stepPairs.add(`${v}|${u}`);
    }
  }

  for (const way of keptWays) {
    const wayNodes = way.nodes;
    let segStart = 0;
    for (let i = 1; i < wayNodes.length; i++) {
      const isEnd = i === wayNodes.length - 1;
      const isJunction = (nodeUsageCount.get(wayNodes[i]) ?? 0) > 2;
      if (isEnd || isJunction) {
        const subChain = wayNodes.slice(segStart, i + 1);
        const simplified = douglasPeuckerIndices(subChain, osmNodes, SIMPLIFY_TOLERANCE_METERS);
        for (let k = 0; k < simplified.length - 1; k++) {
          addUndirectedEdge(simplified[k], simplified[k + 1], way.isSteps);
        }
        segStart = i;
      }
    }
  }

  const nearStopStrict = buildStopCoverageIndex(stops, 300);
  const visited = new Set();
  const keptNodeIds = [];

  for (const startId of adj.keys()) {
    if (visited.has(startId)) continue;
    const component = [];
    const queue = [startId];
    visited.add(startId);
    let head = 0;
    let hasNearbyStop = false;

    while (head < queue.length) {
      const cur = queue[head++];
      component.push(cur);
      if (!hasNearbyStop) {
        const pt = osmNodes.get(cur);
        if (nearStopStrict.isNearStop(pt.lat, pt.lng)) {
          hasNearbyStop = true;
        }
      }
      const neighbors = adj.get(cur);
      if (!neighbors) continue;
      for (const nxt of neighbors) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    if (component.length >= 4 || hasNearbyStop) {
      for (const id of component) {
        keptNodeIds.push(id);
      }
    }
  }

  const idToIdx = new Map();
  for (let i = 0; i < keptNodeIds.length; i++) {
    idToIdx.set(keptNodeIds[i], i);
  }

  const N = keptNodeIds.length;
  const latE6 = new Int32Array(N);
  const lngE6 = new Int32Array(N);
  const offsets = new Uint32Array(N + 1);

  let directedEdgeCount = 0;
  for (let u = 0; u < N; u++) {
    const osmId = keptNodeIds[u];
    const pt = osmNodes.get(osmId);
    latE6[u] = Math.round(pt.lat * 1e6);
    lngE6[u] = Math.round(pt.lng * 1e6);
    offsets[u] = directedEdgeCount;
    const neighbors = adj.get(osmId);
    if (neighbors) {
      for (const nbId of neighbors) {
        if (idToIdx.has(nbId)) {
          directedEdgeCount++;
        }
      }
    }
  }
  offsets[N] = directedEdgeCount;

  const targets = new Uint32Array(directedEdgeCount);
  const weights = new Uint16Array(directedEdgeCount);
  const edgeFlags = new Uint8Array(directedEdgeCount);

  let cursor = 0;
  for (let u = 0; u < N; u++) {
    const osmId = keptNodeIds[u];
    const ptU = osmNodes.get(osmId);
    const neighbors = adj.get(osmId);
    if (!neighbors) continue;

    for (const nbId of neighbors) {
      const v = idToIdx.get(nbId);
      if (v === undefined) continue;
      const ptV = osmNodes.get(nbId);
      const dist = Math.round(haversineMeters(ptU.lng, ptU.lat, ptV.lng, ptV.lat));
      targets[cursor] = v;
      weights[cursor] = Math.max(1, Math.min(65535, dist));
      edgeFlags[cursor] = stepPairs.has(`${osmId}|${nbId}`) ? EDGE_FLAG_STEPS : 0;
      cursor++;
    }
  }

  const elevMeters = await sampleNodeElevations(latE6, lngE6);
  writeWalkGraphV2(latE6, lngE6, offsets, targets, weights, elevMeters, edgeFlags);
}

const isEnrich = process.argv.includes('--enrich');
(isEnrich ? runEnrichMode() : runFullBuild()).catch((err) => {
  console.error('Walk graph build failed:', err);
  process.exit(1);
});
