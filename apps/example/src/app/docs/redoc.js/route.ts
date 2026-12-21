import { readFile } from "node:fs/promises"
import { join } from "node:path"

// Read at build time, so the server doesn't need node_modules.
export const dynamic = "force-static"

export async function GET() {
  const bundle = join(process.cwd(), "node_modules/redoc/bundles/redoc.standalone.js")
  return new Response(await readFile(bundle, "utf8"), {
    headers: { "Content-Type": "text/javascript; charset=utf-8" },
  })
}
