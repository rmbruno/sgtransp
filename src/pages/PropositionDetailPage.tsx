import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, FileText, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Councilor, Proposition, PropositionVote } from '../types/database'
import { PropositionXRayCard } from '../components/PropositionXRayCard'
import { PropositionLifecycleCard } from '../components/PropositionLifecycleCard'

export function PropositionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [proposition, setProposition] = useState<Proposition | null>(null)
  const [councilor, setCouncilor] = useState<Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'> | null>(null)
  const [votes, setVotes] = useState<PropositionVote[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!id) return
      setLoading(true)
      const [pRes, vRes] = await Promise.all([
        supabase.from('propositions').select('*').eq('id', id).maybeSingle(),
        supabase.from('proposition_votes').select('id, proposition_id, voter_hash, vote').eq('proposition_id', id),
      ])
      const prop = pRes.data as Proposition | null
      setProposition(prop)
      setVotes((vRes.data as PropositionVote[]) || [])

      if (prop?.councilor_id) {
        const { data: cData } = await supabase
          .from('councilors')
          .select('id, parliamentary_name, slug, party')
          .eq('id', prop.councilor_id)
          .maybeSingle()
        setCouncilor(cData as Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'> | null)
      }
      setLoading(false)
    }
    load()
  }, [id])

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 space-y-4">
        <div className="h-8 w-44 rounded-lg bg-slate-200 animate-pulse" />
        <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
      </div>
    )
  }

  if (!proposition) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center space-y-3">
        <FileText className="h-10 w-10 text-slate-300 mx-auto" />
        <p className="font-bold text-slate-700">Proposição não encontrada.</p>
        <Link to="/proposicoes" className="text-xs font-bold text-[#0F2942] underline">
          Voltar para Projetos de Lei
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/proposicoes"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0F2942]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Projetos de Lei
        </Link>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
          <Sparkles className="h-3.5 w-3.5" />
          Ficha Pública Compartilhável
        </span>
      </div>

      <PropositionXRayCard
        proposition={proposition}
        councilorLink={councilor ? { parliamentary_name: councilor.parliamentary_name, slug: councilor.slug } : null}
        votes={votes}
        onVoted={(newVote) => setVotes((prev) => [...prev, newVote])}
        defaultExpanded
        hideDetailLink
      />

      <PropositionLifecycleCard proposition={proposition} />

      {proposition.enacted_law_url && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-extrabold text-teal-900">
              Este projeto virou norma oficial: {proposition.enacted_law_number}
            </p>
            <p className="text-teal-800/80 mt-0.5">
              Consulte a redação final publicada no portal oficial da Câmara Municipal de São Gabriel.
            </p>
          </div>
          <a
            href={proposition.enacted_law_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 font-bold text-white hover:bg-teal-800"
          >
            Ver Lei Oficial
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </div>
  )
}
