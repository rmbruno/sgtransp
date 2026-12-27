import { classifyPropositionCategory, normalizeName } from './format'
import type { Councilor } from '../types/database'

/**
 * Lightweight RFC-4180 CSV parser supporting both ',' and ';' delimiters
 * (Brazilian transparency portals frequently export semicolon-separated CSVs).
 */
export function parseCSV(text: string): Record<string, string>[] {
  const cleanText = text.replace(/^\uFEFF/, '').trim()
  if (!cleanText) return []

  const firstLine = cleanText.split(/\r?\n/)[0] || ''
  const semicolonCount = (firstLine.match(/;/g) || []).length
  const commaCount = (firstLine.match(/,/g) || []).length
  const delimiter = semicolonCount >= commaCount ? ';' : ','

  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i]
    const next = cleanText[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim())
      currentField = ''
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++
      currentRow.push(currentField.trim())
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow)
      }
      currentRow = []
      currentField = ''
    } else {
      currentField += ch
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow)
    }
  }

  if (rows.length < 2) return []
  const headers = rows[0].map((h) => normalizeName(h))

  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? ''
    })
    return obj
  })
}

export function parseBRLNumber(raw: string | number | undefined): number {
  if (typeof raw === 'number') return raw
  if (!raw) return 0
  const cleaned = String(raw)
    .replace(/R\$/gi, '')
    .replace(/\s/g, '')
    .trim()
  // Handle Brazilian 1.234,56 vs US 1234.56
  if (cleaned.includes(',')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.')
    const num = Number(normalized)
    return Number.isFinite(num) ? num : 0
  }
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : 0
}

export function parseDateISO(raw: string | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
  const br = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (br) return `${br[3]}-${br[2]}-${br[1]}`
  return null
}

export function matchCouncilorId(
  rawName: string,
  councilors: Pick<Councilor, 'id' | 'full_name' | 'parliamentary_name'>[],
  aliases: { councilor_id: string; alias_name: string }[] = []
): string | null {
  const target = normalizeName(rawName)
  if (!target) return null

  const aliasHit = aliases.find((a) => normalizeName(a.alias_name) === target)
  if (aliasHit) return aliasHit.councilor_id

  const exactHit = councilors.find(
    (c) => normalizeName(c.full_name) === target || normalizeName(c.parliamentary_name) === target
  )
  if (exactHit) return exactHit.id

  const partialHit = councilors.find((c) => {
    const fn = normalizeName(c.full_name)
    const pn = normalizeName(c.parliamentary_name)
    return target.includes(pn) || fn.includes(target)
  })
  return partialHit?.id ?? null
}

function pickField(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const norm = normalizeName(k)
    if (row[norm] !== undefined && row[norm] !== '') return row[norm]
  }
  return ''
}

