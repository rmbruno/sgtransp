import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import { SG_CENTER } from './sgGeo'

export interface SgLandmarks3DController {
  layer: maplibregl.CustomLayerInterface
  setTheme: (theme: 'diorama' | 'sunset' | 'satellite') => void
  setVisible: (visible: boolean) => void
  loadNeighborhoodPack: (url: string) => Promise<{ count: number; bbox: [number, number, number, number] } | null>
}

interface ExactBuildingPoly {
  p: [number, number][]
  h: number
  k: number // 0 = casa, 1 = comercial/sobrado, 2 = edifício alto
}

interface NeighborhoodPolyJson {
  neighborhood: string
  bbox: [number, number, number, number]
  count: number
  buildings: ExactBuildingPoly[]
}

function makeMat(color: number, roughness = 0.82, flatShading = true) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.04,
    flatShading,
  })
}

// ============================================================================
// Texturas procedurais desenhadas em <canvas> (0 KB de download, visual TinyRJ!)
// ============================================================================

function makeCanvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  draw(ctx, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Fachada desenhada para casas (reboco claro + janelas com moldura + rodapé + beiral) */
function createHouseFacadeTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    // Parede base branca (tingida por vertexColor de cada casa)
    ctx.fillStyle = '#f8f5ef'
    ctx.fillRect(0, 0, s, s)

    // Faixa sutil de rodapé / base
    ctx.fillStyle = '#dfd8cc'
    ctx.fillRect(0, s - 22, s, 22)

    // Linha de beiral no topo
    ctx.fillStyle = '#d6cfc2'
    ctx.fillRect(0, 0, s, 12)
    ctx.fillStyle = '#64748b'
    ctx.fillRect(0, 12, s, 3)

    // 2 fileiras x 3 colunas de janelas desenhadas com moldura nítida
    const cols = 3
    const rows = 2
    const cellW = s / cols
    const cellH = (s - 34) / rows
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + 18
        const wy = 22 + r * cellH + 16
        const ww = cellW - 36
        const wh = cellH - 36

        // Moldura externa
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8)
        // Vidro azul-petróleo escuro (contraste estilo TinyRJ)
        ctx.fillStyle = '#25394d'
        ctx.fillRect(wx, wy, ww, wh)
        // Reflexo suave diagonal no vidro
        ctx.fillStyle = '#3b5875'
        ctx.fillRect(wx + 3, wy + 3, ww * 0.42, wh * 0.42)
        // Divisória central da janela
        ctx.fillStyle = '#e2e8f0'
        ctx.fillRect(wx + ww / 2 - 1.5, wy, 3, wh)
        // Peitoril marcado
        ctx.fillStyle = '#94a3b8'
        ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 5)
      }
    }
  })
}

/** Telhado de telha terracota/cerâmica desenhado com fileiras horizontais */
function createTerracottaRoofTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#d96b38'
    ctx.fillRect(0, 0, s, s)

    // Fileiras de telhas
    const rows = 12
    const rowH = s / rows
    for (let i = 0; i < rows; i++) {
      const y = i * rowH
      ctx.fillStyle = i % 2 === 0 ? '#c85a28' : '#e07643'
      ctx.fillRect(0, y, s, rowH - 2)
      // Sombra fina entre fileiras
      ctx.fillStyle = '#8c3714'
      ctx.fillRect(0, y + rowH - 2, s, 2)
    }

    // Linhas verticais sutis das telhas
    ctx.strokeStyle = 'rgba(120, 42, 12, 0.28)'
    ctx.lineWidth = 2
    for (let x = 0; x < s; x += 24) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, s)
      ctx.stroke()
    }
  })
}

/** Fachada desenhada para prédios e comerciais (andares bem definidos + fileiras de janelas TinyRJ) */
function createBuildingFacadeTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#f4f6f8'
    ctx.fillRect(0, 0, s, s)

    const floors = 3
    const cols = 4
    const floorH = s / floors
    const colW = s / cols

    for (let f = 0; f < floors; f++) {
      const fy = f * floorH
      // Laje/friso divisório entre andares
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(0, fy, s, 6)
      ctx.fillStyle = '#94a3b8'
      ctx.fillRect(0, fy + 6, s, 2)

      for (let c = 0; c < cols; c++) {
        const wx = c * colW + 10
        const wy = fy + 16
        const ww = colW - 20
        const wh = floorH - 28

        // Moldura clara
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6)
        // Vidro escuro estilo arquitetura desenhada
        ctx.fillStyle = '#1e3a52'
        ctx.fillRect(wx, wy, ww, wh)
        // Reflexo azulado
        ctx.fillStyle = '#386385'
        ctx.fillRect(wx + 2, wy + 2, ww * 0.45, wh * 0.4)
        // Barra inferior
        ctx.fillStyle = '#64748b'
        ctx.fillRect(wx - 3, wy + wh + 2, ww + 6, 4)
      }
    }
  })
}

