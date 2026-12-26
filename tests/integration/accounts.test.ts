import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { squadInvites } from "@/db/schema";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as acceptRoute } from "@/app/api/invites/accept/route";
import { POST as previewRoute } from "@/app/api/invites/preview/route";
import { POST as passwordRoute } from "@/app/api/me/password/route";
import { GET as meRoute } from "@/app/api/me/route";
import { DELETE as inviteDelete } from "@/app/api/squads/[squadId]/invites/[inviteId]/route";
import { GET as invitesGet, POST as invitesPost } from "@/app/api/squads/[squadId]/invites/route";
import { DELETE as memberDelete } from "@/app/api/squads/[squadId]/members/[userId]/route";
import { GET as membersGet } from "@/app/api/squads/[squadId]/members/route";
import { GET as boardRoute } from "@/app/api/squads/[squadId]/stories/route";
import { PATCH as storyPatch } from "@/app/api/stories/[storyId]/route";
import { call, createStory, getStory, login, newSquad, type Actor, type Squad } from "./helpers";

const invite = async (s: Squad, extra = {}, as = s.lead) =>
  call(invitesPost, { as, params: { squadId: s.id }, body: { name: "Nova", role: "dev", ...extra } });
const tokenOf = (r: Awaited<ReturnType<typeof invite>>) => r.json.path.split("#")[1] as string;
const accept = (token: string, opts: { as?: Actor; account?: unknown } = {}) =>
  call(acceptRoute, { as: opts.as, body: { token, account: opts.account } });
const account = (email = `${crypto.randomUUID()}@test.local`) => ({ name: "Nova", email, password: "minha-senha-1" });
const members = async (s: Squad) => (await call(membersGet, { as: s.lead, params: { squadId: s.id } })).json.members;
const remove = (s: Squad, as: Actor, userId: string) =>
  call(memberDelete, { as, params: { squadId: s.id, userId }, method: "DELETE" });

