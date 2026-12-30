import { useEffect, useMemo, useState } from 'react'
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
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Gauge,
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
    body: 'Desde 2021 (EC 109/2021) e na própria lei de São Gabriel (Lei 4.600/2026, Art. 20), o dinheiro que sobra na Câmara tem que voltar para a Prefeitura no início de janeiro — senão é descontado automaticamente dos repasses do ano seguinte.',
  },
  {
    num: '2',
    title: 'O dinheiro volta LIVRE (sem carimbo)',
    body: 'Quando um presidente da Câmara anuncia "estou devolvendo para construir tal obra ou comprar tal equipamento", isso é apenas uma sugestão política. A lei local diz literalmente: volta "livre de quaisquer vinculações". Quem decide onde aplicar (dentro do orçamento) é o Prefeito.',
  },
  {
    num: '3',
    title: 'Devolver muito dinheiro NÃO prova boa gestão',
    body: 'Se a Câmara pede muito acima do que precisa e sobra mais de 15% no fim do ano, o sinal é de superestimativa orçamentária — dinheiro que ficou parado na Câmara durante o ano em vez de ir direto para saúde, ruas ou escolas.',
  },
  {
    num: '4',
    title: 'Cuidado com o "Truque dos 70%"',
    body: 'A Constituição proíbe a Câmara de gastar mais de 70% da sua receita com folha de pagamento (Art. 29-A, §1º). Inflar o orçamento e devolver sobra depois faz a folha parecer menor — mas quando descontamos o que voltou, o percentual real sobe!',
  },
  {
    num: '5',
    title: 'Quer carimbar o destino de verdade?',
    body: 'O caminho legal para obrigar o destino de um recurso público é emenda impositiva, lei específica ou convênio — nunca a devolução de sobra de duodécimo.',
  },
]

