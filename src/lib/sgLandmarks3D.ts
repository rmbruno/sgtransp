import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import { SG_CENTER } from './sgGeo'

export interface SgLandmarks3DController {
  layer: maplibregl.CustomLayerInterface
  setTheme: (theme: 'diorama' | 'sunset' | 'satellite') => void
  setVisible: (visible: boolean) => void
}

function makeMat(color: number, roughness = 0.85, flatShading = true) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.05,
    flatShading,
  })
}

/**
 * 1. Igreja Matriz Arcanjo São Gabriel (nave histórica + telhado terracota + torre sineira + cruz dourada)
 */
function buildIgrejaMatriz(): THREE.Group {
  const g = new THREE.Group()
  const wallMat = makeMat(0xfef3c7) // creme histórico
  const trimMat = makeMat(0xfde68a)
  const roofMat = makeMat(0xc2410c) // telhado terracota
  const goldMat = makeMat(0xf59e0b, 0.35)
  const plinthMat = makeMat(0xd6d3d1)

  // Base/fundação anti-flutuação no relevo
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(24, 6, 36), plinthMat)
  plinth.position.set(0, -3, 0)
  g.add(plinth)

  // Nave principal
  const nave = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 32), wallMat)
  nave.position.set(0, 6, 0)
  g.add(nave)

  // Telhado duas águas (prisma triangular)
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

  // Torre sineira central elevada
  const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 25, 8), trimMat)
  tower.position.set(0, 12.5, 11)
  g.add(tower)

  // Cúpula / Pináculo octogonal da torre
  const spire = new THREE.Mesh(new THREE.ConeGeometry(5.2, 9, 8), roofMat)
  spire.position.set(0, 29.5, 11)
  g.add(spire)

  // Cruz dourada no topo
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 0.6), goldMat)
  crossV.position.set(0, 35.5, 11)
  g.add(crossV)
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.6), goldMat)
  crossH.position.set(0, 36.2, 11)
  g.add(crossH)

  return g
}

/**
 * 2. Câmara Municipal — Edifício Centenário (palacete institucional azul-marinho & mármore + colunas + bandeira)
 */
function buildCamaraCentenario(): THREE.Group {
  const g = new THREE.Group()
  const bodyMat = makeMat(0x0f2942) // azul-marinho SG Transparente
  const marbleMat = makeMat(0xf8fafc)
  const roofMat = makeMat(0x1e3a5f)
  const goldMat = makeMat(0xf59e0b, 0.35)

  // Fundação
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(28, 6, 20), makeMat(0xcbd5e1))
  plinth.position.set(0, -3, 0)
  g.add(plinth)

  // Corpo principal neoclássico
  const body = new THREE.Mesh(new THREE.BoxGeometry(25, 13, 17), bodyMat)
  body.position.set(0, 6.5, 0)
  g.add(body)

  // Faixa/cornija de mármore no topo
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(26.4, 1.8, 18.4), marbleMat)
  cornice.position.set(0, 13.5, 0)
  g.add(cornice)

  // Cobertura superior recuada
  const attic = new THREE.Mesh(new THREE.BoxGeometry(19, 3.2, 11), roofMat)
  attic.position.set(0, 15.8, 0)
  g.add(attic)

  // 4 colunas clássicas na fachada frontal
  for (const x of [-7.5, -2.5, 2.5, 7.5]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 12, 8), marbleMat)
    col.position.set(x, 6, 9.1)
    g.add(col)
  }

  // Frontão triangular sobre o pórtico
  const pedShape = new THREE.Shape()
  pedShape.moveTo(-9.5, 0)
  pedShape.lineTo(9.5, 0)
  pedShape.lineTo(0, 3.8)
  pedShape.closePath()
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 2.2, bevelEnabled: false })
  const ped = new THREE.Mesh(pedGeo, marbleMat)
  ped.position.set(0, 12.2, 7.8)
  g.add(ped)

  // Mastro institucional dourado no topo
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7, 6), goldMat)
  pole.position.set(0, 20.5, 0)
  g.add(pole)
  const flag = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.1, 0.2), makeMat(0x10b981))
  flag.position.set(1.8, 22.8, 0)
  g.add(flag)

  return g
}

/**
 * 3. Prefeitura Municipal — Palácio Plácido de Castro (esmeralda + mármore creme + cobertura inclinada)
 */
function buildPrefeitura(): THREE.Group {
  const g = new THREE.Group()
  const wallMat = makeMat(0xf1f5f9)
  const emeraldMat = makeMat(0x059669)
  const roofMat = makeMat(0x047857)

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(34, 6, 24), makeMat(0xcbd5e1))
  plinth.position.set(0, -3, 0)
  g.add(plinth)

  // Base institucional
  const base = new THREE.Mesh(new THREE.BoxGeometry(31, 12, 20), wallMat)
  base.position.set(0, 6, 0)
  g.add(base)

  // Corpo central destacado em esmeralda
  const center = new THREE.Mesh(new THREE.BoxGeometry(15, 16, 21.5), emeraldMat)
  center.position.set(0, 8, 0)
  g.add(center)

  // Telhado piramidal estilizado no corpo central
  const roof = new THREE.Mesh(new THREE.ConeGeometry(11.5, 5.5, 4), roofMat)
  roof.rotation.y = Math.PI / 4
  roof.position.set(0, 18.7, 0)
  g.add(roof)

  return g
}

