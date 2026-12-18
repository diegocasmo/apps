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
  let file = join(dir, ".env.local")
  if (own !== common) {
    // Any env file in a worktree would hide the main checkout's values, with blanks if copied.
    const files = readdirSync(dir).filter(
      (name) => name.startsWith(".env") && name !== ".env.example",
    )
    if (files.length) {
      throw new Error(
        `Worktrees use the main checkout's settings: delete ${files.join(", ")} in ${dir}`,
      )
    }
    // A --separate-git-dir repository doesn't say where its main checkout is.
    if (basename(common!) !== ".git") throw new Error(`No main checkout found for ${dir}`)
    file = join(dirname(common!), prefix, ".env.local")
  }
  if (existsSync(file)) process.loadEnvFile(file)
  const defaults = parseEnv(readFileSync(join(dir, ".env.example"), "utf8"))
  for (const [name, value] of Object.entries(defaults)) process.env[name] ??= value
  return { file, missing: Object.keys(defaults).filter((name) => !process.env[name]?.trim()) }
}
