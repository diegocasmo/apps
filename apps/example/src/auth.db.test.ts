import { inspect } from "node:util"
import { makeSignature } from "better-auth/crypto"
import { createAuthEndpoint } from "better-auth/api"
import { handleOAuthUserInfo } from "better-auth/oauth2"
import { count, eq, sql } from "drizzle-orm"
import { assert, beforeEach, expect, onTestFinished, test, vi } from "vitest"
import { GET, POST } from "./app/api/auth/[...all]/route"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { account, membership, organization, session, user, verification } from "./schema"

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
  const tables = { user, session, account, verification, organization, membership }
  const counts = await Promise.all(
    Object.entries(tables).map(async ([name, table]) => [
      name,
      (await db.select({ n: count() }).from(table))[0]?.n,
    ]),
  )
  return Object.fromEntries(counts)
}

const empty = { user: 0, session: 0, account: 0, verification: 0, organization: 0, membership: 0 }

// Most tests leave rows behind, so the tests after them prove the cleanup.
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

async function signedIn() {
  const context = await auth.$context
  const person = await context.internalAdapter.createUser(
    { email: "a@example.com", name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const cookie = `${context.authCookies.sessionToken.name}=${token}.${await makeSignature(token, context.secret)}`
  return { person, token, cookie }
}

test("signing out deletes the session", async () => {
  const { person, cookie } = await signedIn()
  const currentUser = async () =>
    (await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.id

  expect(await currentUser()).toBe(person.id)
  await call("/sign-out", { headers: { cookie } })
  expect(await rows()).toEqual({ ...empty, user: 1, organization: 1, membership: 1 })
  expect(await currentUser()).toBeUndefined()
})

test("a failed sign-out says so, logs no values, keeps the cookie and can be retried", async () => {
  const { token, cookie } = await signedIn()
  const signOut = () => call("/sign-out", { headers: { cookie } })
  await trigger("session", "raise exception '%', old.token using detail = old.token;", "delete")
  const logged = vi.spyOn(console, "error").mockReturnValue()
  onTestFinished(() => logged.mockRestore())

  const failed = await signOut()
  expect(failed.status).toBe(500)
  const output = inspect([logged.mock.calls, await failed.text()], { depth: null })
  expect(output).toContain('Failed query: delete from "session"')
  expect(output).toContain("code: 'P0001'")
  expect(output).not.toContain(token)
  expect(failed.headers.getSetCookie()).toEqual([])
  expect((await rows()).session).toBe(1)

  await getDb().execute(sql`drop function before_write cascade`)
  expect((await signOut()).status).toBe(200)
  expect((await rows()).session).toBe(0)
  expect((await signOut()).status).toBe(200)
})

test("a Google sign-in the database refuses returns to /app with an error", async () => {
  const start = await call("/sign-in/social", { body: JSON.stringify({ provider: "google" }) })
  const state = new URL((await start.json()).url).searchParams.get("state")
  const cookie = start.headers
    .getSetCookie()
    .map((set) => set.split(";")[0])
    .join("; ")
  const claims = { sub: "a", email: "a@example.com", email_verified: true, name: "" }
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  vi.stubGlobal("fetch", async () =>
    Response.json({ access_token: "a", id_token: `${part({ alg: "RS256" })}.${part(claims)}.a` }),
  )
  onTestFinished(() => void vi.unstubAllGlobals())
  await trigger("session", "raise exception 'failed';")

  const callback = await call(`/callback/google?code=a&state=${state}`, {
    method: "GET",
    headers: { cookie },
  })
  expect(callback.status).toBe(303)
  expect(callback.headers.get("location")).toBe(`${env.appOrigin}/app?error=callback_failed`)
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
  const result = await googleSignIn("new-google-id", "a@example.com")
  expect(result.error).toBe("account not linked")
})

test("auth serves only the routes the app uses, even when signed in", async () => {
  const { cookie } = await signedIn()
  const get = (path: string) => call(path, { method: "GET", headers: { cookie } })

  expect((await call("/delete-user", { body: "{}", headers: { cookie } })).status).toBe(404)
  expect((await get("/list-sessions")).status).toBe(404)
  expect((await get("/oauth2/public-client?client_id=direct")).status).toBe(404)
  expect((await call("/oauth2/introspect", { body: "{}", headers: { cookie } })).status).toBe(404)

  // A callback without its state fails, and sends the person back to sign in.
  const callback = await get("/callback/google")
  const location = callback.headers.get("location")
  assert(location)
  const error = new URL(location)
  expect(callback.status).toBe(302)
  expect(error.pathname).toBe("/app")
  expect(error.searchParams.has("error")).toBe(true)
})

async function googleSignIn(googleId: string, email = `${googleId}@example.com`) {
  const callback = createAuthEndpoint("/google-sign-in", { method: "POST" }, (ctx) =>
    handleOAuthUserInfo(ctx, {
      userInfo: { id: googleId, email, emailVerified: true, name: "" },
      account: { providerId: "google", accountId: googleId },
    }),
  )
  return callback({ context: await auth.$context })
}

async function signIn(googleId: string) {
  const { data } = await googleSignIn(googleId)
  assert(data)
  return data.user.id
}

function organizations() {
  return getDb()
    .select({ id: organization.id, name: organization.name, owner: membership.userId })
    .from(organization)
    .leftJoin(membership, eq(membership.organizationId, organization.id))
}

// Truncate keeps functions and triggers, so drop them even when the test fails.
async function trigger(table: string, body: string, event = "insert") {
  await getDb().execute(
    sql.raw(`
    create function before_write() returns trigger language plpgsql as $$ begin ${body} end $$;
    create trigger before_write before ${event} on "${table}"
      for each row execute function before_write()`),
  )
  onTestFinished(async () => {
    await getDb().execute(sql`drop function if exists before_write cascade`)
  })
}

test("each user gets one organization they own, and keeps its name", async () => {
  const a = await signIn("a")
  expect(await organizations()).toEqual([
    { id: expect.any(String), name: "My organization", owner: a },
  ])

  await getDb().update(organization).set({ name: "Acme" })
  const b = await signIn("b")
  await trigger("organization", "raise exception 'a repeat sign-in created an organization';")
  await signIn("a")

  const rows = await organizations()
  expect(rows).toHaveLength(2)
  expect(rows).toContainEqual({ id: expect.any(String), name: "Acme", owner: a })
  expect(rows).toContainEqual({ id: expect.any(String), name: "My organization", owner: b })
  expect(rows[0]?.id).not.toBe(rows[1]?.id)
})

test("concurrent sign-ins create one organization", async () => {
  const context = await auth.$context
  const { user: person } = await context.internalAdapter.createOAuthUser(
    { email: "a@example.com", name: "", emailVerified: true },
    { providerId: "google", accountId: "a" },
  )
  // Slow each insert so the sign-ins overlap. Sequences survive rollback, so losers still count.
  await getDb().execute(sql`create sequence attempts`)
  onTestFinished(async () => {
    await getDb().execute(sql`drop sequence attempts`)
  })
  await trigger("organization", "perform nextval('attempts'); perform pg_sleep(0.2); return new;")

  await Promise.all(Array.from({ length: 10 }, () => signIn("a")))

  expect(await organizations()).toEqual([
    { id: expect.any(String), name: "My organization", owner: person.id },
  ])
  const { rows } = await getDb().execute(sql`select last_value > 1 as raced from attempts`)
  expect(rows).toEqual([{ raced: true }])
})

test("a failed owner insert leaves no session or organization, and the next sign-in retries", async () => {
  // A unique violation, but not the one a concurrent sign-in causes, so it must not be ignored.
  await trigger(
    "membership",
    "raise unique_violation using constraint = 'membership_owner_per_organization_uidx';",
  )
  await expect(signIn("a")).rejects.toMatchObject({
    cause: { code: "23505", constraint: "membership_owner_per_organization_uidx" },
  })
  expect(await rows()).toEqual({ ...empty, user: 1, account: 1 })

  await getDb().execute(sql`drop function before_write cascade`)
  const id = await signIn("a")
  expect(await organizations()).toEqual([
    { id: expect.any(String), name: "My organization", owner: id },
  ])
})

test("the database's default times are right outside UTC", async () => {
  await getDb().transaction(async (tx) => {
    // now() is the transaction's start, so read the app's clock as it starts.
    const appTime = Date.now()
    // A zone no dev machine or CI runs in, so Node's own zone can't hide a shift.
    await tx.execute(sql`set local time zone 'Asia/Kathmandu'`)
    const [row] = await tx
      .insert(user)
      .values({ name: "Ada", email: "ada@example.com" })
      .returning({ createdAt: user.createdAt })

    assert(row)
    expect(Math.abs(row.createdAt.getTime() - appTime)).toBeLessThan(1000)
  })
})

// Next drops Max-Age=0 when it merges nextCookies' cookies with those the API returns, so a
// cleared session cookie would outlive its session.
test("auth runs without nextCookies", () => {
  expect(auth.options.plugins?.map((plugin) => plugin.id)).not.toContain("next-cookies")
})
