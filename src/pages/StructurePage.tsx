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
  month: number
  person_name: string
  role_title: string | null
  employment_type: string
  gross_salary: number
  external_hash: string | null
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
  const [tab, setTab] = useState<'comissoes' | 'gabinetes' | 'setores' | 'cargos'>('comissoes')
  const [sectorFilter, setSectorFilter] = useState<'TODOS' | 'CENTENARIO' | 'ANEXO'>('TODOS')
  const [cabinetStatus, setCabinetStatus] = useState<'ATIVOS' | 'AFASTADOS' | 'TODOS'>('ATIVOS')
  const [cabinetSearch, setCabinetSearch] = useState('')
  const [cabinetParty, setCabinetParty] = useState('TODOS')
  const [cabinetFilter, setCabinetFilter] = useState<'TODOS' | 'COM_EQUIPE' | 'COM_COMISSAO'>('TODOS')
  const [cabinetSort, setCabinetSort] = useState<'custo' | 'diarias' | 'assessores' | 'nome'>('custo')
  const [roleFilter, setRoleFilter] = useState<string>('TODOS')
  const [empFilter, setEmpFilter] = useState<'TODOS' | 'comissionado' | 'efetivo'>('TODOS')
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
      supabase
        .from('payroll_records')
        .select('year, month, person_name, role_title, employment_type, gross_salary, external_hash')
        .limit(2000),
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

  // Raio-X automático dos CCs: Cota base (15 × 3 = 45) vs Extras sob a caneta da Presidência/Mesa
  const ccPowerSummary = useMemo(() => {
    const nonElected = staff.filter((s) => s.employment_type !== 'vereador')
    const allCC = nonElected.filter((s) => s.employment_type === 'comissionado')
    const allEf = nonElected.filter((s) => s.employment_type === 'efetivo')

    const gabCC = allCC.filter((s) => s.assignment_type === 'gabinete')
    const orgaoCC = allCC.filter((s) => s.assignment_type === 'orgao_presidido')
    const indCC = allCC.filter((s) => s.assignment_type === 'indicacao_setor')
    const setorCC = allCC.filter((s) => s.assignment_type === 'setor_casa')

    const sumGross = (arr: StaffMember[]) =>
      arr.reduce((acc, s) => acc + Number(s.gross_salary || 0), 0)

    const extrasCC = [...orgaoCC, ...indCC, ...setorCC]
    const extrasMonthly = sumGross(extrasCC)
    const ratioCcPerEf = allEf.length > 0 ? allCC.length / allEf.length : allCC.length
    const boardCouncilors = councilors.filter(
      (c) => c.status === 'em_exercicio' && Boolean(c.board_role)
    )

    return {
      totalCC: allCC.length,
      totalEf: allEf.length,
      ratioCcPerEf,
      gabCount: gabCC.length,
      gabMonthly: sumGross(gabCC),
      orgaoCount: orgaoCC.length,
      indCount: indCC.length,
      setorCount: setorCC.length,
      extrasCount: extrasCC.length,
      extrasMonthly,
      extrasAnnualEst: extrasMonthly * 13.33,
      boardCouncilors,
    }
  }, [staff, councilors])

  const officialCargoSummary = useMemo(() => {
    const rows = payroll.filter((p) => p.external_hash?.startsWith('pronim-cargo-2026-11-'))
    return rows
      .map((r) => {
        const match = r.person_name.match(/\((\d+)\s+/)
        return {
          role: r.role_title || r.person_name,
          count: match ? Number(match[1]) : 1,
          employment_type: r.employment_type,
          gross: Number(r.gross_salary || 0),
        }
      })
      .sort((a, b) => b.count - a.count || b.gross - a.gross)
  }, [payroll])

  const sectorGroups = useMemo(() => {
    const map = new Map<string, StaffMember[]>()
    for (const s of staff) {
      if (s.employment_type === 'vereador') continue
      if (s.assignment_type === 'gabinete') continue
      const dept = (s.department || 'Cargo em Comissão (Pós-Organograma Jul/2026)').trim()
      const list = map.get(dept) || []
      list.push(s)
      map.set(dept, list)
    }
    return Array.from(map.entries())
      .map(([name, list]) => {
        const sorted = [...list].sort((a, b) => Number(b.gross_salary || 0) - Number(a.gross_salary || 0))
        const ccCount = sorted.filter((s) => s.employment_type === 'comissionado').length
        const efCount = sorted.filter((s) => s.employment_type === 'efetivo').length
        const monthlyGross = sorted.reduce((a, b) => a + Number(b.gross_salary || 0), 0)
        const isAnexo = name.toLowerCase().includes('(anexo)')
        return { name, list: sorted, ccCount, efCount, monthlyGross, isAnexo }
      })
      .sort((a, b) => b.monthlyGross - a.monthlyGross)
  }, [staff])

  const cabinetProjectionHighlight = useMemo(() => {
    const active = councilors.filter((c) => c.status === 'em_exercicio')
    const list = active
      .map((c) => {
        const direct = staff.filter(
          (s) => s.councilor_id === c.id && (!s.assignment_type || s.assignment_type === 'gabinete')
        )
        const monthly = direct.reduce((a, b) => a + Number(b.gross_salary || 0), 0)
        const annualProjected = monthly * 13.33 + (diariasByCouncilor.get(c.id) || 0)
        return { councilor: c, directCount: direct.length, monthly, annualProjected }
      })
      .filter((x) => x.monthly > 0)
      .sort((a, b) => b.annualProjected - a.annualProjected)
    return {
      highest: list[0] || null,
      lowest: list[list.length - 1] || null,
    }
  }, [councilors, staff, diariasByCouncilor])

  const buildingComparison = useMemo(() => {
    const centenario = sectorGroups
      .filter((g) => !g.isAnexo)
      .reduce((a, b) => a + b.monthlyGross, 0)
    const anexo = sectorGroups
      .filter((g) => g.isAnexo)
      .reduce((a, b) => a + b.monthlyGross, 0)
    const total = centenario + anexo
    return {
      centenario,
      anexo,
      total,
      centenarioPct: total > 0 ? Math.round((centenario / total) * 100) : 0,
      anexoPct: total > 0 ? Math.round((anexo / total) * 100) : 0,
    }
  }, [sectorGroups])

  const filteredSectorGroups = useMemo(() => {
    return sectorGroups.filter((g) => {
      if (sectorFilter === 'ANEXO') return g.isAnexo
      if (sectorFilter === 'CENTENARIO') return !g.isAnexo
      return true
    })
  }, [sectorGroups, sectorFilter])

  const outsideCabinetAdvisors = useMemo(() => {
    return staff
      .filter(
        (s) =>
          s.role_title.toLowerCase().includes('assessor') &&
          s.role_title.toLowerCase().includes('parlamentar') &&
          s.assignment_type !== 'gabinete'
      )
      .sort((a, b) => Number(b.gross_salary || 0) - Number(a.gross_salary || 0))
  }, [staff])

  const ccStaff = useMemo(
    () => staff.filter((s) => s.employment_type === 'comissionado'),
    [staff]
  )

  const activeNonElectedStaff = useMemo(
    () =>
      staff.filter((s) => {
        if (empFilter === 'comissionado') return s.employment_type === 'comissionado'
        if (empFilter === 'efetivo') return s.employment_type === 'efetivo'
        return s.employment_type !== 'vereador'
      }),
    [staff, empFilter]
  )

  const roleGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of activeNonElectedStaff) {
      const role = s.role_title.trim() || 'Cargo em Comissão'
      counts.set(role, (counts.get(role) || 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [activeNonElectedStaff])

  const filteredCcStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase()
    return activeNonElectedStaff
      .filter((s) => {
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
      .sort((a, b) => Number(b.gross_salary || 0) - Number(a.gross_salary || 0))
  }, [activeNonElectedStaff, roleFilter, staffSearch])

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

      {/* Raio-X dos CCs: Cota de Gabinete (3/Vereador) × Cargos sob a Caneta da Presidência & Mesa Diretora */}
      {!loading && ccPowerSummary.totalCC > 0 && (
        <section className="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/70 via-white to-slate-50 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                <Shield className="h-3.5 w-3.5 text-amber-600" />
                Raio-X dos Cargos em Comissão (CC) • Cota Base × Presidência/Mesa
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
                {ccPowerSummary.totalCC} Comissionados vs. {ccPowerSummary.totalEf} Efetivos Concursados (
                {ccPowerSummary.ratioCcPerEf.toFixed(1)} CCs por concursado)
              </h2>
            </div>
            <span className="rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-[11px] font-extrabold text-amber-900">
              {ccPowerSummary.extrasCount} CCs fora de gabinete
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">
                Cota Base de Gabinetes (15 × 3 = 45)
              </p>
              <p className="text-xl font-extrabold text-[#0F2942]">
                {ccPowerSummary.gabCount} <span className="text-xs font-semibold text-slate-400">ocupados</span>
              </p>
              <p className="text-[11px] text-emerald-700 font-bold">
                {formatBRL(ccPowerSummary.gabMonthly)}/mês
              </p>
            </div>

            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3.5 space-y-1">
              <p className="text-[10px] font-bold uppercase text-amber-900">
                CCs Extras sob Livre Nomeação da Presidência
              </p>
              <p className="text-xl font-extrabold text-amber-950">
                {ccPowerSummary.extrasCount}{' '}
                <span className="text-xs font-semibold text-amber-800/80">
                  ({ccPowerSummary.orgaoCount} órgão + {ccPowerSummary.setorCount + ccPowerSummary.indCount} setores)
                </span>
              </p>
              <p className="text-[11px] text-amber-900 font-bold">
                {formatBRL(ccPowerSummary.extrasMonthly)}/mês (~{formatBRL(ccPowerSummary.extrasAnnualEst)}/ano)
              </p>
            </div>

            <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase text-slate-500">
                Mesa Diretora Atual (Caneta da Casa)
              </p>
              {ccPowerSummary.boardCouncilors.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {ccPowerSummary.boardCouncilors.map((bc) => (
                    <Link
                      key={bc.id}
                      to={`/vereadores/${bc.slug}`}
                      className="rounded-lg bg-[#0F2942]/8 hover:bg-[#0F2942]/15 px-2 py-1 text-[11px] font-bold text-[#0F2942]"
                    >
                      {bc.parliamentary_name}{' '}
                      <span className="font-normal text-slate-500">({bc.board_role})</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">Composição sincronizada via API oficial.</p>
              )}
              <p className="text-[10px] text-slate-500 leading-snug">
                CCs em setores administrativos (RH, Diretoria, Anexo) não possuem vínculo formal a gabinete individual no Pronim-TB — respondem à nomeação da Presidência.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 4-Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'comissoes' as const, label: `Comissões (${commissions.length})`, icon: Award },
          { id: 'gabinetes' as const, label: `Gabinetes (${filteredCabinets.length})`, icon: Users },
          { id: 'setores' as const, label: `Setores da Casa (${sectorGroups.length})`, icon: Building2 },
          { id: 'cargos' as const, label: `Servidores (${staff.filter((s) => s.employment_type !== 'vereador').length})`, icon: Briefcase },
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
          {cabinetProjectionHighlight.highest && cabinetProjectionHighlight.lowest && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                to={`/vereadores/${cabinetProjectionHighlight.highest.councilor.slug}`}
                className="rounded-2xl border border-amber-200 bg-amber-50/50 hover:border-amber-300 p-4 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase text-amber-800">
                    Maior Projeção Anual de Gabinete (Equipe × 13,33 + Diárias)
                  </span>
                  <p className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                    {cabinetProjectionHighlight.highest.councilor.parliamentary_name} (
                    {cabinetProjectionHighlight.highest.councilor.party})
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {cabinetProjectionHighlight.highest.directCount} CCs •{' '}
                    {formatBRL(cabinetProjectionHighlight.highest.monthly)}/mês
                  </p>
                </div>
                <span className="text-sm font-extrabold text-amber-900 shrink-0">
                  {formatBRL(cabinetProjectionHighlight.highest.annualProjected)}/ano
                </span>
              </Link>
              <Link
                to={`/vereadores/${cabinetProjectionHighlight.lowest.councilor.slug}`}
                className="rounded-2xl border border-emerald-200 bg-emerald-50/50 hover:border-emerald-300 p-4 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase text-emerald-800">
                    Menor Projeção Anual de Gabinete (Equipe × 13,33 + Diárias)
                  </span>
                  <p className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                    {cabinetProjectionHighlight.lowest.councilor.parliamentary_name} (
                    {cabinetProjectionHighlight.lowest.councilor.party})
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {cabinetProjectionHighlight.lowest.directCount} CCs •{' '}
                    {formatBRL(cabinetProjectionHighlight.lowest.monthly)}/mês
                  </p>
                </div>
                <span className="text-sm font-extrabold text-emerald-800 shrink-0">
                  {formatBRL(cabinetProjectionHighlight.lowest.annualProjected)}/ano
                </span>
              </Link>
            </div>
          )}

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
                      {cabinetStaff.length > 0 ? (() => {
                        const directStaff = cabinetStaff.filter(
                          (s) => !s.assignment_type || s.assignment_type === 'gabinete'
                        )
                        const externalStaff = cabinetStaff.filter(
                          (s) =>
                            s.assignment_type === 'orgao_presidido' ||
                            s.assignment_type === 'indicacao_setor'
                        )
                        const totalMonthlyGross = cabinetStaff.reduce(
                          (a, b) => a + Number(b.gross_salary || 0),
                          0
                        )
                        return (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                              <span>
                                Gabinete ({directStaff.length})
                                {externalStaff.length > 0
                                  ? ` + Órgão/Setor (${externalStaff.length})`
                                  : ''}
                              </span>
                              {totalMonthlyGross > 0 && (
                                <span className="text-emerald-700">
                                  {formatBRL(totalMonthlyGross)}/mês
                                </span>
                              )}
                            </div>
                            {directStaff.length > 0 && (
                              <ul className="space-y-1.5">
                                {directStaff.map((s) => (
                                  <li
                                    key={s.id}
                                    className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-slate-800 block truncate">
                                        {maskPublicServerName(s.full_name)}
                                      </span>
                                      <span className="block text-[10px] text-slate-500 truncate">
                                        {s.role_title}
                                      </span>
                                    </div>
                                    {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                                      <span className="text-[11px] font-extrabold text-emerald-700 shrink-0">
                                        {formatBRL(Number(s.gross_salary))}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {externalStaff.length > 0 && (
                              <div className="pt-1.5 border-t border-indigo-100 space-y-1.5">
                                <p className="text-[10px] font-bold uppercase text-indigo-600">
                                  Órgão Presidido / Setor Externo ({externalStaff.length})
                                </p>
                                <ul className="space-y-1.5">
                                  {externalStaff.map((s) => (
                                    <li
                                      key={s.id}
                                      className="rounded-lg bg-indigo-50/60 border border-indigo-100 px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-semibold text-slate-800 block truncate">
                                          {maskPublicServerName(s.full_name)}
                                        </span>
                                        <span className="block text-[10px] text-indigo-700 truncate">
                                          {s.role_title}
                                          {s.department ? ` • ${s.department}` : ''}
                                        </span>
                                      </div>
                                      {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                                        <span className="text-[11px] font-extrabold text-emerald-700 shrink-0">
                                          {formatBRL(Number(s.gross_salary))}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )
                      })() : (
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

      {/* TAB 3: Setores da Casa (Edifício Centenário & Prédio Anexo) */}
      {tab === 'setores' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Setores Administrativos da Câmara (Centenário & Prédio Anexo)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Distribuição dos{' '}
                  <strong>{sectorGroups.reduce((a, b) => a + b.list.length, 0)} servidores</strong>{' '}
                  alocados fora dos 15 gabinetes (CCs + Efetivos), com folha bruta mensal por setor
                  (Nov/2026).
                </p>
              </div>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-extrabold text-emerald-800">
                Total Setores:{' '}
                {formatBRL(sectorGroups.reduce((a, b) => a + b.monthlyGross, 0))}/mês
              </span>
            </div>

            {buildingComparison.total > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100">
                  <div
                    style={{ width: `${buildingComparison.centenarioPct}%` }}
                    className="bg-[#0F2942] h-full"
                  />
                  <div
                    style={{ width: `${buildingComparison.anexoPct}%` }}
                    className="bg-sky-500 h-full"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600">
                    <strong className="text-[#0F2942]">Edifício Centenário:</strong>{' '}
                    {formatBRL(buildingComparison.centenario)}/mês ({buildingComparison.centenarioPct}%)
                  </span>
                  <span className="text-slate-600">
                    <strong className="text-sky-700">Prédio Anexo:</strong>{' '}
                    {formatBRL(buildingComparison.anexo)}/mês ({buildingComparison.anexoPct}%)
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'TODOS' as const, label: `Todos (${sectorGroups.length})` },
                {
                  id: 'CENTENARIO' as const,
                  label: `Edifício Centenário (${sectorGroups.filter((g) => !g.isAnexo).length})`,
                },
                {
                  id: 'ANEXO' as const,
                  label: `Prédio Anexo (${sectorGroups.filter((g) => g.isAnexo).length})`,
                },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSectorFilter(pill.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 border ${
                    sectorFilter === pill.id
                      ? 'bg-[#0F2942] text-white border-[#0F2942]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSectorGroups.map((sec) => (
              <div
                key={sec.name}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold mb-1 ${
                          sec.isAnexo
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {sec.isAnexo ? 'Prédio Anexo' : 'Edifício Centenário'}
                      </span>
                      <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                        {sec.name.replace(/\s*\(Anexo\)/i, '')}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {sec.list.length} {sec.list.length === 1 ? 'servidor' : 'servidores'}
                        {sec.ccCount > 0 ? ` • ${sec.ccCount} CC` : ''}
                        {sec.efCount > 0 ? ` • ${sec.efCount} Efetivo` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Barra visual Efetivos Concursados × Cargos em Comissão (CC) */}
                  {sec.list.length > 0 && (
                    <div className="space-y-1">
                      <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100">
                        <div
                          className="bg-emerald-600 h-full"
                          style={{ width: `${(sec.efCount / sec.list.length) * 100}%` }}
                          title={`Efetivos: ${sec.efCount}`}
                        />
                        <div
                          className="bg-amber-500 h-full"
                          style={{ width: `${(sec.ccCount / sec.list.length) * 100}%` }}
                          title={`CCs: ${sec.ccCount}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-emerald-700">
                          {Math.round((sec.efCount / sec.list.length) * 100)}% Efetivos
                        </span>
                        <span className="text-amber-700">
                          {Math.round((sec.ccCount / sec.list.length) * 100)}% CCs
                        </span>
                      </div>
                    </div>
                  )}

                  <ul className="space-y-1.5">
                    {sec.list.map((s) => (
                      <li
                        key={s.id}
                        className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-800 truncate">
                              {maskPublicServerName(s.full_name)}
                            </span>
                            <span
                              className={`rounded px-1 py-0.2 text-[9px] font-bold shrink-0 ${
                                s.employment_type === 'efetivo'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {s.employment_type === 'efetivo' ? 'Efetivo' : 'CC'}
                            </span>
                          </div>
                          <span className="block text-[10px] text-slate-500 truncate">
                            {s.role_title}
                          </span>
                        </div>
                        {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                          <span className="text-[11px] font-extrabold text-emerald-700 shrink-0">
                            {formatBRL(Number(s.gross_salary))}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Folha bruta (11/2026):</span>
                  <span className="font-extrabold text-[#0F2942]">
                    {formatBRL(sec.monthlyGross)}/mês
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Cargos em Comissão / Servidores (Agrupados + LGPD) */}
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

          {officialCargoSummary.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Quadro Oficial de Cargos — Pronim-TB (Nov/2026)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Distribuição oficial de{' '}
                    <strong>
                      {officialCargoSummary.reduce((a, b) => a + b.count, 0)} servidores/agentes
                    </strong>{' '}
                    (17 vereadores, 79 cargos em comissão e 13 efetivos) • Folha bruta:{' '}
                    <strong>
                      {formatBRL(officialCargoSummary.reduce((a, b) => a + b.gross, 0))}
                    </strong>
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {officialCargoSummary.map((item) => (
                  <div
                    key={item.role}
                    className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.role}</p>
                      <p className="text-[10px] text-slate-500">
                        {item.employment_type === 'vereador'
                          ? 'Agente Político'
                          : item.employment_type === 'efetivo'
                            ? 'Efetivo'
                            : 'Cargo em Comissão'}{' '}
                        • {formatBRL(item.gross)}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#0F2942] text-white px-2.5 py-0.5 text-[11px] font-extrabold shrink-0">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {outsideCabinetAdvisors.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-amber-950">
                  Radar de Transparência: {outsideCabinetAdvisors.length} Assessores Parlamentares
                  alocados fora de gabinetes
                </h3>
                <p className="text-[11px] text-amber-900/80 mt-0.5">
                  Cargos em comissão de <strong>Assessor(a) Parlamentar</strong> lotados em setores
                  administrativos da Casa (Presidência, Portaria, Licitações, Arquivo, Xerox/Protocolo,
                  SIC, Escola do Legislativo, etc.) • Custo bruto mensal:{' '}
                  <strong>
                    {formatBRL(
                      outsideCabinetAdvisors.reduce((a, b) => a + Number(b.gross_salary || 0), 0)
                    )}
                  </strong>
                  .
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {outsideCabinetAdvisors.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-white/90 border border-amber-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">
                        {maskPublicServerName(s.full_name)}
                      </p>
                      <p className="text-[10px] text-amber-900 truncate">
                        {s.department || 'Cargo em Comissão (Pós-Organograma Jul/2026)'}
                      </p>
                    </div>
                    {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                      <span className="text-[11px] font-extrabold text-emerald-700 shrink-0">
                        {formatBRL(Number(s.gross_salary))}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Employment Type Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'TODOS' as const, label: `Todos os servidores (${staff.filter((s) => s.employment_type !== 'vereador').length})` },
              { id: 'comissionado' as const, label: `Comissionados / CC (${ccStaff.length})` },
              { id: 'efetivo' as const, label: `Efetivos (${staff.filter((s) => s.employment_type === 'efetivo').length})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setEmpFilter(pill.id)
                  setRoleFilter('TODOS')
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 border ${
                  empFilter === pill.id
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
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
              Todos os cargos ({activeNonElectedStaff.length})
            </button>
            {roleGroups.slice(0, 12).map(([role, count]) => (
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
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                        s.employment_type === 'efetivo'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      {s.employment_type === 'efetivo' ? 'Efetivo' : 'CC'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {s.department || 'Cargos em Comissão / Gabinetes'}
                  </p>
                  {s.gross_salary != null && Number(s.gross_salary) > 0 && (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                        Bruto ({s.salary_reference || '11/2026'}):
                      </span>
                      <span className="font-extrabold text-emerald-700">
                        {formatBRL(Number(s.gross_salary))}
                      </span>
                    </div>
                  )}
                  {dStats && dStats.net > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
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
