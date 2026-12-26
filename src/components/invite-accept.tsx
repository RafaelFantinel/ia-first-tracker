"use client";
import { useCallback, useEffect, useState } from "react";
import { ROLE_LABEL, type Role } from "@/domain/constants";
import { api, RequestError } from "./api";
import { Button, ErrorNote, Field, inputClass } from "./ui";

interface Preview {
  squadName: string;
  name: string;
  role: Role;
  user: { name: string; email: string } | null;
}

export function InviteAccept() {
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<Preview>();
  const [hasAccount, setHasAccount] = useState(false);
  const [error, setError] = useState<RequestError>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const value = location.hash.slice(1);
    setToken(value);
    setError(undefined);
    try {
      setInvite(await api<Preview>("/api/invites/preview", { body: { token: value } }));
    } catch (e) {
      setInvite(undefined);
      setError(e as RequestError);
    }
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e as RequestError);
    }
    setBusy(false);
  };
  const accept = async (account?: Record<string, FormDataEntryValue>) => {
    const { squadId } = await api<{ squadId: string }>("/api/invites/accept", { body: { token, account } });
    // Troca a entrada do histórico: o "voltar" não cai em um convite já usado.
    location.replace(`/squads/${squadId}`);
  };

  if (!invite) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Convite</h1>
        {error ? <ErrorNote>{error.message}</ErrorNote> : <p className="text-muted">Carregando…</p>}
        {error && (
          <a href="/" className="mt-4 inline-block text-accent underline">
            Ir para o início
          </a>
        )}
      </>
    );
  }
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Entrar na squad {invite.squadName}</h1>
      <p className="mb-6 text-muted">
        Convite para {invite.name}, como {ROLE_LABEL[invite.role]}.
      </p>
      {invite.user ? (
        <div className="space-y-4">
          <p>
            Você está usando a conta de <strong>{invite.user.name}</strong> ({invite.user.email}).
          </p>
          <ErrorNote>{error?.message}</ErrorNote>
          <div className="flex flex-wrap gap-2">
            <Button look="primary" disabled={busy} onClick={() => run(() => accept())}>
              Aceitar convite
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("/api/auth/logout", { method: "POST" });
                  await load();
                })
              }
            >
              Usar outra conta
            </Button>
          </div>
        </div>
      ) : (
        <form
          key={String(hasAccount)}
          method="post"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              if (!hasAccount) return accept(data);
              await api("/api/auth/login", { body: data });
              await accept().catch(async (err) => {
                // O login já valeu: mostra a tela de quem está com a conta aberta.
                await load();
                throw err;
              });
            });
          }}
        >
          {!hasAccount && (
            <Field label="Seu nome" error={error?.fields["account.name"]}>
              <input name="name" required maxLength={80} defaultValue={invite.name} autoComplete="name" className={inputClass} />
            </Field>
          )}
          <Field label="E-mail" error={error?.fields["account.email"]}>
            <input name="email" type="email" required autoComplete="username" className={inputClass} />
          </Field>
          <Field
            label={hasAccount ? "Senha" : "Crie uma senha"}
            hint={hasAccount ? undefined : "Mínimo de 8 caracteres. Só você saberá qual é."}
            error={error?.fields["account.password"]}
          >
            <input
              name="password"
              type="password"
              required
              minLength={hasAccount ? undefined : 8}
              autoComplete={hasAccount ? "current-password" : "new-password"}
              className={inputClass}
            />
          </Field>
          <ErrorNote>{error?.message}</ErrorNote>
          <Button type="submit" look="primary" disabled={busy} className="w-full">
            {hasAccount ? "Entrar e aceitar" : "Criar conta e aceitar"}
          </Button>
          <button
            type="button"
            className="text-accent underline underline-offset-2"
            onClick={() => {
              setHasAccount(!hasAccount);
              setError(undefined);
            }}
          >
            {hasAccount ? "Ainda não tenho conta" : "Já tenho conta"}
          </button>
        </form>
      )}
    </>
  );
}
