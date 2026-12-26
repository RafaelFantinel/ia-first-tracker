import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, type Tx } from "../db";
import * as t from "../db/schema";
import type { Complexity, DemandType, EventType, ReturnReason, Role, Severity } from "../domain/constants";
import { replay } from "../domain/transitions";
import { hashPassword } from "./password";

export const DEMO_SQUAD_ID = "00000000-0000-4000-8000-00000000d3a0";
export const DEMO_PASSWORD = "demo1234";
export const DEMO_USERS = [
  { key: "lead", name: "Lia Lead (demo)", email: "lead@demo.local", role: "tech_lead", level: "senior" },
  { key: "bruno", name: "Bruno Dev (demo)", email: "bruno@demo.local", role: "dev", level: "pleno" },
  { key: "carla", name: "Carla Dev (demo)", email: "carla@demo.local", role: "dev", level: "junior" },
  { key: "qa", name: "Quésia QA (demo)", email: "qa@demo.local", role: "qa", level: null },
] as const satisfies readonly { key: string; name: string; email: string; role: Role; level: string | null }[];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface Plan {
  title: string;
  dev: "bruno" | "carla";
  type: DemandType;
  cx: Complexity;
  /** Dias atrás em que entrou em dev. */
  ago: number;
  /** Horas: dev→PR, PR→fila, fila→QA, QA→desfecho. */
  h: [number, number, number, number];
  returns?: ReturnReason[];
  defect?: [Severity, string];
  skill?: string;
  evidence?: boolean;
  plan?: boolean;
  /** Para depois deste evento, na passagem final. */
  stopAt?: EventType | "backlog";
}

const BASELINE: Plan[] = [
  { title: "Cadastro de fornecedor", dev: "bruno", type: "feature", cx: "medium", ago: 82, h: [52, 5, 30, 9], returns: ["ambiguous_rule"] },
  { title: "Corrigir arredondamento de juros", dev: "carla", type: "bug", cx: "low", ago: 80, h: [20, 3, 22, 4] },
  { title: "Relatório de inadimplência", dev: "bruno", type: "feature", cx: "high", ago: 77, h: [96, 8, 41, 16], returns: ["bug", "missing_test"], defect: ["high", "Total divergente ao filtrar por filial"] },
  { title: "Migrar validação para Bean Validation", dev: "carla", type: "tech_improvement", cx: "medium", ago: 74, h: [60, 6, 28, 7], returns: ["regression"] },
  { title: "Filtro por data na listagem de pedidos", dev: "carla", type: "feature", cx: "low", ago: 70, h: [26, 4, 19, 5], evidence: true },
  { title: "Integração com serviço de CEP", dev: "bruno", type: "feature", cx: "medium", ago: 66, h: [49, 5, 35, 11], returns: ["contract"], defect: ["medium", "Timeout sem mensagem amigável"] },
  { title: "Erro ao anexar comprovante", dev: "carla", type: "bug", cx: "medium", ago: 62, h: [38, 4, 25, 6], returns: ["test_data"] },
  { title: "Aprovação em dois níveis", dev: "bruno", type: "feature", cx: "high", ago: 58, h: [110, 9, 44, 18], returns: ["ambiguous_rule", "bug"], plan: true },
  { title: "Ajustar índice de consulta lenta", dev: "bruno", type: "tech_improvement", cx: "low", ago: 53, h: [18, 2, 21, 3], evidence: true },
  { title: "Exportar extrato em PDF", dev: "carla", type: "feature", cx: "medium", ago: 50, h: [57, 6, 31, 8], returns: ["missing_test"] },
];

