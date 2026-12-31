import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { Box, Compass, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react'
import type { CivicReport } from '../types/database'
import { SG_LANDMARKS, type SgLandmark } from '../lib/sgGeo'

// Limites geográficos EXATOS do mosaico real z=17 (Esri World Imagery) usado como base 1:1 da ilustração
export const CENTRO_ILLUSTRATED_BOUNDS = {
  west: -54.32464599609375,
  north: -30.33732439417901,
  east: -54.3109130859375,
  south: -30.34443558636845,
}

export function lngLatToIllustratedPct(lng: number, lat: number): { x: number; y: number } | null {
  const { west, east, north, south } = CENTRO_ILLUSTRATED_BOUNDS
  const x = ((lng - west) / (east - west)) * 100
  const y = ((north - lat) / (north - south)) * 100
  if (x < -2 || x > 102 || y < -2 || y > 102) return null
  return { x, y }
}

interface IllustratedMapViewerProps {
  imageSrc: string
  centroCount: number
  reports: CivicReport[]
  layer: 'todos' | 'voz' | 'camara' | 'marcos'
  onSelectCentro: () => void
  onSelectLandmark: (lm: SgLandmark) => void
  onSelectReport: (rep: CivicReport) => void
}

// Posições calibradas pixel a pixel na arte isométrica 45° do Centro de São Gabriel
const CALIBRATED_LANDMARK_PCT: Record<string, { x: number; y: number }> = {
  'camara-centenario': { x: 50.0, y: 47.5 },
  'igreja-matriz': { x: 39.5, y: 63.5 },
  'prefeitura-sg': { x: 30.8, y: 24.5 },
}
const REPORT_BG: Record<string, string> = {
  recebido: '#e11d48',
  publicado: '#e11d48',
  encaminhado: '#d97706',
  em_execucao: '#2563eb',
  resolvido: '#059669',
}

export function IllustratedMapViewer({
  imageSrc,
  centroCount,
  reports,
  layer,
  onSelectCentro,
  onSelectLandmark,
  onSelectReport,
}: IllustratedMapViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(1.25)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [tilt, setTilt] = useState(16) // Inclinação vertical 2.5D (0°..30°)
  const [yaw, setYaw] = useState(0) // Perspectiva lateral 2.5D (-20°..+20° — nunca vira de cabeça pra baixo!)
  const [dragMode, setDragMode] = useState<'none' | 'pan' | 'orbit'>('none')
  const dragStartRef = useRef<{
    x: number
    y: number
    ox: number
    oy: number
    tilt: number
    yaw: number
  } | null>(null)

  const clampScale = (s: number) => Math.min(3.6, Math.max(0.9, s))
  const clampTilt = (t: number) => Math.min(32, Math.max(0, t))
  const clampYaw = (y: number) => Math.min(22, Math.max(-22, y))

  const handleWheel = useCallback((e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? 1.13 : 0.88
    setScale((prev) => clampScale(prev * delta))
  }, [])

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    // Botão direito ou Shift+arraste = orbitar/inclinar câmera 2.5D; botão esquerdo/toque = arrastar mapa
    const isOrbit = e.button === 2 || e.shiftKey
    setDragMode(isOrbit ? 'orbit' : 'pan')
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
      tilt,
      yaw,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragMode === 'none' || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y

    if (dragMode === 'orbit') {
      // Movimento horizontal inclina a perspectiva lateral 2.5D (rotateY) sem nunca virar o mapa de cabeça pra baixo
      setYaw(clampYaw(dragStartRef.current.yaw + dx * 0.12))
      setTilt(clampTilt(dragStartRef.current.tilt - dy * 0.15))
    } else {
      setOffset({
        x: Math.max(-750, Math.min(750, dragStartRef.current.ox + dx)),
        y: Math.max(-520, Math.min(520, dragStartRef.current.oy + dy)),
      })
    }
  }

  const handlePointerUp = () => {
    setDragMode('none')
    dragStartRef.current = null
  }

  const handleReset = () => {
    setScale(1.25)
    setOffset({ x: 0, y: 0 })
    setTilt(16)
    setYaw(0)
  }

  const toggle25D = () => {
    if (tilt > 8) {
      setTilt(0)
      setYaw(0)
    } else {
      setTilt(22)
    }
  }

  // Filtra relatos que caem dentro da área ilustrada do Centro
  const centroReports = reports
    .map((r) => {
      if (r.latitude != null && r.longitude != null) {
        const pt = lngLatToIllustratedPct(r.longitude, r.latitude)
        if (pt) return { report: r, pt }
      }
      if (r.neighborhood.toLowerCase().includes('centro')) {
        let h = 0
        for (let i = 0; i < r.id.length; i++) h = (h * 31 + r.id.charCodeAt(i)) | 0
        const x = 35 + (Math.abs(h) % 38)
        const y = 28 + (Math.abs(h >> 4) % 44)
        return { report: r, pt: { x, y } }
      }
      return null
    })
    .filter(Boolean) as { report: CivicReport; pt: { x: number; y: number } }[]

  const invScale = 1 / Math.pow(scale, 0.65)
  // Mantém todos os balões "em pé" voltados para a câmera sobre a maquete 2.5D!
  const pinTransform = `translate(-50%, -100%) rotateY(${-yaw}deg) rotateX(${-tilt}deg) scale(${invScale})`

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
      style={{ perspective: '1150px' }}
      className={`relative w-full h-full overflow-hidden bg-gradient-to-b from-[#1e293b] via-[#2b3442] to-[#1e293b] select-none touch-none flex items-center justify-center ${
        dragMode !== 'none' ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* 2.5D Perspective & Rotatable Diorama Plane */}
      <div
        className={`relative will-change-transform ${
          dragMode === 'none' ? 'transition-transform duration-300 ease-out' : ''
        }`}
        style={{
          width: 'min(1280px, 185vw)',
          aspectRatio: '16 / 9.6',
          transformStyle: 'preserve-3d',
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0) rotateX(${tilt}deg) rotateY(${yaw}deg) scale(${scale})`,
        }}
      >
        {/* Sombra de base da maquete física */}
        <div
          className="absolute inset-0 rounded-2xl pointer-events-none"
          style={{
            boxShadow: '0 32px 60px rgba(0,0,0,0.55), 0 12px 0 0 #334155',
          }}
        />

        <img
          src={imageSrc}
          alt="Mapa Ilustrado 2.5D — Centro de São Gabriel (RS)"
          draggable={false}
          className="w-full h-full object-cover rounded-2xl pointer-events-none"
        />

        {/* Layer: Marcos Públicos Reais (calibrados exatamente sobre os prédios elevados!) */}
        {(layer === 'todos' || layer === 'marcos') &&
          SG_LANDMARKS.map((lm) => {
            const pt = CALIBRATED_LANDMARK_PCT[lm.id] || lngLatToIllustratedPct(lm.coords[0], lm.coords[1])
            if (!pt) return null
            const bg =
              lm.accent === 'emerald'
                ? 'bg-emerald-700'
                : lm.accent === 'amber'
                  ? 'bg-amber-600'
                  : 'bg-[#0F2942]'
            return (
              <button
                key={lm.id}
                type="button"
                onClick={() => onSelectLandmark(lm)}
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  transformOrigin: '50% 100%',
                  transform: pinTransform,
                }}
                className="absolute z-10 flex flex-col items-center group cursor-pointer focus:outline-none hover:z-20"
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-full ${bg} text-white px-2.5 py-1 text-[11px] font-extrabold shadow-lg border-2 border-white/90 whitespace-nowrap group-hover:scale-105 transition-transform`}
                >
                  <span>🏛️</span>
                  <span>{lm.shortName}</span>
                </span>
                <span className={`h-2.5 w-0.5 ${bg}`} />
                <span className={`h-2.5 w-2.5 rounded-full ${bg} ring-2 ring-white shadow`} />
              </button>
            )
          })}

        {/* Layer: Balão Câmara (Proposições do Centro) */}
        {(layer === 'todos' || layer === 'camara') && centroCount > 0 && (
          <button
            type="button"
            onClick={onSelectCentro}
            style={{
              left: '58.5%',
              top: '39.0%',
              transformOrigin: '50% 100%',
              transform: pinTransform,
            }}
            className="absolute z-10 flex flex-col items-center group cursor-pointer focus:outline-none hover:z-20"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-700 text-white px-2.5 py-1 text-[11px] font-extrabold shadow-lg border-2 border-white whitespace-nowrap group-hover:scale-105 transition-transform">
              <span>Centro • Pedidos</span>
              <span className="rounded-full bg-white text-sky-800 px-1.5 py-0.5 text-[10px] leading-none">
                {centroCount}
              </span>
            </span>
            <span className="h-2.5 w-0.5 bg-sky-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600 ring-2 ring-white shadow" />
          </button>
        )}

        {/* Layer: Voz da Rua no Centro */}
        {(layer === 'todos' || layer === 'voz') &&
          centroReports.map(({ report, pt }) => {
            const bg = REPORT_BG[report.status] || '#e11d48'
            return (
              <button
                key={report.id}
                type="button"
                onClick={() => onSelectReport(report)}
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  transformOrigin: '50% 100%',
                  transform: pinTransform,
                }}
                className="absolute z-10 flex flex-col items-center group cursor-pointer focus:outline-none hover:z-20"
              >
                <span
                  className="inline-flex items-center gap-1 rounded-full text-white px-2 py-1 text-[10px] font-extrabold shadow-lg border-2 border-white whitespace-nowrap group-hover:scale-105 transition-transform"
                  style={{ background: bg }}
                >
                  <span>📍</span>
                  <span>{report.category}</span>
                </span>
                <span className="h-2.5 w-0.5" style={{ background: bg }} />
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white shadow" style={{ background: bg }} />
              </button>
            )
          })}
      </div>

      {/* Floating 2.5D Orbit, Tilt, Zoom & Reset Controls */}
      <div className="absolute right-3 bottom-24 sm:bottom-8 z-20 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={toggle25D}
          className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-md text-xs font-extrabold transition-colors ${
            tilt > 10
              ? 'bg-[#0F2942] text-white border-[#0F2942]'
              : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
          }`}
          title={tilt > 10 ? 'Alternar para visão plana (2D)' : 'Ativar perspectiva 2.5D'}
        >
          <Box className="h-4 w-4" />
        </button>
        <div className="flex flex-col gap-1 rounded-xl bg-white/95 border border-slate-200 shadow-md p-1">
          <button
            type="button"
            onClick={() => setYaw((y) => clampYaw(y - 10))}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            title="Perspectiva lateral esquerda"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setYaw((y) => clampYaw(y + 10))}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            title="Perspectiva lateral direita"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setScale((s) => clampScale(s * 1.25))}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-700 border border-slate-200 shadow-md hover:bg-white"
          title="Aumentar zoom"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setScale((s) => clampScale(s * 0.8))}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-700 border border-slate-200 shadow-md hover:bg-white"
          title="Diminuir zoom"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-700 border border-slate-200 shadow-md hover:bg-white"
          title="Centralizar Centro"
        >
          <Compass className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
