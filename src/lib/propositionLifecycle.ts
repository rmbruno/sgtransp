import type { Proposition, PropositionCitizenCheck } from '../types/database'

export type LifecycleFamily =
  | 'indicacao'
  | 'pedido_informacao'
  | 'projeto_lei'
  | 'anteprojeto'
  | 'homenagem'

export interface LifecycleStep {
  num: number
  label: string
  shortLabel: string
  detail: string
}

export interface PropositionLifecycleInfo {
  family: LifecycleFamily
  familyLabel: string
  isBindingOnMayor: boolean
  bindingBadge: string
  whatHappensNext: string
  citizenActionHint: string
  steps: LifecycleStep[]
  currentStep: number // 1..steps.length
  daysSincePresentation: number | null
  deadlineStatus: 'ok' | 'warning' | 'overdue' | 'completed' | 'neutral'
  deadlineLabel: string
  showCitizenCheck: boolean
}

export function classifyLifecycleFamily(propositionType: string): LifecycleFamily {
  const t = String(propositionType || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  if (t.includes('indicac') || t.includes('providencia')) return 'indicacao'
  if (t.includes('informacao') || t.includes('requerimento')) return 'pedido_informacao'
  if (t.includes('anteprojeto')) return 'anteprojeto'
  if (t.includes('projeto') || t.includes('emenda') || t.includes('decreto') || t.includes('resolucao')) {
    return 'projeto_lei'
  }
  return 'homenagem'
}

export function getDaysSince(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return null
  const diff = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24))
  return Math.max(0, diff)
}

