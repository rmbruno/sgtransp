/**
 * Referência geoespacial oficial de São Gabriel (RS) para o Mapa 3D (/mapa)
 * Coordenadas [lng, lat] no padrão GeoJSON / MapLibre GL JS
 */

export const SG_CENTER: [number, number] = [-54.3205, -30.3363]

export interface SgLandmark {
  id: string
  name: string
  shortName: string
  subtitle: string
  coords: [number, number]
  to: string
  cta: string
  accent: 'navy' | 'emerald' | 'amber'
}

export const SG_LANDMARKS: SgLandmark[] = [
  {
    id: 'camara-centenario',
    name: 'Câmara Municipal — Edifício Centenário',
    shortName: 'Câmara (Sede)',
    subtitle: 'Plenário, Presidência, Mesa Diretora e Gabinetes',
    coords: [-54.3201, -30.3361],
    to: '/estrutura',
    cta: 'Ver Estrutura e Gabinetes',
    accent: 'navy',
  },
  {
    id: 'camara-anexo',
    name: 'Câmara Municipal — Prédio Anexo',
    shortName: 'Câmara (Anexo)',
    subtitle: 'Setores administrativos, RH, Contabilidade e Procuradoria',
    coords: [-54.3212, -30.3366],
    to: '/estrutura',
    cta: 'Ver Servidores e Setores',
    accent: 'navy',
  },
  {
    id: 'prefeitura-sg',
    name: 'Prefeitura Municipal de São Gabriel',
    shortName: 'Prefeitura',
    subtitle: 'Poder Executivo — Caixa Único e destino do Duodécimo devolvido',
    coords: [-54.3209, -30.3354],
    to: '/quanto-custa?aba=duodecimo',
    cta: 'Ver Duodécimo e Devoluções',
    accent: 'emerald',
  },
  {
    id: 'igreja-matriz',
    name: 'Igreja Matriz Arcanjo São Gabriel',
    shortName: 'Matriz',
    subtitle: 'Marco histórico no Centro junto à Praça Dr. Fernando Abbott',
    coords: [-54.3202, -30.3369],
    to: '/bairros',
    cta: 'Ver Raio-X do Centro',
    accent: 'amber',
  },
]

function makeRectPolygon(center: [number, number], halfLng: number, halfLat: number) {
  const [lng, lat] = center
  return [
    [
      [lng - halfLng, lat - halfLat],
      [lng + halfLng, lat - halfLat],
      [lng + halfLng, lat + halfLat],
      [lng - halfLng, lat + halfLat],
      [lng - halfLng, lat - halfLat],
    ],
  ]
}

/**
 * Volumes 3D estilizados (estilo maquete TinyRJ) para os marcos arquitetônicos do Centro
 */
export const SG_ICONIC_3D_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    {
      type: 'Feature' as const,
      properties: { name: 'Câmara (Centenário)', height: 17, base: 0, color: '#0F2942' },
      geometry: {
        type: 'Polygon' as const,
        coordinates: makeRectPolygon([-54.3201, -30.3361], 0.00022, 0.00016),
      },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Câmara (Anexo)', height: 13, base: 0, color: '#1e3a5f' },
      geometry: {
        type: 'Polygon' as const,
        coordinates: makeRectPolygon([-54.3212, -30.3366], 0.00016, 0.00014),
      },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Prefeitura Municipal', height: 18, base: 0, color: '#059669' },
      geometry: {
        type: 'Polygon' as const,
        coordinates: makeRectPolygon([-54.3209, -30.3354], 0.00026, 0.00018),
      },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Igreja Matriz (Nave)', height: 14, base: 0, color: '#d97706' },
      geometry: {
        type: 'Polygon' as const,
        coordinates: makeRectPolygon([-54.3202, -30.3369], 0.00024, 0.00015),
      },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Igreja Matriz (Torre)', height: 28, base: 14, color: '#f59e0b' },
      geometry: {
        type: 'Polygon' as const,
        coordinates: makeRectPolygon([-54.3202, -30.3369], 0.00008, 0.00008),
      },
    },
  ],
}

// Coordenadas [lng, lat] dos bairros e distritos de São Gabriel (RS)
const RAW_NEIGHBORHOOD_COORDS: Record<string, [number, number]> = {
  centro: [-54.3205, -30.3363],
  independencia: [-54.3075, -30.3438],
  tiaraju: [-54.3022, -30.3338],
  'bom fim': [-54.3312, -30.3348],
  'sao clemente': [-54.3168, -30.3264],
  'santo antonio': [-54.3292, -30.3446],
  'vila maria': [-54.3118, -30.3295],
  'bairro brasil': [-54.3038, -30.3485],
  brasil: [-54.3038, -30.3485],
  vacacai: [-54.3355, -30.3422],
  'santa clara': [-54.3258, -30.3256],
  'vila rocha': [-54.3135, -30.3512],
  esplanada: [-54.3125, -30.3392],
  'elbio vargas': [-54.2965, -30.3385],
  'menino jesus': [-54.3268, -30.3395],
  'bela vista': [-54.3352, -30.3298],
  cohab: [-54.3055, -30.3272],
  'mato grosso': [-54.3418, -30.3388],
  'azevedo sodre': [-54.2895, -30.3445],
  'tres de outubro': [-54.3198, -30.3498],
  'vila mariana': [-54.3245, -30.3478],
  'vila nova': [-54.3388, -30.3328],
  'beira rio': [-54.3432, -30.3462],
  batovi: [-54.3485, -30.3545],
  'zona rural / interior': [-54.365, -30.312],
  'zona rural': [-54.365, -30.312],
  interior: [-54.365, -30.312],
  'passo da lagoa': [-54.3285, -30.3518],
  'medianeira': [-54.3228, -30.3315],
  'vila trindade': [-54.3082, -30.3228],
  'santa brigida': [-54.3155, -30.3455],
  'baltazar brum': [-54.3175, -30.3212],
}

export function normalizeGeoKey(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Resolve coordenadas [lng, lat] de um bairro de São Gabriel.
 * Se não estiver na tabela fixa, distribui de forma determinística no perímetro urbano.
 */
export function getNeighborhoodCoords(neighborhood: string): [number, number] {
  const key = normalizeGeoKey(neighborhood)
  if (RAW_NEIGHBORHOOD_COORDS[key]) return RAW_NEIGHBORHOOD_COORDS[key]

  for (const [k, coords] of Object.entries(RAW_NEIGHBORHOOD_COORDS)) {
    if (key.includes(k) || k.includes(key)) return coords
  }

  // Deterministic hash fallback around urban center
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180
  const radius = 0.012 + (Math.abs(hash >> 4) % 10) * 0.0012
  return [
    SG_CENTER[0] + Math.cos(angle) * radius,
    SG_CENTER[1] + Math.sin(angle) * radius * 0.8,
  ]
}

/**
 * Aplica um pequeno deslocamento determinístico (~35m–90m) para que múltiplos
 * relatos no mesmo bairro sem GPS exato não fiquem empilhados no mesmo pixel.
 */
export function jitterCoordsById(base: [number, number], id: string): [number, number] {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 33 + id.charCodeAt(i)) | 0
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180
  const r = 0.00045 + (Math.abs(hash >> 5) % 8) * 0.00012
  return [base[0] + Math.cos(angle) * r, base[1] + Math.sin(angle) * r]
}
