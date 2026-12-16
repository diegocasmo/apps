import "server-only";
import { createDb } from "@apps/db";
import { env } from "./env";

let db: ReturnType<typeof createDb> | undefined;

export function getDb() {
  db ??= createDb(env.databaseUrl());
  return db;
}