export function getPropositionLifecycle(
  prop: Pick<
    Proposition,
    | 'proposition_type'
    | 'presentation_date'
    | 'status'
    | 'is_enacted'
    | 'enacted_law_number'
    | 'execution_status'
  >,
  checks: Pick<PropositionCitizenCheck, 'check_status'>[] = []
): PropositionLifecycleInfo {
  const family = classifyLifecycleFamily(prop.proposition_type)
  const days = getDaysSince(prop.presentation_date)
  const isEnacted =
    Boolean(prop.is_enacted) ||
    Boolean(prop.enacted_law_number) ||
    prop.status === 'sancionado' ||
    prop.status === 'promulgado'

  const resolvedVotes = checks.filter((c) => c.check_status === 'resolvido').length
  const pendingVotes = checks.filter((c) => c.check_status === 'pendente').length
  const citizenConfirmedResolved = resolvedVotes >= 2 && resolvedVotes > pendingVotes

  if (family === 'indicacao') {
    const steps: LifecycleStep[] = [
      { num: 1, label: 'Protocolo', shortLabel: 'Protocolo', detail: 'Vereador registra o pedido na Câmara.' },
      { num: 2, label: 'Leitura em Sessão', shortLabel: 'Plenário', detail: 'Pedido é lido no expediente da sessão.' },
      { num: 3, label: 'Ofício à Prefeitura', shortLabel: 'Ofício', detail: 'Mesa Diretora encaminha à Secretaria responsável.' },
      { num: 4, label: 'Execução na Rua', shortLabel: 'Execução', detail: 'Prefeitura avalia orçamento/equipe e executa.' },
      { num: 5, label: 'Comprovação', shortLabel: 'Resolvido', detail: 'Confirmação pelos moradores ou foto no Voz da Rua.' },
    ]

    let currentStep = 3
    if (prop.execution_status === 'atendido' || citizenConfirmedResolved) {
      currentStep = 5
    } else if (prop.execution_status === 'em_execucao') {
      currentStep = 4
    } else if (prop.execution_status === 'aguardando_oficio' || (days != null && days <= 7)) {
      currentStep = 2
    }

    let deadlineStatus: PropositionLifecycleInfo['deadlineStatus'] = 'neutral'
    let deadlineLabel = 'Em acompanhamento'
    if (currentStep === 5) {
      deadlineStatus = 'completed'
      deadlineLabel = 'Atendido / Confirmado'
    } else if (days != null) {
      if (days >= 90) {
        deadlineStatus = 'overdue'
        deadlineLabel = `Há ${days} dias sem comprovação`
      } else if (days >= 30) {
        deadlineStatus = 'warning'
        deadlineLabel = `Há ${days} dias aguardando`
      } else {
        deadlineStatus = 'ok'
        deadlineLabel = `Protocolado há ${days} ${days === 1 ? 'dia' : 'dias'}`
      }
    }

    return {
      family,
      familyLabel: 'Indicação / Pedido de Providência',
      isBindingOnMayor: false,
      bindingBadge: 'Sugestão ao Prefeito (não obriga por lei)',
      whatHappensNext:
        'Depois do protocolo e leitura em sessão, a Câmara envia um ofício à Prefeitura. Como Indicação/Pedido de Providência é uma sugestão formal, a Prefeitura não é obrigada por lei a executar — por isso a cobrança do vereador e dos moradores faz toda a diferença.',
      citizenActionHint:
        'Mora perto? Diga abaixo se o problema já foi resolvido ou envie uma foto atual no Voz da Rua para cobrar providência.',
      steps,
      currentStep,
      daysSincePresentation: days,
      deadlineStatus,
      deadlineLabel,
      showCitizenCheck: true,
    }
  }

  if (family === 'pedido_informacao') {
    const steps: LifecycleStep[] = [
      { num: 1, label: 'Protocolo', shortLabel: 'Protocolo', detail: 'Vereador formaliza o pedido de fiscalização.' },
      { num: 2, label: 'Aprovação', shortLabel: 'Plenário', detail: 'Requerimento é aprovado pelos vereadores.' },
      { num: 3, label: 'Envio ao Prefeito', shortLabel: 'Ofício', detail: 'Ofício oficial é entregue ao Poder Executivo.' },
      { num: 4, label: 'Resposta Obrigatória', shortLabel: 'Prazo 30d', detail: 'Executivo tem prazo legal (15 a 30 dias) para responder.' },
      { num: 5, label: 'Fiscalização', shortLabel: 'Concluído', detail: 'Resposta vira base para cobrança ou CPI/denúncia.' },
    ]

    let currentStep = days != null && days > 7 ? 4 : 3
    if (prop.execution_status === 'atendido' || citizenConfirmedResolved) currentStep = 5

    let deadlineStatus: PropositionLifecycleInfo['deadlineStatus'] = 'ok'
    let deadlineLabel = 'Dentro do prazo legal'
    if (currentStep === 5) {
      deadlineStatus = 'completed'
      deadlineLabel = 'Resposta registrada'
    } else if (days != null) {
      if (days > 30) {
        deadlineStatus = 'overdue'
        deadlineLabel = `Prazo legal (30d) decorrido — há ${days} dias`
      } else if (days > 15) {
        deadlineStatus = 'warning'
        deadlineLabel = `Prazo limite (15–30d) — há ${days} dias`
      } else {
        deadlineStatus = 'ok'
        deadlineLabel = `No prazo legal (${days} de 30 dias)`
      }
    }

    return {
      family,
      familyLabel: 'Fiscalização / Pedido de Informação',
      isBindingOnMayor: true,
      bindingBadge: 'Resposta Obrigatória por Lei (15–30 dias)',
      whatHappensNext:
        'Diferente de uma Indicação, o Pedido de Informação tem força fiscalizatória: após aprovado e enviado, o Prefeito é obrigado a responder dentro do prazo legal (em regra 15 a 30 dias), sob pena de infração político-administrativa.',
      citizenActionHint:
        'Se o prazo de 30 dias já passou e não há resposta pública, cobre o vereador autor para acionar o Ministério Público ou a Mesa Diretora.',
      steps,
      currentStep,
      daysSincePresentation: days,
      deadlineStatus,
      deadlineLabel,
      showCitizenCheck: true,
    }
  }

  if (family === 'projeto_lei') {
    const steps: LifecycleStep[] = [
      { num: 1, label: 'Protocolo', shortLabel: 'Protocolo', detail: 'Projeto entra oficialmente na pauta da Câmara.' },
      { num: 2, label: 'Comissões', shortLabel: 'Comissões', detail: 'CCJ e Finanças analisam legalidade e impacto.' },
      { num: 3, label: 'Votação', shortLabel: 'Plenário', detail: 'Vereadores debatem e votam em Plenário.' },
      { num: 4, label: 'Sanção / Veto', shortLabel: 'Prefeito', detail: 'Prefeito tem 15 dias úteis para sancionar ou vetar.' },
      { num: 5, label: 'Virou Lei!', shortLabel: 'Lei Oficial', detail: 'Norma publicada passa a valer na cidade.' },
    ]

    let currentStep = 2
    if (isEnacted) currentStep = 5
    else if (prop.status === 'aprovado') currentStep = 4
    else if (prop.status === 'rejeitado' || prop.status === 'arquivado' || prop.status === 'retirado') {
      currentStep = 3
    }

    let deadlineStatus: PropositionLifecycleInfo['deadlineStatus'] = 'neutral'
    let deadlineLabel = 'Em tramitação nas comissões'
    if (isEnacted) {
      deadlineStatus = 'completed'
      deadlineLabel = prop.enacted_law_number ? `Virou ${prop.enacted_law_number}` : 'Sancionado / Em vigor'
    } else if (prop.status === 'rejeitado' || prop.status === 'arquivado') {
      deadlineStatus = 'neutral'
      deadlineLabel = prop.status === 'rejeitado' ? 'Rejeitado' : 'Arquivado'
    } else if (days != null && days >= 120) {
      deadlineStatus = 'overdue'
      deadlineLabel = `Parado há ${Math.floor(days / 30)} meses (${days}d)`
    } else if (days != null && days >= 60) {
      deadlineStatus = 'warning'
      deadlineLabel = `Tramita há ${days} dias`
    } else if (days != null) {
      deadlineStatus = 'ok'
      deadlineLabel = `Protocolado há ${days} dias`
    }

    return {
      family,
      familyLabel: 'Projeto Normativo (Lei / Emenda / Resolução)',
      isBindingOnMayor: true,
      bindingBadge: isEnacted ? 'Lei em vigor' : 'Pode virar lei obrigatória',
      whatHappensNext: isEnacted
        ? 'Este projeto concluiu todas as etapas na Câmara e foi convertido em norma oficial de São Gabriel.'
        : 'Para virar lei, o texto precisa de parecer nas comissões (como a CCJ), aprovação por maioria no Plenário e sanção do Prefeito (que tem 15 dias úteis para sancionar ou vetar).',
      citizenActionHint:
        'Se o projeto está parado há muitos meses, você pode cobrar o presidente da comissão ou o autor para colocá-lo em votação.',
      steps,
      currentStep,
      daysSincePresentation: days,
      deadlineStatus,
      deadlineLabel,
      showCitizenCheck: false,
    }
  }

  if (family === 'anteprojeto') {
    const steps: LifecycleStep[] = [
      { num: 1, label: 'Sugestão', shortLabel: 'Protocolo', detail: 'Vereador elabora minuta de lei.' },
      { num: 2, label: 'Envio ao Prefeito', shortLabel: 'Executivo', detail: 'Encaminhado ao Prefeito como sugestão.' },
      { num: 3, label: 'Adoção', shortLabel: 'Análise', detail: 'Prefeito decide se adota ou não a proposta.' },
      { num: 4, label: 'Vira PL', shortLabel: 'Projeto de Lei', detail: 'Só tramita se o Executivo reenviar como PL.' },
    ]
    return {
      family,
      familyLabel: 'Anteprojeto de Lei (Sugestão)',
      isBindingOnMayor: false,
      bindingBadge: 'Não vira lei sozinho (depende do Prefeito)',
      whatHappensNext:
        'Anteprojeto é apenas uma sugestão de lei enviada ao Prefeito em assuntos que a Constituição reserva ao Executivo (como gastos ou estrutura da Prefeitura). Ele NÃO vira lei sozinho — só tramita se o Prefeito adotar e enviar como Projeto de Lei.',
      citizenActionHint:
        'Fique atento: muitos vereadores apresentam anteprojetos que nunca viram lei porque dependem do aval do Executivo.',
      steps,
      currentStep: 2,
      daysSincePresentation: days,
      deadlineStatus: days != null && days >= 90 ? 'warning' : 'neutral',
      deadlineLabel: days != null ? `Enviado há ${days} dias` : 'Sugestão ao Executivo',
      showCitizenCheck: false,
    }
  }

  // Homenagem / Expediente
  return {
    family: 'homenagem',
    familyLabel: 'Homenagem / Expediente',
    isBindingOnMayor: false,
    bindingBadge: 'Ato simbólico / administrativo',
    whatHappensNext:
      'Matéria de caráter simbólico (Voto de Louvor / Moção) ou expediente interno. Após leitura/aprovação em Plenário, a Câmara emite o diploma ou ofício correspondente — não gera obra, serviço nem obrigação legal.',
    citizenActionHint: 'Use o filtro de Projetos de Lei ou Fiscalização para acompanhar matérias com impacto prático na cidade.',
    steps: [
      { num: 1, label: 'Protocolo', shortLabel: 'Protocolo', detail: 'Registro na Câmara.' },
      { num: 2, label: 'Plenário', shortLabel: 'Plenário', detail: 'Leitura ou votação simbólica.' },
      { num: 3, label: 'Ofício / Diploma', shortLabel: 'Entrega', detail: 'Expedição do documento.' },
    ],
    currentStep: 3,
    daysSincePresentation: days,
    deadlineStatus: 'neutral',
    deadlineLabel: 'Ato simbólico / expediente',
    showCitizenCheck: false,
  }
}
