import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Plane,
  Users,
  Award,
  CheckCircle2,
  Building2,
  CalendarCheck,
  Sparkles,
  Megaphone,
  ThumbsUp,
  ThumbsDown,
  Share2,
  Check,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type {
  AttendanceWithDiaria,
  CivicReport,
  CouncilorPopularityStats,
  CouncilorStats,
  Diaria,
  Proposition,
  PropositionVote,
  PropositionVoteTotal,
} from '../types/database'
import { getPopularityBadge } from '../lib/popularity'
import {
  ATTENDANCE_STATUS_META,
  DIARIA_STATUS_LABELS,
  formatBRL,
  formatDateBR,
  formatNumber,
  getInitials,
  maskPublicServerName,
} from '../lib/format'
import { StatCard } from '../components/StatCard'
import { PropositionXRayCard } from '../components/PropositionXRayCard'

interface CommissionRow {
  id: string
  role: string
  commissions: { name: string; acronym: string | null; type: string } | null
}

interface StaffRow {
  id: string
  full_name: string
  role_title: string
  employment_type: string
  department: string | null
  appointment_ordinance: string | null
  start_date: string | null
  is_active: boolean
  gross_salary: number | null
  salary_reference: string | null
  assignment_type: 'gabinete' | 'orgao_presidido' | 'indicacao_setor' | 'setor_casa'
}

