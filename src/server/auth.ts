import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, or, sql } from "drizzle-orm";
import { db, type Tx } from "../db";
import { loginAttempts, sessions, squadMembers, squads, users } from "../db/schema";
import type { Role } from "../domain/constants";
import { ApiError } from "./http";
import { hashPassword, verifyPassword } from "./password";

const COOKIE = "tracker_session";
const TTL_SECONDS = 7 * 24 * 3600;
export const newToken = () => randomBytes(32).toString("base64url");
export const hash = (token: string) => createHash("sha256").update(token).digest("hex");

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
/**
 * Por e-mail + IP. Os tetos mais altos contêm quem ataca um e-mail a partir de muitos IPs
 * e quem testa uma senha comum em muitos e-mails (folgado, pois um escritório divide o mesmo IP).
 */
const MAX_PER_ORIGIN = 10;
const MAX_PER_EMAIL = 100;
const MAX_PER_IP = 50;

/** Conta a tentativa antes de conferir a senha, para que pedidos paralelos não furem o limite. */
async function countAttempt(email: string, ip: string) {
  const emailHash = hash(email.toLowerCase());
  const ipHash = hash(ip);
  const sameEmail = eq(loginAttempts.emailHash, emailHash);
  const sameIp = eq(loginAttempts.ipHash, ipHash);
  const since = new Date(Date.now() - WINDOW_MS);
  await db().delete(loginAttempts).where(lt(loginAttempts.createdAt, since));
  await db().insert(loginAttempts).values({ emailHash, ipHash });
  const [n] = await db()
    .select({
      email: sql<number>`(count(*) filter (where ${sameEmail}))::int`,
      ip: sql<number>`(count(*) filter (where ${sameIp}))::int`,
      origin: sql<number>`(count(*) filter (where ${and(sameEmail, sameIp)}))::int`,
    })
    .from(loginAttempts)
    .where(or(sameEmail, sameIp));
  // Sem proxy na frente (uso local) não há IP, e todos dividiriam o mesmo teto.
  if (n!.origin > MAX_PER_ORIGIN || n!.email > MAX_PER_EMAIL || (ip && n!.ip > MAX_PER_IP)) {
    throw new ApiError("TOO_MANY_ATTEMPTS", "Muitas tentativas com senha. Aguarde 15 minutos e tente de novo.");
  }
  /** Senha certa: as tentativas desta origem deixam de contar. */
  return () => db().delete(loginAttempts).where(and(sameEmail, sameIp));
}

async function startSession(tx: Tx | ReturnType<typeof db>, userId: string) {
  const token = newToken();
  await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await tx
    .insert(sessions)
    .values({ tokenHash: hash(token), userId, expiresAt: new Date(Date.now() + TTL_SECONDS * 1000) });
  return cookie(token, TTL_SECONDS);
}

export async function login(email: string, password: string, ip: string) {
  const clearAttempts = await countAttempt(email, ip);
  const [user] = await db().select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
    throw new ApiError("UNAUTHORIZED", "E-mail ou senha incorretos.");
  }
  await clearAttempts();
  return { user: { id: user.id, name: user.name, email: user.email }, setCookie: await startSession(db(), user.id) };
}

/** Encerra todas as sessões da conta e abre uma nova só para quem trocou a senha. */
export async function changePassword(user: SessionUser, current: string, next: string, ip: string) {
  const clearAttempts = await countAttempt(user.email, ip);
  const [row] = await db().select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.id));
  if (!(await verifyPassword(current, row?.hash))) {
    throw new ApiError("VALIDATION_ERROR", "Dados inválidos.", [
      { path: "currentPassword", message: "Senha atual incorreta" },
    ]);
  }
  const passwordHash = await hashPassword(next);
  await clearAttempts();
  return db().transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return startSession(tx, user.id);
  });
}

/** Cria a conta já com sessão. Só é chamada com um convite válido em mãos. */
export async function register(tx: Tx, account: { name: string; email: string; passwordHash: string }) {
  const [user] = await tx.insert(users).values(account).onConflictDoNothing().returning({ id: users.id });
  if (!user) {
    throw new ApiError("VALIDATION_ERROR", "Dados inválidos.", [
      { path: "account.email", message: "Já existe uma conta com este e-mail. Use “Já tenho conta”." },
    ]);
  }
  return { userId: user.id, setCookie: await startSession(tx, user.id) };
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
