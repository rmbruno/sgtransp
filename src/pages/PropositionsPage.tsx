import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Search,
  Download,
  FileText,
  SlidersHorizontal,
  Sparkles,
  MapPin,
  Wallet,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ClipboardList,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Councilor, Proposition, PropositionVote } from '../types/database'
import { normalizeName, PROPOSITION_STATUS_LABELS } from '../lib/format'
import { slugifyNeighborhood } from '../lib/neighborhoods'
import { classifyLifecycleFamily, getPropositionLifecycle } from '../lib/propositionLifecycle'
import { PropositionXRayCard } from '../components/PropositionXRayCard'

type QuickMode =
  | 'LEIS'
  | 'PROVIDENCIAS'
  | 'VENCIDOS'
  | 'ATENDIDOS'
  | 'IA'
  | 'BOLSO'
  | 'BRECHAS'
  | 'FISCAL'
  | 'TODOS'

const ORACLE_SUGGESTIONS = [
  { label: 'Impostos e taxas', query: 'imposto taxa iptu isencao tributo' },
  { label: 'Saúde e postos', query: 'saude posto remedio medico hospital' },
  { label: 'Ruas e estradas', query: 'rua estrada pavimentacao buraco asfalto' },
  { label: 'Cargos e salários', query: 'cargo salario subsidio vencimento gratificacao' },
  { label: 'Educação e escolas', query: 'escola educacao creche professor aluno' },
]

