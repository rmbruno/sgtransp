import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Sparkles,
  ExternalLink,
  ThumbsUp,
  HelpCircle,
  ThumbsDown,
  ChevronDown,
  ChevronUp,
  Info,
  Share2,
  Check,
  Wallet,
  Scale,
  ArrowUpRight,
  Clock,
} from 'lucide-react'
import type { Proposition, PropositionVote } from '../types/database'
import { getPropositionLifecycle } from '../lib/propositionLifecycle'
import {
  formatDateBR,
  getOrCreateVoterHash,
  PROPOSITION_CATEGORY_LABELS,
  PROPOSITION_STATUS_LABELS,
  RELEVANCE_LEVEL_META,
} from '../lib/format'
import { supabase } from '../lib/supabase'

interface PropositionXRayCardProps {
  proposition: Proposition
  councilorLink?: { parliamentary_name: string; slug: string } | null
  votes: PropositionVote[]
  onVoted?: (newVote: PropositionVote) => void
  defaultExpanded?: boolean
  hideDetailLink?: boolean
}

const POCKET_META: Record<string, { label: string; color: string }> = {
  sim_imposto: { label: 'Afeta Imposto / Taxa', color: 'bg-rose-50 text-rose-800 border-rose-200' },
  sim_gasto: { label: 'Cria Gasto Público', color: 'bg-amber-50 text-amber-900 border-amber-200' },
  indireto: { label: 'Serviço Público', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  nao: { label: 'Sem Impacto no Bolso', color: 'bg-slate-50 text-slate-600 border-slate-200' },
}

const RISK_FLAG_LABELS: Record<string, string> = {
  vicio_iniciativa: 'Risco de Vício de Iniciativa',
  sem_fonte_custeio: 'Sem Fonte de Custeio (LRF)',
  lei_cosmetica: 'Lei Cosmética / Simbólica',
  texto_vago: 'Texto Vago / Sem Prazo',
  impacto_orcamentario: 'Impacto Orçamentário',
  duplicidade: 'Possível Sobreposição',
}

const SEVERITY_COLORS: Record<string, string> = {
  alta: 'border-rose-200 bg-rose-50 text-rose-800',
  media: 'border-amber-200 bg-amber-50 text-amber-900',
  baixa: 'border-slate-200 bg-slate-50 text-slate-700',
}

export function PropositionXRayCard({
  proposition: p,
  councilorLink,
  votes,
  onVoted,
  defaultExpanded = false,
  hideDetailLink = false,
}: PropositionXRayCardProps) {
  const [showXray, setShowXray] = useState(defaultExpanded)
  const [voting, setVoting] = useState(false)
  const [voteErr, setVoteErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const voterHash = getOrCreateVoterHash()
  const myVote = votes.find((v) => v.voter_hash === voterHash)?.vote || null
  const totalVotes = votes.length
  const apoioCount = votes.filter((v) => v.vote === 'apoio').length
  const ressalvasCount = votes.filter((v) => v.vote === 'ressalvas').length
  const naoApoioCount = votes.filter((v) => v.vote === 'nao_apoio').length

  const cat = PROPOSITION_CATEGORY_LABELS[p.category]
  const st = PROPOSITION_STATUS_LABELS[p.status]
  const rel = p.relevance_level ? RELEVANCE_LEVEL_META[p.relevance_level] : null
  const pocket = p.ai_pocket_impact ? POCKET_META[p.ai_pocket_impact] : null
  const riskFlags = Array.isArray(p.ai_risk_flags) ? p.ai_risk_flags : []
  const flaws = Array.isArray(p.ai_flaws) ? p.ai_flaws : []
  const hasAi = Boolean(p.ai_analyzed_at || p.ai_plain_summary || flaws.length > 0)
  const life = getPropositionLifecycle(p)
  const lifePillClass =
    life.deadlineStatus === 'completed'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : life.deadlineStatus === 'overdue'
        ? 'bg-rose-50 text-rose-800 border-rose-200'
        : life.deadlineStatus === 'warning'
          ? 'bg-amber-50 text-amber-900 border-amber-200'
          : 'bg-slate-50 text-slate-600 border-slate-200'

  async function handleShareWhatsApp() {
    const shareUrl = `${window.location.origin}/proposicoes/${p.id}`
    const lines = [
      `📜 *SG Transparente — ${p.proposition_type} nº ${p.number}/${p.year}*`,
      `Autor: ${councilorLink?.parliamentary_name || p.author_name}`,
      rel ? `Relevância IA: ${rel.label}` : '',
      p.ai_pocket_label ? `💰 Bolso: ${p.ai_pocket_label}` : '',
      '',
      p.ai_plain_summary
        ? `🔎 *Em português simples:* ${p.ai_plain_summary}`
        : `📄 *Ementa:* ${p.summary}`,
      riskFlags.length > 0
        ? `⚠️ *Pontos de atenção:* ${riskFlags.map((r) => RISK_FLAG_LABELS[r] || r).join(', ')}`
        : '',
      '',
      `Veja o Raio-X completo e opine: ${shareUrl}`,
    ].filter(Boolean)
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  async function castVote(choice: 'apoio' | 'ressalvas' | 'nao_apoio') {
    if (myVote || voting) return
    setVoting(true)
    setVoteErr(null)
    const { data, error } = await supabase
      .from('proposition_votes')
      .insert({
        proposition_id: p.id,
        voter_hash: voterHash,
        vote: choice,
      })
      .select('id, proposition_id, voter_hash, vote')
      .single()

    if (error) {
      setVoteErr('Você já registrou sua opinião neste projeto.')
    } else if (data && onVoted) {
      onVoted(data as PropositionVote)
    }
    setVoting(false)
  }

  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
      {/* Top Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-extrabold text-[#0F2942]">
            {p.proposition_type} nº {p.number}/{p.year}
          </span>
          {rel && (
            <span
              title={rel.desc}
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${rel.color}`}
            >
              {rel.label}
            </span>
          )}
          {p.enacted_law_number && (
            <span className="rounded-md bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
              Virou Lei: {p.enacted_law_number}
            </span>
          )}
          {pocket && p.ai_pocket_impact !== 'nao' && (
            <span
              title={p.ai_pocket_label || pocket.label}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${pocket.color}`}
            >
              <Wallet className="h-2.5 w-2.5" />
              {p.ai_pocket_label || pocket.label}
            </span>
          )}
          {(p.ai_theme || p.theme) && (
            <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
              {p.ai_theme || p.theme}
            </span>
          )}
          {!rel && cat && (
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${cat.color}`}>
              {cat.label}
            </span>
          )}
          {st && (
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${st.color}`}>
              {st.label}
            </span>
          )}
          {life.family !== 'homenagem' && (
            <span
              title={life.bindingBadge}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${lifePillClass}`}
            >
              <Clock className="h-2.5 w-2.5" />
              {life.deadlineLabel}
            </span>
          )}
          {p.neighborhood && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
              {p.neighborhood}
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400">{formatDateBR(p.presentation_date)}</span>
      </div>

      {/* Plain Language AI Summary (if available) */}
      {p.ai_plain_summary ? (
        <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 p-3 space-y-1">
          <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
            <Sparkles className="h-3 w-3" />
            Em Português Simples
          </p>
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">{p.ai_plain_summary}</p>
          <p className="text-[11px] text-slate-500 pt-1">
            <strong>Ementa oficial:</strong> {p.summary}
          </p>
        </div>
      ) : (
        <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">{p.summary}</p>
      )}

      {/* Quick Risk Flags Row */}
      {(riskFlags.length > 0 || p.ai_is_cosmetic) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {riskFlags.map((flag) => (
            <span
              key={flag}
              className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800"
            >
              <Scale className="h-2.5 w-2.5" />
              {RISK_FLAG_LABELS[flag] || flag}
            </span>
          ))}
          {p.ai_is_cosmetic && !riskFlags.includes('lei_cosmetica') && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              Lei Cosmética / Simbólica
            </span>
          )}
        </div>
      )}

      {/* Expandable Technical X-Ray (Flaws & Impact) */}
      {hasAi && (
        <div>
          <button
            type="button"
            onClick={() => setShowXray((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 px-3 py-1.5 text-[11px] font-bold text-slate-800 transition-colors"
          >
            <AlertTriangle className={`h-3.5 w-3.5 ${flaws.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
            {flaws.length > 0
              ? `Raio-X Técnico (${flaws.length} ${flaws.length === 1 ? 'ponto de atenção' : 'pontos de atenção'})`
              : 'Raio-X Técnico (Sem brechas aparentes na ementa)'}
            {showXray ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showXray && (
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 text-xs">
              {p.relevance_reason && (
                <p className="text-slate-700">
                  <strong>Por que este nível de relevância?</strong> {p.relevance_reason}
                </p>
              )}

              {p.ai_who_benefits && (
                <p className="text-slate-700">
                  <strong>Quem ganha e quem é afetado:</strong> {p.ai_who_benefits}
                </p>
              )}

              {p.ai_impact && (p.ai_impact.target_group || p.ai_impact.financial_impact) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {p.ai_impact.target_group && (
                    <div className="rounded-lg bg-white border border-slate-200/70 p-2.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Quem afeta</span>
                      <span className="font-semibold text-slate-800">{p.ai_impact.target_group}</span>
                    </div>
                  )}
                  {p.ai_impact.financial_impact && (
                    <div className="rounded-lg bg-white border border-slate-200/70 p-2.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Impacto financeiro</span>
                      <span className="font-semibold text-slate-800">{p.ai_impact.financial_impact}</span>
                    </div>
                  )}
                  {p.ai_impact.effectiveness_outlook && (
                    <div className="rounded-lg bg-white border border-slate-200/70 p-2.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Efetividade</span>
                      <span className="font-semibold text-slate-800">{p.ai_impact.effectiveness_outlook}</span>
                    </div>
                  )}
                </div>
              )}

              {flaws.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase text-slate-500">
                    Possíveis Falhas / Brechas Técnicas Identificadas:
                  </p>
                  {flaws.map((f, idx) => (
                    <div
                      key={`${f.code}-${idx}`}
                      className={`rounded-lg border p-2.5 ${SEVERITY_COLORS[f.severity] || SEVERITY_COLORS.media}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{f.title}</span>
                        <span className="text-[10px] font-extrabold uppercase opacity-80">
                          Atenção {f.severity}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed">{f.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              <p className="flex items-start gap-1.5 text-[10px] text-slate-400 pt-1">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                Análise técnica automatizada de apoio cidadão baseada na ementa oficial. Consulte o
                parecer jurídico da CCJ no portal da Câmara.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Citizen Thermometer (Termômetro Cidadão) */}
      <div className="pt-2.5 border-t border-slate-100 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500">
            Termômetro Cidadão {totalVotes > 0 ? `(${totalVotes} ${totalVotes === 1 ? 'voto' : 'votos'})` : ''}
          </span>
          <div className="flex items-center gap-1.5">
            {[
              { key: 'apoio' as const, label: 'Apoio', count: apoioCount, icon: ThumbsUp, active: 'bg-emerald-600 text-white border-emerald-600' },
              { key: 'ressalvas' as const, label: 'Ressalvas', count: ressalvasCount, icon: HelpCircle, active: 'bg-amber-500 text-white border-amber-500' },
              { key: 'nao_apoio' as const, label: 'Contra', count: naoApoioCount, icon: ThumbsDown, active: 'bg-rose-600 text-white border-rose-600' },
            ].map(({ key, label, count, icon: Icon, active }) => {
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0
              const isMine = myVote === key
              return (
                <button
                  key={key}
                  type="button"
                  disabled={Boolean(myVote) || voting}
                  onClick={() => castVote(key)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    isMine
                      ? active
                      : myVote
                      ? 'border-slate-200 bg-slate-50 text-slate-500'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{label}</span>
                  {totalVotes > 0 && <span className="opacity-80">{pct}%</span>}
                </button>
              )
            })}
          </div>
        </div>
        {voteErr && <p className="text-[10px] text-amber-700">{voteErr}</p>}
      </div>

      {/* Footer: Author + Source */}
      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <span className="text-slate-400">Autoria: </span>
          {councilorLink ? (
            <Link
              to={`/vereadores/${councilorLink.slug}`}
              className="font-bold text-[#0F2942] hover:underline"
            >
              {councilorLink.parliamentary_name}
            </Link>
          ) : (
            <span className="font-semibold text-slate-700">{p.author_name}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900"
          >
            {copied ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
            {copied ? 'Copiado p/ WhatsApp!' : 'Compartilhar'}
          </button>
          {!hideDetailLink && (
            <Link
              to={`/proposicoes/${p.id}`}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0F2942] hover:underline"
            >
              Abrir Raio-X
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
          {p.source_url && (
            <a
              href={p.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#0F2942]"
            >
              Fonte oficial
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </article>
  )
}
