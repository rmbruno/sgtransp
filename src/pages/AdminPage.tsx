import { useEffect, useState, type FormEvent } from 'react'
import {
  ShieldCheck,
  Upload,
  Settings,
  History,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Download,
  Cpu,
  PlusCircle,
  Building2,
  Trash2,
  RefreshCw,
  CalendarCheck,
  Sparkles,
  Megaphone,
  Landmark,
  MapPin,
  FileSearch,
} from 'lucide-react'
import { AdminVozDaRuaTab } from '../components/AdminVozDaRuaTab'
import { AdminDuodecimoTab } from '../components/AdminDuodecimoTab'
import { AdminBairrosTab } from '../components/AdminBairrosTab'
import { AdminPortariasTab } from '../components/AdminPortariasTab'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import {
  mapCsvRowToDiaria,
  mapCsvRowToPayroll,
  mapCsvRowToProposition,
  mapCsvRowToStaff,
  parseCSV,
} from '../lib/camaraImporter'
import { extractTextFromPdf } from '../lib/pdfText'
import type { Commission, Councilor, PersonAlias, StaffMember, SyncLog, SystemSetting } from '../types/database'
import { formatDateBR } from '../lib/format'

interface CommissionMemberAdminRow {
  id: string
  role: string
  commissions: { name: string; acronym: string | null } | null
  councilors: { parliamentary_name: string } | null
}

type ImportTarget = 'diarias' | 'propositions' | 'payroll' | 'staff'

