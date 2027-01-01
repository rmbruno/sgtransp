import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { extractTextFromPdf } from '../lib/pdfText'
import { formatDateBR, normalizeName } from '../lib/format'
import type { Councilor } from '../types/database'

interface PortariaRegistryRow {
  id: string
  external_id: string
  number: string
  year: number
  title: string
  summary: string | null
  published_at: string | null
  category: 'nomeacao' | 'exoneracao' | 'relotacao' | 'comissao' | 'sindicancia' | 'outro'
  source_url: string | null
  status: 'pendente' | 'processada' | 'ignorada'
}

interface ParsedPortariaDraft {
  id: string
  filename: string
  selected: boolean
  ordinance_number: string
  action: 'nomeacao' | 'exoneracao' | 'relotacao' | 'comissao' | 'outro'
  server_name: string
  role_title: string
  councilor_id: string
  department: string
  assignment_type: 'gabinete' | 'orgao_presidido' | 'indicacao_setor' | 'setor_casa'
  effective_date: string
  summary: string
}

const CAT_BADGE: Record<PortariaRegistryRow['category'], { label: string; cls: string }> = {
  nomeacao: { label: 'Nomeação', cls: 'bg-emerald-100 text-emerald-800' },
  exoneracao: { label: 'Exoneração', cls: 'bg-rose-100 text-rose-800' },
  relotacao: { label: 'Relotação / Lotação', cls: 'bg-sky-100 text-sky-800' },
  comissao: { label: 'Comissão', cls: 'bg-indigo-100 text-indigo-800' },
  sindicancia: { label: 'Sindicância', cls: 'bg-amber-100 text-amber-900' },
  outro: { label: 'Rotina / Outro', cls: 'bg-slate-100 text-slate-600' },
}

function matchCouncilorId(name: string | null | undefined, councilors: Councilor[]): string {
  const n = normalizeName(name || '')
  if (!n || n.length < 3) return ''
  const hit = councilors.find((c) => {
    const pn = normalizeName(c.parliamentary_name)
    const fn = normalizeName(c.full_name)
    return n.includes(pn) || pn.includes(n) || n.includes(fn) || fn.includes(n)
  })
  return hit?.id || ''
}

