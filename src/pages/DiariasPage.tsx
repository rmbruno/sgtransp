import { useEffect, useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { Search, Download, Plane, RotateCcw, Wallet, CheckCircle2, SlidersHorizontal, MapPin, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Diaria } from '../types/database'
import { StatCard } from '../components/StatCard'
import { DIARIA_STATUS_LABELS, formatBRL, formatDateBR, maskPublicServerName, MONTHS_PT } from '../lib/format'

function getDiariaDisplayName(d: Diaria): string {
  if (d.beneficiary_type === 'vereador' || Boolean(d.councilor_id)) {
    return d.beneficiary_name
  }
  return maskPublicServerName(d.beneficiary_name)
}

export function DiariasPage() {
  const [diarias, setDiarias] = useState<Diaria[]>([])
  const [propsLite, setPropsLite] = useState<{ councilor_id: string | null; presentation_date: string | null; category: string }[]>([])
  const [year, setYear] = useState<string>('TODOS')
  const [month, setMonth] = useState<string>('TODOS')
  const [beneficiaryType, setBeneficiaryType] = useState<string>('TODOS')
  const [returnFilter, setReturnFilter] = useState<string>('TODOS')
  const [clarityFilter, setClarityFilter] = useState<'TODAS' | 'generica'>('TODAS')
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [visibleCount, setVisibleCount] = useState(30)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('diarias').select('*').order('departure_date', { ascending: false }).limit(1500),
      supabase.from('propositions').select('councilor_id, presentation_date, category').in('category', ['normativa', 'fiscalizacao']).limit(1000),
    ]).then(([dRes, pRes]) => {
      setDiarias((dRes.data as Diaria[]) || [])
      setPropsLite((pRes.data as { councilor_id: string | null; presentation_date: string | null; category: string }[]) || [])
      setLoading(false)
    })
  }, [])

  const years = useMemo(() => {
    const s = new Set<number>([2024, 2025, 2026])
    diarias.forEach((d) => s.add(d.year))
    return Array.from(s).sort((a, b) => b - a)
  }, [diarias])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return diarias.filter((d) => {
      if (year !== 'TODOS' && String(d.year) !== year) return false
      if (month !== 'TODOS' && String(d.month) !== month) return false
      if (beneficiaryType !== 'TODOS' && d.beneficiary_type !== beneficiaryType) return false
      if (returnFilter === 'COM_DEVOLUCAO' && Number(d.amount_returned) <= 0) return false
      if (returnFilter === 'SEM_DEVOLUCAO' && Number(d.amount_returned) > 0) return false
      if (clarityFilter === 'generica' && d.ai_clarity !== 'generica') return false
      if (
        q &&
        !d.beneficiary_name.toLowerCase().includes(q) &&
        !d.destination.toLowerCase().includes(q) &&
        !d.purpose.toLowerCase().includes(q) &&
        !(d.ordinance_number || '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [diarias, year, month, beneficiaryType, returnFilter, clarityFilter, search])

  const activeFiltersCount = [
    month !== 'TODOS',
    beneficiaryType !== 'TODOS',
    returnFilter !== 'TODOS',
  ].filter(Boolean).length

  const summary = useMemo(() => {
    const paid = filtered.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0)
    const returned = filtered.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0)
    const net = filtered.reduce((acc, d) => acc + Number(d.amount_net || 0), 0)
    const withReturn = filtered.filter((d) => Number(d.amount_returned) > 0).length
    return { paid, returned, net, withReturn }
  }, [filtered])

  const councilorDiariaAudit = useMemo(() => {
    const byC = new Map<
      string,
      { name: string; councilorId: string; paid: number; returned: number; trips: number; postTripProps: number }
    >()
    for (const d of filtered) {
      if (!d.councilor_id) continue
      const cur = byC.get(d.councilor_id) || {
        name: d.beneficiary_name,
        councilorId: d.councilor_id,
        paid: 0,
        returned: 0,
        trips: 0,
        postTripProps: 0,
      }
      cur.paid += Number(d.amount_paid || 0)
      cur.returned += Number(d.amount_returned || 0)
      cur.trips++
      byC.set(d.councilor_id, cur)
    }

    // Cross-reference: propositions (normativa/fiscalizacao) filed within 30 days after a trip
    for (const entry of byC.values()) {
      const tripDates = filtered
        .filter((d) => d.councilor_id === entry.councilorId && d.departure_date)
        .map((d) => new Date(`${d.departure_date}T12:00:00`).getTime())
      const cProps = propsLite.filter((p) => p.councilor_id === entry.councilorId && p.presentation_date)
      const matched = new Set<string>()
      for (const p of cProps) {
        const pt = new Date(`${p.presentation_date}T12:00:00`).getTime()
        if (tripDates.some((tt) => pt >= tt && pt - tt <= 30 * 24 * 60 * 60 * 1000)) {
          matched.add(`${p.presentation_date}-${p.category}-${matched.size}`)
        }
      }
      entry.postTripProps = matched.size
    }

    const list = Array.from(byC.values()).filter((x) => x.paid > 0)
    const topReturners = [...list]
      .filter((x) => x.returned > 0)
      .sort((a, b) => b.returned / b.paid - a.returned / a.paid)
      .slice(0, 4)
    const zeroReturners = [...list]
      .filter((x) => x.returned === 0)
      .sort((a, b) => b.paid - a.paid)
      .slice(0, 4)
    return { topReturners, zeroReturners }
  }, [filtered, propsLite])

  const topBeneficiaries = useMemo(() => {
    const map = new Map<string, { name: string; liquido: number; devolvido: number }>()
    for (const d of filtered) {
      const shown = getDiariaDisplayName(d)
      const shortName = shown.length > 20 ? `${shown.slice(0, 20)}…` : shown
      const curr = map.get(d.beneficiary_name) || {
        name: shortName,
        liquido: 0,
        devolvido: 0,
      }
      curr.liquido += Number(d.amount_net || 0)
      curr.devolvido += Number(d.amount_returned || 0)
      map.set(d.beneficiary_name, curr)
    }
    return Array.from(map.values())
      .sort((a, b) => b.liquido - a.liquido)
      .slice(0, 6)
  }, [filtered])

  function exportCSV() {
    const headers = [
      'Beneficiario',
      'Cargo',
      'Tipo',
      'Ano',
      'Mes',
      'Saida',
      'Destino',
      'Motivo',
      'Empenho',
      'Pago',
      'Devolvido',
      'Liquido',
      'Status',
    ]
    const rows = filtered.map((d) => [
      `"${getDiariaDisplayName(d).replace(/"/g, '""')}"`,
      `"${d.beneficiary_role.replace(/"/g, '""')}"`,
      d.beneficiary_type,
      String(d.year),
      String(d.month),
      d.departure_date || '',
      `"${d.destination.replace(/"/g, '""')}"`,
      `"${d.purpose.replace(/"/g, '""')}"`,
      d.ordinance_number || '',
      String(d.amount_paid),
      String(d.amount_returned),
      String(d.amount_net),
      d.accountability_status,
    ])
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sg_transparencia_diarias.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const visibleItems = filtered.slice(0, visibleCount)

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      {/* Minimal Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900">Radar de Diárias</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Valores pagos, devoluções e viagens oficiais (TCE-RS)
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

      {/* 1-Tap Year Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
        <button
          type="button"
          onClick={() => {
            setYear('TODOS')
            setVisibleCount(30)
          }}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
            year === 'TODOS'
              ? 'bg-[#0F2942] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Todos
        </button>
        {years.map((y) => (
          <button
            key={y}
            type="button"
            onClick={() => {
              setYear(String(y))
              setVisibleCount(30)
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
              year === String(y)
                ? 'bg-[#0F2942] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {y}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setClarityFilter((v) => (v === 'generica' ? 'TODAS' : 'generica'))
            setVisibleCount(30)
          }}
          className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 border transition-colors ${
            clarityFilter === 'generica'
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-rose-50/70 border-rose-200 text-rose-800 hover:bg-rose-100'
          }`}
        >
          <Sparkles className="h-3 w-3" />
          Justificativa Vaga (IA)
        </button>
      </div>

      {/* 2-Column Mobile KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard
          title="Pago (Bruto)"
          value={loading ? '—' : formatBRL(summary.paid)}
          subtitle={`${filtered.length} viagens`}
          icon={<Wallet className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Devolvido"
          value={loading ? '—' : formatBRL(summary.returned)}
          subtitle={`${summary.withReturn} c/ devolução`}
          icon={<RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
        <StatCard
          title="Custo Líquido"
          value={loading ? '—' : formatBRL(summary.net)}
          subtitle="Pago − devoluções"
          icon={<Plane className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Restituição"
          value={
            summary.paid > 0 ? `${((summary.returned / summary.paid) * 100).toFixed(1)}%` : '0,0%'
          }
          subtitle="Devolvido ao cofre"
          icon={<CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
      </div>

      {/* Search + Collapsible Mobile Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4 mb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setVisibleCount(30)
              }}
              placeholder="Buscar nome, destino ou motivo..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`md:hidden inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shrink-0 ${
              showFilters || activeFiltersCount > 0
                ? 'border-[#0F2942] bg-[#0F2942] text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtros
            {activeFiltersCount > 0 && (
              <span className="rounded-full bg-emerald-400 text-slate-950 px-1.5 text-[10px]">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>

        <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5`}>
          <select
            value={month}
            onChange={(e) => {
              setMonth(e.target.value)
              setVisibleCount(30)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todos os meses</option>
            {MONTHS_PT.map((m) => (
              <option key={m.value} value={String(m.value)}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={beneficiaryType}
            onChange={(e) => {
              setBeneficiaryType(e.target.value)
              setVisibleCount(30)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Vereadores e Servidores</option>
            <option value="vereador">Somente Vereadores</option>
            <option value="assessor">Somente Assessores</option>
            <option value="servidor">Somente Servidores</option>
          </select>
          <select
            value={returnFilter}
            onChange={(e) => {
              setReturnFilter(e.target.value)
              setVisibleCount(30)
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Com ou sem devolução</option>
            <option value="COM_DEVOLUCAO">Somente com devolução</option>
            <option value="SEM_DEVOLUCAO">Sem devolução</option>
          </select>
        </div>
      </div>

      {/* Ranking Chart */}
      {topBeneficiaries.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 mb-5">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Maiores Valores Líquidos
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mb-3">Top 6 no recorte filtrado</p>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topBeneficiaries} layout="vertical" margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => formatBRL(Number(v))} />
                <Bar dataKey="liquido" name="Líquido" fill="#0F2942" radius={[0, 5, 5, 0]} />
                <Bar dataKey="devolvido" name="Devolvido" fill="#10b981" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Cruzamento: Quem Mais Devolve vs. Nunca Devolve + Produção Pós-Viagem */}
      {!loading && (councilorDiariaAudit.topReturners.length > 0 || councilorDiariaAudit.zeroReturners.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2.5">
            <div>
              <h2 className="text-sm font-extrabold text-emerald-950">
                Maior Taxa de Devolução de Diárias (Vereadores)
              </h2>
              <p className="text-[11px] text-emerald-900/80">
                Quem mais devolveu saldo proporcionalmente + projetos/fiscalização protocolados em até 30 dias após viagens
              </p>
            </div>
            <div className="space-y-1.5">
              {councilorDiariaAudit.topReturners.map((c) => {
                const pct = Math.round((c.returned / c.paid) * 100)
                return (
                  <div key={c.councilorId} className="rounded-xl bg-white border border-emerald-200/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{c.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {c.trips} viagens • Devolvido: <strong className="text-emerald-700">{formatBRL(c.returned)}</strong> • Pós-viagem (30d): <strong>{c.postTripProps} ações</strong>
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[11px] font-extrabold shrink-0">
                      {pct}%
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-2.5">
            <div>
              <h2 className="text-sm font-extrabold text-amber-950">
                0% de Devolução no Recorte (Maiores Valores)
              </h2>
              <p className="text-[11px] text-amber-900/80">
                Vereadores que utilizaram 100% do valor recebido em diárias no período + entregas em até 30 dias pós-viagem
              </p>
            </div>
            <div className="space-y-1.5">
              {councilorDiariaAudit.zeroReturners.map((c) => (
                <div key={c.councilorId} className="rounded-xl bg-white border border-amber-200/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{c.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {c.trips} viagens • Pós-viagem (30d): <strong>{c.postTripProps} projetos/fisc.</strong>
                    </p>
                  </div>
                  <span className="font-extrabold text-amber-900 shrink-0">
                    {formatBRL(c.paid)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Content: Minimalist Cards on Mobile, Table on Desktop */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
          <Plane className="h-9 w-9 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800">Nenhuma diária neste filtro</p>
          <p className="text-xs text-slate-500 mt-1">Tente limpar a busca ou escolher outro ano.</p>
        </div>
      ) : (
        <>
          {/* Mobile Minimalist Card List */}
          <div className="md:hidden space-y-2.5">
            {visibleItems.map((d) => {
              const st = DIARIA_STATUS_LABELS[d.accountability_status]
              const hasReturn = Number(d.amount_returned) > 0
              return (
                <article
                  key={d.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {getDiariaDisplayName(d)}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {d.beneficiary_role} • {formatDateBR(d.departure_date)}
                      </p>
                    </div>
                    {st && (
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${st.color}`}
                      >
                        {st.label}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F2942]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{d.destination}</span>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{d.purpose}</p>

                  {d.ai_clarity && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        title={d.ai_reason || ''}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          d.ai_clarity === 'clara'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : d.ai_clarity === 'generica'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        Justificativa:{' '}
                        {d.ai_clarity === 'clara'
                          ? 'Clara'
                          : d.ai_clarity === 'generica'
                            ? 'Vaga / Genérica'
                            : 'Parcial'}
                      </span>
                      {d.ai_category && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {d.ai_category}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 py-1.5 px-1">
                      <span className="block text-[10px] text-slate-400">Pago</span>
                      <span className="text-xs font-bold text-slate-800">
                        {formatBRL(d.amount_paid)}
                      </span>
                    </div>
                    <div className={`rounded-lg py-1.5 px-1 ${hasReturn ? 'bg-emerald-50' : 'bg-slate-50'}`}>
                      <span className="block text-[10px] text-slate-400">Devolvido</span>
                      <span
                        className={`text-xs font-bold ${
                          hasReturn ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {formatBRL(d.amount_returned)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#0F2942]/5 py-1.5 px-1">
                      <span className="block text-[10px] text-slate-500">Líquido</span>
                      <span className="text-xs font-extrabold text-[#0F2942]">
                        {formatBRL(d.amount_net)}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Beneficiário</th>
                    <th className="px-4 py-3 font-semibold">Período</th>
                    <th className="px-4 py-3 font-semibold">Destino / Motivo</th>
                    <th className="px-4 py-3 font-semibold text-right">Pago</th>
                    <th className="px-4 py-3 font-semibold text-right">Devolvido</th>
                    <th className="px-4 py-3 font-semibold text-right">Líquido</th>
                    <th className="px-4 py-3 font-semibold">Prestação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleItems.map((d) => {
                    const st = DIARIA_STATUS_LABELS[d.accountability_status]
                    return (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-slate-900">{getDiariaDisplayName(d)}</p>
                          <p className="text-xs text-slate-500">{d.beneficiary_role}</p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                          <p>{formatDateBR(d.departure_date)}</p>
                          {d.ordinance_number && (
                            <p className="text-[11px] text-slate-400 mt-0.5">{d.ordinance_number}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 max-w-xs">
                          <p className="font-semibold text-slate-900">{d.destination}</p>
                          <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{d.purpose}</p>
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium">{formatBRL(d.amount_paid)}</td>
                        <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">
                          {formatBRL(d.amount_returned)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                          {formatBRL(d.amount_net)}
                        </td>
                        <td className="px-4 py-3.5">
                          {st && (
                            <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${st.color}`}>
                              {st.label}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {visibleCount < filtered.length && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 40)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-[#0F2942] hover:bg-slate-50 active:scale-95 transition-all"
              >
                Mostrar mais ({filtered.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
