import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Users,
  FileText,
  Plane,
  Scale,
  ShoppingCart,
  Building2,
  ExternalLink,
  Shield,
  ChevronRight,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CouncilorStats } from '../types/database'
import { formatBRL, formatNumber, getInitials } from '../lib/format'

export function LandingPage() {
  const [councilors, setCouncilors] = useState<CouncilorStats[]>([])
  const [totals, setTotals] = useState({
    councilors: 0,
    diariasCount: 0,
    diariasPaid: 0,
    diariasReturned: 0,
    purchasesCount: 0,
    commissions: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const [cRes, dRes, purRes, cmRes] = await Promise.all([
        supabase.from('v_councilor_stats').select('*').order('parliamentary_name'),
        supabase.from('diarias').select('amount_paid, amount_returned'),
        supabase.from('purchases').select('id', { count: 'exact', head: true }),
        supabase.from('commissions').select('id').eq('is_active', true),
      ])

      const cList = (cRes.data as CouncilorStats[]) || []
      const dList = dRes.data || []

      setCouncilors(cList)
      setTotals({
        councilors: cList.length,
        diariasCount: dList.length,
        diariasPaid: dList.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0),
        diariasReturned: dList.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0),
        purchasesCount: purRes.count || 0,
        commissions: (cmRes.data || []).length,
      })
      setLoading(false)
    }
    load()
  }, [])

  const boardMembers = councilors.filter((c) => Boolean(c.board_role))

  return (
    <div>
      {/* Minimalist Mobile-First Hero */}
      <section className="relative overflow-hidden bg-[#0F2942] text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.20),_transparent_55%)]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-20">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] sm:text-xs font-semibold text-emerald-300 mb-4">
              <Shield className="h-3.5 w-3.5" />
              19ª Legislatura • São Gabriel / RS
            </div>
            <h1 className="text-2xl sm:text-5xl font-extrabold tracking-tight leading-[1.15]">
              Transparência da Câmara,{' '}
              <span className="text-emerald-400">simples e direta.</span>
            </h1>
            <p className="mt-3 sm:mt-5 text-sm sm:text-lg text-slate-300 leading-relaxed">
              Consulte diárias pagas e devolvidas, vereadores, comissões e despesas públicas de São
              Gabriel com dados oficiais atualizados do TCE-RS.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-2.5 sm:gap-3">
              <Link
                to="/diarias"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.99] transition-all"
              >
                <Plane className="h-4 w-4" />
                Explorar Diárias ({loading ? '...' : formatNumber(totals.diariasCount)})
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/painel"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/15 active:scale-[0.99] transition-all"
              >
                Painel Geral
              </Link>
            </div>
          </div>

          {/* Compact 2x2 KPI Strip on Mobile */}
          <div className="mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-5">
              <p className="text-[11px] sm:text-xs font-medium text-slate-300">Diárias Pagas</p>
              <p className="mt-1 text-base sm:text-2xl font-extrabold truncate">
                {loading ? '—' : formatBRL(totals.diariasPaid)}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-slate-400">
                {formatNumber(totals.diariasCount)} viagens (2024–2026)
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-5">
              <p className="text-[11px] sm:text-xs font-medium text-slate-300">Devolvido</p>
              <p className="mt-1 text-base sm:text-2xl font-extrabold text-emerald-400 truncate">
                {loading ? '—' : formatBRL(totals.diariasReturned)}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-slate-400">Restituições / anulações</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-5">
              <p className="text-[11px] sm:text-xs font-medium text-slate-300">Vereadores</p>
              <p className="mt-1 text-base sm:text-2xl font-extrabold">
                {loading ? '—' : formatNumber(totals.councilors)}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-emerald-300">
                {totals.commissions} comissões ativas
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-5">
              <p className="text-[11px] sm:text-xs font-medium text-slate-300">Compras / Empenhos</p>
              <p className="mt-1 text-base sm:text-2xl font-extrabold">
                {loading ? '—' : formatNumber(totals.purchasesCount)}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-slate-400">Fonte oficial TCE-RS</p>
            </div>
          </div>
        </div>
      </section>

      {/* Minimalist Quick Access List/Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900">Consultas Rápidas</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Escolha o que deseja acompanhar na Câmara
            </p>
          </div>
          <a
            href="https://www.camarasg.rs.gov.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-[#0F2942] hover:underline"
          >
            camarasg.rs.gov.br
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              to: '/diarias',
              title: 'Radar de Diárias',
              desc: 'Valores pagos, devolvidos e destino de cada viagem.',
              icon: Plane,
              tone: 'bg-amber-50 text-amber-700',
            },
            {
              to: '/vereadores',
              title: 'Vereadores',
              desc: 'Raio-X individual, comissões, projetos e diárias.',
              icon: Users,
              tone: 'bg-[#0F2942]/10 text-[#0F2942]',
            },
            {
              to: '/compras',
              title: 'Compras e Fornecedores',
              desc: 'Empenhos, empresas contratadas e modalidades.',
              icon: ShoppingCart,
              tone: 'bg-emerald-50 text-emerald-700',
            },
            {
              to: '/comparar',
              title: 'Comparar Vereadores',
              desc: 'Cruze indicadores de até 3 parlamentares lado a lado.',
              icon: Scale,
              tone: 'bg-sky-50 text-sky-700',
            },
            {
              to: '/proposicoes',
              title: 'Proposições e Leis',
              desc: 'PLs, fiscalização, homenagens e atuação por bairro.',
              icon: FileText,
              tone: 'bg-indigo-50 text-indigo-700',
            },
            {
              to: '/estrutura',
              title: 'Comissões e Gabinetes',
              desc: 'Composição técnica e assessores por vereador.',
              icon: Building2,
              tone: 'bg-slate-100 text-slate-700',
            },
          ].map(({ to, title, desc, icon: Icon, tone }) => (
            <Link
              key={to}
              to={to}
              className="group flex sm:flex-col items-center sm:items-start gap-3.5 sm:gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 hover:border-slate-300 hover:shadow-xs active:scale-[0.99] transition-all"
            >
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">{title}</h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed line-clamp-2">{desc}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-300 sm:hidden shrink-0" />
            </Link>
          ))}
        </div>
      </section>

      {/* Mesa Diretora — Swipeable horizontal strip on mobile */}
      {boardMembers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-8">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">Mesa Diretora</h2>
              <p className="text-xs text-slate-500">19ª Legislatura (2025–2028)</p>
            </div>
            <Link
              to="/vereadores"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0F2942] hover:underline"
            >
              Ver todos ({totals.councilors})
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-5 gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
            {boardMembers.map((member) => (
              <Link
                key={member.id}
                to={`/vereadores/${member.slug}`}
                className="snap-start shrink-0 w-56 sm:w-auto rounded-2xl border border-slate-200/80 bg-white p-4 hover:border-[#0F2942]/40 transition-colors"
              >
                <span className="inline-block rounded-md bg-[#0F2942] px-2 py-0.5 text-[10px] font-bold text-white">
                  {member.board_role}
                </span>
                <div className="mt-3 flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-[#0F2942]">
                    {getInitials(member.parliamentary_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {member.parliamentary_name}
                    </p>
                    <p className="text-xs text-slate-500">{member.party}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
