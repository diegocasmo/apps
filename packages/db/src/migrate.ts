import { readdirSync, readFileSync } from "node:fs"
import config from "@apps/db/config"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Client } from "pg"

function stop(message: string): never {
  console.error(`db:migrate: ${message}`)
  process.exit(1)
}

const { url } = config.dbCredentials
const { host, pathname } = new URL(url)
// Neon's pooler doesn't keep a session, so the lock below wouldn't hold.
if (host.includes("-pooler.")) stop("DATABASE_URL_UNPOOLED is a pooled URL. Use the direct one.")
const rebuild =
  host === "127.0.0.1:5433"
    ? `\nIf that can't fix it, rebuild the local database. This deletes its data for every worktree: mise exec -- dropdb --force -h 127.0.0.1 -p 5433 -U postgres ${pathname.slice(1)}\nThen run db:start and db:migrate.`
    : ""

const regenerate = `Update from main, reset ${config.out} to main, delete the files your branch added there, run db:generate, then put back any SQL you wrote by hand.`

const client = new Client({ connectionString: url, enableChannelBinding: true })
await client.connect()

// Only the major version: Neon updates the minor one by itself.
const mise = readFileSync(new URL("../../../mise.toml", import.meta.url), "utf8")
const major = /^postgres = "(\d+)/m.exec(mise)?.[1]
const server = await client.query("select current_setting('server_version') as version")
const version: string = server.rows[0].version
if (version.split(".")[0] !== major)
  stop(`the server runs Postgres ${version}, but mise.toml pins major version ${major}.`)

// Before reading the history: a run that waited must see what the other one applied.
await client.query("select pg_advisory_lock(hashtext('db:migrate'))")
const applied = new Map<number, string>()
const table = await client.query("select to_regclass('drizzle.__drizzle_migrations') as name")
if (table.rows[0].name) {
  const { rows } = await client.query("select hash, created_at from drizzle.__drizzle_migrations")
  for (const row of rows) applied.set(Number(row.created_at), row.hash)
}

const journal: { entries: { tag: string }[] } = JSON.parse(
  readFileSync(`${config.out}/meta/_journal.json`, "utf8"),
)
const files = readMigrationFiles({ migrationsFolder: config.out }).map((file, i) => ({
  ...file,
  name: `${journal.entries[i]?.tag}.sql`,
}))
for (const file of readdirSync(config.out))
  if (file.endsWith(".sql") && !files.some(({ name }) => name === file))
    stop(`${file} isn't in the journal, so Drizzle would skip it. ${regenerate}`)
const pending = files.filter((file) => !applied.has(file.folderMillis))
const last = Math.max(...applied.keys())

for (const { name, folderMillis, hash } of files)
  if ((applied.get(folderMillis) ?? hash) !== hash)
    stop(`${name} changed after it was applied. Restore it and add a new migration.${rebuild}`)
if (pending.length && files.length - pending.length < applied.size)
  stop(
    `the database has a migration that isn't in ${config.out}, from another branch or a newer main. Update from main and run again. If main removed it, restore its files in ${config.out} and generate any later migration again.${rebuild}`,
  )
for (const { name, folderMillis } of pending)
  if (folderMillis <= last)
    stop(
      `${name} is older than the last migration applied, so Drizzle would skip it. ${regenerate}${rebuild}`,
    )

try {
  await migrate(drizzle({ client }), { migrationsFolder: config.out })
} catch (error) {
  if (!(error instanceof Error)) throw error
  // Leave out the error's detail: it can hold a whole row, such as a session and its token.
  stop(`${error.message}\n${error.cause instanceof Error ? error.cause.message : ""}`)
}
console.log(`db:migrate: applied ${pending.length}`)
await client.end()
