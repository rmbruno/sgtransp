import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts'
import {
  ShoppingCart,
  FileText,
  Plane,
  RotateCcw,
  ExternalLink,
  ChevronRight,
  ThumbsUp,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type {
  CouncilorPopularityStats,
  CouncilorStats,
  Diaria,
  Proposition,
  PropositionVoteTotal,
  Purchase,
  SyncLog,
} from '../types/database'
import { StatCard } from '../components/StatCard'
import {
  formatBRL,
  formatDateBR,
  formatNumber,
  getInitials,
  getMonthShort,
  PROPOSITION_CATEGORY_LABELS,
} from '../lib/format'

export function DashboardPage() {
  const [year, setYear] = useState<number>(2025)
  const [councilors, setCouncilors] = useState<CouncilorStats[]>([])
  const [diarias, setDiarias] = useState<Diaria[]>([])
  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [popStats, setPopStats] = useState<CouncilorPopularityStats[]>([])
  const [topVotedProps, setTopVotedProps] = useState<PropositionVoteTotal[]>([])
  const [lastSync, setLastSync] = useState<SyncLog | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      setLoading(true)
      const [cRes, dRes, pRes, purRes, sRes, popRes, tvpRes] = await Promise.all([
        supabase.from('v_councilor_stats').select('*').order('diarias_net', { ascending: false }),
        supabase.from('diarias').select('*').eq('year', year),
        supabase.from('propositions').select('*').eq('year', year),
        supabase.from('purchases').select('*').eq('year', year),
        supabase.from('sync_logs').select('*').order('started_at', { ascending: false }).limit(1),
        supabase.from('councilor_popularity_stats').select('*').order('popularity_score', { ascending: false }).limit(10),
        supabase.from('proposition_vote_totals').select('*').order('total_votes', { ascending: false }).limit(3),
      ])

      setCouncilors((cRes.data as CouncilorStats[]) || [])
      setDiarias((dRes.data as Diaria[]) || [])
      setPropositions((pRes.data as Proposition[]) || [])
      setPurchases((purRes.data as Purchase[]) || [])
      setPopStats((popRes.data as CouncilorPopularityStats[]) || [])
      setTopVotedProps((tvpRes.data as PropositionVoteTotal[]) || [])
      setLastSync((sRes.data?.[0] as SyncLog) || null)
      setLoading(false)
    }
    load()
  }, [year])

  const kpis = useMemo(() => {
    const paid = diarias.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0)
    const returned = diarias.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0)
    const net = diarias.reduce((acc, d) => acc + Number(d.amount_net || 0), 0)
    const normative = propositions.filter((p) => p.category === 'normativa').length
    const enacted = propositions.filter((p) => p.is_enacted).length
    const purchasesTotal = purchases.reduce((acc, p) => acc + Number(p.amount_committed || 0), 0)
    return { paid, returned, net, normative, enacted, purchasesTotal }
  }, [diarias, propositions, purchases])

  const monthlyDiariasData = useMemo(() => {
    const byMonth = Array.from({ length: 12 }, (_, idx) => ({
      month: getMonthShort(idx + 1),
      pago: 0,
      devolvido: 0,
    }))
    for (const d of diarias) {
      const slot = byMonth[(d.month || 1) - 1]
      if (slot) {
        slot.pago += Number(d.amount_paid || 0)
        slot.devolvido += Number(d.amount_returned || 0)
      }
    }
    return byMonth
  }, [diarias])

  const propositionsByCategory = useMemo(() => {
    const counts: Record<string, number> = {
      normativa: 0,
      fiscalizacao: 0,
      homenagem: 0,
      expediente: 0,
    }
    for (const p of propositions) {
      counts[p.category] = (counts[p.category] || 0) + 1
    }
    return Object.entries(counts).map(([key, total]) => ({
      categoria: PROPOSITION_CATEGORY_LABELS[key]?.label.split(' ')[0] || key,
      total,
    }))
  }, [propositions])

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      {/* Header + Year Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 sm:mb-7">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900">Painel Geral</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Resumo financeiro e legislativo • São Gabriel (RS)
          </p>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[2026, 2025, 2024].map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => setYear(y)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors shrink-0 ${
                year === y
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Mobile KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard
          title={`Diárias (${year})`}
          value={loading ? '—' : formatBRL(kpis.paid)}
          subtitle={`Líq: ${formatBRL(kpis.net)}`}
          icon={<Plane className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Devolvidas"
          value={loading ? '—' : formatBRL(kpis.returned)}
          subtitle={`${diarias.filter((d) => Number(d.amount_returned) > 0).length} viagens`}
          icon={<RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
        <StatCard
          title="Compras"
          value={loading ? '—' : formatBRL(kpis.purchasesTotal)}
          subtitle={`${formatNumber(purchases.length)} empenhos`}
          icon={<ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Proposições"
          value={loading ? '—' : formatNumber(propositions.length)}
          subtitle={`${formatNumber(kpis.normative)} normativas`}
          icon={<FileText className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 mb-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Diárias por Mês ({year})
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500">Pago vs. devolvido</p>
            </div>
            <Link to="/diarias" className="text-xs font-bold text-[#0F2942] hover:underline">
              Ver todas →
            </Link>
          </div>
          <div className="h-56 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyDiariasData} margin={{ top: 5, right: 5, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(val) => formatBRL(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="pago" name="Pago" fill="#0F2942" radius={[5, 5, 0, 0]} />
                <Bar dataKey="devolvido" name="Devolvido" fill="#10b981" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">Proposições ({year})</h2>
              <p className="text-[11px] sm:text-xs text-slate-500">Por categoria</p>
            </div>
            <Link to="/proposicoes" className="text-xs font-bold text-[#0F2942] hover:underline">
              Abrir →
            </Link>
          </div>
          <div className="h-52 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={propositionsByCategory} layout="vertical" margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                <YAxis dataKey="categoria" type="category" width={85} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total" name="Qtd." fill="#059669" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Councilors Summary: Cards on Mobile, Table on Desktop */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Resumo por Vereador
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500">
              Acumulado da 19ª Legislatura
            </p>
          </div>
          <Link to="/comparar" className="text-xs font-bold text-emerald-700 hover:underline">
            Comparar →
          </Link>
        </div>

        {/* Mobile minimalist card list */}
        <div className="md:hidden divide-y divide-slate-100">
          {councilors.map((c) => (
            <Link
              key={c.id}
              to={`/vereadores/${c.slug}`}
              className="flex items-center justify-between gap-3 px-4 py-3.5 active:bg-slate-50"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F2942]/8 text-xs font-bold text-[#0F2942]">
                  {getInitials(c.parliamentary_name)}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{c.parliamentary_name}</p>
                  <p className="text-[11px] text-slate-500">
                    {c.party}
                    {c.board_role ? ` • ${c.board_role}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <p className="text-xs font-extrabold text-slate-900">{formatBRL(c.diarias_net)}</p>
                  <p className="text-[10px] text-emerald-700 font-medium">
                    {formatNumber(c.normative_propositions)} PLs
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-300" />
              </div>
            </Link>
          ))}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-6 py-3 font-semibold">Vereador</th>
                <th className="px-4 py-3 font-semibold">Partido</th>
                <th className="px-4 py-3 font-semibold text-right">Normativas</th>
                <th className="px-4 py-3 font-semibold text-right">Efetivadas</th>
                <th className="px-4 py-3 font-semibold text-right">Diárias Líq.</th>
                <th className="px-4 py-3 font-semibold text-right">Devolvido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {councilors.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-6 py-3.5 font-semibold text-slate-900">
                    <Link to={`/vereadores/${c.slug}`} className="hover:text-[#0F2942] hover:underline">
                      {c.parliamentary_name}
                    </Link>
                    {c.board_role && (
                      <span className="ml-2 inline-block rounded bg-[#0F2942]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#0F2942]">
                        {c.board_role}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600">{c.party}</td>
                  <td className="px-4 py-3.5 text-right font-medium text-emerald-700">
                    {formatNumber(c.normative_propositions)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-medium">
                    {formatNumber(c.enacted_propositions)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                    {formatBRL(c.diarias_net)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-emerald-700 font-medium">
                    {formatBRL(c.diarias_returned)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Atualizado: {lastSync ? formatDateBR(lastSync.started_at) : 'Base inicial'}
          </span>
          <a
            href="https://www.camarasg.rs.gov.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#0F2942]"
          >
            Portal oficial
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Pulso da Cidade: Projetos Mais Votados + Top Aprovação Popular */}
      <section className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <ThumbsUp className="h-4 w-4 text-emerald-600" />
              Pulso da Cidade — Opinião Popular
            </h2>
            <p className="text-xs text-slate-500">
              Projetos mais votados e vereadores com maior aprovação popular nas enquetes do portal.
            </p>
          </div>
          <Link to="/proposicoes" className="text-xs font-bold text-[#0F2942] hover:underline">
            Opinar em projetos →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Top 3 Projetos Mais Votados */}
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Projetos Mais Votados
            </p>
            {topVotedProps.length > 0 ? (
              topVotedProps.map((tp) => (
                <Link
                  key={tp.proposition_id}
                  to={`/proposicoes/${tp.proposition_id}`}
                  className="block rounded-xl border border-slate-200/80 bg-slate-50/70 hover:border-[#0F2942]/40 p-3 space-y-1 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#0F2942]">
                      {tp.proposition_type} nº {tp.number}/{tp.year}
                    </span>
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold shrink-0">
                      {Number(tp.approval_pct).toFixed(0)}% apoio • {tp.total_votes} votos
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">
                    {tp.ai_plain_summary || tp.summary}
                  </p>
                </Link>
              ))
            ) : (
              <p className="text-xs text-slate-500 rounded-xl bg-slate-50 p-3">
                Nenhum voto registrado ainda. Seja o primeiro a opinar em{' '}
                <Link to="/proposicoes" className="font-bold text-[#0F2942] underline">
                  Projetos de Lei
                </Link>
                !
              </p>
            )}
          </div>

          {/* Top 3 Vereadores Mais Apoiados */}
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Termômetro Popular por Vereador
            </p>
            {popStats.length > 0 ? (
              popStats.slice(0, 3).map((ps) => {
                const c = councilors.find((x) => x.id === ps.councilor_id)
                if (!c) return null
                return (
                  <Link
                    key={ps.councilor_id}
                    to={`/vereadores/${c.slug}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:border-[#0F2942]/40 p-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {c.parliamentary_name}{' '}
                        <span className="font-semibold text-slate-500">({c.party})</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {ps.total_votes} {ps.total_votes === 1 ? 'voto' : 'votos'} em {ps.voted_propositions_count}{' '}
                        {ps.voted_propositions_count === 1 ? 'matéria' : 'matérias'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold text-emerald-700">
                        Nota {Number(ps.popularity_score).toFixed(1)}/10
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500">
                        {Number(ps.approval_pct).toFixed(0)}% apoio
                      </p>
                    </div>
                  </Link>
                )
              })
            ) : (
              <p className="text-xs text-slate-500 rounded-xl bg-slate-50 p-3">
                O ranking popular se forma automaticamente conforme os cidadãos votam nos projetos dos vereadores.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
