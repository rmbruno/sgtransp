import { createClient } from '@supabase/supabase-js'
import { unzipSync, strFromU8 } from 'fflate'

const ORGAO_CODE = '58301' // CM DE SÃO GABRIEL no TCE-RS

function normalize(str = ''): string {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseCSV(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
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
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? ''
    })
    return obj
  })
}

function extractDestination(historico: string): string {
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
    ['alegrete', 'Alegrete - RS'],
    ['rosario do sul', 'Rosário do Sul - RS'],
    ['cacapava', 'Caçapava do Sul - RS'],
    ['vila nova do sul', 'Vila Nova do Sul - RS'],
    ['sao sepe', 'São Sepé - RS'],
    ['lavras do sul', 'Lavras do Sul - RS'],
    ['santa cruz do sul', 'Santa Cruz do Sul - RS'],
  ]
  for (const [needle, label] of known) {
    if (h.includes(needle)) return label
  }
  return 'Viagem Oficial (TCE-RS)'
}

function mapModality(raw: string): string {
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

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(200).end()
    return
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      error: 'Configure SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente da Vercel para sincronização autônoma.',
    })
  }

  const cronSecret = process.env.CRON_SECRET
  const authHeader = String(req.headers?.authorization || '')
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`)
  let triggeredBy: string | null = null

  const adminClient = createClient(supabaseUrl, serviceKey)

  if (!isCron) {
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token de autorização obrigatório.' })
    }
    const userClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userData } = await userClient.auth.getUser()
    if (!userData?.user) {
      return res.status(401).json({ error: 'Sessão inválida.' })
    }
    const { data: adminRow } = await adminClient
      .from('admin_users')
      .select('user_id')
      .eq('user_id', userData.user.id)
      .eq('is_active', true)
      .maybeSingle()

    if (!adminRow) {
      return res.status(403).json({ error: 'Permissão administrativa obrigatória.' })
    }
    triggeredBy = userData.user.id
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const onlyDiarias = body.onlyDiarias !== false
  const years: number[] =
    Array.isArray(body.years) && body.years.length > 0
      ? body.years.map(Number).filter((y: number) => y >= 2020 && y <= 2030)
      : [2024, 2025, 2026]

  const [{ data: councilors }, { data: aliases }] = await Promise.all([
    adminClient.from('councilors').select('id, full_name, parliamentary_name'),
    adminClient.from('person_aliases').select('councilor_id, alias_name'),
  ])

  let totalDiarias = 0
  let totalPurchases = 0
  const yearsProcessed: number[] = []
  const yearsUnavailable: { year: number; reason: string }[] = []

  for (const year of years) {
    const zipUrl = `https://dados.tce.rs.gov.br/dados/municipal/empenhos/${year}/${ORGAO_CODE}.csv.zip`
    const resp = await fetch(zipUrl, { headers: { 'User-Agent': 'SGTransparencia/1.0' } })
    if (!resp.ok) {
      yearsUnavailable.push({ year, reason: `HTTP ${resp.status}` })
      continue
    }
    const buf = new Uint8Array(await resp.arrayBuffer())
    const files = unzipSync(buf)
    const firstFile = Object.keys(files).find((f) => f.toLowerCase().endsWith('.csv')) || Object.keys(files)[0]
    if (!firstFile) {
      yearsUnavailable.push({ year, reason: 'ZIP sem CSV' })
      continue
    }

    const rows = parseCSV(strFromU8(files[firstFile]))
    if (rows.length === 0) {
      yearsUnavailable.push({ year, reason: 'CSV vazio' })
      continue
    }
    yearsProcessed.push(year)

    const grouped = new Map<string, Record<string, string>[]>()
    for (const r of rows) {
      const key = `${year}-${r.nr_empenho || Math.random()}`
      const list = grouped.get(key) || []
      list.push(r)
      grouped.set(key, list)
    }

    const diariasBatch: Record<string, unknown>[] = []
    const purchasesBatch: Record<string, unknown>[] = []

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
        if ((op.historico || '').length > mainHistorico.length && !normalize(op.historico || '').includes('anulado')) {
          mainHistorico = op.historico
        }
      }

      const dtStr = (first.dt_empenho || '').slice(0, 10) || `${year}-01-01`
      const monthNum = Math.min(12, Math.max(1, Number(dtStr.slice(5, 7)) || Number(first.mes_recebimento) || 1))

      if (isDiaria) {
        const amountPaid = pagPos > 0 ? pagPos : empPos
        const amountReturned = Math.max(empNeg, pagNeg)
        if (amountPaid <= 0 && amountReturned <= 0) continue

        const target = normalize(credor)
        const aliasHit = (aliases || []).find((a) => normalize(a.alias_name) === target)
        const councilorId =
          aliasHit?.councilor_id ||
          (councilors || []).find((c) => {
            const pn = normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim()
            const fn = normalize(c.full_name)
            return target === fn || target === pn || (pn.length >= 6 && target.includes(pn))
          })?.id ||
          null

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
          source_url: zipUrl,
          external_hash: `tcers-diaria-${empKey}`,
        })
      } else if (!onlyDiarias && !isPersonnel && (first.tp_pessoa === 'J' || empPos > 0)) {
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
          source_url: zipUrl,
          external_hash: `tcers-purchase-${empKey}`,
        })
      }
    }

    for (let i = 0; i < diariasBatch.length; i += 200) {
      const { error } = await adminClient
        .from('diarias')
        .upsert(diariasBatch.slice(i, i + 200), { onConflict: 'external_hash' })
      if (error) throw error
    }
    totalDiarias += diariasBatch.length

    if (!onlyDiarias) {
      for (let i = 0; i < purchasesBatch.length; i += 200) {
        const { error } = await adminClient
          .from('purchases')
          .upsert(purchasesBatch.slice(i, i + 200), { onConflict: 'external_hash' })
        if (error) throw error
      }
      totalPurchases += purchasesBatch.length
    }
  }

  await adminClient.from('sync_logs').insert({
    source_name: `tcers_zip_vercel (${yearsProcessed.join(',') || 'nenhum'})`,
    status: yearsProcessed.length > 0 ? 'success' : 'partial',
    records_processed: totalDiarias + totalPurchases,
    records_inserted: totalDiarias + totalPurchases,
    triggered_by: triggeredBy,
    finished_at: new Date().toISOString(),
  })

  return res.status(200).json({
    ok: true,
    diarias_synced: totalDiarias,
    purchases_synced: totalPurchases,
    years_processed: yearsProcessed,
    years_unavailable: yearsUnavailable,
  })
}
