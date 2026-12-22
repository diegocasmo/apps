import { globSync, readFileSync } from "node:fs"
import { dirname } from "node:path"

for (const app of globSync("apps/*/package.json").map((path) => dirname(path))) {
  // Next's own list from the build, so pages and route groups count too.
  const routes: Record<string, string> = JSON.parse(
    readFileSync(`${app}/.next/app-path-routes-manifest.json`, "utf8"),
  )
  for (const [file, url] of Object.entries(routes)) {
    if (!/^\/api\/(v\d|\[)/.test(url) || /^\/api\/v\d+\/\[\.\.\.path\]\/route$/.test(file)) continue
    console.error(
      `${app} serves ${url} from app${file}. Delete that file and add the operation to the createApi app in ${app}/src/api.ts, which checks the caller. Only api/{version}/[...path]/route.ts may answer there.`,
    )
    process.exitCode = 1
  }
}
