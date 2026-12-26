export const ROLES = ["tech_lead", "dev", "qa"] as const;
export const LEVELS = ["junior", "pleno", "senior"] as const;
export const DEMAND_TYPES = ["feature", "bug", "tech_improvement", "other"] as const;
export const COMPLEXITIES = ["low", "medium", "high"] as const;
export const STAGES = [
  "backlog",
  "in_dev",
  "pr_open",
  "qa_queue",
  "in_qa",
  "returned",
  "approved",
  "cancelled",
] as const;
/** Etapas entre a entrada em dev e a aprovação: a soma delas é o lead time. */
export const FLOW_STAGES = ["in_dev", "pr_open", "qa_queue", "in_qa", "returned"] as const satisfies readonly (typeof STAGES)[number][];
export const EVENT_TYPES = [
  "entered_dev",
  "pr_opened",
  "entered_qa",
  "qa_started",
  "qa_returned",
  "qa_approved",
  "defect_escaped",
  "cancelled",
] as const;
export const RETURN_REASONS = [
  "ambiguous_rule",
  "bug",
  "missing_test",
  "environment",
  "test_data",
  "regression",
  "contract",
  "other",
] as const;
export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const PERIOD_KINDS = ["baseline", "pilot"] as const;

export type Role = (typeof ROLES)[number];
export type Level = (typeof LEVELS)[number];
export type DemandType = (typeof DEMAND_TYPES)[number];
export type Complexity = (typeof COMPLEXITIES)[number];
export type Stage = (typeof STAGES)[number];
export type FlowStage = (typeof FLOW_STAGES)[number];
export type EventType = (typeof EVENT_TYPES)[number];
export type ReturnReason = (typeof RETURN_REASONS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type PeriodKind = (typeof PERIOD_KINDS)[number];

/** Abaixo disso a UI avisa que a amostra é pequena. */
export const SMALL_SAMPLE = 5;

export const ROLE_LABEL: Record<Role, string> = { tech_lead: "Tech lead", dev: "Dev", qa: "QA" };
export const LEVEL_LABEL: Record<Level, string> = { junior: "Júnior", pleno: "Pleno", senior: "Sênior" };
export const DEMAND_LABEL: Record<DemandType, string> = {
  feature: "Funcionalidade",
  bug: "Correção",
  tech_improvement: "Melhoria técnica",
  other: "Outro",
};
export const COMPLEXITY_LABEL: Record<Complexity, string> = { low: "Baixa", medium: "Média", high: "Alta" };
export const STAGE_LABEL: Record<Stage, string> = {
  backlog: "Backlog",
  in_dev: "Em dev",
  pr_open: "PR aberto",
  qa_queue: "Fila QA",
  in_qa: "Em QA",
  returned: "Retorno para dev",
  approved: "Aprovado",
  cancelled: "Cancelada",
};
export const EVENT_LABEL: Record<EventType, string> = {
  entered_dev: "Entrou em dev",
  pr_opened: "PR aberto",
  entered_qa: "Entrou na fila de QA",
  qa_started: "QA iniciado",
  qa_returned: "Devolvida pelo QA",
  qa_approved: "Aprovada pelo QA",
  defect_escaped: "Defeito escapado",
  cancelled: "Cancelada",
};
/** Verbo do botão de cada transição. */
export const EVENT_ACTION: Record<EventType, string> = {
  entered_dev: "Iniciar dev",
  pr_opened: "Abrir PR",
  entered_qa: "Enviar ao QA",
  qa_started: "Iniciar QA",
  qa_returned: "Devolver",
  qa_approved: "Aprovar",
  defect_escaped: "Registrar defeito",
  cancelled: "Cancelar história",
};
export const REASON_LABEL: Record<ReturnReason, string> = {
  ambiguous_rule: "Regra ambígua",
  bug: "Bug",
  missing_test: "Falta de teste",
  environment: "Ambiente",
  test_data: "Dado de teste",
  regression: "Regressão",
  contract: "Contrato",
  other: "Outro",
};
export const SEVERITY_LABEL: Record<Severity, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  critical: "Crítica",
};
export const PERIOD_LABEL: Record<PeriodKind, string> = { baseline: "Linha de base", pilot: "Piloto" };
