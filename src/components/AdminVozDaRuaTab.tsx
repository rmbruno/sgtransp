import { useEffect, useState } from 'react'
import { CheckCircle2, Trash2, Upload, Eye, MapPin, Shield, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CivicReport, CivicReportContact, Councilor, Proposition } from '../types/database'
import { formatDateBR } from '../lib/format'
import { uploadCivicReportPhoto } from '../lib/imageUpload'

interface AdminVozDaRuaTabProps {
  councilors: Councilor[]
}

export function AdminVozDaRuaTab({ councilors }: AdminVozDaRuaTabProps) {
  const [reports, setReports] = useState<CivicReport[]>([])
  const [contacts, setContacts] = useState<Map<string, CivicReportContact>>(new Map())
  const [propsList, setPropsList] = useState<
    Pick<Proposition, 'id' | 'proposition_type' | 'number' | 'year' | 'neighborhood' | 'summary'>[]
  >([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [pendingSeverity, setPendingSeverity] = useState<Record<string, CivicReport['severity']>>({})
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const SEVERITY_SLA: Record<CivicReport['severity'], number> = {
    critica: 5,
    alta: 15,
    moderada: 30,
    baixa: 45,
  }

  async function loadReports() {
    setLoading(true)
    const [rRes, cRes, pRes] = await Promise.all([
      supabase.from('civic_reports').select('*').order('is_approved', { ascending: true }).order('created_at', { ascending: false }).limit(200),
      supabase.from('civic_report_contacts').select('*'),
      supabase
        .from('propositions')
        .select('id, proposition_type, number, year, neighborhood, summary')
        .gte('year', 2025)
        .order('presentation_date', { ascending: false })
        .limit(400),
    ])
    setReports((rRes.data as CivicReport[]) || [])
    const cMap = new Map<string, CivicReportContact>()
    for (const row of (cRes.data as CivicReportContact[]) || []) {
      cMap.set(row.report_id, row)
    }
    setContacts(cMap)
    setPropsList(
      (pRes.data as Pick<Proposition, 'id' | 'proposition_type' | 'number' | 'year' | 'neighborhood' | 'summary'>[]) ||
        []
    )
    setLoading(false)
  }

  useEffect(() => {
    loadReports()
  }, [])

  async function updateReport(id: string, patch: Partial<CivicReport>, eventNote?: string) {
    setSavingId(id)
    setMsg(null)
    const { error } = await supabase
      .from('civic_reports')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) {
      setMsg({ type: 'err', text: error.message })
    } else {
      if (eventNote && patch.status) {
        await supabase.from('civic_report_events').insert({
          report_id: id,
          status: patch.status,
          note: eventNote,
        })
      }
      setMsg({ type: 'ok', text: 'Relato atualizado com sucesso!' })
      await loadReports()
    }
    setSavingId(null)
  }

  async function handleAfterPhotoUpload(reportId: string, file?: File) {
    if (!file) return
    setSavingId(reportId)
    setMsg(null)
    try {
      const url = await uploadCivicReportPhoto(file, 'resolutions')
      await updateReport(
        reportId,
        { photo_after_url: url, status: 'resolvido', resolved_at: new Date().toISOString() },
        'Foto do "Depois" anexada e demanda marcada como resolvida.'
      )
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao enviar foto.' })
      setSavingId(null)
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Excluir permanentemente este relato?')) return
    setSavingId(id)
    const { error } = await supabase.from('civic_reports').delete().eq('id', id)
    if (error) setMsg({ type: 'err', text: error.message })
    else {
      setMsg({ type: 'ok', text: 'Relato removido.' })
      await loadReports()
    }
    setSavingId(null)
  }

  const pending = reports.filter((r) => !r.is_approved && r.status !== 'arquivado')
  const approved = reports.filter((r) => r.is_approved)

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-bold ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Pending Moderation Queue */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-amber-950">
              Fila de Moderação Rápida ({pending.length})
            </h2>
            <p className="text-xs text-amber-900/80">
              Revise fotos e texto antes de liberar para o mural público (proteção LGPD/anti-spam).
            </p>
          </div>
          <button
            type="button"
            onClick={loadReports}
            className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900"
          >
            Atualizar
          </button>
        </div>

        {loading ? (
          <div className="h-24 rounded-xl bg-white/60 animate-pulse" />
        ) : pending.length === 0 ? (
          <p className="text-xs text-amber-900/70">Nenhum relato pendente de moderação no momento.</p>
        ) : (
          <div className="space-y-3">
            {pending.map((r) => {
              const contact = contacts.get(r.id)
              return (
                <div key={r.id} className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-extrabold text-[#0F2942]">{r.protocol}</span>
                      <span className="ml-2 text-xs font-bold text-emerald-700">{r.category}</span>
                      <span className="ml-2 text-[11px] text-slate-400">{formatDateBR(r.created_at)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={pendingSeverity[r.id] || r.severity || 'moderada'}
                        onChange={(e) =>
                          setPendingSeverity((prev) => ({
                            ...prev,
                            [r.id]: e.target.value as CivicReport['severity'],
                          }))
                        }
                        className="rounded-xl border border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-xs font-bold text-amber-950"
                      >
                        <option value="critica">Gravidade: Crítica (5d)</option>
                        <option value="alta">Gravidade: Alta (15d)</option>
                        <option value="moderada">Gravidade: Moderada (30d)</option>
                        <option value="baixa">Gravidade: Baixa (45d)</option>
                      </select>
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => {
                          const chosenSev = pendingSeverity[r.id] || r.severity || 'moderada'
                          const chosenSla = SEVERITY_SLA[chosenSev]
                          updateReport(
                            r.id,
                            {
                              is_approved: true,
                              status: 'publicado',
                              severity: chosenSev,
                              sla_days: chosenSla,
                            },
                            `Relato aprovado na moderação (Gravidade: ${chosenSev}, prazo cívico: ${chosenSla} dias) e publicado no Voz da Rua.`
                          )
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aprovar e Publicar
                      </button>
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => handleDelete(r.id)}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        title="Excluir / Recusar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#0F2942]" />
                    {r.neighborhood} — {r.address_reference}
                  </p>
                  <p className="text-xs text-slate-700">{r.description}</p>

                  {contact && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 flex items-center gap-2">
                      <Shield className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>
                        <strong>Contato Privado (LGPD — só Admin):</strong>{' '}
                        {contact.reporter_name || 'Sem nome'} • {contact.reporter_phone || 'Sem fone'}
                      </span>
                    </div>
                  )}

                  {r.photo_urls?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {r.photo_urls.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block h-24 w-32 rounded-xl overflow-hidden border border-slate-200"
                        >
                          <img src={url} alt="Anexo" className="h-full w-full object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Approved Reports Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-base font-extrabold text-slate-900">
          Relatos Publicados no Mural ({approved.length})
        </h2>
        {approved.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhum relato aprovado ainda.</p>
        ) : (
          <div className="space-y-4">
            {approved.map((r) => {
              const sameBairroProps = propsList.filter(
                (p) => p.neighborhood && p.neighborhood.toLowerCase() === r.neighborhood.toLowerCase()
              )
              const propOptions = sameBairroProps.length > 0 ? sameBairroProps : propsList.slice(0, 60)

              return (
                <div key={r.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-extrabold text-[#0F2942]">{r.protocol}</span>
                      <span className="ml-2 text-xs font-bold text-slate-800">
                        {r.category} • {r.neighborhood}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500">
                        ({r.confirmations_count} confirmações)
                      </span>
                      {(r.resolution_flag_count || 0) > 0 && r.status !== 'resolvido' && (
                        <span className="ml-2 inline-block rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                          {r.resolution_flag_count}{' '}
                          {r.resolution_flag_count === 1 ? 'morador sinalizou' : 'moradores sinalizaram'} como resolvido!
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href="/voz-da-rua"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F2942] hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> Ver no mural
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="text-slate-400 hover:text-rose-600"
                        title="Excluir"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    <strong>{r.address_reference}:</strong> {r.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <select
                      value={r.severity}
                      disabled={savingId === r.id}
                      onChange={(e) => {
                        const nextSev = e.target.value as CivicReport['severity']
                        updateReport(
                          r.id,
                          { severity: nextSev, sla_days: SEVERITY_SLA[nextSev] },
                          `Gravidade ajustada para ${nextSev} (prazo cívico: ${SEVERITY_SLA[nextSev]} dias).`
                        )
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                    >
                      <option value="critica">Gravidade: Crítica (5d)</option>
                      <option value="alta">Gravidade: Alta (15d)</option>
                      <option value="moderada">Gravidade: Moderada (30d)</option>
                      <option value="baixa">Gravidade: Baixa (45d)</option>
                    </select>

                    <select
                      value={r.status}
                      disabled={savingId === r.id}
                      onChange={(e) => {
                        const nextStatus = e.target.value as CivicReport['status']
                        updateReport(
                          r.id,
                          {
                            status: nextStatus,
                            resolved_at: nextStatus === 'resolvido' ? new Date().toISOString() : null,
                          },
                          `Status alterado para: ${nextStatus}.`
                        )
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                    >
                      <option value="publicado">Status: Em Aberto</option>
                      <option value="encaminhado">Status: Encaminhado na Câmara</option>
                      <option value="em_execucao">Status: Em Execução</option>
                      <option value="resolvido">Status: Resolvido</option>
                      <option value="arquivado">Status: Arquivado</option>
                    </select>

                    <select
                      value={r.linked_councilor_id || ''}
                      disabled={savingId === r.id}
                      onChange={(e) =>
                        updateReport(
                          r.id,
                          {
                            linked_councilor_id: e.target.value || null,
                            status: e.target.value && r.status === 'publicado' ? 'encaminhado' : r.status,
                          },
                          e.target.value ? 'Demanda vinculada a um vereador para cobrança na Câmara.' : undefined
                        )
                      }
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">Vincular Vereador...</option>
                      {councilors
                        .filter((c) => c.status === 'em_exercicio')
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.parliamentary_name} ({c.party})
                          </option>
                        ))}
                    </select>

                    <select
                      value={r.linked_proposition_id || ''}
                      disabled={savingId === r.id}
                      onChange={(e) =>
                        updateReport(
                          r.id,
                          {
                            linked_proposition_id: e.target.value || null,
                            status: e.target.value && r.status === 'publicado' ? 'encaminhado' : r.status,
                          },
                          e.target.value ? 'Proposição / Indicação oficial vinculada ao protocolo.' : undefined
                        )
                      }
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">
                        Vincular Indicação/PL {sameBairroProps.length > 0 ? `(${sameBairroProps.length} do bairro)` : ''}...
                      </option>
                      {propOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.proposition_type} {p.number}/{p.year} — {p.summary.slice(0, 55)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {r.photo_after_url ? 'Trocar Foto do "Depois"' : 'Subir Foto do "Depois" (Resolvido)'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleAfterPhotoUpload(r.id, e.target.files?.[0])
                          e.target.value = ''
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      defaultValue={r.resolution_note || ''}
                      onBlur={(e) => {
                        const val = e.target.value.trim()
                        if (val !== (r.resolution_note || '')) {
                          updateReport(r.id, { resolution_note: val || null })
                        }
                      }}
                      placeholder="Nota pública de retorno / providência (salva ao sair do campo)..."
                      className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    />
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
