import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { parseEnv } from "node:util"

function git(dir: string) {
  try {
    const args = ["--git-dir", "--git-common-dir", "--show-prefix"]
    return execFileSync("git", ["rev-parse", "--path-format=absolute", ...args], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).split("\n")
  } catch {
    return []
  }
}

// Run from an app's folder.
export function loadLocalEnv(dir = process.cwd()) {
  const [own, common, prefix = ""] = git(dir)
  const linked = own !== common
  // Next and Drizzle load other env files before this runs, so they could quietly win over
  // the one real file, or hide it with blanks if copied into a worktree.
  const allowed = linked ? [".env.example"] : [".env.example", ".env.local"]
  const others = readdirSync(dir).filter(
    (name) => name.toLowerCase().startsWith(".env") && !allowed.includes(name),
  )
  if (others.length) {
    throw new Error(
      `Keep settings only in the main checkout's .env.local: move ${others.join(", ")} out of ${dir}`,
    )
  }
  let file = join(dir, ".env.local")
  if (linked) {
    // A --separate-git-dir repository doesn't say where its main checkout is.
    if (basename(common!) !== ".git") throw new Error(`No main checkout found for ${dir}`)
    file = join(dirname(common!), prefix, ".env.local")
  }
  if (existsSync(file)) process.loadEnvFile(file)
  const defaults = parseEnv(readFileSync(join(dir, ".env.example"), "utf8"))
  for (const [name, value] of Object.entries(defaults)) process.env[name] ??= value
  return { file, missing: Object.keys(defaults).filter((name) => !process.env[name]?.trim()) }
}
