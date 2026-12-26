import {
  RETURN_REASONS,
  SEVERITIES,
  SMALL_SAMPLE,
  STAGES,
  type Complexity,
  type DemandType,
  type Level,
  type ReturnReason,
  type Severity,
  type Stage,
} from "./constants";
import { replay, validTimeline, type TimelineEvent } from "./transitions";

const HOUR = 3_600_000;

export interface FactEvent extends TimelineEvent {
  reason?: ReturnReason;
  severity?: Severity;
}

export interface StoryFacts {
  id: string;
  externalKey: string | null;
  title: string;
  developerId: string;
  developerName: string;
  developerLevel: Level | null;
  demandType: DemandType;
  complexity: Complexity;
  skillUsed: string | null;
  hasTestEvidence: boolean;
  planReviewedByLead: boolean;
  createdAt: Date;
  events: FactEvent[];
}

/** `n` é sempre a quantidade de observações por trás de `value`. */
export interface Stat {
  value: number | null;
  mean: number | null;
  n: number;
  small: boolean;
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const mean = (v: readonly number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const isSmall = (n: number) => n < SMALL_SAMPLE;

export function medianStat(values: readonly (number | null)[]): Stat {
  const v = values.filter((x): x is number => x !== null);
  return { value: median(v), mean: mean(v), n: v.length, small: isSmall(v.length) };
}

export function percentStat(hits: number, n: number): Stat {
  const value = n ? (hits / n) * 100 : null;
  return { value, mean: value, n, small: isSmall(n) };
}

/** Durações em horas corridas; null quando a etapa ainda não terminou ou a linha do tempo tem lacuna. */
export function storyMetrics(story: Pick<StoryFacts, "events">) {
  const events = validTimeline(story.events);
  const first = (type: FactEvent["type"]) => events.find((e) => e.type === type)?.occurredAt.getTime() ?? null;
  const diff = (from: number | null, to: number | null) =>
    from === null || to === null || to < from ? null : (to - from) / HOUR;

  // Soma de todas as passagens pela fila; uma passagem aberta deixa a história de fora.
  let queue: number | null = null;
  let waitingSince: number | null = null;
  for (const e of events) {
    if (e.type === "entered_qa") {
      waitingSince = e.occurredAt.getTime();
    } else if (e.type === "qa_started") {
      if (waitingSince !== null) queue = (queue ?? 0) + (e.occurredAt.getTime() - waitingSince) / HOUR;
      waitingSince = null;
    }
  }
  if (waitingSince !== null) queue = null;

  // Com lacuna, "o primeiro PR" pode ser na verdade o segundo: melhor sem valor do que com valor errado.
  const whole = replay(events).consistent;

  const enteredDev = first("entered_dev");
  const approved = first("qa_approved");
  return {
    devToPr: whole ? diff(enteredDev, first("pr_opened")) : null,
    qaQueue: whole ? queue : null,
    qaToApproval: whole ? diff(first("qa_started"), approved) : null,
    leadTime: diff(enteredDev, approved),
    returns: events.filter((e) => e.type === "qa_returned").length,
    started: enteredDev !== null,
    approved: approved !== null,
  };
}

export function summarize(all: readonly StoryFacts[]) {
  const rows = all.map((story) => ({ story, m: storyMetrics(story), stage: replay(story.events).stage }));
  const active = rows.filter((r) => r.stage !== "cancelled");
  const started = active.filter((r) => r.m.started);
  const approved = active.filter((r) => r.m.approved);

  const valid = active.flatMap((r) => validTimeline(r.story.events));
  const returns = valid.filter((e) => e.type === "qa_returned");
  const defects = valid.filter((e) => e.type === "defect_escaped");
  const withDefect = approved.filter((r) => validTimeline(r.story.events).some((e) => e.type === "defect_escaped"));

  return {
    counts: {
      stories: active.length,
      started: started.length,
      approved: approved.length,
      cancelled: rows.length - active.length,
    },
    devToPr: medianStat(active.map((r) => r.m.devToPr)),
    qaQueue: medianStat(active.map((r) => r.m.qaQueue)),
    qaToApproval: medianStat(active.map((r) => r.m.qaToApproval)),
    leadTime: medianStat(active.map((r) => r.m.leadTime)),
    returnsPerStory: medianStat(approved.map((r) => r.m.returns)),
    noReturn: percentStat(approved.filter((r) => r.m.returns === 0).length, approved.length),
    testEvidence: percentStat(started.filter((r) => r.story.hasTestEvidence).length, started.length),
    planReviewed: percentStat(started.filter((r) => r.story.planReviewedByLead).length, started.length),
    defects: {
      total: defects.length,
      bySeverity: SEVERITIES.map((severity) => ({
        severity,
        count: defects.filter((d) => d.severity === severity).length,
      })),
      storiesWithDefect: percentStat(withDefect.length, approved.length),
    },
    returnReasons: {
      total: returns.length,
      items: RETURN_REASONS.map((reason) => ({ reason, count: returns.filter((r) => r.reason === reason).length }))
        .filter((r) => r.count > 0)
        .sort((a, b) => b.count - a.count),
    },
  };
}
export type Summary = ReturnType<typeof summarize>;

export function stalled(stories: readonly StoryFacts[], now: Date, perStage = 3) {
  const open = stories
    .map((s) => {
      const { stage, since } = replay(s.events);
      const start = since ?? s.createdAt;
      return {
        id: s.id,
        externalKey: s.externalKey,
        title: s.title,
        stage,
        since: start,
        hours: Math.max(0, (now.getTime() - start.getTime()) / HOUR),
      };
    })
    .filter((s) => s.stage !== "approved" && s.stage !== "cancelled")
    .sort((a, b) => b.hours - a.hours);
  return STAGES.map((stage: Stage) => {
    const items = open.filter((s) => s.stage === stage);
    return { stage, total: items.length, items: items.slice(0, perStage) };
  }).filter((g) => g.total > 0);
}

export function compare(baseline: Summary, pilot: Summary) {
  // As voltas usam a média: com valores 0, 1 e 2 a mediana quase não se move.
  const asMean = (s: Stat): Stat => ({ ...s, value: s.mean });
  const row = (key: string, unit: "hours" | "percent" | "count", lowerIsBetter: boolean, get: (s: Summary) => Stat) => {
    const b = get(baseline);
    const p = get(pilot);
    const deltaPct =
      b.value === null || p.value === null || b.value === 0 ? null : ((p.value - b.value) / b.value) * 100;
    return { key, unit, lowerIsBetter, baseline: b, pilot: p, deltaPct, small: b.small || p.small };
  };
  return [
    row("leadTime", "hours", true, (s) => s.leadTime),
    row("devToPr", "hours", true, (s) => s.devToPr),
    row("qaQueue", "hours", true, (s) => s.qaQueue),
    row("qaToApproval", "hours", true, (s) => s.qaToApproval),
    row("returnsPerStory", "count", true, (s) => asMean(s.returnsPerStory)),
    row("noReturn", "percent", false, (s) => s.noReturn),
    row("storiesWithDefect", "percent", true, (s) => s.defects.storiesWithDefect),
    row("testEvidence", "percent", false, (s) => s.testEvidence),
    row("planReviewed", "percent", false, (s) => s.planReviewed),
  ];
}
export type ComparisonRow = ReturnType<typeof compare>[number];

/** Dia civil (YYYY-MM-DD) de um instante no fuso dado. */
export function localDay(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Data que coloca a história em um período: entrada em dev ou, se não houver, criação. */
export function referenceDate(story: Pick<StoryFacts, "events" | "createdAt">) {
  return validTimeline(story.events).find((e) => e.type === "entered_dev")?.occurredAt ?? story.createdAt;
}

export function inPeriod(story: StoryFacts, from: string | undefined, to: string | undefined, timeZone: string) {
  if (!from && !to) return true;
  const day = localDay(referenceDate(story), timeZone);
  return (!from || day >= from) && (!to || day <= to);
}

export function weekStart(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Resumo por semana (segunda a domingo) da data de referência das histórias. */
export function weekly(stories: readonly StoryFacts[], timeZone: string) {
  const groups = Map.groupBy(stories, (s) => weekStart(localDay(referenceDate(s), timeZone)));
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([week, items]) => ({ week, ...summarize(items) }));
}
