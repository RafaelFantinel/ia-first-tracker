import { beforeAll, describe, expect, it } from "vitest";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { GET as meRoute } from "@/app/api/me/route";
import { DELETE as demoDelete, POST as demoPost } from "@/app/api/squads/demo/route";
import { POST as squadsRoute } from "@/app/api/squads/route";
import { GET as membersGet, POST as membersPost } from "@/app/api/squads/[squadId]/members/route";
import { GET as periodsGet, POST as periodsPost } from "@/app/api/squads/[squadId]/periods/route";
import { GET as boardRoute } from "@/app/api/squads/[squadId]/stories/route";
import { GET as dashboardRoute } from "@/app/api/squads/[squadId]/dashboard/route";
import { GET as compareRoute } from "@/app/api/squads/[squadId]/dashboard/compare/route";
import { GET as weeklyRoute } from "@/app/api/squads/[squadId]/dashboard/weekly/route";
import { GET as storiesCsv } from "@/app/api/squads/[squadId]/export/stories.csv/route";
import { GET as eventsCsv } from "@/app/api/squads/[squadId]/export/events.csv/route";
import { GET as weeklyCsv } from "@/app/api/squads/[squadId]/export/weekly.csv/route";
import { GET as eventsGet } from "@/app/api/stories/[storyId]/events/route";
import { PATCH as storyPatch } from "@/app/api/stories/[storyId]/route";
import { POST as cancelRoute } from "@/app/api/stories/[storyId]/cancel/route";
import { POST as invalidateRoute } from "@/app/api/stories/[storyId]/events/[eventId]/invalidate/route";
import { localDay } from "@/domain/metrics";
import { addEvent, ago, call, createStory, getStory, login, newSquad, type Squad } from "./helpers";

const DAY = 24;
const day = (hoursAgo: number) => localDay(new Date(Date.now() - hoursAgo * 3_600_000), "America/Sao_Paulo");

let s: Squad;
let stranger: Squad;
let oldStory: string;

/** Baixa complexidade há 40 dias (PR em 20h); alta complexidade há 5 dias (PR em 10h). */
beforeAll(async () => {
  [s, stranger] = await Promise.all([newSquad(), newSquad()]);
  oldStory = (await createStory(s, { title: "Antiga, com vírgula", complexity: "low", demandType: "bug" })).json.id;
  await addEvent(s.dev, oldStory, "entered_dev", ago(40 * DAY));
  await addEvent(s.dev, oldStory, "pr_opened", ago(40 * DAY - 20));
  const recent = (await createStory(s, { title: "=Recente", complexity: "high", skillUsed: "spec" })).json.id;
  await addEvent(s.dev, recent, "entered_dev", ago(5 * DAY));
  await addEvent(s.dev, recent, "pr_opened", ago(5 * DAY - 10));
});

describe("autenticação", () => {
  it("cookie protegido, senha errada e logout que revoga a sessão", async () => {
    const ok = await login(s.dev.email.toUpperCase());
    expect(ok.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
    expect(ok.text).not.toMatch(/hash/i);
    const wrong = await login(s.dev.email, "errada");
    const unknown = await login("ninguem@test.local", "errada");
    expect(wrong.json).toEqual(unknown.json);
    expect(wrong.json.error).toMatchObject({ code: "UNAUTHORIZED", details: null });

    const as = { ...s.dev, cookie: ok.headers.get("set-cookie")!.split(";")[0]! };
    expect((await call(meRoute, { as })).json.squads).toHaveLength(1);
    await logoutRoute(new Request("http://test.local/", { method: "POST", headers: { cookie: as.cookie } }));
    expect((await call(meRoute, { as })).status).toBe(401);
  });
});

describe("limite de login", () => {
  it("bloqueia após 10 erros, mesmo com a senha certa, sem afetar outros usuários", async () => {
    const q = await newSquad();
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await login(q.dev.email, "errada")).status);
    expect(codes).toEqual([...Array(10).fill(401), 429]);
    expect((await login(q.dev.email)).json.error.code).toBe("TOO_MANY_ATTEMPTS");
    expect((await login(q.qa.email)).status).toBe(200);
  });
});

