import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { Layout } from './components/Layout'
import { LandingPage } from './pages/LandingPage'
import { DashboardPage } from './pages/DashboardPage'
import { CouncilorsPage } from './pages/CouncilorsPage'
import { CouncilorDetailPage } from './pages/CouncilorDetailPage'
import { PropositionsPage } from './pages/PropositionsPage'
import { PropositionDetailPage } from './pages/PropositionDetailPage'
import { DiariasPage } from './pages/DiariasPage'
import { PayrollPage } from './pages/PayrollPage'
import { StructurePage } from './pages/StructurePage'
import { PurchasesPage } from './pages/PurchasesPage'
import { SessionsPage } from './pages/SessionsPage'
import { ComparePage } from './pages/ComparePage'
import { CostPerCitizenPage } from './pages/CostPerCitizenPage'
import { VozDaRuaPage } from './pages/VozDaRuaPage'
import { NeighborhoodsPage } from './pages/NeighborhoodsPage'
import { Map3DPage } from './pages/Map3DPage'
import { AdminPage } from './pages/AdminPage'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/painel" element={<DashboardPage />} />
            <Route path="/vereadores" element={<CouncilorsPage />} />
            <Route path="/vereadores/:slug" element={<CouncilorDetailPage />} />
            <Route path="/proposicoes" element={<PropositionsPage />} />
            <Route path="/proposicoes/:id" element={<PropositionDetailPage />} />
            <Route path="/bairros" element={<NeighborhoodsPage />} />
            <Route path="/bairros/:slug" element={<NeighborhoodsPage />} />
            <Route path="/sessoes" element={<SessionsPage />} />
            <Route path="/diarias" element={<DiariasPage />} />
            <Route path="/compras" element={<PurchasesPage />} />
            <Route path="/folha" element={<PayrollPage />} />
            <Route path="/estrutura" element={<StructurePage />} />
            <Route path="/comparar" element={<ComparePage />} />
            <Route path="/quanto-custa" element={<CostPerCitizenPage />} />
            <Route path="/voz-da-rua" element={<VozDaRuaPage />} />
            <Route path="/mapa" element={<Map3DPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  )
}
