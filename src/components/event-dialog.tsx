"use client";
import { useState } from "react";
import {
  EVENT_ACTION, EVENT_LABEL, EVENT_TYPES, REASON_LABEL, SEVERITY_LABEL,
  type EventType, type ReturnReason, type Role, type Severity,
} from "@/domain/constants";
import { roleCanRecord } from "@/domain/transitions";
import { api, RequestError } from "./api";
import { Button, Dialog, ErrorNote, Field, inputClass, Pills, SENSITIVE } from "./ui";

/** Eventos que pedem dados (devolução, defeito) ou horário retroativo. */
export function EventDialog({
  storyId, storyTitle, type: fixed, role, onClose, onDone,
}: {
  storyId: string;
  storyTitle: string;
  /** Ausente: evento retroativo, com tipo e horário escolhidos. */
  type?: EventType;
  role: Role;
  onClose: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState<EventType | "">(fixed ?? "");
  const [reason, setReason] = useState<ReturnReason>();
  const [severity, setSeverity] = useState<Severity>();
  const [error, setError] = useState<RequestError>();
  const [busy, setBusy] = useState(false);

  return (
    <Dialog title={fixed ? EVENT_ACTION[fixed] : "Registrar evento retroativo"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          setBusy(true);
          try {
            await api(`/api/stories/${storyId}/events`, {
              body: {
                type,
                reason: type === "qa_returned" ? reason : undefined,
                severity: type === "defect_escaped" ? severity : undefined,
                comment: form.comment,
                description: form.description,
                externalUrl: form.externalUrl,
                occurredAt: form.occurredAt ? new Date(form.occurredAt).toISOString() : undefined,
              },
            });
            onDone();
          } catch (err) {
            setError(err as RequestError);
            setBusy(false);
          }
        }}
      >
        <p className="text-muted">{storyTitle}</p>
        {!fixed && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Evento">
              <select required value={type} onChange={(e) => setType(e.target.value as EventType)} className={inputClass}>
                <option value="">Escolha…</option>
                {EVENT_TYPES.filter((t) => roleCanRecord(role, t)).map((t) => (
                  <option key={t} value={t}>
                    {EVENT_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quando aconteceu" hint="No seu fuso horário">
              <input type="datetime-local" name="occurredAt" required className={inputClass} />
            </Field>
          </div>
        )}
        {type === "qa_returned" && (
          <>
            <Pills legend="Motivo principal" name="reason" options={REASON_LABEL} value={reason} onChange={setReason} />
            <Field label="Comentário (opcional)" hint={SENSITIVE}>
              <textarea name="comment" rows={2} maxLength={500} className={inputClass} />
            </Field>
          </>
        )}
        {type === "defect_escaped" && (
          <>
            <Pills legend="Severidade" name="severity" options={SEVERITY_LABEL} value={severity} onChange={setSeverity} />
            <Field label="Descrição curta" hint={SENSITIVE} error={error?.fields.description}>
              <input name="description" required maxLength={300} className={inputClass} />
            </Field>
            <Field label="Link (opcional)" error={error?.fields.externalUrl}>
              <input name="externalUrl" type="url" className={inputClass} />
            </Field>
          </>
        )}
        {type === "cancelled" && (
          <Field label="Por que foi cancelada (opcional)" hint={SENSITIVE}>
            <textarea name="comment" rows={2} maxLength={500} className={inputClass} />
          </Field>
        )}
        <ErrorNote>{error?.message}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Voltar</Button>
          <Button type="submit" look="primary" disabled={busy}>
            {fixed ? EVENT_ACTION[fixed] : "Registrar"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
