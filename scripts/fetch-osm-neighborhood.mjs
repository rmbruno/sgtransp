/**
 * Extrai os POLÍGONOS EXATOS dos prédios de São Gabriel (RS) via OpenStreetMap (Overpass API)
 * divididos em 5 setores urbanos contíguos (zero sobreposição entre setores!).
 *
 * Uso:
 *   node scripts/fetch-osm-neighborhood.mjs --all
 *   node scripts/fetch-osm-neighborhood.mjs norte leste oeste sul
 */

import fs from 'node:fs'
import path from 'node:path'

// 5 setores urbanos contíguos cobrindo 100% dos bairros urbanos de São Gabriel (RS)
const NEIGHBORHOOD_BBOX = {
  centro: [-30.3455, -54.3268, -30.3320, -54.3115], // Centro, Esplanada, Menino Jesus
  norte: [-30.3320, -54.3460, -30.3140, -54.2940],  // São Clemente, Santa Clara, Bela Vista, Vila Maria, Cohab, Vila Nova
  leste: [-30.3560, -54.3115, -30.3320, -54.2820],  // Independência, Tiaraju, Bairro Brasil, Élbio Vargas, Azevedo Sodré
  oeste: [-30.3560, -54.3520, -30.3320, -54.3268],  // Bom Fim, Santo Antônio, Vacacaí, Mato Grosso, Beira Rio
  sul: [-30.3620, -54.3268, -30.3455, -54.3115],    // Vila Rocha, Três de Outubro, Vila Mariana, Passo da Lagoa
}

const args = process.argv.slice(2).map((a) => a.toLowerCase())
const targets =
  args.includes('--all')
    ? Object.keys(NEIGHBORHOOD_BBOX)
    : args.length > 0
      ? args
      : ['centro']

for (const slug of targets) {
  if (!NEIGHBORHOOD_BBOX[slug]) {
    console.error(`Setor "${slug}" não configurado. Disponíveis: ${Object.keys(NEIGHBORHOOD_BBOX).join(', ')}`)
    process.exit(1)
  }
}

async function fetchOverpass(q, label) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ]
  for (const url of endpoints) {
    try {
      console.log(`Consultando ${url} para "${label}"...`)
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'SGTransparente/1.0 (https://github.com/rmbruno/sgtransp)',
        },
        body: 'data=' + encodeURIComponent(q),
      })
      if (res.ok) return await res.json()
      console.warn(`  HTTP ${res.status} em ${url}`)
    } catch (e) {
      console.warn(`  Erro em ${url}:`, e.message)
    }
  }
  throw new Error(`Falha ao consultar Overpass API para ${label}.`)
}

function round(n, dec = 5) {
  const f = 10 ** dec
  return Math.round(n * f) / f
}

function polygonAreaMeters2(ring, refLat) {
  const mLat = 111320
  const mLng = 111320 * Math.cos((refLat * Math.PI) / 180)
  let area = 0
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % ring.length]
    area += x1 * mLng * (y2 * mLat) - x2 * mLng * (y1 * mLat)
  }
  return Math.abs(area) * 0.5
}

async function extractZone(slug, seenIds) {
  const bbox = NEIGHBORHOOD_BBOX[slug]
  const [south, west, north, east] = bbox
  const query = `[out:json][timeout:60];(way["building"](${south},${west},${north},${east}););out tags geom;`

  const data = await fetchOverpass(query, slug)
  const elements = data.elements || []
  const buildings = []

  const excludedOsmIds = new Set([260863639, 494741651, 496683075])
  const excludedCenters = [
    [-54.316946, -30.340809], // Câmara de Vereadores
    [-54.319133, -30.338968], // Prefeitura
    [-54.317427, -30.341715], // Igreja Matriz
  ]

  for (const el of elements) {
    if (excludedOsmIds.has(el.id) || seenIds.has(el.id)) continue
    seenIds.add(el.id)
    const geom = el.geometry
    if (!Array.isArray(geom) || geom.length < 4) continue

    const rawPts = geom.slice(0, geom.length - 1)
    if (rawPts.length < 3 || rawPts.length > 48) continue

    let sumLat = 0
    let sumLng = 0
    const ring = rawPts.map((pt) => {
      sumLat += pt.lat
      sumLng += pt.lon
      return [round(pt.lon, 5), round(pt.lat, 5)]
    })
    const cLat = sumLat / rawPts.length
    const cLng = sumLng / rawPts.length

    // Garante que o centroide pertence rigorosamente a este setor (zero duplicidade nas fronteiras!)
    if (cLat < south || cLat > north || cLng < west || cLng > east) continue

    const nearLandmark = excludedCenters.some(
      ([lx, ly]) => Math.hypot(cLng - lx, cLat - ly) < 0.00024
    )
    if (nearLandmark) continue

    const area = polygonAreaMeters2(ring, cLat)
    if (area < 24) continue

    const tags = el.tags || {}
    const levels = Number(tags['building:levels'] || 0)
    const rawHeight = Number(String(tags.height || '').replace(/[^0-9.]/g, ''))
    const bType = String(tags.building || '').toLowerCase()

    let height = 0
    if (rawHeight >= 3.5 && rawHeight <= 80) {
      height = rawHeight
    } else if (levels >= 1 && levels <= 25) {
      height = levels * 3.4
    } else if (bType === 'apartments' || bType === 'office') {
      height = 13.5
    } else if (bType === 'commercial' || bType === 'retail' || bType === 'public') {
      height = 9.0
    } else if (area > 450) {
      height = 9.5
    } else if (area > 220) {
      height = 7.2
    } else {
      const seed = Math.abs(Math.round(cLat * 100000) + Math.round(cLng * 100000))
      height = 5.0 + (seed % 3) * 1.1
    }

    let kind = 0
    if (height >= 12 || levels >= 4 || bType === 'apartments') {
      kind = 2
    } else if (
      bType === 'commercial' ||
      bType === 'retail' ||
      bType === 'office' ||
      bType === 'public' ||
      bType === 'school' ||
      bType === 'hospital' ||
      area > 240
    ) {
      kind = 1
    }

    buildings.push({
      p: ring,
      h: round(height, 1),
      k: kind,
    })
  }

  const outDir = path.resolve(process.cwd(), 'public', 'geo')
  fs.mkdirSync(outDir, { recursive: true })
  const outPath = path.join(outDir, `${slug}-polygons.json`)
  const payload = {
    neighborhood: slug,
    bbox,
    count: buildings.length,
    buildings,
  }
  fs.writeFileSync(outPath, JSON.stringify(payload))
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1)
  const houses = buildings.filter((b) => b.k === 0).length
  const commercial = buildings.filter((b) => b.k === 1).length
  const tall = buildings.filter((b) => b.k === 2).length
  console.log(
    `  [OK] ${slug}-polygons.json (${sizeKb} KB): ${buildings.length} prédios (${houses} casas, ${commercial} comerciais, ${tall} altos).`
  )
}

async function main() {
  const seenIds = new Set()
  for (const slug of targets) {
    await extractZone(slug, seenIds)
    if (targets.length > 1) {
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
  console.log('\nExtração concluída!')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
