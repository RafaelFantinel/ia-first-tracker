"use client";
import { useState } from "react";
import { api } from "./api";
import { Button, ErrorNote, Field, inputClass } from "./ui";

export function NewSquad() {
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const { id } = await api<{ id: string }>("/api/squads", { body: Object.fromEntries(new FormData(e.currentTarget)) });
          location.href = `/squads/${id}/settings`;
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <Field label="Nome da squad">
        <input name="name" required maxLength={80} className={inputClass} />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" look="primary">
        Criar squad
      </Button>
    </form>
  );
}
