import { createApi } from "@apps/api/server"
import { authenticate } from "@apps/auth"
import { makeSignature } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { createHash, randomBytes } from "node:crypto"
import { assert, expect, test } from "vitest"
import { z } from "zod"
import { GET as authGet, POST as authPost } from "./app/api/auth/[...all]/route"
import { GET } from "./app/api/v1/[...path]/route"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { oauthAccessToken, oauthClientResource, oauthResource } from "./schema"

const api = `${env.appOrigin}/api/v1`
const redirectUri = "http://127.0.0.1:54321/callback"

async function signedIn() {
  const context = await getAuth().$context
  const person = await context.internalAdapter.createUser(
    { email: `${crypto.randomUUID()}@example.com`, name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const cookie = `${context.authCookies.sessionToken.name}=${token}.${await makeSignature(token, context.secret)}`
  return { userId: person.id, cookie }
}

const auth = (path: string, body: Record<string, string>) =>
  authPost(
    new Request(`${env.appOrigin}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    }),
  )

const token = (body: Record<string, string>) =>
  auth("/oauth2/token", { client_id: "direct", ...body })

async function authorize(cookie: string, resources: string[] = [api]) {
  const verifier = randomBytes(32).toString("base64url")
  const state = randomBytes(8).toString("hex")
  const url = new URL(`${env.appOrigin}/api/auth/oauth2/authorize`)
  for (const [key, value] of Object.entries({
    response_type: "code",
    client_id: "direct",
    redirect_uri: redirectUri,
    scope: "api offline_access",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }))
    url.searchParams.set(key, value)
  for (const resource of resources) url.searchParams.append("resource", resource)
  const response = await authGet(new Request(url, { headers: { cookie } }))
  const location = response.headers.get("location")
  assert(location)
  return { location: new URL(location, env.appOrigin), verifier, state }
}

async function consent(cookie: string, location: URL) {
  expect(location.pathname).toBe("/consent")
  const response = await authPost(
    new Request(`${env.appOrigin}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { cookie, origin: env.appOrigin, "content-type": "application/json" },
      body: JSON.stringify({ accept: true, oauth_query: location.search.slice(1) }),
    }),
  )
  return new URL((await response.json()).url)
}

const tokens = z.object({ access_token: z.string(), refresh_token: z.string() })

async function exchange({ verifier, state }: { verifier: string; state: string }, callback: URL) {
  expect(callback.origin + callback.pathname).toBe(redirectUri)
  expect(callback.searchParams.get("state")).toBe(state)
  const code = callback.searchParams.get("code")
  assert(code)
  const response = await token({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  })
  expect(response.status).toBe(200)
  return tokens.parse(await response.json())
}

async function approve(cookie: string, resources?: string[]) {
  const started = await authorize(cookie, resources)
  return exchange(started, await consent(cookie, started.location))
}

const bearer = (accessToken: string) => ({ authorization: `Bearer ${accessToken}` })
const organizations = (headers: Record<string, string>) =>
  GET(new Request(`${api}/organizations`, { headers }))

test("an approved client reads the API as its owner, and renews after the owner signs out", async () => {
  const owner = await signedIn()
  const tokens = await approve(owner.cookie)

  const read = await organizations(bearer(tokens.access_token))
  expect(read.status).toBe(200)
  expect(read.headers.getSetCookie()).toEqual([])
  expect((await read.json()).items).toHaveLength(1)

  const signOut = await authPost(
    new Request(`${env.appOrigin}/api/auth/sign-out`, {
      method: "POST",
      headers: { cookie: owner.cookie, origin: env.appOrigin },
    }),
  )
  expect(signOut.status).toBe(200)
  const afterSignOut = await organizations(bearer(tokens.access_token))
  expect(afterSignOut.status).toBe(401)
  expect(afterSignOut.headers.get("WWW-Authenticate")).toContain('error="invalid_token"')

  const refresh = { grant_type: "refresh_token", refresh_token: tokens.refresh_token }
  const renewed = await (await token(refresh)).json()
  expect((await organizations(bearer(renewed.access_token))).status).toBe(200)
})

