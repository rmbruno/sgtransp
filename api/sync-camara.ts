import { createClient } from '@supabase/supabase-js'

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

function normalize(str = ''): string {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function classifyCategory(contract = ''): 'normativa' | 'fiscalizacao' | 'homenagem' | 'expediente' {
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
  const year = dateStr && /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : new Date().getFullYear()
  return { number: 'S/N', year }
}

async function fetchJsonWeb(baseUrl: string, token: string, call: string, extra = '') {
  const url = `${baseUrl}?keysoft=${encodeURIComponent(token)}&call=${encodeURIComponent(call)}${extra}`
  const resp = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'SGTransparencia/1.0' },
  })
  if (!resp.ok) throw new Error(`HTTP ${resp.status} em call=${call}`)
  const txt = await resp.text()
  if (!txt.trim()) return []
  const parsed = JSON.parse(txt)
  return Array.isArray(parsed) ? parsed : []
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
    return res.status(500).json({ error: 'Configure SUPABASE_SERVICE_ROLE_KEY na Vercel.' })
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
    if (!userData?.user) return res.status(401).json({ error: 'Sessão inválida.' })

    const { data: adminRow } = await adminClient
      .from('admin_users')
      .select('user_id')
      .eq('user_id', userData.user.id)
      .eq('is_active', true)
      .maybeSingle()

    if (!adminRow) return res.status(403).json({ error: 'Permissão administrativa obrigatória.' })
    triggeredBy = userData.user.id
  }

  try {
    const [{ data: apiCfgRow }, { data: leg }, { data: councilors }, { data: aliases }] =
      await Promise.all([
        adminClient.from('system_settings').select('value').eq('key', 'camara_api').maybeSingle(),
        adminClient.from('legislatures').select('id').eq('is_current', true).single(),
        adminClient.from('councilors').select('id, full_name, parliamentary_name'),
        adminClient.from('person_aliases').select('councilor_id, alias_name'),
      ])

    const cfg = (apiCfgRow?.value || {}) as Record<string, unknown>
    const baseUrl = String(
      cfg.base_url || 'https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php'
    )
    const token = String(cfg.token || process.env.CAMARA_API_TOKEN || '').trim()

    if (!token) {
      return res.status(400).json({
        error: 'Token keysoft da Câmara não configurado em /admin → Configurações.',
      })
    }
    if (!leg?.id) throw new Error('Legislatura atual não encontrada.')

    const tipos = await fetchJsonWeb(baseUrl, token, 'proposicoes_tipos')
    const tipoMap = new Map(tipos.map((t: any) => [String(t.contract), String(t.titulo)]))

    // Fetch official São Gabriel neighborhoods from jsonweb + canonical rules with anti-false-positive matching
    const STRICT_PATTERNS: Array<{ name: string; patterns: RegExp[] }> = [
      {
        name: 'Centro',
        patterns: [/\bbairro\s+centro\b/, /\bno\s+centro\s+da\s+cidade\b/, /\barea\s+central\b/, /\bregiao\s+central\b/, /\bcalcadao\b/],
      },
      { name: 'Independência', patterns: [/\bbairro\s+independencia\b/, /\bvila\s+independencia\b/, /\bno\s+independencia\b/] },
      { name: 'Bairro Brasil', patterns: [/\bbairro\s+brasil\b/, /\bvila\s+brasil\b/] },
      { name: 'Prado', patterns: [/\bbairro\s+prado\b/, /\bvila\s+prado\b/, /\bno\s+prado\b/] },
      { name: 'Santo Antônio', patterns: [/\bbairro\s+santo\s+antonio\b/, /\bvila\s+santo\s+antonio\b/] },
      { name: 'Mato Grosso', patterns: [/\bbairro\s+mato\s+grosso\b/, /\bvila\s+mato\s+grosso\b/, /\bno\s+mato\s+grosso\b/] },
      { name: 'Fortaleza', patterns: [/\bbairro\s+fortaleza\b/, /\bvila\s+fortaleza\b/, /\bregiao\s+da\s+fortaleza\b/] },
      { name: 'Vacacaí', patterns: [/\blocalidade\s+(de\s+|do\s+)?vacacai\b/, /\bpasso\s+do\s+vacacai\b/, /\bdistrito\s+(de\s+|do\s+)?vacacai\b/] },
    ]
    const STRICT_NORMS = new Set(STRICT_PATTERNS.map((s) => normalize(s.name)))
    const CANONICAL_BASE = [
      'Bom Fim', 'Élbio Vargas', 'Passo da Lagoa', 'Vila Rocha', 'São Clemente',
      'Santa Clara', 'Medianeira', 'Menino Jesus', 'Vila Mariana', 'Três de Outubro',
      'Bela Vista', 'Santa Helena', 'Vila Maria', 'Cohab', 'Esplanada', 'Vila Nova',
      'Jardim das Hortênsias', 'Vila Militar', 'Beira Rio', 'Cazuza Ferreira',
      'Tiaraju', 'Batovi', 'Pau Fincado',
    ]

    const bairrosRaw = await fetchJsonWeb(baseUrl, token, 'bairros').catch(() => [])
    const combinedNames = new Map<string, string>()
    for (const cName of CANONICAL_BASE) combinedNames.set(normalize(cName), cName)
    for (const b of bairrosRaw) {
      const name = String(b.nome || b.titulo || b.bairro || '').trim()
      const n = normalize(name)
      if (n.length >= 4 && !STRICT_NORMS.has(n) && n !== 'brasil' && !combinedNames.has(n)) {
        combinedNames.set(n, name)
      }
    }

    const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const bairroMatchers = Array.from(combinedNames.entries())
      .sort((a, b) => b[0].length - a[0].length)
      .map(([norm, name]) => ({ name, rx: new RegExp(`\\b${escapeRx(norm)}\\b`) }))

    const detectNeighborhood = (text: string): string | null => {
      const n = normalize(text)
      for (const s of STRICT_PATTERNS) {
        if (s.patterns.some((rx) => rx.test(n))) return s.name
      }
      for (const b of bairroMatchers) {
        if (b.rx.test(n)) return b.name
      }
      if (/\b(zona rural|area rural|estrada rural|estradas rurais|interior do municipio|no interior)\b/.test(n)) {
        return 'Zona Rural / Interior'
      }
      return null
    }

    const rowsToUpsert: Record<string, unknown>[] = []
    const absenceRows: Record<string, unknown>[] = []
    const seenIds = new Set<string>()

    for (const contract of PRIORITY_TYPES) {
      const label = tipoMap.get(contract) || contract.replace(/-/g, ' ')
      for (let page = 1; page <= 2; page++) {
        const items = await fetchJsonWeb(
          baseUrl,
          token,
          'proposicoes',
          `&tipo=${encodeURIComponent(contract)}&pagina=${page}`
        )
        if (!items || items.length === 0) break

        let hasCurrent = false
        for (const item of items) {
          const dtIso = item.data ? String(item.data).slice(0, 10) : null
          const { number, year } = parseNumberAndYear(item.titulo, item.data)
          if (year < 2025) continue
          hasCurrent = true

          const summary = String(item.ementa || item.titulo || '').replace(/\s+/g, ' ').trim()
          if (!summary) continue

          const author = String(item.autoria || 'Mesa / Executivo').trim()
          const target = normalize(author)
          const aliasHit = (aliases || []).find((a) => normalize(a.alias_name) === target)
          const councilorId =
            aliasHit?.councilor_id ||
            (councilors || []).find((c) => {
              const pn = normalize(c.parliamentary_name).replace(/\(.*?\)/g, '').trim()
              const fn = normalize(c.full_name)
              return target === fn || target === pn || (pn.length >= 6 && target.includes(pn))
            })?.id ||
            null

          const idMatch = String(item.link || '').match(/\/(\d+)(?:#|$)/)
          const extId = idMatch ? `camarasg-${idMatch[1]}` : `camarasg-${year}-${contract}-${number}`
          if (!seenIds.has(extId)) {
            seenIds.add(extId)
            rowsToUpsert.push({
              legislature_id: leg.id,
              councilor_id: councilorId,
              author_name: author,
              external_id: extId,
              proposition_type: label,
              category: classifyCategory(contract),
              number,
              year,
              presentation_date: dtIso,
              summary,
              neighborhood: detectNeighborhood(summary),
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
              legislature_id: leg.id,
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
        if (!hasCurrent) break
      }
    }

    // Preserve manually curated / AI-enriched neighborhoods already stored in DB
    const extIds = rowsToUpsert.map((r) => String(r.external_id))
    const existingNeighborhoodByExtId = new Map<string, string>()
    for (let i = 0; i < extIds.length; i += 200) {
      const { data: existingRows } = await adminClient
        .from('propositions')
        .select('external_id, neighborhood')
        .in('external_id', extIds.slice(i, i + 200))
        .not('neighborhood', 'is', null)
      for (const row of existingRows || []) {
        if (row.external_id && row.neighborhood) {
          existingNeighborhoodByExtId.set(String(row.external_id), String(row.neighborhood))
        }
      }
    }
    for (const row of rowsToUpsert) {
      const existing = existingNeighborhoodByExtId.get(String(row.external_id))
      if (existing) {
        row.neighborhood = existing
      }
    }

    for (let i = 0; i < rowsToUpsert.length; i += 200) {
      const { error } = await adminClient
        .from('propositions')
        .upsert(rowsToUpsert.slice(i, i + 200), { onConflict: 'external_id' })
      if (error) throw error
    }

    const uniqueAbsences = Array.from(
      new Map(
        absenceRows.map((r) => [`${r.councilor_id}-${r.session_date}-${r.session_type}`, r])
      ).values()
    )
    for (let i = 0; i < uniqueAbsences.length; i += 200) {
      const { error } = await adminClient
        .from('session_attendance')
        .upsert(uniqueAbsences.slice(i, i + 200), {
          onConflict: 'councilor_id,session_date,session_type',
        })
      if (error) throw error
    }

    // Cross-reference enacted laws from jsonweb (call=legislacoes_tipos + legislacoes)
    let lawsMatched = 0
    try {
      const legTipos = await fetchJsonWeb(baseUrl, token, 'legislacoes_tipos').catch(() => [])
      const targetLegContracts = legTipos
        .map((t: any) => ({ contract: String(t.contract || ''), titulo: String(t.titulo || '') }))
        .filter((t: any) => /lei|emenda|resoluc|decreto/i.test(t.contract || t.titulo))
        .slice(0, 6)

      const enactedItems: { num: string; year: number; date: string | null; normEmenta: string; link: string; isPromulgated: boolean }[] = []
      for (const lt of targetLegContracts) {
        const items = await fetchJsonWeb(
          baseUrl,
          token,
          'legislacoes',
          `&tipo=${encodeURIComponent(lt.contract)}&pagina=1`
        ).catch(() => [])
        for (const it of items) {
          const { number: lNum, year: lYear } = parseNumberAndYear(it.titulo, it.data)
          if (lYear < 2024) continue
          const ementa = normalize(it.ementa || it.titulo || '')
          if (ementa.length < 25) continue
          enactedItems.push({
            num: `${lt.titulo || 'Lei'} nº ${lNum}/${lYear}`,
            year: lYear,
            date: it.data ? String(it.data).slice(0, 10) : null,
            normEmenta: ementa,
            link: it.link ? String(it.link) : 'https://www.camarasg.rs.gov.br/',
            isPromulgated: /emenda|resoluc|decreto/i.test(lt.contract || lt.titulo),
          })
        }
      }

      if (enactedItems.length > 0) {
        const { data: normProps } = await adminClient
          .from('propositions')
          .select('id, year, summary, status')
          .eq('category', 'normativa')
          .gte('year', 2024)
          .limit(600)

        for (const p of normProps || []) {
          const pNorm = normalize(p.summary)
          if (pNorm.length < 25) continue
          const pKey = pNorm.slice(0, 75)
          const hit = enactedItems.find(
            (e) =>
              Math.abs(e.year - Number(p.year)) <= 1 &&
              (e.normEmenta.includes(pKey) || pNorm.includes(e.normEmenta.slice(0, 75)))
          )
          if (hit) {
            const { error: lawUpdErr } = await adminClient
              .from('propositions')
              .update({
                status: hit.isPromulgated ? 'promulgado' : 'sancionado',
                is_enacted: true,
                enacted_law_number: hit.num,
                enacted_law_date: hit.date,
                enacted_law_url: hit.link,
              })
              .eq('id', p.id)
            if (!lawUpdErr) lawsMatched++
          }
        }
      }
    } catch {
      // Non-fatal: keep propositions synced even if legislacoes endpoint varies
    }

    await adminClient.from('sync_logs').insert({
      source_name: isCron ? 'camara_jsonweb_cron' : 'camara_jsonweb_proposicoes',
      status: 'success',
      records_processed: rowsToUpsert.length + uniqueAbsences.length + lawsMatched,
      records_inserted: rowsToUpsert.length + uniqueAbsences.length,
      triggered_by: triggeredBy,
      finished_at: new Date().toISOString(),
    })

    return res.status(200).json({
      ok: true,
      propositions_synced: rowsToUpsert.length,
      absences_synced: uniqueAbsences.length,
      laws_matched: lawsMatched,
      types_checked: PRIORITY_TYPES.length,
    })
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao sincronizar API da Câmara.',
    })
  }
}
