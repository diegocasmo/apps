import { organizationNotFound, unauthenticatedProblem } from "@apps/api"
import { createClient } from "@apps/api/client"
import { createApi } from "@apps/api/server"
import { authenticate } from "@apps/auth"
import { makeSignature } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { assert, expect, onTestFinished, test, vi } from "vitest"
import { POST as auth } from "./app/api/auth/[...all]/route"
import { GET, OPTIONS, PATCH, PUT } from "./app/api/v1/[...path]/route"
import { api as servedApi } from "./api"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { membership, organization, session } from "./schema"

const day = 24 * 60 * 60 * 1000

async function signedIn() {
  const context = await getAuth().$context
  const person = await context.internalAdapter.createUser(
    { email: `${crypto.randomUUID()}@example.com`, name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const name = context.authCookies.sessionToken.name
  const cookie = `${name}=${token}.${await makeSignature(token, context.secret)}`
  return { userId: person.id, token, cookie, name }
}

function setup() {
  const handler = vi.fn()
  const api = createApi({
    title: "Test",
    appOrigin: env.appOrigin,
    authenticate: (headers) => authenticate(getAuth(), headers),
    db: getDb,
  })
  api.on(["GET", "PUT"], "/probe", (c) => {
    handler()
    return c.json({ userId: c.get("userId") })
  })
  const call = (method: string, headers: Record<string, string>) =>
    api.request(`${env.appOrigin}/api/v1/probe`, { method, headers })
  return { call, handler }
}

async function dueForRenewal(token: string) {
  const due = new Date(Date.now() + 6 * day - 60_000)
  await getDb().update(session).set({ expiresAt: due }).where(eq(session.token, token))
  return due
}

const expiresAt = async (token: string) =>
  (await getDb().select().from(session).where(eq(session.token, token)))[0]?.expiresAt

test("a valid session reaches the API as its user, for reads and same-origin writes", async () => {
  const { userId, cookie } = await signedIn()
  const { call } = setup()
  for (const method of ["GET", "PUT"]) {
    const response = await call(method, { cookie, origin: env.appOrigin })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ userId })
  }
})

test("a missing, tampered, expired or signed-out session gets 401", async () => {
  const { call, handler } = setup()
  const tampered = await signedIn()
  const expired = await signedIn()
  await getDb()
    .update(session)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(session.token, expired.token))
  const signedOut = await signedIn()
  const signOut = await auth(
    new Request(`${env.appOrigin}/api/auth/sign-out`, {
      method: "POST",
      headers: { cookie: signedOut.cookie, origin: env.appOrigin },
    }),
  )
  expect(signOut.status).toBe(200)

  for (const cookie of [
    undefined,
    tampered.cookie.slice(0, -2),
    expired.cookie,
    signedOut.cookie,
  ]) {
    const response = await call("GET", cookie ? { cookie } : {})
    expect(response.status, cookie).toBe(401)
  }
  expect(handler).not.toHaveBeenCalled()
})

test("a session due for renewal gets a week from now, in the row and the cookie", async () => {
  const { token, cookie, name } = await signedIn()
  await dueForRenewal(token)

  const response = await setup().call("GET", { cookie })

  const expires = await expiresAt(token)
  assert(expires)
  expect(expires.getTime()).toBeGreaterThan(Date.now() + 7 * day - 60_000)
  const [renewed] = response.headers.getSetCookie()
  expect(renewed).toMatch(new RegExp(`^${name}=${token}\\..*Max-Age=${(7 * day) / 1000}`))
})

test("a session signed out while being renewed gets 401, not an error", async () => {
  const { token, cookie } = await signedIn()
  await dueForRenewal(token)
  const context = await getAuth().$context
  const spy = vi.spyOn(context.internalAdapter, "updateSession").mockResolvedValueOnce(null)
  onTestFinished(() => spy.mockRestore())

  expect((await setup().call("GET", { cookie })).status).toBe(401)
})

test("a write from another origin with a valid session changes nothing", async () => {
  const { token, cookie } = await signedIn()
  const due = await dueForRenewal(token)
  const { call, handler } = setup()

  const response = await call("PUT", { cookie, origin: "http://localhost:3000" })

  expect(response.status).toBe(403)
  expect(handler).not.toHaveBeenCalled()
  expect(await expiresAt(token)).toEqual(due)
})

