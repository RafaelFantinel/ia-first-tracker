"use client";
import { useState } from "react";
import { COMPLEXITY_LABEL, DEMAND_LABEL, type Complexity, type DemandType } from "@/domain/constants";
import type { Member } from "@/server/squads";
import { api, RequestError, useApi } from "./api";
import { useSquad } from "./squad-context";
import { Button, Check, Dialog, ErrorNote, Field, inputClass, Pills } from "./ui";

export interface StoryValues {
  id: string;
  title: string;
  developerId: string;
  demandType: DemandType;
  complexity: Complexity;
  externalKey: string | null;
  externalUrl: string | null;
  prUrl: string | null;
  skillUsed: string | null;
  hasTestEvidence: boolean;
  planReviewedByLead: boolean;
}

export function StoryForm({
  story, skills = [], onClose, onDone,
}: {
  story?: StoryValues;
  skills?: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { squad, user } = useSquad();
  const { data, error: membersError } = useApi<{ members: Member[] }>(`/api/squads/${squad.id}/members`);
  const devs = data?.members.filter((m) => m.role !== "qa") ?? [];
  const [chosenDev, setDev] = useState(story?.developerId ?? (squad.role === "dev" ? user.id : ""));
  const [demandType, setType] = useState(story?.demandType);
  const [complexity, setComplexity] = useState(story?.complexity);
  const [evidence, setEvidence] = useState(story?.hasTestEvidence ?? false);
  const [plan, setPlan] = useState(story?.planReviewedByLead ?? false);
  const [error, setError] = useState<RequestError>();
  const [busy, setBusy] = useState(false);
  const canStart = squad.role !== "qa";

  return (
    <Dialog title={story ? "Editar história" : "Nova história"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const startNow = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "start";
          const body = {
            ...Object.fromEntries(new FormData(e.currentTarget)),
            developerId: chosenDev,
            demandType,
            complexity,
            hasTestEvidence: evidence,
            planReviewedByLead: plan,
          } as Record<string, unknown>;
          // Os grupos de opções não fazem parte do corpo.
          delete body["type-pill"];
          delete body["complexity-pill"];
          setBusy(true);
          try {
            if (story) await api(`/api/stories/${story.id}`, { method: "PATCH", body });
            else await api(`/api/squads/${squad.id}/stories`, { body: { ...body, startNow } });
            onDone();
          } catch (err) {
            setError(err as RequestError);
            setBusy(false);
          }
        }}
      >
        <Field label="Título" error={error?.fields.title}>
          <input name="title" required autoFocus maxLength={160} defaultValue={story?.title} className={inputClass} />
        </Field>
        <Field label="Dev responsável" error={error?.fields.developerId}>
          <select required value={chosenDev} onChange={(e) => setDev(e.target.value)} className={inputClass}>
            <option value="">Escolha…</option>
            {devs.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Pills legend="Tipo de demanda" name="type-pill" options={DEMAND_LABEL} value={demandType} onChange={setType} />
        <Pills legend="Complexidade" name="complexity-pill" options={COMPLEXITY_LABEL} value={complexity} onChange={setComplexity} />
        <details open={!!story || undefined} className="rounded-md border border-line px-3 py-2">
          <summary className="font-medium">Campos opcionais</summary>
          <div className="mt-3 grid gap-3 pb-1 sm:grid-cols-2">
            <Field label="Código externo">
              <input name="externalKey" maxLength={60} defaultValue={story?.externalKey ?? ""} className={inputClass} />
            </Field>
            <Field label="Link externo" error={error?.fields.externalUrl}>
              <input name="externalUrl" type="url" defaultValue={story?.externalUrl ?? ""} className={inputClass} />
            </Field>
            <Field label="Link do PR" error={error?.fields.prUrl}>
              <input name="prUrl" type="url" defaultValue={story?.prUrl ?? ""} className={inputClass} />
            </Field>
            <Field label="Skill usada" hint="Só o nome, nunca o prompt">
              <input name="skillUsed" list="skills" maxLength={80} defaultValue={story?.skillUsed ?? ""} className={inputClass} />
              <datalist id="skills">
                {skills.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            <Check label="Tem evidência de teste" checked={evidence} onChange={setEvidence} />
            <Check label="Plano revisado pelo tech lead" checked={plan} onChange={setPlan} />
          </div>
        </details>
        <ErrorNote>{error?.message ?? membersError}</ErrorNote>
        <div className="flex flex-wrap justify-end gap-2">
          {story ? (
            <Button type="submit" look="primary" disabled={busy || !data}>
              Salvar
            </Button>
          ) : (
            <>
              {/* Primeiro no DOM: é o acionado pelo Enter. */}
              {canStart && (
                <Button type="submit" value="start" look="primary" disabled={busy || !data} className="order-2">
                  Criar e iniciar em dev
                </Button>
              )}
              <Button type="submit" value="backlog" disabled={busy || !data}>
                Criar no backlog
              </Button>
            </>
          )}
        </div>
      </form>
    </Dialog>
  );
}
