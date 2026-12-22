import { existsSync } from "node:fs"
import { verifiedUrl } from "@apps/db"
import { postgresUrl, read } from "@apps/env"
import type { Config } from "drizzle-kit"

// Locally the database is in the app's .env.local; when deployed, the host sets it.
if (existsSync(".env.local")) process.loadEnvFile(".env.local")

export default {
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  dbCredentials: {
    url: verifiedUrl(read("DATABASE_URL_UNPOOLED", process.env.DATABASE_URL_UNPOOLED, postgresUrl)),
  },
} satisfies Config
