import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, ArrowUpRight, SlidersHorizontal, Plane, FileText, CalendarX2, ThumbsUp, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Councilor, CouncilorPopularityStats } from '../types/database'
import { formatBRL, formatNumber, getInitials } from '../lib/format'
import { getPopularityBadge } from '../lib/popularity'

interface PropLite {
  councilor_id: string | null
  year: number
  category: string
  relevance_level: number | null
}

interface DiariaLite {
  councilor_id: string | null
  year: number
  amount_net: number
  amount_returned: number
}

interface AttLite {
  councilor_id: string
  session_date: string
  status: string
}

interface StaffLite {
  councilor_id: string | null
  assignment_type: 'gabinete' | 'orgao_presidido' | 'indicacao_setor' | 'setor_casa'
  gross_salary: number | null
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  em_exercicio: { label: 'Em exercício', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  afastado: { label: 'Afastado', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  licenciado: { label: 'Licenciado', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  suplente: { label: 'Suplente', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  encerrado: { label: '18ª Leg. (2024)', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
}

export function CouncilorsPage() {
  const [councilors, setCouncilors] = useState<Councilor[]>([])
  const [propsData, setPropsData] = useState<PropLite[]>([])
  const [diariasData, setDiariasData] = useState<DiariaLite[]>([])
  const [attData, setAttData] = useState<AttLite[]>([])
  const [staffData, setStaffData] = useState<StaffLite[]>([])
  const [popMap, setPopMap] = useState<Map<string, CouncilorPopularityStats>>(new Map())
  const [year, setYear] = useState<'TODOS' | '2026' | '2025' | '2024' | '2023' | '2022' | '2021'>('2026')
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ATIVOS' | 'AFASTADOS' | '2024'>('TODOS')
  const [partyFilter, setPartyFilter] = useState('TODOS')
  const [sortBy, setSortBy] = useState<'normative' | 'popularity' | 'rejection' | 'team' | 'diarias' | 'total' | 'name'>('normative')
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('councilors').select('*').order('parliamentary_name'),
      supabase.from('propositions').select('councilor_id, year, category, relevance_level').limit(5000),
      supabase.from('diarias').select('councilor_id, year, amount_net, amount_returned').limit(3000),
      supabase.from('session_attendance').select('councilor_id, session_date, status').limit(4000),
      supabase.from('councilor_popularity_stats').select('*'),
      supabase
        .from('staff_members')
        .select('councilor_id, assignment_type, gross_salary')
        .eq('is_active', true)
        .not('councilor_id', 'is', null),
    ]).then(([cRes, pRes, dRes, aRes, popRes, stRes]) => {
      setCouncilors((cRes.data as Councilor[]) || [])
      setPropsData((pRes.data as PropLite[]) || [])
      setDiariasData((dRes.data as DiariaLite[]) || [])
      setAttData((aRes.data as AttLite[]) || [])
      setStaffData((stRes.data as StaffLite[]) || [])
      const pm = new Map<string, CouncilorPopularityStats>()
      for (const row of (popRes.data as CouncilorPopularityStats[]) || []) {
        pm.set(row.councilor_id, row)
      }
      setPopMap(pm)
      setLoading(false)
    })
  }, [])

  const parties = useMemo(() => {
    return ['TODOS', ...Array.from(new Set(councilors.map((c) => c.party).filter(Boolean))).sort()]
  }, [councilors])

  const enriched = useMemo(() => {
    const yearNum = year === 'TODOS' ? null : Number(year)

    const pMap = new Map<string, { total: number; normative: number; highRel: number }>()
    for (const p of propsData) {
      if (!p.councilor_id) continue
      if (yearNum && p.year !== yearNum) continue
      const cur = pMap.get(p.councilor_id) || { total: 0, normative: 0, highRel: 0 }
      cur.total++
      if (p.category === 'normativa') cur.normative++
      if (p.relevance_level && p.relevance_level >= 4) cur.highRel++
      pMap.set(p.councilor_id, cur)
    }

    const dMap = new Map<string, { net: number; returned: number; count: number }>()
    for (const d of diariasData) {
      if (!d.councilor_id) continue
      if (yearNum && d.year !== yearNum) continue
      const cur = dMap.get(d.councilor_id) || { net: 0, returned: 0, count: 0 }
      cur.net += Number(d.amount_net || 0)
      cur.returned += Number(d.amount_returned || 0)
      cur.count++
      dMap.set(d.councilor_id, cur)
    }

    const aMap = new Map<string, number>()
    for (const a of attData) {
      if (a.status === 'presente') continue
      if (yearNum && !String(a.session_date || '').startsWith(String(yearNum))) continue
      aMap.set(a.councilor_id, (aMap.get(a.councilor_id) || 0) + 1)
    }

    const sMap = new Map<string, { gab: number; extra: number; total: number; monthlyGross: number }>()
    for (const s of staffData) {
      if (!s.councilor_id) continue
      const cur = sMap.get(s.councilor_id) || { gab: 0, extra: 0, total: 0, monthlyGross: 0 }
      cur.total++
      if (s.assignment_type === 'gabinete') cur.gab++
      else cur.extra++
      cur.monthlyGross += Number(s.gross_salary || 0)
      sMap.set(s.councilor_id, cur)
    }

    return councilors.map((c) => {
      const p = pMap.get(c.id) || { total: 0, normative: 0, highRel: 0 }
      const d = dMap.get(c.id) || { net: 0, returned: 0, count: 0 }
      const absences = aMap.get(c.id) || 0
      const popularity = popMap.get(c.id) || null
      const team = sMap.get(c.id) || { gab: 0, extra: 0, total: 0, monthlyGross: 0 }
      return {
        ...c,
        yearPropsTotal: p.total,
        yearPropsNormative: p.normative,
        yearDiariasNet: d.net,
        yearDiariasReturned: d.returned,
        yearDiariasCount: d.count,
        yearAbsences: absences,
        popularity,
        team,
      }
    })
  }, [councilors, propsData, diariasData, attData, staffData, popMap, year])

  const statusCounts = useMemo(() => {
    const ativos = enriched.filter((c) => c.status === 'em_exercicio').length
    const afastados = enriched.filter((c) => c.status === 'afastado' || c.status === 'licenciado').length
    const leg18 = enriched.filter((c) => c.status === 'encerrado').length
    return { total: enriched.length, ativos, afastados, leg18 }
  }, [enriched])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enriched
      .filter((c) => {
        if (statusFilter === 'ATIVOS' && c.status !== 'em_exercicio') return false
        if (statusFilter === 'AFASTADOS' && c.status !== 'afastado' && c.status !== 'licenciado') return false
        if (statusFilter === '2024' && c.status !== 'encerrado') return false
        if (partyFilter !== 'TODOS' && c.party !== partyFilter) return false
        if (
          q &&
          !c.parliamentary_name.toLowerCase().includes(q) &&
          !c.full_name.toLowerCase().includes(q) &&
          !c.party.toLowerCase().includes(q)
        ) {
          return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === 'popularity') {
          const aMin = a.popularity?.has_min_sample ? 1 : 0
          const bMin = b.popularity?.has_min_sample ? 1 : 0
          if (bMin !== aMin) return bMin - aMin
          const diff = Number(b.popularity?.popularity_score || 0) - Number(a.popularity?.popularity_score || 0)
          if (diff !== 0) return diff
          return (b.popularity?.total_votes || 0) - (a.popularity?.total_votes || 0)
        }
        if (sortBy === 'rejection') {
          const aMin = a.popularity?.has_min_sample ? 1 : 0
          const bMin = b.popularity?.has_min_sample ? 1 : 0
          if (bMin !== aMin) return bMin - aMin
          const diff = Number(b.popularity?.rejection_pct || 0) - Number(a.popularity?.rejection_pct || 0)
          if (diff !== 0) return diff
          return (b.popularity?.total_votes || 0) - (a.popularity?.total_votes || 0)
        }
        if (sortBy === 'team') {
          if (b.team.total !== a.team.total) return b.team.total - a.team.total
          return b.team.monthlyGross - a.team.monthlyGross
        }
        if (sortBy === 'normative') {
          if (b.yearPropsNormative !== a.yearPropsNormative) return b.yearPropsNormative - a.yearPropsNormative
          return b.yearPropsTotal - a.yearPropsTotal
        }
        if (sortBy === 'diarias') return b.yearDiariasNet - a.yearDiariasNet
        if (sortBy === 'total') return b.yearPropsTotal - a.yearPropsTotal
        return a.parliamentary_name.localeCompare(b.parliamentary_name, 'pt-BR')
      })
  }, [enriched, statusFilter, partyFilter, search, sortBy])

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900">
            Vereadores (2021–2026)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Em exercício, afastados e legislatura anterior com indicadores filtrados por ano.
          </p>
        </div>
        <Link
          to="/comparar"
          className="inline-flex items-center justify-center rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#163a5c] transition-colors self-start sm:self-auto"
        >
          Comparar Vereadores
        </Link>
      </div>

      {/* 1-Tap Year Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-3">
        {[
          { id: '2026' as const, label: '2026' },
          { id: '2025' as const, label: '2025' },
          { id: '2024' as const, label: '2024' },
          { id: '2023' as const, label: '2023' },
          { id: '2022' as const, label: '2022' },
          { id: '2021' as const, label: '2021' },
          { id: 'TODOS' as const, label: 'Todos (2021–2026)' },
        ].map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setYear(pill.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
              year === pill.id
                ? 'bg-[#0F2942] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* 1-Tap Status Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
        {[
          { id: 'TODOS' as const, label: `Todos (${statusCounts.total})` },
          { id: 'ATIVOS' as const, label: `Em exercício (${statusCounts.ativos})` },
          { id: 'AFASTADOS' as const, label: `Afastados / Lic. (${statusCounts.afastados})` },
          { id: '2024' as const, label: `18ª Leg. 2024 (${statusCounts.leg18})` },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStatusFilter(st.id)}
            className={`rounded-xl px-3 py-1.5 text-[11px] font-bold shrink-0 border transition-colors ${
              statusFilter === st.id
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Search + Collapsible Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4 mb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar vereador ou partido..."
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
            Ordenar
          </button>
        </div>

        <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 gap-2.5`}>
          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            {parties.map((p) => (
              <option key={p} value={p}>
                {p === 'TODOS' ? 'Todos os partidos' : p}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="normative">Ordenar: Mais Projetos Normativos ({year === 'TODOS' ? '24–26' : year})</option>
            <option value="popularity">Ordenar: Maior Aprovação Popular (Votos)</option>
            <option value="rejection">Ordenar: Maior Rejeição Popular (Votos)</option>
            <option value="team">Ordenar: Maior Equipe / Custo de Gabinete</option>
            <option value="total">Ordenar: Mais Proposições Totais ({year === 'TODOS' ? '24–26' : year})</option>
            <option value="diarias">Ordenar: Maior Gasto em Diárias ({year === 'TODOS' ? '24–26' : year})</option>
            <option value="name">Ordenar: Nome (A–Z)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-48 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const stBadge = STATUS_BADGE[c.status] || STATUS_BADGE.em_exercicio
            const showPhoto = Boolean(c.photo_url) && !brokenPhotos[c.id]
            return (
              <Link
                key={c.id}
                to={`/vereadores/${c.slug}`}
                className="group rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 hover:border-[#0F2942]/40 hover:shadow-sm transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {showPhoto ? (
                        <img
                          src={c.photo_url!}
                          alt={c.parliamentary_name}
                          onError={() => setBrokenPhotos((prev) => ({ ...prev, [c.id]: true }))}
                          className="h-12 w-12 shrink-0 rounded-full object-cover border border-slate-200 bg-slate-100"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0F2942]/10 text-xs font-extrabold text-[#0F2942]">
                          {getInitials(c.parliamentary_name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate group-hover:text-[#0F2942]">
                          {c.parliamentary_name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            {c.party}
                          </span>
                          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${stBadge.cls}`}>
                            {stBadge.label}
                          </span>
                          {c.board_role && (
                            <span className="rounded-md bg-[#0F2942] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              {c.board_role}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 group-hover:text-[#0F2942] shrink-0" />
                  </div>

                  {/* Per-Year Indicators */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                    <div>
                      <p className="text-[10px] text-slate-500 flex items-center justify-center gap-0.5">
                        <FileText className="h-3 w-3 text-emerald-600" /> PLs
                      </p>
                      <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                        {formatNumber(c.yearPropsNormative)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Matérias</p>
                      <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                        {formatNumber(c.yearPropsTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 flex items-center justify-center gap-0.5">
                        <CalendarX2 className="h-3 w-3 text-amber-600" /> Ausências
                      </p>
                      <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                        {formatNumber(c.yearAbsences)}
                      </p>
                    </div>
                  </div>
                  {/* Equipe / Assessores Vinculados (Gabinete + Órgão/Indicação) */}
                  {c.team.total > 0 && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <Users className="h-3 w-3 text-[#0F2942]" />
                        {c.team.gab} gab.
                        {c.team.extra > 0 && (
                          <span className="rounded bg-indigo-100 text-indigo-800 px-1 py-0.5 text-[10px] font-extrabold">
                            +{c.team.extra} órgão/setor
                          </span>
                        )}
                      </span>
                      {c.team.monthlyGross > 0 && (
                        <span className="font-extrabold text-emerald-700">
                          {formatBRL(c.team.monthlyGross)}/mês
                        </span>
                      )}
                    </div>
                  )}

                  {/* Popularity Strip (when councilor has votes) */}
                  {c.popularity && c.popularity.total_votes > 0 && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white px-2.5 py-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <ThumbsUp className="h-3 w-3 text-emerald-600" />
                        {Number(c.popularity.approval_pct).toFixed(0)}% apoio
                        <span className="text-slate-400 font-normal">({c.popularity.total_votes})</span>
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          getPopularityBadge(c.popularity).className
                        }`}
                      >
                        Nota {Number(c.popularity.popularity_score).toFixed(1)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <Plane className="h-3.5 w-3.5 text-slate-400" />
                    Diárias ({year === 'TODOS' ? '24–26' : year}):
                  </span>
                  <span className="font-extrabold text-slate-900">
                    {formatBRL(c.yearDiariasNet)}
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
