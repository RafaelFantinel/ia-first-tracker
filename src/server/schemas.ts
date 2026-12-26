import { z } from "zod";
import * as c from "../domain/constants";

const text = (max: number) => z.string().trim().min(1, "Campo obrigatório").max(max);
const optional = <T extends z.ZodType>(s: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), s.nullish());
// Só http(s): estes links viram <a href>, e "javascript:" seria XSS.
const url = z.url({ protocol: /^https?$/, error: "Informe uma URL http(s) válida" }).max(500);
const day = z.iso.date();
const password = z
  .string()
  .min(8, "Mínimo de 8 caracteres")
  .refine((p) => Buffer.byteLength(p) <= 72, "Máximo de 72 bytes");

export const loginBody = z.object({ email: z.string().trim().max(200), password: z.string().max(200) });
export const squadBody = z.object({ name: text(80) });

export const inviteBody = z.object({
  name: text(80),
  role: z.enum(c.ROLES),
  developerLevel: optional(z.enum(c.LEVELS)),
});
const token = z.string().max(100);
export const tokenBody = z.object({ token });
export const acceptBody = z.object({
  token,
  /** Só para quem ainda não tem conta; com sessão ativa, é ignorado. */
  account: z
    .object({ name: text(80), email: z.email("E-mail inválido").max(200).transform((e) => e.toLowerCase()), password })
    .optional(),
});
export const passwordBody = z.object({ currentPassword: z.string().max(200), newPassword: password });

export const periodBody = z
  .object({ name: text(80), kind: z.enum(c.PERIOD_KINDS), startsOn: day, endsOn: day })
  .refine((p) => p.endsOn >= p.startsOn, { path: ["endsOn"], message: "O fim deve ser igual ou posterior ao início" });

const storyFields = z.object({
  title: text(160),
  developerId: z.uuid(),
  demandType: z.enum(c.DEMAND_TYPES),
  complexity: z.enum(c.COMPLEXITIES),
  externalKey: optional(z.string().trim().max(60)),
  externalUrl: optional(url),
  prUrl: optional(url),
  skillUsed: optional(z.string().trim().max(80)),
  hasTestEvidence: z.boolean().optional(),
  planReviewedByLead: z.boolean().optional(),
});
export const storyBody = storyFields.extend({ startNow: z.boolean().optional() });
export const storyPatch = storyFields.partial().strict();

export const eventBody = z.object({
  type: z.enum(c.EVENT_TYPES),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  reason: optional(z.enum(c.RETURN_REASONS)),
  comment: optional(z.string().trim().max(500)),
  severity: optional(z.enum(c.SEVERITIES)),
  description: optional(z.string().trim().max(300)),
  externalUrl: optional(url),
});
export const cancelBody = z.object({ comment: optional(z.string().trim().max(500)) });
export const invalidateBody = z.object({ reason: text(300) });

const filterFields = z.object({
  developerId: z.uuid().optional(),
  level: z.enum(c.LEVELS).optional(),
  demandType: z.enum(c.DEMAND_TYPES).optional(),
  complexity: z.enum(c.COMPLEXITIES).optional(),
  /** Nome da skill, ou "__none__" para histórias sem skill. */
  skill: z.string().max(80).optional(),
  from: day.optional(),
  to: day.optional(),
});
export type Filters = z.infer<typeof filterFields>;

/** Parâmetro vazio equivale a ausente; valor inválido é erro, nunca filtro ignorado. */
export function parseFilters(query: URLSearchParams): Filters {
  return filterFields.parse(Object.fromEntries([...query].filter(([, v]) => v !== "")));
}
