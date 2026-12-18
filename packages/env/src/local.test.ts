import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, expect, test } from "vitest"
import { loadLocalEnv } from "./local"

let root: string
const main = () => join(root, "main")
const worktree = () => join(root, "worktree")
const app = (checkout: string) => join(checkout, "apps", "a")

beforeEach(() => {
  // Git reports real paths, and the temp folder can be behind a link.
  root = realpathSync(mkdtempSync(join(tmpdir(), "local-env-")))
  mkdirSync(app(main()), { recursive: true })
  writeFileSync(join(app(main()), ".env.example"), "LOCAL_TEST_URL=local\nLOCAL_TEST_SECRET=\n")
  execFileSync("git", ["init", "-q", main()])
  execFileSync("git", ["-C", main(), "add", "."])
  execFileSync("git", [
    "-C",
    main(),
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-qm",
    "init",
  ])
  execFileSync("git", ["-C", main(), "worktree", "add", "-q", worktree()])
})

afterEach(() => {
  delete process.env.LOCAL_TEST_URL
  delete process.env.LOCAL_TEST_SECRET
  rmSync(root, { recursive: true, force: true })
})

test("a worktree reads the main checkout's settings, then the defaults", () => {
  writeFileSync(join(app(main()), ".env.local"), "LOCAL_TEST_SECRET=from-main\n")

  expect(loadLocalEnv(app(worktree()))).toMatchObject({ missing: [] })
  expect(process.env.LOCAL_TEST_SECRET).toBe("from-main")
  expect(process.env.LOCAL_TEST_URL).toBe("local")
})

test("the shell wins over every file, even when blank", () => {
  writeFileSync(join(app(main()), ".env.local"), "LOCAL_TEST_URL=from-main\n")
  process.env.LOCAL_TEST_URL = ""

  expect(loadLocalEnv(app(worktree())).missing).toContain("LOCAL_TEST_URL")
})

test("a blank secret is reported with the file to add it to", () => {
  expect(loadLocalEnv(app(worktree()))).toEqual({
    file: join(app(main()), ".env.local"),
    missing: ["LOCAL_TEST_SECRET"],
  })
})

test.each([".env.local", ".env", ".ENV.development.local"])(
  "a worktree may not have its own %s",
  (name) => {
    writeFileSync(join(app(worktree()), name), "LOCAL_TEST_SECRET=\n")

    expect(() => loadLocalEnv(app(worktree()))).toThrow(`move ${name} out of ${app(worktree())}`)
  },
)

test("the main checkout keeps its settings only in .env.local", () => {
  writeFileSync(join(app(main()), ".env"), "LOCAL_TEST_URL=other\n")

  expect(() => loadLocalEnv(app(main()))).toThrow(`move .env out of ${app(main())}`)
})
