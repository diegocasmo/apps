import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "./env";

let db: ReturnType<typeof drizzle> | undefined;

export function getDb() {
  if (!db) {
    const url = new URL(env.databaseUrl());
    // Vercel's URL says sslmode=require, which pg 9 will downgrade to skip certificate checks.
    url.searchParams.set("sslmode", "verify-full");
    // pg ignores channel_binding in the URL and only honors this option.
    const pool = new Pool({ connectionString: url.href, enableChannelBinding: true });
    // A dropped idle connection emits "error", and Node exits on an unhandled one.
    pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
    db = drizzle({ client: pool });
  }
  return db;
}
