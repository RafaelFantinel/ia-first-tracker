import { existsSync } from "node:fs";

export function testUrl() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.TEST_DATABASE_URL ?? "postgres://tracker:tracker@localhost:5432/tracker_test";
  // O banco é apagado a cada execução: só aceita um nome que diga isso.
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL precisa apontar para um banco *_test");
  return url;
}
