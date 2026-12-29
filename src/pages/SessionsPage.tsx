import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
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
  CalendarCheck,
  AlertCircle,
  Plane,
  FileText,
  Video,
  ChevronDown,
  ChevronUp,
  Users,
  Search,
  ExternalLink,
  HelpCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { AttendanceWithDiaria, Councilor, Session } from '../types/database'
import { ATTENDANCE_STATUS_META, formatBRL, formatDateBR, getInitials } from '../lib/format'
import { StatCard } from '../components/StatCard'

const SESSION_TYPE_LABELS: Record<string, string> = {
  ordinaria: 'Sessão Ordinária',
  extraordinaria: 'Sessão Extraordinária',
  solene: 'Sessão Solene',
  audiencia_publica: 'Audiência Pública',
}

const JUSTIF_CAT_LABELS: Record<string, { label: string; cls: string }> = {
  saude: { label: 'Saúde / Médico', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  viagem_oficial: { label: 'Viagem Oficial', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  licenca: { label: 'Licença', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  compromisso_institucional: { label: 'Compromisso / Pessoal', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  nao_informada: { label: 'Motivo não detalhado na ementa', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
}

export function SessionsPage() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [attendance, setAttendance] = useState<AttendanceWithDiaria[]>([])
  const [councilors, setCouncilors] = useState<Councilor[]>([])
  const [year, setYear] = useState<'TODOS' | '2026' | '2025' | '2024' | '2023' | '2022' | '2021'>('2026')
  const [viewTab, setViewTab] = useState<'sessoes' | 'ranking' | 'falta_diaria'>('sessoes')
  const [search, setSearch] = useState('')
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(25)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('sessions').select('*').order('session_date', { ascending: false }).limit(1200),
      supabase
        .from('v_attendance_with_diarias')
        .select('*')
        .order('session_date', { ascending: false })
        .limit(4000),
      supabase.from('councilors').select('*').order('parliamentary_name'),
    ]).then(([sRes, aRes, cRes]) => {
      const sList = (sRes.data as Session[]) || []
      setSessions(sList)
      setAttendance((aRes.data as AttendanceWithDiaria[]) || [])
      setCouncilors((cRes.data as Councilor[]) || [])
      if (sList.length > 0) setExpandedSessionId(sList[0].id)
      setLoading(false)
    })
  }, [])

  const councilorMap = useMemo(() => {
    const m = new Map<string, Councilor>()
    councilors.forEach((c) => m.set(c.id, c))
    return m
  }, [councilors])

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sessions.filter((s) => {
      if (year !== 'TODOS' && !s.session_date.startsWith(year)) return false
      if (!q) return true
      if (s.session_number.toLowerCase().includes(q) || (s.summary || '').toLowerCase().includes(q)) {
        return true
      }
      // Also match if any absent councilor in this session matches search
      return attendance.some((a) => {
        if (a.session_id !== s.id) return false
        const c = councilorMap.get(a.councilor_id)
        return (
          (c?.parliamentary_name || '').toLowerCase().includes(q) ||
          (a.justification || '').toLowerCase().includes(q)
        )
      })
    })
  }, [sessions, year, search, attendance, councilorMap])

  const filteredAttendance = useMemo(() => {
    return attendance.filter((a) => year === 'TODOS' || a.session_date.startsWith(year))
  }, [attendance, year])

  const absences = useMemo(
    () => filteredAttendance.filter((a) => a.status !== 'presente'),
    [filteredAttendance]
  )

  const faltaDiariaList = useMemo(
    () => absences.filter((a) => Boolean(a.matched_diaria_id)),
    [absences]
  )

  const kpis = useMemo(() => {
    const genericCount = absences.filter((a) => a.justification_category === 'nao_informada').length
    const genericPct = absences.length > 0 ? Math.round((genericCount / absences.length) * 100) : 0
    return {
      sessionsCount: filteredSessions.length,
      absencesCount: absences.length,
      faltaDiariaCount: faltaDiariaList.length,
      genericPct,
      genericCount,
    }
  }, [filteredSessions, absences, faltaDiariaList])

  const latestSession = filteredSessions[0] || null
  const latestAbsences = useMemo(() => {
    if (!latestSession) return []
    return absences.filter((a) => a.session_id === latestSession.id)
  }, [latestSession, absences])

  const emptiestSessions = useMemo(() => {
    const bySession = new Map<string, { session: Session; count: number; withDiaria: number }>()
    for (const s of filteredSessions) {
      const sAbs = absences.filter((a) => a.session_id === s.id)
      if (sAbs.length >= 2) {
        bySession.set(s.id, {
          session: s,
          count: sAbs.length,
          withDiaria: sAbs.filter((a) => Boolean(a.matched_diaria_id)).length,
        })
      }
    }
    return Array.from(bySession.values())
      .sort((a, b) => b.count - a.count || b.session.session_date.localeCompare(a.session.session_date))
      .slice(0, 4)
  }, [filteredSessions, absences])

  const rankingByCouncilor = useMemo(() => {
    const map = new Map<
      string,
      {
        councilor: Councilor
        totalAbsences: number
        withDiaria: number
        generic: number
        records: AttendanceWithDiaria[]
      }
    >()
    for (const a of absences) {
      const c = councilorMap.get(a.councilor_id)
      if (!c) continue
      const cur = map.get(c.id) || {
        councilor: c,
        totalAbsences: 0,
        withDiaria: 0,
        generic: 0,
        records: [],
      }
      cur.totalAbsences++
      if (a.matched_diaria_id) cur.withDiaria++
      if (a.justification_category === 'nao_informada') cur.generic++
      cur.records.push(a)
      map.set(c.id, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.totalAbsences - a.totalAbsences)
  }, [absences, councilorMap])

  const rankingChartData = useMemo(() => {
    return rankingByCouncilor.slice(0, 8).map((r) => ({
      nome:
        r.councilor.parliamentary_name.length > 18
          ? `${r.councilor.parliamentary_name.slice(0, 18)}…`
          : r.councilor.parliamentary_name,
      ausencias: r.totalAbsences,
      comDiaria: r.withDiaria,
    }))
  }, [rankingByCouncilor])

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
      <div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
          <CalendarCheck className="h-3.5 w-3.5" />
          Assiduidade, Justificativas e Diárias
        </span>
        <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
          Sessões e Presenças
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Justificativas oficiais de ausência protocoladas na Câmara cruzadas automaticamente com
          diárias do TCE-RS.
        </p>
      </div>

      {/* 1-Tap Year Filter Pills */}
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
            onClick={() => {
              setYear(pill.id)
              setVisibleCount(25)
            }}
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
          title="Sessões c/ Registros"
          value={loading ? '—' : String(kpis.sessionsCount)}
          subtitle={year === 'TODOS' ? '2024 a 2026' : `Ano ${year}`}
          icon={<CalendarCheck className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="navy"
        />
        <StatCard
          title="Ausências / Justif."
          value={loading ? '—' : String(kpis.absencesCount)}
          subtitle="Protocoladas na Câmara"
          icon={<AlertCircle className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="amber"
        />
        <StatCard
          title="Falta × Diária"
          value={loading ? '—' : String(kpis.faltaDiariaCount)}
          subtitle="Coincidem com viagem paga"
          icon={<Plane className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="sky"
        />
        <StatCard
          title="Motivo Genérico"
          value={loading ? '—' : `${kpis.genericPct}%`}
          subtitle={`${kpis.genericCount} sem motivo na ementa`}
          icon={<HelpCircle className="h-4 w-4 sm:h-5 sm:w-5" />}
          accent="emerald"
        />
      </div>

      {/* "Última Sessão em 1 Minuto" */}
      {latestSession && (
        <section className="rounded-3xl bg-[#0F2942] text-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-0.5 text-[11px] font-bold text-emerald-300">
              Última Sessão Registrada
            </span>
            <span className="text-xs text-slate-300">{formatDateBR(latestSession.session_date)}</span>
          </div>
          <h2 className="text-base sm:text-xl font-extrabold">
            {SESSION_TYPE_LABELS[latestSession.session_type] || latestSession.session_type} nº{' '}
            {latestSession.session_number}
          </h2>
          {latestSession.summary && (
            <p className="mt-1.5 text-xs sm:text-sm text-slate-200 leading-relaxed max-w-3xl">
              {latestSession.summary}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {latestSession.minutes_url && (
              <a
                href={latestSession.minutes_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 font-semibold"
              >
                <FileText className="h-3.5 w-3.5" />
                Protocolo Oficial
              </a>
            )}
            {latestSession.video_url && (
              <a
                href={latestSession.video_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 font-semibold"
              >
                <Video className="h-3.5 w-3.5" />
                Vídeo
              </a>
            )}
          </div>

          {latestAbsences.length > 0 && (
            <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Ausências protocoladas nesta data ({latestAbsences.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {latestAbsences.map((a) => {
                  const c = councilorMap.get(a.councilor_id)
                  return (
                    <div key={a.id} className="rounded-xl bg-white/8 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={c ? `/vereadores/${c.slug}` : '/vereadores'}
                          className="font-bold text-white hover:underline"
                        >
                          {c?.parliamentary_name || 'Vereador'}
                        </Link>
                        {a.minutes_url && (
                          <a
                            href={a.minutes_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-emerald-300 hover:underline inline-flex items-center gap-0.5"
                          >
                            Ver doc <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <p className="text-slate-300 mt-0.5 text-[11px]">
                        {a.justification || 'Justificativa de ausência sem detalhamento na ementa.'}
                      </p>
                      {a.matched_diaria_id && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300">
                          <Plane className="h-3 w-3" />
                          Diária TCE-RS: {a.diaria_destination} ({formatBRL(a.diaria_amount_net)})
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Raio-X Plenário Esvaziado + Transparência das Justificativas */}
      {!loading && emptiestSessions.length > 0 && (
        <section className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-amber-950">
                Raio-X “Plenário Esvaziado” ({year === 'TODOS' ? '2024–2026' : year})
              </h2>
              <p className="text-[11px] text-amber-900/80">
                Sessões com maior número de ausências simultâneas • Transparência das justificativas:{' '}
                <strong>{100 - kpis.genericPct}% com motivo detalhado</strong> ({kpis.genericPct}% genéricas).
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {emptiestSessions.map((item) => (
              <button
                key={item.session.id}
                type="button"
                onClick={() => {
                  setViewTab('sessoes')
                  setExpandedSessionId(item.session.id)
                }}
                className="text-left rounded-xl bg-white border border-amber-200/80 hover:border-amber-400 p-3 transition-colors text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[#0F2942]">
                    {formatDateBR(item.session.session_date)}
                  </span>
                  <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-extrabold">
                    {item.count} faltas
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  Sessão {item.session.session_number}
                  {item.withDiaria > 0 ? ` • ${item.withDiaria} c/ diária` : ''}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Clean 3-Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'sessoes' as const, label: `Por Sessão (${filteredSessions.length})`, icon: CalendarCheck },
          { id: 'ranking' as const, label: `Ranking por Vereador (${rankingByCouncilor.length})`, icon: Users },
          { id: 'falta_diaria' as const, label: `Radar Falta × Diária (${faltaDiariaList.length})`, icon: Plane },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setViewTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
              viewTab === id
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Sessions History */}
      {viewTab === 'sessoes' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setVisibleCount(25)
              }}
              placeholder="Buscar por vereador, justificativa ou nº da sessão..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
            />
          </div>

          {filteredSessions.slice(0, visibleCount).map((s) => {
            const isOpen = expandedSessionId === s.id
            const sAtt = attendance.filter((a) => a.session_id === s.id)
            const hasDiariaMatch = sAtt.some((a) => Boolean(a.matched_diaria_id))
            return (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedSessionId(isOpen ? null : s.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-[#0F2942]">
                        {formatDateBR(s.session_date)}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {SESSION_TYPE_LABELS[s.session_type] || s.session_type} nº {s.session_number}
                      </span>
                      {hasDiariaMatch && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                          <Plane className="h-2.5 w-2.5" /> Diária
                        </span>
                      )}
                    </div>
                    {s.summary && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">{s.summary}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800">
                      {sAtt.length} {sAtt.length === 1 ? 'ausência' : 'ausências'}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-100 p-4 bg-slate-50/40 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {sAtt.map((a) => {
                        const c = councilorMap.get(a.councilor_id)
                        const meta = ATTENDANCE_STATUS_META[a.status]
                        const jCat = a.justification_category
                          ? JUSTIF_CAT_LABELS[a.justification_category]
                          : null
                        return (
                          <div
                            key={a.id}
                            className="rounded-xl border border-slate-200/70 bg-white p-3 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                to={c ? `/vereadores/${c.slug}` : '/vereadores'}
                                className="font-bold text-slate-900 hover:underline truncate"
                              >
                                {c?.parliamentary_name || 'Vereador'}
                              </Link>
                              {meta && (
                                <span
                                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                                >
                                  {meta.label}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">
                              {a.justification || 'Justificativa sem detalhamento na ementa.'}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                              <div className="flex flex-wrap items-center gap-1">
                                {jCat && (
                                  <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${jCat.cls}`}>
                                    {jCat.label}
                                  </span>
                                )}
                                {a.matched_diaria_id && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                                    <Plane className="h-2.5 w-2.5" />
                                    {a.diaria_destination} ({formatBRL(a.diaria_amount_net)})
                                  </span>
                                )}
                              </div>
                              {a.minutes_url && (
                                <a
                                  href={a.minutes_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0F2942] hover:underline"
                                >
                                  Protocolo <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {visibleCount < filteredSessions.length && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + 30)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-[#0F2942] hover:bg-slate-50"
              >
                Mostrar mais sessões ({filteredSessions.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Ranking by Councilor */}
      {viewTab === 'ranking' && (
        <div className="space-y-5">
          {rankingChartData.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Mais Ausências Justificadas ({year === 'TODOS' ? '2024–2026' : year})
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mb-3">
                Total de justificativas protocoladas vs. ausências com diária paga
              </p>
              <div className="h-60 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rankingChartData} layout="vertical" margin={{ left: -10, right: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                    <YAxis dataKey="nome" type="category" width={120} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="ausencias" name="Ausências" fill="#d97706" radius={[0, 5, 5, 0]} />
                    <Bar dataKey="comDiaria" name="Com Diária" fill="#0284c7" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rankingByCouncilor.map(({ councilor: c, totalAbsences, withDiaria, generic, records }) => (
              <Link
                key={c.id}
                to={`/vereadores/${c.slug}`}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 hover:border-[#0F2942]/40 transition-colors space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F2942]/10 text-xs font-bold text-[#0F2942]">
                      {getInitials(c.parliamentary_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{c.parliamentary_name}</p>
                      <p className="text-[11px] text-slate-500">{c.party}</p>
                    </div>
                  </div>
                  <span className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-extrabold text-amber-800 shrink-0">
                    {totalAbsences} {totalAbsences === 1 ? 'falta' : 'faltas'}
                  </span>
                </div>

                {/* Mini Heatmap of absences */}
                <div className="flex flex-wrap gap-1">
                  {records.slice(0, 24).map((rec) => (
                    <span
                      key={rec.id}
                      title={`${formatDateBR(rec.session_date)} — ${rec.justification || 'Sem motivo detalhado'}`}
                      className={`h-3 w-3 rounded-xs ${
                        rec.matched_diaria_id
                          ? 'bg-sky-500'
                          : rec.justification_category === 'saude'
                          ? 'bg-rose-400'
                          : 'bg-amber-400'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span>
                    Com diária: <strong className="text-sky-700">{withDiaria}</strong>
                  </span>
                  <span>
                    Sem motivo na ementa: <strong className="text-slate-700">{generic}</strong>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Radar Falta × Diária */}
      {viewTab === 'falta_diaria' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
            <strong>Cruzamento Automático Falta × Diária:</strong> exibe todas as justificativas de
            ausência protocoladas na Câmara cuja data coincide com uma viagem oficial paga com
            diária registrada no TCE-RS.
          </div>

          {faltaDiariaList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Nenhuma ausência coincidente com diária encontrada neste ano.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {faltaDiariaList.map((a) => {
                const c = councilorMap.get(a.councilor_id)
                return (
                  <article
                    key={a.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={c ? `/vereadores/${c.slug}` : '/vereadores'}
                          className="text-sm font-bold text-slate-900 hover:text-[#0F2942] hover:underline"
                        >
                          {c?.parliamentary_name || 'Vereador'}
                        </Link>
                        <p className="text-[11px] text-slate-500">
                          Ausência em {formatDateBR(a.session_date)} • {c?.party}
                        </p>
                      </div>
                      <span className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-xs font-extrabold text-sky-800 shrink-0">
                        {formatBRL(a.diaria_amount_net)}
                      </span>
                    </div>
                    <p className="font-semibold text-[#0F2942] inline-flex items-center gap-1">
                      <Plane className="h-3.5 w-3.5" />
                      {a.diaria_destination} {a.diaria_ordinance ? `(${a.diaria_ordinance})` : ''}
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      <strong>Justificativa na Câmara:</strong> {a.justification || 'Não detalhada'}
                    </p>
                    {a.minutes_url && (
                      <a
                        href={a.minutes_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F2942] hover:underline"
                      >
                        Ver protocolo oficial na Câmara <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