export function mapCsvRowToDiaria(
  row: Record<string, string>,
  councilors: Pick<Councilor, 'id' | 'full_name' | 'parliamentary_name'>[],
  aliases: { councilor_id: string; alias_name: string }[] = []
) {
  const beneficiaryName = pickField(row, [
    'beneficiario',
    'nome',
    'servidor',
    'favorecido',
    'vereador',
    'beneficiary_name',
  ])
  if (!beneficiaryName) return null

  const role = pickField(row, ['cargo', 'funcao', 'beneficiary_role']) || 'Servidor'
  const councilorId = matchCouncilorId(beneficiaryName, councilors, aliases)
  const roleLower = role.toLowerCase()
  const beneficiaryType: 'vereador' | 'assessor' | 'servidor' =
    councilorId || roleLower.includes('vereador')
      ? 'vereador'
      : roleLower.includes('assessor')
      ? 'assessor'
      : 'servidor'

  const departureDate = parseDateISO(pickField(row, ['data saida', 'saida', 'inicio', 'departure_date', 'data']))
  const returnDate = parseDateISO(pickField(row, ['data retorno', 'retorno', 'fim', 'return_date']))
  const yearVal =
    Number(pickField(row, ['ano', 'year'])) ||
    (departureDate ? Number(departureDate.slice(0, 4)) : new Date().getFullYear())
  const monthVal =
    Number(pickField(row, ['mes', 'month'])) ||
    (departureDate ? Number(departureDate.slice(5, 7)) : new Date().getMonth() + 1)

  const amountPaid = parseBRLNumber(pickField(row, ['valor pago', 'valor', 'valor concedido', 'amount_paid', 'pago']))
  const amountReturned = parseBRLNumber(
    pickField(row, ['valor devolvido', 'devolvido', 'restituido', 'estorno', 'amount_returned'])
  )

  let status: 'aprovada' | 'pendente' | 'devolvida_parcial' | 'devolvida_integral' | 'irregular' = 'aprovada'
  const rawStatus = normalizeName(pickField(row, ['status', 'situacao', 'prestacao']))
  if (amountReturned > 0 && amountReturned >= amountPaid && amountPaid > 0) {
    status = 'devolvida_integral'
  } else if (amountReturned > 0) {
    status = 'devolvida_parcial'
  } else if (rawStatus.includes('pend')) {
    status = 'pendente'
  } else if (rawStatus.includes('irreg')) {
    status = 'irregular'
  }

  const destination = pickField(row, ['destino', 'cidade', 'local', 'destination']) || 'Não informado'
  const purpose = pickField(row, ['motivo', 'finalidade', 'objetivo', 'historico', 'purpose']) || 'Viagem oficial'
  const ordinance = pickField(row, ['portaria', 'ato', 'empenho', 'ordinance_number']) || null
  const sourceUrl = pickField(row, ['url', 'link', 'fonte', 'source_url']) || 'https://www.camarasg.rs.gov.br/'

  const externalHash = `${yearVal}-${monthVal}-${normalizeName(beneficiaryName)}-${ordinance || destination}-${amountPaid}`

  return {
    councilor_id: councilorId,
    beneficiary_name: beneficiaryName,
    beneficiary_role: role,
    beneficiary_type: beneficiaryType,
    year: yearVal,
    month: Math.min(12, Math.max(1, monthVal)),
    departure_date: departureDate,
    return_date: returnDate,
    days_count: parseBRLNumber(pickField(row, ['dias', 'quantidade', 'days_count'])) || 1,
    destination,
    purpose,
    ordinance_number: ordinance,
    amount_paid: amountPaid,
    amount_returned: amountReturned,
    accountability_status: status,
    source_url: sourceUrl,
    external_hash: externalHash,
  }
}

export function mapCsvRowToProposition(
  row: Record<string, string>,
  legislatureId: string,
  councilors: Pick<Councilor, 'id' | 'full_name' | 'parliamentary_name'>[],
  aliases: { councilor_id: string; alias_name: string }[] = []
) {
  const summary = pickField(row, ['ementa', 'resumo', 'assunto', 'descricao', 'summary'])
  if (!summary) return null

  const authorName = pickField(row, ['autor', 'vereador', 'proponente', 'author_name']) || 'Mesa / Executivo'
  const councilorId = matchCouncilorId(authorName, councilors, aliases)
  const propType = pickField(row, ['tipo', 'especie', 'proposition_type']) || 'Projeto de Lei'
  const number = pickField(row, ['numero', 'num', 'number']) || 'S/N'
  const presentationDate = parseDateISO(pickField(row, ['data', 'data protocolo', 'presentation_date']))
  const year =
    Number(pickField(row, ['ano', 'year'])) ||
    (presentationDate ? Number(presentationDate.slice(0, 4)) : new Date().getFullYear())
  const neighborhood = pickField(row, ['bairro', 'localidade', 'neighborhood']) || null
  const rawStatus = normalizeName(pickField(row, ['situacao', 'status', 'tramitacao']))

  let status:
    | 'em_tramitacao'
    | 'aprovado'
    | 'sancionado'
    | 'promulgado'
    | 'rejeitado'
    | 'arquivado'
    | 'retirado' = 'em_tramitacao'
  if (rawStatus.includes('sancion')) status = 'sancionado'
  else if (rawStatus.includes('promulg')) status = 'promulgado'
  else if (rawStatus.includes('aprov')) status = 'aprovado'
  else if (rawStatus.includes('rejeit')) status = 'rejeitado'
  else if (rawStatus.includes('arquiv')) status = 'arquivado'
  else if (rawStatus.includes('retir')) status = 'retirado'

  const isEnacted = status === 'sancionado' || status === 'promulgado' || status === 'aprovado'
  const sourceUrl = pickField(row, ['url', 'link', 'fonte', 'source_url']) || 'https://www.camarasg.rs.gov.br/'
  const externalId =
    pickField(row, ['id', 'codigo', 'external_id']) ||
    `${year}-${normalizeName(propType)}-${number}-${normalizeName(authorName).slice(0, 20)}`

  return {
    legislature_id: legislatureId,
    councilor_id: councilorId,
    author_name: authorName,
    external_id: externalId,
    proposition_type: propType,
    category: classifyPropositionCategory(propType),
    number,
    year,
    presentation_date: presentationDate,
    summary,
    neighborhood,
    status,
    is_enacted: isEnacted,
    source_url: sourceUrl,
  }
}

