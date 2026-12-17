import { drizzle } from "drizzle-orm/pg-proxy";
import { createAuth } from "./index";

// Only for `auth:generate`, which reads the tables from this config and never queries.
export const auth = createAuth({
  db: drizzle(async () => ({ rows: [] })),
  baseURL: "http://localhost",
  secret: "generate-only-secret-not-used-for-anything",
  google: { clientId: "generate", clientSecret: "generate" },
});