/** Laje / Cobertura arquitetônica para prédios comerciais e edifícios */
function createFlatRoofTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#d8dde3'
    ctx.fillRect(0, 0, s, s)

    // Borda de platibanda desenhada
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 10
    ctx.strokeRect(5, 5, s - 10, s - 10)

    // Linhas suaves de impermeabilização
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)'
    ctx.lineWidth = 2
    for (let i = 32; i < s; i += 32) {
      ctx.beginPath()
      ctx.moveTo(i, 10)
      ctx.lineTo(i, s - 10)
      ctx.stroke()
    }
  })
}

// ============================================================================
// Extrusão exata de polígonos em BufferGeometry mesclada (ZERO sobreposição!)
// ============================================================================

interface MeshBucket {
  pos: number[]
  norm: number[]
  uv: number[]
  col: number[]
}

function createBucket(): MeshBucket {
  return { pos: [], norm: [], uv: [], col: [] }
}

function pushVertex(
  b: MeshBucket,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  c: THREE.Color
) {
  b.pos.push(x, y, z)
  b.norm.push(nx, ny, nz)
  b.uv.push(u, v)
  b.col.push(c.r, c.g, c.b)
}

function bucketToMesh(b: MeshBucket, material: THREE.Material): THREE.Mesh | null {
  if (b.pos.length === 0) return null
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
  geo.computeBoundingSphere()
  return new THREE.Mesh(geo, material)
}

function extrudeExactPolygon(
  pts: [number, number][],
  height: number,
  wallBucket: MeshBucket,
  roofBucket: MeshBucket,
  wallColor: THREE.Color,
  roofColor: THREE.Color,
  uvMetersPerTile: number
) {
  if (pts.length < 3) return

  // Garante orientação consistente (CCW no plano XZ) para normais apontarem para fora
  let signedArea = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i]
    const [x2, z2] = pts[(i + 1) % pts.length]
    signedArea += x1 * z2 - x2 * z1
  }
  const ring = signedArea > 0 ? [...pts].reverse() : pts

  // 1) Paredes (cada aresta do polígono real)
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]
    const [x1, z1] = ring[(i + 1) % ring.length]
    const dx = x1 - x0
    const dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 0.25) continue

    // Normal horizontal apontando para fora
    const nx = -dz / len
    const nz = dx / len
    const uMax = len / uvMetersPerTile
    const vMax = height / uvMetersPerTile

    // Triângulo 1
    pushVertex(wallBucket, x0, 0, z0, nx, 0, nz, 0, 0, wallColor)
    pushVertex(wallBucket, x1, 0, z1, nx, 0, nz, uMax, 0, wallColor)
    pushVertex(wallBucket, x1, height, z1, nx, 0, nz, uMax, vMax, wallColor)

    // Triângulo 2
    pushVertex(wallBucket, x0, 0, z0, nx, 0, nz, 0, 0, wallColor)
    pushVertex(wallBucket, x1, height, z1, nx, 0, nz, uMax, vMax, wallColor)
    pushVertex(wallBucket, x0, height, z0, nx, 0, nz, 0, vMax, wallColor)
  }

  // 2) Cobertura / Telhado exato no topo (triangulação do polígono real)
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z))
  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  for (const [ia, ib, ic] of faces) {
    const [ax, az] = ring[ia]
    const [bx, bz] = ring[ib]
    const [cx, cz] = ring[ic]
    pushVertex(roofBucket, ax, height, az, 0, 1, 0, ax / 7, az / 7, roofColor)
    pushVertex(roofBucket, cx, height, cz, 0, 1, 0, cx / 7, cz / 7, roofColor)
    pushVertex(roofBucket, bx, height, bz, 0, 1, 0, bx / 7, bz / 7, roofColor)
  }
}

// ============================================================================
// 4 Marcos Artesanais do Centro de São Gabriel
// ============================================================================

