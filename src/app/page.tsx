import { redirect } from "next/navigation";
import { DemoSquad } from "@/components/demo-squad";
import { NewSquad } from "@/components/new-squad";
import { pageSession } from "@/server/page-session";

export default async function Home() {
  const { squads } = await pageSession();
  if (squads[0]) redirect(`/squads/${squads[0].id}`);
  return (
    <main className="mx-auto max-w-sm p-6 pt-24">
      <h1 className="mb-1 text-xl font-semibold">Crie sua squad</h1>
      <p className="mb-4 text-muted">Você será o tech lead e poderá adicionar as outras pessoas.</p>
      <NewSquad />
      <div className="mt-8 border-t border-line pt-4">
        <DemoSquad exists={false} />
      </div>
    </main>
  );
}
