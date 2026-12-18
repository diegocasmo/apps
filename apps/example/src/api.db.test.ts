import { createApi } from "@apps/api"
import { authenticateSession } from "@apps/auth"
import { makeSignature } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { expect, onTestFinished, test, vi } from "vitest"
import { POST as auth } from "./app/api/auth/[...all]/route"
import { PUT, GET } from "./app/api/v1/[...path]/route"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { session } from "./schema"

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
    appOrigin: env.appOrigin,
    authenticate: (headers) => authenticateSession(getAuth(), headers),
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

  expect((await expiresAt(token))!.getTime()).toBeGreaterThan(Date.now() + 7 * day - 60_000)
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
  // No operation is served yet, so a signed-in caller passes the gate and gets 404.
  const url = `${env.appOrigin}/api/v1/not-an-operation`

  const signedInGet = await GET(new Request(url, { headers: { cookie } }))
  expect(signedInGet.status).toBe(404)
  expect(signedInGet.headers.getSetCookie()[0]).toMatch(new RegExp(`^${name}=${token}\\.`))
  expect((await GET(new Request(url))).status).toBe(401)
  const put = await PUT(new Request(url, { method: "PUT", headers: { cookie, origin: "null" } }))
  expect(put.status).toBe(403)
})
