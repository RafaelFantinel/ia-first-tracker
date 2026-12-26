import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = { title: "Fluxo IA-first", description: "Medição de fluxo da squad" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Página gerada no build não teria o nonce da CSP, e o navegador bloquearia os scripts.
  await connection();
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh text-sm antialiased">{children}</body>
    </html>
  );
}
