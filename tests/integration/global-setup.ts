import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { testUrl } from "./test-url";

export default async function setup() {
  const url = new URL(testUrl());
  const name = url.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";

  const root = new Client({ connectionString: admin.href });
  await root.connect();
  await root.query(`drop database if exists "${name}" with (force)`);
  await root.query(`create database "${name}"`);
  await root.end();

  const client = new Client({ connectionString: url.href });
  await client.connect();
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  await client.end();
}
