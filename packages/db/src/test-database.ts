import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, DatabaseError } from "pg";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { testDatabaseName } from "./index";

const server = "postgresql://postgres@127.0.0.1:5433";
// Read once here: a test that mocks the clock must not make other runs look old.
const startedAt = Date.now();
const name = `test_${startedAt}_${randomBytes(4).toString("hex")}`;
const url = `${server}/${name}`;
const migrations = resolve("drizzle");
let created = false;

// Overwrite, never read: a URL from the shell or .env.local could be production's.
process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;

async function query(database: string, sql: string, values?: unknown[]) {
  const client = new Client({ connectionString: `${server}/${database}` });
  try {
    await client.connect();
  } catch (error) {
    throw new Error('No test database server. Run "pnpm run db:start" from the repository root.', {
      cause: error,
    });
  }
  try {
    return await client.query(sql, values);
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  if (!existsSync(resolve(migrations, "meta/_journal.json")))
    throw new Error(`No migrations in ${migrations}. Run "pnpm run db:generate" first.`);
  // A killed run leaves its database behind. Skip recent and connected ones: another
  // worktree shares the server and may be using them.
  const { rows } = await query(
    "postgres",
    `select datname from pg_database d where datname ~ $1
     and not exists (select from pg_stat_activity a where a.datname = d.datname)`,
    [testDatabaseName.source],
  );
  for (const { datname } of rows) {
    if (startedAt - Number(datname.split("_")[1]) < 3_600_000) continue;
    await query("postgres", `drop database if exists "${datname}"`).catch((error) => {
      if (!(error instanceof DatabaseError && error.code === "55006")) throw error;
    });
  }
  await query("postgres", `create database "${name}"`);
  created = true;
  const db = drizzle(url);
  await migrate(db, { migrationsFolder: migrations }).finally(() => db.$client.end());
});

beforeEach(async () => {
  const { rows } = await query(name, "select tablename from pg_tables where schemaname = 'public'");
  if (rows.length)
    await query(
      name,
      `truncate ${rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity cascade`,
    );
});

afterAll(async () => {
  if (created) await query("postgres", `drop database "${name}" with (force)`);
});
