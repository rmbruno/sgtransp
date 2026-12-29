import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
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
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CivicReport, Councilor, Proposition } from '../types/database'
import { formatDateBR, getOrCreateVoterHash } from '../lib/format'
import { uploadCivicReportPhoto } from '../lib/imageUpload'
import { StatCard } from '../components/StatCard'

const CATEGORIES: {
  name: string
  defaultSeverity: CivicReport['severity']
  defaultSla: number
}[] = [
  { name: 'Buraco / Pavimentação', defaultSeverity: 'alta', defaultSla: 15 },
  { name: 'Iluminação Pública', defaultSeverity: 'alta', defaultSla: 10 },
  { name: 'Esgoto / Água / Alagamento', defaultSeverity: 'critica', defaultSla: 7 },
  { name: 'Estrada Rural / Interior', defaultSeverity: 'alta', defaultSla: 15 },
  { name: 'Saúde / Posto / Remédio', defaultSeverity: 'critica', defaultSla: 5 },
  { name: 'Lixo / Terreno Baldio', defaultSeverity: 'moderada', defaultSla: 15 },
  { name: 'Trânsito / Sinalização', defaultSeverity: 'alta', defaultSla: 15 },
  { name: 'Escola / Creche / Praça', defaultSeverity: 'moderada', defaultSla: 20 },
  { name: 'Outro Problema Urbano', defaultSeverity: 'moderada', defaultSla: 30 },
]

const SG_NEIGHBORHOODS = [
  'Centro',
  'Bom Fim',
  'Élbio Vargas',
  'Passo da Lagoa',
  'Independência',
  'Vila Rocha',
  'São Clemente',
  'Santa Clara',
  'Medianeira',
  'Menino Jesus',
  'Vila Mariana',
  'Três de Outubro',
  'Bela Vista',
  'Santa Helena',
  'Vila Maria',
  'Cohab',
  'Bairro Brasil',
  'Esplanada',
  'Prado',
  'Vila Nova',
  'Santo Antônio',
  'Mato Grosso',
  'Jardim das Hortênsias',
  'Vila Militar',
  'Fortaleza',
  'Beira Rio',
  'Cazuza Ferreira',
  'Tiaraju',
  'Batovi',
  'Vacacaí',
  'Pau Fincado',
  'Zona Rural / Interior',
  'Outro Bairro / Localidade',
]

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

function daysOpen(createdAt: string, resolvedAt?: string | null): number {
  const start = new Date(createdAt).getTime()
  const end = resolvedAt ? new Date(resolvedAt).getTime() : Date.now()
  return Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24)))
}

