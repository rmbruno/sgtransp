import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  Users,
  Building2,
  ChevronRight,
  Shield,
  Briefcase,
  Banknote,
  Search,
  Plane,
  Info,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Commission, Councilor, StaffMember } from '../types/database'
import { formatBRL, formatNumber, getInitials, maskPublicServerName, normalizeName } from '../lib/format'
import { StatCard } from '../components/StatCard'

interface CommissionMemberRow {
  id: string
  commission_id: string
  role: string
  councilors: {
    id: string
    parliamentary_name: string
    full_name: string
    slug: string
    party: string
    photo_url: string | null
  } | null
}

interface PayrollLite {
  year: number
  employment_type: string
  gross_salary: number
}

interface DiariaLite {
  councilor_id: string | null
  beneficiary_name: string
  year: number
  amount_net: number
}

const ROLE_LABELS: Record<string, string> = {
  presidente: 'Presidente',
  vice_presidente: 'Vice-Presidente',
  relator: 'Relator(a)',
  secretario: 'Secretário(a)',
  membro: 'Membro',
  suplente: 'Suplente',
}

const COMMISSION_POWER_TIPS: Record<string, string> = {
  CCJ: 'Nenhum Projeto de Lei vai a votação em plenário sem o parecer de legalidade e constitucionalidade desta comissão.',
  COF: 'Fiscaliza o orçamento anual (LOA/LDO), contas públicas, créditos adicionais e impacto financeiro dos projetos.',
  CESAS: 'Analisa propostas ligadas a postos de saúde, escolas municipais, cultura e assistência social.',
  COSPD: 'Acompanha projetos de pavimentação, estradas rurais, saneamento, iluminação e obras públicas.',
  CEDP: 'Apura condutas parlamentares, processos disciplinares e questões de ética e decoro dos vereadores.',
}

