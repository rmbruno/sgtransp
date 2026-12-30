import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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
  Coins,
  Users,
  Clock,
  FileText,
  ShoppingCart,
  Plane,
  Banknote,
  Building2,
  Share2,
  Check,
  Info,
  CalendarCheck,
  TrendingUp,
  Landmark,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { StatCard } from '../components/StatCard'
import { DuodecimoTab } from '../components/DuodecimoTab'
import { formatBRL, formatNumber, MONTHS_PT } from '../lib/format'

// IBGE Censo 2022 - São Gabriel (RS)
const SG_POPULATION = 58487
const SG_HOUSEHOLDS_EST = 21800
const MIN_WAGE_BRL = 1518
const BASIC_BASKET_BRL = 750

interface PayrollRow {
  year: number
  month: number
  employment_type: string
  gross_salary: number
}

interface PurchaseRow {
  year: number
  month: number
  modality: string
  amount_committed: number
  amount_paid: number
}

interface DiariaRow {
  year: number
  month: number
  amount_paid: number
  amount_returned: number
  amount_net: number
}

interface PropRow {
  year: number
  category: string
}

interface SessionRow {
  session_date: string
}

export function CostPerCitizenPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('aba') === 'duodecimo' ? 'duodecimo' : 'custo'
  const setActiveTab = (next: 'custo' | 'duodecimo') => {
    if (next === 'duodecimo') {
      setSearchParams({ aba: 'duodecimo' }, { replace: true })
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  const [payroll, setPayroll] = useState<PayrollRow[]>([])
  const [purchases, setPurchases] = useState<PurchaseRow[]>([])
  const [diarias, setDiarias] = useState<DiariaRow[]>([])
  const [propsData, setPropsData] = useState<PropRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [year, setYear] = useState<'2026' | '2025' | '2024' | '2023' | '2022' | '2021' | 'LEG19' | 'LEG18' | 'TODOS'>('2026')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('payroll_records').select('year, month, employment_type, gross_salary').limit(4000),
      supabase.from('purchases').select('year, month, modality, amount_committed, amount_paid').limit(3000),
      supabase.from('diarias').select('year, month, amount_paid, amount_returned, amount_net').limit(2000),
      supabase.from('propositions').select('year, category').limit(5000),
      supabase.from('sessions').select('session_date').limit(1500),
    ]).then(([payRes, purRes, dRes, pRes, sRes]) => {
      setPayroll((payRes.data as PayrollRow[]) || [])
      setPurchases((purRes.data as PurchaseRow[]) || [])
      setDiarias((dRes.data as DiariaRow[]) || [])
      setPropsData((pRes.data as PropRow[]) || [])
      setSessions((sRes.data as SessionRow[]) || [])
      setLoading(false)
    })
  }, [])

  const yearNum = /^\d{4}$/.test(year) ? Number(year) : null
  const inPeriodYear = (y: number) => {
    if (yearNum) return y === yearNum
    if (year === 'LEG19') return y >= 2025
    if (year === 'LEG18') return y >= 2021 && y <= 2024
    return true
  }
  const periodLabel =
    year === 'TODOS'
      ? '2021–2026'
      : year === 'LEG19'
        ? '19ª Leg. (2025–2026)'
        : year === 'LEG18'
          ? '18ª Leg. (2021–2024)'
          : year

  const summary = useMemo(() => {
    const paySlice = payroll.filter((r) => inPeriodYear(r.year))
    const purSlice = purchases.filter((r) => inPeriodYear(r.year))
    const dSlice = diarias.filter((r) => inPeriodYear(r.year))
    const pSlice = propsData.filter((r) => inPeriodYear(r.year))
    const sSlice = sessions.filter((s) => inPeriodYear(Number(String(s.session_date || '').slice(0, 4))))

    const vereadores = paySlice
      .filter((r) => r.employment_type === 'vereador')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const comissionados = paySlice
      .filter((r) => r.employment_type === 'comissionado')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const efetivos = paySlice
      .filter((r) => r.employment_type === 'efetivo' || r.employment_type === 'estagiario')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const folhaTotal = vereadores + comissionados + efetivos

    const comprasTotal = purSlice.reduce(
      (a, b) => a + Number(b.amount_paid || b.amount_committed || 0),
      0
    )
    const diariasNet = dSlice.reduce((a, b) => a + Number(b.amount_net || 0), 0)
    const diariasReturned = dSlice.reduce((a, b) => a + Number(b.amount_returned || 0), 0)

    const grandTotal = folhaTotal + comprasTotal + diariasNet

    // Distinct months with payroll data in the slice
    const distinctMonths = new Set(paySlice.map((r) => `${r.year}-${r.month}`)).size || 1
    const monthlyAvg = grandTotal / distinctMonths
    const dailyAvg = grandTotal / (distinctMonths * 30)
    const hourlyAvg = dailyAvg / 24

    const perCitizen = grandTotal / SG_POPULATION
    const perCitizenMonthly = monthlyAvg / SG_POPULATION
    const perHousehold = grandTotal / SG_HOUSEHOLDS_EST

    const normativeBills = pSlice.filter((p) => p.category === 'normativa').length
    const costPerBill = normativeBills > 0 ? grandTotal / normativeBills : null
    const sessionsCount = sSlice.length
    const costPerSession = sessionsCount > 0 ? grandTotal / sessionsCount : null

    const slices = [
      {
        label: 'Servidores Efetivos & Encargos',
        value: efetivos,
        perCitizen: efetivos / SG_POPULATION,
        color: 'bg-emerald-600',
        dot: 'bg-emerald-600',
        to: '/folha',
      },
      {
        label: 'Cargos em Comissão (Assessores / CC)',
        value: comissionados,
        perCitizen: comissionados / SG_POPULATION,
        color: 'bg-amber-500',
        dot: 'bg-amber-500',
        to: '/estrutura',
      },
      {
        label: 'Subsídios dos Vereadores',
        value: vereadores,
        perCitizen: vereadores / SG_POPULATION,
        color: 'bg-[#0F2942]',
        dot: 'bg-[#0F2942]',
        to: '/vereadores',
      },
      {
        label: 'Compras, Contratos e Serviços',
        value: comprasTotal,
        perCitizen: comprasTotal / SG_POPULATION,
        color: 'bg-sky-500',
        dot: 'bg-sky-500',
        to: '/compras',
      },
      {
        label: 'Diárias e Viagens (Líquido)',
        value: diariasNet,
        perCitizen: diariasNet / SG_POPULATION,
        color: 'bg-indigo-500',
        dot: 'bg-indigo-500',
        to: '/diarias',
      },
    ].sort((a, b) => b.value - a.value)

    return {
      vereadores,
      comissionados,
      efetivos,
      folhaTotal,
      comprasTotal,
      diariasNet,
      diariasReturned,
      grandTotal,
      distinctMonths,
      monthlyAvg,
      dailyAvg,
      hourlyAvg,
      perCitizen,
      perCitizenMonthly,
      perHousehold,
      normativeBills,
      costPerBill,
      sessionsCount,
      costPerSession,
      slices,
    }
  }, [payroll, purchases, diarias, propsData, sessions, yearNum])

  const monthlyChart = useMemo(() => {
    const targetYear = yearNum || 2026
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1
      const folha = payroll
        .filter((r) => r.year === targetYear && r.month === m)
        .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
      const compras = purchases
        .filter((r) => r.year === targetYear && r.month === m)
        .reduce((a, b) => a + Number(b.amount_paid || b.amount_committed || 0), 0)
      const di = diarias
        .filter((r) => r.year === targetYear && r.month === m)
        .reduce((a, b) => a + Number(b.amount_net || 0), 0)
      return {
        mes: MONTHS_PT[idx]?.short || `M${m}`,
        Folha: Math.round(folha),
        Compras: Math.round(compras),
        Diarias: Math.round(di),
      }
    }).filter((row) => row.Folha + row.Compras + row.Diarias > 0)
  }, [payroll, purchases, diarias, yearNum])

  const annualComparison = useMemo(() => {
    return [2021, 2022, 2023, 2024, 2025, 2026].map((y) => {
      const f = payroll.filter((r) => r.year === y).reduce((a, b) => a + Number(b.gross_salary || 0), 0)
      const c = purchases
        .filter((r) => r.year === y)
        .reduce((a, b) => a + Number(b.amount_paid || b.amount_committed || 0), 0)
      const d = diarias.filter((r) => r.year === y).reduce((a, b) => a + Number(b.amount_net || 0), 0)
      const total = f + c + d
      const months = new Set(payroll.filter((r) => r.year === y).map((r) => r.month)).size || 1
      return {
        year: y,
        total,
        perCitizen: total / SG_POPULATION,
        monthlyAvg: total / months,
        months,
      }
    })
  }, [payroll, purchases, diarias])

  async function handleShareWhatsApp() {
    const label = periodLabel
    const lines = [
      `💰 *SG Transparente — Quanto Custa a Câmara de São Gabriel (${label})*`,
      `• Gasto total apurado: *${formatBRL(summary.grandTotal)}*`,
      `• Custo por morador (IBGE 58.487 hab.): *${formatBRL(summary.perCitizen)}* (${formatBRL(summary.perCitizenMonthly)}/mês)`,
      `• Média por dia: *${formatBRL(summary.dailyAvg)}* | Por hora: *${formatBRL(summary.hourlyAvg)}*`,
      summary.costPerBill ? `• Custo médio por Projeto de Lei: *${formatBRL(summary.costPerBill)}*` : '',
      `• Folha de Pessoal: ${formatBRL(summary.folhaTotal)} | Compras: ${formatBRL(summary.comprasTotal)} | Diárias: ${formatBRL(summary.diariasNet)}`,
      '',
      `Confira os dados oficiais (TCE-RS + Pronim-TB): ${window.location.href}`,
    ].filter(Boolean)
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <Coins className="h-3.5 w-3.5" />
            Seu Dinheiro na Câmara • Base IBGE ({formatNumber(SG_POPULATION)} hab.)
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            {activeTab === 'duodecimo'
              ? 'Para Onde Foi o Dinheiro Devolvido?'
              : 'Quanto Custa a Câmara de São Gabriel?'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {activeTab === 'duodecimo'
              ? 'Duodécimo, devoluções de sobra, testes constitucionais (7% e 70%) e rastreio ponta a ponta sem juridiquês.'
              : 'Todos os gastos públicos consolidados (folha, assessores, contratos e diárias) divididos por cada morador.'}
          </p>
        </div>

        {activeTab === 'custo' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['2026', '2025', '2024', '2023', '2022', '2021', 'LEG19', 'LEG18', 'TODOS'] as const).map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setYear(y)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                    year === y
                      ? 'bg-[#0F2942] text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {y === 'TODOS'
                    ? '2021–2026'
                    : y === 'LEG19'
                      ? '19ª Leg.'
                      : y === 'LEG18'
                        ? '18ª Leg.'
                        : y}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
              {copied ? 'Copiado!' : 'WhatsApp'}
            </button>
          </div>
        )}
      </div>

      {/* Primary Sub-Navigation Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 rounded-2xl bg-slate-100/90 p-1 border border-slate-200/80">
        <button
          type="button"
          onClick={() => setActiveTab('custo')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
            activeTab === 'custo'
              ? 'bg-[#0F2942] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Coins className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <span className="sm:hidden">Quanto Custa</span>
          <span className="hidden sm:inline">Quanto Custa por Morador</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('duodecimo')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
            activeTab === 'duodecimo'
              ? 'bg-[#0F2942] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Landmark className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <span className="sm:hidden">Duodécimo</span>
          <span className="hidden sm:inline">Duodécimo & Dinheiro Devolvido</span>
        </button>
      </div>

      {activeTab === 'duodecimo' ? (
        <DuodecimoTab />
      ) : (
        <>

      {/* Hero Citizen Cost Banner */}
      <section className="rounded-3xl bg-[#0F2942] text-white p-5 sm:p-7 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.22),_transparent_60%)]" />
        <div className="relative grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
          <div className="lg:col-span-2 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Custo Total Consolidado ({periodLabel} • {summary.distinctMonths}{' '}
              {summary.distinctMonths === 1 ? 'mês' : 'meses'} apurados)
            </p>
            <p className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              {loading ? '—' : formatBRL(summary.grandTotal)}
            </p>
            <p className="text-xs sm:text-sm text-slate-300">
              Média de <strong className="text-white">{formatBRL(summary.monthlyAvg)}/mês</strong> •{' '}
              <strong className="text-white">{formatBRL(summary.dailyAvg)}/dia</strong> •{' '}
              <strong className="text-white">{formatBRL(summary.hourlyAvg)}/hora</strong> (incluindo
              fins de semana e recesso).
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 sm:p-5 space-y-1">
            <p className="text-xs font-semibold text-emerald-300">Custo por Morador de São Gabriel</p>
            <p className="text-2xl sm:text-4xl font-extrabold text-white">
              {loading ? '—' : formatBRL(summary.perCitizen)}
            </p>
            <p className="text-[11px] text-slate-300">
              Equivale a <strong>{formatBRL(summary.perCitizenMonthly)}/mês por pessoa</strong> ou{' '}
              <strong>{formatBRL(summary.perHousehold)} por domicílio</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* 4 Key Efficiency KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Custo por Dia"
          value={loading ? '—' : formatBRL(summary.dailyAvg)}
          subtitle={`${formatBRL(summary.hourlyAvg)} por hora`}
          icon={<Clock className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Custo / Projeto de Lei"
          value={loading ? '—' : summary.costPerBill ? formatBRL(summary.costPerBill) : '—'}
          subtitle={`${formatNumber(summary.normativeBills)} projetos normativos`}
          icon={<FileText className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
        <StatCard
          title="Custo / Sessão"
          value={loading ? '—' : summary.costPerSession ? formatBRL(summary.costPerSession) : '—'}
          subtitle={`${formatNumber(summary.sessionsCount)} sessões no período`}
          icon={<CalendarCheck className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Economia em Diárias"
          value={loading ? '—' : formatBRL(summary.diariasReturned)}
          subtitle="Valores devolvidos / anulados"
          icon={<Plane className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
      </div>

      {/* Where Every R$ 100 Goes + Per Citizen Breakdown */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Para Onde Vai Cada R$ 100 da Câmara
            </h2>
            <p className="text-xs text-slate-500">
              Distribuição exata entre folha, assessores, vereadores, contratos e diárias — com o
              custo individual de cada fatia por morador.
            </p>
          </div>
        </div>

        {/* Stacked Progress Bar */}
        {summary.grandTotal > 0 && (
          <div className="h-4 w-full rounded-full overflow-hidden flex bg-slate-100">
            {summary.slices.map((s) => (
              <div
                key={s.label}
                style={{ width: `${(s.value / summary.grandTotal) * 100}%` }}
                className={`${s.color} h-full`}
                title={`${s.label}: ${formatBRL(s.value)}`}
              />
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {summary.slices.map((s) => {
            const pct = summary.grandTotal > 0 ? ((s.value / summary.grandTotal) * 100).toFixed(1) : '0'
            return (
              <Link
                key={s.label}
                to={s.to}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 hover:border-[#0F2942]/40 p-3.5 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 truncate">
                    <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${s.dot}`} />
                    {s.label}
                  </span>
                  <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold text-[#0F2942] shrink-0">
                    {pct}%
                  </span>
                </div>
                <p className="text-base font-extrabold text-slate-900">{formatBRL(s.value)}</p>
                <p className="text-[11px] text-emerald-700 font-semibold">
                  {formatBRL(s.perCitizen)} por morador • R$ {pct} de cada R$ 100
                </p>
              </Link>
            )
          })}
        </div>
      </section>

      {/* Citizen Equivalencies + Duodécimo Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            Tradutor de Dinheiro Público (Equivalências)
          </h2>
          <p className="text-xs text-slate-500">
            Para facilitar a compreensão do volume de recursos no período selecionado:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
              <p className="text-[11px] font-bold text-emerald-800 uppercase">Em Salários Mínimos</p>
              <p className="text-xl font-extrabold text-emerald-950 mt-0.5">
                {formatNumber(Math.round(summary.grandTotal / MIN_WAGE_BRL))} salários
              </p>
              <p className="text-[11px] text-emerald-800/80 mt-0.5">
                Ref.: R$ {formatNumber(MIN_WAGE_BRL)}/mês
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3.5">
              <p className="text-[11px] font-bold text-amber-800 uppercase">Em Cestas Básicas</p>
              <p className="text-xl font-extrabold text-amber-950 mt-0.5">
                {formatNumber(Math.round(summary.grandTotal / BASIC_BASKET_BRL))} cestas
              </p>
              <p className="text-[11px] text-amber-800/80 mt-0.5">
                Ref.: R$ {formatNumber(BASIC_BASKET_BRL)}/cesta
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2 text-center text-xs">
            {annualComparison.map((a) => (
              <div key={a.year} className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                <p className="font-extrabold text-[#0F2942]">{a.year}</p>
                <p className="font-bold text-slate-900 mt-0.5">{formatBRL(a.perCitizen)}</p>
                <p className="text-[10px] text-slate-500">por hab. ({a.months}m)</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0F2942]" />
            Como a Câmara Recebe e Gasta (Duodécimo)
          </h2>
          <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
            <p>
              A Câmara Municipal <strong>não arrecada impostos próprios</strong>. Todo mês ela recebe
              da Prefeitura o <strong>Duodécimo</strong> — um repasse previsto no Art. 29-A da
              Constituição Federal (para cidades até 100 mil habitantes, o teto é de até{' '}
              <strong>7% da receita tributária e transferências</strong> do município no ano
              anterior).
            </p>
            <p>
              Além disso, a Constituição limita o gasto com <strong>folha de pagamento</strong> a no
              máximo <strong>70%</strong> do orçamento recebido pela Câmara. Todo valor que sobra no
              caixa em dezembro deve ser <strong>devolvido à Prefeitura</strong>.
            </p>
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-start gap-2 text-[11px] text-slate-600">
              <Info className="h-4 w-4 text-[#0F2942] shrink-0 mt-0.5" />
              <span>
                Os valores desta página consolidam <strong>100% dos dados oficiais</strong> já
                integrados do TCE-RS (Folha, Compras e Diárias) + Pronim-TB (Nov/2026). Para detalhar
                cada item, acesse{' '}
                <Link to="/folha" className="font-bold text-[#0F2942] underline">
                  Folha
                </Link>
                ,{' '}
                <Link to="/compras" className="font-bold text-[#0F2942] underline">
                  Compras
                </Link>{' '}
                ou{' '}
                <Link to="/diarias" className="font-bold text-[#0F2942] underline">
                  Diárias
                </Link>
                .
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Monthly Evolution Chart */}
      {monthlyChart.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
                Evolução Mensal de Gastos ({yearNum || 2026})
              </h2>
              <p className="text-xs text-slate-500">
                Folha de Pagamento + Compras/Contratos + Diárias mês a mês
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <Link to="/folha" className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F2942]">
                <Banknote className="h-3.5 w-3.5" /> Folha
              </Link>
              <Link to="/compras" className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F2942]">
                <ShoppingCart className="h-3.5 w-3.5" /> Compras
              </Link>
            </div>
          </div>
          <div className="h-64 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChart} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `R$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value || 0))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Folha" stackId="a" fill="#0F2942" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Compras" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Diarias" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
        </>
      )}
    </div>
  )
}
