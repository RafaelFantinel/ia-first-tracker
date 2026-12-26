import "./env";
import { eq } from "drizzle-orm";
import { closeDb, db } from "../src/db";
import { squads } from "../src/db/schema";
import { DEMO_PASSWORD, DEMO_SQUAD_ID, DEMO_USERS, seedDemo } from "../src/server/seed";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("Seed de demonstração bloqueado em produção: ele cria usuários com senha pública.");
  process.exit(1);
}
const keep =
  process.argv.includes("--if-missing") &&
  (await db().select({ id: squads.id }).from(squads).where(eq(squads.id, DEMO_SQUAD_ID))).length > 0;
if (keep) console.log("Demonstração já existe; mantida como está.");
else console.log(`Demonstração restaurada: ${(await seedDemo()).stories} histórias fictícias.`);
await closeDb();
for (const u of DEMO_USERS) console.log(`  ${u.email}  /  ${DEMO_PASSWORD}  (${u.role})`);
