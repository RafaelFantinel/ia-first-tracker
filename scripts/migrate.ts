import "./env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, db } from "../src/db";

await migrate(db(), { migrationsFolder: "drizzle" });
await closeDb();
console.log("Migrações aplicadas.");
