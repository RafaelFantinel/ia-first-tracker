"use client";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

const STYLE = {
  primary: "bg-accent text-accent-ink hover:opacity-90",
  plain: "border border-line bg-card hover:border-muted",
  danger: "border border-line bg-card text-bad hover:border-bad",
};

export function Button({
  look = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof STYLE }) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap disabled:opacity-50 ${STYLE[look]} ${className}`}
    />
  );
}

export const inputClass = "w-full rounded-md border border-line bg-card px-2.5 py-1.5";

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-bad">{error}</span>}
    </label>
  );
}

export const Options = ({ labels }: { labels: Record<string, string> }) =>
  Object.entries(labels).map(([v, l]) => (
    <option key={v} value={v}>
      {l}
    </option>
  ));

export function Pills<T extends string>({
  legend, name, options, value, onChange, error,
}: {
  legend: string;
  name: string;
  options: Record<T, string>;
  value: T | undefined;
  onChange: (v: T) => void;
  error?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {(Object.entries(options) as [T, string][]).map(([key, label]) => (
          <label
            key={key}
            className="cursor-pointer rounded-md border border-line bg-card px-2.5 py-1.5 has-checked:border-accent has-checked:bg-accent has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input type="radio" required className="sr-only" name={name} checked={value === key} onChange={() => onChange(key)} />
            {label}
          </label>
        ))}
      </div>
      {error && <p className="mt-1 text-xs text-bad">{error}</p>}
    </fieldset>
  );
}

export function Check({
  label, checked, onChange, disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 has-disabled:cursor-default">
      <input type="checkbox" className="size-4 accent-accent" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Dialog({
  title, onClose, children, wide, actions,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Popup grande, que também fecha ao clicar fora. Não use em formulário com envio: o texto se perderia. */
  wide?: boolean;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        // O React propaga este evento de um diálogo aberto por cima deste.
        if (e.target === e.currentTarget) onClose();
      }}
      onMouseDown={(e) => {
        if (wide && e.target === ref.current) onClose();
      }}
      className={`m-auto rounded-lg border border-line text-ink ${
        wide ? "w-[min(72rem,calc(100vw-1rem))] max-h-[calc(100dvh-1rem)] bg-page" : "w-[min(34rem,calc(100vw-2rem))] bg-card"
      }`}
    >
      <div className={wide ? "p-4 md:p-6" : "p-5"}>
      <div className="mb-4 flex items-center justify-between gap-4">
        {actions ?? <h2 className="text-base font-semibold">{title}</h2>}
        <button type="button" aria-label="Fechar" onClick={onClose} className="px-2 text-lg leading-none text-muted">
          ×
        </button>
      </div>
      {children}
      </div>
    </dialog>
  );
}

export const ErrorNote = ({ children }: { children: ReactNode }) =>
  children ? (
    <p role="alert" className="rounded-md border border-bad px-3 py-2 text-bad">
      {children}
    </p>
  ) : null;

export const Tag = ({ children, warn, title }: { children: ReactNode; warn?: boolean; title?: string }) => (
  <span title={title} className={`inline-block rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${warn ? "bg-warn-bg text-warn-ink" : "bg-sunken text-muted"}`}>
    {children}
  </span>
);

export const Panel = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="min-w-0 rounded-lg border border-line bg-card p-4">
    <h2 className="font-semibold">{title}</h2>
    {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

export const SENSITIVE = "Não cole dado sensível: nada de código, prompt, log, dado de cliente ou segredo.";
