import { relative, resolve } from "node:path"
import { rolldown } from "rolldown"
import { expect, test } from "vitest"

const packageRoot = resolve(import.meta.dirname, "..")

// Tree shaking is off so every reachable module counts.
test("the client bundles for a browser with only its schemas and Zod", async () => {
  await using bundle = await rolldown({
    input: "@apps/api/client",
    cwd: packageRoot,
    platform: "browser",
    treeshake: false,
    onLog: (level, log, handle) => handle(log.code === "UNRESOLVED_IMPORT" ? "error" : level, log),
  })
  const { output } = await bundle.generate({ format: "esm" })
  const ids = output
    .flatMap((file) => (file.type === "chunk" ? file.moduleIds : []))
    .filter((id) => id !== "\0rolldown/runtime.js")
    .map((id) => id.replaceAll("\\", "/"))
  const own = ids.filter((id) => !id.includes("/node_modules/"))

  expect(own.map((id) => relative(packageRoot, id)).sort()).toEqual([
    "src/client.ts",
    "src/http.ts",
    "src/organization-schemas.ts",
  ])
  expect(ids.filter((id) => !own.includes(id) && !id.includes("/node_modules/zod/"))).toEqual([])
})
