/**
 * Sincronizador Oficial Autônomo — API de Dados Abertos da Câmara de São Gabriel (RS)
 * Cobre 2024, 2025 e 2026:
 *  1) Atualiza vereadores em exercício (`call=vereadores`) com foto oficial, partido e Mesa Diretora
 *  2) Marca automaticamente vereadores da 19ª Legislatura ausentes da lista ativa como `afastado`
 *  3) Descobre e cadastra vereadores de 2024 (18ª Legislatura) a partir da autoria das proposições
 *  4) Sincroniza proposições de 2024–2026 + justificativas de ausência/licença
 *  5) Re-vincula automaticamente `diarias.councilor_id` com todos os vereadores (2024–2026)
 */

import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const envPath = path.resolve(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m && !process.env[m[1].trim()]) process.env[m[1].trim()] = m[2].trim()
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'rmbruno@outlook.com'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || ''

const PRIORITY_TYPES = [
  'Projetos-de-Lei-Ordinaria',
  'Projetos-de-Lei-Complementar',
  'AnteProjetos-de-Lei',
  'Projetos-de-Resolucao',
  'Projetos-de-Decreto-Legislativo',
  'Propostas-de-Emenda-a-Lei-Organica',
  'Pedidos-de-Informacao',
  'Requerimentos',
  'Indicacoes',
  'Votos-de-Louvor',
  'Mocoes',
  'Justificativas-de-Ausencia',
  'Pedido-de-Licenca',
]

