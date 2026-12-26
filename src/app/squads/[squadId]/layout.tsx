import { notFound } from "next/navigation";
import { SquadProvider } from "@/components/squad-context";
import { SquadHeader } from "@/components/squad-header";
import { pageSession } from "@/server/page-session";

export default async function SquadLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ squadId: string }>;
}) {
  const [{ user, squads }, { squadId }] = await Promise.all([pageSession(), params]);
  const squad = squads.find((s) => s.id === squadId);
  if (!squad) notFound();
  return (
    <SquadProvider value={{ squad, user, hasDemo: squads.some((s) => s.isDemo && s.role === "tech_lead") }}>
      <SquadHeader squads={squads} />
      <main className="p-4 md:px-6">{children}</main>
    </SquadProvider>
  );
}
