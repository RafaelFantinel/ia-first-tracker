"use client";
import {
  DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { COMPLEXITY_LABEL, EVENT_ACTION, STAGE_LABEL, STAGES, type EventType, type Stage } from "@/domain/constants";
import { moveEvent, quickActions, targetStage } from "@/domain/transitions";
import type { BoardStory } from "@/server/stories";
import { api, useApi, type Json } from "./api";
import { EventDialog } from "./event-dialog";
import { since } from "./format";
import { useSquad } from "./squad-context";
import { StoryDialog } from "./story-dialog";
import { StoryForm } from "./story-form";
import { Button, ErrorNote, Tag } from "./ui";

const COLUMNS = STAGES.filter((s) => s !== "cancelled");
const APPROVED_SHOWN = 8;
const UNDO_MS = 10_000;
type Card = Json<BoardStory>;

export function Board() {
  const { squad } = useSquad();
  const { data, error, reload } = useApi<{ stories: BoardStory[] }>(`/api/squads/${squad.id}/stories`);
  const [creating, setCreating] = useState(false);
  const [returning, setReturning] = useState<Card>();
  const [dragging, setDragging] = useState<Card>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<string>();
  /** Posição otimista do card até o servidor responder. */
  const [moved, setMoved] = useState<{ id: string; status: Stage; stageSince: string }>();
  const [undo, setUndo] = useState<{ storyId: string; eventId: string; text: string }>();
  const [allApproved, setAllApproved] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // A história aberta fica na URL: o link é compartilhável e o "voltar" fecha o popup.
  const openId = useSearchParams().get("story");
  const pushed = useRef(false);
  const open = (id: string) => {
    pushed.current = true;
    history.pushState(null, "", `?story=${id}`);
  };
  const close = () => {
    if (pushed.current) history.back();
    else history.replaceState(null, "", location.pathname);
    pushed.current = false;
  };

  // No toque, segurar inicia o arraste; deslizar continua rolando a tela.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (!document.hidden) reload();
    }, 60_000);
    return () => clearInterval(timer);
  }, [reload]);
  useEffect(() => setMoved(undefined), [data]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const refresh = () => {
    setNow(Date.now());
    reload();
  };

  async function act(card: Card, type: EventType) {
    setActionError("");
    setUndo(undefined);
    if (type === "qa_returned") return setReturning(card);
    setBusy(card.id);
    setMoved({ id: card.id, status: targetStage(type), stageSince: new Date().toISOString() });
    try {
      const event = await api<{ id: string }>(`/api/stories/${card.id}/events`, { body: { type } });
      setUndo({ storyId: card.id, eventId: event.id, text: `"${card.title}" foi para ${STAGE_LABEL[targetStage(type)]}.` });
    } catch (e) {
      setMoved(undefined);
      setActionError(`${card.title}: ${(e as Error).message}`);
    }
    setBusy(undefined);
    refresh();
  }

  async function undoMove() {
    if (!undo) return;
    setUndo(undefined);
    try {
      await api(`/api/stories/${undo.storyId}/events/${undo.eventId}/invalidate`, { body: { reason: "Desfeito no quadro" } });
    } catch (e) {
      setActionError((e as Error).message);
    }
    refresh();
  }

  function drop({ over }: DragEndEvent) {
    const card = dragging;
    setDragging(undefined);
    if (!card || !over || over.id === card.status) return;
    const type = moveEvent(card.status, over.id as Stage, squad.role);
    if (type) return void act(card, type);
    const allowed = quickActions(card.status, squad.role).map((t) => STAGE_LABEL[targetStage(t)]);
    setUndo(undefined);
    setActionError(
      allowed.length
        ? `De "${STAGE_LABEL[card.status]}" a história só pode ir para ${allowed.join(" ou ")}. Para corrigir uma etapa anterior, abra o card e use "Corrigir".`
        : `Seu papel na squad não permite mover histórias em "${STAGE_LABEL[card.status]}".`,
    );
  }

  const stories = (data?.stories ?? []).map((s) => (moved?.id === s.id ? { ...s, ...moved } : s));
  const skills = [...new Set(stories.flatMap((s) => s.skillUsed ?? []))].sort();
  const title = (id: string | number) => stories.find((s) => s.id === id)?.title ?? "";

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
        <DndContext
          id="board"
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={({ active }) => setDragging(stories.find((s) => s.id === active.id))}
          onDragCancel={() => setDragging(undefined)}
          onDragEnd={drop}
          accessibility={{
            announcements: {
              onDragStart: ({ active }) => `Movendo ${title(active.id)}.`,
              onDragOver: ({ over }) => (over ? `Sobre ${STAGE_LABEL[over.id as Stage]}.` : undefined),
              onDragEnd: ({ over }) => (over ? `Solto em ${STAGE_LABEL[over.id as Stage]}.` : "Movimento cancelado."),
              onDragCancel: () => "Movimento cancelado.",
            },
          }}
        >
          <div className="flex min-h-[65dvh] gap-3 overflow-x-auto pb-4">
            {COLUMNS.map((stage) => {
              // Mais antigas primeiro, para o que está parado saltar aos olhos; em Aprovado, as recentes.
              const cards = stories
                .filter((s) => s.status === stage)
                .sort((a, b) => a.stageSince.localeCompare(b.stageSince) * (stage === "approved" ? -1 : 1));
              const shown = stage === "approved" && !allApproved ? cards.slice(0, APPROVED_SHOWN) : cards;
              const state = !dragging
                ? "idle"
                : moveEvent(dragging.status, stage, squad.role)
                  ? "target"
                  : stage === dragging.status
                    ? "idle"
                    : "blocked";
              return (
                <Column key={stage} stage={stage} count={cards.length} state={state}>
                  <ul className="space-y-2">
                    {shown.map((card) => (
                      <DraggableCard key={card.id} card={card} disabled={busy === card.id} onOpen={() => open(card.id)}>
                        <CardBody card={card} now={now}>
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
                        </CardBody>
                      </DraggableCard>
                    ))}
                  </ul>
                  {cards.length > shown.length && (
                    <button type="button" onClick={() => setAllApproved(true)} className="mt-2 w-full py-1 text-muted underline">
                      Mostrar todas ({cards.length})
                    </button>
                  )}
                </Column>
              );
            })}
          </div>
          <DragOverlay dropAnimation={null}>
            {dragging && (
              <div className="rotate-2 cursor-grabbing rounded-md border border-accent bg-card p-2.5 shadow-lg">
                <CardBody card={dragging} now={now} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {undo && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-10 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-4 rounded-md bg-ink px-4 py-2.5 text-page shadow-lg"
        >
          <span className="min-w-0">{undo.text}</span>
          <button type="button" onClick={undoMove} className="font-semibold underline underline-offset-2">
            Desfazer
          </button>
        </div>
      )}
      {creating && (
        <StoryForm
          skills={skills}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            refresh();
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
            refresh();
          }}
        />
      )}
      {openId && <StoryDialog key={openId} storyId={openId} onClose={close} onChange={refresh} />}
    </>
  );
}

