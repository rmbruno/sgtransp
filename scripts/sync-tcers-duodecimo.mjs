/**
 * Sincronizador Autônomo Oficial — Duodécimo & Testes Constitucionais (TCE-RS Dados Abertos)
 *
 * Fontes públicas oficiais (HTTP 200, sem CAPTCHA):
 *  - Prefeitura de São Gabriel (58300): balancete-receita/{ano-1}/58300.csv.zip
 *    → Calcula automaticamente a Base Art. 29-A, I CF (Receita Tributária + Transferências Constitucionais)
 *      e o Teto Constitucional de 7% para municípios até 100 mil habitantes.
 *  - Câmara Municipal de São Gabriel (58301): balancete-despesa/{ano}/58301.csv.zip
 *    → Extrai Dotação Inicial/Atualizada, Suplementações, Anulações, Empenhado, Liquidado, Pago,
 *      Folha (3.1.*), Encargos Patronais (3.1.90.13) e Radar de Anulação de Investimentos/Obras (4.4.*).
 *
 * Uso:
 *   node scripts/sync-tcers-duodecimo.mjs                 (sincroniza 2021..2026)
 *   node scripts/sync-tcers-duodecimo.mjs 2025 2026       (anos específicos)
 */

import { createClient } from '@supabase/supabase-js'
import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'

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

