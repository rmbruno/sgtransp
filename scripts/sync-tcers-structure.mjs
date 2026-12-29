/**
 * Sincronizador Autônomo de Estrutura, Folha de Pagamento (TCE-RS 2024–2026),
 * Assessores/Servidores identificados e Comissões Especiais (Resoluções da Câmara).
 */

import { createClient } from '@supabase/supabase-js'
import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'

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
      } else if (ch === '"') inQuotes = false
      else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++
      row.push(field.trim())
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
      field = ''
    } else field += ch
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

function classifyPayrollType(credor = '', rubrica = '') {
  const txt = normalize(`${credor} ${rubrica}`)
  if (txt.includes('subsidio') || txt.includes('vereador')) return 'vereador'
  if (txt.includes('estagi')) return 'estagiario'
  if (txt.includes('c c') || txt.includes('comissao') || txt.includes('assessor') || txt.includes('gabinete')) {
    return 'comissionado'
  }
  if (txt.includes('cedid')) return 'cedido'
  return 'efetivo'
}

function extractAdvisorRole(historico = '') {
  const m = String(historico).match(/CARGO\s+(?:DE\s+)?([A-ZÀ-Ú\s\-]{5,55}?)(?:,|\.|PARA\s|A\s+FIM|NO\s|NOS\s)/i)
  if (m) return m[1].trim()
  const n = normalize(historico)
  if (n.includes('chefe de gabinete')) return 'Chefe de Gabinete Parlamentar'
  if (n.includes('assessor especial')) return 'Assessor Especial'
  if (n.includes('assessor parlamentar')) return 'Assessor Parlamentar'
  if (n.includes('assessor')) return 'Assessor de Gabinete'
  return 'Cargo em Comissão (CC)'
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && ADMIN_PASSWORD) {
    const { error } = await supabase.auth.signInWithPassword({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
    if (error) throw error
  }

  const [{ data: leg19 }, { data: councilors }, { data: cfgRow }] = await Promise.all([
    supabase.from('legislatures').select('id').eq('number', 19).single(),
    supabase.from('councilors').select('id, full_name, parliamentary_name'),
    supabase.from('system_settings').select('value').eq('key', 'camara_api').single(),
  ])

  const councilorNameSet = new Set(
    (councilors || []).flatMap((c) => [
      normalize(c.full_name),
      normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim(),
    ])
  )

  const payrollBatch = []
  const staffMap = new Map() // normalizedName -> staff obj

  const args = process.argv.slice(2)
  const payrollOnly = args.includes('--payroll-only')
  const cliYears = args.filter((a) => /^\d{4}$/.test(a)).map(Number)
  const years = cliYears.length > 0 ? cliYears : [2024, 2025, 2026]

  // 1. Sync TCE-RS Payroll (319* & Estagiários) + optionally identify CC staff
  for (const year of years) {
    const zipUrl = `https://dados.tce.rs.gov.br/dados/municipal/empenhos/${year}/${ORGAO_CODE}.csv.zip`
    console.log(`Processando folha e equipe TCE-RS ${year}...`)
    const resp = await fetch(zipUrl, { headers: { 'User-Agent': 'SGTransparencia/1.0' } })
    if (!resp.ok) continue
    const files = unzipSync(new Uint8Array(await resp.arrayBuffer()))
    const csvName = Object.keys(files).find((f) => f.toLowerCase().endsWith('.csv')) || Object.keys(files)[0]
    const rows = parseCSV(strFromU8(files[csvName]))

    // Aggregate paid payroll by (year, month, credor, ds_rubrica)
    const payAgg = new Map()

    for (const r of rows) {
      const rub = String(r.cd_rubrica || '')
      const dsRub = String(r.ds_rubrica || '')
      const credor = String(r.nm_credor || '').trim()
      if (!credor) continue

      // Identify CC / Advisors from diarias & individual C.C. payments
      if (
        r.tipo_operacao === 'E' &&
        (rub.includes('339014') || rub.startsWith('319011010102')) &&
        r.tp_pessoa !== 'J' &&
        !normalize(credor).includes('folha de pagamento') &&
        !normalize(credor).includes('fgts') &&
        !normalize(credor).includes('inss') &&
        !normalize(credor).includes('caixa') &&
        !councilorNameSet.has(normalize(credor))
      ) {
        const hist = String(r.historico || '')
        const isCabinetStaff =
          rub.startsWith('319011010102') ||
          /assessor|chefe de gabinete|gabinete parlamentar/i.test(hist)

        if (isCabinetStaff) {
          const nKey = normalize(credor)
          if (!staffMap.has(nKey)) {
            // Try matching a councilor name mentioned in historico
            const matchedCouncilor = (councilors || []).find((c) => {
              const pn = normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim()
              const fn = normalize(c.full_name)
              const nh = normalize(hist)
              return (pn.length >= 6 && nh.includes(pn)) || (fn.length >= 6 && nh.includes(fn))
            })
            staffMap.set(nKey, {
              councilor_id: matchedCouncilor?.id || null,
              full_name: credor,
              role_title: extractAdvisorRole(hist),
              employment_type: 'comissionado',
              department: matchedCouncilor ? `Gabinete ${matchedCouncilor.parliamentary_name}` : 'Cargos em Comissão / Gabinetes',
              is_active: year >= 2025,
              source_url: zipUrl,
            })
          }
        }
      }

      // Payroll payments (319* or Estagiários, op=P, excluding taxes/banks)
      const isPayroll = rub.startsWith('319') || normalize(dsRub).includes('estagiario')
      if (!isPayroll || r.tipo_operacao !== 'P') continue
      const nc = normalize(credor)
      if (nc.includes('fgts') || nc.includes('inss') || nc.includes('receita') || nc.includes('caixa economica') || nc.includes('banco ')) {
        continue
      }

      const val = Number(r.vl_pagamento || 0)
      if (val <= 0) continue

      const dtStr = String(r.dt_operacao || r.dt_empenho || `${year}-01-01`).slice(0, 10)
      const month = Math.min(12, Math.max(1, Number(dtStr.slice(5, 7)) || 1))
      const empType = classifyPayrollType(credor, dsRub)
      const aggKey = `${year}-${month}-${nc}-${normalize(dsRub)}`

      const prev = payAgg.get(aggKey) || {
        person_name: credor,
        role_title: dsRub || 'Remuneração',
        employment_type: empType,
        department:
          empType === 'vereador'
            ? 'Agentes Políticos (Vereadores)'
            : empType === 'comissionado'
            ? 'Cargos em Comissão (Assessores)'
            : empType === 'estagiario'
            ? 'Estagiários'
            : 'Servidores Efetivos / Casa',
        year,
        month,
        gross_salary: 0,
        deductions: 0,
        net_salary: 0,
        source_url: zipUrl,
        external_hash: `tcers-pay-${aggKey}`.slice(0, 180),
      }
      prev.gross_salary = Number((prev.gross_salary + val).toFixed(2))
      prev.net_salary = prev.gross_salary
      payAgg.set(aggKey, prev)
    }

    payrollBatch.push(...payAgg.values())
    console.log(`  Ano ${year}: ${payAgg.size} lançamentos consolidados de folha.`)
  }

  // Upsert payroll_records
  for (let i = 0; i < payrollBatch.length; i += 200) {
    const { error } = await supabase
      .from('payroll_records')
      .upsert(payrollBatch.slice(i, i + 200), { onConflict: 'external_hash' })
    if (error) throw error
  }

  // Upsert newly discovered staff_members (skip when --payroll-only is set!)
  let newStaffCount = 0
  if (!payrollOnly) {
    const { data: existingStaff } = await supabase.from('staff_members').select('full_name')
    const existingStaffSet = new Set((existingStaff || []).map((s) => normalize(s.full_name)))
    const newStaff = Array.from(staffMap.values()).filter((s) => !existingStaffSet.has(normalize(s.full_name)))
    if (newStaff.length > 0) {
      const { error } = await supabase.from('staff_members').insert(newStaff)
      if (error) throw error
      newStaffCount = newStaff.length
    }
  }

  // 2. Sync Temporary / Special Commissions from Câmara Resoluções (2025-2026)
  let newCommissions = 0
  const baseUrl = cfgRow?.value?.base_url || 'https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php'
  const token = String(cfgRow?.value?.token || '').trim()
  if (token && leg19?.id) {
    const r = await fetch(`${baseUrl}?keysoft=${encodeURIComponent(token)}&call=legislacoes&tipo=Resolucoes&pagina=1`)
    const resolucoes = await r.json().catch(() => [])
    for (const item of Array.isArray(resolucoes) ? resolucoes : []) {
      const ementa = String(item.ementa || '').trim()
      const dt = String(item.data || '')
      if (!dt.startsWith('2025') && !dt.startsWith('2026')) continue
      if (/constitui\s+comiss[aã]o|cria\s+comiss[aã]o/i.test(ementa)) {
        const nameMatch = ementa.match(/(COMISS[AÃ]O\s+[^.,;]{5,90})/i)
        const commName = nameMatch ? nameMatch[1].trim() : item.titulo
        const isCpi = /cpi|parlamentar de inqu[eé]rito/i.test(ementa)
        const isEthics = /cedp|[eé]tica/i.test(ementa)
        const { error } = await supabase.from('commissions').upsert(
          {
            legislature_id: leg19.id,
            name: commName.charAt(0).toUpperCase() + commName.slice(1).toLowerCase(),
            acronym: isCpi ? 'CPI' : isEthics ? 'CEDP' : 'TEMP',
            type: isCpi ? 'cpi' : 'temporaria',
            description: `${item.titulo}: ${ementa}`,
            is_active: true,
          },
          { onConflict: 'legislature_id,name' }
        )
        if (!error) newCommissions++
      }
    }
  }

  await supabase.from('sync_logs').insert({
    source_name: payrollOnly ? `tcers_folha_historica (${years.join(',')})` : 'tcers_folha_equipe_comissoes',
    status: 'success',
    records_processed: payrollBatch.length + newStaffCount + newCommissions,
    records_inserted: payrollBatch.length + newStaffCount + newCommissions,
    finished_at: new Date().toISOString(),
  })

  console.log(
    `\nCONCLUÍDO! ${payrollBatch.length} lançamentos de folha (${years.join(', ')}), ${newStaffCount} assessores/CCs identificados e ${newCommissions} comissões temporárias sincronizadas!`
  )
}

main().catch((err) => {
  console.error('Erro:', err)
  process.exit(1)
})
