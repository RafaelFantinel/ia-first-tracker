import { and, asc, eq, gt } from "drizzle-orm";
import type { z } from "zod";
import { db, type Tx } from "../db";
import * as t from "../db/schema";
import { hash, newToken, register, requireMember, type SessionUser } from "./auth";
import { ApiError } from "./http";
import { hashPassword } from "./password";
import type { acceptBody, inviteBody } from "./schemas";

const TTL_MS = 7 * 24 * 3_600_000;

/**
 * O vínculo nasce do link, nunca do e-mail: ninguém prova ser dono de um e-mail aqui, e
 * adicionar "por e-mail" daria acesso a quem tivesse criado antes uma conta com ele.
 */
export async function createInvite(user: SessionUser, squadId: string, input: z.infer<typeof inviteBody>) {
  await requireMember(user.id, squadId, "tech_lead");
  const token = newToken();
  await db()
    .insert(t.squadInvites)
    .values({
      squadId,
      tokenHash: hash(token),
      name: input.name,
      role: input.role,
      developerLevel: input.developerLevel ?? null,
      createdBy: user.id,
      expiresAt: new Date(Date.now() + TTL_MS),
    });
  // Depois do "#": o navegador não envia esta parte ao servidor, então ela não vai para logs.
  return { path: `/convite#${token}` };
}

export async function invites(user: SessionUser, squadId: string) {
  await requireMember(user.id, squadId, "tech_lead");
  const i = t.squadInvites;
  return db()
    .select({ id: i.id, name: i.name, role: i.role, developerLevel: i.developerLevel, expiresAt: i.expiresAt })
    .from(i)
    .where(and(eq(i.squadId, squadId), gt(i.expiresAt, new Date())))
    .orderBy(asc(i.createdAt));
}
export type Invite = Awaited<ReturnType<typeof invites>>[number];

export async function cancelInvite(user: SessionUser, squadId: string, inviteId: string) {
  await requireMember(user.id, squadId, "tech_lead");
  const gone = await db()
    .delete(t.squadInvites)
    .where(and(eq(t.squadInvites.id, inviteId), eq(t.squadInvites.squadId, squadId)))
    .returning({ id: t.squadInvites.id });
  if (!gone.length) throw new ApiError("NOT_FOUND", "Não encontrado.");
  return { ok: true };
}

/** O convite só vale enquanto quem convidou for tech lead da squad. */
async function find(tx: Tx | ReturnType<typeof db>, token: string) {
  const [row] = await tx
    .select({ invite: t.squadInvites, squadName: t.squads.name })
    .from(t.squadInvites)
    .innerJoin(t.squads, eq(t.squads.id, t.squadInvites.squadId))
    .innerJoin(
      t.squadMembers,
      and(
        eq(t.squadMembers.squadId, t.squadInvites.squadId),
        eq(t.squadMembers.userId, t.squadInvites.createdBy),
        eq(t.squadMembers.role, "tech_lead"),
      ),
    )
    .where(and(eq(t.squadInvites.tokenHash, hash(token)), gt(t.squadInvites.expiresAt, new Date())));
  if (!row) throw new ApiError("NOT_FOUND", "Convite inválido, vencido ou já usado. Peça um novo ao tech lead.");
  return row;
}

export async function previewInvite(user: SessionUser | null, token: string) {
  const { invite, squadName } = await find(db(), token);
  return { squadName, name: invite.name, role: invite.role, user: user && { name: user.name, email: user.email } };
}

export async function acceptInvite(user: SessionUser | null, { token, account }: z.infer<typeof acceptBody>) {
  await find(db(), token);
  if (!user && !account) throw new ApiError("UNAUTHORIZED", "Entre ou crie uma conta para aceitar o convite.");
  const passwordHash = !user && account ? await hashPassword(account.password) : "";
  return db().transaction(async (tx) => {
    const { invite } = await find(tx, token);
    // Uso único: de dois pedidos simultâneos, só um consegue apagar a linha.
    const used = await tx.delete(t.squadInvites).where(eq(t.squadInvites.id, invite.id)).returning({ id: t.squadInvites.id });
    if (!used.length) throw new ApiError("NOT_FOUND", "Convite inválido, vencido ou já usado. Peça um novo ao tech lead.");
    const created = user ? null : await register(tx, { name: account!.name, email: account!.email, passwordHash });
    const added = await tx
      .insert(t.squadMembers)
      .values({
        squadId: invite.squadId,
        userId: user?.id ?? created!.userId,
        role: invite.role,
        developerLevel: invite.developerLevel,
      })
      .onConflictDoNothing()
      .returning({ squadId: t.squadMembers.squadId });
    // O erro desfaz a transação: o convite continua valendo para a pessoa certa.
    if (!added.length) throw new ApiError("VALIDATION_ERROR", "Você já faz parte desta squad.");
    return { squadId: invite.squadId, setCookie: created?.setCookie };
  });
}