describe("isolamento entre squads", () => {
  it("quem não é membro recebe 404 em toda rota da squad e da história; sem login, 401", async () => {
    const eventId = (await getStory(s.dev, oldStory)).json.events[0].id;
    const p = { squadId: s.id };
    const st = { storyId: oldStory };
    const period = { name: "x", kind: "pilot", startsOn: "2026-01-01", endsOn: "2026-01-02" };
    const attempts: [Parameters<typeof call>[0], Parameters<typeof call>[1]][] = [
      [boardRoute, { params: p }], [dashboardRoute, { params: p }], [compareRoute, { params: p }],
      [weeklyRoute, { params: p }], [storiesCsv, { params: p }], [eventsCsv, { params: p }], [weeklyCsv, { params: p }],
      [membersGet, { params: p }], [periodsGet, { params: p }], [periodsPost, { params: p, body: period }],
      [membersPost, { params: p, body: { name: "x", email: "x@test.local", role: "dev" } }],
      [eventsGet, { params: st }], [storyPatch, { params: st, body: { title: "invadida" }, method: "PATCH" }],
      [cancelRoute, { params: st, body: {} }],
      [invalidateRoute, { params: { ...st, eventId }, body: { reason: "x" } }],
    ];
    for (const [handler, opts] of attempts) {
      const denied = await call(handler, { ...opts, as: stranger.lead });
      expect(denied.status).toBe(404);
      expect(denied.json.error.code).toBe("NOT_FOUND");
      expect((await call(handler, opts)).status).toBe(401);
    }
    expect((await getStory(stranger.lead, oldStory)).status).toBe(404);
    expect((await addEvent(stranger.dev, oldStory, "entered_qa")).status).toBe(404);
    expect((await createStory(s, {}, stranger.dev)).status).toBe(404);
    expect((await getStory(s.dev, oldStory)).json).toMatchObject({ title: "Antiga, com vírgula", status: "pr_open" });
  });
});