const PILOT: Plan[] = [
  { title: "Notificação de vencimento", dev: "bruno", type: "feature", cx: "medium", ago: 39, h: [30, 3, 20, 7], skill: "spec-review", evidence: true, plan: true },
  { title: "Corrigir máscara de CNPJ", dev: "carla", type: "bug", cx: "low", ago: 37, h: [9, 2, 16, 3], skill: "gerar-testes", evidence: true, plan: true },
  { title: "Conciliação de pagamentos", dev: "bruno", type: "feature", cx: "high", ago: 35, h: [62, 5, 29, 12], returns: ["contract"], skill: "spec-review", evidence: true, plan: true },
  { title: "Extrair regra de desconto para serviço", dev: "carla", type: "tech_improvement", cx: "medium", ago: 31, h: [28, 3, 18, 6], skill: "refactor-guiado", evidence: true, plan: true },
  { title: "Busca por nome parcial", dev: "carla", type: "feature", cx: "low", ago: 28, h: [12, 2, 15, 4], skill: "gerar-testes", evidence: true },
  { title: "Reprocessar lote com falha", dev: "bruno", type: "bug", cx: "medium", ago: 25, h: [24, 4, 22, 7], returns: ["environment"], skill: "gerar-testes", evidence: true, plan: true },
  { title: "Painel de limites por cliente", dev: "bruno", type: "feature", cx: "high", ago: 22, h: [58, 6, 27, 10], returns: ["ambiguous_rule"], defect: ["low", "Rótulo truncado em telas pequenas"], skill: "spec-review", evidence: true, plan: true },
  { title: "Histórico de alterações do contrato", dev: "carla", type: "feature", cx: "medium", ago: 18, h: [33, 3, 19, 6], skill: "spec-review", evidence: true, plan: true },
  { title: "Padronizar tratamento de erro", dev: "carla", type: "tech_improvement", cx: "low", ago: 14, h: [14, 2, 14, 3], skill: "refactor-guiado", plan: true },
];

const RUNNING: Plan[] = [
  { title: "Simulador de parcelas", dev: "bruno", type: "feature", cx: "high", ago: 4, h: [40, 4, 20, 6], skill: "spec-review", plan: true, stopAt: "entered_dev" },
  { title: "Corrigir filtro de status", dev: "carla", type: "bug", cx: "low", ago: 5, h: [15, 2, 12, 3], skill: "gerar-testes", evidence: true, stopAt: "pr_opened" },
  { title: "Assinatura eletrônica de termo", dev: "bruno", type: "feature", cx: "medium", ago: 9, h: [36, 3, 20, 5], skill: "spec-review", evidence: true, plan: true, stopAt: "entered_qa" },
  { title: "Reenvio de e-mail de cobrança", dev: "carla", type: "feature", cx: "medium", ago: 7, h: [34, 3, 24, 5], returns: ["bug"], skill: "gerar-testes", evidence: true, stopAt: "qa_started" },
  { title: "Upload em lote de documentos", dev: "bruno", type: "feature", cx: "high", ago: 11, h: [70, 5, 30, 9], skill: "spec-review", plan: true, stopAt: "qa_returned" },
  { title: "Preferências de notificação", dev: "carla", type: "feature", cx: "low", ago: 3, h: [0, 0, 0, 0], stopAt: "backlog" },
  { title: "Remover endpoint legado", dev: "bruno", type: "tech_improvement", cx: "low", ago: 2, h: [0, 0, 0, 0], stopAt: "backlog" },
];

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Apaga as squads de demonstração que a pessoa lidera, e só as marcadas como tal. */
async function dropOwnDemo(tx: Tx, ownerId: string) {
  const mine = tx
    .select({ id: t.squadMembers.squadId })
    .from(t.squadMembers)
    .where(and(eq(t.squadMembers.userId, ownerId), eq(t.squadMembers.role, "tech_lead")));
  return tx
    .delete(t.squads)
    .where(and(eq(t.squads.isDemo, true), inArray(t.squads.id, mine)))
    .returning({ id: t.squads.id });
}

export const removeDemo = (ownerId: string) => db().transaction((tx) => dropOwnDemo(tx, ownerId));

/**
 * Recria só a squad de demonstração; nenhuma outra é tocada.
 * Com `ownerId` (botão do site), a pessoa vira o tech lead e as contas fictícias são
 * exclusivas dela, com senha aleatória descartada: ninguém entra no sistema por elas.
 */