export function StructurePage() {
  const [commissions, setCommissions] = useState<Commission[]>([])
  const [members, setMembers] = useState<CommissionMemberRow[]>([])
  const [councilors, setCouncilors] = useState<Councilor[]>([])
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [payroll, setPayroll] = useState<PayrollLite[]>([])
  const [diarias, setDiarias] = useState<DiariaLite[]>([])
  const [year, setYear] = useState<'2026' | '2025' | '2024' | 'TODOS'>('2026')
  const [tab, setTab] = useState<'comissoes' | 'gabinetes' | 'cargos'>('comissoes')
  const [cabinetStatus, setCabinetStatus] = useState<'ATIVOS' | 'AFASTADOS' | 'TODOS'>('ATIVOS')
  const [cabinetSearch, setCabinetSearch] = useState('')
  const [cabinetParty, setCabinetParty] = useState('TODOS')
  const [cabinetFilter, setCabinetFilter] = useState<'TODOS' | 'COM_EQUIPE' | 'COM_COMISSAO'>('TODOS')
  const [cabinetSort, setCabinetSort] = useState<'custo' | 'diarias' | 'assessores' | 'nome'>('custo')
  const [roleFilter, setRoleFilter] = useState<string>('TODOS')
  const [staffSearch, setStaffSearch] = useState('')
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('commissions').select('*').eq('is_active', true).order('type').order('name'),
      supabase
        .from('commission_members')
        .select('id, commission_id, role, councilors(id, parliamentary_name, full_name, slug, party, photo_url)'),
      supabase.from('councilors').select('*').order('parliamentary_name'),
      supabase.from('staff_members').select('*').eq('is_active', true).order('role_title').order('full_name'),
      supabase.from('payroll_records').select('year, employment_type, gross_salary').limit(2000),
      supabase.from('diarias').select('councilor_id, beneficiary_name, year, amount_net').limit(2000),
    ]).then(([cmRes, memRes, cRes, stRes, payRes, dRes]) => {
      setCommissions((cmRes.data as Commission[]) || [])
      setMembers((memRes.data as unknown as CommissionMemberRow[]) || [])
      setCouncilors((cRes.data as Councilor[]) || [])
      setStaff((stRes.data as StaffMember[]) || [])
      setPayroll((payRes.data as PayrollLite[]) || [])
      setDiarias((dRes.data as DiariaLite[]) || [])
      setLoading(false)
    })
  }, [])

  const yearNum = year === 'TODOS' ? null : Number(year)

  const payrollSummary = useMemo(() => {
    const slice = yearNum ? payroll.filter((p) => p.year === yearNum) : payroll
    const efetivo = slice
      .filter((p) => p.employment_type === 'efetivo')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const comissionado = slice
      .filter((p) => p.employment_type === 'comissionado')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const vereador = slice
      .filter((p) => p.employment_type === 'vereador')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const estagiario = slice
      .filter((p) => p.employment_type === 'estagiario')
      .reduce((a, b) => a + Number(b.gross_salary || 0), 0)
    const total = efetivo + comissionado + vereador + estagiario
    const ccPct = total > 0 ? Math.round((comissionado / total) * 100) : 0
    const avgSeatFixed = (vereador + comissionado) / 15
    return { efetivo, comissionado, vereador, estagiario, total, ccPct, avgSeatFixed }
  }, [payroll, yearNum])

  const diariasByPersonNorm = useMemo(() => {
    const map = new Map<string, { count: number; net: number }>()
    for (const d of diarias) {
      if (yearNum && d.year !== yearNum) continue
      const k = normalizeName(d.beneficiary_name)
      const cur = map.get(k) || { count: 0, net: 0 }
      cur.count++
      cur.net += Number(d.amount_net || 0)
      map.set(k, cur)
    }
    return map
  }, [diarias, yearNum])

  const diariasByCouncilor = useMemo(() => {
    const map = new Map<string, number>()
    for (const d of diarias) {
      if (!d.councilor_id) continue
      if (yearNum && d.year !== yearNum) continue
      map.set(d.councilor_id, (map.get(d.councilor_id) || 0) + Number(d.amount_net || 0))
    }
    return map
  }, [diarias, yearNum])

  const ccStaff = useMemo(
    () => staff.filter((s) => s.employment_type === 'comissionado'),
    [staff]
  )

  const roleGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of ccStaff) {
      const role = s.role_title.trim() || 'Cargo em Comissão'
      counts.set(role, (counts.get(role) || 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [ccStaff])

  const filteredCcStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase()
    return ccStaff.filter((s) => {
      if (roleFilter !== 'TODOS' && s.role_title !== roleFilter) return false
      if (q) {
        const masked = maskPublicServerName(s.full_name).toLowerCase()
        if (
          !masked.includes(q) &&
          !s.role_title.toLowerCase().includes(q) &&
          !(s.department || '').toLowerCase().includes(q)
        ) {
          return false
        }
      }
      return true
    })
  }, [ccStaff, roleFilter, staffSearch])

  const cabinetParties = useMemo(() => {
    return ['TODOS', ...Array.from(new Set(councilors.map((c) => c.party).filter(Boolean))).sort()]
  }, [councilors])

  const filteredCabinets = useMemo(() => {
    const q = cabinetSearch.trim().toLowerCase()
    return councilors
      .filter((c) => {
        if (cabinetStatus === 'ATIVOS' && c.status !== 'em_exercicio') return false
        if (cabinetStatus === 'AFASTADOS' && c.status !== 'afastado' && c.status !== 'licenciado') return false
        if (cabinetParty !== 'TODOS' && c.party !== cabinetParty) return false

        const cStaff = staff.filter((s) => s.councilor_id === c.id)
        const cComms = members.filter((m) => m.councilors?.id === c.id)
        if (cabinetFilter === 'COM_EQUIPE' && cStaff.length === 0) return false
        if (cabinetFilter === 'COM_COMISSAO' && cComms.length === 0) return false

        if (q) {
          const matchesName =
            c.full_name.toLowerCase().includes(q) ||
            c.parliamentary_name.toLowerCase().includes(q) ||
            c.party.toLowerCase().includes(q)
          const matchesStaff = cStaff.some(
            (s) =>
              maskPublicServerName(s.full_name).toLowerCase().includes(q) ||
              s.role_title.toLowerCase().includes(q)
          )
          if (!matchesName && !matchesStaff) return false
        }
        return true
      })
      .sort((a, b) => {
        const dA = diariasByCouncilor.get(a.id) || 0
        const dB = diariasByCouncilor.get(b.id) || 0
        const sA = staff.filter((s) => s.councilor_id === a.id).length
        const sB = staff.filter((s) => s.councilor_id === b.id).length
        if (cabinetSort === 'custo' || cabinetSort === 'diarias') return dB - dA
        if (cabinetSort === 'assessores') return sB - sA
        return a.full_name.localeCompare(b.full_name, 'pt-BR')
      })
  }, [councilors, cabinetStatus, cabinetParty, cabinetFilter, cabinetSearch, cabinetSort, staff, members, diariasByCouncilor])

  const permanentCommissions = commissions.filter((c) => c.type === 'permanente')
  const specialCommissions = commissions.filter((c) => c.type !== 'permanente')

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
      <div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
          <Building2 className="h-3.5 w-3.5" />
          Estrutura Interna, Comissões e Gabinetes
        </div>
        <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
          Comissões e Gabinetes
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Quem decide nos bastidores das comissões, peso dos cargos em comissão na folha e custo
          estimado por gabinete.
        </p>
      </div>

      {/* 1-Tap Year Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: '2026' as const, label: 'Ano 2026' },
          { id: '2025' as const, label: 'Ano 2025' },
          { id: '2024' as const, label: 'Ano 2024' },
          { id: 'TODOS' as const, label: 'Todos (2024–2026)' },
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
      </div>

      {/* 2-Column Mobile KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Comissões Ativas"
          value={loading ? '—' : formatNumber(commissions.length)}
          subtitle={`${permanentCommissions.length} perm. • ${specialCommissions.length} temp./ética`}
          icon={<Award className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
        <StatCard
          title="CCs Identificados"
          value={loading ? '—' : formatNumber(ccStaff.length)}
          subtitle="Assessores e cargos em comissão"
          icon={<Briefcase className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
        <StatCard
          title="Peso CCs na Folha"
          value={loading ? '—' : `${payrollSummary.ccPct}%`}
          subtitle={formatBRL(payrollSummary.comissionado)}
          icon={<Banknote className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Ref. Custo/Gabinete"
          value={loading ? '—' : formatBRL(payrollSummary.avgSeatFixed)}
          subtitle="Subsídio + rateio CC (sem diárias)"
          icon={<Users className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
      </div>

      {/* Visual Payroll Proportion Bar (Efetivos vs CCs vs Vereadores) */}
      {payrollSummary.total > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Raio-X da Folha: Concursados vs. Cargos em Comissão ({year === 'TODOS' ? '2024–2026' : year})
              </h2>
              <p className="text-[11px] text-slate-500">
                Distribuição real dos empenhos de pessoal pagos no TCE-RS
              </p>
            </div>
            <Link to="/folha" className="text-xs font-bold text-[#0F2942] hover:underline">
              Ver folha completa →
            </Link>
          </div>

          <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-slate-100">
            <div
              style={{ width: `${(payrollSummary.efetivo / payrollSummary.total) * 100}%` }}
              className="bg-emerald-600 h-full"
              title={`Efetivos: ${formatBRL(payrollSummary.efetivo)}`}
            />
            <div
              style={{ width: `${(payrollSummary.comissionado / payrollSummary.total) * 100}%` }}
              className="bg-amber-500 h-full"
              title={`Cargos em Comissão: ${formatBRL(payrollSummary.comissionado)}`}
            />
            <div
              style={{ width: `${(payrollSummary.vereador / payrollSummary.total) * 100}%` }}
              className="bg-[#0F2942] h-full"
              title={`Subsídios Vereadores: ${formatBRL(payrollSummary.vereador)}`}
            />
            <div
              style={{ width: `${(payrollSummary.estagiario / payrollSummary.total) * 100}%` }}
              className="bg-sky-400 h-full"
              title={`Estagiários: ${formatBRL(payrollSummary.estagiario)}`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 shrink-0" />
              <span className="text-slate-600 truncate">
                Efetivos: <strong className="text-slate-900">{formatBRL(payrollSummary.efetivo)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-slate-600 truncate">
                CCs/Assessores: <strong className="text-slate-900">{formatBRL(payrollSummary.comissionado)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0F2942] shrink-0" />
              <span className="text-slate-600 truncate">
                Vereadores: <strong className="text-slate-900">{formatBRL(payrollSummary.vereador)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shrink-0" />
              <span className="text-slate-600 truncate">
                Estagiários: <strong className="text-slate-900">{formatBRL(payrollSummary.estagiario)}</strong>
              </span>
            </div>
          </div>
        </section>
      )}

      {/* 3-Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'comissoes' as const, label: `Comissões (${commissions.length})`, icon: Award },
          { id: 'gabinetes' as const, label: `Gabinetes (${filteredCabinets.length})`, icon: Users },
          { id: 'cargos' as const, label: `Cargos em Comissão (${ccStaff.length})`, icon: Briefcase },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
              tab === id
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Comissões */}
      {tab === 'comissoes' && (
        <div className="space-y-6">
          {[
            { title: 'Comissões Permanentes', list: permanentCommissions },
            { title: 'Comissões Temporárias / Ética / CPI', list: specialCommissions },
          ]
            .filter((g) => g.list.length > 0)
            .map((group) => (
              <div key={group.title} className="space-y-3">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">{group.title}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.list.map((cm) => {
                    const cmMembers = members.filter((m) => m.commission_id === cm.id)
                    const powerTip = cm.acronym ? COMMISSION_POWER_TIPS[cm.acronym] : null
                    return (
                      <div
                        key={cm.id}
                        className="rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-[#0F2942] px-2.5 py-0.5 text-[11px] font-bold text-white">
                              {cm.acronym || cm.type.toUpperCase()}
                            </span>
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              {cm.type}
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                            {cm.name}
                          </h3>
                          {cm.description && (
                            <p className="text-xs text-slate-600 leading-relaxed">{cm.description}</p>
                          )}
                          {powerTip && (
                            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-2.5 text-[11px] text-emerald-900 flex items-start gap-2">
                              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                              <span>
                                <strong>Por que importa:</strong> {powerTip}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-100">
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-2">
                            Integrantes ({cmMembers.length})
                          </p>
                          {cmMembers.length === 0 ? (
                            <p className="text-xs text-slate-400 italic">
                              Composição detalhada em atualização.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {cmMembers.map((m) =>
                                m.councilors ? (
                                  <Link
                                    key={m.id}
                                    to={`/vereadores/${m.councilors.slug}`}
                                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100 transition-colors"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      {m.councilors.photo_url && !brokenPhotos[m.councilors.id] ? (
                                        <img
                                          src={m.councilors.photo_url}
                                          alt={m.councilors.parliamentary_name}
                                          onError={() =>
                                            setBrokenPhotos((p) => ({
                                              ...p,
                                              [m.councilors!.id]: true,
                                            }))
                                          }
                                          className="h-6 w-6 rounded-full object-cover shrink-0"
                                        />
                                      ) : (
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F2942]/10 text-[10px] font-bold text-[#0F2942] shrink-0">
                                          {getInitials(m.councilors.parliamentary_name)}
                                        </span>
                                      )}
                                      <span className="font-bold text-slate-900 truncate">
                                        {m.councilors.full_name}{' '}
                                        <span className="font-normal text-slate-500">
                                          ({m.councilors.party})
                                        </span>
                                      </span>
                                    </div>
                                    <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                                      {ROLE_LABELS[m.role] || m.role}
                                    </span>
                                  </Link>
                                ) : null
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* TAB 2: Gabinetes */}
      {tab === 'gabinetes' && (
        <div className="space-y-4">
          {/* Status Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setCabinetStatus('ATIVOS')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold border shrink-0 ${
                cabinetStatus === 'ATIVOS'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Em exercício ({councilors.filter((c) => c.status === 'em_exercicio').length})
            </button>
            <button
              type="button"
              onClick={() => setCabinetStatus('AFASTADOS')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold border shrink-0 ${
                cabinetStatus === 'AFASTADOS'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Afastados / Lic. ({councilors.filter((c) => c.status === 'afastado' || c.status === 'licenciado').length})
            </button>
            <button
              type="button"
              onClick={() => setCabinetStatus('TODOS')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold border shrink-0 ${
                cabinetStatus === 'TODOS'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Todos ({councilors.length})
            </button>
          </div>

          {/* Search + Party + Composition + Sort Filters */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cabinetSearch}
                onChange={(e) => setCabinetSearch(e.target.value)}
                placeholder="Buscar vereador, partido..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs sm:text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <select
              value={cabinetParty}
              onChange={(e) => setCabinetParty(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
            >
              {cabinetParties.map((p) => (
                <option key={p} value={p}>
                  {p === 'TODOS' ? 'Todos os partidos' : p}
                </option>
              ))}
            </select>
            <select
              value={cabinetFilter}
              onChange={(e) => setCabinetFilter(e.target.value as typeof cabinetFilter)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
            >
              <option value="TODOS">Todos os gabinetes</option>
              <option value="COM_EQUIPE">Com assessores vinculados</option>
              <option value="COM_COMISSAO">Com participação em comissões</option>
            </select>
            <select
              value={cabinetSort}
              onChange={(e) => setCabinetSort(e.target.value as typeof cabinetSort)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
            >
              <option value="custo">Ordenar: Maior Custo Estimado</option>
              <option value="assessores">Ordenar: Mais Assessores</option>
              <option value="nome">Ordenar: Nome (A–Z)</option>
            </select>
          </div>

          {filteredCabinets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-xs sm:text-sm text-slate-500">
              Nenhum gabinete encontrado com os filtros selecionados.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCabinets.map((c) => {
              const cabinetStaff = staff.filter((s) => s.councilor_id === c.id)
              const cComms = members.filter((m) => m.councilors?.id === c.id)
              const cDiarias = diariasByCouncilor.get(c.id) || 0
              const estCost = payrollSummary.avgSeatFixed + cDiarias
              const showPhoto = Boolean(c.photo_url) && !brokenPhotos[c.id]

              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {showPhoto ? (
                          <img
                            src={c.photo_url!}
                            alt={c.parliamentary_name}
                            onError={() => setBrokenPhotos((p) => ({ ...p, [c.id]: true }))}
                            className="h-11 w-11 shrink-0 rounded-full object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F2942]/10 text-xs font-extrabold text-[#0F2942]">
                            {getInitials(c.parliamentary_name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <Link
                            to={`/vereadores/${c.slug}`}
                            className="text-sm font-bold text-slate-900 hover:text-[#0F2942] hover:underline truncate block"
                          >
                            {c.full_name}
                          </Link>
                          <p className="text-[11px] text-slate-500">
                            {c.party}
                            {c.board_role ? ` • ${c.board_role}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Commissions badges */}
                    {cComms.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {cComms.map((cm) => {
                          const commObj = commissions.find((x) => x.id === cm.commission_id)
                          return (
                            <span
                              key={cm.id}
                              className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                            >
                              {commObj?.acronym || 'Comissão'} ({ROLE_LABELS[cm.role] || cm.role})
                            </span>
                          )
                        })}
                      </div>
                    )}

                    {/* Linked advisors (LGPD masked) */}
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        Equipe vinculada ({cabinetStaff.length})
                      </p>
                      {cabinetStaff.length > 0 ? (
                        <ul className="space-y-1.5">
                          {cabinetStaff.map((s) => (
                            <li key={s.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                              <span className="font-semibold text-slate-800">
                                {maskPublicServerName(s.full_name)}
                              </span>
                              <span className="block text-[10px] text-slate-500">{s.role_title}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-slate-400">
                          Lotação individual por portaria em atualização.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Est. ({year === 'TODOS' ? '24–26' : year}):
                    </span>
                    <Link
                      to={`/vereadores/${c.slug}`}
                      className="inline-flex items-center gap-0.5 font-extrabold text-[#0F2942] hover:underline"
                    >
                      {formatBRL(estCost)}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )
            })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Cargos em Comissão (Agrupados + LGPD) */}
      {tab === 'cargos' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
            <Shield className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              <strong>Privacidade e LGPD (Lei nº 13.709/2018):</strong> nomes de servidores
              não-eletivos são exibidos de forma abreviada (<em>Primeiro Nome + Iniciais</em>),
              preservando total transparência sobre cargos, vínculos e diárias pagas no TCE-RS.
            </span>
          </div>

          {/* Role Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setRoleFilter('TODOS')}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold shrink-0 border ${
                roleFilter === 'TODOS'
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Todos os cargos ({ccStaff.length})
            </button>
            {roleGroups.slice(0, 10).map(([role, count]) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold shrink-0 border ${
                  roleFilter === role
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {role} ({count})
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Buscar por cargo ou inicial do servidor..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCcStaff.map((s) => {
              const dStats = diariasByPersonNorm.get(normalizeName(s.full_name))
              return (
                <div
                  key={s.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {maskPublicServerName(s.full_name)}
                      </p>
                      <p className="text-[11px] font-semibold text-[#0F2942] truncate mt-0.5">
                        {s.role_title}
                      </p>
                    </div>
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                      CC
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {s.department || 'Cargos em Comissão / Gabinetes'}
                  </p>
                  {dStats && dStats.net > 0 && (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Plane className="h-3 w-3 text-sky-600" />
                        Diárias ({year === 'TODOS' ? '24–26' : year}):
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatBRL(dStats.net)} ({dStats.count}x)
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
