export function formatBRL(value: number | null | undefined): string {
  const num = Number(value ?? 0)
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(num) ? num : 0)
}

export function formatNumber(value: number | null | undefined): string {
  const num = Number(value ?? 0)
  return new Intl.NumberFormat('pt-BR').format(Number.isFinite(num) ? num : 0)
}

export function formatDateBR(dateStr: string | null | undefined): string {
  if (!dateStr) return '—'
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return new Intl.DateTimeFormat('pt-BR').format(d)
}

export const MONTHS_PT = [
  { value: 1, label: 'Janeiro', short: 'Jan' },
  { value: 2, label: 'Fevereiro', short: 'Fev' },
  { value: 3, label: 'Março', short: 'Mar' },
  { value: 4, label: 'Abril', short: 'Abr' },
  { value: 5, label: 'Maio', short: 'Mai' },
  { value: 6, label: 'Junho', short: 'Jun' },
  { value: 7, label: 'Julho', short: 'Jul' },
  { value: 8, label: 'Agosto', short: 'Ago' },
  { value: 9, label: 'Setembro', short: 'Set' },
  { value: 10, label: 'Outubro', short: 'Out' },
  { value: 11, label: 'Novembro', short: 'Nov' },
  { value: 12, label: 'Dezembro', short: 'Dez' },
]

export function getMonthShort(month: number): string {
  return MONTHS_PT.find((m) => m.value === month)?.short ?? String(month)
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter((w) => w.length > 2 || w === name.split(' ')[0])
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

const INSTITUTIONAL_KEYWORDS = [
  'folha de pagamento',
  'quadro oficial',
  'agentes politicos',
  'estagiario',
  'servidor',
  'camara',
  'prefeitura',
  'fgts',
  'inss',
  'caixa ',
  'banco ',
  'ltda',
  's/a',
  's.a',
  'eireli',
  'me ',
  'epp',
  'associacao',
  'fundacao',
  'instituto',
  'sindicato',
  'secretaria',
]

const NAME_PARTICLES = new Set(['da', 'de', 'do', 'das', 'dos', 'e'])

/**
 * LGPD-compliant public display name for non-elected public servants:
 * Keeps first name + surname initials (e.g., "PAULO CESAR ALVES DA SILVA" -> "Paulo C. A. S."),
 * while preserving institutional/consolidated labels intact.
 */
export function maskPublicServerName(rawName: string | null | undefined): string {
  const clean = String(rawName || '').trim().replace(/\s+/g, ' ')
  if (!clean) return 'Servidor'

  const lower = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  if (INSTITUTIONAL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return clean
  }

  const parts = clean.split(' ').filter(Boolean)
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase()
  }

  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase()
  const initials = parts
    .slice(1)
    .filter((p) => !NAME_PARTICLES.has(p.toLowerCase()))
    .map((p) => `${p.charAt(0).toUpperCase()}.`)
    .join(' ')

  return initials ? `${first} ${initials}` : first
}

export const PROPOSITION_CATEGORY_LABELS: Record<string, { label: string; color: string }> = {
  normativa: { label: 'Normativa (Lei/Resolução)', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  fiscalizacao: { label: 'Fiscalização', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  homenagem: { label: 'Homenagem / Louvor', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  expediente: { label: 'Expediente / Indicação', color: 'bg-slate-100 text-slate-700 border-slate-200' },
}

export const PROPOSITION_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  em_tramitacao: { label: 'Em tramitação', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  aprovado: { label: 'Aprovado', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sancionado: { label: 'Sancionado / Lei', color: 'bg-teal-50 text-teal-800 border-teal-200' },
  promulgado: { label: 'Promulgado', color: 'bg-teal-50 text-teal-800 border-teal-200' },
  rejeitado: { label: 'Rejeitado', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  arquivado: { label: 'Arquivado', color: 'bg-slate-100 text-slate-600 border-slate-200' },
  retirado: { label: 'Retirado', color: 'bg-slate-100 text-slate-600 border-slate-200' },
}

export const DIARIA_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  aprovada: { label: 'Prestação aprovada', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pendente: { label: 'Prestação pendente', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  devolvida_parcial: { label: 'Devolução parcial', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  devolvida_integral: { label: 'Devolução integral', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  irregular: { label: 'Irregular', color: 'bg-rose-50 text-rose-700 border-rose-200' },
}

export function classifyPropositionCategory(
  rawType: string
): 'normativa' | 'fiscalizacao' | 'homenagem' | 'expediente' {
  const t = rawType.toLowerCase()
  if (
    t.includes('projeto de lei') ||
    t.startsWith('pl') ||
    t.includes('plc') ||
    t.includes('emenda') ||
    t.includes('resolução') ||
    t.includes('resolucao') ||
    t.includes('decreto')
  ) {
    return 'normativa'
  }
  if (
    t.includes('louvor') ||
    t.includes('pesar') ||
    t.includes('moção') ||
    t.includes('mocao') ||
    t.includes('homenagem') ||
    t.includes('título') ||
    t.includes('titulo')
  ) {
    return 'homenagem'
  }
  if (
    t.includes('requerimento') ||
    t.includes('informação') ||
    t.includes('informacao') ||
    t.includes('convocação') ||
    t.includes('cpi')
  ) {
    return 'fiscalizacao'
  }
  return 'expediente'
}

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const RELEVANCE_LEVEL_META: Record<
  number,
  { label: string; short: string; color: string; desc: string }
> = {
  5: {
    label: 'Nível 5 • Estruturante',
    short: 'Nível 5',
    color: 'bg-emerald-600 text-white border-emerald-700',
    desc: 'Altera orçamento, tributos, plano diretor ou políticas públicas permanentes amplas.',
  },
  4: {
    label: 'Nível 4 • Alto Impacto',
    short: 'Nível 4',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    desc: 'Cria regras concretas de serviços municipais, fiscalização com prazo ou melhorias diretas.',
  },
  3: {
    label: 'Nível 3 • Pontual',
    short: 'Nível 3',
    color: 'bg-sky-50 text-sky-800 border-sky-200',
    desc: 'Regulamentação específica, convênio ou ajuste administrativo localizado.',
  },
  2: {
    label: 'Nível 2 • Simbólico',
    short: 'Nível 2',
    color: 'bg-amber-50 text-amber-800 border-amber-200',
    desc: 'Data comemorativa ou diretriz declarativa sem obrigação prática vinculante.',
  },
  1: {
    label: 'Nível 1 • Homenagem',
    short: 'Nível 1',
    color: 'bg-slate-100 text-slate-600 border-slate-200',
    desc: 'Voto de louvor, moção de aplauso/pesar ou denominação honorífica.',
  },
}

export const ATTENDANCE_STATUS_META: Record<
  string,
  { label: string; dot: string; badge: string }
> = {
  presente: {
    label: 'Presente',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  falta_justificada: {
    label: 'Falta Justificada',
    dot: 'bg-amber-400',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  falta_injustificada: {
    label: 'Falta Injustificada',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  licenca: {
    label: 'Licença',
    dot: 'bg-sky-400',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
}

export function getOrCreateVoterHash(): string {
  const key = 'sg_transp_voter_hash_v1'
  try {
    const existing = localStorage.getItem(key)
    if (existing && existing.length >= 16) return existing
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `${crypto.randomUUID()}-${Date.now().toString(36)}`
        : `sg-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}-${Date.now()}`
    localStorage.setItem(key, generated)
    return generated
  } catch {
    return `sg-session-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
  }
}
