import { readFileSync, writeFileSync } from "node:fs"

const file = new URL("../src/schema.ts", import.meta.url)
let schema = readFileSync(file, "utf8")

function replaceOnce(pattern: RegExp, replacement: string, what: string) {
  const found = schema.match(pattern)?.length ?? 0
  if (found === 0)
    throw new Error(`Expected ${what} in src/schema.ts; Better Auth's generator changed.`)
  schema = schema.replace(pattern, replacement)
}

// Better Auth writes v4 defaults; v7 keeps new rows together in the primary key index.
replaceOnce(/pg_catalog\.gen_random_uuid\(\)/g, "pg_catalog.uuidv7()", "gen_random_uuid() defaults")

// Columns for features we don't use: passwords and profile pictures. Google sends no picture
// for our scopes; asking for `profile` would fail sign-in until `image` comes back.
const unused = { user: ["image"], account: ["password"] }
for (const [table, fields] of Object.entries(unused)) {
  for (const field of fields) {
    replaceOnce(new RegExp(`\\n\\s*${field}: [^\\n]*,(?=\\n)`), "", `${table}.${field}`)
  }
}

// Without a zone, a database default such as now() is stored in the server's local time and
// read back as UTC, off by the server's offset.
replaceOnce(
  /\btimestamp\(("[^"]+")\)/g,
  "timestamp($1, { withTimezone: true })",
  "timestamp columns",
)

writeFileSync(file, schema)
