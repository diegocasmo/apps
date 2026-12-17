import { and, eq, sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { getDb } from "./db"
import { membership, organization, user } from "./schema"

const db = getDb()

async function newUser() {
  const [row] = await db
    .insert(user)
    .values({ name: "", email: `${crypto.randomUUID()}@example.com` })
    .returning()
  return row!.id
}

async function newOrganization(name = "My organization") {
  const [row] = await db.insert(organization).values({ name }).returning()
  return row!.id
}

async function own(userId: string, organizationId: string) {
  await db.insert(membership).values({ userId, organizationId, role: "owner" })
}

function ownedOrganizations(userId: string) {
  return db
    .select({ id: organization.id, name: organization.name })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.organizationId))
    .where(and(eq(membership.userId, userId), eq(membership.role, "owner")))
}

const rejected = (code: string, constraint: string) => ({ cause: { code, constraint } })

test("each owner sees only their organization, even when names match", async () => {
  const [a, b] = [await newUser(), await newUser()]
  const [orgA, orgB] = [await newOrganization(), await newOrganization()]
  await own(a, orgA)
  await own(b, orgB)

  expect(await ownedOrganizations(a)).toEqual([{ id: orgA, name: "My organization" }])
  expect(await ownedOrganizations(b)).toEqual([{ id: orgB, name: "My organization" }])
})

test("an organization has one owner, and a user owns at most one organization", async () => {
  const [a, b] = [await newUser(), await newUser()]
  const [first, second] = [await newOrganization(), await newOrganization()]
  await own(a, first)

  await expect(own(a, first)).rejects.toMatchObject({ cause: { code: "23505" } })
  await expect(own(b, first)).rejects.toMatchObject(
    rejected("23505", "membership_owner_per_organization_uidx"),
  )
  await expect(own(a, second)).rejects.toMatchObject(
    rejected("23505", "membership_owner_per_user_uidx"),
  )
})

test("a membership needs an existing user and organization, and an explicit role", async () => {
  const [person, org] = [await newUser(), await newOrganization()]

  await expect(own(crypto.randomUUID(), org)).rejects.toMatchObject(
    rejected("23503", "membership_user_id_user_id_fk"),
  )
  await expect(own(person, crypto.randomUUID())).rejects.toMatchObject(
    rejected("23503", "membership_organization_id_organization_id_fk"),
  )
  for (const [column, values] of [
    ["user_id", sql`(organization_id, role) values (${org}, 'owner')`],
    ["organization_id", sql`(user_id, role) values (${person}, 'owner')`],
    ["role", sql`(user_id, organization_id) values (${person}, ${org})`],
  ] as const) {
    await expect(db.execute(sql`insert into membership ${values}`)).rejects.toMatchObject({
      cause: { code: "23502", column },
    })
  }
  await expect(
    db.execute(
      sql`insert into membership (user_id, organization_id, role) values (${person}, ${org}, 'admin')`,
    ),
  ).rejects.toMatchObject(rejected("23514", "membership_role_check"))
})

test("a user or organization can't be deleted while linked", async () => {
  const [person, org] = [await newUser(), await newOrganization()]
  await own(person, org)

  await expect(db.delete(user).where(eq(user.id, person))).rejects.toMatchObject(
    rejected("23001", "membership_user_id_user_id_fk"),
  )
  await expect(db.delete(organization).where(eq(organization.id, org))).rejects.toMatchObject(
    rejected("23001", "membership_organization_id_organization_id_fk"),
  )
})
