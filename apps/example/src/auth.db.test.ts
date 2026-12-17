import { makeSignature } from "better-auth/crypto"
import { handleOAuthUserInfo } from "better-auth/oauth2"
import { count, sql } from "drizzle-orm"
import { beforeEach, expect, test } from "vitest"
import { GET, POST } from "./app/api/auth/[...all]/route"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { account, session, user, verification } from "./schema"

const auth = getAuth()

function call(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("origin", env.appOrigin)
  headers.set("content-type", "application/json")
  const url = `${env.appOrigin}/api/auth${path}`
  const request = new Request(url, { method: "POST", ...init, headers })
  return (request.method === "GET" ? GET : POST)(request)
}

async function rows() {
  const db = getDb()
  const tables = { user, session, account, verification }
  const counts = await Promise.all(
    Object.entries(tables).map(async ([name, table]) => [
      name,
      (await db.select({ n: count() }).from(table))[0]!.n,
    ]),
  )
  return Object.fromEntries(counts)
}

const empty = { user: 0, session: 0, account: 0, verification: 0 }

// Each test leaves rows behind, so every test after the first proves the cleanup.
beforeEach(async () => {
  expect(await rows()).toEqual(empty)
})

test("sign-in asks Google only for the person's ID and email", async () => {
  const response = await call("/sign-in/social", {
    body: JSON.stringify({ provider: "google", disableRedirect: true }),
  })
  const google = new URL((await response.json()).url)

  expect(google.searchParams.get("scope")).toBe("openid email")
  expect(google.searchParams.has("include_granted_scopes")).toBe(false)
  expect(google.searchParams.get("redirect_uri")).toBe(`${env.appOrigin}/api/auth/callback/google`)
  expect(await rows()).toEqual({ ...empty, verification: 1 })
})

test("signing out deletes the session", async () => {
  const context = await auth.$context
  const person = await context.internalAdapter.createUser(
    { email: "a@example.com", name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const cookie = `${context.authCookies.sessionToken.name}=${token}.${await makeSignature(token, context.secret)}`
  const currentUser = async () =>
    (await (await call("/get-session", { method: "GET", headers: { cookie } })).json())?.user.id

  expect(await currentUser()).toBe(person.id)
  await call("/sign-out", { headers: { cookie } })
  expect(await rows()).toEqual({ ...empty, user: 1 })
  expect(await currentUser()).toBeUndefined()
})

test("one Google account can belong to only one user, and a refused one leaves no user", async () => {
  const context = await auth.$context
  const account = { providerId: "google", accountId: "same-google-id" }
  await context.internalAdapter.createOAuthUser(
    { email: "a@example.com", name: "", emailVerified: true },
    account,
  )

  await expect(
    context.internalAdapter.createOAuthUser(
      { email: "b@example.com", name: "", emailVerified: true },
      account,
    ),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint: "account_providerId_accountId_uidx" },
  })
  expect(await rows()).toEqual({ ...empty, user: 1, account: 1 })
})

test("the database gives users, accounts and sessions UUIDv7 IDs", async () => {
  const context = await auth.$context
  const person = await context.internalAdapter.createOAuthUser(
    { email: "a@example.com", name: "", emailVerified: true },
    { providerId: "google", accountId: "google-id" },
  )
  await context.internalAdapter.createSession(person.user.id)

  const { rows: versions } = await getDb().execute(sql`
    select uuid_extract_version(id) as version from "user"
    union all select uuid_extract_version(id) from account
    union all select uuid_extract_version(id) from session`)
  expect(versions).toEqual([{ version: 7 }, { version: 7 }, { version: 7 }])
})

test("a new Google account never joins an existing user by email", async () => {
  const context = await auth.$context
  await context.internalAdapter.createUser(
    { email: "a@example.com", name: "", emailVerified: true },
    { method: "admin" },
  )
  const result = await handleOAuthUserInfo({ context } as never, {
    userInfo: { id: "new-google-id", email: "a@example.com", emailVerified: true, name: "" },
    account: { providerId: "google", accountId: "new-google-id" },
  })
  expect(result.error).toBe("account not linked")
})

test("no route deletes an account or organization, even when signed in", async () => {
  const context = await auth.$context
  const person = await context.internalAdapter.createUser(
    { email: "a@example.com", name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const cookie = `${context.authCookies.sessionToken.name}=${token}.${await makeSignature(token, context.secret)}`

  for (const path of ["/delete-user", "/organization/delete"]) {
    expect((await call(path, { body: "{}", headers: { cookie } })).status).toBe(404)
  }
})
