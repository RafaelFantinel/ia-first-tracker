import type { EventType, Role, Stage } from "./constants";

/** Etapas de origem aceitas por cada evento. */
const FROM: Record<EventType, readonly Stage[]> = {
  entered_dev: ["backlog"],
  pr_opened: ["in_dev", "returned"],
  entered_qa: ["pr_open", "returned"],
  qa_started: ["qa_queue"],
  qa_returned: ["in_qa"],
  qa_approved: ["in_qa"],
  defect_escaped: ["approved"],
  cancelled: ["backlog", "in_dev", "pr_open", "qa_queue", "in_qa", "returned"],
};

const TARGET: Record<EventType, Stage> = {
  entered_dev: "in_dev",
  pr_opened: "pr_open",
  entered_qa: "qa_queue",
  qa_started: "in_qa",
  qa_returned: "returned",
  qa_approved: "approved",
  defect_escaped: "approved",
  cancelled: "cancelled",
};

const ROLES_FOR: Record<EventType, readonly Role[]> = {
  entered_dev: ["dev", "tech_lead"],
  pr_opened: ["dev", "tech_lead"],
  entered_qa: ["dev", "tech_lead"],
  qa_started: ["qa", "tech_lead"],
  qa_returned: ["qa", "tech_lead"],
  qa_approved: ["qa", "tech_lead"],
  defect_escaped: ["dev", "qa", "tech_lead"],
  cancelled: ["dev", "tech_lead"],
};

export const canTransition = (from: Stage, type: EventType) => FROM[type].includes(from);
export const targetStage = (type: EventType) => TARGET[type];
export const roleCanRecord = (role: Role, type: EventType) => ROLES_FOR[type].includes(role);

/** Botões do quadro; defeito e cancelamento ficam no detalhe. */
export function quickActions(stage: Stage, role: Role): EventType[] {
  const order: EventType[] = ["entered_dev", "pr_opened", "entered_qa", "qa_started", "qa_approved", "qa_returned"];
  return order.filter((t) => canTransition(stage, t) && roleCanRecord(role, t));
}

/** Evento que leva de uma coluna do quadro a outra; undefined se o movimento não existe ou o papel não pode. */
export const moveEvent = (from: Stage, to: Stage, role: Role) =>
  quickActions(from, role).find((t) => targetStage(t) === to);

export interface TimelineEvent {
  type: EventType;
  occurredAt: Date;
  /** Ordem de gravação, desempata eventos no mesmo instante. */
  seq: number;
  invalidated?: boolean;
}

/** Eventos válidos em ordem cronológica: a única visão que métricas e etapa usam. */
export function validTimeline<T extends TimelineEvent>(events: readonly T[]): T[] {
  return events
    .filter((e) => !e.invalidated)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.seq - b.seq);
}

export function replay(events: readonly TimelineEvent[]) {
  const timeline = validTimeline(events);
  let stage: Stage = "backlog";
  let since: Date | null = null;
  let consistent = true;
  for (const e of timeline) {
    if (!canTransition(stage, e.type)) consistent = false;
    const next = targetStage(e.type);
    if (next !== stage) since = e.occurredAt;
    stage = next;
  }
  return { stage, since, consistent };
}

/**
 * Um evento novo pode ser retroativo. Ele precisa encaixar depois do anterior e
 * não pode quebrar o seguinte. Se já havia lacuna naquele ponto (por causa de uma
 * invalidação), basta encaixar com o anterior: é assim que a lacuna é preenchida.
 */
export function canInsert(events: readonly TimelineEvent[], type: EventType, occurredAt: Date) {
  const timeline = validTimeline(events);
  const before = timeline.filter((e) => e.occurredAt.getTime() <= occurredAt.getTime());
  const next = timeline[before.length];
  const prev = before.at(-1);
  const from: Stage = prev ? targetStage(prev.type) : "backlog";
  if (!canTransition(from, type)) return { ok: false as const, from };
  if (next && canTransition(from, next.type) && !canTransition(targetStage(type), next.type)) {
    return { ok: false as const, from };
  }
  return { ok: true as const, from };
}
