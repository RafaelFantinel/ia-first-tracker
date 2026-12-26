"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_LABEL } from "@/domain/constants";
import { AccountDialog } from "./account-dialog";
import { api } from "./api";
import { useSquad } from "./squad-context";

export function SquadHeader({ squads }: { squads: { id: string; name: string }[] }) {
  const { squad, user } = useSquad();
  const [account, setAccount] = useState(false);
  const path = usePathname();
  const router = useRouter();
  const base = `/squads/${squad.id}`;
  const links = [
    [base, "Quadro"],
    [`${base}/dashboard`, "Dashboard"],
    [`${base}/settings`, "Squad"],
  ] as const;

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-card px-4 py-2.5 md:px-6">
      {squads.length > 1 ? (
        <select
          aria-label="Squad"
          value={squad.id}
          onChange={(e) => router.push(`/squads/${e.target.value}`)}
          className="rounded-md border border-line bg-card px-2 py-1 font-semibold"
        >
          {squads.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      ) : (
        <span className="font-semibold">{squad.name}</span>
      )}
      <nav className="flex gap-1">
        {links.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className="rounded-md px-2.5 py-1 text-muted hover:text-ink aria-[current]:bg-sunken aria-[current]:font-medium aria-[current]:text-ink"
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3 text-muted">
        <span>
          {user.name} · {ROLE_LABEL[squad.role]}
        </span>
        <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setAccount(true)}>
          Trocar senha
        </button>
        <button
          type="button"
          className="underline underline-offset-2 hover:text-ink"
          onClick={async () => {
            await api("/api/auth/logout", { method: "POST" });
            location.href = "/login";
          }}
        >
          Sair
        </button>
      </div>
      {account && <AccountDialog onClose={() => setAccount(false)} />}
    </header>
  );
}
