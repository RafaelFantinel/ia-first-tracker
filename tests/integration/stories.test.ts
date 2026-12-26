import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as invalidateRoute } from "@/app/api/stories/[storyId]/events/[eventId]/invalidate/route";
import { POST as cancelRoute } from "@/app/api/stories/[storyId]/cancel/route";
import { PATCH as patchRoute } from "@/app/api/stories/[storyId]/route";
import { GET as boardRoute } from "@/app/api/squads/[squadId]/stories/route";
import { GET as dashboardRoute } from "@/app/api/squads/[squadId]/dashboard/route";
import { db } from "@/db";
import { stories } from "@/db/schema";
import { addEvent, ago, call, createStory, getStory, newSquad, type Actor, type Squad } from "./helpers";

let s: Squad;
beforeAll(async () => {
  s = await newSquad();
});

const invalidate = (as: Actor, storyId: string, eventId: string, reason: string | undefined) =>
  call(invalidateRoute, { as, params: { storyId, eventId }, body: { reason } });

async function toQa(squad: Squad) {
  const { json } = await createStory(squad);
  await addEvent(squad.dev, json.id, "entered_dev", ago(30));
  await addEvent(squad.dev, json.id, "pr_opened", ago(20));
  await addEvent(squad.dev, json.id, "entered_qa", ago(18));
  await addEvent(squad.qa, json.id, "qa_started", ago(10));
  return json.id as string;
}

describe("histórias e eventos", () => {
  it("cria e já inicia em dev, com horário do servidor", async () => {
    const before = Date.now();
    const res = await createStory(s, { startNow: true });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ status: "in_dev", developerLevel: "pleno" });
    const { json } = await getStory(s.dev, res.json.id);
    expect(json.events).toHaveLength(1);
    expect(json.events[0]).toMatchObject({ eventType: "entered_dev", recordedLate: false });
    expect(Date.parse(json.events[0].occurredAt)).toBeGreaterThanOrEqual(before);
  });

  it("valida campos obrigatórios e dev da squad, sem deixar história órfã", async () => {
    expect((await createStory(s, { title: "" })).json.error.code).toBe("VALIDATION_ERROR");
    const other = await newSquad();
    expect((await createStory(s, { developerId: other.dev.id })).json.error.code).toBe("VALIDATION_ERROR");
    expect((await createStory(s, { developerId: s.qa.id })).status).toBe(400);
    // QA não inicia dev: a criação inteira é desfeita.
    const denied = await createStory(s, { title: "não deve existir", startNow: true }, s.qa);
    expect(denied.json.error.code).toBe("FORBIDDEN");
    expect(await db().select().from(stories).where(eq(stories.title, "não deve existir"))).toHaveLength(0);
  });

  it("fluxo completo com volta, aprovação e defeito escapado", async () => {
    const id = await toQa(s);
    const back = await addEvent(s.qa, id, "qa_returned", { reason: "bug", comment: "caso de borda" });
    expect(back.status).toBe(201);
    await addEvent(s.dev, id, "pr_opened");
    await addEvent(s.dev, id, "entered_qa");
    await addEvent(s.qa, id, "qa_started");
    expect((await addEvent(s.qa, id, "defect_escaped", { severity: "low", description: "x" })).json.error.code).toBe("INVALID_TRANSITION");
    expect((await addEvent(s.qa, id, "qa_approved")).status).toBe(201);
    expect((await addEvent(s.qa, id, "defect_escaped")).json.error.code).toBe("VALIDATION_ERROR");
    expect((await addEvent(s.dev, id, "defect_escaped", { severity: "high", description: "falha em prod" })).status).toBe(201);
    const { json } = await getStory(s.lead, id);
    expect(json).toMatchObject({ status: "approved", timelineConsistent: true });
    expect(json.events).toHaveLength(10);
    expect(json.events[4].qaReturn).toEqual({ reason: "bug", comment: "caso de borda" });
    expect(json.events[9].defect.severity).toBe("high");
  });

  it("devolução sem motivo falha e não grava nada", async () => {
    const id = await toQa(s);
    const res = await addEvent(s.qa, id, "qa_returned");
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe("RETURN_REASON_REQUIRED");
    const { json } = await getStory(s.qa, id);
    expect(json).toMatchObject({ status: "in_qa" });
    expect(json.events).toHaveLength(4);
  });

  it("rejeita salto de etapa, futuro e papel sem permissão", async () => {
    const { json } = await createStory(s);
    expect((await addEvent(s.lead, json.id, "qa_approved")).json.error.code).toBe("INVALID_TRANSITION");
    const future = await addEvent(s.dev, json.id, "entered_dev", ago(-1));
    expect(future.json.error.code).toBe("FUTURE_TIMESTAMP");
    const id = await toQa(s);
    expect((await addEvent(s.dev, id, "qa_approved")).json.error.code).toBe("FORBIDDEN");
  });

  it("clique duplo simultâneo grava uma única transição", async () => {
    const { json } = await createStory(s);
    const res = await Promise.all([1, 2, 3].map(() => addEvent(s.dev, json.id, "entered_dev")));
    expect(res.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect((await getStory(s.dev, json.id)).json.events).toHaveLength(1);
  });

  it("cancela, preenche cancelled_at e tira do dashboard", async () => {
    const q = await newSquad();
    const { json } = await createStory(q, { startNow: true });
    expect((await call(cancelRoute, { as: q.dev, params: { storyId: json.id }, body: {} })).status).toBe(200);
    const got = (await getStory(q.dev, json.id)).json;
    expect(got.status).toBe("cancelled");
    expect(got.cancelledAt).toBeTruthy();
    const d = await call(dashboardRoute, { as: q.dev, params: { squadId: q.id } });
    expect(d.json.summary.counts).toEqual({ stories: 0, started: 0, approved: 0, cancelled: 1 });
  });

  it("PATCH edita metadados, mas não a etapa; o nível acompanha a troca de dev", async () => {
    const { json } = await createStory(s);
    const patch = (body: unknown) => call(patchRoute, { as: s.dev, params: { storyId: json.id }, body, method: "PATCH" });
    expect((await patch({ status: "approved" })).status).toBe(400);
    const ok = await patch({ hasTestEvidence: true, developerId: s.dev2.id });
    expect(ok.json).toMatchObject({ hasTestEvidence: true, developerLevel: "junior", status: "backlog", title: "História" });
  });
});

