import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Scale,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { getOrCreateVoterHash } from '../lib/format'
import { getPropositionLifecycle } from '../lib/propositionLifecycle'
import type { Proposition, PropositionCitizenCheck } from '../types/database'

interface Props {
  proposition: Proposition
}

export function PropositionLifecycleCard({ proposition }: Props) {
  const [checks, setChecks] = useState<PropositionCitizenCheck[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const voterHash = getOrCreateVoterHash()

  useEffect(() => {
    supabase
      .from('proposition_citizen_checks')
      .select('id, proposition_id, voter_hash, check_status, created_at')
      .eq('proposition_id', proposition.id)
      .then(({ data }) => {
        setChecks((data as PropositionCitizenCheck[]) || [])
      })
  }, [proposition.id])

  const myCheck = checks.find((c) => c.voter_hash === voterHash) || null
  const resolvedCount = checks.filter((c) => c.check_status === 'resolvido').length
  const pendingCount = checks.filter((c) => c.check_status === 'pendente').length

  const life = getPropositionLifecycle(proposition, checks)

  async function handleCheck(status: 'resolvido' | 'pendente') {
    if (myCheck || submitting) return
    setSubmitting(true)
    setFeedback(null)
    const { data, error } = await supabase
      .from('proposition_citizen_checks')
      .insert({
        proposition_id: proposition.id,
        voter_hash: voterHash,
        check_status: status,
      })
      .select()
      .single()

    setSubmitting(false)
    if (error) {
      setFeedback('Você já registrou sua verificação para esta matéria.')
      return
    }
    if (data) {
      setChecks((prev) => [...prev, data as PropositionCitizenCheck])
      setFeedback(
        status === 'resolvido'
          ? 'Obrigado! Sua confirmação de que foi resolvido ajuda a monitorar a cidade.'
          : 'Registrado! Use o botão abaixo para enviar uma foto atual no Voz da Rua e cobrar solução.'
      )
    }
  }

  const badgeTone =
    life.deadlineStatus === 'completed'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : life.deadlineStatus === 'overdue'
        ? 'bg-rose-100 text-rose-800 border-rose-200'
        : life.deadlineStatus === 'warning'
          ? 'bg-amber-100 text-amber-800 border-amber-200'
          : life.deadlineStatus === 'ok'
            ? 'bg-sky-100 text-sky-800 border-sky-200'
            : 'bg-slate-100 text-slate-700 border-slate-200'

  const vozLink = proposition.neighborhood
    ? `/voz-da-rua?bairro=${encodeURIComponent(proposition.neighborhood)}&novo=1`
    : '/voz-da-rua'

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F2942]">
            <HelpCircle className="h-3.5 w-3.5 text-emerald-600" />
            E Agora? Como Anda Esse Processo
          </span>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
            {life.familyLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${badgeTone}`}
          >
            {life.deadlineStatus === 'completed' ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : life.deadlineStatus === 'overdue' ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
            {life.deadlineLabel}
          </span>
        </div>
      </div>

      {/* Stepper Visual */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {life.steps.map((st) => {
          const done = st.num < life.currentStep || (st.num === life.steps.length && life.deadlineStatus === 'completed')
          const active = st.num === life.currentStep && !done
          return (
            <div
              key={st.num}
              className={`rounded-xl border p-2.5 transition-colors ${
                done
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                  : active
                    ? 'bg-[#0F2942] border-[#0F2942] text-white'
                    : 'bg-slate-50 border-slate-200/80 text-slate-400'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold shrink-0 ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : active
                        ? 'bg-amber-400 text-[#0F2942]'
                        : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {done ? '✓' : st.num}
                </span>
                <span className="text-[11px] font-extrabold leading-tight truncate">
                  {st.shortLabel}
                </span>
              </div>
              <p
                className={`text-[10px] mt-1 leading-snug ${
                  active ? 'text-slate-200' : done ? 'text-emerald-800/80' : 'text-slate-400'
                }`}
              >
                {st.detail}
              </p>
            </div>
          )
        })}
      </div>

      {/* Explicação sem juridiquês */}
      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0F2942]">
            <Scale className="h-3.5 w-3.5" />
            Na prática (sem juridiquês):
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              life.isBindingOnMayor
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {life.bindingBadge}
          </span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{life.whatHappensNext}</p>
        {proposition.execution_note && (
          <p className="text-xs text-emerald-800 font-semibold flex items-start gap-1.5 pt-1 border-t border-slate-200/70">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            {proposition.execution_note}
          </p>
        )}
      </div>

      {/* Termômetro do Morador (Indicações / Pedidos de Providência / Fiscalização) */}
      {life.showCitizenCheck && (
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                Termômetro do Morador: isso já foi resolvido na prática?
              </p>
              <p className="text-[11px] text-slate-600">{life.citizenActionHint}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(myCheck) || submitting}
                onClick={() => handleCheck('resolvido')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${
                  myCheck?.check_status === 'resolvido'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 disabled:opacity-60'
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
                Sim, resolvido ({resolvedCount})
              </button>
              <button
                type="button"
                disabled={Boolean(myCheck) || submitting}
                onClick={() => handleCheck('pendente')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${
                  myCheck?.check_status === 'pendente'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white border border-rose-300 text-rose-800 hover:bg-rose-50 disabled:opacity-60'
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" />
                Continua igual ({pendingCount})
              </button>
            </div>
          </div>

          {feedback && <p className="text-[11px] font-bold text-emerald-800">{feedback}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/60">
            <span className="text-[11px] text-slate-600">
              Quer cobrar com foto atual e gerar protocolo de acompanhamento?
            </span>
            <Link
              to={vozLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-extrabold text-white transition-colors"
            >
              <Camera className="h-3.5 w-3.5" />
              Cobrar com foto no Voz da Rua
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
