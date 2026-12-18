import { resolve } from "node:path"
import { rolldown } from "rolldown"
import { expect, test } from "vitest"

// #33's browser client imports the contract, so bundling it for a browser must pull in no
// server or database code. Tree shaking is off so every reachable module counts.
test("the contract entry bundles for a browser without server or database code", async () => {
  await using bundle = await rolldown({
    input: "@apps/api",
    cwd: resolve(import.meta.dirname, ".."),
    platform: "browser",
    treeshake: false,
    onLog: (level, log, handle) => handle(log.code === "UNRESOLVED_IMPORT" ? "error" : level, log),
  })
  const { output } = await bundle.generate({ format: "esm" })
  const ids = output
    .flatMap((file) => (file.type === "chunk" ? file.moduleIds : []))
    .map((id) => id.replaceAll("\\", "/"))
  const server =
    /\/(packages\/(auth|db)|node_modules\/(drizzle-orm|@better-auth|better-auth|pg|postgres))\//

  expect(ids.some((id) => id.includes("/node_modules/@hono/zod-openapi/"))).toBe(true)
  expect(ids.filter((id) => server.test(id))).toEqual([])
})
