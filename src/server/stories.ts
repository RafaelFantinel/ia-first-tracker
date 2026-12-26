import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { db, type Tx } from "../db";
import * as t from "../db/schema";
import { EVENT_LABEL, STAGE_LABEL, type Role } from "../domain/constants";
import { inPeriod, type StoryFacts } from "../domain/metrics";
import { canInsert, replay, roleCanRecord } from "../domain/transitions";
import { requireMember, type SessionUser } from "./auth";
import { ApiError } from "./http";
import type { eventBody, Filters, storyBody, storyPatch } from "./schemas";
import { appTimeZone } from "./timezone";

type EventInput = z.infer<typeof eventBody>;

const facts = (rows: (typeof t.storyEvents.$inferSelect)[]) =>
  rows.map((e) => ({ type: e.eventType, occurredAt: e.occurredAt, seq: e.seq, invalidated: e.invalidatedAt !== null }));

/** Carrega histórias com eventos, já aplicando os filtros que não dependem de data. */
export async function loadFacts(squadId: string, f: Filters): Promise<StoryFacts[]> {
  const rows = await db()
    .select({ story: t.stories, developerName: t.users.name })
    .from(t.stories)
    .innerJoin(t.users, eq(t.users.id, t.stories.developerId))
    .where(
      and(
        eq(t.stories.squadId, squadId),
        f.developerId ? eq(t.stories.developerId, f.developerId) : undefined,
        f.level ? eq(t.stories.developerLevel, f.level) : undefined,
        f.demandType ? eq(t.stories.demandType, f.demandType) : undefined,
        f.complexity ? eq(t.stories.complexity, f.complexity) : undefined,
        f.skill === "__none__" ? isNull(t.stories.skillUsed) : f.skill ? eq(t.stories.skillUsed, f.skill) : undefined,
      ),
    )
    .orderBy(desc(t.stories.createdAt));
  if (!rows.length) return [];

  const events = await db()
    .select({ e: t.storyEvents, reason: t.qaReturns.reason, severity: t.escapedDefects.severity })
    .from(t.storyEvents)
    .leftJoin(t.qaReturns, eq(t.qaReturns.eventId, t.storyEvents.id))
    .leftJoin(t.escapedDefects, eq(t.escapedDefects.eventId, t.storyEvents.id))
    .where(inArray(t.storyEvents.storyId, rows.map((r) => r.story.id)));
  const byStory = Map.groupBy(events, (x) => x.e.storyId);

  return rows.map(({ story, developerName }) => ({
    ...story,
    developerName,
    events: (byStory.get(story.id) ?? []).map(({ e, reason, severity }) => ({
      type: e.eventType,
      occurredAt: e.occurredAt,
      seq: e.seq,
      invalidated: e.invalidatedAt !== null,
      reason: reason ?? undefined,
      severity: severity ?? undefined,
    })),
  }));
}

export async function board(user: SessionUser, squadId: string, filters: Filters) {
  await requireMember(user.id, squadId);
  const list = (await loadFacts(squadId, filters)).filter((s) => inPeriod(s, filters.from, filters.to, appTimeZone()));
  return list.map(({ events, ...s }) => {
    const { stage, since } = replay(events);
    return {
      ...s,
      status: stage,
      stageSince: since ?? s.createdAt,
      returns: events.filter((e) => e.type === "qa_returned" && !e.invalidated).length,
    };
  });
}
export type BoardStory = Awaited<ReturnType<typeof board>>[number];

async function developerLevel(tx: Tx, squadId: string, userId: string) {
  const [m] = await tx
    .select({ role: t.squadMembers.role, level: t.squadMembers.developerLevel })
    .from(t.squadMembers)
    .where(and(eq(t.squadMembers.squadId, squadId), eq(t.squadMembers.userId, userId)));
  if (!m || m.role === "qa") {
    throw new ApiError("VALIDATION_ERROR", "Dados inválidos.", [
      { path: "developerId", message: "Escolha um dev ou tech lead da squad" },
    ]);
  }
  return m.level;
}

function requireLeadReview(role: Role) {
  if (role !== "tech_lead") throw new ApiError("FORBIDDEN", "Só o tech lead marca o plano como revisado.");
}

