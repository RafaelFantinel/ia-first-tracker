import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { squadMembers, squads, users } from "@/db/schema";
import type { EventType, Level, Role } from "@/domain/constants";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as createStoryRoute } from "@/app/api/squads/[squadId]/stories/route";
import { GET as getStoryRoute } from "@/app/api/stories/[storyId]/route";
import { POST as eventRoute } from "@/app/api/stories/[storyId]/events/route";

const PASSWORD = "senha-de-teste";
const HASH = bcrypt.hashSync(PASSWORD, 4);

export interface Actor {
  id: string;
  email: string;
  cookie: string;
}

type Handler = (req: Request, ctx: { params: Promise<any> }) => Promise<Response>;

export async function call(
  handler: Handler,
  opts: { as?: Actor; params?: Record<string, string>; body?: unknown; query?: string; method?: string },
) {
  const res = await handler(
    new Request(`http://test.local/api?${opts.query ?? ""}`, {
      method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
      headers: opts.as ? { cookie: opts.as.cookie } : {},
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    // Como o Next: rota sem segmento dinâmico recebe params indefinido.
    { params: Promise.resolve(opts.params) },
  );
  const text = await res.text();
  const json = res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null;
  return { status: res.status, json, text, headers: res.headers };
}

export async function login(email: string, password = PASSWORD) {
  return call(loginRoute as Handler, { body: { email, password } });
}

async function actor(squadId: string, role: Role, level: Level | null): Promise<Actor> {
  const email = `${randomUUID()}@test.local`;
  const [u] = await db().insert(users).values({ name: `Pessoa ${role}`, email, passwordHash: HASH }).returning();
  await db().insert(squadMembers).values({ squadId, userId: u!.id, role, developerLevel: level });
  const res = await login(email);
  return { id: u!.id, email, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
}

/** Squad nova por teste: os casos não dependem uns dos outros nem de limpeza. */
export async function newSquad() {
  const [squad] = await db().insert(squads).values({ name: "Squad de teste" }).returning();
  const id = squad!.id;
  const [lead, dev, dev2, qa] = await Promise.all([
    actor(id, "tech_lead", "senior"),
    actor(id, "dev", "pleno"),
    actor(id, "dev", "junior"),
    actor(id, "qa", null),
  ]);
  return { id, lead, dev, dev2, qa };
}
export type Squad = Awaited<ReturnType<typeof newSquad>>;

export async function createStory(s: Squad, extra: Record<string, unknown> = {}, as = s.dev) {
  return call(createStoryRoute, {
    as,
    params: { squadId: s.id },
    body: { title: "História", developerId: s.dev.id, demandType: "feature", complexity: "medium", ...extra },
  });
}

export const addEvent = (as: Actor, storyId: string, type: EventType, extra: Record<string, unknown> = {}) =>
  call(eventRoute, { as, params: { storyId }, body: { type, ...extra } });

export const getStory = async (as: Actor, storyId: string) => call(getStoryRoute, { as, params: { storyId } });

/** Horário retroativo: horas atrás. */
export const ago = (hours: number) => ({ occurredAt: new Date(Date.now() - hours * 3_600_000).toISOString() });
