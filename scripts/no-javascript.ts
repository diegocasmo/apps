import { execFileSync } from "node:child_process"

// Untracked files too, so a local run catches a new file before it is committed.
// Pathspecs match case-sensitively even on macOS, so icase catches A.JS.
const files = execFileSync(
  "git",
  [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    ...["js", "jsx", "mjs", "cjs"].map((extension) => `:(top,icase)*.${extension}`),
  ],
  { encoding: "utf8" },
)
if (files) {
  console.error(`Write TypeScript instead of JavaScript:\n${files.trimEnd()}`)
  process.exit(1)
}
