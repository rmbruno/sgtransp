import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
} from 'recharts'
import {
  Scale,
  Award,
  AlertTriangle,
  Share2,
  Check,
  Info,
  TrendingUp,
  Plane,
  CalendarCheck,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Councilor, CouncilorPopularityStats } from '../types/database'
import { formatBRL, formatNumber, getInitials } from '../lib/format'

interface PropLite {
  councilor_id: string | null
  year: number
  category: string
  is_enacted: boolean
  relevance_level: number | null
}

interface DiariaLite {
  councilor_id: string | null
  year: number
  amount_paid: number
  amount_returned: number
  amount_net: number
}

interface AttLite {
  councilor_id: string
  session_date: string
  status: string
  justification_category: string | null
  matched_diaria_id: string | null
}

interface PayrollLite {
  year: number
  employment_type: string
  gross_salary: number
}

interface ComputedCouncilor {
  councilor: Councilor
  normative: number
  fiscal: number
  expediente: number
  honor: number
  totalProps: number
  highRelProps: number
  realWorkPct: number
  diariasPaid: number
  diariasReturned: number
  diariasNet: number
  absences: number
  absencesWithDiaria: number
  genericAbsencesPct: number
  estimatedCabinetCost: number
  costPerBill: number | null
  realTeamCount: number
  realTeamMonthlyGross: number
  popularity: CouncilorPopularityStats | null
  scores: {
    leis: number
    fiscalizacao: number
    impacto: number
    assiduidade: number
    economia: number
    overall: number
  }
}

const RADAR_COLORS = ['#0F2942', '#059669', '#d97706']

