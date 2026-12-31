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
  Sparkles,
  Wallet,
  Megaphone,
  MapPin,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { CouncilorStats, Proposition } from '../types/database'
import { formatBRL, formatNumber, getInitials, RELEVANCE_LEVEL_META } from '../lib/format'

const SG_POPULATION_IBGE = 58487

export function LandingPage() {
  const [councilors, setCouncilors] = useState<CouncilorStats[]>([])
  const [featuredProps, setFeaturedProps] = useState<Proposition[]>([])
  const [totals, setTotals] = useState({
    councilors: 0,
    diariasCount: 0,
    diariasPaid: 0,
    diariasReturned: 0,
    purchasesCount: 0,
    commissions: 0,
    normativeCount: 0,
    spent2026: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const [cRes, dRes, purRes, cmRes, pay26Res, normCountRes, aiPropsRes] = await Promise.all([
        supabase.from('v_councilor_stats').select('*').order('parliamentary_name'),
        supabase.from('diarias').select('year, amount_paid, amount_returned, amount_net'),
        supabase.from('purchases').select('year, amount_paid, amount_committed'),
        supabase.from('commissions').select('id').eq('is_active', true),
        supabase.from('payroll_records').select('gross_salary').eq('year', 2026).limit(1000),
        supabase.from('propositions').select('id', { count: 'exact', head: true }).eq('category', 'normativa'),
        supabase
          .from('propositions')
          .select('*')
          .eq('category', 'normativa')
          .order('ai_analyzed_at', { ascending: false, nullsFirst: false })
          .order('presentation_date', { ascending: false })
          .limit(3),
      ])

      const cList = (cRes.data as CouncilorStats[]) || []
      const dList = dRes.data || []
      const purList = purRes.data || []
      const pay26 = (pay26Res.data || []).reduce((a, p) => a + Number(p.gross_salary || 0), 0)
      const pur26 = purList
        .filter((p) => Number(p.year) === 2026)
        .reduce((a, p) => a + Number(p.amount_paid || p.amount_committed || 0), 0)
      const d26 = dList
        .filter((d) => Number(d.year) === 2026)
        .reduce((a, d) => a + Number(d.amount_net || 0), 0)

      setCouncilors(cList)
      setFeaturedProps((aiPropsRes.data as Proposition[]) || [])
      setTotals({
        councilors: cList.filter((c) => c.status === 'em_exercicio').length || cList.length,
        diariasCount: dList.length,
        diariasPaid: dList.reduce((acc, d) => acc + Number(d.amount_paid || 0), 0),
        diariasReturned: dList.reduce((acc, d) => acc + Number(d.amount_returned || 0), 0),
        purchasesCount: purList.length,
        commissions: (cmRes.data || []).length,
        normativeCount: normCountRes.count || 0,
        spent2026: pay26 + pur26 + d26,
      })
      setLoading(false)
    }
    load()
  }, [])

  const costPerCapita2026 = totals.spent2026 > 0 ? totals.spent2026 / SG_POPULATION_IBGE : 0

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
                to="/proposicoes"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.99] transition-all"
              >
                <Sparkles className="h-4 w-4" />
                Projetos de Lei com IA ({loading ? '...' : formatNumber(totals.normativeCount)})
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/diarias"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/15 active:scale-[0.99] transition-all"
              >
                <Plane className="h-4 w-4" />
                Diárias ({loading ? '...' : formatNumber(totals.diariasCount)})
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
            <Link
              to="/quanto-custa"
              className="rounded-2xl border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 transition-colors p-3.5 sm:p-5 block ring-1 ring-emerald-400/20"
            >
              <p className="text-[11px] sm:text-xs font-bold text-emerald-200">
                Custo 2026 / Morador →
              </p>
              <p className="mt-1 text-base sm:text-2xl font-extrabold text-emerald-300 truncate">
                {loading ? '—' : formatBRL(costPerCapita2026)}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-emerald-100/80">
                Toque p/ abrir placar ({loading ? '—' : formatBRL(totals.spent2026)})
              </p>
            </Link>
          </div>
        </div>
      </section>

      {/* Câmara em 60 Segundos: Projetos de Lei Traduzidos pela IA */}
      {featuredProps.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10">
          <div className="flex items-end justify-between gap-4 mb-4">
            <div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <Sparkles className="h-3.5 w-3.5" />
                Câmara em 60 Segundos
              </span>
              <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-0.5">
                Projetos de Lei em Destaque
              </h2>
            </div>
            <Link
              to="/proposicoes"
              className="text-xs font-bold text-[#0F2942] hover:underline shrink-0"
            >
              Ver todos ({formatNumber(totals.normativeCount)}) →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {featuredProps.map((p) => {
              const rel = p.relevance_level ? RELEVANCE_LEVEL_META[p.relevance_level] : null
              return (
                <Link
                  key={p.id}
                  to={`/proposicoes/${p.id}`}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 hover:border-[#0F2942]/40 hover:shadow-sm transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-extrabold text-[#0F2942]">
                        {p.proposition_type} {p.number}/{p.year}
                      </span>
                      {rel && (
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${rel.color}`}>
                          {rel.label}
                        </span>
                      )}
                      {p.ai_pocket_impact && p.ai_pocket_impact !== 'nao' && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          <Wallet className="h-2.5 w-2.5" />
                          Bolso
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                      {p.ai_plain_summary || p.summary}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-500 truncate">{p.author_name}</span>
                    <span className="font-bold text-emerald-700 shrink-0">Ver Raio-X →</span>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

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
              to: '/voz-da-rua',
              title: 'Voz da Rua',
              desc: 'Relate problemas do seu bairro com foto, protocolo e prazo.',
              icon: Megaphone,
              tone: 'bg-rose-50 text-rose-700',
            },
            {
              to: '/bairros',
              title: 'Projetos por Bairro',
              desc: 'Mapa, dossiê por bairro, vereadores atuantes e cruzamento com o Voz da Rua.',
              icon: MapPin,
              tone: 'bg-teal-50 text-teal-700',
            },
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
