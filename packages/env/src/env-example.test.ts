import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import { expect, test } from "vitest"

const apps = fileURLToPath(new URL("../../../apps/", import.meta.url))
const names = readdirSync(apps, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

test("finds the apps", () => {
  expect(names).not.toEqual([])
})

// A setting missing from .env.example is missing from every fresh .env.local, and the build
// and tests can't notice because secrets are read only when used.
test.each(names)("%s lists every setting it reads in .env.example", (app) => {
  const source = readFileSync(`${apps}${app}/src/env.ts`, "utf8")
  // Only `process.env.NAME` can be checked, so any other access fails.
  expect(source.replace(/process\.env\.\w+/g, "")).not.toContain("process.env")
  const read = [...source.matchAll(/process\.env\.(\w+)/g)].map(([, name]) => name)
  const listed = Object.keys(parseEnv(readFileSync(`${apps}${app}/.env.example`, "utf8")))
  expect(read.filter((name) => !listed.includes(name!))).toEqual([])
})

// Without it, a worktree's dev server would read none of the main checkout's settings.
test.each(names)("%s loads local settings through the shared Next config", (app) => {
  expect(readFileSync(`${apps}${app}/next.config.ts`, "utf8")).toBe(
    'export { default } from "@apps/env/next-config"\n',
  )
})
