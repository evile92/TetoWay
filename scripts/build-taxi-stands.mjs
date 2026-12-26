import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_PATH = path.join(ROOT, 'public', 'data', 'taxi-stands.json');

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const REGION_BBOX = [35.30, -5.58, 35.86, -5.06];
const DEDUP_METERS = 120;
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

// Curated Tetouan & regional taxi hubs anchored to verified corridor coordinates
const CURATED_STANDS = [
  {
    id: 'curated-grand-tetouan-main',
    type: 'both',
    name_en: 'Tetouan Main Grand Taxi Stand (Av. des FAR / Gare Routière)',
    name_ar: 'محطة الطاكسي الكبير الرئيسية (قرب المحطة الطرقية)',
    lat: 35.58098,
    lng: -5.35303,
    corridors: [
      { hubKey: 'martil', name_en: 'Martil', name_ar: 'مرتيل', fareMinMad: 8, fareMaxMad: 10, minutes: 14 },
      { hubKey: 'mdiq', name_en: "M'diq", name_ar: 'المضيق', fareMinMad: 10, fareMaxMad: 12, minutes: 18 },
      { hubKey: 'fnideq', name_en: 'Fnideq', name_ar: 'الفنيدق', fareMinMad: 15, fareMaxMad: 20, minutes: 35 },
      { hubKey: 'oued_laou', name_en: 'Oued Laou', name_ar: 'واد لاو', fareMinMad: 20, fareMaxMad: 25, minutes: 45 },
      { hubKey: 'ben_karrich', name_en: 'Dar Ben Karrich', name_ar: 'دار بن قريش', fareMinMad: 6, fareMaxMad: 8, minutes: 12 },
      { hubKey: 'ain_lahcen', name_en: 'Ain Lahcen', name_ar: 'عين الحصن', fareMinMad: 10, fareMaxMad: 12, minutes: 20 },
      { hubKey: 'khemis_anjra', name_en: 'Khemis Anjra', name_ar: 'خميس أنجرة', fareMinMad: 12, fareMaxMad: 15, minutes: 25 },
    ],
  },
  {
    id: 'curated-petit-rommana',
    type: 'petit',
    name_en: 'Rommana / Avenue Rif Taxi Stand',
    name_ar: 'موقف طاكسي الرمانة (شارع الريف)',
    lat: 35.56549,
    lng: -5.39242,
  },
  {
    id: 'curated-both-ancienne-gare',
    type: 'both',
    name_en: 'Old Railway Station Taxi Stand',
    name_ar: 'موقف طاكسي المحطة القديمة',
    lat: 35.56677,
    lng: -5.36653,
    corridors: [
      { hubKey: 'ben_karrich', name_en: 'Dar Ben Karrich', name_ar: 'دار بن قريش', fareMinMad: 6, fareMaxMad: 8, minutes: 12 },
      { hubKey: 'zinate', name_en: 'Zinate', name_ar: 'الزينات', fareMinMad: 8, fareMaxMad: 10, minutes: 18 },
      { hubKey: 'arbaa_beni_hassan', name_en: 'Arbaa Beni Hassan', name_ar: 'أربعاء بني حسان', fareMinMad: 12, fareMaxMad: 15, minutes: 35 },
      { hubKey: 'oued_laou', name_en: 'Oued Laou', name_ar: 'واد لاو', fareMinMad: 20, fareMaxMad: 25, minutes: 45 },
    ],
  },
  {
    id: 'curated-petit-saniat-rmel',
    type: 'petit',
    name_en: 'Saniat Rmel Hospital Taxi Stand',
    name_ar: 'موقف طاكسي مستشفى سانية الرمل',
    lat: 35.57408,
    lng: -5.34879,
  },
  {
    id: 'curated-petit-mhannech',
    type: 'petit',
    name_en: "M'hannech / Faculty of Sciences Taxi Stand",
    name_ar: 'موقف طاكسي المحنش (كلية العلوم)',
    lat: 35.56072,
    lng: -5.36197,
  },
  {
    id: 'curated-grand-martil',
    type: 'grand',
    name_en: 'Martil Grand Taxi Stand',
    name_ar: 'محطة الطاكسي الكبير مرتيل',
    lat: 35.61798,
    lng: -5.27519,
    corridors: [
      { hubKey: 'rommana', name_en: 'Tetouan', name_ar: 'تطوان', fareMinMad: 8, fareMaxMad: 10, minutes: 14 },
      { hubKey: 'mdiq', name_en: "M'diq", name_ar: 'المضيق', fareMinMad: 7, fareMaxMad: 9, minutes: 12 },
      { hubKey: 'fnideq', name_en: 'Fnideq', name_ar: 'الفنيدق', fareMinMad: 15, fareMaxMad: 18, minutes: 30 },
    ],
  },
  {
    id: 'curated-grand-mdiq',
    type: 'grand',
    name_en: "M'diq Grand Taxi Stand",
    name_ar: 'محطة الطاكسي الكبير المضيق',
    lat: 35.68544,
    lng: -5.32296,
    corridors: [
      { hubKey: 'rommana', name_en: 'Tetouan', name_ar: 'تطوان', fareMinMad: 10, fareMaxMad: 12, minutes: 18 },
      { hubKey: 'martil', name_en: 'Martil', name_ar: 'مرتيل', fareMinMad: 7, fareMaxMad: 9, minutes: 12 },
      { hubKey: 'fnideq', name_en: 'Fnideq', name_ar: 'الفنيدق', fareMinMad: 8, fareMaxMad: 10, minutes: 18 },
    ],
  },
  {
    id: 'curated-grand-fnideq',
    type: 'grand',
    name_en: 'Fnideq Grand Taxi Stand',
    name_ar: 'محطة الطاكسي الكبير الفنيدق',
    lat: 35.84141,
    lng: -5.35511,
    corridors: [
      { hubKey: 'rommana', name_en: 'Tetouan', name_ar: 'تطوان', fareMinMad: 15, fareMaxMad: 20, minutes: 35 },
      { hubKey: 'mdiq', name_en: "M'diq", name_ar: 'المضيق', fareMinMad: 8, fareMaxMad: 10, minutes: 18 },
      { hubKey: 'martil', name_en: 'Martil', name_ar: 'مرتيل', fareMinMad: 15, fareMaxMad: 18, minutes: 30 },
    ],
  },
  {
    id: 'curated-grand-oued-laou',
    type: 'grand',
    name_en: 'Oued Laou Grand Taxi Stand',
    name_ar: 'محطة الطاكسي الكبير واد لاو',
    lat: 35.44921,
    lng: -5.09164,
    corridors: [
      { hubKey: 'rommana', name_en: 'Tetouan', name_ar: 'تطوان', fareMinMad: 20, fareMaxMad: 25, minutes: 45 },
    ],
  },
  {
    id: 'curated-grand-ben-karrich',
    type: 'grand',
    name_en: 'Dar Ben Karrich Grand Taxi Stand',
    name_ar: 'محطة الطاكسي الكبير دار بن قريش',
    lat: 35.50764,
    lng: -5.42551,
    corridors: [
      { hubKey: 'ancienne_gare', name_en: 'Tetouan', name_ar: 'تطوان', fareMinMad: 6, fareMaxMad: 8, minutes: 12 },
    ],
  },
];

