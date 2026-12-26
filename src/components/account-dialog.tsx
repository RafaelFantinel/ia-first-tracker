"use client";
import { useState } from "react";
import { api, RequestError } from "./api";
import { Button, Dialog, ErrorNote, Field, inputClass } from "./ui";

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const [error, setError] = useState<RequestError>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <Dialog title="Trocar senha" onClose={onClose}>
      {done ? (
        <p role="status">Senha trocada. Os outros aparelhos conectados à sua conta foram desconectados.</p>
      ) : (
        <form
          method="post"
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            setBusy(true);
            try {
              await api("/api/me/password", { body });
              setDone(true);
            } catch (err) {
              setError(err as RequestError);
            }
            setBusy(false);
          }}
        >
          <Field label="Senha atual" error={error?.fields.currentPassword}>
            <input name="currentPassword" type="password" required autoFocus autoComplete="current-password" className={inputClass} />
          </Field>
          <Field label="Nova senha" hint="Mínimo de 8 caracteres." error={error?.fields.newPassword}>
            <input name="newPassword" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </Field>
          <ErrorNote>{error?.message}</ErrorNote>
          <Button type="submit" look="primary" disabled={busy}>
            Trocar senha
          </Button>
        </form>
      )}
    </Dialog>
  );
}
