import { existsSync } from "node:fs";
import { postgresUrl, read } from "@apps/env";
import { defineConfig } from "drizzle-kit";
import { verifiedUrl } from "./index";

// Locally the database is in the app's .env.local; when deployed, the host sets it.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  dbCredentials: {
    url: verifiedUrl(read("DATABASE_URL_UNPOOLED", process.env.DATABASE_URL_UNPOOLED, postgresUrl)),
  },
});