function extractNames(tags = {}) {
  const raw = (tags.name || '').trim();
  const ar = (tags['name:ar'] || '').trim() || (ARABIC_RE.test(raw) ? raw : '');
  const en =
    (tags['name:en'] || '').trim() ||
    (tags['name:fr'] || '').trim() ||
    (!ARABIC_RE.test(raw) ? raw : '');

  if (!en && !ar) {
    return { en: 'Taxi Stand', ar: 'موقف طاكسي' };
  }
  return {
    en: (en || ar).slice(0, 64),
    ar: (ar || en).slice(0, 64),
  };
}

function classifyOsmTaxiType(tags = {}) {
  const joined = `${tags.name || ''} ${tags['name:ar'] || ''} ${tags['name:fr'] || ''} ${tags.description || ''}`.toLowerCase();
  if (joined.includes('grand') || joined.includes('كبير') || joined.includes('الكبير')) {
    return 'grand';
  }
  if (joined.includes('petit') || joined.includes('صغير') || joined.includes('الصغير')) {
    return 'petit';
  }
  return 'petit';
}

async function fetchOsmTaxiStands() {
  const [minLat, minLng, maxLat, maxLng] = REGION_BBOX;
  const query = `[out:json][timeout:45];(
    node["amenity"="taxi"](${minLat},${minLng},${maxLat},${maxLng});
    way["amenity"="taxi"](${minLat},${minLng},${maxLat},${maxLng});
  );out center tags;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`Querying ${endpoint} for amenity=taxi...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'TetoWay/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(40_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data.elements)) {
        throw new Error('Malformed Overpass response');
      }
      console.log(`Received ${data.elements.length} OSM taxi elements.`);
      return data.elements;
    } catch (err) {
      console.warn(`Failed on ${endpoint}: ${err.message}`);
    }
  }
  return [];
}

async function main() {
  const stands = CURATED_STANDS.map((s) => ({ ...s }));
  const osmElements = await fetchOsmTaxiStands();
  let added = 0;

  for (const el of osmElements) {
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const duplicate = stands.some(
      (existing) => haversineMeters(existing.lng, existing.lat, lng, lat) <= DEDUP_METERS,
    );
    if (duplicate) continue;

    const names = extractNames(el.tags);
    stands.push({
      id: `osm-${el.type}-${el.id}`,
      type: classifyOsmTaxiType(el.tags),
      name_en: names.en,
      name_ar: names.ar,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    });
    added += 1;
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(stands, null, 2));
  const stats = fs.statSync(OUT_PATH);

  console.log('\n=== Taxi Stands Built ===');
  console.log(`Curated: ${CURATED_STANDS.length}, OSM added: ${added}, Total: ${stands.length}`);
  console.log(`Output size: ${(stats.size / 1024).toFixed(1)} KB -> ${OUT_PATH}`);
}

main().catch((err) => {
  console.error('Taxi stands build failed:', err);
  process.exit(1);
});
