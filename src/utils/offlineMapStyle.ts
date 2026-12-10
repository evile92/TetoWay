import { BLACK, DARK, GRAYSCALE, LIGHT, WHITE, layers } from '@protomaps/basemaps';
import type { Flavor } from '@protomaps/basemaps';
import type { StyleSpecification } from 'maplibre-gl';
import type { Lang, MapStylePreset, Theme } from '../types/transit';

const LOCAL_FONT_FLAVOR = {
  regular: 'Noto Sans Regular',
  bold: 'Noto Sans Medium',
  italic: 'Noto Sans Regular',
} as const;

const TETOUAN_LIGHT_FLAVOR: Flavor = {
  ...LIGHT,
  background: '#EAF1F5',
  earth: '#F4F7FA',
  water: '#BDE2F7',
  park_a: '#D6EFE2',
  park_b: '#C2E6D3',
  wood_a: '#D0E9DB',
  wood_b: '#BDE0CD',
  beach: '#F6EED9',
  sand: '#EFE9D9',
  buildings: '#DCE5ED',
  minor_a: '#E6EEF4',
  minor_b: '#FFFFFF',
  minor_casing: '#D5E0E9',
  major: '#FFFFFF',
  major_casing_early: '#CBD8E4',
  major_casing_late: '#CBD8E4',
  highway: '#FCD34D',
  highway_casing_early: '#D97706',
  highway_casing_late: '#D97706',
  city_label: '#041626',
  city_label_halo: '#FFFFFF',
  subplace_label: '#3B566E',
  subplace_label_halo: '#F4F7FA',
  roads_label_major: '#1E3A52',
  roads_label_major_halo: '#FFFFFF',
  roads_label_minor: '#4A657A',
  roads_label_minor_halo: '#FFFFFF',
  ocean_label: '#0155A6',
  ...LOCAL_FONT_FLAVOR,
};

const TETOUAN_DARK_FLAVOR: Flavor = {
  ...DARK,
  background: '#05101C',
  earth: '#081828',
  water: '#0B233C',
  park_a: '#071F1C',
  park_b: '#092823',
  wood_a: '#08211E',
  wood_b: '#0A2925',
  beach: '#182430',
  sand: '#13202D',
  buildings: '#0D2236',
  minor_a: '#10273E',
  minor_b: '#132E49',
  minor_casing: '#061321',
  minor_service: '#10273E',
  minor_service_casing: '#061321',
  major: '#183857',
  major_casing_early: '#081828',
  major_casing_late: '#081828',
  highway: '#1E4970',
  highway_casing_early: '#071524',
  highway_casing_late: '#071524',
  bridges_minor: '#132E49',
  bridges_major: '#183857',
  bridges_highway: '#1E4970',
  tunnel_minor: '#0D2135',
  tunnel_major: '#122B44',
  tunnel_highway: '#163654',
  city_label: '#EFF6FA',
  city_label_halo: '#05101C',
  subplace_label: '#85A3BC',
  subplace_label_halo: '#081828',
  roads_label_major: '#9BB7CA',
  roads_label_major_halo: '#081828',
  roads_label_minor: '#6B8BA5',
  roads_label_minor_halo: '#081828',
  ocean_label: '#38BDF8',
  country_label: '#6B8BA5',
  state_label: '#6B8BA5',
  ...LOCAL_FONT_FLAVOR,
};

const TETOUAN_GRAYSCALE_LIGHT_FLAVOR: Flavor = {
  ...GRAYSCALE,
  ...LOCAL_FONT_FLAVOR,
};

