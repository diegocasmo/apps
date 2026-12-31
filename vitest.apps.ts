import { randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import { configDefaults, defineConfig } from "vitest/config"

// Run from the app's folder: the build uses the same safe values. Sign-in secrets are
// made up per run, and test-database.ts replaces the database URLs.
const env = {
  ...parseEnv(readFileSync(".env.example", "utf8")),
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
}

const server = {
  environment: "node",
  alias: [
    {
      find: /^server-only$/,
      replacement: fileURLToPath(new URL("test/server-only.ts", import.meta.url)),
    },
  ],
} as const

export default defineConfig({
  test: {
    env,
    projects: [
      {
        extends: true,
        test: {
          name: "client",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: [...configDefaults.exclude, "src/**/*.{server,db,browser}.test.{ts,tsx}"],
          // React Testing Library only cleans up between tests when afterEach is global.
          globals: true,
          setupFiles: [fileURLToPath(new URL("test/no-console-errors.ts", import.meta.url))],
        },
      },
      {
        extends: true,
        test: { ...server, name: "server", include: ["src/**/*.server.test.{ts,tsx}"] },
      },
      {
        extends: true,
        test: {
          ...server,
          name: "db",
          include: ["src/**/*.db.test.{ts,tsx}"],
          setupFiles: ["@apps/db/test-database"],
        },
      },
      {
        extends: true,
        test: {
          ...server,
          name: "browser",
          include: ["src/**/*.browser.test.ts"],
          setupFiles: ["@apps/db/test-database"],
          testTimeout: 30_000,
        },
      },
    ],
  },
})
