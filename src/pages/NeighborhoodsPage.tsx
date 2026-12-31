import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  MapPin,
  Search,
  LayoutGrid,
  Map as MapIcon,
  Scale,
  FileText,
  Megaphone,
  AlertTriangle,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Share2,
  Check,
  Users,
  CheckCircle2,
  Clock,
  TrendingUp,
  ThumbsUp,
  ExternalLink,
} from 'lucide-react'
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
import { supabase } from '../lib/supabase'
import type { CivicReport, Councilor, Proposition, PropositionVote } from '../types/database'
import {
  formatDateBR,
  getInitials,
  normalizeName,
  PROPOSITION_CATEGORY_LABELS,
} from '../lib/format'
import {
  SG_NEIGHBORHOODS_CATALOG,
  ZONE_LABELS,
  findNeighborhoodInCatalog,
  getNeighborhoodBySlug,
  normalizeNeighborhoodName,
  resolvePropositionNeighborhood,
  slugifyNeighborhood,
  type NeighborhoodZone,
} from '../lib/neighborhoods'
import { NeighborhoodMap, type NeighborhoodMetricItem } from '../components/NeighborhoodMap'
import { PropositionXRayCard } from '../components/PropositionXRayCard'
import { StatCard } from '../components/StatCard'

type ViewTab = 'cards' | 'mapa' | 'comparar'
type QuickFilter = 'todos' | 'projetos' | 'voz_da_rua' | 'alertas' | 'leis' | 'rural' | 'az'

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026]

