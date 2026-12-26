"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COMPLEXITY_LABEL, EVENT_ACTION, STAGE_LABEL, STAGES, type EventType } from "@/domain/constants";
import { quickActions } from "@/domain/transitions";
import type { BoardStory } from "@/server/stories";
import { api, useApi, type Json } from "./api";
import { EventDialog } from "./event-dialog";
import { since } from "./format";
import { useSquad } from "./squad-context";
import { StoryForm } from "./story-form";
import { Button, ErrorNote, Tag } from "./ui";

const COLUMNS = STAGES.filter((s) => s !== "cancelled");
const APPROVED_SHOWN = 8;
type Card = Json<BoardStory>;

export function Board() {
  const { squad } = useSquad();
  const { data, error, reload } = useApi<{ stories: BoardStory[] }>(`/api/squads/${squad.id}/stories`);
  const [creating, setCreating] = useState(false);
  const [returning, setReturning] = useState<Card>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<string>();
  const [allApproved, setAllApproved] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (!document.hidden) reload();
    }, 60_000);
    return () => clearInterval(timer);
  }, [reload]);

  async function act(card: Card, type: EventType) {
    if (type === "qa_returned") return setReturning(card);
    setBusy(card.id);
    setActionError("");
    try {
      await api(`/api/stories/${card.id}/events`, { body: { type } });
    } catch (e) {
      setActionError(`${card.title}: ${(e as Error).message}`);
    }
    setBusy(undefined);
    setNow(Date.now());
    reload();
  }

  const stories = data?.stories ?? [];
  const skills = [...new Set(stories.flatMap((s) => s.skillUsed ?? []))].sort();

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-4">
        <h1 className="text-lg font-semibold">Quadro</h1>
        <Button look="primary" onClick={() => setCreating(true)}>
          Nova história
        </Button>
      </div>
      <div className="mb-3 empty:hidden">
        <ErrorNote>{actionError || error}</ErrorNote>
      </div>
      {!data && !error && <p className="text-muted">Carregando…</p>}
      {data && (
        <div className="flex items-start gap-3 overflow-x-auto pb-4">
          {COLUMNS.map((stage) => {
            // Mais antigas primeiro, para o que está parado saltar aos olhos; em Aprovado, as recentes.
            const cards = stories
              .filter((s) => s.status === stage)
              .sort((a, b) => a.stageSince.localeCompare(b.stageSince) * (stage === "approved" ? -1 : 1));
            const shown = stage === "approved" && !allApproved ? cards.slice(0, APPROVED_SHOWN) : cards;
            return (
              <section key={stage} aria-label={STAGE_LABEL[stage]} className="w-44 min-w-44 flex-1 rounded-lg bg-sunken p-2">
                <h2 className="mb-2 flex justify-between px-1 font-medium">
                  {STAGE_LABEL[stage]} <span className="text-muted">{cards.length}</span>
                </h2>
                <ul className="space-y-2">
                  {shown.map((card) => (
                    <li key={card.id} className="rounded-md border border-line bg-card p-2.5">
                      <Link href={`/squads/${squad.id}/stories/${card.id}`} className="font-medium hover:underline">
                        {card.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted">
                        {card.developerName} · Complexidade {COMPLEXITY_LABEL[card.complexity].toLowerCase()}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Tag title="Tempo na etapa atual">há {since(card.stageSince, now)}</Tag>
                        {card.returns > 0 && (
                          <Tag warn>
                            {card.returns} {card.returns === 1 ? "volta" : "voltas"}
                          </Tag>
                        )}
                        <Tag>{card.hasTestEvidence ? "✓ com evidência" : "sem evidência"}</Tag>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
                        {quickActions(card.status, squad.role).map((type) => (
                          <Button
                            key={type}
                            look={type === "qa_returned" ? "danger" : "plain"}
                            disabled={busy === card.id}
                            onClick={() => act(card, type)}
                            className="px-2 py-1 text-xs"
                          >
                            {EVENT_ACTION[type]}
                          </Button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
                {cards.length > shown.length && (
                  <button type="button" onClick={() => setAllApproved(true)} className="mt-2 w-full py-1 text-muted underline">
                    Mostrar todas ({cards.length})
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
      {creating && (
        <StoryForm
          skills={skills}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            setNow(Date.now());
            reload();
          }}
        />
      )}
      {returning && (
        <EventDialog
          storyId={returning.id}
          storyTitle={returning.title}
          type="qa_returned"
          role={squad.role}
          onClose={() => setReturning(undefined)}
          onDone={() => {
            setReturning(undefined);
            setNow(Date.now());
            reload();
          }}
        />
      )}
    </>
  );
}