export function AdminPortariasTab({
  councilors,
  onApplied,
}: {
  councilors: Councilor[]
  onApplied?: () => void
}) {
  const [year, setYear] = useState<number>(2026)
  const [rows, setRows] = useState<PortariaRegistryRow[]>([])
  const [catFilter, setCatFilter] = useState<'RELEVANTES' | 'nomeacao' | 'exoneracao' | 'relotacao' | 'comissao' | 'TODAS'>('RELEVANTES')
  const [statusFilter, setStatusFilter] = useState<'pendente' | 'processada' | 'TODAS'>('pendente')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [parsingPdfs, setParsingPdfs] = useState(false)
  const [parseProgress, setParseProgress] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [drafts, setDrafts] = useState<ParsedPortariaDraft[]>([])
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  async function loadPortarias(targetYear = year) {
    setLoading(true)
    const { data } = await supabase
      .from('portarias_registry')
      .select('*')
      .eq('year', targetYear)
      .order('published_at', { ascending: false })
      .limit(600)
    setRows((data as PortariaRegistryRow[]) || [])
    setLoading(false)
  }

  useEffect(() => {
    loadPortarias(year)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year])

  async function handleSyncRadar() {
    setSyncing(true)
    setMsg(null)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.')

      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-portarias`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ action: 'sync', year, maxPages: 12 }),
      })
      const json = await resp.json().catch(() => null)
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || `Erro HTTP ${resp.status}`)
      }
      setMsg({
        type: 'ok',
        text: `Radar ${year} concluído (${json.pagesScanned} páginas): ${json.totalFound} portarias catalogadas, sendo ${json.relevantFound} relevantes de pessoal/comissões.`,
      })
      await loadPortarias(year)
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao vasculhar portarias.' })
    } finally {
      setSyncing(false)
    }
  }

  async function handleUpdateRowStatus(id: string, status: PortariaRegistryRow['status']) {
    const { error } = await supabase
      .from('portarias_registry')
      .update({ status, processed_at: status === 'processada' ? new Date().toISOString() : null })
      .eq('id', id)
    if (!error) {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)))
    }
  }

  async function handlePdfUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    e.target.value = ''

    setParsingPdfs(true)
    setMsg(null)
    const newDrafts: ParsedPortariaDraft[] = []

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada.')

      const councilorNames = councilors.map((c) => c.parliamentary_name)

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        setParseProgress(`Lendo PDF ${i + 1} de ${files.length}: ${file.name}...`)
        const text = await extractTextFromPdf(file)

        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-portarias`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            action: 'parse',
            filename: file.name,
            text,
            councilorNames,
          }),
        })
        const json = await resp.json().catch(() => null)
        if (!resp.ok || !json?.ok) {
          throw new Error(`Falha em ${file.name}: ${json?.error || `HTTP ${resp.status}`}`)
        }

        const p = json.parsed || {}
        const matchedCid = matchCouncilorId(p.councilor_name || p.department, councilors)
        const act = (['nomeacao', 'exoneracao', 'relotacao', 'comissao', 'outro'].includes(p.action)
          ? p.action
          : 'outro') as ParsedPortariaDraft['action']
        const assign = (['gabinete', 'orgao_presidido', 'indicacao_setor', 'setor_casa'].includes(p.assignment_type)
          ? p.assignment_type
          : matchedCid
            ? 'gabinete'
            : 'setor_casa') as ParsedPortariaDraft['assignment_type']

        newDrafts.push({
          id: `${Date.now()}-${i}`,
          filename: file.name,
          selected: act === 'nomeacao' || act === 'exoneracao' || act === 'relotacao',
          ordinance_number: String(p.ordinance_number || file.name.replace(/\.pdf$/i, '')),
          action: act,
          server_name: String(p.server_name || ''),
          role_title: String(p.role_title || 'Assessor Parlamentar'),
          councilor_id: matchedCid,
          department: String(p.department || ''),
          assignment_type: assign,
          effective_date: String(p.effective_date || new Date().toISOString().slice(0, 10)),
          summary: String(p.summary || ''),
        })

        // Respeita limite seguro NVIDIA (< 35 RPM)
        if (i < files.length - 1) {
          await new Promise((r) => setTimeout(r, 1800))
        }
      }

      setDrafts((prev) => [...newDrafts, ...prev])
      setMsg({
        type: 'ok',
        text: `${newDrafts.length} PDF(s) analisados pela IA NVIDIA! Confira os vínculos abaixo e clique em "Aplicar no Banco".`,
      })
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao ler PDFs.' })
    } finally {
      setParsingPdfs(false)
      setParseProgress(null)
    }
  }

  async function handleApplyDrafts() {
    const chosen = drafts.filter((d) => d.selected && d.server_name.trim().length >= 3)
    if (chosen.length === 0) {
      setMsg({ type: 'err', text: 'Selecione pelo menos 1 portaria com nome do servidor preenchido.' })
      return
    }

    setApplying(true)
    setMsg(null)
    let applied = 0

    try {
      const { data: existingStaff } = await supabase.from('staff_members').select('id, full_name')
      const staffByNorm = new Map<string, string>(
        (existingStaff || []).map((s: { id: string; full_name: string }) => [normalizeName(s.full_name), s.id])
      )

      for (const d of chosen) {
        const normServer = normalizeName(d.server_name)
        const existingId = staffByNorm.get(normServer)
        const councilorObj = councilors.find((c) => c.id === d.councilor_id)
        const dept =
          d.department.trim() ||
          (councilorObj && d.assignment_type === 'gabinete'
            ? `Gabinete ${councilorObj.parliamentary_name}`
            : 'Estrutura da Casa')

        if (d.action === 'exoneracao') {
          if (existingId) {
            await supabase
              .from('staff_members')
              .update({
                is_active: false,
                appointment_ordinance: `Exonerado: ${d.ordinance_number}`,
              })
              .eq('id', existingId)
            applied++
          }
        } else if (d.action === 'nomeacao' || d.action === 'relotacao') {
          const payload = {
            full_name: d.server_name.trim(),
            role_title: d.role_title.trim() || 'Assessor Parlamentar',
            employment_type: 'comissionado',
            councilor_id: d.assignment_type === 'setor_casa' ? null : d.councilor_id || null,
            department: dept,
            assignment_type: d.councilor_id ? d.assignment_type : 'setor_casa',
            appointment_ordinance: d.ordinance_number.trim() || null,
            start_date: d.effective_date || null,
            is_active: true,
          }
          if (existingId) {
            await supabase.from('staff_members').update(payload).eq('id', existingId)
          } else {
            const { data: inserted } = await supabase.from('staff_members').insert(payload).select('id').single()
            if (inserted?.id) staffByNorm.set(normServer, inserted.id)
          }
          applied++
        }

        // Marca portaria correspondente na fila como processada se o número bater
        const numMatch = d.ordinance_number.match(/(\d{1,4})/)
        if (numMatch) {
          const padded = numMatch[1].padStart(4, '0')
          await supabase
            .from('portarias_registry')
            .update({ status: 'processada', processed_at: new Date().toISOString() })
            .eq('year', year)
            .eq('number', padded)
        }
      }

      setDrafts((prev) => prev.filter((d) => !d.selected))
      setMsg({
        type: 'ok',
        text: `${applied} movimentação(ões) de pessoal aplicadas com sucesso em staff_members! (Nomes continuam mascarados automaticamente pela LGPD no portal público.)`,
      })
      await loadPortarias(year)
      onApplied?.()
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao aplicar portarias.' })
    } finally {
      setApplying(false)
    }
  }

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (catFilter === 'RELEVANTES' && r.category === 'outro') return false
      if (catFilter !== 'RELEVANTES' && catFilter !== 'TODAS' && r.category !== catFilter) return false
      if (statusFilter !== 'TODAS' && r.status !== statusFilter) return false
      return true
    })
  }, [rows, catFilter, statusFilter])

  const counts = useMemo(() => {
    const relevantes = rows.filter((r) => r.category !== 'outro').length
    const pendentesRel = rows.filter((r) => r.category !== 'outro' && r.status === 'pendente').length
    const nomeacoes = rows.filter((r) => r.category === 'nomeacao').length
    const exoneracoes = rows.filter((r) => r.category === 'exoneracao').length
    return { total: rows.length, relevantes, pendentesRel, nomeacoes, exoneracoes }
  }, [rows])

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg.text}
        </div>
      )}

      {/* BLOCO 1: Upload em Lote de PDFs + IA NVIDIA */}
      <section className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              Leitor em Lote de PDFs de Portarias (IA NVIDIA)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Baixe os PDFs das portarias relevantes abaixo e arraste vários de uma vez aqui. A IA extrai
              servidor, cargo, ato (nomeação/exoneração) e já sugere o gabinete do vereador para você confirmar.
            </p>
          </div>
          <label className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] hover:bg-[#1a3a5c] px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer shrink-0">
            {parsingPdfs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {parsingPdfs ? 'Analisando PDFs...' : 'Selecionar PDFs de Portarias'}
            <input
              type="file"
              accept=".pdf"
              multiple
              disabled={parsingPdfs}
              onChange={handlePdfUpload}
              className="hidden"
            />
          </label>
        </div>

        {parseProgress && (
          <p className="text-xs font-bold text-indigo-800 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {parseProgress}
          </p>
        )}

        {/* Tabela de Pré-Visualização e Confirmação */}
        {drafts.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Pré-visualização para confirmação ({drafts.length} PDFs lidos)
              </h3>
              <button
                type="button"
                disabled={applying}
                onClick={handleApplyDrafts}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}
                {applying ? 'Aplicando...' : 'Confirmar e Aplicar Selecionados no Banco'}
              </button>
            </div>

            <div className="space-y-2.5">
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center text-xs"
                >
                  <div className="sm:col-span-3 flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={d.selected}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, selected: e.target.checked } : x))
                        )
                      }
                      className="mt-1"
                    />
                    <div className="min-w-0">
                      <p className="font-extrabold text-[#0F2942] truncate">{d.ordinance_number}</p>
                      <select
                        value={d.action}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((x) =>
                              x.id === d.id
                                ? { ...x, action: e.target.value as ParsedPortariaDraft['action'] }
                                : x
                            )
                          )
                        }
                        className="mt-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
                      >
                        <option value="nomeacao">Nomeação</option>
                        <option value="exoneracao">Exoneração</option>
                        <option value="relotacao">Relotação</option>
                        <option value="comissao">Comissão</option>
                        <option value="outro">Outro</option>
                      </select>
                    </div>
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <input
                      type="text"
                      value={d.server_name}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, server_name: e.target.value } : x))
                        )
                      }
                      placeholder="Nome do servidor"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={d.role_title}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, role_title: e.target.value } : x))
                        )
                      }
                      placeholder="Cargo"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <select
                      value={d.councilor_id}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, councilor_id: e.target.value } : x))
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                    >
                      <option value="">Sem vereador (Setor da Casa)</option>
                      {councilors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parliamentary_name} ({c.party})
                        </option>
                      ))}
                    </select>
                    <select
                      value={d.assignment_type}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) =>
                            x.id === d.id
                              ? {
                                  ...x,
                                  assignment_type: e.target.value as ParsedPortariaDraft['assignment_type'],
                                }
                              : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="gabinete">Gabinete do Vereador</option>
                      <option value="orgao_presidido">Órgão Presidido (Presidência/Proc.)</option>
                      <option value="indicacao_setor">Indicação em Setor da Casa</option>
                      <option value="setor_casa">Setor da Casa (sem vereador)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="date"
                      value={d.effective_date}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, effective_date: e.target.value } : x))
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                    />
                    <p className="text-[10px] text-slate-500 mt-1 line-clamp-2">{d.summary}</p>
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      title="Remover rascunho"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* BLOCO 2: Radar Automático de Portarias da API jsonweb */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileSearch className="h-5 w-5 text-[#0F2942]" />
              Radar Automático de Portarias ({year})
            </h2>
            <p className="text-xs text-slate-500">
              {counts.total} portarias catalogadas em {year} • <strong>{counts.relevantes}</strong> relevantes
              ({counts.nomeacoes} nomeações, {counts.exoneracoes} exonerações) •{' '}
              <strong>{counts.pendentesRel}</strong> pendentes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2024}>2024</option>
            </select>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncRadar}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Vasculhando API...' : `Vasculhar Portarias ${year}`}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'RELEVANTES', label: `Relevantes (${counts.relevantes})` },
                { id: 'nomeacao', label: `Nomeações (${counts.nomeacoes})` },
                { id: 'exoneracao', label: `Exonerações (${counts.exoneracoes})` },
                { id: 'relotacao', label: 'Relotações' },
                { id: 'comissao', label: 'Comissões' },
                { id: 'TODAS', label: `Todas (${counts.total})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCatFilter(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-bold shrink-0 ${
                  catFilter === f.id
                    ? 'bg-[#0F2942] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold"
          >
            <option value="pendente">Status: Pendentes</option>
            <option value="processada">Status: Processadas</option>
            <option value="TODAS">Status: Todos</option>
          </select>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Carregando fila de portarias...</p>
        ) : filteredRows.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-center text-xs text-slate-500">
            Nenhuma portaria neste filtro. Clique em <strong>“Vasculhar Portarias {year}”</strong> acima para
            importar a lista oficial da API da Câmara!
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
            {filteredRows.map((r) => {
              const badge = CAT_BADGE[r.category] || CAT_BADGE.outro
              return (
                <div
                  key={r.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-[#0F2942]">{r.title}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatDateBR(r.published_at)}
                      </span>
                      {r.status === 'processada' && (
                        <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                          ✓ Aplicada
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">{r.summary || 'Sem ementa detalhada na API.'}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {r.source_url && (
                      <a
                        href={r.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F2942] hover:bg-[#1a3a5c] px-2.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        Abrir Portaria
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {r.status !== 'processada' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRowStatus(r.id, 'processada')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2 py-1.5 text-[11px] font-bold text-emerald-800"
                        title="Marcar como já processada"
                      >
                        <UserCheck className="h-3 w-3" />
                        Feito
                      </button>
                    )}
                    {r.status === 'pendente' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRowStatus(r.id, 'ignorada')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-600"
                        title="Ignorar portaria"
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