describe("squad, membros e períodos", () => {
  it("quem cria a squad vira tech lead e adiciona pessoas", async () => {
    const created = await call(squadsRoute, { as: s.dev, body: { name: "Nova" } });
    const p = { squadId: created.json.id };
    expect(created.json.role).toBe("tech_lead");
    const email = `novo-${created.json.id}@test.local`;
    const add = (body: unknown) => call(membersPost, { as: s.dev, params: p, body });
    expect((await add({ name: "N", email, role: "qa" })).json.error.details[0].path).toBe("password");
    expect((await add({ name: "N", email, role: "qa", password: "inicial-123" })).status).toBe(201);
    expect((await login(email, "inicial-123")).status).toBe(200);
    // Vincular usuário existente nunca troca a senha dele.
    expect((await add({ name: "N", email: s.qa.email, role: "qa", password: "sequestro-1" })).status).toBe(201);
    expect((await login(s.qa.email, "sequestro-1")).status).toBe(401);
    expect((await add({ name: "N", email, role: "qa" })).json.error.details[0].path).toBe("email");
  });

  it("só o tech lead gerencia membros e períodos", async () => {
    const period = { name: "x", kind: "pilot", startsOn: "2026-01-01", endsOn: "2026-01-02" };
    const post = (as = s.dev, body: unknown = period) => call(periodsPost, { as, params: { squadId: s.id }, body });
    expect((await post()).json.error.code).toBe("FORBIDDEN");
    expect((await post(s.lead, { ...period, endsOn: "2025-12-31" })).json.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("squad de demonstração", () => {
  it("cria separada, recria sem duplicar, não permite login e remove só o que é demo", async () => {
    const q = await newSquad();
    const mine = async () => (await call(meRoute, { as: q.lead })).json.squads;
    const first = await call(demoPost, { as: q.lead, method: "POST" });
    expect(first.status).toBe(201);
    // Outra pessoa pode ter a própria demonstração ao mesmo tempo.
    const other = await call(demoPost, { as: q.dev, method: "POST" });
    const again = await call(demoPost, { as: q.lead, method: "POST" });
    expect(again.json.id).not.toBe(first.json.id);
    expect((await mine()).map((x: any) => [x.id, x.isDemo])).toEqual([[q.id, false], [again.json.id, true]]);

    const p = { as: q.lead, params: { squadId: again.json.id } };
    const people = (await call(membersGet, p)).json.members;
    expect(people).toHaveLength(4);
    expect((await login(people.find((m: any) => m.role === "qa").email, "demo1234")).status).toBe(401);
    expect((await call(compareRoute, p)).json.rows).not.toBeNull();
    expect((await call(boardRoute, { as: q.lead, params: { squadId: q.id } })).json.stories).toEqual([]);
    expect((await call(boardRoute, { as: q.lead, params: { squadId: other.json.id } })).status).toBe(404);

    expect((await call(demoDelete, { as: q.lead, method: "DELETE" })).json).toEqual({ removed: 1 });
    expect((await mine()).map((x: any) => x.id)).toEqual([q.id]);
    expect((await call(boardRoute, { as: q.dev, params: { squadId: other.json.id } })).json.stories).toHaveLength(26);
    expect((await call(demoPost, { method: "POST" })).status).toBe(401);
  });
});

describe("dashboard", () => {
  const dash = async (query: string) => (await call(dashboardRoute, { as: s.lead, params: { squadId: s.id }, query })).json;

  it("filtros alteram as métricas", async () => {
    expect((await dash("")).summary.devToPr).toMatchObject({ value: expect.closeTo(15, 2), n: 2 });
    expect((await dash("complexity=low")).summary.devToPr).toMatchObject({ value: expect.closeTo(20, 2), n: 1 });
    expect((await dash("demandType=feature")).summary.devToPr.value).toBeCloseTo(10, 2);
    expect((await dash("skill=spec")).summary.counts.stories).toBe(1);
    expect((await dash("skill=__none__")).summary.devToPr.value).toBeCloseTo(20, 2);
    expect((await dash("level=junior")).summary.counts.stories).toBe(0);
    expect((await dash(`developerId=${s.dev.id}&complexity=high`)).summary.counts.stories).toBe(1);
    expect((await dash(`from=${day(6 * DAY)}`)).summary.devToPr.value).toBeCloseTo(10, 2);
    expect((await dash("complexity=xx")).error.code).toBe("VALIDATION_ERROR");
  });

  it("paradas ignoram o período", async () => {
    const { summary, stalled } = await dash(`from=${day(6 * DAY)}`);
    expect(summary.counts.stories).toBe(1);
    expect(stalled[0]).toMatchObject({ stage: "pr_open", total: 2 });
    expect(stalled[0].items[0].id).toBe(oldStory);
  });

  it("compara linha de base e piloto", async () => {
    const q = { as: s.lead, params: { squadId: s.id } };
    expect((await call(compareRoute, q)).json.rows).toBeNull();
    const mk = (kind: string, a: number, b: number) =>
      call(periodsPost, { ...q, body: { name: kind, kind, startsOn: day(a * DAY), endsOn: day(b * DAY) } });
    await mk("baseline", 50, 30);
    await mk("pilot", 10, 0);
    const { json } = await call(compareRoute, q);
    expect(json.baseline.counts.stories).toBe(1);
    const row = json.rows.find((r: { key: string }) => r.key === "devToPr");
    expect(row).toMatchObject({ baseline: { n: 1 }, pilot: { n: 1 }, small: true, deltaPct: expect.closeTo(-50, 1) });
  });

  it("resumo semanal separa as semanas", async () => {
    const { json } = await call(weeklyRoute, { as: s.qa, params: { squadId: s.id } });
    expect(json.weeks.map((w: any) => w.counts.stories)).toEqual([1, 1]);
  });
});

describe("exportação CSV", () => {
  const get = (h: Parameters<typeof call>[0], query = "") => call(h, { as: s.qa, params: { squadId: s.id }, query });
  const lines = (text: string) => text.trim().split("\r\n");

  it("respeita filtros nos três arquivos", async () => {
    const all = await get(storiesCsv);
    expect(all.headers.get("content-disposition")).toContain("historias.csv");
    expect(lines(all.text)).toHaveLength(3);
    expect(all.text).toContain('"Antiga, com vírgula"');
    expect(all.text).toContain(",'=Recente,");
    const low = await get(storiesCsv, "complexity=low");
    expect(lines(low.text)).toHaveLength(2);
    expect(low.text).not.toContain("Recente");
    expect(lines((await get(eventsCsv)).text)).toHaveLength(5);
    expect(lines((await get(eventsCsv, "complexity=low")).text)).toHaveLength(3);
    expect(lines((await get(weeklyCsv)).text)).toHaveLength(3);
    expect(lines((await get(weeklyCsv, `from=${day(6 * DAY)}`)).text)).toHaveLength(2);
  });
});