test("the app serves the API at /api/v1 behind the session gate", async () => {
  const { token, cookie, name } = await signedIn()
  await dueForRenewal(token)
  // A path with no data behind it, so passing the gate shows as the API's own 404.
  const url = `${env.appOrigin}/api/v1/not-an-operation`

  const signedInGet = await GET(new Request(url, { headers: { cookie } }))
  expect(signedInGet.status).toBe(404)
  expect(signedInGet.headers.getSetCookie()[0]).toMatch(new RegExp(`^${name}=${token}\\.`))
  expect((await GET(new Request(url))).status).toBe(401)
  const put = await PUT(new Request(url, { method: "PUT", headers: { cookie, origin: "null" } }))
  expect(put.status).toBe(403)
  // Next answers a method the route doesn't export with a bare 405, so these must reach the API.
  const organizations = `${env.appOrigin}/api/v1/organizations`
  for (const [response, allow] of [
    [
      await OPTIONS(new Request(organizations, { method: "OPTIONS", headers: { cookie } })),
      "GET, HEAD",
    ],
    [
      await PATCH(
        new Request(`${organizations}/${crypto.randomUUID()}`, {
          method: "PATCH",
          headers: { cookie, origin: env.appOrigin },
        }),
      ),
      "GET, HEAD, PUT",
    ],
  ] as const) {
    expect(response.status).toBe(405)
    expect(response.headers.get("Allow")).toBe(allow)
  }
})

async function ownedOrganizationId(userId: string) {
  const [row] = await getDb()
    .select({ id: membership.organizationId })
    .from(membership)
    .where(eq(membership.userId, userId))
  assert(row)
  return row.id
}

const organizationRow = async (id: string) =>
  (await getDb().select().from(organization).where(eq(organization.id, id)))[0]

