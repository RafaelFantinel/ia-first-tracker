import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../db";
import * as t from "../db/schema";
import { requireMember, type SessionUser } from "./auth";
import { ApiError } from "./http";
import { hashPassword } from "./password";
import type { memberBody, periodBody } from "./schemas";

export async function createSquad(user: SessionUser, name: string) {
  return db().transaction(async (tx) => {
    const [squad] = await tx.insert(t.squads).values({ name }).returning();
    await tx.insert(t.squadMembers).values({ squadId: squad!.id, userId: user.id, role: "tech_lead" });
    return { ...squad!, role: "tech_lead" as const };
  });
}

export async function members(user: SessionUser, squadId: string) {
  await requireMember(user.id, squadId);
  return db()
    .select({
      userId: t.users.id,
      name: t.users.name,
      email: t.users.email,
      role: t.squadMembers.role,
      developerLevel: t.squadMembers.developerLevel,
    })
    .from(t.squadMembers)
    .innerJoin(t.users, eq(t.users.id, t.squadMembers.userId))
    .where(eq(t.squadMembers.squadId, squadId))
    .orderBy(asc(t.users.name));
}
export type Member = Awaited<ReturnType<typeof members>>[number];

/** Vincula usuário existente (sem tocar em nome ou senha) ou cria um novo com senha inicial. */
export async function addMember(user: SessionUser, squadId: string, input: z.infer<typeof memberBody>) {
  await requireMember(user.id, squadId, "tech_lead");
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const invalid = (path: string, message: string) =>
    new ApiError("VALIDATION_ERROR", "Dados inválidos.", [{ path, message }]);
  return db().transaction(async (tx) => {
    let [found] = await tx.select({ id: t.users.id }).from(t.users).where(eq(t.users.email, input.email));
    if (!found) {
      if (!passwordHash) throw invalid("password", "Usuário novo precisa de senha inicial");
      [found] = await tx
        .insert(t.users)
        .values({ name: input.name, email: input.email, passwordHash })
        .returning({ id: t.users.id });
    }
    const added = await tx
      .insert(t.squadMembers)
      .values({ squadId, userId: found!.id, role: input.role, developerLevel: input.developerLevel ?? null })
      .onConflictDoNothing()
      .returning();
    if (!added.length) throw invalid("email", "Esta pessoa já é membro da squad");
    return added[0]!;
  });
}

export async function periods(user: SessionUser, squadId: string) {
  await requireMember(user.id, squadId);
  return db()
    .select()
    .from(t.measurementPeriods)
    .where(eq(t.measurementPeriods.squadId, squadId))
    .orderBy(asc(t.measurementPeriods.startsOn));
}
export type Period = Awaited<ReturnType<typeof periods>>[number];

export async function createPeriod(user: SessionUser, squadId: string, input: z.infer<typeof periodBody>) {
  await requireMember(user.id, squadId, "tech_lead");
  const [row] = await db().insert(t.measurementPeriods).values({ ...input, squadId }).returning();
  return row!;
}

export async function deletePeriod(user: SessionUser, squadId: string, periodId: string) {
  await requireMember(user.id, squadId, "tech_lead");
  const gone = await db()
    .delete(t.measurementPeriods)
    .where(and(eq(t.measurementPeriods.id, periodId), eq(t.measurementPeriods.squadId, squadId)))
    .returning();
  if (!gone.length) throw new ApiError("NOT_FOUND", "Não encontrado.");
  return { ok: true };
}
