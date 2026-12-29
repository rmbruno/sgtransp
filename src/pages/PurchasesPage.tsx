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
import {
  Search,
  Download,
  ShoppingCart,
  Building,
  Wallet,
  ExternalLink,
  FileCheck2,
  SlidersHorizontal,
  AlertTriangle,
  Sparkles,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Purchase } from '../types/database'
import { StatCard } from '../components/StatCard'
import { formatBRL, formatDateBR, formatNumber, MONTHS_PT } from '../lib/format'

const MODALITY_LABELS: Record<string, { label: string; color: string }> = {
  pregao: { label: 'Pregão', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  concorrencia: { label: 'Concorrência', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  tomada_precos: { label: 'Tomada de Preços', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  convite: { label: 'Convite', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  dispensa: { label: 'Dispensa', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  inexigibilidade: { label: 'Inexigibilidade', color: 'bg-orange-50 text-orange-800 border-orange-200' },
  adesao: { label: 'Adesão / Ata', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  outro: { label: 'Empenho / Direto', color: 'bg-slate-100 text-slate-700 border-slate-200' },
}

export function PurchasesPage() {
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [year, setYear] = useState<string>('TODOS')
  const [month, setMonth] = useState<string>('TODOS')
  const [modality, setModality] = useState<string>('TODOS')
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [visibleCount, setVisibleCount] = useState(30)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('purchases')
      .select('*')
      .order('commitment_date', { ascending: false })
      .limit(2000)
      .then(({ data }) => {
        setPurchases((data as Purchase[]) || [])
        setLoading(false)
      })
  }, [])

  const years = useMemo(() => {
    const s = new Set<number>([2024, 2025, 2026])
    purchases.forEach((p) => s.add(p.year))
    return Array.from(s).sort((a, b) => b - a)
  }, [purchases])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return purchases.filter((p) => {
      if (year !== 'TODOS' && String(p.year) !== year) return false
      if (month !== 'TODOS' && String(p.month) !== month) return false
      if (modality !== 'TODOS' && p.modality !== modality) return false
      if (
        q &&
        !p.supplier_name.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q) &&
        !(p.supplier_cnpj || '').includes(q)
      ) {
        return false
      }
      return true
    })
  }, [purchases, year, month, modality, search])

  const kpis = useMemo(() => {
    const committed = filtered.reduce((acc, p) => acc + Number(p.amount_committed || 0), 0)
    const paid = filtered.reduce((acc, p) => acc + Number(p.amount_paid || 0), 0)
    const suppliers = new Set(filtered.map((p) => p.supplier_name.toLowerCase())).size
    const dispensaItems = filtered.filter(
      (p) => p.modality === 'dispensa' || p.modality === 'inexigibilidade'
    )
    const dispensaCount = dispensaItems.length
    const dispensaTotal = dispensaItems.reduce((acc, p) => acc + Number(p.amount_committed || 0), 0)
    const dispensaPct = committed > 0 ? Math.round((dispensaTotal / committed) * 100) : 0
    return { committed, paid, suppliers, dispensaCount, dispensaTotal, dispensaPct }
  }, [filtered])

  const concentrationAlerts = useMemo(() => {
    const bySup = new Map<string, { name: string; total: number; count: number; dispensaCount: number }>()
    for (const p of filtered) {
      const cur = bySup.get(p.supplier_name) || { name: p.supplier_name, total: 0, count: 0, dispensaCount: 0 }
      cur.total += Number(p.amount_committed || 0)
      cur.count++
      if (p.modality === 'dispensa' || p.modality === 'inexigibilidade') cur.dispensaCount++
      bySup.set(p.supplier_name, cur)
    }
    return Array.from(bySup.values())
      .filter(
        (s) =>
          s.dispensaCount >= 3 ||
          (kpis.committed > 0 && s.total / kpis.committed >= 0.15)
      )
      .sort((a, b) => b.total - a.total)
      .slice(0, 3)
  }, [filtered, kpis.committed])

  const recurrentSuppliers = useMemo(() => {
    const bySup = new Map<string, { name: string; years: Set<number>; total: number; dispensaCount: number }>()
    for (const p of purchases) {
      const cur = bySup.get(p.supplier_name) || {
        name: p.supplier_name,
        years: new Set<number>(),
        total: 0,
        dispensaCount: 0,
      }
      cur.years.add(p.year)
      cur.total += Number(p.amount_committed || 0)
      if (p.modality === 'dispensa' || p.modality === 'inexigibilidade') cur.dispensaCount++
      bySup.set(p.supplier_name, cur)
    }
    return Array.from(bySup.values())
      .filter((s) => s.years.size >= 2)
      .sort((a, b) => b.years.size - a.years.size || b.total - a.total)
      .slice(0, 6)
  }, [purchases])

  const seasonalityStats = useMemo(() => {
    const byMonth = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1
      const total = filtered
        .filter((p) => p.month === m)
        .reduce((a, b) => a + Number(b.amount_committed || 0), 0)
      return { mes: MONTHS_PT[idx]?.short || `M${m}`, total: Math.round(total), month: m }
    })
    const janOct = byMonth.filter((x) => x.month <= 10 && x.total > 0)
    const novDec = byMonth.filter((x) => x.month >= 11 && x.total > 0)
    const avgJanOct = janOct.length > 0 ? janOct.reduce((a, b) => a + b.total, 0) / janOct.length : 0
    const avgNovDec = novDec.length > 0 ? novDec.reduce((a, b) => a + b.total, 0) / novDec.length : 0
    const spikePct = avgJanOct > 0 && avgNovDec > 0 ? Math.round(((avgNovDec - avgJanOct) / avgJanOct) * 100) : null
    return { byMonth, avgJanOct, avgNovDec, spikePct }
  }, [filtered])

  const topSuppliers = useMemo(() => {
    const map = new Map<string, { name: string; empenhado: number; pago: number }>()
    for (const p of filtered) {
      const curr = map.get(p.supplier_name) || {
        name: p.supplier_name.length > 20 ? `${p.supplier_name.slice(0, 20)}…` : p.supplier_name,
        empenhado: 0,
        pago: 0,
      }
      curr.empenhado += Number(p.amount_committed || 0)
      curr.pago += Number(p.amount_paid || 0)
      map.set(p.supplier_name, curr)
    }
    return Array.from(map.values())
      .sort((a, b) => b.empenhado - a.empenhado)
      .slice(0, 6)
  }, [filtered])

  function exportCSV() {
    const headers = ['Data', 'Empenho', 'Fornecedor', 'CNPJ', 'Categoria', 'Modalidade', 'Empenhado', 'Pago', 'Descricao']
    const rows = filtered.map((p) => [
      p.commitment_date || '',
      p.commitment_number || '',
      `"${p.supplier_name.replace(/"/g, '""')}"`,
      p.supplier_cnpj || '',
      `"${p.category.replace(/"/g, '""')}"`,
      p.modality,
      String(p.amount_committed),
      String(p.amount_paid),
      `"${p.description.replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sg_transparente_compras.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const visibleItems = filtered.slice(0, visibleCount)

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900">
            Compras e Fornecedores
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Empenhos, empresas contratadas e modalidades (TCE-RS)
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

      {/* Year Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
        <button
          type="button"
          onClick={() => setYear('TODOS')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 ${
            year === 'TODOS' ? 'bg-[#0F2942] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Todos
        </button>
        {years.map((y) => (
          <button
            key={y}
            type="button"
            onClick={() => setYear(String(y))}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 ${
              year === String(y) ? 'bg-[#0F2942] text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {y}
          </button>
        ))}
      </div>

      {/* 2-Column Mobile KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard
          title="Empenhado"
          value={loading ? '—' : formatBRL(kpis.committed)}
          subtitle={`${formatNumber(filtered.length)} empenhos`}
          icon={<ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Pago"
          value={loading ? '—' : formatBRL(kpis.paid)}
          subtitle="Liquidado / pago"
          icon={<Wallet className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
        <StatCard
          title="Fornecedores"
          value={loading ? '—' : formatNumber(kpis.suppliers)}
          subtitle="Empresas distintas"
          icon={<Building className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Dispensas"
          value={loading ? '—' : formatNumber(kpis.dispensaCount)}
          subtitle={loading ? 'Contratações diretas' : `${kpis.dispensaPct}% do valor empenhado`}
          icon={<FileCheck2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
      </div>

      {/* Automated Transparency Radar for Purchases */}
      {!loading && (kpis.dispensaPct >= 20 || concentrationAlerts.length > 0) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 mb-5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-1">
              <p className="font-extrabold">
                Radar Automático de Compras ({year === 'TODOS' ? '2024–2026' : year})
              </p>
              <p className="text-amber-900/90">
                <strong>{kpis.dispensaPct}%</strong> do valor empenhado ({formatBRL(kpis.dispensaTotal)})
                foi contratado via <strong>Dispensa ou Inexigibilidade</strong> (sem licitação).
              </p>
            </div>
          </div>
          {concentrationAlerts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {concentrationAlerts.map((a) => {
                const share = kpis.committed > 0 ? Math.round((a.total / kpis.committed) * 100) : 0
                return (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => setSearch(a.name)}
                    className="text-left rounded-xl bg-white/90 border border-amber-200/80 px-3 py-2 hover:border-amber-400 transition-colors text-xs"
                  >
                    <p className="font-bold text-slate-900 truncate">{a.name}</p>
                    <p className="text-[11px] text-amber-900 mt-0.5">
                      <strong>{formatBRL(a.total)}</strong> ({share}% do total • {a.count}x
                      {a.dispensaCount >= 3 ? ` • ${a.dispensaCount} dispensas` : ''})
                    </p>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Search + Collapsible Mobile Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4 mb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Fornecedor, CNPJ ou rubrica..."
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

        <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 gap-2.5`}>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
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
            value={modality}
            onChange={(e) => setModality(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todas as modalidades</option>
            {Object.entries(MODALITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Top Suppliers Chart */}
      {topSuppliers.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 mb-5">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">Maiores Fornecedores</h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mb-3">Top 6 por valor empenhado</p>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topSuppliers} layout="vertical" margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => formatBRL(Number(v))} />
                <Bar dataKey="empenhado" name="Empenhado" fill="#0F2942" radius={[0, 5, 5, 0]} />
                <Bar dataKey="pago" name="Pago" fill="#10b981" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Efeito Dezembro (Sazonalidade) & Fornecedores Recorrentes (2+ anos) */}
      {!loading && (seasonalityStats.byMonth.some((m) => m.total > 0) || recurrentSuppliers.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Sazonalidade de Compras (“Efeito Dezembro”)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Compara o ritmo de empenhos de Jan–Out contra Nov–Dez
                </p>
              </div>
              {seasonalityStats.spikePct !== null && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold shrink-0 ${
                    seasonalityStats.spikePct > 25
                      ? 'bg-rose-50 text-rose-800 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  Nov–Dez: {seasonalityStats.spikePct > 0 ? `+${seasonalityStats.spikePct}%` : `${seasonalityStats.spikePct}%`}
                </span>
              )}
            </div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={seasonalityStats.byMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `R$${Math.round(Number(v) / 1000)}k`} />
                  <Tooltip formatter={(v) => formatBRL(Number(v))} />
                  <Bar dataKey="total" name="Empenhado" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Fornecedores Recorrentes (2+ anos seguidos)
              </h2>
              <p className="text-[11px] text-slate-500">
                Empresas contratadas em múltiplos exercícios (2024–2026) — toque para filtrar
              </p>
            </div>
            {recurrentSuppliers.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhum fornecedor recorrente em múltiplos anos.</p>
            ) : (
              <div className="space-y-2">
                {recurrentSuppliers.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setSearch(s.name)}
                    className="w-full text-left rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/70 px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-500">
                        Anos: {Array.from(s.years).sort().join(', ')}
                        {s.dispensaCount > 0 ? ` • ${s.dispensaCount} dispensa(s)` : ''}
                      </p>
                    </div>
                    <span className="font-extrabold text-[#0F2942] shrink-0">
                      {formatBRL(s.total)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {visibleItems.map((p) => {
          const mod = MODALITY_LABELS[p.modality] || MODALITY_LABELS.outro
          return (
            <article key={p.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">{p.supplier_name}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {formatDateBR(p.commitment_date)}
                    {p.supplier_cnpj ? ` • ${p.supplier_cnpj}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${mod.color}`}>
                  {mod.label}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-xs font-semibold text-[#0F2942]">{p.ai_category || p.category}</p>
                {p.ai_plain_description && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                    <Sparkles className="h-2.5 w-2.5" /> IA
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-700 line-clamp-2">
                {p.ai_plain_description || p.description}
              </p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <span>
                  Empenhado: <strong className="text-slate-900">{formatBRL(p.amount_committed)}</strong>
                </span>
                <span>
                  Pago: <strong className="text-emerald-700">{formatBRL(p.amount_paid)}</strong>
                </span>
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
                <th className="px-5 py-3 font-semibold">Fornecedor / CNPJ</th>
                <th className="px-4 py-3 font-semibold">Data / Empenho</th>
                <th className="px-4 py-3 font-semibold">Categoria / Objeto</th>
                <th className="px-4 py-3 font-semibold">Modalidade</th>
                <th className="px-4 py-3 font-semibold text-right">Empenhado</th>
                <th className="px-4 py-3 font-semibold text-right">Pago</th>
                <th className="px-4 py-3 font-semibold text-right">Fonte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((p) => {
                const mod = MODALITY_LABELS[p.modality] || MODALITY_LABELS.outro
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-slate-900">{p.supplier_name}</p>
                      {p.supplier_cnpj && (
                        <p className="text-[11px] text-slate-500 font-mono">{p.supplier_cnpj}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                      <p>{formatDateBR(p.commitment_date)}</p>
                      {p.commitment_number && (
                        <p className="text-[11px] text-slate-400">#{p.commitment_number}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 max-w-sm">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-[#0F2942]">{p.ai_category || p.category}</p>
                        {p.ai_plain_description && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                            <Sparkles className="h-2.5 w-2.5" /> IA
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                        {p.ai_plain_description || p.description}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${mod.color}`}>
                        {mod.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold">{formatBRL(p.amount_committed)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-emerald-700">
                      {formatBRL(p.amount_paid)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {p.source_url && (
                        <a
                          href={p.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#0F2942]"
                        >
                          TCE-RS
                          <ExternalLink className="h-3 w-3" />
                        </a>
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
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-[#0F2942] hover:bg-slate-50"
          >
            Mostrar mais ({filtered.length - visibleCount} restantes)
          </button>
        </div>
      )}
    </div>
  )
}