function classifyEmploymentType(
  rawType: string,
  roleTitle: string,
  isCouncilor: boolean
): 'vereador' | 'comissionado' | 'efetivo' | 'estagiario' | 'cedido' {
  const combined = `${rawType} ${roleTitle}`.toLowerCase()
  if (isCouncilor || combined.includes('vereador') || combined.includes('agente politico')) return 'vereador'
  if (combined.includes('estagi')) return 'estagiario'
  if (combined.includes('cedid')) return 'cedido'
  if (combined.includes('comiss') || combined.includes('assessor') || combined.includes('cc')) return 'comissionado'
  return 'efetivo'
}

export function mapCsvRowToPayroll(
  row: Record<string, string>,
  councilors: Pick<Councilor, 'id' | 'full_name' | 'parliamentary_name'>[],
  aliases: { councilor_id: string; alias_name: string }[] = []
) {
  const personName = pickField(row, ['nome', 'servidor', 'funcionario', 'person_name'])
  if (!personName) return null

  const roleTitle = pickField(row, ['cargo', 'funcao', 'role_title']) || 'Servidor'
  const department = pickField(row, ['lotacao', 'setor', 'gabinete', 'department']) || null
  const rawType = pickField(row, ['vinculo', 'tipo', 'regime', 'employment_type'])

  const directCouncilorId = matchCouncilorId(personName, councilors, aliases)
  const cabinetCouncilorId =
    directCouncilorId ||
    matchCouncilorId(pickField(row, ['vereador', 'gabinete_vereador', 'gabinete']) || department || '', councilors, aliases)

  const employmentType = classifyEmploymentType(rawType, roleTitle, Boolean(directCouncilorId))
  const year = Number(pickField(row, ['ano', 'year'])) || new Date().getFullYear()
  const month = Math.min(12, Math.max(1, Number(pickField(row, ['mes', 'month'])) || new Date().getMonth() + 1))

  const grossSalary = parseBRLNumber(pickField(row, ['bruto', 'salario bruto', 'remuneracao bruta', 'proventos', 'gross_salary']))
  const deductions = parseBRLNumber(pickField(row, ['descontos', 'deducoes', 'deductions']))
  const netRaw = pickField(row, ['liquido', 'salario liquido', 'remuneracao liquida', 'net_salary'])
  const netSalary = netRaw ? parseBRLNumber(netRaw) : Math.max(grossSalary - deductions, 0)
  const sourceUrl = pickField(row, ['url', 'link', 'fonte', 'source_url']) || 'https://www.camarasg.rs.gov.br/'

  const externalHash = `${year}-${month}-${normalizeName(personName)}-${normalizeName(roleTitle)}-${grossSalary}`

  return {
    councilor_id: cabinetCouncilorId,
    person_name: personName,
    role_title: roleTitle,
    employment_type: employmentType,
    department,
    year,
    month,
    gross_salary: grossSalary,
    deductions,
    net_salary: netSalary,
    source_url: sourceUrl,
    external_hash: externalHash,
  }
}

export function mapCsvRowToStaff(
  row: Record<string, string>,
  councilors: Pick<Councilor, 'id' | 'full_name' | 'parliamentary_name'>[],
  aliases: { councilor_id: string; alias_name: string }[] = []
) {
  const fullName = pickField(row, ['nome', 'servidor', 'assessor', 'full_name'])
  if (!fullName) return null

  const roleTitle = pickField(row, ['cargo', 'funcao', 'role_title']) || 'Assessor Parlamentar'
  const department = pickField(row, ['gabinete', 'lotacao', 'setor', 'department']) || null
  const rawCouncilor = pickField(row, ['vereador', 'gabinete_vereador']) || department || ''
  const councilorId = matchCouncilorId(rawCouncilor, councilors, aliases)
  const rawType = pickField(row, ['vinculo', 'tipo', 'employment_type']) || 'comissionado'
  const employmentType = classifyEmploymentType(rawType, roleTitle, false)

  return {
    councilor_id: councilorId,
    full_name: fullName,
    role_title: roleTitle,
    employment_type: employmentType,
    department,
    appointment_ordinance: pickField(row, ['portaria', 'ato', 'appointment_ordinance']) || null,
    start_date: parseDateISO(pickField(row, ['inicio', 'data_inicio', 'nomeacao', 'start_date'])),
    is_active: normalizeName(pickField(row, ['ativo', 'status'])) !== 'inativo',
    source_url: pickField(row, ['url', 'link', 'fonte', 'source_url']) || 'https://www.camarasg.rs.gov.br/',
  }
}
