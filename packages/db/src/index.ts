import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export const testDatabaseName = /^test_\d{13}_[0-9a-f]{8}$/;

export function verifiedUrl(databaseUrl: string) {
  // new URL would throw an error that carries the value, password included.
  const url = URL.parse(databaseUrl);
  if (!url) throw new Error("Invalid database URL");
  // Under Vitest only a database made by test-database.ts is allowed: any other could be live.
  // Query parameters such as host= would let pg connect elsewhere.
  const local = url.host === "127.0.0.1:5433" && !url.search;
  if (process.env.VITEST && !(local && testDatabaseName.test(url.pathname.slice(1))))
    throw new Error("Tests may only use a local test database");
  // Vercel's URL says sslmode=require, which pg 9 will downgrade to skip certificate checks.
  // The local server from db:start has no TLS and listens only on this machine.
  if (url.hostname !== "127.0.0.1") url.searchParams.set("sslmode", "verify-full");
  return url.href;
}

export function createDb(databaseUrl: string) {
  // pg ignores channel_binding in the URL and only honors this option.
  const pool = new Pool({ connectionString: verifiedUrl(databaseUrl), enableChannelBinding: true });
  // A dropped idle connection emits "error", and Node exits on an unhandled one.
  pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  return drizzle({ client: pool });
}