export function CouncilorDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const [councilor, setCouncilor] = useState<CouncilorStats | null>(null)
  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [votes, setVotes] = useState<PropositionVote[]>([])
  const [attendance, setAttendance] = useState<AttendanceWithDiaria[]>([])
  const [diarias, setDiarias] = useState<Diaria[]>([])
  const [commissions, setCommissions] = useState<CommissionRow[]>([])
  const [staff, setStaff] = useState<StaffRow[]>([])
  const [civicReports, setCivicReports] = useState<Pick<CivicReport, 'id' | 'protocol' | 'category' | 'neighborhood' | 'address_reference' | 'status' | 'created_at'>[]>([])
  const [popularity, setPopularity] = useState<CouncilorPopularityStats | null>(null)
  const [votedProps, setVotedProps] = useState<PropositionVoteTotal[]>([])
  const [copiedPop, setCopiedPop] = useState(false)
  const [chamberPayroll, setChamberPayroll] = useState<{ year: number; employment_type: string; gross_salary: number }[]>([])
  const [aiBulletin, setAiBulletin] = useState<{
    ai_bulletin: string | null
    ai_focus_area: string | null
    ai_strength: string | null
    ai_attention_point: string | null
  } | null>(null)
  const [activeTab, setActiveTab] = useState<'proposicoes' | 'presencas' | 'diarias' | 'estrutura'>('proposicoes')
  const [yearFilter, setYearFilter] = useState<'TODOS' | '2026' | '2025' | '2024' | '2023' | '2022' | '2021'>('TODOS')
  const [photoBroken, setPhotoBroken] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!slug) return
      setLoading(true)
      const { data: cData } = await supabase
        .from('v_councilor_stats')
        .select('*')
        .eq('slug', slug)
        .maybeSingle()

      const c = cData as CouncilorStats | null
      setCouncilor(c)

      if (c) {
        const [pRes, aRes, dRes, cmRes, stRes, payRes, bRes, crRes, popRes, vpRes] = await Promise.all([
          supabase
            .from('propositions')
            .select('*')
            .eq('councilor_id', c.id)
            .order('presentation_date', { ascending: false }),
          supabase
            .from('v_attendance_with_diarias')
            .select('*')
            .eq('councilor_id', c.id)
            .order('session_date', { ascending: false }),
          supabase
            .from('diarias')
            .select('*')
            .eq('councilor_id', c.id)
            .order('departure_date', { ascending: false }),
          supabase
            .from('commission_members')
            .select('id, role, commissions(name, acronym, type)')
            .eq('councilor_id', c.id),
          supabase
            .from('staff_members')
            .select('id, full_name, role_title, employment_type, department, appointment_ordinance, start_date, is_active, gross_salary, salary_reference, assignment_type')
            .eq('councilor_id', c.id)
            .eq('is_active', true),
          supabase
            .from('payroll_records')
            .select('year, employment_type, gross_salary')
            .in('employment_type', ['vereador', 'comissionado'])
            .limit(2000),
          supabase
            .from('councilors')
            .select('ai_bulletin, ai_focus_area, ai_strength, ai_attention_point')
            .eq('id', c.id)
            .maybeSingle(),
          supabase
            .from('civic_reports')
            .select('id, protocol, category, neighborhood, address_reference, status, created_at')
            .eq('is_approved', true)
            .eq('linked_councilor_id', c.id)
            .order('created_at', { ascending: false })
            .limit(20),
          supabase
            .from('councilor_popularity_stats')
            .select('*')
            .eq('councilor_id', c.id)
            .maybeSingle(),
          supabase
            .from('proposition_vote_totals')
            .select('*')
            .eq('councilor_id', c.id)
            .order('total_votes', { ascending: false })
            .limit(25),
        ])

        const pList = (pRes.data as Proposition[]) || []
        setPropositions(pList)
        setPopularity((popRes.data as CouncilorPopularityStats) || null)
        setVotedProps((vpRes.data as PropositionVoteTotal[]) || [])
        setAttendance((aRes.data as AttendanceWithDiaria[]) || [])
        setDiarias((dRes.data as Diaria[]) || [])
        setCommissions((cmRes.data as unknown as CommissionRow[]) || [])
        setStaff((stRes.data as StaffRow[]) || [])
        setChamberPayroll((payRes.data as { year: number; employment_type: string; gross_salary: number }[]) || [])
        setCivicReports(
          (crRes.data as Pick<CivicReport, 'id' | 'protocol' | 'category' | 'neighborhood' | 'address_reference' | 'status' | 'created_at'>[]) || []
        )
        setAiBulletin(
          (bRes.data as {
            ai_bulletin: string | null
            ai_focus_area: string | null
            ai_strength: string | null
            ai_attention_point: string | null
          } | null) || null
        )

        if (pList.length > 0) {
          const { data: vData } = await supabase
            .from('proposition_votes')
            .select('id, proposition_id, voter_hash, vote')
            .in('proposition_id', pList.map((p) => p.id))
          setVotes((vData as PropositionVote[]) || [])
        }
      }
      setLoading(false)
    }
    load()
  }, [slug])

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-40 rounded-3xl bg-white border border-slate-200 animate-pulse" />
      </div>
    )
  }

  if (!councilor) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">Vereador não encontrado</h1>
        <Link to="/vereadores" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0F2942] underline">
          Voltar para lista de vereadores
        </Link>
      </div>
    )
  }

  const filteredPropositions =
    yearFilter === 'TODOS'
      ? propositions
      : propositions.filter((p) => String(p.year) === yearFilter)

  const filteredDiarias =
    yearFilter === 'TODOS' ? diarias : diarias.filter((d) => String(d.year) === yearFilter)

  const filteredAttendance =
    yearFilter === 'TODOS'
      ? attendance
      : attendance.filter((a) => String(a.session_date || '').startsWith(yearFilter))

  const yearNormative = filteredPropositions.filter((p) => p.category === 'normativa').length
  const yearFiscal = filteredPropositions.filter((p) => p.category === 'fiscalizacao').length
  const yearExpediente = filteredPropositions.filter((p) => p.category === 'expediente').length
  const yearHonor = filteredPropositions.filter((p) => p.category === 'homenagem').length
  const yearDiariasPaid = filteredDiarias.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0)
  const yearDiariasRet = filteredDiarias.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0)
  const yearDiariasNet = filteredDiarias.reduce((acc, d) => acc + Number(d.amount_net || 0), 0)

  const payrollForYear =
    yearFilter === 'TODOS'
      ? chamberPayroll
      : chamberPayroll.filter((r) => String(r.year) === yearFilter)
  const avgSubsidioPerSeat =
    payrollForYear
      .filter((r) => r.employment_type === 'vereador')
      .reduce((acc, r) => acc + Number(r.gross_salary || 0), 0) / 15
  const avgCcPerSeat =
    payrollForYear
      .filter((r) => r.employment_type === 'comissionado')
      .reduce((acc, r) => acc + Number(r.gross_salary || 0), 0) / 15
  const estimatedCabinetYearCost = avgSubsidioPerSeat + avgCcPerSeat + yearDiariasNet

  const absencesCount = filteredAttendance.filter((a) => a.status !== 'presente').length

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <Link
        to="/vereadores"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#0F2942] mb-4"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Voltar para Vereadores
      </Link>

      {/* Profile Header */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-7 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {councilor.photo_url && !photoBroken ? (
              <img
                src={councilor.photo_url}
                alt={councilor.parliamentary_name}
                onError={() => setPhotoBroken(true)}
                className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-2xl object-cover border border-slate-200 bg-slate-100"
              />
            ) : (
              <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl bg-[#0F2942] text-xl font-extrabold text-white">
                {getInitials(councilor.parliamentary_name)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">
                  {councilor.party}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                    councilor.status === 'em_exercicio'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : councilor.status === 'encerrado'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {councilor.status === 'em_exercicio'
                    ? 'Em exercício'
                    : councilor.status === 'encerrado'
                    ? '18ª Legislatura (2024)'
                    : 'Afastado / Licenciado'}
                </span>
                {councilor.board_role && (
                  <span className="rounded-md bg-[#0F2942] px-2 py-0.5 text-[11px] font-bold text-white">
                    {councilor.board_role}
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-1.5">
                {councilor.parliamentary_name}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">Nome completo: {councilor.full_name}</p>
            </div>
          </div>

          <a
            href="https://www.camarasg.rs.gov.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start sm:self-center"
          >
            Portal Oficial
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* 1-Tap Year Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
        {[
          { id: 'TODOS' as const, label: 'Todos (2021–2026)' },
          { id: '2026' as const, label: '2026' },
          { id: '2025' as const, label: '2025' },
          { id: '2024' as const, label: '2024' },
          { id: '2023' as const, label: '2023' },
          { id: '2022' as const, label: '2022' },
          { id: '2021' as const, label: '2021' },
        ].map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setYearFilter(pill.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 transition-colors ${
              yearFilter === pill.id
                ? 'bg-[#0F2942] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard
          title="Projetos Normativos"
          value={formatNumber(yearNormative)}
          subtitle={`${formatNumber(yearFiscal)} fisc. • ${formatNumber(yearHonor)} homenagens`}
          icon={<FileText className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
        <StatCard
          title="Diárias Líquidas"
          value={formatBRL(yearDiariasNet)}
          subtitle={`Pago: ${formatBRL(yearDiariasPaid)} • Dev: ${formatBRL(yearDiariasRet)}`}
          icon={<Plane className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Custo Est. Gabinete"
          value={formatBRL(estimatedCabinetYearCost)}
          subtitle={`Ref. TCE-RS/cadeira + diárias • ${staff.length} assessores`}
          icon={<Users className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Ausências / Justif."
          value={formatNumber(absencesCount)}
          subtitle={`${filteredAttendance.length} registros no recorte`}
          icon={<CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
      </div>

      {/* Termômetro Popular dos Projetos (baseado nos votos dos cidadãos) */}
      {(() => {
        const popBadge = getPopularityBadge(popularity)
        const mostSupported = [...votedProps].sort(
          (a, b) => Number(b.approval_pct) - Number(a.approval_pct) || b.apoio_votes - a.apoio_votes
        )[0]
        const mostRejected = [...votedProps]
          .filter((vp) => vp.nao_apoio_votes > 0)
          .sort((a, b) => Number(b.rejection_pct) - Number(a.rejection_pct) || b.nao_apoio_votes - a.nao_apoio_votes)[0]

        const ressalvasPct =
          popularity && popularity.total_votes > 0
            ? Math.max(0, 100 - Number(popularity.approval_pct) - Number(popularity.rejection_pct))
            : 0

        return (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 mb-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0F2942]">
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />
                  Termômetro Popular dos Projetos
                </span>
                <p className="text-xs text-slate-500 mt-0.5">
                  Índice calculado a partir das opiniões reais dos cidadãos nas matérias deste mandato (exceto homenagens).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${popBadge.className}`}>
                  {popBadge.label}
                </span>
                {popularity && popularity.total_votes > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const lines = [
                        `📊 *SG Transparente — Termômetro Popular: ${councilor.parliamentary_name} (${councilor.party})*`,
                        `• Nota Popular: *${Number(popularity.popularity_score).toFixed(1)}/10* (${formatNumber(popularity.total_votes)} votos em ${popularity.voted_propositions_count} matérias)`,
                        `• Apoio: ${Number(popularity.approval_pct).toFixed(0)}% | Ressalvas: ${ressalvasPct.toFixed(0)}% | Não apoio: ${Number(popularity.rejection_pct).toFixed(0)}%`,
                        '',
                        `Veja os projetos e dê sua opinião: ${window.location.href}`,
                      ]
                      await navigator.clipboard.writeText(lines.join('\n'))
                      setCopiedPop(true)
                      setTimeout(() => setCopiedPop(false), 2500)
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    {copiedPop ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
                    {copiedPop ? 'Copiado!' : 'Compartilhar'}
                  </button>
                )}
              </div>
            </div>

            {popularity && popularity.total_votes > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Nota Popular</p>
                    <p className="text-xl font-extrabold text-[#0F2942] mt-0.5">
                      {Number(popularity.popularity_score).toFixed(1)}
                      <span className="text-xs font-semibold text-slate-400">/10</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-emerald-700">Apoio</p>
                    <p className="text-xl font-extrabold text-emerald-800 mt-0.5">
                      {Number(popularity.approval_pct).toFixed(0)}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-rose-50/70 border border-rose-200/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-rose-700">Não Apoio</p>
                    <p className="text-xl font-extrabold text-rose-800 mt-0.5">
                      {Number(popularity.rejection_pct).toFixed(0)}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Participação</p>
                    <p className="text-xl font-extrabold text-slate-900 mt-0.5">
                      {formatNumber(popularity.total_votes)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      em {popularity.voted_propositions_count}{' '}
                      {popularity.voted_propositions_count === 1 ? 'matéria' : 'matérias'}
                    </p>
                  </div>
                </div>

                {/* 3-color approval bar */}
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100">
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${Number(popularity.approval_pct)}%` }}
                    title={`Apoio: ${popularity.apoio_votes}`}
                  />
                  <div
                    className="bg-amber-400 h-full"
                    style={{ width: `${ressalvasPct}%` }}
                    title={`Ressalvas: ${popularity.ressalvas_votes}`}
                  />
                  <div
                    className="bg-rose-500 h-full"
                    style={{ width: `${Number(popularity.rejection_pct)}%` }}
                    title={`Não apoio: ${popularity.nao_apoio_votes}`}
                  />
                </div>

                {/* Projeto mais apoiado vs mais rejeitado */}
                {(mostSupported || mostRejected) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {mostSupported && (
                      <Link
                        to={`/proposicoes/${mostSupported.proposition_id}`}
                        className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 hover:border-emerald-400 p-3 space-y-1 transition-colors"
                      >
                        <p className="text-[10px] font-extrabold uppercase text-emerald-800 flex items-center gap-1">
                          <ThumbsUp className="h-3 w-3" /> Projeto Mais Apoiado ({Number(mostSupported.approval_pct).toFixed(0)}%)
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {mostSupported.proposition_type} nº {mostSupported.number}/{mostSupported.year}
                        </p>
                        <p className="text-[11px] text-slate-600 line-clamp-2">
                          {mostSupported.ai_plain_summary || mostSupported.summary}
                        </p>
                      </Link>
                    )}
                    {mostRejected && mostRejected.proposition_id !== mostSupported?.proposition_id && (
                      <Link
                        to={`/proposicoes/${mostRejected.proposition_id}`}
                        className="rounded-xl border border-rose-200/80 bg-rose-50/40 hover:border-rose-400 p-3 space-y-1 transition-colors"
                      >
                        <p className="text-[10px] font-extrabold uppercase text-rose-800 flex items-center gap-1">
                          <ThumbsDown className="h-3 w-3" /> Maior Rejeição ({Number(mostRejected.rejection_pct).toFixed(0)}%)
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {mostRejected.proposition_type} nº {mostRejected.number}/{mostRejected.year}
                        </p>
                        <p className="text-[11px] text-slate-600 line-clamp-2">
                          {mostRejected.ai_plain_summary || mostRejected.summary}
                        </p>
                      </Link>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Ainda não há votos populares registrados nos projetos deste vereador. Abra qualquer projeto abaixo e clique em{' '}
                <strong>Apoio</strong>, <strong>Ressalvas</strong> ou <strong>Não apoio</strong> para iniciar o índice!
              </p>
            )}
          </section>
        )
      })()}

      {/* Voz da Rua: Civic Demands Linked to This Councilor */}
      {civicReports.length > 0 && (
        <section className="rounded-2xl border border-sky-200/80 bg-sky-50/40 p-4 sm:p-5 mb-6 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-900">
              <Megaphone className="h-3.5 w-3.5" />
              Voz da Rua: {civicReports.length}{' '}
              {civicReports.length === 1 ? 'Demanda Acompanhada' : 'Demandas Acompanhadas'}
            </span>
            <Link to="/voz-da-rua" className="text-xs font-bold text-[#0F2942] hover:underline">
              Abrir Voz da Rua →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {civicReports.slice(0, 4).map((cr) => (
              <Link
                key={cr.id}
                to={`/voz-da-rua?protocolo=${encodeURIComponent(cr.protocol)}`}
                className="rounded-xl bg-white border border-sky-200/80 hover:border-[#0F2942] px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate">
                    {cr.protocol} • {cr.category}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {cr.neighborhood} — {cr.address_reference}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                    cr.status === 'resolvido'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {cr.status === 'resolvido' ? 'Resolvido' : 'Em andamento'}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Impartial AI Mandate Bulletin */}
      {aiBulletin?.ai_bulletin && (
        <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 sm:p-5 mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" />
              Boletim Imparcial do Mandato (IA • Dados Oficiais)
            </span>
            {aiBulletin.ai_focus_area && (
              <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-[#0F2942]">
                Foco: {aiBulletin.ai_focus_area}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">{aiBulletin.ai_bulletin}</p>
          {(aiBulletin.ai_strength || aiBulletin.ai_attention_point) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {aiBulletin.ai_strength && (
                <div className="rounded-xl bg-white border border-emerald-200/70 p-3">
                  <span className="block text-[10px] font-extrabold uppercase text-emerald-700">
                    Ponto Forte Objetivo
                  </span>
                  <span className="text-slate-700 mt-0.5 block">{aiBulletin.ai_strength}</span>
                </div>
              )}
              {aiBulletin.ai_attention_point && (
                <div className="rounded-xl bg-white border border-amber-200/70 p-3">
                  <span className="block text-[10px] font-extrabold uppercase text-amber-800">
                    Ponto de Atenção
                  </span>
                  <span className="text-slate-700 mt-0.5 block">{aiBulletin.ai_attention_point}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 mb-6 overflow-x-auto no-scrollbar">
        {[
          { id: 'proposicoes', label: `Projetos (${filteredPropositions.length})`, icon: FileText },
          { id: 'presencas', label: `Presenças (${filteredAttendance.length})`, icon: CalendarCheck },
          { id: 'diarias', label: `Diárias (${filteredDiarias.length})`, icon: Plane },
          { id: 'estrutura', label: `Comissões e Gabinete`, icon: Building2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id as typeof activeTab)}
            className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'proposicoes' && (
        <div className="space-y-3">
          {filteredPropositions.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-xl bg-emerald-50 p-2.5">
                <span className="block text-[10px] font-bold text-emerald-700">Normativas (PL/PLC)</span>
                <span className="text-base font-extrabold text-emerald-800">{yearNormative}</span>
              </div>
              <div className="rounded-xl bg-sky-50 p-2.5">
                <span className="block text-[10px] font-bold text-sky-700">Fiscalização</span>
                <span className="text-base font-extrabold text-sky-900">{yearFiscal}</span>
              </div>
              <div className="rounded-xl bg-slate-100 p-2.5">
                <span className="block text-[10px] font-bold text-slate-600">Indicações / Exp.</span>
                <span className="text-base font-extrabold text-slate-900">{yearExpediente}</span>
              </div>
              <div className="rounded-xl bg-amber-50 p-2.5">
                <span className="block text-[10px] font-bold text-amber-800">Homenagens</span>
                <span className="text-base font-extrabold text-amber-900">{yearHonor}</span>
              </div>
            </div>
          )}
          {filteredPropositions.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Nenhuma proposição vinculada neste recorte de ano.
            </div>
          ) : (
            filteredPropositions.map((p) => (
              <PropositionXRayCard
                key={p.id}
                proposition={p}
                votes={votes.filter((v) => v.proposition_id === p.id)}
                onVoted={(nv) => setVotes((prev) => [...prev, nv])}
              />
            ))
          )}
        </div>
      )}

      {activeTab === 'presencas' && (
        <div className="space-y-3">
          {filteredAttendance.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
              Nenhum registro de presença/justificativa neste recorte de ano.
            </div>
          ) : (
            filteredAttendance.map((a) => {
              const meta = ATTENDANCE_STATUS_META[a.status]
              return (
                <div
                  key={a.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {formatDateBR(a.session_date)}
                      {a.session_number ? ` • Sessão nº ${a.session_number}` : ''}
                    </span>
                    {meta && (
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                        {meta.label}
                      </span>
                    )}
                  </div>
                  {a.status !== 'presente' && (
                    <p className="text-slate-600">
                      <strong>Justificativa:</strong> {a.justification || 'Não informada em ata'}
                    </p>
                  )}
                  {a.status !== 'presente' && a.matched_diaria_id && (
                    <div className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                      <Plane className="h-3 w-3" />
                      Coincide com Diária: {a.diaria_destination} ({formatBRL(a.diaria_amount_net)})
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      )}

      {activeTab === 'diarias' && (
        <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
          {filteredDiarias.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma diária registrada neste recorte de ano.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredDiarias.map((d) => {
                  const st = DIARIA_STATUS_LABELS[d.accountability_status]
                  return (
                    <div key={d.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{d.destination}</p>
                          <p className="text-[11px] text-slate-500">{formatDateBR(d.departure_date)}</p>
                        </div>
                        {st && (
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${st.color}`}>
                            {st.label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{d.purpose}</p>
                      <div className="grid grid-cols-3 gap-2 text-center pt-1">
                        <div className="rounded-lg bg-slate-50 py-1">
                          <span className="block text-[10px] text-slate-400">Pago</span>
                          <span className="text-xs font-bold">{formatBRL(d.amount_paid)}</span>
                        </div>
                        <div className="rounded-lg bg-emerald-50 py-1">
                          <span className="block text-[10px] text-slate-400">Devolvido</span>
                          <span className="text-xs font-bold text-emerald-700">{formatBRL(d.amount_returned)}</span>
                        </div>
                        <div className="rounded-lg bg-[#0F2942]/5 py-1">
                          <span className="block text-[10px] text-slate-500">Líquido</span>
                          <span className="text-xs font-extrabold text-[#0F2942]">{formatBRL(d.amount_net)}</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Período</th>
                      <th className="px-4 py-3 font-semibold">Destino / Motivo</th>
                      <th className="px-4 py-3 font-semibold text-right">Pago</th>
                      <th className="px-4 py-3 font-semibold text-right">Devolvido</th>
                      <th className="px-4 py-3 font-semibold text-right">Líquido</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDiarias.map((d) => {
                      const st = DIARIA_STATUS_LABELS[d.accountability_status]
                      return (
                        <tr key={d.id}>
                          <td className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600">
                            {formatDateBR(d.departure_date)}
                            {d.return_date ? ` → ${formatDateBR(d.return_date)}` : ''}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900">{d.destination}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{d.purpose}</p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-medium">{formatBRL(d.amount_paid)}</td>
                          <td className="px-4 py-3.5 text-right font-medium text-emerald-700">
                            {formatBRL(d.amount_returned)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold">{formatBRL(d.amount_net)}</td>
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
            </>
          )}
        </div>
      )}

      {activeTab === 'estrutura' && (
        <div className="space-y-6">
          {/* Transparent Cabinet Cost Breakdown */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-3">
              Composição Estimada de Custo por Cadeira ({yearFilter === 'TODOS' ? '2024–2026' : yearFilter})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3.5">
                <span className="block text-slate-500">Subsídio Médio / Cadeira (TCE-RS)</span>
                <span className="text-base font-extrabold text-slate-900 mt-0.5 block">
                  {formatBRL(avgSubsidioPerSeat)}
                </span>
              </div>
              <div className="rounded-xl bg-amber-50/70 p-3.5">
                <span className="block text-amber-800">Rateio Assessores/CC (TCE-RS)</span>
                <span className="text-base font-extrabold text-amber-900 mt-0.5 block">
                  {formatBRL(avgCcPerSeat)}
                </span>
              </div>
              <div className="rounded-xl bg-sky-50 p-3.5">
                <span className="block text-sky-800">Diárias Líquidas Diretas</span>
                <span className="text-base font-extrabold text-sky-900 mt-0.5 block">
                  {formatBRL(yearDiariasNet)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-3">
              Nota metodológica: no TCE-RS, a folha de subsídios e cargos em comissão é publicada de
              forma consolidada pela Câmara (dividida aqui pelas 15 cadeiras como referência média),
              somada às diárias individuais exatas deste vereador.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
              <Award className="h-4 w-4 text-emerald-600" />
              Comissões Parlamentares
            </h3>
            {commissions.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhuma comissão vinculada no cadastro atual.</p>
            ) : (
              <ul className="space-y-3">
                {commissions.map((cm) => (
                  <li key={cm.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900">
                        {cm.commissions?.name} {cm.commissions?.acronym ? `(${cm.commissions.acronym})` : ''}
                      </span>
                      <span className="rounded-md bg-[#0F2942] px-2 py-0.5 text-[11px] font-semibold text-white uppercase">
                        {cm.role}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-[#0F2942]" />
                Pessoal do Gabinete ({1 + staff.length} {staff.length === 0 ? 'pessoa' : 'pessoas'})
              </h3>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                LGPD Ativo
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              1 Vereador titular + <strong>{staff.length}</strong>{' '}
              {staff.length === 1 ? 'assessor vinculado' : 'assessores vinculados'} (nomes de
              servidores exibidos de forma abreviada).
            </p>
            {staff.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 text-xs text-slate-600 space-y-1.5">
                <p>
                  Nenhum assessor vinculado individualmente a este gabinete ainda.
                </p>
                <p>
                  Consulte o quadro completo de servidores (79 CCs e 13 efetivos) com salários brutos
                  em{' '}
                  <Link to="/estrutura" className="text-[#0F2942] font-bold underline">
                    Comissões e Gabinetes
                  </Link>
                  .
                </p>
              </div>
            ) : (
              (() => {
                const directStaff = staff.filter((s) => !s.assignment_type || s.assignment_type === 'gabinete')
                const externalStaff = staff.filter((s) => s.assignment_type === 'orgao_presidido' || s.assignment_type === 'indicacao_setor')
                const directSum = directStaff.reduce((a, b) => a + Number(b.gross_salary || 0), 0)
                const externalSum = externalStaff.reduce((a, b) => a + Number(b.gross_salary || 0), 0)
                return (
                  <div className="space-y-4">
                    {directStaff.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                          <span>Gabinete Direto ({directStaff.length})</span>
                          {directSum > 0 && (
                            <span className="text-emerald-700">{formatBRL(directSum)}/mês</span>
                          )}
                        </div>
                        <ul className="space-y-2">
                          {directStaff.map((s) => (
                            <li key={s.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-sm text-slate-900">
                                  {maskPublicServerName(s.full_name)}
                                </p>
                                <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 uppercase">
                                  {s.employment_type === 'comissionado' ? 'CC' : s.employment_type}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {s.role_title}
                                {s.appointment_ordinance ? ` • ${s.appointment_ordinance}` : ''}
                                {s.start_date ? ` • Desde ${formatDateBR(s.start_date)}` : ''}
                              </p>
                              {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                                <p className="text-xs font-extrabold text-emerald-700 mt-1">
                                  Salário bruto ({s.salary_reference || '11/2026'}):{' '}
                                  {formatBRL(Number(s.gross_salary))}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {externalStaff.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-indigo-700">
                          <span>Órgão Presidido / Setores Vinculados ({externalStaff.length})</span>
                          {externalSum > 0 && (
                            <span className="text-indigo-700">{formatBRL(externalSum)}/mês</span>
                          )}
                        </div>
                        <ul className="space-y-2">
                          {externalStaff.map((s) => (
                            <li key={s.id} className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-sm text-slate-900">
                                  {maskPublicServerName(s.full_name)}
                                </p>
                                <span className="rounded bg-indigo-100 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                                  {s.assignment_type === 'orgao_presidido'
                                    ? 'Órgão Presidido'
                                    : 'Setor Externo'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {s.role_title}
                                {s.department ? ` • ${s.department}` : ''}
                              </p>
                              {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                                <p className="text-xs font-extrabold text-emerald-700 mt-1">
                                  Salário bruto ({s.salary_reference || '11/2026'}):{' '}
                                  {formatBRL(Number(s.gross_salary))}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )
              })()
            )}
          </div>
        </div>
        </div>
      )}
    </div>
  )
}