/**
 * 4. Praça Dr. Fernando Abbott — Coreto Octogonal + Árvores Low-Poly Estilizadas (estilo TinyRJ!)
 */
function buildPracaCentral(): THREE.Group {
  const g = new THREE.Group()
  const trunkMat = makeMat(0x78350f)
  const crownLight = makeMat(0x22c55e)
  const crownDark = makeMat(0x15803d)
  const gazeboBaseMat = makeMat(0xfef3c7)
  const gazeboRoofMat = makeMat(0xb45309)

  // Coreto central octogonal
  const gBase = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5, 2.5, 8), gazeboBaseMat)
  gBase.position.set(0, 1.25, 0)
  g.add(gBase)

  const gRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 3.8, 8), gazeboRoofMat)
  gRoof.position.set(0, 6.2, 0)
  g.add(gRoof)

  // 16 árvores low-poly distribuídas ao redor da praça
  const treeOffsets: [number, number, number][] = [
    [-18, -14, 1.0],
    [-8, -16, 1.2],
    [6, -15, 0.95],
    [17, -12, 1.15],
    [-20, -2, 1.1],
    [-14, 8, 0.9],
    [-19, 15, 1.2],
    [-6, 16, 1.0],
    [8, 15, 1.15],
    [19, 13, 1.0],
    [21, 1, 1.25],
    [14, -4, 0.9],
    [-10, -5, 0.85],
    [10, 6, 0.95],
    [-2, -12, 1.05],
    [2, 12, 1.0],
  ]

  treeOffsets.forEach(([x, z, s], idx) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * s, 0.65 * s, 3.2 * s, 6), trunkMat)
    trunk.position.set(x, 1.6 * s, z)
    g.add(trunk)

    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.8 * s, 0),
      idx % 2 === 0 ? crownLight : crownDark
    )
    crown.position.set(x, 4.8 * s, z)
    g.add(crown)
  })

  return g
}

export function createSgLandmarks3DLayer(): SgLandmarks3DController {
  let mapInstance: maplibregl.Map | null = null
  let renderer: THREE.WebGLRenderer | null = null
  let visible = true

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x94a3b8, 1.15)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.45)
  sunLight.position.set(80, 140, 60)
  scene.add(sunLight)

  // Origin in Mercator coordinates
  const originMercator = maplibregl.MercatorCoordinate.fromLngLat(SG_CENTER, 0)
  const meterScale = originMercator.meterInMercatorCoordinateUnits()

  function placeAt(obj: THREE.Object3D, coords: [number, number], rotationY = 0) {
    const m = maplibregl.MercatorCoordinate.fromLngLat(coords, 0)
    const dx = (m.x - originMercator.x) / meterScale
    const dy = (m.y - originMercator.y) / meterScale
    // With scale(s, -s, s) * rotationX(+PI/2): Three +X -> Mercator +X (East), Three +Y -> Mercator +Z (Up), Three +Z -> Mercator +Y (South)
    obj.position.set(dx, 0, dy)
    obj.rotation.y = rotationY
    scene.add(obj)
  }

  // Place our 4 handcrafted low-poly landmarks at São Gabriel's real downtown blocks
  placeAt(buildCamaraCentenario(), [-54.3201, -30.3361], 0.12)
  placeAt(buildPrefeitura(), [-54.3209, -30.3354], 0.12)
  placeAt(buildIgrejaMatriz(), [-54.3202, -30.3369], 0.12)
  placeAt(buildPracaCentral(), [-54.3205, -30.3365], 0)

  const rotationX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)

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
      if (mapInstance.getZoom() < 13.5) return

      // Support MapLibre v5/v6 render args (defaultProjectionData.mainMatrix or direct matrix)
      const matrixArr =
        (args as unknown as { defaultProjectionData?: { mainMatrix?: number[] } })
          ?.defaultProjectionData?.mainMatrix || (args as unknown as number[])
      if (!matrixArr) return

      // Adjust altitude dynamically so models rest cleanly on top of 3D terrain (or 0 in 2D)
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
    setTheme(theme) {
      if (theme === 'sunset') {
        sunLight.color.setHex(0xfdba74)
        sunLight.intensity = 1.85
        sunLight.position.set(120, 65, -40)
        hemiLight.color.setHex(0xfed7aa)
        hemiLight.intensity = 0.95
      } else {
        sunLight.color.setHex(0xfff7ed)
        sunLight.intensity = 1.45
        sunLight.position.set(80, 140, 60)
        hemiLight.color.setHex(0xfffbeb)
        hemiLight.intensity = 1.15
      }
      mapInstance?.triggerRepaint()
    },
    setVisible(v) {
      visible = v
      mapInstance?.triggerRepaint()
    },
  }
}
