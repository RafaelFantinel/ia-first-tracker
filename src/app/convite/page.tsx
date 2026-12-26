import type { Metadata } from "next";
import { InviteAccept } from "@/components/invite-accept";

export const metadata: Metadata = { title: "Convite · Fluxo IA-first", robots: { index: false } };

export default function InvitePage() {
  return (
    <main className="mx-auto max-w-sm p-6 pt-24">
      <InviteAccept />
    </main>
  );
}