function buildIgrejaMatriz(): THREE.Group {
  const g = new THREE.Group()
  const wallMat = makeMat(0xfef3c7)
  const trimMat = makeMat(0xfde68a)
  const roofMat = makeMat(0xc2410c)
  const goldMat = makeMat(0xf59e0b, 0.35)

  const nave = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 32), wallMat)
  nave.position.set(0, 6, 0)
  g.add(nave)

  const roofShape = new THREE.Shape()
  roofShape.moveTo(-11, 0)
  roofShape.lineTo(11, 0)
  roofShape.lineTo(0, 5.5)
  roofShape.closePath()
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 33, bevelEnabled: false })
  roofGeo.translate(0, 0, -16.5)
  const roof = new THREE.Mesh(roofGeo, roofMat)
  roof.position.set(0, 12, 0)
  g.add(roof)

  const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 25, 8), trimMat)
  tower.position.set(0, 12.5, 11)
  g.add(tower)

  const spire = new THREE.Mesh(new THREE.ConeGeometry(5.2, 9, 8), roofMat)
  spire.position.set(0, 29.5, 11)
  g.add(spire)

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 0.6), goldMat)
  crossV.position.set(0, 35.5, 11)
  g.add(crossV)
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.6), goldMat)
  crossH.position.set(0, 36.2, 11)
  g.add(crossH)

  return g
}

function buildCamaraCentenario(): THREE.Group {
  const g = new THREE.Group()
  const bodyMat = makeMat(0x0f2942)
  const marbleMat = makeMat(0xf8fafc)
  const roofMat = makeMat(0x1e3a5f)
  const goldMat = makeMat(0xf59e0b, 0.35)

  const body = new THREE.Mesh(new THREE.BoxGeometry(25, 13, 17), bodyMat)
  body.position.set(0, 6.5, 0)
  g.add(body)

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(26.4, 1.8, 18.4), marbleMat)
  cornice.position.set(0, 13.5, 0)
  g.add(cornice)

  const attic = new THREE.Mesh(new THREE.BoxGeometry(19, 3.2, 11), roofMat)
  attic.position.set(0, 15.8, 0)
  g.add(attic)

  for (const x of [-7.5, -2.5, 2.5, 7.5]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 12, 8), marbleMat)
    col.position.set(x, 6, 9.1)
    g.add(col)
  }

  const pedShape = new THREE.Shape()
  pedShape.moveTo(-9.5, 0)
  pedShape.lineTo(9.5, 0)
  pedShape.lineTo(0, 3.8)
  pedShape.closePath()
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 2.2, bevelEnabled: false })
  const ped = new THREE.Mesh(pedGeo, marbleMat)
  ped.position.set(0, 12.2, 7.8)
  g.add(ped)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7, 6), goldMat)
  pole.position.set(0, 20.5, 0)
  g.add(pole)
  const flag = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.1, 0.2), makeMat(0x10b981))
  flag.position.set(1.8, 22.8, 0)
  g.add(flag)

  return g
}

function buildPrefeitura(): THREE.Group {
  const g = new THREE.Group()
  const wallMat = makeMat(0xf1f5f9)
  const emeraldMat = makeMat(0x059669)
  const roofMat = makeMat(0x047857)

  const base = new THREE.Mesh(new THREE.BoxGeometry(31, 12, 20), wallMat)
  base.position.set(0, 6, 0)
  g.add(base)

  const center = new THREE.Mesh(new THREE.BoxGeometry(15, 16, 21.5), emeraldMat)
  center.position.set(0, 8, 0)
  g.add(center)

  const roof = new THREE.Mesh(new THREE.ConeGeometry(11.5, 5.5, 4), roofMat)
  roof.rotation.y = Math.PI / 4
  roof.position.set(0, 18.7, 0)
  g.add(roof)

  return g
}

function buildPracaTrees(withGazebo: boolean): THREE.Group {
  const g = new THREE.Group()
  const trunkMat = makeMat(0x78350f)
  const crownLight = makeMat(0x22c55e)
  const crownDark = makeMat(0x15803d)

  if (withGazebo) {
    const gazeboBaseMat = makeMat(0xfef3c7)
    const gazeboRoofMat = makeMat(0xb45309)
    const gBase = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5, 2.5, 8), gazeboBaseMat)
    gBase.position.set(0, 1.25, 0)
    g.add(gBase)

    const gRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 3.8, 8), gazeboRoofMat)
    gRoof.position.set(0, 6.2, 0)
    g.add(gRoof)
  }

  // Árvores low-poly no perímetro da praça (sem sobrepor o prédio da Câmara no centro!)
  const treeOffsets: [number, number, number][] = [
    [-26, -22, 1.15],
    [-12, -25, 1.2],
    [10, -24, 1.05],
    [25, -20, 1.15],
    [-28, -4, 1.1],
    [-26, 14, 1.0],
    [-18, 24, 1.2],
    [-4, 26, 1.05],
    [12, 24, 1.15],
    [26, 18, 1.05],
    [28, 2, 1.25],
    [22, -10, 0.95],
  ]

  treeOffsets.forEach(([x, z, s], idx) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * s, 0.7 * s, 3.4 * s, 6), trunkMat)
    trunk.position.set(x, 1.7 * s, z)
    g.add(trunk)

    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.1 * s, 0),
      idx % 2 === 0 ? crownLight : crownDark
    )
    crown.position.set(x, 5.2 * s, z)
    g.add(crown)
  })

  return g
}

