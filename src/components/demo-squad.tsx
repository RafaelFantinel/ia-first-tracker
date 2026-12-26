"use client";
import { useState } from "react";
import { api } from "./api";
import { Button, ErrorNote } from "./ui";

export function DemoSquad({ exists }: { exists: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    try {
      location.href = await action();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-muted">
        Uma squad separada, com pessoas, períodos e histórias fictícias, para conhecer o sistema sem misturar com dados
        reais.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          onClick={() => {
            if (exists && !confirm("Restaurar a demonstração? O que você mudou nela será perdido.")) return;
            run(async () => `/squads/${(await api<{ id: string }>("/api/squads/demo", { method: "POST" })).id}/dashboard`);
          }}
        >
          {busy ? "Aguarde…" : exists ? "Restaurar demonstração" : "Criar squad de demonstração"}
        </Button>
        {exists && (
          <Button
            look="danger"
            disabled={busy}
            onClick={() => {
              if (!confirm("Remover a squad de demonstração? Suas outras squads não são afetadas.")) return;
              run(async () => {
                await api("/api/squads/demo", { method: "DELETE" });
                return "/";
              });
            }}
          >
            Remover demonstração
          </Button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