const REPORT_STATUS_META: Record<CivicReport['status'], { label: string; color: string }> = {
  recebido: { label: 'Em Moderação', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  publicado: { label: 'Em Aberto', color: 'bg-amber-50 text-amber-900 border-amber-200' },
  encaminhado: { label: 'Encaminhado', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  em_execucao: { label: 'Em Execução', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  resolvido: { label: 'Resolvido', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  arquivado: { label: 'Arquivado', color: 'bg-slate-100 text-slate-500 border-slate-200' },
}

interface EnrichedNeighborhoodData {
  metric: NeighborhoodMetricItem
  propositions: Array<{ prop: Proposition; matchedFromSummary: boolean }>
  reports: CivicReport[]
  councilorsRanking: Array<{
    key: string
    name: string
    slug: string | null
    party: string | null
    photoUrl: string | null
    totalProps: number
    normativeProps: number
    fiscalProps: number
    embracedReports: number
  }>
  themeCounts: Array<{ theme: string; propsCount: number; reportsCount: number; total: number }>
  yearlyTimeline: Array<{ year: string; leis: number; fiscalizacao: number; outros: number; total: number }>
}

function isReportOpen(r: CivicReport): boolean {
  return r.status === 'publicado' || r.status === 'encaminhado' || r.status === 'em_execucao'
}

function isReportOverdue(r: CivicReport): boolean {
  if (!isReportOpen(r)) return false
  const days = Math.floor((Date.now() - new Date(r.created_at).getTime()) / (1000 * 60 * 60 * 24))
  return days > (r.sla_days || 15)
}

export function NeighborhoodsPage() {
  const { slug } = useParams<{ slug?: string }>()

  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [reports, setReports] = useState<CivicReport[]>([])
  const [councilors, setCouncilors] = useState<
    Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party' | 'photo_url'>[]
  >([])
  const [votes, setVotes] = useState<PropositionVote[]>([])
  const [loading, setLoading] = useState(true)

  // Overview state
  const [viewTab, setViewTab] = useState<ViewTab>('cards')
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('projetos')
  const [zoneFilter, setZoneFilter] = useState<'TODAS' | NeighborhoodZone>('TODAS')
  const [search, setSearch] = useState('')

  // Compare state
  const [compareA, setCompareA] = useState<string>('centro')
  const [compareB, setCompareB] = useState<string>('bom-fim')

  // Detail state
  const [detailTab, setDetailTab] = useState<'projetos' | 'voz'>('projetos')
  const [detailCatFilter, setDetailCatFilter] = useState<'TODAS' | 'normativa' | 'fiscalizacao' | 'homenagem' | 'expediente'>('TODAS')
  const [detailYearFilter, setDetailYearFilter] = useState<string>('TODOS')
  const [detailCouncilorFilter, setDetailCouncilorFilter] = useState<string>('TODOS')
  const [detailSearch, setDetailSearch] = useState('')
  const [detailVisibleCount, setDetailVisibleCount] = useState(25)
  const [copiedSummary, setCopiedSummary] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase
        .from('propositions')
        .select('*')
        .order('presentation_date', { ascending: false })
        .limit(4000),
      supabase
        .from('civic_reports')
        .select('*')
        .eq('is_approved', true)
        .order('confirmations_count', { ascending: false })
        .limit(400),
      supabase
        .from('councilors')
        .select('id, parliamentary_name, slug, party, photo_url')
        .order('parliamentary_name'),
      supabase
        .from('proposition_votes')
        .select('id, proposition_id, voter_hash, vote')
        .limit(5000),
    ]).then(([pRes, rRes, cRes, vRes]) => {
      setPropositions((pRes.data as Proposition[]) || [])
      setReports((rRes.data as CivicReport[]) || [])
      setCouncilors(
        (cRes.data as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party' | 'photo_url'>[]) ||
          []
      )
      setVotes((vRes.data as PropositionVote[]) || [])
      setLoading(false)
    })
  }, [])

  // Reset detail sub-filters when switching neighborhood
  useEffect(() => {
    setDetailTab('projetos')
    setDetailCatFilter('TODAS')
    setDetailYearFilter('TODOS')
    setDetailCouncilorFilter('TODOS')
    setDetailSearch('')
    setDetailVisibleCount(25)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [slug])

  const councilorMap = useMemo(() => {
    const m = new Map<
      string,
      Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party' | 'photo_url'>
    >()
    for (const c of councilors) m.set(c.id, c)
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

  // Build unified neighborhood dataset crossing propositions + civic_reports + councilors + AI fields
  const { bySlug, allNeighborhoods, globalStats } = useMemo(() => {
    const propsBySlug = new Map<string, Array<{ prop: Proposition; matchedFromSummary: boolean }>>()
    const reportsBySlug = new Map<string, CivicReport[]>()
    const extraNames = new Map<string, string>()

    let totalTerritorialProps = 0
    let autoDetectedCount = 0

    for (const p of propositions) {
      const resolved = resolvePropositionNeighborhood(p)
      if (resolved.all.length === 0) continue
      totalTerritorialProps++
      if (resolved.matchedFromSummary) autoDetectedCount++

      for (const nName of resolved.all) {
        const nSlug = slugifyNeighborhood(nName)
        if (!getNeighborhoodBySlug(nSlug)) {
          extraNames.set(nSlug, nName)
        }
        const list = propsBySlug.get(nSlug) || []
        list.push({ prop: p, matchedFromSummary: resolved.matchedFromSummary })
        propsBySlug.set(nSlug, list)
      }
    }

    for (const r of reports) {
      const norm = normalizeNeighborhoodName(r.neighborhood)
      if (!norm || normalizeName(norm) === 'outro bairro localidade') continue
      const nSlug = slugifyNeighborhood(norm)
      if (!getNeighborhoodBySlug(nSlug)) {
        extraNames.set(nSlug, norm)
      }
      const list = reportsBySlug.get(nSlug) || []
      list.push(r)
      reportsBySlug.set(nSlug, list)
    }

    const slugSet = new Set<string>([
      ...SG_NEIGHBORHOODS_CATALOG.map((c) => c.slug),
      ...extraNames.keys(),
    ])

    const mapBySlug = new Map<string, EnrichedNeighborhoodData>()

    for (const s of slugSet) {
      const catItem = getNeighborhoodBySlug(s)
      const name = catItem?.name || extraNames.get(s) || s
      const zone: NeighborhoodZone = catItem?.zone || 'centro'
      const nProps = propsBySlug.get(s) || []
      const nReports = reportsBySlug.get(s) || []

      let normativeProps = 0
      let enactedProps = 0
      let fiscalProps = 0
      let honorProps = 0
      let autoDetectedProps = 0
      let relSum = 0
      let relCount = 0

      const authorMap = new Map<
        string,
        {
          key: string
          name: string
          slug: string | null
          party: string | null
          photoUrl: string | null
          totalProps: number
          normativeProps: number
          fiscalProps: number
          embracedReports: number
        }
      >()

      const themeMap = new Map<string, { propsCount: number; reportsCount: number }>()
      const yearMap = new Map<number, { leis: number; fiscalizacao: number; outros: number }>()
      for (const y of YEARS) yearMap.set(y, { leis: 0, fiscalizacao: 0, outros: 0 })

      for (const { prop: p, matchedFromSummary } of nProps) {
        if (p.category === 'normativa') normativeProps++
        else if (p.category === 'fiscalizacao') fiscalProps++
        else if (p.category === 'homenagem') honorProps++
        if (p.is_enacted) enactedProps++
        if (matchedFromSummary) autoDetectedProps++
        if (p.relevance_level) {
          relSum += p.relevance_level
          relCount++
        }

        const c = p.councilor_id ? councilorMap.get(p.councilor_id) : null
        const key = c?.id || normalizeName(p.author_name || 'desconhecido')
        const cur = authorMap.get(key) || {
          key,
          name: c?.parliamentary_name || p.author_name || 'Não informado',
          slug: c?.slug || null,
          party: c?.party || null,
          photoUrl: c?.photo_url || null,
          totalProps: 0,
          normativeProps: 0,
          fiscalProps: 0,
          embracedReports: 0,
        }
        cur.totalProps++
        if (p.category === 'normativa') cur.normativeProps++
        if (p.category === 'fiscalizacao') cur.fiscalProps++
        authorMap.set(key, cur)

        const theme = p.ai_theme || p.theme || PROPOSITION_CATEGORY_LABELS[p.category]?.label || 'Outros'
        const tCur = themeMap.get(theme) || { propsCount: 0, reportsCount: 0 }
        tCur.propsCount++
        themeMap.set(theme, tCur)

        const yRow = yearMap.get(p.year)
        if (yRow) {
          if (p.category === 'normativa') yRow.leis++
          else if (p.category === 'fiscalizacao') yRow.fiscalizacao++
          else yRow.outros++
        }
      }

      let openReports = 0
      let overdueReports = 0
      let resolvedReports = 0

      for (const r of nReports) {
        if (isReportOpen(r)) openReports++
        if (isReportOverdue(r)) overdueReports++
        if (r.status === 'resolvido') resolvedReports++

        if (r.linked_councilor_id) {
          const c = councilorMap.get(r.linked_councilor_id)
          if (c) {
            const cur = authorMap.get(c.id) || {
              key: c.id,
              name: c.parliamentary_name,
              slug: c.slug,
              party: c.party,
              photoUrl: c.photo_url,
              totalProps: 0,
              normativeProps: 0,
              fiscalProps: 0,
              embracedReports: 0,
            }
            cur.embracedReports++
            authorMap.set(c.id, cur)
          }
        }

        const tCur = themeMap.get(r.category) || { propsCount: 0, reportsCount: 0 }
        tCur.reportsCount++
        themeMap.set(r.category, tCur)
      }

      const councilorsRanking = Array.from(authorMap.values()).sort(
        (a, b) =>
          b.totalProps + b.embracedReports * 2 - (a.totalProps + a.embracedReports * 2) ||
          b.normativeProps - a.normativeProps
      )

      const themeCounts = Array.from(themeMap.entries())
        .map(([theme, v]) => ({
          theme,
          propsCount: v.propsCount,
          reportsCount: v.reportsCount,
          total: v.propsCount + v.reportsCount,
        }))
        .sort((a, b) => b.total - a.total)

      const yearlyTimeline = YEARS.map((y) => {
        const row = yearMap.get(y)!
        return {
          year: String(y),
          leis: row.leis,
          fiscalizacao: row.fiscalizacao,
          outros: row.outros,
          total: row.leis + row.fiscalizacao + row.outros,
        }
      })

      // Attention alert: has open street demands (or overdue) and low legislative action
      const isAttentionAlert =
        overdueReports > 0 || (openReports >= 1 && nProps.length <= openReports * 2)

      const topC = councilorsRanking[0]
      const metric: NeighborhoodMetricItem = {
        name,
        slug: s,
        zone,
        x: catItem?.x ?? 50,
        y: catItem?.y ?? 50,
        inCatalog: Boolean(catItem),
        totalProps: nProps.length,
        normativeProps,
        enactedProps,
        fiscalProps,
        honorProps,
        autoDetectedProps,
        avgRelevance: relCount > 0 ? Number((relSum / relCount).toFixed(1)) : null,
        totalReports: nReports.length,
        openReports,
        overdueReports,
        resolvedReports,
        topTheme: themeCounts[0]?.theme || null,
        topCouncilor: topC
          ? { name: topC.name, slug: topC.slug, count: topC.totalProps + topC.embracedReports }
          : null,
        isAttentionAlert,
      }

      mapBySlug.set(s, {
        metric,
        propositions: nProps,
        reports: nReports,
        councilorsRanking,
        themeCounts,
        yearlyTimeline,
      })
    }

    const list = Array.from(mapBySlug.values())
    const activeNeighborhoods = list.filter(
      (n) => n.metric.totalProps > 0 || n.metric.totalReports > 0
    ).length
    const alertNeighborhoods = list.filter((n) => n.metric.isAttentionAlert).length
    const openReportsTotal = reports.filter(isReportOpen).length

    return {
      bySlug: mapBySlug,
      allNeighborhoods: list,
      globalStats: {
        activeNeighborhoods,
        totalCatalog: list.length,
        totalTerritorialProps,
        autoDetectedCount,
        openReportsTotal,
        alertNeighborhoods,
      },
    }
  }, [propositions, reports, councilorMap])

  // Keep compareA / compareB valid with top neighborhoods once data loads
  useEffect(() => {
    if (loading || allNeighborhoods.length < 2) return
    const sorted = [...allNeighborhoods].sort(
      (a, b) => b.metric.totalProps + b.metric.totalReports - (a.metric.totalProps + a.metric.totalReports)
    )
    if (!bySlug.has(compareA)) setCompareA(sorted[0].metric.slug)
    if (!bySlug.has(compareB)) setCompareB(sorted[1].metric.slug)
  }, [loading, allNeighborhoods, bySlug, compareA, compareB])

  // Filtered neighborhoods for Overview Cards
  const filteredNeighborhoods = useMemo(() => {
    const q = normalizeName(search)
    let list = allNeighborhoods.filter((n) => {
      if (zoneFilter !== 'TODAS' && n.metric.zone !== zoneFilter) return false
      if (quickFilter === 'rural' && n.metric.zone !== 'rural') return false
      if (quickFilter === 'alertas' && !n.metric.isAttentionAlert) return false
      if (quickFilter === 'voz_da_rua' && n.metric.totalReports === 0) return false
      if (quickFilter === 'leis' && n.metric.normativeProps === 0) return false
      if (q) {
        const hay = normalizeName(
          `${n.metric.name} ${n.metric.topTheme || ''} ${n.metric.topCouncilor?.name || ''}`
        )
        if (!hay.includes(q)) return false
      }
      return true
    })

    if (quickFilter === 'az') {
      return [...list].sort((a, b) => a.metric.name.localeCompare(b.metric.name, 'pt-BR'))
    }
    if (quickFilter === 'voz_da_rua') {
      return [...list].sort(
        (a, b) => b.metric.openReports - a.metric.openReports || b.metric.totalReports - a.metric.totalReports
      )
    }
    if (quickFilter === 'alertas') {
      return [...list].sort(
        (a, b) => b.metric.overdueReports - a.metric.overdueReports || b.metric.openReports - a.metric.openReports
      )
    }
    if (quickFilter === 'leis') {
      return [...list].sort(
        (a, b) => b.metric.enactedProps - a.metric.enactedProps || b.metric.normativeProps - a.metric.normativeProps
      )
    }
    return [...list].sort(
      (a, b) =>
        b.metric.totalProps - a.metric.totalProps ||
        b.metric.totalReports - a.metric.totalReports ||
        a.metric.name.localeCompare(b.metric.name, 'pt-BR')
    )
  }, [allNeighborhoods, search, zoneFilter, quickFilter])

  // Top 10 chart data (Proposições vs Voz da Rua)
  const topChartData = useMemo(() => {
    return [...allNeighborhoods]
      .filter((n) => n.metric.totalProps > 0 || n.metric.totalReports > 0)
      .sort(
        (a, b) =>
          b.metric.totalProps + b.metric.totalReports * 2 -
          (a.metric.totalProps + a.metric.totalReports * 2)
      )
      .slice(0, 10)
      .map((n) => ({
        name: n.metric.name.length > 15 ? n.metric.name.slice(0, 14) + '…' : n.metric.name,
        Leis: n.metric.normativeProps,
        Fiscalizacao: n.metric.fiscalProps,
        VozDaRua: n.metric.totalReports,
      }))
  }, [allNeighborhoods])

  // Detail view data
  const activeDetail = useMemo(() => {
    if (!slug) return null
    const direct = bySlug.get(slug)
    if (direct) return direct
    const byNorm = findNeighborhoodInCatalog(slug.replace(/-/g, ' '))
    return byNorm ? bySlug.get(byNorm.slug) || null : null
  }, [slug, bySlug])

  const detailFilteredProps = useMemo(() => {
    if (!activeDetail) return []
    const q = normalizeName(detailSearch)
    return activeDetail.propositions.filter(({ prop: p }) => {
      if (detailCatFilter !== 'TODAS' && p.category !== detailCatFilter) return false
      if (detailYearFilter !== 'TODOS' && String(p.year) !== detailYearFilter) return false
      if (detailCouncilorFilter !== 'TODOS') {
        const key = p.councilor_id || normalizeName(p.author_name || '')
        if (key !== detailCouncilorFilter) return false
      }
      if (q) {
        const hay = normalizeName(
          `${p.proposition_type} ${p.number} ${p.year} ${p.summary} ${p.ai_plain_summary || ''} ${p.author_name}`
        )
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [activeDetail, detailCatFilter, detailYearFilter, detailCouncilorFilter, detailSearch])

  async function handleShareNeighborhood(detail: EnrichedNeighborhoodData) {
    const m = detail.metric
    const url = `${window.location.origin}/bairros/${m.slug}`
    const lines = [
      `📍 *Raio-X do Bairro ${m.name} — SG Transparente*`,
      `📜 Proposições na Câmara: *${m.totalProps}* (${m.normativeProps} PLs, ${m.fiscalProps} fiscalizações/indicações)`,
      m.enactedProps > 0 ? `✅ Leis sancionadas: *${m.enactedProps}*` : '',
      `📢 Voz da Rua: *${m.totalReports}* relatos (${m.openReports} em aberto, ${m.resolvedReports} resolvidos)`,
      m.topCouncilor ? `👤 Vereador mais atuante: *${m.topCouncilor.name}* (${m.topCouncilor.count}x)` : '',
      m.topTheme ? `🔎 Tema mais frequente: *${m.topTheme}*` : '',
      '',
      `Veja o dossiê completo e cobre seu bairro: ${url}`,
    ].filter(Boolean)
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopiedSummary(true)
    setTimeout(() => setCopiedSummary(false), 2500)
  }

  // ==================== DETAIL VIEW (/bairros/:slug) ====================
  if (slug) {
    if (loading) {
      return (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="h-8 w-48 rounded-lg bg-slate-200 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-200 animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
        </div>
      )
    }

    if (!activeDetail) {
      return (
        <div className="mx-auto max-w-4xl px-4 py-12 text-center space-y-4">
          <MapPin className="h-10 w-10 text-slate-300 mx-auto" />
          <h1 className="text-xl font-extrabold text-slate-900">Bairro não encontrado</h1>
          <p className="text-sm text-slate-500">
            Não localizamos registros para este endereço. Volte para o Radar dos Bairros para explorar
            todas as localidades de São Gabriel.
          </p>
          <Link
            to="/bairros"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Bairros
          </Link>
        </div>
      )
    }

    const m = activeDetail.metric

    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
        {/* Back + Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/bairros"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0F2942]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Todos os Bairros
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleShareNeighborhood(activeDetail)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copiado!
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Compartilhar resumo
                </>
              )}
            </button>
            <Link
              to={`/voz-da-rua?bairro=${encodeURIComponent(m.name)}&novo=1`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 shadow-xs"
            >
              <Megaphone className="h-3.5 w-3.5" />
              Relatar problema aqui
            </Link>
          </div>
        </div>

        {/* Hero Card */}
        <section className="rounded-3xl bg-gradient-to-br from-[#0F2942] via-[#133554] to-emerald-900 text-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
              <MapPin className="h-3 w-3 text-emerald-300" />
              {ZONE_LABELS[m.zone].label}
            </span>
            {m.isAttentionAlert && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-0.5 text-[11px] font-bold text-white">
                <AlertTriangle className="h-3 w-3" />
                Alerta de Descompasso: demandas abertas na rua
              </span>
            )}
            {m.autoDetectedProps > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-300/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100">
                <Sparkles className="h-3 w-3" />
                {m.autoDetectedProps} detectados na ementa
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{m.name}</h1>
          <p className="text-xs sm:text-sm text-slate-200 mt-1 max-w-2xl">
            Dossiê territorial cruzando proposições oficiais da Câmara, relatos de moradores no Voz da
            Rua, vereadores atuantes e análise de relevância por IA.
          </p>
        </section>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            title="Proposições no Bairro"
            value={String(m.totalProps)}
            subtitle={`${m.normativeProps} PLs • ${m.fiscalProps} fiscalizações`}
            icon={<FileText className="h-4 w-4" />}
            accent="navy"
          />
          <StatCard
            title="Leis Sancionadas"
            value={String(m.enactedProps)}
            subtitle={m.avgRelevance ? `Relevância IA média: ${m.avgRelevance}/5` : 'Normas efetivadas'}
            icon={<CheckCircle2 className="h-4 w-4" />}
            accent="emerald"
          />
          <StatCard
            title="Voz da Rua"
            value={String(m.totalReports)}
            subtitle={`${m.openReports} em aberto • ${m.resolvedReports} resolvidos`}
            icon={<Megaphone className="h-4 w-4" />}
            accent={m.openReports > 0 ? 'amber' : 'emerald'}
          />
          <StatCard
            title="Vereadores Atuantes"
            value={String(activeDetail.councilorsRanking.length)}
            subtitle={m.topCouncilor ? `Líder: ${m.topCouncilor.name}` : 'Sem registros ainda'}
            icon={<Users className="h-4 w-4" />}
            accent="sky"
          />
        </div>

        {/* Analytics Row: Yearly Timeline + Themes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Timeline */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  Atenção ao Bairro por Ano (2021–2026)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Veja se o bairro recebe atenção contínua ou apenas em anos eleitorais.
                </p>
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeDetail.yearlyTimeline} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="leis" name="PLs / Leis" stackId="a" fill="#0F2942" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="fiscalizacao" name="Fiscalização" stackId="a" fill="#10b981" />
                  <Bar dataKey="outros" name="Indicações / Outros" stackId="a" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Themes / Pains */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 flex flex-col">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 mb-1">
              Principais Temas & Dores
            </h2>
            <p className="text-[11px] text-slate-500 mb-3">
              Cruzamento dos temas legislativos (IA) com as categorias do Voz da Rua.
            </p>
            {activeDetail.themeCounts.length === 0 ? (
              <p className="text-xs text-slate-400 my-auto text-center py-6">
                Ainda não há temas registrados para este bairro.
              </p>
            ) : (
              <div className="space-y-2.5 flex-1">
                {activeDetail.themeCounts.slice(0, 6).map((t) => {
                  const maxT = activeDetail.themeCounts[0].total || 1
                  const pct = Math.max(8, Math.round((t.total / maxT) * 100))
                  return (
                    <div key={t.theme} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800 truncate pr-2">{t.theme}</span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {t.propsCount > 0 && `${t.propsCount} proj.`}
                          {t.propsCount > 0 && t.reportsCount > 0 && ' • '}
                          {t.reportsCount > 0 && `${t.reportsCount} rua`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0F2942] to-emerald-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Councilors Ranking */}
        {activeDetail.councilorsRanking.length > 0 && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#0F2942]" />
                  Quem Atua em {m.name}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Vereadores e autores ordenados por projetos protocolados e demandas do Voz da Rua abraçadas.
                </p>
              </div>
              <Link
                to="/comparar"
                className="text-xs font-bold text-[#0F2942] hover:underline inline-flex items-center gap-1"
              >
                <Scale className="h-3.5 w-3.5" />
                Comparar vereadores
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeDetail.councilorsRanking.slice(0, 9).map((c, idx) => (
                <div
                  key={c.key}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 hover:border-slate-300 transition-colors"
                >
                  <div className="relative shrink-0">
                    {c.photoUrl ? (
                      <img
                        src={c.photoUrl}
                        alt={c.name}
                        className="h-10 w-10 rounded-full object-cover border border-slate-200"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-[#0F2942]/10 text-[#0F2942] flex items-center justify-center text-xs font-extrabold">
                        {getInitials(c.name)}
                      </div>
                    )}
                    <span className="absolute -top-1 -left-1 h-4 w-4 rounded-full bg-[#0F2942] text-white text-[9px] font-extrabold flex items-center justify-center">
                      {idx + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    {c.slug ? (
                      <Link
                        to={`/vereadores/${c.slug}`}
                        className="block text-xs font-extrabold text-slate-900 hover:text-[#0F2942] truncate"
                      >
                        {c.name}
                      </Link>
                    ) : (
                      <span className="block text-xs font-extrabold text-slate-900 truncate">
                        {c.name}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 mt-0.5">
                      {c.party && <span className="font-bold text-slate-600">{c.party}</span>}
                      <span>
                        <strong className="text-slate-800">{c.totalProps}</strong> proj.
                        {c.normativeProps > 0 ? ` (${c.normativeProps} PL)` : ''}
                      </span>
                      {c.embracedReports > 0 && (
                        <span className="text-emerald-700 font-bold">
                          • {c.embracedReports} Voz da Rua
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTab('projetos')
                      setDetailCouncilorFilter(detailCouncilorFilter === c.key ? 'TODOS' : c.key)
                    }}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold shrink-0 border transition-colors ${
                      detailCouncilorFilter === c.key
                        ? 'bg-[#0F2942] text-white border-[#0F2942]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {detailCouncilorFilter === c.key ? 'Filtrado' : 'Filtrar'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Unified Tabs: Propositions & Voz da Rua */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setDetailTab('projetos')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
                detailTab === 'projetos'
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Projetos e Indicações ({activeDetail.propositions.length})
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('voz')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
                detailTab === 'voz'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Megaphone className="h-3.5 w-3.5" />
              Voz da Rua ({activeDetail.reports.length})
            </button>
          </div>

          {detailTab === 'projetos' ? (
            <div className="space-y-4">
              {/* Sub-filters */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={detailSearch}
                    onChange={(e) => setDetailSearch(e.target.value)}
                    placeholder="Buscar na ementa, rua, nº..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs focus:bg-white focus:border-[#0F2942] focus:outline-none"
                  />
                </div>
                <select
                  value={detailCatFilter}
                  onChange={(e) =>
                    setDetailCatFilter(
                      e.target.value as 'TODAS' | 'normativa' | 'fiscalizacao' | 'homenagem' | 'expediente'
                    )
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
                >
                  <option value="TODAS">Todas as categorias</option>
                  <option value="normativa">PL / Leis (Normativas)</option>
                  <option value="fiscalizacao">Fiscalização / Pedidos</option>
                  <option value="expediente">Indicações / Expediente</option>
                  <option value="homenagem">Homenagens</option>
                </select>
                <select
                  value={detailYearFilter}
                  onChange={(e) => setDetailYearFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
                >
                  <option value="TODOS">Todos os anos</option>
                  {[...YEARS].reverse().map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
                <select
                  value={detailCouncilorFilter}
                  onChange={(e) => setDetailCouncilorFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
                >
                  <option value="TODOS">Todos os autores</option>
                  {activeDetail.councilorsRanking.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} ({c.totalProps})
                    </option>
                  ))}
                </select>
              </div>

              {detailFilteredProps.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center space-y-2">
                  <FileText className="h-8 w-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    Nenhuma proposição encontrada com estes filtros para {m.name}.
                  </p>
                  <p className="text-xs text-slate-500">
                    Tente limpar os filtros ou registrar uma cobrança no Voz da Rua para chamar atenção
                    dos vereadores.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {detailFilteredProps.slice(0, detailVisibleCount).map(({ prop: p }) => {
                    const c = p.councilor_id ? councilorMap.get(p.councilor_id) : null
                    return (
                      <PropositionXRayCard
                        key={p.id}
                        proposition={p}
                        councilorLink={c ? { parliamentary_name: c.parliamentary_name, slug: c.slug } : null}
                        votes={votesByProp.get(p.id) || []}
                        onVoted={(nv) => setVotes((prev) => [...prev, nv])}
                      />
                    )
                  })}
                  {detailFilteredProps.length > detailVisibleCount && (
                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => setDetailVisibleCount((v) => v + 25)}
                        className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Carregar mais ({detailFilteredProps.length - detailVisibleCount} restantes)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {activeDetail.reports.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center space-y-3">
                  <Megaphone className="h-8 w-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    Nenhum relato público no Voz da Rua para {m.name} ainda.
                  </p>
                  <Link
                    to={`/voz-da-rua?bairro=${encodeURIComponent(m.name)}&novo=1`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    Registrar primeiro relato em {m.name}
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeDetail.reports.map((r) => {
                    const st = REPORT_STATUS_META[r.status]
                    const overdue = isReportOverdue(r)
                    const linkedC = r.linked_councilor_id
                      ? councilorMap.get(r.linked_councilor_id)
                      : null
                    return (
                      <article
                        key={r.id}
                        className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[11px] font-extrabold text-[#0F2942] bg-slate-100 rounded-md px-2 py-0.5">
                              {r.protocol}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {overdue && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  <Clock className="h-2.5 w-2.5" /> Prazo vencido
                                </span>
                              )}
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.color}`}
                              >
                                {st.label}
                              </span>
                            </div>
                          </div>
                          <div>
                            <h3 className="text-xs font-extrabold text-slate-900">{r.category}</h3>
                            <p className="text-[11px] text-slate-500">{r.address_reference}</p>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                            {r.description}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                              <ThumbsUp className="h-3 w-3 text-emerald-600" />
                              {r.confirmations_count} apoios
                            </span>
                            <span>{formatDateBR(r.created_at)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {linkedC && (
                              <Link
                                to={`/vereadores/${linkedC.slug}`}
                                className="font-bold text-emerald-700 hover:underline"
                              >
                                {linkedC.parliamentary_name}
                              </Link>
                            )}
                            <Link
                              to={`/voz-da-rua?protocolo=${encodeURIComponent(r.protocol)}`}
                              className="inline-flex items-center gap-1 font-bold text-[#0F2942] hover:underline"
                            >
                              Acompanhar <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    )
  }

  // ==================== OVERVIEW (/bairros) ====================
  const compDataA = bySlug.get(compareA)
  const compDataB = bySlug.get(compareB)

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <MapPin className="h-3.5 w-3.5" />
            Raio-X Territorial • São Gabriel (RS)
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            Projetos por Bairro & Voz da Rua
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 max-w-2xl">
            Cruze o que a Câmara propõe para cada bairro com os problemas relatados pelos moradores e
            veja quais vereadores realmente atuam na sua região.
          </p>
        </div>
        <Link
          to="/voz-da-rua"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700 shrink-0 shadow-xs"
        >
          <Megaphone className="h-3.5 w-3.5" />
          Relatar problema no meu bairro
        </Link>
      </div>

      {/* Global KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Bairros Mapeados"
          value={`${globalStats.activeNeighborhoods}/${globalStats.totalCatalog}`}
          subtitle="Com projetos ou relatos"
          icon={<MapPin className="h-4 w-4" />}
          accent="navy"
        />
        <StatCard
          title="Projetos Territorializados"
          value={String(globalStats.totalTerritorialProps)}
          subtitle={
            globalStats.autoDetectedCount > 0
              ? `${globalStats.autoDetectedCount} detectados na ementa`
              : 'Vinculados a bairros'
          }
          icon={<FileText className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          title="Cobranças em Aberto"
          value={String(globalStats.openReportsTotal)}
          subtitle="Relatos ativos no Voz da Rua"
          icon={<Megaphone className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          title="Bairros em Alerta"
          value={String(globalStats.alertNeighborhoods)}
          subtitle="Cobranças na rua vs baixa ação"
          icon={<AlertTriangle className="h-4 w-4" />}
          accent="amber"
        />
      </div>

      {/* View Switcher: Cards (mobile-first default) | Mapa Interativo | Comparar 2 Bairros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
          {[
            { id: 'cards' as const, label: 'Cards dos Bairros', icon: LayoutGrid },
            { id: 'mapa' as const, label: 'Mapa Interativo', icon: MapIcon },
            { id: 'comparar' as const, label: 'Comparar 2 Bairros', icon: Scale },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                viewTab === id
                  ? 'bg-white text-[#0F2942] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : viewTab === 'mapa' ? (
        <NeighborhoodMap items={allNeighborhoods.map((n) => n.metric)} />
      ) : viewTab === 'comparar' ? (
        /* ==================== COMPARE 2 NEIGHBORHOODS ==================== */
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Scale className="h-4 w-4 text-emerald-600" />
              Comparar Dois Bairros Lado a Lado
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare a atenção legislativa e as cobranças de rua entre duas regiões de São Gabriel.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-[#0F2942]"
            >
              {[...allNeighborhoods]
                .sort((a, b) => a.metric.name.localeCompare(b.metric.name, 'pt-BR'))
                .map((n) => (
                  <option key={n.metric.slug} value={n.metric.slug}>
                    {n.metric.name} ({n.metric.totalProps} proj. • {n.metric.totalReports} rua)
                  </option>
                ))}
            </select>
            <select
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-emerald-800"
            >
              {[...allNeighborhoods]
                .sort((a, b) => a.metric.name.localeCompare(b.metric.name, 'pt-BR'))
                .map((n) => (
                  <option key={n.metric.slug} value={n.metric.slug}>
                    {n.metric.name} ({n.metric.totalProps} proj. • {n.metric.totalReports} rua)
                  </option>
                ))}
            </select>
          </div>

          {compDataA && compDataB && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { data: compDataA, accent: 'border-[#0F2942]/30 bg-[#0F2942]/[0.02]', badge: 'bg-[#0F2942] text-white' },
                  { data: compDataB, accent: 'border-emerald-300/60 bg-emerald-50/30', badge: 'bg-emerald-700 text-white' },
                ].map(({ data, accent, badge }) => {
                  const m = data.metric
                  return (
                    <div key={m.slug} className={`rounded-2xl border p-4 space-y-3 ${accent}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge}`}>
                            {ZONE_LABELS[m.zone].label}
                          </span>
                          <h3 className="text-lg font-extrabold text-slate-900 mt-1">{m.name}</h3>
                        </div>
                        <Link
                          to={`/bairros/${m.slug}`}
                          className="text-xs font-bold text-[#0F2942] hover:underline inline-flex items-center gap-1"
                        >
                          Dossiê <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-white border border-slate-200/70 p-2.5">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">Proposições</span>
                          <strong className="text-lg text-slate-900">{m.totalProps}</strong>
                          <span className="block text-[10px] text-slate-500">
                            {m.normativeProps} PLs • {m.fiscalProps} fisc.
                          </span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/70 p-2.5">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">Leis Sancionadas</span>
                          <strong className="text-lg text-emerald-700">{m.enactedProps}</strong>
                          <span className="block text-[10px] text-slate-500">
                            {m.avgRelevance ? `IA média ${m.avgRelevance}/5` : 'Sem nota IA'}
                          </span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/70 p-2.5">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">Voz da Rua</span>
                          <strong className="text-lg text-amber-600">{m.totalReports}</strong>
                          <span className="block text-[10px] text-slate-500">
                            {m.openReports} abertos • {m.resolvedReports} res.
                          </span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/70 p-2.5">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">Vereadores</span>
                          <strong className="text-lg text-slate-900">{data.councilorsRanking.length}</strong>
                          <span className="block text-[10px] text-slate-500 truncate">
                            {m.topCouncilor ? m.topCouncilor.name : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600">
                        <span className="font-bold text-slate-800">Principal tema:</span>{' '}
                        {m.topTheme || 'Não identificado'}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Side-by-side comparison bar chart */}
              <div className="h-56 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      {
                        metrica: 'Total Projetos',
                        [compDataA.metric.name]: compDataA.metric.totalProps,
                        [compDataB.metric.name]: compDataB.metric.totalProps,
                      },
                      {
                        metrica: 'PLs / Leis',
                        [compDataA.metric.name]: compDataA.metric.normativeProps,
                        [compDataB.metric.name]: compDataB.metric.normativeProps,
                      },
                      {
                        metrica: 'Fiscalizações',
                        [compDataA.metric.name]: compDataA.metric.fiscalProps,
                        [compDataB.metric.name]: compDataB.metric.fiscalProps,
                      },
                      {
                        metrica: 'Voz da Rua',
                        [compDataA.metric.name]: compDataA.metric.totalReports,
                        [compDataB.metric.name]: compDataB.metric.totalReports,
                      },
                    ]}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="metrica" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip contentStyle={{ borderRadius: '12px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey={compDataA.metric.name} fill="#0F2942" radius={[4, 4, 0, 0]} />
                    <Bar dataKey={compDataB.metric.name} fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* ==================== CARDS VIEW (DEFAULT) ==================== */
        <>
          {/* Search + Quick Filters */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Encontre seu bairro, tema ou vereador (ex: Bom Fim, Cohab, saúde...)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
                />
              </div>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value as 'TODAS' | NeighborhoodZone)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="TODAS">Todas as regiões</option>
                <option value="centro">Centro</option>
                <option value="norte">Zona Norte</option>
                <option value="sul">Zona Sul</option>
                <option value="leste">Zona Leste</option>
                <option value="oeste">Zona Oeste</option>
                <option value="rural">Interior / Zona Rural</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                { id: 'projetos' as const, label: 'Mais Projetos' },
                { id: 'voz_da_rua' as const, label: 'Mais Cobranças (Voz da Rua)' },
                { id: 'alertas' as const, label: `Em Alerta (${globalStats.alertNeighborhoods})` },
                { id: 'leis' as const, label: 'Com PLs / Leis' },
                { id: 'rural' as const, label: 'Zona Rural / Interior' },
                { id: 'az' as const, label: 'Ordem A–Z' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setQuickFilter(f.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                    quickFilter === f.id
                      ? 'bg-[#0F2942] text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Neighborhood Cards Grid */}
          {filteredNeighborhoods.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center space-y-2">
              <MapPin className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                Nenhum bairro encontrado para este filtro.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setZoneFilter('TODAS')
                  setQuickFilter('projetos')
                }}
                className="text-xs font-bold text-[#0F2942] hover:underline"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
              {filteredNeighborhoods.map(({ metric: m }) => (
                <Link
                  key={m.slug}
                  to={`/bairros/${m.slug}`}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 hover:border-[#0F2942]/40 hover:shadow-sm active:scale-[0.99] transition-all flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            ZONE_LABELS[m.zone].color
                          }`}
                        >
                          {ZONE_LABELS[m.zone].label}
                        </span>
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900 group-hover:text-[#0F2942] mt-1 truncate">
                          {m.name}
                        </h3>
                      </div>
                      {m.isAttentionAlert ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                          <AlertTriangle className="h-3 w-3" /> Alerta
                        </span>
                      ) : m.enactedProps > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                          <CheckCircle2 className="h-3 w-3" /> {m.enactedProps}{' '}
                          {m.enactedProps === 1 ? 'Lei' : 'Leis'}
                        </span>
                      ) : null}
                    </div>

                    {/* Cross-data mini KPIs */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Câmara
                        </span>
                        <span className="text-base font-extrabold text-[#0F2942]">
                          {m.totalProps}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {m.normativeProps} PL • {m.fiscalProps} fisc.
                        </span>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Voz da Rua
                        </span>
                        <span
                          className={`text-base font-extrabold ${
                            m.openReports > 0 ? 'text-amber-600' : 'text-slate-700'
                          }`}
                        >
                          {m.totalReports}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {m.openReports} abertos • {m.resolvedReports} res.
                        </span>
                      </div>
                    </div>

                    {/* Top Theme & Top Councilor */}
                    <div className="space-y-1 text-[11px] text-slate-600">
                      {m.topTheme && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Tema:</span>
                          <span className="font-bold text-slate-700 truncate">{m.topTheme}</span>
                        </div>
                      )}
                      {m.topCouncilor && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Mais atuante:</span>
                          <span className="font-bold text-emerald-700 truncate">
                            {m.topCouncilor.name} ({m.topCouncilor.count}x)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#0F2942]">
                    <span>Abrir Dossiê do Bairro</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              ))}
            </div>
          )}

          {/* Top 10 Cross Chart */}
          {topChartData.length > 0 && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
              <div className="mb-3">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Top 10 Bairros: Ação na Câmara × Cobranças no Voz da Rua
                </h2>
                <p className="text-[11px] text-slate-500">
                  Comparativo visual entre proposições protocoladas e relatos cidadãos por localidade.
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                    />
                    <Tooltip contentStyle={{ borderRadius: '12px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Leis" name="PLs / Leis" stackId="p" fill="#0F2942" />
                    <Bar dataKey="Fiscalizacao" name="Fiscalização" stackId="p" fill="#10b981" />
                    <Bar dataKey="VozDaRua" name="Voz da Rua" fill="#f59e0b" radius={[0, 4, 4, 0]} />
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
