import type { ReactNode } from 'react'

interface StatCardProps {
  title: string
  value: string
  subtitle?: string
  icon: ReactNode
  accent?: 'navy' | 'emerald' | 'amber' | 'sky'
}

const ACCENT_MAP = {
  navy: 'bg-[#0F2942]/8 text-[#0F2942]',
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  sky: 'bg-sky-50 text-sky-700',
}

export function StatCard({ title, value, subtitle, icon, accent = 'navy' }: StatCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-5 transition-shadow hover:shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 leading-snug">
          {title}
        </p>
        <div
          className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl ${ACCENT_MAP[accent]}`}
        >
          {icon}
        </div>
      </div>
      <p className="mt-2 text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 truncate">
        {value}
      </p>
      {subtitle && (
        <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500 line-clamp-1">{subtitle}</p>
      )}
    </div>
  )
}