async function fetchTceCsv(url) {
  const res = await fetch(url)
  if (!res.ok) {
    console.warn(`  [AVISO] ${url} retornou HTTP ${res.status}`)
    return null
  }
  const buf = new Uint8Array(await res.arrayBuffer())
  const unzipped = unzipSync(buf)
  const csvName = Object.keys(unzipped).find((f) => f.toLowerCase().endsWith('.csv'))
  if (!csvName) return null
  return parseCSV(strFromU8(unzipped[csvName]))
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

/**
 * Extrai a Base Art. 29-A, I CF do Balancete da Receita da Prefeitura (58300) do ano anterior.
 * Suporta tanto PCASP >= 2022 (1100, 1711, 1721) quanto PCASP <= 2021 (1100, 1718.01, 1728.01).
 */
async function extractArt29ABase(priorYear) {
  const url = `https://dados.tce.rs.gov.br/dados/municipal/balancete-receita/${priorYear}/58300.csv.zip`
  const rows = await fetchTceCsv(url)
  if (!rows || rows.length === 0) {
    return { tax: 0, union: 0, state: 0, base: 0, ceiling7: 0 }
  }

  let tax = 0
  let union = 0
  let state = 0

  for (const r of rows) {
    const code = String(r.CD_CONTA_SG || '').replace(/\D/g, '')
    const nivel = String(r.NIVEL || '').toUpperCase()
    const nrNivel = Number(r.NR_NIVEL || 0)
    const val = Number(r.VL_ARRECADADO || 0)

    if (nivel === 'S') {
      // Impostos, Taxas e Contribuição de Melhoria (Nível 2 = 1100000000...)
      if (nrNivel === 2 && code.startsWith('11')) {
        tax = val
      }
      // PCASP 2022+: 1711 (Participação Receita União: FPM + ITR) e 1721 (Participação Estado: ICMS + IPVA + IPI + CIDE)
      if (nrNivel === 4 && code.startsWith('1711')) {
        union = val
      }
      if (nrNivel === 4 && code.startsWith('1721')) {
        state = val
      }
      // PCASP 2020-2021 fallback: 171801 (Participação na Receita da União) e 172801 (Participação na Receita dos Estados)
      if (union === 0 && nrNivel === 5 && code.startsWith('171801')) {
        union = val
      }
      if (state === 0 && nrNivel === 5 && code.startsWith('172801')) {
        state = val
      }
    }
  }

  // Fallback extra para 2020/2021 se sintético nível 5 tiver outro nrNivel
  if (union === 0 || state === 0) {
    let uSum = 0
    let sSum = 0
    for (const r of rows) {
      const code = String(r.CD_CONTA_SG || '').replace(/\D/g, '')
      const nivel = String(r.NIVEL || '').toUpperCase()
      const val = Number(r.VL_ARRECADADO || 0)
      if (nivel === 'A') {
        if (union === 0 && (code.startsWith('171801') || code.startsWith('171151') || code.startsWith('171152'))) {
          uSum += val
        }
        if (state === 0 && (code.startsWith('172801') || code.startsWith('172150') || code.startsWith('172151') || code.startsWith('172152') || code.startsWith('172153'))) {
          sSum += val
        }
      }
    }
    if (union === 0 && uSum > 0) union = uSum
    if (state === 0 && sSum > 0) state = sSum
  }

  const base = round2(tax + union + state)
  const ceiling7 = round2(base * 0.07)
  return {
    tax: round2(tax),
    union: round2(union),
    state: round2(state),
    base,
    ceiling7,
  }
}

/**
 * Extrai a Execução Orçamentária e Remanejamentos do Balancete da Despesa da Câmara (58301).
 */
async function extractCamaraDespesa(year) {
  const url = `https://dados.tce.rs.gov.br/dados/municipal/balancete-despesa/${year}/58301.csv.zip`
  const rows = await fetchTceCsv(url)
  if (!rows || rows.length === 0) return null

  let lastMonth = 0
  let budgetInitial = 0
  let budgetSupplemented = 0
  let budgetReduced = 0
  let expenseCommitted = 0
  let expenseLiquidated = 0
  let expensePaid = 0

  let payrollTotal31 = 0
  let payrollPatronal = 0
  let payrollSupplemented = 0

  let invInitial = 0
  let invReduced = 0
  let invCommitted = 0

  for (const r of rows) {
    lastMonth = Math.max(lastMonth, Number(r.MES || 0))
    const di = Number(r.VL_DOTACAO_INICIAL || 0)
    const cs =
      Number(r.VL_CREDITOS_SUPLEMENTARES || 0) +
      Number(r.VL_CREDITOS_ESPECIAIS || 0) +
      Number(r.VL_CREDITOS_EXTRAORDINARIOS || 0) +
      Number(r.VL_SUPLEMENTACAO_RECURSO || 0)
    const rd = Number(r.VL_REDUCAO_DOTACAO || 0) + Number(r.VL_REDUCAO_RECURSO || 0)
    const em = Number(r.VL_EMPENHADO || 0)
    const lq = Number(r.VL_LIQUIDADO || 0)
    const pg = Number(r.VL_PAGO || 0)

    budgetInitial += di
    budgetSupplemented += cs
    budgetReduced += rd
    expenseCommitted += em
    expenseLiquidated += lq
    expensePaid += pg

    const el = String(r.CD_ELEMENTO || '').trim()
    if (el.startsWith('3.1.')) {
      payrollTotal31 += em
      payrollSupplemented += cs
      if (el.startsWith('3.1.90.13') || el.startsWith('3.1.91.13')) {
        payrollPatronal += em
      }
    } else if (el.startsWith('4.4.')) {
      invInitial += di
      invReduced += rd
      invCommitted += em
    }
  }

  return {
    tcers_last_month: lastMonth,
    budget_initial: round2(budgetInitial),
    budget_supplemented: round2(budgetSupplemented),
    budget_reduced: round2(budgetReduced),
    budget_current: round2(budgetInitial + budgetSupplemented - budgetReduced),
    expense_committed: round2(expenseCommitted),
    expense_liquidated: round2(expenseLiquidated),
    expense_paid: round2(expensePaid),
    payroll_total_31: round2(payrollTotal31),
    payroll_patronal_319013: round2(payrollPatronal),
    payroll_net_70_base: round2(payrollTotal31 - payrollPatronal),
    payroll_supplemented: round2(payrollSupplemented),
    investments_initial: round2(invInitial),
    investments_reduced: round2(invReduced),
    investments_committed: round2(invCommitted),
  }
}

// Marcos legais e dados oficiais documentados (nunca inventados!)
const OFFICIAL_CURATION = {
  2025: {
    duodecimo_transferred: 11500000.0,
    amount_returned_total: 921327.32,
    amount_returned_yearend: 662608.54,
    return_status: 'oficial_publicado',
    return_date: '2025-12-29',
    return_deadline: '2026-01-07',
    return_oficio: 'Sessão Solene 29/12/2025 • Balanço Oficial da Presidência (Elson Teixeira)',
    political_suggestion:
      'Capela Velatória Municipal — apresentada como "indicação" política ao Prefeito (sem força jurídica vinculante)',
    legal_references: [
      {
        norm: 'Art. 168, §§1º e 2º da CF (EC 109/2021)',
        summary: 'Obriga a restituição do saldo de duodécimo ao caixa único do Tesouro Municipal ou dedução no ano seguinte.',
      },
      {
        norm: 'Ordem de Serviço nº 0026/2025, Art. 9º',
        summary: 'Fixou 07/01/2026 como prazo-limite para devolução da sobra financeira do exercício de 2025.',
      },
      {
        norm: 'Consulta nº 6/2026 (TCM-GO) & Jurisprudência TCEs',
        summary: 'Os recursos devolvidos perdem a vinculação originária e exigem autorização orçamentária para nova despesa.',
      },
    ],
    official_source_url: 'https://www.camarasg.rs.gov.br',
    notes:
      'Na sessão solene de 29/12/2025 foi divulgada execução de R$ 10.559.022,68 (TCE-RS fecha em R$ 10.558.192,77), retorno total de R$ 921.327,32 aos cofres municipais e devolução de encerramento de R$ 662.608,54.',
  },
  2026: {
    duodecimo_transferred: null,
    amount_returned_total: null,
    amount_returned_yearend: null,
    return_status: 'aguardando_encerramento',
    return_date: null,
    return_deadline: '2027-01-08',
    return_oficio: null,
    political_suggestion: null,
    reallocation_notes:
      'Resolução 6.466/2026 (Mesa Diretora) remanejou R$ 964.000,00 dentro do orçamento da Câmara, anulando dotações (inclusive R$ 200 mil de Obras e Instalações e R$ 50 mil de Equipamentos) para suplementar folha e encargos, com base no art. 24, §2º da LDO.',
    legal_references: [
      {
        norm: 'Lei Municipal nº 4.600/2026 (LDO 2026), Art. 20',
        summary:
          'Determina que o saldo financeiro ao fim de 2026 seja devolvido ao Poder Executivo "livre de quaisquer vinculações", deduzidos restos a pagar; se não devolvido, conta como antecipação de 2027.',
      },
      {
        norm: 'Lei Municipal nº 4.601/2026 (LOA 2026)',
        summary: 'Estima a receita e fixa a despesa municipal para 2026 (dotação inicial da Câmara: R$ 12.500.000,00).',
      },
      {
        norm: 'Ordem de Serviço nº 0026/2026, Art. 12',
        summary: 'Fixa 08/01/2027 como prazo-limite para devolução da sobra financeira do exercício de 2026.',
      },
      {
        norm: 'Resolução nº 6.466/2026 (Mesa Diretora)',
        summary: 'Remaneja R$ 964.000,00 de obras/equipamentos e outras dotações para suplementar folha e encargos.',
      },
    ],
    official_source_url: 'https://www.camarasg.rs.gov.br',
    notes:
      'Exercício em encerramento: nenhum valor oficial de devolução referente a 2026 foi publicado ainda. O prazo legal vai até 08/01/2027 (OS 0026/2026).',
  },
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('Erro: VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou VITE_SUPABASE_PUBLISHABLE_KEY) ausentes.')
    process.exit(1)
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

  // If using publishable key, authenticate as admin
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    if (!ADMIN_PASSWORD) {
      console.error('Informe ADMIN_PASSWORD ou SUPABASE_SERVICE_ROLE_KEY para gravar no Supabase.')
      process.exit(1)
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
    if (error) {
      console.error('Falha no login admin:', error.message)
      process.exit(1)
    }
  }

  const cliYears = process.argv
    .slice(2)
    .map((a) => Number(a))
    .filter((n) => Number.isInteger(n) && n >= 2021 && n <= 2030)
  const years = cliYears.length > 0 ? cliYears : [2021, 2022, 2023, 2024, 2025, 2026]

  // Load existing rows so we don't overwrite manual admin curation
  const { data: existingRows } = await supabase.from('duodecimo_cycles').select('*')
  const existingByYear = new Map((existingRows || []).map((r) => [r.year, r]))

  for (const year of years) {
    console.log(`\n=== Sincronizando Duodécimo & Balancetes TCE-RS: ${year} ===`)
    const [art29a, desp] = await Promise.all([extractArt29ABase(year - 1), extractCamaraDespesa(year)])

    if (!desp) {
      console.warn(`  [PULADO] Sem balancete de despesa para ${year}.`)
      continue
    }

    const prev = existingByYear.get(year)
    const curated = OFFICIAL_CURATION[year] || null

    const pct7 = art29a.base > 0 ? ((desp.expense_committed / art29a.base) * 100).toFixed(2) : 'N/A'
    console.log(
      `  Base Art. 29-A (${year - 1}): R$ ${art29a.base.toLocaleString('pt-BR')} | Teto 7%: R$ ${art29a.ceiling7.toLocaleString('pt-BR')}`
    )
    console.log(
      `  Câmara ${year} (mês ${desp.tcers_last_month}): Dotação R$ ${desp.budget_current.toLocaleString('pt-BR')} | Empenhado R$ ${desp.expense_committed.toLocaleString('pt-BR')} (${pct7}% da base) | Folha 3.1: R$ ${desp.payroll_total_31.toLocaleString('pt-BR')} (Patronal: R$ ${desp.payroll_patronal_319013.toLocaleString('pt-BR')}) | Anulação Invest. 4.4: R$ ${desp.investments_reduced.toLocaleString('pt-BR')}`
    )

    const payload = {
      year,
      prior_year_tax_revenue: art29a.tax,
      prior_year_union_transfers: art29a.union,
      prior_year_state_transfers: art29a.state,
      art29a_base_revenue: art29a.base,
      art29a_ceiling_7pct: art29a.ceiling7,
      ...desp,
      // Preserve admin edits if already present; otherwise apply official curated facts
      reallocation_notes: prev?.reallocation_notes || curated?.reallocation_notes || null,
      duodecimo_transferred: prev?.duodecimo_transferred ?? curated?.duodecimo_transferred ?? null,
      amount_returned_total: prev?.amount_returned_total ?? curated?.amount_returned_total ?? null,
      amount_returned_yearend: prev?.amount_returned_yearend ?? curated?.amount_returned_yearend ?? null,
      return_status: prev?.return_status || curated?.return_status || 'estimado_tcers',
      return_date: prev?.return_date || curated?.return_date || null,
      return_deadline: prev?.return_deadline || curated?.return_deadline || `${year + 1}-01-10`,
      return_oficio: prev?.return_oficio || curated?.return_oficio || null,
      political_suggestion: prev?.political_suggestion || curated?.political_suggestion || null,
      legal_references:
        Array.isArray(prev?.legal_references) && prev.legal_references.length > 0
          ? prev.legal_references
          : curated?.legal_references || [],
      official_source_url: prev?.official_source_url || curated?.official_source_url || 'https://dados.tce.rs.gov.br',
      notes: prev?.notes || curated?.notes || null,
      synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const { error } = await supabase.from('duodecimo_cycles').upsert(payload, { onConflict: 'year' })
    if (error) {
      console.error(`  [ERRO] Falha ao salvar ${year}:`, error.message)
    } else {
      console.log(`  [OK] Ciclo ${year} gravado no Supabase.`)
    }
  }

  // Seed initial honest 2025 trace if none exists yet
  const { data: traces2025 } = await supabase.from('duodecimo_traces').select('id').eq('cycle_year', 2025)
  if (!traces2025 || traces2025.length === 0) {
    const { error: traceErr } = await supabase.from('duodecimo_traces').insert({
      cycle_year: 2025,
      step_status: 'aguardando_lei',
      title: 'Retorno Total de 2025 ao Caixa Único do Tesouro Municipal',
      credit_type: 'caixa_unico',
      credit_amount: 921327.32,
      matched_suggestion: null,
      destination_summary:
        'Devolução oficial de R$ 921.327,32 (sendo R$ 662.608,54 na solenidade de 29/12/2025). A Presidência da Câmara apresentou indicação política para a Capela Velatória Municipal, mas pela CF (Art. 168 §2º) e LDO o recurso entra livre no Caixa Único da Prefeitura. Aguardando vínculo com eventual Lei de Crédito Adicional e Empenho na Prefeitura (TCE-RS 58300).',
      source_url: 'https://www.camarasg.rs.gov.br',
    })
    if (!traceErr) {
      console.log('\n[OK] Rastreio inicial de 2025 criado em duodecimo_traces.')
    }
  }

  console.log('\nSincronização TCE-RS Duodécimo concluída!')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