function normalize(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function slugify(str = '') {
  return normalize(str).replace(/\s+/g, '-')
}

function isInstitutionalAuthor(name = '') {
  const n = normalize(name)
  return (
    !n ||
    n.includes('executivo') ||
    n.includes('prefeit') ||
    n.includes('mesa diretora') ||
    n.includes('comissao') ||
    n.includes('bancada') ||
    n.includes('vereadores') ||
    n.includes('camara') ||
    n.includes('poder ') ||
    n.includes('lideranca') ||
    n.includes(',') ||
    n.includes(' e ') ||
    n.length < 5
  )
}

function classifyCategory(contract = '') {
  const c = contract.toLowerCase()
  if (c.includes('projeto') || c.includes('emenda') || c.includes('decreto') || c.includes('resolucao')) {
    return 'normativa'
  }
  if (c.includes('votos') || c.includes('mocoes')) return 'homenagem'
  if (c.includes('informacao') || c.includes('requerimento') || c.includes('cpi')) return 'fiscalizacao'
  return 'expediente'
}

function parseNumberAndYear(titulo = '', dateStr = '') {
  const m = String(titulo).match(/N[º°]?\s*0*(\d+)\s*\/\s*(\d{4})/i)
  if (m) return { number: m[1], year: Number(m[2]) }
  const yearFromDate = dateStr && /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : new Date().getFullYear()
  return { number: 'S/N', year: yearFromDate }
}

function extractExternalId(link = '', fallback = '') {
  const m = String(link).match(/\/(\d+)(?:#|$)/)
  return m ? `camarasg-${m[1]}` : fallback
}

function matchCouncilor(author, councilors, aliases) {
  const target = normalize(author)
  if (!target) return null
  const aliasHit = aliases.find((a) => normalize(a.alias_name) === target)
  if (aliasHit) return aliasHit.councilor_id
  const exact = councilors.find(
    (c) => normalize(c.full_name) === target || normalize(c.parliamentary_name) === target
  )
  if (exact) return exact.id
  const partial = councilors.find((c) => {
    const pn = normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim()
    const fn = normalize(c.full_name)
    return (
      (pn.length >= 6 && (target.includes(pn) || pn.includes(target))) ||
      (fn.length >= 6 && (target.includes(fn) || fn.includes(target)))
    )
  })
  return partial?.id ?? null
}

function askQuestion(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    rl.question(prompt, (ans) => {
      rl.close()
      resolve(ans.trim())
    })
  })
}

async function fetchJsonWeb(baseUrl, token, call, extra = '') {
  const url = `${baseUrl}?keysoft=${encodeURIComponent(token)}&call=${encodeURIComponent(call)}${extra}`
  const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'SGTransparencia/1.0' } })
  if (!r.ok) throw new Error(`HTTP ${r.status} em call=${call}`)
  const txt = await r.text()
  if (!txt.trim()) return []
  const parsed = JSON.parse(txt)
  return Array.isArray(parsed) ? parsed : []
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    let password = ADMIN_PASSWORD
    if (!password) password = await askQuestion(`Senha do administrador (${ADMIN_EMAIL}): `)
    const { error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password })
    if (error) {
      console.error('Erro ao autenticar admin:', error.message)
      process.exit(1)
    }
  }

  const [{ data: cfgRow }, { data: legs }] = await Promise.all([
    supabase.from('system_settings').select('value').eq('key', 'camara_api').single(),
    supabase.from('legislatures').select('id, number'),
  ])

  const leg19 = (legs || []).find((l) => l.number === 19)
  const leg18 = (legs || []).find((l) => l.number === 18) || leg19

  const baseUrl = cfgRow?.value?.base_url || 'https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php'
  const token = String(cfgRow?.value?.token || process.env.CAMARA_API_TOKEN || '').trim()
  if (!token) {
    console.error('Token keysoft não encontrado em system_settings (camara_api).')
    process.exit(1)
  }

  // 1. Sync active councilors & detect afastados automatically
  console.log('1) Sincronizando vereadores em exercício e detectando afastados...')
  const apiVereadores = await fetchJsonWeb(baseUrl, token, 'vereadores')
  const { data: existingCouncilors } = await supabase
    .from('councilors')
    .select('id, legislature_id, full_name, parliamentary_name, slug, status')

  const activeMatchedIds = new Set()

  for (const v of apiVereadores) {
    const fullName = String(v.nome || '').trim()
    if (!fullName) continue
    const boardRole =
      v.funcao && !/^vereador(a)?$/i.test(String(v.funcao).trim()) ? String(v.funcao).trim() : null

    const match = (existingCouncilors || []).find((c) => {
      const nApi = normalize(fullName)
      const nFull = normalize(c.full_name)
      const nParl = normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim()
      return nApi === nFull || nApi === nParl || nApi.includes(nParl) || nFull.includes(nApi)
    })

    if (match) {
      activeMatchedIds.add(match.id)
      await supabase
        .from('councilors')
        .update({
          legislature_id: leg19.id,
          full_name: fullName,
          party: String(v.partido || '').trim() || undefined,
          photo_url: v.imagem ? String(v.imagem) : null,
          status: 'em_exercicio',
          board_role: boardRole,
          source_url: v.link ? String(v.link) : 'https://www.camarasg.rs.gov.br/',
        })
        .eq('id', match.id)
    } else {
      const { data: inserted } = await supabase
        .from('councilors')
        .upsert(
          {
            legislature_id: leg19.id,
            full_name: fullName,
            parliamentary_name: fullName.split(' ').slice(0, 2).join(' '),
            slug: slugify(fullName),
            party: String(v.partido || 'S/P').trim(),
            photo_url: v.imagem ? String(v.imagem) : null,
            status: 'em_exercicio',
            board_role: boardRole,
            source_url: v.link ? String(v.link) : 'https://www.camarasg.rs.gov.br/',
          },
          { onConflict: 'slug' }
        )
        .select('id')
        .single()
      if (inserted?.id) activeMatchedIds.add(inserted.id)
    }
  }

  // Mark 19th legislature councilors NOT in current `call=vereadores` as `afastado`
  let afastadosCount = 0
  for (const c of existingCouncilors || []) {
    if (c.legislature_id === leg19.id && !activeMatchedIds.has(c.id)) {
      await supabase
        .from('councilors')
        .update({ status: 'afastado', board_role: null })
        .eq('id', c.id)
      afastadosCount++
    }
  }
  console.log(`   ${activeMatchedIds.size} em exercício | ${afastadosCount} marcados como afastados/licenciados.`)

  const minYearArg = process.argv.find((a) => a.startsWith('--min-year='))
  const MIN_YEAR = minYearArg ? Number(minYearArg.split('=')[1]) || 2024 : 2024
  const MAX_PAGES = MIN_YEAR < 2024 ? 22 : 8

  // 2. Fetch propositions from MIN_YEAR..2026
  console.log(`2) Coletando proposições de ${MIN_YEAR}–2026 (18ª e 19ª Legislaturas)...`)
  const tipos = await fetchJsonWeb(baseUrl, token, 'proposicoes_tipos')
  const tipoMap = new Map(tipos.map((t) => [t.contract, t.titulo]))

  const rawItems = []
  for (const contract of PRIORITY_TYPES) {
    const label = tipoMap.get(contract) || contract.replace(/-/g, ' ')
    let countForType = 0
    for (let page = 1; page <= MAX_PAGES; page++) {
      const items = await fetchJsonWeb(
        baseUrl,
        token,
        'proposicoes',
        `&tipo=${encodeURIComponent(contract)}&pagina=${page}`
      )
      if (!items || items.length === 0) break

      let hasTargetYear = false
      for (const item of items) {
        const { number, year } = parseNumberAndYear(item.titulo, item.data)
        if (year < MIN_YEAR) continue
        hasTargetYear = true
        rawItems.push({ contract, label, item, number, year })
        countForType++
      }
      if (!hasTargetYear) break
    }
    console.log(`   ${label}: ${countForType} registros (${MIN_YEAR}–2026)`)
  }

  // 3. Auto-discover missing 2024 / afastados councilors from proposition authorship
  let { data: councilors } = await supabase
    .from('councilors')
    .select('id, legislature_id, full_name, parliamentary_name, slug, status')
  const { data: aliases } = await supabase.from('person_aliases').select('councilor_id, alias_name')

  const unknownAuthorYears = new Map()
  for (const { item, year } of rawItems) {
    const author = String(item.autoria || '').trim()
    if (isInstitutionalAuthor(author)) continue
    const hit = matchCouncilor(author, councilors || [], aliases || [])
    if (!hit) {
      const key = normalize(author)
      const prev = unknownAuthorYears.get(key) || { name: author, years: new Set() }
      prev.years.add(year)
      unknownAuthorYears.set(key, prev)
    }
  }

  let autoDiscovered = 0
  for (const entry of unknownAuthorYears.values()) {
    const activeIn2025Plus = entry.years.has(2025) || entry.years.has(2026)
    const slug = slugify(entry.name)
    if (!slug) continue
    await supabase.from('councilors').upsert(
      {
        legislature_id: activeIn2025Plus ? leg19.id : leg18.id,
        full_name: entry.name,
        parliamentary_name: entry.name.split(' ').slice(0, 2).join(' '),
        slug,
        party: 'A confirmar',
        status: activeIn2025Plus ? 'afastado' : 'encerrado',
        source_url: 'https://www.camarasg.rs.gov.br/',
      },
      { onConflict: 'slug' }
    )
    autoDiscovered++
  }
  console.log(`3) ${autoDiscovered} vereadores anteriores/afastados (2024–2026) descobertos automaticamente.`)

  // Reload full councilors list
  const reloaded = await supabase.from('councilors').select('id, full_name, parliamentary_name')
  councilors = reloaded.data || []

  // 4. Upsert propositions + absence justifications
  const propRows = []
  const absenceRows = []
  const seenPropIds = new Set()

  for (const { contract, label, item, number, year } of rawItems) {
    const dtIso = item.data ? String(item.data).slice(0, 10) : null
    const summary = String(item.ementa || item.titulo || '').replace(/\s+/g, ' ').trim()
    if (!summary) continue

    const author = String(item.autoria || 'Mesa / Executivo').trim()
    const councilorId = matchCouncilor(author, councilors, aliases || [])
    const extId = extractExternalId(item.link, `camarasg-${year}-${contract}-${number}`)

    if (!seenPropIds.has(extId)) {
      seenPropIds.add(extId)
      propRows.push({
        legislature_id: year >= 2025 ? leg19.id : leg18.id,
        councilor_id: councilorId,
        author_name: author,
        external_id: extId,
        proposition_type: label,
        category: classifyCategory(contract),
        number,
        year,
        presentation_date: dtIso,
        summary,
        status: 'em_tramitacao',
        is_enacted: false,
        source_url: item.link ? String(item.link) : 'https://www.camarasg.rs.gov.br/',
      })
    }

    if (
      (contract === 'Justificativas-de-Ausencia' || contract === 'Pedido-de-Licenca') &&
      councilorId &&
      dtIso
    ) {
      absenceRows.push({
        legislature_id: year >= 2025 ? leg19.id : leg18.id,
        councilor_id: councilorId,
        session_date: dtIso,
        session_number: `${number}/${year}`,
        session_type: 'ordinaria',
        status: contract === 'Pedido-de-Licenca' ? 'licenca' : 'falta_justificada',
        justification: summary,
        justification_category: /saude|medic|atestad|doenc/i.test(normalize(summary))
          ? 'saude'
          : /viagem|porto alegre|brasilia|diaria|evento|congresso/i.test(normalize(summary))
          ? 'viagem_oficial'
          : contract === 'Pedido-de-Licenca'
          ? 'licenca'
          : 'compromisso_institucional',
        minutes_url: item.link ? String(item.link) : null,
      })
    }
  }

  for (let i = 0; i < propRows.length; i += 200) {
    const { error } = await supabase
      .from('propositions')
      .upsert(propRows.slice(i, i + 200), { onConflict: 'external_id' })
    if (error) throw error
  }

  const uniqueAbsences = Array.from(
    new Map(absenceRows.map((r) => [`${r.councilor_id}-${r.session_date}-${r.session_type}`, r])).values()
  )
  for (let i = 0; i < uniqueAbsences.length; i += 200) {
    const { error } = await supabase
      .from('session_attendance')
      .upsert(uniqueAbsences.slice(i, i + 200), {
        onConflict: 'councilor_id,session_date,session_type',
      })
    if (error) throw error
  }

  // 5. Re-link unlinked diarias to the expanded councilors list (2024-2026)
  console.log('4) Re-vinculando diárias de 2024–2026 aos vereadores...')
  const { data: unlinkedDiarias } = await supabase
    .from('diarias')
    .select('id, beneficiary_name')
    .is('councilor_id', null)
    .limit(1000)

  let relinked = 0
  for (const d of unlinkedDiarias || []) {
    const cid = matchCouncilor(d.beneficiary_name, councilors, aliases || [])
    if (cid) {
      await supabase
        .from('diarias')
        .update({ councilor_id: cid, beneficiary_type: 'vereador', beneficiary_role: 'Vereador' })
        .eq('id', d.id)
      relinked++
    }
  }

  await supabase.from('sync_logs').insert({
    source_name: 'camara_jsonweb_2024_2026',
    status: 'success',
    records_processed: propRows.length + uniqueAbsences.length + relinked,
    records_inserted: propRows.length + uniqueAbsences.length,
    records_updated: relinked,
    finished_at: new Date().toISOString(),
  })

  console.log(
    `\nCONCLUÍDO! ${propRows.length} proposições (2024–2026), ${uniqueAbsences.length} ausências/licenças, ${autoDiscovered} vereadores 2024/afastados descobertos e ${relinked} diárias re-vinculadas!`
  )
}

main().catch((err) => {
  console.error('Erro na sincronização da Câmara:', err)
  process.exit(1)
})
