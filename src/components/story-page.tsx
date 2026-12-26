"use client";
import Link from "next/link";
import { useState } from "react";
import {
  FLOW_STAGES, COMPLEXITY_LABEL, DEMAND_LABEL, EVENT_ACTION, EVENT_LABEL, LEVEL_LABEL, REASON_LABEL, SEVERITY_LABEL, STAGE_LABEL,
  type EventType,
} from "@/domain/constants";
import { stageTimes } from "@/domain/metrics";
import { canTransition, quickActions, roleCanRecord } from "@/domain/transitions";
import type { StoryDetail } from "@/server/stories";
import { api, useApi, type Json } from "./api";
import { EventDialog } from "./event-dialog";
import { dateTime, exact, since } from "./format";
import { useSquad } from "./squad-context";
import { StoryForm } from "./story-form";
import { Button, Dialog, ErrorNote, Field, inputClass, Panel, SENSITIVE, Tag } from "./ui";

type Event = Json<StoryDetail>["events"][number];
const NEEDS_DIALOG: EventType[] = ["qa_returned", "defect_escaped", "cancelled"];

export function StoryPage({ storyId }: { storyId: string }) {
  const { squad, user } = useSquad();
  const { data: story, error, reload } = useApi<StoryDetail>(`/api/stories/${storyId}`);
  const [dialog, setDialog] = useState<EventType | "late" | "edit">();
  const [fixing, setFixing] = useState<Event>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!story) return error ? <ErrorNote>{error}</ErrorNote> : <p className="text-muted">Carregando…</p>;

  const done = () => {
    setDialog(undefined);
    setFixing(undefined);
    setActionError("");
    reload();
  };
  async function act(type: EventType) {
    if (NEEDS_DIALOG.includes(type)) return setDialog(type);
    setBusy(true);
    try {
      await api(`/api/stories/${storyId}/events`, { body: { type } });
      done();
    } catch (e) {
      setActionError((e as Error).message);
      reload();
    }
    setBusy(false);
  }

  const extra = (["defect_escaped", "cancelled"] as const).filter(
    (t) => canTransition(story.status, t) && roleCanRecord(squad.role, t),
  );
  const valid = story.events.filter((e) => !e.invalidatedAt);
  const times = stageTimes(
    valid.map((e) => ({ type: e.eventType, occurredAt: new Date(e.occurredAt), seq: e.seq })),
    new Date(),
  );
  const visited = times ? FLOW_STAGES.filter((s) => times[s].passes) : [];
  const returns = valid.filter((e) => e.qaReturn);
  const defects = valid.filter((e) => e.defect);
  const link = (href: string | null, text: string) =>
    href ? (
      <a href={href} target="_blank" rel="noreferrer" className="text-accent underline">
        {text}
      </a>
    ) : (
      "–"
    );
  const facts: [string, React.ReactNode][] = [
    ["Dev", `${story.developerName}${story.developerLevel ? ` (${LEVEL_LABEL[story.developerLevel]})` : ""}`],
    ["Tipo", DEMAND_LABEL[story.demandType]],
    ["Complexidade", COMPLEXITY_LABEL[story.complexity]],
    ["Skill", story.skillUsed ?? "–"],
    ["Evidência de teste", story.hasTestEvidence ? "Sim" : "Não"],
    ["Plano revisado pelo tech lead", story.planReviewedByLead ? "Sim" : "Não"],
    ["Referência externa", link(story.externalUrl, story.externalKey ?? "Abrir")],
    ["PR", link(story.prUrl, "Abrir PR")],
  ];
  if (story.externalKey && !story.externalUrl) facts[6]![1] = story.externalKey;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Link href={`/squads/${squad.id}`} className="text-muted underline underline-offset-2">
          Quadro
        </Link>
        <h1 className="mt-1 text-xl font-semibold">{story.title}</h1>
        <p className="mt-1 text-muted">
          <strong className="font-medium text-ink">{STAGE_LABEL[story.status]}</strong> há {since(story.stageSince, Date.now())}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {quickActions(story.status, squad.role).map((t) => (
          <Button key={t} look={t === "qa_returned" ? "danger" : "primary"} disabled={busy} onClick={() => act(t)}>
            {EVENT_ACTION[t]}
          </Button>
        ))}
        {extra.map((t) => (
          <Button key={t} onClick={() => act(t)}>
            {EVENT_ACTION[t]}
          </Button>
        ))}
        <Button onClick={() => setDialog("late")}>Registrar evento retroativo</Button>
        <Button onClick={() => setDialog("edit")}>Editar</Button>
      </div>
      <ErrorNote>{actionError || error}</ErrorNote>
      {!story.timelineConsistent && (
        <p className="rounded-md bg-warn-bg px-3 py-2 text-warn-ink">
          A linha do tempo tem uma lacuna por causa de um evento invalidado. Registre o evento correto como retroativo;
          até lá, as durações afetadas ficam fora das métricas.
        </p>
      )}
      <div className="grid items-start gap-4 md:grid-cols-[3fr_2fr]">
        <Panel title="Linha do tempo" note="Horários no seu fuso.">
          {story.events.length === 0 && <p className="text-muted">Nenhum evento ainda. A história está no backlog.</p>}
          <ol className="divide-y divide-line">
            {story.events.map((e) => {
              const mine = squad.role === "tech_lead" || e.recordedBy === user.id;
              return (
                <li key={e.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className={e.invalidatedAt ? "text-muted line-through" : "font-medium"}>{EVENT_LABEL[e.eventType]}</p>
                    <p className="text-xs text-muted">
                      {dateTime(e.occurredAt)} · {e.recordedByName}
                      {e.recordedLate && ` · registrado depois, em ${dateTime(e.recordedAt)}`}
                    </p>
                    {e.qaReturn && (
                      <p className="mt-1">
                        <Tag warn>{REASON_LABEL[e.qaReturn.reason]}</Tag> {e.qaReturn.comment}
                      </p>
                    )}
                    {e.defect && (
                      <p className="mt-1">
                        <Tag warn>Severidade {SEVERITY_LABEL[e.defect.severity].toLowerCase()}</Tag> {e.defect.description}
                      </p>
                    )}
                    {e.metadata.comment && <p className="mt-1">{e.metadata.comment}</p>}
                    {e.invalidatedAt && (
                      <p className="mt-1 text-xs">
                        Invalidado por {e.invalidatedByName} em {dateTime(e.invalidatedAt)}: {e.invalidationReason}
                      </p>
                    )}
                  </div>
                  {!e.invalidatedAt && mine && (
                    <Button className="px-2 py-1 text-xs" onClick={() => setFixing(e)}>
                      Corrigir
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        </Panel>
        <div className="space-y-4">
          <Panel title="Dados">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Tempo por etapa" note="Horas corridas, somando todas as passagens.">
            {!times && <p className="text-muted">Indisponível até a lacuna na linha do tempo ser corrigida.</p>}
            {times && visited.length === 0 && <p className="text-muted">Ainda não entrou em dev.</p>}
            {times && visited.length > 0 && (
              <dl className="space-y-1.5">
                {visited.map((s) => (
                  <div key={s} className="flex justify-between gap-3">
                    <dt>
                      {STAGE_LABEL[s]}
                      <span className="text-xs text-muted">
                        {times[s].passes > 1 && ` · ${times[s].passes} vezes`}
                        {times[s].open && " · em andamento"}
                      </span>
                    </dt>
                    <dd className="text-right tabular-nums">{exact(times[s].hours)}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-medium">
                  <dt>{story.status === "approved" ? "Lead time total" : story.status === "cancelled" ? "Total até cancelar" : "Total até agora"}</dt>
                  <dd className="text-right tabular-nums">{exact(visited.reduce((sum, s) => sum + times[s].hours, 0))}</dd>
                </div>
              </dl>
            )}
          </Panel>
          <Panel title={`Devoluções (${returns.length})`}>
            {returns.length === 0 && <p className="text-muted">Nenhuma volta do QA.</p>}
            <ul className="space-y-1.5">
              {returns.map((e) => (
                <li key={e.id}>
                  {REASON_LABEL[e.qaReturn!.reason]} <span className="text-muted">· {dateTime(e.occurredAt)}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={`Defeitos escapados (${defects.length})`}>
            {defects.length === 0 && <p className="text-muted">Nenhum defeito depois da aprovação.</p>}
            <ul className="space-y-1.5">
              {defects.map((e) => (
                <li key={e.id}>
                  {SEVERITY_LABEL[e.defect!.severity]}: {e.defect!.description}{" "}
                  {e.defect!.externalUrl && link(e.defect!.externalUrl, "Abrir")}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      {dialog === "edit" && <StoryForm story={story} onClose={() => setDialog(undefined)} onDone={done} />}
      {dialog && dialog !== "edit" && (
        <EventDialog
          storyId={storyId}
          storyTitle={story.title}
          type={dialog === "late" ? undefined : dialog}
          role={squad.role}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      )}
      {fixing && <InvalidateDialog storyId={storyId} event={fixing} onClose={() => setFixing(undefined)} onDone={done} />}
    </div>
  );
}

function InvalidateDialog({ storyId, event, onClose, onDone }: { storyId: string; event: Event; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState("");
  return (
    <Dialog title="Invalidar evento" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api(`/api/stories/${storyId}/events/${event.id}/invalidate`, {
              body: Object.fromEntries(new FormData(e.currentTarget)),
            });
            onDone();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <p>
          <strong>{EVENT_LABEL[event.eventType]}</strong>, {dateTime(event.occurredAt)}. O evento sai das métricas, mas
          continua visível no histórico. Se só o horário estava errado, registre depois o evento retroativo correto.
        </p>
        <Field label="Motivo da correção" hint={SENSITIVE}>
          <input name="reason" required autoFocus maxLength={300} className={inputClass} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Voltar</Button>
          <Button type="submit" look="danger">
            Invalidar evento
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
