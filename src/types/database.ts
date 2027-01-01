export interface Legislature {
  id: string
  number: number
  name: string
  start_date: string
  end_date: string
  is_current: boolean
}

export interface Councilor {
  id: string
  legislature_id: string
  external_id: string | null
  full_name: string
  parliamentary_name: string
  slug: string
  party: string
  photo_url: string | null
  email: string | null
  phone: string | null
  office_room: string | null
  status: 'em_exercicio' | 'licenciado' | 'suplente' | 'afastado' | 'encerrado'
  board_role: string | null
  bio: string | null
  ai_bulletin?: string | null
  ai_focus_area?: string | null
  ai_strength?: string | null
  ai_attention_point?: string | null
  ai_bulletin_updated_at?: string | null
  source_url: string | null
  created_at: string
  updated_at: string
}

export interface CouncilorStats {
  id: string
  legislature_id: string
  full_name: string
  parliamentary_name: string
  slug: string
  party: string
  photo_url: string | null
  status: Councilor['status']
  board_role: string | null
  total_propositions: number
  normative_propositions: number
  enacted_propositions: number
  honor_propositions: number
  high_relevance_propositions: number
  symbolic_propositions: number
  diarias_count: number
  diarias_paid: number
  diarias_returned: number
  diarias_net: number
  active_advisors: number
  commissions_count: number
  sessions_total: number
  sessions_present: number
  sessions_justified: number
  sessions_unjustified: number
  payroll_gross_total: number
  payroll_net_total: number
  cabinet_total_cost: number
}

export interface StaffMember {
  id: string
  councilor_id: string | null
  full_name: string
  role_title: string
  employment_type: 'vereador' | 'comissionado' | 'efetivo' | 'estagiario' | 'cedido'
  department: string | null
  appointment_ordinance: string | null
  start_date: string | null
  end_date: string | null
  is_active: boolean
  gross_salary?: number | null
  salary_reference?: string | null
  assignment_type?: 'gabinete' | 'orgao_presidido' | 'indicacao_setor' | 'setor_casa'
  source_url: string | null
}

export interface PayrollRecord {
  id: string
  staff_member_id: string | null
  councilor_id: string | null
  person_name: string
  role_title: string
  employment_type: 'vereador' | 'comissionado' | 'efetivo' | 'estagiario' | 'cedido'
  department: string | null
  year: number
  month: number
  gross_salary: number
  deductions: number
  net_salary: number
  source_url: string | null
}

export interface PersonAlias {
  id: string
  councilor_id: string
  alias_name: string
  source_system: string
}

export interface Purchase {
  id: string
  year: number
  month: number
  commitment_date: string | null
  commitment_number: string | null
  modality: 'pregao' | 'concorrencia' | 'tomada_precos' | 'convite' | 'dispensa' | 'inexigibilidade' | 'adesao' | 'outro'
  category: string
  supplier_name: string
  supplier_cnpj: string | null
  description: string
  amount_committed: number
  amount_paid: number
  ai_plain_description?: string | null
  ai_category?: string | null
  ai_analyzed_at?: string | null
  source_url: string | null
}

export interface Commission {
  id: string
  legislature_id: string
  name: string
  acronym: string | null
  type: 'permanente' | 'temporaria' | 'especial' | 'cpi'
  description: string | null
  is_active: boolean
}

export interface CommissionMemberWithDetails {
  id: string
  role: 'presidente' | 'vice_presidente' | 'relator' | 'secretario' | 'membro' | 'suplente'
  commission: Commission
  councilor?: Pick<Councilor, 'id' | 'parliamentary_name' | 'slug' | 'party'>
}

export interface AiFlaw {
  code: string
  title: string
  severity: 'alta' | 'media' | 'baixa'
  detail: string
}

export interface AiImpact {
  target_group?: string
  financial_impact?: string
  effectiveness_outlook?: string
}

export interface Proposition {
  id: string
  legislature_id: string
  councilor_id: string | null
  author_name: string
  external_id: string | null
  proposition_type: string
  category: 'normativa' | 'fiscalizacao' | 'homenagem' | 'expediente'
  theme: string | null
  number: string
  year: number
  presentation_date: string | null
  summary: string
  neighborhood: string | null
  status: 'em_tramitacao' | 'aprovado' | 'sancionado' | 'promulgado' | 'rejeitado' | 'arquivado' | 'retirado'
  is_enacted: boolean
  source_url: string | null
  relevance_level: number | null
  relevance_label: string | null
  relevance_reason: string | null
  ai_summary: string | null
  ai_plain_summary: string | null
  ai_flaws: AiFlaw[] | null
  ai_impact: AiImpact | null
  ai_theme?: string | null
  ai_pocket_impact?: 'sim_imposto' | 'sim_gasto' | 'indireto' | 'nao' | null
  ai_pocket_label?: string | null
  ai_who_benefits?: string | null
  ai_risk_flags?: string[] | null
  ai_is_cosmetic?: boolean | null
  enacted_law_number?: string | null
  enacted_law_date?: string | null
  enacted_law_url?: string | null
  execution_status?: 'aguardando_oficio' | 'enviado_prefeitura' | 'em_execucao' | 'atendido' | 'sem_resposta' | null
  execution_note?: string | null
  execution_updated_at?: string | null
  ai_analyzed_at: string | null
  ai_model: string | null
  created_at: string
}

export interface PropositionCitizenCheck {
  id: string
  proposition_id: string
  voter_hash: string
  check_status: 'resolvido' | 'pendente'
  created_at: string
}

export interface CouncilorPopularityStats {
  councilor_id: string
  total_votes: number
  apoio_votes: number
  ressalvas_votes: number
  nao_apoio_votes: number
  voted_propositions_count: number
  approval_pct: number
  rejection_pct: number
  popularity_score: number
  has_min_sample: boolean
}