describe("convites", () => {
  it("cria conta com senha própria, entra na squad e só vale uma vez", async () => {
    const s = await newSquad();
    const token = tokenOf(await invite(s, { role: "qa" }));
    expect((await call(previewRoute, { body: { token } })).json).toMatchObject({ squadName: "Squad de teste", role: "qa", user: null });
    const mine = account();
    const ok = await accept(token, { account: mine });
    expect(ok.json).toEqual({ squadId: s.id });
    const as = { id: "", email: mine.email, cookie: ok.headers.get("set-cookie")!.split(";")[0]! };
    expect((await call(meRoute, { as })).json.squads).toMatchObject([{ id: s.id, role: "qa" }]);
    expect((await login(mine.email, mine.password)).status).toBe(200);
    expect((await accept(token, { account: account() })).status).toBe(404);
  });

  it("conta criada antes por outra pessoa com o mesmo e-mail não dá acesso à squad", async () => {
    const [attacker, victim] = await Promise.all([newSquad(), newSquad()]);
    const planted = account();
    await accept(tokenOf(await invite(attacker)), { account: planted });
    const token = tokenOf(await invite(victim));
    const real = await accept(token, { account: { ...planted, password: "senha-da-pessoa" } });
    expect(real.json.error.details[0].path).toBe("account.email");
    expect((await login(planted.email, "senha-da-pessoa")).status).toBe(401);
    const res = await login(planted.email, planted.password);
    const as = { id: "", email: planted.email, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
    expect((await call(boardRoute, { as, params: { squadId: victim.id } })).status).toBe(404);
    // A recusa não gasta o convite.
    expect((await accept(token, { account: account() })).status).toBe(200);
  });

  it("quem já tem conta aceita com a sessão; quem já é membro não gasta o convite", async () => {
    const [s, other] = await Promise.all([newSquad(), newSquad()]);
    const token = tokenOf(await invite(s));
    expect((await accept(token)).status).toBe(401);
    expect((await accept(token, { as: s.dev })).json.error.message).toMatch(/já faz parte/);
    expect((await accept(token, { as: other.qa })).status).toBe(200);
    expect((await members(s)).some((m: any) => m.userId === other.qa.id && m.role === "dev")).toBe(true);
  });

  it("dois aceites simultâneos: só um entra", async () => {
    const s = await newSquad();
    const token = tokenOf(await invite(s));
    const codes = (await Promise.all([1, 2, 3].map(() => accept(token, { account: account() })))).map((r) => r.status);
    expect(codes.sort()).toEqual([200, 404, 404]);
    expect(await members(s)).toHaveLength(5);
  });

  it("vencido, cancelado, falso ou de tech lead removido não vale; só o tech lead convida", async () => {
    const s = await newSquad();
    expect((await invite(s, {}, s.dev)).status).toBe(403);
    expect((await call(invitesGet, { as: s.qa, params: { squadId: s.id } })).status).toBe(403);
    expect((await accept("falso", { account: account() })).status).toBe(404);

    const expired = tokenOf(await invite(s));
    await db().update(squadInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(squadInvites.squadId, s.id));
    expect((await accept(expired, { account: account() })).status).toBe(404);

    const cancelled = tokenOf(await invite(s));
    const list = (await call(invitesGet, { as: s.lead, params: { squadId: s.id } }));
    expect(list.json.invites).toHaveLength(1);
    expect(list.text).not.toMatch(/token/i);
    await call(inviteDelete, { as: s.lead, params: { squadId: s.id, inviteId: list.json.invites[0].id }, method: "DELETE" });
    expect((await accept(cancelled, { account: account() })).status).toBe(404);

    const other = await newSquad();
    await accept(tokenOf(await invite(s, { role: "tech_lead" })), { as: other.lead });
    const orphan = tokenOf(await invite(s, {}, other.lead));
    expect((await remove(s, s.lead, other.lead.id)).status).toBe(200);
    expect((await accept(orphan, { account: account() })).status).toBe(404);
  });
});

describe("remover pessoas", () => {
  it("corta o acesso na hora e mantém as histórias", async () => {
    const s = await newSquad();
    const story = (await createStory(s)).json.id;
    expect((await remove(s, s.dev2, s.dev.id)).status).toBe(403);
    expect((await remove(s, s.lead, s.dev.id)).status).toBe(200);
    expect((await getStory(s.dev, story)).status).toBe(404);
    expect((await getStory(s.lead, story)).json).toMatchObject({ developerId: s.dev.id });
    expect((await remove(s, s.lead, s.dev.id)).status).toBe(404);
    expect((await remove(s, s.qa, s.qa.id)).status).toBe(200);
  });

  it("a squad nunca fica sem tech lead, nem com duas saídas simultâneas", async () => {
    const [s, other] = await Promise.all([newSquad(), newSquad()]);
    expect((await remove(s, s.lead, s.lead.id)).status).toBe(400);
    await accept(tokenOf(await invite(s, { role: "tech_lead" })), { as: other.lead });
    const codes = (await Promise.all([remove(s, s.lead, s.lead.id), remove(s, other.lead, other.lead.id)])).map((r) => r.status);
    expect(codes.sort()).toEqual([200, 400]);
  });
});

describe("troca de senha", () => {
  it("exige a atual, encerra as outras sessões e mantém a de quem trocou", async () => {
    const { dev } = await newSquad();
    const change = (currentPassword: string, newPassword: string) =>
      call(passwordRoute, { as: dev, body: { currentPassword, newPassword } });
    expect((await change("errada", "nova-senha-1")).json.error.details[0].path).toBe("currentPassword");
    expect((await change("senha-de-teste", "curta")).status).toBe(400);
    const ok = await change("senha-de-teste", "nova-senha-1");
    expect(ok.status).toBe(200);
    expect((await call(meRoute, { as: dev })).status).toBe(401);
    expect((await call(meRoute, { as: { ...dev, cookie: ok.headers.get("set-cookie")!.split(";")[0]! } })).status).toBe(200);
    expect((await login(dev.email)).status).toBe(401);
    expect((await login(dev.email, "nova-senha-1")).status).toBe(200);
  });
});

describe("limites e papéis", () => {
  it("a mesma origem não testa uma senha em e-mails sem fim", async () => {
    const ip = crypto.randomUUID();
    const attempt = async (from: string) =>
      (
        await loginRoute(
          new Request("http://test.local/", {
            method: "POST",
            headers: { "x-forwarded-for": from },
            body: JSON.stringify({ email: `${crypto.randomUUID()}@test.local`, password: "x" }),
          }),
        )
      ).status;
    const codes = await Promise.all(Array.from({ length: 50 }, () => attempt(ip)));
    expect(new Set(codes)).toEqual(new Set([401]));
    expect(await attempt(ip)).toBe(429);
    expect(await attempt(crypto.randomUUID())).toBe(401);
  }, 30_000);

  it("só o tech lead marca o plano como revisado", async () => {
    const s = await newSquad();
    expect((await createStory(s, { planReviewedByLead: true })).status).toBe(403);
    const storyId = (await createStory(s, { planReviewedByLead: false })).json.id;
    const patch = (as: Actor, body: unknown) => call(storyPatch, { as, params: { storyId }, body, method: "PATCH" });
    expect((await patch(s.dev, { planReviewedByLead: true })).status).toBe(403);
    expect((await patch(s.lead, { planReviewedByLead: true })).status).toBe(200);
    // Repetir o valor atual não é alteração.
    expect((await patch(s.dev, { planReviewedByLead: true, title: "Outro" })).status).toBe(200);
    expect((await patch(s.dev, { planReviewedByLead: false })).status).toBe(403);
  });
});
