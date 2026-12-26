"use client";
import { useCallback, useEffect, useState } from "react";

/** Datas chegam como texto no JSON. */
export type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;

export class RequestError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string>,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new RequestError("Sem conexão com o servidor. Tente de novo.", {});
  }
  if (res.ok) return res.json();
  if (res.status === 401 && !["/login", "/convite"].includes(location.pathname)) location.href = "/login";
  const error = (await res.json().catch(() => null))?.error;
  const details: { path: string; message: string }[] = Array.isArray(error?.details) ? error.details : [];
  throw new RequestError(error?.message ?? "Erro inesperado.", Object.fromEntries(details.map((d) => [d.path, d.message])));
}

export function useApi<T>(url: string) {
  const [state, setState] = useState<{ data?: Json<T>; error?: string; loading: boolean }>({ loading: true });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    api<Json<T>>(url, { signal: abort.signal })
      .then((data) => setState({ data, loading: false }))
      .catch((e: Error) => {
        if (!abort.signal.aborted) setState((s) => ({ ...s, error: e.message, loading: false }));
      });
    return () => abort.abort();
  }, [url, version]);

  // Outra pessoa pode ter movido algo enquanto a aba estava em segundo plano.
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);

  return { ...state, reload };
}
