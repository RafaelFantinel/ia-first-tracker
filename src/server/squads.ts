import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../db";
import * as t from "../db/schema";
import { requireMember, type SessionUser } from "./auth";
import { ApiError } from "./http";
import type { periodBody } from "./schemas";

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

/** Quem o tech lead remove, ou quem sai, perde o acesso na hora; o histórico das histórias fica. */
export async function removeMember(user: SessionUser, squadId: string, userId: string) {
  const role = await requireMember(user.id, squadId);
  if (role !== "tech_lead" && userId !== user.id) {
    throw new ApiError("FORBIDDEN", "Só o tech lead pode remover outras pessoas.");
  }
  return db().transaction(async (tx) => {
    // Trava a squad: dois tech leads saindo ao mesmo tempo a deixariam sem nenhum.
    await tx.select({ id: t.squads.id }).from(t.squads).where(eq(t.squads.id, squadId)).for("update");
    const list = await tx.select().from(t.squadMembers).where(eq(t.squadMembers.squadId, squadId));
    const target = list.find((m) => m.userId === userId);
    if (!target) throw new ApiError("NOT_FOUND", "Não encontrado.");
    if (target.role === "tech_lead" && list.filter((m) => m.role === "tech_lead").length === 1) {
      throw new ApiError("VALIDATION_ERROR", "A squad precisa de um tech lead. Convide outro antes de remover este.");
    }
    await tx
      .delete(t.squadMembers)
      .where(and(eq(t.squadMembers.squadId, squadId), eq(t.squadMembers.userId, userId)));
    await tx
      .delete(t.squadInvites)
      .where(and(eq(t.squadInvites.squadId, squadId), eq(t.squadInvites.createdBy, userId)));
    return { ok: true };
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
