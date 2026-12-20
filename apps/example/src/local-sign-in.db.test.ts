import { createAuth } from "@apps/auth"
import { eq } from "drizzle-orm"
import { afterEach, assert, expect, test, vi } from "vitest"
import { getDb } from "./db"
import { env } from "./env"
import { membership } from "./schema"

afterEach(() => vi.unstubAllEnvs())

function authFor(nodeEnv: string) {
  vi.stubEnv("NODE_ENV", nodeEnv)
  return createAuth({
    db: getDb(),
    baseURL: env.appOrigin,
    secret: env.authSecret(),
    google: env.google(),
  })
}

function signInLocally(nodeEnv: string, email: string) {
  return authFor(nodeEnv).handler(
    new Request(`${env.appOrigin}/api/auth/sign-in/local`, {
      method: "POST",
      headers: { origin: env.appOrigin, "content-type": "application/json" },
      body: JSON.stringify({ email }),
    }),
  )
}

test("in development, local sign-in signs in by email and gives the user an organization", async () => {
  const signedIn = async () => {
    const response = await signInLocally("development", "a@example.test")
    expect(response.status).toBe(200)
    const [cookie] = response.headers.getSetCookie()[0]?.split(";") ?? []
    assert(cookie)
    return authFor("development").api.getSession({ headers: new Headers({ cookie }) })
  }
  const first = await signedIn()
  assert(first)
  expect(first.user.email).toBe("a@example.test")
  expect((await signedIn())?.user.id).toBe(first.user.id)
  const owned = await getDb().select().from(membership).where(eq(membership.userId, first.user.id))
  expect(owned).toHaveLength(1)
})

test("in production, local sign-in doesn't exist", async () => {
  expect((await signInLocally("production", "dev@example.test")).status).toBe(404)
})
