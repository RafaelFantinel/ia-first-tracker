import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const holder = globalThis as unknown as { __pool?: Pool; __db?: Db };

/** Conexão preguiçosa: o build do Next não precisa de banco. */
export function db(): Db {
  if (!holder.__db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não definida (veja .env.example)");
    holder.__pool = new Pool({ connectionString: url, max: 10 });
    holder.__db = drizzle(holder.__pool, { schema });
  }
  return holder.__db;
}

export async function closeDb() {
  await holder.__pool?.end();
  holder.__pool = undefined;
  holder.__db = undefined;
}