export function AdminPage() {
  const { session, user, adminProfile, isAdmin, loading, signIn, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [tab, setTab] = useState<'autonomo' | 'voz_da_rua' | 'bairros' | 'duodecimo' | 'portarias' | 'sessoes' | 'ia' | 'importar' | 'estrutura' | 'cadastro' | 'config' | 'logs'>('autonomo')
  const [syncYears, setSyncYears] = useState<number[]>([2024, 2025, 2026])
  const [syncingAuto, setSyncingAuto] = useState(false)

  // Sessions & Attendance form state
  const [sessionForm, setSessionForm] = useState({
    session_number: '',
    session_type: 'ordinaria',
    session_date: new Date().toISOString().slice(0, 10),
    summary: '',
    minutes_url: '',
    video_url: '',
  })
  const [rollCall, setRollCall] = useState<Record<string, { status: string; justification: string }>>({})
  const [savingSession, setSavingSession] = useState(false)
  const [minutesText, setMinutesText] = useState('')
  const [parsingMinutes, setParsingMinutes] = useState(false)
  const [organogramaText, setOrganogramaText] = useState('')
  const [parsingOrganograma, setParsingOrganograma] = useState(false)
  const [syncingCamara, setSyncingCamara] = useState(false)

  // NVIDIA AI analyzer state
  const [aiPendingCount, setAiPendingCount] = useState(0)
  const [aiAnalyzedCount, setAiAnalyzedCount] = useState(0)
  const [runningAi, setRunningAi] = useState(false)
  const [aiProgress, setAiProgress] = useState<string | null>(null)
  const [quickProp, setQuickProp] = useState({
    councilor_id: '',
    proposition_type: 'Projeto de Lei',
    number: '',
    year: String(new Date().getFullYear()),
    summary: '',
    neighborhood: '',
  })
  const [councilors, setCouncilors] = useState<Councilor[]>([])
  const [commissions, setCommissions] = useState<Commission[]>([])
  const [commissionMembers, setCommissionMembers] = useState<CommissionMemberAdminRow[]>([])
  const [staffList, setStaffList] = useState<StaffMember[]>([])
  const [linkStaffForm, setLinkStaffForm] = useState<{
    staff_id: string
    councilor_id: string
    assignment_type: 'gabinete' | 'orgao_presidido' | 'indicacao_setor' | 'setor_casa'
    ordinance: string
  }>({ staff_id: '', councilor_id: '', assignment_type: 'indicacao_setor', ordinance: '' })
  const [aliases, setAliases] = useState<PersonAlias[]>([])
  const [legislatureId, setLegislatureId] = useState<string>('')
  const [logs, setLogs] = useState<SyncLog[]>([])
  const [settings, setSettings] = useState<Record<string, SystemSetting>>({})
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)

  // CSV Import state
  const [importTarget, setImportTarget] = useState<ImportTarget>('diarias')
  const [importing, setImporting] = useState(false)

  // Quick manual Diária form
  const [manualDiaria, setManualDiaria] = useState({
    councilor_id: '',
    beneficiary_name: '',
    beneficiary_role: 'Vereador',
    destination: '',
    purpose: '',
    departure_date: new Date().toISOString().slice(0, 10),
    ordinance_number: '',
    amount_paid: '',
    amount_returned: '0',
  })

  // Phase 2 forms: Commission Member, Staff/Advisor, Alias
  const [cmForm, setCmForm] = useState({ commission_id: '', councilor_id: '', role: 'membro' })
  const [staffForm, setStaffForm] = useState({
    councilor_id: '',
    full_name: '',
    role_title: 'Assessor Parlamentar',
    appointment_ordinance: '',
  })
  const [aliasForm, setAliasForm] = useState({ councilor_id: '', alias_name: '' })

  // Settings form
  const [camaraToken, setCamaraToken] = useState('')
  const [camaraUrl, setCamaraUrl] = useState('https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php')
  const [nvidiaModel, setNvidiaModel] = useState('qwen/qwen4-35b-a3b')
  const [nvidiaRpm, setNvidiaRpm] = useState(40)

  async function loadAdminData() {
    const [legRes, cRes, cmRes, cmmRes, stRes, alRes, logRes, setRes, propStatsRes] = await Promise.all([
      supabase.from('legislatures').select('id').eq('is_current', true).maybeSingle(),
      supabase.from('councilors').select('*').order('parliamentary_name'),
      supabase.from('commissions').select('*').eq('is_active', true).order('name'),
      supabase
        .from('commission_members')
        .select('id, role, commissions(name, acronym), councilors(parliamentary_name)'),
      supabase.from('staff_members').select('*').eq('is_active', true).order('full_name'),
      supabase.from('person_aliases').select('*').order('alias_name'),
      supabase.from('sync_logs').select('*').order('started_at', { ascending: false }).limit(20),
      supabase.from('system_settings').select('*'),
      supabase.from('propositions').select('id, ai_analyzed_at'),
    ])

    if (legRes.data?.id) setLegislatureId(legRes.data.id)
    const cList = (cRes.data as Councilor[]) || []
    setCouncilors(cList)
    setRollCall((prev) => {
      const next = { ...prev }
      for (const c of cList) {
        if (!next[c.id]) next[c.id] = { status: 'presente', justification: '' }
      }
      return next
    })
    const pStats = propStatsRes.data || []
    setAiAnalyzedCount(pStats.filter((p) => Boolean(p.ai_analyzed_at)).length)
    setAiPendingCount(pStats.filter((p) => !p.ai_analyzed_at).length)
    setCommissions((cmRes.data as Commission[]) || [])
    setCommissionMembers((cmmRes.data as unknown as CommissionMemberAdminRow[]) || [])
    setStaffList((stRes.data as StaffMember[]) || [])
    setAliases((alRes.data as PersonAlias[]) || [])
    setLogs((logRes.data as SyncLog[]) || [])

    const map: Record<string, SystemSetting> = {}
    ;((setRes.data as SystemSetting[]) || []).forEach((s) => {
      map[s.key] = s
    })
    setSettings(map)

    const apiCfg = map.camara_api?.value as Record<string, unknown> | undefined
    if (apiCfg) {
      setCamaraToken(String(apiCfg.token || ''))
      setCamaraUrl(String(apiCfg.base_url || 'https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php'))
    }
    const aiCfg = map.ai_nvidia?.value as Record<string, unknown> | undefined
    if (aiCfg) {
      setNvidiaModel(String(aiCfg.model || 'meta/llama-3.3-70b-instruct'))
      setNvidiaRpm(Number(aiCfg.rate_limit_rpm || 40))
    }
  }

  useEffect(() => {
    if (isAdmin) {
      loadAdminData()
    }
  }, [isAdmin])

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setAuthError(null)
    setSubmitting(true)
    const { error } = await signIn(email, password)
    if (error) setAuthError(error)
    setSubmitting(false)
  }

  async function handlePdfMinutesUpload(file: File | undefined) {
    if (!file) return
    setParsingMinutes(true)
    setFeedback(null)
    try {
      const extracted = await extractTextFromPdf(file)
      if (!extracted || extracted.length < 40) {
        throw new Error('Não foi possível extrair texto deste PDF (verifique se não é um PDF escaneado como imagem).')
      }
      setMinutesText(extracted)
      await runMinutesAiParser(extracted)
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao ler PDF da ata.' })
      setParsingMinutes(false)
    }
  }

  async function runMinutesAiParser(textOverride?: string) {
    const payloadText = (textOverride ?? minutesText).trim()
    if (!session?.access_token || payloadText.length < 40) {
      setFeedback({ type: 'err', msg: 'Envie o PDF ou cole o texto da ata (mínimo 40 caracteres).' })
      return
    }
    setParsingMinutes(true)
    setFeedback(null)
    try {
      const fnUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-session-minutes`
      const resp = await fetch(fnUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ text: payloadText }),
      })
      const json = await resp.json().catch(() => null)
      if (!resp.ok || !json?.ok || !json?.data) {
        throw new Error(json?.error || `Erro HTTP ${resp.status} ao analisar ata.`)
      }
      const d = json.data
      setSessionForm((prev) => ({
        ...prev,
        session_number: d.session_number ? String(d.session_number) : prev.session_number,
        session_type: ['ordinaria', 'extraordinaria', 'solene', 'audiencia_publica'].includes(d.session_type)
          ? d.session_type
          : prev.session_type,
        session_date: d.session_date && /^\d{4}-\d{2}-\d{2}$/.test(d.session_date) ? d.session_date : prev.session_date,
        summary: d.summary ? String(d.summary) : prev.summary,
      }))

      if (Array.isArray(d.attendance)) {
        setRollCall((prev) => {
          const next = { ...prev }
          for (const item of d.attendance) {
            if (item?.councilor_id && next[item.councilor_id]) {
              next[item.councilor_id] = {
                status: ['presente', 'falta_justificada', 'falta_injustificada', 'licenca'].includes(item.status)
                  ? item.status
                  : 'presente',
                justification: item.justification ? String(item.justification) : '',
              }
            }
          }
          return next
        })
      }

      setFeedback({
        type: 'ok',
        msg: 'Ata lida com sucesso pela IA NVIDIA! Confira os campos preenchidos abaixo e clique em "Salvar Sessão e Presenças".',
      })
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao analisar ata.' })
    } finally {
      setParsingMinutes(false)
    }
  }

  async function handleCamaraApiSync() {
    if (!session?.access_token) return
    setSyncingCamara(true)
    setFeedback(null)
    try {
      const resp = await fetch('/api/sync-camara', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ maxPages: 3 }),
      })
      const data = await resp.json().catch(() => null)
      if (!resp.ok || !data?.ok) {
        throw new Error(
          data?.error ||
            'Endpoint /api/sync-camara disponível após deploy na Vercel (ou rode "node scripts/sync-camara-api.mjs" localmente).'
        )
      }
      setFeedback({
        type: 'ok',
        msg: `API da Câmara sincronizada! ${data.propositions_synced} proposições carregadas (${data.types_checked} tipos consultados).`,
      })
      await loadAdminData()
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao sincronizar API da Câmara.' })
    } finally {
      setSyncingCamara(false)
    }
  }

  async function handleSaveSession(e: FormEvent) {
    e.preventDefault()
    if (!legislatureId || !sessionForm.session_number.trim()) return
    setSavingSession(true)
    setFeedback(null)
    try {
      const { data: sess, error: sErr } = await supabase
        .from('sessions')
        .upsert(
          {
            legislature_id: legislatureId,
            session_number: sessionForm.session_number.trim(),
            session_type: sessionForm.session_type,
            session_date: sessionForm.session_date,
            summary: sessionForm.summary.trim() || null,
            minutes_url: sessionForm.minutes_url.trim() || null,
            video_url: sessionForm.video_url.trim() || null,
          },
          { onConflict: 'legislature_id,session_date,session_type,session_number' }
        )
        .select('id')
        .single()
      if (sErr || !sess) throw sErr || new Error('Erro ao salvar sessão.')

      const rows = councilors.map((c) => {
        const entry = rollCall[c.id] || { status: 'presente', justification: '' }
        return {
          legislature_id: legislatureId,
          session_id: sess.id,
          councilor_id: c.id,
          session_date: sessionForm.session_date,
          session_number: sessionForm.session_number.trim(),
          session_type: sessionForm.session_type === 'audiencia_publica' ? 'extraordinaria' : sessionForm.session_type,
          status: entry.status,
          justification: entry.status === 'presente' ? null : entry.justification.trim() || null,
          minutes_url: sessionForm.minutes_url.trim() || null,
        }
      })

      const { error: aErr } = await supabase
        .from('session_attendance')
        .upsert(rows, { onConflict: 'councilor_id,session_date,session_type' })
      if (aErr) throw aErr

      setFeedback({
        type: 'ok',
        msg: `Sessão nº ${sessionForm.session_number} e chamada dos ${rows.length} vereadores salvas com sucesso!`,
      })
      setSessionForm((p) => ({ ...p, session_number: '', summary: '', minutes_url: '', video_url: '' }))
      await loadAdminData()
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao salvar sessão.' })
    } finally {
      setSavingSession(false)
    }
  }

  async function handleQuickProposition(e: FormEvent) {
    e.preventDefault()
    if (!legislatureId || !quickProp.summary.trim()) return
    setFeedback(null)
    const c = councilors.find((x) => x.id === quickProp.councilor_id)
    const { error } = await supabase.from('propositions').insert({
      legislature_id: legislatureId,
      councilor_id: c?.id || null,
      author_name: c?.parliamentary_name || 'Mesa / Executivo',
      proposition_type: quickProp.proposition_type,
      category: quickProp.proposition_type.toLowerCase().includes('louvor')
        ? 'homenagem'
        : quickProp.proposition_type.toLowerCase().includes('projeto')
        ? 'normativa'
        : 'expediente',
      number: quickProp.number.trim() || 'S/N',
      year: Number(quickProp.year) || new Date().getFullYear(),
      presentation_date: new Date().toISOString().slice(0, 10),
      summary: quickProp.summary.trim(),
      neighborhood: quickProp.neighborhood.trim() || null,
      status: 'em_tramitacao',
      source_url: 'https://www.camarasg.rs.gov.br/',
    })
    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({ type: 'ok', msg: 'Proposição cadastrada! Agora clique em "Analisar com IA NVIDIA".' })
      setQuickProp((p) => ({ ...p, number: '', summary: '', neighborhood: '' }))
      await loadAdminData()
    }
  }

  async function handleRunNvidiaAnalysis(batchSize = 5) {
    if (!session?.access_token) return
    setRunningAi(true)
    setFeedback(null)
    let totalDone = 0
    let lastModel = ''
    try {
      const fnUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyze-propositions`
      for (let i = 1; i <= batchSize; i++) {
        setAiProgress(`Analisando projeto ${i} de ${batchSize} na IA NVIDIA...`)
        const resp = await fetch(fnUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ limit: 1 }),
        })
        const data = await resp.json().catch(() => null)
        if (!resp.ok || !data?.ok) {
          throw new Error(data?.error || `Erro HTTP ${resp.status} ao executar IA NVIDIA.`)
        }
        if (data.model) lastModel = data.model
        if (data.analyzed === 0 && (!data.errors || data.errors.length === 0)) {
          break
        }
        totalDone += Number(data.analyzed || 0)
        // Strict spacing below 40 RPM
        if (i < batchSize) {
          await new Promise((r) => setTimeout(r, 1800))
        }
      }
      setFeedback({
        type: 'ok',
        msg: `IA NVIDIA concluiu a análise de ${totalDone} proposições (1 por chamada, limite seguro < 40 RPM • modelo ${lastModel || nvidiaModel}).`,
      })
      await loadAdminData()
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: `${err instanceof Error ? err.message : 'Erro ao acionar IA NVIDIA.'}${totalDone > 0 ? ` (${totalDone} já salvas)` : ''}`,
      })
      if (totalDone > 0) await loadAdminData()
    } finally {
      setAiProgress(null)
      setRunningAi(false)
    }
  }

  async function handleAutonomousSync() {
    if (!session?.access_token) return
    setSyncingAuto(true)
    setFeedback(null)
    try {
      const resp = await fetch('/api/sync-tcers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ years: syncYears, onlyDiarias: true }),
      })
      const data = await resp.json().catch(() => null)
      if (!resp.ok || !data?.ok) {
        throw new Error(
          data?.error ||
            'Endpoint /api/sync-tcers indisponível em dev local (rode "node scripts/sync-tcers.mjs" localmente ou faça deploy na Vercel).'
        )
      }
      setFeedback({
        type: 'ok',
        msg: `Sincronização autônoma concluída! ${data.diarias_synced} diárias e ${data.purchases_synced} compras atualizadas (Anos: ${(data.years_processed || []).join(', ')}).`,
      })
      await loadAdminData()
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro na sincronização autônoma.',
      })
    } finally {
      setSyncingAuto(false)
    }
  }

  async function handleCsvUpload(file: File | undefined) {
    if (!file) return
    setImporting(true)
    setFeedback(null)

    try {
      const text = await file.text()
      const rows = parseCSV(text)
      if (rows.length === 0) {
        throw new Error('Arquivo CSV vazio ou sem cabeçalho válido.')
      }

      const aliasList = aliases.map((a) => ({ councilor_id: a.councilor_id, alias_name: a.alias_name }))

      if (importTarget === 'diarias') {
        const mapped = rows
          .map((r) => mapCsvRowToDiaria(r, councilors, aliasList))
          .filter((x): x is NonNullable<typeof x> => x !== null)
        if (mapped.length === 0) throw new Error('Nenhuma linha válida de diárias encontrada.')
        const { error } = await supabase.from('diarias').upsert(mapped, { onConflict: 'external_hash' })
        if (error) throw error
        await supabase.from('sync_logs').insert({
          source_name: `csv_diarias (${file.name})`,
          status: 'success',
          records_processed: rows.length,
          records_inserted: mapped.length,
          triggered_by: user?.id,
          finished_at: new Date().toISOString(),
        })
        setFeedback({ type: 'ok', msg: `${mapped.length} registros de diárias importados com sucesso!` })
      } else if (importTarget === 'propositions') {
        if (!legislatureId) throw new Error('Legislatura atual não encontrada.')
        const mapped = rows
          .map((r) => mapCsvRowToProposition(r, legislatureId, councilors, aliasList))
          .filter((x): x is NonNullable<typeof x> => x !== null)
        if (mapped.length === 0) throw new Error('Nenhuma linha válida de proposições encontrada.')
        const { error } = await supabase.from('propositions').upsert(mapped, { onConflict: 'external_id' })
        if (error) throw error
        await supabase.from('sync_logs').insert({
          source_name: `csv_proposicoes (${file.name})`,
          status: 'success',
          records_processed: rows.length,
          records_inserted: mapped.length,
          triggered_by: user?.id,
          finished_at: new Date().toISOString(),
        })
        setFeedback({ type: 'ok', msg: `${mapped.length} proposições importadas com sucesso!` })
      } else if (importTarget === 'payroll') {
        const mapped = rows
          .map((r) => mapCsvRowToPayroll(r, councilors, aliasList))
          .filter((x): x is NonNullable<typeof x> => x !== null)
        if (mapped.length === 0) throw new Error('Nenhuma linha válida de folha encontrada.')
        const { error } = await supabase
          .from('payroll_records')
          .upsert(mapped, { onConflict: 'external_hash' })
        if (error) throw error
        await supabase.from('sync_logs').insert({
          source_name: `csv_folha (${file.name})`,
          status: 'success',
          records_processed: rows.length,
          records_inserted: mapped.length,
          triggered_by: user?.id,
          finished_at: new Date().toISOString(),
        })
        setFeedback({ type: 'ok', msg: `${mapped.length} lançamentos de folha importados com sucesso!` })
      } else if (importTarget === 'staff') {
        const mapped = rows
          .map((r) => mapCsvRowToStaff(r, councilors, aliasList))
          .filter((x): x is NonNullable<typeof x> => x !== null)
        if (mapped.length === 0) throw new Error('Nenhuma linha válida de assessores/servidores encontrada.')
        const { error } = await supabase.from('staff_members').insert(mapped)
        if (error) throw error
        await supabase.from('sync_logs').insert({
          source_name: `csv_assessores (${file.name})`,
          status: 'success',
          records_processed: rows.length,
          records_inserted: mapped.length,
          triggered_by: user?.id,
          finished_at: new Date().toISOString(),
        })
        setFeedback({ type: 'ok', msg: `${mapped.length} assessores/servidores importados com sucesso!` })
      }

      await loadAdminData()
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao importar CSV.' })
    } finally {
      setImporting(false)
    }
  }

  async function handleAddCommissionMember(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)
    if (!cmForm.commission_id || !cmForm.councilor_id) return
    const { error } = await supabase.from('commission_members').upsert(
      {
        commission_id: cmForm.commission_id,
        councilor_id: cmForm.councilor_id,
        role: cmForm.role,
      },
      { onConflict: 'commission_id,councilor_id' }
    )
    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({ type: 'ok', msg: 'Membro vinculado à comissão!' })
      setCmForm({ commission_id: '', councilor_id: '', role: 'membro' })
      await loadAdminData()
    }
  }

  async function handleRemoveCommissionMember(id: string) {
    await supabase.from('commission_members').delete().eq('id', id)
    await loadAdminData()
  }

  async function handleOrganogramaPdfUpload(file: File | undefined) {
    if (!file) return
    setParsingOrganograma(true)
    setFeedback(null)
    try {
      const extracted = await extractTextFromPdf(file)
      if (!extracted || extracted.length < 40) {
        throw new Error('Não foi possível extrair texto deste PDF do Organograma.')
      }
      setOrganogramaText(extracted)
      await runOrganogramaAiParser(extracted)
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao ler PDF.' })
      setParsingOrganograma(false)
    }
  }

  async function runOrganogramaAiParser(textOverride?: string) {
    const payloadText = (textOverride ?? organogramaText).trim()
    if (!session?.access_token || payloadText.length < 40) {
      setFeedback({ type: 'err', msg: 'Envie o PDF ou cole o texto do Organograma 2026 (mínimo 40 caracteres).' })
      return
    }
    setParsingOrganograma(true)
    setFeedback(null)
    try {
      const fnUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-organograma`
      const resp = await fetch(fnUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ text: payloadText, save: true }),
      })
      const json = await resp.json().catch(() => null)
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || `Erro HTTP ${resp.status} ao ler organograma.`)
      }
      setFeedback({
        type: 'ok',
        msg: `Organograma processado pela IA NVIDIA! ${json.extracted} servidores lidos (${json.inserted} novos + ${json.updated} vinculados/atualizados nos gabinetes).`,
      })
      setOrganogramaText('')
      await loadAdminData()
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erro ao processar organograma.' })
    } finally {
      setParsingOrganograma(false)
    }
  }

  async function handleRunModuleAi(target: 'purchases' | 'diarias' | 'councilors', count = 5) {
    setRunningAi(true)
    setFeedback(null)
    const labelMap = {
      purchases: 'Compras',
      diarias: 'Diárias',
      councilors: 'Boletins dos Vereadores',
    }
    setAiProgress(`Preparando ${labelMap[target]} (0/${count})...`)
    let totalAnalyzed = 0
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada.')

      for (let step = 1; step <= count; step++) {
        setAiProgress(`${labelMap[target]}: analisando ${step} de ${count}...`)
        const resp = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyze-modules`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`,
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            },
            body: JSON.stringify({ target, limit: 1 }),
          }
        )
        const json = await resp.json().catch(() => null)
        if (!resp.ok || !json?.ok) {
          throw new Error(json?.error || `Erro HTTP ${resp.status} em ${labelMap[target]}.`)
        }
        totalAnalyzed += Number(json.analyzed || 0)
        if (Number(json.total_attempted || 0) === 0) break
      }

      setFeedback({
        type: 'ok',
        msg: `IA NVIDIA concluiu ${totalAnalyzed} análises em ${labelMap[target]} (salvas em cache no banco)!`,
      })
      await loadAdminData()
    } catch (err) {
      setFeedback({
        type: 'err',
        msg:
          totalAnalyzed > 0
            ? `${totalAnalyzed} itens analisados antes do aviso: ${err instanceof Error ? err.message : 'erro'}`
            : err instanceof Error
              ? err.message
              : 'Erro na IA dos módulos.',
      })
    } finally {
      setRunningAi(false)
      setAiProgress(null)
    }
  }

  async function handleLinkExistingStaff(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)
    if (!linkStaffForm.staff_id) return
    const isUnlink = linkStaffForm.assignment_type === 'setor_casa' || !linkStaffForm.councilor_id
    const c = councilors.find((x) => x.id === linkStaffForm.councilor_id)
    const updatePayload: Record<string, unknown> = {
      councilor_id: isUnlink ? null : linkStaffForm.councilor_id,
      assignment_type: isUnlink ? 'setor_casa' : linkStaffForm.assignment_type,
      appointment_ordinance: linkStaffForm.ordinance.trim() || undefined,
    }
    if (!isUnlink && linkStaffForm.assignment_type === 'gabinete' && c) {
      updatePayload.department = `Gabinete ${c.parliamentary_name}`
    }
    const { error } = await supabase
      .from('staff_members')
      .update(updatePayload)
      .eq('id', linkStaffForm.staff_id)
    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({
        type: 'ok',
        msg: isUnlink
          ? 'Servidor desvinculado de vereador (mantido na Estrutura da Casa).'
          : 'Vínculo do servidor atualizado com sucesso!',
      })
      setLinkStaffForm({ staff_id: '', councilor_id: '', assignment_type: 'indicacao_setor', ordinance: '' })
      await loadAdminData()
    }
  }

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)
    if (!staffForm.full_name.trim()) return
    const { error } = await supabase.from('staff_members').insert({
      councilor_id: staffForm.councilor_id || null,
      full_name: staffForm.full_name.trim(),
      role_title: staffForm.role_title.trim() || 'Assessor Parlamentar',
      employment_type: 'comissionado',
      appointment_ordinance: staffForm.appointment_ordinance.trim() || null,
      is_active: true,
      source_url: 'https://www.camarasg.rs.gov.br/',
    })
    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({ type: 'ok', msg: 'Assessor cadastrado e vinculado ao gabinete!' })
      setStaffForm({
        councilor_id: '',
        full_name: '',
        role_title: 'Assessor Parlamentar',
        appointment_ordinance: '',
      })
      await loadAdminData()
    }
  }

  async function handleAddAlias(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)
    if (!aliasForm.councilor_id || !aliasForm.alias_name.trim()) return
    const { error } = await supabase.from('person_aliases').insert({
      councilor_id: aliasForm.councilor_id,
      alias_name: aliasForm.alias_name.trim(),
    })
    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({ type: 'ok', msg: 'Alias de nome cadastrado para cruzamento automático!' })
      setAliasForm({ councilor_id: '', alias_name: '' })
      await loadAdminData()
    }
  }

  async function handleManualDiariaSubmit(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)
    const selectedCouncilor = councilors.find((c) => c.id === manualDiaria.councilor_id)
    const beneficiaryName = selectedCouncilor?.parliamentary_name || manualDiaria.beneficiary_name.trim()
    if (!beneficiaryName || !manualDiaria.destination.trim()) {
      setFeedback({ type: 'err', msg: 'Informe o beneficiário e o destino.' })
      return
    }

    const paid = Number(manualDiaria.amount_paid.replace(',', '.')) || 0
    const returned = Number(manualDiaria.amount_returned.replace(',', '.')) || 0
    const dt = manualDiaria.departure_date || new Date().toISOString().slice(0, 10)
    const year = Number(dt.slice(0, 4))
    const month = Number(dt.slice(5, 7))

    const status =
      returned > 0 && returned >= paid && paid > 0
        ? 'devolvida_integral'
        : returned > 0
        ? 'devolvida_parcial'
        : 'aprovada'

    const { error } = await supabase.from('diarias').insert({
      councilor_id: selectedCouncilor?.id || null,
      beneficiary_name: beneficiaryName,
      beneficiary_role: selectedCouncilor ? 'Vereador' : manualDiaria.beneficiary_role,
      beneficiary_type: selectedCouncilor ? 'vereador' : 'servidor',
      year,
      month,
      departure_date: dt,
      destination: manualDiaria.destination.trim(),
      purpose: manualDiaria.purpose.trim() || 'Viagem oficial',
      ordinance_number: manualDiaria.ordinance_number.trim() || null,
      amount_paid: paid,
      amount_returned: returned,
      accountability_status: status,
      source_url: 'https://www.camarasg.rs.gov.br/',
    })

    if (error) {
      setFeedback({ type: 'err', msg: error.message })
    } else {
      setFeedback({ type: 'ok', msg: 'Diária registrada com sucesso!' })
      setManualDiaria({
        councilor_id: '',
        beneficiary_name: '',
        beneficiary_role: 'Vereador',
        destination: '',
        purpose: '',
        departure_date: new Date().toISOString().slice(0, 10),
        ordinance_number: '',
        amount_paid: '',
        amount_returned: '0',
      })
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault()
    setFeedback(null)

    const safeRpm = Math.min(40, Math.max(1, Number(nvidiaRpm) || 40))

    const { error: e1 } = await supabase.from('system_settings').upsert({
      key: 'camara_api',
      value: { base_url: camaraUrl.trim(), token: camaraToken.trim(), enabled: Boolean(camaraToken.trim()) },
      description: settings.camara_api?.description || 'Configuração da API Dados Abertos da Câmara',
      updated_by: user?.id,
    })

    const { error: e2 } = await supabase.from('system_settings').upsert({
      key: 'ai_nvidia',
      value: {
        provider: 'nvidia',
        base_url: 'https://integrate.api.nvidia.com/v1',
        model: nvidiaModel.trim(),
        rate_limit_rpm: safeRpm,
        enabled: false,
      },
      description: settings.ai_nvidia?.description || 'Integração futura IA NVIDIA (limite 40 RPM)',
      updated_by: user?.id,
    })

    if (e1 || e2) {
      setFeedback({ type: 'err', msg: (e1 || e2)?.message || 'Erro ao salvar configurações.' })
    } else {
      setFeedback({ type: 'ok', msg: 'Configurações salvas com segurança no Supabase.' })
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-slate-500">
        Verificando sessão administrativa...
      </div>
    )
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0F2942] text-white mb-5">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Área Administrativa</h1>
          <p className="text-xs text-slate-500 mt-1">
            Acesso exclusivo ao administrador cadastrado. Novos cadastros públicos são desabilitados.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
                placeholder="admin@exemplo.com"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Senha</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#0F2942] focus:outline-none"
                placeholder="••••••••"
              />
            </div>
            {authError && (
              <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0F2942] py-2.5 text-sm font-bold text-white hover:bg-[#163a5c] disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Entrando...' : 'Entrar no Painel Adm'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="rounded-3xl border border-amber-200 bg-white p-8">
          <div className="flex items-center gap-3 text-amber-700 mb-3">
            <AlertTriangle className="h-6 w-6" />
            <h1 className="text-lg font-extrabold">Acesso não autorizado</h1>
          </div>
          <p className="text-sm text-slate-600">
            A conta <strong>{user.email}</strong> não possui permissão ativa de administrador.
          </p>
          <button
            type="button"
            onClick={() => signOut()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </div>
    )
  }

  const TARGET_LABELS: Record<ImportTarget, string> = {
    diarias: 'Diárias',
    propositions: 'Proposições',
    payroll: 'Folha de Pagamento',
    staff: 'Assessores / Servidores',
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            Administração ({adminProfile?.role})
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
            Central de Dados e Transparência
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">{user.email}</span>
          <button
            type="button"
            onClick={() => signOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mb-6 rounded-2xl border p-4 text-sm flex items-center gap-2.5 ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          {feedback.msg}
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 mb-6 overflow-x-auto">
        {[
          { id: 'autonomo', label: 'Sincronização Autônoma', icon: RefreshCw },
          { id: 'voz_da_rua', label: 'Voz da Rua (Moderação)', icon: Megaphone },
          { id: 'bairros', label: 'Curadoria de Bairros', icon: MapPin },
          { id: 'duodecimo', label: 'Duodécimo & Devoluções', icon: Landmark },
          { id: 'portarias', label: 'Portarias & Pessoal', icon: FileSearch },
          { id: 'sessoes', label: 'Sessões & Presenças', icon: CalendarCheck },
          { id: 'ia', label: 'IA NVIDIA (40 RPM)', icon: Sparkles },
          { id: 'importar', label: 'Importar CSV (Backup)', icon: Upload },
          { id: 'estrutura', label: 'Comissões, Assessores & Aliases', icon: Building2 },
          { id: 'cadastro', label: 'Lançar Diária', icon: PlusCircle },
          { id: 'config', label: 'Configurações', icon: Settings },
          { id: 'logs', label: 'Histórico de Sync', icon: History },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as typeof tab)}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 whitespace-nowrap ${
              tab === id
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'duodecimo' && <AdminDuodecimoTab />}
      {tab === 'portarias' && (
        <AdminPortariasTab councilors={councilors} onApplied={() => loadAdminData()} />
      )}
      {tab === 'bairros' && <AdminBairrosTab />}

      {tab === 'autonomo' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <span className="inline-block rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 mb-2">
                Coleta Oficial Automática • TCE-RS (Órgão 58301 — CM de São Gabriel)
              </span>
              <h2 className="text-lg font-extrabold text-slate-900">
                Sincronização Autônoma de Diárias e Compras
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Busca diretamente dos Dados Abertos oficiais do Tribunal de Contas do RS
                (<code>dados.tce.rs.gov.br</code>): empenhos de <strong>Diárias</strong> (incluindo
                valores pagos e devolvidos/anulados) e <strong>Compras/Fornecedores</strong> — sem
                digitação manual e sem importação de planilhas.
              </p>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">Selecione os anos para buscar:</p>
              <div className="flex flex-wrap gap-2">
                {[2023, 2024, 2025, 2026].map((y) => {
                  const active = syncYears.includes(y)
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() =>
                        setSyncYears((prev) =>
                          prev.includes(y) ? prev.filter((item) => item !== y) : [...prev, y].sort()
                        )
                      }
                      className={`rounded-xl px-4 py-2 text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-[#0F2942] text-white border-[#0F2942]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {y}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={syncingAuto || syncYears.length === 0}
                onClick={handleAutonomousSync}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`h-4 w-4 ${syncingAuto ? 'animate-spin' : ''}`} />
                {syncingAuto ? 'Buscando dados oficiais no TCE-RS...' : 'Sincronizar TCE-RS Agora'}
              </button>
              <button
                type="button"
                disabled={syncingCamara}
                onClick={handleCamaraApiSync}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-5 py-3 text-sm font-bold text-white hover:bg-[#163a5c] disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`h-4 w-4 ${syncingCamara ? 'animate-spin' : ''}`} />
                {syncingCamara ? 'Consultando API da Câmara...' : 'Sincronizar Proposições (API Câmara)'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 text-xs text-slate-600">
            <h3 className="text-sm font-bold text-slate-900">Agendamento Automático (Vercel)</h3>
            <p>
              No deploy na <strong>Vercel (região São Paulo — gru1)</strong>, o sistema já está
              configurado com Cron diário automático às <strong>06:00</strong> via{' '}
              <code>/api/sync-tcers</code>.
            </p>
            <p className="pt-2 border-t border-slate-100">
              Para executar em ambiente local via terminal:
            </p>
            <pre className="rounded-xl bg-slate-900 p-3 text-[11px] text-emerald-300 overflow-x-auto">
              node scripts/sync-tcers.mjs
            </pre>
          </div>
        </div>
      )}

      {tab === 'voz_da_rua' && <AdminVozDaRuaTab councilors={councilors} />}

      {tab === 'sessoes' && (
        <div className="space-y-6">
          {/* AI Minutes Reader */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  Automação por IA NVIDIA
                </span>
                <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Leitor Automático de Ata (PDF ou Texto)
                </h2>
                <p className="text-xs text-slate-600">
                  Envie o PDF da Ata da Sessão (ou cole o texto) e a IA preenche automaticamente o
                  resumo em 1 minuto, as presenças dos 16 vereadores e as justificativas de faltas.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#163a5c] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {parsingMinutes ? 'Lendo ata com IA...' : 'Enviar PDF da Ata'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={parsingMinutes}
                  onChange={(e) => {
                    handlePdfMinutesUpload(e.target.files?.[0])
                    e.target.value = ''
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={minutesText}
              onChange={(e) => setMinutesText(e.target.value)}
              placeholder="Ou cole aqui o texto da ata da sessão e clique no botão abaixo..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={parsingMinutes || minutesText.trim().length < 40}
              onClick={() => runMinutesAiParser()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3.5 w-3.5 ${parsingMinutes ? 'animate-spin' : ''}`} />
              {parsingMinutes ? 'Extraindo presenças e justificativas...' : 'Ler Texto da Ata com IA NVIDIA'}
            </button>
          </div>

          <form onSubmit={handleSaveSession} className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Registrar Sessão e Chamada Nominal (com Justificativas)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nº da Sessão *</label>
                <input
                  type="text"
                  required
                  value={sessionForm.session_number}
                  onChange={(e) => setSessionForm((p) => ({ ...p, session_number: e.target.value }))}
                  placeholder="Ex: 018/2025"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo</label>
                <select
                  value={sessionForm.session_type}
                  onChange={(e) => setSessionForm((p) => ({ ...p, session_type: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="ordinaria">Sessão Ordinária</option>
                  <option value="extraordinaria">Sessão Extraordinária</option>
                  <option value="solene">Sessão Solene</option>
                  <option value="audiencia_publica">Audiência Pública</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Data *</label>
                <input
                  type="date"
                  required
                  value={sessionForm.session_date}
                  onChange={(e) => setSessionForm((p) => ({ ...p, session_date: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Resumo da Sessão em 1 Minuto
              </label>
              <textarea
                rows={2}
                value={sessionForm.summary}
                onChange={(e) => setSessionForm((p) => ({ ...p, summary: e.target.value }))}
                placeholder="Principais projetos votados, debates e encaminhamentos..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="url"
                value={sessionForm.minutes_url}
                onChange={(e) => setSessionForm((p) => ({ ...p, minutes_url: e.target.value }))}
                placeholder="Link da Ata Oficial (PDF)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="url"
                value={sessionForm.video_url}
                onChange={(e) => setSessionForm((p) => ({ ...p, video_url: e.target.value }))}
                placeholder="Link do Vídeo da Sessão"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Chamada dos {councilors.length} Vereadores (o cruzamento com Diárias é automático!)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {councilors.map((c) => {
                const entry = rollCall[c.id] || { status: 'presente', justification: '' }
                return (
                  <div key={c.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {c.parliamentary_name} <span className="text-slate-400">({c.party})</span>
                      </span>
                      <select
                        value={entry.status}
                        onChange={(e) =>
                          setRollCall((prev) => ({
                            ...prev,
                            [c.id]: { ...entry, status: e.target.value },
                          }))
                        }
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold"
                      >
                        <option value="presente">Presente</option>
                        <option value="falta_justificada">Falta Justificada</option>
                        <option value="falta_injustificada">Falta Injustificada</option>
                        <option value="licenca">Licença</option>
                      </select>
                    </div>
                    {entry.status !== 'presente' && (
                      <input
                        type="text"
                        value={entry.justification}
                        onChange={(e) =>
                          setRollCall((prev) => ({
                            ...prev,
                            [c.id]: { ...entry, justification: e.target.value },
                          }))
                        }
                        placeholder="Justificativa oficial (ex: atestado médico, viagem a Porto Alegre...)"
                        className="w-full rounded-lg border border-amber-200 bg-amber-50/50 px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </div>
                )
              })}
            </div>
            <button
              type="submit"
              disabled={savingSession}
              className="rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#163a5c] disabled:opacity-60"
            >
              {savingSession ? 'Salvando sessão e chamada...' : 'Salvar Sessão e Presenças'}
            </button>
          </div>
        </form>
        </div>
      )}

      {tab === 'ia' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Edge Function Ativa • Limite Seguro &lt; 40 RPM
            </span>
            <h2 className="text-lg font-extrabold text-slate-900">
              Analisador Legislativo IA NVIDIA
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Classifica automaticamente cada proposição no <strong>Nível de Relevância (1–5)</strong>,
              gera o resumo em <strong>Português Simples</strong> e aponta{' '}
              <strong>possíveis falhas/brechas técnicas</strong> (vício de iniciativa, falta de
              custeio, termos vagos), salvando em cache no Supabase para 0 consumo por visitante.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
                <p className="text-[11px] font-bold text-amber-800">Pendentes de Análise</p>
                <p className="text-2xl font-extrabold text-amber-900 mt-1">{aiPendingCount}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
                <p className="text-[11px] font-bold text-emerald-800">Já Analisadas</p>
                <p className="text-2xl font-extrabold text-emerald-900 mt-1">{aiAnalyzedCount}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={runningAi || aiPendingCount === 0}
              onClick={() => handleRunNvidiaAnalysis(5)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Sparkles className={`h-4 w-4 ${runningAi ? 'animate-spin' : ''}`} />
              {runningAi
                ? aiProgress || 'Analisando na API NVIDIA...'
                : `Analisar Próximos ${Math.min(5, aiPendingCount)} Projetos Prioritários (PL/PLC/Emendas)`}
            </button>

            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-extrabold text-slate-800">
                IA nos Demais Módulos (Cache Permanente • &lt; 35 RPM)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={runningAi}
                  onClick={() => handleRunModuleAi('purchases', 5)}
                  className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2.5 text-xs font-bold text-[#0F2942] disabled:opacity-50"
                >
                  Traduzir 5 Compras
                </button>
                <button
                  type="button"
                  disabled={runningAi}
                  onClick={() => handleRunModuleAi('diarias', 5)}
                  className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2.5 text-xs font-bold text-[#0F2942] disabled:opacity-50"
                >
                  Auditar 5 Diárias
                </button>
                <button
                  type="button"
                  disabled={runningAi}
                  onClick={() => handleRunModuleAi('councilors', 5)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-2.5 text-xs font-bold text-emerald-800 disabled:opacity-50"
                >
                  Gerar 5 Boletins (Vereadores)
                </button>
              </div>
            </div>
          </div>

          <form onSubmit={handleQuickProposition} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Cadastrar Projeto de Lei (para testar a IA agora)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={quickProp.councilor_id}
                onChange={(e) => setQuickProp((p) => ({ ...p, councilor_id: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Autor (Vereador)...</option>
                {councilors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parliamentary_name}
                  </option>
                ))}
              </select>
              <select
                value={quickProp.proposition_type}
                onChange={(e) => setQuickProp((p) => ({ ...p, proposition_type: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="Projeto de Lei">Projeto de Lei (PL)</option>
                <option value="Projeto de Lei Complementar">PLC</option>
                <option value="Projeto de Resolução">Projeto de Resolução</option>
                <option value="Requerimento">Requerimento</option>
                <option value="Indicação">Indicação</option>
                <option value="Voto de Louvor">Voto de Louvor</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <input
                type="text"
                value={quickProp.number}
                onChange={(e) => setQuickProp((p) => ({ ...p, number: e.target.value }))}
                placeholder="Nº (ex: 012)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={quickProp.year}
                onChange={(e) => setQuickProp((p) => ({ ...p, year: e.target.value }))}
                placeholder="Ano"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={quickProp.neighborhood}
                onChange={(e) => setQuickProp((p) => ({ ...p, neighborhood: e.target.value }))}
                placeholder="Bairro (opc.)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <textarea
              required
              rows={3}
              value={quickProp.summary}
              onChange={(e) => setQuickProp((p) => ({ ...p, summary: e.target.value }))}
              placeholder="Cole a ementa ou texto do Projeto de Lei..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#163a5c]"
            >
              Salvar Proposição na Fila da IA
            </button>
          </form>
        </div>
      )}

      {tab === 'importar' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">Importação em Lote (CSV)</h2>
            <p className="text-xs text-slate-500 mt-1">
              Suporta ponto-e-vírgula (;) ou vírgula (,), faz vínculo automático com os 16
              vereadores + aliases cadastrados e evita duplicidades.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {(Object.keys(TARGET_LABELS) as ImportTarget[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setImportTarget(key)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold border transition-colors ${
                    importTarget === key
                      ? 'bg-[#0F2942] text-white border-[#0F2942]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {TARGET_LABELS[key]}
                </button>
              ))}
            </div>

            <label className="mt-5 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-10 cursor-pointer hover:border-[#0F2942] transition-colors">
              <Upload className="h-8 w-8 text-slate-400 mb-2" />
              <span className="text-sm font-bold text-slate-800">
                {importing
                  ? 'Processando e enviando ao Supabase...'
                  : `Clique para selecionar CSV de ${TARGET_LABELS[importTarget]}`}
              </span>
              <span className="text-xs text-slate-500 mt-1">Formato .csv (UTF-8 ou Excel Brasil)</span>
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={importing}
                onChange={(e) => {
                  handleCsvUpload(e.target.files?.[0])
                  e.target.value = ''
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Modelos Prontos de CSV</h3>
            <p className="text-xs text-slate-500">
              Baixe os modelos padronizados para testar ou adaptar relatórios do portal da Câmara:
            </p>
            {[
              { file: 'modelo_diarias.csv', label: 'modelo_diarias.csv' },
              { file: 'modelo_proposicoes.csv', label: 'modelo_proposicoes.csv' },
              { file: 'modelo_folha.csv', label: 'modelo_folha.csv (Fase 2)' },
              { file: 'modelo_assessores.csv', label: 'modelo_assessores.csv (Fase 2)' },
            ].map((tpl) => (
              <a
                key={tpl.file}
                href={`/templates/${tpl.file}`}
                download
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <span>{tpl.label}</span>
                <Download className="h-4 w-4 text-[#0F2942]" />
              </a>
            ))}
          </div>
        </div>
      )}

      {tab === 'estrutura' && (
        <div className="space-y-6">
          {/* 1-Click AI Organograma 2026 Importer */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  População Automática de Gabinetes (IA NVIDIA)
                </span>
                <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Importar Organograma Descritivo 2026 / Quadro de Pessoal (PDF ou Texto)
                </h2>
                <p className="text-xs text-slate-600">
                  Baixe o PDF do <strong>Organograma Descritivo 2026</strong> em{' '}
                  <code>camarasg.rs.gov.br</code> (ou copie a tabela de lotação do Pronim-TB) e
                  envie aqui: a IA vincula automaticamente todos os assessores aos 15 gabinetes!
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#163a5c] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {parsingOrganograma ? 'Lendo Organograma com IA...' : 'Enviar PDF do Organograma'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={parsingOrganograma}
                  onChange={(e) => {
                    handleOrganogramaPdfUpload(e.target.files?.[0])
                    e.target.value = ''
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={organogramaText}
              onChange={(e) => setOrganogramaText(e.target.value)}
              placeholder="Ou cole aqui o texto do Organograma / Quadro de Pessoal por Gabinete..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={parsingOrganograma || organogramaText.trim().length < 40}
              onClick={() => runOrganogramaAiParser()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3.5 w-3.5 ${parsingOrganograma ? 'animate-spin' : ''}`} />
              {parsingOrganograma ? 'Vinculando gabinetes com IA...' : 'Processar Texto do Organograma com IA'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Commission Members */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Vincular Vereador a Comissão</h2>
            <form onSubmit={handleAddCommissionMember} className="space-y-3">
              <select
                required
                value={cmForm.commission_id}
                onChange={(e) => setCmForm((p) => ({ ...p, commission_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Selecione a comissão...</option>
                {commissions.map((cm) => (
                  <option key={cm.id} value={cm.id}>
                    {cm.acronym ? `${cm.acronym} — ` : ''}
                    {cm.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select
                  required
                  value={cmForm.councilor_id}
                  onChange={(e) => setCmForm((p) => ({ ...p, councilor_id: e.target.value }))}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Vereador...</option>
                  {councilors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parliamentary_name}
                    </option>
                  ))}
                </select>
                <select
                  value={cmForm.role}
                  onChange={(e) => setCmForm((p) => ({ ...p, role: e.target.value }))}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="presidente">Presidente</option>
                  <option value="vice_presidente">Vice-Presidente</option>
                  <option value="relator">Relator(a)</option>
                  <option value="secretario">Secretário(a)</option>
                  <option value="membro">Membro</option>
                  <option value="suplente">Suplente</option>
                </select>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#163a5c]"
              >
                Salvar Vínculo na Comissão
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 space-y-2 max-h-64 overflow-y-auto">
              {commissionMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">
                      {m.commissions?.acronym || m.commissions?.name}:
                    </span>{' '}
                    <span>{m.councilors?.parliamentary_name}</span>{' '}
                    <span className="text-emerald-700 font-semibold">({m.role})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCommissionMember(m.id)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Remover"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Staff / Advisors + Aliases */}
          <div className="space-y-6">
            <form onSubmit={handleLinkExistingStaff} className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Vincular / Classificar Servidor a Vereador (1 clique)
              </h2>
              <p className="text-xs text-slate-600">
                <strong>{staffList.filter((s) => s.councilor_id).length}</strong> de{' '}
                <strong>{staffList.length}</strong> servidores ativos estão vinculados a um vereador
                (gabinete direto, órgão presidido ou setor externo). Na área pública os nomes seguem
                abreviados pela LGPD.
              </p>
              <select
                required
                value={linkStaffForm.staff_id}
                onChange={(e) => setLinkStaffForm((p) => ({ ...p, staff_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Selecione o servidor ativo...</option>
                {staffList
                  .filter((s) => s.employment_type === 'comissionado')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} — {s.role_title} ({s.department || 'Sem setor'})
                      {s.councilor_id ? ' [Vinculado]' : ''}
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={linkStaffForm.assignment_type}
                  onChange={(e) =>
                    setLinkStaffForm((p) => ({
                      ...p,
                      assignment_type: e.target.value as
                        | 'gabinete'
                        | 'orgao_presidido'
                        | 'indicacao_setor'
                        | 'setor_casa',
                    }))
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="indicacao_setor">Lotado em Setor Externo (mantém setor atual)</option>
                  <option value="gabinete">Gabinete Direto do Vereador</option>
                  <option value="orgao_presidido">Órgão Presidido (Presidência / Procuradoria)</option>
                  <option value="setor_casa">Desvincular (Apenas Estrutura da Casa)</option>
                </select>
                <select
                  required={linkStaffForm.assignment_type !== 'setor_casa'}
                  disabled={linkStaffForm.assignment_type === 'setor_casa'}
                  value={linkStaffForm.councilor_id}
                  onChange={(e) => setLinkStaffForm((p) => ({ ...p, councilor_id: e.target.value }))}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                >
                  <option value="">Vereador vinculado...</option>
                  {councilors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parliamentary_name} ({c.party})
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={linkStaffForm.ordinance}
                onChange={(e) => setLinkStaffForm((p) => ({ ...p, ordinance: e.target.value }))}
                placeholder="Portaria / Observação (opcional)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Salvar Vínculo
              </button>
            </form>

            <form onSubmit={handleAddStaff} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Cadastrar Assessor em Gabinete</h2>
              <select
                value={staffForm.councilor_id}
                onChange={(e) => setStaffForm((p) => ({ ...p, councilor_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Sem vínculo direto a gabinete (Geral/Mesa)</option>
                {councilors.map((c) => (
                  <option key={c.id} value={c.id}>
                    Gabinete: {c.parliamentary_name} ({c.party})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={staffForm.full_name}
                onChange={(e) => setStaffForm((p) => ({ ...p, full_name: e.target.value }))}
                placeholder="Nome completo do assessor"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={staffForm.role_title}
                  onChange={(e) => setStaffForm((p) => ({ ...p, role_title: e.target.value }))}
                  placeholder="Cargo (ex: Assessor Parlamentar)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={staffForm.appointment_ordinance}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, appointment_ordinance: e.target.value }))
                  }
                  placeholder="Portaria (ex: 012/2025)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#163a5c]"
              >
                Cadastrar Assessor
              </button>
            </form>

            <form onSubmit={handleAddAlias} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Normalização de Nomes (Aliases)
              </h2>
              <p className="text-xs text-slate-500">
                Se um vereador aparecer com nome diferente na folha ou diárias, cadastre o apelido
                aqui para cruzamento automático.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  required
                  value={aliasForm.councilor_id}
                  onChange={(e) => setAliasForm((p) => ({ ...p, councilor_id: e.target.value }))}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Vereador...</option>
                  {councilors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parliamentary_name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={aliasForm.alias_name}
                  onChange={(e) => setAliasForm((p) => ({ ...p, alias_name: e.target.value }))}
                  placeholder="Nome como aparece no portal"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Adicionar Alias
              </button>
              {aliases.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {aliases.map((a) => (
                    <span
                      key={a.id}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                    >
                      {a.alias_name}
                    </span>
                  ))}
                </div>
              )}
            </form>
          </div>
          </div>
        </div>
      )}

      {tab === 'cadastro' && (
        <form onSubmit={handleManualDiariaSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 max-w-3xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Lançamento Manual de Diária</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Vereador (opcional — se for servidor, deixe vazio)
              </label>
              <select
                value={manualDiaria.councilor_id}
                onChange={(e) => setManualDiaria((p) => ({ ...p, councilor_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Outro beneficiário (servidor/assessor)</option>
                {councilors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parliamentary_name} ({c.party})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nome (se não for vereador)
              </label>
              <input
                type="text"
                value={manualDiaria.beneficiary_name}
                onChange={(e) => setManualDiaria((p) => ({ ...p, beneficiary_name: e.target.value }))}
                disabled={Boolean(manualDiaria.councilor_id)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-100"
                placeholder="Nome do servidor"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Destino *</label>
              <input
                type="text"
                required
                value={manualDiaria.destination}
                onChange={(e) => setManualDiaria((p) => ({ ...p, destination: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="Porto Alegre - RS"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Data de Saída</label>
              <input
                type="date"
                value={manualDiaria.departure_date}
                onChange={(e) => setManualDiaria((p) => ({ ...p, departure_date: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Valor Pago (R$) *</label>
              <input
                type="text"
                required
                value={manualDiaria.amount_paid}
                onChange={(e) => setManualDiaria((p) => ({ ...p, amount_paid: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="1250,00"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Valor Devolvido (R$)</label>
              <input
                type="text"
                value={manualDiaria.amount_returned}
                onChange={(e) => setManualDiaria((p) => ({ ...p, amount_returned: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="0,00"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Motivo / Finalidade</label>
            <input
              type="text"
              value={manualDiaria.purpose}
              onChange={(e) => setManualDiaria((p) => ({ ...p, purpose: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              placeholder="Curso, congresso, audiência na Assembleia..."
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#163a5c]"
          >
            Salvar Diária
          </button>
        </form>
      )}

      {tab === 'config' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 max-w-3xl">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              API Oficial de Dados Abertos (camarasg.rs.gov.br)
            </h2>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">URL Base (jsonweb)</label>
              <input
                type="url"
                value={camaraUrl}
                onChange={(e) => setCamaraUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Token de Acesso (keysoft)
              </label>
              <input
                type="password"
                value={camaraToken}
                onChange={(e) => setCamaraToken(e.target.value)}
                placeholder="Cole o token obtido no Portal de Dados Abertos"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Armazenado em tabela protegida por RLS (somente administradores).
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Cpu className="h-4 w-4 text-emerald-600" />
                Integração IA NVIDIA (Preparada para próxima fase)
              </h2>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                Em stand-by
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Modelo Alvo</label>
                <input
                  type="text"
                  value={nvidiaModel}
                  onChange={(e) => setNvidiaModel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Limite Estrito de Requisições (máx. 40 RPM)
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={nvidiaRpm}
                  onChange={(e) => setNvidiaRpm(Math.min(40, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#163a5c]"
          >
            Salvar Configurações
          </button>
        </form>
      )}

      {tab === 'logs' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma sincronização ou importação registrada ainda.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Fonte</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Processados</th>
                  <th className="px-4 py-3 font-semibold text-right">Inseridos</th>
                  <th className="px-4 py-3 font-semibold">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 font-semibold text-slate-900">{l.source_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          l.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : l.status === 'error'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">{l.records_processed}</td>
                    <td className="px-4 py-3 text-right font-semibold">{l.records_inserted}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateBR(l.started_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
