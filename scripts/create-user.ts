import "./env";
import { closeDb, db } from "../src/db";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/server/password";

// A senha vem do ambiente para não ficar no histórico do shell nem na lista de processos.
const [name, email] = process.argv.slice(2);
const password = process.env.USER_PASSWORD ?? "";
if (!name || !email?.includes("@") || password.length < 8 || Buffer.byteLength(password) > 72) {
  console.error('Uso: USER_PASSWORD=<8 a 72 caracteres> npm run user:create -- "Nome" email@empresa.com');
  process.exit(1);
}
const created = await db()
  .insert(users)
  .values({ name, email: email.trim().toLowerCase(), passwordHash: await hashPassword(password) })
  .onConflictDoNothing()
  .returning({ id: users.id });
await closeDb();
if (!created.length) {
  console.error("Já existe usuário com esse e-mail.");
  process.exit(1);
}
console.log("Usuário criado. Entre no sistema e crie a squad: você será o tech lead dela.");
