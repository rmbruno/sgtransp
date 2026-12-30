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
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  HelpCircle,
  Info,
  Landmark,
  Scale,
  Share2,
  ShieldAlert,
  TrendingDown,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatBRL, formatDateBR } from '../lib/format'
import type { DuodecimoCycle, DuodecimoTrace } from '../types/database'

const FIVE_TRUTHS = [
  {
    num: '1',
    title: 'Não é favor, é obrigação por lei',
    body: 'Desde 2021 (EC 109) e na lei de São Gabriel (Lei 4.600/2026, Art. 20), o dinheiro que sobra na Câmara precisa voltar à Prefeitura no início de janeiro — senão é descontado no ano seguinte.',
  },
  {
    num: '2',
    title: 'O dinheiro volta LIVRE (sem carimbo)',
    body: 'Quando a Presidência da Câmara sugere uma obra ou compra, isso é apenas indicação política. A lei local diz: volta "livre de quaisquer vinculações". Quem decide o destino (no orçamento) é o Prefeito.',
  },
  {
    num: '3',
    title: 'Devolver muito NÃO prova boa gestão',
    body: 'Sobra acima de 15% indica orçamento superestimado — dinheiro que ficou parado na Câmara durante o ano em vez de atender saúde, ruas ou escolas.',
  },
  {
    num: '4',
    title: 'Cuidado com o "Truque dos 70%"',
    body: 'A Constituição limita a folha da Câmara a 70% da receita (Art. 29-A, §1º). Inflar o orçamento e devolver depois faz a folha parecer menor; descontando a sobra, o percentual real sobe.',
  },
  {
    num: '5',
    title: 'Como carimbar o destino de verdade?',
    body: 'O caminho legal para obrigar um destino específico é emenda impositiva, lei específica ou convênio — nunca devolução de sobra.',
  },
]

const TRACE_STEPS = [
  { num: 1, label: 'Duodécimo', sub: 'Repasse até dia 20' },
  { num: 2, label: 'Devolução', sub: 'Caixa Único' },
  { num: 3, label: 'Lei de Crédito', sub: 'Autorização LOA' },
  { num: 4, label: 'Empenho', sub: 'Prefeitura 58300' },
  { num: 5, label: 'Pagamento', sub: 'Fornecedor final' },
]

function stepRank(status: DuodecimoTrace['step_status']): number {
  switch (status) {
    case 'aguardando_lei':
      return 2
    case 'credito_aberto':
      return 3
    case 'empenhado':
    case 'liquidado':
      return 4
    case 'pago':
      return 5
    default:
      return 2
  }
}

