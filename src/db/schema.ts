import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import * as c from "../domain/constants";

export const roleEnum = pgEnum("member_role", c.ROLES);
export const levelEnum = pgEnum("developer_level", c.LEVELS);
export const demandEnum = pgEnum("demand_type", c.DEMAND_TYPES);
export const complexityEnum = pgEnum("complexity", c.COMPLEXITIES);
export const stageEnum = pgEnum("story_stage", c.STAGES);
export const eventEnum = pgEnum("event_type", c.EVENT_TYPES);
export const reasonEnum = pgEnum("return_reason", c.RETURN_REASONS);
export const severityEnum = pgEnum("severity", c.SEVERITIES);
export const periodEnum = pgEnum("period_kind", c.PERIOD_KINDS);

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => ts("created_at").notNull().defaultNow();

export const squads = pgTable("squads", {
  id: id(),
  name: text("name").notNull(),
  /** Dados fictícios: só squads marcadas aqui podem ser recriadas ou removidas pela demonstração. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  /** Sempre em minúsculas. */
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 do token; o token em si só existe no cookie. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Tentativas de login recentes; só hashes, apagadas depois da janela. */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: id(),
    emailHash: text("email_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_attempts_email_idx").on(t.emailHash, t.createdAt),
    index("login_attempts_ip_idx").on(t.ipHash, t.createdAt),
  ],
);

export const squadMembers = pgTable(
  "squad_members",
  {
    squadId: uuid("squad_id").notNull().references(() => squads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    role: roleEnum("role").notNull(),
    /** Nível atual; a história guarda uma cópia do nível na época. */
    developerLevel: levelEnum("developer_level"),
  },
  (t) => [primaryKey({ columns: [t.squadId, t.userId] }), index("squad_members_user_idx").on(t.userId)],
);

/** Convite de uso único: a linha some quando é aceito ou cancelado. */
export const squadInvites = pgTable(
  "squad_invites",
  {
    id: id(),
    squadId: uuid("squad_id").notNull().references(() => squads.id, { onDelete: "cascade" }),
    /** SHA-256 do token; o token em si só existe no link. */
    tokenHash: text("token_hash").notNull().unique(),
    name: text("name").notNull(),
    role: roleEnum("role").notNull(),
    developerLevel: levelEnum("developer_level"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("squad_invites_squad_idx").on(t.squadId)],
);

export const stories = pgTable(
  "stories",
  {
    id: id(),
    squadId: uuid("squad_id").notNull().references(() => squads.id, { onDelete: "cascade" }),
    externalKey: text("external_key"),
    externalUrl: text("external_url"),
    title: text("title").notNull(),
    developerId: uuid("developer_id").notNull().references(() => users.id),
    developerLevel: levelEnum("developer_level"),
    demandType: demandEnum("demand_type").notNull(),
    complexity: complexityEnum("complexity").notNull(),
    skillUsed: text("skill_used"),
    hasTestEvidence: boolean("has_test_evidence").notNull().default(false),
    planReviewedByLead: boolean("plan_reviewed_by_lead").notNull().default(false),
    prUrl: text("pr_url"),
    /** Cache da etapa atual; a verdade está em story_events. */
    status: stageEnum("status").notNull().default("backlog"),
    cancelledAt: ts("cancelled_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("stories_squad_status_idx").on(t.squadId, t.status)],
);

export const storyEvents = pgTable(
  "story_events",
  {
    id: id(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    storyId: uuid("story_id").notNull().references(() => stories.id, { onDelete: "cascade" }),
    eventType: eventEnum("event_type").notNull(),
    occurredAt: ts("occurred_at").notNull(),
    recordedAt: ts("recorded_at").notNull().defaultNow(),
    recordedBy: uuid("recorded_by").notNull().references(() => users.id),
    recordedLate: boolean("recorded_late").notNull().default(false),
    invalidatedAt: ts("invalidated_at"),
    invalidatedBy: uuid("invalidated_by").references(() => users.id),
    invalidationReason: text("invalidation_reason"),
    metadata: jsonb("metadata").$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [
    index("story_events_story_idx").on(t.storyId, t.occurredAt),
    check(
      "story_events_invalidation_check",
      sql`(${t.invalidatedAt} is null) = (${t.invalidatedBy} is null) and (${t.invalidatedAt} is null) = (${t.invalidationReason} is null)`,
    ),
  ],
);

export const qaReturns = pgTable(
  "qa_returns",
  {
    id: id(),
    storyId: uuid("story_id").notNull().references(() => stories.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => storyEvents.id, { onDelete: "cascade" }),
    reason: reasonEnum("reason").notNull(),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("qa_returns_event_idx").on(t.eventId), index("qa_returns_story_idx").on(t.storyId)],
);

export const escapedDefects = pgTable(
  "escaped_defects",
  {
    id: id(),
    storyId: uuid("story_id").notNull().references(() => stories.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => storyEvents.id, { onDelete: "cascade" }),
    severity: severityEnum("severity").notNull(),
    description: text("description").notNull(),
    externalUrl: text("external_url"),
    discoveredAt: ts("discovered_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("escaped_defects_event_idx").on(t.eventId), index("escaped_defects_story_idx").on(t.storyId)],
);

export const measurementPeriods = pgTable(
  "measurement_periods",
  {
    id: id(),
    squadId: uuid("squad_id").notNull().references(() => squads.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: periodEnum("kind").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    /** Inclusivo. */
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("measurement_periods_squad_idx").on(t.squadId),
    check("measurement_periods_range_check", sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);