export function VozDaRuaPage() {
  const [reports, setReports] = useState<CivicReport[]>([])
  const [myConfirmations, setMyConfirmations] = useState<Set<string>>(new Set())
  const [councilors, setCouncilors] = useState<Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>[]>([])
  const [propositions, setPropositions] = useState<Pick<Proposition, 'id' | 'proposition_type' | 'number' | 'year'>[]>([])
  const [loading, setLoading] = useState(true)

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

  // New Report Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [category, setCategory] = useState(CATEGORIES[0].name)
  const [severity, setSeverity] = useState<CivicReport['severity']>(CATEGORIES[0].defaultSeverity)
  const [slaDays, setSlaDays] = useState(CATEGORIES[0].defaultSla)
  const [neighborhood, setNeighborhood] = useState('Centro')
  const [addressRef, setAddressRef] = useState('')
  const [description, setDescription] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(true)
  const [reporterName, setReporterName] = useState('')
  const [reporterPhone, setReporterPhone] = useState('')
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitErr, setSubmitErr] = useState<string | null>(null)
  const [createdProtocol, setCreatedProtocol] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const voterHash = getOrCreateVoterHash()

  async function loadData() {
    setLoading(true)
    const [rRes, confRes, cRes, pRes] = await Promise.all([
      supabase
        .from('civic_reports')
        .select('*')
        .eq('is_approved', true)
        .order('confirmations_count', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('civic_report_confirmations').select('report_id').eq('voter_hash', voterHash),
      supabase.from('councilors').select('id, parliamentary_name, slug, party'),
      supabase.from('propositions').select('id, proposition_type, number, year').limit(500),
    ])
    setReports((rRes.data as CivicReport[]) || [])
    setMyConfirmations(new Set((confRes.data || []).map((x: { report_id: string }) => x.report_id)))
    setCouncilors((cRes.data as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>[]) || [])
    setPropositions((pRes.data as Pick<Proposition, 'id' | 'proposition_type' | 'number' | 'year'>[]) || [])
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  const councilorMap = useMemo(() => {
    const m = new Map<string, Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>>()
    councilors.forEach((c) => m.set(c.id, c))
    return m
  }, [councilors])

  const propMap = useMemo(() => {
    const m = new Map<string, Pick<Proposition, 'id' | 'proposition_type' | 'number' | 'year'>>()
    propositions.forEach((p) => m.set(p.id, p))
    return m
  }, [propositions])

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

      const { data, error } = await supabase.rpc('submit_civic_report', {
        p_category: category,
        p_severity: severity,
        p_sla_days: slaDays,
        p_neighborhood: neighborhood,
        p_address_reference: addressRef.trim(),
        p_description: description.trim(),
        p_photo_urls: uploadedUrls,
        p_is_anonymous: isAnonymous,
        p_reporter_name: isAnonymous ? null : reporterName.trim() || null,
        p_reporter_phone: isAnonymous ? null : reporterPhone.trim() || null,
        p_reporter_email: null,
      })

      if (error) throw error
      const row = Array.isArray(data) ? data[0] : data
      setCreatedProtocol(row?.protocol || 'SG-2026-0001')
      setAddressRef('')
      setDescription('')
      setSelectedFiles([])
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
      `Acompanhe e cobre providências em: ${window.location.origin}/voz-da-rua`,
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
              relógio de prazo cívico e vínculo direto com Indicações e vereadores da Câmara.
            </p>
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
                Seu relato foi recebido e está na fila rápida de moderação (LGPD/anti-spam) antes de ir ao mural público.
              </p>
            )}
            {protocolResult.resolution_note && (
              <p className="text-[11px] text-emerald-800 font-semibold pt-1">
                Atualização: {protocolResult.resolution_note}
              </p>
            )}
          </div>
        )}
      </section>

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
              <option key={c.name} value={c.name}>
                {c.name}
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
                        {sev.label}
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
                          <strong>Documento na Câmara:</strong>{' '}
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

                {/* Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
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

      {/* Modal: Submit New Report */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-2 z-10">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Relatar Problema na Rua</h2>
                <p className="text-[11px] text-slate-500">Sem cadastro • Até 2 fotos • Protocolo na hora</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createdProtocol ? (
              <div className="p-6 text-center space-y-4">
                <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
                <div>
                  <p className="text-xs font-bold uppercase text-emerald-700">Relato Registrado!</p>
                  <p className="text-2xl font-mono font-extrabold text-[#0F2942] mt-1">
                    {createdProtocol}
                  </p>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    Guarde este protocolo para acompanhar o andamento. Seu relato passou para a{' '}
                    <strong>moderação rápida</strong> (proteção LGPD/anti-spam) e entrará no mural
                    público assim que aprovado.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(createdProtocol)
                      setCopiedId('modal-proto')
                      setTimeout(() => setCopiedId(null), 2000)
                    }}
                    className="rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white"
                  >
                    {copiedId === 'modal-proto' ? 'Protocolo Copiado!' : 'Copiar Protocolo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProtocolQuery(createdProtocol)
                      setModalOpen(false)
                    }}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="p-5 space-y-4">
                {submitErr && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                    {submitErr}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Categoria *</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        const found = CATEGORIES.find((c) => c.name === e.target.value)
                        setCategory(e.target.value)
                        if (found) {
                          setSeverity(found.defaultSeverity)
                          setSlaDays(found.defaultSla)
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Gravidade (Prazo: {slaDays} dias)
                    </label>
                    <select
                      value={severity}
                      onChange={(e) => {
                        const sv = e.target.value as CivicReport['severity']
                        setSeverity(sv)
                        setSlaDays(SEVERITY_META[sv].defaultSla)
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                    >
                      <option value="critica">Crítica — Risco Imediato (5 dias)</option>
                      <option value="alta">Alta (15 dias)</option>
                      <option value="moderada">Moderada (30 dias)</option>
                      <option value="baixa">Baixa / Melhoria (45 dias)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Bairro *</label>
                    <select
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                    >
                      {SG_NEIGHBORHOODS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Rua / Ponto de Referência *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressRef}
                      onChange={(e) => setAddressRef(e.target.value)}
                      placeholder="Ex: Rua Cel. Soares, próx. nº 320"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Descreva o problema *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Conte há quanto tempo está assim e qual o impacto para os moradores..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm"
                  />
                </div>

                {/* Up to 2 Photos */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Fotos do local (opcional — até 2 imagens)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedFiles.map((f, idx) => (
                      <div
                        key={`${f.name}-${idx}`}
                        className="relative rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs flex items-center gap-2"
                      >
                        <Camera className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="max-w-[140px] truncate">{f.name}</span>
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
                      <label className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:border-[#0F2942] px-3.5 py-2 text-xs font-bold text-slate-700 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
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
                  <p className="text-[10px] text-slate-400">
                    Privacidade automática: as fotos são comprimidas no seu aparelho e têm dados EXIF/GPS removidos antes do envio. Evite fotografar rostos ou placas.
                  </p>
                </div>

                {/* Anonymous vs Identified Toggle */}
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="h-4 w-4 rounded accent-emerald-600"
                    />
                    <Shield className="h-3.5 w-3.5 text-emerald-700" />
                    Enviar de forma 100% anônima
                  </label>
                  {!isAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <input
                        type="text"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Seu nome (oculto do público)"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={reporterPhone}
                        onChange={(e) => setReporterPhone(e.target.value)}
                        placeholder="WhatsApp p/ retorno (oculto)"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-3 text-sm font-extrabold text-white disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
                  {submitting ? 'Enviando relato...' : 'Enviar Relato e Gerar Protocolo'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
