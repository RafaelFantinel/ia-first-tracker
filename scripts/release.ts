import "./env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, db } from "../src/db";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/server/password";

/** Roda antes do build na hospedagem: migrações e primeiro usuário. */
async function release() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    console.log("Deploy de preview: banco não alterado.");
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente: conecte um banco PostgreSQL ao projeto (veja o README).");
  await migrate(db(), { migrationsFolder: "drizzle" });
  console.log("Migrações aplicadas.");

  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name } = process.env;
  if (!email || !password) return;
  if (!email.includes("@") || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new Error("ADMIN_EMAIL inválido ou ADMIN_PASSWORD fora de 8 a 72 caracteres.");
  }
  const created = await db()
    .insert(users)
    .values({ name: name || "Tech lead", email: email.trim().toLowerCase(), passwordHash: await hashPassword(password) })
    .onConflictDoNothing()
    .returning({ id: users.id });
  console.log(created.length ? "Primeiro usuário criado." : "Primeiro usuário já existia; nada alterado.");
}

try {
  await release();
} catch (e) {
  // Erros do Drizzle trazem os parâmetros da consulta na mensagem; a causa traz só o motivo.
  const { cause, message } = e as Error;
  console.error(`Falha na preparação do deploy: ${cause instanceof Error ? cause.message : message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