export interface PropositionVoteTotal {
  proposition_id: string
  councilor_id: string | null
  proposition_type: string
  number: string
  year: number
  author_name: string
  summary: string
  ai_plain_summary: string | null
  total_votes: number
  apoio_votes: number
  ressalvas_votes: number
  nao_apoio_votes: number
  approval_pct: number
  rejection_pct: number
}

export interface Session {
  id: string
  legislature_id: string
  session_number: string
  session_type: 'ordinaria' | 'extraordinaria' | 'solene' | 'audiencia_publica'
  session_date: string
  summary: string | null
  highlights: string[] | null
  minutes_url: string | null
  video_url: string | null
}

export interface AttendanceWithDiaria {
  id: string
  legislature_id: string
  session_id: string | null
  councilor_id: string
  session_date: string
  session_number: string | null
  session_type: string
  status: 'presente' | 'falta_justificada' | 'falta_injustificada' | 'licenca'
  justification: string | null
  justification_category: string | null
  spoke_at_podium: boolean
  minutes_url: string | null
  matched_diaria_id: string | null
  diaria_destination: string | null
  diaria_amount_net: number | null
  diaria_ordinance: string | null
}

export interface PropositionVote {
  id: string
  proposition_id: string
  voter_hash: string
  vote: 'apoio' | 'ressalvas' | 'nao_apoio'
}

export interface Diaria {
  id: string
  councilor_id: string | null
  beneficiary_name: string
  beneficiary_role: string
  beneficiary_type: 'vereador' | 'assessor' | 'servidor'
  year: number
  month: number
  departure_date: string | null
  return_date: string | null
  days_count: number | null
  destination: string
  purpose: string
  ordinance_number: string | null
  amount_paid: number
  amount_returned: number
  amount_net: number
  accountability_status: 'aprovada' | 'pendente' | 'devolvida_parcial' | 'devolvida_integral' | 'irregular'
  ai_clarity?: 'clara' | 'parcial' | 'generica' | null
  ai_category?: string | null
  ai_reason?: string | null
  ai_analyzed_at?: string | null
  source_url: string | null
  created_at: string
}

export interface SyncLog {
  id: string
  source_name: string
  status: 'running' | 'success' | 'partial' | 'error'
  records_processed: number
  records_inserted: number
  records_updated: number
  error_message: string | null
  started_at: string
  finished_at: string | null
}

export interface AdminUser {
  user_id: string
  email: string
  full_name: string | null
  role: 'super_admin' | 'admin' | 'editor'
  is_active: boolean
}

export interface SystemSetting {
  key: string
  value: Record<string, unknown>
  description: string | null
  updated_at: string
}

export interface CivicReport {
  id: string
  protocol: string
  category: string
  severity: 'critica' | 'alta' | 'moderada' | 'baixa'
  sla_days: number
  neighborhood: string
  address_reference: string
  description: string
  photo_urls: string[]
  photo_after_url: string | null
  is_anonymous: boolean
  status: 'recebido' | 'publicado' | 'encaminhado' | 'em_execucao' | 'resolvido' | 'arquivado'
  is_approved: boolean
  confirmations_count: number
  resolution_flag_count?: number
  linked_councilor_id: string | null
  linked_proposition_id: string | null
  resolution_note: string | null
  resolved_at: string | null
  latitude?: number | null
  longitude?: number | null
  created_at: string
  updated_at: string
}

export interface CivicReportContact {
  id: string
  report_id: string
  reporter_name: string | null
  reporter_phone: string | null
  reporter_email: string | null
}

export interface CivicReportEvent {
  id: string
  report_id: string
  status: string
  note: string
  created_at: string
}

export interface DuodecimoLegalRef {
  norm: string
  summary: string
}

export interface DuodecimoCycle {
  id: string
  year: number
  prior_year_tax_revenue: number
  prior_year_union_transfers: number
  prior_year_state_transfers: number
  art29a_base_revenue: number
  art29a_ceiling_7pct: number
  tcers_last_month: number
  budget_initial: number
  budget_supplemented: number
  budget_reduced: number
  budget_current: number
  expense_committed: number
  expense_liquidated: number
  expense_paid: number
  payroll_total_31: number
  payroll_patronal_319013: number
  payroll_net_70_base: number
  payroll_supplemented: number
  investments_initial: number
  investments_reduced: number
  investments_committed: number
  reallocation_notes: string | null
  duodecimo_transferred: number | null
  amount_returned_total: number | null
  amount_returned_yearend: number | null
  return_status: 'oficial_publicado' | 'aguardando_encerramento' | 'estimado_tcers'
  return_date: string | null
  return_deadline: string | null
  return_oficio: string | null
  political_suggestion: string | null
  legal_references: DuodecimoLegalRef[]
  official_source_url: string | null
  notes: string | null
  synced_at: string | null
  updated_at: string
}

export interface DuodecimoTrace {
  id: string
  cycle_year: number
  step_status: 'aguardando_lei' | 'credito_aberto' | 'empenhado' | 'liquidado' | 'pago'
  title: string
  credit_law_number: string | null
  credit_law_date: string | null
  credit_type: 'especial' | 'suplementar' | 'dotacao_loa' | 'caixa_unico' | null
  credit_amount: number | null
  empenho_number: string | null
  empenho_date: string | null
  supplier_name: string | null
  amount_committed: number | null
  amount_liquidated: number | null
  amount_paid: number | null
  matched_suggestion: boolean | null
  destination_summary: string | null
  source_url: string | null
  created_at: string
  updated_at: string
}