function Column({ stage, count, state, children }: { stage: Stage; count: number; state: "idle" | "target" | "blocked"; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const look = { idle: "", target: isOver ? "outline-3 outline-accent" : "outline-2 outline-dashed outline-accent", blocked: "opacity-50" };
  return (
    <section
      ref={setNodeRef}
      aria-label={STAGE_LABEL[stage]}
      className={`w-44 min-w-44 flex-1 rounded-lg bg-sunken p-2 -outline-offset-2 ${look[state]}`}
    >
      <h2 className="mb-2 flex justify-between px-1 font-medium">
        {STAGE_LABEL[stage]} <span className="text-muted">{count}</span>
      </h2>
      {children}
    </section>
  );
}

function DraggableCard({ card, disabled, onOpen, children }: { card: Card; disabled: boolean; onOpen: () => void; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.id, disabled });
  // Sem os atributos de teclado da biblioteca: os botões do card já são o caminho acessível.
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      onClick={onOpen}
      onContextMenu={(e) => isDragging && e.preventDefault()}
      className={`cursor-pointer touch-manipulation rounded-md border border-line bg-card p-2.5 select-none [-webkit-touch-callout:none] hover:border-muted ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      {children}
    </li>
  );
}

function CardBody({ card, now, children }: { card: Card; now: number; children?: ReactNode }) {
  return (
    <>
      {/* O clique sobe para o card inteiro; o botão existe para o teclado. */}
      <button type="button" className="text-left font-medium hover:underline">
        {card.title}
      </button>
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
      <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </>
  );
}