export async function seedDemo({ ownerId, now = Date.now() }: { ownerId?: string; now?: number } = {}) {
  const passwordHash = await hashPassword(ownerId ? randomBytes(32).toString("base64url") : DEMO_PASSWORD);
  let squadId = DEMO_SQUAD_ID;
  const plans = [...BASELINE, ...PILOT, ...RUNNING];

  await db().transaction(async (tx) => {
    if (ownerId) await dropOwnDemo(tx, ownerId);
    else await tx.delete(t.squads).where(eq(t.squads.id, DEMO_SQUAD_ID));
    const [squad] = await tx
      .insert(t.squads)
      .values({ id: ownerId ? undefined : DEMO_SQUAD_ID, name: "[DEMO] Squad Pagamentos", isDemo: true })
      .returning({ id: t.squads.id });
    squadId = squad!.id;

    const ids = {} as Record<(typeof DEMO_USERS)[number]["key"], string>;
    for (const u of DEMO_USERS) {
      if (ownerId && u.key === "lead") {
        ids.lead = ownerId;
        await tx.insert(t.squadMembers).values({ squadId, userId: ownerId, role: "tech_lead" });
        continue;
      }
      // ".invalid" é reservado: nunca corresponde ao e-mail de alguém.
      const email = ownerId ? `${u.key}.${ownerId}@demo.invalid` : u.email;
      const [row] = await tx
        .insert(t.users)
        .values({ name: u.name, email, passwordHash })
        .onConflictDoUpdate({ target: t.users.email, set: { name: u.name, passwordHash } })
        .returning({ id: t.users.id });
      ids[u.key] = row!.id;
      await tx
        .insert(t.squadMembers)
        .values({ squadId, userId: row!.id, role: u.role, developerLevel: u.level });
    }

    await tx.insert(t.measurementPeriods).values([
      { squadId, name: "Antes do IA-first", kind: "baseline", startsOn: isoDay(now - 84 * DAY), endsOn: isoDay(now - 43 * DAY) },
      { squadId, name: "Piloto IA-first", kind: "pilot", startsOn: isoDay(now - 42 * DAY), endsOn: isoDay(now + 14 * DAY) },
    ]);

    for (const [i, p] of plans.entries()) {
      const start = now - p.ago * DAY;
      const createdAt = new Date(start - 5 * HOUR);
      const events: { type: EventType; at: Date; reason?: ReturnReason; defect?: Plan["defect"] }[] = [];
      let clock = start;
      const push = (type: EventType, hours: number, extra = {}) => {
        clock += hours * HOUR;
        events.push({ type, at: new Date(clock), ...extra });
        return p.stopAt === type;
      };

      const cycle = (reason: ReturnReason | undefined, again: boolean) => {
        const k = again ? 0.35 : 1;
        const last = reason === undefined;
        const steps: [EventType, number][] = [
          ["pr_opened", p.h[0] * k],
          ["entered_qa", p.h[1] * k],
          ["qa_started", p.h[2] * k],
        ];
        for (const [type, hours] of steps) if (push(type, hours) && last) return;
        if (reason) push("qa_returned", p.h[3] * k, { reason });
        else if (p.stopAt === "qa_returned") push("qa_returned", p.h[3] * k, { reason: "missing_test" });
        else push("qa_approved", p.h[3] * k);
      };

      if (p.stopAt !== "backlog" && !push("entered_dev", 0)) {
        const passes = [...(p.returns ?? []), undefined];
        passes.forEach((reason, n) => cycle(reason, n > 0));
        if (p.defect) push("defect_escaped", 72, { defect: p.defect });
      }

      const { stage } = replay(events.map((e, seq) => ({ type: e.type, occurredAt: e.at, seq })));
      const devUser = DEMO_USERS.find((u) => u.key === p.dev)!;
      const [story] = await tx
        .insert(t.stories)
        .values({
          squadId,
          externalKey: `DEMO-${101 + i}`,
          title: p.title,
          developerId: ids[p.dev],
          developerLevel: devUser.level,
          demandType: p.type,
          complexity: p.cx,
          skillUsed: p.skill ?? null,
          hasTestEvidence: p.evidence ?? false,
          planReviewedByLead: p.plan ?? false,
          status: stage,
          createdAt,
          updatedAt: events.at(-1)?.at ?? createdAt,
        })
        .returning({ id: t.stories.id });

      for (const e of events) {
        const byQa = ["qa_started", "qa_returned", "qa_approved", "defect_escaped"].includes(e.type);
        const [row] = await tx
          .insert(t.storyEvents)
          .values({
            storyId: story!.id,
            eventType: e.type,
            occurredAt: e.at,
            recordedAt: e.at,
            recordedBy: byQa ? ids.qa : ids[p.dev],
          })
          .returning({ id: t.storyEvents.id });
        if (e.reason) await tx.insert(t.qaReturns).values({ storyId: story!.id, eventId: row!.id, reason: e.reason, createdAt: e.at });
        if (e.defect) {
          await tx.insert(t.escapedDefects).values({
            storyId: story!.id,
            eventId: row!.id,
            severity: e.defect[0],
            description: e.defect[1],
            discoveredAt: e.at,
            createdAt: e.at,
          });
        }
      }
    }
  });
  return { id: squadId, stories: plans.length };
}
