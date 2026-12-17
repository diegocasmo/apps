import { readFileSync, writeFileSync } from "node:fs";

// Better Auth writes v4 defaults; v7 keeps new rows together in the primary key index.
const file = new URL("../src/schema.ts", import.meta.url);
const v4 = "pg_catalog.gen_random_uuid()";
const schema = readFileSync(file, "utf8");
if (!schema.includes(v4)) {
  throw new Error(`Expected ${v4} defaults in src/schema.ts; Better Auth's generator changed.`);
}
writeFileSync(file, schema.replaceAll(v4, "pg_catalog.uuidv7()"));
