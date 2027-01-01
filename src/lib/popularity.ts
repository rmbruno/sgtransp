import type { CouncilorPopularityStats } from '../types/database'

export interface PopularityBadgeMeta {
  label: string
  shortLabel: string
  className: string
}

export function getPopularityBadge(stats?: CouncilorPopularityStats | null): PopularityBadgeMeta {
  if (!stats || stats.total_votes === 0) {
    return {
      label: 'Sem votos ainda',
      shortLabel: 'Sem votos',
      className: 'bg-slate-100 text-slate-600 border-slate-200',
    }
  }
  if (!stats.has_min_sample) {
    return {
      label: `Amostra inicial (${stats.total_votes} ${stats.total_votes === 1 ? 'voto' : 'votos'})`,
      shortLabel: `Amostra (${stats.total_votes})`,
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    }
  }
  if (Number(stats.approval_pct) >= 70) {
    return {
      label: 'Alta Aprovação Popular',
      shortLabel: 'Alta Aprovação',
      className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    }
  }
  if (Number(stats.rejection_pct) >= 55) {
    return {
      label: 'Alta Rejeição nos Projetos',
      shortLabel: 'Alta Rejeição',
      className: 'bg-rose-50 text-rose-800 border-rose-200',
    }
  }
  return {
    label: 'Projetos Dividem Opiniões',
    shortLabel: 'Divide Opiniões',
    className: 'bg-amber-50 text-amber-900 border-amber-200',
  }
}
