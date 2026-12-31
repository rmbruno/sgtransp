import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Megaphone,
  Plus,
  Search,
  MapPin,
  Clock,
  ThumbsUp,
  Share2,
  Check,
  AlertTriangle,
  Camera,
  X,
  Shield,
  CheckCircle2,
  FileText,
  Upload,
  Loader2,
  Info,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  History,
  ExternalLink,
  LocateFixed,
  Map as MapIcon,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CivicReport, CivicReportEvent, Councilor, Proposition } from '../types/database'
import { formatDateBR, getOrCreateVoterHash, normalizeName } from '../lib/format'
import { SG_NEIGHBORHOOD_NAMES, normalizeNeighborhoodName } from '../lib/neighborhoods'
import { uploadCivicReportPhoto } from '../lib/imageUpload'
import { StatCard } from '../components/StatCard'

const CATEGORIES: string[] = [
  'Buraco / Pavimentação',
  'Iluminação Pública',
  'Esgoto / Água / Alagamento',
  'Estrada Rural / Interior',
  'Saúde / Posto / Remédio',
  'Lixo / Terreno Baldio',
  'Trânsito / Sinalização',
  'Escola / Creche / Praça',
  'Outro Problema Urbano',
]

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Buraco / Pavimentação': ['buraco', 'patrolamento', 'pavimentacao', 'asfalto', 'calcamento', 'via', 'rua', 'tapa'],
  'Iluminação Pública': ['iluminacao', 'luminaria', 'lampada', 'poste', 'escuro', 'energia', 'led'],
  'Esgoto / Água / Alagamento': ['esgoto', 'bueiro', 'drenagem', 'alagamento', 'agua', 'valeta', 'saneamento'],
  'Estrada Rural / Interior': ['estrada', 'rural', 'interior', 'ponte', 'bueiro', 'patrolamento', 'cascalho'],
  'Saúde / Posto / Remédio': ['saude', 'posto', 'esf', 'ubs', 'medico', 'remedio', 'medicamento', 'hospital'],
  'Lixo / Terreno Baldio': ['lixo', 'entulho', 'limpeza', 'terreno', 'baldio', 'rocada', 'capina'],
  'Trânsito / Sinalização': ['transito', 'sinalizacao', 'faixa', 'quebra', 'lombada', 'semaforo', 'placa'],
  'Escola / Creche / Praça': ['escola', 'creche', 'praca', 'parque', 'quadra', 'iluminacao'],
  'Outro Problema Urbano': [],
}

const SG_NEIGHBORHOODS = SG_NEIGHBORHOOD_NAMES

const SEVERITY_META: Record<
  CivicReport['severity'],
  { label: string; color: string; defaultSla: number }
> = {
  critica: { label: 'Crítica', color: 'bg-rose-50 text-rose-800 border-rose-200', defaultSla: 5 },
  alta: { label: 'Alta', color: 'bg-orange-50 text-orange-800 border-orange-200', defaultSla: 15 },
  moderada: { label: 'Moderada', color: 'bg-amber-50 text-amber-900 border-amber-200', defaultSla: 30 },
  baixa: { label: 'Baixa', color: 'bg-slate-100 text-slate-700 border-slate-200', defaultSla: 45 },
}

