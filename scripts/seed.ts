import "./env";
import { closeDb } from "../src/db";
import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from "../src/server/seed";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("Seed de demonstração bloqueado em produção: ele cria usuários com senha pública.");
  process.exit(1);
}
const { stories } = await seedDemo();
await closeDb();
console.log(`Demonstração restaurada: ${stories} histórias fictícias.`);
for (const u of DEMO_USERS) console.log(`  ${u.email}  /  ${DEMO_PASSWORD}  (${u.role})`);