const update = (id: string, headers: Record<string, string>, body: unknown) =>
  PUT(
    new Request(`${env.appOrigin}/api/v1/organizations/${id}`, {
      method: "PUT",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )

test("an owner's update keeps the ID and trims the name, and a cross-origin one changes nothing", async () => {
  const { userId, cookie } = await signedIn()
  const id = await ownedOrganizationId(userId)
  const before = await organizationRow(id)

  const forged = await update(id, { cookie, origin: "https://evil.example" }, { name: "Forged" })
  expect(forged.status).toBe(403)
  expect(await organizationRow(id)).toEqual(before)

  const updated = await update(id, { cookie, origin: env.appOrigin }, { name: "  Acme Labs  " })
  expect(updated.status).toBe(200)
  expect(await updated.json()).toEqual({ id, name: "Acme Labs" })
  expect(await (await read(cookie, `/${id}`)).json()).toEqual({ id, name: "Acme Labs" })
})

test("an update to an invalid name gets 422 and keeps the saved one", async () => {
  const { userId, cookie } = await signedIn()
  const id = await ownedOrganizationId(userId)
  const before = await organizationRow(id)
  const response = await update(id, { cookie, origin: env.appOrigin }, { name: "a\0b" })
  expect(response.status).toBe(422)
  expect(await organizationRow(id)).toEqual(before)
})

const read = (cookie: string, path = "") =>
  GET(new Request(`${env.appOrigin}/api/v1/organizations${path}`, { headers: { cookie } }))

test("two owners with the same organization name each read only their own", async () => {
  const [a, b] = [await signedIn(), await signedIn()]
  const [orgA, orgB] = [await ownedOrganizationId(a.userId), await ownedOrganizationId(b.userId)]

  for (const [owner, id] of [
    [a, orgA],
    [b, orgB],
  ] as const) {
    const [list, one] = [await read(owner.cookie), await read(owner.cookie, `/${id}`)]
    for (const response of [list, one]) {
      expect(response.status).toBe(200)
      expect(response.headers.get("Cache-Control")).toBe("no-store")
    }
    expect(await list.json()).toEqual({ items: [{ id, name: "My organization" }] })
    expect(await one.json()).toEqual({ id, name: "My organization" })
  }

  await getDb().update(organization).set({ name: "Acme" }).where(eq(organization.id, orgA))
  expect(await (await read(a.cookie, `/${orgA}`)).json()).toEqual({ id: orgA, name: "Acme" })
  expect(await (await read(b.cookie, `/${orgB}`)).json()).toEqual({
    id: orgB,
    name: "My organization",
  })
})

test("a missing and a malformed ID get the same 404, for reads and updates", async () => {
  const { userId, cookie } = await signedIn()
  const own = await ownedOrganizationId(userId)
  // Postgres would match an unhyphenated ID, so only the canonical form may.
  for (const id of [crypto.randomUUID(), "x", own.replaceAll("-", "")]) {
    for (const response of [
      await read(cookie, `/${id}`),
      await update(id, { cookie, origin: env.appOrigin }, { name: "Acme" }),
    ]) {
      expect(response.status, id).toBe(404)
      expect(response.headers.get("Content-Type")).toBe("application/problem+json")
      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(await response.json()).toEqual(organizationNotFound)
    }
  }
})

type Owned = {
  own: (userId: string) => Promise<string>
  body?: unknown
  otherOwnerGets: (response: Response, otherUserId: string) => Promise<void>
}

const ownership: Record<string, Owned> = {
  "GET /api/v1/organizations": {
    own: ownedOrganizationId,
    otherOwnerGets: async (response, otherUserId) => {
      const id = await ownedOrganizationId(otherUserId)
      expect(await response.json()).toEqual({ items: [{ id, name: "My organization" }] })
    },
  },
  "GET /api/v1/organizations/:id": {
    own: ownedOrganizationId,
    otherOwnerGets: async (response) => {
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual(organizationNotFound)
    },
  },
  "PUT /api/v1/organizations/:id": {
    own: ownedOrganizationId,
    body: { name: "Taken over" },
    otherOwnerGets: async (response) => {
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual(organizationNotFound)
    },
  },
}

test("every served API operation has an ownership row", () => {
  const served = servedApi.routes
    .filter(({ method, path }) => !(method === "ALL" && path === "/api/v1/*"))
    .filter(({ method, path }) => !(method === "GET" && path === "/api/v1/openapi.json"))
    .map(({ method, path }) => `${method} ${path}`)
  expect([...new Set(served)].sort()).toEqual(Object.keys(ownership).sort())
})

test.each(Object.entries(ownership))(
  "%s: signed out gets 401, and another owner can't see or change what the owner has",
  async (operation, { own, body, otherOwnerGets }) => {
    const [method, path] = operation.split(" ")
    assert(method && path)
    const [owner, other] = [await signedIn(), await signedIn()]
    const url = `${env.appOrigin}${path.replace(":id", await own(owner.userId))}`
    const ids = [await ownedOrganizationId(owner.userId), await ownedOrganizationId(other.userId)]
    const rows = () => Promise.all(ids.map(organizationRow))
    const before = await rows()
    const request = (headers: Record<string, string>) =>
      GET(
        new Request(url, {
          method,
          headers:
            body === undefined ? headers : { ...headers, "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      )

    const anonymous = await request({})
    expect(anonymous.status).toBe(401)
    expect(await anonymous.json()).toEqual(unauthenticatedProblem)
    await otherOwnerGets(
      await request({ cookie: other.cookie, origin: env.appOrigin }),
      other.userId,
    )
    expect(await rows()).toEqual(before)
  },
)

test("the shared client reads and updates as its caller, and returns the API's denials", async () => {
  const [owner, other] = [await signedIn(), await signedIn()]
  const as = (cookie?: string) =>
    createClient((path, init) => {
      const headers = new Headers(init.headers)
      if (cookie) headers.set("Cookie", cookie)
      headers.set("Origin", env.appOrigin)
      const handle = init.method === "PUT" ? PUT : GET
      return handle(new Request(new URL(path, env.appOrigin), { ...init, headers }))
    })
  const client = as(owner.cookie)
  const id = await ownedOrganizationId(owner.userId)
  const mine = { id, name: "My organization" }
  const { status, detail } = organizationNotFound

  expect(await client.listOrganizations()).toEqual({ data: { items: [mine] } })
  expect(await as(other.cookie).updateOrganization(id, { name: "Taken over" })).toEqual({
    error: { status, detail },
  })
  expect(await client.getOrganization(id)).toEqual({ data: mine })
  expect((await client.updateOrganization(id, { name: " " })).error?.status).toBe(422)
  expect((await as().listOrganizations()).error?.status).toBe(401)
  expect(await client.updateOrganization(id, { name: "Acme" })).toEqual({
    data: { id, name: "Acme" },
  })
})