const TETOUAN_GRAYSCALE_DARK_FLAVOR: Flavor = {
  ...DARK,
  background: '#0F1115',
  earth: '#16191F',
  water: '#0B0D11',
  park_a: '#1C2026',
  park_b: '#1F242B',
  wood_a: '#1C2026',
  wood_b: '#1F242B',
  hospital: '#1D2128',
  industrial: '#181B22',
  school: '#1D2128',
  pedestrian: '#1B1F26',
  beach: '#20242C',
  sand: '#1C2027',
  buildings: '#232830',
  minor_service: '#1E232B',
  minor_service_casing: '#111419',
  minor_a: '#21262F',
  minor_b: '#252B35',
  minor_casing: '#111419',
  link: '#29303B',
  link_casing: '#111419',
  major: '#2E3540',
  major_casing_early: '#14171D',
  major_casing_late: '#14171D',
  highway: '#3E4756',
  highway_casing_early: '#14171D',
  highway_casing_late: '#14171D',
  bridges_minor: '#252B35',
  bridges_major: '#2E3540',
  bridges_highway: '#3E4756',
  tunnel_minor: '#1B2027',
  tunnel_major: '#212730',
  tunnel_highway: '#2B323D',
  city_label: '#F1F5F9',
  city_label_halo: '#0F1115',
  subplace_label: '#94A3B8',
  subplace_label_halo: '#16191F',
  roads_label_major: '#CBD5E1',
  roads_label_major_halo: '#16191F',
  roads_label_minor: '#8A94A6',
  roads_label_minor_halo: '#16191F',
  ocean_label: '#64748B',
  country_label: '#94A3B8',
  state_label: '#64748B',
  ...LOCAL_FONT_FLAVOR,
};

const TETOUAN_CONTRAST_LIGHT_FLAVOR: Flavor = {
  ...WHITE,
  background: '#F8FAFC',
  earth: '#FFFFFF',
  water: '#93C5FD',
  park_a: '#BBF7D0',
  park_b: '#86EFAC',
  wood_a: '#BBF7D0',
  wood_b: '#86EFAC',
  buildings: '#CBD5E1',
  minor_service: '#F1F5F9',
  minor_service_casing: '#94A3B8',
  minor_a: '#F1F5F9',
  minor_b: '#FFFFFF',
  minor_casing: '#94A3B8',
  link: '#E2E8F0',
  link_casing: '#64748B',
  major: '#FFFFFF',
  major_casing_early: '#475569',
  major_casing_late: '#475569',
  highway: '#F59E0B',
  highway_casing_early: '#B45309',
  highway_casing_late: '#B45309',
  bridges_minor: '#FFFFFF',
  bridges_major: '#FFFFFF',
  bridges_highway: '#F59E0B',
  bridges_minor_casing: '#94A3B8',
  bridges_major_casing: '#475569',
  bridges_highway_casing: '#B45309',
  city_label: '#020617',
  city_label_halo: '#FFFFFF',
  subplace_label: '#1E293B',
  subplace_label_halo: '#FFFFFF',
  roads_label_major: '#0F172A',
  roads_label_major_halo: '#FFFFFF',
  roads_label_minor: '#334155',
  roads_label_minor_halo: '#FFFFFF',
  ocean_label: '#1D4ED8',
  ...LOCAL_FONT_FLAVOR,
};

const TETOUAN_CONTRAST_DARK_FLAVOR: Flavor = {
  ...BLACK,
  background: '#000000',
  earth: '#0A0A0A',
  water: '#0C2442',
  park_a: '#072419',
  park_b: '#093021',
  wood_a: '#072419',
  wood_b: '#093021',
  buildings: '#1E293B',
  minor_service: '#273549',
  minor_service_casing: '#000000',
  minor_a: '#273549',
  minor_b: '#334155',
  minor_casing: '#000000',
  link: '#334155',
  link_casing: '#000000',
  major: '#475569',
  major_casing_early: '#000000',
  major_casing_late: '#000000',
  highway: '#F59E0B',
  highway_casing_early: '#000000',
  highway_casing_late: '#000000',
  bridges_minor: '#334155',
  bridges_major: '#475569',
  bridges_highway: '#F59E0B',
  city_label: '#FFFFFF',
  city_label_halo: '#000000',
  subplace_label: '#CBD5E1',
  subplace_label_halo: '#000000',
  roads_label_major: '#E2E8F0',
  roads_label_major_halo: '#000000',
  roads_label_minor: '#94A3B8',
  roads_label_minor_halo: '#000000',
  ocean_label: '#60A5FA',
  ...LOCAL_FONT_FLAVOR,
};

type VectorPreset = Exclude<MapStylePreset, 'satellite'>;