/** Trava a história, para que dois cliques simultâneos não gravem a mesma transição. */
async function lockStory(tx: Tx, storyId: string) {
  const [story] = await tx.select().from(t.stories).where(eq(t.stories.id, storyId)).for("update");
  if (!story) throw new ApiError("NOT_FOUND", "Não encontrado.");
  const events = await tx.select().from(t.storyEvents).where(eq(t.storyEvents.storyId, storyId));
  return { story, events };
}

/** Recalcula o cache de etapa a partir dos eventos. Sempre na mesma transação da gravação. */
async function refreshStatus(tx: Tx, storyId: string, now: Date) {
  const events = await tx.select().from(t.storyEvents).where(eq(t.storyEvents.storyId, storyId));
  const { stage, since } = replay(facts(events));
  await tx
    .update(t.stories)
    .set({ status: stage, cancelledAt: stage === "cancelled" ? since : null, updatedAt: now })
    .where(eq(t.stories.id, storyId));
}

async function record(tx: Tx, user: SessionUser, role: Role, storyId: string, input: EventInput) {
  if (!roleCanRecord(role, input.type)) {
    throw new ApiError("FORBIDDEN", `Seu papel na squad não permite registrar "${EVENT_LABEL[input.type]}".`);
  }
  if (input.type === "qa_returned" && !input.reason) {
    throw new ApiError("RETURN_REASON_REQUIRED", "Informe o motivo principal da devolução.");
  }
  const missing = (["severity", "description"] as const).filter((k) => !input[k]);
  if (input.type === "defect_escaped" && missing.length) {
    throw new ApiError("VALIDATION_ERROR", "Dados inválidos.", missing.map((path) => ({ path, message: "Campo obrigatório" })));
  }

  const { events } = await lockStory(tx, storyId);
  // Relógio lido depois da trava: a ordem dos horários acompanha a ordem de gravação.
  const now = new Date();
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : now;
  if (occurredAt > now) throw new ApiError("FUTURE_TIMESTAMP", "A data do evento não pode estar no futuro.");

  const fit = canInsert(facts(events), input.type, occurredAt);
  if (!fit.ok) {
    throw new ApiError(
      "INVALID_TRANSITION",
      `"${EVENT_LABEL[input.type]}" não se encaixa na linha do tempo: a etapa nesse momento é "${STAGE_LABEL[fit.from]}".`,
      { from: fit.from, event: input.type },
    );
  }

  const [event] = await tx
    .insert(t.storyEvents)
    .values({
      storyId,
      eventType: input.type,
      occurredAt,
      recordedAt: now,
      recordedBy: user.id,
      recordedLate: now.getTime() - occurredAt.getTime() > 60_000,
      metadata: input.type === "cancelled" && input.comment ? { comment: input.comment } : {},
    })
    .returning();
  if (input.type === "qa_returned") {
    await tx
      .insert(t.qaReturns)
      .values({ storyId, eventId: event!.id, reason: input.reason!, comment: input.comment ?? null, createdAt: now });
  }
  if (input.type === "defect_escaped") {
    await tx.insert(t.escapedDefects).values({
      storyId,
      eventId: event!.id,
      severity: input.severity!,
      description: input.description!,
      externalUrl: input.externalUrl ?? null,
      discoveredAt: occurredAt,
      createdAt: now,
    });
  }
  await refreshStatus(tx, storyId, now);
  return event!;
}

export async function createStory(user: SessionUser, squadId: string, input: z.infer<typeof storyBody>) {
  const role = await requireMember(user.id, squadId);
  const { startNow, ...fields } = input;
  if (fields.planReviewedByLead) requireLeadReview(role);
  return db().transaction(async (tx) => {
    const level = await developerLevel(tx, squadId, fields.developerId);
    const [story] = await tx.insert(t.stories).values({ ...fields, squadId, developerLevel: level }).returning();
    if (startNow) await record(tx, user, role, story!.id, { type: "entered_dev" });
    const [saved] = await tx.select().from(t.stories).where(eq(t.stories.id, story!.id));
    return saved!;
  });
}

/** Resolve a squad da história e exige vínculo com ela. */
async function access(user: SessionUser, storyId: string) {
  const [story] = await db().select().from(t.stories).where(eq(t.stories.id, storyId));
  if (!story) throw new ApiError("NOT_FOUND", "Não encontrado.");
  return { story, role: await requireMember(user.id, story.squadId) };
}

