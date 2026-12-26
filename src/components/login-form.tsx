"use client";
import { useState } from "react";
import { api } from "./api";
import { Button, ErrorNote, Field, inputClass } from "./ui";

export function LoginForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("/api/auth/login", { body: Object.fromEntries(new FormData(e.currentTarget)) });
          location.href = "/";
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <Field label="E-mail">
        <input name="email" type="email" required autoFocus autoComplete="username" className={inputClass} />
      </Field>
      <Field label="Senha">
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" look="primary" disabled={busy} className="w-full">
        Entrar
      </Button>
    </form>
  );
}
