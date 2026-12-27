/**
 * Sincronizador Autônomo Oficial — TCE-RS Dados Abertos (.csv.zip completo)
 * Órgão: Câmara Municipal de São Gabriel (RS) — Código 58301
 *
 * Uso:
 *   node scripts/sync-tcers.mjs                (sincroniza SOMENTE diárias de 2024, 2025 e 2026)
 *   node scripts/sync-tcers.mjs --all          (sincroniza diárias + compras/fornecedores)
 *   node scripts/sync-tcers.mjs 2024 2025 2026 (escolhe anos específicos)
 */

import { createClient } from '@supabase/supabase-js'
import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

// Load .env.local if present
const envPath = path.resolve(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m && !process.env[m[1].trim()]) {
      process.env[m[1].trim()] = m[2].trim()
    }
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'rmbruno@outlook.com'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || ''
const ORGAO_CODE = '58301'

function normalize(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    const next = clean[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++
      row.push(field.trim())
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    if (row.length > 1 || row[0] !== '') rows.push(row)
  }
  if (rows.length < 2) return []
  const headers = rows[0].map((h) => h.trim())
  return rows.slice(1).map((r) => {
    const obj = {}
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? ''
    })
    return obj
  })
}

function extractDestination(historico) {
  const h = normalize(historico)
  const known = [
    ['porto alegre', 'Porto Alegre - RS'],
    ['brasilia', 'Brasília - DF'],
    ['santa maria', 'Santa Maria - RS'],
    ['uruguaiana', 'Uruguaiana - RS'],
    ['santana do livramento', 'Santana do Livramento - RS'],
    ['bage', 'Bagé - RS'],
    ['pelotas', 'Pelotas - RS'],
    ['passo fundo', 'Passo Fundo - RS'],
    ['caxias do sul', 'Caxias do Sul - RS'],
    ['gramado', 'Gramado - RS'],
    ['canoas', 'Canoas - RS'],
    ['alegrete', 'Alegrete - RS'],
    ['rosario do sul', 'Rosário do Sul - RS'],
    ['cacapava', 'Caçapava do Sul - RS'],
    ['vila nova do sul', 'Vila Nova do Sul - RS'],
    ['sao sepe', 'São Sepé - RS'],
    ['lavras do sul', 'Lavras do Sul - RS'],
    ['santa cruz do sul', 'Santa Cruz do Sul - RS'],
    ['novo hamburgo', 'Novo Hamburgo - RS'],
    ['curitiba', 'Curitiba - PR'],
    ['florianopolis', 'Florianópolis - SC'],
    ['sao paulo', 'São Paulo - SP'],
  ]
  for (const [needle, label] of known) {
    if (h.includes(needle)) return label
  }
  return 'Viagem Oficial (TCE-RS)'
}

function mapModality(raw) {
  const m = normalize(raw)
  if (m.includes('pregao') || m === 'prp' || m === 'pre') return 'pregao'
  if (m.includes('concor')) return 'concorrencia'
  if (m.includes('tomada')) return 'tomada_precos'
  if (m.includes('convit')) return 'convite'
  if (m.includes('inexig') || m === 'in') return 'inexigibilidade'
  if (m.includes('dispens') || m === 'di' || m === 'prd') return 'dispensa'
  if (m.includes('adesao')) return 'adesao'
  return 'outro'
}

