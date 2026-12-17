import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { postgresUrl, read } from "@apps/env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./index.ts";

// Each environment reads only its own file, so a missing setting stops the run
// instead of falling back to another file or the shell.
const files = { development: ".env.local", production: ".env.migrate" };
const environment = process.argv[2];
if (environment !== "development" && environment !== "production") {
  throw new Error("Usage: migrate.ts development|production");
}
const file = files[environment];
const settings = parseEnv(readFileSync(file, "utf8"));
const databaseUrl = read("DATABASE_URL_UNPOOLED", settings.DATABASE_URL_UNPOOLED, postgresUrl);
const { hostname, pathname } = new URL(databaseUrl);
if ((hostname === "127.0.0.1") !== (environment === "development")) {
  throw new Error(
    `${file} must point ${environment === "development" ? "at" : "away from"} 127.0.0.1`,
  );
}
console.log(`Migrating ${environment}: ${hostname}${pathname}`);

const { entries } = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
  entries: { tag: string; when: number }[];
};
const db = createDb(databaseUrl);
try {
  // Drizzle applies only migrations newer than the last one applied, so one from a branch
  // that merged later would be skipped while the run still succeeds.
  const { rows } = await db.$client
    .query<{ when: string }>("select created_at as when from drizzle.__drizzle_migrations")
    .catch((error) => (error.code === "42P01" ? { rows: [] } : Promise.reject(error)));
  const applied = new Set(rows.map((row) => Number(row.when)));
  const latest = Math.max(0, ...applied);
  const skipped = entries.filter((entry) => entry.when <= latest && !applied.has(entry.when));
  if (skipped.length > 0) {
    throw new Error(
      `${skipped.map((entry) => entry.tag).join(", ")} is older than the last migration applied here. Regenerate it after the newer ones.`,
    );
  }
  await migrate(db, { migrationsFolder: "drizzle" });
} finally {
  await db.$client.end();
}
