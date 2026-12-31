import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  FileText,
  CalendarCheck,
  Plane,
  ShoppingCart,
  Banknote,
  Building2,
  ShieldCheck,
  Menu,
  X,
  ExternalLink,
  Scale,
  MoreHorizontal,
  Coins,
  Megaphone,
  MapPin,
  Map as MapIcon,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { CivicAssistantWidget } from './CivicAssistantWidget'
import logoImg from '../assets/logo.png'

const NAV_ITEMS = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard },
  { to: '/vereadores', label: 'Vereadores', icon: Users },
  { to: '/sessoes', label: 'Sessões', icon: CalendarCheck },
  { to: '/proposicoes', label: 'Projetos', icon: FileText },
  { to: '/bairros', label: 'Bairros', icon: MapPin },
  { to: '/diarias', label: 'Diárias', icon: Plane },
  { to: '/compras', label: 'Compras', icon: ShoppingCart },
  { to: '/folha', label: 'Folha', icon: Banknote },
  { to: '/estrutura', label: 'Comissões', icon: Building2 },
  { to: '/quanto-custa', label: 'Quanto Custa', icon: Coins },
  { to: '/voz-da-rua', label: 'Voz da Rua', icon: Megaphone },
  { to: '/mapa', label: 'Mapa 3D', icon: MapIcon },
  { to: '/comparar', label: 'Comparar', icon: Scale },
]

const MOBILE_BOTTOM_ITEMS = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard },
  { to: '/diarias', label: 'Diárias', icon: Plane },
  { to: '/sessoes', label: 'Sessões', icon: CalendarCheck },
  { to: '/vereadores', label: 'Vereadores', icon: Users },
]

export function Layout({ children }: { children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { isAdmin } = useAuth()
  const location = useLocation()
  const isAdminRoute = location.pathname.startsWith('/admin')
  const isCostRoute = location.pathname === '/quanto-custa'
  const isMapRoute = location.pathname === '/mapa'

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-900">
      {/* Minimalist Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-3">
            <Link to="/" className="flex items-center gap-2.5 group min-w-0">
              <img
                src={logoImg}
                alt="SG Transparente — Brasão de São Gabriel"
                className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 object-contain transition-transform group-hover:scale-105"
              />
              <div className="leading-tight truncate">
                <span className="block text-sm sm:text-base font-extrabold tracking-tight text-[#0F2942]">
                  SG Transparente
                </span>
                <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500">
                  Câmara de São Gabriel • RS
                </span>
              </div>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden lg:flex items-center gap-0.5">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#0F2942] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </NavLink>
              ))}
            </nav>

            <div className="hidden lg:flex items-center gap-2">
              <a
                href="https://www.camarasg.rs.gov.br/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                Oficial
                <ExternalLink className="h-3 w-3" />
              </a>
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white'
                      : isAdmin
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`
                }
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isAdmin ? 'Admin' : 'Adm'}
              </NavLink>
            </div>

            {/* Mobile Top Right minimal menu button */}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 active:scale-95 transition-transform"
              aria-label="Abrir menu completo"
            >
              {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Slide-down minimalist mobile sheet */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs" onClick={() => setDrawerOpen(false)}>
          <div
            className="absolute inset-x-0 top-14 bg-white border-b border-slate-200 rounded-b-3xl shadow-xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#0F2942] text-white'
                        : 'bg-slate-50 text-slate-700 active:bg-slate-100'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                </NavLink>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <a
                href="https://www.camarasg.rs.gov.br/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 px-2 py-1"
              >
                camarasg.rs.gov.br
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <NavLink
                to="/admin"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-800"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isAdmin ? 'Painel Admin' : 'Área Adm'}
              </NavLink>
            </div>
          </div>
        </div>
      )}

      {/* Highlighted Civic Cost Banner (especially prominent on mobile) */}
      {!isAdminRoute && !isCostRoute && !isMapRoute && (
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-[#0F2942] text-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-2 sm:py-2.5 flex items-center justify-between gap-2.5">
            <Link
              to="/quanto-custa"
              className="flex items-center gap-2 min-w-0 flex-1 group"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15 text-emerald-100">
                <Coins className="h-4 w-4" />
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block text-xs sm:text-sm font-extrabold tracking-tight truncate">
                  Quanto custa a Câmara para cada cidadão?
                </span>
                <span className="hidden sm:block text-[11px] text-emerald-100/90">
                  Veja o gasto real por morador, por dia e para onde vai cada R$ 100
                </span>
              </div>
            </Link>
            <Link
              to="/quanto-custa"
              className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] sm:text-xs font-extrabold text-[#0F2942] shadow-sm hover:bg-emerald-50 active:scale-95 transition-all"
            >
              Ver placar →
            </Link>
          </div>
        </div>
      )}

      <main className={`flex-1 ${isAdminRoute || isMapRoute ? '' : 'pb-20 lg:pb-0'}`}>{children}</main>

      {!isAdminRoute && !isMapRoute && <CivicAssistantWidget />}

      {/* Mobile Bottom Navigation Bar (Public Area Only) */}
      {!isAdminRoute && (
        <nav
          aria-label="Navegação principal mobile"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
            {MOBILE_BOTTOM_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                    isActive ? 'text-[#0F2942]' : 'text-slate-400 hover:text-slate-600'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                        isActive ? 'bg-[#0F2942]/10 text-[#0F2942]' : ''
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                drawerOpen ? 'text-[#0F2942]' : 'text-slate-400'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full ${
                  drawerOpen ? 'bg-[#0F2942]/10 text-[#0F2942]' : ''
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </span>
              <span>Mais</span>
            </button>
          </div>
        </nav>
      )}

      {!isMapRoute && (
      <footer className={`border-t border-slate-200/80 bg-white mt-12 ${isAdminRoute ? '' : 'mb-16 lg:mb-0'}`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#0F2942]">
                SG Transparente — Observatório Cívico de São Gabriel (RS)
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 max-w-2xl">
                Dados públicos oficiais (Lei nº 12.527/2011) da Câmara Municipal de Vereadores de São
                Gabriel e TCE-RS.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] sm:text-xs text-slate-500">
              <a
                href="https://www.camarasg.rs.gov.br/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#0F2942] underline underline-offset-2"
              >
                camarasg.rs.gov.br
              </a>
              <span>•</span>
              <span>19ª Legislatura</span>
              <span>•</span>
              <Link to="/admin" className="hover:text-[#0F2942]">
                Administração
              </Link>
            </div>
          </div>
        </div>
      </footer>
      )}
    </div>
  )
}
