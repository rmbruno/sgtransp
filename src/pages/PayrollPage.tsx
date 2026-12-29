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
import { Search, Download, Banknote, Users, Briefcase, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { PayrollRecord } from '../types/database'
import { StatCard } from '../components/StatCard'
import { formatBRL, formatNumber, getMonthShort, maskPublicServerName, MONTHS_PT } from '../lib/format'

function getPayrollDisplayName(r: PayrollRecord): string {
  if (r.employment_type === 'vereador' || Boolean(r.councilor_id)) {
    return r.person_name
  }
  return maskPublicServerName(r.person_name)
}

const EMPLOYMENT_LABELS: Record<string, { label: string; color: string }> = {
  vereador: { label: 'Vereador', color: 'bg-[#0F2942]/10 text-[#0F2942] border-[#0F2942]/20' },
  comissionado: { label: 'Comissionado / Assessor', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  efetivo: { label: 'Servidor Efetivo', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  estagiario: { label: 'Estagiário', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  cedido: { label: 'Cedido', color: 'bg-slate-100 text-slate-700 border-slate-200' },
}

export function PayrollPage() {
  const [records, setRecords] = useState<PayrollRecord[]>([])
  const [year, setYear] = useState<string>('2026')
  const [month, setMonth] = useState<string>('TODOS')
  const [empType, setEmpType] = useState<string>('TODOS')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    let query = supabase
      .from('payroll_records')
      .select('*')
      .order('year', { ascending: false })
      .order('month', { ascending: false })
      .order('gross_salary', { ascending: false })
      .limit(2000)

    if (year !== 'TODOS') {
      query = query.eq('year', Number(year))
    }

    query.then(({ data }) => {
      setRecords((data as PayrollRecord[]) || [])
      setLoading(false)
    })
  }, [year])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter((r) => {
      if (month !== 'TODOS' && String(r.month) !== month) return false
      if (empType !== 'TODOS' && r.employment_type !== empType) return false
      if (
        q &&
        !r.person_name.toLowerCase().includes(q) &&
        !r.role_title.toLowerCase().includes(q) &&
        !(r.department || '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [records, month, empType, search])

  const totals = useMemo(() => {
    const gross = filtered.reduce((acc, r) => acc + Number(r.gross_salary || 0), 0)
    const net = filtered.reduce((acc, r) => acc + Number(r.net_salary || 0), 0)
    const comissionados = filtered
      .filter((r) => r.employment_type === 'comissionado')
      .reduce((acc, r) => acc + Number(r.gross_salary || 0), 0)
    const uniquePeople = new Set(filtered.map((r) => r.person_name.toLowerCase())).size
    return { gross, net, comissionados, uniquePeople }
  }, [filtered])

  const monthlyChart = useMemo(() => {
    const slots = Array.from({ length: 12 }, (_, idx) => ({
      month: getMonthShort(idx + 1),
      bruto: 0,
      comissionados: 0,
    }))
    for (const r of filtered) {
      const slot = slots[(r.month || 1) - 1]
      if (slot) {
        slot.bruto += Number(r.gross_salary || 0)
        if (r.employment_type === 'comissionado') {
          slot.comissionados += Number(r.gross_salary || 0)
        }
      }
    }
    return slots
  }, [filtered])

  const byTypeChart = useMemo(() => {
    const map: Record<string, number> = {}
    for (const r of filtered) {
      map[r.employment_type] = (map[r.employment_type] || 0) + Number(r.gross_salary || 0)
    }
    return Object.entries(map)
      .map(([k, total]) => ({
        tipo: EMPLOYMENT_LABELS[k]?.label.split(' ')[0] || k,
        total,
      }))
      .sort((a, b) => b.total - a.total)
  }, [filtered])

  function exportCSV() {
    const headers = ['Nome', 'Cargo', 'Vinculo', 'Lotacao', 'Ano', 'Mes', 'Bruto', 'Descontos', 'Liquido']
    const rows = filtered.map((r) => [
      `"${getPayrollDisplayName(r).replace(/"/g, '""')}"`,
      `"${r.role_title.replace(/"/g, '""')}"`,
      r.employment_type,
      `"${(r.department || '').replace(/"/g, '""')}"`,
      String(r.year),
      String(r.month),
      String(r.gross_salary),
      String(r.deductions),
      String(r.net_salary),
    ])
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sg_transparencia_folha_pagamento.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Folha de Pagamento e Remunerações
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gastos com pessoal da Câmara de Vereadores de São Gabriel (efetivos, assessores
            comissionados e agentes políticos).
          </p>
        </div>
        {filtered.length > 0 && (
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV ({filtered.length})
          </button>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard
          title="Folha Bruta no Recorte"
          value={loading ? '—' : formatBRL(totals.gross)}
          subtitle={`${formatNumber(filtered.length)} lançamentos`}
          icon={<Banknote className="h-5 w-5" />}
          accent="navy"
        />
        <StatCard
          title="Folha Líquida"
          value={loading ? '—' : formatBRL(totals.net)}
          subtitle="Após descontos legais"
          icon={<Wallet className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          title="Assessores / Comissionados"
          value={loading ? '—' : formatBRL(totals.comissionados)}
          subtitle={
            totals.gross > 0
              ? `${((totals.comissionados / totals.gross) * 100).toFixed(1)}% da folha bruta`
              : '0% da folha'
          }
          icon={<Briefcase className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          title="Pessoas Distintas"
          value={loading ? '—' : formatNumber(totals.uniquePeople)}
          subtitle="Servidores e vereadores listados"
          icon={<Users className="h-5 w-5" />}
          accent="sky"
        />
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nome, cargo ou gabinete..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:border-[#0F2942] focus:outline-none"
          />
        </div>
        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
        >
          <option value="TODOS">Todos os anos (2021–2026)</option>
          {[2026, 2025, 2024, 2023, 2022, 2021].map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
        >
          <option value="TODOS">Todos os meses</option>
          {MONTHS_PT.map((m) => (
            <option key={m.value} value={String(m.value)}>
              {m.label}
            </option>
          ))}
        </select>
        <select
          value={empType}
          onChange={(e) => setEmpType(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium focus:bg-white focus:border-[#0F2942] focus:outline-none"
        >
          <option value="TODOS">Todos os vínculos</option>
          {Object.entries(EMPLOYMENT_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {/* Charts */}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">Evolução Mensal da Folha</h2>
            <p className="text-xs text-slate-500 mb-4">Folha bruta total vs. cargos em comissão</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatBRL(Number(v))} />
                  <Bar dataKey="bruto" name="Folha Bruta" fill="#0F2942" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="comissionados" name="Comissionados" fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">Distribuição por Vínculo</h2>
            <p className="text-xs text-slate-500 mb-4">Total bruto por categoria</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byTypeChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="tipo" type="category" width={95} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatBRL(Number(v))} />
                  <Bar dataKey="total" name="Bruto" fill="#059669" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando folha de pagamento...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Banknote className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-800">Nenhum registro de folha neste filtro</p>
            <p className="text-xs text-slate-500 mt-1">
              Importe o arquivo CSV da folha oficial na{' '}
              <Link to="/admin" className="text-[#0F2942] font-semibold underline">
                Área Administrativa
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Nome / Cargo</th>
                  <th className="px-4 py-3 font-semibold">Vínculo</th>
                  <th className="px-4 py-3 font-semibold">Lotação / Gabinete</th>
                  <th className="px-4 py-3 font-semibold">Comp.</th>
                  <th className="px-4 py-3 font-semibold text-right">Bruto</th>
                  <th className="px-4 py-3 font-semibold text-right">Descontos</th>
                  <th className="px-4 py-3 font-semibold text-right">Líquido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const badge = EMPLOYMENT_LABELS[r.employment_type]
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900">{getPayrollDisplayName(r)}</p>
                        <p className="text-xs text-slate-500">{r.role_title}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        {badge && (
                          <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.color}`}>
                            {badge.label}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{r.department || '—'}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {getMonthShort(r.month)}/{r.year}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold">{formatBRL(r.gross_salary)}</td>
                      <td className="px-4 py-3.5 text-right text-slate-500">{formatBRL(r.deductions)}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-emerald-700">
                        {formatBRL(r.net_salary)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