export function ComparePage() {
  const [councilors, setCouncilors] = useState<Councilor[]>([])
  const [propsData, setPropsData] = useState<PropLite[]>([])
  const [diariasData, setDiariasData] = useState<DiariaLite[]>([])
  const [attData, setAttData] = useState<AttLite[]>([])
  const [payrollData, setPayrollData] = useState<PayrollLite[]>([])
  const [staffData, setStaffData] = useState<{ councilor_id: string | null; gross_salary: number | null }[]>([])
  const [popMap, setPopMap] = useState<Map<string, CouncilorPopularityStats>>(new Map())
  const [year, setYear] = useState<'2026' | '2025' | '2024' | '2023' | '2022' | '2021' | 'TODOS'>('2026')
  const [selectedIds, setSelectedIds] = useState<string[]>(['', '', ''])
  const [showMethod, setShowMethod] = useState(false)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('councilors').select('*').order('parliamentary_name'),
      supabase
        .from('propositions')
        .select('councilor_id, year, category, is_enacted, relevance_level')
        .limit(5000),
      supabase
        .from('diarias')
        .select('councilor_id, year, amount_paid, amount_returned, amount_net')
        .limit(3000),
      supabase
        .from('v_attendance_with_diarias')
        .select('councilor_id, session_date, status, justification_category, matched_diaria_id')
        .limit(4000),
      supabase
        .from('payroll_records')
        .select('year, employment_type, gross_salary')
        .in('employment_type', ['vereador', 'comissionado'])
        .limit(4000),
      supabase
        .from('staff_members')
        .select('councilor_id, gross_salary')
        .eq('is_active', true)
        .not('councilor_id', 'is', null),
      supabase.from('councilor_popularity_stats').select('*'),
    ]).then(([cRes, pRes, dRes, aRes, payRes, stRes, popRes]) => {
      const cList = (cRes.data as Councilor[]) || []
      setCouncilors(cList)
      setPropsData((pRes.data as PropLite[]) || [])
      setDiariasData((dRes.data as DiariaLite[]) || [])
      setAttData((aRes.data as AttLite[]) || [])
      setPayrollData((payRes.data as PayrollLite[]) || [])
      setStaffData((stRes.data as { councilor_id: string | null; gross_salary: number | null }[]) || [])
      const pm = new Map<string, CouncilorPopularityStats>()
      for (const row of (popRes.data as CouncilorPopularityStats[]) || []) {
        pm.set(row.councilor_id, row)
      }
      setPopMap(pm)

      const active = cList.filter((c) => c.status === 'em_exercicio')
      const base = active.length >= 2 ? active : cList
      if (base.length >= 2) {
        setSelectedIds([base[0].id, base[1].id, base[2]?.id || ''])
      }
      setLoading(false)
    })
  }, [])

  const { computedList, chamberAvg } = useMemo(() => {
    const yearNum = year === 'TODOS' ? null : Number(year)

    // Chamber average seat fixed payroll (subsidio + CC rateio / 15 seats)
    const payYear = yearNum ? payrollData.filter((r) => r.year === yearNum) : payrollData
    const seatFixedCost =
      payYear.reduce((acc, r) => acc + Number(r.gross_salary || 0), 0) / 15

    const rawStats = councilors.map((c) => {
      const cProps = propsData.filter(
        (p) => p.councilor_id === c.id && (!yearNum || p.year === yearNum)
      )
      const normative = cProps.filter((p) => p.category === 'normativa').length
      const fiscal = cProps.filter((p) => p.category === 'fiscalizacao').length
      const expediente = cProps.filter((p) => p.category === 'expediente').length
      const honor = cProps.filter((p) => p.category === 'homenagem').length
      const totalProps = cProps.length
      const highRelProps = cProps.filter((p) => (p.relevance_level || 0) >= 4).length
      const realWorkPct =
        totalProps > 0 ? Math.round(((normative + fiscal) / totalProps) * 100) : 0

      const cDiarias = diariasData.filter(
        (d) => d.councilor_id === c.id && (!yearNum || d.year === yearNum)
      )
      const diariasPaid = cDiarias.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0)
      const diariasReturned = cDiarias.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0)
      const diariasNet = cDiarias.reduce((acc, d) => acc + Number(d.amount_net || 0), 0)

      const cAbs = attData.filter(
        (a) =>
          a.councilor_id === c.id &&
          a.status !== 'presente' &&
          (!yearNum || String(a.session_date || '').startsWith(String(yearNum)))
      )
      const absences = cAbs.length
      const absencesWithDiaria = cAbs.filter((a) => Boolean(a.matched_diaria_id)).length
      const genericAbs = cAbs.filter((a) => a.justification_category === 'nao_informada').length
      const genericAbsencesPct = absences > 0 ? Math.round((genericAbs / absences) * 100) : 0

      const estimatedCabinetCost = seatFixedCost + diariasNet
      const costPerBill = normative > 0 ? estimatedCabinetCost / normative : null
      const cStaff = staffData.filter((s) => s.councilor_id === c.id)
      const realTeamCount = cStaff.length
      const realTeamMonthlyGross = cStaff.reduce((a, b) => a + Number(b.gross_salary || 0), 0)

      return {
        councilor: c,
        normative,
        fiscal,
        expediente,
        honor,
        totalProps,
        highRelProps,
        realWorkPct,
        diariasPaid,
        diariasReturned,
        diariasNet,
        absences,
        absencesWithDiaria,
        genericAbsencesPct,
        estimatedCabinetCost,
        costPerBill,
        realTeamCount,
        realTeamMonthlyGross,
        popularity: popMap.get(c.id) || null,
      }
    })

    const maxNorm = Math.max(1, ...rawStats.map((r) => r.normative))
    const maxFiscal = Math.max(1, ...rawStats.map((r) => r.fiscal))
    const maxDiarias = Math.max(1, ...rawStats.map((r) => r.diariasNet))
    const maxAbs = Math.max(1, ...rawStats.map((r) => r.absences))

    const computed: ComputedCouncilor[] = rawStats.map((r) => {
      const leis = Math.round((r.normative / maxNorm) * 100)
      const fiscalizacao = Math.round((r.fiscal / maxFiscal) * 100)
      const impacto = r.totalProps > 0 ? r.realWorkPct : 0
      const assiduidade = Math.round(Math.max(0, 100 - (r.absences / maxAbs) * 100))
      const economia = Math.round(Math.max(0, 100 - (r.diariasNet / maxDiarias) * 100))
      // Weighted Municipal Relevance Index (0-100): Laws 35%, Fiscal 20%, Impact 15%, Attendance 15%, Economy 15%
      const overall = Math.round(
        leis * 0.35 + fiscalizacao * 0.2 + impacto * 0.15 + assiduidade * 0.15 + economia * 0.15
      )
      return {
        ...r,
        scores: { leis, fiscalizacao, impacto, assiduidade, economia, overall },
      }
    })

    // Chamber average among active/relevant councilors in that period
    const activePool = computed.filter(
      (x) => x.councilor.status === 'em_exercicio' || x.totalProps > 0 || x.diariasNet > 0
    )
    const denom = Math.max(1, activePool.length)
    const avg = {
      normative: Number((activePool.reduce((a, b) => a + b.normative, 0) / denom).toFixed(1)),
      fiscal: Number((activePool.reduce((a, b) => a + b.fiscal, 0) / denom).toFixed(1)),
      totalProps: Number((activePool.reduce((a, b) => a + b.totalProps, 0) / denom).toFixed(1)),
      realWorkPct: Math.round(activePool.reduce((a, b) => a + b.realWorkPct, 0) / denom),
      diariasNet: activePool.reduce((a, b) => a + b.diariasNet, 0) / denom,
      absences: Number((activePool.reduce((a, b) => a + b.absences, 0) / denom).toFixed(1)),
      overall: Math.round(activePool.reduce((a, b) => a + b.scores.overall, 0) / denom),
    }

    return { computedList: computed, chamberAvg: avg }
  }, [councilors, propsData, diariasData, attData, payrollData, staffData, popMap, year])

  const selected = useMemo(() => {
    return selectedIds
      .map((id) => computedList.find((c) => c.councilor.id === id) || null)
      .filter(Boolean) as ComputedCouncilor[]
  }, [selectedIds, computedList])

  const scatterData = useMemo(() => {
    const active = computedList.filter((c) => c.councilor.status === 'em_exercicio')
    return active.map((c) => ({
      name: c.councilor.parliamentary_name,
      party: c.councilor.party,
      custoMensal: Math.round(c.realTeamMonthlyGross + c.diariasNet / 12),
      leis: c.normative,
      homenagens: c.honor,
      realWorkPct: c.realWorkPct,
    }))
  }, [computedList])

  const avgScatterCost = useMemo(() => {
    if (scatterData.length === 0) return 0
    return Math.round(scatterData.reduce((a, b) => a + b.custoMensal, 0) / scatterData.length)
  }, [scatterData])

  const radarData = useMemo(() => {
    if (selected.length === 0) return []
    const axes: { axis: string; key: keyof ComputedCouncilor['scores'] }[] = [
      { axis: 'Leis (PL)', key: 'leis' },
      { axis: 'Fiscalização', key: 'fiscalizacao' },
      { axis: 'Impacto Real', key: 'impacto' },
      { axis: 'Assiduidade', key: 'assiduidade' },
      { axis: 'Economia', key: 'economia' },
    ]
    return axes.map(({ axis, key }) => {
      const row: Record<string, string | number> = { axis }
      selected.forEach((s, idx) => {
        row[`v${idx}`] = s.scores[key]
      })
      return row
    })
  }, [selected])

  const verdicts = useMemo(() => {
    if (selected.length < 2) return null
    const bestBills = [...selected].sort((a, b) => b.normative - a.normative)[0]
    const lowestDiarias = [...selected].sort((a, b) => a.diariasNet - b.diariasNet)[0]
    const lowestAbsences = [...selected].sort((a, b) => a.absences - b.absences)[0]
    return { bestBills, lowestDiarias, lowestAbsences }
  }, [selected])

  function updateSlot(index: number, value: string) {
    setSelectedIds((prev) => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }

  async function copyWhatsAppSummary() {
    if (selected.length === 0) return
    const periodLabel = year === 'TODOS' ? '2024–2026' : year
    const lines = [
      `📊 *SG Transparente — Comparativo de Vereadores (${periodLabel})*`,
      `Média da Câmara: ${chamberAvg.normative} PLs | ${formatBRL(chamberAvg.diariasNet)} diárias | ${chamberAvg.absences} ausências`,
      '',
      ...selected.map(
        (s) =>
          `• *${s.councilor.parliamentary_name} (${s.councilor.party})*\n  Índice Relevância: ${s.scores.overall}/100\n  PLs/Normativas: ${s.normative} | Fiscalização: ${s.fiscal} | Homenagens: ${s.honor}\n  Diárias Líquidas: ${formatBRL(s.diariasNet)} | Ausências: ${s.absences}${s.absencesWithDiaria > 0 ? ` (${s.absencesWithDiaria} c/ diária)` : ''}`
      ),
      '',
      `Fonte oficial: Câmara de São Gabriel (RS) + TCE-RS`,
    ]
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const metricRows: {
    label: string
    avg: string
    direction?: 'higher' | 'lower'
    getValue: (c: ComputedCouncilor) => number
    render: (c: ComputedCouncilor) => string
  }[] = [
    {
      label: 'Índice de Relevância Municipal (0–100)',
      avg: `${chamberAvg.overall}/100`,
      direction: 'higher',
      getValue: (c) => c.scores.overall,
      render: (c) => `${c.scores.overall}/100`,
    },
    {
      label: 'Aprovação Popular nos Projetos (Votos)',
      avg: 'Nota 0–10',
      direction: 'higher',
      getValue: (c) => Number(c.popularity?.popularity_score || 0),
      render: (c) =>
        c.popularity && c.popularity.total_votes > 0
          ? `${Number(c.popularity.popularity_score).toFixed(1)}/10 (${Number(c.popularity.approval_pct).toFixed(0)}% apoio • ${c.popularity.total_votes}v)`
          : 'Sem votos',
    },
    {
      label: 'Projetos Normativos (PL / PLC / Res.)',
      avg: `${chamberAvg.normative}`,
      direction: 'higher',
      getValue: (c) => c.normative,
      render: (c) => (c.normative === 0 ? '0 (Nenhum PL)' : formatNumber(c.normative)),
    },
    {
      label: 'Fiscalização (Pedidos Info / Req.)',
      avg: `${chamberAvg.fiscal}`,
      direction: 'higher',
      getValue: (c) => c.fiscal,
      render: (c) => formatNumber(c.fiscal),
    },
    {
      label: 'Homenagens (Votos Louvor / Moções)',
      avg: '—',
      getValue: (c) => c.honor,
      render: (c) => formatNumber(c.honor),
    },
    {
      label: '% Atuação Prática (Leis + Fisc.)',
      avg: `${chamberAvg.realWorkPct}%`,
      direction: 'higher',
      getValue: (c) => c.realWorkPct,
      render: (c) => `${c.realWorkPct}%`,
    },
    {
      label: 'Folha Mensal Real da Equipe (Nov/2026)',
      avg: '—',
      direction: 'lower',
      getValue: (c) => c.realTeamMonthlyGross,
      render: (c) =>
        c.realTeamCount > 0
          ? `${formatBRL(c.realTeamMonthlyGross)}/mês (${c.realTeamCount} CCs)`
          : 'Sem equipe vinculada',
    },
    {
      label: 'Custo Est. por Projeto de Lei',
      avg: '—',
      direction: 'lower',
      getValue: (c) => (c.costPerBill ?? Number.MAX_SAFE_INTEGER),
      render: (c) => (c.costPerBill !== null ? formatBRL(c.costPerBill) : 'Sem PL no período'),
    },
    {
      label: 'Diárias Líquidas (TCE-RS)',
      avg: formatBRL(chamberAvg.diariasNet),
      direction: 'lower',
      getValue: (c) => c.diariasNet,
      render: (c) => formatBRL(c.diariasNet),
    },
    {
      label: 'Diárias Devolvidas',
      avg: '—',
      direction: 'higher',
      getValue: (c) => c.diariasReturned,
      render: (c) => formatBRL(c.diariasReturned),
    },
    {
      label: 'Ausências Protocoladas',
      avg: `${chamberAvg.absences}`,
      direction: 'lower',
      getValue: (c) => c.absences,
      render: (c) =>
        `${c.absences}${c.absencesWithDiaria > 0 ? ` (${c.absencesWithDiaria} c/ diária)` : ''}`,
    },
    {
      label: '% Justificativas sem Motivo na Ementa',
      avg: '—',
      direction: 'lower',
      getValue: (c) => c.genericAbsencesPct,
      render: (c) => (c.absences > 0 ? `${c.genericAbsencesPct}%` : '—'),
    },
  ]

  function getCellTone(row: (typeof metricRows)[number], item: ComputedCouncilor) {
    if (!row.direction || selected.length < 2) return 'text-slate-900'
    const vals = selected.map((s) => row.getValue(s))
    const best = row.direction === 'higher' ? Math.max(...vals) : Math.min(...vals)
    const worst = row.direction === 'higher' ? Math.min(...vals) : Math.max(...vals)
    if (best === worst) return 'text-slate-900'
    const v = row.getValue(item)
    if (v === best) return 'text-emerald-700'
    if (v === worst) return 'text-rose-700'
    return 'text-slate-900'
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <Scale className="h-3.5 w-3.5" />
            Desempenho × Relevância Municipal
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            Comparador de Vereadores
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Confronte entrega real (PLs e fiscalização), custo, diárias e ausências contra a Média
            da Câmara.
          </p>
        </div>
        {selected.length >= 2 && (
          <button
            type="button"
            onClick={copyWhatsAppSummary}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 active:scale-95 transition-all self-start sm:self-auto"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
            {copied ? 'Resumo copiado!' : 'Copiar para WhatsApp'}
          </button>
        )}
      </div>

      {/* 1-Tap Year Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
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
        <button
          type="button"
          onClick={() => setShowMethod((v) => !v)}
          className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#0F2942] shrink-0 px-2"
        >
          <Info className="h-3.5 w-3.5" />
          Metodologia
        </button>
      </div>

      {showMethod && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1.5">
          <p className="font-bold text-slate-900">Como calculamos o Índice de Relevância Municipal (0–100):</p>
          <p>
            Fórmula 100% objetiva baseada nos dados oficiais da Câmara e do TCE-RS no ano
            selecionado: <strong>Leis/Normativas (35%)</strong> + <strong>Fiscalização (20%)</strong>{' '}
            + <strong>% de Trabalho Prático vs. Homenagens (15%)</strong> +{' '}
            <strong>Assiduidade (15%)</strong> + <strong>Economia em Diárias (15%)</strong>. Os
            valores em verde indicam o melhor indicador na linha; em vermelho, o menor desempenho no
            confronto.
          </p>
        </div>
      )}

      {/* Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
            <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 mb-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: RADAR_COLORS[idx] }}
              />
              Vereador {idx + 1} {idx === 2 ? '(Opcional)' : ''}
            </label>
            <select
              value={selectedIds[idx]}
              onChange={(e) => updateSlot(idx, e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:border-[#0F2942] focus:outline-none"
            >
              <option value="">— Nenhum selecionado —</option>
              {councilors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parliamentary_name} ({c.party})
                  {c.status === 'afastado' ? ' • Afastado' : c.status === 'encerrado' ? ' • 2024' : ''}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="h-64 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        selected.length > 0 && (
          <>
            {/* Objective Verdicts */}
            {verdicts && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-800">
                    <TrendingUp className="h-3.5 w-3.5" /> Mais Projetos de Lei
                  </p>
                  <p className="text-sm font-extrabold text-slate-900 mt-1">
                    {verdicts.bestBills.councilor.parliamentary_name}
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {verdicts.bestBills.normative} normativas (Média da Câmara: {chamberAvg.normative})
                  </p>
                </div>
                <div className="rounded-2xl border border-sky-200/80 bg-sky-50/60 p-4">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-sky-800">
                    <Plane className="h-3.5 w-3.5" /> Menor Gasto em Diárias
                  </p>
                  <p className="text-sm font-extrabold text-slate-900 mt-1">
                    {verdicts.lowestDiarias.councilor.parliamentary_name}
                  </p>
                  <p className="text-xs text-sky-900 mt-0.5">
                    {formatBRL(verdicts.lowestDiarias.diariasNet)} (Média: {formatBRL(chamberAvg.diariasNet)})
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-600">
                    <CalendarCheck className="h-3.5 w-3.5 text-[#0F2942]" /> Menos Ausências
                  </p>
                  <p className="text-sm font-extrabold text-slate-900 mt-1">
                    {verdicts.lowestAbsences.councilor.parliamentary_name}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {verdicts.lowestAbsences.absences} ausências (Média: {chamberAvg.absences})
                  </p>
                </div>
              </div>
            )}

            {/* Radar Chart + Laws vs Honors Bars */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Award className="h-4 w-4 text-emerald-600" />
                  Radar de Relevância (5 Eixos • 0 a 100)
                </h2>
                <p className="text-[11px] text-slate-500 mb-2">
                  Quanto maior a área preenchida, maior o equilíbrio entre leis, fiscalização,
                  assiduidade e economia
                </p>
                <div className="h-64 sm:h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="#e2e8f0" />
                      <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11 }} />
                      <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 9 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {selected.map((s, idx) => (
                        <Radar
                          key={s.councilor.id}
                          name={s.councilor.parliamentary_name}
                          dataKey={`v${idx}`}
                          stroke={RADAR_COLORS[idx]}
                          fill={RADAR_COLORS[idx]}
                          fillOpacity={0.2}
                        />
                      ))}
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Laws vs Honors Breakdown */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Leis e Fiscalização vs. Homenagens/Expediente
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Separa produção prática para o município de votos de louvor e moções
                  </p>
                </div>

                <div className="space-y-4">
                  {selected.map((s, idx) => {
                    const practical = s.normative + s.fiscal
                    const other = s.honor + s.expediente
                    const pctPractical = s.totalProps > 0 ? Math.round((practical / s.totalProps) * 100) : 0
                    const lowPerformanceFlag = s.normative === 0 && (s.diariasNet > 0 || s.absences > 0)
                    return (
                      <div key={s.councilor.id} className="rounded-xl bg-slate-50 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                              style={{ backgroundColor: RADAR_COLORS[idx] }}
                            >
                              {getInitials(s.councilor.parliamentary_name)}
                            </span>
                            <Link
                              to={`/vereadores/${s.councilor.slug}`}
                              className="text-xs sm:text-sm font-bold text-slate-900 hover:underline truncate"
                            >
                              {s.councilor.parliamentary_name}
                            </Link>
                          </div>
                          <span className="text-xs font-extrabold text-[#0F2942] shrink-0">
                            Índice {s.scores.overall}/100
                          </span>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-amber-200 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all"
                            style={{ width: `${pctPractical}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-emerald-700">
                            {practical} Leis + Fisc. ({pctPractical}%)
                          </span>
                          <span className="text-amber-800">
                            {other} Ind./Homenagens ({s.totalProps > 0 ? 100 - pctPractical : 0}%)
                          </span>
                        </div>

                        {lowPerformanceFlag && (
                          <div className="flex items-center gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Nenhum Projeto de Lei protocolado no período ({year === 'TODOS' ? '2024–2026' : year}).
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Mobile Comparison Cards */}
            <div className="md:hidden space-y-2.5">
              {metricRows.map((row) => (
                <div key={row.label} className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {row.label}
                    </p>
                    {row.avg !== '—' && (
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        Média: {row.avg}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {selected.map((c) => (
                      <div key={c.councilor.id} className="flex items-center justify-between gap-2 text-xs">
                        <Link
                          to={`/vereadores/${c.councilor.slug}`}
                          className="font-semibold text-slate-700 truncate"
                        >
                          {c.councilor.parliamentary_name}
                        </Link>
                        <span className={`font-extrabold shrink-0 ${getCellTone(row, c)}`}>
                          {row.render(c)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Comparison Table */}
            <div className="hidden md:block rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#0F2942] text-white">
                    <tr>
                      <th className="px-6 py-4 font-bold text-xs uppercase tracking-wider w-72">
                        Indicador ({year === 'TODOS' ? '2024–2026' : year})
                      </th>
                      <th className="px-4 py-4 font-bold text-xs uppercase tracking-wider text-emerald-300">
                        Média Câmara
                      </th>
                      {selected.map((c) => (
                        <th key={c.councilor.id} className="px-6 py-4 font-bold">
                          <Link to={`/vereadores/${c.councilor.slug}`} className="hover:underline">
                            {c.councilor.parliamentary_name}
                          </Link>
                          <span className="block text-xs font-normal text-slate-300">
                            {c.councilor.party}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {metricRows.map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3.5 font-semibold text-slate-600">{row.label}</td>
                        <td className="px-4 py-3.5 font-semibold text-slate-400 text-xs">
                          {row.avg}
                        </td>
                        {selected.map((c) => (
                          <td
                            key={c.councilor.id}
                            className={`px-6 py-3.5 font-bold ${getCellTone(row, c)}`}
                          >
                            {row.render(c)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quadrante "Custo × Entrega Real" (Todos os 15 Vereadores em Exercício) */}
            {scatterData.length > 0 && (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Quadrante Custo × Entrega Real (15 Vereadores em Exercício)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cruza o <strong>custo mensal real da equipe + diárias/mês</strong> (eixo horizontal)
                    com a quantidade de <strong>Projetos de Lei reais</strong> (eixo vertical). Quem
                    está no topo à esquerda entrega mais gastando menos.
                  </p>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="custoMensal"
                        name="Custo Mensal"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => `R$${Math.round(Number(v) / 1000)}k`}
                      />
                      <YAxis type="number" dataKey="leis" name="Projetos de Lei" tick={{ fontSize: 11 }} />
                      <ReferenceLine x={avgScatterCost} stroke="#94a3b8" strokeDasharray="4 4" />
                      <ReferenceLine y={chamberAvg.normative} stroke="#94a3b8" strokeDasharray="4 4" />
                      <Tooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null
                          const d = payload[0].payload
                          return (
                            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs space-y-1">
                              <p className="font-extrabold text-[#0F2942]">
                                {d.name} ({d.party})
                              </p>
                              <p className="text-slate-700">
                                Custo mensal (equipe + diárias/mês):{' '}
                                <strong>{formatBRL(d.custoMensal)}</strong>
                              </p>
                              <p className="text-emerald-700 font-bold">
                                Projetos de Lei: {d.leis} ({d.realWorkPct}% atuação prática)
                              </p>
                              <p className="text-slate-500">Homenagens: {d.homenagens}</p>
                            </div>
                          )
                        }}
                      />
                      <Scatter name="Vereadores" data={scatterData} fill="#059669" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-emerald-900">
                    <strong>Topo Esquerda:</strong> Alta Eficiência
                  </div>
                  <div className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-sky-900">
                    <strong>Topo Direita:</strong> Alta Entrega / Maior Estrutura
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-slate-700">
                    <strong>Base Esquerda:</strong> Baixo Custo / Poucos PLs
                  </div>
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-rose-900">
                    <strong>Base Direita:</strong> Alto Custo / Poucos PLs
                  </div>
                </div>
              </section>
            )}
          </>
        )
      )}
    </div>
  )
}
