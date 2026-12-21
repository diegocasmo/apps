import { execFileSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"

// Pass a git revision, such as a pull request's base, to also fail on changes that break v1.
const [base] = process.argv.slice(2)
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { stdio: "inherit" })
const succeeds = (command: string, ...args: string[]) => {
  try {
    execFileSync(command, args, { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

if (base && !succeeds("git", "rev-parse", "--verify", `${base}^{commit}`)) {
  console.error(`${base} isn't a commit in this clone. Fetch it first.`)
  process.exit(1)
}
for (const app of readdirSync("apps")) {
  const document = `apps/${app}/openapi.json`
  if (!existsSync(document)) {
    console.error(`${document} is missing. Run the app's tests to write it.`)
    process.exit(1)
  }
  run("oasdiff", "validate", "--fail-on", "INFO", document)
  if (!base) continue
  if (!succeeds("git", "cat-file", "-e", `${base}:${document}`)) {
    console.log(`${document} is new since ${base}, so there's nothing it can break.`)
    continue
  }
  run("oasdiff", "breaking", `${base}:${document}`, document)
}