const STATUS_META: Record<CivicReport['status'], { label: string; color: string }> = {
  recebido: { label: 'Em Moderação', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  publicado: { label: 'Em Aberto', color: 'bg-amber-50 text-amber-900 border-amber-200' },
  encaminhado: { label: 'Encaminhado na Câmara', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  em_execucao: { label: 'Em Execução', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  resolvido: { label: 'Resolvido', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  arquivado: { label: 'Arquivado', color: 'bg-slate-100 text-slate-500 border-slate-200' },
}

const FAQ_ITEMS = [
  {
    q: 'Preciso criar conta ou me identificar?',
    a: 'Não. O relato é 100% sem cadastro e anônimo por padrão. Se quiser receber retorno, pode informar nome ou WhatsApp — esses dados ficam ocultos do público (protegidos pela LGPD) e visíveis apenas à moderação.',
  },
  {
    q: 'Por que meu relato não aparece imediatamente no mural?',
    a: 'Para proteger a privacidade de moradores e evitar spam, fotos com rostos/placas ou conteúdos impróprios, todo relato passa por uma moderação rápida. Você já recebe o protocolo na hora e pode acompanhar o andamento na barra de consulta.',
  },
  {
    q: 'Quem define a gravidade e o prazo cívico?',
    a: 'A equipe de moderação define a gravidade (Crítica 5d, Alta 15d, Moderada 30d ou Baixa 45d) na aprovação, garantindo critérios técnicos padronizados para toda a cidade.',
  },
  {
    q: 'Como funciona o cruzamento com a Câmara Municipal?',
    a: 'Cruzamos automaticamente o bairro, rua e problema relatado com as 3.276 proposições oficiais da Câmara (Indicações, Pedidos de Informação e PLs). Se já houve um pedido anterior de algum vereador, mostramos a data e o documento oficial!',
  },
]

type PropMatchLite = Pick<
  Proposition,
  'id' | 'proposition_type' | 'number' | 'year' | 'presentation_date' | 'author_name' | 'summary' | 'neighborhood' | 'source_url'
>

const STOPWORDS = new Set([
  'para', 'como', 'mais', 'muito', 'esta', 'este', 'pela', 'pelo', 'entre', 'sobre',
  'onde', 'esta', 'com', 'sem', 'das', 'dos', 'que', 'uma', 'rua', 'avenida', 'bairro',
  'prox', 'proximo', 'frente', 'esquina', 'numero', 'sao', 'gabriel',
])

function findSimilarChamberRecords(
  neighborhood: string,
  addressRef: string,
  category: string,
  description: string,
  allProps: PropMatchLite[]
): PropMatchLite[] {
  const normBairro = normalizeName(neighborhood)
  const streetTokens = normalizeName(addressRef)
    .split(' ')
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t))
  const descTokens = normalizeName(description)
    .split(' ')
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t))
  const catKeywords = CATEGORY_KEYWORDS[category] || []

  if (!normBairro && streetTokens.length === 0) return []

  const scored: { prop: PropMatchLite; score: number }[] = []
  for (const p of allProps) {
    const hay = normalizeName(`${p.neighborhood || ''} ${p.summary}`)
    let score = 0

    const bairroMatch =
      normBairro &&
      normBairro !== 'outro bairro localidade' &&
      (normalizeName(p.neighborhood || '') === normBairro || hay.includes(normBairro))
    if (bairroMatch) score += 3

    let streetHits = 0
    for (const tok of streetTokens) {
      if (hay.includes(tok)) streetHits++
    }
    if (streetHits > 0) score += streetHits * 3

    const catHit = catKeywords.some((kw) => hay.includes(kw))
    if (catHit) score += 2

    const descHits = descTokens.filter((tok) => hay.includes(tok)).length
    if (descHits > 0) score += Math.min(3, descHits)

    // Require strong relevance: either same neighborhood + topic/street, or direct street match + topic
    if ((bairroMatch && (catHit || streetHits > 0 || descHits > 0)) || (streetHits >= 1 && (catHit || descHits >= 1))) {
      scored.push({ prop: p, score })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || String(b.prop.presentation_date || '').localeCompare(String(a.prop.presentation_date || '')))
    .slice(0, 3)
    .map((x) => x.prop)
}

function daysOpen(createdAt: string, resolvedAt?: string | null): number {
  const start = new Date(createdAt).getTime()
  const end = resolvedAt ? new Date(resolvedAt).getTime() : Date.now()
  return Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24)))
}

