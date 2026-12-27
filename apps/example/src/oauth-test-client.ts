import { makeSignature } from "better-auth/crypto"
import { createHash, randomBytes } from "node:crypto"
import { assert, expect } from "vitest"
import { z } from "zod"
import { GET as authGet, POST as authPost } from "./app/api/auth/[...all]/route"
import { getAuth } from "./auth"
import { env } from "./env"

const api = `${env.appOrigin}/api/v1`
export const redirectUri = "http://127.0.0.1:54321/callback"

export async function signedIn() {
  const context = await getAuth().$context
  const person = await context.internalAdapter.createUser(
    { email: `${crypto.randomUUID()}@example.com`, name: "" },
    { method: "admin" },
  )
  const { token } = await context.internalAdapter.createSession(person.id)
  const cookie = `${context.authCookies.sessionToken.name}=${token}.${await makeSignature(token, context.secret)}`
  return { userId: person.id, cookie }
}

export const auth = (path: string, body: Record<string, string>) =>
  authPost(
    new Request(`${env.appOrigin}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    }),
  )

export const token = (body: Record<string, string>) =>
  auth("/oauth2/token", { client_id: "direct", ...body })

export async function askToAuthorize(
  cookie: string,
  resources: string[] = [api],
  clientId = "direct",
  scope = "api offline_access",
  redirect = redirectUri,
) {
  const verifier = randomBytes(32).toString("base64url")
  const state = randomBytes(8).toString("hex")
  const url = new URL(`${env.appOrigin}/api/auth/oauth2/authorize`)
  for (const [key, value] of Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirect,
    scope,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }))
    url.searchParams.set(key, value)
  for (const resource of resources) url.searchParams.append("resource", resource)
  const response = await authGet(new Request(url, { headers: { cookie } }))
  return { response, verifier, state }
}

export async function authorize(...request: Parameters<typeof askToAuthorize>) {
  const { response, ...rest } = await askToAuthorize(...request)
  const location = response.headers.get("location")
  assert(location)
  return { location: new URL(location, env.appOrigin), ...rest }
}

export async function consent(cookie: string, location: URL) {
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

export async function exchange(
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

export async function approve(
  cookie: string,
  resources?: string[],
  clientId?: string,
  scope?: string,
) {
  const started = await authorize(cookie, resources, clientId, scope)
  return exchange(started, await consent(cookie, started.location), clientId)
}

// Sends the start of the body, then the rest only once `meanwhile` is done.
export function heldBody(text: string, meanwhile: () => Promise<unknown>) {
  const [start, rest] = [text.slice(0, 2), text.slice(2)].map((part) => Buffer.from(part))
  let started = false
  return new ReadableStream(
    {
      async pull(controller) {
        if (!started) {
          started = true
          return controller.enqueue(start)
        }
        await meanwhile()
        controller.enqueue(rest)
        controller.close()
      },
    },
    { highWaterMark: 0 },
  )
}

export const signedInPost = (cookie: string, path: string, body: unknown) =>
  authPost(
    new Request(`${env.appOrigin}/api/auth${path}`, {
      method: "POST",
      headers: { cookie, origin: env.appOrigin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
