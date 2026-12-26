"use client";
import { useState } from "react";
import { COMPLEXITY_LABEL, DEMAND_LABEL, LEVEL_LABEL, type Complexity, type DemandType, type Level } from "@/domain/constants";
import type { Member } from "@/server/squads";
import { useApi } from "./api";
import { useSquad } from "./squad-context";
import { Check, inputClass } from "./ui";

export interface StoryValues {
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
export type Save = (patch: Partial<StoryValues>) => Promise<boolean>;

/** Texto que salva ao sair do campo ou com Enter; Esc desfaz. Se o servidor recusar, o texto digitado fica. */
export function EditableText({
  label, value, onSave, error, required, className = inputClass, ...input
}: {
  label: string;
  value: string | null;
  onSave: (v: string | null) => Promise<boolean>;
  error?: string;
  required?: boolean;
  className?: string;
  maxLength?: number;
  type?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string>();
  const changed = draft !== undefined && draft.trim() !== (value ?? "");
  return (
    <>
      <input
        {...input}
        aria-label={label}
        aria-invalid={!!error}
        value={draft ?? value ?? ""}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape" && changed) {
            // Sem isto o Esc fecharia o popup em vez de só desfazer.
            e.preventDefault();
            setDraft(undefined);
          }
        }}
        onBlur={async () => {
          const next = draft?.trim();
          if (!changed || (required && !next)) return setDraft(undefined);
          if (await onSave(next || null)) setDraft((d) => (d === draft ? undefined : d));
        }}
        className={className}
      />
      {error && draft !== undefined && <span className="mt-1 block text-xs font-normal text-bad">{error}</span>}
    </>
  );
}

export function StoryFields({
  story, errors, save,
}: {
  story: StoryValues & { developerName: string; developerLevel: Level | null };
  errors: Record<string, string>;
  save: Save;
}) {
  const { squad } = useSquad();
  const { data } = useApi<{ members: Member[] }>(`/api/squads/${squad.id}/members`);
  const members = data?.members.filter((m) => m.role !== "qa") ?? [];
  // Quem saiu da squad continua como dev das histórias que fez.
  const devs = members.some((m) => m.userId === story.developerId)
    ? members
    : [{ userId: story.developerId, name: story.developerName }, ...members];

  const text = (key: "externalKey" | "externalUrl" | "prUrl" | "skillUsed", label: string, extra: { type?: string; maxLength: number; placeholder?: string }) => (
    <Row label={label} link={extra.type === "url" ? story[key] : null}>
      <EditableText label={label} value={story[key]} error={errors[key]} onSave={(v) => save({ [key]: v })} {...extra} />
    </Row>
  );
  const choice = <K extends "developerId" | "demandType" | "complexity">(key: K, label: string, options: [string, string][]) => (
    <Row label={label}>
      <select
        aria-label={label}
        value={story[key]}
        onChange={(e) => save({ [key]: e.target.value } as Partial<StoryValues>)}
        className={inputClass}
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {errors[key] && <span className="mt-1 block text-xs text-bad">{errors[key]}</span>}
    </Row>
  );

  return (
    <div className="space-y-2">
      {choice("developerId", "Dev", devs.map((m) => [m.userId, m.name]))}
      {story.developerLevel && (
        <Row label="Nível na época">
          <span className="px-2.5">{LEVEL_LABEL[story.developerLevel]}</span>
        </Row>
      )}
      {choice("demandType", "Tipo", Object.entries(DEMAND_LABEL))}
      {choice("complexity", "Complexidade", Object.entries(COMPLEXITY_LABEL))}
      {text("skillUsed", "Skill", { maxLength: 80, placeholder: "Só o nome, nunca o prompt" })}
      {text("externalKey", "Código externo", { maxLength: 60 })}
      {text("externalUrl", "Link externo", { type: "url", maxLength: 500, placeholder: "https://" })}
      {text("prUrl", "Link do PR", { type: "url", maxLength: 500, placeholder: "https://" })}
      <div className="space-y-2 pt-1">
        <Check label="Tem evidência de teste" checked={story.hasTestEvidence} onChange={(v) => save({ hasTestEvidence: v })} />
        <Check
          label="Plano revisado pelo tech lead"
          checked={story.planReviewedByLead}
          disabled={squad.role !== "tech_lead"}
          onChange={(v) => save({ planReviewedByLead: v })}
        />
        {(errors.hasTestEvidence || errors.planReviewedByLead) && (
          <p className="text-xs text-bad">{errors.hasTestEvidence ?? errors.planReviewedByLead}</p>
        )}
      </div>
    </div>
  );
}

const Row = ({ label, link, children }: { label: string; link?: string | null; children: React.ReactNode }) => (
  <div className="grid grid-cols-[7.5rem_1fr] items-center gap-2">
    <span className="text-muted">
      {label}
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="ml-1.5 text-accent underline">
          abrir
        </a>
      )}
    </span>
    <div className="min-w-0">{children}</div>
  </div>
);
