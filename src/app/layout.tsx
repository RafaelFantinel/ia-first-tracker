import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Fluxo IA-first", description: "Medição de fluxo da squad" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh text-sm antialiased">{children}</body>
    </html>
  );
}
