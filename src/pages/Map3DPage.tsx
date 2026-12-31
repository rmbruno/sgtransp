import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

maplibregl.setWorkerUrl(maplibreWorkerUrl)
import {
  Box,
  Building2,
  Compass,
  ExternalLink,
  FileText,
  Layers,
  LocateFixed,
  MapPin,
  Megaphone,
  Palette,
  Satellite,
  Search,
  Sun,
  Sunset,
  ThumbsUp,
  Users,
  X,
  Globe,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { IllustratedMapViewer } from '../components/IllustratedMapViewer'
import {
  SG_CENTER,
  SG_LANDMARKS,
  getNeighborhoodCoords,
  jitterCoordsById,
  normalizeGeoKey,
  type SgLandmark,
} from '../lib/sgGeo'
import { createSgLandmarks3DLayer, type SgLandmarks3DController } from '../lib/sgLandmarks3D'
import { formatDateBR } from '../lib/format'
import type { CivicReport } from '../types/database'

interface MapProposition {
  id: string
  proposition_type: string
  category: string
  number: string
  year: number
  presentation_date: string | null
  summary: string
  neighborhood: string
  author_name: string
  status: string
}

interface NeighborhoodCluster {
  name: string
  key: string
  coords: [number, number]
  propositions: MapProposition[]
  reports: CivicReport[]
  topAuthors: { name: string; count: number }[]
}

type LayerMode = 'todos' | 'voz' | 'camara' | 'marcos'
type VisualTheme = 'diorama' | 'sunset' | 'satellite'
type MapViewMode = 'ilustrado' | 'completo'

type SelectedItem =
  | { kind: 'neighborhood'; data: NeighborhoodCluster }
  | { kind: 'report'; data: CivicReport }
  | { kind: 'landmark'; data: SgLandmark }
  | null

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

const REPORT_STATUS_STYLE: Record<string, { label: string; bg: string; badge: string }> = {
  recebido: { label: 'Recebido', bg: '#e11d48', badge: 'bg-rose-100 text-rose-800' },
  publicado: { label: 'Aberto', bg: '#e11d48', badge: 'bg-rose-100 text-rose-800' },
  encaminhado: { label: 'Encaminhado', bg: '#d97706', badge: 'bg-amber-100 text-amber-800' },
  em_execucao: { label: 'Em execução', bg: '#2563eb', badge: 'bg-blue-100 text-blue-800' },
  resolvido: { label: 'Resolvido', bg: '#059669', badge: 'bg-emerald-100 text-emerald-800' },
  arquivado: { label: 'Arquivado', bg: '#64748b', badge: 'bg-slate-100 text-slate-700' },
}

export function Map3DPage() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const landmarks3DRef = useRef<SgLandmarks3DController | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])

  const [propositions, setPropositions] = useState<MapProposition[]>([])
  const [reports, setReports] = useState<CivicReport[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<MapViewMode>('ilustrado')
  const [layer, setLayer] = useState<LayerMode>('todos')
  const [yearFilter, setYearFilter] = useState<'TODOS' | '2026' | '2025' | '2024' | '2021-2023'>('TODOS')
  const [is3D, setIs3D] = useState(true)
  const [theme, setTheme] = useState<VisualTheme>('diorama')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<SelectedItem>(null)
  const [locating, setLocating] = useState(false)

  // 1. Load live propositions with neighborhood + approved Voz da Rua reports
  useEffect(() => {
    Promise.all([
      supabase
        .from('propositions')
        .select('id, proposition_type, category, number, year, presentation_date, summary, neighborhood, author_name, status')
        .not('neighborhood', 'is', null)
        .neq('neighborhood', '')
        .order('presentation_date', { ascending: false })
        .limit(1000),
      supabase
        .from('civic_reports')
        .select('*')
        .eq('is_approved', true)
        .neq('status', 'arquivado')
        .order('created_at', { ascending: false })
        .limit(500),
    ]).then(([pRes, rRes]) => {
      setPropositions((pRes.data as MapProposition[]) || [])
      setReports((rRes.data as CivicReport[]) || [])
      setLoadingData(false)
    })
  }, [])

  // Filter propositions by selected year
  const filteredPropositions = useMemo(() => {
    return propositions.filter((p) => {
      if (yearFilter === 'TODOS') return true
      if (yearFilter === '2021-2023') return p.year >= 2021 && p.year <= 2023
      return p.year === Number(yearFilter)
    })
  }, [propositions, yearFilter])

  // Build neighborhood clusters combining Câmara propositions + Voz da Rua reports
  const neighborhoodClusters = useMemo<NeighborhoodCluster[]>(() => {
    const map = new Map<string, NeighborhoodCluster>()

    const ensure = (rawName: string) => {
      const clean = rawName.trim()
      const key = normalizeGeoKey(clean)
      let item = map.get(key)
      if (!item) {
        item = {
          name: clean,
          key,
          coords: getNeighborhoodCoords(clean),
          propositions: [],
          reports: [],
          topAuthors: [],
        }
        map.set(key, item)
      }
      return item
    }

    for (const p of filteredPropositions) {
      if (!p.neighborhood) continue
      ensure(p.neighborhood).propositions.push(p)
    }

    for (const r of reports) {
      if (!r.neighborhood) continue
      ensure(r.neighborhood).reports.push(r)
    }

    const q = normalizeGeoKey(search)
    const list: NeighborhoodCluster[] = []
    for (const c of map.values()) {
      if (q && !c.key.includes(q)) continue
      const counts = new Map<string, number>()
      for (const p of c.propositions) {
        const a = p.author_name || 'Câmara'
        counts.set(a, (counts.get(a) || 0) + 1)
      }
      c.topAuthors = [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)
      list.push(c)
    }
    return list.sort((a, b) => b.propositions.length + b.reports.length - (a.propositions.length + a.reports.length))
  }, [filteredPropositions, reports, search])

  const filteredReports = useMemo(() => {
    const q = normalizeGeoKey(search)
    if (!q) return reports
    return reports.filter(
      (r) =>
        normalizeGeoKey(r.neighborhood).includes(q) ||
        normalizeGeoKey(r.address_reference).includes(q) ||
        normalizeGeoKey(r.category).includes(q)
    )
  }, [reports, search])

  // 2. Initialize MapLibre GL 3D Map (somente quando o usuário abre o modo "Cidade Inteira")
  useEffect(() => {
    if (viewMode !== 'completo') return
    if (!mapContainerRef.current || mapRef.current) return

    let map: maplibregl.Map
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: MAP_STYLE_URL,
        center: SG_CENTER,
        zoom: 15.1,
        pitch: 58,
        bearing: -18,
        maxPitch: 75,
        attributionControl: false,
      })
    } catch {
      setMapError('Seu navegador não suporta WebGL para renderização 3D.')
      return
    }

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')

    map.on('load', () => {
      // 1. Real 3D Terrain DEM (usado no modo Satélite 3D; no Diorama mantemos chão plano para alinhamento perfeito)
      if (!map.getSource('sg-terrain-dem')) {
        map.addSource('sg-terrain-dem', {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 15,
        })
      }

      // 2. Real Satellite Imagery Layer (Esri World Imagery — free, toggleable)
      if (!map.getSource('sg-satellite')) {
        map.addSource('sg-satellite', {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Imagery © Esri',
        })
      }
      const beforeLayerId = map.getLayer('building-3d') ? 'building-3d' : undefined
      if (!map.getLayer('sg-satellite-layer')) {
        map.addLayer(
          {
            id: 'sg-satellite-layer',
            type: 'raster',
            source: 'sg-satellite',
            layout: { visibility: 'none' },
            paint: { 'raster-opacity': 0.92 },
          },
          beforeLayerId
        )
      }

      // 3. Directional sunlight + atmospheric horizon sky
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#fff7ed',
          intensity: 0.45,
          position: [1.3, 210, 35],
        })
        map.setSky({
          'sky-color': '#bae6fd',
          'horizon-color': '#f8fafc',
          'fog-color': '#e2e8f0',
          'sky-horizon-blend': 0.5,
          'horizon-fog-blend': 0.6,
          'fog-ground-blend': 0.5,
        })
      } catch {
        // Ignore if WebGL context does not support sky/light
      }

      // 4. Oculta building-3d genérico no Diorama (evita 100% de sobreposição no Centro)
      if (map.getLayer('building-3d')) {
        map.setLayerZoomRange('building-3d', 13, 22)
        map.setLayoutProperty('building-3d', 'visibility', 'none')
      }

      // 5. Camada Three.js: 4 Marcos Artesanais + todos os 5 setores urbanos de São Gabriel (carregamento progressivo!)
      if (!map.getLayer('sg-landmarks-threejs')) {
        const ctrl = createSgLandmarks3DLayer()
        landmarks3DRef.current = ctrl
        map.addLayer(ctrl.layer)
        // Carrega Centro primeiro (imediato) e em seguida os demais bairros em paralelo sem travar a UI
        ctrl.loadNeighborhoodPack('/geo/centro-polygons.json').then(() => {
          void Promise.all([
            ctrl.loadNeighborhoodPack('/geo/leste-polygons.json'),
            ctrl.loadNeighborhoodPack('/geo/oeste-polygons.json'),
            ctrl.loadNeighborhoodPack('/geo/norte-polygons.json'),
            ctrl.loadNeighborhoodPack('/geo/sul-polygons.json'),
          ])
        })
      }
      setMapReady(true)
    })

    map.on('error', () => {
      // Keep UI resilient even if an occasional tile times out
    })

    mapRef.current = map
    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      landmarks3DRef.current = null
      setMapReady(false)
    }
  }, [viewMode])

  // 3. Toggle 3D / 2D camera pitch smoothly
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (map.getSource('sg-terrain-dem')) {
      map.setTerrain(is3D && theme === 'satellite' ? { source: 'sg-terrain-dem', exaggeration: 1.4 } : null)
    }
    landmarks3DRef.current?.setVisible(is3D)
    map.easeTo({
      pitch: is3D ? 58 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    })
  }, [is3D, theme, mapReady])

  // 3b. Apply Diorama (TinyRJ-inspired) / Golden Hour Sunset / Satellite 3D visual theme
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    const safePaint = (layerId: string, prop: 'background-color' | 'fill-color' | 'line-color', val: string) => {
      if (map.getLayer(layerId)) {
        try {
          map.setPaintProperty(layerId, prop, val)
        } catch {
          // Ignore unsupported paint property
        }
      }
    }

    const safeVis = (layerId: string, vis: 'visible' | 'none') => {
      if (map.getLayer(layerId)) {
        try {
          map.setLayoutProperty(layerId, 'visibility', vis)
        } catch {
          // Ignore
        }
      }
    }

    const isSat = theme === 'satellite'
    const isSun = theme === 'sunset'

    safeVis('sg-satellite-layer', isSat ? 'visible' : 'none')
    // No modo Diorama/Pôr do Sol: ocultamos 100% do building-3d genérico (zero sobreposição!) e POIs ruidosos
    safeVis('building-3d', isSat ? 'visible' : 'none')
    for (const poiId of ['poi_r1', 'poi_r7', 'poi_r20', 'poi_transit']) {
      safeVis(poiId, isSat ? 'visible' : 'none')
    }

    // Paleta TinyRJ: solo claro, praças verde vibrante, asfalto cinza-chumbo e calçadas claras
    safePaint('background', 'background-color', isSun ? '#ebe0d2' : '#eae7e1')
    safePaint('landuse_residential', 'fill-color', isSun ? '#e4d6c5' : '#e3dfd7')
    safePaint('park', 'fill-color', isSun ? '#65a30d' : '#4ade80')
    safePaint('landcover_grass', 'fill-color', isSun ? '#84cc16' : '#4ade80')
    safePaint('landuse_pitch', 'fill-color', isSun ? '#4d7c0f' : '#22c55e')
    safePaint('landcover_wood', 'fill-color', isSun ? '#3f6212' : '#16a34a')
    safePaint('landuse_school', 'fill-color', isSun ? '#fde68a' : '#fef3c7')
    safePaint('landuse_hospital', 'fill-color', isSun ? '#fecdd3' : '#ffe4e6')
    safePaint('water', 'fill-color', isSun ? '#0284c7' : '#38bdf8')

    // Ruas em asfalto escuro estilo TinyRJ + calçadas claras
    safePaint('road_trunk_primary', 'line-color', '#475569')
    safePaint('road_secondary_tertiary', 'line-color', '#525c6a')
    safePaint('road_minor', 'line-color', '#64748b')
    safePaint('road_link', 'line-color', '#525c6a')
    safePaint('road_service_track', 'line-color', '#94a3b8')
    safePaint('road_trunk_primary_casing', 'line-color', '#f8fafc')
    safePaint('road_secondary_tertiary_casing', 'line-color', '#f1f5f9')
    safePaint('road_minor_casing', 'line-color', '#e2e8f0')

    if (map.getLayer('building-3d') && isSat) {
      map.setPaintProperty('building-3d', 'fill-extrusion-opacity', 0.42)
      map.setPaintProperty('building-3d', 'fill-extrusion-color', '#f8fafc')
    }

    // Directional Sun & Sky Atmosphere
    landmarks3DRef.current?.setTheme(theme)
    try {
      map.setLight(
        isSun
          ? { anchor: 'viewport', color: '#fed7aa', intensity: 0.72, position: [1.8, 255, 22] }
          : { anchor: 'viewport', color: '#fffbeb', intensity: 0.58, position: [1.5, 200, 38] }
      )
      map.setSky(
        isSun
          ? {
              'sky-color': '#7dd3fc',
              'horizon-color': '#fdba74',
              'fog-color': '#fed7aa',
              'sky-horizon-blend': 0.55,
              'horizon-fog-blend': 0.65,
              'fog-ground-blend': 0.5,
            }
          : {
              'sky-color': '#93c5fd',
              'horizon-color': '#fef9c3',
              'fog-color': '#f6f1e7',
              'sky-horizon-blend': 0.5,
              'horizon-fog-blend': 0.6,
              'fog-ground-blend': 0.45,
            }
      )
    } catch {
      // Ignore if unsupported
    }
  }, [theme, mapReady])

  // 4. Sync interactive markers / balloons on the 3D map
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    // Clear old markers
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    const addMarker = (el: HTMLElement, coords: [number, number], onClick: () => void) => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation()
        onClick()
        map.flyTo({
          center: coords,
          zoom: Math.max(map.getZoom(), 15.2),
          pitch: is3D ? 58 : 0,
          duration: 650,
        })
      })
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(coords)
        .addTo(map)
      markersRef.current.push(marker)
    }

    // Layer A: Marcos Públicos (Câmara & Prefeitura)
    if (layer === 'todos' || layer === 'marcos') {
      for (const lm of SG_LANDMARKS) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className =
          'group flex flex-col items-center cursor-pointer focus:outline-none transition-transform hover:scale-105'
        const bg =
          lm.accent === 'emerald'
            ? 'bg-emerald-700'
            : lm.accent === 'amber'
              ? 'bg-amber-600'
              : 'bg-[#0F2942]'
        el.innerHTML = `
          <span class="inline-flex items-center gap-1 rounded-full ${bg} text-white px-2.5 py-1 text-[10px] font-extrabold shadow-lg border border-white/80 whitespace-nowrap">
            <span>🏛️</span>
            <span>${lm.shortName}</span>
          </span>
          <span class="h-2 w-0.5 ${bg}"></span>
          <span class="h-2 w-2 rounded-full ${bg} ring-2 ring-white shadow"></span>
        `
        addMarker(el, lm.coords, () => setSelected({ kind: 'landmark', data: lm }))
      }
    }

    // Layer B: Câmara por Bairro (Balões com contador de Pedidos/Projetos)
    if (layer === 'todos' || layer === 'camara') {
      for (const cluster of neighborhoodClusters) {
        if (cluster.propositions.length === 0) continue
        const el = document.createElement('button')
        el.type = 'button'
        el.className =
          'group flex flex-col items-center cursor-pointer focus:outline-none transition-transform hover:scale-110'
        const isHot = cluster.propositions.length >= 15
        el.innerHTML = `
          <span class="inline-flex items-center gap-1.5 rounded-full ${
            isHot ? 'bg-sky-700 text-white' : 'bg-white/95 text-[#0F2942]'
          } px-2.5 py-1 text-[11px] font-extrabold shadow-md border ${
            isHot ? 'border-sky-300' : 'border-slate-300'
          } whitespace-nowrap">
            <span>${cluster.name}</span>
            <span class="rounded-full ${
              isHot ? 'bg-white text-sky-800' : 'bg-[#0F2942] text-white'
            } px-1.5 py-0.5 text-[10px] leading-none">${cluster.propositions.length}</span>
          </span>
          <span class="h-2 w-0.5 ${isHot ? 'bg-sky-700' : 'bg-[#0F2942]'}"></span>
          <span class="h-2 w-2 rounded-full ${isHot ? 'bg-sky-600' : 'bg-[#0F2942]'} ring-2 ring-white shadow"></span>
        `
        addMarker(el, cluster.coords, () => setSelected({ kind: 'neighborhood', data: cluster }))
      }
    }

    // Layer C: Voz da Rua (Balões de Problemas Cidadãos)
    if (layer === 'todos' || layer === 'voz') {
      for (const rep of filteredReports) {
        const coords: [number, number] =
          rep.latitude != null && rep.longitude != null
            ? [rep.longitude, rep.latitude]
            : jitterCoordsById(getNeighborhoodCoords(rep.neighborhood), rep.id)
        const st = REPORT_STATUS_STYLE[rep.status] || REPORT_STATUS_STYLE.publicado

        const el = document.createElement('button')
        el.type = 'button'
        el.className =
          'group flex flex-col items-center cursor-pointer focus:outline-none transition-transform hover:scale-110'
        el.innerHTML = `
          <span class="inline-flex items-center gap-1 rounded-full text-white px-2 py-1 text-[10px] font-extrabold shadow-lg border-2 border-white whitespace-nowrap" style="background:${st.bg}">
            <span>📍</span>
            <span>${rep.category}</span>
          </span>
          <span class="h-2.5 w-0.5" style="background:${st.bg}"></span>
          <span class="h-2.5 w-2.5 rounded-full ring-2 ring-white shadow" style="background:${st.bg}"></span>
        `
        addMarker(el, coords, () => setSelected({ kind: 'report', data: rep }))
      }
    }
  }, [mapReady, layer, neighborhoodClusters, filteredReports, is3D])

  function handleResetView() {
    setSelected(null)
    mapRef.current?.flyTo({
      center: SG_CENTER,
      zoom: 14.3,
      pitch: is3D ? 54 : 0,
      bearing: is3D ? -16 : 0,
      duration: 700,
    })
  }

  function handleLocateUser() {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        mapRef.current?.flyTo({
          center: [pos.coords.longitude, pos.coords.latitude],
          zoom: 16.2,
          pitch: is3D ? 58 : 0,
          duration: 800,
        })
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const centroCluster = useMemo(
    () => neighborhoodClusters.find((c) => c.key === 'centro') || null,
    [neighborhoodClusters]
  )

  return (
    <div className="relative w-full h-[calc(100dvh-7.5rem)] lg:h-[calc(100dvh-4rem)] overflow-hidden bg-slate-200">
      {/* Modo Principal: Mapa Ilustrado Fiel do Centro (Estilo TinyRJ) */}
      {viewMode === 'ilustrado' ? (
        <IllustratedMapViewer
          imageSrc="/maps/centro-tiny.jpg"
          centroCount={centroCluster?.propositions.length || 0}
          reports={filteredReports}
          layer={layer}
          onSelectCentro={() => {
            if (centroCluster) setSelected({ kind: 'neighborhood', data: centroCluster })
          }}
          onSelectLandmark={(lm) => setSelected({ kind: 'landmark', data: lm })}
          onSelectReport={(rep) => setSelected({ kind: 'report', data: rep })}
        />
      ) : (
        /* Modo Secundário: Mapa Interativo Cidade Inteira (24 Bairros) */
        <div ref={mapContainerRef} className="w-full h-full" />
      )}

      {viewMode === 'completo' && mapError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
          <div className="max-w-sm rounded-2xl bg-white p-6 shadow-sm border border-slate-200 space-y-2">
            <p className="text-sm font-extrabold text-slate-900">Mapa 3D indisponível neste dispositivo</p>
            <p className="text-xs text-slate-600">{mapError}</p>
            <Link
              to="/bairros"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white"
            >
              Ver lista de Bairros
            </Link>
          </div>
        </div>
      )}

      {/* Top Floating Controls — Mobile-First Minimalist */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Search + Title pill */}
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-sm px-3 py-2 w-full sm:w-auto sm:min-w-[290px]">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar bairro ou problema em São Gabriel..."
              className="w-full bg-transparent text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Quick CTA to Voz da Rua */}
          <Link
            to="/voz-da-rua"
            className="pointer-events-auto hidden sm:inline-flex items-center gap-1.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-extrabold shadow-sm transition-colors"
          >
            <Megaphone className="h-3.5 w-3.5" />
            Relatar Problema na Rua
          </Link>
        </div>

        {/* Mode Switcher (Ilustrado TinyRJ vs Cidade Inteira) + Layer & Year Filter Pills */}
        <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <div className="inline-flex items-center rounded-full bg-white/95 p-0.5 border border-slate-200/90 shadow-xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('ilustrado')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                viewMode === 'ilustrado'
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="h-3 w-3" />
              Centro Ilustrado
            </button>
            <button
              type="button"
              onClick={() => setViewMode('completo')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                viewMode === 'completo'
                  ? 'bg-[#0F2942] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="h-3 w-3" />
              24 Bairros
            </button>
          </div>

          {(
            [
              { id: 'todos', label: 'Tudo', icon: Layers },
              { id: 'camara', label: `Câmara (${filteredPropositions.length})`, icon: FileText },
              { id: 'voz', label: `Voz da Rua (${filteredReports.length})`, icon: Megaphone },
              { id: 'marcos', label: 'Marcos', icon: Building2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setLayer(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold shadow-xs border shrink-0 transition-colors ${
                layer === id
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-white/95 text-slate-700 border-slate-200/90 hover:bg-white'
              }`}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          ))}

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value as typeof yearFilter)}
            aria-label="Filtrar ano das proposições"
            className="rounded-full bg-white/95 border border-slate-200/90 px-3 py-1.5 text-[11px] font-extrabold text-slate-700 shadow-xs shrink-0 focus:outline-none"
          >
            <option value="TODOS">2021–2026</option>
            <option value="2026">2026</option>
            <option value="2025">2025</option>
            <option value="2024">2024</option>
            <option value="2021-2023">2021–2023</option>
          </select>
        </div>
      </div>

      {/* Floating Right Action Stack (only in 24 Bairros MapLibre mode) */}
      {viewMode === 'completo' && (
      <div className="absolute right-3 bottom-24 sm:bottom-28 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={() =>
            setTheme((t) => (t === 'diorama' ? 'sunset' : t === 'sunset' ? 'satellite' : 'diorama'))
          }
          className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-md text-xs font-extrabold transition-colors ${
            theme === 'satellite'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : theme === 'sunset'
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white text-amber-600 border-slate-200 hover:bg-amber-50'
          }`}
          title={
            theme === 'diorama'
              ? 'Estilo: Diorama Dia (clique para Pôr do Sol)'
              : theme === 'sunset'
                ? 'Estilo: Pôr do Sol (clique para Satélite 3D)'
                : 'Estilo: Satélite 3D (clique para Diorama Dia)'
          }
        >
          {theme === 'diorama' ? (
            <Sun className="h-4 w-4" />
          ) : theme === 'sunset' ? (
            <Sunset className="h-4 w-4" />
          ) : (
            <Satellite className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-md text-xs font-extrabold transition-colors ${
            is3D
              ? 'bg-[#0F2942] text-white border-[#0F2942]'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
          title={is3D ? 'Alternar para 2D' : 'Alternar para 3D'}
        >
          <Box className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-700 border border-slate-200 shadow-md hover:bg-slate-50"
          title="Centralizar São Gabriel"
        >
          <Compass className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleLocateUser}
          disabled={locating}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-700 border border-slate-200 shadow-md hover:bg-slate-50 disabled:opacity-50"
          title="Ir para minha localização"
        >
          <LocateFixed className={`h-4 w-4 ${locating ? 'animate-pulse text-emerald-600' : ''}`} />
        </button>
      </div>
      )}

      {/* Minimalist Bottom Legend / Mobile CTA when nothing selected */}
      {!selected && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-16 z-20 flex flex-wrap items-center gap-2">
          <div className="pointer-events-auto rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-sm px-3 py-2 text-[11px] text-slate-600 flex items-center gap-3">
            {loadingData ? (
              <span>Carregando dados de São Gabriel...</span>
            ) : (
              <>
                <span className="font-bold text-[#0F2942]">
                  {neighborhoodClusters.length} bairros
                </span>
                <span className="hidden sm:inline text-slate-300">|</span>
                <span className="hidden sm:inline">
                  Toque em qualquer balão para ver pedidos e relatos
                </span>
              </>
            )}
          </div>
          <Link
            to="/voz-da-rua"
            className="pointer-events-auto sm:hidden inline-flex items-center gap-1.5 rounded-2xl bg-rose-600 text-white px-3 py-2 text-[11px] font-extrabold shadow-md"
          >
            <Megaphone className="h-3.5 w-3.5" />
            Relatar
          </Link>
        </div>
      )}

      {/* Interactive Detail Drawer (Bottom Sheet on Mobile, Side Panel on Desktop) */}
      {selected && (
        <aside className="absolute bottom-0 left-0 right-0 sm:bottom-4 sm:left-4 sm:right-auto sm:w-[390px] max-h-[62%] sm:max-h-[76%] z-30 rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-100 bg-slate-50/70">
            <div className="min-w-0">
              {selected.kind === 'neighborhood' && (
                <>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-700">
                    Bairro / Região • São Gabriel
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 truncate">
                    {selected.data.name}
                  </h2>
                </>
              )}
              {selected.kind === 'report' && (
                <>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">
                    Voz da Rua • Protocolo {selected.data.protocol}
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 truncate">
                    {selected.data.category} — {selected.data.neighborhood}
                  </h2>
                </>
              )}
              {selected.kind === 'landmark' && (
                <>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Marco Público Municipal
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {selected.data.name}
                  </h2>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 shrink-0"
              aria-label="Fechar detalhes"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 overflow-y-auto space-y-4 text-xs">
            {/* Neighborhood Details */}
            {selected.kind === 'neighborhood' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-sky-50 border border-sky-200/80 p-2.5">
                    <p className="text-[10px] font-bold text-sky-700 uppercase">Pedidos / Projetos</p>
                    <p className="text-xl font-extrabold text-sky-950">
                      {selected.data.propositions.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-2.5">
                    <p className="text-[10px] font-bold text-rose-700 uppercase">Voz da Rua</p>
                    <p className="text-xl font-extrabold text-rose-950">
                      {selected.data.reports.length}
                    </p>
                  </div>
                </div>

                {selected.data.topAuthors.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#0F2942]" />
                      Vereadores mais atuantes neste bairro
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.data.topAuthors.map((a) => (
                        <span
                          key={a.name}
                          className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-800"
                        >
                          {a.name} ({a.count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-sky-700" />
                    Últimos pedidos e proposições ({selected.data.propositions.length})
                  </p>
                  <div className="space-y-2">
                    {selected.data.propositions.slice(0, 8).map((p) => (
                      <Link
                        key={p.id}
                        to={`/proposicoes/${p.id}`}
                        className="block rounded-xl border border-slate-200/80 bg-slate-50/70 hover:border-[#0F2942]/40 p-2.5 space-y-1 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-[#0F2942]">
                            {p.proposition_type} {p.number}/{p.year}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {formatDateBR(p.presentation_date)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{p.summary}</p>
                        <p className="text-[10px] font-bold text-slate-500">Autor: {p.author_name}</p>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Link
                    to={`/voz-da-rua?bairro=${encodeURIComponent(selected.data.name)}&novo=1`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-700"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    Relatar problema aqui
                  </Link>
                  <Link
                    to="/bairros"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Raio-X
                  </Link>
                </div>
              </>
            )}

            {/* Voz da Rua Report Details */}
            {selected.kind === 'report' && (
              <>
                {selected.data.photo_urls?.[0] && (
                  <img
                    src={selected.data.photo_urls[0]}
                    alt={selected.data.category}
                    className="w-full h-36 object-cover rounded-xl border border-slate-200"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      (REPORT_STATUS_STYLE[selected.data.status] || REPORT_STATUS_STYLE.publicado).badge
                    }`}
                  >
                    {(REPORT_STATUS_STYLE[selected.data.status] || REPORT_STATUS_STYLE.publicado).label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                    <ThumbsUp className="h-3 w-3 text-emerald-600" />
                    {selected.data.confirmations_count} confirmações
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-800">{selected.data.address_reference}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{selected.data.description}</p>
                <Link
                  to={`/voz-da-rua?protocolo=${encodeURIComponent(selected.data.protocol)}`}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2.5 text-xs font-extrabold text-white hover:bg-[#1a3a5c]"
                >
                  Abrir protocolo completo
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </>
            )}

            {/* Landmark Details */}
            {selected.kind === 'landmark' && (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">{selected.data.subtitle}</p>
                <Link
                  to={selected.data.to}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2.5 text-xs font-extrabold text-white hover:bg-[#1a3a5c]"
                >
                  {selected.data.cta}
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  )
}