const VECTOR_FLAVORS: Record<VectorPreset, Record<Theme, Flavor>> = {
  default: {
    light: TETOUAN_LIGHT_FLAVOR,
    dark: TETOUAN_DARK_FLAVOR,
  },
  grayscale: {
    light: TETOUAN_GRAYSCALE_LIGHT_FLAVOR,
    dark: TETOUAN_GRAYSCALE_DARK_FLAVOR,
  },
  contrast: {
    light: TETOUAN_CONTRAST_LIGHT_FLAVOR,
    dark: TETOUAN_CONTRAST_DARK_FLAVOR,
  },
};

const BUILDING_3D_COLORS: Record<VectorPreset, Record<Theme, string>> = {
  default: {
    light: '#CEDAE6',
    dark: '#14304B',
  },
  grayscale: {
    light: '#D4D4D4',
    dark: '#2A303A',
  },
  contrast: {
    light: '#94A3B8',
    dark: '#334155',
  },
};

function withBuildings3D(
  baseLayers: StyleSpecification['layers'],
  extrusionColor: string,
): StyleSpecification['layers'] {
  const extrusionLayer: StyleSpecification['layers'][number] = {
    id: 'buildings-3d',
    type: 'fill-extrusion',
    source: 'protomaps',
    'source-layer': 'buildings',
    minzoom: 13.5,
    filter: ['in', 'kind', 'building', 'building_part'],
    paint: {
      'fill-extrusion-color': extrusionColor,
      'fill-extrusion-height': ['coalesce', ['to-number', ['get', 'height']], 10],
      'fill-extrusion-base': ['coalesce', ['to-number', ['get', 'min_height']], 0],
      'fill-extrusion-opacity': 0.85,
    },
  };

  const result = [...baseLayers];
  const buildingIdx = result.findIndex((layer) => layer.id === 'buildings');
  if (buildingIdx !== -1) {
    result[buildingIdx] = {
      ...result[buildingIdx],
      maxzoom: 13.5,
    };
    result.splice(buildingIdx + 1, 0, extrusionLayer);
    return result;
  }

  const firstSymbolIdx = result.findIndex((layer) => layer.type === 'symbol');
  if (firstSymbolIdx !== -1) {
    result.splice(firstSymbolIdx, 0, extrusionLayer);
  } else {
    result.push(extrusionLayer);
  }
  return result;
}

export function buildTetouanMapStyle(
  theme: Theme,
  lang: Lang,
  preset: MapStylePreset = 'default',
  buildings3d: boolean = false,
): StyleSpecification {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const spriteVariant = theme === 'dark' || preset === 'satellite' ? 'dark' : 'light';

  const sources: StyleSpecification['sources'] = {
    protomaps: {
      type: 'vector',
      url: `pmtiles://${origin}/tiles/tetouan.pmtiles`,
      attribution:
        '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">&copy; OpenStreetMap</a> &middot; <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">Protomaps</a>',
    },
  };

  if (preset === 'satellite') {
    sources['satellite-imagery'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; Esri, Maxar, Earthstar Geographics',
    };

    const labelLayers = (
      layers('protomaps', TETOUAN_DARK_FLAVOR, { lang }) as StyleSpecification['layers']
    ).filter((layer) => layer.type === 'symbol');

    return {
      version: 8,
      glyphs: `${origin}/fonts/{fontstack}/{range}.pbf`,
      sprite: `${origin}/sprites/v4/${spriteVariant}`,
      sources,
      layers: [
        {
          id: 'satellite-raster',
          type: 'raster',
          source: 'satellite-imagery',
        },
        ...labelLayers,
      ],
    };
  }

  const flavor = VECTOR_FLAVORS[preset][theme];
  const baseLayers = layers('protomaps', flavor, { lang }) as StyleSpecification['layers'];
  const finalLayers = buildings3d
    ? withBuildings3D(baseLayers, BUILDING_3D_COLORS[preset][theme])
    : baseLayers;

  return {
    version: 8,
    glyphs: `${origin}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${origin}/sprites/v4/${spriteVariant}`,
    sources,
    layers: finalLayers,
  };
}
