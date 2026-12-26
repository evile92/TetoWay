import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LINES_PATH = path.join(ROOT, 'public', 'data', 'tetouan-lines.json');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'stop-landmarks.json');

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const MAX_DISTANCE_METERS = 85;
const EARTH_RADIUS_METERS = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;

const ARABIC_RE = /[\u0600-\u06FF]/;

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

function normalizeName(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

function classifyPoi(tags) {
  const amenity = tags.amenity || '';
  const shop = tags.shop || '';
  const place = tags.place || '';
  const historic = tags.historic || '';
  const leisure = tags.leisure || '';

  if (amenity === 'place_of_worship') return { cat: 'mosque', priority: 3 };
  if (amenity === 'hospital' || amenity === 'clinic') return { cat: 'health', priority: 3 };
  if (amenity === 'university' || amenity === 'college' || amenity === 'school') {
    return { cat: 'education', priority: 3 };
  }
  if (place === 'square') return { cat: 'square', priority: 3 };
  if (historic === 'monument' || historic === 'gate' || historic === 'memorial') {
    return { cat: 'landmark', priority: 3 };
  }
  if (amenity === 'marketplace' || shop === 'mall') return { cat: 'market', priority: 3 };

  if (amenity === 'pharmacy') return { cat: 'pharmacy', priority: 2 };
  if (amenity === 'bank' || amenity === 'post_office') return { cat: 'bank', priority: 2 };
  if (shop === 'supermarket') return { cat: 'market', priority: 2 };
  if (amenity === 'fuel') return { cat: 'fuel', priority: 2 };
  if (leisure === 'park' || leisure === 'garden') return { cat: 'landmark', priority: 2 };

  if (amenity === 'cafe' || shop === 'bakery') return { cat: 'cafe', priority: 1 };
  return null;
}

function extractBilingualNames(tags) {
  const nameRaw = (tags.name || '').trim();
  const nameAr = (tags['name:ar'] || '').trim();
  const nameEn = (tags['name:en'] || '').trim();
  const nameFr = (tags['name:fr'] || '').trim();

  let ar = nameAr || (ARABIC_RE.test(nameRaw) ? nameRaw : '');
  let en = nameEn || nameFr || (!ARABIC_RE.test(nameRaw) ? nameRaw : '');

  if (!en && ar) en = ar;
  if (!ar && en) ar = en;

  if (!en && !ar) return null;
  if (en.length < 2 && ar.length < 2) return null;

  return {
    en: en.slice(0, 64),
    ar: ar.slice(0, 64),
  };
}

function isDuplicateOfStop(poi, stop) {
  const stopEn = normalizeName(stop.name_en);
  const stopAr = normalizeName(stop.name_ar);
  const poiEn = normalizeName(poi.en);
  const poiAr = normalizeName(poi.ar);

  const pairs = [
    [stopEn, poiEn],
    [stopAr, poiAr],
  ];

  for (const [s, p] of pairs) {
    if (!s || !p) continue;
    if (s === p) return true;
    if (p.length >= 4 && s.length >= 4 && (s.includes(p) || p.includes(s))) {
      return true;
    }
  }
  return false;
}

function buildActiveTiles(stops) {
  const tileStep = 0.14;
  const margin = 0.01;
  const cells = new Set();
  for (const s of stops) {
    const tx = Math.floor(s.lng / tileStep);
    const ty = Math.floor(s.lat / tileStep);
    cells.add(`${tx},${ty}`);
  }
  const tiles = [];
  for (const cell of cells) {
    const [tx, ty] = cell.split(',').map(Number);
    tiles.push({
      label: `tile_${tx}_${ty}`,
      bbox: [
        Number((ty * tileStep - margin).toFixed(4)),
        Number((tx * tileStep - margin).toFixed(4)),
        Number(((ty + 1) * tileStep + margin).toFixed(4)),
        Number(((tx + 1) * tileStep + margin).toFixed(4)),
      ],
    });
  }
  return tiles;
}

async function fetchOverpassTile(bbox, label) {
  const [minLat, minLng, maxLat, maxLng] = bbox;
  const bb = `${minLat},${minLng},${maxLat},${maxLng}`;
  const query = `[out:json][timeout:60];(
    node["amenity"~"^(place_of_worship|pharmacy|hospital|clinic|university|college|school|bank|post_office|marketplace|fuel|cafe)$"]["name"](${bb});
    way["amenity"~"^(place_of_worship|pharmacy|hospital|clinic|university|college|school|bank|post_office|marketplace|fuel|cafe)$"]["name"](${bb});
    node["shop"~"^(supermarket|mall|bakery)$"]["name"](${bb});
    way["shop"~"^(supermarket|mall|bakery)$"]["name"](${bb});
    node["place"="square"]["name"](${bb});
    way["place"="square"]["name"](${bb});
    node["historic"~"^(monument|gate|memorial)$"]["name"](${bb});
    way["historic"~"^(monument|gate|memorial)$"]["name"](${bb});
    way["leisure"~"^(park|garden)$"]["name"](${bb});
  );out center tags;`;

  let lastErr = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`  [${label}] Querying ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'TetoWay/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data.elements)) {
        throw new Error('Malformed Overpass response');
      }
      console.log(`  [${label}] Received ${data.elements.length} named POIs.`);
      return data.elements;
    } catch (err) {
      lastErr = err;
      console.warn(`  [${label}] Failed on ${endpoint}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastErr ?? new Error(`All Overpass endpoints failed for ${label}`);
}

async function main() {
  const lines = JSON.parse(fs.readFileSync(LINES_PATH, 'utf8'));
  const stops = [];
  for (const line of lines) {
    for (const stop of line.stops) {
      stops.push(stop);
    }
  }
  console.log(`Loaded ${stops.length} transit stops from ${lines.length} lines.`);

  const tiles = buildActiveTiles(stops);
  console.log(`Querying ${tiles.length} Overpass tiles for nearby landmarks...`);

  const poiMap = new Map();
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const elements = await fetchOverpassTile(tile.bbox, `${i + 1}/${tiles.length} ${tile.label}`);
    for (const el of elements) {
      const tags = el.tags;
      if (!tags) continue;
      const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
      const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      const cls = classifyPoi(tags);
      if (!cls) continue;
      const names = extractBilingualNames(tags);
      if (!names) continue;

      const key = `${el.type}:${el.id}`;
      if (!poiMap.has(key)) {
        poiMap.set(key, {
          lat,
          lng,
          cat: cls.cat,
          priority: cls.priority,
          en: names.en,
          ar: names.ar,
        });
      }
    }
    if (i < tiles.length - 1) {
      await new Promise((r) => setTimeout(r, 900));
    }
  }

  const pois = Array.from(poiMap.values());
  console.log(`Normalized ${pois.length} unique named POIs.`);

  // Spatial grid (~220m cells) for fast stop -> nearest landmark matching
  const cellDeg = 0.002;
  const grid = new Map();
  const cellKey = (cx, cy) => `${cx},${cy}`;
  for (const poi of pois) {
    const k = cellKey(Math.floor(poi.lng / cellDeg), Math.floor(poi.lat / cellDeg));
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(poi);
  }

  const result = {};
  let matched = 0;
  const catCounts = {};

  for (const stop of stops) {
    const cx = Math.floor(stop.lng / cellDeg);
    const cy = Math.floor(stop.lat / cellDeg);

    let best = null;
    let bestScore = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get(cellKey(cx + dx, cy + dy));
        if (!bucket) continue;
        for (const poi of bucket) {
          const dist = haversineMeters(stop.lng, stop.lat, poi.lng, poi.lat);
          if (dist > MAX_DISTANCE_METERS) continue;
          if (isDuplicateOfStop(poi, stop)) continue;

          // Strongly favor higher prominence while respecting close distance
          const priorityBonus = poi.priority === 3 ? -32 : poi.priority === 2 ? -15 : 0;
          const score = dist + priorityBonus;
          if (score < bestScore) {
            bestScore = score;
            best = { poi, dist: Math.round(dist) };
          }
        }
      }
    }

    if (best) {
      result[stop.id] = {
        en: best.poi.en,
        ar: best.poi.ar,
        cat: best.poi.cat,
        dist: best.dist,
      };
      matched += 1;
      catCounts[best.poi.cat] = (catCounts[best.poi.cat] ?? 0) + 1;
    }
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(result));
  const stats = fs.statSync(OUT_PATH);

  console.log('\n=== Stop Landmarks Built ===');
  console.log(`Matched stops: ${matched} / ${stops.length}`);
  console.log(`Categories:   `, catCounts);
  console.log(`Output size:   ${(stats.size / 1024).toFixed(1)} KB -> ${OUT_PATH}`);
}

main().catch((err) => {
  console.error('Stop landmarks build failed:', err);
  process.exit(1);
});