export function DuodecimoTab() {
  const [cycles, setCycles] = useState<DuodecimoCycle[]>([])
  const [traces, setTraces] = useState<DuodecimoTrace[]>([])
  const [selectedYear, setSelectedYear] = useState<number>(2025)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [openTruth, setOpenTruth] = useState<string | null>('2')
  const [showLaws, setShowLaws] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase.from('duodecimo_cycles').select('*').order('year', { ascending: false }),
      supabase.from('duodecimo_traces').select('*').order('created_at', { ascending: false }),
    ]).then(([cRes, tRes]) => {
      const list = (cRes.data as DuodecimoCycle[]) || []
      setCycles(list)
      setTraces((tRes.data as DuodecimoTrace[]) || [])
      if (list.length > 0 && !list.some((c) => c.year === 2025)) {
        setSelectedYear(list[0].year)
      }
      setLoading(false)
    })
  }, [])

  const cycle = useMemo(
    () => cycles.find((c) => c.year === selectedYear) || cycles[0] || null,
    [cycles, selectedYear]
  )

  const yearTraces = useMemo(
    () => traces.filter((t) => t.cycle_year === cycle?.year),
    [traces, cycle]
  )

  const metrics = useMemo(() => {
    if (!cycle) return null

    const baseDuodecimo = Number(cycle.duodecimo_transferred || cycle.budget_current || 0)
    const committed = Number(cycle.expense_committed || 0)

    const hasOfficialReturn =
      cycle.return_status === 'oficial_publicado' && cycle.amount_returned_total != null
    const isAwaitingClosing =
      cycle.return_status === 'aguardando_encerramento' && cycle.amount_returned_total == null
    const effectiveReturn = hasOfficialReturn
      ? Number(cycle.amount_returned_total)
      : isAwaitingClosing
        ? null
        : Math.max(0, baseDuodecimo - committed)

    const netDuodecimo =
      effectiveReturn != null ? Math.max(1, baseDuodecimo - effectiveReturn) : baseDuodecimo

    const payrollStrict = Number(cycle.payroll_net_70_base || 0)
    const payrollTotal = Number(cycle.payroll_total_31 || 0)

    const pct70StrictApparent = baseDuodecimo > 0 ? (payrollStrict / baseDuodecimo) * 100 : 0
    const pct70StrictReal = netDuodecimo > 0 ? (payrollStrict / netDuodecimo) * 100 : 0
    const pct70TotalApparent = baseDuodecimo > 0 ? (payrollTotal / baseDuodecimo) * 100 : 0
    const pct70TotalReal = netDuodecimo > 0 ? (payrollTotal / netDuodecimo) * 100 : 0

    const base29a = Number(cycle.art29a_base_revenue || 0)
    const ceiling7 = Number(cycle.art29a_ceiling_7pct || 0)
    const pctOf29a = base29a > 0 ? (committed / base29a) * 100 : 0
    const pctCeilingUsed = ceiling7 > 0 ? (committed / ceiling7) * 100 : 0

    const returnPct =
      effectiveReturn != null && baseDuodecimo > 0 ? (effectiveReturn / baseDuodecimo) * 100 : null

    const invInit = Number(cycle.investments_initial || 0)
    const invRed = Number(cycle.investments_reduced || 0)
    const invRedPct = invInit > 0 ? (invRed / invInit) * 100 : 0

    return {
      baseDuodecimo,
      committed,
      hasOfficialReturn,
      isAwaitingClosing,
      effectiveReturn,
      netDuodecimo,
      payrollStrict,
      payrollTotal,
      pct70StrictApparent,
      pct70StrictReal,
      pct70TotalApparent,
      pct70TotalReal,
      base29a,
      ceiling7,
      pctOf29a,
      pctCeilingUsed,
      returnPct,
      invInit,
      invRed,
      invRedPct,
    }
  }, [cycle])

  const historyChart = useMemo(() => {
    return [...cycles]
      .sort((a, b) => a.year - b.year)
      .map((c) => {
        const ref = Number(c.duodecimo_transferred || c.budget_current || 0)
        const emp = Number(c.expense_committed || 0)
        return {
          ano: String(c.year),
          Teto7pct: Math.round(Number(c.art29a_ceiling_7pct || 0)),
          Orcamento: Math.round(ref),
          Executado: Math.round(emp),
        }
      })
  }, [cycles])

  async function handleShare() {
    if (!cycle || !metrics) return
    const lines = [
      `🏛️ *SG Transparente — Duodécimo (${cycle.year})*`,
      `• Orçamento: *${formatBRL(metrics.baseDuodecimo)}* | Executado: *${formatBRL(metrics.committed)}*`,
      metrics.effectiveReturn != null
        ? `• ${metrics.hasOfficialReturn ? 'Devolvido' : 'Sobra TCE-RS'}: *${formatBRL(metrics.effectiveReturn)}* (${metrics.returnPct?.toFixed(1)}%)`
        : `• Devolução ${cycle.year}: prazo oficial ${formatDateBR(cycle.return_deadline)}`,
      `• Teto 7%: usou *${metrics.pctOf29a.toFixed(2)}%* da base ${cycle.year - 1}`,
      `• Folha (s/ patronal): *${metrics.pct70StrictApparent.toFixed(1)}%* → *${metrics.pct70StrictReal.toFixed(1)}%* real`,
      '',
      `${window.location.origin}/quanto-custa?aba=duodecimo`,
    ]
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">
        Carregando dados oficiais do TCE-RS...
      </div>
    )
  }

  if (!cycle || !metrics) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">
        Nenhum ciclo sincronizado ainda.
      </div>
    )
  }

  const returnAlertLevel =
    metrics.returnPct == null
      ? 'pending'
      : metrics.returnPct >= 15
        ? 'danger'
        : metrics.returnPct >= 10
          ? 'warning'
          : 'ok'

  const maxStepReached =
    yearTraces.length > 0
      ? Math.max(...yearTraces.map((t) => stepRank(t.step_status)))
      : metrics.isAwaitingClosing
        ? 1
        : 2

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Compact Year Pills + Share */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {cycles.map((c) => (
            <button
              key={c.year}
              type="button"
              onClick={() => setSelectedYear(c.year)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 ${
                cycle.year === c.year
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {c.year}
              {c.return_status === 'oficial_publicado' && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              )}
              {c.return_status === 'aguardando_encerramento' && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleShare}
          aria-label="Compartilhar resumo no WhatsApp"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{copied ? 'Copiado!' : 'WhatsApp'}</span>
        </button>
      </div>

      {/* Minimalist Hero Summary */}
      <section className="rounded-2xl sm:rounded-3xl bg-[#0F2942] text-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Landmark className="h-3.5 w-3.5" />
            {cycle.year} • TCE-RS (mês {cycle.tcers_last_month}/12)
          </span>
          {metrics.hasOfficialReturn && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
              <CheckCircle2 className="h-3 w-3" /> Oficial
            </span>
          )}
          {metrics.isAwaitingClosing && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
              <Clock className="h-3 w-3" /> Prazo {formatDateBR(cycle.return_deadline)}
            </span>
          )}
        </div>

        <div>
          <p className="text-[11px] text-slate-300 font-medium">
            {metrics.isAwaitingClosing
              ? 'Devolução oficial ainda não publicada'
              : metrics.hasOfficialReturn
                ? 'Retorno total aos cofres municipais'
                : 'Sobra orçamentária apurada (TCE-RS)'}
          </p>
          <p className="text-2xl sm:text-4xl font-extrabold tracking-tight mt-0.5">
            {metrics.isAwaitingClosing
              ? 'Aguardando fechamento'
              : formatBRL(metrics.effectiveReturn || 0)}
          </p>
          {metrics.hasOfficialReturn && cycle.amount_returned_yearend ? (
            <p className="text-[11px] text-slate-300 mt-1">
              Sendo <strong className="text-white">{formatBRL(cycle.amount_returned_yearend)}</strong> na
              solenidade de {formatDateBR(cycle.return_date)}.
            </p>
          ) : null}
        </div>

        {/* Clean 2-column budget vs executed bar */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">Orçamento Câmara</p>
            <p className="font-extrabold text-white text-sm sm:text-base mt-0.5">
              {formatBRL(metrics.baseDuodecimo)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">Executado (Empenhado)</p>
            <p className="font-extrabold text-emerald-300 text-sm sm:text-base mt-0.5">
              {formatBRL(metrics.committed)}
            </p>
          </div>
        </div>

        {/* Minimalist Legal Rule + Political Suggestion */}
        <div className="rounded-xl bg-white/8 px-3.5 py-2.5 text-[11px] text-slate-200 leading-relaxed space-y-1">
          <p>
            <strong className="text-amber-300">Sem carimbo:</strong> pela Lei 4.600/2026 (Art. 20), o saldo
            volta ao Caixa Único da Prefeitura <strong>“livre de quaisquer vinculações”</strong>.
          </p>
          {cycle.political_suggestion && (
            <p className="text-slate-300">
              <strong className="text-white">Sugestão política:</strong> {cycle.political_suggestion}
            </p>
          )}
        </div>
      </section>

      {/* 4 Indicadores Constitucionais — Minimalist Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        {/* 1. Teste dos 70% */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Limite de Folha • Art. 29-A, §1º
              </p>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Teste Real dos 70%
              </h3>
            </div>
            {metrics.pct70StrictReal > 70 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                <ShieldAlert className="h-3 w-3" /> Acima 70%
              </span>
            ) : metrics.pct70TotalReal > 70 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                <AlertTriangle className="h-3 w-3" /> Atenção
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                <CheckCircle2 className="h-3 w-3" /> OK
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[10px] text-slate-500">Aparente</p>
              <p className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {metrics.pct70StrictApparent.toFixed(1)}%
              </p>
            </div>
            <div
              className={`rounded-xl px-3 py-2.5 ${
                metrics.pct70StrictReal > 70
                  ? 'bg-rose-50'
                  : metrics.pct70TotalReal > 70
                    ? 'bg-amber-50'
                    : 'bg-emerald-50/70'
              }`}
            >
              <p className="text-[10px] text-slate-600">Real (após devolução)</p>
              <p
                className={`text-xl sm:text-2xl font-extrabold ${
                  metrics.pct70StrictReal > 70 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {metrics.pct70StrictReal.toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
              <div
                className={`h-full rounded-full ${
                  metrics.pct70StrictReal > 70 ? 'bg-rose-600' : 'bg-[#0F2942]'
                }`}
                style={{ width: `${Math.min(100, metrics.pct70StrictReal)}%` }}
              />
              <div className="absolute top-0 bottom-0 left-[70%] w-0.5 bg-rose-500" />
            </div>
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Folha s/ patronal: {formatBRL(metrics.payrollStrict)}</span>
              <span>Teto 70%</span>
            </div>
          </div>

          <details className="text-[11px] text-slate-500">
            <summary className="cursor-pointer font-semibold text-slate-600 hover:text-[#0F2942]">
              Com encargos patronais: {metrics.pct70TotalReal.toFixed(1)}% (ver nota)
            </summary>
            <p className="mt-1.5 leading-relaxed">
              Os Tribunais de Contas excluem obrigações patronais ({formatBRL(cycle.payroll_patronal_319013)})
              do teto de 70%. Somando toda a folha ({formatBRL(metrics.payrollTotal)}), o peso real chega a{' '}
              <strong>{metrics.pct70TotalReal.toFixed(1)}%</strong>.
            </p>
          </details>
        </div>

        {/* 2. Teste do Teto dos 7% */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Teto Constitucional • Art. 29-A, I
              </p>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Teste dos 7% da Receita
              </h3>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shrink-0 ${
                metrics.pctOf29a > 7 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {metrics.pctOf29a.toFixed(2)}% / 7%
            </span>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Teto máximo (7% de {cycle.year - 1})</span>
              <span className="font-extrabold text-slate-900">{formatBRL(metrics.ceiling7)}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-500">Executado pela Câmara</span>
              <span className="font-extrabold text-[#0F2942]">{formatBRL(metrics.committed)}</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  metrics.pctOf29a > 7
                    ? 'bg-rose-600'
                    : metrics.pctOf29a > 6.3
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.min(100, (metrics.pctOf29a / 7) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Usou {metrics.pctCeilingUsed.toFixed(1)}% do limite máximo</span>
              <span>Base: {formatBRL(metrics.base29a)}</span>
            </div>
          </div>
        </div>

        {/* 3. Alerta de Superestimativa */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Planejamento Orçamentário
              </p>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Sobra / Orçamento
              </h3>
            </div>
            {returnAlertLevel === 'danger' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                <AlertTriangle className="h-3 w-3" /> Superestimado
              </span>
            )}
            {returnAlertLevel === 'warning' && (
              <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                Atenção (10–15%)
              </span>
            )}
            {returnAlertLevel === 'ok' && (
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                Ajustado (&lt;10%)
              </span>
            )}
            {returnAlertLevel === 'pending' && (
              <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                Em aberto
              </span>
            )}
          </div>

          {metrics.returnPct != null ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  {metrics.returnPct.toFixed(1)}%
                </p>
                <p className="text-xs font-semibold text-slate-600">
                  {formatBRL(metrics.effectiveReturn || 0)}
                </p>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
                <div
                  className={`h-full rounded-full ${
                    returnAlertLevel === 'danger'
                      ? 'bg-rose-600'
                      : returnAlertLevel === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(100, (metrics.returnPct / 25) * 100)}%` }}
                />
                <div className="absolute top-0 bottom-0 left-[60%] w-0.5 bg-rose-400" />
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {returnAlertLevel === 'danger'
                  ? 'Acima de 15% indica orçamento superestimado (dinheiro retido sem uso durante o ano).'
                  : returnAlertLevel === 'warning'
                    ? 'Sobra relevante entre 10% e 15% do orçamento previsto.'
                    : 'Sobra dentro da faixa esperada (abaixo de 10%).'}
              </p>
            </>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 rounded-xl px-3 py-2.5">
              Calculado após o encerramento oficial (prazo {formatDateBR(cycle.return_deadline)}).
            </p>
          )}
        </div>

        {/* 4. Radar Tira de Obra, Joga na Folha */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Remanejamentos (4.4 → 3.1)
              </p>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Obras × Folha
              </h3>
            </div>
            {metrics.invRed > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
                <TrendingDown className="h-3 w-3" /> -{metrics.invRedPct.toFixed(0)}% Obras
              </span>
            )}
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Obras/Equip. previsto</span>
              <span className="font-bold text-slate-800">{formatBRL(metrics.invInit)}</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-rose-700 font-medium">Anulado no ano</span>
              <span className="font-extrabold text-rose-700">{formatBRL(metrics.invRed)}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-indigo-700 font-medium">Suplementado na Folha</span>
              <span className="font-extrabold text-indigo-900">
                {formatBRL(cycle.payroll_supplemented)}
              </span>
            </div>
          </div>

          {cycle.reallocation_notes && (
            <p className="rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] text-amber-950 leading-relaxed">
              {cycle.reallocation_notes}
            </p>
          )}
        </div>
      </section>

      {/* Rastreio Ponta a Ponta — Responsive Stepper */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-600 shrink-0" />
            Rastreio do Dinheiro ({cycle.year})
          </h2>
          <span className="text-[11px] font-bold text-slate-400">Etapa {maxStepReached}/5</span>
        </div>

        {/* Clean compact 5-dot stepper on mobile, labeled cards on desktop */}
        <div className="flex items-center justify-between gap-1 sm:grid sm:grid-cols-5 sm:gap-2">
          {TRACE_STEPS.map((st) => {
            const active = st.num <= maxStepReached
            return (
              <div
                key={st.num}
                className={`flex-1 rounded-xl px-2 py-2 text-center sm:text-left border transition-colors ${
                  active
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                    : 'bg-slate-50 border-slate-200/70 text-slate-400'
                }`}
              >
                <span className="block text-[10px] sm:text-xs font-extrabold leading-tight">
                  {st.num}. {st.label}
                </span>
                <span className="hidden sm:block text-[10px] opacity-80 mt-0.5">{st.sub}</span>
              </div>
            )
          })}
        </div>

        {yearTraces.length > 0 ? (
          <div className="space-y-2.5">
            {yearTraces.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">{t.title}</h3>
                  <div className="flex flex-wrap gap-1">
                    {t.credit_law_number && (
                      <span className="rounded-full bg-[#0F2942] text-white px-2 py-0.5 text-[10px] font-bold">
                        {t.credit_law_number}
                      </span>
                    )}
                    {t.matched_suggestion === true && (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                        Seguiu sugestão
                      </span>
                    )}
                    {t.matched_suggestion === false && (
                      <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                        Outra finalidade
                      </span>
                    )}
                  </div>
                </div>
                {t.destination_summary && (
                  <p className="text-xs text-slate-600 leading-relaxed">{t.destination_summary}</p>
                )}
                {(t.empenho_number || t.supplier_name || t.amount_paid != null) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 pt-1 border-t border-slate-200/60">
                    {t.empenho_number && (
                      <span>
                        Empenho: <strong className="text-slate-900">{t.empenho_number}</strong>
                      </span>
                    )}
                    {t.supplier_name && (
                      <span>
                        Fornecedor: <strong className="text-slate-900">{t.supplier_name}</strong>
                      </span>
                    )}
                    {t.amount_paid != null && (
                      <span>
                        Pago: <strong className="text-emerald-700">{formatBRL(t.amount_paid)}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 flex items-start gap-2">
            <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
            {metrics.isAwaitingClosing
              ? `Aguardando publicação do ofício de devolução de ${cycle.year} (prazo ${formatDateBR(cycle.return_deadline)}).`
              : `Sem crédito adicional específico vinculado para ${cycle.year}; a sobra integrou o Caixa Único da Prefeitura.`}
          </p>
        )}
      </section>

      {/* 5 Verdades (Accordion minimalista) + Leis Locais (colapsável no mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-emerald-600 shrink-0" />
            5 Verdades Sem Juridiquês
          </h2>
          <div className="divide-y divide-slate-100">
            {FIVE_TRUTHS.map((t) => {
              const isOpen = openTruth === t.num
              return (
                <div key={t.num} className="py-2 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => setOpenTruth(isOpen ? null : t.num)}
                    className="w-full flex items-center justify-between gap-2 text-left py-1"
                  >
                    <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F2942] text-[10px] font-extrabold text-white shrink-0">
                        {t.num}
                      </span>
                      {t.title}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pl-7 pt-1 pb-1 text-xs text-slate-600 leading-relaxed">{t.body}</p>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowLaws((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left lg:pointer-events-none"
          >
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#0F2942] shrink-0" />
              Leis Aplicáveis ({cycle.year})
            </h2>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 lg:hidden transition-transform ${
                showLaws ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div className={`${showLaws ? 'block' : 'hidden'} lg:block space-y-2`}>
            {Array.isArray(cycle.legal_references) && cycle.legal_references.length > 0 ? (
              cycle.legal_references.map((ref, i) => (
                <div key={i} className="rounded-xl bg-slate-50 px-3 py-2.5 space-y-0.5">
                  <p className="text-xs font-extrabold text-[#0F2942] flex items-center gap-1.5">
                    <BookOpen className="h-3 w-3 shrink-0" />
                    {ref.norm}
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{ref.summary}</p>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Aplicam-se o <strong>Art. 168, §§1º e 2º</strong> (EC 109/2021) e o{' '}
                <strong>Art. 29-A, I e §1º</strong> da Constituição Federal.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Histórico 2021–2026: Cards limpos no mobile + Tabela no desktop */}
      {historyChart.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Histórico 2021–2026
              </h2>
              <p className="text-[11px] text-slate-500">Toque em um ano para ver os indicadores.</p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-slate-400" /> Teto 7%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#0F2942]" /> Orçado
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Executado
              </span>
            </div>
          </div>

          <div className="h-48 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historyChart} margin={{ top: 5, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="ano" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) => `${(Number(v) / 1_000_000).toFixed(0)}M`}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value || 0))} />
                <Bar dataKey="Teto7pct" name="Teto 7%" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Orcamento" name="Orçamento" fill="#0F2942" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Executado" name="Executado" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Mobile Minimalist List */}
          <div className="sm:hidden divide-y divide-slate-100">
            {cycles.map((c) => {
              const ref = Number(c.duodecimo_transferred || c.budget_current || 0)
              const emp = Number(c.expense_committed || 0)
              const ret =
                c.amount_returned_total != null
                  ? Number(c.amount_returned_total)
                  : c.return_status === 'aguardando_encerramento'
                    ? null
                    : Math.max(0, ref - emp)
              const retPct = ret != null && ref > 0 ? (ret / ref) * 100 : null
              const pct29a = c.art29a_base_revenue > 0 ? (emp / c.art29a_base_revenue) * 100 : 0
              const active = c.year === cycle.year
              return (
                <button
                  key={c.year}
                  type="button"
                  onClick={() => setSelectedYear(c.year)}
                  className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-2 rounded-xl transition-colors ${
                    active ? 'bg-emerald-50/70' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-extrabold text-[#0F2942]">
                      {c.year}{' '}
                      <span className="text-[11px] font-semibold text-slate-500">
                        • {pct29a.toFixed(1)}% da base
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">Exec.: {formatBRL(emp)}</p>
                  </div>
                  <div className="text-right">
                    {ret != null ? (
                      <>
                        <p
                          className={`text-xs font-extrabold ${
                            retPct != null && retPct >= 15 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatBRL(ret)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {retPct?.toFixed(1)}% sobra
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] font-bold text-amber-700">
                        Até {formatDateBR(c.return_deadline)}
                      </p>
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          {/* Desktop Full Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-bold">Ano</th>
                  <th className="py-2 px-3 font-bold">Teto 7%</th>
                  <th className="py-2 px-3 font-bold">Orçamento</th>
                  <th className="py-2 px-3 font-bold">Executado</th>
                  <th className="py-2 px-3 font-bold">Devolvido / Sobra</th>
                  <th className="py-2 px-3 font-bold">% Base 29-A</th>
                  <th className="py-2 pl-3 font-bold">Anulado Obras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cycles.map((c) => {
                  const ref = Number(c.duodecimo_transferred || c.budget_current || 0)
                  const emp = Number(c.expense_committed || 0)
                  const ret =
                    c.amount_returned_total != null
                      ? Number(c.amount_returned_total)
                      : c.return_status === 'aguardando_encerramento'
                        ? null
                        : Math.max(0, ref - emp)
                  const retPct = ret != null && ref > 0 ? (ret / ref) * 100 : null
                  const pct29a = c.art29a_base_revenue > 0 ? (emp / c.art29a_base_revenue) * 100 : 0
                  return (
                    <tr
                      key={c.year}
                      onClick={() => setSelectedYear(c.year)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        c.year === cycle.year ? 'bg-emerald-50/50 font-semibold' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-extrabold text-[#0F2942]">{c.year}</td>
                      <td className="py-2.5 px-3 text-slate-600">{formatBRL(c.art29a_ceiling_7pct)}</td>
                      <td className="py-2.5 px-3 text-slate-800">{formatBRL(ref)}</td>
                      <td className="py-2.5 px-3 text-slate-900">{formatBRL(emp)}</td>
                      <td className="py-2.5 px-3">
                        {ret != null ? (
                          <span
                            className={`font-bold ${
                              retPct != null && retPct >= 15 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatBRL(ret)} ({retPct?.toFixed(1)}%)
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold">
                            Até {formatDateBR(c.return_deadline)}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{pct29a.toFixed(2)}%</td>
                      <td className="py-2.5 pl-3 text-rose-700">{formatBRL(c.investments_reduced)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
