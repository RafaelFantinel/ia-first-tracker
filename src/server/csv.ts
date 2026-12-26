import { asc, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { qaReturns, escapedDefects, storyEvents, users } from "../db/schema";
import { FLOW_STAGES } from "../domain/constants";
import { stageTimes, storyMetrics, weekly, type Stat } from "../domain/metrics";
import { replay } from "../domain/transitions";
import { requireMember, type SessionUser } from "./auth";
import { filteredFacts } from "./dashboard";
import type { Filters } from "./schemas";
import { appTimeZone } from "./timezone";

type Cell = string | number | boolean | Date | null | undefined;

export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  // Texto iniciado por estes caracteres seria executado como fórmula pela planilha.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(header: string[], rows: Cell[][]) {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const file = (name: string, content: string) =>
  new Response(content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });

export async function exportStories(user: SessionUser, squadId: string, f: Filters) {
  await requireMember(user.id, squadId);
  const { inRange } = await filteredFacts(squadId, f);
  return file(
    "historias.csv",
    toCsv(
      [
        "story_id", "external_key", "title", "developer", "developer_level", "demand_type", "complexity", "skill_used",
        "has_test_evidence", "plan_reviewed_by_lead", "status", "created_at", "dev_to_pr_hours", "qa_queue_hours",
        "qa_to_approval_hours", "lead_time_hours", "qa_returns", "escaped_defects",
        ...FLOW_STAGES.map((s) => `hours_${s}`),
      ],
      inRange.map((s) => {
        const m = storyMetrics(s);
        // A etapa em andamento fica vazia: a duração dela ainda não é final.
        const times = stageTimes(s.events);
        const defects = s.events.filter((e) => e.type === "defect_escaped" && !e.invalidated).length;
        return [
          s.id, s.externalKey, s.title, s.developerName, s.developerLevel, s.demandType, s.complexity, s.skillUsed,
          s.hasTestEvidence, s.planReviewedByLead, replay(s.events).stage, s.createdAt, m.devToPr, m.qaQueue,
          m.qaToApproval, m.leadTime, m.returns, defects,
          ...FLOW_STAGES.map((k) => (times?.[k].passes && !times[k].open ? times[k].hours : null)),
        ];
      }),
    ),
  );
}

/** Inclui os invalidados, sinalizados: é o arquivo de auditoria. */
export async function exportEvents(user: SessionUser, squadId: string, f: Filters) {
  await requireMember(user.id, squadId);
  const { inRange } = await filteredFacts(squadId, f);
  const story = new Map(inRange.map((s) => [s.id, s]));
  const rows = inRange.length
    ? await db()
        .select({ e: storyEvents, by: users.name, reason: qaReturns.reason, severity: escapedDefects.severity })
        .from(storyEvents)
        .innerJoin(users, eq(users.id, storyEvents.recordedBy))
        .leftJoin(qaReturns, eq(qaReturns.eventId, storyEvents.id))
        .leftJoin(escapedDefects, eq(escapedDefects.eventId, storyEvents.id))
        .where(inArray(storyEvents.storyId, [...story.keys()]))
        .orderBy(asc(storyEvents.occurredAt), asc(storyEvents.seq))
    : [];
  return file(
    "eventos.csv",
    toCsv(
      [
        "event_id", "story_id", "external_key", "story_title", "event_type", "occurred_at", "recorded_at", "recorded_by",
        "recorded_late", "return_reason", "defect_severity", "invalidated", "invalidated_at", "invalidation_reason",
      ],
      rows.map(({ e, by, reason, severity }) => [
        e.id, e.storyId, story.get(e.storyId)!.externalKey, story.get(e.storyId)!.title, e.eventType, e.occurredAt,
        e.recordedAt, by, e.recordedLate, reason, severity, e.invalidatedAt !== null, e.invalidatedAt,
        e.invalidationReason,
      ]),
    ),
  );
}

export async function exportWeekly(user: SessionUser, squadId: string, f: Filters) {
  await requireMember(user.id, squadId);
  const { inRange } = await filteredFacts(squadId, f);
  const pair = (s: Stat): Cell[] => [s.value, s.n];
  return file(
    "resumo-semanal.csv",
    toCsv(
      [
        "week_start", "stories", "started", "approved", "cancelled", "median_dev_to_pr_hours", "n_dev_to_pr",
        "median_qa_queue_hours", "n_qa_queue", "median_qa_to_approval_hours", "n_qa_to_approval",
        "median_lead_time_hours", "n_lead_time", "mean_qa_returns", "n_qa_returns", "no_return_pct", "n_no_return",
        "test_evidence_pct", "n_test_evidence", "plan_reviewed_pct", "n_plan_reviewed", "escaped_defects",
        ...FLOW_STAGES.flatMap((s) => [`median_hours_${s}`, `n_hours_${s}`]),
      ],
      weekly(inRange, appTimeZone()).map((w) => [
        w.week, w.counts.stories, w.counts.started, w.counts.approved, w.counts.cancelled, ...pair(w.devToPr),
        ...pair(w.qaQueue), ...pair(w.qaToApproval), ...pair(w.leadTime), w.returnsPerStory.mean, w.returnsPerStory.n,
        ...pair(w.noReturn), ...pair(w.testEvidence), ...pair(w.planReviewed), w.defects.total,
        ...w.stages.flatMap((s) => pair(s.time)),
      ]),
    ),
  );
}
