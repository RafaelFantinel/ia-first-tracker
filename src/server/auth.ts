import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { loginAttempts, sessions, squadMembers, squads, users } from "../db/schema";
import type { Role } from "../domain/constants";
import { ApiError } from "./http";
import { verifyPassword } from "./password";

const COOKIE = "tracker_session";
const TTL_SECONDS = 7 * 24 * 3600;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

function cookie(value: string, maxAge: number) {
  const secure = process.env.COOKIE_SECURE === "false" ? "" : "; Secure";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

const readToken = (header: string | null) =>
  header
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);

const WINDOW_MS = 15 * 60_000;
/** Por e-mail + IP; o teto por e-mail, mais alto, contém ataques vindos de muitos IPs. */
const MAX_PER_ORIGIN = 10;
const MAX_PER_EMAIL = 100;

/** Conta a tentativa antes de conferir a senha, para que pedidos paralelos não furem o limite. */
async function countAttempt(emailHash: string, ipHash: string) {
  const since = new Date(Date.now() - WINDOW_MS);
  await db().delete(loginAttempts).where(lt(loginAttempts.createdAt, since));
  await db().insert(loginAttempts).values({ emailHash, ipHash });
  const [n] = await db()
    .select({
      email: sql<number>`count(*)::int`,
      origin: sql<number>`(count(*) filter (where ${loginAttempts.ipHash} = ${ipHash}))::int`,
    })
    .from(loginAttempts)
    .where(eq(loginAttempts.emailHash, emailHash));
  if (n!.origin > MAX_PER_ORIGIN || n!.email > MAX_PER_EMAIL) {
    throw new ApiError("TOO_MANY_ATTEMPTS", "Muitas tentativas de login. Aguarde 15 minutos e tente de novo.");
  }
}

export async function login(email: string, password: string, ip: string) {
  const emailHash = hash(email.toLowerCase());
  const ipHash = hash(ip);
  await countAttempt(emailHash, ipHash);
  const [user] = await db().select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
    throw new ApiError("UNAUTHORIZED", "E-mail ou senha incorretos.");
  }
  await db()
    .delete(loginAttempts)
    .where(and(eq(loginAttempts.emailHash, emailHash), eq(loginAttempts.ipHash, ipHash)));
  const token = randomBytes(32).toString("base64url");
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db()
    .insert(sessions)
    .values({ tokenHash: hash(token), userId: user.id, expiresAt: new Date(Date.now() + TTL_SECONDS * 1000) });
  return { user: { id: user.id, name: user.name, email: user.email }, setCookie: cookie(token, TTL_SECONDS) };
}

export async function logout(cookieHeader: string | null) {
  const token = readToken(cookieHeader);
  if (token) await db().delete(sessions).where(eq(sessions.tokenHash, hash(token)));
  return cookie("", 0);
}

export async function currentUser(cookieHeader: string | null): Promise<SessionUser | null> {
  const token = readToken(cookieHeader);
  if (!token) return null;
  const [row] = await db()
    .select({ id: users.id, name: users.name, email: users.email })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
}

export async function squadsOf(userId: string) {
  return db()
    .select({ id: squads.id, name: squads.name, isDemo: squads.isDemo, role: squadMembers.role })
    .from(squadMembers)
    .innerJoin(squads, eq(squads.id, squadMembers.squadId))
    .where(eq(squadMembers.userId, userId))
    .orderBy(squads.isDemo, squads.name);
}

/** Quem não é membro recebe 404: a existência da squad não é revelada. */
export async function requireMember(userId: string, squadId: string, ...roles: Role[]): Promise<Role> {
  const [m] = await db()
    .select({ role: squadMembers.role })
    .from(squadMembers)
    .where(and(eq(squadMembers.squadId, squadId), eq(squadMembers.userId, userId)));
  if (!m) throw new ApiError("NOT_FOUND", "Não encontrado.");
  if (roles.length && !roles.includes(m.role)) {
    throw new ApiError("FORBIDDEN", "Seu papel na squad não permite esta ação.");
  }
  return m.role;
}
