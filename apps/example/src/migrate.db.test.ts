import { execFile } from "node:child_process"
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { sql } from "drizzle-orm"
import { afterEach, beforeEach, expect, test } from "vitest"
import { getDb } from "./db"

const script = fileURLToPath(new URL("../../../packages/db/src/migrate.ts", import.meta.url))
const db = getDb()
let cwd: string

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "migrate-"))
  cpSync("drizzle", join(cwd, "drizzle"), { recursive: true })
})
afterEach(() => rmSync(cwd, { recursive: true }))

const run = () => promisify(execFile)(process.execPath, [script], { cwd })

function editJournal(edit: (entries: { when: number; tag: string }[]) => void) {
  const path = join(cwd, "drizzle/meta/_journal.json")
  const journal = JSON.parse(readFileSync(path, "utf8"))
  edit(journal.entries)
  writeFileSync(path, JSON.stringify(journal))
}

function add(tag: string, when: number, statements: string) {
  writeFileSync(join(cwd, `drizzle/${tag}.sql`), statements)
  editJournal((entries) => entries.push({ when, tag }))
}

const future = Date.UTC(2100, 0)

test("refuses a history it can't apply safely, and changes nothing", async () => {
  add("late", 1, "create table unsafe ()")
  await expect(run()).rejects.toThrow("late.sql is older")

  editJournal((entries) => entries.splice(-1))
  await expect(run()).rejects.toThrow("late.sql isn't in the journal")
  rmSync(join(cwd, "drizzle/late.sql"))

  editJournal((entries) => {
    const [removed] = entries.splice(-1)
    rmSync(join(cwd, `drizzle/${removed?.tag}.sql`))
  })
  add("next", future, "create table unsafe ()")
  await expect(run()).rejects.toThrow("isn't in ./drizzle")

  editJournal((entries) => {
    appendFileSync(join(cwd, `drizzle/${entries[0]?.tag}.sql`), " ")
  })
  await expect(run()).rejects.toThrow("changed after it was applied")

  const { rows } = await db.execute(sql`select to_regclass('unsafe') as unsafe`)
  expect(rows).toEqual([{ unsafe: null }])
})

test("a failed migration prints the Postgres error code without the row, and applies nothing", async () => {
  add("first", future, "create table half_done (token text, id int not null)")
  add("second", future + 1, "insert into half_done select 'sec' || 'ret'")
  const error = await run().catch(String)
  expect(error).toContain("code: '23502'")
  expect(error).toContain("column: 'id'")
  expect(error).not.toContain("secret")
  const { rows } = await db.execute(sql`select to_regclass('half_done') as half_done`)
  expect(rows).toEqual([{ half_done: null }])
})

// Last, because it leaves its migration in this file's database.
test("two runs at once apply a migration once", async () => {
  add(
    "slow",
    future,
    "select pg_sleep(1);--> statement-breakpoint\ninsert into organization (name) values ('once')",
  )
  await Promise.all([run(), run()])
  const { rows } = await db.execute(sql`select name from organization`)
  expect(rows).toEqual([{ name: "once" }])
})
