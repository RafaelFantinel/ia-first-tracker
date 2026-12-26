"use client";
import { useState } from "react";
import { LEVEL_LABEL, PERIOD_LABEL, ROLE_LABEL } from "@/domain/constants";
import type { Member, Period } from "@/server/squads";
import { api, RequestError, useApi } from "./api";
import { day } from "./format";
import { DemoSquad } from "./demo-squad";
import { NewSquad } from "./new-squad";
import { useSquad } from "./squad-context";
import { Button, ErrorNote, Field, inputClass, Panel } from "./ui";

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([v, l]) => (
    <option key={v} value={v}>
      {l}
    </option>
  ));

function useSubmit(url: string, after: () => void) {
  const [error, setError] = useState<RequestError>();
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await api(url, { body: Object.fromEntries(new FormData(form)) });
      form.reset();
      setError(undefined);
      after();
    } catch (err) {
      setError(err as RequestError);
    }
  };
  return { error, onSubmit };
}

export function Settings() {
  const { squad, hasDemo } = useSquad();
  const lead = squad.role === "tech_lead";
  const base = `/api/squads/${squad.id}`;
  const people = useApi<{ members: Member[] }>(`${base}/members`);
  const periods = useApi<{ periods: Period[] }>(`${base}/periods`);
  const addPerson = useSubmit(`${base}/members`, people.reload);
  const addPeriod = useSubmit(`${base}/periods`, periods.reload);
  const [removeError, setRemoveError] = useState("");

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-4 md:grid-cols-2">
      <Panel title="Pessoas">
        <ErrorNote>{people.error}</ErrorNote>
        <ul className="divide-y divide-line">
          {people.data?.members.map((m) => (
            <li key={m.userId} className="py-2">
              {m.name}
              <span className="block text-xs text-muted">
                {ROLE_LABEL[m.role]}
                {m.developerLevel && `, ${LEVEL_LABEL[m.developerLevel].toLowerCase()}`} · {m.email}
              </span>
            </li>
          ))}
        </ul>
        {lead && (
          <form onSubmit={addPerson.onSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
            <h3 className="font-medium">Adicionar pessoa</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome" error={addPerson.error?.fields.name}>
                <input name="name" required maxLength={80} className={inputClass} />
              </Field>
              <Field label="E-mail" error={addPerson.error?.fields.email}>
                <input name="email" type="email" required className={inputClass} />
              </Field>
              <Field label="Papel">
                <select name="role" defaultValue="dev" className={inputClass}>
                  {options(ROLE_LABEL)}
                </select>
              </Field>
              <Field label="Nível">
                <select name="developerLevel" className={inputClass}>
                  <option value="">Não se aplica</option>
                  {options(LEVEL_LABEL)}
                </select>
              </Field>
            </div>
            <Field
              label="Senha inicial"
              hint="Mínimo de 8 caracteres. Deixe vazia se a pessoa já tem acesso ao sistema."
              error={addPerson.error?.fields.password}
            >
              <input name="password" type="password" autoComplete="new-password" className={inputClass} />
            </Field>
            <ErrorNote>{addPerson.error?.message}</ErrorNote>
            <Button type="submit" look="primary">
              Adicionar
            </Button>
          </form>
        )}
      </Panel>
      <div className="space-y-4">
        <Panel title="Períodos de medição" note="O dashboard compara a linha de base com o piloto.">
          <ErrorNote>{periods.error || removeError}</ErrorNote>
          {periods.data?.periods.length === 0 && <p className="text-muted">Nenhum período cadastrado.</p>}
          <ul className="divide-y divide-line">
            {periods.data?.periods.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {p.name}
                  <span className="block text-xs text-muted">
                    {PERIOD_LABEL[p.kind]} · {day(p.startsOn)} a {day(p.endsOn)}
                  </span>
                </span>
                {lead && (
                  <Button
                    look="danger"
                    className="px-2 py-1 text-xs"
                    onClick={async () => {
                      if (!confirm(`Remover o período "${p.name}"? As histórias não são afetadas.`)) return;
                      try {
                        await api(`${base}/periods/${p.id}`, { method: "DELETE" });
                        setRemoveError("");
                      } catch (e) {
                        setRemoveError((e as Error).message);
                      }
                      periods.reload();
                    }}
                  >
                    Remover
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {lead && (
            <form onSubmit={addPeriod.onSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
              <h3 className="font-medium">Adicionar período</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome">
                  <input name="name" required maxLength={80} className={inputClass} />
                </Field>
                <Field label="Tipo">
                  <select name="kind" className={inputClass}>
                    {options(PERIOD_LABEL)}
                  </select>
                </Field>
                <Field label="Início">
                  <input name="startsOn" type="date" required className={inputClass} />
                </Field>
                <Field label="Fim (inclusivo)" error={addPeriod.error?.fields.endsOn}>
                  <input name="endsOn" type="date" required className={inputClass} />
                </Field>
              </div>
              <ErrorNote>{addPeriod.error?.message}</ErrorNote>
              <Button type="submit" look="primary">
                Adicionar
              </Button>
            </form>
          )}
        </Panel>
        <Panel title="Outra squad" note="Quem cria vira o tech lead da nova squad.">
          <NewSquad />
        </Panel>
        <Panel title="Demonstração">
          <DemoSquad exists={hasDemo} />
        </Panel>
      </div>
    </div>
  );
}
