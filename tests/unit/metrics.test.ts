import { describe, expect, it } from "vitest";
import type { EventType, ReturnReason, Severity } from "@/domain/constants";
import {
  compare, inPeriod, median, medianStat, percentStat, stageTimes, stalled, storyMetrics, summarize, weekly, weekStart,
  type FactEvent, type StoryFacts,
} from "@/domain/metrics";

const T0 = Date.parse("2026-03-02T12:00:00Z");
type Step = [EventType, number, { reason?: ReturnReason; severity?: Severity; invalidated?: boolean }?];

const events = (steps: Step[], start = T0): FactEvent[] =>
  steps.map(([type, hour, extra], seq) => ({ type, seq, occurredAt: new Date(start + hour * 3_600_000), ...extra }));

let next = 0;
const story = (steps: Step[], extra: Partial<StoryFacts> = {}, start = T0): StoryFacts => ({
  id: `s${next++}`, externalKey: null, title: "x", developerId: "d", developerName: "D", developerLevel: "pleno",
  demandType: "feature", complexity: "low", skillUsed: null, hasTestEvidence: false, planReviewedByLead: false,
  createdAt: new Date(start), events: events(steps, start), ...extra,
});

const STRAIGHT: Step[] = [
  ["entered_dev", 0], ["pr_opened", 10], ["entered_qa", 12], ["qa_started", 20], ["qa_approved", 25],
];
const ONE_RETURN: Step[] = [
  ["entered_dev", 0], ["pr_opened", 10], ["entered_qa", 12], ["qa_started", 20],
  ["qa_returned", 24, { reason: "bug" }], ["pr_opened", 30], ["entered_qa", 31], ["qa_started", 34], ["qa_approved", 36],
];

describe("mediana", () => {
  it("ímpar, par, desordenada e vazia", () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([10, 2, 4, 100])).toBe(7);
    expect(median([])).toBeNull();
  });
  it("ignora valores ausentes no n e sinaliza amostra pequena abaixo de 5", () => {
    expect(medianStat([1, null, 3])).toEqual({ value: 2, mean: 2, n: 2, small: true });
    expect(medianStat([1, 2, 3, 4]).small).toBe(true);
    expect(medianStat([1, 2, 3, 4, 100])).toMatchObject({ value: 3, n: 5, small: false });
  });
});

describe("percentual", () => {
  it("calcula com n e não divide por zero", () => {
    expect(percentStat(3, 12)).toMatchObject({ value: 25, n: 12, small: false });
    expect(percentStat(0, 0)).toMatchObject({ value: null, n: 0, small: true });
  });
});

describe("métricas de uma história", () => {
  it("fluxo direto", () => {
    expect(storyMetrics(story(STRAIGHT))).toMatchObject({
      devToPr: 10, qaQueue: 8, qaToApproval: 5, leadTime: 25, returns: 0,
    });
  });
  it("com volta: usa o primeiro PR, o primeiro QA e soma as filas", () => {
    expect(storyMetrics(story(ONE_RETURN))).toMatchObject({
      devToPr: 10, qaQueue: 8 + 3, qaToApproval: 16, leadTime: 36, returns: 1,
    });
  });
  it("várias voltas, inclusive direto do retorno para a fila", () => {
    const m = storyMetrics(story([
      ["entered_dev", 0], ["pr_opened", 1], ["entered_qa", 2], ["qa_started", 4], ["qa_returned", 5],
      ["entered_qa", 6], ["qa_started", 9], ["qa_returned", 10], ["entered_qa", 11], ["qa_started", 15], ["qa_approved", 16],
    ]));
    expect(m).toMatchObject({ qaQueue: 2 + 3 + 4, returns: 2, qaToApproval: 12 });
  });
  it("etapa em aberto não vira duração", () => {
    expect(storyMetrics(story([["entered_dev", 0], ["pr_opened", 5], ["entered_qa", 6]]))).toMatchObject({
      devToPr: 5, qaQueue: null, qaToApproval: null, leadTime: null, approved: false,
    });
    expect(storyMetrics(story(ONE_RETURN.slice(0, 7))).qaQueue).toBeNull();
  });
  it("ignora evento invalidado e não inventa fila quando sobra lacuna", () => {
    const fixed: Step[] = [["entered_dev", 0], ["pr_opened", 3, { invalidated: true }], ["pr_opened", 7]];
    expect(storyMetrics(story(fixed)).devToPr).toBe(7);
    const gap = ONE_RETURN.map((s, i): Step => (i === 3 ? [s[0], s[1], { invalidated: true }] : s));
    expect(storyMetrics(story(gap)).qaQueue).toBeNull();
    // Primeiro PR invalidado: não pode usar o PR da segunda passagem (30h).
    const noPr = ONE_RETURN.map((s, i): Step => (i === 1 ? [s[0], s[1], { invalidated: true }] : s));
    expect(storyMetrics(story(noPr))).toMatchObject({ devToPr: null, leadTime: 36 });
  });
  it("ordena por horário, não por ordem de gravação", () => {
    expect(storyMetrics({ events: events(STRAIGHT).reverse() }).leadTime).toBe(25);
  });
});