export function PropositionsPage() {
  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [votes, setVotes] = useState<PropositionVote[]>([])
  const [councilors, setCouncilors] = useState<Pick<Councilor, 'id' | 'parliamentary_name' | 'slug'>[]>([])
  const [search, setSearch] = useState('')
  const [quickMode, setQuickMode] = useState<QuickMode>('LEIS')
  const [yearFilter, setYearFilter] = useState<'TODOS' | '2026' | '2025' | '2024' | '2023' | '2022' | '2021'>('TODOS')
  const [relevanceFilter, setRelevanceFilter] = useState<'TODAS' | 'ALTA' | 'MEDIA' | 'BAIXA'>('TODAS')
  const [neighborhood, setNeighborhood] = useState('TODOS')
  const [status, setStatus] = useState('TODOS')
  const [councilorId, setCouncilorId] = useState('TODOS')
  const [sortBy, setSortBy] = useState<'recentes' | 'relevancia' | 'votos'>('recentes')
  const [showFilters, setShowFilters] = useState(false)
  const [showNeighborhoodBoard, setShowNeighborhoodBoard] = useState(false)
  const [visibleCount, setVisibleCount] = useState(40)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('propositions').select('*').order('presentation_date', { ascending: false }).limit(4000),
      supabase.from('proposition_votes').select('id, proposition_id, voter_hash, vote').limit(5000),
      supabase.from('councilors').select('id, parliamentary_name, slug').order('parliamentary_name'),
    ]).then(([pRes, vRes, cRes]) => {
      setPropositions((pRes.data as Proposition[]) || [])
      setVotes((vRes.data as PropositionVote[]) || [])
      setCouncilors((cRes.data as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug'>[]) || [])
      setLoading(false)
    })
  }, [])

  const votesByProp = useMemo(() => {
    const m = new Map<string, PropositionVote[]>()
    for (const v of votes) {
      const list = m.get(v.proposition_id) || []
      list.push(v)
      m.set(v.proposition_id, list)
    }
    return m
  }, [votes])

  const neighborhoods = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of propositions) {
      if (p.neighborhood) {
        counts.set(p.neighborhood, (counts.get(p.neighborhood) || 0) + 1)
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [propositions])

  const counts = useMemo(() => {
    const leis = propositions.filter((p) => p.category === 'normativa').length
    const ia = propositions.filter((p) => Boolean(p.ai_analyzed_at)).length
    const bolso = propositions.filter(
      (p) => p.ai_pocket_impact === 'sim_imposto' || p.ai_pocket_impact === 'sim_gasto'
    ).length
    const brechas = propositions.filter(
      (p) =>
        (Array.isArray(p.ai_risk_flags) && p.ai_risk_flags.length > 0) ||
        (Array.isArray(p.ai_flaws) && p.ai_flaws.length > 0)
    ).length
    const fiscal = propositions.filter((p) => p.category === 'fiscalizacao').length
    const providencias = propositions.filter(
      (p) => classifyLifecycleFamily(p.proposition_type) === 'indicacao'
    ).length
    const vencidos = propositions.filter(
      (p) => getPropositionLifecycle(p).deadlineStatus === 'overdue'
    ).length
    const atendidos = propositions.filter(
      (p) => getPropositionLifecycle(p).deadlineStatus === 'completed'
    ).length
    return {
      leis,
      providencias,
      vencidos,
      atendidos,
      ia,
      bolso,
      brechas,
      fiscal,
      todos: propositions.length,
    }
  }, [propositions])

  const filtered = useMemo(() => {
    const rawTokens = normalizeName(search)
      .split(' ')
      .filter((t) => t.length >= 2)
    // If user clicked an Oracle suggestion (multiple OR-like synonyms), match ANY token if >3 tokens, else match ALL
    const isOrQuery = rawTokens.length >= 4

    const list = propositions.filter((p) => {
      if (quickMode === 'LEIS' && p.category !== 'normativa') return false
      if (quickMode === 'PROVIDENCIAS' && classifyLifecycleFamily(p.proposition_type) !== 'indicacao') {
        return false
      }
      if (quickMode === 'VENCIDOS' && getPropositionLifecycle(p).deadlineStatus !== 'overdue') {
        return false
      }
      if (quickMode === 'ATENDIDOS' && getPropositionLifecycle(p).deadlineStatus !== 'completed') {
        return false
      }
      if (quickMode === 'IA' && !p.ai_analyzed_at) return false
      if (
        quickMode === 'BOLSO' &&
        p.ai_pocket_impact !== 'sim_imposto' &&
        p.ai_pocket_impact !== 'sim_gasto'
      ) {
        return false
      }
      if (
        quickMode === 'BRECHAS' &&
        !(Array.isArray(p.ai_risk_flags) && p.ai_risk_flags.length > 0) &&
        !(Array.isArray(p.ai_flaws) && p.ai_flaws.length > 0)
      ) {
        return false
      }
      if (quickMode === 'FISCAL' && p.category !== 'fiscalizacao') return false

      if (yearFilter !== 'TODOS' && p.year !== Number(yearFilter)) return false
      if (relevanceFilter === 'ALTA' && (!p.relevance_level || p.relevance_level < 4)) return false
      if (relevanceFilter === 'MEDIA' && p.relevance_level !== 3) return false
      if (relevanceFilter === 'BAIXA' && (!p.relevance_level || p.relevance_level > 2)) return false
      if (neighborhood !== 'TODOS' && p.neighborhood !== neighborhood) return false
      if (status !== 'TODOS' && p.status !== status) return false
      if (councilorId !== 'TODOS' && p.councilor_id !== councilorId) return false

      if (rawTokens.length > 0) {
        const haystack = normalizeName(
          [
            p.proposition_type,
            p.number,
            String(p.year),
            p.summary,
            p.ai_plain_summary || '',
            p.ai_theme || p.theme || '',
            p.ai_pocket_label || '',
            p.ai_who_benefits || '',
            p.neighborhood || '',
            p.author_name,
            ...(p.ai_risk_flags || []),
          ].join(' ')
        )
        const ok = isOrQuery
          ? rawTokens.some((tok) => haystack.includes(tok))
          : rawTokens.every((tok) => haystack.includes(tok))
        if (!ok) return false
      }
      return true
    })

    if (sortBy === 'relevancia') {
      return [...list].sort(
        (a, b) =>
          (b.relevance_level || 0) - (a.relevance_level || 0) ||
          String(b.presentation_date || '').localeCompare(String(a.presentation_date || ''))
      )
    }
    if (sortBy === 'votos') {
      return [...list].sort(
        (a, b) => (votesByProp.get(b.id)?.length || 0) - (votesByProp.get(a.id)?.length || 0)
      )
    }
    return list
  }, [
    propositions,
    search,
    quickMode,
    yearFilter,
    relevanceFilter,
    neighborhood,
    status,
    councilorId,
    sortBy,
    votesByProp,
  ])

  const councilorMap = useMemo(() => {
    const m = new Map<string, { parliamentary_name: string; slug: string }>()
    councilors.forEach((c) => m.set(c.id, c))
    return m
  }, [councilors])

  const neighborhoodLeaderboard = useMemo(() => {
    if (neighborhood === 'TODOS') return []
    const byAuthor = new Map<string, { name: string; slug: string | null; total: number; normative: number }>()
    for (const p of propositions) {
      if (p.neighborhood !== neighborhood) continue
      const c = p.councilor_id ? councilorMap.get(p.councilor_id) : null
      const key = c?.parliamentary_name || p.author_name
      const cur = byAuthor.get(key) || { name: key, slug: c?.slug || null, total: 0, normative: 0 }
      cur.total++
      if (p.category === 'normativa') cur.normative++
      byAuthor.set(key, cur)
    }
    return Array.from(byAuthor.values()).sort((a, b) => b.total - a.total)
  }, [propositions, neighborhood, councilorMap])

  function exportCSV() {
    const headers = ['Tipo', 'Numero', 'Ano', 'Relevancia', 'Tema', 'Bolso', 'Bairro', 'Autor', 'Status', 'Ementa']
    const rows = filtered.map((p) => [
      p.proposition_type,
      p.number,
      String(p.year),
      p.relevance_level ? String(p.relevance_level) : '',
      p.ai_theme || p.theme || '',
      p.ai_pocket_label || '',
      p.neighborhood || '',
      p.author_name,
      p.enacted_law_number || p.status,
      `"${(p.summary || '').replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sg_transparente_projetos.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            Raio-X Legislativo com IA • Foco em PL, PLC e Emendas
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            Projetos de Lei e Proposições
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Tradução em 15 segundos, selo “Afeta seu bolso?”, alertas de brechas e Termômetro Cidadão.
          </p>
        </div>
        {filtered.length > 0 && (
          <button
            type="button"
            onClick={exportCSV}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV ({filtered.length})
          </button>
        )}
      </div>

      {/* Primary 1-Tap Quick Mode Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-3">
        {[
          { id: 'LEIS' as const, label: `PL / PLC / Emendas (${counts.leis})`, icon: FileText },
          { id: 'PROVIDENCIAS' as const, label: `Indicações / Providências (${counts.providencias})`, icon: ClipboardList },
          { id: 'VENCIDOS' as const, label: `Parados / Prazo Vencido (${counts.vencidos})`, icon: Clock },
          { id: 'ATENDIDOS' as const, label: `Virou Lei / Atendidos (${counts.atendidos})`, icon: CheckCircle2 },
          { id: 'FISCAL' as const, label: `Fiscalização (${counts.fiscal})`, icon: Search },
          { id: 'IA' as const, label: `Com Raio-X IA (${counts.ia})`, icon: Sparkles },
          { id: 'BOLSO' as const, label: `Afeta o Bolso (${counts.bolso})`, icon: Wallet },
          { id: 'BRECHAS' as const, label: `Com Alertas (${counts.brechas})`, icon: AlertTriangle },
          { id: 'TODOS' as const, label: `Todas (${counts.todos})`, icon: FileText },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setQuickMode(id)
              setVisibleCount(40)
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
              quickMode === id
                ? 'bg-[#0F2942] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Oracle Search + Collapsible Mobile Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 mb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setVisibleCount(40)
              }}
              placeholder="Pergunte ou busque: ex. 'imposto', 'saúde', 'Bom Fim', nº do PL ou vereador..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`md:hidden inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shrink-0 ${
              showFilters ? 'border-[#0F2942] bg-[#0F2942] text-white' : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtros
          </button>
        </div>

        {/* Oracle 1-Tap Citizen Questions */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-bold uppercase text-slate-400 shrink-0">Temas rápidos:</span>
          {ORACLE_SUGGESTIONS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setSearch(search === s.query ? '' : s.query)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0 border transition-colors ${
                search === s.query
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5`}>
          <select
            value={yearFilter}
            onChange={(e) =>
              setYearFilter(
                e.target.value as 'TODOS' | '2026' | '2025' | '2024' | '2023' | '2022' | '2021'
              )
            }
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todos os anos (2021–2026)</option>
            <option value="2026">2026 (19ª Leg.)</option>
            <option value="2025">2025 (19ª Leg.)</option>
            <option value="2024">2024 (18ª Leg.)</option>
            <option value="2023">2023 (18ª Leg.)</option>
            <option value="2022">2022 (18ª Leg.)</option>
            <option value="2021">2021 (18ª Leg.)</option>
          </select>

          <select
            value={councilorId}
            onChange={(e) => setCouncilorId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todos os autores</option>
            {councilors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parliamentary_name}
              </option>
            ))}
          </select>

          <select
            value={neighborhood}
            onChange={(e) => setNeighborhood(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Meu Bairro (Todos)</option>
            {neighborhoods.map(([name, total]) => (
              <option key={name} value={name}>
                {name} ({total})
              </option>
            ))}
          </select>

          <select
            value={relevanceFilter}
            onChange={(e) => setRelevanceFilter(e.target.value as 'TODAS' | 'ALTA' | 'MEDIA' | 'BAIXA')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODAS">Relevância IA (Todas)</option>
            <option value="ALTA">Alto Impacto (4–5)</option>
            <option value="MEDIA">Pontual (3)</option>
            <option value="BAIXA">Simbólico / Homenagem (1–2)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recentes' | 'relevancia' | 'votos')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="recentes">Ordenar: Mais recentes</option>
            <option value="relevancia">Ordenar: Maior relevância IA</option>
            <option value="votos">Ordenar: Mais votados</option>
          </select>
        </div>

        {status !== 'TODOS' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">
              Situação: <strong>{PROPOSITION_STATUS_LABELS[status]?.label || status}</strong>
            </span>
            <button
              type="button"
              onClick={() => setStatus('TODOS')}
              className="text-rose-600 font-bold hover:underline"
            >
              Limpar
            </button>
          </div>
        )}
      </div>

      {/* Placar "Quem Lembra do Seu Bairro?" */}
      {!loading && neighborhoods.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-emerald-600" />
                Quem Lembra do Seu Bairro?
              </h2>
              <p className="text-[11px] text-slate-500">
                Toque num bairro para ver quantas propostas ele recebeu e quais vereadores atuaram lá.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to={neighborhood !== 'TODOS' ? `/bairros/${slugifyNeighborhood(neighborhood)}` : '/bairros'}
                className="text-xs font-extrabold text-emerald-700 hover:underline"
              >
                {neighborhood !== 'TODOS' ? `Abrir Dossiê de ${neighborhood} →` : 'Abrir Raio-X dos Bairros →'}
              </Link>
              <button
                type="button"
                onClick={() => setShowNeighborhoodBoard((v) => !v)}
                className="text-xs font-bold text-[#0F2942] hover:underline"
              >
                {showNeighborhoodBoard ? 'Ocultar bairros' : `Ver ${neighborhoods.length} bairros`}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(showNeighborhoodBoard ? neighborhoods : neighborhoods.slice(0, 8)).map(([name, total]) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setNeighborhood(neighborhood === name ? 'TODOS' : name)
                  setQuickMode('TODOS')
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-bold shrink-0 border transition-colors ${
                  neighborhood === name
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {name} ({total})
              </button>
            ))}
          </div>

          {neighborhood !== 'TODOS' && neighborhoodLeaderboard.length > 0 && (
            <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-emerald-950">
                  Vereadores que citaram {neighborhood}:
                </span>
                <button
                  type="button"
                  onClick={() => setNeighborhood('TODOS')}
                  className="text-[11px] font-bold text-rose-700 hover:underline"
                >
                  Limpar bairro
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {neighborhoodLeaderboard.slice(0, 8).map((a) =>
                  a.slug ? (
                    <Link
                      key={a.name}
                      to={`/vereadores/${a.slug}`}
                      className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-[#0F2942]"
                    >
                      {a.name}: <span className="text-emerald-700">{a.total}x</span>
                      {a.normative > 0 ? ` (${a.normative} PL)` : ''}
                    </Link>
                  ) : (
                    <span
                      key={a.name}
                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      {a.name}: {a.total}x
                    </span>
                  )
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Results Summary Bar */}
      {!loading && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
          <span>
            Exibindo <strong>{Math.min(visibleCount, filtered.length)}</strong> de{' '}
            <strong>{filtered.length}</strong> proposições
            {neighborhood !== 'TODOS' && (
              <span className="inline-flex items-center gap-1 ml-2 text-[#0F2942] font-bold">
                <MapPin className="h-3 w-3" /> {neighborhood}
              </span>
            )}
          </span>
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="font-bold text-[#0F2942] hover:underline"
            >
              Limpar busca
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <FileText className="h-9 w-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Nenhuma proposição encontrada para este filtro.
          </p>
          <p className="text-xs text-slate-500">
            Tente trocar o filtro acima ou rode a análise de IA em{' '}
            <Link to="/admin" className="text-[#0F2942] font-semibold underline">
              Administração
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.slice(0, visibleCount).map((p) => (
            <PropositionXRayCard
              key={p.id}
              proposition={p}
              councilorLink={p.councilor_id ? councilorMap.get(p.councilor_id) || null : null}
              votes={votesByProp.get(p.id) || []}
              onVoted={(newVote) => setVotes((prev) => [...prev, newVote])}
            />
          ))}
          {visibleCount < filtered.length && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + 40)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-[#0F2942] hover:bg-slate-50"
              >
                Carregar mais ({filtered.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
