import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, Landmark, PlusCircle, Save, Trash2, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatBRL, formatDateBR } from '../lib/format'
import type { DuodecimoCycle, DuodecimoTrace } from '../types/database'

export function AdminDuodecimoTab() {
  const [cycles, setCycles] = useState<DuodecimoCycle[]>([])
  const [traces, setTraces] = useState<DuodecimoTrace[]>([])
  const [selectedYear, setSelectedYear] = useState<number>(2026)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [cycleForm, setCycleForm] = useState({
    duodecimo_transferred: '',
    amount_returned_total: '',
    amount_returned_yearend: '',
    return_status: 'aguardando_encerramento' as DuodecimoCycle['return_status'],
    return_date: '',
    return_deadline: '',
    return_oficio: '',
    political_suggestion: '',
    reallocation_notes: '',
    notes: '',
  })

  const [traceForm, setTraceForm] = useState({
    title: '',
    step_status: 'credito_aberto' as DuodecimoTrace['step_status'],
    credit_law_number: '',
    credit_type: 'suplementar' as NonNullable<DuodecimoTrace['credit_type']>,
    credit_amount: '',
    empenho_number: '',
    supplier_name: '',
    amount_committed: '',
    amount_paid: '',
    matched_suggestion: '' as '' | 'true' | 'false',
    destination_summary: '',
  })

  async function loadData() {
    setLoading(true)
    const [cRes, tRes] = await Promise.all([
      supabase.from('duodecimo_cycles').select('*').order('year', { ascending: false }),
      supabase.from('duodecimo_traces').select('*').order('created_at', { ascending: false }),
    ])
    const cList = (cRes.data as DuodecimoCycle[]) || []
    setCycles(cList)
    setTraces((tRes.data as DuodecimoTrace[]) || [])
    setLoading(false)
    return cList
  }

  useEffect(() => {
    loadData().then((cList) => {
      const target = cList.find((c) => c.year === selectedYear) || cList[0]
      if (target) hydrateForm(target)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function hydrateForm(c: DuodecimoCycle) {
    setSelectedYear(c.year)
    setCycleForm({
      duodecimo_transferred: c.duodecimo_transferred != null ? String(c.duodecimo_transferred) : '',
      amount_returned_total: c.amount_returned_total != null ? String(c.amount_returned_total) : '',
      amount_returned_yearend: c.amount_returned_yearend != null ? String(c.amount_returned_yearend) : '',
      return_status: c.return_status,
      return_date: c.return_date || '',
      return_deadline: c.return_deadline || '',
      return_oficio: c.return_oficio || '',
      political_suggestion: c.political_suggestion || '',
      reallocation_notes: c.reallocation_notes || '',
      notes: c.notes || '',
    })
  }

  async function handleSaveCycle(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    const toNumOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

    const { error } = await supabase
      .from('duodecimo_cycles')
      .update({
        duodecimo_transferred: toNumOrNull(cycleForm.duodecimo_transferred),
        amount_returned_total: toNumOrNull(cycleForm.amount_returned_total),
        amount_returned_yearend: toNumOrNull(cycleForm.amount_returned_yearend),
        return_status: cycleForm.return_status,
        return_date: cycleForm.return_date || null,
        return_deadline: cycleForm.return_deadline || null,
        return_oficio: cycleForm.return_oficio.trim() || null,
        political_suggestion: cycleForm.political_suggestion.trim() || null,
        reallocation_notes: cycleForm.reallocation_notes.trim() || null,
        notes: cycleForm.notes.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('year', selectedYear)

    setSaving(false)
    if (error) {
      setMsg({ type: 'err', text: `Erro ao salvar ciclo ${selectedYear}: ${error.message}` })
    } else {
      setMsg({ type: 'ok', text: `Ciclo ${selectedYear} atualizado com sucesso!` })
      await loadData()
    }
  }

  async function handleAddTrace(e: FormEvent) {
    e.preventDefault()
    if (!traceForm.title.trim()) return
    setSaving(true)
    setMsg(null)
    const toNumOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

    const { error } = await supabase.from('duodecimo_traces').insert({
      cycle_year: selectedYear,
      title: traceForm.title.trim(),
      step_status: traceForm.step_status,
      credit_law_number: traceForm.credit_law_number.trim() || null,
      credit_type: traceForm.credit_type,
      credit_amount: toNumOrNull(traceForm.credit_amount),
      empenho_number: traceForm.empenho_number.trim() || null,
      supplier_name: traceForm.supplier_name.trim() || null,
      amount_committed: toNumOrNull(traceForm.amount_committed),
      amount_paid: toNumOrNull(traceForm.amount_paid),
      matched_suggestion:
        traceForm.matched_suggestion === '' ? null : traceForm.matched_suggestion === 'true',
      destination_summary: traceForm.destination_summary.trim() || null,
    })

    setSaving(false)
    if (error) {
      setMsg({ type: 'err', text: `Erro ao adicionar rastreio: ${error.message}` })
    } else {
      setMsg({ type: 'ok', text: `Rastreio vinculado ao exercício ${selectedYear}!` })
      setTraceForm({
        title: '',
        step_status: 'credito_aberto',
        credit_law_number: '',
        credit_type: 'suplementar',
        credit_amount: '',
        empenho_number: '',
        supplier_name: '',
        amount_committed: '',
        amount_paid: '',
        matched_suggestion: '',
        destination_summary: '',
      })
      await loadData()
    }
  }

  async function handleDeleteTrace(id: string) {
    const { error } = await supabase.from('duodecimo_traces').delete().eq('id', id)
    if (!error) {
      setTraces((prev) => prev.filter((t) => t.id !== id))
      setMsg({ type: 'ok', text: 'Rastreio removido.' })
    }
  }

  const currentCycle = cycles.find((c) => c.year === selectedYear)
  const yearTraces = traces.filter((t) => t.cycle_year === selectedYear)

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Landmark className="h-5 w-5 text-[#0F2942]" />
              Gestão de Duodécimo & Dinheiro Devolvido
            </h2>
            <p className="text-xs text-slate-500">
              Os balancetes do TCE-RS (Prefeitura 58300 + Câmara 58301) são sincronizados via{' '}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded">node scripts/sync-tcers-duodecimo.mjs</code>.
              Aqui você registra ofícios de devolução e vincula Leis de Crédito Adicional / Empenhos da Prefeitura.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {cycles.map((c) => (
              <button
                key={c.year}
                type="button"
                onClick={() => hydrateForm(c)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  selectedYear === c.year
                    ? 'bg-[#0F2942] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {c.year}
              </button>
            ))}
          </div>
        </div>

        {msg && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {msg.text}
          </div>
        )}

        {loading || !currentCycle ? (
          <p className="text-xs text-slate-500">Carregando ciclos...</p>
        ) : (
          <>
            {/* Resumo automático TCE-RS do ano selecionado */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-slate-500">Teto 7% (Base {selectedYear - 1})</p>
                <p className="font-extrabold text-slate-900 mt-0.5">{formatBRL(currentCycle.art29a_ceiling_7pct)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-slate-500">Orçamento Câmara</p>
                <p className="font-extrabold text-slate-900 mt-0.5">{formatBRL(currentCycle.budget_current)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-slate-500">Empenhado (mês {currentCycle.tcers_last_month})</p>
                <p className="font-extrabold text-[#0F2942] mt-0.5">{formatBRL(currentCycle.expense_committed)}</p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <p className="text-rose-700">Anulado Obras (4.4.*)</p>
                <p className="font-extrabold text-rose-800 mt-0.5">{formatBRL(currentCycle.investments_reduced)}</p>
              </div>
            </div>

            <form onSubmit={handleSaveCycle} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status da Devolução</label>
                <select
                  value={cycleForm.return_status}
                  onChange={(e) =>
                    setCycleForm((p) => ({
                      ...p,
                      return_status: e.target.value as DuodecimoCycle['return_status'],
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="oficial_publicado">Oficial Publicado</option>
                  <option value="aguardando_encerramento">Aguardando Encerramento</option>
                  <option value="estimado_tcers">Estimado pelo Balancete TCE-RS</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Duodécimo Repassado (R$)</label>
                <input
                  type="text"
                  value={cycleForm.duodecimo_transferred}
                  onChange={(e) => setCycleForm((p) => ({ ...p, duodecimo_transferred: e.target.value }))}
                  placeholder="Ex: 12500000"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Retorno Total Oficial (R$)</label>
                <input
                  type="text"
                  value={cycleForm.amount_returned_total}
                  onChange={(e) => setCycleForm((p) => ({ ...p, amount_returned_total: e.target.value }))}
                  placeholder="Vazio se ainda não fechado"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Devolução Solene Fim de Ano (R$)</label>
                <input
                  type="text"
                  value={cycleForm.amount_returned_yearend}
                  onChange={(e) => setCycleForm((p) => ({ ...p, amount_returned_yearend: e.target.value }))}
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Data da Devolução</label>
                <input
                  type="date"
                  value={cycleForm.return_date}
                  onChange={(e) => setCycleForm((p) => ({ ...p, return_date: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Prazo Legal (OS)</label>
                <input
                  type="date"
                  value={cycleForm.return_deadline}
                  onChange={(e) => setCycleForm((p) => ({ ...p, return_deadline: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Ofício / Sessão de Referência</label>
                <input
                  type="text"
                  value={cycleForm.return_oficio}
                  onChange={(e) => setCycleForm((p) => ({ ...p, return_oficio: e.target.value }))}
                  placeholder="Ex: Ofício nº 123/2027 • Balanço Oficial"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Sugestão Política da Câmara (sem vinculação jurídica)
                </label>
                <input
                  type="text"
                  value={cycleForm.political_suggestion}
                  onChange={(e) => setCycleForm((p) => ({ ...p, political_suggestion: e.target.value }))}
                  placeholder="Ex: Capela Velatória Municipal, Ambulância..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Notas de Remanejamento (ex: Resoluções da Mesa)
                </label>
                <textarea
                  rows={2}
                  value={cycleForm.reallocation_notes}
                  onChange={(e) => setCycleForm((p) => ({ ...p, reallocation_notes: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#1a3a5c] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Salvando...' : `Salvar Dados Oficiais de ${selectedYear}`}
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Rastreio Ponta a Ponta */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
          <Wallet className="h-5 w-5 text-emerald-600" />
          Rastreio Ponta a Ponta ({selectedYear}) — Lei de Crédito Adicional & Empenho Prefeitura
        </h3>

        <form onSubmit={handleAddTrace} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 rounded-xl p-4 border border-slate-200">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Título do Rastreio *</label>
            <input
              required
              type="text"
              value={traceForm.title}
              onChange={(e) => setTraceForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex: Crédito Adicional Especial — Reforma / Compra de Equipamento"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Etapa Atual</label>
            <select
              value={traceForm.step_status}
              onChange={(e) =>
                setTraceForm((p) => ({ ...p, step_status: e.target.value as DuodecimoTrace['step_status'] }))
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="aguardando_lei">Aguardando Lei</option>
              <option value="credito_aberto">Lei de Crédito Aberta</option>
              <option value="empenhado">Empenhado (Prefeitura 58300)</option>
              <option value="liquidado">Liquidado</option>
              <option value="pago">Pago ao Fornecedor</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Nº da Lei de Crédito</label>
            <input
              type="text"
              value={traceForm.credit_law_number}
              onChange={(e) => setTraceForm((p) => ({ ...p, credit_law_number: e.target.value }))}
              placeholder="Ex: Lei nº 4.650/2026"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Valor do Crédito (R$)</label>
            <input
              type="text"
              value={traceForm.credit_amount}
              onChange={(e) => setTraceForm((p) => ({ ...p, credit_amount: e.target.value }))}
              placeholder="Ex: 662608.54"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Seguiu sugestão da Câmara?</label>
            <select
              value={traceForm.matched_suggestion}
              onChange={(e) =>
                setTraceForm((p) => ({ ...p, matched_suggestion: e.target.value as '' | 'true' | 'false' }))
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Indefinido / Caixa Único</option>
              <option value="true">Sim — seguiu a sugestão</option>
              <option value="false">Não — Prefeitura aplicou em outra área</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Nº Empenho Prefeitura (58300)</label>
            <input
              type="text"
              value={traceForm.empenho_number}
              onChange={(e) => setTraceForm((p) => ({ ...p, empenho_number: e.target.value }))}
              placeholder="Opcional"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Fornecedor</label>
            <input
              type="text"
              value={traceForm.supplier_name}
              onChange={(e) => setTraceForm((p) => ({ ...p, supplier_name: e.target.value }))}
              placeholder="Opcional"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Valor Pago (R$)</label>
            <input
              type="text"
              value={traceForm.amount_paid}
              onChange={(e) => setTraceForm((p) => ({ ...p, amount_paid: e.target.value }))}
              placeholder="Opcional"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Resumo para o Cidadão</label>
            <textarea
              rows={2}
              value={traceForm.destination_summary}
              onChange={(e) => setTraceForm((p) => ({ ...p, destination_summary: e.target.value }))}
              placeholder="Explique de forma clara para onde foi o dinheiro..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Adicionar Rastreio em {selectedYear}
            </button>
          </div>
        </form>

        {yearTraces.length > 0 && (
          <div className="space-y-2">
            {yearTraces.map((t) => (
              <div
                key={t.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-bold text-slate-900">
                    {t.title}{' '}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                      {t.step_status}
                    </span>
                  </p>
                  {t.destination_summary && <p className="text-slate-600">{t.destination_summary}</p>}
                  <p className="text-[11px] text-slate-500">
                    {t.credit_law_number ? `Lei: ${t.credit_law_number} • ` : ''}
                    {t.credit_amount != null ? `Valor: ${formatBRL(t.credit_amount)} • ` : ''}
                    Criado em {formatDateBR(t.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteTrace(t.id)}
                  className="text-rose-600 hover:text-rose-800 p-1.5 rounded-lg hover:bg-rose-50 shrink-0"
                  title="Excluir rastreio"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
