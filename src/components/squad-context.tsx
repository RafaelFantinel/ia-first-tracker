"use client";
import { createContext, use, type ReactNode } from "react";
import type { Role } from "@/domain/constants";

interface Value {
  squad: { id: string; name: string; role: Role };
  user: { id: string; name: string };
  /** A pessoa já tem uma squad de demonstração própria. */
  hasDemo: boolean;
}
const Ctx = createContext<Value | null>(null);

export const SquadProvider = ({ value, children }: { value: Value; children: ReactNode }) => (
  <Ctx value={value}>{children}</Ctx>
);
export function useSquad() {
  const v = use(Ctx);
  if (!v) throw new Error("useSquad fora de SquadProvider");
  return v;
}
