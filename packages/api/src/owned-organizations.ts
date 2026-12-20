import { membership, organization, ownedBy } from "@apps/auth/organization"
import { and, eq } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"

export type Db = PgDatabase<PgQueryResultHKT>

// The only way handlers read organizations, so every read is limited to the caller's own.
export function ownedOrganizations(db: Db, userId: string, organizationId?: string) {
  return db
    .select({ id: organization.id, name: organization.name })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.organizationId))
    .where(
      and(
        ownedBy(userId),
        organizationId === undefined ? undefined : eq(organization.id, organizationId),
      ),
    )
    .orderBy(organization.id)
}

export function updateOwnedOrganization(
  db: Db,
  userId: string,
  organizationId: string,
  name: string,
) {
  return db
    .update(organization)
    .set({ name })
    .from(membership)
    .where(
      and(
        eq(organization.id, organizationId),
        eq(membership.organizationId, organization.id),
        ownedBy(userId),
      ),
    )
    .returning({ id: organization.id, name: organization.name })
}