const TRACE_STEPS = [
  { key: 'duodecimo', label: '1. Duodécimo', sub: 'Repasse até dia 20' },
  { key: 'devolucao', label: '2. Devolução', sub: 'Caixa Único' },
  { key: 'credito_aberto', label: '3. Lei de Crédito', sub: 'Autorização LOA' },
  { key: 'empenhado', label: '4. Empenho', sub: 'Prefeitura 58300' },
  { key: 'pago', label: '5. Pagamento', sub: 'Fornecedor final' },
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
  const [showTruths, setShowTruths] = useState(true)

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

  // Compute the 4 Gold Indicators for the selected year
  const metrics = useMemo(() => {
    if (!cycle) return null

    const baseDuodecimo = Number(cycle.duodecimo_transferred || cycle.budget_current || 0)
    const committed = Number(cycle.expense_committed || 0)

    // Sobra / Devolução: use official published return if present; null if 2026 awaiting closing; else TCE-RS budget surplus
    const hasOfficialReturn = cycle.return_status === 'oficial_publicado' && cycle.amount_returned_total != null
    const isAwaitingClosing = cycle.return_status === 'aguardando_encerramento' && cycle.amount_returned_total == null
    const effectiveReturn = hasOfficialReturn
      ? Number(cycle.amount_returned_total)
      : isAwaitingClosing
        ? null
        : Math.max(0, baseDuodecimo - committed)

    const netDuodecimo =
      effectiveReturn != null ? Math.max(1, baseDuodecimo - effectiveReturn) : baseDuodecimo

    // Indicador 1: Teste dos 70% (Folha ÷ Duodécimo)
    // Estrito (sem encargos patronais 3.1.90.13) e Amplo (3.1.* total)
    const payrollStrict = Number(cycle.payroll_net_70_base || 0)
    const payrollTotal = Number(cycle.payroll_total_31 || 0)

    const pct70StrictApparent = baseDuodecimo > 0 ? (payrollStrict / baseDuodecimo) * 100 : 0
    const pct70StrictReal = netDuodecimo > 0 ? (payrollStrict / netDuodecimo) * 100 : 0
    const pct70TotalApparent = baseDuodecimo > 0 ? (payrollTotal / baseDuodecimo) * 100 : 0
    const pct70TotalReal = netDuodecimo > 0 ? (payrollTotal / netDuodecimo) * 100 : 0

    // Indicador 2: Teste dos 7% (Despesa Total ÷ Receita Tributária + Transf. Ano Anterior)
    const base29a = Number(cycle.art29a_base_revenue || 0)
    const ceiling7 = Number(cycle.art29a_ceiling_7pct || 0)
    const pctOf29a = base29a > 0 ? (committed / base29a) * 100 : 0
    const pctCeilingUsed = ceiling7 > 0 ? (committed / ceiling7) * 100 : 0

    // Indicador 3: % Devolvido / Repassado (Alerta de Superestimativa > 15%)
    const returnPct =
      effectiveReturn != null && baseDuodecimo > 0 ? (effectiveReturn / baseDuodecimo) * 100 : null

    // Indicador 4: Radar Tira de Obra, Joga na Folha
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
        const ret =
          c.amount_returned_total != null
            ? Number(c.amount_returned_total)
            : c.return_status === 'aguardando_encerramento'
              ? 0
              : Math.max(0, ref - emp)
        return {
          ano: String(c.year),
          Teto7pct: Math.round(Number(c.art29a_ceiling_7pct || 0)),
          Orcamento: Math.round(ref),
          Executado: Math.round(emp),
          DevolvidoSobra: Math.round(ret),
        }
      })
  }, [cycles])

  async function handleShare() {
    if (!cycle || !metrics) return
    const lines = [
      `🏛️ *SG Transparente — Duodécimo & Dinheiro Devolvido (${cycle.year})*`,
      `• Orçamento da Câmara: *${formatBRL(metrics.baseDuodecimo)}* | Executado (TCE-RS): *${formatBRL(metrics.committed)}*`,
      metrics.effectiveReturn != null
        ? `• ${metrics.hasOfficialReturn ? 'Retorno Oficial' : 'Sobra Orçamentária'}: *${formatBRL(metrics.effectiveReturn)}* (${metrics.returnPct?.toFixed(1)}%)`
        : `• Devolução ${cycle.year}: aguardando encerramento oficial (prazo ${formatDateBR(cycle.return_deadline)})`,
      `• Teto Constitucional 7% (Art. 29-A): usou *${metrics.pctOf29a.toFixed(2)}%* da base de ${cycle.year - 1}`,
      `• Folha (sem patronal): *${metrics.pct70StrictApparent.toFixed(1)}%* aparente → *${metrics.pct70StrictReal.toFixed(1)}%* após devolução`,
      metrics.invRed > 0
        ? `• Obras/Equipamentos anulados no ano: *${formatBRL(metrics.invRed)}* (${metrics.invRedPct.toFixed(0)}%)`
        : '',
      '',
      `Veja sem juridiquês: ${window.location.origin}/quanto-custa?aba=duodecimo`,
    ].filter(Boolean)
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
        Carregando balancetes oficiais do TCE-RS (Prefeitura 58300 + Câmara 58301)...
      </div>
    )
  }

  if (!cycle || !metrics) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
        Nenhum ciclo de duodécimo sincronizado ainda.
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

  return (
    <div className="space-y-6">
      {/* Year Selector + Share */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {cycles.map((c) => (
            <button
              key={c.year}
              type="button"
              onClick={() => setSelectedYear(c.year)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 ${
                cycle.year === c.year
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              {c.year}
              {c.return_status === 'oficial_publicado' && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Retorno oficial publicado" />
              )}
              {c.return_status === 'aguardando_encerramento' && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Aguardando fechamento" />
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
          {copied ? 'Resumo copiado!' : 'Compartilhar no WhatsApp'}
        </button>
      </div>

      {/* Hero Status Banner */}
      <section className="rounded-3xl bg-[#0F2942] text-white p-5 sm:p-7 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(245,158,11,0.22),_transparent_60%)]" />
        <div className="relative grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
          <div className="lg:col-span-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Landmark className="h-3.5 w-3.5" />
                Exercício {cycle.year} • TCE-RS (mês {cycle.tcers_last_month}/12)
              </span>
              {metrics.hasOfficialReturn && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" /> Valor Oficial Documentado
                </span>
              )}
              {metrics.isAwaitingClosing && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  <Clock className="h-3 w-3" /> Prazo Oficial: {formatDateBR(cycle.return_deadline)}
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight">
              {metrics.isAwaitingClosing
                ? `Fechamento de ${cycle.year} ainda em andamento`
                : metrics.hasOfficialReturn
                  ? `Devolvido aos Cofres: ${formatBRL(metrics.effectiveReturn || 0)}`
                  : `Sobra Orçamentária Apurada: ${formatBRL(metrics.effectiveReturn || 0)}`}
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {metrics.isAwaitingClosing ? (
                <>
                  Nenhum valor oficial de devolução referente a <strong>{cycle.year}</strong> foi publicado ainda.
                  A <strong>OS 0026/2026</strong> fixa <strong>{formatDateBR(cycle.return_deadline)}</strong> como
                  prazo-limite. Até o mês {cycle.tcers_last_month}/{cycle.year}, a Câmara já empenhou{' '}
                  <strong className="text-white">{formatBRL(metrics.committed)}</strong> de{' '}
                  <strong className="text-white">{formatBRL(metrics.baseDuodecimo)}</strong> previstos.
                </>
              ) : metrics.hasOfficialReturn ? (
                <>
                  Retorno total documentado de <strong className="text-white">{formatBRL(cycle.amount_returned_total || 0)}</strong>
                  {cycle.amount_returned_yearend ? (
                    <> (sendo <strong className="text-white">{formatBRL(cycle.amount_returned_yearend)}</strong> anunciados na solenidade de {formatDateBR(cycle.return_date)})</>
                  ) : null}
                  . Execução no TCE-RS: <strong className="text-white">{formatBRL(metrics.committed)}</strong> de{' '}
                  <strong className="text-white">{formatBRL(metrics.baseDuodecimo)}</strong>.
                </>
              ) : (
                <>
                  Diferença apurada diretamente no Balancete da Despesa do TCE-RS (Órgão 58301):
                  Dotação <strong className="text-white">{formatBRL(metrics.baseDuodecimo)}</strong> menos Empenhado{' '}
                  <strong className="text-white">{formatBRL(metrics.committed)}</strong>.
                </>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Regra de Ouro (Lei 4.600/2026, Art. 20)
            </p>
            <p className="text-sm font-bold text-white leading-snug">
              Todo valor devolvido entra no Caixa Único da Prefeitura{' '}
              <span className="text-amber-300">“livre de quaisquer vinculações”</span>.
            </p>
            {cycle.political_suggestion && (
              <div className="rounded-xl bg-black/25 border border-white/10 p-2.5 text-[11px] text-slate-200">
                <span className="font-bold text-amber-300 block">Sugestão política da Câmara (sem carimbo):</span>
                {cycle.political_suggestion}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 Indicadores de Ouro */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Gauge className="h-5 w-5 text-[#0F2942]" />
            Os 4 Indicadores Constitucionais ({cycle.year})
          </h2>
          <p className="text-xs text-slate-500">
            Calculados automaticamente a partir dos balancetes oficiais do TCE-RS (Prefeitura 58300 + Câmara 58301).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Indicador 1: Teste Real dos 70% */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Indicador 1 • Art. 29-A, §1º da Constituição
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Teste Real dos 70% (Folha ÷ Duodécimo Líquido)
                </h3>
              </div>
              {metrics.pct70StrictReal > 70 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <ShieldAlert className="h-3.5 w-3.5" /> Acima de 70%
                </span>
              ) : metrics.pct70TotalReal > 70 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5" /> Atenção c/ Encargos
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Dentro do Limite
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Aparente (s/ descontar sobra)</p>
                <p className="text-2xl font-extrabold text-slate-900 mt-0.5">
                  {metrics.pct70StrictApparent.toFixed(1)}%
                </p>
                <p className="text-[10px] text-slate-500 mt-1">
                  Com encargos patronais: <strong>{metrics.pct70TotalApparent.toFixed(1)}%</strong>
                </p>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  metrics.pct70StrictReal > 70
                    ? 'bg-rose-50 border-rose-200'
                    : metrics.pct70TotalReal > 70
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50/70 border-emerald-200'
                }`}
              >
                <p className="text-[11px] font-semibold text-slate-700">
                  Real (descontando devolução)
                </p>
                <p
                  className={`text-2xl font-extrabold mt-0.5 ${
                    metrics.pct70StrictReal > 70 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {metrics.pct70StrictReal.toFixed(1)}%
                </p>
                <p className="text-[10px] text-slate-600 mt-1">
                  Com encargos patronais: <strong>{metrics.pct70TotalReal.toFixed(1)}%</strong>
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                <span>Folha s/ patronal: {formatBRL(metrics.payrollStrict)}</span>
                <span>Teto: 70,0%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden relative">
                <div
                  className={`h-full rounded-full ${
                    metrics.pct70StrictReal > 70 ? 'bg-rose-600' : 'bg-[#0F2942]'
                  }`}
                  style={{ width: `${Math.min(100, metrics.pct70StrictReal)}%` }}
                />
                <div className="absolute top-0 bottom-0 left-[70%] w-0.5 bg-rose-500" title="Limite constitucional de 70%" />
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              <strong>Transparência técnica:</strong> pela jurisprudência dos Tribunais de Contas, o cálculo legal
              dos 70% exclui obrigações patronais (INSS/RPPS {formatBRL(cycle.payroll_patronal_319013)}). Exibimos os
              dois números para que o cidadão veja tanto a folha estrita quanto o peso total de pessoal ({formatBRL(metrics.payrollTotal)}).
            </p>
          </div>

          {/* Indicador 2: Teste do Teto dos 7% */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Indicador 2 • Art. 29-A, I CF (Municípios até 100 mil hab.)
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Teste do Teto Constitucional dos 7%
                </h3>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                  metrics.pctOf29a > 7
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {metrics.pctOf29a.toFixed(2)}% de 7,00%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <p className="text-[11px] text-slate-500">Teto Máximo Permitido (7%)</p>
                <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                  {formatBRL(metrics.ceiling7)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  7% sobre base {cycle.year - 1} ({formatBRL(metrics.base29a)})
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <p className="text-[11px] text-slate-500">Despesa Empenhada (Câmara)</p>
                <p className="text-lg font-extrabold text-[#0F2942] mt-0.5">
                  {formatBRL(metrics.committed)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Usou <strong>{metrics.pctCeilingUsed.toFixed(1)}%</strong> do teto máximo
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                <span>Consumo do Teto Constitucional</span>
                <span>{metrics.pctOf29a.toFixed(2)}% / 7,00%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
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
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Base {cycle.year - 1} (TCE-RS Prefeitura 58300): Impostos/Taxas{' '}
              <strong>{formatBRL(cycle.prior_year_tax_revenue)}</strong> + União (FPM/ITR){' '}
              <strong>{formatBRL(cycle.prior_year_union_transfers)}</strong> + Estado (ICMS/IPVA/IPI){' '}
              <strong>{formatBRL(cycle.prior_year_state_transfers)}</strong>.
            </p>
          </div>

          {/* Indicador 3: Alerta de Superestimativa Orçamentária */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  Indicador 3 • Lei 4.320/64 & LRF (OI-MPC/SP 02.25)
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Alerta de Superestimativa (% Devolvido / Orçamento)
                </h3>
              </div>
              {returnAlertLevel === 'danger' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5" /> Acima de 15%
                </span>
              )}
              {returnAlertLevel === 'warning' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5" /> Atenção (10–15%)
                </span>
              )}
              {returnAlertLevel === 'ok' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Ajustado (&lt;10%)
                </span>
              )}
              {returnAlertLevel === 'pending' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <Clock className="h-3.5 w-3.5" /> Em andamento
                </span>
              )}
            </div>

            {metrics.returnPct != null ? (
              <>
                <div className="flex items-baseline gap-3">
                  <p className="text-3xl font-extrabold text-slate-900">{metrics.returnPct.toFixed(1)}%</p>
                  <p className="text-xs text-slate-600">
                    ({formatBRL(metrics.effectiveReturn || 0)} de {formatBRL(metrics.baseDuodecimo)})
                  </p>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden relative">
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
                  <div className="absolute top-0 bottom-0 left-[60%] w-0.5 bg-rose-400" title="Faixa de alerta: 15%" />
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {returnAlertLevel === 'danger'
                    ? 'Alerta automático: sobra superior a 15% indica possível superestimativa orçamentária — dinheiro retido durante o ano em vez de ficar disponível à Prefeitura.'
                    : returnAlertLevel === 'warning'
                      ? 'Sobra relevante entre 10% e 15% do orçamento. Vale acompanhar se o orçamento do ano seguinte foi reajustado para baixo.'
                      : 'Sobra abaixo de 10% do orçamento: planejamento orçamentário dentro da faixa esperada.'}
                </p>
              </>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                O percentual de devolução de <strong>{cycle.year}</strong> será calculado assim que o ofício/balanço de
                encerramento for publicado (prazo legal: <strong>{formatDateBR(cycle.return_deadline)}</strong>).
              </div>
            )}
          </div>

          {/* Indicador 4: Radar Tira de Obra, Joga na Folha */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Indicador 4 • Balancete da Despesa (4.4.* → 3.1.*)
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Radar “Tira de Obra, Joga na Folha”
                </h3>
              </div>
              {metrics.invRed > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                  <TrendingDown className="h-3.5 w-3.5" /> -{metrics.invRedPct.toFixed(0)}% em Obras
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
                <p className="text-[10px] font-semibold text-slate-500">Obras/Equip. Inicial</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">{formatBRL(metrics.invInit)}</p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-2.5">
                <p className="text-[10px] font-semibold text-rose-700">Anulado no Ano</p>
                <p className="text-sm font-extrabold text-rose-800 mt-0.5">{formatBRL(metrics.invRed)}</p>
              </div>
              <div className="rounded-xl bg-indigo-50 border border-indigo-200/80 p-2.5">
                <p className="text-[10px] font-semibold text-indigo-700">Suplementado Folha</p>
                <p className="text-sm font-extrabold text-indigo-900 mt-0.5">
                  {formatBRL(cycle.payroll_supplemented)}
                </p>
              </div>
            </div>

            {cycle.reallocation_notes ? (
              <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 text-xs text-amber-950 leading-relaxed">
                <strong>Registro oficial:</strong> {cycle.reallocation_notes}
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Em {cycle.year}, das dotações previstas para Investimentos/Obras/Equipamentos ({formatBRL(metrics.invInit)}),
                foram anulados <strong>{formatBRL(metrics.invRed)}</strong> ({metrics.invRedPct.toFixed(0)}%) e empenhados{' '}
                <strong>{formatBRL(cycle.investments_committed)}</strong>.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Rastreio Ponta a Ponta ("Siga o Dinheiro Devolvido") */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-600" />
            Siga o Dinheiro Devolvido ({cycle.year}) — Ponta a Ponta
          </h2>
          <p className="text-xs text-slate-500">
            Caminho oficial desde o repasse mensal do duodécimo até o pagamento final na Prefeitura (Órgão 58300).
          </p>
        </div>

        {/* 5-step pipeline visual */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {TRACE_STEPS.map((st, idx) => {
            const maxReached =
              yearTraces.length > 0
                ? Math.max(...yearTraces.map((t) => stepRank(t.step_status)))
                : metrics.isAwaitingClosing
                  ? 1
                  : 2
            const active = idx + 1 <= maxReached
            return (
              <div
                key={st.key}
                className={`rounded-xl border p-3 flex flex-col justify-between ${
                  active
                    ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold">{st.label}</span>
                  {idx < TRACE_STEPS.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 hidden sm:inline shrink-0 opacity-60" />
                  )}
                </div>
                <span className="text-[10px] font-medium mt-1">{st.sub}</span>
              </div>
            )
          })}
        </div>

        {/* Trace Cards */}
        {yearTraces.length > 0 ? (
          <div className="space-y-3">
            {yearTraces.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900">{t.title}</h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {t.credit_law_number && (
                      <span className="rounded-full bg-[#0F2942] text-white px-2.5 py-0.5 text-[10px] font-bold">
                        {t.credit_law_number}
                      </span>
                    )}
                    {t.matched_suggestion === true && (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-bold">
                        Seguiu a sugestão da Câmara
                      </span>
                    )}
                    {t.matched_suggestion === false && (
                      <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                        Prefeitura aplicou em outra finalidade
                      </span>
                    )}
                    <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700 uppercase">
                      {t.step_status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
                {t.destination_summary && (
                  <p className="text-xs text-slate-600 leading-relaxed">{t.destination_summary}</p>
                )}
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 pt-1">
                  {t.credit_amount != null && (
                    <span>
                      Crédito / Valor: <strong className="text-slate-900">{formatBRL(t.credit_amount)}</strong>
                    </span>
                  )}
                  {t.empenho_number && (
                    <span>
                      Empenho Prefeitura: <strong className="text-slate-900">{t.empenho_number}</strong>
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
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 flex items-start gap-2.5 text-xs text-slate-600">
            <Info className="h-4 w-4 text-[#0F2942] shrink-0 mt-0.5" />
            <span>
              {metrics.isAwaitingClosing
                ? `Assim que a Câmara publicar o ofício de devolução de ${cycle.year} (prazo ${formatDateBR(cycle.return_deadline)}) e a Prefeitura abrir eventual crédito adicional, o rastreio completo até o fornecedor aparecerá aqui.`
                : `Nenhum vínculo específico de Lei de Crédito Adicional na Prefeitura cadastrado para ${cycle.year}. O saldo devolvido compôs o Caixa Único do Tesouro Municipal.`}
            </span>
          </div>
        )}
      </section>

      {/* 5 Verdades Sem Juridiquês + Leis Locais de São Gabriel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
          <button
            type="button"
            onClick={() => setShowTruths((v) => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-emerald-600" />
                5 Verdades Sobre o Dinheiro Devolvido (Sem Juridiquês)
              </h2>
              <p className="text-xs text-slate-500">
                O que todo cidadão de São Gabriel precisa saber — e quase nunca é explicado.
              </p>
            </div>
            <span className="text-xs font-bold text-[#0F2942]">{showTruths ? 'Ocultar' : 'Mostrar'}</span>
          </button>

          {showTruths && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FIVE_TRUTHS.map((t) => (
                <div
                  key={t.num}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F2942] text-[11px] font-extrabold text-white shrink-0">
                      {t.num}
                    </span>
                    <h3 className="text-xs font-extrabold text-slate-900">{t.title}</h3>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{t.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="h-5 w-5 text-[#0F2942]" />
            Base Legal em São Gabriel ({cycle.year})
          </h2>
          {Array.isArray(cycle.legal_references) && cycle.legal_references.length > 0 ? (
            <div className="space-y-2.5">
              {cycle.legal_references.map((ref, i) => (
                <div key={i} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                  <p className="text-xs font-extrabold text-[#0F2942] flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                    {ref.norm}
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{ref.summary}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-600 space-y-1.5">
              <p className="font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> Regras Constitucionais Aplicáveis
              </p>
              <p>
                • <strong>Art. 168, §§1º e 2º CF (EC 109/2021):</strong> devolução obrigatória do saldo de duodécimo ao caixa único.
              </p>
              <p>
                • <strong>Art. 29-A, I e §1º CF:</strong> teto total de 7% da receita anterior e teto de 70% para folha.
              </p>
            </div>
          )}
          {cycle.notes && (
            <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2 leading-relaxed">
              {cycle.notes}
            </p>
          )}
        </section>
      </div>

      {/* Histórico 2021–2026 (Gráfico + Tabela) */}
      {historyChart.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Série Histórica do Duodécimo (2021–2026)
            </h2>
            <p className="text-xs text-slate-500">
              Comparativo entre o Teto Constitucional de 7%, o Orçamento da Câmara e o Valor Efetivamente Executado (TCE-RS).
            </p>
          </div>

          <div className="h-64 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historyChart} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="ano" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `R$${(Number(v) / 1_000_000).toFixed(1)}M`}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value || 0))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Teto7pct" name="Teto Constitucional (7%)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Orcamento" name="Orçamento Câmara" fill="#0F2942" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Executado" name="Executado (Empenhado)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-bold">Ano</th>
                  <th className="py-2 px-3 font-bold">Teto 7% (CF)</th>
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
                          <span className="text-amber-700 font-semibold">Até {formatDateBR(c.return_deadline)}</span>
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
