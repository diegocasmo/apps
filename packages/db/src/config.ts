import { postgresUrl, read } from "@apps/env"
import { loadLocalEnv } from "@apps/env/local"
import { defineConfig } from "drizzle-kit"
import { verifiedUrl } from "./index"

// The shell's URL wins, so a deploy migrates the database it names.
loadLocalEnv()

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  dbCredentials: {
    url: verifiedUrl(read("DATABASE_URL_UNPOOLED", process.env.DATABASE_URL_UNPOOLED, postgresUrl)),
  },
})
