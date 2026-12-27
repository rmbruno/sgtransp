import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Download, FileText, SlidersHorizontal, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Councilor, Proposition, PropositionVote } from '../types/database'
import { PROPOSITION_STATUS_LABELS } from '../lib/format'
import { PropositionXRayCard } from '../components/PropositionXRayCard'

export function PropositionsPage() {
  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [votes, setVotes] = useState<PropositionVote[]>([])
  const [councilors, setCouncilors] = useState<Pick<Councilor, 'id' | 'parliamentary_name' | 'slug'>[]>([])
  const [search, setSearch] = useState('')
  const [relevanceFilter, setRelevanceFilter] = useState<'TODAS' | 'ALTA' | 'MEDIA' | 'BAIXA'>('TODAS')
  const [category, setCategory] = useState('TODAS')
  const [status, setStatus] = useState('TODOS')
  const [councilorId, setCouncilorId] = useState('TODOS')
  const [showFilters, setShowFilters] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('propositions').select('*').order('presentation_date', { ascending: false }).limit(500),
      supabase.from('proposition_votes').select('id, proposition_id, voter_hash, vote').limit(5000),
      supabase.from('councilors').select('id, parliamentary_name, slug').order('parliamentary_name'),
    ]).then(([pRes, vRes, cRes]) => {
      setPropositions((pRes.data as Proposition[]) || [])
      setVotes((vRes.data as PropositionVote[]) || [])
      setCouncilors((cRes.data as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug'>[]) || [])
      setLoading(false)
    })
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return propositions.filter((p) => {
      if (relevanceFilter === 'ALTA' && (!p.relevance_level || p.relevance_level < 4)) return false
      if (relevanceFilter === 'MEDIA' && p.relevance_level !== 3) return false
      if (relevanceFilter === 'BAIXA' && (!p.relevance_level || p.relevance_level > 2)) return false
      if (category !== 'TODAS' && p.category !== category) return false
      if (status !== 'TODOS' && p.status !== status) return false
      if (councilorId !== 'TODOS' && p.councilor_id !== councilorId) return false
      if (
        q &&
        !p.summary.toLowerCase().includes(q) &&
        !(p.ai_plain_summary || '').toLowerCase().includes(q) &&
        !p.author_name.toLowerCase().includes(q) &&
        !p.number.toLowerCase().includes(q) &&
        !(p.theme || '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [propositions, search, relevanceFilter, category, status, councilorId])

  const councilorMap = useMemo(() => {
    const m = new Map<string, { parliamentary_name: string; slug: string }>()
    councilors.forEach((c) => m.set(c.id, c))
    return m
  }, [councilors])

  const votesByProp = useMemo(() => {
    const m = new Map<string, PropositionVote[]>()
    for (const v of votes) {
      const list = m.get(v.proposition_id) || []
      list.push(v)
      m.set(v.proposition_id, list)
    }
    return m
  }, [votes])

  function exportCSV() {
    const headers = ['Tipo', 'Numero', 'Ano', 'Relevancia', 'Tema', 'Autor', 'Status', 'Ementa']
    const rows = filtered.map((p) => [
      p.proposition_type,
      p.number,
      String(p.year),
      p.relevance_level ? String(p.relevance_level) : '',
      p.theme || '',
      p.author_name,
      p.status,
      `"${(p.summary || '').replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sg_transparencia_projetos.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            Raio-X Legislativo com Relevância 1–5
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            Projetos de Lei e Proposições
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Resumo em português simples, pontos técnicos de atenção e Termômetro Cidadão.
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

      {/* 1-Tap Relevance Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
        {[
          { id: 'TODAS' as const, label: 'Todos' },
          { id: 'ALTA' as const, label: 'Alto Impacto (Níveis 4–5)' },
          { id: 'MEDIA' as const, label: 'Pontual (Nível 3)' },
          { id: 'BAIXA' as const, label: 'Simbólico / Homenagem (1–2)' },
        ].map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setRelevanceFilter(pill.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
              relevanceFilter === pill.id
                ? 'bg-[#0F2942] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Search + Collapsible Mobile Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4 mb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tema, ementa, nº ou vereador..."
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

        <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5`}>
          <select
            value={councilorId}
            onChange={(e) => setCouncilorId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todos os vereadores</option>
            {councilors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parliamentary_name}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODAS">Todas as categorias</option>
            <option value="normativa">Normativas (PL, PLC, Res.)</option>
            <option value="fiscalizacao">Fiscalização / Requerimento</option>
            <option value="homenagem">Homenagem / Voto de Louvor</option>
            <option value="expediente">Expediente / Indicação</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todas as situações</option>
            {Object.entries(PROPOSITION_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
          <FileText className="h-9 w-9 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800">Nenhuma proposição encontrada</p>
          <p className="text-xs text-slate-500 mt-1">
            Cadastre ou importe proposições e execute a Análise IA NVIDIA em{' '}
            <Link to="/admin" className="text-[#0F2942] font-semibold underline">
              /admin
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => (
            <PropositionXRayCard
              key={p.id}
              proposition={p}
              councilorLink={p.councilor_id ? councilorMap.get(p.councilor_id) : null}
              votes={votesByProp.get(p.id) || []}
              onVoted={(nv) => setVotes((prev) => [...prev, nv])}
            />
          ))}
        </div>
      )}
    </div>
  )
}
