import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

const root = join(import.meta.dirname, "..")
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"))
// pnpm's own list, so a folder added to pnpm-workspace.yaml is checked too.
const workspace: string[] = JSON.parse(
  execFileSync("pnpm", ["ls", "-r", "--depth", "-1", "--json"], { cwd: root, encoding: "utf8" }),
).map((entry: { path: string }) => relative(root, entry.path).replaceAll("\\", "/"))

const problems: string[] = []

// Next.js owns each app's tsconfig.json, so only shared packages extend the base.
for (const dir of workspace.filter((dir) => dir !== "" && !dir.startsWith("apps/"))) {
  const path = `${dir}/tsconfig.json`
  if (!existsSync(join(root, path))) {
    problems.push(`${path} is missing`)
    continue
  }
  let config
  try {
    config = readJson(path)
  } catch {
    problems.push(`${path} must be plain JSON, without comments, so this check can read it`)
    continue
  }
  if (config.extends !== "../../tsconfig.base.json") {
    problems.push(`${path} must extend ../../tsconfig.base.json`)
  }
}

// One version per dependency across apps: the catalog holds it, or the workspace provides it.
for (const dir of workspace) {
  const path = dir === "" ? "package.json" : `${dir}/package.json`
  const manifest = readJson(path)
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const [dependency, version] of Object.entries<string>(manifest[field] ?? {})) {
      if (!/^(catalog|workspace):/.test(version)) {
        problems.push(`${path}: ${field}.${dependency} is ${version}; use catalog: or workspace:`)
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"))
  process.exit(1)
}