describe("correção de evento", () => {
  it("exige motivo, recalcula etapa e métricas e mantém o registro", async () => {
    const q = await newSquad();
    const id = await toQa(q);
    await addEvent(q.qa, id, "qa_approved", ago(5));
    const dash = async () => (await call(dashboardRoute, { as: q.lead, params: { squadId: q.id } })).json.summary;
    expect((await dash()).leadTime).toMatchObject({ value: expect.closeTo(25, 2), n: 1, small: true });

    const approval = (await getStory(q.lead, id)).json.events.at(-1);
    expect((await invalidate(q.lead, id, approval.id, " ")).json.error.code).toBe("VALIDATION_ERROR");
    expect((await invalidate(q.dev, id, approval.id, "não fui eu")).json.error.code).toBe("FORBIDDEN");
    expect((await invalidate(q.lead, id, approval.id, "aprovada por engano")).status).toBe(200);

    const after = (await getStory(q.lead, id)).json;
    expect(after.status).toBe("in_qa");
    expect(after.events).toHaveLength(5);
    expect(after.events.at(-1)).toMatchObject({ invalidationReason: "aprovada por engano", invalidatedBy: q.lead.id });
    expect((await dash()).leadTime).toMatchObject({ value: null, n: 0 });
    const [row] = await db().select().from(stories).where(eq(stories.id, id));
    expect(row!.status).toBe("in_qa");
    expect((await invalidate(q.lead, id, approval.id, "de novo")).status).toBe(400);
  });

  it("corrige horário no meio: invalida, acusa lacuna e regrava retroativo", async () => {
    const q = await newSquad();
    const id = await toQa(q);
    const pr = (await getStory(q.dev, id)).json.events[1];
    await invalidate(q.dev, id, pr.id, "horário errado");
    expect((await getStory(q.dev, id)).json).toMatchObject({ status: "in_qa", timelineConsistent: false });
    const again = await addEvent(q.dev, id, "pr_opened", ago(25));
    expect(again.json).toMatchObject({ recordedLate: true });
    expect((await getStory(q.dev, id)).json).toMatchObject({ status: "in_qa", timelineConsistent: true });
    const d = await call(dashboardRoute, { as: q.dev, params: { squadId: q.id } });
    expect(d.json.summary.devToPr.value).toBeCloseTo(5, 2);
  });

  it("devolução invalidada deixa de contar como volta no quadro", async () => {
    const q = await newSquad();
    const id = await toQa(q);
    const { json } = await addEvent(q.qa, id, "qa_returned", { reason: "environment" });
    const returns = async () => (await call(boardRoute, { as: q.dev, params: { squadId: q.id } })).json.stories[0].returns;
    expect(await returns()).toBe(1);
    await invalidate(q.qa, id, json.id, "história errada");
    expect(await returns()).toBe(0);
  });
});
