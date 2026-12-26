"use client";
import { useRef } from "react";
import { useSquad } from "./squad-context";
import { StoryView } from "./story-view";
import { Dialog } from "./ui";

export function StoryDialog({ storyId, onClose, onChange }: { storyId: string; onClose: () => void; onChange: () => void }) {
  const { squad } = useSquad();
  const saving = useRef<Promise<boolean>>(undefined);

  /** Salva o campo em edição antes de fechar; se falhar, fica aberto uma vez para o erro ser visto. */
  async function close() {
    (document.activeElement as HTMLElement | null)?.blur();
    const pending = saving.current;
    saving.current = undefined;
    if ((await pending) !== false) onClose();
  }

  return (
    <Dialog
      wide
      title="História"
      onClose={close}
      actions={
        <a href={`/squads/${squad.id}/stories/${storyId}`} className="text-muted underline underline-offset-2">
          Abrir em página inteira
        </a>
      }
    >
      <StoryView storyId={storyId} onChange={onChange} saving={saving} />
    </Dialog>
  );
}
