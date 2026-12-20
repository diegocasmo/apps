import { describe, expect, onTestFinished, test, vi } from "vitest"
import { type Authenticate, createApi } from "./server"

const appOrigin = "https://app.example.com"

function setup(userId: string | null, setCookie?: string) {
  const authenticate = vi.fn<Authenticate>(async () => {
    const headers = new Headers()
    if (setCookie) headers.append("Set-Cookie", setCookie)
    return { userId, headers }
  })
  const handler = vi.fn()
  // The gate and its errors answer before any query, so these tests run without a database.
  const db = vi.fn(() => {
    throw new Error("No database in these tests")
  })
  const api = createApi({ appOrigin, authenticate, db })
  api.on(["GET", "PUT", "POST", "PATCH", "DELETE"], "/probe", (c) => {
    handler()
    return c.json({ userId: c.get("userId") })
  })
  api.get("/redirect", () => Response.redirect(`${appOrigin}/`, 303))
  api.get("/fail", () => {
    throw new Error("select secret from somewhere")
  })
  const call = (method: string, headers: Record<string, string> = {}, path = "probe") =>
    api.request(`${appOrigin}/api/v1/${path}`, { method, headers })
  return { call, authenticate, handler, db }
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
    expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="api"')
    expect(await response.json()).toMatchObject({ status: 401, title: "Unauthorized" })
  }
  // Without a cookie no session can be at risk, so a write with no Origin is just unauthenticated.
  expect((await call("PUT")).status).toBe(401)
  expect(handler).not.toHaveBeenCalled()
})

test("a rejected token gets a challenge that says so, and a valid one writes from anywhere", async () => {
  const { call, authenticate } = setup(null)
  authenticate.mockResolvedValueOnce({
    userId: null,
    headers: new Headers(),
    error: "invalid_token",
  })
  const rejected = await call("PUT", { Authorization: "Bearer x" })
  expect(rejected.status).toBe(401)
  expect(rejected.headers.get("WWW-Authenticate")).toBe('Bearer realm="api", error="invalid_token"')

  const accepted = await setup("user-1").call("PUT", {
    Authorization: "Bearer x",
    Origin: "https://evil.example",
  })
  expect(accepted.status).toBe(200)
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

const item = "organizations/0194f0a6-3b1c-7d2e-9f40-5a6b7c8d9e0f"

async function expectProblem(response: Response, status: number) {
  expect(response.status).toBe(status)
  expect(response.headers.get("Content-Type")).toBe("application/problem+json")
  expect(response.headers.get("Cache-Control")).toBe("no-store")
  expect(await response.json()).toEqual({
    title: expect.any(String),
    status,
    detail: expect.any(String),
  })
}

test("a method a path doesn't serve gets 405 with the methods it does, before any lookup", async () => {
  const { call, db } = setup("user-1")
  for (const [method, path] of [
    ["PATCH", item],
    ["PUT", item],
    ["DELETE", item],
    ["POST", "organizations"],
    ["OPTIONS", "organizations"],
  ] as const) {
    const response = await call(method, sameOrigin, path)
    expect(response.headers.get("Allow"), `${method} ${path}`).toBe("GET, HEAD")
    await expectProblem(response, 405)
  }
  expect(db).not.toHaveBeenCalled()
  const probe = await call("OPTIONS", sameOrigin, "probe")
  expect(probe.headers.get("Allow")?.split(", ").sort()).toEqual([
    "DELETE",
    "GET",
    "HEAD",
    "PATCH",
    "POST",
    "PUT",
  ])
})

test("a path the API doesn't serve gets the 404 problem", async () => {
  const response = await setup("user-1").call("GET", sameOrigin, "nothing-here")
  await expectProblem(response, 404)
})

test("a failure gets the 500 problem, and its message stays out of the response and logs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())
  const failingAuth = createApi({
    appOrigin,
    authenticate: () => Promise.reject(new TypeError("select secret from somewhere")),
    db: () => {
      throw new Error("unused")
    },
  })

  for (const response of [
    await setup("user-1").call("GET", sameOrigin, "fail"),
    await failingAuth.request(`${appOrigin}/api/v1/${item}`),
  ]) {
    const body = await response.clone().text()
    await expectProblem(response, 500)
    expect(body).not.toContain("secret")
  }
  expect(log.mock.calls).toStrictEqual([
    ["API request failed:", "Error"],
    ["API request failed:", "TypeError"],
  ])
})
