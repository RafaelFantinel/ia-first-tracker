import { afterAll } from "vitest";
import { closeDb } from "@/db";
import { testUrl } from "./test-url";

process.env.DATABASE_URL = testUrl();
process.env.APP_TIMEZONE = "America/Sao_Paulo";
afterAll(closeDb);
