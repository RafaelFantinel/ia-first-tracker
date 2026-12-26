import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-sm p-6 pt-24">
      <h1 className="mb-1 text-xl font-semibold">Fluxo IA-first</h1>
      <p className="mb-6 text-muted">Medição do fluxo da squad, da demanda à aprovação.</p>
      <LoginForm />
    </main>
  );
}
