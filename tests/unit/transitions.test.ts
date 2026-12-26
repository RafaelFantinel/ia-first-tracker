import { describe, expect, it } from "vitest";
import { EVENT_TYPES, STAGES, type EventType } from "@/domain/constants";
import { canInsert, canTransition, moveEvent, quickActions, replay, roleCanRecord } from "@/domain/transitions";

const line = (...types: EventType[]) => types.map((type, i) => ({ type, seq: i, occurredAt: new Date(i * 1000) }));
const at = (s: number) => new Date(s * 1000);

describe("transições", () => {
  it("aceita exatamente as previstas", () => {
    const allowed = EVENT_TYPES.flatMap((e) => STAGES.filter((s) => canTransition(s, e)).map((s) => `${s}>${e}`));
    expect(allowed.sort()).toEqual(
      [
        "backlog>entered_dev", "in_dev>pr_opened", "returned>pr_opened", "pr_open>entered_qa", "returned>entered_qa",
        "qa_queue>qa_started", "in_qa>qa_returned", "in_qa>qa_approved", "approved>defect_escaped",
        ...["backlog", "in_dev", "pr_open", "qa_queue", "in_qa", "returned"].map((s) => `${s}>cancelled`),
      ].sort(),
    );
  });
  it("reconstrói a etapa e desde quando", () => {
    expect(replay([])).toEqual({ stage: "backlog", since: null, consistent: true });
    const r = replay(line("entered_dev", "pr_opened", "entered_qa", "qa_started", "qa_approved", "defect_escaped"));
    expect(r).toEqual({ stage: "approved", since: at(4), consistent: true });
  });
  it("ignora invalidados e acusa lacuna", () => {
    const events = line("entered_dev", "pr_opened", "entered_qa");
    expect(replay(events.map((e, i) => ({ ...e, invalidated: i === 2 }))).stage).toBe("pr_open");
    expect(replay(events.map((e, i) => ({ ...e, invalidated: i === 1 })))).toMatchObject({ stage: "qa_queue", consistent: false });
  });
  it("bloqueia salto e evento retroativo que quebre o seguinte", () => {
    const events = line("entered_dev", "pr_opened", "entered_qa");
    expect(canInsert(events, "qa_approved", at(9))).toEqual({ ok: false, from: "qa_queue" });
    expect(canInsert(events, "pr_opened", at(0.5)).ok).toBe(false);
    expect(canInsert(events, "cancelled", at(0.5)).ok).toBe(false);
  });
  it("permite preencher a lacuna deixada por uma invalidação", () => {
    const events = line("entered_dev", "pr_opened", "entered_qa").map((e, i) => ({ ...e, invalidated: i === 1 }));
    expect(canInsert(events, "pr_opened", at(1.5)).ok).toBe(true);
  });
  it("arrastar entre colunas vira um único evento, sem pular etapa nem voltar", () => {
    expect(moveEvent("in_dev", "pr_open", "dev")).toBe("pr_opened");
    expect(moveEvent("returned", "qa_queue", "dev")).toBe("entered_qa");
    expect(moveEvent("in_qa", "returned", "qa")).toBe("qa_returned");
    expect(moveEvent("in_dev", "in_qa", "tech_lead")).toBeUndefined();
    expect(moveEvent("pr_open", "in_dev", "tech_lead")).toBeUndefined();
    expect(moveEvent("in_qa", "approved", "dev")).toBeUndefined();
    expect(moveEvent("in_dev", "in_dev", "dev")).toBeUndefined();
  });
  it("ações rápidas dependem de etapa e papel", () => {
    expect(quickActions("in_qa", "qa")).toEqual(["qa_approved", "qa_returned"]);
    expect(quickActions("in_qa", "dev")).toEqual([]);
    expect(quickActions("returned", "dev")).toEqual(["pr_opened", "entered_qa"]);
    expect(roleCanRecord("dev", "qa_approved")).toBe(false);
  });
});
