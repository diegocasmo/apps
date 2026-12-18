import { describe, expect, test, vi } from "vitest"
import { createApi } from "./server"

const appOrigin = "https://app.example.com"

function setup(userId: string | null, setCookie?: string) {
  const authenticate = vi.fn(async () => {
    const headers = new Headers()
    if (setCookie) headers.append("Set-Cookie", setCookie)
    return { userId, headers }
  })
  const handler = vi.fn()
  const api = createApi({ appOrigin, authenticate })
  api.on(["GET", "PUT", "POST", "PATCH", "DELETE"], "/probe", (c) => {
    handler()
    return c.json({ userId: c.get("userId") })
  })
  api.get("/redirect", () => Response.redirect(`${appOrigin}/`, 303))
  const call = (method: string, headers: Record<string, string> = {}, path = "probe") =>
    api.request(`${appOrigin}/api/v1/${path}`, { method, headers })
  return { call, authenticate, handler }
}

const sameOrigin = { Cookie: "session=a", Origin: appOrigin, "Sec-Fetch-Site": "same-origin" }

test("a signed-in caller reaches the handler with only their user ID", async () => {
  const { call } = setup("user-1")
  for (const method of ["GET", "PUT"]) {
    const response = await call(method, sameOrigin)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ userId: "user-1" })
  }
})

test("a caller without a session gets the 401 problem and no handler runs", async () => {
  const { call, handler } = setup(null)
  for (const method of ["GET", "PUT"]) {
    const response = await call(method, sameOrigin)
    expect(response.status).toBe(401)
    expect(response.headers.get("Content-Type")).toBe("application/problem+json")
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer")
    expect(await response.json()).toMatchObject({ status: 401, title: "Unauthorized" })
  }
  // Without a cookie no session can be at risk, so a write with no Origin is just unauthenticated.
  expect((await call("PUT")).status).toBe(401)
  expect(handler).not.toHaveBeenCalled()
})

test("cookies from authenticate reach every response, whether or not the caller is signed in", async () => {
  for (const [userId, path] of [
    ["user-1", "probe"],
    ["user-1", "redirect"],
    ["user-1", "missing"],
    [null, "probe"],
  ] as const) {
    const response = await setup(userId, "session=renewed").call("GET", sameOrigin, path)
    expect(response.headers.getSetCookie(), path).toEqual(["session=renewed"])
    expect(response.headers.get("Cache-Control"), path).toBe("no-store")
  }
})

describe("a write with a cookie from anywhere but the app's origin gets 403", () => {
  test.each([
    ["another site", { Origin: "https://evil.example" }],
    ["a sibling subdomain", { Origin: "https://other.example.com" }],
    ["another port", { Origin: "https://app.example.com:8443" }],
    ["another scheme", { Origin: "http://app.example.com" }],
    ["an opaque origin", { Origin: "null" }],
    ["no origin", {}],
    ["a same-site fetch", { Origin: appOrigin, "Sec-Fetch-Site": "same-site" }],
    ["a typed-in URL", { Origin: appOrigin, "Sec-Fetch-Site": "none" }],
    ["an unverified Bearer token", { Origin: "https://evil.example", Authorization: "Bearer x" }],
  ])("from %s", async (_, headers: Record<string, string>) => {
    const { call, authenticate, handler } = setup("user-1")
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = await call(method, { Cookie: "session=a", ...headers })
      expect(response.status).toBe(403)
      expect(response.headers.get("Content-Type")).toBe("application/problem+json")
      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(await response.json()).toMatchObject({ status: 403, title: "Forbidden" })
    }
    expect(authenticate).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })
})