test("a client that lost a refresh response can retry it and keep its grant", async () => {
  const { refresh_token } = await approve((await signedIn()).cookie)
  const refresh = { grant_type: "refresh_token", refresh_token }
  const renewed = await (await token(refresh)).json()
  expect(await (await token(refresh)).json()).toEqual({
    ...renewed,
    expires_in: expect.any(Number),
  })
  const again = await token({ grant_type: "refresh_token", refresh_token: renewed.refresh_token })
  expect((await organizations(bearer((await again.json()).access_token))).status).toBe(200)
})

test("the owner approves a client once, and later authorizations return straight to it", async () => {
  const { cookie } = await signedIn()
  await approve(cookie)
  const started = await authorize(cookie)
  await exchange(started, started.location)
})

test("a client that names no resource gets a token for the API", async () => {
  const { cookie } = await signedIn()
  const { access_token, refresh_token } = await approve(cookie, [])
  expect((await organizations(bearer(access_token))).status).toBe(200)
  const renewed = await token({ grant_type: "refresh_token", refresh_token })
  expect((await organizations(bearer((await renewed.json()).access_token))).status).toBe(200)
})

test("the first authorizations at the same moment all get the client", async () => {
  const owners = await Promise.all([signedIn(), signedIn(), signedIn()])
  const started = await Promise.all(owners.map(({ cookie }) => authorize(cookie)))
  for (const { location } of started) expect(location.pathname).toBe("/consent")
})

test("a token writes as its owner from anywhere, and a bad one never falls back to the cookie", async () => {
  const [owner, other] = [await signedIn(), await signedIn()]
  const { access_token } = await approve(owner.cookie)
  const probe = createApi({
    appOrigin: env.appOrigin,
    authenticate: (headers) => authenticate(getAuth(), headers),
    db: getDb,
  })
  probe.put("/probe", (c) => c.json({ userId: c.get("userId") }))
  const put = (headers: Record<string, string>) =>
    probe.request(`${api}/probe`, { method: "PUT", headers })

  const cookieless = await put({ ...bearer(access_token), origin: "https://evil.example" })
  expect(await cookieless.json()).toEqual({ userId: owner.userId })
  const both = await put({ ...bearer(access_token), cookie: other.cookie, origin: env.appOrigin })
  expect(await both.json()).toEqual({ userId: owner.userId })
  const bad = await put({ ...bearer("x"), cookie: other.cookie, origin: env.appOrigin })
  expect(bad.status).toBe(401)
})

test("a malformed, made-up, expired or revoked token gets 401", async () => {
  const { cookie } = await signedIn()
  const live = (await approve(cookie)).access_token
  expect((await organizations(bearer(live))).status).toBe(200)
  for (const headers of [
    { authorization: live },
    { authorization: `Basic ${live}` },
    bearer("made-up"),
  ]) {
    expect((await organizations(headers)).status, headers.authorization).toBe(401)
  }

  await getDb()
    .update(oauthAccessToken)
    .set({ expiresAt: new Date(Date.now() - 1000) })
  expect((await organizations(bearer(live))).status).toBe(401)

  const revoked = (await approve((await signedIn()).cookie)).access_token
  const revoke = await auth("/oauth2/revoke", {
    client_id: "direct",
    token: revoked,
    token_type_hint: "access_token",
  })
  expect(revoke.status).toBe(200)
  expect((await organizations(bearer(revoked))).status).toBe(401)
})

test("a token for another resource, alone or with the API, gets 401", async () => {
  const { cookie } = await signedIn()
  await authorize(cookie)
  const mcp = `${env.appOrigin}/mcp`
  const otherApp = "https://other.example/api/v1"
  for (const identifier of [mcp, otherApp]) {
    await getDb().insert(oauthResource).values({ identifier, name: "", createdAt: new Date() })
    await getDb()
      .insert(oauthClientResource)
      .values({ clientId: "direct", resourceId: identifier, createdAt: new Date() })
  }

  for (const resources of [[mcp], [otherApp], [api, mcp]]) {
    const { access_token } = await approve((await signedIn()).cookie, resources)
    expect((await organizations(bearer(access_token))).status, String(resources)).toBe(401)
  }
  const rows = await getDb()
    .select({ resources: oauthAccessToken.resources })
    .from(oauthAccessToken)
    .where(eq(oauthAccessToken.clientId, "direct"))
  expect(rows).toContainEqual({ resources: [mcp] })
})