export async function updateStory(user: SessionUser, storyId: string, patch: z.infer<typeof storyPatch>) {
  const { story, role } = await access(user, storyId);
  if ((patch.planReviewedByLead ?? story.planReviewedByLead) !== story.planReviewedByLead) requireLeadReview(role);
  return db().transaction(async (tx) => {
    // O nível é uma foto da época: só muda se a história trocar de dev.
    const swap = patch.developerId && patch.developerId !== story.developerId;
    const level = swap ? { developerLevel: await developerLevel(tx, story.squadId, patch.developerId!) } : {};
    const [saved] = await tx
      .update(t.stories)
      .set({ ...patch, ...level, updatedAt: new Date() })
      .where(eq(t.stories.id, storyId))
      .returning();
    return saved!;
  });
}

export async function addEvent(user: SessionUser, storyId: string, input: EventInput) {
  const { role } = await access(user, storyId);
  return db().transaction((tx) => record(tx, user, role, storyId, input));
}

export async function invalidateEvent(user: SessionUser, storyId: string, eventId: string, reason: string) {
  const { role } = await access(user, storyId);
  return db().transaction(async (tx) => {
    const { events } = await lockStory(tx, storyId);
    const event = events.find((e) => e.id === eventId);
    if (!event) throw new ApiError("NOT_FOUND", "Não encontrado.");
    if (role !== "tech_lead" && event.recordedBy !== user.id) {
      throw new ApiError("FORBIDDEN", "Só o tech lead ou quem registrou o evento pode invalidá-lo.");
    }
    if (event.invalidatedAt) throw new ApiError("VALIDATION_ERROR", "Este evento já foi invalidado.");
    const now = new Date();
    const [saved] = await tx
      .update(t.storyEvents)
      .set({ invalidatedAt: now, invalidatedBy: user.id, invalidationReason: reason })
      .where(eq(t.storyEvents.id, eventId))
      .returning();
    await refreshStatus(tx, storyId, now);
    return saved!;
  });
}

export async function storyEvents(user: SessionUser, storyId: string) {
  await access(user, storyId);
  const author = alias(t.users, "author");
  const invalidator = alias(t.users, "invalidator");
  const rows = await db()
    .select({
      e: t.storyEvents,
      recordedByName: author.name,
      invalidatedByName: invalidator.name,
      qaReturn: t.qaReturns,
      defect: t.escapedDefects,
    })
    .from(t.storyEvents)
    .innerJoin(author, eq(author.id, t.storyEvents.recordedBy))
    .leftJoin(invalidator, eq(invalidator.id, t.storyEvents.invalidatedBy))
    .leftJoin(t.qaReturns, eq(t.qaReturns.eventId, t.storyEvents.id))
    .leftJoin(t.escapedDefects, eq(t.escapedDefects.eventId, t.storyEvents.id))
    .where(eq(t.storyEvents.storyId, storyId))
    .orderBy(asc(t.storyEvents.occurredAt), asc(t.storyEvents.seq));
  return rows.map(({ e, recordedByName, invalidatedByName, qaReturn, defect }) => ({
    ...e,
    recordedByName,
    invalidatedByName,
    qaReturn: qaReturn && { reason: qaReturn.reason, comment: qaReturn.comment },
    defect: defect && { severity: defect.severity, description: defect.description, externalUrl: defect.externalUrl },
  }));
}

export async function storyDetail(user: SessionUser, storyId: string) {
  const { story, role } = await access(user, storyId);
  const [events, [dev]] = await Promise.all([
    storyEvents(user, storyId),
    db().select({ name: t.users.name }).from(t.users).where(eq(t.users.id, story.developerId)),
  ]);
  const { stage, since, consistent } = replay(facts(events));
  return {
    ...story,
    status: stage,
    stageSince: since ?? story.createdAt,
    /** false quando uma invalidação deixou lacuna na sequência de etapas. */
    timelineConsistent: consistent,
    developerName: dev!.name,
    role,
    userId: user.id,
    events,
  };
}
export type StoryDetail = Awaited<ReturnType<typeof storyDetail>>;
