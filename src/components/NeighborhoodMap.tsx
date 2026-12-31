import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  MapPin,
  FileText,
  Megaphone,
  AlertTriangle,
  ArrowRight,
  Users,
  Scale,
} from 'lucide-react'
import { ZONE_LABELS, type NeighborhoodZone } from '../lib/neighborhoods'

export interface NeighborhoodMetricItem {
  name: string
  slug: string
  zone: NeighborhoodZone
  x: number
  y: number
  inCatalog: boolean
  totalProps: number
  normativeProps: number
  enactedProps: number
  fiscalProps: number
  honorProps: number
  autoDetectedProps: number
  avgRelevance: number | null
  totalReports: number
  openReports: number
  overdueReports: number
  resolvedReports: number
  topTheme: string | null
  topCouncilor: { name: string; slug: string | null; count: number } | null
  /** True when neighborhood has open street demands but little or no recent legislative action */
  isAttentionAlert: boolean
}

type MapMode = 'proposicoes' | 'voz_da_rua' | 'descompasso'

interface NeighborhoodMapProps {
  items: NeighborhoodMetricItem[]
}

export function NeighborhoodMap({ items }: NeighborhoodMapProps) {
  const [mode, setMode] = useState<MapMode>('proposicoes')
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() => {
    const first = [...items].sort((a, b) => b.totalProps - a.totalProps)[0]
    return first?.slug || null
  })

  const mappable = useMemo(() => items.filter((i) => i.inCatalog), [items])

  const maxProps = useMemo(
    () => Math.max(1, ...mappable.map((i) => i.totalProps)),
    [mappable]
  )
  const maxReports = useMemo(
    () => Math.max(1, ...mappable.map((i) => i.totalReports)),
    [mappable]
  )

  const selected = useMemo(
    () => mappable.find((i) => i.slug === selectedSlug) || mappable[0] || null,
    [mappable, selectedSlug]
  )

  function getBubbleStyle(item: NeighborhoodMetricItem) {
    if (mode === 'proposicoes') {
      const ratio = item.totalProps / maxProps
      const r = item.totalProps === 0 ? 1.55 : 2.1 + Math.sqrt(ratio) * 3.4
      const fill =
        item.totalProps === 0
          ? '#cbd5e1'
          : ratio > 0.55
          ? '#0F2942'
          : ratio > 0.2
          ? '#059669'
          : '#34d399'
      return { r, fill, pulse: false }
    }
    if (mode === 'voz_da_rua') {
      const ratio = item.totalReports / maxReports
      const r = item.totalReports === 0 ? 1.5 : 2.2 + Math.sqrt(ratio) * 3.5
      const fill =
        item.openReports === 0 && item.totalReports === 0
          ? '#cbd5e1'
          : item.overdueReports > 0
          ? '#e11d48'
          : item.openReports > 0
          ? '#f59e0b'
          : '#10b981'
      return { r, fill, pulse: item.overdueReports > 0 }
    }
    // descompasso
    const r = item.isAttentionAlert ? 4.0 : item.openReports > 0 ? 2.8 : 1.7
    const fill = item.isAttentionAlert
      ? '#e11d48'
      : item.openReports > 0
      ? '#f59e0b'
      : item.totalProps > 0
      ? '#0ea5e9'
      : '#cbd5e1'
    return { r, fill, pulse: item.isAttentionAlert }
  }

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
      {/* Header + Mode Switcher */}
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-emerald-600" />
            Mapa Esquemático de São Gabriel
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500">
            Toque em qualquer bairro ou localidade rural para ver o resumo e abrir o dossiê completo.
          </p>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'proposicoes' as const, label: 'Projetos', icon: FileText },
            { id: 'voz_da_rua' as const, label: 'Voz da Rua', icon: Megaphone },
            { id: 'descompasso' as const, label: 'Alertas', icon: AlertTriangle },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                mode === id
                  ? 'bg-[#0F2942] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Interactive SVG Map */}
        <div className="lg:col-span-8 p-3 sm:p-5 bg-gradient-to-br from-slate-50 via-white to-emerald-50/30 relative">
          <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[460px] mx-auto select-none">
            <svg
              viewBox="0 0 100 100"
              className="w-full h-full"
              role="img"
              aria-label="Mapa esquemático interativo dos bairros de São Gabriel"
            >
              {/* Rural outer ring */}
              <rect
                x="2"
                y="2"
                width="96"
                height="96"
                rx="8"
                fill="#f8fafc"
                stroke="#e2e8f0"
                strokeWidth="0.4"
              />
              {/* Urban perimeter schematic */}
              <ellipse
                cx="50"
                cy="48"
                rx="34"
                ry="34"
                fill="#ffffff"
                stroke="#cbd5e1"
                strokeWidth="0.45"
                strokeDasharray="1.5 1.2"
              />
              {/* Rio Vacacaí schematic curve */}
              <path
                d="M 8 68 Q 22 58, 28 46 T 42 15"
                fill="none"
                stroke="#bae6fd"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />
              <text
                x="11"
                y="64"
                fontSize="2.2"
                fill="#0284c7"
                fontWeight="700"
                opacity="0.7"
              >
                Rio Vacacaí
              </text>

              {/* BR-290 schematic highway */}
              <path
                d="M 5 84 Q 46 78, 95 62"
                fill="none"
                stroke="#fde68a"
                strokeWidth="1.2"
                strokeDasharray="2 1"
                opacity="0.85"
              />
              <text
                x="70"
                y="68"
                fontSize="2.1"
                fill="#b45309"
                fontWeight="700"
                opacity="0.75"
              >
                BR-290
              </text>

              {/* Compass / Zone hints */}
              <text x="50" y="9" textAnchor="middle" fontSize="2.3" fill="#94a3b8" fontWeight="700">
                NORTE / INTERIOR
              </text>
              <text x="50" y="96.5" textAnchor="middle" fontSize="2.3" fill="#94a3b8" fontWeight="700">
                SUL / ZONA RURAL
              </text>
              <text x="6" y="49" fontSize="2.1" fill="#94a3b8" fontWeight="700">
                OESTE
              </text>
              <text x="94" y="49" textAnchor="end" fontSize="2.1" fill="#94a3b8" fontWeight="700">
                LESTE
              </text>

              {/* Neighborhood bubbles */}
              {mappable.map((item) => {
                const { r, fill, pulse } = getBubbleStyle(item)
                const isSelected = selected?.slug === item.slug
                const showLabel =
                  isSelected ||
                  item.zone === 'centro' ||
                  item.zone === 'rural' ||
                  item.totalProps >= Math.max(3, maxProps * 0.25) ||
                  item.openReports > 0

                return (
                  <g
                    key={item.slug}
                    onClick={() => setSelectedSlug(item.slug)}
                    className="cursor-pointer group"
                  >
                    {pulse && (
                      <circle
                        cx={item.x}
                        cy={item.y}
                        r={r + 1.8}
                        fill={fill}
                        opacity="0.22"
                      />
                    )}
                    {isSelected && (
                      <circle
                        cx={item.x}
                        cy={item.y}
                        r={r + 1.5}
                        fill="none"
                        stroke="#0F2942"
                        strokeWidth="0.7"
                      />
                    )}
                    {/* Invisible larger touch target for mobile */}
                    <circle cx={item.x} cy={item.y} r={Math.max(4.5, r + 1.5)} fill="transparent" />
                    <circle
                      cx={item.x}
                      cy={item.y}
                      r={r}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth="0.55"
                      className="transition-all duration-200"
                    />
                    {/* Halo if has open street demands in propositions mode */}
                    {mode === 'proposicoes' && item.openReports > 0 && (
                      <circle
                        cx={item.x + r * 0.65}
                        cy={item.y - r * 0.65}
                        r="1.15"
                        fill="#e11d48"
                        stroke="#ffffff"
                        strokeWidth="0.35"
                      />
                    )}
                    {showLabel && (
                      <text
                        x={item.x}
                        y={item.y + r + 2.7}
                        textAnchor="middle"
                        fontSize={isSelected ? '2.7' : '2.15'}
                        fontWeight={isSelected ? '800' : '600'}
                        fill={isSelected ? '#0F2942' : '#475569'}
                        className="pointer-events-none"
                      >
                        {item.name.length > 16 ? item.name.slice(0, 15) + '…' : item.name}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>

          {/* Legend */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
            {mode === 'proposicoes' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#0F2942]" /> Alta atuação
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Média
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Sem projetos
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-600" /> Com cobrança no Voz da Rua
                </span>
              </>
            )}
            {mode === 'voz_da_rua' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Prazo vencido
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Relatos em aberto
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Tudo resolvido
                </span>
              </>
            )}
            {mode === 'descompasso' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Alerta (cobrança na rua, baixa ação)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Com projetos e sem pendências
                </span>
              </>
            )}
          </div>
        </div>

        {/* Selected Neighborhood Preview Panel */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-100 p-4 sm:p-5 flex flex-col justify-between bg-white">
          {selected ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                      ZONE_LABELS[selected.zone].color
                    }`}
                  >
                    {ZONE_LABELS[selected.zone].label}
                  </span>
                  {selected.isAttentionAlert && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      <AlertTriangle className="h-3 w-3" /> Atenção
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2">
                  {selected.name}
                </h3>
                {selected.topTheme && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tema principal: <strong className="text-slate-700">{selected.topTheme}</strong>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Proposições
                  </span>
                  <span className="text-xl font-extrabold text-[#0F2942]">
                    {selected.totalProps}
                  </span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    {selected.normativeProps} PLs • {selected.fiscalProps} fisc.
                  </span>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Voz da Rua
                  </span>
                  <span
                    className={`text-xl font-extrabold ${
                      selected.openReports > 0 ? 'text-amber-600' : 'text-emerald-700'
                    }`}
                  >
                    {selected.totalReports}
                  </span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    {selected.openReports} abertos • {selected.resolvedReports} res.
                  </span>
                </div>
              </div>

              {selected.topCouncilor && (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3 flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase text-emerald-800/70">
                      Vereador mais atuante no bairro
                    </span>
                    <span className="block text-xs font-extrabold text-emerald-950 truncate">
                      {selected.topCouncilor.name} ({selected.topCouncilor.count}x)
                    </span>
                  </div>
                </div>
              )}

              {selected.enactedProps > 0 && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Scale className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>
                    <strong>{selected.enactedProps}</strong>{' '}
                    {selected.enactedProps === 1 ? 'lei sancionada' : 'leis sancionadas'} para este bairro
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500">Selecione um bairro no mapa.</p>
          )}

          {selected && (
            <div className="pt-4 mt-4 border-t border-slate-100 flex flex-col gap-2">
              <Link
                to={`/bairros/${selected.slug}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#173b5e] transition-colors"
              >
                Abrir Dossiê de {selected.name}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to={`/voz-da-rua?bairro=${encodeURIComponent(selected.name)}&novo=1`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Megaphone className="h-3.5 w-3.5 text-rose-600" />
                Relatar problema neste bairro
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
