import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, Users, Building2, ChevronRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Commission, CouncilorStats, StaffMember } from '../types/database'
import { formatBRL, getInitials } from '../lib/format'

interface CommissionMemberRow {
  id: string
  commission_id: string
  role: string
  councilors: { id: string; parliamentary_name: string; slug: string; party: string } | null
}

const ROLE_LABELS: Record<string, string> = {
  presidente: 'Presidente',
  vice_presidente: 'Vice-Presidente',
  relator: 'Relator(a)',
  secretario: 'Secretário(a)',
  membro: 'Membro',
  suplente: 'Suplente',
}

export function StructurePage() {
  const [commissions, setCommissions] = useState<Commission[]>([])
  const [members, setMembers] = useState<CommissionMemberRow[]>([])
  const [councilors, setCouncilors] = useState<CouncilorStats[]>([])
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      supabase.from('commissions').select('*').eq('is_active', true).order('name'),
      supabase
        .from('commission_members')
        .select('id, commission_id, role, councilors(id, parliamentary_name, slug, party)'),
      supabase.from('v_councilor_stats').select('*').order('parliamentary_name'),
      supabase.from('staff_members').select('*').eq('is_active', true).order('full_name'),
    ]).then(([cmRes, memRes, cRes, stRes]) => {
      setCommissions((cmRes.data as Commission[]) || [])
      setMembers((memRes.data as unknown as CommissionMemberRow[]) || [])
      setCouncilors((cRes.data as CouncilorStats[]) || [])
      setStaff((stRes.data as StaffMember[]) || [])
      setLoading(false)
    })
  }, [])

  const totalAdvisors = staff.filter((s) => s.employment_type === 'comissionado').length

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      <div>
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 mb-1">
          <Building2 className="h-4 w-4" />
          Estrutura Interna e Funções
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          Comissões e Assessores por Gabinete
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Veja quem preside e compõe as comissões técnicas e quantos assessores atuam em cada
          gabinete da 19ª Legislatura.
        </p>
      </div>

      {/* Section 1: Commissions */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-600" />
            Comissões Parlamentares ({commissions.length})
          </h2>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {commissions.map((cm) => {
              const cmMembers = members.filter((m) => m.commission_id === cm.id)
              return (
                <div key={cm.id} className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-[#0F2942] px-2.5 py-0.5 text-xs font-bold text-white">
                        {cm.acronym || cm.type.toUpperCase()}
                      </span>
                      <span className="text-[11px] font-semibold uppercase text-slate-400">
                        {cm.type}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-extrabold text-slate-900">{cm.name}</h3>
                    {cm.description && (
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{cm.description}</p>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-bold uppercase text-slate-400 mb-2">
                      Integrantes ({cmMembers.length})
                    </p>
                    {cmMembers.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Membros em atualização pela Área Administrativa.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {cmMembers.map((m) =>
                          m.councilors ? (
                            <Link
                              key={m.id}
                              to={`/vereadores/${m.councilors.slug}`}
                              className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100 transition-colors"
                            >
                              <span className="font-bold text-slate-900">
                                {m.councilors.parliamentary_name}{' '}
                                <span className="font-normal text-slate-500">({m.councilors.party})</span>
                              </span>
                              <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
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
        )}
      </section>

      {/* Section 2: Advisors per Cabinet */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="h-5 w-5 text-[#0F2942]" />
              Assessores e Custo por Gabinete
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Total de assessores ativos cadastrados: <strong>{totalAdvisors}</strong>
            </p>
          </div>
          <Link to="/folha" className="text-xs font-semibold text-[#0F2942] hover:underline">
            Ver folha de pagamento completa →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {councilors.map((c) => {
            const cabinetStaff = staff.filter((s) => s.councilor_id === c.id)
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0F2942]/10 text-xs font-extrabold text-[#0F2942]">
                        {getInitials(c.parliamentary_name)}
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/vereadores/${c.slug}`}
                          className="text-sm font-bold text-slate-900 hover:text-[#0F2942] hover:underline truncate block"
                        >
                          {c.parliamentary_name}
                        </Link>
                        <p className="text-xs text-slate-500">{c.party}</p>
                      </div>
                    </div>
                    <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-800 shrink-0">
                      {cabinetStaff.length} {cabinetStaff.length === 1 ? 'assessor' : 'assessores'}
                    </span>
                  </div>

                  {cabinetStaff.length > 0 ? (
                    <ul className="mt-4 space-y-1.5">
                      {cabinetStaff.map((s) => (
                        <li
                          key={s.id}
                          className="rounded-lg bg-slate-50 px-3 py-2 text-xs flex flex-col"
                        >
                          <span className="font-semibold text-slate-800">{s.full_name}</span>
                          <span className="text-[11px] text-slate-500">
                            {s.role_title}
                            {s.appointment_ordinance ? ` • ${s.appointment_ordinance}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-xs text-slate-400 italic">
                      Nenhum assessor vinculado no cadastro atual.
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Custo consolidado:</span>
                  <Link
                    to={`/vereadores/${c.slug}`}
                    className="inline-flex items-center gap-1 font-bold text-[#0F2942] hover:underline"
                  >
                    {formatBRL(c.cabinet_total_cost)}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Section 3: Unlinked CCs / Advisors discovered from TCE-RS */}
      {staff.filter((s) => !s.councilor_id).length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Cargos em Comissão e Assessores Identificados (TCE-RS)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {staff.filter((s) => !s.councilor_id).length} servidores comissionados identificados
              automaticamente nos empenhos oficiais da Câmara (aguardando vínculo individual por
              gabinete via portarias).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {staff
              .filter((s) => !s.councilor_id)
              .map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <p className="font-bold text-slate-900 truncate">{s.full_name}</p>
                  <p className="text-[11px] text-slate-500 truncate">{s.role_title}</p>
                </div>
              ))}
          </div>
        </section>
      )}
    </div>
  )
}