describe("tempo por etapa", () => {
  const hoursOf = (steps: Step[], now?: Date) => {
    const t = stageTimes(events(steps), now)!;
    return [t.in_dev, t.pr_open, t.qa_queue, t.in_qa, t.returned].map((x) => x.hours);
  };
  it("soma as passagens e fecha com o lead time; defeito posterior não conta", () => {
    const steps: Step[] = [...ONE_RETURN, ["defect_escaped", 500, { severity: "low" }]];
    expect(hoursOf(steps)).toEqual([10, 2 + 1, 8 + 3, 4 + 2, 6]);
    expect(hoursOf(steps).reduce((a, b) => a + b)).toBe(storyMetrics(story(steps)).leadTime);
    expect(stageTimes(events(steps))!.qa_queue).toMatchObject({ passes: 2, open: false });
  });
  it("etapa atual conta até agora só quando pedido; cancelamento encerra", () => {
    const steps: Step[] = [["entered_dev", 0], ["pr_opened", 10]];
    expect(hoursOf(steps)).toEqual([10, 0, 0, 0, 0]);
    expect(hoursOf(steps, new Date(T0 + 15 * 3_600_000))).toEqual([10, 5, 0, 0, 0]);
    expect(stageTimes(events(steps))!.pr_open.open).toBe(true);
    expect(hoursOf([...steps, ["cancelled", 12]], new Date(T0 + 99 * 3_600_000))).toEqual([10, 2, 0, 0, 0]);
  });
  it("lacuna não gera número", () => {
    expect(stageTimes(events([["entered_dev", 0], ["entered_qa", 5]]))).toBeNull();
  });
  it("no resumo, parcelas somam 100% e quem não voltou fica fora da mediana de retorno", () => {
    const { stages } = summarize([story(STRAIGHT), story(ONE_RETURN), story([["entered_dev", 0]])]);
    expect(stages.reduce((sum, s) => sum + s.sharePct!, 0)).toBeCloseTo(100, 6);
    expect(stages.find((s) => s.stage === "in_dev")!.time).toMatchObject({ value: 10, n: 2 });
    expect(stages.find((s) => s.stage === "returned")!.time).toMatchObject({ value: 6, n: 1 });
  });
});

describe("resumo", () => {
  const sample = [
    story(STRAIGHT, { hasTestEvidence: true, planReviewedByLead: true }),
    story(ONE_RETURN, { hasTestEvidence: true }),
    story([...STRAIGHT, ["defect_escaped", 90, { severity: "high" }]]),
    story([["entered_dev", 0]]),
    story([]),
    story([["entered_dev", 0], ["cancelled", 2]], { hasTestEvidence: true }),
  ];
  const s = summarize(sample);
  it("separa contagens e tira canceladas das métricas", () => {
    expect(s.counts).toEqual({ stories: 5, started: 4, approved: 3, cancelled: 1 });
    expect(s.testEvidence).toMatchObject({ value: 50, n: 4, small: true });
    expect(s.planReviewed).toMatchObject({ value: 25, n: 4 });
  });
  it("voltas e sem volta contam só aprovadas", () => {
    expect(s.returnsPerStory).toMatchObject({ value: 0, mean: 1 / 3, n: 3 });
    expect(s.noReturn.value).toBeCloseTo(66.67, 1);
    expect(s.returnReasons).toEqual({ total: 1, items: [{ reason: "bug", count: 1 }] });
  });
  it("defeitos por severidade", () => {
    expect(s.defects.total).toBe(1);
    expect(s.defects.bySeverity.find((d) => d.severity === "high")?.count).toBe(1);
    expect(s.defects.storiesWithDefect.value).toBeCloseTo(33.33, 1);
  });
  it("compara com variação percentual e sem dividir por zero", () => {
    const slow = summarize([story([["entered_dev", 0], ["pr_opened", 20]])]);
    const fast = summarize([story([["entered_dev", 0], ["pr_opened", 15]])]);
    const row = (key: string) => compare(slow, fast).find((r) => r.key === key)!;
    expect(row("devToPr")).toMatchObject({ deltaPct: -25, small: true });
    expect(row("leadTime").deltaPct).toBeNull();
    expect(row("testEvidence").deltaPct).toBeNull();
  });
});

describe("tempo parado, períodos e semanas", () => {
  it("lista as mais antigas por etapa e omite finalizadas", () => {
    const now = new Date(T0 + 100 * 3_600_000);
    const groups = stalled([story([["entered_dev", 50]]), story([["entered_dev", 10]]), story(STRAIGHT), story([])], now);
    expect(groups.map((g) => [g.stage, g.items.map((i) => i.hours)])).toEqual([["backlog", [100]], ["in_dev", [90, 50]]]);
  });
  it("limites do período são inclusivos e no fuso configurado", () => {
    // 01:30 UTC de 3/mar ainda é 2/mar em São Paulo.
    const s = story([["entered_dev", 0]], {}, Date.parse("2026-03-03T01:30:00Z"));
    expect(inPeriod(s, "2026-03-02", "2026-03-02", "America/Sao_Paulo")).toBe(true);
    expect(inPeriod(s, "2026-03-02", "2026-03-02", "UTC")).toBe(false);
  });
  it("agrupa por semana iniciada na segunda", () => {
    expect(weekStart("2026-03-01")).toBe("2026-02-23");
    expect(weekStart("2026-03-02")).toBe("2026-03-02");
    const w = weekly([story(STRAIGHT), story(STRAIGHT, {}, T0 - 7 * 86_400_000)], "UTC");
    expect(w.map((x) => [x.week, x.counts.stories])).toEqual([["2026-02-23", 1], ["2026-03-02", 1]]);
  });
});
