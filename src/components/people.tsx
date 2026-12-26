"use client";
import { useState } from "react";
import { LEVEL_LABEL, ROLE_LABEL } from "@/domain/constants";
import type { Invite } from "@/server/invites";
import type { Member } from "@/server/squads";
import { api, RequestError, useApi } from "./api";
import { useSquad } from "./squad-context";
import { Button, ErrorNote, Field, inputClass, Options, Panel } from "./ui";

export function People() {
  const { squad, user } = useSquad();
  const lead = squad.role === "tech_lead";
  const base = `/api/squads/${squad.id}`;
  const { data, error, reload } = useApi<{ members: Member[] }>(`${base}/members`);
  const [removeError, setRemoveError] = useState("");

  const remove = async (m: { userId: string; name: string }) => {
    const self = m.userId === user.id;
    if (!confirm(self ? `Sair da squad "${squad.name}"?` : `Remover ${m.name}? O acesso acaba na hora; o histórico fica.`)) return;
    try {
      await api(`${base}/members/${m.userId}`, { method: "DELETE" });
      if (self) location.href = "/";
      setRemoveError("");
    } catch (e) {
      setRemoveError((e as Error).message);
    }
    reload();
  };

  return (
    <Panel title="Pessoas">
      <ErrorNote>{error || removeError}</ErrorNote>
      <ul className="divide-y divide-line">
        {data?.members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              {m.name}
              <span className="block text-xs break-words text-muted">
                {ROLE_LABEL[m.role]}
                {m.developerLevel && `, ${LEVEL_LABEL[m.developerLevel].toLowerCase()}`} · {m.email}
              </span>
            </span>
            {(lead || m.userId === user.id) && (
              <Button look="danger" className="px-2 py-1 text-xs" aria-label={m.userId === user.id ? undefined : `Remover ${m.name}`} onClick={() => remove(m)}>
                {m.userId === user.id ? "Sair da squad" : "Remover"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {lead && <Invites base={base} />}
    </Panel>
  );
}

function Invites({ base }: { base: string }) {
  const { data, error: loadError, reload } = useApi<{ invites: Invite[] }>(`${base}/invites`);
  const [created, setCreated] = useState<{ name: string; link: string }>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<RequestError>();

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      {!!data?.invites.length && (
        <>
          <h3 className="font-medium">Convites pendentes</h3>
          <ul className="divide-y divide-line">
            {data.invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {i.name}
                  <span className="block text-xs text-muted">
                    {ROLE_LABEL[i.role]} · vale até {new Date(i.expiresAt).toLocaleDateString("pt-BR")}
                  </span>
                </span>
                <Button
                  look="danger"
                  className="px-2 py-1 text-xs"
                  aria-label={`Cancelar convite de ${i.name}`}
                  onClick={async () => {
                    try {
                      await api(`${base}/invites/${i.id}`, { method: "DELETE" });
                      setError(undefined);
                    } catch (e) {
                      setError(e as RequestError);
                    }
                    setCreated(undefined);
                    reload();
                  }}
                >
                  Cancelar
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const body = Object.fromEntries(new FormData(form));
          try {
            const { path } = await api<{ path: string }>(`${base}/invites`, { body });
            setCreated({ name: String(body.name), link: location.origin + path });
            setCopied(false);
            setError(undefined);
            form.reset();
            reload();
          } catch (err) {
            setError(err as RequestError);
          }
        }}
      >
        <h3 className="font-medium">Convidar pessoa</h3>
        <p className="text-xs text-muted">
          Gera um link de uso único, válido por 7 dias. A pessoa cria a própria senha, ou entra com a conta que já tem.
        </p>
        <Field label="Nome" error={error?.fields.name}>
          <input name="name" required maxLength={80} className={inputClass} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Papel">
            <select name="role" defaultValue="dev" className={inputClass}>
              <Options labels={ROLE_LABEL} />
            </select>
          </Field>
          <Field label="Nível">
            <select name="developerLevel" className={inputClass}>
              <option value="">Não se aplica</option>
              <Options labels={LEVEL_LABEL} />
            </select>
          </Field>
        </div>
        <ErrorNote>{error?.message ?? loadError}</ErrorNote>
        <Button type="submit" look="primary">
          Gerar convite
        </Button>
      </form>
      {created && (
        <div role="status" className="space-y-2 rounded-md border border-accent p-3">
          <p>
            Envie este link só para <strong>{created.name}</strong>. Ele não será mostrado de novo.
          </p>
          <input readOnly aria-label="Link do convite" value={created.link} onFocus={(e) => e.target.select()} className={inputClass} />
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(created.link);
                setCopied(true);
              } catch {
                // Navegador sem permissão: o campo acima continua selecionável.
              }
            }}
          >
            {copied ? "Copiado" : "Copiar link"}
          </Button>
        </div>
      )}
    </div>
  );
}
