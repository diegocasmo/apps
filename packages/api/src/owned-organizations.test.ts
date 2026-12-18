import { drizzle } from "drizzle-orm/pg-proxy"
import { expect, test } from "vitest"
import { ownedOrganizations } from "./owned-organizations"

const db = drizzle(async () => ({ rows: [] }))

test("the owner filter, shared with sign-in, is a literal, so a generic plan can use the owner index", () => {
  for (const query of [ownedOrganizations(db, "user"), ownedOrganizations(db, "user", "org")]) {
    const { sql, params } = query.toSQL()
    expect(sql).toContain(`"membership"."role" = 'owner'`)
    expect(params).not.toContain("owner")
  }
})
