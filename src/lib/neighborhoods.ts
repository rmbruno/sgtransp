import type { Proposition } from '../types/database'
import { normalizeName } from './format'

export type NeighborhoodZone = 'centro' | 'norte' | 'sul' | 'leste' | 'oeste' | 'rural'

export interface NeighborhoodCatalogItem {
  name: string
  slug: string
  zone: NeighborhoodZone
  /** Approximate schematic position on the São Gabriel SVG map (0–100) */
  x: number
  y: number
  /** Normalized aliases to match raw DB values or ementas */
  aliases: string[]
  /** Strict regex patterns (on normalized text) when short/ambiguous names need context */
  summaryPatterns?: RegExp[]
}

export const ZONE_LABELS: Record<NeighborhoodZone, { label: string; color: string }> = {
  centro: { label: 'Centro', color: 'bg-[#0F2942]/10 text-[#0F2942] border-[#0F2942]/20' },
  norte: { label: 'Zona Norte', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  sul: { label: 'Zona Sul', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  leste: { label: 'Zona Leste', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  oeste: { label: 'Zona Oeste', color: 'bg-amber-50 text-amber-900 border-amber-200' },
  rural: { label: 'Interior / Rural', color: 'bg-lime-50 text-lime-800 border-lime-200' },
}

export const SG_NEIGHBORHOODS_CATALOG: NeighborhoodCatalogItem[] = [
  {
    name: 'Centro',
    slug: 'centro',
    zone: 'centro',
    x: 50,
    y: 48,
    aliases: ['centro', 'area central', 'regiao central'],
    // Avoid false positives like "Centro Administrativo", "Centro de Saúde", "Centro Comunitário"
    summaryPatterns: [/\bbairro\s+centro\b/, /\bno\s+centro\s+da\s+cidade\b/, /\barea\s+central\b/, /\bregiao\s+central\b/, /\bpraca\s+dr\.?\s*fernando\s+abbott\b/, /\bcalcadao\b/],
  },
  {
    name: 'Bom Fim',
    slug: 'bom-fim',
    zone: 'norte',
    x: 42,
    y: 30,
    aliases: ['bom fim', 'bairro bom fim', 'vila bom fim'],
  },
  {
    name: 'Élbio Vargas',
    slug: 'elbio-vargas',
    zone: 'oeste',
    x: 24,
    y: 44,
    aliases: ['elbio vargas', 'bairro elbio vargas', 'vila elbio vargas'],
  },
  {
    name: 'Passo da Lagoa',
    slug: 'passo-da-lagoa',
    zone: 'sul',
    x: 44,
    y: 72,
    aliases: ['passo da lagoa', 'bairro passo da lagoa'],
  },
  {
    name: 'Independência',
    slug: 'independencia',
    zone: 'norte',
    x: 56,
    y: 26,
    aliases: ['independencia', 'bairro independencia', 'vila independencia'],
    summaryPatterns: [/\bbairro\s+independencia\b/, /\bvila\s+independencia\b/, /\bno\s+independencia\b/],
  },
  {
    name: 'Vila Rocha',
    slug: 'vila-rocha',
    zone: 'oeste',
    x: 31,
    y: 38,
    aliases: ['vila rocha', 'bairro vila rocha'],
  },
  {
    name: 'São Clemente',
    slug: 'sao-clemente',
    zone: 'sul',
    x: 56,
    y: 68,
    aliases: ['sao clemente', 'bairro sao clemente', 'vila sao clemente'],
  },
  {
    name: 'Santa Clara',
    slug: 'santa-clara',
    zone: 'leste',
    x: 68,
    y: 42,
    aliases: ['santa clara', 'bairro santa clara', 'vila santa clara'],
  },
  {
    name: 'Medianeira',
    slug: 'medianeira',
    zone: 'leste',
    x: 62,
    y: 34,
    aliases: ['medianeira', 'bairro medianeira', 'vila medianeira'],
  },
  {
    name: 'Menino Jesus',
    slug: 'menino-jesus',
    zone: 'oeste',
    x: 35,
    y: 54,
    aliases: ['menino jesus', 'bairro menino jesus', 'vila menino jesus'],
  },
  {
    name: 'Vila Mariana',
    slug: 'vila-mariana',
    zone: 'sul',
    x: 36,
    y: 65,
    aliases: ['vila mariana', 'bairro vila mariana'],
  },
  {
    name: 'Três de Outubro',
    slug: 'tres-de-outubro',
    zone: 'norte',
    x: 49,
    y: 20,
    aliases: ['tres de outubro', '3 de outubro', 'bairro tres de outubro'],
  },
  {
    name: 'Bela Vista',
    slug: 'bela-vista',
    zone: 'leste',
    x: 73,
    y: 52,
    aliases: ['bela vista', 'bairro bela vista', 'vila bela vista'],
  },
  {
    name: 'Santa Helena',
    slug: 'santa-helena',
    zone: 'sul',
    x: 64,
    y: 62,
    aliases: ['santa helena', 'bairro santa helena', 'vila santa helena'],
  },
  {
    name: 'Vila Maria',
    slug: 'vila-maria',
    zone: 'oeste',
    x: 27,
    y: 57,
    aliases: ['vila maria', 'bairro vila maria'],
  },
  {
    name: 'Cohab',
    slug: 'cohab',
    zone: 'leste',
    x: 76,
    y: 36,
    aliases: ['cohab', 'bairro cohab', 'conjunto cohab', 'cohab i', 'cohab ii'],
  },
  {
    name: 'Bairro Brasil',
    slug: 'bairro-brasil',
    zone: 'oeste',
    x: 22,
    y: 33,
    aliases: ['bairro brasil', 'b brasil', 'vila brasil'],
    summaryPatterns: [/\bbairro\s+brasil\b/, /\bvila\s+brasil\b/],
  },
  {
    name: 'Esplanada',
    slug: 'esplanada',
    zone: 'norte',
    x: 35,
    y: 25,
    aliases: ['esplanada', 'bairro esplanada', 'vila esplanada'],
  },
  {
    name: 'Prado',
    slug: 'prado',
    zone: 'leste',
    x: 66,
    y: 26,
    aliases: ['prado', 'bairro prado', 'vila prado'],
    summaryPatterns: [/\bbairro\s+prado\b/, /\bvila\s+prado\b/, /\bno\s+prado\b/],
  },
  {
    name: 'Vila Nova',
    slug: 'vila-nova',
    zone: 'sul',
    x: 49,
    y: 62,
    aliases: ['vila nova', 'bairro vila nova'],
  },
  {
    name: 'Santo Antônio',
    slug: 'santo-antonio',
    zone: 'oeste',
    x: 38,
    y: 44,
    aliases: ['santo antonio', 'bairro santo antonio', 'vila santo antonio'],
    summaryPatterns: [/\bbairro\s+santo\s+antonio\b/, /\bvila\s+santo\s+antonio\b/],
  },
  {
    name: 'Mato Grosso',
    slug: 'mato-grosso',
    zone: 'leste',
    x: 79,
    y: 45,
    aliases: ['mato grosso', 'bairro mato grosso', 'vila mato grosso'],
    summaryPatterns: [/\bbairro\s+mato\s+grosso\b/, /\bvila\s+mato\s+grosso\b/, /\bno\s+mato\s+grosso\b/],
  },
  {
    name: 'Jardim das Hortênsias',
    slug: 'jardim-das-hortensias',
    zone: 'norte',
    x: 62,
    y: 19,
    aliases: ['jardim das hortensias', 'hortensias', 'jd das hortensias'],
  },
  {
    name: 'Vila Militar',
    slug: 'vila-militar',
    zone: 'centro',
    x: 56,
    y: 42,
    aliases: ['vila militar', 'bairro vila militar'],
  },
  {
    name: 'Fortaleza',
    slug: 'fortaleza',
    zone: 'sul',
    x: 58,
    y: 77,
    aliases: ['fortaleza', 'bairro fortaleza', 'vila fortaleza'],
    summaryPatterns: [/\bbairro\s+fortaleza\b/, /\bvila\s+fortaleza\b/, /\bregiao\s+da\s+fortaleza\b/],
  },
  {
    name: 'Beira Rio',
    slug: 'beira-rio',
    zone: 'oeste',
    x: 19,
    y: 52,
    aliases: ['beira rio', 'bairro beira rio', 'vila beira rio'],
  },
  {
    name: 'Cazuza Ferreira',
    slug: 'cazuza-ferreira',
    zone: 'rural',
    x: 12,
    y: 20,
    aliases: ['cazuza ferreira', 'distrito cazuza ferreira'],
  },
  {
    name: 'Tiaraju',
    slug: 'tiaraju',
    zone: 'rural',
    x: 86,
    y: 22,
    aliases: ['tiaraju', 'distrito tiaraju', 'localidade tiaraju'],
  },
  {
    name: 'Batovi',
    slug: 'batovi',
    zone: 'rural',
    x: 14,
    y: 80,
    aliases: ['batovi', 'localidade batovi', 'passo do batovi'],
  },
  {
    name: 'Vacacaí',
    slug: 'vacacai',
    zone: 'rural',
    x: 87,
    y: 72,
    aliases: ['vacacai', 'rio vacacai', 'ponte do vacacai', 'passo do vacacai'],
    summaryPatterns: [/\blocalidade\s+(de\s+|do\s+)?vacacai\b/, /\bpasso\s+do\s+vacacai\b/, /\bregiao\s+do\s+vacacai\b/, /\bdistrito\s+(de\s+|do\s+)?vacacai\b/],
  },
  {
    name: 'Pau Fincado',
    slug: 'pau-fincado',
    zone: 'rural',
    x: 88,
    y: 84,
    aliases: ['pau fincado', 'localidade pau fincado'],
  },
  {
    name: 'Zona Rural / Interior',
    slug: 'zona-rural',
    zone: 'rural',
    x: 50,
    y: 89,
    aliases: ['zona rural / interior', 'zona rural', 'interior', 'area rural', 'estradas rurais', 'estrada rural'],
    summaryPatterns: [/\bzona\s+rural\b/, /\barea\s+rural\b/, /\bestradas?\s+rurais?\b/, /\binterior\s+do\s+municipio\b/, /\bno\s+interior\b/, /\bdistritos?\s+rurais?\b/],
  },
]

export const SG_NEIGHBORHOOD_NAMES: string[] = [
  ...SG_NEIGHBORHOODS_CATALOG.map((n) => n.name),
  'Outro Bairro / Localidade',
]

const CATALOG_BY_SLUG = new Map<string, NeighborhoodCatalogItem>(
  SG_NEIGHBORHOODS_CATALOG.map((item) => [item.slug, item])
)

const CATALOG_BY_NORM = new Map<string, NeighborhoodCatalogItem>()
for (const item of SG_NEIGHBORHOODS_CATALOG) {
  CATALOG_BY_NORM.set(normalizeName(item.name), item)
  for (const alias of item.aliases) {
    CATALOG_BY_NORM.set(normalizeName(alias), item)
  }
}

export function slugifyNeighborhood(name: string): string {
  const catalog = findNeighborhoodInCatalog(name)
  if (catalog) return catalog.slug
  return normalizeName(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function getNeighborhoodBySlug(slug: string): NeighborhoodCatalogItem | null {
  return CATALOG_BY_SLUG.get(slug) || null
}

export function findNeighborhoodInCatalog(raw: string | null | undefined): NeighborhoodCatalogItem | null {
  if (!raw) return null
  const norm = normalizeName(raw)
  if (!norm) return null
  const direct = CATALOG_BY_NORM.get(norm)
  if (direct) return direct
  const stripped = norm.replace(/^(bairro|vila|distrito|localidade)\s+/, '').trim()
  return CATALOG_BY_NORM.get(stripped) || null
}

export function normalizeNeighborhoodName(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const found = findNeighborhoodInCatalog(trimmed)
  if (found) return found.name
  return trimmed
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Precompile regexes for fast ementa scanning across thousands of propositions
const SUMMARY_MATCHERS: Array<{ item: NeighborhoodCatalogItem; patterns: RegExp[] }> =
  SG_NEIGHBORHOODS_CATALOG.map((item) => {
    if (item.summaryPatterns && item.summaryPatterns.length > 0) {
      return { item, patterns: item.summaryPatterns }
    }
    const patterns = item.aliases
      .filter((a) => a.length >= 4)
      .map((alias) => new RegExp(`\\b${escapeRegex(normalizeName(alias))}\\b`))
    return { item, patterns }
  })

export interface ResolvedPropositionNeighborhood {
  primary: string | null
  all: string[]
  matchedFromSummary: boolean
}

/**
 * Resolves the canonical neighborhood(s) for a proposition:
 * 1) Uses the explicit `neighborhood` column when present (normalized to canonical catalog name).
 * 2) Otherwise scans the proposition `summary` for canonical São Gabriel neighborhoods/localities.
 */
export function resolvePropositionNeighborhood(
  p: Pick<Proposition, 'neighborhood' | 'summary'>
): ResolvedPropositionNeighborhood {
  const explicit = normalizeNeighborhoodName(p.neighborhood)
  if (explicit && normalizeName(explicit) !== 'outro bairro localidade') {
    return {
      primary: explicit,
      all: [explicit],
      matchedFromSummary: false,
    }
  }

  const normSummary = normalizeName(p.summary || '')
  if (!normSummary) {
    return { primary: null, all: [], matchedFromSummary: false }
  }

  const matched: string[] = []
  for (const { item, patterns } of SUMMARY_MATCHERS) {
    if (patterns.some((rx) => rx.test(normSummary))) {
      matched.push(item.name)
    }
  }

  if (matched.length === 0) {
    return { primary: null, all: [], matchedFromSummary: false }
  }

  return {
    primary: matched[0],
    all: matched,
    matchedFromSummary: true,
  }
}