// Paletas suaves (multiplicam a textura clara de fachada/telhado mantendo as janelas nítidas)
const HOUSE_WALL_TINTS = [0xffffff, 0xfff8eb, 0xfff1e6, 0xf2f7ff, 0xf0fdf4, 0xfefce8]
const HOUSE_ROOF_TINTS = [0xffffff, 0xf2d4c2, 0xe8b89a, 0xd8c8ba, 0xffe4d6]
const BLDG_WALL_TINTS = [0xffffff, 0xf1f5f9, 0xfffbeb, 0xeef2ff, 0xf8fafc]
const BLDG_ROOF_TINTS = [0xffffff, 0xe2e8f0, 0xf1f5f9]

export function createSgLandmarks3DLayer(): SgLandmarks3DController {
  let mapInstance: maplibregl.Map | null = null
  let renderer: THREE.WebGLRenderer | null = null
  let visible = true

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()

  const neighborhoodsGroup = new THREE.Group()
  scene.add(neighborhoodsGroup)

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.25)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35)
  sunLight.position.set(90, 150, 70)
  scene.add(sunLight)

  const originMercator = maplibregl.MercatorCoordinate.fromLngLat(SG_CENTER, 0)
  const meterScale = originMercator.meterInMercatorCoordinateUnits()

  function toLocalMeters(coords: [number, number]): [number, number] {
    const m = maplibregl.MercatorCoordinate.fromLngLat(coords, 0)
    return [(m.x - originMercator.x) / meterScale, (m.y - originMercator.y) / meterScale]
  }

  function placeAt(obj: THREE.Object3D, coords: [number, number], rotationY = 0) {
    const [dx, dy] = toLocalMeters(coords)
    obj.position.set(dx, 0, dy)
    obj.rotation.y = rotationY
    scene.add(obj)
  }

  // Coordenadas GPS oficiais exatas do OpenStreetMap (São Gabriel - RS)
  placeAt(buildCamaraCentenario(), [-54.316946, -30.340809], 0.42) // Praça Fernando Abbott (centro da praça!)
  placeAt(buildPracaTrees(false), [-54.316957, -30.340793], 0.42) // Árvores ao redor da Câmara na Praça Fernando Abbott
  placeAt(buildIgrejaMatriz(), [-54.317427, -30.341715], 0.42) // Igreja Matriz (em frente à praça!)
  placeAt(buildPrefeitura(), [-54.319133, -30.338968], 0.42) // Prefeitura de São Gabriel
  placeAt(buildPracaTrees(true), [-54.322288, -30.337317], 0.42) // Praça Tunuca Silveira (coreto + árvores!)

  const rotationX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)

  // Materiais compartilhados entre TODOS os setores/bairros (criados 1 única vez — economia de VRAM no celular!)
  let sharedMats: {
    houseWallMat: THREE.MeshStandardMaterial
    houseRoofMat: THREE.MeshStandardMaterial
    bldgWallMat: THREE.MeshStandardMaterial
    bldgRoofMat: THREE.MeshStandardMaterial
  } | null = null

  function getSharedMats() {
    if (!sharedMats) {
      sharedMats = {
        houseWallMat: new THREE.MeshStandardMaterial({
          map: createHouseFacadeTexture(),
          vertexColors: true,
          roughness: 0.85,
          metalness: 0.02,
        }),
        houseRoofMat: new THREE.MeshStandardMaterial({
          map: createTerracottaRoofTexture(),
          vertexColors: true,
          roughness: 0.88,
          metalness: 0.02,
        }),
        bldgWallMat: new THREE.MeshStandardMaterial({
          map: createBuildingFacadeTexture(),
          vertexColors: true,
          roughness: 0.78,
          metalness: 0.05,
        }),
        bldgRoofMat: new THREE.MeshStandardMaterial({
          map: createFlatRoofTexture(),
          vertexColors: true,
          roughness: 0.9,
          metalness: 0.02,
        }),
      }
    }
    return sharedMats
  }

  // Carrega os polígonos exatos de um setor/bairro e mescla em apenas 4 meshes!
  async function loadNeighborhoodPack(url: string) {
    try {
      const res = await fetch(url)
      if (!res.ok) return null
      const pack = (await res.json()) as NeighborhoodPolyJson
      const list = pack.buildings || []
      if (list.length === 0) return null

      const houseWalls = createBucket()
      const houseRoofs = createBucket()
      const bldgWalls = createBucket()
      const bldgRoofs = createBucket()

      const cWall = new THREE.Color()
      const cRoof = new THREE.Color()

      list.forEach((b, i) => {
        const localPts = b.p.map((pt) => toLocalMeters(pt))
        if (b.k === 0) {
          cWall.setHex(HOUSE_WALL_TINTS[(i * 7) % HOUSE_WALL_TINTS.length])
          cRoof.setHex(HOUSE_ROOF_TINTS[(i * 11) % HOUSE_ROOF_TINTS.length])
          extrudeExactPolygon(localPts, b.h, houseWalls, houseRoofs, cWall, cRoof, 6.2)
        } else {
          cWall.setHex(BLDG_WALL_TINTS[(i * 5) % BLDG_WALL_TINTS.length])
          cRoof.setHex(BLDG_ROOF_TINTS[(i * 3) % BLDG_ROOF_TINTS.length])
          extrudeExactPolygon(localPts, b.h, bldgWalls, bldgRoofs, cWall, cRoof, 8.0)
        }
      })

      const { houseWallMat, houseRoofMat, bldgWallMat, bldgRoofMat } = getSharedMats()

      const m1 = bucketToMesh(houseWalls, houseWallMat)
      const m2 = bucketToMesh(houseRoofs, houseRoofMat)
      const m3 = bucketToMesh(bldgWalls, bldgWallMat)
      const m4 = bucketToMesh(bldgRoofs, bldgRoofMat)
      if (m1) neighborhoodsGroup.add(m1)
      if (m2) neighborhoodsGroup.add(m2)
      if (m3) neighborhoodsGroup.add(m3)
      if (m4) neighborhoodsGroup.add(m4)

      mapInstance?.triggerRepaint()
      return { count: list.length, bbox: pack.bbox }
    } catch {
      return null
    }
  }

  const layer: maplibregl.CustomLayerInterface = {
    id: 'sg-landmarks-threejs',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      mapInstance = map
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      })
      renderer.autoClear = false
    },
    render(_gl, args) {
      if (!renderer || !visible || !mapInstance) return
      if (mapInstance.getZoom() < 13.0) return

      const matrixArr =
        (args as unknown as { defaultProjectionData?: { mainMatrix?: number[] } })
          ?.defaultProjectionData?.mainMatrix || (args as unknown as number[])
      if (!matrixArr) return

      const terrain = mapInstance.getTerrain()
      const groundElev = terrain ? (mapInstance.queryTerrainElevation(SG_CENTER) ?? 0) : 0
      const zOffset = groundElev * meterScale

      const translateScale = new THREE.Matrix4()
        .makeTranslation(originMercator.x, originMercator.y, originMercator.z + zOffset)
        .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))

      const m = new THREE.Matrix4().fromArray(matrixArr)
      const l = translateScale.multiply(rotationX)
      camera.projectionMatrix = m.multiply(l)

      renderer.resetState()
      renderer.render(scene, camera)
    },
    onRemove() {
      renderer?.dispose()
      renderer = null
      mapInstance = null
    },
  }

  return {
    layer,
    loadNeighborhoodPack,
    setTheme(theme) {
      neighborhoodsGroup.visible = theme !== 'satellite'
      if (theme === 'sunset') {
        sunLight.color.setHex(0xfdba74)
        sunLight.intensity = 1.85
        sunLight.position.set(120, 65, -40)
        hemiLight.color.setHex(0xfed7aa)
        hemiLight.intensity = 1.0
      } else {
        sunLight.color.setHex(0xfffbeb)
        sunLight.intensity = 1.35
        sunLight.position.set(90, 150, 70)
        hemiLight.color.setHex(0xffffff)
        hemiLight.intensity = 1.25
      }
      mapInstance?.triggerRepaint()
    },
    setVisible(v) {
      visible = v
      mapInstance?.triggerRepaint()
    },
  }
}
