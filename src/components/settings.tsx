"use client";
import { useState } from "react";
import { PERIOD_LABEL } from "@/domain/constants";
import type { Period } from "@/server/squads";
import { api, RequestError, useApi } from "./api";
import { day } from "./format";
import { DemoSquad } from "./demo-squad";
import { NewSquad } from "./new-squad";
import { People } from "./people";
import { useSquad } from "./squad-context";
import { Button, ErrorNote, Field, inputClass, Options, Panel } from "./ui";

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
  const periods = useApi<{ periods: Period[] }>(`${base}/periods`);
  const addPeriod = useSubmit(`${base}/periods`, periods.reload);
  const [removeError, setRemoveError] = useState("");

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-4 md:grid-cols-2">
      <People />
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
                    <Options labels={PERIOD_LABEL} />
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
