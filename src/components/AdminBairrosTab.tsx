import { useEffect, useMemo, useRef, useState } from 'react'
import {
  MapPin,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Search,
  RefreshCw,
  Loader2,
  Wand2,
  X,
  Square,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Proposition } from '../types/database'
import { normalizeName } from '../lib/format'
import {
  SG_NEIGHBORHOODS_CATALOG,
  findNeighborhoodInCatalog,
  resolvePropositionNeighborhood,
} from '../lib/neighborhoods'

type FilterMode = 'sugeridos' | 'fora_padrao' | 'sem_bairro' | 'categorizados'

interface PropLite {
  id: string
  proposition_type: string
  category: Proposition['category']
  number: string
  year: number
  author_name: string
  summary: string
  neighborhood: string | null
  presentation_date: string | null
}

const CANONICAL_NAMES = SG_NEIGHBORHOODS_CATALOG.map((c) => c.name)

export function AdminBairrosTab() {
  const [rows, setRows] = useState<PropLite[]>([])
  const [loading, setLoading] = useState(true)
  const [filterMode, setFilterMode] = useState<FilterMode>('sugeridos')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(40)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 })
  const [aiRunning, setAiRunning] = useState(false)
  const [aiProgress, setAiProgress] = useState({ scanned: 0, total: 0, matched: 0 })
  const aiStopRef = useRef(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)

  async function loadPropositions() {
    setLoading(true)
    const { data, error } = await supabase
      .from('propositions')
      .select('id, proposition_type, category, number, year, author_name, summary, neighborhood, presentation_date')
      .order('year', { ascending: false })
      .order('presentation_date', { ascending: false })
      .limit(4000)

    if (error) {
      setFeedback({ type: 'err', msg: `Erro ao carregar proposições: ${error.message}` })
    } else {
      setRows((data as PropLite[]) || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    void loadPropositions()
  }, [])

  const analyzed = useMemo(() => {
    return rows.map((p) => {
      const raw = p.neighborhood?.trim() || null
      const catalogMatch = raw ? findNeighborhoodInCatalog(raw) : null
      const isNonStandard = Boolean(raw && catalogMatch && catalogMatch.name !== raw)
      const resolved = resolvePropositionNeighborhood({ neighborhood: null, summary: p.summary })
      const suggestedFromSummary = !raw ? resolved.primary : null

      return {
        prop: p,
        raw,
        canonicalForRaw: catalogMatch?.name || null,
        isNonStandard,
        suggestedFromSummary,
      }
    })
  }, [rows])

  const stats = useMemo(() => {
    let categorizados = 0
    let sugeridos = 0
    let foraPadrao = 0
    let semBairro = 0

    for (const item of analyzed) {
      if (item.raw) {
        categorizados++
        if (item.isNonStandard) foraPadrao++
      } else if (item.suggestedFromSummary) {
        sugeridos++
      } else {
        semBairro++
      }
    }
    return { total: analyzed.length, categorizados, sugeridos, foraPadrao, semBairro }
  }, [analyzed])

  const filtered = useMemo(() => {
    const q = normalizeName(search)
    return analyzed.filter((item) => {
      if (filterMode === 'sugeridos' && !item.suggestedFromSummary) return false
      if (filterMode === 'fora_padrao' && !item.isNonStandard) return false
      if (filterMode === 'sem_bairro' && (item.raw || item.suggestedFromSummary)) return false
      if (filterMode === 'categorizados' && !item.raw) return false

      if (q) {
        const hay = normalizeName(
          `${item.prop.proposition_type} ${item.prop.number} ${item.prop.year} ${item.prop.author_name} ${item.prop.summary} ${item.raw || ''} ${item.suggestedFromSummary || ''}`
        )
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [analyzed, filterMode, search])

  async function updateNeighborhood(id: string, newNeighborhood: string | null) {
    setSavingId(id)
    setFeedback(null)
    const { error } = await supabase
      .from('propositions')
      .update({ neighborhood: newNeighborhood })
      .eq('id', id)

    if (error) {
      setFeedback({ type: 'err', msg: `Erro ao salvar bairro: ${error.message}` })
    } else {
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, neighborhood: newNeighborhood } : r))
      )
    }
    setSavingId(null)
  }

  async function runBatchAutoCategorize() {
    const targets = analyzed
      .map((item) => {
        if (item.isNonStandard && item.canonicalForRaw) {
          return { id: item.prop.id, target: item.canonicalForRaw }
        }
        if (!item.raw && item.suggestedFromSummary) {
          return { id: item.prop.id, target: item.suggestedFromSummary }
        }
        return null
      })
      .filter((x): x is { id: string; target: string } => Boolean(x))

    if (targets.length === 0) {
      setFeedback({ type: 'ok', msg: 'Não há sugestões ou grafias pendentes para aplicar em lote.' })
      return
    }

    setBatchRunning(true)
    setBatchProgress({ done: 0, total: targets.length })
    setFeedback(null)

    let okCount = 0
    let errCount = 0
    const updatedMap = new Map<string, string>()

    const CHUNK = 15
    for (let i = 0; i < targets.length; i += CHUNK) {
      const slice = targets.slice(i, i + CHUNK)
      const results = await Promise.all(
        slice.map(async (t) => {
          const { error } = await supabase
            .from('propositions')
            .update({ neighborhood: t.target })
            .eq('id', t.id)
          if (error) return { ok: false, id: t.id, target: t.target }
          return { ok: true, id: t.id, target: t.target }
        })
      )
      for (const r of results) {
        if (r.ok) {
          okCount++
          updatedMap.set(r.id, r.target)
        } else {
          errCount++
        }
      }
      setBatchProgress({ done: Math.min(i + CHUNK, targets.length), total: targets.length })
    }

    setRows((prev) =>
      prev.map((row) =>
        updatedMap.has(row.id) ? { ...row, neighborhood: updatedMap.get(row.id)! } : row
      )
    )

    setBatchRunning(false)
    setFeedback({
      type: errCount === 0 ? 'ok' : 'err',
      msg:
        errCount === 0
          ? `${okCount} proposições categorizadas/padronizadas com sucesso no banco!`
          : `${okCount} atualizadas, mas ${errCount} falharam.`,
    })
  }

  async function runAiNeighborhoodBatch() {
    const pendingIds = analyzed
      .filter((item) => !item.raw)
      .map((item) => item.prop.id)

    if (pendingIds.length === 0) {
      setFeedback({ type: 'ok', msg: 'Todas as proposições já possuem bairro definido.' })
      return
    }

    aiStopRef.current = false
    setAiRunning(true)
    setAiProgress({ scanned: 0, total: pendingIds.length, matched: 0 })
    setFeedback(null)

    const CHUNK = 25
    let scanned = 0
    let totalMatched = 0
    let lastError: string | null = null

    for (let i = 0; i < pendingIds.length; i += CHUNK) {
      if (aiStopRef.current) break
      const slice = pendingIds.slice(i, i + CHUNK)

      try {
        const { data, error } = await supabase.functions.invoke('analyze-propositions', {
          body: { mode: 'neighborhood_batch', proposition_ids: slice },
        })
        if (error) {
          lastError = error.message || 'Erro ao chamar analyze-propositions.'
          break
        }
        const updatedList: Array<{ id: string; neighborhood: string }> = Array.isArray(data?.updated)
          ? data.updated
          : []
        if (updatedList.length > 0) {
          const updMap = new Map(updatedList.map((u) => [u.id, u.neighborhood]))
          setRows((prev) =>
            prev.map((row) =>
              updMap.has(row.id) ? { ...row, neighborhood: updMap.get(row.id)! } : row
            )
          )
          totalMatched += updatedList.length
        }
        scanned += slice.length
        setAiProgress({ scanned, total: pendingIds.length, matched: totalMatched })
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
        break
      }

      if (i + CHUNK < pendingIds.length && !aiStopRef.current) {
        await new Promise((resolve) => setTimeout(resolve, 1800))
      }
    }

    setAiRunning(false)
    if (lastError) {
      setFeedback({
        type: 'err',
        msg: `Interrompido após ${scanned} analisadas (${totalMatched} bairros vinculados): ${lastError}`,
      })
    } else if (aiStopRef.current) {
      setFeedback({
        type: 'ok',
        msg: `Pausado pelo operador: ${scanned} analisadas e ${totalMatched} bairros identificados pela IA.`,
      })
    } else {
      setFeedback({
        type: 'ok',
        msg: `Varredura IA concluída! ${scanned} proposições analisadas e ${totalMatched} novos bairros vinculados automaticamente.`,
      })
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Batch Action Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 mb-1.5">
              <MapPin className="h-3 w-3" />
              Curadoria Territorial • Bairros de São Gabriel
            </span>
            <h2 className="text-lg font-extrabold text-slate-900">
              Auto-Categorização e Curadoria de Bairros
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Detecte bairros citados na ementa, padronize grafias fora do catálogo e vincule
              proposições manualmente em 1 clique.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadPropositions()}
              disabled={loading || batchRunning || aiRunning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => void runBatchAutoCategorize()}
              disabled={batchRunning || aiRunning || stats.sugeridos + stats.foraPadrao === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#173b5e] disabled:opacity-50 shadow-xs"
            >
              {batchRunning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Aplicando ({batchProgress.done}/{batchProgress.total})...
                </>
              ) : (
                <>
                  <Wand2 className="h-3.5 w-3.5" />
                  Aplicar Ementas ({stats.sugeridos + stats.foraPadrao})
                </>
              )}
            </button>
            {aiRunning ? (
              <button
                type="button"
                onClick={() => {
                  aiStopRef.current = true
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 shadow-xs"
              >
                <Square className="h-3 w-3 fill-current" />
                Parar IA ({aiProgress.scanned}/{aiProgress.total} • +{aiProgress.matched})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void runAiNeighborhoodBatch()}
                disabled={batchRunning || loading || stats.semBairro + stats.sugeridos === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-xs"
                title="Usa IA em lotes de 25 ementas para detectar bairros a partir de ruas, escolas, postos e estradas"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Classificar Restantes com IA ({stats.semBairro + stats.sugeridos})
              </button>
            )}
          </div>
        </div>

        {/* Mini KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">
              Já Categorizados
            </span>
            <strong className="text-xl font-extrabold text-[#0F2942]">{stats.categorizados}</strong>
            <span className="block text-[10px] text-slate-500">de {stats.total} proposições</span>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3">
            <span className="text-[10px] font-bold uppercase text-emerald-700 block">
              Detectados na Ementa
            </span>
            <strong className="text-xl font-extrabold text-emerald-800">{stats.sugeridos}</strong>
            <span className="block text-[10px] text-emerald-700/80">prontos para gravar</span>
          </div>
          <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3">
            <span className="text-[10px] font-bold uppercase text-amber-800 block">
              Grafia Fora do Padrão
            </span>
            <strong className="text-xl font-extrabold text-amber-900">{stats.foraPadrao}</strong>
            <span className="block text-[10px] text-amber-800/80">normalização automática</span>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">
              Abrangência Geral / Sem Bairro
            </span>
            <strong className="text-xl font-extrabold text-slate-700">{stats.semBairro}</strong>
            <span className="block text-[10px] text-slate-500">cidade toda ou revisão</span>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {feedback.msg}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'sugeridos' as const, label: `Detectados na Ementa (${stats.sugeridos})` },
            { id: 'fora_padrao' as const, label: `Grafia Fora do Padrão (${stats.foraPadrao})` },
            { id: 'categorizados' as const, label: `Já Categorizados (${stats.categorizados})` },
            { id: 'sem_bairro' as const, label: `Sem Bairro (${stats.semBairro})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilterMode(f.id)
                setVisibleCount(40)
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                filterMode === f.id
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setVisibleCount(40)
            }}
            placeholder="Filtrar por ementa, rua, bairro, número ou autor..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs focus:bg-white focus:border-[#0F2942] focus:outline-none"
          />
        </div>
      </div>

      {/* Curation List */}
      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            Nenhum registro pendente nesta fila.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.slice(0, visibleCount).map((item) => {
            const p = item.prop
            const isSaving = savingId === p.id
            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-extrabold text-[#0F2942]">
                      {p.proposition_type} nº {p.number}/{p.year}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className="font-semibold text-slate-600">{p.author_name}</span>
                    {item.raw && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                          item.isNonStandard
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        <MapPin className="h-2.5 w-2.5" />
                        Atual: {item.raw}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed line-clamp-2">{p.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.suggestedFromSummary && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void updateNeighborhood(p.id, item.suggestedFromSummary)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {isSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Confirmar {item.suggestedFromSummary}
                    </button>
                  )}

                  {item.isNonStandard && item.canonicalForRaw && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void updateNeighborhood(p.id, item.canonicalForRaw)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Padronizar → {item.canonicalForRaw}
                    </button>
                  )}

                  <select
                    value={item.raw || ''}
                    disabled={isSaving}
                    onChange={(e) =>
                      void updateNeighborhood(p.id, e.target.value ? e.target.value : null)
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#0F2942] focus:outline-none"
                  >
                    <option value="">Abrangência Municipal (Sem bairro)</option>
                    {CANONICAL_NAMES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>

                  {item.raw && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void updateNeighborhood(p.id, null)}
                      title="Limpar bairro"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-rose-600 hover:border-rose-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}

          {filtered.length > visibleCount && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + 40)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Mostrar mais ({filtered.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