function matchCouncilor(credor, councilors, aliases) {
  const target = normalize(credor)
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
    return (pn.length >= 6 && target.includes(pn)) || (fn.length >= 6 && target.includes(fn))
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

async function fetchYearCsvText(year) {
  const zipUrl = `https://dados.tce.rs.gov.br/dados/municipal/empenhos/${year}/${ORGAO_CODE}.csv.zip`
  const resp = await fetch(zipUrl, { headers: { 'User-Agent': 'SGTransparencia/1.0' } })
  if (resp.ok) {
    const buf = new Uint8Array(await resp.arrayBuffer())
    const files = unzipSync(buf)
    const firstFile = Object.keys(files).find((f) => f.toLowerCase().endsWith('.csv')) || Object.keys(files)[0]
    if (firstFile) {
      return { text: strFromU8(files[firstFile]), sourceUrl: zipUrl }
    }
  }
  return null
}

async function upsertInChunks(supabase, table, rows, onConflict) {
  const CHUNK = 200
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from(table).upsert(slice, { onConflict })
    if (error) throw error
  }
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    let password = ADMIN_PASSWORD
    if (!password) {
      password = await askQuestion(`Senha do administrador (${ADMIN_EMAIL}): `)
    }
    if (!password) {
      console.error('Erro: informe ADMIN_PASSWORD ou SUPABASE_SERVICE_ROLE_KEY.')
      process.exit(1)
    }
    const { error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password })
    if (error) {
      console.error('Erro ao autenticar admin:', error.message)
      process.exit(1)
    }
    console.log(`Autenticado como ${ADMIN_EMAIL}.`)
  }

  const args = process.argv.slice(2)
  const includePurchases = args.includes('--all')
  const yearArgs = args.filter((a) => /^\d{4}$/.test(a)).map(Number)
  const years = yearArgs.length > 0 ? yearArgs : [2024, 2025, 2026]

  const [{ data: councilors }, { data: aliases }] = await Promise.all([
    supabase.from('councilors').select('id, full_name, parliamentary_name'),
    supabase.from('person_aliases').select('councilor_id, alias_name'),
  ])

  let totalDiarias = 0
  let totalPurchases = 0
  const yearsProcessed = []

  for (const year of years) {
    console.log(`Baixando arquivo completo TCE-RS ${year} (.csv.zip)...`)
    const result = await fetchYearCsvText(year)
    if (!result) {
      console.log(`  Ano ${year} ainda não disponível no TCE-RS.`)
      continue
    }

    const rows = parseCSV(result.text)
    if (rows.length === 0) continue
    yearsProcessed.push(year)

    const grouped = new Map()
    for (const r of rows) {
      const key = `${year}-${r.nr_empenho || Math.random()}`
      const list = grouped.get(key) || []
      list.push(r)
      grouped.set(key, list)
    }

    const diariasBatch = []
    const purchasesBatch = []

    for (const [empKey, ops] of grouped.entries()) {
      const first = ops[0]
      const rubrica = `${first.cd_rubrica || ''} ${first.cd_elemento || ''}`
      const dsRubrica = first.ds_rubrica || ''
      const credor = (first.nm_credor || '').trim()
      if (!credor) continue

      const isDiaria = rubrica.includes('339014') || normalize(dsRubrica).includes('diaria')
      const isPersonnel = rubrica.trim().startsWith('319')

      let empPos = 0
      let empNeg = 0
      let pagPos = 0
      let pagNeg = 0
      let mainHistorico = first.historico || ''

      for (const op of ops) {
        const ve = Number(op.vl_empenho || 0)
        const vp = Number(op.vl_pagamento || 0)
        if (ve > 0) empPos += ve
        if (ve < 0) empNeg += Math.abs(ve)
        if (vp > 0) pagPos += vp
        if (vp < 0) pagNeg += Math.abs(vp)
        if (
          (op.historico || '').length > mainHistorico.length &&
          !normalize(op.historico || '').includes('anulado')
        ) {
          mainHistorico = op.historico
        }
      }

      const dtStr = (first.dt_empenho || '').slice(0, 10) || `${year}-01-01`
      const monthNum = Math.min(
        12,
        Math.max(1, Number(dtStr.slice(5, 7)) || Number(first.mes_recebimento) || 1)
      )

      if (isDiaria) {
        const amountPaid = pagPos > 0 ? pagPos : empPos
        const amountReturned = Math.max(empNeg, pagNeg)
        if (amountPaid <= 0 && amountReturned <= 0) continue

        const councilorId = matchCouncilor(credor, councilors || [], aliases || [])
        const histNorm = normalize(mainHistorico)
        const beneficiaryType =
          councilorId || histNorm.includes('vereador')
            ? 'vereador'
            : histNorm.includes('assessor') || histNorm.includes('gabinete')
            ? 'assessor'
            : 'servidor'

        const status =
          amountReturned > 0 && amountReturned >= amountPaid
            ? 'devolvida_integral'
            : amountReturned > 0
            ? 'devolvida_parcial'
            : pagPos > 0
            ? 'aprovada'
            : 'pendente'

        diariasBatch.push({
          councilor_id: councilorId,
          beneficiary_name: credor,
          beneficiary_role:
            beneficiaryType === 'vereador'
              ? 'Vereador'
              : beneficiaryType === 'assessor'
              ? 'Assessor / Gabinete'
              : 'Servidor',
          beneficiary_type: beneficiaryType,
          year,
          month: monthNum,
          departure_date: dtStr,
          destination: extractDestination(mainHistorico),
          purpose: mainHistorico || dsRubrica || 'Diária oficial (TCE-RS)',
          ordinance_number: `Empenho ${first.nr_empenho}`,
          amount_paid: Number(amountPaid.toFixed(2)),
          amount_returned: Number(amountReturned.toFixed(2)),
          accountability_status: status,
          source_url: result.sourceUrl,
          external_hash: `tcers-diaria-${empKey}`,
        })
      } else if (includePurchases && !isPersonnel && (first.tp_pessoa === 'J' || empPos > 0)) {
        const committed = Math.max(empPos - empNeg, 0)
        const paid = Math.max(pagPos - pagNeg, 0)
        if (committed <= 0 && paid <= 0) continue

        purchasesBatch.push({
          year,
          month: monthNum,
          commitment_date: dtStr,
          commitment_number: first.nr_empenho || null,
          modality: mapModality(first.mod_licitacao || ''),
          category: dsRubrica || 'Outros',
          supplier_name: credor,
          supplier_cnpj: first.cnpj_cpf || null,
          description: mainHistorico || dsRubrica || 'Despesa empenhada (TCE-RS)',
          amount_committed: Number(committed.toFixed(2)),
          amount_paid: Number(paid.toFixed(2)),
          source_url: result.sourceUrl,
          external_hash: `tcers-purchase-${empKey}`,
        })
      }
    }

    if (diariasBatch.length > 0) {
      await upsertInChunks(supabase, 'diarias', diariasBatch, 'external_hash')
      totalDiarias += diariasBatch.length
    }

    if (includePurchases && purchasesBatch.length > 0) {
      await upsertInChunks(supabase, 'purchases', purchasesBatch, 'external_hash')
      totalPurchases += purchasesBatch.length
    }

    console.log(
      `  Ano ${year}: ${diariasBatch.length} diárias${includePurchases ? ` e ${purchasesBatch.length} compras` : ''} sincronizadas.`
    )
  }

  await supabase.from('sync_logs').insert({
    source_name: `tcers_zip_${includePurchases ? 'completo' : 'diarias'} (${yearsProcessed.join(',')})`,
    status: 'success',
    records_processed: totalDiarias + totalPurchases,
    records_inserted: totalDiarias + totalPurchases,
    finished_at: new Date().toISOString(),
  })

  console.log(
    `CONCLUÍDO! Total sincronizado: ${totalDiarias} diárias${includePurchases ? ` e ${totalPurchases} compras` : ''}.`
  )
}

main().catch((err) => {
  console.error('Erro na sincronização:', err)
  process.exit(1)
})
