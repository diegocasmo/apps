import { localSignInPath, servedPaths } from "@apps/auth"
import { makeSignature } from "better-auth/crypto"
import { and, eq, like, sql } from "drizzle-orm"
import { spawn } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import { buffer } from "node:stream/consumers"
import { assert, expect, test } from "vitest"
import { z } from "zod"
import { GET as authGet, POST as authPost } from "./app/api/auth/[...all]/route"
import { GET, PUT } from "./app/api/v1/[...path]/route"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import {
  oauthAccessToken,
  oauthClient,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  verification,
} from "./schema"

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

async function authorize(cookie: string, resources: string[] = [api], clientId = "direct") {
  const verifier = randomBytes(32).toString("base64url")
  const state = randomBytes(8).toString("hex")
  const url = new URL(`${env.appOrigin}/api/auth/oauth2/authorize`)
  for (const [key, value] of Object.entries({
    response_type: "code",
    client_id: clientId,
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

async function exchange(
  { verifier, state }: { verifier: string; state: string },
  callback: URL,
  clientId = "direct",
) {
  expect(callback.origin + callback.pathname).toBe(redirectUri)
  expect(callback.searchParams.get("state")).toBe(state)
  const code = callback.searchParams.get("code")
  assert(code)
  const response = await token({
    client_id: clientId,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  })
  expect(response.status).toBe(200)
  return tokens.parse(await response.json())
}

async function approve(cookie: string, resources?: string[], clientId?: string) {
  const started = await authorize(cookie, resources, clientId)
  return exchange(started, await consent(cookie, started.location), clientId)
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

test("a signed-out owner is sent to sign in at /app", async () => {
  const { location } = await authorize("")
  expect(location.pathname).toBe("/app")
  expect(location.searchParams.has("sig")).toBe(true)
})

test("the published terminal steps connect, read, update and renew", async () => {
  const { cookie } = await signedIn()
  const { info } = z
    .object({ info: z.object({ description: z.string() }) })
    .parse(await (await GET(new Request(`${api}/openapi.json`))).json())
  const published = [...info.description.matchAll(/~~~sh\n(.*?)~~~/gs)].map(([, block]) => block)
  expect(published).toHaveLength(4)

  const server = createServer(async (request, response) => {
    const { method = "GET", url = "/" } = request
    const body = await buffer(request)
    const headers = new Headers()
    for (const name of ["authorization", "content-type"]) {
      const value = request.headers[name]
      if (typeof value === "string") headers.set(name, value)
    }
    const handle = url.startsWith("/api/auth/") ? authPost : method === "PUT" ? PUT : GET
    const answer = await handle(
      new Request(`${env.appOrigin}${url}`, {
        method,
        headers,
        body: method === "GET" ? null : new Uint8Array(body),
      }),
    )
    response.writeHead(answer.status).end(await answer.text())
  })
  await once(server.listen(0, "127.0.0.1"), "listening")
  try {
    const address = server.address()
    assert(typeof address === "object" && address)
    const [connect, exchangeCode, readAndUpdate, renew] = published
    const local = `http://127.0.0.1:${address.port}`
    const script = [
      connect?.replace(`APP=${env.appOrigin}\n`, `APP=${local}\n`),
      exchangeCode,
      readAndUpdate,
      "OLD_ACCESS=$ACCESS OLD_REFRESH=$REFRESH",
      renew,
      '[ "$ACCESS" != "$OLD_ACCESS" ] && [ "$REFRESH" != "$OLD_REFRESH" ] || echo "not renewed"',
      'curl -sS "$APP/api/v1/organizations" -H "Authorization: Bearer $ACCESS"; echo',
      "RENEWED=$ACCESS$REFRESH APP=http://127.0.0.1:1",
      renew,
      '[ "$ACCESS$REFRESH" = "$RENEWED" ] && echo "tokens kept"',
    ].join("\n")
    const shell = spawn("bash", ["-c", script])
    let output = ""
    shell.stderr.on("data", (chunk) => (output += chunk))
    for await (const chunk of shell.stdout) {
      output += chunk
      const printed = /^http\S+(?=\nPaste the address: $)/m.exec(output)
      if (!printed || shell.stdin.writableEnded) continue
      const { origin, pathname, search } = new URL(printed[0])
      expect(origin).toBe(local)
      const asked = await authGet(
        new Request(`${env.appOrigin}${pathname}${search}`, { headers: { cookie } }),
      )
      const location = asked.headers.get("location")
      assert(location)
      shell.stdin.end(`${(await consent(cookie, new URL(location, env.appOrigin))).href}\n`)
    }
    const [, list, updated, reread, ...failed] = output.trimEnd().split("\n")
    expect(list).toContain('Paste the address: {"items":[{"id":')
    expect(updated).toContain('"name":"Acme Labs"')
    expect(reread).toContain('"name":"Acme Labs"')
    expect(failed).toContain("Failed: ")
    expect(failed).toContain("tokens kept")
  } finally {
    server.close()
  }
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
  const [{ id }] = z
    .object({ items: z.tuple([z.object({ id: z.string() })]) })
    .parse(await (await organizations({ cookie: owner.cookie })).json()).items
  const put = (headers: Record<string, string>, name: string) =>
    PUT(
      new Request(`${api}/organizations/${id}`, {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
    )

  const cookieless = await put({ ...bearer(access_token), origin: "https://evil.example" }, "One")
  expect(await cookieless.json()).toEqual({ id, name: "One" })
  const both = await put(
    { ...bearer(access_token), cookie: other.cookie, origin: env.appOrigin },
    "Two",
  )
  expect(await both.json()).toEqual({ id, name: "Two" })
  const bad = await put({ ...bearer("x"), cookie: other.cookie, origin: env.appOrigin }, "Three")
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

const signedInPost = (cookie: string, path: string, body: unknown) =>
  authPost(
    new Request(`${env.appOrigin}/api/auth${path}`, {
      method: "POST",
      headers: { cookie, origin: env.appOrigin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
const disconnect = (cookie: string) =>
  signedInPost(cookie, "/connections/disconnect", { clientId: "direct" })
const connectionList = z.object({
  items: z.array(
    z.object({ clientId: z.string(), name: z.string().nullable(), approvedAt: z.string() }),
  ),
})
const connections = async (cookie: string) => {
  const response = await authGet(
    new Request(`${env.appOrigin}/api/auth/connections`, { headers: { cookie } }),
  )
  return connectionList.parse(await response.json()).items
}
const refresh = (refresh_token: string, client_id = "direct") =>
  token({ client_id, grant_type: "refresh_token", refresh_token })

async function secondClient(clientId: string) {
  // The provider creates the direct client, and its row with it, the first time it's asked for it.
  await authorize("")
  const db = getDb()
  const [direct] = await db.select().from(oauthClient).where(eq(oauthClient.clientId, "direct"))
  assert(direct)
  const { id: _, ...settings } = direct
  await db
    .insert(oauthClient)
    .values({ ...settings, clientId, name: clientId })
    .onConflictDoNothing()
  await db
    .insert(oauthClientResource)
    .values({ clientId, resourceId: api, createdAt: new Date() })
    .onConflictDoNothing()
  return clientId
}

async function grantRows(userId: string) {
  const db = getDb()
  const [refreshes, accesses] = await Promise.all([
    db
      .select()
      .from(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, "direct"))),
    db
      .select()
      .from(oauthAccessToken)
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, "direct"))),
  ])
  return { refresh: refreshes.length, access: accesses.length }
}

test("disconnecting a client ends its access, renewal and pending codes at once, and no one else's", async () => {
  const [owner, other] = [await signedIn(), await signedIn()]
  const mine = await approve(owner.cookie)
  const theirs = await approve(other.cookie)
  const second = await approve(owner.cookie, [api], await secondClient("other"))
  const pending = await authorize(owner.cookie)
  expect(await connections(owner.cookie)).toEqual([
    { clientId: "direct", name: "Direct client", approvedAt: expect.any(String) },
    { clientId: "other", name: "other", approvedAt: expect.any(String) },
  ])

  expect((await disconnect(owner.cookie)).status).toBe(200)

  expect((await connections(owner.cookie)).map(({ clientId }) => clientId)).toEqual(["other"])
  expect((await organizations(bearer(mine.access_token))).status).toBe(401)
  expect((await refresh(mine.refresh_token)).status).toBe(400)
  const codes = await getDb()
    .select()
    .from(verification)
    .where(like(verification.value, `%${owner.userId}%`))
  expect(codes).toEqual([])
  const code = pending.location.searchParams.get("code")
  assert(code)
  const redeem = await token({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: pending.verifier,
  })
  expect(redeem.status).toBe(400)
  expect((await organizations(bearer(theirs.access_token))).status).toBe(200)
  expect((await organizations(bearer(second.access_token))).status).toBe(200)
})

// Holds the shared client row, which a grant's token inserts wait on, so the disconnect runs while
// the grant is past its checks but before its tokens exist.
async function duringGrant(grant: () => Promise<Response>, run: () => Promise<unknown>) {
  let response: Promise<Response> | undefined
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select 1 from oauth_client where client_id = 'direct' for update`)
    response = grant()
    // pg_stat_activity would keep its first reading for this whole transaction; pg_locks doesn't.
    const blocked = sql`select 1 from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    for (const deadline = Date.now() + 5000; (await tx.execute(blocked)).rows.length === 0;) {
      if (Date.now() > deadline) throw new Error("The grant never waited on the client row.")
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await run()
  })
  assert(response)
  return response
}

test.each([
  [
    "a renewal",
    async (cookie: string) => {
      const { refresh_token } = await approve(cookie)
      return () => refresh(refresh_token)
    },
  ],
  [
    "a code exchange",
    async (cookie: string) => {
      const started = await authorize(cookie)
      const callback = await consent(cookie, started.location)
      const code = callback.searchParams.get("code")
      assert(code)
      return () =>
        token({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
          code_verifier: started.verifier,
        })
    },
  ],
])("%s racing a disconnect gets no working token", async (_, prepare) => {
  const owner = await signedIn()
  const grant = await prepare(owner.cookie)
  const response = await duringGrant(grant, () => disconnect(owner.cookie))
  expect(await response.json()).toMatchObject({
    error_description: "The owner disconnected this client.",
  })
  expect(await grantRows(owner.userId)).toEqual({ refresh: 0, access: 0 })
})

test("tokens left by a half-done disconnect never work again, even after the owner reconnects", async () => {
  const owner = await signedIn()
  const left = await approve(owner.cookie)
  await getDb().delete(oauthConsent).where(eq(oauthConsent.userId, owner.userId))

  expect((await organizations(bearer(left.access_token))).status).toBe(401)
  const fresh = await approve(owner.cookie)
  expect((await organizations(bearer(left.access_token))).status).toBe(401)
  expect((await refresh(left.refresh_token)).status).toBe(400)
  expect((await organizations(bearer(fresh.access_token))).status).toBe(200)
})

const answer = (url: string, cookie: string | undefined, location: URL) =>
  authPost(
    new Request(url, {
      method: "POST",
      headers: {
        ...(cookie && { cookie }),
        origin: env.appOrigin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ accept: false, oauth_query: location.search.slice(1) }),
    }),
  )

type Owner = { userId: string; clientId: string }
type OwnerOnly = {
  call: (url: string, cookie: string | undefined, owner: Owner) => Promise<Response>
  otherOwnerGets: (response: Response) => Promise<void>
}

// Each path the app serves is public or owner-only; typecheck fails on a path without a row.
const authPaths = {
  "/sign-in/social": "public",
  "/callback/google": "public",
  "/sign-out": "public",
  "/oauth2/authorize": "public",
  "/oauth2/token": "public",
  "/oauth2/revoke": "public",
  [localSignInPath]: "public",
  "/oauth2/consent": {
    call: async (url, cookie, owner) =>
      answer(url, cookie, (await authorize(cookie ?? "", [api], owner.clientId)).location),
    otherOwnerGets: async (response) => {
      expect(response.status).toBe(200)
      expect((await response.json()).url).toContain("error=access_denied")
    },
  },
  "/connections": {
    call: (url, cookie) => authGet(new Request(url, { headers: cookie ? { cookie } : {} })),
    otherOwnerGets: async (response) => expect(await response.json()).toEqual({ items: [] }),
  },
  "/connections/disconnect": {
    call: (url, cookie, owner) =>
      authPost(
        new Request(url, {
          method: "POST",
          headers: {
            ...(cookie && { cookie }),
            origin: env.appOrigin,
            "content-type": "application/json",
          },
          body: JSON.stringify({ clientId: owner.clientId, userId: owner.userId }),
        }),
      ),
    otherOwnerGets: async (response) => {
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({})
    },
  },
} satisfies Record<(typeof servedPaths)[number] | typeof localSignInPath, "public" | OwnerOnly>

const ownerOnly = Object.entries(authPaths).flatMap(([path, row]) =>
  row === "public" ? [] : [[path, row] as const],
)

test.each(ownerOnly)(
  "%s: signed out gets 401, and another owner can't see or change the owner's clients",
  async (path, { call, otherOwnerGets }) => {
    const [owner, other] = [await signedIn(), await signedIn()]
    const clientId = await secondClient("owner-only-client")
    const tokens = await approve(owner.cookie, [api], clientId)
    const pending = await authorize(owner.cookie, [api], clientId)
    const url = `${env.appOrigin}/api/auth${path}`

    expect((await call(url, undefined, { ...owner, clientId })).status).toBe(401)
    await otherOwnerGets(await call(url, other.cookie, { ...owner, clientId }))

    expect((await connections(owner.cookie)).map((connection) => connection.clientId)).toEqual([
      clientId,
    ])
    expect((await organizations(bearer(tokens.access_token))).status).toBe(200)
    await exchange(pending, pending.location, clientId)
  },
)