export function VozDaRuaPage() {
  const [searchParams] = useSearchParams()
  const [reports, setReports] = useState<CivicReport[]>([])
  const [eventsByReport, setEventsByReport] = useState<Map<string, CivicReportEvent[]>>(new Map())
  const [expandedTimelineId, setExpandedTimelineId] = useState<string | null>(null)
  const [myConfirmations, setMyConfirmations] = useState<Set<string>>(new Set())
  const [myResFlags, setMyResFlags] = useState<Set<string>>(new Set())
  const [councilors, setCouncilors] = useState<Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>[]>([])
  const [propositions, setPropositions] = useState<PropMatchLite[]>([])
  const [loading, setLoading] = useState(true)
  const [showFaq, setShowFaq] = useState(false)

  // Filters
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ABERTOS' | 'VENCIDOS' | 'ENCAMINHADOS' | 'RESOLVIDOS'>('TODOS')
  const [bairroFilter, setBairroFilter] = useState('TODOS')
  const [categoryFilter, setCategoryFilter] = useState('TODAS')
  const [search, setSearch] = useState('')

  // Protocol Lookup
  const [protocolQuery, setProtocolQuery] = useState('')
  const [protocolResult, setProtocolResult] = useState<Partial<CivicReport> | null>(null)
  const [protocolErr, setProtocolErr] = useState<string | null>(null)
  const [searchingProtocol, setSearchingProtocol] = useState(false)

  // Full-Screen New Report Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [category, setCategory] = useState(CATEGORIES[0])
  const [neighborhood, setNeighborhood] = useState('Centro')
  const [addressRef, setAddressRef] = useState('')
  const [description, setDescription] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(true)
  const [reporterName, setReporterName] = useState('')
  const [reporterPhone, setReporterPhone] = useState('')
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [reportCoords, setReportCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [capturingGps, setCapturingGps] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitErr, setSubmitErr] = useState<string | null>(null)
  const [createdProtocol, setCreatedProtocol] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const voterHash = getOrCreateVoterHash()

  async function loadData() {
    setLoading(true)
    const [rRes, confRes, flagRes, evRes, cRes, pRes] = await Promise.all([
      supabase
        .from('civic_reports')
        .select('*')
        .eq('is_approved', true)
        .order('confirmations_count', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('civic_report_confirmations').select('report_id').eq('voter_hash', voterHash),
      supabase.from('civic_report_resolution_flags').select('report_id').eq('voter_hash', voterHash),
      supabase.from('civic_report_events').select('*').order('created_at', { ascending: true }).limit(1000),
      supabase.from('councilors').select('id, parliamentary_name, slug, party'),
      supabase
        .from('propositions')
        .select('id, proposition_type, number, year, presentation_date, author_name, summary, neighborhood, source_url')
        .in('category', ['expediente', 'fiscalizacao', 'normativa'])
        .not('proposition_type', 'ilike', '%Justificativa%')
        .order('presentation_date', { ascending: false })
        .limit(1200),
    ])
    setReports((rRes.data as CivicReport[]) || [])
    setMyConfirmations(new Set((confRes.data || []).map((x: { report_id: string }) => x.report_id)))
    setMyResFlags(new Set((flagRes.data || []).map((x: { report_id: string }) => x.report_id)))
    const evMap = new Map<string, CivicReportEvent[]>()
    for (const ev of (evRes.data as CivicReportEvent[]) || []) {
      const list = evMap.get(ev.report_id) || []
      list.push(ev)
      evMap.set(ev.report_id, list)
    }
    setEventsByReport(evMap)
    setCouncilors((cRes.data as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>[]) || [])
    setPropositions((pRes.data as PropMatchLite[]) || [])
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  // Auto-open protocol (?protocolo=SG-2026-0001) or pre-select neighborhood (?bairro=Bom%20Fim&novo=1)
  useEffect(() => {
    const protoParam = searchParams.get('protocolo')
    if (protoParam && protoParam.trim().length >= 6) {
      const clean = protoParam.trim().toUpperCase()
      setProtocolQuery(clean)
      setSearch(clean)
      supabase.rpc('lookup_civic_report_by_protocol', { p_protocol: clean }).then(({ data }) => {
        const row = Array.isArray(data) ? data[0] : data
        if (row) setProtocolResult(row as Partial<CivicReport>)
      })
    }

    const bairroParam = searchParams.get('bairro')
    if (bairroParam && bairroParam.trim()) {
      const norm = normalizeNeighborhoodName(bairroParam.trim()) || bairroParam.trim()
      if (SG_NEIGHBORHOODS.includes(norm)) {
        setBairroFilter(norm)
        setNeighborhood(norm)
      }
      if (searchParams.get('novo') === '1') {
        setCreatedProtocol(null)
        setModalOpen(true)
      }
    }
  }, [searchParams])

  // Live cross-reference inside the submission modal as the citizen types neighborhood/street/problem
  const liveChamberMatches = useMemo(() => {
    if (!modalOpen) return []
    if (addressRef.trim().length < 3 && description.trim().length < 6) return []
    return findSimilarChamberRecords(neighborhood, addressRef, category, description, propositions)
  }, [modalOpen, neighborhood, addressRef, category, description, propositions])

  const councilorMap = useMemo(() => {
    const m = new Map<string, Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>>()
    councilors.forEach((c) => m.set(c.id, c))
    return m
  }, [councilors])

  const propMap = useMemo(() => {
    const m = new Map<string, PropMatchLite>()
    propositions.forEach((p) => m.set(p.id, p))
    return m
  }, [propositions])

  const leaderboard = useMemo(() => {
    const byBairro = new Map<string, number>()
    const byCouncilor = new Map<string, { id: string; name: string; slug: string; party: string; total: number; resolved: number }>()
    for (const r of reports) {
      if (['publicado', 'encaminhado', 'em_execucao'].includes(r.status)) {
        byBairro.set(r.neighborhood, (byBairro.get(r.neighborhood) || 0) + 1)
      }
      if (r.linked_councilor_id) {
        const c = councilorMap.get(r.linked_councilor_id)
        if (c) {
          const cur = byCouncilor.get(c.id) || {
            id: c.id,
            name: c.parliamentary_name,
            slug: c.slug,
            party: c.party,
            total: 0,
            resolved: 0,
          }
          cur.total++
          if (r.status === 'resolvido') cur.resolved++
          byCouncilor.set(c.id, cur)
        }
      }
    }
    return {
      topBairros: Array.from(byBairro.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
      topCouncilors: Array.from(byCouncilor.values())
        .sort((a, b) => b.total - a.total || b.resolved - a.resolved)
        .slice(0, 5),
    }
  }, [reports, councilorMap])

  const kpis = useMemo(() => {
    const open = reports.filter((r) => ['publicado', 'encaminhado', 'em_execucao'].includes(r.status))
    const overdue = open.filter((r) => daysOpen(r.created_at) > r.sla_days)
    const forwarded = reports.filter((r) => r.status === 'encaminhado' || Boolean(r.linked_councilor_id))
    const resolved = reports.filter((r) => r.status === 'resolvido')
    return {
      open: open.length,
      overdue: overdue.length,
      forwarded: forwarded.length,
      resolved: resolved.length,
    }
  }, [reports])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return reports.filter((r) => {
      const isOpen = ['publicado', 'encaminhado', 'em_execucao'].includes(r.status)
      const isOverdue = isOpen && daysOpen(r.created_at) > r.sla_days
      if (statusFilter === 'ABERTOS' && !isOpen) return false
      if (statusFilter === 'VENCIDOS' && !isOverdue) return false
      if (statusFilter === 'ENCAMINHADOS' && r.status !== 'encaminhado' && !r.linked_councilor_id) return false
      if (statusFilter === 'RESOLVIDOS' && r.status !== 'resolvido') return false
      if (bairroFilter !== 'TODOS' && r.neighborhood !== bairroFilter) return false
      if (categoryFilter !== 'TODAS' && r.category !== categoryFilter) return false
      if (
        q &&
        !r.protocol.toLowerCase().includes(q) &&
        !r.description.toLowerCase().includes(q) &&
        !r.address_reference.toLowerCase().includes(q) &&
        !r.neighborhood.toLowerCase().includes(q) &&
        !r.category.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [reports, statusFilter, bairroFilter, categoryFilter, search])

  async function handleProtocolSearch(e: FormEvent) {
    e.preventDefault()
    const clean = protocolQuery.trim().toUpperCase()
    if (!clean) return
    setSearchingProtocol(true)
    setProtocolErr(null)
    setProtocolResult(null)
    const { data, error } = await supabase.rpc('lookup_civic_report_by_protocol', { p_protocol: clean })
    if (error || !data || (Array.isArray(data) && data.length === 0)) {
      setProtocolErr('Protocolo não encontrado. Verifique o código (ex: SG-2026-0001).')
    } else {
      const row = Array.isArray(data) ? data[0] : data
      setProtocolResult(row as Partial<CivicReport>)
    }
    setSearchingProtocol(false)
  }

  async function handleFlagResolved(reportId: string) {
    if (myResFlags.has(reportId)) return
    const { error } = await supabase.from('civic_report_resolution_flags').insert({
      report_id: reportId,
      voter_hash: voterHash,
    })
    if (!error) {
      setMyResFlags((prev) => new Set(prev).add(reportId))
      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId
            ? { ...r, resolution_flag_count: (r.resolution_flag_count || 0) + 1 }
            : r
        )
      )
    }
  }

  async function handleConfirm(reportId: string) {
    if (myConfirmations.has(reportId)) return
    const { error } = await supabase.from('civic_report_confirmations').insert({
      report_id: reportId,
      voter_hash: voterHash,
    })
    if (!error) {
      setMyConfirmations((prev) => new Set(prev).add(reportId))
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, confirmations_count: r.confirmations_count + 1 } : r))
      )
    }
  }

  function handleFileChange(files: FileList | null) {
    if (!files) return
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'))
    setSelectedFiles((prev) => [...prev, ...arr].slice(0, 2))
  }

  async function handleSubmitReport(e: FormEvent) {
    e.preventDefault()
    setSubmitErr(null)
    // Anti-spam cooldown (120 seconds between submissions per browser)
    const lastSubmit = Number(localStorage.getItem('sg_voz_last_submit') || '0')
    const waitSec = Math.ceil((lastSubmit + 120_000 - Date.now()) / 1000)
    if (waitSec > 0) {
      setSubmitErr(`Aguarde ${waitSec} segundos antes de enviar outro relato (proteção anti-spam).`)
      return
    }
    if (addressRef.trim().length < 4 || description.trim().length < 10) {
      setSubmitErr('Informe o endereço/referência e descreva o problema com pelo menos 10 caracteres.')
      return
    }
    setSubmitting(true)
    try {
      const uploadedUrls: string[] = []
      for (const file of selectedFiles.slice(0, 2)) {
        const url = await uploadCivicReportPhoto(file, 'submissions')
        uploadedUrls.push(url)
      }

      // Severity and SLA are finalized by the Admin upon approval (defaults to moderada/30d while pending)
      const { data, error } = await supabase.rpc('submit_civic_report', {
        p_category: category,
        p_severity: 'moderada',
        p_sla_days: 30,
        p_neighborhood: neighborhood,
        p_address_reference: addressRef.trim(),
        p_description: description.trim(),
        p_photo_urls: uploadedUrls,
        p_is_anonymous: isAnonymous,
        p_reporter_name: isAnonymous ? null : reporterName.trim() || null,
        p_reporter_phone: isAnonymous ? null : reporterPhone.trim() || null,
        p_reporter_email: null,
        p_latitude: reportCoords?.lat ?? null,
        p_longitude: reportCoords?.lng ?? null,
      })

      if (error) throw error
      localStorage.setItem('sg_voz_last_submit', String(Date.now()))
      const row = Array.isArray(data) ? data[0] : data
      setCreatedProtocol(row?.protocol || 'SG-2026-0001')
      setAddressRef('')
      setDescription('')
      setSelectedFiles([])
      setReportCoords(null)
      setReporterName('')
      setReporterPhone('')
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Erro ao enviar relato. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleShareReport(r: CivicReport) {
    const days = daysOpen(r.created_at, r.resolved_at)
    const directLink = `${window.location.origin}/voz-da-rua?protocolo=${encodeURIComponent(r.protocol)}`
    const lines = [
      `📢 *Voz da Rua — SG Transparente (${r.protocol})*`,
      `📍 *${r.neighborhood}* — ${r.address_reference}`,
      `⚠️ Categoria: ${r.category} (Gravidade: ${SEVERITY_META[r.severity].label})`,
      r.status === 'resolvido'
        ? `✅ Status: Resolvido em ${days} dias`
        : `⏱️ Em aberto há *${days} ${days === 1 ? 'dia' : 'dias'}* (prazo cívico: ${r.sla_days}d) • ${r.confirmations_count} confirmações`,
      '',
      `📝 ${r.description}`,
      '',
      `Acompanhe e confirme (+1) direto no relato: ${directLink}`,
    ]
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopiedId(r.id)
    setTimeout(() => setCopiedId(null), 2500)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
      {/* Hero Header */}
      <div className="rounded-3xl bg-[#0F2942] text-white p-5 sm:p-7 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.22),_transparent_60%)]" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300 mb-2.5">
              <Megaphone className="h-3.5 w-3.5" />
              Voz da Rua • Cobrança Urbana em São Gabriel
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Relate problemas do seu bairro e acompanhe a cobrança.
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
              Sem cadastro, anônimo ou identificado, com até 2 fotos, protocolo de acompanhamento,
              cruzamento automático com pedidos anteriores na Câmara e relógio de prazo cívico.
            </p>
            <div className="mt-3">
              <Link
                to="/mapa"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                <MapIcon className="h-3.5 w-3.5 text-emerald-300" />
                Abrir Mapa 3D de São Gabriel
              </Link>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedProtocol(null)
              setSubmitErr(null)
              setModalOpen(true)
            }}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 px-5 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg active:scale-95 transition-all shrink-0"
          >
            <Plus className="h-4 w-4" />
            Relatar Problema (20s)
          </button>
        </div>
      </div>

      {/* Citizen Guide / FAQ ("Como Funciona o Voz da Rua?") */}
      <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
        <button
          type="button"
          onClick={() => setShowFaq((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-emerald-700 shrink-0" />
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-emerald-950">
                Como funciona o Voz da Rua? (Principais dúvidas)
              </h2>
              <p className="text-[11px] text-emerald-900/80">
                Entenda o anonimato, a moderação rápida, o prazo e o cruzamento com a Câmara
              </p>
            </div>
          </div>
          <span className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 shrink-0">
            {showFaq ? 'Ocultar' : 'Ler guia'}
            {showFaq ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </span>
        </button>

        {showFaq && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className="rounded-xl bg-white border border-emerald-200/70 p-3 text-xs space-y-1">
                <p className="font-extrabold text-[#0F2942]">{item.q}</p>
                <p className="text-slate-600 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Em Aberto"
          value={loading ? '—' : String(kpis.open)}
          subtitle="Aguardando solução"
          icon={<Megaphone className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Prazo Vencido"
          value={loading ? '—' : String(kpis.overdue)}
          subtitle="Passaram do prazo cívico"
          icon={<AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
        <StatCard
          title="Na Câmara"
          value={loading ? '—' : String(kpis.forwarded)}
          subtitle="Com vereador / indicação"
          icon={<FileText className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Resolvidos"
          value={loading ? '—' : String(kpis.resolved)}
          subtitle="Demandas concluídas"
          icon={<CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
      </div>

      {/* Protocol Lookup Bar */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
        <form onSubmit={handleProtocolSearch} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={protocolQuery}
              onChange={(e) => setProtocolQuery(e.target.value)}
              placeholder="Acompanhe seu protocolo (ex: SG-2026-0001)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchingProtocol || !protocolQuery.trim()}
            className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#163a5c] disabled:opacity-50"
          >
            {searchingProtocol ? 'Consultando...' : 'Consultar Protocolo'}
          </button>
        </form>
        {protocolErr && <p className="text-xs font-semibold text-rose-700">{protocolErr}</p>}
        {protocolResult && (
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-[#0F2942]">{protocolResult.protocol}</span>
              <span className="rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                {STATUS_META[(protocolResult.status as CivicReport['status']) || 'recebido']?.label}
              </span>
            </div>
            <p className="font-semibold text-slate-800">
              {protocolResult.category} • {protocolResult.neighborhood} ({protocolResult.address_reference})
            </p>
            <p className="text-slate-600">{protocolResult.description}</p>
            {!protocolResult.is_approved && (
              <p className="text-[11px] text-amber-800 font-semibold pt-1">
                Seu relato foi recebido e está na fila rápida de moderação (onde a gravidade e o prazo cívico serão definidos) antes de ir ao mural público.
              </p>
            )}
            {protocolResult.resolution_note && (
              <p className="text-[11px] text-emerald-800 font-semibold pt-1">
                Atualização: {protocolResult.resolution_note}
              </p>
            )}
            {protocolResult.id && (eventsByReport.get(protocolResult.id) || []).length > 0 && (
              <div className="pt-2 mt-2 border-t border-emerald-200/70 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase text-emerald-900">
                  Linha do Tempo do Protocolo
                </p>
                <ol className="space-y-1.5 border-l-2 border-emerald-300 pl-3 ml-1">
                  {(eventsByReport.get(protocolResult.id) || []).map((ev) => (
                    <li key={ev.id} className="text-[11px]">
                      <span className="font-bold text-slate-800">{formatDateBR(ev.created_at)}:</span>{' '}
                      <span className="text-slate-600">{ev.note}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Placar de Bairros & Vereadores que Abraçam Demandas */}
      {!loading && (leaderboard.topBairros.length > 0 || leaderboard.topCouncilors.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {leaderboard.topBairros.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5">
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Bairros com Mais Cobranças em Aberto
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {leaderboard.topBairros.map(([name, count]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setBairroFilter(bairroFilter === name ? 'TODOS' : name)}
                    className={`rounded-full px-3 py-1 text-xs font-bold border transition-colors ${
                      bairroFilter === name
                        ? 'bg-[#0F2942] text-white border-[#0F2942]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {name} ({count})
                  </button>
                ))}
              </div>
            </div>
          )}
          {leaderboard.topCouncilors.length > 0 && (
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2.5">
              <h2 className="text-xs sm:text-sm font-extrabold text-emerald-950">
                Vereadores Acompanhando Demandas da Rua
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {leaderboard.topCouncilors.map((c) => (
                  <Link
                    key={c.id}
                    to={`/vereadores/${c.slug}`}
                    className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-xs font-bold text-slate-800 hover:border-[#0F2942]"
                  >
                    {c.name} ({c.party}):{' '}
                    <span className="text-emerald-700">
                      {c.total} {c.total === 1 ? 'demanda' : 'demandas'}
                    </span>
                    {c.resolved > 0 ? ` • ${c.resolved} ✓` : ''}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Filter Pills + Search */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'TODOS' as const, label: `Todos (${reports.length})` },
            { id: 'ABERTOS' as const, label: `Em Aberto (${kpis.open})` },
            { id: 'VENCIDOS' as const, label: `Prazo Vencido (${kpis.overdue})` },
            { id: 'ENCAMINHADOS' as const, label: `Na Câmara (${kpis.forwarded})` },
            { id: 'RESOLVIDOS' as const, label: `Resolvidos (${kpis.resolved})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                statusFilter === pill.id
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar rua, problema ou protocolo..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <select
            value={bairroFilter}
            onChange={(e) => setBairroFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODOS">Todos os bairros</option>
            {SG_NEIGHBORHOODS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
          >
            <option value="TODAS">Todas as categorias</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Public Reports Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-56 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <Megaphone className="h-10 w-10 text-slate-300 mx-auto" />
          <p className="text-sm font-extrabold text-slate-800">
            Nenhum relato publicado neste filtro ainda.
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Seja o primeiro a registrar um problema no seu bairro! Assim que aprovado na moderação
            rápida, ele aparece aqui para toda a cidade acompanhar e cobrar.
          </p>
          <button
            type="button"
            onClick={() => {
              setCreatedProtocol(null)
              setModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Fazer Primeiro Relato
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((r) => {
            const sev = SEVERITY_META[r.severity] || SEVERITY_META.moderada
            const st = STATUS_META[r.status] || STATUS_META.publicado
            const days = daysOpen(r.created_at, r.resolved_at)
            const isOverdue = r.status !== 'resolvido' && r.status !== 'arquivado' && days > r.sla_days
            const linkedC = r.linked_councilor_id ? councilorMap.get(r.linked_councilor_id) : null
            const linkedP = r.linked_proposition_id ? propMap.get(r.linked_proposition_id) : null
            const autoChamberHistory = !linkedP
              ? findSimilarChamberRecords(r.neighborhood, r.address_reference, r.category, r.description, propositions)[0] || null
              : null
            const confirmed = myConfirmations.has(r.id)

            return (
              <article
                key={r.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#0F2942]">
                        {r.protocol}
                      </span>
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${sev.color}`}>
                        Gravidade: {sev.label}
                      </span>
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${st.color}`}>
                        {st.label}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">{formatDateBR(r.created_at)}</span>
                  </div>

                  {/* Location + Category */}
                  <div>
                    <p className="text-xs font-extrabold text-emerald-700">{r.category}</p>
                    <p className="text-sm font-bold text-slate-900 flex items-start gap-1 mt-0.5">
                      <MapPin className="h-4 w-4 text-[#0F2942] shrink-0 mt-0.5" />
                      <span>
                        {r.neighborhood} — {r.address_reference}
                      </span>
                    </p>
                  </div>

                  {/* Civic SLA Clock */}
                  <div
                    className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                      r.status === 'resolvido'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        : isOverdue
                          ? 'bg-rose-50 text-rose-900 border border-rose-200'
                          : 'bg-slate-50 text-slate-700 border border-slate-200/70'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      {r.status === 'resolvido'
                        ? `Resolvido em ${days} ${days === 1 ? 'dia' : 'dias'}`
                        : `Em aberto há ${days} ${days === 1 ? 'dia' : 'dias'}`}
                    </span>
                    <span className="text-[10px] font-extrabold uppercase">
                      {r.status === 'resolvido'
                        ? 'Concluído'
                        : isOverdue
                          ? `Vencido (+${days - r.sla_days}d)`
                          : `Prazo cívico: ${r.sla_days}d`}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{r.description}</p>

                  {/* Automatic Historical Match in Câmara Records */}
                  {autoChamberHistory && (
                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs space-y-1">
                      <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-amber-900">
                        <History className="h-3.5 w-3.5" />
                        Registro anterior encontrado na Câmara ({formatDateBR(autoChamberHistory.presentation_date)})
                      </p>
                      <p className="text-slate-800 font-semibold">
                        {autoChamberHistory.proposition_type} nº {autoChamberHistory.number}/{autoChamberHistory.year}{' '}
                        — <span className="text-[#0F2942]">{autoChamberHistory.author_name}</span>
                      </p>
                      <p className="text-[11px] text-slate-600 line-clamp-2">{autoChamberHistory.summary}</p>
                      <div className="flex items-center gap-3 pt-0.5">
                        <Link
                          to={`/proposicoes/${autoChamberHistory.id}`}
                          className="text-[11px] font-bold text-[#0F2942] underline"
                        >
                          Ver pedido no SG Transparente
                        </Link>
                        {autoChamberHistory.source_url && (
                          <a
                            href={autoChamberHistory.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-900 hover:underline"
                          >
                            Documento oficial <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Photos (Before / After comparison when resolved) */}
                  {(r.photo_urls?.length > 0 || r.photo_after_url) && (
                    <div className="grid grid-cols-2 gap-2">
                      {(r.photo_urls || []).slice(0, r.photo_after_url ? 1 : 2).map((url, idx) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative block rounded-xl overflow-hidden border border-slate-200 aspect-[4/3] bg-slate-100"
                        >
                          <img
                            src={url}
                            alt={`Foto ${idx + 1} do relato ${r.protocol}`}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {r.photo_after_url && (
                            <span className="absolute bottom-1.5 left-1.5 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Antes
                            </span>
                          )}
                        </a>
                      ))}
                      {r.photo_after_url && (
                        <a
                          href={r.photo_after_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative block rounded-xl overflow-hidden border border-emerald-300 aspect-[4/3] bg-slate-100"
                        >
                          <img
                            src={r.photo_after_url}
                            alt={`Solução do relato ${r.protocol}`}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1.5 left-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Depois ✓
                          </span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* Linked Councilor / Proposition */}
                  {(linkedC || linkedP || r.resolution_note) && (
                    <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3 text-xs space-y-1">
                      {linkedC && (
                        <p className="text-sky-950">
                          <strong>Vereador acompanhando:</strong>{' '}
                          <Link
                            to={`/vereadores/${linkedC.slug}`}
                            className="font-extrabold text-[#0F2942] underline"
                          >
                            {linkedC.parliamentary_name} ({linkedC.party})
                          </Link>
                        </p>
                      )}
                      {linkedP && (
                        <p className="text-sky-950">
                          <strong>Pedido oficial na Câmara ({formatDateBR(linkedP.presentation_date)}):</strong>{' '}
                          <Link
                            to={`/proposicoes/${linkedP.id}`}
                            className="font-bold text-emerald-800 underline"
                          >
                            {linkedP.proposition_type} nº {linkedP.number}/{linkedP.year}
                          </Link>
                        </p>
                      )}
                      {r.resolution_note && (
                        <p className="text-slate-700">
                          <strong>Retorno:</strong> {r.resolution_note}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Expandable Visual Timeline */}
                {(eventsByReport.get(r.id) || []).length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTimelineId((cur) => (cur === r.id ? null : r.id))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#0F2942]"
                    >
                      <History className="h-3 w-3" />
                      {expandedTimelineId === r.id
                        ? 'Ocultar linha do tempo'
                        : `Linha do tempo (${(eventsByReport.get(r.id) || []).length} etapas)`}
                    </button>
                    {expandedTimelineId === r.id && (
                      <ol className="mt-2 space-y-1.5 border-l-2 border-emerald-300 pl-3 ml-1.5">
                        {(eventsByReport.get(r.id) || []).map((ev) => (
                          <li key={ev.id} className="text-[11px]">
                            <span className="font-bold text-slate-800">
                              {formatDateBR(ev.created_at)}:
                            </span>{' '}
                            <span className="text-slate-600">{ev.note}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                {/* Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={confirmed}
                      onClick={() => handleConfirm(r.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                        confirmed
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 active:scale-95'
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      {confirmed ? 'Confirmado' : 'Eu também vejo isso'} ({r.confirmations_count})
                    </button>
                    {r.status !== 'resolvido' && (
                      <button
                        type="button"
                        disabled={myResFlags.has(r.id)}
                        onClick={() => handleFlagResolved(r.id)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                          myResFlags.has(r.id)
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : 'bg-white text-slate-500 border-slate-200 hover:text-emerald-700 hover:border-emerald-300'
                        }`}
                        title="Avisar a moderação que o problema já foi consertado"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {myResFlags.has(r.id) ? 'Sinalizado!' : 'Já foi resolvido?'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleShareReport(r)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900"
                  >
                    {copiedId === r.id ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                    {copiedId === r.id ? 'Copiado!' : 'Cobrar no WhatsApp'}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Disclaimer */}
      <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-[11px] text-slate-500 flex items-start gap-2">
        <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
        <span>
          O <strong>Voz da Rua</strong> é uma ferramenta cívica independente de visibilidade pública e
          acompanhamento comunitário. Ele não substitui o protocolo legal da Ouvidoria da Prefeitura
          ou da Câmara Municipal, mas facilita a cobrança transparente junto aos vereadores.
        </span>
      </div>

      {/* FULL-SCREEN RESPONSIVE MODAL: Submit New Report */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          {/* Sticky Top Bar */}
          <div className="sticky top-0 bg-[#0F2942] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 z-10 shadow-sm">
            <div className="mx-auto max-w-3xl w-full flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold">Relatar Problema na Rua</h2>
                <p className="text-[11px] text-slate-300">
                  Sem cadastro • Até 2 fotos • Gravidade definida pela moderação
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-white"
                aria-label="Fechar formulário"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 bg-slate-50/70">
            <div className="mx-auto max-w-3xl w-full">
              {createdProtocol ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-5 shadow-xs">
                  <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto" />
                  <div>
                    <p className="text-xs font-bold uppercase text-emerald-700">Relato Registrado!</p>
                    <p className="text-3xl font-mono font-extrabold text-[#0F2942] mt-1">
                      {createdProtocol}
                    </p>
                    <p className="text-sm text-slate-600 mt-3 leading-relaxed max-w-lg mx-auto">
                      Guarde este protocolo para acompanhar o andamento. Seu relato passou para a{' '}
                      <strong>moderação rápida</strong> (onde a gravidade e o prazo serão definidos)
                      e entrará no mural público assim que aprovado.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(createdProtocol)
                        setCopiedId('modal-proto')
                        setTimeout(() => setCopiedId(null), 2000)
                      }}
                      className="rounded-xl bg-[#0F2942] px-5 py-3 text-xs font-bold text-white"
                    >
                      {copiedId === 'modal-proto' ? 'Protocolo Copiado!' : 'Copiar Protocolo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProtocolQuery(createdProtocol)
                        setModalOpen(false)
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs font-bold text-slate-700"
                    >
                      Voltar para o Voz da Rua
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  id="voz-da-rua-form"
                  onSubmit={handleSubmitReport}
                  className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-7 space-y-5 shadow-xs"
                >
                  {submitErr && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800">
                      {submitErr}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Categoria do Problema *
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Bairro / Localidade *
                      </label>
                      <select
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
                      >
                        {SG_NEIGHBORHOODS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Rua / Ponto de Referência *
                      </label>
                      <button
                        type="button"
                        disabled={capturingGps}
                        onClick={() => {
                          if (!navigator.geolocation) return
                          setCapturingGps(true)
                          navigator.geolocation.getCurrentPosition(
                            (pos) => {
                              setReportCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude })
                              setCapturingGps(false)
                            },
                            () => setCapturingGps(false),
                            { enableHighAccuracy: true, timeout: 8000 }
                          )
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                          reportCoords
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <LocateFixed className={`h-3 w-3 ${capturingGps ? 'animate-spin' : ''}`} />
                        {reportCoords
                          ? 'GPS marcado no Mapa 3D ✓'
                          : capturingGps
                            ? 'Buscando GPS...'
                            : 'Marcar GPS (opcional)'}
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={addressRef}
                      onChange={(e) => setAddressRef(e.target.value)}
                      placeholder="Ex: Rua Cel. Soares, próximo ao nº 320 / esquina com..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Descreva o problema *
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Conte há quanto tempo está assim e qual o impacto para os moradores..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
                    />
                  </div>

                  {/* LIVE CROSS-REFERENCE: Existing Câmara Records for the Same Neighborhood/Street */}
                  {liveChamberMatches.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
                      <div className="flex items-start gap-2">
                        <History className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-950">
                          <p className="font-extrabold">
                            Já existem {liveChamberMatches.length}{' '}
                            {liveChamberMatches.length === 1 ? 'registro anterior' : 'registros anteriores'} na
                            Câmara para {neighborhood} / tema semelhante!
                          </p>
                          <p className="text-amber-900/80 mt-0.5">
                            Você pode continuar enviando seu relato para reforçar que o problema ainda
                            não foi resolvido — o sistema destacará esse histórico no mural.
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        {liveChamberMatches.map((m) => (
                          <div
                            key={m.id}
                            className="rounded-xl bg-white border border-amber-200/80 px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="font-bold text-[#0F2942]">
                                {m.proposition_type} nº {m.number}/{m.year} ({m.author_name})
                              </span>
                              <span className="text-[10px] font-bold text-amber-800">
                                {formatDateBR(m.presentation_date)}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{m.summary}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Up to 2 Photos */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Fotos do local (opcional — até 2 imagens)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs flex items-center gap-2"
                        >
                          <Camera className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="max-w-[160px] truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-600 hover:text-rose-800"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      {selectedFiles.length < 2 && (
                        <label className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:border-[#0F2942] px-4 py-2.5 text-xs font-bold text-slate-700 cursor-pointer">
                          <Upload className="h-4 w-4" />
                          Adicionar Foto ({selectedFiles.length}/2)
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              handleFileChange(e.target.files)
                              e.target.value = ''
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Privacidade automática: as fotos são comprimidas no seu aparelho e têm dados
                      EXIF/GPS removidos antes do envio. Evite fotografar rostos ou placas.
                    </p>
                  </div>

                  {/* Anonymous vs Identified Toggle */}
                  <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="h-4 w-4 rounded accent-emerald-600"
                      />
                      <Shield className="h-4 w-4 text-emerald-700" />
                      Enviar de forma 100% anônima
                    </label>
                    {!isAnonymous && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <input
                          type="text"
                          value={reporterName}
                          onChange={(e) => setReporterName(e.target.value)}
                          placeholder="Seu nome (oculto do público)"
                          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                        />
                        <input
                          type="text"
                          value={reporterPhone}
                          onChange={(e) => setReporterPhone(e.target.value)}
                          placeholder="WhatsApp p/ retorno (oculto)"
                          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                        />
                      </div>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Sticky Bottom Submit Bar */}
          {!createdProtocol && (
            <div className="sticky bottom-0 border-t border-slate-200 bg-white px-4 sm:px-6 py-3.5">
              <div className="mx-auto max-w-3xl w-full flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  form="voz-da-rua-form"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-6 py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
                  {submitting ? 'Enviando relato...' : 'Enviar Relato e Gerar Protocolo'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
