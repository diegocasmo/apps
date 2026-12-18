import { and, eq, sql } from "drizzle-orm"
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { user } from "./schema"

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).$onUpdate(() => sql`now()`),
}

export const organization = pgTable("organization", {
  id: uuid("id")
    .default(sql`pg_catalog.uuidv7()`)
    .primaryKey(),
  name: text("name").notNull(),
  ...timestamps,
})

// Restrict, not cascade: deleting a user would otherwise leave their organization without
// an owner, and deleting an organization would silently drop its members.
const restrict = { onDelete: "restrict", onUpdate: "restrict" } as const

export const membership = pgTable(
  "membership",
  {
    id: uuid("id")
      .default(sql`pg_catalog.uuidv7()`)
      .primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, restrict),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, restrict),
    // No default, so leaving the role out can never grant ownership.
    role: text("role", { enum: ["owner"] }).notNull(),
    ...timestamps,
  },
  (table) => [
    // Only the owner indexes stop duplicate memberships, so a new role needs a unique
    // (organization_id, user_id) index too.
    check("membership_role_check", sql`role = 'owner'`),
    uniqueIndex("membership_owner_per_organization_uidx")
      .on(table.organizationId)
      .where(sql`role = 'owner'`),
    // For now a user owns at most one organization; drop this index to allow more.
    uniqueIndex("membership_owner_per_user_uidx")
      .on(table.userId)
      .where(sql`role = 'owner'`),
  ],
)

// Every query for a user's owned memberships uses this. The role is a literal, not a bound
// parameter: a generic plan can only use membership_owner_per_user_uidx when it sees the role.
export const ownedBy = (userId: string) =>
  and(eq(membership.userId, userId), sql`${membership.role} = 'owner'`)
